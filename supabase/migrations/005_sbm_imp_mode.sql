-- El impostor: tipo de partida (imp_mode)
create or replace function sbm__settings(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  s jsonb := '{"game":"sintonia","rounds":5,"sound":true,"theme":"neutral","lives":3,"bomb_min":30,"bomb_max":90,"draw_s":10,"imp_mode":"categoria"}'::jsonb || coalesce(p, '{}'::jsonb);
  v_rounds int;
  v_lives int;
  v_bmin int;
  v_bmax int;
  v_draw int;
begin
  begin v_rounds := (s->>'rounds')::numeric::int; exception when others then v_rounds := 5; end;
  begin v_lives := (s->>'lives')::numeric::int; exception when others then v_lives := 3; end;
  begin v_bmin := (s->>'bomb_min')::numeric::int; exception when others then v_bmin := 30; end;
  begin v_bmax := (s->>'bomb_max')::numeric::int; exception when others then v_bmax := 90; end;
  begin v_draw := (s->>'draw_s')::numeric::int; exception when others then v_draw := 10; end;
  v_bmin := least(600, greatest(10, coalesce(v_bmin, 30)));
  v_bmax := least(900, greatest(v_bmin, coalesce(v_bmax, 90)));
  return jsonb_build_object(
    'game', case when s->>'game' in ('sintonia','bomba','pareja','orden','dibujo','mentira','quien','impostor')
                 then s->>'game' else 'sintonia' end,
    'rounds', least(15, greatest(1, coalesce(v_rounds, 5))),
    'lives', least(9, greatest(1, coalesce(v_lives, 3))),
    'bomb_min', v_bmin,
    'bomb_max', v_bmax,
    'draw_s', least(120, greatest(5, coalesce(v_draw, 10))),
    'imp_mode', case when s->>'imp_mode' in ('clasico','categoria','pista','pista_cat','infiltrado','bulo') then s->>'imp_mode' else 'categoria' end,
    'sound', coalesce((s->>'sound')::boolean, true),
    'theme', case when s->>'theme' in ('neutral','xmas') then s->>'theme' else 'neutral' end
  );
end $$;


update sbm_rooms set settings = sbm__settings(settings);
