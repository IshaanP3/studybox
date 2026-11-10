import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { GlassCard } from '@/components/glass-card';
import { MiniRouteMap } from '@/components/mini-route-map';
import { Tag } from '@/components/tag';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { homeOrigin } from '@/hooks/use-commute-plan';
import { useCommuteRoute } from '@/hooks/use-commute-route';
import { useCurrentPosition } from '@/hooks/use-current-position';
import { useTheme } from '@/hooks/use-theme';
import { busLineLabel, chooseAfterMissing } from '@/lib/commute';
import { formatClockTime } from '@/lib/format';
import type { CommuteRoute } from '@/lib/google-routes';
import { placeDestination, type SavedPlace } from '@/lib/places';
import type { PlannerSettings } from '@/lib/schedule';

/** The next-buses lookup is redone this often while a place is open. */
const BUS_REFRESH_MS = 5 * 60_000;

/** Every bus option Google gave, with the route itself as the only one if it gave no list. */
function busOptionsOf(route: CommuteRoute): CommuteRoute[] {
  return (route.options.length > 0 ? route.options : [route]).filter(
    (option) => option.rides.length > 0,
  );
}

/**
 * "Go somewhere" on the Day tab: a button for each saved place. Tapping one shows the walk and
 * the soonest bus from where you are now (or home if location is off), marks the faster one,
 * and maps it.
 */
export function GoSomewhereCard({
  places,
  settings,
  now,
}: {
  places: SavedPlace[];
  settings: PlannerSettings;
  now: Date;
}) {
  const theme = useTheme();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = places.find((place) => place.id === selectedId) ?? null;

  return (
    <GlassCard style={styles.card}>
      <View style={styles.header}>
        <SymbolView name="mappin.and.ellipse" size={18} tintColor={theme.textSecondary} />
        <ThemedText type="smallBold" accessibilityRole="header">
          Go somewhere
        </ThemedText>
      </View>
      {places.length === 0 ? (
        <Pressable
          onPress={() => router.navigate('/settings')}
          accessibilityRole="link"
          style={({ pressed }) => pressed && styles.pressed}>
          <ThemedText type="small" style={{ color: theme.accent }}>
            Add places like the ARC in Settings to see walk and bus times to them.
          </ThemedText>
        </Pressable>
      ) : (
        <View style={styles.chips}>
          {places.map((place) => {
            const isSelected = place.id === selectedId;
            return (
              <Pressable
                key={place.id}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => undefined);
                  setSelectedId(isSelected ? null : place.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityHint={`Shows walk and bus times to ${place.name}`}
                style={[
                  styles.chip,
                  { borderColor: theme.accent },
                  isSelected && { backgroundColor: theme.accent },
                ]}>
                <ThemedText
                  type="smallBold"
                  style={{ color: isSelected ? theme.onAccent : theme.accent }}>
                  {place.name}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
      )}
      {selected !== null && <TripToPlace place={selected} settings={settings} now={now} />}
    </GlassCard>
  );
}

function TripToPlace({
  place,
  settings,
  now,
}: {
  place: SavedPlace;
  settings: PlannerSettings;
  now: Date;
}) {
  const position = useCurrentPosition(true);
  const hasHome = settings.homePlace !== null || settings.homeAddress.trim() !== '';
  const fromHere = position.status === 'ready';
  // Wait for the location so the routes are only looked up once.
  const origin =
    position.status === 'loading'
      ? null
      : fromHere
        ? position.coordinate
        : hasHome
          ? homeOrigin(settings)
          : null;
  const destination = placeDestination(place);
  const walk = useCommuteRoute(origin === null ? null : { origin, destination, mode: 'walk' });
  const bus = useCommuteRoute(
    origin === null
      ? null
      : {
          origin,
          destination,
          mode: 'bus',
          departAt: new Date(Math.floor(now.getTime() / BUS_REFRESH_MS) * BUS_REFRESH_MS),
        },
  );

  if (position.status === 'loading') {
    return <Status label="Finding where you are…" busy />;
  }
  if (origin === null) {
    return (
      <Status label="Turn on location for Expo Go, or add your home in Settings, to plan this trip." />
    );
  }
  if (walk.routeState.status === 'loading' || bus.routeState.status === 'loading') {
    return <Status label={`Planning your trip to ${place.name}…`} busy />;
  }
  if (walk.routeState.status !== 'ready') {
    const message =
      walk.routeState.status === 'error' ? walk.routeState.message : 'Google Maps isn’t set up.';
    return <Status label={`Couldn’t plan the trip: ${message}`} />;
  }

  const walkRoute = walk.routeState.route;
  const options = bus.routeState.status === 'ready' ? busOptionsOf(bus.routeState.route) : [];
  const scheduled = (option: CommuteRoute) => option.rides[0].departsAt;
  const soonestBus = chooseAfterMissing(options, null, now, scheduled);
  const fastest = chooseAfterMissing(options, walkRoute.minutes, now, scheduled);
  const busWins = fastest?.kind === 'bus';
  const walkArrive = new Date(now.getTime() + walkRoute.minutes * 60_000);
  const shownRoute = busWins && soonestBus?.kind === 'bus' ? soonestBus.option : walkRoute;

  return (
    <View style={styles.trip}>
      <Option
        icon="figure.walk"
        title={`Walk · ${walkRoute.minutes} min`}
        detail={`Arrive ${formatClockTime(walkArrive)}`}
        fastest={!busWins}
      />
      {soonestBus?.kind === 'bus' ? (
        <Option
          icon="bus"
          title={`${busLineLabel(soonestBus.option.rides[0])} at ${formatClockTime(soonestBus.option.rides[0].departsAt)}`}
          detail={`From ${soonestBus.option.rides[0].departureStop} · arrive ${formatClockTime(soonestBus.arriveAt)}`}
          fastest={busWins}
        />
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          No bus helps right now.
        </ThemedText>
      )}
      <MiniRouteMap
        route={shownRoute}
        startLabel={fromHere ? 'You' : 'Home'}
        endLabel={place.name}
      />
      <ThemedText type="small" themeColor="textSecondary">
        From {fromHere ? 'where you are' : 'home (location is off)'} · scheduled bus times
      </ThemedText>
    </View>
  );
}

function Option({
  icon,
  title,
  detail,
  fastest,
}: {
  icon: 'figure.walk' | 'bus';
  title: string;
  detail: string;
  fastest: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.option}>
      <SymbolView name={icon} size={20} tintColor={fastest ? theme.text : theme.textSecondary} />
      <View style={styles.flex}>
        <ThemedText type="smallBold">{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {detail}
        </ThemedText>
      </View>
      {fastest && <Tag label="Fastest" tone="success" />}
    </View>
  );
}

function Status({ label, busy = false }: { label: string; busy?: boolean }) {
  return (
    <View style={styles.option}>
      {busy && <ActivityIndicator />}
      <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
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
  trip: {
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
  },
  pressed: {
    opacity: 0.6,
  },
});
