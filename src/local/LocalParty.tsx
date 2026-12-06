import { useEffect, useRef, useState } from 'react';
import { beep, unlockAudio, vibrate } from '../lib/sound';
import { useUi } from '../components/ui';
import { shuffle } from '../games/framework';
import { Drawing } from '../games/dibujo';
import { IMPOSTOR_WORDS } from '../games/impostorWords';
import { FAMOSOS, FRASES_DIBUJO, MIMICA, PALABRAS, TABU } from './localBanks';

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
  { name: 'Equipo Verde', icon: '🟢' },
  { name: 'Equipo Amarillo', icon: '🟡' },
  { name: 'Equipo Morado', icon: '🟣' },
  { name: 'Equipo Naranja', icon: '🟠' },
];

/** Reparte al azar en n equipos (por defecto 2) */
function makeTeams(players: LP[], n = 2): Team[] {
  const s = shuffle(players.map((p) => p.id));
  return TEAM_LOOK.slice(0, n).map((t, i) => ({ ...t, ids: s.filter((_, k) => k % n === i) }));
}

/**
 * Equipos a mano: cuántos equipos (o parejas) y quién va en cada uno. Tocar a alguien lo pasa al
 * equipo siguiente. Cada equipo necesita al menos minSize jugadores.
 */
function TeamEditor({ players, teams, setTeams, minSize }: { players: LP[]; teams: Team[]; setTeams: (t: Team[]) => void; minSize: number }) {
  const P = (id: string) => players.find((p) => p.id === id);
  const maxTeams = Math.max(2, Math.min(TEAM_LOOK.length, Math.floor(players.length / minSize)));
  const n = teams.length;
  const pairs = teams.every((t) => t.ids.length === 2);
  const move = (id: string, from: number) =>
    setTeams(
      teams.map((t, i) =>
        i === from ? { ...t, ids: t.ids.filter((x) => x !== id) } : i === (from + 1) % n ? { ...t, ids: [...t.ids, id] } : t,
      ),
    );
  return (
    <div className="card stack" data-testid="teams">
      <Stepper
        label={pairs ? 'Parejas' : 'Equipos'}
        text={String(n)}
        testid="team-count"
        onMinus={() => n > 2 && setTeams(makeTeams(players, n - 1))}
        onPlus={() => n < maxTeams && setTeams(makeTeams(players, n + 1))}
      />
      <p className="muted small">Toca a alguien para pasarlo al equipo siguiente.</p>
      <div className="teams-grid">
        {teams.map((t, i) => (
          <div key={t.name} className="team-col" data-testid={`team-${i}`}>
            <b>
              {t.icon} {t.name}
            </b>
            {t.ids.map((id) => (
              <button key={id} className="team-member" aria-label={`Cambiar de equipo a ${P(id)?.name}`} onClick={() => move(id, i)}>
                {P(id)?.emoji} {P(id)?.name} <span className="muted">›</span>
              </button>
            ))}
            {t.ids.length < minSize && <span className="small is-hot-text">Falta{minSize - t.ids.length > 1 ? 'n' : ''} {minSize - t.ids.length}</span>}
          </div>
        ))}
      </div>
      <button className="link" onClick={() => setTeams(makeTeams(players, n))}>
        🔀 Repartir al azar
      </button>
    </div>
  );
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

/** Cómo se juega: por equipos, cada uno por su cuenta o todos juntos (cooperativo, contra el récord) */
type PlayMode = 'teams' | 'solo' | 'coop';
/** Con 2 se juega juntos; con 3, cada uno por su cuenta; desde 4, por equipos */
const defaultMode = (players: LP[]): PlayMode => (players.length >= 4 ? 'teams' : players.length === 3 ? 'solo' : 'coop');
const coopTeam = (players: LP[]): Team => ({ name: 'Todos juntos', icon: '🤝', ids: players.map((p) => p.id) });
const modeLabel = (m: PlayMode, n: number) =>
  m === 'teams' ? '👥 Por equipos' : m === 'coop' ? '🤝 Todos juntos' : n === 2 ? '⚔️ Uno contra uno' : '🏃 Todos contra todos';

/** Récords del modo «todos juntos», guardados en este móvil */
const REC_KEY = 'sbm-coop-records';
function bumpRecord(key: string, value: number, lowerBetter: boolean): { prev: number | null; isNew: boolean } {
  let all: Record<string, number> = {};
  try {
    all = JSON.parse(localStorage.getItem(REC_KEY) ?? '{}') ?? {};
  } catch {
    /* nada guardado */
  }
  const prev = typeof all[key] === 'number' ? all[key] : null;
  const isNew = prev === null ? value > 0 : lowerBetter ? value < prev : value > prev;
  if (isNew) {
    all[key] = value;
    try {
      localStorage.setItem(REC_KEY, JSON.stringify(all));
    } catch {
      /* sin almacenamiento */
    }
  }
  return { prev, isNew };
}

/** Marcador: equipos o, si se juega cada uno por su cuenta, clasificación por jugador */
function ScoreCard({ teams, players, scores, solo }: { teams: Team[]; players: LP[]; scores: number[]; solo: boolean }) {
  if (!solo && teams.length === 1)
    return (
      <div className="card row-between" data-testid="coop-score">
        <span className="text">
          🤝 Aciertos del grupo
          <span className="muted small"> · {teams[0].ids.map((id) => players.find((p) => p.id === id)?.emoji).join(' ')}</span>
        </span>
        <b className="team-score">{scores[0] ?? 0}</b>
      </div>
    );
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
  coop = false,
  guessMode = false,
  foulLabel = '⛔ Dijo una prohibida',
  recordKey,
  onEnd,
  onExit,
}: {
  players: LP[];
  /** Con solo, un equipo por jugador; con coop, un único equipo con todos */
  teams: Team[];
  solo: boolean;
  coop?: boolean;
  /** Palabra a palabra: el que va rotando es quien adivina; los demás del equipo dan las pistas */
  guessMode?: boolean;
  foulLabel?: string;
  /** Clave del récord en modo cooperativo */
  recordKey?: string;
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
  const [rec, setRec] = useState<{ prev: number | null; isNew: boolean } | null>(null);
  const P = (id: string) => players.find((p) => p.id === id);

  const nT = teams.length;
  const team = turnNo % nT;
  const tIds = teams[team].ids;
  const slot = Math.floor(turnNo / nT) % tIds.length;
  /** Quien describe (o, en guessMode, quien adivina) */
  const describer = tIds[slot];
  /** En guessMode: los que dan pistas, empezando por el siguiente al que adivina */
  const cluers = [...tIds.slice(slot + 1), ...tIds.slice(0, slot)];
  const others = coop || !solo ? tIds.length - 1 : nT - 1;

  const finish = (s: number[], turnsUsed: number) => {
    if (coop && recordKey) setRec(bumpRecord(recordKey, mode === 'hat' ? turnsUsed : s[0], mode === 'hat'));
    setStage('end');
    onEnd(s);
  };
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
    if (mode === 'endless' && n >= turnsEach * nT) return finish(scores, n);
    setStage('ready');
  };

  const nextPhase = () => {
    setLog([]);
    if (phase + 1 >= HAT_PHASES.length) return finish(scores, turnNo + 1);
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
    const turnsUsed = turnNo + 1;
    const title = coop
      ? mode === 'hat'
        ? `¡Lo habéis conseguido en ${turnsUsed} turnos!`
        : `¡Habéis acertado ${scores[0]}!`
      : best.length > 1
        ? '¡Empate!'
        : solo
          ? `¡Gana ${best[0].icon} ${best[0].name}!`
          : `¡Gana el ${best[0].icon} ${best[0].name}!`;
    return (
      <div className="page">
        <div className="center-block" data-testid="team-final">
          <div className="big-emoji">{coop ? '🤝' : '🏆'}</div>
          <h1 className="title center">{title}</h1>
          {coop && rec && (
            <p className="center" data-testid="coop-record">
              {rec.isNew
                ? rec.prev === null
                  ? '🎉 Primer récord de este móvil. ¡A por más!'
                  : `🎉 ¡Nuevo récord! El anterior era ${rec.prev}.`
                : `Récord de este móvil: ${rec.prev}${mode === 'hat' ? ' turnos' : ''}. ¡Otra y lo batís!`}
            </p>
          )}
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
    if (guessMode)
      return (
        <div className="page pass-page" data-testid="turn-ready">
          {head}
          {!coop && (
            <p className="center">
              <b>
                {teams[team].icon} {teams[team].name}
              </b>
            </p>
          )}
          <div className="big-emoji">🙈</div>
          <h1 className="title center" data-testid="guesser">
            Adivina {d?.emoji} {d?.name}
          </h1>
          <p className="center">
            {d?.name}, no mires la pantalla. El móvil lo tienen los que dan pistas: una palabra cada uno, por este orden, hasta que {d?.name}{' '}
            la adivine. Tenéis {seconds} s.
          </p>
          <p className="center cluer-order" data-testid="cluers">
            {cluers.map((id) => `${P(id)?.emoji} ${P(id)?.name}`).join(' → ')}
            {cluers.length > 1 ? ' → …' : ''}
          </p>
          <ScoreCard teams={teams} players={players} scores={scores} solo={false} />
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
    return (
      <div className="page pass-page" data-testid="turn-ready">
        {head}
        <div className="big-emoji">{d?.emoji}</div>
        <h1 className="title center">Pásale el móvil a {d?.name}</h1>
        <p className="center">
          {solo || coop
            ? `${verb[0].toUpperCase()}${verb.slice(1)}; ${others === 1 ? 'el otro adivina' : 'los demás adivinan'}. Tienes ${seconds} s.`
            : `${teams[team].icon} ${teams[team].name}: ${verb}. Tenéis ${seconds} s.`}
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
        {guessMode && (
          <p className="center small" data-testid="guess-who">
            🙈 Adivina <b>{P(describer)?.name}</b> · Pistas: {cluers.map((id) => P(id)?.name).join(' → ')}
          </p>
        )}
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
                {foulLabel}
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
          {phase + 1 >= HAT_PHASES.length ? (coop ? 'Ver cómo ha ido' : 'Ver quién gana') : `Empezar ${HAT_PHASES[phase + 1].name}`}
        </button>
      ) : (
        <button className="btn btn-primary btn-huge" onClick={nextTurn}>
          {mode === 'endless' && turnNo + 1 >= turnsEach * nT ? (coop ? 'Ver cómo ha ido' : 'Ver quién gana') : 'Siguiente turno'}
        </button>
      )}
    </div>
  );
}

/** Con menos de 4 no hay equipos */
const canTeams = (players: LP[]) => players.length >= 4;

/** Cómo se puntúa según el modo */
const modeRule = (mode: PlayMode, n: number) =>
  mode === 'coop'
    ? n === 2
      ? 'Juntos: uno describe y el otro adivina, y os vais turnando. Todos los aciertos suman para los dos: intentad batir vuestro récord.'
      : 'Todos juntos: por turnos, uno describe y los demás adivinan. Todos los aciertos suman para el grupo: intentad batir vuestro récord.'
    : n === 2
      ? 'Uno contra uno: uno describe y el otro adivina, y os vais turnando. Cada acierto es un punto para quien describe: gana quien mejor lo explique.'
      : 'Todos contra todos: por turnos, uno describe y los demás compiten por adivinarlo. El primero que lo adivina se lleva +1 (y quien describe, +1 por explicarlo bien).';

/** Pantalla común de preparación: por equipos, todos contra todos o todos juntos */
function TeamSetup({
  title,
  howto,
  players,
  teams,
  setTeams,
  mode,
  setMode,
  modes,
  rule,
  minTeam = 2,
  children,
  onStart,
  onExit,
}: {
  title: string;
  howto: string;
  players: LP[];
  teams: Team[];
  setTeams: (t: Team[]) => void;
  mode: PlayMode;
  setMode: (v: PlayMode) => void;
  /** Modos que se pueden elegir (por defecto: equipos desde 4, y siempre cada uno a lo suyo y todos juntos) */
  modes?: PlayMode[];
  /** Texto de reglas propio para el modo elegido */
  rule?: string;
  /** Jugadores mínimos por equipo */
  minTeam?: number;
  children?: React.ReactNode;
  onStart: () => void;
  onExit: () => void;
}) {
  const options = modes ?? ([...(canTeams(players) ? ['teams'] : []), 'solo', 'coop'] as PlayMode[]);
  const ok = mode !== 'teams' || teams.every((t) => t.ids.length >= minTeam);
  return (
    <div className="page">
      <h1 className="title center">{title}</h1>
      <p className="center muted small">{howto}</p>
      {options.length > 1 && (
        <div className="seg seg-wide" role="radiogroup" aria-label="Cómo jugar">
          {options.map((v) => (
            <button key={v} role="radio" aria-checked={mode === v} className={`seg-btn ${mode === v ? 'is-on' : ''}`} onClick={() => setMode(v)}>
              {modeLabel(v, players.length)}
            </button>
          ))}
        </div>
      )}
      {mode === 'teams' ? (
        <TeamEditor players={players} teams={teams} setTeams={setTeams} minSize={minTeam} />
      ) : (
        <p className="card small" data-testid="mode-rule">
          {rule ?? modeRule(mode, players.length)}
        </p>
      )}
      <div className="card">{children}</div>
      {!ok && <p className="center small is-hot-text">Cada equipo necesita al menos {minTeam} jugadores.</p>}
      <button className="btn btn-primary btn-huge" disabled={!ok} onClick={onStart}>
        Empezar
      </button>
      <button className="link muted-link" onClick={onExit}>
        ‹ Cambiar de juego
      </button>
    </div>
  );
}

/** Equipos con los que se juega según el modo */
const teamsFor = (mode: PlayMode, teams: Team[], order: LP[]) => (mode === 'solo' ? soloTeams(order) : mode === 'coop' ? [coopTeam(order)] : teams);

const teamPoints = (teams: Team[], scores: number[]) =>
  Object.fromEntries(teams.flatMap((t, i) => t.ids.map((id) => [id, scores[i]])));

// ───────── Tabú ─────────

export function LocalTabu({ players, addPoints, onExit }: Props) {
  const [teams, setTeams] = useState(() => makeTeams(players));
  const [mode, setMode] = useState<PlayMode>(() => defaultMode(players));
  const [order] = useState(() => shuffle(players));
  const playTeams = teamsFor(mode, teams, order);
  const solo = mode === 'solo';
  const coop = mode === 'coop';
  const [seconds, setSeconds] = useState(60);
  const [turns, setTurns] = useState(3);
  const [go, setGo] = useState(false);
  if (go)
    return (
      <TeamTurns
        players={players}
        teams={playTeams}
        solo={solo}
        coop={coop}
        recordKey={`tabu-${seconds}-${turns}x${players.length}`}
        seconds={seconds}
        deck={TABU.map((c) => ({ text: c.w, forbid: c.f }))}
        mode="endless"
        turnsEach={coop ? turns * players.length : turns}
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
      mode={mode}
      setMode={setMode}
      onStart={() => setGo(true)}
      onExit={onExit}
    >
      <Stepper label="Segundos por turno" text={`${seconds} s`} onMinus={() => setSeconds(clamp(seconds - 15, 30, 180))} onPlus={() => setSeconds(clamp(seconds + 15, 30, 180))} />
      <Stepper label={mode === 'teams' ? 'Turnos por equipo' : 'Turnos por jugador'} text={String(turns)} testid="turns-each" onMinus={() => setTurns(clamp(turns - 1, 1, 10))} onPlus={() => setTurns(clamp(turns + 1, 1, 10))} />
    </TeamSetup>
  );
}

// ───────── Mímica ─────────

export function LocalMimica({ players, addPoints, onExit }: Props) {
  const [teams, setTeams] = useState(() => makeTeams(players));
  const [mode, setMode] = useState<PlayMode>(() => defaultMode(players));
  const [order] = useState(() => shuffle(players));
  const playTeams = teamsFor(mode, teams, order);
  const solo = mode === 'solo';
  const coop = mode === 'coop';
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
        coop={coop}
        recordKey={`mimica-${seconds}-${turns}x${players.length}`}
        seconds={seconds}
        deck={deck}
        mode="endless"
        turnsEach={coop ? turns * players.length : turns}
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
      mode={mode}
      setMode={setMode}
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
      <Stepper label={mode === 'teams' ? 'Turnos por equipo' : 'Turnos por jugador'} text={String(turns)} testid="turns-each" onMinus={() => setTurns(clamp(turns - 1, 1, 10))} onPlus={() => setTurns(clamp(turns + 1, 1, 10))} />
    </TeamSetup>
  );
}

// ───────── El sombrero ─────────

export function LocalSombrero({ players, addPoints, onExit }: Props) {
  const { toast } = useUi();
  const [teams, setTeams] = useState(() => makeTeams(players));
  const [mode, setMode] = useState<PlayMode>(() => defaultMode(players));
  const [order] = useState(() => shuffle(players));
  const playTeams = teamsFor(mode, teams, order);
  const solo = mode === 'solo';
  const coop = mode === 'coop';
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
        coop={coop}
        recordKey={`sombrero-${seconds}-${deck.length}`}
        seconds={seconds}
        deck={deck}
        mode="hat"
        turnsEach={0}
        canFoul={false}
        verb={mode === 'teams' ? 'haz que tu equipo adivine todos los nombres que puedas' : 'haz que adivinen todos los nombres que puedas'}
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
      howto="Las mismas cartas se juegan 3 veces: primero describiendo, luego con una sola palabra y al final con mímica. Cada carta acertada: +1."
      players={players}
      teams={teams}
      setTeams={setTeams}
      mode={mode}
      setMode={setMode}
      rule={
        coop
          ? `Todos juntos: por turnos, uno describe y ${players.length === 2 ? 'el otro adivina' : 'los demás adivinan'}. Hay que acabar las cartas de las 3 rondas en los menos turnos posibles: intentad batir vuestro récord.`
          : undefined
      }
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
  const two = players.length < 3;
  const [seconds, setSeconds] = useState(60);
  /** La frase inicial la pone el móvil (con 2, siempre) */
  const [fromPhone, setFromPhone] = useState(two);
  const [order, setOrder] = useState<LP[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [peek, setPeek] = useState(false);
  const [stage, setStage] = useState<'setup' | 'step' | 'show'>('setup');
  const [txt, setTxt] = useState('');
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [shown, setShown] = useState(1);
  /** Cadenas que han llegado bien / jugadas */
  const [tally, setTally] = useState({ ok: 0, all: 0, judged: false });
  const usedPhrases = useRef<string[]>([]);

  const phone = fromPhone || two;
  const offset = phone ? 1 : 0;
  const total = order.length + offset;
  const k = steps.length;
  const p = order[k - offset];
  const drawing = k % 2 === 1;
  const prev = steps[k - 1];

  const randomPhrase = () => {
    let free = FRASES_DIBUJO.filter((f) => !usedPhrases.current.includes(f));
    if (!free.length) {
      usedPhrases.current = [];
      free = FRASES_DIBUJO;
    }
    const f = free[Math.floor(Math.random() * free.length)];
    usedPhrases.current.push(f);
    return f;
  };

  const start = (o: LP[]) => {
    unlockAudio();
    setOrder(o);
    setSteps(phone ? [{ by: '', text: randomPhrase() }] : []);
    setPeek(false);
    setTally((t) => ({ ...t, judged: false }));
    setStage('step');
  };

  const push = (st: Step) => {
    const all = [...steps, st];
    setSteps(all);
    setTxt('');
    setStrokes([]);
    setPeek(false);
    if (all.length >= total) {
      setShown(1);
      setStage('show');
    }
  };
  const strokesRef = useRef<Stroke[]>([]);
  strokesRef.current = strokes;
  const left = useCountdown(stage === 'step' && peek && drawing, seconds, () => push({ by: p.id, strokes: strokesRef.current.filter((x) => x.length >= 2) }));

  if (stage === 'setup')
    return (
      <div className="page">
        <h1 className="title center">✏️ Cadena de dibujos</h1>
        <p className="center muted small">
          {two
            ? 'Juntos: el móvil le enseña una frase a uno, que la dibuja sin escribir letras. El otro mira solo el dibujo y escribe qué cree que es. Luego os cambiáis. ¿Cuántas llegan bien?'
            : 'El primero escribe una frase. El siguiente la dibuja sin ver nada más. El siguiente mira solo el dibujo y escribe qué cree que es. Y así hasta que hayáis pasado todos. Al final se ve en qué ha acabado la frase.'}
        </p>
        <div className="card">
          {!two && (
            <div className="row-between">
              <span className="text">Frase inicial</span>
              <div className="seg" role="radiogroup" aria-label="Frase inicial">
                {(
                  [
                    [false, '✍️ La escribe el primero'],
                    [true, '🎲 La pone el móvil'],
                  ] as const
                ).map(([v, l]) => (
                  <button key={l} role="radio" aria-checked={fromPhone === v} className={`seg-btn ${fromPhone === v ? 'is-on' : ''}`} onClick={() => setFromPhone(v)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
          )}
          <Stepper label="Segundos para dibujar" text={`${seconds} s`} onMinus={() => setSeconds(clamp(seconds - 15, 15, 180))} onPlus={() => setSeconds(clamp(seconds + 15, 15, 180))} />
          {!two && <p className="muted small">Vale cualquier número a partir de 3; con 2 se juega en pareja.</p>}
        </div>
        <button className="btn btn-primary btn-huge" onClick={() => start(shuffle(players))}>
          Empezar
        </button>
        <button className="link muted-link" onClick={onExit}>
          ‹ Cambiar de juego
        </button>
      </div>
    );

  if (stage === 'show') {
    const done = shown >= steps.length;
    return (
      <div className="page" data-testid="tel-show">
        <h1 className="title center">📜 Así ha quedado</h1>
        {steps.slice(0, shown).map((st, i) => {
          const who = i < offset ? null : order[i - offset];
          return (
            <div key={i} className="card tel-step">
              <span className="label">
                {who ? `${who.emoji} ${who.name} ${st.strokes ? 'dibujó' : i === 0 ? 'escribió' : 'creyó que era'}` : '📱 El móvil propuso'}
              </span>
              {st.strokes ? <Drawing strokes={st.strokes} /> : <p className="question-text">«{st.text}»</p>}
            </div>
          );
        })}
        {!done ? (
          <button className="btn btn-primary btn-huge" onClick={() => setShown(shown + 1)}>
            Ver el siguiente
          </button>
        ) : !tally.judged ? (
          <div className="card stack" data-testid="tel-judge">
            <span className="label">¿Ha llegado bien la frase?</span>
            <div className="footer-row">
              <button className="btn btn-ok" onClick={() => setTally((t) => ({ ok: t.ok + 1, all: t.all + 1, judged: true }))}>
                ✅ ¡Sí!
              </button>
              <button className="btn btn-soft" onClick={() => setTally((t) => ({ ...t, all: t.all + 1, judged: true }))}>
                ❌ Se perdió
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="center" data-testid="tel-tally">
              🤝 Han llegado bien {tally.ok} de {tally.all} {tally.all === 1 ? 'cadena' : 'cadenas'}
            </p>
            <button className="btn btn-primary btn-huge" onClick={() => start([...order.slice(1), order[0]])}>
              Otra cadena
            </button>
            <button className="link" onClick={() => setStage('setup')}>
              Cambiar ajustes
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
          Paso {k - offset + 1} de {order.length}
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
        <button className="btn btn-primary" onClick={() => push({ by: p.id, strokes: strokes.filter((x) => x.length >= 2) })}>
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
        <button className="link" onClick={() => setTxt(randomPhrase())}>
          🎲 Sugiéreme una
        </button>
      )}
    </div>
  );
}

// ───────── Palabra a palabra ─────────

/** Grupos de 3 como mínimo: con 6 o más se puede jugar por equipos */
const canWordTeams = (players: LP[]) => players.length >= 6;

/**
 * Palabra a palabra: uno adivina y los demás de su grupo le dan pistas diciendo UNA palabra cada uno, por
 * turnos, hasta formar una frase («Cuando — viajas — te — alojas — en — un…» → ¡Hotel!).
 * Todos juntos (cooperativo, contra el récord) o, desde 6, por equipos de 3 o más.
 */
export function LocalPalabras({ players, addPoints, onExit }: Props) {
  const [teams, setTeams] = useState(() => makeTeams(players));
  const [mode, setMode] = useState<PlayMode>(() => (canWordTeams(players) ? 'teams' : 'coop'));
  const [order] = useState(() => shuffle(players));
  const playTeams = teamsFor(mode, teams, order);
  const coop = mode === 'coop';
  const [seconds, setSeconds] = useState(60);
  const [turns, setTurns] = useState(2);
  const [go, setGo] = useState(false);
  const [deck] = useState<Card[]>(() =>
    [...new Set([...PALABRAS, ...TABU.map((c) => c.w)].map((w) => w[0].toUpperCase() + w.slice(1)))].map((text) => ({ text })),
  );
  if (go)
    return (
      <TeamTurns
        players={players}
        teams={playTeams}
        solo={false}
        coop={coop}
        guessMode
        recordKey={`palabras-${seconds}-${turns}x${players.length}`}
        seconds={seconds}
        deck={deck}
        mode="endless"
        turnsEach={coop ? turns * players.length : turns}
        canFoul
        foulLabel="⛔ Falta"
        verb="adivina"
        onEnd={(s) => addPoints(teamPoints(playTeams, s))}
        onExit={onExit}
      />
    );
  return (
    <TeamSetup
      title="🗣️ Palabra a palabra"
      howto="Uno adivina sin mirar el móvil. Los demás le dan pistas diciendo UNA palabra cada uno, por turnos, hasta formar una frase: «Cuando — viajas — te — alojas — en — un…» → ¡Hotel! No vale decir la palabra ni otra de su familia, ni dos palabras seguidas. Acierto: +1. Falta: −1. Se puede pasar."
      players={players}
      teams={teams}
      setTeams={setTeams}
      mode={mode}
      setMode={setMode}
      modes={canWordTeams(players) ? ['teams', 'coop'] : ['coop']}
      minTeam={3}
      rule={
        players.length >= 6
          ? 'Todos juntos: uno adivina y todos los demás dan pistas. Los aciertos suman para el grupo: intentad batir vuestro récord.'
          : `Todos juntos: os vais turnando para adivinar y ${players.length === 3 ? 'los otros dos' : 'los demás'} dan las pistas. Los aciertos suman para el grupo: intentad batir vuestro récord. Desde 6 jugadores podéis jugar por equipos.`
      }
      onStart={() => {
        unlockAudio();
        setGo(true);
      }}
      onExit={onExit}
    >
      <Stepper label="Segundos por turno" text={`${seconds} s`} onMinus={() => setSeconds(clamp(seconds - 15, 30, 180))} onPlus={() => setSeconds(clamp(seconds + 15, 30, 180))} />
      <Stepper
        label={mode === 'teams' ? 'Turnos por equipo' : 'Veces que adivina cada uno'}
        text={String(turns)}
        testid="turns-each"
        onMinus={() => setTurns(clamp(turns - 1, 1, 10))}
        onPlus={() => setTurns(clamp(turns + 1, 1, 10))}
      />
    </TeamSetup>
  );
}
