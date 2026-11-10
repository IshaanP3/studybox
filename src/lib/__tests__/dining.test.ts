import {
  describeMeal,
  describeServing,
  DINING_HALLS,
  dishKey,
  favoritesAlert,
  favoritesOnDay,
  findFavorites,
  formatDistance,
  hallsByDistance,
  mealToShow,
  menuForMeal,
  type MenuRow,
  parseHours,
} from '@/lib/dining';

/** The schedule table as University Housing's menus page has it (trimmed to a few rows). */
const HOURS_HTML = `
<div><table id="sTable">
  <thead><tr><th>DiningOptionID</th><th>Date</th><th>Day</th><th>Time Period</th>
  <th>Start24</th><th>End24</th><th>Start</th><th>End</th></tr></thead>
  <tbody>
    <tr> <td>3</td> <td>2026-10-27</td> <td>Tuesday</td> <td>Lunch</td>
      <td>10:30</td> <td>14:00</td> <td>10:30 AM</td> <td>2:00 PM</td> </tr>
    <tr> <td>3</td> <td>2026-10-27</td> <td>Tuesday</td> <td>Breakfast</td>
      <td>7:00</td> <td>10:00</td> <td>7:00 AM</td> <td>10:00 AM</td> </tr>
    <tr> <td>3</td> <td>2026-10-27</td> <td>Tuesday</td> <td>Dinner</td>
      <td>16:30</td> <td>20:00</td> <td>4:30 PM</td> <td>8:00 PM</td> </tr>
    <tr> <td>3</td> <td>2026-10-28</td> <td>Wednesday</td> <td>Breakfast</td>
      <td>7:00</td> <td>10:00</td> <td>7:00 AM</td> <td>10:00 AM</td> </tr>
    <tr> <td>1</td> <td>2026-10-27</td> <td>Tuesday</td> <td>Light Lunch</td>
      <td>13:30</td> <td>15:00</td> <td>1:30 PM</td> <td>3:00 PM</td> </tr>
  </tbody>
</table></div>`;

const at = (day: number, hours: number, minutes = 0) => new Date(2026, 9, day, hours, minutes);

describe('parseHours', () => {
  it('reads every meal with its hall and local times, earliest first', () => {
    const periods = parseHours(HOURS_HTML);
    expect(periods.map(({ hallId, name }) => `${hallId} ${name}`)).toEqual([
      '3 Breakfast',
      '3 Lunch',
      '1 Light Lunch',
      '3 Dinner',
      '3 Breakfast',
    ]);
    expect(periods[1].startsAt).toEqual(at(27, 10, 30));
    expect(periods[1].endsAt).toEqual(at(27, 14));
  });

  it('finds nothing in a page without the table', () => {
    expect(parseHours('<html><body>Down for maintenance</body></html>')).toEqual([]);
  });
});

describe('mealToShow', () => {
  const periods = parseHours(HOURS_HTML);

  it('shows the meal being served now', () => {
    const meal = mealToShow(periods, 3, at(27, 12));
    expect(meal?.name).toBe('Lunch');
    expect(describeMeal(meal, at(27, 12))).toBe('Lunch until 2:00 PM');
  });

  it('shows the next meal between meals', () => {
    const meal = mealToShow(periods, 3, at(27, 15));
    expect(describeMeal(meal, at(27, 15))).toBe('Dinner at 4:30 PM');
  });

  it("shows tomorrow's breakfast after the last meal", () => {
    const meal = mealToShow(periods, 3, at(27, 21));
    expect(describeMeal(meal, at(27, 21))).toBe('Breakfast tomorrow at 7:00 AM');
  });

  it('says so when a hall has nothing left this week', () => {
    expect(describeMeal(mealToShow(periods, 2, at(27, 12)), at(27, 12))).toBe(
      'No hours posted this week',
    );
  });
});

function row(extra: Partial<MenuRow>): MenuRow {
  return {
    Meal: 'Lunch',
    ServingUnit: 'Grillworks',
    Course: 'Entrees',
    CourseSort: 4,
    FormalName: 'Cheeseburger',
    Traits: 'Gluten,Milk,Wheat,',
    ...extra,
  };
}

describe('menuForMeal', () => {
  const rows = [
    row({ FormalName: 'Cheeseburger' }),
    row({ Course: 'Breads', CourseSort: 2, FormalName: 'Brioche Bun' }),
    row({ ServingUnit: 'Latitude', FormalName: 'Black Bean Tacos', Traits: 'Corn,Vegan,' }),
    row({ FormalName: 'Cheeseburger' }),
    row({ Meal: 'Dinner', FormalName: 'Meatloaf' }),
    row({ ServingUnit: null, Course: 'Salads', CourseSort: 9, FormalName: 'Garden Salad' }),
  ];

  it('groups one meal by station, then course in menu order, each dish once', () => {
    const stations = menuForMeal(rows, 'Lunch', 'ISR');
    expect(stations.map((station) => station.name)).toEqual(['Grillworks', 'Latitude', 'ISR']);
    expect(stations[0].courses.map((course) => course.name)).toEqual(['Breads', 'Entrees']);
    expect(stations[0].courses[1].items.map((item) => item.name)).toEqual(['Cheeseburger']);
  });

  it('separates diets from allergens', () => {
    const [, latitude] = menuForMeal(rows, 'Lunch', 'ISR');
    expect(latitude.courses[0].items[0]).toEqual({
      name: 'Black Bean Tacos',
      diets: ['Vegan'],
      contains: ['Corn'],
    });
  });

  it('is empty for a meal with no dishes listed', () => {
    expect(menuForMeal(rows, 'Breakfast', 'ISR')).toEqual([]);
  });
});

describe('hallsByDistance', () => {
  it('puts the closest hall first', () => {
    // Siebel Center is a few blocks from ISR and much farther from Ikenberry and PAR.
    const siebel = { latitude: 40.1138, longitude: -88.2249 };
    const ranked = hallsByDistance(siebel);
    expect(ranked[0].hall.name).toBe('ISR');
    expect(ranked.at(-1)?.hall.name).toBe('PAR');
    expect(formatDistance(ranked[0].meters ?? 0)).toBe('0.3 mi');
  });

  it('keeps the usual order without a location', () => {
    expect(hallsByDistance(null).map(({ hall, meters }) => [hall.id, meters])).toEqual(
      DINING_HALLS.map((hall) => [hall.id, null]),
    );
  });
});

describe('favorites', () => {
  const periods = parseHours(HOURS_HTML);
  const isrTuesday = {
    hallId: 3,
    day: new Date(2026, 9, 27),
    rows: [
      row({ Meal: 'Lunch', FormalName: 'Chicken  Tenders ' }),
      row({ Meal: 'Lunch', ServingUnit: 'Latitude', FormalName: 'Chicken Tenders' }),
      row({ Meal: 'Dinner', FormalName: 'chicken tenders' }),
      row({ Meal: 'Lunch', FormalName: 'Meatloaf' }),
    ],
  };

  it('matches a starred dish by name, ignoring spacing and capitals', () => {
    expect(dishKey('  Chicken   TENDERS ')).toBe('chicken tenders');
  });

  it('lists each upcoming meal serving a favorite once, soonest first', () => {
    const servings = findFavorites([isrTuesday], periods, ['Chicken Tenders'], at(27, 9));
    expect(servings.map((serving) => describeServing(serving, at(27, 9)))).toEqual([
      'ISR · today, lunch',
      'ISR · today, dinner',
    ]);
    expect(servings[0].dish).toBe('Chicken  Tenders');
  });

  it('leaves out meals that are over', () => {
    const servings = findFavorites([isrTuesday], periods, ['Chicken Tenders'], at(27, 15));
    expect(servings.map((serving) => serving.meal.name)).toEqual(['Dinner']);
  });

  it('names the day for meals later in the week', () => {
    const servings = findFavorites([isrTuesday], periods, ['Chicken Tenders'], at(26, 12));
    expect(describeServing(servings[0], at(26, 12))).toBe('ISR · tomorrow, lunch');
  });
});

describe('favorites alert', () => {
  const periods = parseHours(HOURS_HTML);
  const menus = [
    {
      hallId: 3,
      day: new Date(2026, 9, 27),
      rows: [row({ Meal: 'Dinner', FormalName: 'Chicken Tenders' })],
    },
  ];
  const lines = favoritesOnDay(
    findFavorites(menus, periods, ['chicken tenders'], at(27, 8)),
    at(27, 8),
  );

  it("says which favorite is on today's menu, at 9 AM", () => {
    expect(lines).toEqual(['Chicken Tenders at ISR for dinner']);
    expect(favoritesAlert(lines, at(27, 8))).toEqual({
      id: 'leave-favorites-2026-10-27',
      at: at(27, 9),
      title: 'Chicken Tenders at ISR for dinner today',
      body: 'One of your starred dishes is on the menu.',
    });
  });

  it('is skipped on days with no favorites', () => {
    expect(favoritesAlert(favoritesOnDay([], at(28, 8)), at(28, 8))).toBeNull();
  });
});
