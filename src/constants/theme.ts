import '@/global.css';

import type { Palette } from '@/lib/palette';

/** The colours themselves depend on the couple's colour: see `src/theme` and `src/lib/palette`. */
export type Theme = Palette;

export const Spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const Radius = { md: 14, lg: 22 } as const;
export const MaxContentWidth = 520;
