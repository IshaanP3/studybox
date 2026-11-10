import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatClockTime } from '@/lib/format';
import type { BusRide, CommuteRoute } from '@/lib/google-routes';
import type { BusDeparture } from '@/lib/mtd';

const ONE_MINUTE_MS = 60_000;

type BusOptionsProps = {
  options: CommuteRoute[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  liveFor: (ride: BusRide) => BusDeparture | null;
  now: Date;
  /** Opens the Map to follow the picked bus; shown under the picked bus when given. */
  onFollow?: () => void;
};

/** Minutes of walking after the last bus, from the trip total minus everything before it. */
function finalWalkMinutes(option: CommuteRoute): number {
  const lastRide = option.rides.at(-1);
  const firstRide = option.rides[0];
  if (lastRide === undefined || firstRide === undefined) {
    return 0;
  }
  const riding = (lastRide.arrivesAt.getTime() - firstRide.departsAt.getTime()) / ONE_MINUTE_MS;
  return Math.max(0, Math.round(option.minutes - option.walkToFirstStopMinutes - riding));
}

/** The leg chain of an option: walk › bus › (walk › bus) › walk. */
function Legs({ option }: { option: CommuteRoute }) {
  const theme = useTheme();
  const finalWalk = finalWalkMinutes(option);
  const separator = <SymbolView name="chevron.right" size={9} tintColor={theme.textSecondary} />;
  return (
    <View style={styles.legs}>
      {option.walkToFirstStopMinutes > 0 && (
        <>
          <WalkLeg minutes={option.walkToFirstStopMinutes} />
          {separator}
        </>
      )}
      {option.rides.map((ride, index) => (
        <Fragment key={index}>
          {index > 0 && separator}
          <View style={[styles.badge, { backgroundColor: ride.color }]}>
            <SymbolView name="bus.fill" size={11} tintColor={ride.textColor} />
            <ThemedText style={[styles.badgeText, { color: ride.textColor }]}>
              {ride.lineShortName || ride.lineName}
            </ThemedText>
          </View>
        </Fragment>
      ))}
      {finalWalk > 0 && (
        <>
          {separator}
          <WalkLeg minutes={finalWalk} />
        </>
      )}
    </View>
  );
}

function WalkLeg({ minutes }: { minutes: number }) {
  const theme = useTheme();
  return (
    <View style={styles.walkLeg}>
      <SymbolView name="figure.walk" size={13} tintColor={theme.textSecondary} />
      <ThemedText type="small" themeColor="textSecondary">
        {minutes}
      </ThemedText>
    </View>
  );
}

/** "in 7 min" from a live departure, or the scheduled clock time when it isn't tracked. */
function Departure({ ride, live, now }: { ride: BusRide; live: BusDeparture | null; now: Date }) {
  const theme = useTheme();
  if (live === null || live.expectedAt === null || !live.isRealTime) {
    return (
      <ThemedText type="smallBold" style={styles.departTime}>
        {formatClockTime(ride.departsAt)}
      </ThemedText>
    );
  }
  const minutes = Math.round((live.expectedAt.getTime() - now.getTime()) / ONE_MINUTE_MS);
  const late = Math.round((live.expectedAt.getTime() - ride.departsAt.getTime()) / ONE_MINUTE_MS);
  return (
    <View style={styles.liveColumn}>
      <View style={styles.liveRow}>
        <SymbolView name="dot.radiowaves.left.and.right" size={12} tintColor={theme.success} />
        <ThemedText type="smallBold" style={[styles.departTime, { color: theme.success }]}>
          {minutes <= 0 ? 'Now' : `${minutes} min`}
        </ThemedText>
      </View>
      {late >= 2 && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {late} min late
        </ThemedText>
      )}
    </View>
  );
}

/**
 * Every bus option for the trip, earliest first, in the style of a transit app: the legs on
 * the left, when the bus leaves (live when MTD is tracking it) on the right. Tap to plan
 * around that bus.
 */
export function BusOptions({
  options,
  selectedIndex,
  onSelect,
  liveFor,
  now,
  onFollow,
}: BusOptionsProps) {
  const theme = useTheme();
  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" accessibilityRole="header">
        Bus options
      </ThemedText>
      {options.map((option, index) => {
        const ride = option.rides[0];
        const live = liveFor(ride);
        const leaveAt = new Date(
          (live?.isRealTime && live.expectedAt ? live.expectedAt : ride.departsAt).getTime() -
            option.walkToFirstStopMinutes * ONE_MINUTE_MS,
        );
        const arriveAt = new Date(leaveAt.getTime() + option.minutes * ONE_MINUTE_MS);
        const selected = index === selectedIndex;
        const missed = leaveAt.getTime() < now.getTime() - ONE_MINUTE_MS;
        return (
          <Fragment key={`${ride.lineShortName}-${ride.departsAt.getTime()}`}>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => undefined);
                onSelect(index);
              }}
              disabled={missed}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: missed }}
              accessibilityLabel={`${ride.lineShortName} ${ride.lineName} from ${ride.departureStop} at ${formatClockTime(ride.departsAt)}, arrive ${formatClockTime(arriveAt)}, ${option.minutes} minutes`}
              style={({ pressed }) => [
                styles.row,
                {
                  borderColor: selected ? theme.accent : theme.border,
                  backgroundColor: selected ? theme.backgroundSelected : 'transparent',
                },
                (pressed || missed) && styles.dimmed,
              ]}>
              <View style={styles.rowMain}>
                <Legs option={option} />
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {missed ? 'Already left · ' : ''}from {ride.departureStop}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Leave {formatClockTime(leaveAt)} · arrive {formatClockTime(arriveAt)} ·{' '}
                  {option.minutes} min
                </ThemedText>
              </View>
              <Departure ride={ride} live={live} now={now} />
            </Pressable>
            {selected && onFollow !== undefined && (
              <Pressable
                onPress={onFollow}
                accessibilityRole="button"
                accessibilityHint="Opens the map with this bus's trip, step by step"
                style={({ pressed }) => [styles.follow, pressed && styles.dimmed]}>
                <SymbolView name="location.north.line.fill" size={16} tintColor={theme.accent} />
                <ThemedText type="smallBold" style={{ color: theme.accent }}>
                  Follow on map
                </ThemedText>
              </Pressable>
            )}
          </Fragment>
        );
      })}
      <ThemedText type="small" themeColor="textSecondary">
        Green times are live from MTD; others are scheduled.
      </ThemedText>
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
    borderWidth: 1.5,
    borderRadius: Spacing.three,
    padding: Spacing.two,
    minHeight: 64,
  },
  rowMain: {
    flex: 1,
    gap: 3,
  },
  legs: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  walkLeg: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: 800,
  },
  departTime: {
    fontSize: 17,
  },
  liveColumn: {
    alignItems: 'flex-end',
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dimmed: {
    opacity: 0.5,
  },
  follow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
    paddingHorizontal: Spacing.two,
  },
});
