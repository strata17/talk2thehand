import { ensureSession, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase';
import type { GameErrorCode, Language } from '@/lib/types';
import { normalizeCode } from '../../supabase/functions/_shared/engine';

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

async function call<T = unknown>(
  action: string,
  args: Record<string, unknown> = {},
  opts: { expectData?: boolean } = {},
): Promise<T> {
  let token: string;
  try {
    token = await ensureSession();
  } catch {
    throw new GameError('auth_error');
  }

  let response: Response;
  try {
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
  let parsed = true;
  try {
    body = await response.json();
  } catch {
    body = null;
    parsed = false;
  }

  if (!response.ok) {
    const code = body?.error;
    throw new GameError(SERVER_CODES.includes(code) ? code : 'unknown_error');
  }
  // A 2xx with a non-JSON body is never a valid answer for an action that returns data.
  if (opts.expectData && (!parsed || body === null || typeof body !== 'object')) {
    throw new GameError('unknown_error', 'invalid response body');
  }
  return body as T;
}


export const api = {
  createRoom: (name: string, language: Language, maxRounds?: number) =>
    call<{ code: string; roomId: string }>('createRoom', { name, language, maxRounds }, { expectData: true }),
  joinRoom: (code: string, name: string) =>
    call<{ roomId: string }>('joinRoom', { code: normalizeCode(code), name }, { expectData: true }),
  startGame: (roomId: string) => call('startGame', { roomId }),
  submitCard: (roomId: string, cardId: string) => call('submitCard', { roomId, cardId }),
  pickWinner: (roomId: string, submissionId: string) =>
    call('pickWinner', { roomId, submissionId }),
  nextRound: (roomId: string) => call('nextRound', { roomId }, { expectData: true }),
  endGame: (roomId: string) => call('endGame', { roomId }, { expectData: true }),
  leaveRoom: (roomId: string) => call('leaveRoom', { roomId }),
  heartbeat: (roomId: string) => call('heartbeat', { roomId }),
};
