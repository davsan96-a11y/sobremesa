import { api } from '../lib/api';
import { HostBar, HostButton, Logo } from '../components/ui';
import { GameFooter } from '../components/GameFooter';
import { gameDef } from '../games';
import type { PhaseProps } from './Game';

export function Final({ state, session, run, leave }: PhaseProps) {
  const def = gameDef(state.settings.game);
  const scores = state.scores;
  const podium = scores.slice(0, 3);
  const order = [podium[1], podium[0], podium[2]];
  const places = ['p2', 'p1', 'p3'];
  const me = scores.find((s) => s.player_id === state.me_id);
  const night = [...scores].sort((a, b) => a.night_rank - b.night_rank);
  const showNight = scores.some((s) => s.total !== s.points);

  return (
    <div className={`page ${state.is_host ? 'has-hostbar' : ''}`}>
      <Logo small />
      <h1 className="title center">¡Fin de {def.name}!</h1>
      <div className="podium" data-testid="final-podium">
        {order.map((s, i) =>
          s ? (
            <div key={s.player_id} className={`podium-col ${places[i]} ${s.player_id === state.me_id ? 'is-me' : ''}`}>
              <span className="podium-emoji">{s.emoji}</span>
              <b className="podium-name">{s.name}</b>
              <span className="small muted">{s.points} pts</span>
              <div className="podium-block">{s.rank}</div>
            </div>
          ) : (
            <div key={i} className="podium-col" />
          ),
        )}
      </div>
      {me && (
        <p className="center text" data-testid="my-final">
          Tú: <b className="accent">{me.rank}º</b> con <b className="accent">{me.points}</b> puntos
        </p>
      )}
      <div className="card rank-list" data-testid="standings">
        <span className="label">Clasificación de {def.name}</span>
        {scores.map((s) => (
          <div key={s.player_id} className={`rank-row std-row ${s.player_id === state.me_id ? 'is-me' : ''}`}>
            <span className="rank-pos">{s.rank}º</span>
            <span className="rank-emoji">{s.emoji}</span>
            <span className="rank-name">{s.name}</span>
            <span className="rank-pts">{s.points}</span>
          </div>
        ))}
      </div>
      {showNight && (
        <div className="card rank-list" data-testid="night">
          <span className="label">🌙 Ranking de la noche</span>
          {night.map((s) => (
            <div key={s.player_id} className={`rank-row std-row ${s.player_id === state.me_id ? 'is-me' : ''}`}>
              <span className="rank-pos">{s.night_rank}º</span>
              <span className="rank-emoji">{s.emoji}</span>
              <span className="rank-name">{s.name}</span>
              <span className="rank-pts">{s.total}</span>
            </div>
          ))}
        </div>
      )}
      <GameFooter state={state} session={session} run={run} leave={leave} />
      {state.is_host ? (
        <HostBar pin={state.host_pin}>
          <HostButton onClick={() => run(() => api.hostUpdate(session, state.round, state.stage, { phase: 'lobby' }))}>
            🏠 Volver a la sala · otro juego
          </HostButton>
        </HostBar>
      ) : (
        <p className="center muted">El anfitrión elegirá el siguiente juego.</p>
      )}
    </div>
  );
}
