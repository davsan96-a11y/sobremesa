import { useState } from 'react';
import type { GameState, Ops } from '../lib/types';
import { QUIEN_QUESTIONS } from './banks';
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
 * ¿Quién lo dijo?: todos contestan en secreto la misma pregunta. Luego salen las respuestas una a una
 * y todos votan de quién es (el autor también, para disimular). Acertar: +2. Autor: +1 por cada
 * uno que no le pille.
 */
function round(state: GameState, n: number): Ops {
  const { item, used } = pickUnused(QUIEN_QUESTIONS, state.pub?.used);
  return { phase: 'play', round: n, stage: 'write', timer: null, pub: { q: item, used, in_play: playerIds(state) } };
}

/**
 * Empieza la votación. Los textos van al estado público en orden aleatorio; quién escribió cada uno
 * se guarda solo en lo privado del anfitrión (su móvil lo necesita para puntuar).
 */
function startVoting(state: GameState): Ops {
  const answers = entriesOf<string>(state, 'ans');
  const order = shuffle(answers.map((a) => a.player_id));
  const texts = order.map((id) => answers.find((a) => a.player_id === id)!.value);
  return {
    stage: 'vote_0',
    pub_merge: { texts, idx: 0, text: texts[0], order_count: order.length, awards: [], author: null },
    priv: { [state.players.find((p) => p.is_host)!.id]: { order } },
  };
}

function hostOrder(state: GameState): string[] {
  const host = state.players.find((p) => p.is_host)?.id;
  return (host && state.priv_all?.[host]?.order) || [];
}

function revealOne(state: GameState): Ops {
  const i: number = state.pub.idx;
  const author = hostOrder(state)[i];
  const votes = entriesOf<string>(state, `v${i}`).filter((v) => v.player_id !== author);
  const awards = votes.flatMap((v) =>
    v.value === author
      ? [{ player: v.player_id, points: 2, reason: 'le pilló' }]
      : [{ player: author, points: 1, reason: 'despistó a alguien' }],
  );
  return { ...awardOps(`show_${i}`, awards, {}), pub_merge: { awards, author, reveal: [`v${i}`] } };
}

export const quien: GameDef = {
  id: 'quien',
  icon: '🕵️',
  name: '¿Quién lo dijo?',
  desc: 'Adivina de quién es cada respuesta',
  howto:
    'Todos contestáis en secreto la misma pregunta (¿qué te llevarías a una isla desierta?). Después salen las respuestas una a una y votáis de quién es. Acertar: +2. Si no te pillan: +1 por cada despistado.',
  min: 3,
  rec: 4,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => {
    const i: number = s.pub.idx ?? 0;
    const n: number = s.pub.order_count ?? 0;
    if (s.stage.startsWith('show_') && i + 1 < n) {
      return { stage: `vote_${i + 1}`, pub_merge: { idx: i + 1, text: s.pub.texts[i + 1], awards: [], author: null, reveal: [] } };
    }
    return nextOrFinal(s, round);
  },
  auto: (s) => {
    const ids: string[] = s.pub.in_play ?? [];
    if (s.stage === 'write') {
      const done = submittedIds(s, 'ans');
      return ids.length && ids.every((id) => done.includes(id)) ? startVoting(s) : null;
    }
    if (s.stage.startsWith('vote_')) {
      const done = submittedIds(s, `v${s.pub.idx}`);
      return ids.every((id) => done.includes(id)) ? revealOne(s) : null;
    }
    return null;
  },
  View: QuienView,
};

/** ¿Es la última respuesta de la ronda? (para el texto del botón del anfitrión) */
export const quienHasMore = (s: GameState) =>
  s.stage.startsWith('show_') && (s.pub.idx ?? 0) + 1 < (s.pub.order_count ?? 0);

function QuienView({ state, submit, host }: ViewProps) {
  const inPlay: string[] = state.pub.in_play ?? [];
  const playing = inPlay.includes(state.me_id);
  const [txt, setTxt] = useState('');
  const mine = entriesOf<string>(state, 'ans').find((e) => e.player_id === state.me_id)?.value;

  if (state.stage === 'write') {
    if (!playing) return <Spectator />;
    return (
      <>
        <RoundTitle state={state} />
        <div className="card question-card">
          <p className="question-text" data-testid="question">
            {state.pub.q}
          </p>
        </div>
        {mine ? (
          <p className="center ready-msg">✅ Guardado: «{mine}»</p>
        ) : (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (txt.trim()) await submit('ans', txt.trim().slice(0, 120));
            }}
          >
            <textarea
              className="input textarea"
              value={txt}
              onChange={(e) => setTxt(e.target.value.slice(0, 120))}
              placeholder="Tu respuesta (nadie sabrá que es tuya… o sí)"
              aria-label="Tu respuesta"
              rows={3}
            />
            <button className="btn btn-primary" disabled={!txt.trim()}>
              Guardar
            </button>
          </form>
        )}
        <WhoIsDone state={state} kind="ans" ids={inPlay} />
        {state.is_host && (
          <button className="link" onClick={() => host(startVoting(state))}>
            Empezar a votar sin esperar a todos
          </button>
        )}
      </>
    );
  }

  const i: number = state.pub.idx ?? 0;
  const n: number = state.pub.order_count ?? 0;
  const kind = `v${i}`;
  const myVote = entriesOf<string>(state, kind).find((e) => e.player_id === state.me_id)?.value;
  const author = playerOf(state, state.pub.author);

  return (
    <>
      <RoundTitle state={state}> · respuesta {i + 1} de {n}</RoundTitle>
      <p className="center muted small">{state.pub.q}</p>
      <div className="card question-card">
        <p className="question-text" data-testid="answer-text">
          «{state.pub.text}»
        </p>
      </div>
      {state.stage.startsWith('show_') ? (
        <>
          <h1 className="title center" data-testid="author">
            Lo dijo {author?.emoji} {author?.name}
          </h1>
          <Awards state={state} />
        </>
      ) : playing ? (
        <>
          <p className="center">¿Quién lo dijo?</p>
          <div className="choice-grid">
            {state.players
              .filter((p) => inPlay.includes(p.id))
              .map((p) => (
                <button
                  key={p.id}
                  className={`btn btn-soft ${myVote === p.id ? 'is-picked' : ''}`}
                  onClick={() => submit(kind, p.id)}
                >
                  {p.emoji} {p.name}
                </button>
              ))}
          </div>
          <p className="center muted small">Si es la tuya, vota a otro para disimular.</p>
          <WhoIsDone state={state} kind={kind} ids={inPlay} />
          {state.is_host && (
            <button className="link" onClick={() => host(revealOne(state))}>
              Revelar ya
            </button>
          )}
        </>
      ) : (
        <Spectator text="Están votando…" />
      )}
    </>
  );
}
