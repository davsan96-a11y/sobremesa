-- La Sobremesa · juegos de fiesta
-- Servidor genérico: sala + estado público (pub) + datos privados por jugador (priv) + respuestas
-- (entries) + puntos. La lógica de cada juego la ejecuta el móvil del anfitrión (sbm_host_update),
-- con guarda de ronda/etapa para que un doble toque o dos anfitriones no apliquen un paso dos veces.
-- Todo con prefijo sbm_.

create table sbm_rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null check (code ~ '^[A-HJ-NPR-Z]{4}$'),
  host_player_id uuid,
  host_pin text not null check (host_pin ~ '^[0-9]{4}$'),
  pin_fails int not null default 0,
  pin_locked_until timestamptz,
  settings jsonb not null default '{}'::jsonb,
  phase text not null default 'lobby' check (phase in ('lobby', 'play', 'final')),
  round int not null default 0,
  stage text not null default '',
  pub jsonb not null default '{}'::jsonb,
  deadline timestamptz,
  version bigint not null default 0,
  created_at timestamptz default now()
);

create table sbm_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references sbm_rooms(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 16),
  emoji text not null check (char_length(emoji) between 1 and 16),
  secret uuid not null default gen_random_uuid(),
  joined_at timestamptz default clock_timestamp()
);
create unique index sbm_players_room_name_uq on sbm_players (room_id, lower(name));
create index sbm_players_room_idx on sbm_players (room_id);

create table sbm_priv (
  room_id uuid not null references sbm_rooms(id) on delete cascade,
  player_id uuid not null references sbm_players(id) on delete cascade,
  data jsonb not null,
  primary key (room_id, player_id)
);

create table sbm_entries (
  room_id uuid not null references sbm_rooms(id) on delete cascade,
  round int not null,
  player_id uuid not null references sbm_players(id) on delete cascade,
  kind text not null check (char_length(kind) between 1 and 24),
  value jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (room_id, round, player_id, kind)
);

create table sbm_points (
  id bigserial primary key,
  room_id uuid not null references sbm_rooms(id) on delete cascade,
  player_id uuid not null references sbm_players(id) on delete cascade,
  game text not null,
  round int not null,
  points int not null,
  reason text
);
create index sbm_points_room_idx on sbm_points (room_id);

create table sbm_room_signal (
  code text primary key,
  version bigint not null default 0
);

alter table sbm_rooms enable row level security;
alter table sbm_players enable row level security;
alter table sbm_priv enable row level security;
alter table sbm_entries enable row level security;
alter table sbm_points enable row level security;
alter table sbm_room_signal enable row level security;
revoke all on sbm_rooms, sbm_players, sbm_priv, sbm_entries, sbm_points, sbm_room_signal from anon, authenticated;
grant select on sbm_room_signal to anon, authenticated;
create policy sbm_room_signal_read on sbm_room_signal for select to anon, authenticated using (true);
alter publication supabase_realtime add table sbm_room_signal;

create or replace function sbm__sync_signal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from sbm_room_signal where code = old.code;
    return old;
  end if;
  insert into sbm_room_signal (code, version) values (new.code, new.version)
  on conflict (code) do update set version = excluded.version;
  begin
    perform realtime.send(jsonb_build_object('v', new.version), 'bump', 'sbm:' || new.code, false);
  exception when others then
    null;
  end;
  return new;
end $$;

create trigger sbm_rooms_signal
after insert or update of version or delete on sbm_rooms
for each row execute function sbm__sync_signal();

-- ───────────── Helpers ─────────────

create or replace function sbm__ms(ts timestamptz) returns bigint
language sql immutable set search_path = public as $$ select (extract(epoch from ts) * 1000)::bigint $$;

create or replace function sbm__settings(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  s jsonb := '{"game":"sintonia","rounds":5,"sound":true,"theme":"neutral","lives":3}'::jsonb || coalesce(p, '{}'::jsonb);
  v_rounds int;
  v_lives int;
begin
  begin v_rounds := (s->>'rounds')::numeric::int; exception when others then v_rounds := 5; end;
  begin v_lives := (s->>'lives')::numeric::int; exception when others then v_lives := 3; end;
  return jsonb_build_object(
    'game', case when s->>'game' in ('sintonia','bomba','pareja','orden','dibujo','mentira','quien')
                 then s->>'game' else 'sintonia' end,
    'rounds', least(15, greatest(1, coalesce(v_rounds, 5))),
    'lives', least(9, greatest(1, coalesce(v_lives, 3))),
    'sound', coalesce((s->>'sound')::boolean, true),
    'theme', case when s->>'theme' in ('neutral','xmas') then s->>'theme' else 'neutral' end
  );
end $$;

create or replace function sbm__auth(p_code text, p_player_id uuid, p_secret uuid, p_need_host boolean, p_lock boolean)
returns sbm_rooms
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms;
begin
  if p_lock then
    select * into r from sbm_rooms where code = upper(trim(coalesce(p_code, ''))) for update;
  else
    select * into r from sbm_rooms where code = upper(trim(coalesce(p_code, '')));
  end if;
  if not found then raise exception 'Esa sala no existe' using hint = 'sbm_no_room'; end if;
  if not exists (select 1 from sbm_players where id = p_player_id and room_id = r.id and secret = p_secret) then
    raise exception 'Ya no estás en esta sala' using hint = 'sbm_auth';
  end if;
  if p_need_host and r.host_player_id is distinct from p_player_id then
    raise exception 'Solo el anfitrión puede hacer eso' using hint = 'sbm_not_host';
  end if;
  return r;
end $$;

create or replace function sbm__check_pin(p_room_id uuid, p_pin text) returns text
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms;
begin
  select * into r from sbm_rooms where id = p_room_id for update;
  if r.pin_locked_until is not null and r.pin_locked_until > now() then
    return 'Demasiados intentos. Espera un minuto y vuelve a probar';
  end if;
  if r.host_pin = trim(coalesce(p_pin, '')) then
    if r.pin_fails > 0 then update sbm_rooms set pin_fails = 0, pin_locked_until = null where id = r.id; end if;
    return null;
  end if;
  if r.pin_fails + 1 >= 5 then
    update sbm_rooms set pin_fails = 0, pin_locked_until = now() + interval '1 minute' where id = r.id;
  else
    update sbm_rooms set pin_fails = pin_fails + 1 where id = r.id;
  end if;
  return 'PIN incorrecto';
end $$;

create or replace function sbm__new_player(p_room uuid, p_name text, p_emoji text) returns sbm_players
language plpgsql security definer set search_path = public as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_emoji text := trim(coalesce(p_emoji, ''));
  pl sbm_players;
begin
  if char_length(v_name) < 1 then raise exception 'Escribe tu nombre'; end if;
  if char_length(v_name) > 16 then raise exception 'El nombre es demasiado largo (máx. 16)'; end if;
  if char_length(v_emoji) < 1 or char_length(v_emoji) > 16 then raise exception 'Elige un icono'; end if;
  if exists (select 1 from sbm_players where room_id = p_room and lower(name) = lower(v_name)) then
    raise exception 'Ese nombre ya está cogido' using hint = 'sbm_name_taken';
  end if;
  insert into sbm_players (room_id, name, emoji) values (p_room, v_name, v_emoji) returning * into pl;
  return pl;
exception when unique_violation then
  raise exception 'Ese nombre ya está cogido' using hint = 'sbm_name_taken';
end $$;

create or replace function sbm__scores(p_room uuid, p_game text) returns jsonb
language sql stable security definer set search_path = public as $$
  with t as (
    select p.id, p.name, p.emoji, p.joined_at,
      coalesce((select sum(x.points) from sbm_points x where x.player_id = p.id and x.game = p_game), 0)::int as game_points,
      coalesce((select sum(x.points) from sbm_points x where x.player_id = p.id), 0)::int as total
    from sbm_players p where p.room_id = p_room
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'player_id', id, 'name', name, 'emoji', emoji, 'points', game_points, 'total', total,
      'rank', rnk, 'night_rank', nrnk) order by rnk, lower(name)), '[]'::jsonb)
  from (select *, rank() over (order by game_points desc) as rnk, rank() over (order by total desc) as nrnk from t) z;
$$;

-- ───────────── RPC públicas ─────────────

create or replace function sbm_now() returns bigint
language sql volatile set search_path = public as $$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

create or replace function sbm_create_room(p_name text, p_emoji text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_letters constant text := 'ABCDEFGHJKLMNPRSTUVWXYZ';
  v_code text;
  v_pin text := lpad(floor(random() * 10000)::int::text, 4, '0');
  r sbm_rooms;
  pl sbm_players;
begin
  for attempt in 1..50 loop
    v_code := '';
    for i in 1..4 loop
      v_code := v_code || substr(v_letters, 1 + floor(random() * length(v_letters))::int, 1);
    end loop;
    exit when not exists (select 1 from sbm_rooms where code = v_code);
    v_code := null;
  end loop;
  if v_code is null then raise exception 'No se pudo crear la sala, inténtalo otra vez'; end if;
  insert into sbm_rooms (code, host_pin, settings) values (v_code, v_pin, sbm__settings('{}')) returning * into r;
  pl := sbm__new_player(r.id, p_name, p_emoji);
  update sbm_rooms set host_player_id = pl.id, version = version + 1 where id = r.id;
  return jsonb_build_object('code', v_code, 'player_id', pl.id, 'secret', pl.secret, 'host_pin', v_pin);
end $$;

create or replace function sbm_join_room(p_code text, p_name text, p_emoji text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r sbm_rooms;
  pl sbm_players;
begin
  select * into r from sbm_rooms where code = upper(trim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'Esa sala no existe' using hint = 'sbm_no_room'; end if;
  if (select count(*) from sbm_players where room_id = r.id) >= 30 then
    raise exception 'La sala está llena (máx. 30)';
  end if;
  pl := sbm__new_player(r.id, p_name, p_emoji);
  update sbm_rooms set version = version + 1 where id = r.id;
  return jsonb_build_object('code', r.code, 'player_id', pl.id, 'secret', pl.secret);
end $$;

create or replace function sbm_reclaim_host(p_code text, p_pin text, p_player_id uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms; v_err text;
begin
  r := sbm__auth(p_code, p_player_id, p_secret, false, true);
  v_err := sbm__check_pin(r.id, p_pin);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  update sbm_rooms set host_player_id = p_player_id, version = version + 1 where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function sbm_recover_host(p_code text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms; pl sbm_players; v_err text;
begin
  select * into r from sbm_rooms where code = upper(trim(coalesce(p_code, '')));
  if not found then raise exception 'Esa sala no existe' using hint = 'sbm_no_room'; end if;
  v_err := sbm__check_pin(r.id, p_pin);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into pl from sbm_players where id = r.host_player_id;
  if not found then return jsonb_build_object('error', 'El anfitrión ya no está en la sala'); end if;
  return jsonb_build_object('code', r.code, 'player_id', pl.id, 'secret', pl.secret);
end $$;

create or replace function sbm_recover_player(p_code text, p_pin text, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms; pl sbm_players; v_err text;
begin
  select * into r from sbm_rooms where code = upper(trim(coalesce(p_code, '')));
  if not found then raise exception 'Esa sala no existe' using hint = 'sbm_no_room'; end if;
  v_err := sbm__check_pin(r.id, p_pin);
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into pl from sbm_players
  where room_id = r.id and lower(name) = lower(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'));
  if not found then return jsonb_build_object('error', 'No hay nadie con ese nombre en la sala'); end if;
  return jsonb_build_object('code', r.code, 'player_id', pl.id, 'secret', pl.secret);
end $$;

-- Estado visto por un jugador. El anfitrión recibe además todo lo privado y todas las respuestas
-- de la ronda (las necesita su móvil para llevar el juego).
create or replace function sbm_get_state(p_code text, p_player_id uuid, p_secret uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r sbm_rooms;
  v_host boolean;
  v_reveal jsonb;
  res jsonb;
begin
  r := sbm__auth(p_code, p_player_id, p_secret, false, false);
  v_host := r.host_player_id = p_player_id;
  v_reveal := coalesce(r.pub->'reveal', '[]'::jsonb);
  res := jsonb_build_object(
    'phase', r.phase, 'version', r.version, 'code', r.code,
    'server_now', sbm__ms(clock_timestamp()),
    'is_host', v_host, 'me_id', p_player_id,
    'settings', r.settings, 'round', r.round, 'stage', r.stage,
    'pub', r.pub - 'reveal', 'reveal', v_reveal,
    'deadline', sbm__ms(r.deadline),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'emoji', p.emoji,
                                          'is_host', p.id = r.host_player_id) order by p.joined_at, p.id)
      from sbm_players p where p.room_id = r.id), '[]'::jsonb),
    'my_priv', (select data from sbm_priv where room_id = r.id and player_id = p_player_id),
    'submitted', coalesce((
      select jsonb_agg(jsonb_build_object('player_id', e.player_id, 'kind', e.kind, 'at', sbm__ms(e.created_at))
                       order by e.created_at)
      from sbm_entries e where e.room_id = r.id and e.round = r.round), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('player_id', e.player_id, 'kind', e.kind, 'value', e.value,
                                          'at', sbm__ms(e.created_at)) order by e.created_at)
      from sbm_entries e
      where e.room_id = r.id and e.round = r.round
        and (v_host or e.player_id = p_player_id or v_reveal ? e.kind)), '[]'::jsonb),
    'scores', sbm__scores(r.id, r.settings->>'game')
  );
  if v_host then
    res := res || jsonb_build_object(
      'host_pin', r.host_pin,
      'priv_all', coalesce((select jsonb_object_agg(player_id, data) from sbm_priv where room_id = r.id), '{}'::jsonb)
    );
  end if;
  return res;
end $$;

create or replace function sbm_update_settings(p_code text, p_player_id uuid, p_secret uuid, p_settings jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms;
begin
  r := sbm__auth(p_code, p_player_id, p_secret, true, true);
  if r.phase = 'play' then raise exception 'Solo se puede cambiar en la sala de espera'; end if;
  update sbm_rooms set settings = sbm__settings(r.settings || coalesce(p_settings, '{}'::jsonb)),
    version = version + 1 where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

-- Paso de juego del anfitrión. Solo se aplica si la sala sigue en p_round/p_stage (si no, ya lo aplicó
-- otro toque y no hace nada). Ops: phase, round, stage, pub (sustituye), pub_merge, timer {min_ms,max_ms}
-- o null para quitarlo, priv {jugador: datos} (sustituye todos), points [{player, points, reason}].
create or replace function sbm_host_update(p_code text, p_player_id uuid, p_secret uuid,
                                           p_round int, p_stage text, p_ops jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r sbm_rooms;
  v_phase text;
  v_round int;
  v_stage text;
  v_pub jsonb;
  v_deadline timestamptz;
  v_min numeric;
  v_max numeric;
  x jsonb;
  k text;
begin
  r := sbm__auth(p_code, p_player_id, p_secret, true, true);
  if r.round <> p_round or r.stage <> coalesce(p_stage, '') then
    return jsonb_build_object('ok', true, 'stale', true);
  end if;
  v_phase := coalesce(p_ops->>'phase', r.phase);
  if v_phase not in ('lobby', 'play', 'final') then raise exception 'Fase no válida'; end if;
  v_round := coalesce((p_ops->>'round')::int, r.round);
  v_stage := left(coalesce(p_ops->>'stage', r.stage), 24);
  v_pub := case when p_ops ? 'pub' then coalesce(p_ops->'pub', '{}'::jsonb) else r.pub end;
  if p_ops ? 'pub_merge' then v_pub := v_pub || coalesce(p_ops->'pub_merge', '{}'::jsonb); end if;
  if length(v_pub::text) > 60000 then raise exception 'Estado demasiado grande'; end if;
  v_deadline := r.deadline;
  if p_ops ? 'timer' then
    if jsonb_typeof(p_ops->'timer') = 'object' then
      v_min := least(3600000, greatest(0, coalesce((p_ops->'timer'->>'min_ms')::numeric, 0)));
      v_max := least(3600000, greatest(v_min, coalesce((p_ops->'timer'->>'max_ms')::numeric, v_min)));
      v_deadline := clock_timestamp() + make_interval(secs => (v_min + random() * (v_max - v_min)) / 1000.0);
    else
      v_deadline := null;
    end if;
  end if;
  if p_ops ? 'priv' then
    delete from sbm_priv where room_id = r.id;
    for k, x in select * from jsonb_each(coalesce(p_ops->'priv', '{}'::jsonb)) loop
      insert into sbm_priv (room_id, player_id, data)
      select r.id, p.id, x from sbm_players p where p.room_id = r.id and p.id::text = k;
    end loop;
  end if;
  if p_ops ? 'points' then
    insert into sbm_points (room_id, player_id, game, round, points, reason)
    select r.id, p.id, r.settings->>'game', r.round, least(1000, greatest(-1000, (e->>'points')::int)), left(e->>'reason', 60)
    from jsonb_array_elements(coalesce(p_ops->'points', '[]'::jsonb)) e
    join sbm_players p on p.room_id = r.id and p.id::text = e->>'player';
  end if;
  if v_phase = 'lobby' then
    delete from sbm_entries where room_id = r.id;
    delete from sbm_priv where room_id = r.id;
    v_round := 0; v_stage := ''; v_pub := '{}'::jsonb; v_deadline := null;
  end if;
  update sbm_rooms set phase = v_phase, round = v_round, stage = v_stage, pub = v_pub,
    deadline = v_deadline, version = version + 1
  where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

-- Respuesta de un jugador (palabra, dibujo, voto…) para la ronda y etapa actuales
create or replace function sbm_submit(p_code text, p_player_id uuid, p_secret uuid,
                                      p_round int, p_stage text, p_kind text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms;
begin
  r := sbm__auth(p_code, p_player_id, p_secret, false, true);
  if r.phase <> 'play' or r.round <> p_round or r.stage <> coalesce(p_stage, '') then
    return jsonb_build_object('ok', true, 'late', true);
  end if;
  if p_value is null or length(p_value::text) > 60000 then raise exception 'Respuesta no válida'; end if;
  insert into sbm_entries (room_id, round, player_id, kind, value)
  values (r.id, r.round, p_player_id, left(coalesce(p_kind, 'x'), 24), p_value)
  on conflict (room_id, round, player_id, kind)
  do update set value = excluded.value, created_at = case when coalesce((r.pub->>'keep_time')::boolean, false)
                                                          then sbm_entries.created_at else clock_timestamp() end;
  update sbm_rooms set version = version + 1 where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function sbm_kick_player(p_code text, p_player_id uuid, p_secret uuid, p_target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms;
begin
  r := sbm__auth(p_code, p_player_id, p_secret, true, true);
  if p_target = p_player_id then raise exception 'No te puedes expulsar a ti mismo'; end if;
  delete from sbm_players where id = p_target and room_id = r.id;
  update sbm_rooms set version = version + 1 where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function sbm_reset_points(p_code text, p_player_id uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms;
begin
  r := sbm__auth(p_code, p_player_id, p_secret, true, true);
  delete from sbm_points where room_id = r.id;
  update sbm_rooms set version = version + 1 where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'sbm\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if left(f.proname, 5) <> 'sbm__' then
      execute format('grant execute on function %s to anon', f.sig);
    end if;
  end loop;
end $$;
