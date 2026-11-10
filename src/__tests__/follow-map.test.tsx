/**
 * Following a bus on the Map: the step card replaces the trip summary, "I'm on the bus" moves
 * to where to get off, and End goes back to the usual map.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import MapScreen from '@/app/map';
import type { BusRide, CommuteRoute } from '@/lib/google-routes';
import { setSampleStorage } from '@/lib/storage';
import { useFollowTrip } from '@/state/follow-trip-context';
import { renderWithStores } from '@/test-utils/render-with-stores';

const inTenMinutes = new Date(Date.now() + 10 * 60_000);

const ride: BusRide = {
  lineShortName: '22',
  lineName: 'Illini',
  color: '#5A1D5A',
  textColor: '#FFFFFF',
  headsign: 'Campus',
  departureStop: 'Green & Wright',
  departureStopLocation: null,
  arrivalStop: 'Siebel Center',
  departsAt: inTenMinutes,
  arrivesAt: new Date(inTenMinutes.getTime() + 6 * 60_000),
};
const stop = { latitude: 40.11, longitude: -88.228 };
const route: CommuteRoute = {
  minutes: 12,
  start: { latitude: 40.11, longitude: -88.23 },
  end: { latitude: 40.116, longitude: -88.2265 },
  segments: [{ mode: 'bus', points: [stop, { latitude: 40.116, longitude: -88.228 }], ride }],
  rides: [ride],
  walkToFirstStopMinutes: 3,
  options: [],
};

/** The Map with a "Follow on map" button, like the Day tab's under the picked bus. */
function MapWithFollowButton() {
  const { follow } = useFollowTrip();
  return (
    <>
      <Pressable
        onPress={() =>
          follow({
            route,
            className: 'CS 124 Lecture',
            building: 'Siebel Center',
            classStartsAt: new Date(inTenMinutes.getTime() + 30 * 60_000),
            startLabel: 'You',
          })
        }>
        <Text>Follow on map</Text>
      </Pressable>
      <MapScreen />
    </>
  );
}

beforeEach(async () => {
  setSampleStorage(false);
  await AsyncStorage.clear();
});

it('walks through the trip step by step, and End stops following', async () => {
  await renderWithStores(<MapWithFollowButton />);
  expect(await screen.findByText('No trip to show yet')).toBeTruthy();
  await fireEvent.press(screen.getByText('Follow on map'));
  expect(await screen.findByText('Walk to Green & Wright')).toBeTruthy();
  expect(screen.getByText(/22 Illini at .* · not on the road yet/)).toBeTruthy();

  await fireEvent.press(screen.getByText("I'm on the bus"));
  expect(await screen.findByText('Get off at Siebel Center')).toBeTruthy();
  expect(screen.queryByText("I'm on the bus")).toBeNull();

  await fireEvent.press(screen.getByText('End'));
  expect(screen.queryByText('Get off at Siebel Center')).toBeNull();
  expect(await screen.findByText('No trip to show yet')).toBeTruthy();
});
