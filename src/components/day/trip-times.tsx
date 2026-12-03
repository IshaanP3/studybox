import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { timeUntil } from '@/lib/describe-trip';
import { formatClockTime } from '@/lib/format';
import type { ClassMeeting } from '@/lib/schedule';

export function MorningTimes({ wakeAt, leaveAt }: { wakeAt: Date; leaveAt: Date }) {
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

export function NextClassTimes({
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

const styles = StyleSheet.create({
  planRow: {
    gap: Spacing.one,
  },
  planLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
