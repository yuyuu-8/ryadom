// The couple's colour. One key is shared by both partners; every shade the
// app uses is derived from that colour's base tone, so a new colour is one
// line here. Pure, so it is tested without a phone.

export const COUPLE_COLORS = ['rose', 'coral', 'amber', 'green', 'teal', 'blue', 'violet', 'plum'] as const;
export type CoupleColor = (typeof COUPLE_COLORS)[number];
export const DEFAULT_COLOR: CoupleColor = 'rose';

/** The base tone of each colour, as used on a light background. */
export const BASE_TONE: Record<CoupleColor, string> = {
  rose: '#E8456B',
  coral: '#DC4F2E',
  amber: '#B36E00',
  green: '#2B9A66',
  teal: '#0F8F9E',
  blue: '#3878DE',
  violet: '#7A58E0',
  plum: '#B845B0',
};

export const isCoupleColor = (value: unknown): value is CoupleColor =>
  typeof value === 'string' && (COUPLE_COLORS as readonly string[]).includes(value);

type Rgb = [number, number, number];

const parse = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;
const format = (rgb: Rgb) =>
  '#' + rgb.map((part) => Math.round(part).toString(16).padStart(2, '0')).join('').toUpperCase();

/** `amount` of `other` mixed into `hex`: 0 keeps the colour, 1 replaces it. */
export function mix(hex: string, other: string, amount: number): string {
  const [a, b] = [parse(hex), parse(other)];
  return format(a.map((part, i) => part + (b[i] - part) * amount) as Rgb);
}

/** Relative luminance, 0 (black) to 1 (white), as WCAG defines it. */
export function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((part) => {
    const c = part / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export type Scheme = 'light' | 'dark';

export type Palette = {
  text: string;
  textSecondary: string;
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  accent: string;
  accentText: string;
  bubbleMine: string;
  bubbleMineText: string;
  bubbleTheirs: string;
  danger: string;
};

const WHITE = '#FFFFFF';
const INK = '#17131A';

/** Every colour of the interface for one couple colour and one scheme. */
export function palette(color: CoupleColor, scheme: Scheme): Palette {
  const base = BASE_TONE[color];
  if (scheme === 'light') {
    return {
      text: mix(INK, base, 0.06),
      textSecondary: mix('#746E78', base, 0.1),
      background: mix(WHITE, base, 0.035),
      surface: WHITE,
      surfaceMuted: mix(WHITE, base, 0.1),
      border: mix(WHITE, base, 0.2),
      accent: base,
      accentText: WHITE,
      bubbleMine: base,
      bubbleMineText: WHITE,
      bubbleTheirs: WHITE,
      danger: '#C62F3D',
    };
  }
  // On a dark background the base tone is too heavy: lighten it, and put dark text on it.
  const accent = mix(base, WHITE, 0.28);
  const accentText = mix('#0E0B10', base, 0.12);
  return {
    text: mix('#F5F1F6', base, 0.04),
    textSecondary: mix('#A39CA8', base, 0.08),
    background: mix('#121014', base, 0.03),
    surface: mix('#1D1A20', base, 0.04),
    surfaceMuted: mix('#28242C', base, 0.08),
    border: mix('#37323C', base, 0.1),
    accent,
    accentText,
    bubbleMine: accent,
    bubbleMineText: accentText,
    bubbleTheirs: mix('#28242C', base, 0.08),
    danger: '#FF7A85',
  };
}

// ---------------------------------------------------------------------------
// The little test that proposes a colour
// ---------------------------------------------------------------------------

/** Each question has four answers; an answer speaks for two colours. */
export const QUIZ: readonly (readonly [CoupleColor, CoupleColor])[][] = [
  // An ideal evening together
  [['amber', 'coral'], ['blue', 'teal'], ['rose', 'plum'], ['green', 'violet']],
  // What you are like as a couple
  [['coral', 'amber'], ['teal', 'green'], ['rose', 'violet'], ['plum', 'blue']],
  // Where you would go
  [['blue', 'teal'], ['green', 'amber'], ['plum', 'coral'], ['violet', 'rose']],
  // How you say "I love you"
  [['rose', 'coral'], ['green', 'teal'], ['violet', 'plum'], ['amber', 'blue']],
];

/**
 * The colour the answers point at. The first colour of an answer counts
 * double; a tie goes to the colour chosen in the latest question, so the
 * result never depends on the order of the palette.
 */
export function quizResult(answers: readonly number[]): CoupleColor {
  const score = new Map<CoupleColor, number>();
  const lastSeen = new Map<CoupleColor, number>();
  answers.forEach((answer, question) => {
    const pair = QUIZ[question]?.[answer];
    if (!pair) return;
    pair.forEach((color, place) => {
      score.set(color, (score.get(color) ?? 0) + (place === 0 ? 2 : 1));
      lastSeen.set(color, question * 2 + (1 - place));
    });
  });
  let best: CoupleColor = DEFAULT_COLOR;
  let bestScore = 0;
  for (const color of COUPLE_COLORS) {
    const points = score.get(color) ?? 0;
    if (points > bestScore || (points === bestScore && points > 0 && (lastSeen.get(color) ?? -1) > (lastSeen.get(best) ?? -1))) {
      best = color;
      bestScore = points;
    }
  }
  return best;
}
