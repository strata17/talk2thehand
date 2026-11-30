import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, font, radius, spacing } from '@/theme';

export function Screen({ children }: { children: ReactNode }) {
  return (
    <SafeAreaView style={styles.screen}>
      {/* iOS: shrink the scroll area above the keyboard so inputs/buttons stay reachable (iPhone SE). */}
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Button({
  label,
  onPress,
  disabled,
  variant = 'primary',
  testID,
}: {
  label: string;
  onPress: () => unknown;
  disabled?: boolean;
  variant?: 'primary' | 'ghost';
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      // Fire and forget: never hand a handler's promise back to the Pressable.
      onPress={() => {
        void onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        variant === 'ghost' && styles.ghost,
        disabled && styles.disabled,
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text
        style={[styles.buttonText, variant === 'ghost' && { color: colors.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const BANNER_BG = { error: colors.danger, info: colors.accent, good: colors.success } as const;

export function Banner({
  text,
  tone = 'error',
  testID,
}: {
  text: string;
  /** error: red (default); info: neutral notice; good: success. */
  tone?: 'error' | 'info' | 'good';
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={[styles.banner, { backgroundColor: BANNER_BG[tone] }]}
    >
      <Text style={styles.bannerText}>{text}</Text>
    </View>
  );
}

export function Heading({ children }: { children: string }) {
  return (
    <Text style={styles.heading} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}>
      {children}
    </Text>
  );
}

export function Muted({ children, testID }: { children: string; testID?: string }) {
  return (
    <Text testID={testID} style={styles.muted}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  button: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    minHeight: 56,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: { backgroundColor: 'transparent', borderWidth: 2, borderColor: colors.border },
  disabled: { backgroundColor: colors.disabled, opacity: 0.7 },
  buttonText: { color: colors.accentText, fontSize: 20, fontWeight: '900' },
  banner: { borderRadius: radius.md, padding: spacing.md },
  bannerText: { color: colors.accentText, fontSize: font.body, fontWeight: '800', textAlign: 'center' },
  heading: { color: colors.text, fontSize: font.title, fontWeight: '900' },
  muted: { color: colors.muted, fontSize: font.body },
});
