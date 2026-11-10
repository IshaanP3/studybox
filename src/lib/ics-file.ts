import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

import { type CalendarItem, calendarItemsFromIcs } from '@/lib/class-import';

/** Asks Ishaan to choose an .ics file, then reads its events. Null if they cancel. */
export async function pickIcsFile(): Promise<{ fileName: string; items: CalendarItem[] } | null> {
  // Any type is allowed because email and Safari downloads don't always label .ics files
  // correctly; calendarItemsFromIcs checks the contents instead.
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (result.canceled) {
    return null;
  }
  const asset = result.assets[0];
  const text = await new File(asset.uri).text();
  return { fileName: asset.name, items: calendarItemsFromIcs(text, new Date()) };
}
