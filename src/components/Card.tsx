import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, spacing } from '@/theme';

/**
 * Flexible-height card: grows with its text between MIN and MAX height; text
 * shrinks (adjustsFontSizeToFit) and is clamped (numberOfLines) instead of
 * overflowing or being clipped by a fixed height.
 */
export const CARD_MIN_HEIGHT = 84;
export const CARD_MAX_HEIGHT = 240;

export interface CardProps {
  text: string;
  variant?: 'question' | 'answer';
  selected?: boolean;
  highlighted?: boolean;
  disabled?: boolean;
  /** Small caption above the text, e.g. the submitter's name on reveal. */
  caption?: string;
  onPress?: () => void;
  testID?: string;
}

export function Card({
  text,
  variant = 'answer',
  selected,
  highlighted,
  disabled,
  caption,
  onPress,
  testID,
}: CardProps) {
  const isQuestion = variant === 'question';
  const body = (
    <View
      style={[
        styles.card,
        isQuestion ? styles.question : styles.answer,
        selected && styles.selected,
        highlighted && styles.highlighted,
      ]}
    >
      {caption ? (
        <Text
          testID={testID ? `${testID}-caption` : undefined}
          style={[styles.caption, isQuestion && { color: colors.questionText }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {caption}
        </Text>
      ) : null}
      <Text
        testID={testID ? `${testID}-text` : undefined}
        style={[styles.text, isQuestion ? styles.questionText : styles.answerText]}
        numberOfLines={isQuestion ? 8 : 6}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
      >
        {text}
      </Text>
    </View>
  );
  if (!onPress) return <View testID={testID}>{body}</View>;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && { opacity: 0.85 }]}
    >
      {body}
    </Pressable>
  );
}

export function PlayerRow({
  name,
  badge,
  badgeTestID,
  score,
  highlighted,
  testID,
}: {
  name: string;
  badge?: string;
  badgeTestID?: string;
  score?: number;
  highlighted?: boolean;
  testID?: string;
}) {
  return (
    <View testID={testID} style={[styles.row, highlighted && styles.rowHighlighted]}>
      <Text
        testID={testID ? `${testID}-name` : undefined}
        style={styles.rowName}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
      >
        {name}
      </Text>
      {badge ? (
        <Text testID={badgeTestID} style={styles.rowBadge}>
          {badge}
        </Text>
      ) : null}
      {score !== undefined ? <Text style={styles.rowScore}>{score}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: CARD_MIN_HEIGHT,
    maxHeight: CARD_MAX_HEIGHT,
    borderRadius: radius.lg,
    padding: spacing.lg,
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  question: { backgroundColor: colors.question },
  answer: { backgroundColor: colors.card },
  selected: { borderColor: colors.accent },
  highlighted: { borderColor: colors.success, borderWidth: 4 },
  caption: {
    fontSize: font.small,
    fontWeight: '800',
    color: colors.question,
    marginBottom: spacing.xs,
  },
  text: { fontSize: font.title - 6, fontWeight: '700' },
  questionText: { color: colors.questionText, fontSize: font.title },
  answerText: { color: colors.cardText },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 52,
    borderWidth: 2,
    borderColor: 'transparent',
    gap: spacing.sm,
  },
  rowHighlighted: { borderColor: colors.accent, backgroundColor: colors.surfaceAlt },
  rowName: { flex: 1, flexShrink: 1, color: colors.text, fontSize: 22, fontWeight: '700' },
  rowBadge: { color: colors.accent, fontSize: font.small, fontWeight: '800' },
  rowScore: { color: colors.text, fontSize: 24, fontWeight: '900', minWidth: 32, textAlign: 'right' },
});
