-- Sala: disolver (anfitrión), salir (jugador), borrado tras 30 min sin actividad.
-- Juegos nuevos: mayoria, trampa, probable, subasta, cadena, rapido (+ ajuste chain_s).

alter table sbm_rooms add column if not exists last_activity timestamptz not null default now();
create index if not exists sbm_rooms_activity_idx on sbm_rooms (last_activity);

-- Cualquier cambio de la sala (acción de alguien) cuenta como actividad. Mirar no cuenta.
create or replace function sbm__touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.last_activity := now();
  return new;
end $$;

drop trigger if exists sbm_rooms_touch on sbm_rooms;
create trigger sbm_rooms_touch before update of version on sbm_rooms
for each row execute function sbm__touch();

-- Al borrarse la sala se avisa a todos los móviles para que salgan enseguida
create or replace function sbm__sync_signal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from sbm_room_signal where code = old.code;
    begin
      perform realtime.send(jsonb_build_object('v', -2, 'closed', true), 'bump', 'sbm:' || old.code, false);
    exception when others then
      null;
    end;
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

create or replace function sbm__settings(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  s jsonb := '{"game":"sintonia","rounds":5,"sound":true,"theme":"neutral","lives":3,"bomb_min":30,"bomb_max":90,"draw_s":10,"imp_mode":"categoria","chain_s":8}'::jsonb || coalesce(p, '{}'::jsonb);
  v_rounds int;
  v_lives int;
  v_bmin int;
  v_bmax int;
  v_draw int;
  v_chain int;
begin
  begin v_rounds := (s->>'rounds')::numeric::int; exception when others then v_rounds := 5; end;
  begin v_lives := (s->>'lives')::numeric::int; exception when others then v_lives := 3; end;
  begin v_bmin := (s->>'bomb_min')::numeric::int; exception when others then v_bmin := 30; end;
  begin v_bmax := (s->>'bomb_max')::numeric::int; exception when others then v_bmax := 90; end;
  begin v_draw := (s->>'draw_s')::numeric::int; exception when others then v_draw := 10; end;
  begin v_chain := (s->>'chain_s')::numeric::int; exception when others then v_chain := 8; end;
  v_bmin := least(600, greatest(10, coalesce(v_bmin, 30)));
  v_bmax := least(900, greatest(v_bmin, coalesce(v_bmax, 90)));
  return jsonb_build_object(
    'game', case when s->>'game' in ('sintonia','bomba','pareja','orden','dibujo','mentira','quien','impostor',
                                     'mayoria','trampa','probable','subasta','cadena','rapido')
                 then s->>'game' else 'sintonia' end,
    'rounds', least(15, greatest(1, coalesce(v_rounds, 5))),
    'lives', least(9, greatest(1, coalesce(v_lives, 3))),
    'bomb_min', v_bmin,
    'bomb_max', v_bmax,
    'draw_s', least(120, greatest(5, coalesce(v_draw, 10))),
    'chain_s', least(30, greatest(3, coalesce(v_chain, 8))),
    'imp_mode', case when s->>'imp_mode' in ('clasico','categoria','pista','pista_cat','infiltrado','bulo') then s->>'imp_mode' else 'categoria' end,
    'sound', coalesce((s->>'sound')::boolean, true),
    'theme', case when s->>'theme' in ('neutral','xmas') then s->>'theme' else 'neutral' end
  );
end $$;

update sbm_rooms set settings = sbm__settings(settings);

-- El anfitrión disuelve la sala: se borra todo y los móviles vuelven al inicio
create or replace function sbm_close_room(p_code text, p_player_id uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms;
begin
  r := sbm__auth(p_code, p_player_id, p_secret, true, true);
  delete from sbm_rooms where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

-- Un jugador se va de la sala (el anfitrión no: él disuelve la sala)
create or replace function sbm_leave_room(p_code text, p_player_id uuid, p_secret uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r sbm_rooms;
begin
  r := sbm__auth(p_code, p_player_id, p_secret, false, true);
  if r.host_player_id = p_player_id then
    raise exception 'Eres el anfitrión: para irte, disuelve la sala';
  end if;
  delete from sbm_players where id = p_player_id and room_id = r.id;
  update sbm_rooms set version = version + 1 where id = r.id;
  return jsonb_build_object('ok', true);
end $$;

-- Borrado de salas sin actividad (lo lanza pg_cron cada 5 minutos)
create or replace function sbm__cleanup_idle() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from sbm_rooms where last_activity < now() - interval '30 minutes';
  get diagnostics n = row_count;
  return n;
end $$;

-- get_state: añade cuándo caduca la sala si nadie hace nada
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
    'expires_at', sbm__ms(r.last_activity + interval '30 minutes'),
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

select cron.schedule('sobremesa-borrar-salas-inactivas', '*/5 * * * *', 'select public.sbm__cleanup_idle()');
