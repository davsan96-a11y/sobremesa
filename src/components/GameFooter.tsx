import { useState } from 'react';
import type { GameState, Ops, Session } from '../lib/types';
import { ExitLink, useUi } from './ui';

/** Pie de las pantallas: "Salir al menú" y, para el anfitrión, terminar o volver a la sala */
export function GameFooter({
  state,
  host,
}: {
  state: GameState;
  session: Session;
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  host?: (ops: Ops) => Promise<boolean>;
}) {
  const { confirm } = useUi();
  const [open, setOpen] = useState(false);

  const ask = async (title: string, body: string, ok: string, ops: Ops) => {
    setOpen(false);
    if (host && (await confirm({ title, body, ok, danger: true }))) host(ops);
  };

  return (
    <div className="footer-links">
      {state.is_host && state.phase === 'play' && host && (
        <button className="link" onClick={() => setOpen(true)}>
          ⚙️ Opciones del anfitrión
        </button>
      )}
      <ExitLink />
      {open && (
        <div className="modal-back" onClick={() => setOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 className="modal-title">Opciones del anfitrión</h3>
            <p className="modal-body">
              PIN de anfitrión: <b>{state.host_pin}</b>
            </p>
            <button
              className="btn btn-primary"
              onClick={() =>
                ask('¿Terminar ya?', 'Se verá la clasificación con los puntos conseguidos hasta ahora.', 'Terminar', {
                  phase: 'final',
                  stage: 'end',
                  timer: null,
                })
              }
            >
              Terminar y ver resultados
            </button>
            <button
              className="btn btn-danger"
              onClick={() =>
                ask(
                  '¿Volver a la sala de espera?',
                  'Se deja este juego a medias (los puntos ya ganados se quedan). Podéis elegir otro juego.',
                  'Volver a la sala',
                  { phase: 'lobby' },
                )
              }
            >
              Volver a la sala de espera
            </button>
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
