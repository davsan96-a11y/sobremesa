import type { GameState, Ops } from '../lib/types';
import { MAYORIA } from './banks2';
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
 * Mayoría manda: sale una pregunta con opciones y todos votan en secreto. Puntúan (+2) los que
 * votan lo mismo que la mayoría. Si hay empate arriba, puntúan todos los empatados.
 */
function round(state: GameState, n: number): Ops {
  const { item, used } = pickUnused(MAYORIA, state.pub?.used);
  return { phase: 'play', round: n, stage: 'vote', timer: null, pub: { q: item.q, o: item.o, used, in_play: playerIds(state) } };
}

/** Votos por opción y opciones ganadoras */
export function tally(n: number, votes: number[]) {
  const counts = Array.from({ length: n }, (_, i) => votes.filter((v) => v === i).length);
  const max = Math.max(0, ...counts);
  const top = max > 0 ? counts.flatMap((c, i) => (c === max ? [i] : [])) : [];
  return { counts, max, top };
}

function results(state: GameState): Ops {
  const votes = entriesOf<number>(state, 'vote');
  const t = tally(state.pub.o.length, votes.map((v) => v.value));
  const { counts } = t;
  // Con dos, si no coincidís no hay mayoría
  const top = (state.pub.in_play ?? []).length === 2 && t.top.length > 1 ? [] : t.top;
  const unanimous = votes.length > 1 && counts.filter((c) => c > 0).length === 1;
  const awards = votes
    .filter((v) => top.includes(v.value))
    .map((v) => ({ player: v.player_id, points: 2, reason: unanimous ? '¡unanimidad!' : 'con la mayoría' }));
  return { ...awardOps('reveal', awards), pub_merge: { awards, top, counts, reveal: ['vote'] } };
}

export const mayoria: GameDef = {
  id: 'mayoria',
  icon: '🗳️',
  name: 'Mayoría manda',
  desc: 'Piensa como el resto',
  howto:
    'Sale una pregunta («¿Playa o montaña?») y todos votáis en secreto. No se trata de lo que te gusta a ti, sino de acertar lo que votará la mayoría: los que coincidan con ella se llevan +2. Con dos: si coincidís, +2 cada uno.',
  min: 2,
  rec: 3,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s) => {
    if (s.stage !== 'vote') return null;
    const ids: string[] = s.pub.in_play ?? [];
    const done = submittedIds(s, 'vote');
    return ids.length && ids.every((id) => done.includes(id)) ? results(s) : null;
  },
  View: MayoriaView,
};

function MayoriaView({ state, submit, host }: ViewProps) {
  const inPlay: string[] = state.pub.in_play ?? [];
  const opts: string[] = state.pub.o ?? [];
  const myVote = entriesOf<number>(state, 'vote').find((e) => e.player_id === state.me_id)?.value;

  if (state.stage === 'reveal') {
    const votes = entriesOf<number>(state, 'vote');
    const counts: number[] = state.pub.counts ?? [];
    const total = Math.max(1, votes.length);
    const top: number[] = state.pub.top ?? [];
    return (
      <>
        <RoundTitle state={state} />
        <div className="card question-card">
          <p className="question-text">{state.pub.q}</p>
        </div>
        <div className="bars" data-testid="majority-bars">
          {opts.map((o, i) => (
            <div key={i} className={`bar-row ${top.includes(i) ? 'is-top' : ''}`}>
              <div className="bar-head">
                <b>{o}</b>
                <span className="muted small">
                  {counts[i] ?? 0} {counts[i] === 1 ? 'voto' : 'votos'}
                </span>
              </div>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${((counts[i] ?? 0) / total) * 100}%` }} />
              </div>
              <div className="chips-row">
                {votes
                  .filter((v) => v.value === i)
                  .map((v) => {
                    const p = playerOf(state, v.player_id);
                    return (
                      <span key={v.player_id} className="chip">
                        {p?.emoji} {p?.name}
                      </span>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
        <Awards state={state} />
      </>
    );
  }

  if (!inPlay.includes(state.me_id)) return <Spectator />;
  return (
    <>
      <RoundTitle state={state} />
      <div className="card question-card">
        <p className="question-text" data-testid="question">
          {state.pub.q}
        </p>
      </div>
      <p className="center muted small">¿Qué votará la mayoría?</p>
      <div className="opt-list">
        {opts.map((o, i) => (
          <button key={i} className={`btn btn-soft ${myVote === i ? 'is-picked' : ''}`} onClick={() => submit('vote', i)}>
            {o}
          </button>
        ))}
      </div>
      {myVote !== undefined && <p className="center muted small">Puedes cambiar tu voto hasta que voten todos.</p>}
      <WhoIsDone state={state} kind="vote" ids={inPlay} />
      {state.is_host && (
        <button className="link" onClick={() => host(results(state))}>
          Ver resultados ya
        </button>
      )}
    </>
  );
}
