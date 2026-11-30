import { ensureSession, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase';
import type { GameErrorCode, Language } from '@/lib/types';

export class GameError extends Error {
  code: GameErrorCode;
  constructor(code: GameErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'GameError';
    this.code = code;
  }
}

const SERVER_CODES: GameErrorCode[] = [
  'unknown_code',
  'game_in_progress',
  'not_in_hand',
  'already_submitted',
  'not_boss',
  'not_host',
  'not_enough_players',
];

async function call<T = unknown>(action: string, args: Record<string, unknown> = {}): Promise<T> {
  let response: Response;
  try {
    const token = await ensureSession();
    response = await fetch(`${SUPABASE_URL}/functions/v1/game`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ action, ...args }),
    });
  } catch {
    throw new GameError('network_error');
  }

  let body: any = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const code = body?.error;
    throw new GameError(SERVER_CODES.includes(code) ? code : 'unknown_error');
  }
  return body as T;
}

export const normalizeCode = (code: string) => code.replace(/\s+/g, '').toUpperCase();

export const api = {
  createRoom: (name: string, language: Language, maxRounds?: number) =>
    call<{ code: string; roomId: string }>('createRoom', { name, language, maxRounds }),
  joinRoom: (code: string, name: string) =>
    call<{ roomId: string }>('joinRoom', { code: normalizeCode(code), name }),
  startGame: (roomId: string) => call('startGame', { roomId }),
  submitCard: (roomId: string, cardId: string) => call('submitCard', { roomId, cardId }),
  pickWinner: (roomId: string, submissionId: string) =>
    call('pickWinner', { roomId, submissionId }),
  nextRound: (roomId: string) => call('nextRound', { roomId }),
  endGame: (roomId: string) => call('endGame', { roomId }),
  leaveRoom: (roomId: string) => call('leaveRoom', { roomId }),
  heartbeat: (roomId: string) => call('heartbeat', { roomId }),
};
