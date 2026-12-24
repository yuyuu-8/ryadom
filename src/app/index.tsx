import { ActivityIndicator, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { HomeScreen } from '@/screens/home';
import { PairScreen } from '@/screens/pair';
import { WelcomeScreen } from '@/screens/welcome';
import { useAppState } from '@/state/app-state';
import { Button, T, useTheme } from '@/ui/kit';
import { Screen } from '@/ui/screen';

/** The one main route: which screen it shows depends on how far the person got. */
export default function Index() {
  const { t } = useT();
  const theme = useTheme();
  const { status, snapshot, reload } = useAppState();

  if (status === 'loading' || (status === 'ready' && !snapshot)) {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md }}>
          <ActivityIndicator color={theme.accent} />
          <T tone="secondary">{t.loading}</T>
        </View>
      </Screen>
    );
  }

  if (status === 'failed' || !snapshot) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', gap: Spacing.md }}>
          <T tone="heading">{t.loadFailed}</T>
          <Button label={t.retry} onPress={() => void reload()} />
        </View>
      </Screen>
    );
  }

  if (!snapshot.me.name) return <Screen><WelcomeScreen /></Screen>;
  if (!snapshot.couple) return <Screen><PairScreen /></Screen>;
  // The feed scrolls by itself, so the frame must not.
  return <Screen scroll={false}><HomeScreen /></Screen>;
}
