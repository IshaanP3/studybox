import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { LiveCountdown } from '@/components/day/live-countdown';
import { MorningTimes, NextClassTimes } from '@/components/day/trip-times';
import { GlassCard } from '@/components/glass-card';
import { MiniRouteMap } from '@/components/mini-route-map';
import { LoadingCard, MessageCard } from '@/components/status-card';
import { Tag } from '@/components/tag';
import { ThemedText } from '@/components/themed-text';
import { TripStrip } from '@/components/trip-strip';
import { Spacing } from '@/constants/theme';
import type { CommuteRouteState } from '@/hooks/use-commute-route';
import type { CurrentPosition } from '@/hooks/use-current-position';
import { useTheme } from '@/hooks/use-theme';
import { shownLeaveAt } from '@/lib/commute';
import { describeStart, describeTrip, WEATHER_ICONS } from '@/lib/describe-trip';
import { formatClockTime } from '@/lib/format';
import { distanceMeters } from '@/lib/mtd';
import { prepTimeToUse } from '@/lib/prep-time';
import {
  type ClassMeeting,
  type PlannerSettings,
  planMorning,
  type TravelMode,
} from '@/lib/schedule';
import type { TripWeather } from '@/lib/weather';
import { useMornings } from '@/state/morning-context';

/** Closer than about a block usually means Google put home or the building in the wrong place. */
const SUSPICIOUSLY_CLOSE_METERS = 150;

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

export function PlanDetails({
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

const styles = StyleSheet.create({
  planCard: {
    gap: Spacing.three,
  },
  planDetail: {
    lineHeight: 22,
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
