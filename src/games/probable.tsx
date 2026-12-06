import type { GameState, Ops } from '../lib/types';
import { PROBABLE } from './banks2';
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
import { joinNames } from '../components/ui';

/**
 * ¿Quién es más probable que…?: todos votan en secreto a alguien de la mesa (también a sí mismos).
 * Se lleva el «premio» el más votado, y los que votaron como la mayoría suman +1.
 */
function round(state: GameState, n: number): Ops {
  const { item, used } = pickUnused(PROBABLE, state.pub?.used);
  return { phase: 'play', round: n, stage: 'vote', timer: null, pub: { q: item, used, in_play: playerIds(state) } };
}

function results(state: GameState): Ops {
  const votes = entriesOf<string>(state, 'vote');
  const counts: Record<string, number> = {};
  for (const v of votes) counts[v.value] = (counts[v.value] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(counts));
  let top = Object.keys(counts).filter((id) => counts[id] === max);
  // Con dos, si no coincidís no hay mayoría
  if ((state.pub.in_play ?? []).length === 2 && top.length > 1) top = [];
  const awards = votes.filter((v) => top.includes(v.value)).map((v) => ({ player: v.player_id, points: 1, reason: 'votó como la mayoría' }));
  return { ...awardOps('reveal', awards), pub_merge: { awards, counts, top, reveal: ['vote'] } };
}

export const probable: GameDef = {
  id: 'probable',
  icon: '🤭',
  name: '¿Quién es más probable…?',
  desc: 'Votad a alguien de la mesa',
  howto:
    'Sale una frase («¿Quién es más probable que se duerma en el sofá?») y todos votáis en secreto a alguien de la mesa (vale votarse a uno mismo). Se descubre quién se lleva más votos, y los que votaron como la mayoría suman +1. Con dos: si votáis a la misma persona, +1 cada uno.',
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
  View: ProbableView,
};

function ProbableView({ state, submit, host }: ViewProps) {
  const inPlay: string[] = state.pub.in_play ?? [];
  const myVote = entriesOf<string>(state, 'vote').find((e) => e.player_id === state.me_id)?.value;
  const question = (
    <div className="card question-card">
      <span className="label">¿Quién es más probable que…</span>
      <p className="question-text" data-testid="question">
        …{state.pub.q}?
      </p>
    </div>
  );

  if (state.stage === 'reveal') {
    const counts: Record<string, number> = state.pub.counts ?? {};
    const top: string[] = state.pub.top ?? [];
    const votes = entriesOf<string>(state, 'vote');
    const ranked = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    return (
      <>
        <RoundTitle state={state} />
        {question}
        <h1 className="title center" data-testid="probable-winner">
          {top.length
            ? `🏆 ${joinNames(top.map((id) => `${playerOf(state, id)?.emoji} ${playerOf(state, id)?.name}`))}`
            : Object.keys(counts).length
              ? '🤷 No habéis coincidido'
              : 'Nadie ha votado'}
        </h1>
        <div className="card rank-list">
          <span className="label">Votos</span>
          {ranked.map((id) => {
            const p = playerOf(state, id);
            const by = votes.filter((v) => v.value === id).map((v) => playerOf(state, v.player_id)?.name ?? '?');
            return (
              <div key={id} className={`rank-row ${top.includes(id) ? 'is-me' : ''}`}>
                <span className="rank-emoji">{p?.emoji}</span>
                <span className="rank-name">
                  {p?.name}
                  <span className="muted small"> · {joinNames(by)}</span>
                </span>
                <span className="rank-pts">{counts[id]}</span>
              </div>
            );
          })}
        </div>
        <Awards state={state} />
      </>
    );
  }

  if (!inPlay.includes(state.me_id)) return <Spectator />;
  return (
    <>
      <RoundTitle state={state} />
      {question}
      <div className="choice-grid">
        {state.players
          .filter((p) => inPlay.includes(p.id))
          .map((p) => (
            <button key={p.id} className={`btn btn-soft ${myVote === p.id ? 'is-picked' : ''}`} onClick={() => submit('vote', p.id)}>
              {p.emoji} {p.name}
              {p.id === state.me_id ? ' (tú)' : ''}
            </button>
          ))}
      </div>
      <p className="center muted small">El voto es secreto hasta que votéis todos.</p>
      <WhoIsDone state={state} kind="vote" ids={inPlay} />
      {state.is_host && (
        <button className="link" onClick={() => host(results(state))}>
          Ver resultados ya
        </button>
      )}
    </>
  );
}
