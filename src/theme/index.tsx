import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';

import { DEFAULT_COLOR, isCoupleColor, palette, type CoupleColor, type Palette, type Scheme } from '@/lib/palette';

/** What the person chose on this phone; 'system' follows the phone. */
export type ThemeChoice = 'system' | Scheme;

const CHOICE_KEY = 'ryadom.theme';
const COLOR_KEY = 'ryadom.color';

type ThemeValue = {
  colors: Palette;
  scheme: Scheme;
  color: CoupleColor;
  choice: ThemeChoice;
  setChoice: (choice: ThemeChoice) => void;
};

const fallback: ThemeValue = {
  colors: palette(DEFAULT_COLOR, 'light'),
  scheme: 'light',
  color: DEFAULT_COLOR,
  choice: 'system',
  setChoice: () => {},
};

const Context = createContext<ThemeValue>(fallback);

/** Tells the system too, so its own dialogs (the calendar) match the app. */
function apply(choice: ThemeChoice) {
  try {
    Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);
  } catch {
    // Not available everywhere (web); the app's own colours still follow.
  }
}

/**
 * The colours of the whole app: light or dark as chosen on this phone, tinted
 * with the couple's colour. `coupleColor` is undefined while the couple is
 * not loaded yet (the last known colour is used, so the app does not flash
 * pink on every start) and null when there is no colour to show.
 */
export function ThemeProvider({ coupleColor, children }: { coupleColor: string | null | undefined; children: ReactNode }) {
  const system: Scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [choice, setStored] = useState<ThemeChoice>('system');
  const [remembered, setRemembered] = useState<CoupleColor | null>(null);

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.multiGet([CHOICE_KEY, COLOR_KEY])
      .then((pairs) => {
        if (cancelled) return;
        const saved = pairs[0]?.[1];
        if (saved === 'light' || saved === 'dark') {
          setStored(saved);
          apply(saved);
        }
        const color = pairs[1]?.[1];
        if (isCoupleColor(color)) setRemembered(color);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // What the couple has now wins; the remembered colour only fills the gap before loading.
  const current = coupleColor === undefined ? remembered : isCoupleColor(coupleColor) ? coupleColor : null;
  useEffect(() => {
    if (coupleColor === undefined) return;
    void (current ? AsyncStorage.setItem(COLOR_KEY, current) : AsyncStorage.removeItem(COLOR_KEY)).catch(() => {});
  }, [coupleColor, current]);

  const setChoice = useCallback((next: ThemeChoice) => {
    setStored(next);
    apply(next);
    void AsyncStorage.setItem(CHOICE_KEY, next).catch(() => {});
  }, []);

  // After setColorScheme the system value already is the chosen one; the
  // choice is consulted as well for platforms where that call does nothing.
  const scheme: Scheme = choice === 'system' ? system : choice;
  const color = current ?? DEFAULT_COLOR;
  const value = useMemo(
    () => ({ colors: palette(color, scheme), scheme, color, choice, setChoice }),
    [color, scheme, choice, setChoice],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useThemeSettings = (): ThemeValue => useContext(Context);
