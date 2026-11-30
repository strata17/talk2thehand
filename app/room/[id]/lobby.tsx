import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useRoom } from '@/lib/useRoom';
import { useLeave, useRoomNav } from '@/lib/useRoomNav';
import { canPlay } from '../../../supabase/functions/_shared/engine';
import { PlayerRow } from '@/components/Card';
import { Banner, Button, Heading, Muted, Screen } from '@/components/ui';
import { colors, font, spacing } from '@/theme';

export default function Lobby() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { room, players, me } = useRoom(id);
  const leave = useLeave(id);
  const [error, setError] = useState<string | null>(null);
  useRoomNav(id, room, 'lobby');

  if (!room) return <Screen><Muted>{t('round.loading')}</Muted></Screen>;

  const isHost = !!me && me.id === room.host_id;
  const enough = canPlay(players.length);

  const start = async () => {
    setError(null);
    try {
      await api.startGame(room.id);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      setError(t(code && code !== 'unknown_error' ? `errors.${code}` : 'errors.generic'));
    }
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
          {!enough ? <Muted>{t('lobby.min_players')}</Muted> : null}
          <Button testID="start-button" label={t('lobby.start')} onPress={start} disabled={!enough} />
          <Button
            testID="end-game-button"
            variant="ghost"
            label={t('lobby.end_game')}
            onPress={() => api.endGame(room.id).catch(() => {})}
          />
        </>
      ) : (
        <Muted>{t('lobby.waiting_host')}</Muted>
      )}
      <Button testID="leave-button" variant="ghost" label={t('lobby.leave')} onPress={leave} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  codeBox: { alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.lg },
  code: { color: colors.accent, fontSize: font.code, fontWeight: '900', letterSpacing: 10 },
  sub: { color: colors.muted, fontSize: font.small, fontWeight: '800', textTransform: 'uppercase' },
});
