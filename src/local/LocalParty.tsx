import { useEffect, useRef, useState } from 'react';
import { beep, unlockAudio, vibrate } from '../lib/sound';
import { useUi } from '../components/ui';
import { shuffle } from '../games/framework';
import { Drawing } from '../games/dibujo';
import { IMPOSTOR_WORDS } from '../games/impostorWords';
import { FAMOSOS, FRASES_DIBUJO, MIMICA, TABU } from './localBanks';

/**
 * Juegos de un solo móvil que se pasa de mano en mano: Tabú, Mímica y El sombrero (por equipos o cada uno
 * por su cuenta, desde 2),
 * Móvil en la frente (cada uno su turno) y Cadena de dibujos (teléfono escacharrado con dibujos).
 * Todo vive en este móvil: no hay sala ni servidor.
 */
export type LP = { id: string; name: string; emoji: string };
type Team = { name: string; icon: string; ids: string[] };
type Props = { players: LP[]; addPoints: (p: Record<string, number>) => void; onExit: () => void };

const TEAM_LOOK = [
  { name: 'Equipo Rojo', icon: '🔴' },
  { name: 'Equipo Azul', icon: '🔵' },
];

function makeTeams(players: LP[]): Team[] {
  const s = shuffle(players.map((p) => p.id));
  return TEAM_LOOK.map((t, i) => ({ ...t, ids: s.filter((_, k) => k % 2 === i) }));
}

export function Stepper({
  label,
  text,
  onMinus,
  onPlus,
  testid,
}: {
  label: string;
  text: string;
  onMinus: () => void;
  onPlus: () => void;
  testid?: string;
}) {
  return (
    <div className="row-between">
      <span className="text">{label}</span>
      <div className="stepper">
        <button aria-label={`${label}: menos`} onClick={onMinus}>
          −
        </button>
        <b data-testid={testid}>{text}</b>
        <button aria-label={`${label}: más`} onClick={onPlus}>
          +
        </button>
      </div>
    </div>
  );
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Cuenta atrás en segundos; llama a onEnd una vez al llegar a 0 y pita los últimos 5 s */
function useCountdown(running: boolean, seconds: number, onEnd: () => void) {
  const [left, setLeft] = useState(seconds * 1000);
  const end = useRef(0);
  const cb = useRef(onEnd);
  cb.current = onEnd;
  useEffect(() => {
    if (!running) return;
    end.current = Date.now() + seconds * 1000;
    setLeft(seconds * 1000);
    let lastSec = -1;
    const t = window.setInterval(() => {
      const l = Math.max(0, end.current - Date.now());
      setLeft(l);
      const sec = Math.ceil(l / 1000);
      if (sec !== lastSec && sec <= 5 && sec > 0) {
        lastSec = sec;
        beep(880, 70, 0.2);
      }
      if (l <= 0) {
        window.clearInterval(t);
        beep(220, 600, 0.4);
        vibrate(400);
        cb.current();
      }
    }, 100);
    return () => window.clearInterval(t);
  }, [running, seconds]);
  return Math.ceil(left / 1000);
}

function TeamsCard({ teams, players, scores, onShuffle }: { teams: Team[]; players: LP[]; scores?: number[]; onShuffle?: () => void }) {
  const P = (id: string) => players.find((p) => p.id === id);
  return (
    <div className="card" data-testid="teams">
      <span className="label">Equipos</span>
      <div className="teams-grid">
        {teams.map((t, i) => (
          <div key={t.name} className="team-col">
            <b>
              {t.icon} {t.name}
              {scores && <span className="team-score"> · {scores[i]}</span>}
            </b>
            {t.ids.map((id) => (
              <span key={id} className="small">
                {P(id)?.emoji} {P(id)?.name}
              </span>
            ))}
          </div>
        ))}
      </div>
      {onShuffle && (
        <button className="link" onClick={onShuffle}>
          🔀 Hacer otros equipos
        </button>
      )}
    </div>
  );
}

/** Cada uno por su cuenta: un «equipo» por jugador */
const soloTeams = (players: LP[]): Team[] => players.map((p) => ({ name: p.name, icon: p.emoji, ids: [p.id] }));

/** Marcador: equipos o, si se juega cada uno por su cuenta, clasificación por jugador */
function ScoreCard({ teams, players, scores, solo }: { teams: Team[]; players: LP[]; scores: number[]; solo: boolean }) {
  if (!solo) return <TeamsCard teams={teams} players={players} scores={scores} />;
  const rows = teams.map((t, i) => ({ t, v: scores[i] ?? 0 })).sort((a, b) => b.v - a.v);
  return (
    <div className="card rank-list" data-testid="solo-scores">
      <span className="label">Puntos</span>
      {rows.map(({ t, v }) => (
        <div key={t.ids[0]} className="rank-row">
          <span className="rank-emoji">{t.icon}</span>
          <span className="rank-name">{t.name}</span>
          <span className="rank-pts">{v}</span>
        </div>
      ))}
    </div>
  );
}

// ───────── Motor de turnos por equipos o cada uno por su cuenta (Tabú, Mímica, El sombrero) ─────────

type Card = { text: string; sub?: string; forbid?: string[] };
type Res = { card: Card; r: 'ok' | 'pass' | 'foul'; by?: string };

const HAT_PHASES = [
  { name: 'Ronda 1 · Describir', rule: 'Puedes decir todo lo que quieras menos el nombre.' },
  { name: 'Ronda 2 · Una palabra', rule: 'Solo puedes decir UNA palabra por carta.' },
  { name: 'Ronda 3 · Mímica', rule: 'Sin hablar: solo gestos y sonidos… o ni eso.' },
];

function TeamTurns({
  players,
  teams,
  seconds,
  deck,
  mode,
  turnsEach,
  canFoul,
  verb,
  solo,
  onEnd,
  onExit,
}: {
  players: LP[];
  /** Con solo, un equipo por jugador */
  teams: Team[];
  solo: boolean;
  seconds: number;
  deck: Card[];
  /** endless: se van sacando cartas; hat: el mismo mazo en 3 rondas hasta acabarlo */
  mode: 'endless' | 'hat';
  turnsEach: number;
  canFoul: boolean;
  verb: string;
  onEnd: (scores: number[]) => void;
  onExit: () => void;
}) {
  const [scores, setScores] = useState(() => teams.map(() => 0));
  const [turnNo, setTurnNo] = useState(0);
  const [phase, setPhase] = useState(0);
  const [pile, setPile] = useState<Card[]>(() => shuffle(deck));
  const [stage, setStage] = useState<'ready' | 'play' | 'turnEnd' | 'phaseEnd' | 'end'>('ready');
  const [log, setLog] = useState<Res[]>([]);
  const P = (id: string) => players.find((p) => p.id === id);

  const nT = teams.length;
  const team = turnNo % nT;
  const describer = teams[team].ids[Math.floor(turnNo / nT) % teams[team].ids.length];
  /** Cada uno por su cuenta con 3 o más: también puntúa quien lo adivina */
  const creditGuesser = solo && nT >= 3;

  const endTurn = () => setStage((s) => (s === 'play' ? 'turnEnd' : s));
  const left = useCountdown(stage === 'play', seconds, endTurn);

  const card = pile[0];
  const answer = (r: Res['r'], guesser?: string) => {
    if (!card) return;
    vibrate(r === 'ok' ? 40 : 120);
    if (r === 'ok') beep(1200, 80, 0.2);
    setLog((l) => [...l, { card, r, by: guesser }]);
    const g = guesser ? teams.findIndex((t) => t.ids.includes(guesser)) : -1;
    setScores((s) => s.map((v, i) => v + (i === team ? (r === 'ok' ? 1 : r === 'foul' ? -1 : 0) : 0) + (i === g ? 1 : 0)));
    let rest = pile.slice(1);
    if (mode === 'hat' && r !== 'ok') rest = [...rest, card];
    if (mode === 'endless' && rest.length === 0) rest = shuffle(deck);
    setPile(rest);
    if (mode === 'hat' && rest.length === 0) setStage('phaseEnd');
  };

  const nextTurn = () => {
    const n = turnNo + 1;
    setTurnNo(n);
    setLog([]);
    if (mode === 'endless' && n >= turnsEach * nT) {
      setStage('end');
      onEnd(scores);
      return;
    }
    setStage('ready');
  };

  const nextPhase = () => {
    setLog([]);
    if (phase + 1 >= HAT_PHASES.length) {
      setStage('end');
      onEnd(scores);
      return;
    }
    setPhase(phase + 1);
    setPile(shuffle(deck));
    setTurnNo(turnNo + 1);
    setStage('ready');
  };

  const head =
    mode === 'hat' ? (
      <p className="round-label">
        {HAT_PHASES[phase].name} · quedan {pile.length} de {deck.length}
      </p>
    ) : (
      <p className="round-label">
        Turno {Math.min(turnNo + 1, turnsEach * nT)} de {turnsEach * nT}
      </p>
    );

  if (stage === 'end') {
    const top = Math.max(...scores);
    const best = teams.filter((_, i) => scores[i] === top);
    const title =
      best.length > 1 ? '¡Empate!' : solo ? `¡Gana ${best[0].icon} ${best[0].name}!` : `¡Gana el ${best[0].icon} ${best[0].name}!`;
    return (
      <div className="page">
        <div className="center-block" data-testid="team-final">
          <div className="big-emoji">🏆</div>
          <h1 className="title center">{title}</h1>
        </div>
        <ScoreCard teams={teams} players={players} scores={scores} solo={solo} />
        <button className="btn btn-primary btn-huge" onClick={onExit}>
          Volver a los juegos
        </button>
      </div>
    );
  }

  if (stage === 'ready') {
    const d = P(describer);
    return (
      <div className="page pass-page" data-testid="turn-ready">
        {head}
        <div className="big-emoji">{d?.emoji}</div>
        <h1 className="title center">Pásale el móvil a {d?.name}</h1>
        <p className="center">
          {solo ? `${verb[0].toUpperCase()}${verb.slice(1)}; ${nT === 2 ? 'el otro adivina' : 'los demás adivinan'}. Tienes ${seconds} s.` : `${teams[team].icon} ${teams[team].name}: ${verb}. Tenéis ${seconds} s.`}
        </p>
        {mode === 'hat' && <p className="center muted">{HAT_PHASES[phase].rule}</p>}
        <ScoreCard teams={teams} players={players} scores={scores} solo={solo} />
        <button
          className="btn btn-primary btn-huge"
          onClick={() => {
            unlockAudio();
            setStage('play');
          }}
        >
          ¡Empezar!
        </button>
        <button className="link muted-link" onClick={onExit}>
          ‹ Dejar el juego
        </button>
      </div>
    );
  }

  if (stage === 'play') {
    return (
      <div className="page">
        {head}
        <p className={`center mono big-count ${left <= 5 ? 'is-hot-text' : ''}`} data-testid="turn-left">
          {left} s
        </p>
        <div className="card word-card" data-testid="word-card">
          {card?.sub && <span className="label">{card.sub}</span>}
          <b className="word-big" data-testid="word">
            {card?.text}
          </b>
          {card?.forbid && (
            <ul className="forbid-list" data-testid="forbid">
              {card.forbid.map((f) => (
                <li key={f}>🚫 {f}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="turn-actions">
          {creditGuesser ? (
            <div className="guesser-grid" data-testid="guessers">
              <span className="label">✅ ¿Quién lo ha acertado?</span>
              {players
                .filter((x) => x.id !== describer)
                .map((x) => (
                  <button key={x.id} className="btn btn-ok" aria-label={`Lo acertó ${x.name}`} onClick={() => answer('ok', x.id)}>
                    {x.emoji} {x.name}
                  </button>
                ))}
            </div>
          ) : (
            <button className="btn btn-ok btn-huge" onClick={() => answer('ok')}>
              ✅ ¡Acertado!
            </button>
          )}
          <div className="footer-row">
            <button className="btn btn-soft" onClick={() => answer('pass')}>
              ⏭️ Pasar
            </button>
            {canFoul && (
              <button className="btn btn-danger" onClick={() => answer('foul')}>
                ⛔ Dijo una prohibida
              </button>
            )}
          </div>
        </div>
        <p className="center muted small">
          Puntos {teams[team].icon} {solo ? teams[team].name : ''} {scores[team]}
        </p>
        <button className="link muted-link" onClick={endTurn}>
          Acabar el turno ya
        </button>
      </div>
    );
  }

  // turnEnd / phaseEnd
  const oks = log.filter((l) => l.r === 'ok').length;
  const fouls = log.filter((l) => l.r === 'foul').length;
  return (
    <div className="page" data-testid="turn-end">
      {head}
      <h1 className="title center">
        {stage === 'phaseEnd' ? '🎩 ¡Se acabaron las cartas!' : '⏰ ¡Tiempo!'}
      </h1>
      <p className="center">
        {teams[team].icon} {teams[team].name}: +{oks}
        {fouls ? ` y −${fouls}` : ''}
      </p>
      <div className="card rank-list">
        <span className="label">Este turno</span>
        {log.length === 0 && <p className="muted small">Nada esta vez.</p>}
        {log.map((l, i) => (
          <div key={i} className="rank-row">
            <span className="rank-emoji">{l.r === 'ok' ? '✅' : l.r === 'foul' ? '⛔' : '⏭️'}</span>
            <span className="rank-name">{l.card.text}</span>
            {l.by && <span className="muted small">{P(l.by)?.emoji} {P(l.by)?.name}</span>}
          </div>
        ))}
      </div>
      <ScoreCard teams={teams} players={players} scores={scores} solo={solo} />
      {stage === 'phaseEnd' ? (
        <button className="btn btn-primary btn-huge" onClick={nextPhase}>
          {phase + 1 >= HAT_PHASES.length ? 'Ver quién gana' : `Empezar ${HAT_PHASES[phase + 1].name}`}
        </button>
      ) : (
        <button className="btn btn-primary btn-huge" onClick={nextTurn}>
          {mode === 'endless' && turnNo + 1 >= turnsEach * nT ? 'Ver quién gana' : 'Siguiente turno'}
        </button>
      )}
    </div>
  );
}

/** Con menos de 4 no hay equipos: cada uno por su cuenta */
const canTeams = (players: LP[]) => players.length >= 4;

/** Cómo se puntúa jugando cada uno por su cuenta */
const soloRule = (n: number) =>
  n === 2
    ? 'Con dos: uno describe y el otro adivina, y os vais turnando. Cada acierto es un punto para quien describe: gana quien mejor lo explique.'
    : 'Cada uno por su cuenta: por turnos, uno describe y los demás adivinan. Cada acierto da +1 a quien describe y +1 a quien lo adivina.';

/** Pantalla común de preparación: por equipos o cada uno por su cuenta */
function TeamSetup({
  title,
  howto,
  players,
  teams,
  setTeams,
  solo,
  setSolo,
  children,
  onStart,
  onExit,
}: {
  title: string;
  howto: string;
  players: LP[];
  teams: Team[];
  setTeams: (t: Team[]) => void;
  solo: boolean;
  setSolo: (v: boolean) => void;
  children?: React.ReactNode;
  onStart: () => void;
  onExit: () => void;
}) {
  return (
    <div className="page">
      <h1 className="title center">{title}</h1>
      <p className="center muted small">{howto}</p>
      {canTeams(players) && (
        <div className="seg seg-wide" role="radiogroup" aria-label="Cómo jugar">
          {(
            [
              [false, '👥 Por equipos'],
              [true, '🙋 Cada uno por su cuenta'],
            ] as const
          ).map(([v, l]) => (
            <button key={l} role="radio" aria-checked={solo === v} className={`seg-btn ${solo === v ? 'is-on' : ''}`} onClick={() => setSolo(v)}>
              {l}
            </button>
          ))}
        </div>
      )}
      {solo ? (
        <p className="card small" data-testid="solo-rule">
          {soloRule(players.length)}
        </p>
      ) : (
        <TeamsCard teams={teams} players={players} onShuffle={() => setTeams(makeTeams(players))} />
      )}
      <div className="card">{children}</div>
      <button className="btn btn-primary btn-huge" onClick={onStart}>
        Empezar
      </button>
      <button className="link muted-link" onClick={onExit}>
        ‹ Cambiar de juego
      </button>
    </div>
  );
}

const teamPoints = (teams: Team[], scores: number[]) =>
  Object.fromEntries(teams.flatMap((t, i) => t.ids.map((id) => [id, scores[i]])));

// ───────── Tabú ─────────

export function LocalTabu({ players, addPoints, onExit }: Props) {
  const [teams, setTeams] = useState(() => makeTeams(players));
  const [solo, setSolo] = useState(() => !canTeams(players));
  const [order] = useState(() => soloTeams(shuffle(players)));
  const playTeams = solo ? order : teams;
  const [seconds, setSeconds] = useState(60);
  const [turns, setTurns] = useState(3);
  const [go, setGo] = useState(false);
  if (go)
    return (
      <TeamTurns
        players={players}
        teams={playTeams}
        solo={solo}
        seconds={seconds}
        deck={TABU.map((c) => ({ text: c.w, forbid: c.f }))}
        mode="endless"
        turnsEach={turns}
        canFoul
        verb="describe la palabra sin decir las prohibidas"
        onEnd={(s) => addPoints(teamPoints(playTeams, s))}
        onExit={onExit}
      />
    );
  return (
    <TeamSetup
      title="🚫 Tabú"
      howto="Hay que describir la palabra sin decir ninguna de las 4 prohibidas. Acierto: +1. Prohibida: −1. Se puede pasar."
      players={players}
      teams={teams}
      setTeams={setTeams}
      solo={solo}
      setSolo={setSolo}
      onStart={() => setGo(true)}
      onExit={onExit}
    >
      <Stepper label="Segundos por turno" text={`${seconds} s`} onMinus={() => setSeconds(clamp(seconds - 15, 30, 180))} onPlus={() => setSeconds(clamp(seconds + 15, 30, 180))} />
      <Stepper label={solo ? 'Turnos por jugador' : 'Turnos por equipo'} text={String(turns)} testid="turns-each" onMinus={() => setTurns(clamp(turns - 1, 1, 10))} onPlus={() => setTurns(clamp(turns + 1, 1, 10))} />
    </TeamSetup>
  );
}

// ───────── Mímica ─────────

export function LocalMimica({ players, addPoints, onExit }: Props) {
  const [teams, setTeams] = useState(() => makeTeams(players));
  const [solo, setSolo] = useState(() => !canTeams(players));
  const [order] = useState(() => soloTeams(shuffle(players)));
  const playTeams = solo ? order : teams;
  const [seconds, setSeconds] = useState(60);
  const [turns, setTurns] = useState(3);
  const [cats, setCats] = useState<string[]>([]);
  const [go, setGo] = useState(false);
  const deck = MIMICA.filter((c) => !cats.length || cats.includes(c.cat)).flatMap((c) => c.items.map((t) => ({ text: t, sub: `${c.icon} ${c.cat}` })));
  if (go)
    return (
      <TeamTurns
        players={players}
        teams={playTeams}
        solo={solo}
        seconds={seconds}
        deck={deck}
        mode="endless"
        turnsEach={turns}
        canFoul={false}
        verb="representa sin hablar"
        onEnd={(s) => addPoints(teamPoints(playTeams, s))}
        onExit={onExit}
      />
    );
  return (
    <TeamSetup
      title="🎭 Mímica"
      howto="Hay que representar con gestos, sin hablar, lo que sale en el móvil, y que lo adivinen antes de que acabe el tiempo. Cada acierto: +1."
      players={players}
      teams={teams}
      setTeams={setTeams}
      solo={solo}
      setSolo={setSolo}
      onStart={() => setGo(true)}
      onExit={onExit}
    >
      <span className="label">Categorías</span>
      <div className="cat-grid" data-testid="mimica-cats">
        <button className={`cat-btn ${cats.length === 0 ? 'is-on' : ''}`} aria-pressed={cats.length === 0} onClick={() => setCats([])}>
          🎲 Todas
        </button>
        {MIMICA.map((c) => {
          const on = cats.includes(c.cat);
          return (
            <button key={c.cat} className={`cat-btn ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => setCats(on ? cats.filter((x) => x !== c.cat) : [...cats, c.cat])}>
              {c.icon} {c.cat}
            </button>
          );
        })}
      </div>
      <Stepper label="Segundos por turno" text={`${seconds} s`} onMinus={() => setSeconds(clamp(seconds - 15, 30, 180))} onPlus={() => setSeconds(clamp(seconds + 15, 30, 180))} />
      <Stepper label={solo ? 'Turnos por jugador' : 'Turnos por equipo'} text={String(turns)} testid="turns-each" onMinus={() => setTurns(clamp(turns - 1, 1, 10))} onPlus={() => setTurns(clamp(turns + 1, 1, 10))} />
    </TeamSetup>
  );
}

// ───────── El sombrero ─────────

export function LocalSombrero({ players, addPoints, onExit }: Props) {
  const { toast } = useUi();
  const [teams, setTeams] = useState(() => makeTeams(players));
  const [solo, setSolo] = useState(() => !canTeams(players));
  const [order] = useState(() => soloTeams(shuffle(players)));
  const playTeams = solo ? order : teams;
  const [seconds, setSeconds] = useState(45);
  const [source, setSource] = useState<'azar' | 'escribir'>('azar');
  const [count, setCount] = useState(30);
  const [perPlayer, setPerPlayer] = useState(3);
  const [stage, setStage] = useState<'setup' | 'write' | 'play'>('setup');
  const [writer, setWriter] = useState(0);
  const [written, setWritten] = useState<string[]>([]);
  const [mineNow, setMineNow] = useState<string[]>([]);
  const [txt, setTxt] = useState('');
  const [peek, setPeek] = useState(false);
  const [deck, setDeck] = useState<Card[]>([]);

  if (stage === 'play')
    return (
      <TeamTurns
        players={players}
        teams={playTeams}
        solo={solo}
        seconds={seconds}
        deck={deck}
        mode="hat"
        turnsEach={0}
        canFoul={false}
        verb={solo ? 'haz que adivinen todos los nombres que puedas' : 'haz que tu equipo adivine todos los nombres que puedas'}
        onEnd={(s) => addPoints(teamPoints(playTeams, s))}
        onExit={onExit}
      />
    );

  if (stage === 'write') {
    const p = players[writer];
    if (!peek)
      return (
        <div className="page pass-page" data-testid="hat-pass">
          <p className="round-label">
            Escribiendo {writer + 1} de {players.length}
          </p>
          <div className="big-emoji">{p.emoji}</div>
          <h1 className="title center">Pásale el móvil a {p.name}</h1>
          <p className="center muted">Que nadie más mire: va a escribir {perPlayer} nombres en secreto.</p>
          <button className="btn btn-primary btn-huge" onClick={() => setPeek(true)}>
            Soy {p.name}
          </button>
        </div>
      );
    const add = (e: React.FormEvent) => {
      e.preventDefault();
      const n = txt.trim().slice(0, 40);
      if (!n) return;
      if ([...written, ...mineNow].some((w) => w.toLowerCase() === n.toLowerCase())) return toast('Ese ya está en el sombrero');
      const mine = [...mineNow, n];
      setTxt('');
      if (mine.length < perPlayer) return setMineNow(mine);
      const all = [...written, ...mine];
      setWritten(all);
      setMineNow([]);
      setPeek(false);
      if (writer + 1 >= players.length) {
        setDeck(all.map((t) => ({ text: t })));
        setStage('play');
      } else setWriter(writer + 1);
    };
    return (
      <div className="page" data-testid="hat-write">
        <h1 className="title center">🎩 {p.name}, escribe un famoso</h1>
        <p className="center muted">
          Personas reales o personajes que conozca todo el mundo. Llevas {mineNow.length} de {perPlayer}.
        </p>
        <form className="answer-row" onSubmit={add}>
          <input className="input" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Nombre" aria-label="Nombre para el sombrero" maxLength={40} autoFocus />
          <button className="btn btn-primary" disabled={!txt.trim()}>
            Añadir
          </button>
        </form>
        <button
          className="link"
          onClick={() => {
            const free = FAMOSOS.filter((f) => ![...written, ...mineNow].includes(f));
            setTxt(free[Math.floor(Math.random() * free.length)] ?? '');
          }}
        >
          🎲 Que me lo sugiera
        </button>
      </div>
    );
  }

  return (
    <TeamSetup
      title="🎩 El sombrero"
      howto="Las mismas cartas se juegan 3 veces: primero describiendo, luego con una sola palabra y al final con mímica. Cada carta acertada: +1. Gana quien tenga más puntos al acabar las 3 rondas."
      players={players}
      teams={teams}
      setTeams={setTeams}
      solo={solo}
      setSolo={setSolo}
      onStart={() => {
        unlockAudio();
        if (source === 'azar') {
          setDeck(shuffle(FAMOSOS).slice(0, count).map((t) => ({ text: t })));
          setStage('play');
        } else {
          setWriter(0);
          setWritten([]);
          setStage('write');
        }
      }}
      onExit={onExit}
    >
      <div className="row-between">
        <span className="text">Cartas</span>
        <div className="seg" role="radiogroup" aria-label="Cartas">
          {(
            [
              ['azar', '🎲 Al azar'],
              ['escribir', '✍️ Las escribimos'],
            ] as const
          ).map(([v, l]) => (
            <button key={v} role="radio" aria-checked={source === v} className={`seg-btn ${source === v ? 'is-on' : ''}`} onClick={() => setSource(v)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {source === 'azar' ? (
        <Stepper label="Número de cartas" text={String(count)} testid="hat-count" onMinus={() => setCount(clamp(count - 5, 10, 60))} onPlus={() => setCount(clamp(count + 5, 10, 60))} />
      ) : (
        <Stepper label="Nombres por persona" text={String(perPlayer)} onMinus={() => setPerPlayer(clamp(perPlayer - 1, 1, 6))} onPlus={() => setPerPlayer(clamp(perPlayer + 1, 1, 6))} />
      )}
      <Stepper label="Segundos por turno" text={`${seconds} s`} onMinus={() => setSeconds(clamp(seconds - 15, 30, 120))} onPlus={() => setSeconds(clamp(seconds + 15, 30, 120))} />
    </TeamSetup>
  );
}

// ───────── Móvil en la frente ─────────

/** Inclinar el móvil: pantalla hacia el suelo = acierto, hacia el techo = pasar (con la gravedad del sensor) */
function useTilt(active: boolean, onTilt: (dir: 'down' | 'up') => void) {
  const cb = useRef(onTilt);
  cb.current = onTilt;
  useEffect(() => {
    if (!active) return;
    let armed = true;
    const on = (e: DeviceMotionEvent) => {
      const z = e.accelerationIncludingGravity?.z;
      if (z == null) return;
      if (Math.abs(z) < 3.5) armed = true;
      else if (armed && Math.abs(z) > 7.5) {
        armed = false;
        cb.current(z < 0 ? 'down' : 'up');
      }
    };
    window.addEventListener('devicemotion', on);
    return () => window.removeEventListener('devicemotion', on);
  }, [active]);
}

async function askMotionPermission(): Promise<boolean> {
  const D = (window as any).DeviceMotionEvent;
  if (D && typeof D.requestPermission === 'function') {
    try {
      return (await D.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
  return typeof D !== 'undefined';
}

export function LocalFrente({ players, addPoints, onExit }: Props) {
  const { toast } = useUi();
  const [cats, setCats] = useState<string[]>([]);
  const [seconds, setSeconds] = useState(60);
  const [tilt, setTilt] = useState(false);
  const [order, setOrder] = useState<LP[]>([]);
  const [i, setI] = useState(0);
  const [stage, setStage] = useState<'setup' | 'ready' | 'count' | 'play' | 'turnEnd' | 'end'>('setup');
  const [pile, setPile] = useState<{ w: string; c: string }[]>([]);
  const [log, setLog] = useState<Res[]>([]);
  const [score, setScore] = useState<Record<string, number>>({});
  const [flash, setFlash] = useState<'' | 'ok' | 'pass'>('');
  const [count, setCount] = useState(3);

  const bank = IMPOSTOR_WORDS.filter((c) => !cats.length || cats.includes(c.cat)).flatMap((c) => c.words.map((w) => ({ w, c: `${c.icon} ${c.cat}` })));
  const p = order[i];
  const finishTurn = () => setStage((s) => (s === 'play' ? 'turnEnd' : s));
  const left = useCountdown(stage === 'play', seconds, finishTurn);

  useEffect(() => {
    if (stage !== 'count') return;
    setCount(3);
    let n = 3;
    beep(660, 100, 0.2);
    const t = window.setInterval(() => {
      n--;
      if (n <= 0) {
        window.clearInterval(t);
        beep(990, 200, 0.3);
        setStage('play');
      } else {
        setCount(n);
        beep(660, 100, 0.2);
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, [stage]);

  const answer = (r: 'ok' | 'pass') => {
    const cur = pile[0];
    if (!cur || stage !== 'play') return;
    vibrate(r === 'ok' ? 60 : 150);
    beep(r === 'ok' ? 1300 : 300, 120, 0.25);
    setFlash(r);
    window.setTimeout(() => setFlash(''), 350);
    setLog((l) => [...l, { card: { text: cur.w }, r }]);
    if (r === 'ok') setScore((s) => ({ ...s, [p.id]: (s[p.id] ?? 0) + 1 }));
    setPile((x) => (x.length > 1 ? x.slice(1) : shuffle(bank)));
  };
  useTilt(stage === 'play' && tilt, (d) => answer(d === 'down' ? 'ok' : 'pass'));

  if (stage === 'setup')
    return (
      <div className="page">
        <h1 className="title center">🤳 Móvil en la frente</h1>
        <p className="center muted small">
          Por turnos, cada uno se pone el móvil en la frente con la pantalla hacia los demás. Ellos le dan pistas y tiene que adivinar la palabra.
          Toca la mitad derecha de la pantalla si acierta y la izquierda para pasar.
        </p>
        <div className="card">
          <span className="label">Categorías</span>
          <div className="cat-grid" data-testid="frente-cats">
            <button className={`cat-btn ${cats.length === 0 ? 'is-on' : ''}`} aria-pressed={cats.length === 0} onClick={() => setCats([])}>
              🎲 Todas
            </button>
            {IMPOSTOR_WORDS.map((c) => {
              const on = cats.includes(c.cat);
              return (
                <button key={c.cat} className={`cat-btn ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => setCats(on ? cats.filter((x) => x !== c.cat) : [...cats, c.cat])}>
                  {c.icon} {c.cat}
                </button>
              );
            })}
          </div>
          <Stepper label="Segundos por turno" text={`${seconds} s`} onMinus={() => setSeconds(clamp(seconds - 15, 30, 180))} onPlus={() => setSeconds(clamp(seconds + 15, 30, 180))} />
          <button role="switch" aria-checked={tilt} className="toggle-row" onClick={() => setTilt(!tilt)}>
            <span className="toggle-text">
              <span className="text">Responder inclinando el móvil</span>
              <span className="muted small">Hacia el suelo = acierto · hacia el techo = pasar. Los toques siguen funcionando.</span>
            </span>
            <span className={`switch ${tilt ? 'is-on' : ''}`} aria-hidden="true">
              <span />
            </span>
          </button>
        </div>
        <button
          className="btn btn-primary btn-huge"
          onClick={async () => {
            unlockAudio();
            if (tilt && !(await askMotionPermission())) {
              setTilt(false);
              toast('Sin permiso para el sensor: se juega tocando la pantalla');
            }
            setOrder(shuffle(players));
            setI(0);
            setScore({});
            setStage('ready');
          }}
        >
          Empezar
        </button>
        <button className="link muted-link" onClick={onExit}>
          ‹ Cambiar de juego
        </button>
      </div>
    );

  if (stage === 'ready')
    return (
      <div className="page pass-page" data-testid="frente-ready">
        <p className="round-label">
          Turno {i + 1} de {order.length}
        </p>
        <div className="big-emoji">{p.emoji}</div>
        <h1 className="title center">Le toca a {p.name}</h1>
        <p className="center muted">Ponte el móvil en la frente, con la pantalla mirando a los demás, y pulsa empezar.</p>
        <button
          className="btn btn-primary btn-huge"
          onClick={() => {
            setPile(shuffle(bank));
            setLog([]);
            setStage('count');
          }}
        >
          Empezar
        </button>
      </div>
    );

  if (stage === 'count')
    return (
      <div className="page frente-page">
        <p className="frente-count">{count}</p>
      </div>
    );

  if (stage === 'play') {
    const cur = pile[0];
    return (
      <div className={`frente-page frente-play ${flash ? `flash-${flash}` : ''}`} data-testid="frente-play">
        <button className="frente-half frente-pass" aria-label="Pasar" onClick={() => answer('pass')} />
        <button className="frente-half frente-ok" aria-label="Acertado" onClick={() => answer('ok')} />
        <div className="frente-center">
          <span className="frente-cat">{cur?.c}</span>
          <b className="frente-word" data-testid="frente-word">
            {cur?.w}
          </b>
          <span className="frente-time mono">{left}</span>
          <span className="frente-hint">◀ pasar · acierto ▶</span>
        </div>
      </div>
    );
  }

  if (stage === 'turnEnd') {
    const oks = log.filter((l) => l.r === 'ok').length;
    const last = i + 1 >= order.length;
    return (
      <div className="page" data-testid="frente-end">
        <h1 className="title center">
          ⏰ {p.name}: {oks} {oks === 1 ? 'acierto' : 'aciertos'}
        </h1>
        <div className="card rank-list">
          {log.map((l, k) => (
            <div key={k} className="rank-row">
              <span className="rank-emoji">{l.r === 'ok' ? '✅' : '⏭️'}</span>
              <span className="rank-name">{l.card.text}</span>
            </div>
          ))}
          {log.length === 0 && <p className="muted small">Ninguna palabra.</p>}
        </div>
        <button
          className="btn btn-primary btn-huge"
          onClick={() => {
            if (last) {
              addPoints(score);
              setStage('end');
            } else {
              setI(i + 1);
              setStage('ready');
            }
          }}
        >
          {last ? 'Ver quién gana' : 'Siguiente jugador'}
        </button>
      </div>
    );
  }

  const ranked = [...order].sort((a, b) => (score[b.id] ?? 0) - (score[a.id] ?? 0));
  return (
    <div className="page" data-testid="frente-final">
      <div className="center-block">
        <div className="big-emoji">🏆</div>
        <h1 className="title center">¡Gana {ranked[0]?.name}!</h1>
      </div>
      <div className="card rank-list">
        {ranked.map((x, k) => (
          <div key={x.id} className="rank-row">
            <span className="rank-pos">{k + 1}º</span>
            <span className="rank-emoji">{x.emoji}</span>
            <span className="rank-name">{x.name}</span>
            <span className="rank-pts">{score[x.id] ?? 0}</span>
          </div>
        ))}
      </div>
      <button className="btn btn-primary btn-huge" onClick={() => setStage('setup')}>
        Jugar otra vez
      </button>
      <button className="link muted-link" onClick={onExit}>
        ‹ Cambiar de juego
      </button>
    </div>
  );
}

// ───────── Cadena de dibujos ─────────

type Stroke = number[];
type Step = { by: string; text?: string; strokes?: Stroke[] };

/** Lienzo sencillo: guarda los trazos en coordenadas 0–1000 (como el dibujo online) */
function Sketch({ onChange }: { onChange: (s: Stroke[]) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const cur = useRef<Stroke | null>(null);

  const setup = () => {
    const c = canvas.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    c.width = r.width * dpr;
    c.height = r.height * dpr;
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = 4;
    g.strokeStyle = '#111';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, r.width, r.height);
  };
  useEffect(setup, []);

  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * 1000), Math.round(((e.clientY - r.top) / r.height) * 1000)];
  };
  const seg = (s: Stroke) => {
    const c = canvas.current;
    if (!c || s.length < 4) return;
    const r = c.getBoundingClientRect();
    const g = c.getContext('2d')!;
    const n = s.length;
    g.beginPath();
    g.moveTo((s[n - 4] / 1000) * r.width, (s[n - 3] / 1000) * r.height);
    g.lineTo((s[n - 2] / 1000) * r.width, (s[n - 1] / 1000) * r.height);
    g.stroke();
  };

  return (
    <>
      <canvas
        ref={canvas}
        className="draw-canvas is-active"
        data-testid="sketch"
        onPointerDown={(e) => {
          e.preventDefault();
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          const [x, y] = pos(e);
          cur.current = [x, y];
          strokes.current.push(cur.current);
          onChange(strokes.current);
        }}
        onPointerMove={(e) => {
          if (!cur.current) return;
          const [x, y] = pos(e);
          const s = cur.current;
          if (Math.abs(s[s.length - 2] - x) + Math.abs(s[s.length - 1] - y) < 4) return;
          s.push(x, y);
          seg(s);
        }}
        onPointerUp={() => {
          cur.current = null;
          onChange([...strokes.current]);
        }}
        onPointerCancel={() => (cur.current = null)}
      />
      <button
        className="link"
        onClick={() => {
          strokes.current = [];
          onChange([]);
          setup();
        }}
      >
        🧽 Borrar y empezar otra vez
      </button>
    </>
  );
}

export function LocalTelefono({ players, onExit }: Props) {
  const [seconds, setSeconds] = useState(60);
  const [order, setOrder] = useState<LP[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [peek, setPeek] = useState(false);
  const [stage, setStage] = useState<'setup' | 'step' | 'show'>('setup');
  const [txt, setTxt] = useState('');
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [shown, setShown] = useState(1);

  const k = steps.length;
  const p = order[k];
  const drawing = k % 2 === 1;
  const prev = steps[k - 1];

  const push = (s: Step) => {
    const all = [...steps, s];
    setSteps(all);
    setTxt('');
    setStrokes([]);
    setPeek(false);
    if (all.length >= order.length) {
      setShown(1);
      setStage('show');
    }
  };
  const strokesRef = useRef<Stroke[]>([]);
  strokesRef.current = strokes;
  const left = useCountdown(stage === 'step' && peek && drawing, seconds, () => push({ by: p.id, strokes: strokesRef.current.filter((s) => s.length >= 2) }));

  if (stage === 'setup')
    return (
      <div className="page">
        <h1 className="title center">✏️ Cadena de dibujos</h1>
        <p className="center muted small">
          El primero escribe una frase. El siguiente la dibuja sin ver nada más. El siguiente mira solo el dibujo y escribe qué cree que es. Y así
          hasta que hayáis pasado todos. Al final se ve en qué ha acabado la frase.
        </p>
        <div className="card">
          <Stepper label="Segundos para dibujar" text={`${seconds} s`} onMinus={() => setSeconds(clamp(seconds - 15, 15, 180))} onPlus={() => setSeconds(clamp(seconds + 15, 15, 180))} />
          <p className="muted small">Mejor con número par de jugadores… pero vale cualquiera a partir de 3.</p>
        </div>
        <button
          className="btn btn-primary btn-huge"
          onClick={() => {
            unlockAudio();
            setOrder(shuffle(players));
            setSteps([]);
            setPeek(false);
            setStage('step');
          }}
        >
          Empezar
        </button>
        <button className="link muted-link" onClick={onExit}>
          ‹ Cambiar de juego
        </button>
      </div>
    );

  if (stage === 'show') {
    return (
      <div className="page" data-testid="tel-show">
        <h1 className="title center">📜 Así ha quedado</h1>
        {steps.slice(0, shown).map((s, i) => {
          const who = order[i];
          return (
            <div key={i} className="card tel-step">
              <span className="label">
                {who.emoji} {who.name} {s.strokes ? 'dibujó' : i === 0 ? 'escribió' : 'creyó que era'}
              </span>
              {s.strokes ? <Drawing strokes={s.strokes} /> : <p className="question-text">«{s.text}»</p>}
            </div>
          );
        })}
        {shown < steps.length ? (
          <button className="btn btn-primary btn-huge" onClick={() => setShown(shown + 1)}>
            Ver el siguiente
          </button>
        ) : (
          <>
            <button className="btn btn-primary btn-huge" onClick={() => setStage('setup')}>
              Otra cadena
            </button>
            <button className="link muted-link" onClick={onExit}>
              ‹ Cambiar de juego
            </button>
          </>
        )}
      </div>
    );
  }

  if (!peek)
    return (
      <div className="page pass-page" data-testid="tel-pass">
        <p className="round-label">
          Paso {k + 1} de {order.length}
        </p>
        <div className="big-emoji">{p.emoji}</div>
        <h1 className="title center">Pásale el móvil a {p.name}</h1>
        <p className="center muted">{k === 0 ? 'Va a escribir la frase inicial.' : drawing ? 'Va a dibujar una frase.' : 'Va a adivinar un dibujo.'}</p>
        <button className="btn btn-primary btn-huge" onClick={() => setPeek(true)}>
          Soy {p.name}
        </button>
      </div>
    );

  if (drawing)
    return (
      <div className="page draw-wrap" data-testid="tel-draw">
        <p className="center draw-head">
          Dibuja: <b>{prev?.text}</b> · <span className="mono">{left} s</span>
        </p>
        <Sketch onChange={setStrokes} />
        <button className="btn btn-primary" onClick={() => push({ by: p.id, strokes: strokes.filter((s) => s.length >= 2) })}>
          ✅ Listo, tapar y pasar
        </button>
      </div>
    );

  return (
    <div className="page" data-testid="tel-write">
      {k === 0 ? (
        <h1 className="title center">Escribe una frase para dibujar</h1>
      ) : (
        <>
          <h1 className="title center">¿Qué es este dibujo?</h1>
          <Drawing strokes={prev?.strokes ?? []} />
        </>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (txt.trim()) push({ by: p.id, text: txt.trim().slice(0, 80) });
        }}
      >
        <input className="input" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={k === 0 ? 'Un pingüino haciendo surf' : 'Creo que es…'} aria-label="Tu frase" maxLength={80} />
        <button className="btn btn-primary" disabled={!txt.trim()}>
          Tapar y pasar
        </button>
      </form>
      {k === 0 && (
        <button className="link" onClick={() => setTxt(FRASES_DIBUJO[Math.floor(Math.random() * FRASES_DIBUJO.length)])}>
          🎲 Sugiéreme una
        </button>
      )}
    </div>
  );
}
