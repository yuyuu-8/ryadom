import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { CODE_LENGTH, formatRecoveryCode, normalizeRecoveryCode } from '../../supabase/functions/_shared/recovery-code';
import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppState } from '@/state/app-state';
import { Button, Field, T } from '@/ui/kit';
import { Screen } from '@/ui/screen';

/** Entering an existing account from a new phone, with the recovery code. */
export default function Restore() {
  const { t } = useT();
  const { run } = useAppState();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const complete = normalizeRecoveryCode(typed).length === CODE_LENGTH;

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function enter() {
    setBusy(true);
    const code = await run((backend) => backend.restoreAccount(typed));
    setBusy(false);
    if (code) return setError(t.errors[code]);
    router.replace('/');
  }

  return (
    <Screen>
      <View style={{ gap: Spacing.lg, flex: 1, justifyContent: 'center' }}>
        <View style={{ gap: Spacing.sm }}>
          <T tone="title">{t.restoreTitle}</T>
          <T tone="secondary">{t.restoreText}</T>
        </View>
        <Field
          testID="restore-input"
          value={typed}
          onChangeText={(value) => setTyped(formatRecoveryCode(normalizeRecoveryCode(value).slice(0, CODE_LENGTH)))}
          placeholder={t.restorePlaceholder}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={CODE_LENGTH + 3}
          style={{ fontSize: 18, letterSpacing: 1 }}
        />
        {error ? <T tone="error">{error}</T> : null}
        <Button testID="restore-enter" label={t.restoreEnter} onPress={enter} disabled={!complete} busy={busy} />
        <Button testID="restore-back" kind="secondary" label="←" onPress={back} />
      </View>
    </Screen>
  );
}
