import { StyleSheet, View } from 'react-native';

import { Tag } from '@/components/tag';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { busLineLabel } from '@/lib/commute';
import { minutesUntil, ONE_MINUTE_MS } from '@/lib/describe-trip';
import type { BusRide } from '@/lib/google-routes';

/** The countdown shows once leaving is this close. */
const COUNTDOWN_WINDOW_MS = 90 * ONE_MINUTE_MS;

/**
 * "Leave in 4 min · 22 Illini in 7 min ● live", kept current as the clock and MTD's live times
 * change. Shown once it's less than 90 minutes until you leave.
 */
export function LiveCountdown({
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

const styles = StyleSheet.create({
  countdown: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.one,
  },
});
