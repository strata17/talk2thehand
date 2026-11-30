import { canPlay } from '../../supabase/functions/_shared/engine';

/**
 * Minimum number of players to start a game. Display-only mirror of the
 * engine's `canPlay` rule (which stays the source of truth); text.test.ts
 * keeps the two in sync.
 */
export const MIN_PLAYERS = 3;

export { canPlay };
