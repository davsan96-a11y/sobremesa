import { navigate } from '../lib/router';
import type { Session } from '../lib/types';
import { Logo, useUi } from '../components/ui';
import { GAMES } from '../games';

export function Home({ session, onForget }: { session: Session | null; onForget: () => void }) {
  const { confirm } = useUi();
  const forget = async () => {
    const ok = await confirm({
      title: '¿Olvidar esta partida?',
      body: `Este móvil dejará de entrar automáticamente en la sala ${session?.roomCode}.`,
      ok: 'Olvidar',
      danger: true,
    });
    if (ok) onForget();
  };

  return (
    <div className="page home">
      <div className="home-hero">
        <Logo />
        <p className="home-tag">Juegos para reírse en grupo, cada uno con su móvil</p>
        <div className="home-icons" aria-hidden="true">
          {GAMES.map((g) => (
            <span key={g.id}>{g.icon}</span>
          ))}
        </div>
      </div>
      <div className="stack">
        <button className="btn btn-primary" onClick={() => navigate('unirse')}>
          Unirme a una sala
        </button>
        <button className="btn btn-outline" onClick={() => navigate('crear')}>
          Crear sala
        </button>
        <button className="btn btn-soft" onClick={() => navigate('movil')}>
          📱 Jugar con un solo móvil
        </button>
        {session && (
          <button className="btn btn-soft" onClick={() => navigate(`sala/${session.roomCode}`)}>
            Volver a mi partida · sala {session.roomCode}
          </button>
        )}
        {session && (
          <button className="link muted-link" onClick={forget}>
            Olvidar esta partida
          </button>
        )}
      </div>
      <details className="card howto">
        <summary>Los juegos</summary>
        <ul className="games-list">
          {GAMES.map((g) => (
            <li key={g.id}>
              <b>
                {g.icon} {g.name}
              </b>
              <span className="muted small">{g.howto}</span>
            </li>
          ))}
        </ul>
      </details>
      <p className="muted small center home-foot">Sin registros. Solo tu nombre y el código de la sala.</p>
    </div>
  );
}
