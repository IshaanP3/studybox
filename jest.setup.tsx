/**
 * Shared setup for the screen tests: stand-ins for the native modules that only exist inside
 * Expo Go on a phone, and a network that never answers, so tests never reach the internet.
 */

// Stand-in API keys, so screens take their normal paths; the network below never answers, so
// nothing is ever sent with them.
for (const name of [
  'EXPO_PUBLIC_GOOGLE_MAPS_API_KEY',
  'EXPO_PUBLIC_MTD_API_KEY',
  'EXPO_PUBLIC_GEMINI_API_KEY',
  'EXPO_PUBLIC_DEEPGRAM_API_KEY',
]) {
  process.env[name] = 'test-key';
}

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// The library's mock keeps everything under `default`; the app imports named functions.
jest.mock('react-native-safe-area-context', () => ({
  __esModule: true,
  ...jest.requireActual('react-native-safe-area-context/jest/mock').default,
}));

jest.mock('expo-router', () => ({
  router: { navigate: jest.fn(), push: jest.fn(), back: jest.fn() },
  // A tab stack's header options do nothing outside a real navigator.
  Stack: { Screen: () => null },
  useIsFocused: () => true,
  usePathname: () => '/',
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ navigate: jest.fn(), push: jest.fn(), back: jest.fn() }),
}));

// Reanimated's own mock starts its native module, which the SDK 58 beta can't do under Jest,
// so this stands in for the parts the app uses: animations simply land on their end state.
jest.mock('react-native-reanimated', () => {
  const { ScrollView, Text, View } = jest.requireActual('react-native');
  const transition = {
    duration: () => transition,
    delay: () => transition,
    springify: () => transition,
  };
  const curve = (value: number) => value;
  return {
    __esModule: true,
    default: { View, Text, ScrollView, createAnimatedComponent: (component: unknown) => component },
    FadeIn: transition,
    FadeOut: transition,
    ZoomIn: transition,
    LinearTransition: transition,
    Easing: {
      linear: curve,
      cubic: curve,
      quad: curve,
      sin: curve,
      in: () => curve,
      out: () => curve,
      inOut: () => curve,
    },
    useSharedValue: (value: unknown) => ({ value }),
    useAnimatedStyle: (style: () => object) => style(),
    withTiming: (value: unknown) => value,
    withRepeat: (value: unknown) => value,
    withSequence: (...values: unknown[]) => values[values.length - 1],
  };
});

jest.mock('expo-symbols', () => ({ SymbolView: () => null }));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

jest.mock('react-native-maps', () => {
  const { View } = jest.requireActual('react-native');
  const MapView = (props: object) => <View {...props} />;
  return {
    __esModule: true,
    default: MapView,
    Marker: () => null,
    Polyline: () => null,
    Callout: () => null,
    PROVIDER_DEFAULT: undefined,
  };
});

jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'denied' })),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'denied' })),
  getAllScheduledNotificationsAsync: jest.fn(() => Promise.resolve([])),
  cancelScheduledNotificationAsync: jest.fn(() => Promise.resolve()),
  scheduleNotificationAsync: jest.fn(() => Promise.resolve('id')),
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));

jest.mock('expo-calendar/legacy', () => ({
  requestCalendarPermissionsAsync: jest.fn(() => Promise.resolve({ granted: false })),
  getCalendarsAsync: jest.fn(() => Promise.resolve([])),
  getEventsAsync: jest.fn(() => Promise.resolve([])),
  getDefaultCalendarAsync: jest.fn(),
  createEventAsync: jest.fn(),
  updateEventAsync: jest.fn(),
  deleteEventAsync: jest.fn(),
  EntityTypes: { EVENT: 'event' },
  Availability: { FREE: 'free' },
}));

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'denied' })),
  getForegroundPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'denied' })),
  getCurrentPositionAsync: jest.fn(() => new Promise(() => undefined)),
  watchPositionAsync: jest.fn(() => Promise.resolve({ remove: jest.fn() })),
  Accuracy: { Balanced: 3, High: 4 },
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(() => Promise.resolve(null)),
  setItemAsync: jest.fn(() => Promise.resolve()),
  deleteItemAsync: jest.fn(() => Promise.resolve()),
}));

jest.mock('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  requestRecordingPermissionsAsync: jest.fn(() => Promise.resolve({ granted: false })),
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  useAudioRecorder: () => ({ prepareToRecordAsync: jest.fn(), record: jest.fn(), stop: jest.fn() }),
  useAudioRecorderState: () => ({ isRecording: false, durationMillis: 0 }),
}));

jest.mock('expo-image-picker', () => ({
  launchCameraAsync: jest.fn(() => Promise.resolve({ canceled: true })),
  launchImageLibraryAsync: jest.fn(() => Promise.resolve({ canceled: true })),
  requestCameraPermissionsAsync: jest.fn(() => Promise.resolve({ granted: false })),
}));

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(() => Promise.resolve({ canceled: true })),
}));

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(() => Promise.resolve(true)) }));

jest.mock('expo-file-system', () => ({ File: jest.fn(), Paths: {} }));

// Every network request waits forever: screens show their loading states, and nothing leaves
// the computer.
globalThis.fetch = jest.fn(() => new Promise<Response>(() => undefined));
