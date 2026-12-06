import { useEffect, useRef, useState } from 'react';
import { navigate } from '../lib/router';
import { beep, unlockAudio, vibrate } from '../lib/sound';
import { Logo, useUi } from '../components/ui';
import { EMOJIS_NEUTRAL, EMOJIS_XMAS } from '../screens/JoinForm';
import { BOMBA_WORDS } from '../games/banks';
import { tickGap } from '../games/bomba';
import { IMPOSTOR_WORDS, IMP_MODES, cardText, dealImpostor, impostorsFor, showsCat, type ImpCard, type ImpMode } from '../games/impostorWords';
import { shuffle } from '../games/framework';
import { LocalFrente, LocalMimica, LocalPalabras, LocalSombrero, LocalTabu, LocalTelefono } from './LocalParty';
import { LocalCajas, LocalCategorias, LocalConoces, LocalCuerda, LocalMemoria, LocalReflejos } from './LocalDuo';

/**
 * Un solo móvil: se apuntan los jugadores en este móvil y se lo van pasando. No hay sala ni servidor:
 * todo se guarda solo en este móvil.
 */
type LP = { id: string; name: string; emoji: string };
type LocalGame =
  | 'impostor'
  | 'bomba'
  | 'tabu'
  | 'frente'
  | 'sombrero'
  | 'telefono'
  | 'mimica'
  | 'reflejos'
  | 'cuerda'
  | 'categorias'
  | 'conoces'
  | 'memoria'
  | 'palabras'
  | 'cajas';

/** Juegos de un móvil: mínimo de jugadores y para cuántos son (duo: cara a cara, de 2 en 2) */
const LOCAL_GAMES: { id: LocalGame; icon: string; name: string; desc: string; min: number; who: string; duo?: boolean }[] = [
  { id: 'reflejos', icon: '⚡', name: 'Duelo de reflejos', desc: 'El primero en tocar al ver el verde', min: 2, who: '2', duo: true },
  { id: 'cuerda', icon: '🪢', name: 'Tira de la cuerda', desc: 'Toca tu mitad más rápido que el otro', min: 2, who: '2', duo: true },
  { id: 'cajas', icon: '🎁', name: 'Las dos cajas', desc: 'Uno sabe dónde está el premio y lía al otro', min: 2, who: '2', duo: true },
  { id: 'conoces', icon: '💞', name: '¿Cuánto me conoces?', desc: 'Adivina qué ha contestado el otro', min: 2, who: '2', duo: true },
  { id: 'memoria', icon: '🃏', name: 'Memoria', desc: 'Levanta parejas por turnos', min: 2, who: '2-4', duo: true },
  { id: 'categorias', icon: '⏱️', name: 'Reloj de categorías', desc: 'Di algo de la categoría antes de que se acabe tu tiempo', min: 2, who: '2+', duo: true },
  { id: 'frente', icon: '🤳', name: 'Móvil en la frente', desc: 'Adivina lo que llevas en la frente', min: 2, who: '2+' },
  { id: 'tabu', icon: '🚫', name: 'Tabú', desc: 'Describe sin las palabras prohibidas', min: 2, who: '2+' },
  { id: 'mimica', icon: '🎭', name: 'Mímica', desc: 'Representa sin hablar, contra reloj', min: 2, who: '2+' },
  { id: 'sombrero', icon: '🎩', name: 'El sombrero', desc: 'Describir, una palabra y mímica', min: 2, who: '2+' },
  { id: 'bomba', icon: '💣', name: 'La bomba', desc: 'Palabra encadenada con explosión', min: 2, who: '2+' },
  { id: 'impostor', icon: '🕵️', name: 'El impostor', desc: 'Uno no sabe la palabra', min: 3, who: '3+' },
  { id: 'palabras', icon: '🗣️', name: 'Palabra a palabra', desc: 'Una palabra cada uno hasta que lo adivine', min: 3, who: '3+' },
  { id: 'telefono', icon: '✏️', name: 'Cadena de dibujos', desc: 'Del texto al dibujo y vuelta', min: 2, who: '2+' },
];

const KEY = 'sbm-local-v1';
const EMOJIS = [...EMOJIS_NEUTRAL, ...EMOJIS_XMAS];

function load(): { players: LP[]; scores: Record<string, number> } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '');
    if (Array.isArray(v.players)) return { players: v.players, scores: v.scores ?? {} };
  } catch {
    /* nada guardado */
  }
  return { players: [], scores: {} };
}

function save(players: LP[], scores: Record<string, number>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ players, scores }));
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

export function Local() {
  const [players, setPlayers] = useState<LP[]>(() => load().players);
  const [scores, setScores] = useState<Record<string, number>>(() => load().scores);
  const [game, setGame] = useState<LocalGame | null>(null);
  useEffect(() => save(players, scores), [players, scores]);

  const addPoints = (pts: Record<string, number>) =>
    setScores((s) => {
      const n = { ...s };
      for (const [id, p] of Object.entries(pts)) n[id] = (n[id] ?? 0) + p;
      return n;
    });

  if (game === 'impostor')
    return <LocalImpostor players={players} scores={scores} addPoints={addPoints} onExit={() => setGame(null)} />;
  if (game === 'bomba') return <LocalBomba players={players} onExit={() => setGame(null)} />;
  const party = { players, addPoints, onExit: () => setGame(null) };
  if (game === 'tabu') return <LocalTabu {...party} />;
  if (game === 'mimica') return <LocalMimica {...party} />;
  if (game === 'sombrero') return <LocalSombrero {...party} />;
  if (game === 'frente') return <LocalFrente {...party} />;
  if (game === 'telefono') return <LocalTelefono {...party} />;
  if (game === 'reflejos') return <LocalReflejos {...party} />;
  if (game === 'cuerda') return <LocalCuerda {...party} />;
  if (game === 'categorias') return <LocalCategorias {...party} />;
  if (game === 'conoces') return <LocalConoces {...party} />;
  if (game === 'memoria') return <LocalMemoria {...party} />;
  if (game === 'palabras') return <LocalPalabras {...party} />;
  if (game === 'cajas') return <LocalCajas {...party} />;
  return (
    <Setup
      players={players}
      setPlayers={setPlayers}
      scores={scores}
      resetScores={() => setScores({})}
      onPlay={(g) => {
        unlockAudio();
        setGame(g);
      }}
    />
  );
}

// ───────── Jugadores y elección de juego ─────────

function Setup({
  players,
  setPlayers,
  scores,
  resetScores,
  onPlay,
}: {
  players: LP[];
  setPlayers: (p: LP[]) => void;
  scores: Record<string, number>;
  resetScores: () => void;
  onPlay: (g: LocalGame) => void;
}) {
  const { toast } = useUi();
  const [name, setName] = useState('');
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim().slice(0, 16);
    if (!n) return;
    if (players.some((p) => p.name.toLowerCase() === n.toLowerCase())) return toast('Ya hay alguien con ese nombre');
    const used = new Set(players.map((p) => p.emoji));
    const emoji = EMOJIS.find((x) => !used.has(x)) ?? EMOJIS[players.length % EMOJIS.length];
    setPlayers([...players, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: n, emoji }]);
    setName('');
  };
  const cycleEmoji = (id: string) =>
    setPlayers(players.map((p) => (p.id === id ? { ...p, emoji: EMOJIS[(EMOJIS.indexOf(p.emoji) + 1) % EMOJIS.length] } : p)));
  const anyScore = Object.values(scores).some((v) => v !== 0);

  return (
    <div className="page">
      <Logo small />
      <h1 className="title center">📱 Un solo móvil</h1>
      <p className="center muted small">Apuntaos aquí y os vais pasando este móvil. No hace falta sala ni internet.</p>
      <div className="card">
        <span className="label">Jugadores ({players.length})</span>
        <ul className="player-list" data-testid="local-players">
          {players.map((p) => (
            <li key={p.id}>
              <button className="pl-emoji emoji-btn" aria-label={`Cambiar icono de ${p.name}`} onClick={() => cycleEmoji(p.id)}>
                {p.emoji}
              </button>
              <span className="pl-name">{p.name}</span>
              {anyScore && <span className="muted small">{scores[p.id] ?? 0} pts</span>}
              <button className="kick" aria-label={`Quitar a ${p.name}`} onClick={() => setPlayers(players.filter((x) => x.id !== p.id))}>
                ×
              </button>
            </li>
          ))}
        </ul>
        <form className="answer-row" onSubmit={add}>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre"
            aria-label="Nombre del jugador"
            maxLength={16}
          />
          <button className="btn btn-soft" type="submit" disabled={!name.trim()}>
            Añadir
          </button>
        </form>
        {anyScore && (
          <button className="link muted-link" onClick={resetScores}>
            Poner los puntos a cero
          </button>
        )}
      </div>
      <div className="stack">
        <div className="local-games" data-testid="local-games">
          {[
            { t: '⚔️ Cara a cara (ideales para 2)', duo: true },
            { t: '🎉 En grupo (casi todos desde 2)', duo: false },
          ].map((grp) => (
            <div key={grp.t} className="local-games">
              <span className="label local-group">{grp.t}</span>
              {LOCAL_GAMES.filter((g) => !!g.duo === grp.duo).map((g) => (
                <button
                  key={g.id}
                  className="btn btn-soft local-game-btn"
                  onClick={() => (players.length < g.min ? toast(`${g.name} necesita al menos ${g.min} jugadores`) : onPlay(g.id))}
                >
                  <span className="mode-icon">{g.icon}</span>
                  <span className="local-game-text">
                    <b>{g.name}</b>
                    <span className="small muted">
                      {g.desc} · {g.who} jug.
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
        <button className="link muted-link" onClick={() => navigate('')}>
          ‹ Volver al inicio
        </button>
      </div>
    </div>
  );
}

// ───────── El impostor pasándose el móvil ─────────

type Deal = { word: string; decoy: string; cat: string; icon: string; imps: string[]; order: string[]; mode: ImpMode; cards: Record<string, ImpCard> };
type IStage =
  | { s: 'cats' }
  | { s: 'pass'; i: number }
  | { s: 'see'; i: number }
  | { s: 'talk' }
  /** Volver a ver la tarjeta de alguien a quien se le ha olvidado */
  | { s: 'again'; id: string; open: boolean }
  | { s: 'vote' }
  | { s: 'reveal'; voted: string | null };

function LocalImpostor({
  players,
  scores,
  addPoints,
  onExit,
}: {
  players: LP[];
  scores: Record<string, number>;
  addPoints: (p: Record<string, number>) => void;
  onExit: () => void;
}) {
  const [cats, setCats] = useState<string[]>([]);
  const [mode, setMode] = useState<ImpMode>('categoria');
  const [nImp, setNImp] = useState(() => impostorsFor(players.length));
  const [used, setUsed] = useState<string[]>([]);
  const [deal, setDeal] = useState<Deal | null>(null);
  const [st, setSt] = useState<IStage>({ s: 'cats' });
  const maxImp = Math.max(1, Math.floor((players.length - 1) / 2));

  const newRound = () => {
    const ids = players.map((p) => p.id);
    const imps = shuffle(ids).slice(0, Math.min(nImp, maxImp));
    const d = dealImpostor(mode, ids, imps, cats, used);
    setUsed(d.used);
    const order = shuffle(ids);
    while (imps.includes(order[0])) order.push(order.shift()!);
    setDeal({ word: d.word, decoy: d.decoy, cat: d.cat, icon: d.icon, imps, order, mode, cards: d.cards });
    setSt({ s: 'pass', i: 0 });
  };
  const P = (id: string | null | undefined) => players.find((p) => p.id === id);

  if (st.s === 'cats' || !deal) {
    return (
      <div className="page">
        <h1 className="title center">🕵️ El impostor</h1>
        <div className="card" data-testid="local-modes">
          <span className="label">Tipo de partida</span>
          <div className="cat-grid">
            {IMP_MODES.map((m) => (
              <button key={m.id} className={`cat-btn ${mode === m.id ? 'is-on' : ''}`} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                {m.icon} {m.name}
              </button>
            ))}
          </div>
          <p className="muted small">{IMP_MODES.find((m) => m.id === mode)!.desc}</p>
        </div>
        <div className="card">
          <span className="label">{mode === 'bulo' ? 'Categorías (no se usan en este modo)' : 'Categorías'}</span>
          <div className="cat-grid">
            <button className={`cat-btn ${cats.length === 0 ? 'is-on' : ''}`} aria-pressed={cats.length === 0} onClick={() => setCats([])}>
              🎲 Todas
            </button>
            {IMPOSTOR_WORDS.map((c) => {
              const on = cats.includes(c.cat);
              return (
                <button
                  key={c.cat}
                  className={`cat-btn ${on ? 'is-on' : ''}`}
                  aria-pressed={on}
                  onClick={() => setCats(on ? cats.filter((x) => x !== c.cat) : [...cats, c.cat])}
                >
                  {c.icon} {c.cat}
                </button>
              );
            })}
          </div>
          <div className="row-between">
            <span className="text">Impostores</span>
            <div className="stepper">
              <button aria-label="Menos impostores" disabled={nImp <= 1} onClick={() => setNImp(nImp - 1)}>
                −
              </button>
              <b data-testid="n-imp">{Math.min(nImp, maxImp)}</b>
              <button aria-label="Más impostores" disabled={nImp >= maxImp} onClick={() => setNImp(nImp + 1)}>
                +
              </button>
            </div>
          </div>
          <p className="muted small">
            Os pasáis el móvil: cada uno ve su tarjeta en secreto.
          </p>
        </div>
        <button className="btn btn-primary btn-huge" onClick={newRound}>
          Repartir tarjetas
        </button>
        <button className="link muted-link" onClick={onExit}>
          ‹ Cambiar de juego
        </button>
      </div>
    );
  }

  if (st.s === 'pass' || st.s === 'see') {
    const p = players[st.i];
    const last = st.i === players.length - 1;
    if (st.s === 'pass')
      return (
        <div className="page pass-page" data-testid="pass">
          <p className="round-label">
            Tarjeta {st.i + 1} de {players.length}
          </p>
          <div className="big-emoji">{p.emoji}</div>
          <h1 className="title center">Pásale el móvil a {p.name}</h1>
          <p className="center muted">Que nadie más mire la pantalla.</p>
          <button className="btn btn-primary btn-huge" onClick={() => setSt({ s: 'see', i: st.i })}>
            Soy {p.name}: ver mi tarjeta
          </button>
        </div>
      );
    return (
      <div className="page pass-page" data-testid="card">
        <p className="round-label">{p.name}, tu tarjeta</p>
        <div className={`card secret-card is-open`}>
          {(() => {
            const t = cardText(deal.cards[p.id]);
            return (
              <>
                <b className={`secret-word ${t.imp ? 'imp-word' : ''} ${deal.mode === 'bulo' ? 'fact-text' : ''}`} data-testid="local-role">
                  {t.title}
                </b>
                <span className="muted">{t.sub}</span>
              </>
            );
          })()}
        </div>
        <button className="btn btn-primary btn-huge" onClick={() => setSt(last ? { s: 'talk' } : { s: 'pass', i: st.i + 1 })}>
          {last ? 'Tapar y empezar' : 'Tapar y pasar el móvil'}
        </button>
      </div>
    );
  }

  if (st.s === 'again') {
    const p = P(st.id)!;
    if (!st.open)
      return (
        <div className="page pass-page" data-testid="again-pass">
          <div className="big-emoji">{p.emoji}</div>
          <h1 className="title center">Pásale el móvil a {p.name}</h1>
          <p className="center muted">Va a volver a mirar su tarjeta. Que nadie más mire la pantalla.</p>
          <button className="btn btn-primary btn-huge" onClick={() => setSt({ s: 'again', id: p.id, open: true })}>
            Soy {p.name}: ver mi tarjeta
          </button>
          <button className="link muted-link" onClick={() => setSt({ s: 'talk' })}>
            ‹ No, volver
          </button>
        </div>
      );
    const t = cardText(deal.cards[p.id]);
    return (
      <div className="page pass-page" data-testid="again-card">
        <p className="round-label">{p.name}, tu tarjeta</p>
        <div className="card secret-card is-open">
          <b className={`secret-word ${t.imp ? 'imp-word' : ''} ${deal.mode === 'bulo' ? 'fact-text' : ''}`} data-testid="local-role">
            {t.title}
          </b>
          <span className="muted">{t.sub}</span>
        </div>
        <button className="btn btn-primary btn-huge" onClick={() => setSt({ s: 'talk' })}>
          Tapar y seguir jugando
        </button>
      </div>
    );
  }

  if (st.s === 'talk') {
    return (
      <div className="page">
        <p className="round-label">
          {IMP_MODES.find((m) => m.id === deal.mode)?.icon} {IMP_MODES.find((m) => m.id === deal.mode)?.name}
          {showsCat(deal.mode) ? ` · ${deal.icon} ${deal.cat}` : ''}
          {deal.imps.length > 1 ? ' · 2 impostores' : ''}
        </p>
        <h1 className="title center">Empieza {P(deal.order[0])?.name}</h1>
        <div className="card">
          <span className="label">Orden</span>
          <ol className="order-list" data-testid="order">
            {deal.order.map((id) => (
              <li key={id}>
                {P(id)?.emoji} {P(id)?.name}
              </li>
            ))}
          </ol>
          <p className="muted small">
            {deal.mode === 'bulo'
              ? 'Cada uno lee su curiosidad en voz alta. Discutid cuál es la falsa y votad a mano alzada.'
              : 'Cada uno dice una palabra relacionada. Podéis dar dos vueltas. Luego, a votar a mano alzada.'}
          </p>
        </div>
        <button className="btn btn-primary btn-huge" onClick={() => setSt({ s: 'vote' })}>
          🗳️ Ya hemos votado
        </button>
        <div className="card">
          <span className="label">¿A alguien se le ha olvidado su tarjeta?</span>
          <p className="muted small">Toca tu nombre para volver a verla.</p>
          <div className="cat-grid" data-testid="see-again">
            {players.map((p) => (
              <button key={p.id} className="cat-btn" aria-label={`Volver a ver la tarjeta de ${p.name}`} onClick={() => setSt({ s: 'again', id: p.id, open: false })}>
                {p.emoji} {p.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (st.s === 'vote') {
    return (
      <div className="page">
        <h1 className="title center">¿A quién habéis votado?</h1>
        <div className="choice-grid" data-testid="local-vote">
          {players.map((p) => (
            <button key={p.id} className="btn btn-soft" onClick={() => reveal(p.id)}>
              {p.emoji} {p.name}
            </button>
          ))}
        </div>
        <button className="link muted-link" onClick={() => reveal(null)}>
          Empate / no nos ponemos de acuerdo
        </button>
      </div>
    );
  }

  function reveal(voted: string | null) {
    const caught = !!voted && deal!.imps.includes(voted);
    const pts: Record<string, number> = {};
    if (caught) for (const p of players) if (!deal!.imps.includes(p.id)) pts[p.id] = 1;
    if (!caught) for (const id of deal!.imps) pts[id] = 2;
    addPoints(pts);
    setSt({ s: 'reveal', voted });
  }

  // reveal
  const caught = !!st.voted && deal.imps.includes(st.voted);
  const ranked = [...players].sort((a, b) => (scores[b.id] ?? 0) - (scores[a.id] ?? 0));
  return (
    <div className="page">
      <div className="center-block" data-testid="local-reveal">
        <p className="center big-verdict">{caught ? '🕵️ ¡Pillado!' : '🎭 ¡Se ha escapado!'}</p>
        <h1 className="title center">
          {deal.imps.length > 1 ? 'Los impostores eran' : 'El impostor era'}{' '}
          {deal.imps.map((id) => `${P(id)?.emoji} ${P(id)?.name}`).join(' y ')}
        </h1>
        <p className="center">
          {deal.mode === 'bulo' ? 'La curiosidad falsa era' : 'La palabra era'} <b data-testid="local-word">{deal.word}</b>
          {deal.decoy && <> · el impostor tenía <b>{deal.decoy}</b></>}
        </p>
        <p className="center muted small">
          {caught ? '+1 a todos los que no eran impostores.' : '+2 al impostor.'}
          {caught && ' Si el impostor adivina la palabra ahora, se lleva la gloria igualmente.'}
        </p>
      </div>
      <div className="card rank-list" data-testid="local-scores">
        <span className="label">Puntos</span>
        {ranked.map((p) => (
          <div key={p.id} className="rank-row">
            <span className="rank-emoji">{p.emoji}</span>
            <span className="rank-name">{p.name}</span>
            <span className="rank-pts">{scores[p.id] ?? 0}</span>
          </div>
        ))}
      </div>
      <button className="btn btn-primary btn-huge" onClick={newRound}>
        Otra ronda
      </button>
      <button className="link muted-link" onClick={onExit}>
        ‹ Cambiar de juego
      </button>
    </div>
  );
}

// ───────── La bomba en un solo móvil ─────────

function LocalBomba({ players, onExit }: { players: LP[]; onExit: () => void }) {
  const [minS, setMinS] = useState(30);
  const [maxS, setMaxS] = useState(90);
  const [startLives, setStartLives] = useState(3);
  const [lives, setLives] = useState<Record<string, number> | null>(null);
  const [stage, setStage] = useState<'setup' | 'ready' | 'ticking' | 'boom' | 'reveal'>('setup');
  const [word, setWord] = useState('');
  const [usedWords, setUsedWords] = useState<number[]>([]);
  const [loser, setLoser] = useState<string | null>(null);
  const [gap, setGap] = useState(1000);
  const deadline = useRef(0);
  const fmt = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`);

  const nextWord = () => {
    let free = BOMBA_WORDS.map((_, i) => i).filter((i) => !usedWords.includes(i));
    if (!free.length) free = BOMBA_WORDS.map((_, i) => i);
    const i = free[Math.floor(Math.random() * free.length)];
    setUsedWords([...usedWords, i]);
    setWord(BOMBA_WORDS[i]);
    setStage('ready');
  };

  useEffect(() => {
    if (stage !== 'ticking') return;
    let t = 0;
    const tick = () => {
      const left = deadline.current - Date.now();
      if (left <= 0) {
        beep(110, 700, 0.5);
        beep(70, 900, 0.5);
        vibrate(600);
        setStage('boom');
        return;
      }
      const g = tickGap(left);
      setGap(g);
      beep(g < 200 ? 1600 : g < 500 ? 1400 : 1200, 40, 0.15);
      if (g < 300) vibrate(20);
      t = window.setTimeout(tick, Math.min(g, left));
    };
    tick();
    return () => window.clearTimeout(t);
  }, [stage]);

  if (stage === 'setup' || !lives) {
    return (
      <div className="page">
        <h1 className="title center">💣 La bomba</h1>
        <div className="card">
          <Stepper label="Vidas de cada uno" value={startLives} text={String(startLives)} onMinus={() => setStartLives(Math.max(1, startLives - 1))} onPlus={() => setStartLives(Math.min(9, startLives + 1))} />
          <Stepper label="Explota como pronto a" value={minS} text={fmt(minS)} onMinus={() => setMinS(Math.max(10, minS - 10))} onPlus={() => { setMinS(minS + 10); setMaxS(Math.max(maxS, minS + 10)); }} />
          <Stepper label="Y como tarde a" value={maxS} text={fmt(maxS)} onMinus={() => setMaxS(Math.max(minS, maxS - 10))} onPlus={() => setMaxS(Math.min(900, maxS + 10))} />
          <p className="muted small">
            Este móvil es la bomba: os lo pasáis. Quien lo tiene dice una palabra que empiece por la última sílaba de
            la anterior y lo pasa. Explota cuando menos lo esperáis.
          </p>
        </div>
        <button
          className="btn btn-primary btn-huge"
          onClick={() => {
            setLives(Object.fromEntries(players.map((p) => [p.id, startLives])));
            nextWord();
          }}
        >
          Empezar
        </button>
        <button className="link muted-link" onClick={onExit}>
          ‹ Cambiar de juego
        </button>
      </div>
    );
  }

  const out = players.find((p) => (lives[p.id] ?? 0) <= 0);
  const LivesCard = () => (
    <div className="card rank-list" data-testid="local-lives">
      <span className="label">Vidas</span>
      {players.map((p) => (
        <div key={p.id} className="rank-row">
          <span className="rank-emoji">{p.emoji}</span>
          <span className="rank-name">{p.name}</span>
          <span className="lives">{'❤️'.repeat(Math.max(0, lives[p.id] ?? 0)) || '💀'}</span>
        </div>
      ))}
    </div>
  );

  if (stage === 'ticking')
    return (
      <div className="page center-block">
        <div className="bomb pulse" data-testid="local-ticking" style={{ animationDuration: `${Math.max(140, gap)}ms` }}>
          💣
        </div>
        <h1 className="title center">¡Tic, tac…!</h1>
        <p className="center">
          Empieza con <b>{word}</b>. ¡Pasa el móvil!
        </p>
      </div>
    );

  if (stage === 'boom')
    return (
      <div className="page">
        <div className="boom" data-testid="local-boom">
          💥
        </div>
        <h1 className="title center">¡BOOM! ¿Quién tenía la bomba?</h1>
        <div className="choice-grid">
          {players.map((p) => (
            <button
              key={p.id}
              className="btn btn-soft"
              onClick={() => {
                setLives({ ...lives, [p.id]: (lives[p.id] ?? 0) - 1 });
                setLoser(p.id);
                setStage('reveal');
              }}
            >
              {p.emoji} {p.name}
            </button>
          ))}
        </div>
      </div>
    );

  if (stage === 'reveal') {
    const p = players.find((x) => x.id === loser);
    return (
      <div className="page">
        <div className="center-block">
          <div className="big-emoji">{p?.emoji}</div>
          <h1 className="title center" data-testid="local-loser">
            {p?.name} pierde una vida
          </h1>
          {out && <p className="center elim-msg">¡{out.name} se ha quedado sin vidas! Fin de la partida.</p>}
        </div>
        <LivesCard />
        {out ? (
          <button className="btn btn-primary btn-huge" onClick={() => setStage('setup')}>
            Jugar otra vez
          </button>
        ) : (
          <button className="btn btn-primary btn-huge" onClick={nextWord}>
            Siguiente ronda
          </button>
        )}
        <button className="link muted-link" onClick={onExit}>
          ‹ Cambiar de juego
        </button>
      </div>
    );
  }

  // ready
  return (
    <div className="page">
      <p className="center muted">La cadena empieza con…</p>
      <p className="center big-theme" data-testid="local-bomb-word">
        {word}
      </p>
      <LivesCard />
      <button
        className="btn btn-primary btn-huge"
        onClick={() => {
          unlockAudio();
          deadline.current = Date.now() + (minS + Math.random() * (maxS - minS)) * 1000;
          setStage('ticking');
        }}
      >
        💣 Encender la bomba
      </button>
    </div>
  );
}

function Stepper({ label, text, onMinus, onPlus }: { label: string; value: number; text: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <div className="row-between">
      <span className="text">{label}</span>
      <div className="stepper">
        <button aria-label={`${label}: menos`} onClick={onMinus}>
          −
        </button>
        <b>{text}</b>
        <button aria-label={`${label}: más`} onClick={onPlus}>
          +
        </button>
      </div>
    </div>
  );
}
