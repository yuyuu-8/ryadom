import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationTheme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';

import { AppStateProvider, useAppState } from '@/state/app-state';
import { ThemeProvider, useThemeSettings } from '@/theme';

/** The app's colours need the couple (its colour); the navigator needs the colours. */
function Themed({ children }: { children: ReactNode }) {
  const { status, snapshot } = useAppState();
  const coupleColor = status === 'ready' && snapshot ? (snapshot.couple?.color ?? null) : undefined;
  return <ThemeProvider coupleColor={coupleColor}>{children}</ThemeProvider>;
}

function Navigator() {
  const { scheme, colors } = useThemeSettings();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <NavigationTheme value={{ ...base, colors: { ...base.colors, background: colors.background, card: colors.background } }}>
      {/* The clock and icons must stay readable on the app's own background. */}
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </NavigationTheme>
  );
}

export default function RootLayout() {
  return (
    <AppStateProvider>
      <Themed>
        <Navigator />
      </Themed>
    </AppStateProvider>
  );
}
