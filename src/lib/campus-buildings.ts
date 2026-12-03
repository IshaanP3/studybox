/**
 * Buildings to suggest for "Where is it?": your own class buildings first, then the big rooms
 * where Illinois finals usually are. Also what the + card matches at the end of a typed final.
 */
import type { ClassMeeting } from '@/lib/schedule';

export const EXAM_ROOMS = [
  'Foellinger Auditorium',
  'Lincoln Hall',
  'Campus Instructional Facility',
  'Loomis Laboratory',
  'Siebel Center',
  'ECE Building',
  'Altgeld Hall',
  'Noyes Laboratory',
];

export function buildingSuggestions(classes: ClassMeeting[]): string[] {
  const own = classes.filter((c) => !c.id.startsWith('visit-')).map((c) => c.building.trim());
  return [...new Set([...own, ...EXAM_ROOMS].filter((name) => name !== ''))];
}
