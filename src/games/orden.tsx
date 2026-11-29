import { useState } from 'react';
import type { GameState, Ops } from '../lib/types';
import { ORDEN_CHALLENGES } from './banks';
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
 * Reto del orden: sale una pregunta (¿qué número de pie calzas?) y cada uno escribe su número en
 * secreto. Luego, SIN HABLAR, os ponéis en fila de menor a mayor y el anfitrión marca el orden en que
 * estáis. Cada uno bien colocado: +2. Si toda la fila está bien: +3 para todos.
 */
function round(state: GameState, n: number): Ops {
  const { item, used } = pickUnused(ORDEN_CHALLENGES, state.pub?.used);
  return { phase: 'play', round: n, stage: 'input', timer: null, pub: { ch: item, used, in_play: playerIds(state) } };
}

function parseNum(t: string): number | null {
  const v = Number(t.trim().replace(',', '.'));
  return t.trim() && Number.isFinite(v) ? v : null;
}

/** Resultado de la fila que ha marcado el anfitrión */
function judge(state: GameState, order: string[]): Ops {
  const vals = new Map(entriesOf<number>(state, 'val').map((e) => [e.player_id, Number(e.value)]));
  const line = order.filter((id) => vals.has(id));
  const sorted = [...line].map((id) => vals.get(id)!).sort((a, b) => a - b);
  const ok = line.map((id, i) => vals.get(id) === sorted[i]);
  const perfect = ok.length > 0 && ok.every(Boolean);
  const awards = line.flatMap((id, i) => [
    ...(ok[i] ? [{ player: id, points: 2, reason: 'bien colocado' }] : []),
    ...(perfect ? [{ player: id, points: 3, reason: '¡fila perfecta!' }] : []),
  ]);
  return {
    ...awardOps('reveal', awards, {}),
    pub_merge: { line, ok, perfect, awards, values: Object.fromEntries(vals), reveal: ['val'] },
  };
}

export const orden: GameDef = {
  id: 'orden',
  icon: '📏',
  name: 'Reto del orden',
  desc: 'Poneos en fila sin hablar',
  howto:
    'Sale una pregunta con respuesta numérica (¿qué pie calzas?). Cada uno escribe su número en secreto. Después, sin hablar, os ponéis en fila de menor a mayor y el anfitrión marca el orden. +2 por cada uno bien colocado y +3 a todos si la fila es perfecta.',
  min: 2,
  rec: 3,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s) => {
    if (s.stage !== 'input') return null;
    const ids: string[] = s.pub.in_play ?? [];
    const done = submittedIds(s, 'val');
    return ids.length && ids.every((id) => done.includes(id)) ? { stage: 'line' } : null;
  },
  View: OrdenView,
};

function OrdenView({ state, submit, host }: ViewProps) {
  const ch = state.pub.ch as { q: string; unit?: string; hint?: string };
  const mine = entriesOf<number>(state, 'val').find((e) => e.player_id === state.me_id)?.value;
  const [txt, setTxt] = useState('');
  const [order, setOrder] = useState<string[]>([]);
  const inPlay: string[] = state.pub.in_play ?? [];
  const playing = inPlay.includes(state.me_id);

  if (state.stage === 'reveal') {
    const line: string[] = state.pub.line ?? [];
    const ok: boolean[] = state.pub.ok ?? [];
    const values: Record<string, number> = state.pub.values ?? {};
    return (
      <>
        <RoundTitle state={state} />
        <p className="center">{ch.q}</p>
        <h1 className="title center" data-testid="orden-verdict">
          {state.pub.perfect ? '🏆 ¡Fila perfecta!' : `${ok.filter(Boolean).length} de ${line.length} bien colocados`}
        </h1>
        <ol className="card line-list" data-testid="orden-line">
          {line.map((id, i) => {
            const p = playerOf(state, id);
            return (
              <li key={id} className={ok[i] ? 'is-ok' : 'is-bad'}>
                <span>
                  {p?.emoji} {p?.name}
                </span>
                <b className="mono">
                  {values[id]}
                  {ch.unit ? ` ${ch.unit}` : ''}
                </b>
                <span>{ok[i] ? '✅' : '❌'}</span>
              </li>
            );
          })}
        </ol>
        <Awards state={state} />
      </>
    );
  }

  if (state.stage === 'line') {
    const rest = inPlay.filter((id) => !order.includes(id));
    return (
      <>
        <RoundTitle state={state} />
        <h1 className="title center">🤐 ¡A la fila sin hablar!</h1>
        <p className="center">
          De <b>menor a mayor</b>: {ch.q.toLowerCase()}
        </p>
        {state.is_host ? (
          <>
            <p className="center muted small">Toca a cada uno en el orden en que están en la fila (de menor a mayor).</p>
            <ol className="card line-list">
              {order.map((id) => {
                const p = playerOf(state, id);
                return (
                  <li key={id}>
                    <span>
                      {p?.emoji} {p?.name}
                    </span>
                  </li>
                );
              })}
            </ol>
            <div className="choice-grid">
              {rest.map((id) => {
                const p = playerOf(state, id);
                return (
                  <button key={id} className="btn btn-soft" onClick={() => setOrder((o) => [...o, id])}>
                    {p?.emoji} {p?.name}
                  </button>
                );
              })}
            </div>
            <div className="row-between">
              <button className="link" onClick={() => setOrder([])} disabled={!order.length}>
                Empezar de nuevo
              </button>
              <button className="btn btn-primary btn-inline" disabled={rest.length > 0} onClick={() => host(judge(state, order))}>
                Comprobar la fila
              </button>
            </div>
          </>
        ) : (
          <p className="center muted waiting-dots">Cuando estéis colocados, el anfitrión marca la fila</p>
        )}
      </>
    );
  }

  if (!playing) return <Spectator />;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = parseNum(txt);
    if (v !== null) await submit('val', v);
  };

  return (
    <>
      <RoundTitle state={state} />
      <p className="center big-theme" data-testid="challenge">
        {ch.q}
      </p>
      {ch.hint && <p className="center muted small">{ch.hint}</p>}
      {mine !== undefined ? (
        <p className="center ready-msg">
          ✅ Has puesto {mine}
          {ch.unit ? ` ${ch.unit}` : ''}. ¡No se lo digas a nadie!
        </p>
      ) : (
        <form className="stack" onSubmit={send}>
          <input
            className="input input-answer"
            inputMode="decimal"
            value={txt}
            onChange={(e) => setTxt(e.target.value.replace(/[^0-9.,-]/g, '').slice(0, 10))}
            aria-label="Tu número"
            placeholder="0"
            autoFocus
          />
          <button className="btn btn-primary" disabled={parseNum(txt) === null}>
            Enviar en secreto
          </button>
        </form>
      )}
      <WhoIsDone state={state} kind="val" ids={inPlay} />
      {state.is_host && (
        <button className="link" onClick={() => host({ stage: 'line', pub_merge: { in_play: submittedIds(state, 'val') } })}>
          Seguir sin esperar a todos
        </button>
      )}
    </>
  );
}
