import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppState } from '@/state/app-state';
import { Button, Field, T } from '@/ui/kit';

export function WelcomeScreen() {
  const { t } = useT();
  const { run, isDemo } = useAppState();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = name.trim().length > 0;

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    const code = await run((backend) => backend.saveName(name));
    setBusy(false);
    setError(code ? t.errors[code] : null);
  }

  return (
    <View style={{ gap: Spacing.lg, flex: 1, justifyContent: 'center' }}>
      <View style={{ gap: Spacing.sm }}>
        <T tone="title">{t.welcomeTitle}</T>
        <T tone="secondary">{t.welcomeText}</T>
      </View>
      <View style={{ gap: Spacing.sm }}>
        <T tone="small">{t.nameLabel}</T>
        <Field
          testID="name-input"
          value={name}
          onChangeText={setName}
          placeholder={t.namePlaceholder}
          maxLength={40}
          autoCapitalize="words"
          autoComplete="given-name"
          returnKeyType="done"
          onSubmitEditing={submit}
        />
        {error ? <T tone="error">{error}</T> : null}
      </View>
      <Button testID="name-submit" label={t.continue} onPress={submit} disabled={!valid} busy={busy} />
      {isDemo ? null : <Button testID="open-restore" kind="ghost" label={t.restoreLink} onPress={() => router.push('/restore')} />}
    </View>
  );
}
