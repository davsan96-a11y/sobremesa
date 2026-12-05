import { useEffect, useRef, useState } from 'react';
import type { GameState, Ops } from '../lib/types';
import { beep, vibrate } from '../lib/sound';
import { BOMBA_WORDS } from './banks';
import { checkChain, lastSyllable } from './syllable';
import {
  Awards,
  RoundTitle,
  awardOps,
  entriesOf,
  nextOrFinal,
  pickUnused,
  playerIds,
  playerOf,
  type GameDef,
  type ViewProps,
} from './framework';

/**
 * Palabra encadenada contra reloj: por turnos, cada uno escribe en su móvil una palabra que empiece
 * por la última sílaba de la anterior, con pocos segundos. Al que se le acaba el tiempo: −1, y los
 * demás +1. Cada ronda es una cadena nueva.
 */
const turnMs = (s: GameState) => (s.settings.chain_s ?? 8) * 1000;
/** Margen para que la palabra enviada en el último instante llegue al anfitrión */
const GRACE_MS = 900;

function round(state: GameState, n: number): Ops {
  const ids = playerIds(state);
  const shift = (n - 1) % ids.length;
  const order = [...ids.slice(shift), ...ids.slice(0, shift)];
  const { item, used } = pickUnused(BOMBA_WORDS, state.pub?.used);
  const first = turnMs(state) + 3000; // el primero tiene 3 s más para situarse
  return {
    phase: 'play',
    round: n,
    stage: 't_0',
    timer: { min_ms: first, max_ms: first },
    pub: { order, idx: 0, cur: order[0], chain: [{ p: null, w: item }], need: lastSyllable(item), used },
  };
}

function advance(state: GameState, word: string): Ops {
  const order: string[] = state.pub.order;
  const idx: number = state.pub.idx;
  const next = order[(idx + 1) % order.length];
  const ms = turnMs(state);
  return {
    stage: `t_${idx + 1}`,
    timer: { min_ms: ms, max_ms: ms },
    pub_merge: { idx: idx + 1, cur: next, chain: [...state.pub.chain, { p: state.pub.cur, w: word }], need: lastSyllable(word) },
  };
}

function timeUp(state: GameState): Ops {
  const loser: string = state.pub.cur;
  const awards = (state.pub.order as string[]).map((id) =>
    id === loser ? { player: id, points: -1, reason: '⏰ se quedó en blanco' } : { player: id, points: 1, reason: 'sobrevivió' },
  );
  return { ...awardOps('reveal', awards), pub_merge: { awards, loser } };
}

export const cadena: GameDef = {
  id: 'cadena',
  icon: '⛓️',
  name: 'Palabra encadenada',
  desc: 'Contra reloj, cada uno en su móvil',
  howto:
    'Por turnos, cada uno escribe en su móvil una palabra que empiece por la última sílaba de la anterior (casa → saco → coche…). Tienes pocos segundos. Si se te acaba el tiempo: −1, y los demás +1. No se pueden repetir palabras.',
  min: 2,
  rec: 3,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s, now) => {
    if (!s.stage.startsWith('t_')) return null;
    const idx: number = s.pub.idx;
    const entry = entriesOf<string>(s, `w${idx}`).find((e) => e.player_id === s.pub.cur);
    const used = (s.pub.chain as { w: string }[]).map((c) => c.w);
    if (entry && !checkChain(entry.value, s.pub.need, used)) return advance(s, entry.value);
    if (s.deadline && now >= s.deadline + GRACE_MS) return timeUp(s);
    return null;
  },
  View: CadenaView,
};

function CadenaView({ state, submit, now }: ViewProps) {
  const chain: { p: string | null; w: string }[] = state.pub.chain ?? [];
  const cur = playerOf(state, state.pub.cur);
  const mine = state.pub.cur === state.me_id;
  const need: string = state.pub.need ?? '';
  const [txt, setTxt] = useState('');
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const [msLeft, setMsLeft] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const lastSec = useRef(-1);

  useEffect(() => {
    setTxt('');
    setErr('');
    setSent(false);
    if (mine) input.current?.focus();
  }, [state.stage, mine]);

  useEffect(() => {
    if (!state.stage.startsWith('t_') || !state.deadline) return;
    const t = window.setInterval(() => {
      const l = Math.max(0, state.deadline! - now());
      setMsLeft(l);
      const sec = Math.ceil(l / 1000);
      if (mine && sec !== lastSec.current && sec <= 3 && sec > 0) {
        lastSec.current = sec;
        if (state.settings.sound) beep(880, 60, 0.2);
        vibrate(30);
      }
    }, 100);
    return () => window.clearInterval(t);
  }, [state.stage, state.deadline, now, mine, state.settings.sound]);

  const last = chain[chain.length - 1];
  const recent = chain.slice(-6);

  if (state.stage === 'reveal') {
    const loser = playerOf(state, state.pub.loser);
    return (
      <>
        <RoundTitle state={state} />
        <div className="center-block">
          <div className="big-emoji">⏰</div>
          <h1 className="title center" data-testid="chain-loser">
            ¡A {loser?.emoji} {loser?.name} se le acabó el tiempo!
          </h1>
          <p className="center muted">Tenía que empezar por «{need.toUpperCase()}»</p>
        </div>
        <div className="card">
          <span className="label">La cadena ({chain.length} palabras)</span>
          <p className="chain-text" data-testid="chain">
            {chain.map((c) => c.w).join(' → ')}
          </p>
        </div>
        <Awards state={state} />
      </>
    );
  }

  const secs = Math.ceil(msLeft / 1000);
  const pct = Math.min(100, (msLeft / ((state.settings.chain_s ?? 8) * 1000)) * 100);
  return (
    <>
      <RoundTitle state={state}> · palabra {chain.length}</RoundTitle>
      <div className="chain-recent">
        {recent.map((c, i) => (
          <span key={i} className={`chain-word ${i === recent.length - 1 ? 'is-last' : ''}`}>
            {c.w}
          </span>
        ))}
      </div>
      <div className="timer-track">
        <div className={`timer-fill ${secs <= 3 ? 'is-hot' : ''}`} style={{ width: `${pct}%` }} />
      </div>
      {mine ? (
        <>
          <h1 className="title center">¡Te toca!</h1>
          <p className="center">
            Después de <b>{last?.w}</b>, una palabra que empiece por
          </p>
          <p className="center big-theme" data-testid="need">
            {need.toUpperCase()}…
          </p>
          <form
            className="answer-row"
            onSubmit={async (e) => {
              e.preventDefault();
              const w = txt.trim();
              const bad = checkChain(w, need, chain.map((c) => c.w));
              if (bad) {
                setErr(bad);
                return;
              }
              setSent(true);
              const ok = await submit(`w${state.pub.idx}`, w.slice(0, 30));
              if (!ok) setSent(false);
            }}
          >
            <input
              ref={input}
              className="input"
              value={txt}
              onChange={(e) => {
                setTxt(e.target.value);
                setErr('');
              }}
              placeholder={`${need}…`}
              aria-label="Tu palabra"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={30}
              disabled={sent}
            />
            <button className="btn btn-primary" disabled={!txt.trim() || sent}>
              Enviar
            </button>
          </form>
          {err && <p className="center error-text" data-testid="chain-error">{err}</p>}
          <p className="center mono big-count">{secs} s</p>
        </>
      ) : (
        <>
          <h1 className="title center" data-testid="chain-turn">
            Le toca a {cur?.emoji} {cur?.name}
          </h1>
          <p className="center">
            Tiene que empezar por <b>«{need.toUpperCase()}»</b>
          </p>
          <p className="center mono big-count">{secs} s</p>
        </>
      )}
    </>
  );
}
