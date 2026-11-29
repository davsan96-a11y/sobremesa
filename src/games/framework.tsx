import type { ComponentType, ReactNode } from 'react';
import type { Entry, GameId, GameState, Ops, Player, Session } from '../lib/types';
import { PlayerChip } from '../components/ui';

/**
 * Cada juego es una definición pura: qué pasa al empezar, qué pasa sola cuando se cumple algo
 * (todos han contestado, se acabó el tiempo…) y su pantalla. El móvil del anfitrión ejecuta `start`,
 * `auto` y `next` y manda el resultado con sbm_host_update; el servidor ignora pasos repetidos.
 */
export interface GameDef {
  id: GameId;
  icon: string;
  name: string;
  desc: string;
  howto: string;
  /** Mínimo de jugadores */
  min: number;
  /** Jugadores recomendados (a partir de) */
  rec: number;
  /** Usa el ajuste de rondas */
  usesRounds: boolean;
  start: (state: GameState) => Ops;
  /** Paso automático (solo en el móvil del anfitrión). `now` = hora del servidor */
  auto?: (state: GameState, now: number) => Ops | null;
  /** "Siguiente" del anfitrión desde la etapa de resultados */
  next: (state: GameState) => Ops;
  View: ComponentType<ViewProps>;
}

export interface ViewProps {
  state: GameState;
  session: Session;
  /** Enviar una respuesta en la ronda y etapa actuales */
  submit: (kind: string, value: unknown) => Promise<boolean>;
  /** Paso del anfitrión (con guarda de ronda/etapa) */
  host: (ops: Ops) => Promise<boolean>;
  now: () => number;
}

// ───────── Utilidades ─────────

export function shuffle<T>(a: readonly T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

/** Algo del banco que no haya salido aún en la partida (pub.used guarda los índices) */
export function pickUnused<T>(bank: readonly T[], used: number[] = []): { item: T; idx: number; used: number[] } {
  let free = bank.map((_, i) => i).filter((i) => !used.includes(i));
  if (free.length === 0) {
    free = bank.map((_, i) => i);
    used = [];
  }
  const idx = free[Math.floor(Math.random() * free.length)];
  return { item: bank[idx], idx, used: [...used, idx] };
}

/** Grupos de 2 (y uno de 3 si son impares) */
export function makeGroups(ids: string[]): string[][] {
  const s = shuffle(ids);
  const groups: string[][] = [];
  for (let i = 0; i + 1 < s.length; i += 2) groups.push([s[i], s[i + 1]]);
  if (s.length % 2 === 1) {
    if (groups.length) groups[groups.length - 1].push(s[s.length - 1]);
    else groups.push([s[0]]);
  }
  return groups;
}

/** Texto comparable: minúsculas, sin tildes ni signos, sin espacios de más ni artículo inicial */
export function norm(t: string) {
  return t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(el|la|los|las|un|una|unos|unas) /, '');
}

/** ¿Es la misma palabra? Ignora tildes, mayúsculas, artículo y plural (flor/flores, pie/pies) */
export function sameWord(a: string, b: string) {
  const forms = (x: string) => {
    const n = norm(x);
    const f = new Set([n]);
    if (n.length > 3 && n.endsWith('es')) f.add(n.slice(0, -2));
    if (n.length > 2 && n.endsWith('s')) f.add(n.slice(0, -1));
    return f;
  };
  const fa = forms(a);
  const na = norm(a);
  if (!na) return false;
  for (const x of forms(b)) if (fa.has(x)) return true;
  return false;
}

export const entriesOf = <T = any,>(state: GameState, kind: string): Entry<T>[] =>
  state.entries.filter((e) => e.kind === kind) as Entry<T>[];

export const submittedIds = (state: GameState, kind: string) =>
  state.submitted.filter((e) => e.kind === kind).map((e) => e.player_id);

export const playerOf = (state: GameState, id: string | null | undefined): Player | undefined =>
  id ? state.players.find((p) => p.id === id) : undefined;

export const playerIds = (state: GameState) => state.players.map((p) => p.id);

/** Ronda siguiente o final */
export function nextOrFinal(state: GameState, round: (state: GameState, n: number) => Ops): Ops {
  if (state.round >= state.settings.rounds) return { phase: 'final', stage: 'end', timer: null };
  return round(state, state.round + 1);
}

/** Ops de resultados: guarda los puntos y el resumen para enseñarlo */
export function awardOps(stage: string, awards: { player: string; points: number; reason: string }[], extra: any = {}): Ops {
  const nonzero = awards.filter((a) => a.points !== 0);
  return { stage, timer: null, points: nonzero, pub_merge: { awards: nonzero, ...extra } };
}

// ───────── Piezas de pantalla ─────────

export function RoundTitle({ state, children }: { state: GameState; children?: ReactNode }) {
  return (
    <p className="round-label">
      {state.settings.game === 'bomba' ? `Ronda ${state.round}` : `Ronda ${state.round} de ${state.settings.rounds}`}
      {children}
    </p>
  );
}

/** Quién ha contestado ya (chips encendidos) */
export function WhoIsDone({ state, kind, ids }: { state: GameState; kind: string; ids?: string[] }) {
  const done = submittedIds(state, kind);
  const list = ids ?? playerIds(state);
  return (
    <div className="who-done">
      <p className="center muted small" data-testid="done-count">
        {list.filter((id) => done.includes(id)).length} de {list.length} listos
      </p>
      <div className="chips-row center-chips">
        {list.map((id) => {
          const p = playerOf(state, id);
          return p ? <PlayerChip key={id} p={p} me={state.me_id} state={done.includes(id) ? 'on' : 'off'} /> : null;
        })}
      </div>
    </div>
  );
}

/** Puntos que se acaban de repartir */
export function Awards({ state }: { state: GameState }) {
  const awards: { player: string; points: number; reason: string }[] = state.pub?.awards ?? [];
  if (!awards.length) return <p className="center muted">Nadie suma puntos esta vez.</p>;
  const byPlayer = new Map<string, { points: number; reasons: string[] }>();
  for (const a of awards) {
    const e = byPlayer.get(a.player) ?? { points: 0, reasons: [] };
    e.points += a.points;
    if (a.reason && !e.reasons.includes(a.reason)) e.reasons.push(a.reason);
    byPlayer.set(a.player, e);
  }
  const rows = [...byPlayer.entries()].sort((a, b) => b[1].points - a[1].points);
  return (
    <div className="card rank-list" data-testid="awards">
      <span className="label">Puntos de esta ronda</span>
      {rows.map(([id, e]) => {
        const p = playerOf(state, id);
        return (
          <div key={id} className={`rank-row award-row ${id === state.me_id ? 'is-me' : ''}`}>
            <span className="rank-emoji">{p?.emoji}</span>
            <span className="rank-name">
              {p?.name}
              <span className="muted small"> · {e.reasons.join(', ')}</span>
            </span>
            <span className={`rank-pts ${e.points < 0 ? 'neg' : ''}`}>
              {e.points > 0 ? '+' : ''}
              {e.points}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function Spectator({ text = 'Esta ronda la miras; juegas en la siguiente.' }: { text?: string }) {
  return (
    <div className="center-block">
      <div className="big-emoji">👀</div>
      <p className="center muted">{text}</p>
    </div>
  );
}
