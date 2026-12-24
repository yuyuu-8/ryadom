import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppState } from '@/state/app-state';
import { T, useTheme } from '@/ui/kit';

/** Page frame: safe area, keyboard handling, a centered column, the demo notice. */
export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const theme = useTheme();
  const { t } = useT();
  const { isDemo } = useAppState();

  const column = (
    <View style={{ flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.md }}>
      {isDemo ? (
        <T
          tone="small"
          testID="demo-badge"
          style={{ backgroundColor: theme.surfaceMuted, padding: Spacing.sm, borderRadius: 10, overflow: 'hidden' }}>
          {t.demoBadge}
        </T>
      ) : null}
      {children}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={{ flexGrow: 1, padding: Spacing.md }}
            keyboardShouldPersistTaps="handled">
            {column}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, padding: Spacing.md }}>{column}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
