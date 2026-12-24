import '@/global.css';

export const Colors = {
  light: {
    text: '#1B1416',
    textSecondary: '#7A6B70',
    background: '#FFF8F9',
    surface: '#FFFFFF',
    surfaceMuted: '#FBEAEE',
    border: '#F0D9DF',
    accent: '#E8456B',
    accentText: '#FFFFFF',
    bubbleMine: '#E8456B',
    bubbleMineText: '#FFFFFF',
    bubbleTheirs: '#FFFFFF',
    danger: '#C62F3D',
  },
  dark: {
    text: '#F7EEF0',
    textSecondary: '#A8969C',
    background: '#151012',
    surface: '#211A1D',
    surfaceMuted: '#2B2125',
    border: '#3A2D32',
    accent: '#F0627F',
    accentText: '#1B0B10',
    bubbleMine: '#F0627F',
    bubbleMineText: '#1B0B10',
    bubbleTheirs: '#2B2125',
    danger: '#FF7A85',
  },
} as const;

export type Theme = { [K in keyof typeof Colors.light]: string };

export const Spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const Radius = { md: 14, lg: 22 } as const;
export const MaxContentWidth = 520;
