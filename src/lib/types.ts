export type Phase = 'lobby' | 'play' | 'final';
export type GameId =
  | 'sintonia' | 'bomba' | 'pareja' | 'orden' | 'dibujo' | 'mentira' | 'quien' | 'impostor'
  | 'mayoria' | 'trampa' | 'probable' | 'subasta' | 'cadena' | 'rapido';

export interface Settings {
  game: GameId;
  rounds: number;
  /** La bomba: vidas de cada jugador */
  lives: number;
  /** La bomba: explota entre bomb_min y bomb_max segundos */
  bomb_min: number;
  bomb_max: number;
  /** Dibujo: segundos para dibujar en cada ronda */
  draw_s: number;
  /** Palabra encadenada: segundos por turno */
  chain_s: number;
  /** El impostor: tipo de partida */
  imp_mode: 'clasico' | 'categoria' | 'pista' | 'pista_cat' | 'infiltrado' | 'bulo';
  sound: boolean;
  theme: 'neutral' | 'xmas';
}

export interface Player {
  id: string;
  name: string;
  emoji: string;
  is_host: boolean;
}

export interface Entry<T = any> {
  player_id: string;
  kind: string;
  value: T;
  at: number;
}

export interface Score {
  player_id: string;
  name: string;
  emoji: string;
  /** Puntos en el juego actual */
  points: number;
  /** Puntos de toda la noche (todos los juegos) */
  total: number;
  rank: number;
  night_rank: number;
}

export interface GameState {
  phase: Phase;
  version: number;
  code: string;
  server_now: number;
  /** La sala se borra en este instante si nadie hace nada (30 min sin actividad) */
  expires_at?: number;
  is_host: boolean;
  me_id: string;
  settings: Settings;
  round: number;
  stage: string;
  pub: any;
  reveal: string[];
  deadline: number | null;
  players: Player[];
  my_priv: any;
  submitted: { player_id: string; kind: string; at: number }[];
  entries: Entry[];
  scores: Score[];
  host_pin?: string;
  /** Solo el anfitrión: lo privado de todos (su móvil lleva el juego) */
  priv_all?: Record<string, any>;
}

/** Cambios que aplica el móvil del anfitrión en un paso de juego */
export interface Ops {
  phase?: Phase;
  round?: number;
  stage?: string;
  pub?: any;
  pub_merge?: any;
  timer?: { min_ms: number; max_ms: number } | null;
  priv?: Record<string, any>;
  points?: { player: string; points: number; reason?: string }[];
}

export interface Session {
  roomCode: string;
  playerId: string;
  secret: string;
}
