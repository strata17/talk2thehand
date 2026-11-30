import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useRoom } from '@/lib/useRoom';
import { useQuestion } from '@/lib/useQuestion';
import { useLeave, useRoomNav } from '@/lib/useRoomNav';
import type { HandCard, Player, Room, Submission } from '@/lib/types';
import { Card } from '@/components/Card';
import { Banner, Button, Heading, Muted, Screen } from '@/components/ui';
import { colors, spacing } from '@/theme';

/**
 * Who won the round, at reveal time. Prefers an explicit
 * `winner_submission_id` on the room if the backend publishes one, otherwise
 * the submitter whose score went up since the last non-reveal snapshot.
 */
function useWinnerId(room: Room, players: Player[], submissions: Submission[]): string | null {
  const snapshot = useRef<{ round: number; scores: Record<string, number> }>({ round: -1, scores: {} });
  const reveal = room.phase === 'reveal';
  if (!reveal) {
    snapshot.current = {
      round: room.round_no,
      scores: Object.fromEntries(players.map((p) => [p.id, p.score])),
    };
    return null;
  }
  const explicit = (room as Room & { winner_submission_id?: string | null }).winner_submission_id;
  if (explicit) return submissions.find((s) => s.id === explicit)?.player_id ?? null;
  const before = snapshot.current.scores;
  const submitters = new Set(submissions.map((s) => s.player_id));
  return players.find((p) => submitters.has(p.id) && p.score > (before[p.id] ?? p.score))?.id ?? null;
}

export default function Round() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { room, players, hand, submissions, me } = useRoom(id);
  const question = useQuestion(room?.question_id);
  const leave = useLeave(id);
  useRoomNav(id, room, 'round');

  if (!room) return <Screen><Muted>{t('round.loading')}</Muted></Screen>;
  return (
    <RoundBody
      room={room}
      players={players}
      hand={hand}
      submissions={submissions}
      me={me}
      question={question}
      leave={leave}
    />
  );
}

interface BodyProps {
  room: Room;
  players: Player[];
  hand: HandCard[];
  submissions: Submission[];
  me: Player | null;
  question: string | null;
  leave: () => void;
}

function RoundBody({ room, players, hand, submissions, me, question, leave }: BodyProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string | null>(null);
  const [submittedRound, setSubmittedRound] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelected(null);
    setError(null);
  }, [room.round_no]);

  const winnerId = useWinnerId(room, players, submissions);
  const isBoss = !!me && me.id === room.boss_id;
  const isHost = !!me && me.id === room.host_id;
  const phase = room.phase;
  const reveal = phase === 'reveal';
  const answersVisible = phase === 'judging' || reveal;
  const nonBoss = Math.max(players.length - 1, 0);
  const submitted = submittedRound === room.round_no;
  const ordered = [...submissions].sort((a, b) => a.shuffle_order - b.shuffle_order);
  const nameOf = (pid: string | null) => players.find((x) => x.id === pid)?.name;

  const act = async (fn: () => Promise<unknown>, onOk?: () => void) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      onOk?.();
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code === 'already_submitted') setSubmittedRound(room.round_no);
      else setError(t(code && code !== 'unknown_error' ? `errors.${code}` : 'errors.generic'));
    } finally {
      setBusy(false);
    }
  };

  const submit = () =>
    selected &&
    act(
      () => api.submitCard(room.id, selected),
      () => setSubmittedRound(room.round_no),
    );

  const winnerName = winnerId ? nameOf(winnerId) : undefined;

  return (
    <Screen>
      <Heading>{t('round.title', { n: room.round_no })}</Heading>

      {room.paused ? <Banner testID="paused-banner" text={t('round.waiting_players')} /> : null}
      {error ? <Banner text={error} /> : null}

      <Card variant="question" text={question ?? '...'} testID="question-card" />

      {isBoss ? <Banner tone="good" text={t('round.you_are_boss')} /> : null}

      {reveal && winnerName ? (
        <Banner tone="good" testID="winner-banner" text={t('results.winner', { name: winnerName })} />
      ) : null}

      {phase === 'submitting' && isBoss ? (
        <Muted>{t('round.waiting_count', { done: room.submitted_count, total: nonBoss })}</Muted>
      ) : null}

      {phase === 'submitting' && !isBoss ? (
        submitted ? (
          <Muted>{t('round.submitted')}</Muted>
        ) : (
          <>
            <Muted>{t('round.pick_card')}</Muted>
            <View style={styles.list}>
              {hand.map((c, i) => (
                <Card
                  key={c.cardId}
                  testID={`hand-card-${i}`}
                  text={c.text}
                  selected={selected === c.cardId}
                  onPress={() => setSelected(c.cardId)}
                />
              ))}
            </View>
            <Button
              testID="submit-button"
              label={t('round.submit')}
              onPress={submit}
              disabled={!selected || busy}
            />
          </>
        )
      ) : null}

      {phase === 'judging' && !isBoss ? <Muted>{t('round.boss_picking')}</Muted> : null}
      {phase === 'judging' && isBoss ? <Muted>{t('round.pick_winner')}</Muted> : null}

      {answersVisible ? (
        <View style={styles.list}>
          {ordered.map((s, i) => {
            const isWinner = reveal && winnerId !== null && s.player_id === winnerId;
            return (
              <Card
                key={s.id}
                testID={`answer-${i}`}
                text={s.card_text}
                // Names appear only after the Boss picked (phase 'reveal').
                caption={reveal ? nameOf(s.player_id) : undefined}
                highlighted={isWinner}
                onPress={
                  phase === 'judging' && isBoss ? () => act(() => api.pickWinner(room.id, s.id)) : undefined
                }
              />
            );
          })}
        </View>
      ) : null}

      {reveal && (isBoss || isHost) ? (
        <Button
          testID="next-round-button"
          label={t('results.next_round')}
          onPress={() => act(() => api.nextRound(room.id))}
          disabled={busy}
        />
      ) : null}

      {isHost ? (
        <Button
          testID="end-game-button"
          variant="ghost"
          label={t('round.end_game')}
          onPress={() => act(() => api.endGame(room.id))}
        />
      ) : null}
      <Button testID="leave-button" variant="ghost" label={t('lobby.leave')} onPress={leave} />
      <Text style={styles.footer}>{t('round.round_of', { n: room.round_no, max: room.max_rounds })}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  footer: { color: colors.muted, textAlign: 'center' },
});
