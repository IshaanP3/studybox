import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { BusApproachLine } from '@/components/bus-approach-line';
import { BusOptions } from '@/components/bus-options';
import { DayPicker } from '@/components/day-picker';
import { DayTimeline } from '@/components/day-timeline';
import { GlassCard } from '@/components/glass-card';
import { GoSomewhereCard } from '@/components/go-somewhere-card';
import { MiniRouteMap } from '@/components/mini-route-map';
import { MovedSessionsNote } from '@/components/moved-sessions-note';
import { Screen } from '@/components/screen';
import { LoadingCard, MessageCard, type MessageIcon } from '@/components/status-card';
import { TripStrip } from '@/components/trip-strip';
import { SetupChecklist } from '@/components/setup-checklist';
import { Tag } from '@/components/tag';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { type TripTarget, useCommutePlan, useTripTarget } from '@/hooks/use-commute-plan';
import { type CommuteRouteState, useCommuteRoute } from '@/hooks/use-commute-route';
import type { CurrentPosition } from '@/hooks/use-current-position';
import { useLiveRides } from '@/hooks/use-live-rides';
import { useTheme } from '@/hooks/use-theme';
import { useForecast } from '@/hooks/use-weather';
import {
  busLineLabel,
  chooseAfterMissing,
  isMissed,
  optionLeaveAt,
  shownLeaveAt,
} from '@/lib/commute';
import { formatClockTime, formatLongDate, relativeDayName } from '@/lib/format';
import { type BusRide, campusAddress, type CommuteRoute } from '@/lib/google-routes';
import { chooseBusOption } from '@/lib/leave-reminders';
import { type BusDeparture, distanceMeters } from '@/lib/mtd';
import {
  arriveByTime,
  chooseTrip,
  type ClassDay,
  classDayOn,
  type ClassMeeting,
  type DatedEvent,
  type PlannerSettings,
  planMorning,
  startOfDay,
  type TravelMode,
  type UpcomingTrip,
} from '@/lib/schedule';
import { type SavedPlace, tripMeetings } from '@/lib/places';
import { prepTimeToUse } from '@/lib/prep-time';
import type { TripTimes } from '@/lib/timeline';
import { examEvents } from '@/lib/todos';
import { type TripWeather, weatherForTrip } from '@/lib/weather';
import { useFollowTrip } from '@/state/follow-trip-context';
import { useMornings } from '@/state/morning-context';
import { usePlanner } from '@/state/planner-context';
import { useTodos } from '@/state/todo-context';

const ONE_MINUTE_MS = 60_000;
/** After missing every on-time bus, the next buses are looked up again this often. */
const LATER_BUS_REFRESH_MS = 5 * ONE_MINUTE_MS;
/** Closer than about a block usually means Google put home or the building in the wrong place. */
const SUSPICIOUSLY_CLOSE_METERS = 150;

/** How often the screen's clock ticks, for the countdown and rolling over to the next day. */
const CLOCK_TICK_MS = 15_000;

/** The current time, updated every 15 seconds so the countdown and "today" stay current. */
function useCurrentTime(): [Date, () => void] {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return [now, () => setNow(new Date())];
}

export default function DayScreen() {
  const { state, reload } = usePlanner();
  const { state: todoState } = useTodos();
  const [now, refreshNow] = useCurrentTime();

  if (state.status === 'loading') {
    return (
      <Screen title="Your day" nativeTitle>
        <LoadingCard label="Loading your schedule…" />
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen title="Your day" nativeTitle>
        <MessageCard
          tone="error"
          icon="exclamationmark.triangle"
          title="Something went wrong"
          message={state.message}
          actionLabel="Try again"
          onAction={reload}
        />
      </Screen>
    );
  }

  // Exams in the to-do list get a planned trip on their day, just like classes.
  const exams = todoState.status === 'ready' ? examEvents(todoState.todos) : [];

  // Regular visits to saved places are planned like classes.
  const schedule = tripMeetings(state.classes, state.places);
  if (schedule.length === 0 && exams.length === 0) {
    return (
      <Screen title="Your day" nativeTitle>
        <SetupChecklist />
        <MessageCard
          icon="calendar.badge.plus"
          title="No classes yet"
          message="Add your classes to plan your mornings."
          details="Once your weekly classes are in, this screen tells you when to wake up and when to leave, walking or by bus."
          actionLabel="Add classes"
          onAction={() => router.navigate('/classes')}
        />
      </Screen>
    );
  }

  return (
    <DayContent
      classes={schedule}
      exams={exams}
      places={state.places}
      settings={state.settings}
      now={now}
      refreshNow={refreshNow}
    />
  );
}

function DayContent({
  classes,
  exams,
  places,
  settings,
  now,
  refreshNow,
}: {
  classes: ClassMeeting[];
  exams: DatedEvent[];
  places: SavedPlace[];
  settings: PlannerSettings;
  now: Date;
  refreshNow: () => void;
}) {
  // Null means "follow the day as it goes", which is where the screen opens.
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const pickedDay = selectedDay === null ? null : classDayOn(selectedDay, classes, exams);
  // A picked day always shows its morning plan; otherwise the day decides.
  const followingTrip = chooseTrip(classes, now, exams);
  let trip: UpcomingTrip = followingTrip;
  if (pickedDay !== null) {
    trip =
      pickedDay.classes.length > 0
        ? { kind: 'morning', classDay: pickedDay, doneForToday: false }
        : { kind: 'none' };
  }
  const shownDay =
    trip.kind === 'none' ? (pickedDay ?? classDayOn(now, classes, exams)) : trip.classDay;
  const { target, position } = useTripTarget(trip, settings);
  const needsHome = target === null || !target.fromCurrentLocation;

  let main: ReactNode;
  let showsTrip = false;
  if (target === null) {
    main = (
      <MessageCard
        icon="sun.max"
        title="No classes"
        message={`Nothing to get to on ${formatLongDate(shownDay.date)}.`}
        details="Pick another day above to see its plan."
      />
    );
  } else if (needsHome && settings.homeAddress.trim() === '') {
    main = (
      <MessageCard
        icon="house"
        title="Where do you leave from?"
        message="Add your home address in Settings."
        details="Trips to class are planned from your home address."
        actionLabel="Open Settings"
        onAction={() => router.navigate('/settings')}
      />
    );
  } else if (needsHome && settings.homePlace === null) {
    main = (
      <MessageCard
        icon="house"
        title="Confirm your home address"
        message="Open Settings and tap Save."
        details="Google shows the address it found, so you can check your home is in the right place before trips are planned from it."
        actionLabel="Open Settings"
        onAction={() => router.navigate('/settings')}
      />
    );
  } else if (target.meeting.building.trim() === '') {
    main = (
      <MessageCard
        tone="error"
        icon="mappin.slash"
        title={`${target.meeting.name} has no location`}
        message="Add its building on the Classes tab."
        details="Without a building, the app can't plan your walk or bus. If it isn't really a class, remove it instead."
        actionLabel="Open Classes"
        onAction={() => router.navigate('/classes')}
      />
    );
  } else {
    showsTrip = true;
    main = (
      <TripCard
        variant={trip.kind === 'next-class' ? 'next-class' : 'morning'}
        target={target}
        classDay={shownDay}
        settings={settings}
        positionStatus={position.status}
        now={now}
      />
    );
  }

  return (
    <Screen
      nativeTitle
      title={relativeDayName(shownDay.date, now)}
      subtitle={formatLongDate(shownDay.date)}
      refreshControl={<RefreshControl refreshing={false} onRefresh={refreshNow} />}>
      <SetupChecklist />
      <DayPicker
        now={now}
        selected={shownDay.date}
        busyDays={(day) => classDayOn(day, classes, exams).classes.length > 0}
        onSelect={(day) => {
          // Picking the day the screen is already following goes back to following it, so
          // "Today" shows the next class (not this morning) once the day has started.
          const followed = followingTrip.kind === 'none' ? null : followingTrip.classDay.date;
          const isFollowedDay =
            followed !== null && startOfDay(day).getTime() === followed.getTime();
          setSelectedDay(isFollowedDay ? null : day);
        }}
      />
      <MovedSessionsNote />
      {trip.kind === 'morning' && trip.doneForToday && (
        <MessageCard
          icon="checkmark.circle"
          title="Done for today"
          message={`Here's your plan for ${relativeDayName(shownDay.date, now).toLowerCase()}.`}
          details="That was your last class today."
        />
      )}
      {main}
      {/* With a trip, the timeline sits under the trip card, which knows the leave time. */}
      {!showsTrip && <DayTimeline classDay={shownDay} trip={null} now={now} />}
      <GoSomewhereCard places={places} settings={settings} now={now} />
    </Screen>
  );
}

function TripCard({
  variant,
  target,
  classDay,
  settings,
  positionStatus,
  now,
}: {
  variant: 'morning' | 'next-class';
  target: TripTarget;
  /** The day the timeline under the trip shows. */
  classDay: ClassDay;
  settings: PlannerSettings;
  positionStatus: CurrentPosition['status'];
  now: Date;
}) {
  const { updateSettings } = usePlanner();
  const { follow } = useFollowTrip();
  const { meeting, classStartsAt, walk, bus } = useCommutePlan(target, settings);
  const forecast = useForecast(settings);
  const { logs } = useMornings();
  const mode = settings.travelMode;
  const selected = mode === 'walk' ? walk : bus;
  const [chosenBus, setChosenBus] = useState<string | null>(null);

  // Bus mode lists every bus that gets you there on time, with MTD's live times.
  const busOptions =
    mode === 'bus' && bus.routeState.status === 'ready' ? bus.routeState.route.options : [];
  const liveForOnTime = useLiveRides(busOptions, now);
  const onTimeLeaveAt = (option: CommuteRoute) =>
    optionLeaveAt(option, liveDeparture(option, liveForOnTime));
  const notMissed = busOptions.filter((option) => !isMissed(onTimeLeaveAt(option), now));
  const allMissed = busOptions.length > 0 && notMissed.length === 0;

  // Once every on-time bus has left, look for the next buses from now.
  const later = useCommuteRoute(
    allMissed
      ? {
          origin: target.origin,
          destination: campusAddress(meeting.building),
          mode: 'bus',
          departAt: new Date(
            Math.floor(now.getTime() / LATER_BUS_REFRESH_MS) * LATER_BUS_REFRESH_MS,
          ),
        }
      : null,
  );
  const laterOptions = later.routeState.status === 'ready' ? later.routeState.route.options : [];
  const liveForLater = useLiveRides(laterOptions, now);
  const liveFor = (ride: BusRide) => liveForOnTime(ride) ?? liveForLater(ride);
  const departsAt = (option: CommuteRoute) => liveDeparture(option, liveFor);
  const leaveAt = (option: CommuteRoute) => optionLeaveAt(option, departsAt(option));
  const catchable = (option: CommuteRoute) => !isMissed(leaveAt(option), now);

  // A bus you picked stays picked until you miss it; then the next one takes over.
  const listed = allMissed ? laterOptions : busOptions;
  const picked = listed.find((option) => optionKey(option) === chosenBus && catchable(option));
  const walkMinutes = walk.routeState.status === 'ready' ? walk.routeState.route.minutes : null;
  // Wait for the later buses before choosing, so the card doesn't flash "walk" first.
  const laterSettled = later.routeState.status !== 'loading';
  const missedChoice =
    allMissed && laterSettled
      ? chooseAfterMissing(laterOptions, walkMinutes, now, departsAt)
      : null;
  // By default, the latest bus you haven't missed: the most time before you have to go.
  const busChoice =
    picked ??
    (missedChoice?.kind === 'bus' ? missedChoice.option : undefined) ??
    notMissed.at(-1) ??
    busOptions.at(-1) ??
    null;
  const walkInstead = picked === undefined && missedChoice?.kind === 'walk';
  const withLiveTime = (option: CommuteRoute): CommuteRouteState => ({
    status: 'ready',
    route: {
      ...option,
      rides: [{ ...option.rides[0], departsAt: departsAt(option) }, ...option.rides.slice(1)],
    },
  });
  const busRouteState: CommuteRouteState =
    busChoice === null ? bus.routeState : withLiveTime(busChoice);
  const findingLater = allMissed && !laterSettled;

  const chooseMode = (travelMode: TravelMode) => {
    if (travelMode !== mode) {
      updateSettings({ ...settings, travelMode }).catch(() => undefined);
    }
  };

  // After missing every on-time bus: one line on what to do, and the comparison behind it.
  let missedNote: { line: string; details: string } | null = null;
  if (allMissed && missedChoice !== null) {
    const late = (arriveAt: Date) => describeLateness(arriveAt, classStartsAt);
    if (missedChoice.kind === 'bus' && busChoice !== null) {
      const ride = busChoice.rides[0];
      missedNote = {
        line: `Next: ${busLineLabel(ride)} at ${formatClockTime(departsAt(busChoice))} · ${late(missedChoice.arriveAt)}`,
        details: `It arrives at ${formatClockTime(missedChoice.arriveAt)}.${
          missedChoice.walkArriveAt === null
            ? ''
            : ` Walking would get you there at ${formatClockTime(missedChoice.walkArriveAt)}.`
        }`,
      };
    } else if (missedChoice.kind === 'walk') {
      missedNote = {
        line: `Walking is faster · arrive ${formatClockTime(missedChoice.arriveAt)} (${late(missedChoice.arriveAt)})`,
        details:
          missedChoice.busArriveAt === null
            ? 'No other bus is coming soon.'
            : `The next bus would arrive at ${formatClockTime(missedChoice.busArriveAt)}.`,
      };
    }
  }

  const shownMode: TravelMode = walkInstead ? 'walk' : mode;
  const shownRouteState = mode === 'bus' && !walkInstead ? busRouteState : selected.routeState;
  const shownRide = shownMode === 'bus' && busChoice !== null ? busChoice.rides[0] : undefined;
  const liveRide = shownRide === undefined ? null : liveFor(shownRide);

  // Bad weather on the trip: walking takes longer, and the bus may be the better call.
  const weather =
    forecast === null
      ? null
      : weatherForTrip(forecast, arriveByTime(classStartsAt, settings.bufferMinutes), walkMinutes);
  const extraWalkMinutes = shownMode === 'walk' ? (weather?.extraWalkMinutes ?? 0) : 0;
  const weatherBus =
    mode === 'walk' && weather !== null && bus.routeState.status === 'ready'
      ? chooseBusOption(bus.routeState.route, now)
      : null;
  const weatherAdvice =
    weather === null ? null : describeWeatherAdvice(weather, weatherBus, variant);

  // The same wake-up and leave times as the card, for the timeline below it.
  const shownRoute = shownRouteState.status === 'ready' ? shownRouteState.route : null;
  const timelineLeaveAt =
    shownRoute === null
      ? null
      : shownLeaveAt({
          mode: shownMode,
          route: shownRoute,
          classStartsAt,
          bufferMinutes: settings.bufferMinutes,
          extraWalkMinutes,
          leaveNowIfLate: allMissed,
          now,
        });
  const firstRide = shownMode === 'bus' ? shownRoute?.rides[0] : undefined;
  const tripTimes: TripTimes | null =
    shownRoute === null || timelineLeaveAt === null
      ? null
      : {
          wakeAt:
            variant === 'morning'
              ? planMorning(
                  timelineLeaveAt,
                  classStartsAt,
                  prepTimeToUse(settings.prepMinutes, logs ?? []).minutes,
                ).wakeAt
              : null,
          leaveAt: timelineLeaveAt,
          className: meeting.name,
          detail:
            firstRide === undefined
              ? `${shownRoute.minutes} min walk to ${meeting.building}`
              : `${busLineLabel(firstRide)} from ${firstRide.departureStop}`,
        };

  return (
    <>
      <View style={styles.modeRow} accessibilityRole="radiogroup">
        <ModeOption
          label="Walk"
          icon="figure.walk"
          detail={describeOption('walk', walk.routeState)}
          selected={mode === 'walk'}
          onPress={() => chooseMode('walk')}
        />
        <ModeOption
          label="Bus"
          icon="bus"
          detail={describeOption('bus', bus.routeState)}
          selected={mode === 'bus'}
          onPress={() => chooseMode('bus')}
        />
      </View>
      {mode === 'walk' && weatherAdvice !== null && weather !== null && (
        <MessageCard
          icon={WEATHER_ICONS[weather.kind]}
          title={weather.label}
          message={weatherAdvice.line}
          details={weatherAdvice.details}
          actionLabel={weatherBus === null ? undefined : 'Switch to Bus'}
          onAction={weatherBus === null ? undefined : () => chooseMode('bus')}
        />
      )}
      {missedNote !== null && (
        <MessageCard
          icon="bus"
          title="You missed the on-time buses"
          message={missedNote.line}
          details={missedNote.details}
        />
      )}
      {mode === 'bus' && listed.length > 0 && (
        <BusOptions
          options={listed}
          selectedIndex={busChoice === null || walkInstead ? -1 : listed.indexOf(busChoice)}
          onSelect={(index) => setChosenBus(optionKey(listed[index]))}
          liveFor={liveFor}
          now={now}
          onFollow={
            busChoice === null || walkInstead
              ? undefined
              : () => {
                  follow({
                    route: busChoice,
                    className: meeting.name,
                    building: meeting.building,
                    classStartsAt,
                    startLabel: target.fromCurrentLocation ? 'You' : 'Home',
                  });
                  router.navigate('/map');
                }
          }
        />
      )}
      {findingLater ? (
        <LoadingCard label="Every on-time bus has left. Finding the next one…" />
      ) : (
        <PlanDetails
          variant={variant}
          mode={shownMode}
          routeState={shownRouteState}
          retry={selected.retry}
          meeting={meeting}
          classStartsAt={classStartsAt}
          settings={settings}
          fromCurrentLocation={target.fromCurrentLocation}
          positionStatus={positionStatus}
          now={now}
          isLive={liveRide?.isRealTime === true && liveRide.expectedAt !== null}
          leaveNowIfLate={allMissed}
          weather={weather}
          extraWalkMinutes={extraWalkMinutes}
          approachLine={
            shownRide !== undefined && busChoice !== null ? (
              <BusApproachLine
                ride={{ ...shownRide, departsAt: departsAt(busChoice) }}
                live={liveRide}
                now={now}
              />
            ) : null
          }
          onSwitchToWalk={() => chooseMode('walk')}
        />
      )}
      <DayTimeline classDay={classDay} trip={tripTimes} now={now} />
    </>
  );
}

/** What bad weather means for walking, and the bus that would get you there instead. */
const WEATHER_ICONS: Record<TripWeather['kind'], MessageIcon> = {
  rain: 'cloud.rain',
  snow: 'cloud.snow',
  ice: 'cloud.sleet',
  cold: 'thermometer.snowflake',
};

/**
 * What bad weather means for walking, as one line ("Leave 8 min earlier, or take the 22 Illini
 * at 9:12 AM.") and the full explanation behind it.
 */
function describeWeatherAdvice(
  weather: TripWeather,
  bus: CommuteRoute | null,
  variant: 'morning' | 'next-class',
): { line: string; details: string } {
  const extra = weather.extraWalkMinutes;
  const slower =
    extra > 0
      ? `Walking takes about ${extra} min longer ${weather.inWords}, so you'll leave ${extra} min earlier${variant === 'morning' ? ' and wake up earlier too' : ''}.`
      : `That's a rough walk ${weather.inWords}.`;
  const leaveEarlier = extra > 0 ? `Leave ${extra} min earlier` : '';
  if (bus === null) {
    return {
      line: extra > 0 ? `${leaveEarlier} and bundle up.` : 'Bundle up: no bus helps on this trip.',
      details: `${slower} No bus helps on this trip.`,
    };
  }
  const ride = bus.rides[0];
  const arriveAt = new Date(
    optionLeaveAt(bus, ride.departsAt).getTime() + bus.minutes * ONE_MINUTE_MS,
  );
  const takeBus = `take the ${busLineLabel(ride)} at ${formatClockTime(ride.departsAt)}`;
  return {
    line: extra > 0 ? `${leaveEarlier}, or ${takeBus}.` : `Or ${takeBus}.`,
    details: `${slower} The bus leaves from ${ride.departureStop} and gets you there by ${formatClockTime(arriveAt)}.`,
  };
}

/** Identifies a bus option by line and time, so a refresh of the list keeps your pick. */
function optionKey(option: CommuteRoute): string {
  return `${option.rides[0].lineShortName}@${option.rides[0].departsAt.getTime()}`;
}

/** When a bus really leaves: MTD's live estimate if it's tracking it, else the schedule. */
function liveDeparture(
  option: CommuteRoute,
  liveFor: (ride: BusRide) => BusDeparture | null,
): Date {
  const live = liveFor(option.rides[0]);
  return live?.isRealTime && live.expectedAt !== null ? live.expectedAt : option.rides[0].departsAt;
}

/** "4 min late", "just in time", or "2 min early" compared with when class starts. */
function describeLateness(arriveAt: Date, classStartsAt: Date): string {
  const minutes = Math.round((arriveAt.getTime() - classStartsAt.getTime()) / ONE_MINUTE_MS);
  if (minutes > 0) {
    return `${minutes} min late`;
  }
  return minutes === 0 ? 'just in time' : `${-minutes} min early`;
}

/** One-line summary under each Walk/Bus choice. */
function describeOption(mode: TravelMode, routeState: CommuteRouteState): string {
  if (routeState.status === 'loading') {
    return 'Checking…';
  }
  if (routeState.status !== 'ready') {
    return 'Unavailable';
  }
  if (mode === 'walk') {
    return `${routeState.route.minutes} min`;
  }
  const count = routeState.route.options.length;
  return count === 0 ? 'No bus helps' : `${count} ${count === 1 ? 'option' : 'options'}`;
}

type ModeOptionProps = {
  label: string;
  icon: 'figure.walk' | 'bus';
  detail: string;
  selected: boolean;
  onPress: () => void;
};

function ModeOption({ label, icon, detail, selected, onPress }: ModeOptionProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}, ${detail}`}
      style={({ pressed }) => [styles.modeOption, pressed && styles.pressed]}>
      <GlassCard
        style={[
          styles.modeCard,
          selected
            ? { borderColor: theme.accent, backgroundColor: theme.accent }
            : { borderColor: 'transparent' },
        ]}>
        <View style={styles.modeLabel}>
          <SymbolView
            name={icon}
            size={20}
            tintColor={selected ? theme.onAccent : theme.textSecondary}
          />
          <ThemedText type="smallBold" style={selected && { color: theme.onAccent }}>
            {label}
          </ThemedText>
        </View>
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={selected && { color: theme.onAccent }}
          numberOfLines={1}>
          {detail}
        </ThemedText>
      </GlassCard>
    </Pressable>
  );
}

type PlanDetailsProps = {
  variant: 'morning' | 'next-class';
  mode: TravelMode;
  routeState: CommuteRouteState;
  retry: () => void;
  meeting: ClassMeeting;
  classStartsAt: Date;
  settings: PlannerSettings;
  fromCurrentLocation: boolean;
  positionStatus: CurrentPosition['status'];
  now: Date;
  /** Whether the bus time shown is MTD's live estimate (otherwise it's the schedule). */
  isLive: boolean;
  /** After missing the on-time buses, a leave time already past means "leave now". */
  leaveNowIfLate: boolean;
  /** Bad weather during the trip, or null. */
  weather: TripWeather | null;
  /** Minutes to leave earlier because walking is slower in this weather. */
  extraWalkMinutes: number;
  /** "22 Illini is 2 stops away", shown under the countdown on bus trips. */
  approachLine?: ReactNode;
  onSwitchToWalk: () => void;
};

/** "in 12 min", "in 1 hr 5 min", or "now" for a time that has come. */
function timeUntil(time: Date, now: Date): string {
  const minutes = Math.ceil((time.getTime() - now.getTime()) / ONE_MINUTE_MS);
  if (minutes <= 0) {
    return 'now';
  }
  const hours = Math.floor(minutes / 60);
  return hours === 0 ? `in ${minutes} min` : `in ${hours} hr ${minutes % 60} min`;
}

function PlanDetails({
  variant,
  mode,
  routeState,
  retry,
  meeting,
  classStartsAt,
  settings,
  fromCurrentLocation,
  positionStatus,
  now,
  isLive,
  leaveNowIfLate,
  weather,
  extraWalkMinutes,
  approachLine,
  onSwitchToWalk,
}: PlanDetailsProps) {
  const theme = useTheme();
  const { logs } = useMornings();
  // Your real prep time once 5 mornings are logged; until then, the one typed in Settings.
  const prep = prepTimeToUse(settings.prepMinutes, logs ?? []);
  const startLabel = fromCurrentLocation ? 'You' : 'Home';

  if (routeState.status === 'missing-key') {
    return (
      <MessageCard
        tone="error"
        icon="exclamationmark.triangle"
        title="Google Maps key missing"
        message="Add the Maps key to .env."
        details="Put EXPO_PUBLIC_GOOGLE_MAPS_API_KEY in the .env file in the project folder, then restart the dev server."
      />
    );
  }
  if (routeState.status === 'loading') {
    return <LoadingCard label={`Planning your trip to ${meeting.building}…`} />;
  }
  if (routeState.status === 'error') {
    return (
      <MessageCard
        tone="error"
        icon="exclamationmark.triangle"
        title="Couldn't plan your trip"
        message={`Check the building name${fromCurrentLocation ? '' : ' and your home address'}.`}
        details={routeState.message}
        actionLabel="Try again"
        onAction={retry}
      />
    );
  }

  const route = routeState.route;
  const leaveAt = shownLeaveAt({
    mode,
    route,
    classStartsAt,
    bufferMinutes: settings.bufferMinutes,
    extraWalkMinutes,
    leaveNowIfLate,
    now,
  });
  if (leaveAt === null) {
    return (
      <MessageCard
        icon="figure.walk"
        title="No bus gets you there sooner"
        message={`Walking to ${meeting.building} is faster.`}
        details={`From ${fromCurrentLocation ? 'where you are' : 'your address'}, walking beats waiting for a bus.`}
        actionLabel="Switch to walking"
        onAction={onSwitchToWalk}
      />
    );
  }

  // From home, being this close usually means a misplaced address; between classes it's normal.
  const tooClose =
    !fromCurrentLocation && distanceMeters(route.start, route.end) < SUSPICIOUSLY_CLOSE_METERS;
  const travelMode = mode === 'bus' && route.rides.length > 0 ? 'bus' : 'walk';

  return (
    <>
      {tooClose && (
        <MessageCard
          tone="error"
          icon="exclamationmark.triangle"
          title="Check your addresses"
          message="This walk time is probably wrong."
          details={`Google placed your home (${settings.homePlace?.formattedAddress ?? settings.homeAddress}) less than a block from ${meeting.building}. Check the class's building name, or add more detail to your address in Settings.`}
          actionLabel="Open Settings"
          onAction={() => router.navigate('/settings')}
        />
      )}
      <Pressable
        onPress={() => router.navigate('/map')}
        accessibilityRole="button"
        accessibilityHint="Opens your route on the map"
        style={({ pressed }) => pressed && styles.pressed}>
        <GlassCard style={styles.planCard}>
          {variant === 'morning' ? (
            <MorningTimes
              wakeAt={planMorning(leaveAt, classStartsAt, prep.minutes).wakeAt}
              leaveAt={leaveAt}
            />
          ) : (
            <NextClassTimes
              meeting={meeting}
              classStartsAt={classStartsAt}
              leaveAt={leaveAt}
              now={now}
            />
          )}
          <LiveCountdown
            leaveAt={leaveAt}
            ride={travelMode === 'bus' ? route.rides[0] : undefined}
            isLive={isLive}
            now={now}
          />
          {travelMode === 'bus' && approachLine}
          {variant === 'next-class' && (
            <MiniRouteMap route={route} startLabel={startLabel} endLabel={meeting.building} />
          )}
          <TripStrip
            start={fromCurrentLocation ? 'here' : 'home'}
            mode={travelMode}
            minutes={route.minutes}
            destination={meeting.building}
          />
          {weather !== null && (
            <Tag label={weather.label} tone="neutral" icon={WEATHER_ICONS[weather.kind]} />
          )}
          <ThemedText themeColor="textSecondary" style={styles.planDetail}>
            {describeTrip(mode, route, meeting, settings)}{' '}
            {weather !== null && extraWalkMinutes > 0
              ? `Leaving ${extraWalkMinutes} min early ${weather.inWords}. `
              : ''}
            {variant === 'morning'
              ? `${meeting.name} starts at ${formatClockTime(classStartsAt)}. You take ${prep.minutes} min to get ready${prep.learnedFrom === null ? '' : ` (your typical time over the last ${prep.learnedFrom} mornings)`}.`
              : describeStart(fromCurrentLocation, positionStatus)}
          </ThemedText>
          <View style={styles.mapLink}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              View on map
            </ThemedText>
            <SymbolView name="chevron.right" size={14} tintColor={theme.accent} />
          </View>
        </GlassCard>
      </Pressable>
    </>
  );
}

/** The countdown shows once leaving is this close. */
const COUNTDOWN_WINDOW_MS = 90 * ONE_MINUTE_MS;

/** Whole minutes from now until `time`, rounded up; 0 or less once it has come. */
function minutesUntil(time: Date, now: Date): number {
  return Math.ceil((time.getTime() - now.getTime()) / ONE_MINUTE_MS);
}

/**
 * "Leave in 4 min · 22 Illini in 7 min ● live", kept current as the clock and MTD's live times
 * change. Shown once it's less than 90 minutes until you leave.
 */
function LiveCountdown({
  leaveAt,
  ride,
  isLive,
  now,
}: {
  leaveAt: Date;
  ride: BusRide | undefined;
  isLive: boolean;
  now: Date;
}) {
  const theme = useTheme();
  if (leaveAt.getTime() - now.getTime() > COUNTDOWN_WINDOW_MS) {
    return null;
  }
  const leaveIn = minutesUntil(leaveAt, now);
  const busIn = ride === undefined ? null : minutesUntil(ride.departsAt, now);
  return (
    <View
      style={styles.countdown}
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={[
        leaveIn <= 0 ? 'Leave now' : `Leave in ${leaveIn} minutes`,
        ride === undefined || busIn === null
          ? null
          : `${busLineLabel(ride)} ${busIn <= 0 ? 'is leaving now' : `in ${busIn} minutes`}, ${isLive ? 'live time' : 'scheduled time'}`,
      ]
        .filter(Boolean)
        .join('. ')}>
      <ThemedText type="smallBold" style={{ color: leaveIn <= 0 ? theme.danger : theme.accent }}>
        {leaveIn <= 0 ? 'Leave now' : `Leave in ${leaveIn} min`}
      </ThemedText>
      {ride !== undefined && busIn !== null && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            · {busLineLabel(ride)} {busIn <= 0 ? 'leaving now' : `in ${busIn} min`}
          </ThemedText>
          <Tag label={isLive ? 'live' : 'scheduled'} tone={isLive ? 'success' : 'neutral'} dot />
        </>
      )}
    </View>
  );
}

/** Where a between-classes trip starts, and why if it isn't where you are. */
function describeStart(
  fromCurrentLocation: boolean,
  positionStatus: CurrentPosition['status'],
): string {
  if (fromCurrentLocation) {
    return 'Planned from where you are now.';
  }
  return positionStatus === 'denied'
    ? 'Planned from home, since location is off. Turn it on for Expo Go in iPhone Settings to plan from where you are.'
    : 'Planned from home until your location is found.';
}

function MorningTimes({ wakeAt, leaveAt }: { wakeAt: Date; leaveAt: Date }) {
  const theme = useTheme();
  return (
    <>
      <View style={styles.planRow}>
        <View style={styles.planLabel}>
          <SymbolView name="alarm" size={22} tintColor={theme.textSecondary} />
          <ThemedText themeColor="textSecondary">Wake up</ThemedText>
        </View>
        <ThemedText type="title" style={{ color: theme.accent }}>
          {formatClockTime(wakeAt)}
        </ThemedText>
      </View>
      <View style={styles.planRow}>
        <View style={styles.planLabel}>
          <SymbolView name="door.left.hand.open" size={22} tintColor={theme.textSecondary} />
          <ThemedText themeColor="textSecondary">Leave by</ThemedText>
        </View>
        <ThemedText type="title" style={{ color: theme.accent }}>
          {formatClockTime(leaveAt)}
        </ThemedText>
      </View>
    </>
  );
}

function NextClassTimes({
  meeting,
  classStartsAt,
  leaveAt,
  now,
}: {
  meeting: ClassMeeting;
  classStartsAt: Date;
  leaveAt: Date;
  now: Date;
}) {
  const theme = useTheme();
  const late = leaveAt <= now;
  return (
    <>
      <View style={styles.planRow}>
        <View style={styles.planLabel}>
          <SymbolView name="graduationcap.fill" size={22} tintColor={theme.textSecondary} />
          <ThemedText themeColor="textSecondary">Up next</ThemedText>
        </View>
        <ThemedText type="subtitle">{meeting.name}</ThemedText>
        <ThemedText themeColor="textSecondary">
          {formatClockTime(classStartsAt)} · {meeting.building}
        </ThemedText>
      </View>
      <View style={styles.planRow}>
        <View style={styles.planLabel}>
          <SymbolView name="door.left.hand.open" size={22} tintColor={theme.textSecondary} />
          <ThemedText themeColor="textSecondary">Leave by</ThemedText>
        </View>
        <ThemedText type="title" style={{ color: late ? theme.danger : theme.accent }}>
          {late ? 'Leave now' : formatClockTime(leaveAt)}
        </ThemedText>
        {!late && <ThemedText themeColor="textSecondary">{timeUntil(leaveAt, now)}</ThemedText>}
      </View>
    </>
  );
}

function describeTrip(
  mode: TravelMode,
  route: CommuteRoute,
  meeting: ClassMeeting,
  settings: PlannerSettings,
): string {
  const ride = route.rides[0];
  if (mode === 'walk' || ride === undefined) {
    return `${route.minutes} min walk to ${meeting.building}, arriving ${settings.bufferMinutes} min early.`;
  }
  const walkToStop =
    route.walkToFirstStopMinutes > 0 ? `Walk ${route.walkToFirstStopMinutes} min to ` : 'Go to ';
  const extraBuses = route.rides.length - 1;
  const transfers =
    extraBuses > 0 ? `, then ${extraBuses} more ${extraBuses === 1 ? 'bus' : 'buses'}` : '';
  return `${walkToStop}${ride.departureStop} and take the ${busLineLabel(ride)} at ${formatClockTime(ride.departsAt)}. Get off at ${ride.arrivalStop}${transfers}.`;
}

const styles = StyleSheet.create({
  modeRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  modeOption: {
    flex: 1,
  },
  modeCard: {
    borderWidth: 2,
    gap: Spacing.one,
    paddingVertical: Spacing.two,
  },
  modeLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  planCard: {
    gap: Spacing.three,
  },
  planRow: {
    gap: Spacing.one,
  },
  planLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  planDetail: {
    lineHeight: 22,
  },
  countdown: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.one,
  },
  mapLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  pressed: {
    opacity: 0.7,
  },
});
