import { fetch } from 'expo/fetch';
import { File } from 'expo-file-system';

const DEEPGRAM_LISTEN_URL = 'https://api.deepgram.com/v1/listen';

/** Campus words a speech model would otherwise hear as "ill eye neigh" or "sea if". */
export const CAMPUS_KEYTERMS = [
  'Illini',
  'Illini Union',
  'CIF',
  'Siebel',
  'Grainger',
  'Altgeld',
  'Foellinger',
  'Lincoln Hall',
  'ISR',
  'LAR',
  'PAR',
  'FAR',
  'ARC',
  'CRCE',
  'Krannert',
  'Engineering Hall',
  'Everitt',
  'MTD',
  'Canvas',
  'PrairieLearn',
  'MP',
  'Garba',
];

/** Deepgram allows about 500 tokens of key terms; ~50 short terms keeps well under that. */
const MAX_KEYTERMS = 50;

type ListenResponse = {
  results?: { channels?: { alternatives?: { transcript?: string }[] }[] };
  err_msg?: string;
};

/**
 * Sends a voice recording to Deepgram's Nova-3 model and returns what was said.
 * `keyterms` are extra words to listen for, like Ishaan's class names.
 */
export async function transcribeRecording(
  recordingUri: string,
  keyterms: string[],
  apiKey: string,
): Promise<string> {
  const query = new URLSearchParams({ model: 'nova-3', smart_format: 'true' });
  for (const term of [...new Set([...CAMPUS_KEYTERMS, ...keyterms])].slice(0, MAX_KEYTERMS)) {
    query.append('keyterm', term);
  }
  const audio = await new File(recordingUri).bytes();
  const response = await fetch(`${DEEPGRAM_LISTEN_URL}?${query.toString()}`, {
    method: 'POST',
    headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'audio/mp4' },
    body: audio,
  });
  const data = (await response.json().catch(() => ({}))) as ListenResponse;
  if (!response.ok) {
    throw new Error(data.err_msg ?? `Deepgram returned status ${response.status}.`);
  }
  const transcript = data.results?.channels?.[0]?.alternatives?.[0]?.transcript?.trim() ?? '';
  if (transcript === '') {
    throw new Error("Didn't catch anything. Try again a little closer to the phone.");
  }
  return transcript;
}
