import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { ANIMALS, MOODS, STATUS_MAX, freshMood, type Animal, type Mood } from '@/lib/personal';
import { useAppState } from '@/state/app-state';
import { Button, Card, Field, T, useTheme } from '@/ui/kit';
import { Screen } from '@/ui/screen';

function Tile({ emoji, label, on, onPress, testID }: { emoji: string; label?: string; on: boolean; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={label ?? emoji}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        minWidth: label ? 96 : 52,
        flexGrow: label ? 1 : 0,
        height: label ? 64 : 52,
        borderRadius: 14,
        borderWidth: 2,
        borderColor: on ? theme.accent : 'transparent',
        backgroundColor: theme.surfaceMuted,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 6,
      }}>
      <Text style={{ fontSize: label ? 22 : 28 }}>{emoji}</Text>
      {label ? (
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 12, color: theme.textSecondary }}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** My animal and my mood: what the partner sees next to my name. */
export default function Me() {
  const { t } = useT();
  const { snapshot, run } = useAppState();
  const me = snapshot?.me;
  const current = freshMood(me?.mood);

  const [mood, setMood] = useState<string | null>(current?.mood ?? null);
  const [status, setStatus] = useState(current?.status ?? '');
  const [busy, setBusy] = useState<'save' | 'clear' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function pickAnimal(animal: string | null) {
    const code = await run((backend) => backend.setAnimal(animal));
    setError(code ? t.errors[code] : null);
  }

  async function saveMood(clear: boolean) {
    setBusy(clear ? 'clear' : 'save');
    const code = await run((backend) => (clear ? backend.setMood(null, null) : backend.setMood(mood, status.trim() || null)));
    setBusy(null);
    if (code) return setError(t.errors[code]);
    setError(null);
    if (clear) {
      setMood(null);
      setStatus('');
    } else {
      back();
    }
  }

  return (
    <Screen>
      <View style={{ gap: Spacing.lg }}>
        <T tone="title">{t.aboutMe}</T>

        <Card>
          <T tone="heading">{t.myMood}</T>
          <T tone="secondary">{t.myMoodHint}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
            {(Object.keys(MOODS) as Mood[]).map((key) => (
              <Tile
                key={key}
                testID={`mood-${key}`}
                emoji={MOODS[key]}
                label={t.moods[key]}
                on={mood === key}
                onPress={() => setMood(mood === key ? null : key)}
              />
            ))}
          </View>
          <Field testID="status-input" value={status} onChangeText={setStatus} placeholder={t.statusPlaceholder} maxLength={STATUS_MAX} />
          {error ? <T tone="error">{error}</T> : null}
          <Button
            testID="mood-save"
            label={t.moodSave}
            onPress={() => void saveMood(false)}
            disabled={!mood && !status.trim()}
            busy={busy === 'save'}
          />
          {current ? (
            <Button testID="mood-clear" kind="ghost" label={t.moodClear} onPress={() => void saveMood(true)} busy={busy === 'clear'} />
          ) : null}
        </Card>

        <Card>
          <T tone="heading">{t.myAnimal}</T>
          <T tone="secondary">{t.myAnimalHint}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
            {(Object.keys(ANIMALS) as Animal[]).map((key) => (
              <Tile key={key} testID={`animal-${key}`} emoji={ANIMALS[key]} on={me?.animal === key} onPress={() => void pickAnimal(key)} />
            ))}
          </View>
          {me?.animal ? <Button testID="animal-none" kind="ghost" label={t.noAnimal} onPress={() => void pickAnimal(null)} /> : null}
        </Card>

        <Button testID="me-back" kind="secondary" label="←" onPress={back} />
      </View>
    </Screen>
  );
}
