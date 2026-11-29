import { useState } from 'react';
import type { GameState, Ops } from '../lib/types';
import { SINTONIA_THEMES } from './banks';
import {
  Awards,
  RoundTitle,
  Spectator,
  WhoIsDone,
  awardOps,
  entriesOf,
  makeGroups,
  nextOrFinal,
  pickUnused,
  playerIds,
  playerOf,
  sameWord,
  submittedIds,
  type GameDef,
  type ViewProps,
} from './framework';

/**
 * Sintonía: por parejas (un trío si sois impares), cada uno escribe en secreto una palabra sobre el
 * tema. Si coincidís: +3 cada uno. En un trío, los que coincidan suman (+4 si coinciden los tres).
 */
function round(state: GameState, n: number): Ops {
  const { item, used } = pickUnused(SINTONIA_THEMES, state.pub?.used);
  return {
    phase: 'play',
    round: n,
    stage: 'play',
    timer: null,
    pub: { theme: item, used, groups: makeGroups(playerIds(state)) },
  };
}

function groupOf(state: GameState, id: string): string[] | undefined {
  return (state.pub?.groups as string[][] | undefined)?.find((g) => g.includes(id));
}

function reveal(state: GameState): Ops {
  const groups: string[][] = state.pub.groups ?? [];
  const words = new Map(entriesOf<string>(state, 'word').map((e) => [e.player_id, e.value]));
  const awards: { player: string; points: number; reason: string }[] = [];
  const result: { ids: string[]; match: string[] }[] = [];
  for (const g of groups) {
    const matched = new Set<string>();
    for (let i = 0; i < g.length; i++)
      for (let j = i + 1; j < g.length; j++) {
        const a = words.get(g[i]);
        const b = words.get(g[j]);
        if (a && b && sameWord(a, b)) {
          matched.add(g[i]);
          matched.add(g[j]);
        }
      }
    const all = g.length === 3 && matched.size === 3;
    for (const id of matched) awards.push({ player: id, points: all ? 4 : 3, reason: '¡sintonía!' });
    result.push({ ids: g, match: [...matched] });
  }
  return { ...awardOps('reveal', awards, { result }), pub_merge: { result, awards: awards, reveal: ['word'] } };
}

export const sintonia: GameDef = {
  id: 'sintonia',
  icon: '💞',
  name: 'Sintonía',
  desc: 'Escribid lo mismo sin hablar',
  howto:
    'Por parejas: sale un tema («una fruta») y cada uno escribe en secreto una palabra. Si escribís la misma, ¡sintonía!: +3 cada uno. Las parejas cambian cada ronda.',
  min: 2,
  rec: 3,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s) => {
    if (s.stage !== 'play') return null;
    const inGroups: string[] = (s.pub.groups ?? []).flat();
    const done = submittedIds(s, 'word');
    return inGroups.length > 0 && inGroups.every((id) => done.includes(id)) ? reveal(s) : null;
  },
  View: SintoniaView,
};

function SintoniaView({ state, submit, host }: ViewProps) {
  const group = groupOf(state, state.me_id);
  const partners = (group ?? []).filter((id) => id !== state.me_id).map((id) => playerOf(state, id));
  const mine = entriesOf<string>(state, 'word').find((e) => e.player_id === state.me_id)?.value;
  const [txt, setTxt] = useState('');
  const [busy, setBusy] = useState(false);

  if (state.stage === 'reveal') {
    const result: { ids: string[]; match: string[] }[] = state.pub.result ?? [];
    const words = new Map(entriesOf<string>(state, 'word').map((e) => [e.player_id, e.value]));
    return (
      <>
        <RoundTitle state={state} />
        <p className="center big-theme">{state.pub.theme}</p>
        <div className="stack" data-testid="sintonia-result">
          {result.map((g, i) => (
            <div key={i} className={`card pair-card ${g.match.length ? 'is-match' : ''}`}>
              {g.ids.map((id) => {
                const p = playerOf(state, id);
                return (
                  <div key={id} className="pair-row">
                    <span>
                      {p?.emoji} {p?.name}
                    </span>
                    <b className={g.match.includes(id) ? 'accent' : ''}>{words.get(id) ?? '—'}</b>
                  </div>
                );
              })}
              <span className="pair-verdict">{g.match.length ? '💞 ¡Sintonía!' : '💔 Nada'}</span>
            </div>
          ))}
        </div>
        <Awards state={state} />
      </>
    );
  }

  if (!group) return <Spectator />;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txt.trim()) return;
    setBusy(true);
    await submit('word', txt.trim().slice(0, 30));
    setBusy(false);
  };

  return (
    <>
      <RoundTitle state={state} />
      <p className="center muted">El tema es…</p>
      <p className="center big-theme" data-testid="theme">
        {state.pub.theme}
      </p>
      <p className="center">
        Tu {partners.length > 1 ? 'trío' : 'pareja'}:{' '}
        <b data-testid="partners">{partners.map((p) => `${p?.emoji} ${p?.name}`).join(' y ')}</b>
      </p>
      {mine ? (
        <p className="center ready-msg" data-testid="sent">
          ✅ Has escrito «{mine}». Esperando a los demás…
        </p>
      ) : (
        <form className="stack" onSubmit={send}>
          <input
            className="input"
            value={txt}
            onChange={(e) => setTxt(e.target.value.slice(0, 30))}
            placeholder="Una sola palabra"
            aria-label="Tu palabra"
            autoComplete="off"
            autoFocus
          />
          <button className="btn btn-primary" disabled={busy || !txt.trim()}>
            Enviar
          </button>
        </form>
      )}
      <WhoIsDone state={state} kind="word" ids={(state.pub.groups ?? []).flat()} />
      {state.is_host && (
        <button className="link" onClick={() => host(reveal(state))}>
          Revelar ya (sin esperar a todos)
        </button>
      )}
    </>
  );
}
