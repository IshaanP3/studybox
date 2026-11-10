/**
 * The Dorm tab's dining menus with University Housing's answers stood in for: today's hours (one
 * lunch at Ikenberry that runs all day, so it's always open) and that lunch's menu.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, screen } from '@testing-library/react-native';

import DormScreen from '@/app/dorm';
import { dayKey } from '@/lib/prep-time';
import { renderWithStores } from '@/test-utils/render-with-stores';

const today = dayKey(new Date());

const HOURS_HTML = `<table id="sTable"><tbody>
  <tr><td>1</td><td>${today}</td><td>Today</td><td>Lunch</td>
    <td>0:00</td><td>23:59</td><td>12:00 AM</td><td>11:59 PM</td></tr>
</tbody></table>`;

const MENU_ROWS = [
  {
    Meal: 'Lunch',
    ServingUnit: 'Gregory Drive Diner',
    Course: 'Entrees',
    CourseSort: 4,
    FormalName: 'Cheeseburger',
    Traits: 'Milk,Wheat,',
  },
  {
    Meal: 'Lunch',
    ServingUnit: 'Soytainly',
    Course: 'Entrees',
    CourseSort: 4,
    FormalName: 'Tofu Stir Fry',
    Traits: 'Soy,Vegan,',
  },
];

function respond(url: string): Response {
  const body = url.includes('GetOption') ? JSON.stringify(MENU_ROWS) : HOURS_HTML;
  return new Response(body, { status: 200 });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest
    .mocked(globalThis.fetch)
    .mockImplementation((input) => Promise.resolve(respond(String(input))));
});

afterEach(() => {
  // Back to requests that wait forever, as every other test expects.
  jest.mocked(globalThis.fetch).mockImplementation(() => new Promise<Response>(() => undefined));
});

it("shows the open hall's menu split into its stations", async () => {
  await renderWithStores(<DormScreen />);
  expect((await screen.findAllByText('Ikenberry Dining Center')).length).toBeGreaterThan(0);
  expect(await screen.findByText('Gregory Drive Diner')).toBeTruthy();
  expect(screen.getByText('Soytainly')).toBeTruthy();
  expect(screen.getByText('Tofu Stir Fry')).toBeTruthy();
  expect(screen.getByText('Vegan')).toBeTruthy();
  expect(screen.getByText('Contains Milk, Wheat')).toBeTruthy();
  // Location is off in tests, so it asks for it instead of guessing which hall is closest.
  expect(screen.getByText(/Turn on location/)).toBeTruthy();
});

it('says a hall is closed when it has no meals that day', async () => {
  await renderWithStores(<DormScreen />);
  fireEvent.press(await screen.findByText('ISR Dining Center'));
  expect(await screen.findByText('ISR is closed')).toBeTruthy();
});

it('stars a dish and lists it under your favorites this week', async () => {
  await renderWithStores(<DormScreen />);
  expect(await screen.findByText(/Tap the star next to a dish/)).toBeTruthy();
  await fireEvent.press(await screen.findByLabelText('Add Tofu Stir Fry to favorites'));
  expect(await screen.findByLabelText('Remove Tofu Stir Fry from favorites')).toBeTruthy();
  expect(await screen.findByText(/Ikenberry · today, lunch/)).toBeTruthy();
});

it('sets up Dining Dollars, logs a purchase, and undoes it', async () => {
  await renderWithStores(<DormScreen />);
  await fireEvent.changeText(await screen.findByLabelText('Balance'), '100');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText('$100.00 left')).toBeTruthy();
  expect(screen.getByText(/No purchases yet/)).toBeTruthy();

  await fireEvent.press(screen.getByText('Spent'));
  await fireEvent.changeText(screen.getByLabelText('Amount spent'), '6.50');
  await fireEvent.changeText(screen.getByLabelText('Where you spent it'), 'Caffeinator');
  await fireEvent.press(screen.getByText('Save purchase'));
  expect(await screen.findByText('$93.50 left')).toBeTruthy();
  expect(screen.getByText('Saved: $6.50 at Caffeinator')).toBeTruthy();

  await fireEvent.press(screen.getByText('Undo'));
  expect(await screen.findByText('$100.00 left')).toBeTruthy();
});

it("won't save a balance that isn't a number", async () => {
  await renderWithStores(<DormScreen />);
  await fireEvent.changeText(await screen.findByLabelText('Balance'), 'lots');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText('Enter an amount like 212.40.')).toBeTruthy();
});

it('starts the washer, adds 5 minutes, and stops it', async () => {
  await renderWithStores(<DormScreen />);
  await fireEvent.press(await screen.findByText('Washer · 32 min'));
  expect(await screen.findByText('Washer · 32 min left')).toBeTruthy();
  expect(screen.getByText(/^Done at /)).toBeTruthy();

  await fireEvent.press(screen.getByLabelText('Add 5 minutes to the washer'));
  expect(await screen.findByText('Washer · 37 min left')).toBeTruthy();

  await fireEvent.press(screen.getByLabelText('Stop the washer'));
  expect(await screen.findByText('Washer · 32 min')).toBeTruthy();
  expect(screen.queryByText(/Washer · \d+ min left/)).toBeNull();
});

it('remembers a different cycle length', async () => {
  await renderWithStores(<DormScreen />);
  await fireEvent.press(await screen.findByLabelText('Dryer 75 minutes'));
  expect(await screen.findByText('Dryer · 75 min')).toBeTruthy();
});

it('shows the front desk and marks a package waiting until it is picked up', async () => {
  await renderWithStores(<DormScreen />);
  expect(await screen.findByText(/^Front desk (open until 3 AM|opens at 6 AM)$/)).toBeTruthy();
  expect(screen.getByText('Add pickup hours for SDRP Package Station')).toBeTruthy();

  await fireEvent.press(screen.getByText('Package waiting'));
  expect(await screen.findByText(/^Package waiting since .* SDRP Package Station$/)).toBeTruthy();
  expect(screen.getByText(/Reminders need pickup hours/)).toBeTruthy();

  await fireEvent.press(screen.getByText('Picked up'));
  expect(await screen.findByText('Package waiting')).toBeTruthy();
  expect(screen.queryByText(/^Package waiting since/)).toBeNull();
});
