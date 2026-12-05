import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { Settings } from '../lib/types';
import { HostBar, HostButton, Logo, QrCode, useUi } from '../components/ui';
import { GameFooter } from '../components/GameFooter';
import { GAMES, gameDef } from '../games';
import { IMP_MODES, impModeOf } from '../games/impostorWords';
import type { PhaseProps } from './Game';

/** Cambios de ajustes pendientes: "Empezar" los espera */
let pendingChanges: Promise<unknown> = Promise.resolve();

export function Lobby(props: PhaseProps) {
  const { state, session, run } = props;
  const { confirm, toast } = useUi();
  const host = state.is_host;
  const def = gameDef(state.settings.game);
  const night = state.scores.some((s) => s.total !== 0);

  const kick = async (id: string, name: string) => {
    if (await confirm({ title: `¿Expulsar a ${name}?`, ok: 'Expulsar', danger: true })) run(() => api.kick(session, id));
  };

  const start = async () => {
    // Espera a que se guarden los cambios y empieza con el estado recién leído del servidor
    // (si no, al cambiar de juego y pulsar Empezar enseguida arrancaba el juego anterior)
    await pendingChanges;
    await run(async () => {
      const fresh = await api.getState(session);
      const d = gameDef(fresh.settings.game);
      if (fresh.players.length < d.min) {
        toast(`${d.name} necesita al menos ${d.min} jugadores`);
        return;
      }
      await api.hostUpdate(session, fresh.round, fresh.stage, d.start(fresh));
    });
  };

  return (
    <div className={`page ${host ? 'has-hostbar' : ''}`}>
      <Logo small />
      <div className="card room-card">
        <div className="room-code-wrap">
          <span className="label">Código de la sala</span>
          <b className="room-code" data-testid="room-code">
            {state.code}
          </b>
          {host && (
            <span className="muted small">
              PIN de anfitrión: <b data-testid="host-pin">{state.host_pin}</b>
            </span>
          )}
        </div>
        <QrCode code={state.code} className="qr" />
      </div>

      <div className="card">
        <span className="label">Jugadores ({state.players.length})</span>
        <ul className="player-list" data-testid="player-list">
          {state.players.map((p) => {
            const sc = state.scores.find((s) => s.player_id === p.id);
            return (
              <li key={p.id} className={p.id === state.me_id ? 'is-me' : ''}>
                <span className="pl-emoji">{p.emoji}</span>
                <span className="pl-name">
                  {p.name}
                  {p.is_host && <span className="tag">anfitrión</span>}
                  {p.id === state.me_id && <span className="tag tag-soft">tú</span>}
                </span>
                {night && <span className="muted small">{sc?.total ?? 0} pts</span>}
                {host && !p.is_host && (
                  <button className="kick" aria-label={`Expulsar a ${p.name}`} onClick={() => kick(p.id, p.name)}>
                    ×
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {night && <p className="muted small">Puntos de toda la noche (suman todos los juegos).</p>}
      </div>

      {host ? (
        <SettingsEditor {...props} />
      ) : (
        <div className="card" data-testid="settings-summary">
          <span className="label">Vamos a jugar a</span>
          <p className="summary-mode">
            <span className="mode-icon">{def.icon}</span> <b>{def.name}</b>
          </p>
          <p className="muted small">{def.howto}</p>
          <div className="chips-row">
            {def.usesRounds ? (
              <span className="chip">{state.settings.rounds} rondas</span>
            ) : (
              <>
                <span className="chip">{state.settings.lives} vidas</span>
                <span className="chip">💣 {fmtSec(state.settings.bomb_min)}–{fmtSec(state.settings.bomb_max)}</span>
              </>
            )}
            {state.settings.game === 'dibujo' && <span className="chip">✏️ {state.settings.draw_s} s por dibujo</span>}
            {state.settings.game === 'cadena' && <span className="chip">⏱️ {state.settings.chain_s} s por turno</span>}
            {state.settings.game === 'impostor' && (() => {
              const m = IMP_MODES.find((x) => x.id === impModeOf(state.settings.imp_mode))!;
              return <span className="chip" data-testid="imp-mode-chip">{m.icon} {m.name}</span>;
            })()}
            <span className="chip">👥 {def.rec}+ recomendado</span>
          </div>
        </div>
      )}

      {!host && <p className="center muted waiting-dots">Esperando a que el anfitrión empiece</p>}
      <GameFooter state={state} session={session} run={run} leave={props.leave} />

      {host && (
        <HostBar pin={state.host_pin}>
          <HostButton onClick={start}>
            Empezar · {def.icon} {def.name}
          </HostButton>
        </HostBar>
      )}
    </div>
  );
}

function SettingsEditor({ state, session, run, refresh }: PhaseProps) {
  const { confirm } = useUi();
  const [s, setS] = useState<Settings>(state.settings);
  const pending = useRef(0);
  useEffect(() => {
    if (pending.current === 0) setS(state.settings);
  }, [state.settings]);

  const update = (patch: Partial<Settings>) => {
    setS((cur) => ({ ...cur, ...patch }));
    pending.current++;
    const p = pendingChanges.then(() => run(() => api.updateSettings(session, patch)));
    pendingChanges = p.catch(() => {});
    p.finally(() => {
      pending.current--;
      if (pending.current === 0) refresh();
    });
  };
  const def = gameDef(s.game);

  return (
    <>
      <div className="card">
        <span className="label">Juego</span>
        <div className="mode-grid" role="radiogroup" aria-label="Juego">
          {GAMES.map((g) => (
            <button
              key={g.id}
              role="radio"
              aria-checked={s.game === g.id}
              className={`mode-btn game-btn ${s.game === g.id ? 'is-on' : ''}`}
              onClick={() => s.game !== g.id && update({ game: g.id })}
            >
              <span className="mode-icon">{g.icon}</span>
              <b>{g.name}</b>
              <span className="small muted">{g.desc}</span>
              <span className="rec-tag" data-testid={`rec-${g.id}`}>👥 {g.rec}+ recomendado</span>
            </button>
          ))}
        </div>
        <p className="muted small" data-testid="howto">
          {def.howto}
        </p>
      </div>

      <div className="card">
        {def.usesRounds ? (
          <div className="row-between">
            <span className="text">Rondas</span>
            <div className="stepper">
              <button aria-label="Menos rondas" disabled={s.rounds <= 1} onClick={() => update({ rounds: s.rounds - 1 })}>
                −
              </button>
              <b data-testid="rounds-value">{s.rounds}</b>
              <button aria-label="Más rondas" disabled={s.rounds >= 15} onClick={() => update({ rounds: s.rounds + 1 })}>
                +
              </button>
            </div>
          </div>
        ) : (
          <div className="row-between">
            <span className="text">Vidas de cada uno</span>
            <div className="stepper">
              <button aria-label="Menos vidas" disabled={s.lives <= 1} onClick={() => update({ lives: s.lives - 1 })}>
                −
              </button>
              <b data-testid="lives-value">{s.lives}</b>
              <button aria-label="Más vidas" disabled={s.lives >= 9} onClick={() => update({ lives: s.lives + 1 })}>
                +
              </button>
            </div>
          </div>
        )}
        {s.game === 'impostor' && (
          <div data-testid="imp-modes">
            <span className="text">Tipo de partida</span>
            <div className="cat-grid">
              {IMP_MODES.map((m) => {
                const on = impModeOf(s.imp_mode) === m.id;
                return (
                  <button key={m.id} className={`cat-btn ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => update({ imp_mode: m.id })}>
                    {m.icon} {m.name}
                  </button>
                );
              })}
            </div>
            <p className="muted small">{IMP_MODES.find((m) => m.id === impModeOf(s.imp_mode))!.desc}</p>
          </div>
        )}
        {s.game === 'dibujo' && (
          <div className="row-between">
            <span className="text">Segundos para dibujar</span>
            <div className="stepper">
              <button aria-label="Menos segundos" disabled={s.draw_s <= 5} onClick={() => update({ draw_s: s.draw_s - 5 })}>
                −
              </button>
              <b data-testid="draw-s">{s.draw_s} s</b>
              <button aria-label="Más segundos" disabled={s.draw_s >= 120} onClick={() => update({ draw_s: s.draw_s + 5 })}>
                +
              </button>
            </div>
          </div>
        )}
        {s.game === 'cadena' && (
          <div className="row-between">
            <span className="text">Segundos por turno</span>
            <div className="stepper">
              <button aria-label="Menos segundos por turno" disabled={s.chain_s <= 3} onClick={() => update({ chain_s: s.chain_s - 1 })}>
                −
              </button>
              <b data-testid="chain-s">{s.chain_s} s</b>
              <button aria-label="Más segundos por turno" disabled={s.chain_s >= 30} onClick={() => update({ chain_s: s.chain_s + 1 })}>
                +
              </button>
            </div>
          </div>
        )}
        {s.game === 'bomba' && (
          <>
            <div className="row-between">
              <span className="text">Explota como pronto a</span>
              <div className="stepper">
                <button aria-label="Menos tiempo mínimo" disabled={s.bomb_min <= 10} onClick={() => update({ bomb_min: s.bomb_min - 10 })}>
                  −
                </button>
                <b data-testid="bomb-min">{fmtSec(s.bomb_min)}</b>
                <button
                  aria-label="Más tiempo mínimo"
                  disabled={s.bomb_min >= 600}
                  onClick={() => update({ bomb_min: s.bomb_min + 10, bomb_max: Math.max(s.bomb_max, s.bomb_min + 10) })}
                >
                  +
                </button>
              </div>
            </div>
            <div className="row-between">
              <span className="text">Y como tarde a</span>
              <div className="stepper">
                <button aria-label="Menos tiempo máximo" disabled={s.bomb_max <= s.bomb_min} onClick={() => update({ bomb_max: s.bomb_max - 10 })}>
                  −
                </button>
                <b data-testid="bomb-max">{fmtSec(s.bomb_max)}</b>
                <button aria-label="Más tiempo máximo" disabled={s.bomb_max >= 900} onClick={() => update({ bomb_max: s.bomb_max + 10 })}>
                  +
                </button>
              </div>
            </div>
            <p className="muted small">Cada ronda explota en un momento al azar entre esos dos tiempos.</p>
          </>
        )}
        <button role="switch" aria-checked={s.sound} className="toggle-row" onClick={() => update({ sound: !s.sound })}>
          <span className="toggle-text">
            <span className="text">Sonido y vibración</span>
          </span>
          <span className={`switch ${s.sound ? 'is-on' : ''}`} aria-hidden="true">
            <span />
          </span>
        </button>
        <div className="row-between">
          <span className="text">Tema</span>
          <div className="seg" role="radiogroup" aria-label="Tema">
            {(
              [
                ['neutral', 'Neutro'],
                ['xmas', '🎄 Navidad'],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                role="radio"
                aria-checked={s.theme === v}
                className={`seg-btn ${s.theme === v ? 'is-on' : ''}`}
                onClick={() => s.theme !== v && update({ theme: v })}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        {state.scores.some((x) => x.total !== 0) && (
          <button
            className="link muted-link"
            onClick={async () => {
              if (await confirm({ title: '¿Poner los puntos de la noche a cero?', ok: 'Poner a cero', danger: true }))
                run(() => api.resetPoints(session));
            }}
          >
            Poner los puntos de la noche a cero
          </button>
        )}
      </div>
    </>
  );
}

/** 90 → "1:30", 45 → "45 s" */
export function fmtSec(sec: number) {
  if (sec < 60) return `${sec} s`;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} min`;
}
