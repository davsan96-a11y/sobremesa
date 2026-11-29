import type { GameState, Ops } from '../lib/types';
import { TRUTHS } from './banks';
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
 * ¿Mentira o verdad?: por turnos, uno lee en voz alta una frase curiosa. Solo su móvil sabe si es
 * verdad o mentira. Los demás votan. Acertar: +2. El lector: +1 por cada uno que se equivoque.
 */
function round(state: GameState, n: number): Ops {
  const ids = playerIds(state);
  const reader = ids[(n - 1) % ids.length];
  const { item, used } = pickUnused(TRUTHS, state.pub?.used);
  return {
    phase: 'play',
    round: n,
    stage: 'vote',
    timer: null,
    priv: { [reader]: { text: item.t, truth: item.v } },
    pub: { reader, used, voters: ids.filter((id) => id !== reader) },
  };
}

function results(state: GameState): Ops {
  const reader: string = state.pub.reader;
  const truth = Boolean(state.priv_all?.[reader]?.truth);
  const text = state.priv_all?.[reader]?.text ?? '';
  const votes = entriesOf<boolean>(state, 'vote');
  const awards = votes.flatMap((v) =>
    v.value === truth
      ? [{ player: v.player_id, points: 2, reason: 'acertó' }]
      : [{ player: reader, points: 1, reason: 'engañó a alguien' }],
  );
  return { ...awardOps('reveal', awards, {}), pub_merge: { awards, text, truth, reveal: ['vote'] } };
}

export const mentira: GameDef = {
  id: 'mentira',
  icon: '🤥',
  name: '¿Mentira o verdad?',
  desc: 'Pon cara de póker',
  howto:
    'Por turnos, a uno le sale una frase curiosa y solo él sabe si es verdad o mentira. La lee en voz alta (con cara de póker) y los demás votan. Acertar: +2. El que lee: +1 por cada uno que engañe.',
  min: 2,
  rec: 3,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s) => {
    if (s.stage !== 'vote') return null;
    const voters: string[] = s.pub.voters ?? [];
    const done = submittedIds(s, 'vote');
    return voters.length && voters.every((id) => done.includes(id)) ? results(s) : null;
  },
  View: MentiraView,
};

function MentiraView({ state, submit, host }: ViewProps) {
  const reader = playerOf(state, state.pub.reader);
  const isReader = state.pub.reader === state.me_id;
  const voters: string[] = state.pub.voters ?? [];
  const myVote = entriesOf<boolean>(state, 'vote').find((e) => e.player_id === state.me_id)?.value;

  if (state.stage === 'reveal') {
    const votes = entriesOf<boolean>(state, 'vote');
    return (
      <>
        <RoundTitle state={state} />
        <p className="center muted">
          {reader?.emoji} {reader?.name} leyó:
        </p>
        <div className="card question-card">
          <p className="question-text">«{state.pub.text}»</p>
        </div>
        <h1 className={`title center verdict ${state.pub.truth ? 'is-true' : 'is-false'}`} data-testid="verdict">
          {state.pub.truth ? '✅ ¡Es VERDAD!' : '🤥 ¡Es MENTIRA!'}
        </h1>
        <div className="chips-row center-chips">
          {votes.map((v) => {
            const p = playerOf(state, v.player_id);
            return (
              <span key={v.player_id} className={`chip ${v.value === state.pub.truth ? 'chip-on' : 'chip-off'}`}>
                {p?.emoji} {p?.name}: {v.value ? 'verdad' : 'mentira'}
              </span>
            );
          })}
        </div>
        <Awards state={state} />
      </>
    );
  }

  if (isReader) {
    const priv = state.my_priv as { text: string; truth: boolean } | null;
    return (
      <>
        <RoundTitle state={state} />
        <h1 className="title center">📢 Te toca leer</h1>
        <div className="card question-card">
          <p className="question-text" data-testid="statement">
            «{priv?.text}»
          </p>
        </div>
        <p className={`center verdict-small ${priv?.truth ? 'is-true' : 'is-false'}`} data-testid="secret-truth">
          (Solo tú lo sabes: es {priv?.truth ? 'VERDAD' : 'MENTIRA'})
        </p>
        <p className="center muted small">Léela en voz alta con cara de póker… y aguanta las preguntas.</p>
        <WhoIsDone state={state} kind="vote" ids={voters} />
        {state.is_host && (
          <button className="link" onClick={() => host(results(state))}>
            Revelar ya
          </button>
        )}
      </>
    );
  }

  if (!voters.includes(state.me_id)) return <Spectator />;

  return (
    <>
      <RoundTitle state={state} />
      <p className="center">
        {reader?.emoji} <b>{reader?.name}</b> va a leer una frase…
      </p>
      <h1 className="title center">¿Verdad o mentira?</h1>
      <div className="tf-grid">
        <button className={`btn tf-true ${myVote === true ? 'is-picked' : ''}`} onClick={() => submit('vote', true)}>
          ✅ Verdad
        </button>
        <button className={`btn tf-false ${myVote === false ? 'is-picked' : ''}`} onClick={() => submit('vote', false)}>
          🤥 Mentira
        </button>
      </div>
      {myVote !== undefined && <p className="center muted small">Puedes cambiar tu voto hasta que voten todos.</p>}
      <WhoIsDone state={state} kind="vote" ids={voters} />
      {state.is_host && (
        <button className="link" onClick={() => host(results(state))}>
          Revelar ya
        </button>
      )}
    </>
  );
}
