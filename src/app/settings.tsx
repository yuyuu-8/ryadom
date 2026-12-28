import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Linking, Share, Switch, Text, View } from 'react-native';

import { formatRecoveryCode } from '@/lib/recovery-code';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { BackendError } from '@/backend';
import { useAppState } from '@/state/app-state';
import {
  notificationSetting,
  requestWidget,
  setNotifications,
  widgetsAvailable,
  type NotificationSetting,
  type WidgetKind,
} from '@/state/widget-sync';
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

/** The three kinds of home screen widget, each added through the launcher's own dialog. */
function Widgets() {
  const { t } = useT();
  const [manual, setManual] = useState(false);
  if (!widgetsAvailable()) return null;
  const kinds: { kind: WidgetKind; label: string }[] = [
    { kind: 'note', label: `💌 ${t.widgetNote}` },
    { kind: 'days', label: `📆 ${t.widgetDays}` },
    { kind: 'status', label: `😊 ${t.widgetStatus}` },
  ];
  return (
    <Card>
      <T tone="heading">{t.widgets}</T>
      <T tone="secondary">{t.widgetsHint}</T>
      {kinds.map(({ kind, label }) => (
        <Button
          key={kind}
          testID={`add-widget-${kind}`}
          kind="secondary"
          label={label}
          // The launcher shows its own dialog; when it cannot, explain the manual way.
          onPress={() => setManual(!requestWidget(kind))}
        />
      ))}
      {manual ? <T tone="small">{t.addWidgetManual}</T> : null}
    </Card>
  );
}

/** The code that lets the person into this account from another phone. */
function Recovery() {
  const { t } = useT();
  const theme = useTheme();
  const { snapshot, backend, reload } = useAppState();
  const [code, setCode] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const has = Boolean(snapshot?.me.hasRecoveryCode);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      // Not through `run`: the code must reach the screen even if the refresh after it fails.
      setCode(await backend.createRecoveryCode());
      setConfirming(false);
      void reload();
    } catch (failure) {
      setError(t.errors[failure instanceof BackendError ? failure.code : 'unknown']);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <T tone="heading">{t.recovery}</T>
      {code ? (
        <>
          <T tone="small">{t.recoveryYourCode}</T>
          <Text
            testID="recovery-code"
            selectable
            accessibilityLabel={code.split('').join(' ')}
            style={{
              color: theme.accent,
              backgroundColor: theme.surfaceMuted,
              fontSize: 20,
              fontWeight: '700',
              letterSpacing: 1,
              textAlign: 'center',
              paddingVertical: Spacing.md,
              borderRadius: 14,
              overflow: 'hidden',
            }}>
            {formatRecoveryCode(code)}
          </Text>
          <T tone="secondary">{t.recoveryKeep}</T>
          <Button
            testID="recovery-share"
            label={t.recoveryShare}
            onPress={() => void Share.share({ message: t.recoveryShareText(formatRecoveryCode(code)) }).catch(() => {})}
          />
        </>
      ) : (
        <>
          <T tone="secondary">{has ? t.recoveryHas : t.recoveryHint}</T>
          {confirming ? <T tone="secondary">{t.recoveryReplaceWarning}</T> : null}
          {error ? <T tone="error">{error}</T> : null}
          {has && !confirming ? (
            <Button testID="recovery-replace" kind="secondary" label={t.recoveryReplace} onPress={() => setConfirming(true)} />
          ) : (
            <Button testID="recovery-create" kind={has ? 'danger' : 'primary'} label={has ? t.recoveryReplace : t.recoveryCreate} onPress={create} busy={busy} />
          )}
          {confirming ? <Button kind="secondary" label={t.cancel} onPress={() => setConfirming(false)} disabled={busy} /> : null}
        </>
      )}
    </Card>
  );
}

const BOT = (process.env.EXPO_PUBLIC_TELEGRAM_BOT ?? '').replace(/^@/, '');

/** Linking the person's Telegram, so the bot can post for them and help them back in. */
function Telegram() {
  const { t } = useT();
  const { snapshot, backend, run } = useAppState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const linked = Boolean(snapshot?.me.telegramLinked);

  async function link() {
    setBusy(true);
    setError(null);
    try {
      const code = await backend.createTelegramLink();
      // The bot asks to confirm; coming back to the app refreshes this card.
      await Linking.openURL(`https://t.me/${BOT}?start=link_${code}`);
    } catch (failure) {
      setError(t.errors[failure instanceof BackendError ? failure.code : 'unknown']);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <T tone="heading">{t.telegram}</T>
      <T tone="secondary" testID="telegram-state">
        {linked ? t.telegramLinked : t.telegramHint}
      </T>
      {error ? <T tone="error">{error}</T> : null}
      {linked ? (
        <>
          <Button testID="telegram-open" kind="secondary" label={t.telegramOpen} onPress={() => void Linking.openURL(`https://t.me/${BOT}`).catch(() => {})} />
          <Button
            testID="telegram-unlink"
            kind="ghost"
            label={t.telegramUnlink}
            onPress={async () => {
              const code = await run((server) => server.unlinkTelegram());
              setError(code ? t.errors[code] : null);
            }}
          />
        </>
      ) : (
        <Button testID="telegram-link" label={t.telegramLink} onPress={link} busy={busy} />
      )}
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
  const { snapshot, run, isDemo } = useAppState();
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

        <Widgets />

        <Notifications />

        {isDemo ? null : <Recovery />}

        {isDemo || !BOT || !snapshot?.me.name ? null : <Telegram />}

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
