import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { Player, Room, RoomError } from '@/lib/types';
import { Banner, Button, Muted, Screen } from '@/components/ui';

function ErrorScreen({ messageKey }: { messageKey: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Screen>
      <Banner testID="room-error" text={t(messageKey)} />
      <Button testID="home-button" label={t('results.back_home')} onPress={() => router.replace('/')} />
    </Screen>
  );
}

/**
 * Returns a screen to render instead of the room UI while the room is
 * loading, missing, failed to load, or the user is not a member; null when
 * the room is ready.
 */
export function roomGate(s: {
  room: Room | null;
  me: Player | null;
  loading: boolean;
  error: RoomError;
  loadingLabel: string;
  /** True while the user is leaving: the not-a-member state is expected, not an error. */
  leaving?: boolean;
}) {
  if (!s.room) {
    if (s.error === 'not_found') return <ErrorScreen messageKey="errors.room_not_found" />;
    if (s.error === 'load_failed') return <ErrorScreen messageKey="errors.load_failed" />;
    return (
      <Screen>
        <Muted>{s.loadingLabel}</Muted>
      </Screen>
    );
  }
  if (!s.loading && !s.me && !s.leaving) return <ErrorScreen messageKey="errors.not_member" />;
  return null;
}
