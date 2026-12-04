import { useEffect, useRef, useState } from 'react';
import type { GameState, Ops } from '../lib/types';
import { beep, unlockAudio, vibrate } from '../lib/sound';
import { DRAW_WORDS } from './banks';
import {
  Awards,
  RoundTitle,
  Spectator,
  WhoIsDone,
  awardOps,
  entriesOf,
  nextOrFinal,
  pickUnused,
  playerIds,
  playerOf,
  submittedIds,
  type GameDef,
  type ViewProps,
} from './framework';

/**
 * Dibujo rápido: todos dibujan lo mismo a la vez con el dedo. Luego sale la galería y
 * cada uno vota su favorito (no el suyo). +2 por voto recibido y +3 al más votado.
 */
/** Tiempo de dibujo de la sala (10 s si no se ha elegido) */
const drawMs = (state: { settings: { draw_s?: number } }) => (state.settings.draw_s ?? 10) * 1000;
const LEAD_MS = 3500;
type Stroke = number[]; // x0,y0,x1,y1… en 0..1000

function round(state: GameState, n: number): Ops {
  const { item, used } = pickUnused(DRAW_WORDS, state.pub?.used);
  return { phase: 'play', round: n, stage: 'ready', timer: null, pub: { word: item, used, in_play: playerIds(state) } };
}

function results(state: GameState): Ops {
  const votes = entriesOf<string>(state, 'vote');
  const count = new Map<string, number>();
  for (const v of votes) count.set(v.value, (count.get(v.value) ?? 0) + 1);
  const max = Math.max(0, ...count.values());
  const awards = [...count.entries()].flatMap(([id, n]) => [
    { player: id, points: 2 * n, reason: `${n} ${n === 1 ? 'voto' : 'votos'}` },
    ...(n === max && max > 0 ? [{ player: id, points: 3, reason: '🎨 el más votado' }] : []),
  ]);
  return { ...awardOps('reveal', awards, {}), pub_merge: { awards, votes: Object.fromEntries(count), reveal: ['draw', 'vote'] } };
}

export const dibujo: GameDef = {
  id: 'dibujo',
  icon: '🎨',
  name: 'Dibujo rápido',
  desc: 'Todos dibujan lo mismo… rápido',
  howto:
    'Sale una palabra (un reno) y todos la dibujáis con el dedo a la vez y con poco tiempo (lo elige el anfitrión). Después se ven todos los dibujos y cada uno vota su favorito. +2 por voto y +3 al más votado.',
  min: 2,
  rec: 3,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s, now) => {
    const ids: string[] = s.pub.in_play ?? [];
    if (s.stage === 'draw') {
      const done = submittedIds(s, 'draw');
      if ((ids.length && ids.every((id) => done.includes(id))) || (s.deadline && now > s.deadline + 4000))
        return { stage: 'vote', timer: null, pub_merge: { reveal: ['draw'], in_play: done.length ? done : ids } };
    }
    if (s.stage === 'vote') {
      const done = submittedIds(s, 'vote');
      if (ids.length && ids.every((id) => done.includes(id))) return results(s);
    }
    return null;
  },
  View: DibujoView,
};

function DibujoView({ state, submit, host, now }: ViewProps) {
  const inPlay: string[] = state.pub.in_play ?? [];
  const playing = inPlay.includes(state.me_id);

  if (state.stage === 'ready') {
    return (
      <>
        <RoundTitle state={state} />
        <p className="center muted">Vais a dibujar…</p>
        <p className="center big-theme" data-testid="draw-word">
          {state.pub.word}
        </p>
        <p className="center muted small" data-testid="draw-time">Tendréis {state.settings.draw_s ?? 10} segundos. ¡Con el dedo!</p>
        {state.is_host ? (
          <button
            className="btn btn-primary btn-huge"
            onClick={() => {
              unlockAudio();
              return host({ stage: 'draw', timer: { min_ms: LEAD_MS + drawMs(state), max_ms: LEAD_MS + drawMs(state) } });
            }}
          >
            🎨 ¡A dibujar!
          </button>
        ) : (
          <p className="center muted waiting-dots">Preparados</p>
        )}
      </>
    );
  }

  if (state.stage === 'draw') {
    if (!playing) return <Spectator text="Están dibujando…" />;
    return <DrawRound key={state.round} state={state} submit={submit} now={now} />;
  }

  const drawings = entriesOf<Stroke[]>(state, 'draw');

  if (state.stage === 'vote') {
    const myVote = entriesOf<string>(state, 'vote').find((e) => e.player_id === state.me_id)?.value;
    return (
      <>
        <RoundTitle state={state} />
        <p className="center">
          <b>{state.pub.word}</b> · {playing ? 'vota tu favorito (no el tuyo)' : 'están votando'}
        </p>
        <div className="gallery" data-testid="gallery">
          {drawings.map((d) => {
            const p = playerOf(state, d.player_id);
            const own = d.player_id === state.me_id;
            return (
              <button
                key={d.player_id}
                className={`gallery-item ${myVote === d.player_id ? 'is-picked' : ''}`}
                disabled={own || !playing}
                aria-label={`Votar el dibujo de ${p?.name}`}
                onClick={() => submit('vote', d.player_id)}
              >
                <Drawing strokes={d.value} />
                <span className="small">{own ? 'El tuyo' : `${p?.emoji} ${p?.name}`}</span>
              </button>
            );
          })}
        </div>
        <WhoIsDone state={state} kind="vote" ids={inPlay} />
        {state.is_host && (
          <button className="link" onClick={() => host(results(state))}>
            Cerrar la votación
          </button>
        )}
      </>
    );
  }

  // reveal
  const votes: Record<string, number> = state.pub.votes ?? {};
  const sorted = [...drawings].sort((a, b) => (votes[b.player_id] ?? 0) - (votes[a.player_id] ?? 0));
  return (
    <>
      <RoundTitle state={state} />
      <p className="center">
        <b>{state.pub.word}</b>
      </p>
      <div className="gallery" data-testid="gallery-results">
        {sorted.map((d) => {
          const p = playerOf(state, d.player_id);
          return (
            <div key={d.player_id} className="gallery-item">
              <Drawing strokes={d.value} />
              <span className="small">
                {p?.emoji} {p?.name} · {votes[d.player_id] ?? 0} 🗳️
              </span>
            </div>
          );
        })}
      </div>
      <Awards state={state} />
    </>
  );
}

/** 3, 2, 1 y lienzo durante el tiempo elegido; al acabar se envía solo */
function DrawRound({ state, submit, now }: Pick<ViewProps, 'state' | 'submit' | 'now'>) {
  const end = state.deadline ?? 0;
  const start = end - drawMs(state);
  const [left, setLeft] = useState(() => end - now());
  const strokes = useRef<Stroke[]>([]);
  const sent = useRef(false);
  const mine = entriesOf(state, 'draw').some((e) => e.player_id === state.me_id);
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef<Stroke | null>(null);
  const lastBeep = useRef<number | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => {
      const l = end - now();
      setLeft(l);
      const pre = Math.ceil((start - now()) / 1000);
      if (pre > 0 && pre <= 3 && lastBeep.current !== pre) {
        lastBeep.current = pre;
        if (state.settings.sound) beep(660, 100);
      }
      if (l <= 0 && !sent.current) {
        sent.current = true;
        if (state.settings.sound) beep(990, 250);
        vibrate(150);
        submit('draw', strokes.current.filter((s) => s.length >= 2).slice(0, 300));
      }
    }, 100);
    return () => window.clearInterval(t);
  }, [end, start, now, submit, state.settings.sound]);

  // Ajusta el lienzo a la pantalla (con alta densidad de píxeles)
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = r.width * dpr;
    c.height = r.height * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = 4;
    g.strokeStyle = '#111';
  }, []);

  const active = now() >= start && left > 0 && !sent.current;
  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [
      Math.round(((e.clientX - r.left) / r.width) * 1000),
      Math.round(((e.clientY - r.top) / r.height) * 1000),
    ];
  };
  const drawSeg = (s: Stroke) => {
    const c = canvas.current;
    if (!c || s.length < 4) return;
    const r = c.getBoundingClientRect();
    const g = c.getContext('2d')!;
    const n = s.length;
    g.beginPath();
    g.moveTo((s[n - 4] / 1000) * r.width, (s[n - 3] / 1000) * r.height);
    g.lineTo((s[n - 2] / 1000) * r.width, (s[n - 1] / 1000) * r.height);
    g.stroke();
  };

  if (mine || (sent.current && left <= 0)) {
    return (
      <>
        <p className="center ready-msg">✅ ¡Dibujo enviado! Esperando a los demás…</p>
        <WhoIsDone state={state} kind="draw" ids={state.pub.in_play} />
      </>
    );
  }

  const pre = Math.ceil((start - now()) / 1000);
  return (
    <div className="draw-wrap">
      <p className="center draw-head">
        <b>{state.pub.word}</b> ·{' '}
        <span className="mono" data-testid="draw-left">
          {pre > 0 ? `empieza en ${pre}` : `${Math.max(0, Math.ceil(left / 1000))} s`}
        </span>
      </p>
      <canvas
        ref={canvas}
        className={`draw-canvas ${active ? 'is-active' : ''}`}
        data-testid="canvas"
        onPointerDown={(e) => {
          if (!active) return;
          e.preventDefault();
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          const [x, y] = pos(e);
          current.current = [x, y];
          strokes.current.push(current.current);
        }}
        onPointerMove={(e) => {
          if (!active || !current.current) return;
          const [x, y] = pos(e);
          const s = current.current;
          if (Math.abs(s[s.length - 2] - x) + Math.abs(s[s.length - 1] - y) < 4) return;
          s.push(x, y);
          drawSeg(s);
        }}
        onPointerUp={() => (current.current = null)}
        onPointerCancel={() => (current.current = null)}
      />
    </div>
  );
}

/** Dibujo guardado → SVG */
export function Drawing({ strokes }: { strokes: Stroke[] }) {
  return (
    <svg viewBox="0 0 1000 1000" className="drawing" aria-hidden="true">
      <rect width="1000" height="1000" fill="#fff" />
      {(strokes ?? []).map((s, i) => {
        const pts: string[] = [];
        for (let k = 0; k + 1 < s.length; k += 2) pts.push(`${s[k]},${s[k + 1]}`);
        return pts.length === 1 ? (
          <circle key={i} cx={s[0]} cy={s[1]} r="6" fill="#111" />
        ) : (
          <polyline key={i} points={pts.join(' ')} fill="none" stroke="#111" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
        );
      })}
    </svg>
  );
}

export type { GameState };
