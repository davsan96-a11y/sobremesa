import { useState } from 'react';
import type { GameState, Ops } from '../lib/types';
import { PAIRS, TRIOS } from './banks';
import {
  Awards,
  RoundTitle,
  Spectator,
  awardOps,
  entriesOf,
  makeGroups,
  nextOrFinal,
  playerIds,
  playerOf,
  shuffle,
  type GameDef,
  type ViewProps,
} from './framework';

/**
 * Busca tu pareja: cada uno recibe en secreto una palabra (Sal, Pimienta…). Hay que encontrar a tu
 * pareja dando pistas sin decir tu palabra. Cuando los dos se eligen el uno al otro en el móvil y son
 * pareja de verdad, la encuentran. Puntos por orden: 5, 4, 3, 2, 1.
 */
function round(state: GameState, n: number): Ops {
  const groups = makeGroups(playerIds(state));
  const pairs = shuffle(PAIRS);
  const trios = shuffle(TRIOS);
  const priv: Record<string, { words: string[]; word: string; group: string[] }> = {};
  groups.forEach((g, gi) => {
    const set = g.length === 3 ? trios[0] : pairs[gi % pairs.length];
    g.forEach((id, i) => (priv[id] = { word: set[i] ?? set[0], words: set, group: g }));
  });
  return {
    phase: 'play',
    round: n,
    stage: 'play',
    timer: null,
    priv,
    pub: { found: [], groups_count: groups.length, in_play: groups.flat() },
  };
}

type Found = { ids: string[]; words: string[] };

/** Grupos encontrados: todos los del grupo se han elegido entre sí (solo el anfitrión ve los grupos) */
function check(state: GameState): Ops | null {
  if (state.stage !== 'play' || !state.priv_all) return null;
  const picks = new Map(entriesOf<string[]>(state, 'pick').map((e) => [e.player_id, e.value]));
  const found: Found[] = state.pub.found ?? [];
  const already = new Set(found.flatMap((f) => f.ids));
  const groups = new Map<string, string[]>();
  for (const [id, d] of Object.entries(state.priv_all)) groups.set(id, (d as { group: string[] }).group);
  const newFound: Found[] = [];
  for (const g of new Set([...groups.values()].map((g) => JSON.stringify([...g].sort())))) {
    const ids: string[] = JSON.parse(g);
    if (ids.some((id) => already.has(id))) continue;
    const ok = ids.every((id) => {
      const p = picks.get(id) ?? [];
      const others = ids.filter((x) => x !== id);
      return others.length > 0 && others.every((o) => p.includes(o)) && p.length === others.length;
    });
    if (ok) newFound.push({ ids, words: ids.map((id) => state.priv_all![id].word) });
  }
  const allFound = [...found, ...newFound];
  const total = state.pub.groups_count ?? 0;
  if (!newFound.length) return null;
  if (allFound.length >= total) return finish({ ...state, pub: { ...state.pub, found: allFound } });
  return { pub_merge: { found: allFound } };
}

function finish(state: GameState): Ops {
  const found: Found[] = state.pub.found ?? [];
  const awards = found.flatMap((f, i) =>
    f.ids.map((id) => ({ player: id, points: Math.max(1, 5 - i), reason: `${i + 1}ª pareja en encontrarse` })),
  );
  const all = state.priv_all
    ? [...new Set(Object.values(state.priv_all).map((d: any) => JSON.stringify(d.group)))].map((g) => {
        const ids: string[] = JSON.parse(g);
        return { ids, words: ids.map((id) => state.priv_all![id].word) };
      })
    : [];
  return awardOps('reveal', awards, { found, all });
}

export const pareja: GameDef = {
  id: 'pareja',
  icon: '🧦',
  name: 'Busca tu pareja',
  desc: 'Encuentra a tu otra mitad',
  howto:
    'Cada uno recibe en secreto una palabra que forma pareja con la de otro (Sal → Pimienta). Levantaos y buscad a vuestra pareja dando pistas, sin decir la palabra. Cuando creas que la has encontrado, elígela en el móvil: si os elegís los dos y acertáis, ¡encontrada!',
  min: 2,
  rec: 4,
  usesRounds: true,
  start: (s) => round({ ...s, pub: {} }, 1),
  next: (s) => nextOrFinal(s, round),
  auto: (s) => check(s),
  View: ParejaView,
};

function ParejaView({ state, submit, host }: ViewProps) {
  const priv = state.my_priv as { word: string; words: string[]; group: string[] } | null;
  const [show, setShow] = useState(false);
  const found: Found[] = state.pub.found ?? [];
  const myFound = found.find((f) => f.ids.includes(state.me_id));
  const myPick = entriesOf<string[]>(state, 'pick').find((e) => e.player_id === state.me_id)?.value ?? [];
  const need = priv ? priv.group.length - 1 : 1;
  const foundIds = new Set(found.flatMap((f) => f.ids));

  if (state.stage === 'reveal') {
    const all: Found[] = state.pub.all ?? [];
    return (
      <>
        <RoundTitle state={state} />
        <h1 className="title center">Las parejas eran…</h1>
        <div className="stack" data-testid="pareja-result">
          {all.map((g, i) => {
            const pos = found.findIndex((f) => f.ids.every((id) => g.ids.includes(id)));
            return (
              <div key={i} className={`card pair-card ${pos >= 0 ? 'is-match' : ''}`}>
                {g.ids.map((id, j) => {
                  const p = playerOf(state, id);
                  return (
                    <div key={id} className="pair-row">
                      <span>
                        {p?.emoji} {p?.name}
                      </span>
                      <b>{g.words[j]}</b>
                    </div>
                  );
                })}
                <span className="pair-verdict">{pos >= 0 ? `✅ ${pos + 1}ª en encontrarse` : '❌ No se encontraron'}</span>
              </div>
            );
          })}
        </div>
        <Awards state={state} />
      </>
    );
  }

  if (!priv) return <Spectator />;

  const toggle = (id: string) => {
    let next = myPick.includes(id) ? myPick.filter((x) => x !== id) : [...myPick, id];
    if (next.length > need) next = next.slice(-need);
    submit('pick', next);
  };

  return (
    <>
      <RoundTitle state={state} />
      <button className={`card secret-card ${show ? 'is-open' : ''}`} onClick={() => setShow((v) => !v)} data-testid="secret">
        <span className="label">Tu palabra (no la digas)</span>
        <b className="secret-word">{show ? priv.word : '👆 Toca para verla'}</b>
        {show && <span className="muted small">Busca a {need > 1 ? 'tus dos compañeros' : 'tu pareja'} dando pistas</span>}
      </button>
      {myFound ? (
        <p className="center ready-msg" data-testid="found">
          🎉 ¡Os habéis encontrado! ({found.indexOf(myFound) + 1}ª pareja)
        </p>
      ) : (
        <>
          <p className="center">
            ¿Quién es {need > 1 ? 'de tu trío' : 'tu pareja'}? {need > 1 ? '(elige a dos)' : ''}
          </p>
          <div className="choice-grid">
            {state.players
              .filter((p) => p.id !== state.me_id && (state.pub.in_play ?? []).includes(p.id) && !foundIds.has(p.id))
              .map((p) => (
                <button
                  key={p.id}
                  className={`btn btn-soft ${myPick.includes(p.id) ? 'is-picked' : ''}`}
                  aria-pressed={myPick.includes(p.id)}
                  onClick={() => toggle(p.id)}
                >
                  {p.emoji} {p.name}
                </button>
              ))}
          </div>
          {myPick.length === need && (
            <p className="center muted small">Esperando a que {need > 1 ? 'ellos te elijan' : 'te elija'} también…</p>
          )}
        </>
      )}
      <p className="center muted small" data-testid="found-count">
        Encontradas: {found.length} de {state.pub.groups_count}
      </p>
      {state.is_host && (
        <button className="link" onClick={() => host(finish(state))}>
          Terminar la ronda y ver las parejas
        </button>
      )}
    </>
  );
}
