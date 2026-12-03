import * as Location from 'expo-location';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import MapView, { Marker, type Region } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FollowStepCard } from '@/components/follow-step-card';
import { GlassCard } from '@/components/glass-card';
import { RouteLines } from '@/components/route-lines';
import { ThemedText } from '@/components/themed-text';
import { Spacing, TabBarHeight } from '@/constants/theme';
import { useClock } from '@/hooks/use-clock';
import { type TripTarget, useCommutePlan, useTripTarget } from '@/hooks/use-commute-plan';
import { useFollowedBus } from '@/hooks/use-followed-bus';
import { hasMtdKey, useBusLocations, useBusStops, useDepartures } from '@/hooks/use-mtd';
import { useTheme } from '@/hooks/use-theme';
import { busLineLabel, leaveTimeForRoute } from '@/lib/commute';
import {
  advanceStage,
  boardingRide,
  busStatusFor,
  describeFollowStep,
  type FollowedTrip,
  stopsBetween,
} from '@/lib/follow-trip';
import { formatClockTime } from '@/lib/format';
import type { CommuteRoute } from '@/lib/google-routes';
import { type BusLocation, type BusStop, nearestStops } from '@/lib/mtd';
import type { LatLng } from '@/lib/polyline';
import { tripMeetings } from '@/lib/places';
import { chooseTrip, DEFAULT_SETTINGS, type PlannerSettings } from '@/lib/schedule';
import { examEvents } from '@/lib/todos';
import { useFollowTrip } from '@/state/follow-trip-context';
import { usePlanner } from '@/state/planner-context';
import { useTodos } from '@/state/todo-context';

const CAMPUS_REGION: Region = {
  latitude: 40.1075,
  longitude: -88.2272,
  latitudeDelta: 0.035,
  longitudeDelta: 0.035,
};
/** Stops only appear once zoomed in to a few blocks, so the map isn't buried in pins. */
const STOPS_VISIBLE_BELOW_DELTA = 0.02;
const MAX_VISIBLE_STOPS = 40;
/** While following a bus, its countdown and steps update this often; otherwise once a minute. */
const FOLLOW_TICK_MS = 15_000;
const IDLE_TICK_MS = 60_000;

export default function MapScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const mapRef = useRef<MapView>(null);
  const { trip, stage, setStage, stop } = useFollowTrip();
  const now = useClock(trip === null ? IDLE_TICK_MS : FOLLOW_TICK_MS);
  const [position, setPosition] = useState<LatLng | null>(null);
  // Dragging the map stops it following you, for that trip, until "Follow me".
  const [pausedFor, setPausedFor] = useState<FollowedTrip | null>(null);
  const followingYou = trip !== null && pausedFor !== trip;
  const { state } = usePlanner();
  const { state: todoState } = useTodos();
  const [region, setRegion] = useState(CAMPUS_REGION);
  const [selectedStop, setSelectedStop] = useState<BusStop | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);

  const buses = useBusLocations(isFocused);
  const stops = useBusStops();

  useEffect(() => {
    Location.requestForegroundPermissionsAsync().then(
      ({ granted }) => setLocationDenied(!granted),
      () => setLocationDenied(true),
    );
  }, []);

  const exams = todoState.status === 'ready' ? examEvents(todoState.todos) : [];
  const settings = state.status === 'ready' ? state.settings : DEFAULT_SETTINGS;
  // The same trip the Day tab shows: from home in the morning, from here between classes.
  const upcomingTrip =
    state.status === 'ready'
      ? chooseTrip(tripMeetings(state.classes, state.places), new Date(), exams, state.semester)
      : { kind: 'none' as const };
  const { target } = useTripTarget(upcomingTrip, settings);
  // No class at all, or the next one has no building: either way the Classes tab fixes it.
  const classNeedsFixing = target === null || target.meeting.building.trim() === '';
  const canPlanTrip =
    target !== null &&
    !classNeedsFixing &&
    (target.fromCurrentLocation || settings.homeAddress.trim() !== '');

  const visibleStops =
    stops.status === 'ready' && region.latitudeDelta < STOPS_VISIBLE_BELOW_DELTA
      ? nearestStops(stops.data, region, region.latitudeDelta * 55_000, MAX_VISIBLE_STOPS)
      : [];

  // From the Day tab's "N stops away": highlight that bus and frame it with your stop.
  const { focusVehicle, stopLat, stopLng } = useLocalSearchParams<{
    focusVehicle?: string;
    stopLat?: string;
    stopLng?: string;
  }>();
  const focusedBus =
    buses.status === 'ready' && focusVehicle
      ? buses.data.find((bus) => bus.vehicleId === focusVehicle)
      : undefined;

  // Following a bus from the Day tab: that bus's whole trip, step by step.
  const followed = useFollowedBus(trip?.route ?? null, now);
  const followedBusLocation =
    (buses.status === 'ready' && followed.vehicleId !== null
      ? buses.data.find((bus) => bus.vehicleId === followed.vehicleId)?.coordinate
      : undefined) ?? followed.liveLocation;
  const highlightedVehicle = trip === null ? focusVehicle : followed.vehicleId;
  const getOffAt = trip === null ? null : (boardingRide(trip.route)?.getOffAt ?? null);
  const step =
    trip === null
      ? null
      : describeFollowStep({
          trip,
          stage,
          departsAt: followed.departsAt,
          busStatus: busStatusFor(followedBusLocation, followed.shape, followed.stopId),
          stopsLeft:
            stage === 'on-bus' && followed.shape !== null && position !== null && getOffAt !== null
              ? stopsBetween(followed.shape, position, getOffAt)
              : null,
          now,
        });
  const framedFor = useRef<string | null>(null);
  useEffect(() => {
    const key = `${focusVehicle}|${stopLat}|${stopLng}`;
    if (focusedBus === undefined || framedFor.current === key) {
      return;
    }
    framedFor.current = key;
    const stop = { latitude: Number(stopLat), longitude: Number(stopLng) };
    const points = [focusedBus.coordinate];
    if (Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude)) {
      points.push(stop);
    }
    mapRef.current?.fitToCoordinates(points, {
      edgePadding: {
        top: insets.top + 220,
        right: 64,
        bottom: TabBarHeight + insets.bottom + 64,
        left: 64,
      },
      animated: true,
    });
  }, [focusedBus, focusVehicle, stopLat, stopLng, insets.top, insets.bottom]);

  const fitRoute = (route: CommuteRoute) =>
    mapRef.current?.fitToCoordinates(
      route.segments.flatMap((segment) => segment.points),
      {
        edgePadding: {
          top: insets.top + 200,
          right: 48,
          bottom: TabBarHeight + insets.bottom + 48,
          left: 48,
        },
        animated: true,
      },
    );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={CAMPUS_REGION}
        showsUserLocation
        followsUserLocation={followingYou}
        onPanDrag={() => trip !== null && setPausedFor(trip)}
        onUserLocationChange={(event) => {
          const coordinate = event.nativeEvent.coordinate;
          if (coordinate === undefined) {
            return;
          }
          const here = { latitude: coordinate.latitude, longitude: coordinate.longitude };
          setPosition(here);
          if (trip !== null) {
            const next = advanceStage(stage, {
              route: trip.route,
              position: here,
              busLocation: followedBusLocation,
            });
            if (next !== stage) {
              setStage(next);
            }
          }
        }}
        showsPointsOfInterests={false}
        onRegionChangeComplete={setRegion}
        onPress={(event) => {
          // Tapping a marker also reports a map press; only a tap on empty map closes the stop.
          if (event.nativeEvent.action !== 'marker-press') {
            setSelectedStop(null);
          }
        }}>
        {trip !== null && (
          <RouteLines route={trip.route} startLabel={trip.startLabel} endLabel={trip.building} />
        )}
        {trip === null && canPlanTrip && (
          <RouteOverlay
            target={target}
            settings={settings}
            onRouteReady={(route) => {
              // Opening the map for one bus keeps it framed on that bus instead.
              if (!focusVehicle) {
                fitRoute(route);
              }
            }}
          />
        )}
        {visibleStops.map((stop) => (
          <Marker
            key={stop.id}
            coordinate={stop.coordinate}
            title={stop.name}
            onPress={() => setSelectedStop(stop)}
            tracksViewChanges={false}>
            <View style={[styles.stopDot, { borderColor: theme.textSecondary }]} />
          </Marker>
        ))}
        {buses.status === 'ready' &&
          buses.data.map((bus) => (
            <BusMarker
              key={bus.vehicleId}
              bus={bus}
              highlighted={bus.vehicleId === highlightedVehicle}
            />
          ))}
      </MapView>

      <View
        style={[styles.topOverlay, { paddingTop: insets.top + Spacing.two }]}
        pointerEvents="box-none">
        {trip !== null && step !== null ? (
          <>
            <FollowStepCard
              stage={stage}
              title={step.title}
              detail={step.detail}
              onBoarded={() => setStage('on-bus')}
              onEnd={() => {
                stop();
                setPausedFor(null);
              }}
            />
            {!followingYou && (
              <Pressable
                onPress={() => setPausedFor(null)}
                accessibilityRole="button"
                accessibilityHint="Keeps the map centered on you as you move"
                style={({ pressed }) => [styles.followMe, pressed && styles.pressed]}>
                <GlassCard style={styles.followMeCard}>
                  <SymbolView name="location.fill" size={16} tintColor={theme.accent} />
                  <ThemedText type="smallBold" style={{ color: theme.accent }}>
                    Follow me
                  </ThemedText>
                </GlassCard>
              </Pressable>
            )}
          </>
        ) : canPlanTrip ? (
          <TripSummary target={target} settings={settings} onRecenter={fitRoute} />
        ) : (
          <GlassCard>
            <ThemedText type="smallBold">No trip to show yet</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {classNeedsFixing
                ? target === null
                  ? 'Add a class to see your route here.'
                  : `${target.meeting.name} has no location. Add its building to see your route.`
                : 'Add a class and your home address to see your route here.'}
            </ThemedText>
            <Pressable
              onPress={() => router.navigate(classNeedsFixing ? '/classes' : '/settings')}
              accessibilityRole="button">
              <ThemedText type="smallBold" style={{ color: theme.accent }}>
                {classNeedsFixing ? 'Open Classes' : 'Open Settings'}
              </ThemedText>
            </Pressable>
          </GlassCard>
        )}
        <LiveStatus
          busesStatus={buses.status}
          busCount={buses.status === 'ready' ? buses.data.length : 0}
          locationDenied={locationDenied}
          zoomedOut={region.latitudeDelta >= STOPS_VISIBLE_BELOW_DELTA}
        />
      </View>

      {selectedStop !== null && (
        <View
          style={[
            styles.bottomOverlay,
            { paddingBottom: insets.bottom + TabBarHeight + Spacing.two },
          ]}>
          <DeparturesCard stop={selectedStop} onClose={() => setSelectedStop(null)} />
        </View>
      )}
    </View>
  );
}

function RouteOverlay({
  target,
  settings,
  onRouteReady,
}: {
  target: TripTarget;
  settings: PlannerSettings;
  onRouteReady: (route: CommuteRoute) => void;
}) {
  const { walk, bus } = useCommutePlan(target, settings);
  const routeState = settings.travelMode === 'bus' ? bus.routeState : walk.routeState;
  const route = routeState.status === 'ready' ? routeState.route : null;

  // Frame the whole trip once each time a new route arrives, not on every re-render.
  const frameRoute = useEffectEvent(onRouteReady);
  useEffect(() => {
    if (route !== null) {
      frameRoute(route);
    }
  }, [route]);

  if (route === null) {
    return null;
  }
  return (
    <RouteLines
      route={route}
      startLabel={target.fromCurrentLocation ? 'You' : 'Home'}
      endLabel={target.meeting.building}
    />
  );
}

function BusMarker({ bus, highlighted }: { bus: BusLocation; highlighted: boolean }) {
  return (
    <Marker
      coordinate={bus.coordinate}
      title={
        highlighted
          ? `Your bus: ${bus.shortName} ${bus.name}`.trim()
          : `${bus.shortName} ${bus.name}`.trim()
      }
      description={bus.headsign}
      tracksViewChanges={highlighted}
      zIndex={highlighted ? 10 : 1}
      anchor={{ x: 0.5, y: 0.5 }}>
      <View
        style={[
          styles.busPill,
          { backgroundColor: bus.color },
          highlighted && styles.busPillHighlighted,
        ]}>
        <SymbolView name="bus.fill" size={12} tintColor={bus.textColor} />
        <ThemedText style={[styles.busLabel, { color: bus.textColor }]}>{bus.shortName}</ThemedText>
      </View>
    </Marker>
  );
}

function TripSummary({
  target,
  settings,
  onRecenter,
}: {
  target: TripTarget;
  settings: PlannerSettings;
  onRecenter: (route: CommuteRoute) => void;
}) {
  const theme = useTheme();
  const { meeting: firstClass, classStartsAt, walk, bus } = useCommutePlan(target, settings);
  const mode = settings.travelMode;
  const routeState = mode === 'bus' ? bus.routeState : walk.routeState;

  if (routeState.status !== 'ready') {
    return (
      <GlassCard style={styles.summaryRow}>
        {routeState.status === 'loading' && <ActivityIndicator />}
        <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
          {routeState.status === 'loading'
            ? `Planning your trip to ${firstClass.building}…`
            : "Couldn't load your route. Check the Day tab for details."}
        </ThemedText>
      </GlassCard>
    );
  }

  const route = routeState.route;
  const leaveAt = leaveTimeForRoute(mode, route, classStartsAt, settings.bufferMinutes);
  const ride = route.rides[0];
  const headline =
    mode === 'bus' && ride !== undefined
      ? `${busLineLabel(ride)} at ${formatClockTime(ride.departsAt)} from ${ride.departureStop}`
      : `${route.minutes} min walk to ${firstClass.building}`;

  return (
    <GlassCard style={styles.summaryRow}>
      <SymbolView
        name={mode === 'bus' && ride !== undefined ? 'bus' : 'figure.walk'}
        size={24}
        tintColor={theme.accent}
      />
      <View style={styles.flex}>
        <ThemedText type="smallBold">{headline}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {leaveAt === null ? 'Walking is faster today' : `Leave by ${formatClockTime(leaveAt)}`} ·{' '}
          {firstClass.name} at {formatClockTime(classStartsAt)}
        </ThemedText>
      </View>
      <Pressable
        onPress={() => onRecenter(route)}
        accessibilityRole="button"
        accessibilityLabel="Show the whole route"
        hitSlop={8}
        style={styles.iconButton}>
        <SymbolView name="arrow.up.left.and.arrow.down.right" size={18} tintColor={theme.accent} />
      </Pressable>
    </GlassCard>
  );
}

function LiveStatus({
  busesStatus,
  busCount,
  locationDenied,
  zoomedOut,
}: {
  busesStatus: string;
  busCount: number;
  locationDenied: boolean;
  zoomedOut: boolean;
}) {
  const notes: string[] = [];
  if (!hasMtdKey) {
    notes.push('Add EXPO_PUBLIC_MTD_API_KEY to .env to see live buses.');
  } else if (busesStatus === 'loading') {
    notes.push('Finding buses…');
  } else if (busesStatus === 'error') {
    notes.push("Couldn't reach MTD. Buses will reappear when it's back.");
  } else if (busesStatus === 'ready') {
    notes.push(`${busCount} buses running · updates every 30 s`);
  }
  if (zoomedOut) {
    notes.push('Zoom in to see stops.');
  }
  if (locationDenied) {
    notes.push('Turn on location for Expo Go in Settings to see where you are.');
  }
  return (
    <GlassCard style={styles.statusCard}>
      <ThemedText type="small" themeColor="textSecondary">
        {notes.join('  ·  ')}
      </ThemedText>
    </GlassCard>
  );
}

function DeparturesCard({ stop, onClose }: { stop: BusStop; onClose: () => void }) {
  const theme = useTheme();
  const departures = useDepartures(stop.id);

  return (
    <GlassCard style={styles.departuresCard}>
      <View style={styles.summaryRow}>
        <View style={styles.flex}>
          <ThemedText type="smallBold" style={styles.stopName}>
            {stop.name}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Next departures · live
          </ThemedText>
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close departures"
          hitSlop={8}
          style={styles.iconButton}>
          <SymbolView name="xmark" size={16} tintColor={theme.textSecondary} />
        </Pressable>
      </View>

      {departures.status === 'loading' && <ActivityIndicator />}
      {departures.status === 'error' && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          Couldn&apos;t load departures: {departures.message}
        </ThemedText>
      )}
      {departures.status === 'ready' && departures.data.length === 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          No buses leave this stop in the next hour.
        </ThemedText>
      )}
      {departures.status === 'ready' && departures.data.length > 0 && (
        <ScrollView style={styles.departureList}>
          {departures.data.map((departure) => (
            <View key={departure.id} style={styles.departureRow}>
              <View style={[styles.routeBadge, { backgroundColor: departure.color }]}>
                <ThemedText style={[styles.busLabel, { color: departure.textColor }]}>
                  {departure.shortName}
                </ThemedText>
              </View>
              <ThemedText type="small" style={styles.flex} numberOfLines={1}>
                {departure.headsign}
              </ThemedText>
              <ThemedText type="smallBold">
                {departure.minutes <= 0 ? 'Now' : `${departure.minutes} min`}
                {departure.isRealTime ? '' : '*'}
              </ThemedText>
            </View>
          ))}
          <ThemedText type="small" themeColor="textSecondary">
            * scheduled time; no live tracking for that bus
          </ThemedText>
        </ScrollView>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  bottomOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: Spacing.three,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  followMe: {
    alignSelf: 'flex-end',
  },
  followMeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  pressed: {
    opacity: 0.6,
  },
  statusCard: {
    paddingVertical: Spacing.two,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 3,
    backgroundColor: '#FFFFFF',
  },
  busPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  busPillHighlighted: {
    borderWidth: 3,
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.4 }],
  },

  busLabel: {
    fontSize: 12,
    lineHeight: 14,
    fontWeight: 700,
  },
  departuresCard: {
    maxHeight: 320,
  },
  stopName: {
    fontSize: 17,
  },
  departureList: {
    flexGrow: 0,
  },
  departureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.one,
  },
  routeBadge: {
    minWidth: 36,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 8,
    alignItems: 'center',
  },
});
