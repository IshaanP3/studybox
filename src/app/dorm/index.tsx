import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { type ReactElement, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  type RefreshControlProps,
  StyleSheet,
  View,
} from 'react-native';

import { DayPicker } from '@/components/day-picker';
import { DiningDollarsCard } from '@/components/dining-dollars-card';
import { FavoritesCard } from '@/components/favorites-card';
import { GlassCard } from '@/components/glass-card';
import { HallCard } from '@/components/hall-card';
import { LaundryCard } from '@/components/laundry-card';
import { Screen } from '@/components/screen';
import { LoadingCard, MessageCard } from '@/components/status-card';
import { Tag } from '@/components/tag';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useClock } from '@/hooks/use-clock';
import { type DiningOrigin, useDiningHours, useDiningOrigin } from '@/hooks/use-dining';
import { useLiveQuery } from '@/hooks/use-live-query';
import { useTheme } from '@/hooks/use-theme';
import {
  describeMeal,
  type DiningHall,
  fetchMenu,
  formatDistance,
  hallsByDistance,
  type MealPeriod,
  mealsOn,
  mealToShow,
  menuForMeal,
  type MenuStation,
} from '@/lib/dining';
import { formatClockTime, formatLongDate } from '@/lib/format';
import { dayKey } from '@/lib/prep-time';
import { startOfDay } from '@/lib/schedule';
import { useFavorites } from '@/state/favorites-context';

/** The clock ticks this often, so "open" and "until" stay current. */
const CLOCK_TICK_MS = 60_000;

/**
 * The Dorm tab, starting with dining: every hall's menus, halls nearest first, then a day, a
 * meal, and its stations.
 */
export default function DormScreen() {
  const now = useClock(CLOCK_TICK_MS);
  const origin = useDiningOrigin();
  const [refreshCount, setRefreshCount] = useState(0);
  const hours = useDiningHours(refreshCount);
  const refreshControl = (
    <RefreshControl refreshing={false} onRefresh={() => setRefreshCount((count) => count + 1)} />
  );

  if (hours.status === 'loading' || hours.status === 'idle' || origin.from === 'loading') {
    return (
      <Screen title="Dorm" nativeTitle>
        <LoadingCard label="Loading dining halls…" />
      </Screen>
    );
  }
  if (hours.status === 'error') {
    return (
      <Screen title="Dorm" nativeTitle refreshControl={refreshControl}>
        <MessageCard
          tone="error"
          icon="exclamationmark.triangle"
          title="Couldn’t load dining hours"
          message={hours.message}
          details="Dining hours and menus come from University Housing's website. Check your connection and try again."
          actionLabel="Try again"
          onAction={() => setRefreshCount((count) => count + 1)}
        />
      </Screen>
    );
  }
  return (
    <DiningContent
      periods={hours.data}
      origin={origin}
      now={now}
      refreshCount={refreshCount}
      refreshControl={refreshControl}
    />
  );
}

function DiningContent({
  periods,
  origin,
  now,
  refreshCount,
  refreshControl,
}: {
  periods: MealPeriod[];
  origin: Exclude<DiningOrigin, { from: 'loading' }>;
  now: Date;
  refreshCount: number;
  refreshControl: ReactElement<RefreshControlProps>;
}) {
  const ranked = hallsByDistance(origin.from === 'none' ? null : origin.coordinate);
  // Null means "the closest hall" and "whatever it's serving now or next", until you pick.
  const [chosenHallId, setChosenHallId] = useState<number | null>(null);
  const [chosenDay, setChosenDay] = useState<Date | null>(null);
  const [chosenMeal, setChosenMeal] = useState<string | null>(null);

  const hall = ranked.find(({ hall }) => hall.id === chosenHallId)?.hall ?? ranked[0].hall;
  const upcoming = mealToShow(periods, hall.id, now);
  const day = chosenDay ?? startOfDay(upcoming?.startsAt ?? now);
  const meals = mealsOn(periods, hall.id, day);
  const meal =
    meals.find((period) => period.name === chosenMeal) ??
    (upcoming !== null && dayKey(upcoming.startsAt) === dayKey(day) ? upcoming : meals[0]) ??
    null;

  return (
    <Screen title="Dorm" nativeTitle refreshControl={refreshControl}>
      <FavoritesCard periods={periods} now={now} refreshCount={refreshCount} />
      <DiningDollarsCard now={now} />
      <LaundryCard />
      <HallCard />
      <HallList
        ranked={ranked}
        periods={periods}
        selected={hall}
        origin={origin}
        now={now}
        onSelect={(id) => {
          setChosenHallId(id);
          setChosenMeal(null);
        }}
      />
      <DayPicker
        now={now}
        selected={day}
        busyDays={(date) => mealsOn(periods, hall.id, date).length > 0}
        onSelect={(date) => {
          setChosenDay(date);
          setChosenMeal(null);
        }}
      />
      {meals.length === 0 ? (
        <MessageCard
          icon="tray"
          title={`${hall.name} is closed`}
          message={`No meals listed for ${formatLongDate(day)}.`}
          details="University Housing posts hours for the coming week. Pick another day or hall."
        />
      ) : (
        <>
          <MealChips
            meals={meals}
            selected={meal}
            now={now}
            onSelect={(name) => setChosenMeal(name)}
          />
          {meal !== null && (
            <MealMenu hall={hall} day={day} meal={meal} refreshCount={refreshCount} />
          )}
        </>
      )}
    </Screen>
  );
}

function HallList({
  ranked,
  periods,
  selected,
  origin,
  now,
  onSelect,
}: {
  ranked: { hall: DiningHall; meters: number | null }[];
  periods: MealPeriod[];
  selected: DiningHall;
  origin: Exclude<DiningOrigin, { from: 'loading' }>;
  now: Date;
  onSelect: (hallId: number) => void;
}) {
  const theme = useTheme();
  const note = {
    you: 'Nearest to where you are first.',
    home: 'Nearest to home first (location is off).',
    none: 'Turn on location for Expo Go to see which hall is closest.',
  }[origin.from];
  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" accessibilityRole="header">
        Dining halls
      </ThemedText>
      {ranked.map(({ hall, meters }, index) => {
        const isSelected = hall.id === selected.id;
        const meal = mealToShow(periods, hall.id, now);
        const isOpen = meal !== null && meal.startsAt <= now;
        return (
          <Pressable
            key={hall.id}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              onSelect(hall.id);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            accessibilityHint={`Shows ${hall.fullName}'s menu`}
            style={({ pressed }) => [
              styles.hall,
              { borderColor: isSelected ? theme.accent : theme.border },
              pressed && styles.pressed,
            ]}>
            <View style={styles.flex}>
              <View style={styles.row}>
                <ThemedText type="smallBold" style={styles.shrink}>
                  {hall.fullName}
                </ThemedText>
                {index === 0 && meters !== null && <Tag label="Closest" tone="neutral" />}
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {meters === null ? '' : `${formatDistance(meters)} · `}
                {describeMeal(meal, now)}
              </ThemedText>
            </View>
            {isOpen && <Tag label="Open" tone="success" />}
            {isSelected && <SymbolView name="checkmark" size={16} tintColor={theme.accent} />}
          </Pressable>
        );
      })}
      <ThemedText type="small" themeColor="textSecondary">
        {note}
      </ThemedText>
    </GlassCard>
  );
}

function MealChips({
  meals,
  selected,
  now,
  onSelect,
}: {
  meals: MealPeriod[];
  selected: MealPeriod | null;
  now: Date;
  onSelect: (name: string) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.chips}>
      {meals.map((meal) => {
        const isSelected = meal.name === selected?.name;
        const isOver = meal.endsAt <= now;
        return (
          <Pressable
            key={meal.name}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              onSelect(meal.name);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={`${meal.name}, ${formatClockTime(meal.startsAt)} to ${formatClockTime(meal.endsAt)}`}
            style={[
              styles.chip,
              { borderColor: theme.accent },
              isSelected && { backgroundColor: theme.accent },
              isOver && !isSelected && styles.over,
            ]}>
            <ThemedText
              type="smallBold"
              style={{ color: isSelected ? theme.onAccent : theme.accent }}>
              {meal.name}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

function MealMenu({
  hall,
  day,
  meal,
  refreshCount,
}: {
  hall: DiningHall;
  day: Date;
  meal: MealPeriod;
  refreshCount: number;
}) {
  const menu = useLiveQuery(`dining-menu-${hall.id}-${dayKey(day)}-${refreshCount}`, () =>
    fetchMenu(hall.id, day),
  );
  const hoursLine = `${meal.name} · ${formatClockTime(meal.startsAt)}–${formatClockTime(meal.endsAt)}`;

  if (menu.status === 'loading' || menu.status === 'idle') {
    return <LoadingCard label={`Loading ${hall.name}'s ${meal.name.toLowerCase()} menu…`} />;
  }
  if (menu.status === 'error') {
    return (
      <MessageCard
        tone="error"
        icon="exclamationmark.triangle"
        title="Couldn’t load the menu"
        message={menu.message}
        details="Pull down to try again."
      />
    );
  }
  const stations = menuForMeal(menu.data, meal.name, hall.name);
  if (stations.length === 0) {
    return (
      <MessageCard
        icon="tray"
        title="No menu posted yet"
        message={`${hoursLine} at ${hall.name}.`}
        details="University Housing hasn't listed this meal's dishes. Menus for later days often appear closer to the day."
      />
    );
  }
  return (
    <>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {hoursLine} · {stations.length} {stations.length === 1 ? 'station' : 'stations'}
      </ThemedText>
      {stations.map((station) => (
        <StationCard key={station.name} station={station} />
      ))}
    </>
  );
}

function StationCard({ station }: { station: MenuStation }) {
  const theme = useTheme();
  const { isFavorite, toggle } = useFavorites();
  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" accessibilityRole="header">
        {station.name}
      </ThemedText>
      {station.courses.map((course) => (
        <View key={course.name} style={styles.course}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.courseName}>
            {course.name.toUpperCase()}
          </ThemedText>
          {course.items.map((item) => (
            <View key={item.name} style={styles.item}>
              <View style={styles.itemLine}>
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => undefined);
                    toggle(item.name).catch(() => undefined);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isFavorite(item.name)
                      ? `Remove ${item.name} from favorites`
                      : `Add ${item.name} to favorites`
                  }
                  hitSlop={10}
                  style={({ pressed }) => pressed && styles.pressed}>
                  <SymbolView
                    name={isFavorite(item.name) ? 'star.fill' : 'star'}
                    size={18}
                    tintColor={isFavorite(item.name) ? theme.accent : theme.textSecondary}
                  />
                </Pressable>
                <ThemedText style={styles.shrink}>{item.name}</ThemedText>
                {item.diets.map((diet) => (
                  <Tag key={diet} label={diet} tone="success" />
                ))}
              </View>
              {item.contains.length > 0 && (
                <ThemedText type="small" themeColor="textSecondary">
                  Contains {item.contains.join(', ')}
                </ThemedText>
              )}
            </View>
          ))}
        </View>
      ))}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  hall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 56,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: Spacing.three,
    borderWidth: 1.5,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  over: {
    opacity: 0.5,
  },
  course: {
    gap: Spacing.one,
    marginTop: Spacing.one,
  },
  courseName: {
    letterSpacing: 0.5,
  },
  item: {
    gap: Spacing.half,
    paddingVertical: Spacing.half,
  },
  itemLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
  },
  shrink: {
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.6,
  },
});
