import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import i18n from '@/i18n';
import { api } from '@/lib/api';
import type { Language } from '@/lib/types';
import { normalizeCode } from '../supabase/functions/_shared/engine';
import { errorMessage } from '@/lib/errors';
import { Banner, Button, Screen } from '@/components/ui';
import { colors, font, radius, spacing } from '@/theme';

const ROUND_CHOICES = [5, 10, 15, 20];

export default function Home() {
  const { t } = useTranslation();
  const router = useRouter();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [language, setLanguage] = useState<Language>('en');
  const [rounds, setRounds] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const trimmed = name.trim();

  const create = () => {
    if (!trimmed) return setError(t('home.name_required'));
    return run(async () => {
      const { roomId } = await api.createRoom(trimmed, language, rounds);
      router.replace(`/room/${roomId}/lobby`);
    });
  };

  const join = () => {
    if (!trimmed) return setError(t('home.name_required'));
    const normalized = normalizeCode(code);
    if (!normalized) return setError(t('home.code_required'));
    return run(async () => {
      const { roomId } = await api.joinRoom(normalized, trimmed);
      router.replace(`/room/${roomId}/lobby`);
    });
  };

  // Room language (Create only) and UI language are independent: the room language picks the
  // card deck for everyone, the UI toggle only switches this device's interface language.
  const uiLang: Language = i18n.language === 'el' ? 'el' : 'en';

  return (
    <Screen>
      <View style={styles.hero}>
        <Text style={styles.title} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.6}>
          {t('home.title')}
        </Text>
        <Text style={styles.tagline}>{t('home.tagline')}</Text>
        <View style={styles.chips}>
          {(['en', 'el'] as Language[]).map((l) => (
            <Chip
              key={l}
              testID={`ui-lang-${l}`}
              label={l.toUpperCase()}
              active={uiLang === l}
              onPress={() => i18n.changeLanguage(l)}
            />
          ))}
        </View>
      </View>

      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder={t('home.name_placeholder')}
        placeholderTextColor={colors.muted}
        maxLength={30}
        autoCorrect={false}
        returnKeyType="done"
      />

      {error ? <Banner text={error} testID="error-banner" /> : null}

      <Text style={styles.label}>{t('home.language')}</Text>
      <View style={styles.chips}>
        {(['en', 'el'] as Language[]).map((l) => (
          <Chip
            key={l}
            testID={`lang-${l}`}
            label={t(`home.language_${l}`)}
            active={language === l}
            onPress={() => setLanguage(l)}
          />
        ))}
      </View>

      <Text style={styles.label}>{t('home.rounds')}</Text>
      <View style={styles.chips}>
        {ROUND_CHOICES.map((n) => (
          <Chip
            key={n}
            testID={`rounds-${n}`}
            label={String(n)}
            active={rounds === n}
            onPress={() => setRounds(n)}
          />
        ))}
      </View>

      <Button testID="create-button" label={t('home.create')} onPress={create} disabled={busy} />

      <Text style={styles.or}>{t('home.or')}</Text>

      <TextInput
        style={[styles.input, styles.code]}
        value={code}
        onChangeText={setCode}
        placeholder={t('home.code_placeholder')}
        placeholderTextColor={colors.muted}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={12}
      />
      <Button
        testID="join-button"
        label={t('home.join')}
        variant="ghost"
        onPress={join}
        disabled={busy}
      />
    </Screen>
  );
}

function Chip({
  label,
  active,
  onPress,
  testID,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && { color: colors.accentText }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.sm },
  title: { color: colors.accent, fontSize: font.display, fontWeight: '900', textAlign: 'center' },
  tagline: { color: colors.muted, fontSize: font.body + 1 },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    minHeight: 56,
    fontSize: 20,
    borderWidth: 2,
    borderColor: colors.border,
  },
  code: { textAlign: 'center', letterSpacing: 4, fontWeight: '800' },
  label: { color: colors.muted, fontSize: font.small, fontWeight: '800', textTransform: 'uppercase' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: 44,
    minWidth: 56,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 18, fontWeight: '800' },
  or: { color: colors.muted, textAlign: 'center', fontSize: font.body },
});
