import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BusApproachLine } from '@/components/bus-approach-line';
import { BusOptions } from '@/components/bus-options';
import { ModeOption } from '@/components/day/mode-option';
import { PlanDetails } from '@/components/day/plan-details';
import { DayTimeline } from '@/components/day-timeline';
import { LoadingCard, MessageCard } from '@/components/status-card';
import { Spacing } from '@/constants/theme';
import { type TripTarget, useCommutePlan } from '@/hooks/use-commute-plan';
import { type CommuteRouteState, useCommuteRoute } from '@/hooks/use-commute-route';
import type { CurrentPosition } from '@/hooks/use-current-position';
import { useLiveRides } from '@/hooks/use-live-rides';
import { useForecast } from '@/hooks/use-weather';
import {
  busLineLabel,
  chooseAfterMissing,
  isMissed,
  optionLeaveAt,
  shownLeaveAt,
} from '@/lib/commute';
import {
  describeLateness,
  describeOption,
  describeWeatherAdvice,
  ONE_MINUTE_MS,
  WEATHER_ICONS,
} from '@/lib/describe-trip';
import { formatClockTime } from '@/lib/format';
import { type BusRide, campusAddress, type CommuteRoute } from '@/lib/google-routes';
import { chooseBusOption } from '@/lib/leave-reminders';
import type { BusDeparture } from '@/lib/mtd';
import {
  arriveByTime,
  type ClassDay,
  type PlannerSettings,
  planMorning,
  type TravelMode,
} from '@/lib/schedule';
import { prepTimeToUse } from '@/lib/prep-time';
import type { TripTimes } from '@/lib/timeline';
import { weatherForTrip } from '@/lib/weather';
import { useFollowTrip } from '@/state/follow-trip-context';
import { useMornings } from '@/state/morning-context';
import { usePlanner } from '@/state/planner-context';

/** After missing every on-time bus, the next buses are looked up again this often. */
const LATER_BUS_REFRESH_MS = 5 * ONE_MINUTE_MS;

export function TripCard({
  variant,
  target,
  classDay,
  settings,
  positionStatus,
  now,
  aboveTrip,
}: {
  variant: 'morning' | 'next-class';
  target: TripTarget;
  /** The day the timeline under the trip shows. */
  classDay: ClassDay;
  settings: PlannerSettings;
  positionStatus: CurrentPosition['status'];
  now: Date;
  /** Drawn above the trip with its times, like the exam-day card's "Leave by". */
  aboveTrip?: (times: TripTimes | null) => ReactNode;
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
      ? chooseBusOption(
          bus.routeState.route,
          now,
          arriveByTime(classStartsAt, settings.bufferMinutes),
        )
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
      {aboveTrip?.(tripTimes)}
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

const styles = StyleSheet.create({
  modeRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
});
