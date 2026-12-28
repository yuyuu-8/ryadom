import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { formatInviteCode, isCompleteInviteCode, normalizeInviteCode } from '@/lib/invite-code';
import { useAppState } from '@/state/app-state';
import { Button, Card, Field, T, useTheme } from '@/ui/kit';

export function PairScreen() {
  const { t } = useT();
  const theme = useTheme();
  const { snapshot, run, isDemo } = useAppState();
  const invite = snapshot?.invite ?? null;

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  async function create() {
    setCreating(true);
    const code = await run((backend) => backend.createInvite());
    setCreating(false);
    setCreateError(code ? t.errors[code] : null);
  }

  async function join() {
    setJoining(true);
    const code = await run((backend) => backend.acceptInvite(typed));
    setJoining(false);
    setJoinError(code ? t.errors[code] : null);
  }

  return (
    <View style={{ gap: Spacing.lg }}>
      <View style={{ gap: Spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: Spacing.md }}>
          <T tone="title" style={{ flex: 1 }}>
            {t.pairTitle}
          </T>
          {/* Without a couple too: this is where the account can be deleted. */}
          <Link href="/settings" testID="open-settings" style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>
            {t.settings}
          </Link>
        </View>
        <T tone="secondary">{t.pairText}</T>
      </View>

      <Card>
        <T tone="heading">{t.myCodeTitle}</T>
        {invite ? (
          <>
            <Text
              testID="invite-code"
              selectable
              accessibilityLabel={invite.code.split('').join(' ')}
              style={[styles.code, { color: theme.accent, backgroundColor: theme.surfaceMuted }]}>
              {formatInviteCode(invite.code)}
            </Text>
            <T tone="small">{t.codeHint}</T>
            <T tone="secondary">{t.waitingPartner}</T>
            <Button
              label={t.shareCode}
              onPress={() => void Share.share({ message: t.shareMessage(formatInviteCode(invite.code)) }).catch(() => {})}
            />
            <Button kind="ghost" label={t.newCode} onPress={create} busy={creating} />
          </>
        ) : (
          <Button testID="create-code" label={t.createCode} onPress={create} busy={creating} />
        )}
        {createError ? <T tone="error">{createError}</T> : null}
      </Card>

      <Card>
        <T tone="heading">{t.enterCodeTitle}</T>
        <Field
          testID="code-input"
          value={formatInviteCode(typed)}
          onChangeText={(value) => {
            setTyped(normalizeInviteCode(value));
            setJoinError(null);
          }}
          placeholder={t.enterCodePlaceholder}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          maxLength={9}
          style={styles.codeInput}
          onSubmitEditing={() => isCompleteInviteCode(typed) && void join()}
        />
        {joinError ? <T tone="error">{joinError}</T> : null}
        <Button
          testID="code-submit"
          kind="secondary"
          label={t.connect}
          onPress={join}
          disabled={!isCompleteInviteCode(typed)}
          busy={joining}
        />
      </Card>
      {isDemo ? null : <Button testID="open-restore" kind="ghost" label={t.restoreLink} onPress={() => router.push('/restore')} />}
    </View>
  );
}

const styles = StyleSheet.create({
  code: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: 4,
    textAlign: 'center',
    paddingVertical: Spacing.md,
    borderRadius: 14,
    overflow: 'hidden',
    fontVariant: ['tabular-nums'],
  },
  codeInput: { fontSize: 22, letterSpacing: 3, textAlign: 'center', fontWeight: '600' },
});
