import { useEffect, useRef, useState } from 'react';
import { beep, unlockAudio, vibrate } from '../lib/sound';
import { shuffle } from '../games/framework';
import { Stepper, type LP } from './LocalParty';
import { CATEGORIAS, CONOCES, MEMO_SETS } from './localBanks';

/**
 * Juegos pensados para dos (algunos admiten más), con un solo móvil:
 *  - Duelo de reflejos y Tira de la cuerda: el móvil en la mesa, cada uno toca su mitad de la pantalla.
 *  - Reloj de categorías: un reloj de ajedrez; decir algo de la categoría y pasar el turno.
 *  - ¿Cuánto me conoces?: uno contesta en secreto y el otro adivina qué ha contestado.
 *  - Memoria: levantar parejas por turnos.
 */
type Props = { players: LP[]; addPoints: (p: Record<string, number>) => void; onExit: () => void };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Si hay más jugadores de los que caben, se eligen quiénes juegan */
function PlayerPicker({ players, chosen, setChosen, max }: { players: LP[]; chosen: string[]; setChosen: (c: string[]) => void; max: number }) {
  if (players.length <= max) return null;
  return (
    <div className="card">
      <span className="label">{max === 2 ? '¿Quién juega? Elegid a 2' : `¿Quién juega? Hasta ${max}`}</span>
      <div className="cat-grid" data-testid="player-pick">
        {players.map((p) => {
          const on = chosen.includes(p.id);
          return (
            <button
              key={p.id}
              className={`cat-btn ${on ? 'is-on' : ''}`}
              aria-pressed={on}
              onClick={() => setChosen(on ? chosen.filter((x) => x !== p.id) : [...chosen, p.id].slice(-max))}
            >
              {p.emoji} {p.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Toggle({ on, set, text, sub }: { on: boolean; set: (v: boolean) => void; text: string; sub?: string }) {
  return (
    <button role="switch" aria-checked={on} className="toggle-row" onClick={() => set(!on)}>
      <span className="toggle-text">
        <span className="text">{text}</span>
        {sub && <span className="muted small">{sub}</span>}
      </span>
      <span className={`switch ${on ? 'is-on' : ''}`} aria-hidden="true">
        <span />
      </span>
    </button>
  );
}

function SetupPage({
  title,
  howto,
  children,
  canStart,
  onStart,
  onExit,
}: {
  title: string;
  howto: string;
  children?: React.ReactNode;
  canStart: boolean;
  onStart: () => void;
  onExit: () => void;
}) {
  return (
    <div className="page">
      <h1 className="title center">{title}</h1>
      <p className="center muted small">{howto}</p>
      {children}
      <button
        className="btn btn-primary btn-huge"
        disabled={!canStart}
        onClick={() => {
          unlockAudio();
          onStart();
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

function Winner({ title, rows, testid, onAgain, onExit }: { title: string; rows: { p: LP; v: number | string }[]; testid: string; onAgain: () => void; onExit: () => void }) {
  return (
    <div className="page" data-testid={testid}>
      <div className="center-block">
        <div className="big-emoji">🏆</div>
        <h1 className="title center">{title}</h1>
      </div>
      <div className="card rank-list">
        {rows.map(({ p, v }, k) => (
          <div key={p.id} className="rank-row">
            <span className="rank-pos">{k + 1}º</span>
            <span className="rank-emoji">{p.emoji}</span>
            <span className="rank-name">{p.name}</span>
            <span className="rank-pts">{v}</span>
          </div>
        ))}
      </div>
      <button className="btn btn-primary btn-huge" onClick={onAgain}>
        Revancha
      </button>
      <button className="link muted-link" onClick={onExit}>
        ‹ Cambiar de juego
      </button>
    </div>
  );
}

/**
 * Pantalla partida en dos: la mitad de arriba va girada para quien está enfrente.
 * Cada mitad es un pulsador (pointerdown, que responde antes que click).
 */
function Duo({
  pair,
  testid,
  stage,
  onTap,
  half,
  middle,
  overlay,
}: {
  pair: LP[];
  testid: string;
  stage: string;
  onTap: (i: number) => void;
  half: (i: number) => React.ReactNode;
  middle: React.ReactNode;
  overlay?: React.ReactNode;
}) {
  return (
    <div className={`duo-page duo-${stage}`} data-testid={testid} data-stage={stage}>
      {[1, 0].map((i) => (
        <button
          key={i}
          className={`duo-half ${i === 1 ? 'duo-top' : 'duo-bottom'}`}
          aria-label={`Pulsador de ${pair[i].name}`}
          data-testid={`${testid}-p${i}`}
          onPointerDown={(e) => {
            e.preventDefault();
            onTap(i);
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {half(i)}
        </button>
      ))}
      <div className="duo-mid">{middle}</div>
      {overlay}
    </div>
  );
}

// ───────── Duelo de reflejos ─────────

type RStage = 'setup' | 'wait' | 'decoy' | 'go' | 'point' | 'end';

export function LocalReflejos({ players, addPoints, onExit }: Props) {
  const [chosen, setChosen] = useState(() => players.slice(0, 2).map((p) => p.id));
  const [goal, setGoal] = useState(5);
  const [decoys, setDecoys] = useState(true);
  const [stage, setStageS] = useState<RStage>('setup');
  const [score, setScore] = useState([0, 0]);
  const [msg, setMsg] = useState<{ who: number; good: boolean; text: string } | null>(null);
  const [round, setRound] = useState(0);
  const stageRef = useRef<RStage>('setup');
  const goAt = useRef(0);
  const decoyLeft = useRef(false);
  const pair = chosen.map((id) => players.find((p) => p.id === id)!).filter(Boolean);
  const setStage = (s: RStage) => {
    stageRef.current = s;
    setStageS(s);
  };

  const startRound = () => {
    decoyLeft.current = decoys && round > 0 && Math.random() < 0.35;
    setMsg(null);
    setRound((r) => r + 1);
    setStage('wait');
  };

  useEffect(() => {
    let t = 0;
    if (stage === 'wait')
      t = window.setTimeout(() => {
        if (decoyLeft.current) {
          decoyLeft.current = false;
          beep(330, 120, 0.25);
          setStage('decoy');
        } else {
          goAt.current = performance.now();
          beep(1320, 150, 0.35);
          setStage('go');
        }
      }, rnd(1500, 4500));
    if (stage === 'decoy') t = window.setTimeout(() => setStage('wait'), 1000);
    if (stage === 'point')
      t = window.setTimeout(() => {
        if (score.some((v) => v >= goal)) {
          const w = score[0] > score[1] ? 0 : 1;
          addPoints({ [pair[w].id]: 1 });
          setStage('end');
        } else startRound();
      }, 1800);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, round]);

  const tap = (i: number) => {
    const s = stageRef.current;
    if (s !== 'wait' && s !== 'decoy' && s !== 'go') return;
    const other = 1 - i;
    if (s === 'go') {
      const ms = Math.round(performance.now() - goAt.current);
      setScore((x) => x.map((v, k) => (k === i ? v + 1 : v)));
      setMsg({ who: i, good: true, text: `⚡ ¡${pair[i].name}! ${ms} ms` });
      vibrate(80);
    } else {
      setScore((x) => x.map((v, k) => (k === other ? v + 1 : v)));
      setMsg({ who: i, good: false, text: s === 'decoy' ? `🙈 ${pair[i].name} ha picado: punto para ${pair[other].name}` : `🚫 ${pair[i].name} se ha adelantado: punto para ${pair[other].name}` });
      vibrate(250);
      beep(180, 300, 0.3);
    }
    setStage('point');
  };

  if (stage === 'setup')
    return (
      <SetupPage
        title="⚡ Duelo de reflejos"
        howto="Poned el móvil en la mesa entre los dos: cada uno toca su mitad de la pantalla. Cuando salga el verde ¡YA!, el primero en tocar gana el punto. Si tocas antes de tiempo o con la señal roja, el punto es para el otro."
        canStart={pair.length === 2}
        onStart={() => {
          setScore([0, 0]);
          setRound(1); // la 1ª ronda nunca tiene señal trampa
          decoyLeft.current = false;
          setMsg(null);
          setStage('wait');
        }}
        onExit={onExit}
      >
        <PlayerPicker players={players} chosen={chosen} setChosen={setChosen} max={2} />
        <div className="card">
          <Stepper label="Puntos para ganar" text={String(goal)} testid="duel-goal" onMinus={() => setGoal(clamp(goal - 1, 1, 15))} onPlus={() => setGoal(clamp(goal + 1, 1, 15))} />
          <Toggle on={decoys} set={setDecoys} text="Señales trampa" sub="A veces sale un 🔴 rojo: quien toque, pierde el punto." />
        </div>
      </SetupPage>
    );

  if (stage === 'end') {
    const rows = [0, 1].map((k) => ({ p: pair[k], v: score[k] })).sort((a, b) => Number(b.v) - Number(a.v));
    return <Winner title={`¡Gana ${rows[0].p.name}!`} rows={rows} testid="duel-final" onAgain={() => setStage('setup')} onExit={onExit} />;
  }

  const middle =
    stage === 'go' ? (
      <b className="duo-signal">🟢 ¡YA!</b>
    ) : stage === 'decoy' ? (
      <b className="duo-signal">🔴 ¡Quieto!</b>
    ) : stage === 'point' ? (
      <b className="duo-signal-small">{score[0]} – {score[1]}</b>
    ) : (
      <span className="duo-wait">Espera…</span>
    );

  return (
    <Duo
      pair={pair}
      testid="duel"
      stage={stage}
      onTap={tap}
      middle={middle}
      half={(i) => (
        <span className="duo-info">
          <span className="duo-emoji">{pair[i].emoji}</span>
          <b>{pair[i].name}</b>
          <span className="duo-score" data-testid={`duel-score-${i}`}>
            {score[i]}
          </span>
          {msg && <span className={`duo-msg ${msg.good === (msg.who === i) ? 'is-good' : 'is-bad'}`} data-testid="duel-msg">{msg.text}</span>}
        </span>
      )}
    />
  );
}

// ───────── Tira de la cuerda ─────────

type CStage = 'setup' | 'count' | 'pull' | 'roundEnd' | 'end';

export function LocalCuerda({ players, addPoints, onExit }: Props) {
  const [chosen, setChosen] = useState(() => players.slice(0, 2).map((p) => p.id));
  const [goal, setGoal] = useState(25);
  const [toWin, setToWin] = useState(2);
  const [stage, setStageS] = useState<CStage>('setup');
  const [pos, setPos] = useState(0);
  const [wins, setWins] = useState([0, 0]);
  const [count, setCount] = useState(3);
  const [last, setLast] = useState<number | null>(null);
  const stageRef = useRef<CStage>('setup');
  const posRef = useRef(0);
  const pair = chosen.map((id) => players.find((p) => p.id === id)!).filter(Boolean);
  const setStage = (s: CStage) => {
    stageRef.current = s;
    setStageS(s);
  };

  useEffect(() => {
    if (stage === 'count') {
      setCount(3);
      let n = 3;
      beep(660, 100, 0.2);
      const t = window.setInterval(() => {
        n--;
        if (n <= 0) {
          window.clearInterval(t);
          beep(990, 250, 0.35);
          setStage('pull');
        } else {
          setCount(n);
          beep(660, 100, 0.2);
        }
      }, 1000);
      return () => window.clearInterval(t);
    }
    if (stage === 'roundEnd') {
      const t = window.setTimeout(() => {
        if (wins.some((w) => w >= toWin)) {
          const w = wins[0] > wins[1] ? 0 : 1;
          addPoints({ [pair[w].id]: 1 });
          setStage('end');
        } else {
          posRef.current = 0;
          setPos(0);
          setStage('count');
        }
      }, 2000);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const tap = (i: number) => {
    if (stageRef.current !== 'pull') return;
    posRef.current += i === 0 ? 1 : -1;
    setPos(posRef.current);
    if (Math.abs(posRef.current) >= goal) {
      const w = posRef.current > 0 ? 0 : 1;
      setLast(w);
      setWins((x) => x.map((v, k) => (k === w ? v + 1 : v)));
      vibrate(300);
      beep(1200, 300, 0.35);
      setStage('roundEnd');
    }
  };

  if (stage === 'setup')
    return (
      <SetupPage
        title="🪢 Tira de la cuerda"
        howto="El móvil en la mesa entre los dos. Al oír la salida, tocad vuestra mitad de la pantalla lo más rápido que podáis: cada toque tira de la cuerda hacia vuestro lado. Quien la lleve hasta su raya gana la ronda."
        canStart={pair.length === 2}
        onStart={() => {
          posRef.current = 0;
          setPos(0);
          setWins([0, 0]);
          setStage('count');
        }}
        onExit={onExit}
      >
        <PlayerPicker players={players} chosen={chosen} setChosen={setChosen} max={2} />
        <div className="card">
          <Stepper label="Toques de ventaja para ganar" text={String(goal)} testid="rope-goal" onMinus={() => setGoal(clamp(goal - 5, 5, 60))} onPlus={() => setGoal(clamp(goal + 5, 5, 60))} />
          <Stepper label="Rondas para ganar" text={String(toWin)} testid="rope-rounds" onMinus={() => setToWin(clamp(toWin - 1, 1, 5))} onPlus={() => setToWin(clamp(toWin + 1, 1, 5))} />
        </div>
      </SetupPage>
    );

  if (stage === 'end') {
    const rows = [0, 1].map((k) => ({ p: pair[k], v: wins[k] })).sort((a, b) => Number(b.v) - Number(a.v));
    return <Winner title={`¡Gana ${rows[0].p.name}!`} rows={rows} testid="rope-final" onAgain={() => setStage('setup')} onExit={onExit} />;
  }

  // pos > 0 → hacia abajo (jugador 0); el marcador se mueve en vertical
  const pct = clamp(pos / goal, -1, 1);
  return (
    <Duo
      pair={pair}
      testid="rope"
      stage={stage}
      onTap={tap}
      middle={stage === 'count' ? <b className="duo-signal">{count}</b> : stage === 'pull' ? <span className="duo-wait">¡Tirad!</span> : null}
      half={(i) => (
        <span className="duo-info">
          <span className="duo-emoji">{pair[i].emoji}</span>
          <b>{pair[i].name}</b>
          <span className="duo-score">{'🏅'.repeat(wins[i]) || '·'}</span>
          {stage === 'roundEnd' && last !== null && (
            <span className={`duo-msg ${last === i ? 'is-good' : 'is-bad'}`} data-testid="rope-msg">
              {last === i ? '💪 ¡Ronda para ti!' : '😵 ¡Te han arrastrado!'}
            </span>
          )}
        </span>
      )}
      overlay={
        <div className="rope-layer" aria-hidden="true">
          <div className="rope-line" />
          <div className="rope-goal rope-goal-top" />
          <div className="rope-goal rope-goal-bottom" />
          <div className="rope-knot" data-testid="rope-marker" data-pos={pos} style={{ top: `${50 + pct * 38}%` }}>
            🎀
          </div>
        </div>
      }
    />
  );
}

// ───────── Reloj de categorías ─────────

const LETRAS = 'ABCDEFGHIJLMNOPRSTV';
const fmtClock = (ms: number) => (Math.max(0, ms) / 1000).toFixed(1);

export function LocalCategorias({ players, addPoints, onExit }: Props) {
  const [seconds, setSeconds] = useState(30);
  const [withLetter, setWithLetter] = useState(false);
  const [stage, setStage] = useState<'setup' | 'ready' | 'run' | 'out' | 'win'>('setup');
  const [order, setOrder] = useState<LP[]>([]);
  const [cat, setCat] = useState('');
  const [letter, setLetter] = useState('');
  const [used, setUsed] = useState<string[]>([]);
  const [left, setLeft] = useState<number[]>([]);
  const [alive, setAlive] = useState<boolean[]>([]);
  const [cur, setCur] = useState(0);
  const [first, setFirst] = useState(0);
  const [out, setOut] = useState<number | null>(null);
  const [wins, setWins] = useState<Record<string, number>>({});
  const leftRef = useRef<number[]>([]);
  const lastTick = useRef(0);

  const newCat = () => {
    let free = CATEGORIAS.filter((c) => !used.includes(c));
    if (!free.length) free = CATEGORIAS;
    const c = free[Math.floor(Math.random() * free.length)];
    setUsed((u) => [...u, c]);
    setCat(c);
    setLetter(withLetter ? LETRAS[Math.floor(Math.random() * LETRAS.length)] : '');
  };
  const newRound = (ord: LP[], starter: number) => {
    newCat();
    leftRef.current = ord.map(() => seconds * 1000);
    setLeft(leftRef.current);
    setAlive(ord.map(() => true));
    setCur(starter % ord.length);
    setOut(null);
    setStage('ready');
  };
  const nextAlive = (from: number, al: boolean[]) => {
    for (let k = 1; k <= order.length; k++) {
      const j = (from + k) % order.length;
      if (al[j]) return j;
    }
    return from;
  };

  const eliminate = (who: number) => {
    const al = alive.map((v, k) => (k === who ? false : v));
    setAlive(al);
    setOut(who);
    beep(120, 600, 0.4);
    vibrate(400);
    const rest = al.map((v, k) => (v ? k : -1)).filter((k) => k >= 0);
    if (rest.length === 1) {
      const w = order[rest[0]];
      setWins((x) => ({ ...x, [w.id]: (x[w.id] ?? 0) + 1 }));
      addPoints({ [w.id]: 1 });
      setStage('win');
    } else setStage('out');
  };

  useEffect(() => {
    if (stage !== 'run') return;
    lastTick.current = Date.now();
    const t = window.setInterval(() => {
      const now = Date.now();
      const d = now - lastTick.current;
      lastTick.current = now;
      const l = [...leftRef.current];
      l[cur] = Math.max(0, l[cur] - d);
      leftRef.current = l;
      setLeft(l);
      if (l[cur] <= 0) {
        window.clearInterval(t);
        eliminate(cur);
      }
    }, 100);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, cur]);

  const pass = () => {
    if (stage !== 'run') return;
    beep(990, 60, 0.2);
    vibrate(30);
    setCur(nextAlive(cur, alive));
  };

  if (stage === 'setup')
    return (
      <SetupPage
        title="⏱️ Reloj de categorías"
        howto="Sale una categoría (por ejemplo, «Frutas»). Por turnos, cada uno dice algo de esa categoría y pulsa para pasar el turno, como un reloj de ajedrez: mientras piensas, tu tiempo corre. Si se te acaba el tiempo, repites o dices algo que no vale, quedas fuera. El último que queda gana la ronda."
        canStart={players.length >= 2}
        onStart={() => {
          const ord = shuffle(players);
          setOrder(ord);
          setWins({});
          setUsed([]);
          setFirst(0);
          newRound(ord, 0);
        }}
        onExit={onExit}
      >
        <div className="card">
          <Stepper label="Segundos de cada uno" text={`${seconds} s`} testid="cat-seconds" onMinus={() => setSeconds(clamp(seconds - 5, 5, 120))} onPlus={() => setSeconds(clamp(seconds + 5, 5, 120))} />
          <Toggle on={withLetter} set={setWithLetter} text="Más difícil: con letra" sub="Además, todo tiene que empezar por una letra (por ejemplo, «Frutas con M»)." />
        </div>
      </SetupPage>
    );

  const clocks = (
    <div className="card clock-list" data-testid="clocks">
      {order.map((p, k) => (
        <div key={p.id} className={`clock-row ${k === cur && stage === 'run' ? 'is-active' : ''} ${alive[k] ? '' : 'is-out'}`}>
          <span className="rank-emoji">{alive[k] ? p.emoji : '💀'}</span>
          <span className="rank-name">{p.name}</span>
          <span className="mono clock-time" data-testid={`clock-${k}`}>
            {fmtClock(left[k] ?? 0)}
          </span>
          {wins[p.id] ? <span className="muted small">🏆{wins[p.id]}</span> : null}
        </div>
      ))}
    </div>
  );
  const catCard = (
    <div className="card word-card" data-testid="cat-card">
      <span className="label">Categoría</span>
      <b className="word-big" data-testid="cat-name">
        {cat}
      </b>
      {letter && (
        <span className="cat-letter" data-testid="cat-letter">
          que empiecen por <b>{letter}</b>
        </span>
      )}
    </div>
  );

  if (stage === 'ready')
    return (
      <div className="page">
        {catCard}
        <button className="link" onClick={newCat}>
          🎲 Otra categoría
        </button>
        {clocks}
        <p className="center">
          Empieza <b>{order[cur]?.emoji} {order[cur]?.name}</b>
        </p>
        <button className="btn btn-primary btn-huge" onClick={() => setStage('run')}>
          ¡Empezar!
        </button>
        <button className="link muted-link" onClick={onExit}>
          ‹ Dejar el juego
        </button>
      </div>
    );

  if (stage === 'run') {
    const nx = order[nextAlive(cur, alive)];
    return (
      <div className="page">
        {catCard}
        <button className="btn btn-ok btn-huge clock-pass" onClick={pass} data-testid="pass-turn">
          <span className="clock-who">
            {order[cur].emoji} {order[cur].name}
          </span>
          <span className="clock-big mono">{fmtClock(left[cur] ?? 0)}</span>
          <span className="small">✅ ¡Dicho! Le toca a {nx.name}</span>
        </button>
        <button className="btn btn-danger" onClick={() => eliminate(cur)}>
          🚫 No vale (repetida o no es de la categoría)
        </button>
        {clocks}
      </div>
    );
  }

  const who = out !== null ? order[out] : null;
  if (stage === 'out') {
    const nx = order[nextAlive(cur, alive)];
    return (
      <div className="page" data-testid="cat-out">
        {catCard}
        <h1 className="title center">💥 {who?.name} queda fuera</h1>
        {clocks}
        <button
          className="btn btn-primary btn-huge"
          onClick={() => {
            setCur(nextAlive(cur, alive));
            setStage('run');
          }}
        >
          Seguir: le toca a {nx.name}
        </button>
      </div>
    );
  }

  // win
  const winner = order[alive.findIndex((v) => v)];
  const ranked = [...order].sort((a, b) => (wins[b.id] ?? 0) - (wins[a.id] ?? 0));
  return (
    <div className="page" data-testid="cat-win">
      <div className="center-block">
        <div className="big-emoji">🏆</div>
        <h1 className="title center">¡Ronda para {winner?.name}!</h1>
        {who && <p className="center muted">{who.name} se ha quedado fuera con «{cat}».</p>}
      </div>
      <div className="card rank-list" data-testid="cat-scores">
        <span className="label">Rondas ganadas</span>
        {ranked.map((p) => (
          <div key={p.id} className="rank-row">
            <span className="rank-emoji">{p.emoji}</span>
            <span className="rank-name">{p.name}</span>
            <span className="rank-pts">{wins[p.id] ?? 0}</span>
          </div>
        ))}
      </div>
      <button
        className="btn btn-primary btn-huge"
        onClick={() => {
          const f = first + 1;
          setFirst(f);
          newRound(order, f);
        }}
      >
        Otra categoría
      </button>
      <button className="link muted-link" onClick={onExit}>
        ‹ Cambiar de juego
      </button>
    </div>
  );
}

// ───────── ¿Cuánto me conoces? ─────────

type KStage = 'setup' | 'passA' | 'answer' | 'passB' | 'guess' | 'reveal' | 'end';

export function LocalConoces({ players, addPoints, onExit }: Props) {
  const [chosen, setChosen] = useState(() => players.slice(0, 2).map((p) => p.id));
  const [rounds, setRounds] = useState(10);
  const [qs, setQs] = useState<typeof CONOCES>([]);
  const [r, setR] = useState(0);
  const [stage, setStage] = useState<KStage>('setup');
  const [ans, setAns] = useState(-1);
  const [guess, setGuess] = useState(-1);
  const [score, setScore] = useState([0, 0]);
  const pair = chosen.map((id) => players.find((p) => p.id === id)!).filter(Boolean);
  const S = pair[r % 2];
  const G = pair[1 - (r % 2)];
  const q = qs[r];

  if (stage === 'setup')
    return (
      <SetupPage
        title="💞 ¿Cuánto me conoces?"
        howto="Sale una pregunta sobre gustos («¿Playa o montaña?»). Uno contesta en secreto lo que de verdad prefiere; luego le pasa el móvil al otro, que tiene que adivinar qué ha contestado. Cada acierto: +1. Os vais turnando."
        canStart={pair.length === 2}
        onStart={() => {
          setQs(shuffle(CONOCES).slice(0, rounds));
          setR(0);
          setScore([0, 0]);
          setStage('passA');
        }}
        onExit={onExit}
      >
        <PlayerPicker players={players} chosen={chosen} setChosen={setChosen} max={2} />
        <div className="card">
          <Stepper label="Preguntas" text={String(rounds)} testid="know-rounds" onMinus={() => setRounds(clamp(rounds - 2, 2, 30))} onPlus={() => setRounds(clamp(rounds + 2, 2, 30))} />
        </div>
      </SetupPage>
    );

  if (stage === 'end') {
    const rows = [0, 1].map((k) => ({ p: pair[k], v: score[k] })).sort((a, b) => Number(b.v) - Number(a.v));
    const tie = score[0] === score[1];
    return (
      <Winner
        title={tie ? `¡Empate! Os conocéis igual de bien` : `¡${rows[0].p.name} conoce mejor a ${rows[1].p.name}!`}
        rows={rows}
        testid="know-final"
        onAgain={() => setStage('setup')}
        onExit={onExit}
      />
    );
  }

  const head = (
    <p className="round-label">
      Pregunta {r + 1} de {qs.length} · {pair[0].emoji} {score[0]} – {score[1]} {pair[1].emoji}
    </p>
  );

  if (stage === 'passA' || stage === 'passB') {
    const p = stage === 'passA' ? S : G;
    return (
      <div className="page pass-page" data-testid="know-pass">
        {head}
        <div className="big-emoji">{p.emoji}</div>
        <h1 className="title center">Pásale el móvil a {p.name}</h1>
        <p className="center muted">{stage === 'passA' ? 'Va a contestar en secreto. ¡Sin mirar!' : `Tiene que adivinar qué ha contestado ${S.name}.`}</p>
        <button className="btn btn-primary btn-huge" onClick={() => setStage(stage === 'passA' ? 'answer' : 'guess')}>
          Soy {p.name}
        </button>
      </div>
    );
  }

  const opts = (onPick: (i: number) => void) => (
    <div className="opt-list" data-testid="know-opts">
      {q.o.map((o, i) => (
        <button key={o} className="btn btn-soft opt-btn" onClick={() => onPick(i)}>
          {o}
        </button>
      ))}
    </div>
  );

  if (stage === 'answer')
    return (
      <div className="page">
        {head}
        <p className="center muted">{S.name}, contesta con sinceridad:</p>
        <div className="card question-card">
          <p className="question-text" data-testid="know-q">
            {q.q}
          </p>
        </div>
        {opts((i) => {
          setAns(i);
          setStage('passB');
        })}
      </div>
    );

  if (stage === 'guess')
    return (
      <div className="page">
        {head}
        <p className="center muted">
          {G.name}, ¿qué ha contestado {S.name}?
        </p>
        <div className="card question-card">
          <p className="question-text" data-testid="know-q">
            {q.q}
          </p>
        </div>
        {opts((i) => {
          setGuess(i);
          if (i === ans) {
            setScore((x) => x.map((v, k) => (pair[k].id === G.id ? v + 1 : v)));
            beep(1200, 150, 0.3);
          } else beep(220, 300, 0.3);
          setStage('reveal');
        })}
      </div>
    );

  // reveal
  const ok = guess === ans;
  const last = r + 1 >= qs.length;
  return (
    <div className="page" data-testid="know-reveal">
      {head}
      <div className="card question-card">
        <p className="question-text">{q.q}</p>
      </div>
      <h1 className="title center">{ok ? `✅ ¡${G.name} lo sabía! +1` : '❌ ¡Pues no!'}</h1>
      <p className="center">
        {S.emoji} {S.name} contestó: <b>{q.o[ans]}</b>
      </p>
      {!ok && (
        <p className="center muted">
          {G.emoji} {G.name} dijo: {q.o[guess]}
        </p>
      )}
      <button
        className="btn btn-primary btn-huge"
        onClick={() => {
          if (last) {
            addPoints(Object.fromEntries(pair.map((p, k) => [p.id, score[k]])));
            setStage('end');
          } else {
            setR(r + 1);
            setStage('passA');
          }
        }}
      >
        {last ? 'Ver resultado' : 'Siguiente pregunta'}
      </button>
    </div>
  );
}

// ───────── Memoria ─────────

type MCard = { v: string; open: boolean; by: number | null };

export function LocalMemoria({ players, addPoints, onExit }: Props) {
  const [chosen, setChosen] = useState(() => players.slice(0, 4).map((p) => p.id));
  const [pairsN, setPairsN] = useState(8);
  const [setId, setSetId] = useState(MEMO_SETS[0].id);
  const [stage, setStage] = useState<'setup' | 'play' | 'end'>('setup');
  const [cards, setCards] = useState<MCard[]>([]);
  const [sel, setSel] = useState<number[]>([]);
  const [turn, setTurn] = useState(0);
  const [score, setScore] = useState<number[]>([]);
  const lock = useRef(false);
  const who = chosen.map((id) => players.find((p) => p.id === id)!).filter(Boolean);

  const start = () => {
    const set = MEMO_SETS.find((s) => s.id === setId)!;
    const items = shuffle(set.items).slice(0, pairsN);
    setCards(shuffle([...items, ...items]).map((v) => ({ v, open: false, by: null })));
    setSel([]);
    setTurn(0);
    setScore(who.map(() => 0));
    lock.current = false;
    setStage('play');
  };

  const flip = (i: number) => {
    if (lock.current || cards[i].open || cards[i].by !== null || sel.includes(i)) return;
    const s = [...sel, i];
    setCards((c) => c.map((x, k) => (k === i ? { ...x, open: true } : x)));
    if (s.length < 2) return setSel(s);
    setSel(s);
    const [a, b] = s;
    if (cards[a].v === cards[b].v) {
      beep(1200, 120, 0.25);
      vibrate(40);
      const nextCards = cards.map((x, k) => (k === a || k === b ? { ...x, open: true, by: turn } : x));
      const sc = score.map((v, k) => (k === turn ? v + 1 : v));
      setCards(nextCards);
      setScore(sc);
      setSel([]);
      if (nextCards.every((x) => x.by !== null)) {
        lock.current = true;
        window.setTimeout(() => {
          addPoints(Object.fromEntries(who.map((p, k) => [p.id, sc[k]])));
          setStage('end');
        }, 900);
      }
    } else {
      lock.current = true;
      window.setTimeout(() => {
        setCards((c) => c.map((x, k) => (k === a || k === b ? { ...x, open: false } : x)));
        setSel([]);
        setTurn((t) => (t + 1) % who.length);
        lock.current = false;
      }, 1100);
    }
  };

  if (stage === 'setup')
    return (
      <SetupPage
        title="🃏 Memoria"
        howto="Las cartas están boca abajo. Por turnos, cada uno levanta dos: si son pareja, se las queda y vuelve a tirar; si no, se tapan y le toca al siguiente. Gana quien consiga más parejas."
        canStart={who.length >= 2}
        onStart={start}
        onExit={onExit}
      >
        <PlayerPicker players={players} chosen={chosen} setChosen={setChosen} max={4} />
        <div className="card">
          <span className="label">Dibujos</span>
          <div className="cat-grid" data-testid="memo-sets">
            {MEMO_SETS.map((s) => (
              <button key={s.id} className={`cat-btn ${setId === s.id ? 'is-on' : ''}`} aria-pressed={setId === s.id} onClick={() => setSetId(s.id)}>
                {s.icon} {s.name}
              </button>
            ))}
          </div>
          <Stepper label="Parejas" text={String(pairsN)} testid="memo-pairs" onMinus={() => setPairsN(clamp(pairsN - 2, 4, 12))} onPlus={() => setPairsN(clamp(pairsN + 2, 4, 12))} />
        </div>
      </SetupPage>
    );

  if (stage === 'end') {
    const rows = who.map((p, k) => ({ p, v: score[k] })).sort((a, b) => Number(b.v) - Number(a.v));
    const tie = rows.length > 1 && rows[0].v === rows[1].v;
    return <Winner title={tie ? '¡Empate!' : `¡Gana ${rows[0].p.name}!`} rows={rows} testid="mem-final" onAgain={start} onExit={onExit} />;
  }

  return (
    <div className="page">
      <div className="mem-players" data-testid="mem-scores">
        {who.map((p, k) => (
          <span key={p.id} className={`mem-chip ${k === turn ? 'is-turn' : ''}`}>
            {p.emoji} {p.name} · {score[k]}
          </span>
        ))}
      </div>
      <p className="center" data-testid="mem-turn">
        Le toca a <b>{who[turn].name}</b>
      </p>
      <div className={`mem-grid ${cards.length > 16 ? 'is-many' : ''}`}>
        {cards.map((c, i) => {
          const up = c.open || c.by !== null;
          return (
            <button
              key={i}
              className={`mem-card ${up ? 'is-up' : ''} ${c.by !== null ? 'is-done' : ''}`}
              data-testid="mem-card"
              data-v={c.v}
              aria-label={`Carta ${i + 1}`}
              onClick={() => flip(i)}
            >
              {up ? c.v : '❓'}
              {c.by !== null && <span className="mem-owner">{who[c.by]?.emoji}</span>}
            </button>
          );
        })}
      </div>
      <button className="link muted-link" onClick={() => setStage('setup')}>
        ‹ Dejar la partida
      </button>
    </div>
  );
}

// ───────── Las dos cajas ─────────

type BoxStage = 'setup' | 'pass' | 'peek' | 'talk' | 'reveal' | 'end';

/**
 * Las dos cajas: cada uno tiene una caja y el premio está en una de las dos. Solo uno mira la suya.
 * Después, con palabras, intenta convencer al otro para que elija la caja vacía. El que no ha mirado
 * decide: quedarse con su caja o cambiarla por la del otro. Quien acaba con el premio, +1.
 * Los papeles se van turnando.
 */
export function LocalCajas({ players, addPoints, onExit }: Props) {
  const [chosen, setChosen] = useState(() => players.slice(0, 2).map((p) => p.id));
  const [rounds, setRounds] = useState(6);
  const [seconds, setSeconds] = useState(0);
  const [stage, setStage] = useState<BoxStage>('setup');
  const [round, setRound] = useState(0);
  const [score, setScore] = useState([0, 0]);
  /** ¿El premio está en la caja de quien mira? */
  const [inKnower, setInKnower] = useState(false);
  /** Lo que ha elegido quien no mira: quedarse su caja o cambiar */
  const [pick, setPick] = useState<'keep' | 'swap' | null>(null);
  const [history, setHistory] = useState<{ fooled: boolean }[]>([]);
  const [left, setLeft] = useState(0);
  const pair = chosen.map((id) => players.find((p) => p.id === id)!).filter(Boolean);

  // Se alternan: en las rondas pares mira el jugador 0
  const k = round % 2;
  const knower = pair[k];
  const chooser = pair[1 - k];

  const startRound = (r: number) => {
    setRound(r);
    setInKnower(Math.random() < 0.5);
    setPick(null);
    setStage('pass');
  };

  const reveal = (choice: 'keep' | 'swap') => {
    setPick(choice);
    // Quien elige se lleva su caja (keep) o la del que mira (swap)
    const chooserWins = choice === 'swap' ? inKnower : !inKnower;
    const w = chooserWins ? 1 - k : k;
    setScore((s) => s.map((v, i) => v + (i === w ? 1 : 0)));
    setHistory((h) => [...h, { fooled: !chooserWins }]);
    vibrate(chooserWins ? 60 : 300);
    beep(chooserWins ? 1200 : 300, 200, 0.25);
    setStage('reveal');
  };

  // Reloj opcional para convencer: si se acaba, quien elige se queda con su caja
  const revealRef = useRef(reveal);
  revealRef.current = reveal;
  useEffect(() => {
    if (stage !== 'talk' || !seconds) return;
    const end = Date.now() + seconds * 1000;
    setLeft(seconds);
    let last = seconds;
    const t = window.setInterval(() => {
      const l = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      if (l !== last) {
        last = l;
        setLeft(l);
        if (l <= 5 && l > 0) beep(880, 60, 0.2);
      }
      if (l <= 0) {
        window.clearInterval(t);
        revealRef.current('keep');
      }
    }, 100);
    return () => window.clearInterval(t);
  }, [stage, seconds]);

  if (stage === 'setup')
    return (
      <SetupPage
        title="🎁 Las dos cajas"
        howto="Cada uno tiene una caja y el premio está en una de las dos. Solo uno mira lo que hay en la suya y, sin enseñarla, intenta liar al otro para que elija la caja vacía. El otro decide: ¿se queda con su caja o la cambia? Quien acaba con el premio, +1. Os vais turnando."
        canStart={pair.length === 2}
        onStart={() => {
          setScore([0, 0]);
          setHistory([]);
          startRound(0);
        }}
        onExit={onExit}
      >
        <PlayerPicker players={players} chosen={chosen} setChosen={setChosen} max={2} />
        <div className="card">
          <Stepper label="Rondas" text={String(rounds)} testid="box-rounds" onMinus={() => setRounds(clamp(rounds - 2, 2, 20))} onPlus={() => setRounds(clamp(rounds + 2, 2, 20))} />
          <Stepper
            label="Tiempo para convencer"
            text={seconds ? `${seconds} s` : 'Sin límite'}
            testid="box-seconds"
            onMinus={() => setSeconds(seconds <= 30 ? 0 : seconds - 15)}
            onPlus={() => setSeconds(seconds === 0 ? 30 : clamp(seconds + 15, 30, 180))}
          />
          <p className="muted small">Con tiempo: si se acaba sin decidir, cada uno se queda con su caja.</p>
        </div>
      </SetupPage>
    );

  const head = (
    <p className="round-label">
      Ronda {round + 1} de {rounds} · {pair[0].emoji} {score[0]} – {score[1]} {pair[1].emoji}
    </p>
  );

  if (stage === 'end') {
    const rows = pair.map((p, i) => ({ p, v: score[i] })).sort((a, b) => b.v - a.v);
    const tie = score[0] === score[1];
    return (
      <Winner
        title={tie ? '¡Empate! Igual de listos' : `¡Gana ${rows[0].p.name}!`}
        rows={rows}
        testid="box-final"
        onAgain={() => setStage('setup')}
        onExit={onExit}
      />
    );
  }

  if (stage === 'pass')
    return (
      <div className="page pass-page" data-testid="box-pass">
        {head}
        <div className="big-emoji">🤫</div>
        <h1 className="title center">Pásale el móvil a {knower.name}</h1>
        <p className="center">
          {knower.emoji} {knower.name} va a mirar su caja. Que {chooser.emoji} {chooser.name} no mire la pantalla.
        </p>
        <button className="btn btn-primary btn-huge" onClick={() => setStage('peek')}>
          Soy {knower.name}: abrir mi caja
        </button>
      </div>
    );

  if (stage === 'peek')
    return (
      <div className="page pass-page" data-testid="box-peek">
        {head}
        <div className="box-big" aria-hidden="true">
          {inKnower ? '🎁' : '💨'}
        </div>
        <h1 className="title center" data-testid="box-content">
          {inKnower ? '¡Tu caja tiene el premio!' : 'Tu caja está vacía'}
        </h1>
        <p className="center">
          {inKnower
            ? `Ahora convence a ${chooser.name} de que se quede con la suya… sin que se note.`
            : `El premio lo tiene ${chooser.name}. Convéncele para que te cambie la caja.`}
        </p>
        <p className="center muted small">Puedes decir la verdad, mentir o hacer como que mientes. Todo vale.</p>
        <button className="btn btn-primary btn-huge" onClick={() => setStage('talk')}>
          Cerrar la caja
        </button>
      </div>
    );

  if (stage === 'talk')
    return (
      <div className="page" data-testid="box-talk">
        {head}
        {seconds > 0 && (
          <p className={`center mono big-count ${left <= 5 ? 'is-hot-text' : ''}`} data-testid="box-left">
            {left} s
          </p>
        )}
        <h1 className="title center">🗣️ ¡A convencer!</h1>
        <p className="center">
          {knower.name} sabe qué hay en su caja. {chooser.name}, ¿con cuál te quedas?
        </p>
        <div className="box-grid">
          {(
            [
              ['keep', chooser, 'Me quedo la mía'],
              ['swap', knower, `Me quedo la de ${knower.name}`],
            ] as const
          ).map(([v, owner, label]) => (
            <button key={v} className={`box-card ${pick === v ? 'is-picked' : ''}`} aria-pressed={pick === v} aria-label={label} onClick={() => setPick(v)}>
              <span className="box-emoji">📦</span>
              <span className="small">
                Caja de {owner.emoji} {owner.name}
              </span>
              <b className="small">{label}</b>
            </button>
          ))}
        </div>
        <button className="btn btn-primary btn-huge" disabled={!pick} onClick={() => pick && reveal(pick)}>
          {pick ? '🔓 Abrir las cajas' : 'Elige una caja'}
        </button>
      </div>
    );

  // reveal
  const prizeOwner = inKnower ? knower : chooser;
  const chooserWins = (pick === 'swap') === inKnower;
  const winner = chooserWins ? chooser : knower;
  const last = round + 1 >= rounds;
  return (
    <div className="page" data-testid="box-reveal">
      {head}
      <div className="box-grid">
        {[chooser, knower].map((p) => (
          <div key={p.id} className={`box-card is-open ${p.id === prizeOwner.id ? 'has-prize' : ''}`}>
            <span className="box-emoji">{p.id === prizeOwner.id ? '🎁' : '💨'}</span>
            <span className="small">
              Caja de {p.emoji} {p.name}
            </span>
          </div>
        ))}
      </div>
      <h1 className="title center" data-testid="box-result">
        {winner.emoji} ¡{winner.name} se lleva el premio!
      </h1>
      <p className="center">
        {chooser.name} {pick === 'swap' ? 'cambió de caja' : 'se quedó con su caja'}
        {chooserWins ? ' e hizo bien.' : `… y ${knower.name} le ha liado.`}
      </p>
      <button
        className="btn btn-primary btn-huge"
        onClick={() => {
          if (last) {
            addPoints(Object.fromEntries(pair.map((p, i) => [p.id, score[i]])));
            setStage('end');
          } else startRound(round + 1);
        }}
      >
        {last ? 'Ver quién gana' : `Siguiente ronda: mira ${pair[(round + 1) % 2].name}`}
      </button>
      {history.length > 1 && (
        <p className="center muted small">
          Engaños que han colado: {history.filter((h) => h.fooled).length} de {history.length}
        </p>
      )}
    </div>
  );
}
