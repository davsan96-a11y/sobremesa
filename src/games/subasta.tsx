import type { GameState, Ops } from '../lib/types';
import { SUBASTA } from './banks2';
import { useSecondsLeft } from '../components/ui';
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
  shuffle,
  submittedIds,
  type GameDef,
  type ViewProps,
} from './framework';

/**
 * Subasta de preguntas: primero solo se ve el tema y cada uno apuesta de 1 a 5 puntos según lo
 * seguro que esté. Luego sale la pregunta con 4 opciones y 20 segundos. Aciertas: +apuesta.
 * Fallas o no contestas: −apuesta. La pregunta la guarda el móvil del anfitrión hasta que se apuesta.
 */
export const BETS = [1, 2, 3, 4, 5];
const ASK_MS = 20000;
const hostId = (s: GameState) => s.players.find((p) => p.is_host)!.id;

function round(state: GameState, n: number): Ops {
  const { item, used } = pickUnused(SUBASTA, state.pub?.used);
  const opts = shuffle([item.a, ...item.o]);
  return {
    phase: 'play',
    round: n,
    stage: 'bet',
    timer: null,
    pub: { c: item.c, used, in_play: playerIds(state) },
    priv: { [hostId(state)]: { q: item.q, opts, a: opts.indexOf(item.a) } },
  };
}

function ask(state: GameState): Ops {
  const p = state.priv_all?.[hostId(state)] ?? {};
  return { stage: 'ask', timer: { min_ms: ASK_MS, max_ms: ASK_MS }, pub_merge: { q: p.q, opts: p.opts, reveal: ['bet'] } };
}

function results(state: GameState): Ops {
  const correct: number = state.priv_all?.[hostId(state)]?.a ?? -1;
  const bets = entriesOf<number>(state, 'bet');
  const answers = entriesOf<number>(state, 'ans');
  const awards = (state.pub.in_play as string[]).flatMap((id) => {
    const bet = bets.find((b) => b.player_id === id)?.value;
    if (!bet) return [];
    const a = answers.find((x) => x.player_id === id);
    if (a && a.value === correct) return [{ player: id, points: bet, reason: `acertó (apostó ${bet})` }];
    return [{ player: id, points: -bet, reason: a ? `falló (apostó ${bet})` : `no contestó (apostó ${bet})` }];
  });
  return { ...awardOps('reveal', awards), pub_merge: { awards, correct, reveal: ['bet', 'ans'] } };
}

export const subasta: GameDef = {
  id: 'subasta',
  icon: '🔨',
  name: 'Subasta de preguntas',
  desc: 'Apuesta antes de ver la pregunta',
  howto:
    'Primero solo veis el tema («🔬 Ciencia») y cada uno apuesta de 1 a 5 puntos. Luego sale la pregunta con 4 opciones y 20 segundos. Si aciertas, ganas lo apostado; si fallas o no contestas, lo pierdes.',
  min: 2,
  rec: 3,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s, now) => {
    const ids: string[] = s.pub.in_play ?? [];
    if (s.stage === 'bet') {
      const done = submittedIds(s, 'bet');
      return ids.length && ids.every((id) => done.includes(id)) ? ask(s) : null;
    }
    if (s.stage === 'ask') {
      const done = submittedIds(s, 'ans');
      const bettors = submittedIds(s, 'bet');
      const all = ids.filter((id) => bettors.includes(id)).every((id) => done.includes(id));
      return all || (s.deadline && now >= s.deadline + 500) ? results(s) : null;
    }
    return null;
  },
  View: SubastaView,
};

function SubastaView({ state, submit, host, now }: ViewProps) {
  const inPlay: string[] = state.pub.in_play ?? [];
  const playing = inPlay.includes(state.me_id);
  const myBet = entriesOf<number>(state, 'bet').find((e) => e.player_id === state.me_id)?.value;
  const myAns = entriesOf<number>(state, 'ans').find((e) => e.player_id === state.me_id)?.value;
  const left = useSecondsLeft(state.stage === 'ask' ? state.deadline : null, now);
  const topic = (
    <p className="center big-theme" data-testid="topic">
      {state.pub.c}
    </p>
  );

  if (state.stage === 'bet') {
    if (!playing) return <Spectator />;
    return (
      <>
        <RoundTitle state={state} />
        <p className="center muted">El tema de la pregunta es…</p>
        {topic}
        <p className="center">¿Cuántos puntos te juegas?</p>
        <div className="bet-grid" data-testid="bets">
          {BETS.map((b) => (
            <button key={b} className={`btn btn-soft ${myBet === b ? 'is-picked' : ''}`} onClick={() => submit('bet', b)}>
              {b}
            </button>
          ))}
        </div>
        <p className="center muted small">Si aciertas los ganas; si fallas, los pierdes.</p>
        <WhoIsDone state={state} kind="bet" ids={inPlay} />
        {state.is_host && (
          <button className="link" onClick={() => host(ask(state))}>
            Sacar la pregunta sin esperar a todos
          </button>
        )}
      </>
    );
  }

  const opts: string[] = state.pub.opts ?? [];
  const bets = entriesOf<number>(state, 'bet');

  if (state.stage === 'reveal') {
    const answers = entriesOf<number>(state, 'ans');
    return (
      <>
        <RoundTitle state={state} />
        {topic}
        <div className="card question-card">
          <p className="question-text">{state.pub.q}</p>
        </div>
        <div className="opt-list" data-testid="subasta-reveal">
          {opts.map((o, i) => (
            <div key={i} className={`card opt-card ${i === state.pub.correct ? 'is-real' : ''}`}>
              <b>
                {i === state.pub.correct ? '✅ ' : ''}
                {o}
              </b>
              <span className="muted small">
                {answers
                  .filter((a) => a.value === i)
                  .map((a) => `${playerOf(state, a.player_id)?.emoji} ${playerOf(state, a.player_id)?.name}`)
                  .join(' · ')}
              </span>
            </div>
          ))}
        </div>
        <Awards state={state} />
      </>
    );
  }

  // ask
  const bettor = playing && myBet !== undefined;
  return (
    <>
      <RoundTitle state={state}> · {state.pub.c}</RoundTitle>
      <p className="center mono big-count" data-testid="ask-left">
        {left} s
      </p>
      <div className="card question-card">
        <p className="question-text" data-testid="question">
          {state.pub.q}
        </p>
      </div>
      {bettor ? (
        <>
          <p className="center muted small">Te juegas {myBet} {myBet === 1 ? 'punto' : 'puntos'}</p>
          <div className="opt-list" data-testid="subasta-options">
            {opts.map((o, i) => (
              <button
                key={i}
                className={`btn btn-soft ${myAns === i ? 'is-picked' : ''}`}
                disabled={myAns !== undefined || left <= 0}
                onClick={() => submit('ans', i)}
              >
                {o}
              </button>
            ))}
          </div>
          {myAns !== undefined && <p className="center ready-msg">✅ Respuesta guardada</p>}
        </>
      ) : (
        <Spectator text="No has apostado en esta ronda: miras." />
      )}
      <div className="chips-row center-chips">
        {bets.map((b) => (
          <span key={b.player_id} className="chip">
            {playerOf(state, b.player_id)?.emoji} {playerOf(state, b.player_id)?.name}: {b.value}
          </span>
        ))}
      </div>
      <WhoIsDone state={state} kind="ans" ids={inPlay.filter((id) => bets.some((b) => b.player_id === id))} />
      {state.is_host && (
        <button className="link" onClick={() => host(results(state))}>
          Revelar ya
        </button>
      )}
    </>
  );
}
