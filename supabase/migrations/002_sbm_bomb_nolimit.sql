-- Bomba: rango de tiempo configurable. Sin límite de jugadores.
create or replace function sbm__settings(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  s jsonb := '{"game":"sintonia","rounds":5,"sound":true,"theme":"neutral","lives":3,"bomb_min":30,"bomb_max":90}'::jsonb || coalesce(p, '{}'::jsonb);
  v_rounds int;
  v_lives int;
  v_bmin int;
  v_bmax int;
begin
  begin v_rounds := (s->>'rounds')::numeric::int; exception when others then v_rounds := 5; end;
  begin v_lives := (s->>'lives')::numeric::int; exception when others then v_lives := 3; end;
  begin v_bmin := (s->>'bomb_min')::numeric::int; exception when others then v_bmin := 30; end;
  begin v_bmax := (s->>'bomb_max')::numeric::int; exception when others then v_bmax := 90; end;
  v_bmin := least(600, greatest(10, coalesce(v_bmin, 30)));
  v_bmax := least(900, greatest(v_bmin, coalesce(v_bmax, 90)));
  return jsonb_build_object(
    'game', case when s->>'game' in ('sintonia','bomba','pareja','orden','dibujo','mentira','quien')
                 then s->>'game' else 'sintonia' end,
    'rounds', least(15, greatest(1, coalesce(v_rounds, 5))),
    'lives', least(9, greatest(1, coalesce(v_lives, 3))),
    'bomb_min', v_bmin,
    'bomb_max', v_bmax,
    'sound', coalesce((s->>'sound')::boolean, true),
    'theme', case when s->>'theme' in ('neutral','xmas') then s->>'theme' else 'neutral' end
  );
end $$;

create or replace function sbm_join_room(p_code text, p_name text, p_emoji text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r sbm_rooms;
  pl sbm_players;
begin
  select * into r from sbm_rooms where code = upper(trim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'Esa sala no existe' using hint = 'sbm_no_room'; end if;
  pl := sbm__new_player(r.id, p_name, p_emoji);
  update sbm_rooms set version = version + 1 where id = r.id;
  return jsonb_build_object('code', r.code, 'player_id', pl.id, 'secret', pl.secret);
end $$;

update sbm_rooms set settings = sbm__settings(settings);
