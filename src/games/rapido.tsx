import { useEffect, useRef, useState } from 'react';
import type { GameState, Ops } from '../lib/types';
import { beep, vibrate } from '../lib/sound';
import {
  Awards,
  RoundTitle,
  Spectator,
  awardOps,
  entriesOf,
  nextOrFinal,
  playerIds,
  playerOf,
  shuffle,
  submittedIds,
  type GameDef,
  type ViewProps,
} from './framework';

/**
 * El más rápido: se anuncia un dibujo («toca el 🍕») y, en un momento al azar, sale en todos los
 * móviles a la vez una cuadrícula. Gana quien toque antes el correcto (+3, +2, +1). Tocar el que no
 * es o tocar antes de tiempo: −1. En las rondas trampa el dibujo no sale: quien no toque nada, +1.
 * El tiempo de reacción se mide en cada móvil, así la red no influye.
 */
const POOLS = [
  ['🍕', '🍔', '🌭', '🍟', '🌮', '🍩', '🍪', '🍰', '🍦', '🍫', '🍎', '🍌', '🍇', '🍓', '🍒', '🥝'],
  ['🐶', '🐱', '🐭', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧'],
  ['🎄', '🎅', '⛄', '🦌', '🎁', '🔔', '⭐', '🕯️', '🍪', '🧦', '🎀', '❄️', '🤶', '🧝', '🛷', '🍬'],
  ['⚽', '🏀', '🏈', '⚾', '🎾', '🏐', '🎱', '🏓', '🥊', '⛳', '🎳', '🏒', '🛹', '🎯', '🏆', '🥇'],
  ['🚗', '🚕', '🚌', '🚑', '🚒', '🚓', '🚜', '🚲', '🛵', '🚂', '✈️', '🚁', '🚀', '⛵', '🚤', '🛸'],
];
const GRID = 9;
const WINDOW_MS = 3500;

function round(state: GameState, n: number): Ops {
  const pool = shuffle(POOLS[Math.floor(Math.random() * POOLS.length)]);
  const target = pool[0];
  const trap = n > 1 && Math.random() < 0.25;
  const others = pool.slice(1, GRID + (trap ? 1 : 0));
  const grid = shuffle(trap ? others.slice(0, GRID) : [target, ...others.slice(0, GRID - 1)]);
  return {
    phase: 'play',
    round: n,
    stage: 'go',
    timer: { min_ms: 4000, max_ms: 8000 },
    pub: { target, grid, trap, in_play: playerIds(state) },
  };
}

type Tap = { pick: string | null; ms: number; early?: boolean };

function results(state: GameState): Ops {
  const taps = entriesOf<Tap>(state, 'tap');
  const target: string = state.pub.target;
  const trap: boolean = state.pub.trap;
  const awards: { player: string; points: number; reason: string }[] = [];
  const good = taps.filter((t) => !t.value.early && !trap && t.value.pick === target).sort((a, b) => a.value.ms - b.value.ms);
  good.slice(0, 3).forEach((t, i) => awards.push({ player: t.player_id, points: 3 - i, reason: `${i + 1}º más rápido` }));
  for (const t of taps) {
    if (t.value.early) awards.push({ player: t.player_id, points: -1, reason: 'se adelantó' });
    else if (trap || t.value.pick !== target) awards.push({ player: t.player_id, points: -1, reason: trap ? 'cayó en la trampa' : 'tocó el que no era' });
  }
  if (trap) {
    const tapped = taps.map((t) => t.player_id);
    for (const id of state.pub.in_play as string[]) if (!tapped.includes(id)) awards.push({ player: id, points: 1, reason: 'aguantó' });
  }
  return { ...awardOps('reveal', awards), pub_merge: { awards, reveal: ['tap'] } };
}

export const rapido: GameDef = {
  id: 'rapido',
  icon: '⚡',
  name: 'El más rápido',
  desc: 'Reflejos a la vez en todos los móviles',
  howto:
    'Se anuncia un dibujo («toca el 🍕»). De repente sale una cuadrícula en todos los móviles a la vez: el primero que toque el correcto gana +3 (luego +2 y +1). Tocar otro o adelantarse: −1. Ojo con las rondas trampa: si el dibujo no aparece, no toques nada (+1).',
  min: 2,
  rec: 3,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s, now) => {
    if (s.stage !== 'go' || !s.deadline || now < s.deadline) return null;
    const ids: string[] = s.pub.in_play ?? [];
    const done = submittedIds(s, 'tap');
    const all = ids.every((id) => done.includes(id));
    return (all && now >= s.deadline + 300) || now >= s.deadline + WINDOW_MS + 800 ? results(s) : null;
  },
  View: RapidoView,
};

function RapidoView({ state, submit, now }: ViewProps) {
  const inPlay: string[] = state.pub.in_play ?? [];
  const playing = inPlay.includes(state.me_id);
  const [shown, setShown] = useState(false);
  const [mine, setMine] = useState<Tap | null>(null);
  const shownAt = useRef(0);
  const done = useRef(false);

  useEffect(() => {
    if (state.stage !== 'go' || !state.deadline) return;
    let raf = 0;
    const loop = () => {
      if (now() >= state.deadline!) {
        shownAt.current = performance.now();
        setShown(true);
        // Afinar al fotograma en que de verdad se pinta la cuadrícula
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (!done.current) shownAt.current = performance.now();
          }),
        );
        if (state.settings.sound) beep(1200, 60, 0.2);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [state.stage, state.deadline, now, state.settings.sound]);

  const tap = (pick: string | null) => {
    if (done.current || !playing) return;
    done.current = true;
    const at = performance.now();
    const v: Tap = shown ? { pick, ms: Math.max(0, Math.round(at - shownAt.current)) } : { pick: null, ms: 0, early: true };
    setMine(v);
    vibrate(v.early ? 200 : 40);
    submit('tap', v);
  };

  if (state.stage === 'reveal') {
    const taps = entriesOf<Tap>(state, 'tap');
    const good = taps.filter((t) => !t.value.early && !state.pub.trap && t.value.pick === state.pub.target).sort((a, b) => a.value.ms - b.value.ms);
    const bad = taps.filter((t) => !good.includes(t));
    return (
      <>
        <RoundTitle state={state} />
        <h1 className="title center" data-testid="rapido-result">
          {state.pub.trap ? `🪤 ¡Era trampa! No había ${state.pub.target}` : `Había que tocar ${state.pub.target}`}
        </h1>
        <div className="card rank-list">
          <span className="label">Tiempos</span>
          {good.map((t, i) => {
            const p = playerOf(state, t.player_id);
            return (
              <div key={t.player_id} className={`rank-row ${t.player_id === state.me_id ? 'is-me' : ''}`}>
                <span className="rank-pos">{i + 1}º</span>
                <span className="rank-emoji">{p?.emoji}</span>
                <span className="rank-name">{p?.name}</span>
                <span className="rank-pts mono">{(t.value.ms / 1000).toFixed(3)} s</span>
              </div>
            );
          })}
          {bad.map((t) => {
            const p = playerOf(state, t.player_id);
            return (
              <div key={t.player_id} className={`rank-row ${t.player_id === state.me_id ? 'is-me' : ''}`}>
                <span className="rank-pos">✖</span>
                <span className="rank-emoji">{p?.emoji}</span>
                <span className="rank-name">{p?.name}</span>
                <span className="rank-pts small">{t.value.early ? 'antes de tiempo' : `tocó ${t.value.pick}`}</span>
              </div>
            );
          })}
        </div>
        <Awards state={state} />
      </>
    );
  }

  if (!playing) return <Spectator />;
  return (
    <>
      <RoundTitle state={state} />
      <p className="center">Toca en cuanto veas</p>
      <p className="center rapido-target" data-testid="target">
        {state.pub.target}
      </p>
      {mine ? (
        <p className="center ready-msg" data-testid="rapido-mine">
          {mine.early ? '😬 ¡Demasiado pronto!' : `Tocaste ${mine.pick} en ${(mine.ms / 1000).toFixed(3)} s`}
        </p>
      ) : null}
      <div
        className={`rapido-grid ${shown ? 'is-on' : ''}`}
        data-testid="rapido-grid"
        onPointerDown={() => {
          if (!shown) tap(null);
        }}
      >
        {shown
          ? (state.pub.grid as string[]).map((g, i) => (
              <button
                key={i}
                className="rapido-cell"
                data-cell={g}
                disabled={!!mine}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  tap(g);
                }}
              >
                {g}
              </button>
            ))
          : <p className="rapido-wait">Atento…</p>}
      </div>
      <p className="center muted small">
        {shown ? (mine ? 'Esperando a los demás…' : '¡Ya!') : 'No toques antes de tiempo.'}
      </p>
    </>
  );
}
