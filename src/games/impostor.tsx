import { useState } from 'react';
import type { GameState, Ops } from '../lib/types';
import { cardText, dealImpostor, impModeOf, impostorsFor, showsCat, IMP_MODES, type ImpCard } from './impostorWords';
import {
  Awards,
  RoundTitle,
  Spectator,
  WhoIsDone,
  awardOps,
  entriesOf,
  nextOrFinal,
  playerIds,
  playerOf,
  shuffle,
  type GameDef,
  type ViewProps,
} from './framework';

/**
 * El impostor: todos reciben en secreto la misma palabra menos el impostor, que solo sabe la categoría.
 * Por turnos cada uno dice una palabra relacionada; luego se vota. Si pilláis al impostor, +2 a quien le
 * votó; si se escapa, +3 al impostor.
 */
type Priv = ImpCard;

function round(state: GameState, n: number): Ops {
  const ids = playerIds(state);
  const mode = impModeOf(state.settings.imp_mode);
  const imps = shuffle(ids).slice(0, impostorsFor(ids.length));
  const d = dealImpostor(mode, ids, imps, null, state.pub?.used);
  const priv = d.cards;
  const used = d.used;
  const cat = showsCat(mode) ? d.cat : null;
  const icon = d.icon;
  // Empieza cualquiera menos un impostor (si no, lo tiene muy difícil)
  const order = shuffle(ids);
  while (imps.includes(order[0]) && ids.length > imps.length) order.push(order.shift()!);
  return {
    phase: 'play',
    round: n,
    stage: 'words',
    timer: null,
    priv,
    pub: { used, cat, icon, mode, order, in_play: ids, n_imp: imps.length },
  };
}

/** Recuento de votos y resultado (solo el anfitrión, que ve lo privado de todos) */
export function resolve(state: GameState): Ops {
  const all = (state.priv_all ?? {}) as Record<string, Priv>;
  const imps = Object.entries(all)
    .filter(([, p]) => p.impostor)
    .map(([id]) => id);
  const mode = impModeOf(state.pub.mode);
  const word =
    mode === 'bulo'
      ? imps.map((id) => all[id]?.fact).join(' / ')
      : Object.values(all).find((p) => !p.impostor)?.word ?? '';
  const decoy = mode === 'infiltrado' ? all[imps[0]]?.word ?? '' : '';
  const votes = entriesOf<string>(state, 'vote');
  const tally: Record<string, number> = {};
  for (const v of votes) tally[v.value] = (tally[v.value] ?? 0) + 1;
  const max = Math.max(0, ...Object.values(tally));
  const top = Object.keys(tally).filter((id) => tally[id] === max);
  const caught = max > 0 && top.length === 1 && imps.includes(top[0]);
  const awards = caught
    ? votes.filter((v) => imps.includes(v.value) && !imps.includes(v.player_id)).map((v) => ({ player: v.player_id, points: 2, reason: '🕵️ pilló al impostor' }))
    : imps.map((id) => ({ player: id, points: 3, reason: '🎭 se escapó' }));
  return awardOps('reveal', awards, { imps, word, decoy, tally, caught, top: max > 0 && top.length === 1 ? top[0] : null });
}

export const impostor: GameDef = {
  id: 'impostor',
  icon: '🕵️',
  name: 'El impostor',
  desc: 'Uno no sabe la palabra',
  howto:
    'Todos reciben la misma palabra en secreto… menos el impostor. Elige el tipo de partida: clásico, con categoría, con pista, pista y categoría, infiltrado (tiene otra palabra y no lo sabe) o la curiosidad falsa. Por turnos, cada uno dice una palabra relacionada (sin pasarse, que el impostor escucha). Luego votáis quién es. Si le pilláis: +2 a quien le votó. Si se escapa: +3 al impostor.',
  min: 3,
  rec: 4,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s) => {
    if (s.stage !== 'vote') return null;
    const done = new Set(entriesOf(s, 'vote').map((e) => e.player_id));
    return (s.pub.in_play as string[]).every((id) => done.has(id)) ? resolve(s) : null;
  },
  View: ImpostorView,
};

/** Tarjeta secreta: toca para verla y vuelve a tocar para taparla */
export function SecretCard({ p, testId = 'secret' }: { p: Priv; testId?: string }) {
  const [show, setShow] = useState(false);
  return (
    <button className={`card secret-card ${show ? 'is-open' : ''}`} onClick={() => setShow((v) => !v)} data-testid={testId}>
      <span className="label">Tu tarjeta (que nadie la vea)</span>
      {show ? (
        (() => {
          const t = cardText(p);
          return (
            <>
              <b className={`secret-word ${t.imp ? 'imp-word' : ''} ${p.mode === 'bulo' ? 'fact-text' : ''}`}>{t.title}</b>
              <span className="muted small">{t.sub}</span>
            </>
          );
        })()
      ) : (
        <b className="secret-word">👆 Toca para verla</b>
      )}
    </button>
  );
}

function ImpostorView({ state, submit, host }: ViewProps) {
  const priv = state.my_priv as Priv | null;
  const order: string[] = state.pub.order ?? [];
  const nImp: number = state.pub.n_imp ?? 1;

  if (state.stage === 'reveal') {
    const imps: string[] = state.pub.imps ?? [];
    const tally: Record<string, number> = state.pub.tally ?? {};
    const top = playerOf(state, state.pub.top);
    return (
      <>
        <RoundTitle state={state} />
        <div className="center-block" data-testid="impostor-reveal">
          <p className="center muted">{state.pub.caught ? '¡Pillado!' : top ? `Votasteis a ${top.name}… ` : 'Empate en la votación…'}</p>
          <h1 className="title center">
            {imps.length > 1 ? 'Los impostores eran' : 'El impostor era'}{' '}
            {imps.map((id) => `${playerOf(state, id)?.emoji} ${playerOf(state, id)?.name}`).join(' y ')}
          </h1>
          <p className="center">
            {state.pub.mode === 'bulo' ? 'La curiosidad falsa era' : 'La palabra era'} <b data-testid="impostor-word">{state.pub.word}</b>
            {state.pub.decoy && (
              <>
                {' '}
                · el impostor tenía <b>{state.pub.decoy}</b>
              </>
            )}
          </p>
          <p className="center big-verdict">{state.pub.caught ? '🕵️ ¡Le habéis pillado!' : '🎭 ¡Se ha escapado!'}</p>
        </div>
        <div className="card rank-list">
          <span className="label">Votos</span>
          {state.players
            .filter((p) => tally[p.id])
            .sort((a, b) => tally[b.id] - tally[a.id])
            .map((p) => (
              <div key={p.id} className="rank-row">
                <span className="rank-emoji">{p.emoji}</span>
                <span className="rank-name">{p.name}</span>
                <span className="rank-pts">{tally[p.id]}</span>
              </div>
            ))}
        </div>
        <Awards state={state} />
      </>
    );
  }

  if (!priv) return <Spectator />;
  const myVote = entriesOf<string>(state, 'vote').find((e) => e.player_id === state.me_id)?.value;

  if (state.stage === 'vote') {
    return (
      <>
        <RoundTitle state={state} />
        <h1 className="title center">¿Quién es {nImp > 1 ? 'un impostor' : 'el impostor'}?</h1>
        <div className="choice-grid" data-testid="vote-grid">
          {state.players
            .filter((p) => p.id !== state.me_id && (state.pub.in_play ?? []).includes(p.id))
            .map((p) => (
              <button
                key={p.id}
                className={`btn btn-soft ${myVote === p.id ? 'is-picked' : ''}`}
                aria-pressed={myVote === p.id}
                onClick={() => submit('vote', p.id)}
              >
                {p.emoji} {p.name}
              </button>
            ))}
        </div>
        <WhoIsDone state={state} kind="vote" ids={state.pub.in_play} />
        {state.is_host && (
          <button className="link" onClick={() => host(resolve(state))}>
            Cerrar la votación ya
          </button>
        )}
      </>
    );
  }

  // words
  const mode = impModeOf(state.pub.mode);
  const first = playerOf(state, order[0]);
  return (
    <>
      <RoundTitle state={state} />
      <p className="center muted">
        {IMP_MODES.find((m) => m.id === mode)?.icon} {IMP_MODES.find((m) => m.id === mode)?.name}
        {state.pub.cat && (
          <>
            {' '}
            · Categoría: {state.pub.icon} <b>{state.pub.cat}</b>
          </>
        )}
        {nImp > 1 && ' · hay 2 impostores'}
      </p>
      <SecretCard p={priv} />
      <div className="card">
        <span className="label">{mode === 'bulo' ? 'Orden para leer la curiosidad' : 'Orden para decir una palabra'}</span>
        <ol className="order-list" data-testid="order">
          {order.map((id) => (
            <li key={id}>
              {playerOf(state, id)?.emoji} {playerOf(state, id)?.name}
            </li>
          ))}
        </ol>
        <p className="muted small">
          {mode === 'bulo'
            ? `Empieza ${first?.name}. Cada uno lee su curiosidad en voz alta; podéis preguntar y discutir. Luego votad quién tiene la falsa.`
            : `Empieza ${first?.name}. Cada uno dice una sola palabra que tenga que ver, sin ponérselo fácil al impostor. Podéis dar dos vueltas.`}
        </p>
      </div>
      {state.is_host ? (
        <button className="btn btn-primary btn-huge" onClick={() => host({ stage: 'vote' })}>
          🗳️ ¡A votar!
        </button>
      ) : (
        <p className="center muted waiting-dots">Cuando acabéis, el anfitrión abrirá la votación</p>
      )}
    </>
  );
}
