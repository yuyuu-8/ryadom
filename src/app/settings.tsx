import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppState } from '@/state/app-state';
import { Button, Card, T } from '@/ui/kit';
import { Screen } from '@/ui/screen';

export default function Settings() {
  const { t } = useT();
  const { snapshot, run } = useAppState();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function leave() {
    setBusy(true);
    const code = await run((backend) => backend.leaveCouple());
    setBusy(false);
    if (code) return setError(t.errors[code]);
    // Go back rather than open a second copy of the main screen on top.
    back();
  }

  return (
    <Screen>
      <View style={{ gap: Spacing.lg }}>
        <T tone="title">{t.settings}</T>

        {snapshot?.couple ? (
          // Two steps on purpose: leaving cuts both people off at once.
          <Card>
            {confirming ? (
              <>
                <T tone="heading">{t.leaveConfirmTitle}</T>
                <T tone="secondary">{t.leaveConfirmText}</T>
                {error ? <T tone="error">{error}</T> : null}
                <Button testID="leave-confirm" kind="danger" label={t.leaveConfirm} onPress={leave} busy={busy} />
                <Button kind="secondary" label={t.cancel} onPress={() => setConfirming(false)} />
              </>
            ) : (
              <Button testID="leave" kind="danger" label={t.leave} onPress={() => setConfirming(true)} />
            )}
          </Card>
        ) : null}

        <Button testID="settings-back" kind="secondary" label="←" onPress={back} />
      </View>
    </Screen>
  );
}
