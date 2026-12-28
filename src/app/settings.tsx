import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Linking, Switch, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppState } from '@/state/app-state';
import { notificationSetting, setNotifications, type NotificationSetting } from '@/state/widget-sync';
import { isCoupleColor } from '@/lib/palette';
import { useThemeSettings, type ThemeChoice } from '@/theme';
import { Button, Card, T, useTheme } from '@/ui/kit';
import { Choice, Swatches } from '@/ui/swatches';
import { Screen } from '@/ui/screen';

/** The switch for notifications with sound; absent where there are none (web). */
function Notifications() {
  const { t } = useT();
  const theme = useTheme();
  const [setting, setSetting] = useState<NotificationSetting | null>(notificationSetting);

  // Coming back from the phone's settings: the permission may have changed there.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setSetting(notificationSetting());
    });
    return () => subscription.remove();
  }, []);

  if (!setting) return null;

  async function toggle(enabled: boolean) {
    // Show the new position at once; asking the system for consent takes a moment.
    setSetting((current) => (current ? { ...current, enabled } : current));
    setSetting(await setNotifications(enabled));
  }

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
        <T tone="heading" style={{ flex: 1 }}>
          {t.notifications}
        </T>
        <Switch
          testID="notifications-switch"
          accessibilityLabel={t.notifications}
          value={setting.enabled}
          onValueChange={toggle}
          trackColor={{ true: theme.accent }}
        />
      </View>
      <T tone="secondary">{t.notificationsHint}</T>
      {setting.enabled && !setting.allowed ? (
        <>
          <T tone="error">{t.notificationsBlocked}</T>
          <Button
            testID="open-phone-settings"
            kind="secondary"
            label={t.openPhoneSettings}
            onPress={() => void Linking.openSettings()}
          />
        </>
      ) : null}
    </Card>
  );
}

/** The theme of this phone and, in a couple, the colour the two share. */
function Appearance() {
  const { t } = useT();
  const { snapshot, run } = useAppState();
  const { choice, setChoice } = useThemeSettings();
  const [error, setError] = useState<string | null>(null);
  const couple = snapshot?.couple ?? null;

  const themes: { value: ThemeChoice; label: string }[] = [
    { value: 'system', label: t.themeSystem },
    { value: 'light', label: t.themeLight },
    { value: 'dark', label: t.themeDark },
  ];

  return (
    <Card>
      <T tone="heading">{t.appearance}</T>
      <Choice testID="theme" options={themes} value={choice} onPick={setChoice} />
      {couple ? (
        <>
          <T tone="heading">{t.coupleColor}</T>
          <T tone="secondary">{t.coupleColorHint}</T>
          <Swatches
            value={isCoupleColor(couple.color) ? couple.color : null}
            onPick={async (color) => {
              const code = await run((backend) => backend.setCoupleColor(color));
              setError(code ? t.errors[code] : null);
            }}
          />
          {error ? <T tone="error">{error}</T> : null}
          <Button testID="open-quiz" kind="secondary" label={couple.color ? t.quizAgain : t.quizStart} onPress={() => router.push('/quiz')} />
        </>
      ) : null}
    </Card>
  );
}

/** Two steps on purpose: nothing of the account can be brought back. */
function DeleteAccount({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const { run } = useAppState();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function erase() {
    setBusy(true);
    const code = await run((backend) => backend.deleteAccount());
    setBusy(false);
    if (code) return setError(t.errors[code]);
    onDone();
  }

  return (
    <Card>
      {confirming ? (
        <>
          <T tone="heading">{t.deleteAccountConfirmTitle}</T>
          <T tone="secondary">{t.deleteAccountConfirmText}</T>
          {error ? <T tone="error">{error}</T> : null}
          <Button testID="delete-account-confirm" kind="danger" label={t.deleteAccountConfirm} onPress={erase} busy={busy} />
          <Button
            testID="delete-account-cancel"
            kind="secondary"
            label={t.cancel}
            disabled={busy}
            onPress={() => {
              setConfirming(false);
              setError(null);
            }}
          />
        </>
      ) : (
        <Button testID="delete-account" kind="danger" label={t.deleteAccount} onPress={() => setConfirming(true)} />
      )}
    </Card>
  );
}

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

        <Appearance />

        <Notifications />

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

        <DeleteAccount onDone={back} />

        <Button testID="settings-back" kind="secondary" label="←" onPress={back} />
      </View>
    </Screen>
  );
}
