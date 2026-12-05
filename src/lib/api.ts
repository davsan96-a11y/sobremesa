import { createClient } from '@supabase/supabase-js';
import type { GameState, Ops, Session, Settings } from './types';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

(window as unknown as { __sbm: unknown }).__sbm = { url, key };

export const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: { params: { eventsPerSecond: 10 } },
});

export class ApiError extends Error {
  kind: 'auth' | 'no_room' | 'network' | 'game';
  constructor(message: string, kind: ApiError['kind']) {
    super(message);
    this.kind = kind;
  }
}

function timeout(ms: number): AbortSignal {
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

const NET_MSG = 'Sin conexión. Vuelve a intentarlo en un momento.';
const NO_RETRY = new Set(['sbm_create_room', 'sbm_join_room']);

async function rpc<T>(fn: string, args: Record<string, unknown>, ms = 12000): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await rpcOnce<T>(fn, args, ms);
    } catch (e) {
      if (!(e instanceof ApiError) || e.kind !== 'network' || attempt >= 1 || NO_RETRY.has(fn)) throw e;
      await new Promise((r) => setTimeout(r, 800));
    }
  }
}

async function rpcOnce<T>(fn: string, args: Record<string, unknown>, ms: number): Promise<T> {
  let res;
  try {
    res = await supabase.rpc(fn, args).abortSignal(timeout(ms));
  } catch {
    throw new ApiError(NET_MSG, 'network');
  }
  const { data, error } = res;
  if (error) {
    const hint = (error as { hint?: string }).hint;
    if (hint === 'sbm_auth') throw new ApiError(error.message, 'auth');
    if (hint === 'sbm_no_room') throw new ApiError(error.message, 'no_room');
    if (!error.code || /fetch|network|Failed|abort/i.test(error.message)) throw new ApiError(NET_MSG, 'network');
    throw new ApiError(error.message, 'game');
  }
  return data as T;
}

async function pinRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const data = await rpc<T & { error?: string }>(fn, args);
  if (data && typeof data === 'object' && 'error' in data && data.error) throw new ApiError(data.error, 'game');
  return data;
}

const who = (s: Session) => ({ p_code: s.roomCode, p_player_id: s.playerId, p_secret: s.secret });
type Ids = { code: string; player_id: string; secret: string };

export const api = {
  createRoom: (name: string, emoji: string) =>
    rpc<Ids & { host_pin: string }>('sbm_create_room', { p_name: name, p_emoji: emoji }),
  joinRoom: (code: string, name: string, emoji: string) =>
    rpc<Ids>('sbm_join_room', { p_code: code, p_name: name, p_emoji: emoji }),
  recoverHost: (code: string, pin: string) => pinRpc<Ids>('sbm_recover_host', { p_code: code, p_pin: pin }),
  recoverPlayer: (code: string, pin: string, name: string) =>
    pinRpc<Ids>('sbm_recover_player', { p_code: code, p_pin: pin, p_name: name }),
  reclaimHost: (s: Session, pin: string) =>
    pinRpc('sbm_reclaim_host', { p_code: s.roomCode, p_pin: pin, p_player_id: s.playerId, p_secret: s.secret }),
  getState: (s: Session) => rpc<GameState>('sbm_get_state', who(s), 8000),
  now: () => rpc<number>('sbm_now', {}, 4000),
  updateSettings: (s: Session, settings: Partial<Settings>) =>
    rpc('sbm_update_settings', { ...who(s), p_settings: settings }),
  /** Paso de juego: solo se aplica si la sala sigue en esa ronda y etapa */
  hostUpdate: (s: Session, round: number, stage: string, ops: Ops) =>
    rpc<{ ok: boolean; stale?: boolean }>('sbm_host_update', { ...who(s), p_round: round, p_stage: stage, p_ops: ops }),
  submit: (s: Session, round: number, stage: string, kind: string, value: unknown) =>
    rpc('sbm_submit', { ...who(s), p_round: round, p_stage: stage, p_kind: kind, p_value: value }),
  kick: (s: Session, target: string) => rpc('sbm_kick_player', { ...who(s), p_target: target }),
  resetPoints: (s: Session) => rpc('sbm_reset_points', who(s)),
  /** Anfitrión: borra la sala para todos */
  closeRoom: (s: Session) => rpc('sbm_close_room', who(s)),
  /** Jugador: se va de la sala */
  leaveRoom: (s: Session) => rpc('sbm_leave_room', who(s)),
};

export async function fetchSignalVersion(code: string): Promise<number | null> {
  const { data, error } = await supabase
    .from('sbm_room_signal')
    .select('version')
    .eq('code', code)
    .retry(false)
    .abortSignal(timeout(4000))
    .maybeSingle();
  if (error) throw new ApiError(NET_MSG, 'network');
  return data ? Number(data.version) : null;
}
