import { Platform } from 'react-native';

// Each color has one job: orange (accent) for actions and the key times the app tells you, red
// (danger) for problems and lateness, green (success) for done. Everything else is text or
// secondary text, plus each course's own color (COURSE_PALETTE in lib/calendar.ts). The gradient
// backgrounds give the Liquid Glass cards something to pick up.
export const Colors = {
  light: {
    text: '#1B1530',
    background: '#FFF4EC',
    backgroundElement: 'rgba(255, 255, 255, 0.82)',
    backgroundSelected: '#FFE2D1',
    textSecondary: '#6B6380',
    // Darker than the brand orange so small text and white-on-orange buttons stay readable.
    accent: '#C2410C',
    onAccent: '#FFFFFF',
    danger: '#C53030',
    success: '#15803D',
    border: '#EADCD2',
  },
  dark: {
    text: '#FFFFFF',
    background: '#140F2B',
    backgroundElement: 'rgba(44, 34, 82, 0.82)',
    backgroundSelected: '#3A2C66',
    textSecondary: '#CBC4E4',
    accent: '#FF8A4C',
    onAccent: '#1A1130',
    danger: '#FF7A7A',
    success: '#4ADE80',
    border: '#463C70',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/**
 * Background gradients (top to bottom) and the soft color glows that drift over them. Kept muted
 * and close together, so the glass cards stand out instead of the background.
 */
export const BackgroundArt = {
  light: {
    gradient: ['#FBF1EA', '#F7F3EF', '#EEF3F7'] as const,
    glows: ['#F4C7AE', '#C3D3EE', '#BCD9EA'] as const,
  },
  dark: {
    gradient: ['#1A1630', '#17142A', '#111A28'] as const,
    glows: ['#B8673F', '#3F5596', '#3B6F95'] as const,
  },
} as const;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    rounded: 'normal',
    mono: 'monospace',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Height of the iOS tab bar, which floats over the bottom of every screen. */
export const TabBarHeight = 56;
