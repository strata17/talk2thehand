import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useRoom } from '@/lib/useRoom';
import { useLeave, useRoomNav } from '@/lib/useRoomNav';
import { confirmEndGame, errorMessage } from '@/lib/errors';
import { roomGate } from '@/components/RoomGate';
import { MIN_PLAYERS, canPlay } from '@/lib/rules';
import { PlayerRow } from '@/components/Card';
import { Banner, Button, Heading, Muted, Screen } from '@/components/ui';
import { colors, font, spacing } from '@/theme';

export default function Lobby() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { room, players, me, loading, error: roomError } = useRoom(id);
  const { leave, leaving } = useLeave(id);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useRoomNav(id, room, 'lobby');

  const gate = roomGate({ room, me, loading, error: roomError, loadingLabel: t('round.loading'), leaving });
  if (gate || !room) return gate;

  const isHost = !!me && me.id === room.host_id;
  const enough = canPlay(players.length);

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const start = () => {
    void run(() => api.startGame(room.id));
  };

  return (
    <Screen>
      <Heading>{t('lobby.title')}</Heading>
      <View style={styles.codeBox}>
        <Muted>{t('lobby.room_code')}</Muted>
        <Text
          testID="room-code"
          style={styles.code}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          accessibilityLabel={room.code.split('').join(' ')}
        >
          {room.code}
        </Text>
      </View>

      <Text style={styles.sub}>{t('lobby.players')} ({players.length})</Text>
      {players.map((p) => (
        <PlayerRow
          key={p.id}
          testID={`player-${p.id}`}
          name={p.name}
          badge={p.id === room.host_id ? t('lobby.host') : undefined}
          highlighted={p.id === me?.id}
        />
      ))}

      {error ? <Banner text={error} /> : null}

      {isHost ? (
        <>
          {!enough ? <Muted>{t('lobby.min_players', { count: MIN_PLAYERS })}</Muted> : null}
          <Button testID="start-button" label={t('lobby.start')} onPress={start} disabled={!enough || busy} />
          <Button
            testID="end-game-button"
            variant="ghost"
            label={t('lobby.end_game')}
            onPress={() => confirmEndGame(() => run(() => api.endGame(room.id)))}
            disabled={busy}
          />
        </>
      ) : (
        <Muted>{t('lobby.waiting_host')}</Muted>
      )}
      <Button testID="leave-button" variant="ghost" label={t('lobby.leave')} onPress={leave} disabled={leaving} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  codeBox: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.lg },
  code: { color: colors.accent, fontSize: font.code, fontWeight: '900', letterSpacing: 10 },
  sub: { color: colors.muted, fontSize: font.small, fontWeight: '800', textTransform: 'uppercase' },
});
