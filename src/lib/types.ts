export type Language = 'en' | 'el';

export type GameErrorCode =
  | 'unknown_code'
  | 'game_in_progress'
  | 'not_in_hand'
  | 'already_submitted'
  | 'not_boss'
  | 'not_host'
  | 'not_enough_players'
  | 'network_error'
  | 'auth_error'
  | 'unknown_error';

export type RoomStatus = 'lobby' | 'playing' | 'ended';
export type RoomPhase = 'submitting' | 'judging' | 'reveal' | null;

export interface Room {
  id: string;
  code: string;
  language: Language;
  host_id: string;
  status: RoomStatus;
  phase: RoomPhase;
  round_no: number;
  max_rounds: number;
  boss_id: string | null;
  question_id: string | null;
  paused: boolean;
  submitted_count: number;
  round_winner_id: string | null;
  last_activity: string;
  created_at: string;
}

export interface Player {
  id: string;
  room_id: string;
  name: string;
  score: number;
  seat: number;
  last_seen: string;
  joined_at: string;
}

export interface HandCard {
  cardId: string;
  text: string;
}

export interface Submission {
  id: string;
  room_id: string;
  card_text: string;
  shuffle_order: number;
  /** null until phase 'reveal' */
  player_id: string | null;
}

export type RoomError = 'load_failed' | 'not_found' | null;
