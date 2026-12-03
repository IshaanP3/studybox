/**
 * Readable colors in light mode: every text color, and white on the orange buttons, has a
 * contrast of at least 4.5 (the usual bar for normal-size text) against the light page
 * background and the cards. Dark mode is held to the same bar against its background.
 */
import { Colors } from '@/constants/theme';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// Cards are white at 82% over the warm background, which comes out at about #FFFDFB.
const LIGHT_BACKGROUNDS = { page: Colors.light.background, card: '#FFFDFB' };
const TEXT_COLORS = ['text', 'textSecondary', 'accent', 'danger', 'success'] as const;

describe('light mode', () => {
  it.each(TEXT_COLORS)('%s is readable on the page and on cards', (name) => {
    for (const background of Object.values(LIGHT_BACKGROUNDS)) {
      expect(contrast(Colors.light[name], background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('white on the orange buttons is readable', () => {
    expect(contrast(Colors.light.onAccent, Colors.light.accent)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('dark mode (unchanged)', () => {
  it.each(TEXT_COLORS)('%s is readable on the dark page', (name) => {
    expect(contrast(Colors.dark[name], Colors.dark.background)).toBeGreaterThanOrEqual(4.5);
  });
});
