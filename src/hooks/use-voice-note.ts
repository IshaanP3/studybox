import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useState } from 'react';

import { transcribeRecording } from '@/lib/deepgram';

const DEEPGRAM_API_KEY = process.env.EXPO_PUBLIC_DEEPGRAM_API_KEY ?? '';

export const hasDeepgramKey = DEEPGRAM_API_KEY !== '';

export type VoiceNoteStatus =
  | { status: 'idle' }
  | { status: 'recording'; seconds: number }
  | { status: 'transcribing' }
  | { status: 'error'; message: string };

/**
 * Records a voice note and turns it into text with Deepgram. `keyterms` are extra words to
 * listen for, like class names, and `onTranscript` receives what was said.
 */
export function useVoiceNote(keyterms: string[], onTranscript: (text: string) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);
  const [phase, setPhase] = useState<'idle' | 'transcribing' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');

  const fail = (message: string) => {
    setErrorMessage(message);
    setPhase('error');
  };

  const start = async () => {
    const { granted } = await requestRecordingPermissionsAsync();
    if (!granted) {
      fail('Microphone access is off. Turn it on for Expo Go in the iPhone Settings app.');
      return;
    }
    setPhase('idle');
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      // iOS won't hand over the microphone during a phone or FaceTime call, a screen recording
      // with audio, or while another app is recording.
      await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      fail(
        "Couldn't use the microphone. If you're on a call or recording your screen, end it and try again, or type it instead.",
      );
    }
  };

  const stop = async () => {
    try {
      await recorder.stop();
    } catch {
      fail('The recording stopped unexpectedly. Try again.');
      return;
    } finally {
      await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    }
    if (recorder.uri === null) {
      fail('The recording was lost. Try again.');
      return;
    }
    setPhase('transcribing');
    try {
      onTranscript(await transcribeRecording(recorder.uri, keyterms, DEEPGRAM_API_KEY));
      setPhase('idle');
    } catch (error) {
      fail(error instanceof Error ? error.message : "Couldn't turn the recording into text.");
    }
  };

  let voiceStatus: VoiceNoteStatus;
  if (recorderState.isRecording) {
    voiceStatus = { status: 'recording', seconds: Math.floor(recorderState.durationMillis / 1000) };
  } else if (phase === 'transcribing') {
    voiceStatus = { status: 'transcribing' };
  } else if (phase === 'error') {
    voiceStatus = { status: 'error', message: errorMessage };
  } else {
    voiceStatus = { status: 'idle' };
  }

  return { voiceStatus, start, stop };
}
