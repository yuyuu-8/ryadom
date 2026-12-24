export type Language = 'ru' | 'be' | 'en';

/** Slavic languages need three forms: 1 день, 2 дня, 5 дней. English needs two. */
export type PluralForms = { one: string; few?: string; many: string };

export function plural(language: Language, count: number, forms: PluralForms): string {
  const n = Math.abs(count);
  if (language === 'en') return n === 1 ? forms.one : forms.many;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms.one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms.few ?? forms.many;
  return forms.many;
}

/** Picks the app language from the device's preferred languages. */
export function pickLanguage(preferred: readonly (string | null | undefined)[]): Language {
  for (const tag of preferred) {
    const base = (tag ?? '').toLowerCase().split(/[-_]/)[0];
    if (base === 'ru' || base === 'be' || base === 'en') return base;
  }
  // Nothing we support: Russian when the phone gave no language at all (first
  // market is Belarus), English otherwise.
  return preferred.some(Boolean) ? 'en' : 'ru';
}
