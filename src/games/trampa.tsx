import { useState } from 'react';
import type { GameState, Ops } from '../lib/types';
import { TRAMPA } from './banks2';
import {
  Awards,
  RoundTitle,
  Spectator,
  WhoIsDone,
  awardOps,
  entriesOf,
  nextOrFinal,
  norm,
  pickUnused,
  playerIds,
  playerOf,
  shuffle,
  submittedIds,
  type GameDef,
  type ViewProps,
} from './framework';

/**
 * Respuesta trampa: sale una pregunta rara. Cada uno se inventa una respuesta creíble; se mezclan con
 * la verdadera y todos votan cuál creen que es la buena. Acertar: +2. Por cada uno que caiga en tu
 * trampa: +1. Si escribes la respuesta de verdad: +2 (¡la sabías!).
 * La respuesta verdadera solo la tiene el móvil del anfitrión hasta el final.
 */
const hostId = (s: GameState) => s.players.find((p) => p.is_host)!.id;

function round(state: GameState, n: number): Ops {
  const { item, used } = pickUnused(TRAMPA, state.pub?.used);
  return {
    phase: 'play',
    round: n,
    stage: 'write',
    timer: null,
    pub: { q: item.q, used, in_play: playerIds(state) },
    priv: { [hostId(state)]: { a: item.a } },
  };
}

/** ¿Es (casi) la respuesta de verdad? */
export const sameAnswer = (a: string, b: string) => {
  const x = norm(a);
  const y = norm(b);
  return !!x && (x === y || (x.length >= 5 && y.startsWith(x)) || (y.length >= 5 && x.startsWith(y)));
};

function startVoting(state: GameState): Ops {
  const real: string = state.priv_all?.[hostId(state)]?.a ?? '';
  const fakes = entriesOf<string>(state, 'fake');
  const knew = fakes.filter((f) => sameAnswer(f.value, real)).map((f) => f.player_id);
  // Respuestas iguales se juntan en una sola opción con varios autores
  const opts: { text: string; owners: string[] }[] = [];
  for (const f of fakes) {
    if (knew.includes(f.player_id)) continue;
    const same = opts.find((o) => norm(o.text) === norm(f.value));
    if (same) same.owners.push(f.player_id);
    else opts.push({ text: f.value, owners: [f.player_id] });
  }
  opts.push({ text: real, owners: [] });
  const mixed = shuffle(opts);
  return {
    stage: 'vote',
    pub_merge: { opts: mixed.map((o) => o.text), knew },
    priv: { [hostId(state)]: { a: real, owners: mixed.map((o) => o.owners), real: mixed.findIndex((o) => o.owners.length === 0) } },
  };
}

function results(state: GameState): Ops {
  const priv = state.priv_all?.[hostId(state)] ?? {};
  const owners: string[][] = priv.owners ?? [];
  const realIdx: number = priv.real ?? -1;
  const votes = entriesOf<number>(state, 'vote');
  const awards: { player: string; points: number; reason: string }[] = (state.pub.knew ?? []).map((id: string) => ({
    player: id,
    points: 2,
    reason: '¡la sabía!',
  }));
  for (const v of votes) {
    if (v.value === realIdx) awards.push({ player: v.player_id, points: 2, reason: 'acertó' });
    else for (const o of owners[v.value] ?? []) if (o !== v.player_id) awards.push({ player: o, points: 1, reason: 'coló su trampa' });
  }
  return { ...awardOps('reveal', awards), pub_merge: { awards, real: realIdx, owners, answer: priv.a, reveal: ['vote', 'fake'] } };
}

export const trampa: GameDef = {
  id: 'trampa',
  icon: '🪤',
  name: 'Respuesta trampa',
  desc: 'Inventa y engaña',
  howto:
    'Sale una pregunta rara («¿Qué es un ósculo?»). Cada uno se inventa una respuesta que suene creíble. Se mezclan con la de verdad y votáis cuál es la buena. Acertar: +2. Por cada uno que caiga en tu trampa: +1.',
  min: 3,
  rec: 4,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s) => {
    const ids: string[] = s.pub.in_play ?? [];
    if (s.stage === 'write') {
      const done = submittedIds(s, 'fake');
      return ids.length && ids.every((id) => done.includes(id)) ? startVoting(s) : null;
    }
    if (s.stage === 'vote') {
      // Quien escribió la respuesta de verdad ya cobra y no vota
      const voters = ids.filter((id) => !(s.pub.knew ?? []).includes(id));
      const done = submittedIds(s, 'vote');
      return voters.every((id) => done.includes(id)) ? results(s) : null;
    }
    return null;
  },
  View: TrampaView,
};

function TrampaView({ state, submit, host }: ViewProps) {
  const inPlay: string[] = state.pub.in_play ?? [];
  const playing = inPlay.includes(state.me_id);
  const [txt, setTxt] = useState('');
  const mine = entriesOf<string>(state, 'fake').find((e) => e.player_id === state.me_id)?.value;
  const question = (
    <div className="card question-card">
      <p className="question-text" data-testid="question">
        {state.pub.q}
      </p>
    </div>
  );

  if (state.stage === 'write') {
    if (!playing) return <Spectator />;
    return (
      <>
        <RoundTitle state={state} />
        {question}
        {mine ? (
          <p className="center ready-msg">✅ Tu trampa: «{mine}»</p>
        ) : (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (txt.trim()) await submit('fake', txt.trim().slice(0, 90));
            }}
          >
            <textarea
              className="input textarea"
              value={txt}
              onChange={(e) => setTxt(e.target.value.slice(0, 90))}
              placeholder="Inventa una respuesta que parezca verdad"
              aria-label="Tu respuesta trampa"
              rows={2}
            />
            <button className="btn btn-primary" disabled={!txt.trim()}>
              Guardar
            </button>
          </form>
        )}
        <WhoIsDone state={state} kind="fake" ids={inPlay} />
        {state.is_host && (
          <button className="link" onClick={() => host(startVoting(state))}>
            Empezar a votar sin esperar a todos
          </button>
        )}
      </>
    );
  }

  const opts: string[] = state.pub.opts ?? [];
  const myVote = entriesOf<number>(state, 'vote').find((e) => e.player_id === state.me_id)?.value;
  const knewIt = (state.pub.knew ?? []).includes(state.me_id);

  if (state.stage === 'reveal') {
    const owners: string[][] = state.pub.owners ?? [];
    const votes = entriesOf<number>(state, 'vote');
    return (
      <>
        <RoundTitle state={state} />
        {question}
        <p className="center">La respuesta de verdad:</p>
        <h1 className="title center" data-testid="real-answer">
          ✅ {state.pub.answer}
        </h1>
        <div className="opt-list">
          {opts.map((o, i) => {
            const real = i === state.pub.real;
            const by = (owners[i] ?? []).map((id) => playerOf(state, id)?.name ?? '?');
            const voters = votes.filter((v) => v.value === i).map((v) => `${playerOf(state, v.player_id)?.emoji}`);
            return (
              <div key={i} className={`card opt-card ${real ? 'is-real' : ''}`}>
                <b>{o}</b>
                <span className="muted small">
                  {real ? 'La verdadera' : `Trampa de ${by.join(' y ')}`}
                  {voters.length ? ` · votos: ${voters.join(' ')}` : ''}
                </span>
              </div>
            );
          })}
        </div>
        <Awards state={state} />
      </>
    );
  }

  if (!playing) return <Spectator text="Están votando…" />;
  const voters = inPlay.filter((id) => !(state.pub.knew ?? []).includes(id));
  if (knewIt)
    return (
      <>
        <RoundTitle state={state} />
        {question}
        <p className="center ready-msg" data-testid="knew-it">
          🧠 ¡Escribiste la respuesta de verdad! +2. Ahora mira cómo votan los demás.
        </p>
        <WhoIsDone state={state} kind="vote" ids={voters} />
        {state.is_host && (
          <button className="link" onClick={() => host(results(state))}>
            Revelar ya
          </button>
        )}
      </>
    );
  return (
    <>
      <RoundTitle state={state} />
      {question}
      <p className="center">¿Cuál es la respuesta de verdad?</p>
      <div className="opt-list" data-testid="trampa-options">
        {opts.map((o, i) => {
          const own = !!mine && norm(mine) === norm(o);
          return (
            <button
              key={i}
              className={`btn btn-soft opt-btn ${myVote === i ? 'is-picked' : ''}`}
              disabled={own}
              onClick={() => submit('vote', i)}
            >
              {o}
              {own ? ' (la tuya)' : ''}
            </button>
          );
        })}
      </div>
      <WhoIsDone state={state} kind="vote" ids={voters} />
      {state.is_host && (
        <button className="link" onClick={() => host(results(state))}>
          Revelar ya
        </button>
      )}
    </>
  );
}
