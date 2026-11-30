import { Alert } from 'react-native';
import { t } from '@/i18n';

/** Error codes that have an `errors.<code>` translation. Anything else falls back to generic. */
const KNOWN = [
  'unknown_code',
  'game_in_progress',
  'not_in_hand',
  'already_submitted',
  'not_boss',
  'not_host',
  'not_enough_players',
  'network_error',
  'auth_error',
  'unauthorized',
  'bad_request',
  'not_in_room',
  'wrong_phase',
  'room_full',
  'deck_too_small',
];

/** Readable, translated message for any thrown value (GameError or otherwise). */
export function errorMessage(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === 'string' && KNOWN.includes(code) ? t(`errors.${code}`) : t('errors.generic');
}

/** Native confirm before ending the game for everyone. */
export function confirmEndGame(onConfirm: () => void) {
  Alert.alert(t('round.end_confirm_title'), t('round.end_confirm_message'), [
    { text: t('round.cancel'), style: 'cancel' },
    { text: t('round.end_game'), style: 'destructive', onPress: onConfirm },
  ]);
}
