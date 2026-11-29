import { useEffect, useRef, useState } from 'react';
import type { GameState, Ops } from '../lib/types';
import { beep, unlockAudio, vibrate } from '../lib/sound';
import { BOMBA_WORDS } from './banks';
import { Awards, RoundTitle, pickUnused, playerIds, playerOf, type GameDef, type ViewProps } from './framework';

/**
 * La bomba: palabra encadenada. Todos los móviles hacen tic-tac y la bomba explota a la vez en un
 * momento al azar (entre bomb_min y bomb_max, lo decide el servidor). Quien tenga el cojín cuando explote pierde una
 * vida (−1 punto). Cuando alguien se queda sin vidas, se acaba.
 */
function lives(state: GameState): Record<string, number> {
  const l: Record<string, number> = { ...(state.pub?.lives ?? {}) };
  for (const id of playerIds(state)) if (l[id] === undefined) l[id] = state.settings.lives;
  return l;
}

function round(state: GameState, n: number): Ops {
  const { item, used } = pickUnused(BOMBA_WORDS, state.pub?.used);
  return { phase: 'play', round: n, stage: 'ready', timer: null, pub: { word: item, used, lives: lives(state) } };
}

export const bomba: GameDef = {
  id: 'bomba',
  icon: '💣',
  name: 'La bomba',
  desc: 'Palabra encadenada con explosión',
  howto:
    'Os pasáis un cojín (la «bomba»). Quien lo tiene dice una palabra que empiece por la última sílaba de la anterior y lo pasa. Los móviles hacen tic-tac y la bomba explota cuando menos lo esperáis: quien la tenga pierde una vida.',
  min: 2,
  rec: 3,
  usesRounds: false,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => {
    const l = lives(s);
    if (Object.values(l).some((v) => v <= 0)) return { phase: 'final', stage: 'end', timer: null };
    return round(s, s.round + 1);
  },
  auto: (s, now) => (s.stage === 'ticking' && s.deadline && now >= s.deadline ? { stage: 'boom', timer: null } : null),
  View: BombaView,
};

function BombaView({ state, host, now }: ViewProps) {
  const l = lives(state);
  const loser = state.pub.loser as string | undefined;

  if (state.stage === 'ticking') return <Ticking state={state} now={now} />;

  if (state.stage === 'boom') {
    return (
      <>
        <div className="boom" data-testid="boom">
          💥
        </div>
        <h1 className="title center">¡BOOM!</h1>
        {state.is_host ? (
          <>
            <p className="center">¿Quién tenía la bomba?</p>
            <div className="choice-grid">
              {state.players.map((p) => (
                <button
                  key={p.id}
                  className="btn btn-soft"
                  onClick={() =>
                    host({
                      stage: 'reveal',
                      points: [{ player: p.id, points: -1, reason: '💥 explotó' }],
                      pub_merge: {
                        loser: p.id,
                        lives: { ...l, [p.id]: l[p.id] - 1 },
                        awards: [{ player: p.id, points: -1, reason: '💥 explotó' }],
                      },
                    })
                  }
                >
                  {p.emoji} {p.name}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="center muted">El anfitrión dirá quién tenía la bomba…</p>
        )}
      </>
    );
  }

  if (state.stage === 'reveal') {
    const p = playerOf(state, loser);
    const out = Object.entries(l).filter(([, v]) => v <= 0);
    return (
      <>
        <RoundTitle state={state} />
        <div className="center-block">
          <div className="big-emoji">{p?.emoji}</div>
          <h1 className="title center" data-testid="loser">
            {p?.name} pierde una vida
          </h1>
          {out.length > 0 && <p className="center elim-msg">¡{playerOf(state, out[0][0])?.name} se ha quedado sin vidas!</p>}
        </div>
        <Lives state={state} l={l} />
        <Awards state={state} />
      </>
    );
  }

  // ready
  return (
    <>
      <RoundTitle state={state} />
      <p className="center muted">La cadena empieza con…</p>
      <p className="center big-theme" data-testid="bomb-word">
        {state.pub.word}
      </p>
      <p className="center muted small">
        Quien tenga el cojín dice una palabra que empiece por la última sílaba (NAVI<b>DAD</b> → <b>DAD</b>O…) y lo
        pasa rápido.
      </p>
      <Lives state={state} l={l} />
      {state.is_host ? (
        <button
          className="btn btn-primary btn-huge"
          onClick={() => {
            unlockAudio();
            return host({ stage: 'ticking', timer: { min_ms: (state.settings.bomb_min ?? 30) * 1000, max_ms: (state.settings.bomb_max ?? 90) * 1000 } });
          }}
        >
          💣 Encender la bomba
        </button>
      ) : (
        <p className="center muted waiting-dots">Esperando a que el anfitrión encienda la bomba</p>
      )}
    </>
  );
}

function Lives({ state, l }: { state: GameState; l: Record<string, number> }) {
  return (
    <div className="card rank-list" data-testid="lives">
      <span className="label">Vidas</span>
      {state.players.map((p) => (
        <div key={p.id} className={`rank-row ${p.id === state.me_id ? 'is-me' : ''}`}>
          <span className="rank-emoji">{p.emoji}</span>
          <span className="rank-name">{p.name}</span>
          <span className="lives">{'❤️'.repeat(Math.max(0, l[p.id] ?? 0)) || '💀'}</span>
        </div>
      ))}
    </div>
  );
}

/** Cada cuánto suena el tic-tac según lo que falta: espaciado al principio y cada vez más rápido al final */
export function tickGap(remainingMs: number) {
  return Math.max(70, Math.min(1000, 60 + remainingMs * 0.03));
}

/** Tic-tac de bomba que acelera al acercarse el final y explosión a la vez en todos los móviles */
function Ticking({ state, now }: { state: GameState; now: () => number }) {
  const [boom, setBoom] = useState(false);
  const [gap, setGap] = useState(1000);
  const fired = useRef(false);
  useEffect(() => {
    unlockAudio();
    let t = 0;
    const tick = () => {
      const left = (state.deadline ?? 0) - now();
      if (!state.deadline || left <= 0) {
        if (!fired.current) {
          fired.current = true;
          setBoom(true);
          if (state.settings.sound) {
            beep(110, 700, 0.5);
            beep(70, 900, 0.5);
          }
          vibrate(600);
        }
        return;
      }
      const g = tickGap(left);
      setGap(g);
      if (state.settings.sound) beep(g < 200 ? 1600 : g < 500 ? 1400 : 1200, 40, 0.15);
      if (g < 300) vibrate(20);
      t = window.setTimeout(tick, Math.min(g, left));
    };
    tick();
    return () => window.clearTimeout(t);
  }, [state.deadline, state.settings.sound, now]);
  if (boom) {
    return (
      <div className="boom" data-testid="boom">
        💥
      </div>
    );
  }
  return (
    <div className="center-block">
      <div className="bomb pulse" data-testid="ticking" style={{ animationDuration: `${Math.max(140, gap)}ms` }}>
        💣
      </div>
      <h1 className="title center">¡Tic, tac…!</h1>
      <p className="center">
        Empieza con <b>{state.pub.word}</b>. ¡Pasa el cojín!
      </p>
    </div>
  );
}
