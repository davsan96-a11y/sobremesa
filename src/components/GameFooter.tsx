import { api, ApiError } from '../lib/api';
import type { GameState, Ops, Session } from '../lib/types';
import { ExitLink, useUi } from './ui';

/**
 * Pie de todas las pantallas de la sala:
 *  - Anfitrión jugando: volver a la sala de espera y terminar ya.
 *  - Anfitrión siempre: disolver la sala (se borra para todos).
 *  - Jugadores: salir de la sala (se borra su jugador) o solo volver al menú.
 */
export function GameFooter({
  state,
  session,
  host,
  leave,
}: {
  state: GameState;
  session: Session;
  run?: (fn: () => Promise<unknown>) => Promise<boolean>;
  host?: (ops: Ops) => Promise<boolean>;
  leave: (msg: string) => void;
}) {
  const { confirm, toast } = useUi();
  /** Sin pasar por run(): tras borrar, el refresco daría «no existe» y saldría un segundo aviso */
  const direct = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      leave(msg);
    } catch (e) {
      if (e instanceof ApiError && (e.kind === 'auth' || e.kind === 'no_room')) leave(msg);
      else toast(e instanceof ApiError ? e.message : 'Algo ha fallado, inténtalo otra vez');
    }
  };

  const toLobby = async () => {
    if (
      await confirm({
        title: '¿Volver a la sala de espera?',
        body: 'Se deja este juego a medias (los puntos ya ganados se quedan). Podréis elegir otro juego.',
        ok: 'Volver a la sala',
      })
    )
      host?.({ phase: 'lobby' });
  };
  const finish = async () => {
    if (await confirm({ title: '¿Terminar ya?', body: 'Se verá la clasificación con los puntos de ahora.', ok: 'Terminar' }))
      host?.({ phase: 'final', stage: 'end', timer: null });
  };
  const dissolve = async () => {
    if (
      await confirm({
        title: '¿Disolver la sala?',
        body: 'Se borra la sala y todos sus puntos, y todos los móviles vuelven al inicio. No se puede deshacer.',
        ok: 'Disolver sala',
        danger: true,
      })
    ) {
      await direct(() => api.closeRoom(session), 'Sala disuelta');
    }
  };
  const quit = async () => {
    if (
      await confirm({
        title: '¿Salir de la sala?',
        body: 'Dejarás de estar en la partida y se borrarán tus puntos. Podrás volver a entrar con el código.',
        ok: 'Salir de la sala',
        danger: true,
      })
    ) {
      await direct(() => api.leaveRoom(session), 'Has salido de la sala');
    }
  };

  const mins = state.expires_at ? Math.max(0, Math.round((state.expires_at - state.server_now) / 60000)) : null;

  return (
    <div className="footer-links" data-testid="room-footer">
      {state.is_host && state.phase === 'play' && host && (
        <div className="footer-row">
          <button className="btn btn-outline btn-small" onClick={toLobby} data-testid="to-lobby">
            🏠 Volver a la sala
          </button>
          <button className="btn btn-outline btn-small" onClick={finish}>
            🏁 Terminar ya
          </button>
        </div>
      )}
      {state.is_host ? (
        <button className="btn btn-danger-soft btn-small" onClick={dissolve} data-testid="dissolve">
          🗑️ Disolver sala
        </button>
      ) : (
        <button className="btn btn-danger-soft btn-small" onClick={quit} data-testid="leave-room">
          🚪 Salir de la sala
        </button>
      )}
      <ExitLink />
      {state.phase === 'lobby' && mins !== null && (
        <p className="muted small center" data-testid="expires">
          La sala se borra sola tras 30 minutos sin actividad.
        </p>
      )}
    </div>
  );
}
