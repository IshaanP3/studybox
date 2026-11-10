/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { BackgroundArt, Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { courseColor } from '@/lib/calendar';

function useSchemeName(): 'light' | 'dark' {
  return useColorScheme() === 'dark' ? 'dark' : 'light';
}

export function useTheme() {
  return Colors[useSchemeName()];
}

/** The gradient and glow colors behind every screen, for the current light or dark mode. */
export function useBackgroundArt() {
  return BackgroundArt[useSchemeName()];
}

/** A course's color for the current light or dark mode: `courseColorOf('CS 124')`. */
export function useCourseColor(): (course: string) => string {
  const scheme = useSchemeName();
  return (course) => courseColor(course, scheme);
}
