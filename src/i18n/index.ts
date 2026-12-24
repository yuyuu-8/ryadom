import { getLocales } from 'expo-localization';

import { messages, type Messages } from './messages';
import { pickLanguage, type Language } from './plural';

export { relativeTime } from './messages';
export type { Messages, Language };

/** Follows the phone setting; fixed for the app's lifetime. */
export const deviceLanguage: Language = pickLanguage(getLocales().map((locale) => locale.languageTag));

/** The language is fixed for the app's lifetime: it follows the phone setting. */
export function useT(): { t: Messages; language: Language } {
  return { t: messages[deviceLanguage], language: deviceLanguage };
}
