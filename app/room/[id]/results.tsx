import { StyleSheet, Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useRoom } from '@/lib/useRoom';
import { useLeave, useRoomNav } from '@/lib/useRoomNav';
import { roomGate } from '@/components/RoomGate';
import { winners } from '../../../supabase/functions/_shared/engine';
import { PlayerRow } from '@/components/Card';
import { Button, Heading, Muted, Screen } from '@/components/ui';
import { colors, font } from '@/theme';

export default function Results() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { room, players, me, loading, error } = useRoom(id);
  const { leave, leaving } = useLeave(id);
  useRoomNav(id, room, 'results');

  const gate = roomGate({ room, me, loading, error, loadingLabel: t('round.loading'), leaving });
  if (gate || !room) return gate;

  const winnerIds = new Set(winners(Object.fromEntries(players.map((p) => [p.id, p.score]))));
  const sorted = [...players].sort((a, b) => b.score - a.score || a.seat - b.seat);

  return (
    <Screen>
      <Heading>{t('results.game_over')}</Heading>
      {winnerIds.size === 0 ? <Muted testID="no-winner">{t('results.no_winner')}</Muted> : null}
      <Text style={styles.sub}>{t('results.scores')}</Text>
      {sorted.map((p) => (
        <PlayerRow
          key={p.id}
          testID={`result-${p.id}`}
          name={p.name}
          score={p.score}
          badge={winnerIds.has(p.id) ? t('results.winner_badge') : undefined}
          badgeTestID={`winner-badge-${p.id}`}
          highlighted={winnerIds.has(p.id)}
        />
      ))}
      <Button testID="home-button" label={t('results.back_home')} onPress={leave} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  sub: { color: colors.muted, fontSize: font.small, fontWeight: '800', textTransform: 'uppercase' },
});
