import { useCallback, useEffect, useRef } from 'react';
import { api, ApiError } from '../lib/api';
import { useGameState } from '../lib/useGameState';
import { useWakeLock } from '../lib/wakeLock';
import { roughSync, serverNow, syncClock } from '../lib/clock';
import type { GameState, Ops, Session } from '../lib/types';
import { HostBar, HostButton, OfflineBanner, Snow, useUi } from '../components/ui';
import { GameFooter } from '../components/GameFooter';
import { gameDef } from '../games';
import { quienHasMore } from '../games/quien';
import { Lobby } from './Lobby';
import { Final } from './Final';

export interface PhaseProps {
  state: GameState;
  session: Session;
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  refresh: () => Promise<void>;
  /** Salir de la sala (disuelta, abandonada…): borra la sesión de este móvil y vuelve al inicio */
  leave: (msg: string) => void;
}

export function Game({ session, onSessionLost }: { session: Session; onSessionLost: (msg: string) => void }) {
  const { toast, confirm } = useUi();
  const { state, offline, act, refresh } = useGameState(session, onSessionLost);
  useWakeLock(true);

  useEffect(() => {
    syncClock();
  }, []);
  useEffect(() => {
    if (state) roughSync(state.server_now);
  }, [state]);

  const theme = state?.settings.theme ?? 'neutral';
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    return () => {
      document.documentElement.dataset.theme = 'neutral';
    };
  }, [theme]);

  const screenKey = `${state?.phase}-${state?.round}-${state?.stage}`;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screenKey]);

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await act(fn);
        return true;
      } catch (e) {
        if (e instanceof ApiError && (e.kind === 'auth' || e.kind === 'no_room')) onSessionLost(e.message);
        else toast(e instanceof ApiError ? e.message : 'Algo ha fallado, inténtalo otra vez');
        return false;
      }
    },
    [act, toast, onSessionLost],
  );

  const stateRef = useRef(state);
  stateRef.current = state;

  /** Paso del anfitrión con guarda de la ronda y etapa que está viendo */
  const host = useCallback(
    (ops: Ops) => {
      const s = stateRef.current;
      if (!s) return Promise.resolve(false);
      return run(() => api.hostUpdate(session, s.round, s.stage, ops));
    },
    [run, session],
  );

  const submit = useCallback(
    (kind: string, value: unknown) => {
      const s = stateRef.current;
      if (!s) return Promise.resolve(false);
      return run(() => api.submit(session, s.round, s.stage, kind, value));
    },
    [run, session],
  );

  // Motor del anfitrión: pasos automáticos (todos han contestado, se acabó el tiempo…)
  const busy = useRef('');
  useEffect(() => {
    if (!state?.is_host) return;
    const tick = () => {
      const s = stateRef.current;
      if (!s || s.phase !== 'play') return;
      const ops = gameDef(s.settings.game).auto?.(s, serverNow());
      if (!ops) return;
      const key = `${s.version}`;
      if (busy.current === key) return;
      busy.current = key;
      api
        .hostUpdate(session, s.round, s.stage, ops)
        .then(() => refresh())
        .catch(() => {
          busy.current = '';
        });
    };
    tick();
    const t = window.setInterval(tick, 700);
    return () => window.clearInterval(t);
  }, [state?.is_host, state?.version, session, refresh]);

  const toLobby = async () => {
    if (
      await confirm({
        title: '¿Volver a la sala de espera?',
        body: 'Se deja este juego a medias (los puntos ya ganados se quedan). Podréis elegir otro juego.',
        ok: 'Volver a la sala',
      })
    )
      host({ phase: 'lobby' });
  };

  if (!state) {
    return (
      <div className="page center-page">
        <OfflineBanner show={offline} />
        <div className="big-emoji spin">🍽️</div>
        <p className="muted">Entrando en la sala…</p>
      </div>
    );
  }

  const props: PhaseProps = { state, session, run, refresh, leave: onSessionLost };
  let screen;
  if (state.phase === 'lobby') screen = <Lobby {...props} />;
  else if (state.phase === 'final') screen = <Final {...props} />;
  else {
    const def = gameDef(state.settings.game);
    const View = def.View;
    const showNext =
      state.is_host && (state.stage === 'reveal' || state.stage.startsWith('show_'));
    const last =
      def.id === 'quien'
        ? !quienHasMore(state) && state.round >= state.settings.rounds
        : def.id === 'bomba'
          ? Object.values((state.pub?.lives ?? {}) as Record<string, number>).some((v) => v <= 0)
          : state.round >= state.settings.rounds;
    screen = (
      <div className={`page ${showNext ? 'has-hostbar' : ''}`} data-stage={state.stage}>
        <div className="game-top">
          <p className="game-tag">
            {def.icon} {def.name}
          </p>
          {state.is_host && (
            <button className="top-btn" data-testid="top-to-lobby" onClick={toLobby}>
              🏠 Sala
            </button>
          )}
        </div>
        <View key={`${state.round}`} state={state} session={session} submit={submit} host={host} now={serverNow} />
        <GameFooter state={state} session={session} run={run} host={host} leave={onSessionLost} />
        {showNext && (
          <HostBar pin={state.host_pin}>
            <HostButton key={state.stage} onClick={() => host(def.next(state))}>
              {last ? 'Ver resultados finales' : def.id === 'quien' && quienHasMore(state) ? 'Siguiente respuesta' : 'Siguiente ronda'}
            </HostButton>
          </HostBar>
        )}
        {!state.is_host && (state.stage === 'reveal' || state.stage.startsWith('show_')) && (
          <p className="center muted waiting-dots">Esperando al anfitrión</p>
        )}
      </div>
    );
  }

  return (
    <>
      <OfflineBanner show={offline} />
      {theme === 'xmas' && state.stage !== 'draw' && <Snow />}
      <div data-phase={state.phase} className="phase-wrap">
        {screen}
      </div>
    </>
  );
}
