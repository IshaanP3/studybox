import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Field, TextField } from '@/components/form-field';
import { GlassCard } from '@/components/glass-card';
import { DaysPicker, TimeRangeFields } from '@/components/schedule-fields';
import { Tag } from '@/components/tag';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useClock } from '@/hooks/use-clock';
import { useTheme } from '@/hooks/use-theme';
import { formatClockTime } from '@/lib/format';
import {
  DEFAULT_HALL_INFO,
  describeOpenHours,
  describeQuietHours,
  type HallInfo,
  hoursProblem,
  packageReminderTimes,
  phoneProblem,
  telLink,
  type WeeklyHours,
} from '@/lib/hall-info';
import {
  cancelPackageReminders,
  type NotificationAccess,
  notificationAccess,
  requestNotificationAccess,
  schedulePackageReminders,
} from '@/lib/notifications';
import { loadHallInfo, saveHallInfo } from '@/lib/storage';
import { useAppMode } from '@/state/app-mode-context';

const TICK_MS = 60_000;
/** Hours a new pickup or quiet-hours entry starts with, before you change them. */
const NEW_PICKUP_HOURS: WeeklyHours = {
  days: [1, 2, 3, 4, 5],
  startMinutes: 10 * 60,
  endMinutes: 17 * 60,
};
const NEW_QUIET_HOURS: WeeklyHours = {
  days: [0, 1, 2, 3, 4, 5, 6],
  startMinutes: 22 * 60,
  endMinutes: 8 * 60,
};

/** Your hall on the Dorm tab: desk and pickup hours, quiet hours, notes, and package reminders. */
export function HallCard() {
  const theme = useTheme();
  const now = useClock(TICK_MS);
  const { mode } = useAppMode();
  // Sample mode never sends notifications to whoever's phone it is.
  const notify = mode === 'real';
  const [info, setInfo] = useState<HallInfo | null>(null);
  const [editing, setEditing] = useState(false);
  const [access, setAccess] = useState<NotificationAccess | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadHallInfo().then(
      (loaded) => !cancelled && setInfo(loaded),
      () => !cancelled && setInfo(DEFAULT_HALL_INFO),
    );
    if (notify) {
      notificationAccess().then(
        (answer) => !cancelled && setAccess(answer),
        () => undefined,
      );
    }
    return () => {
      cancelled = true;
    };
  }, [notify]);

  if (info === null) {
    return (
      <GlassCard style={styles.row}>
        <ActivityIndicator />
        <ThemedText type="small" themeColor="textSecondary">
          Loading hall info…
        </ThemedText>
      </GlassCard>
    );
  }

  /** Saves, and keeps the package reminders in step with what's saved. */
  const store = (next: HallInfo) => {
    setInfo(next);
    saveHallInfo(next).catch(() => Alert.alert('Couldn’t save', 'Your hall info wasn’t saved.'));
    if (!notify) {
      return;
    }
    const reminders =
      next.packageSince === null || next.pickupHours === null
        ? []
        : packageReminderTimes(next.pickupHours, new Date(next.packageSince), new Date());
    (reminders.length === 0
      ? cancelPackageReminders()
      : schedulePackageReminders(next.pickupPlace, reminders)
    ).catch(() => undefined);
  };

  const header = (
    <View style={styles.row}>
      <SymbolView name="building.2" size={18} tintColor={theme.textSecondary} />
      <ThemedText type="smallBold" accessibilityRole="header" style={styles.flex}>
        {info.hallName}
      </ThemedText>
      {!editing && (
        <Pressable
          onPress={() => setEditing(true)}
          accessibilityRole="button"
          accessibilityLabel="Edit hall info"
          hitSlop={8}>
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Edit
          </ThemedText>
        </Pressable>
      )}
    </View>
  );

  if (editing) {
    return (
      <GlassCard style={styles.card}>
        {header}
        <HallForm
          info={info}
          onCancel={() => setEditing(false)}
          onSave={(next) => {
            store(next);
            setEditing(false);
          }}
        />
      </GlassCard>
    );
  }

  const call = (phone: string) => {
    Linking.openURL(telLink(phone)).catch(() => Alert.alert('Couldn’t open the phone app'));
  };

  return (
    <GlassCard style={styles.card}>
      {header}
      <View style={styles.lines}>
        <ThemedText type="small">{describeOpenHours('Front desk', info.deskHours, now)}</ThemedText>
        {info.pickupHours === null ? (
          <Pressable onPress={() => setEditing(true)} accessibilityRole="button" hitSlop={8}>
            <ThemedText type="small" style={{ color: theme.accent }}>
              Add pickup hours for {info.pickupPlace}
            </ThemedText>
          </Pressable>
        ) : (
          <ThemedText type="small">
            {describeOpenHours('Package pickup', info.pickupHours, now)}
          </ThemedText>
        )}
        {info.quietHours !== null && (
          <ThemedText type="small">{describeQuietHours(info.quietHours, now)}</ThemedText>
        )}
        {info.notes.trim() !== '' && (
          <ThemedText type="small" themeColor="textSecondary">
            {info.notes.trim()}
          </ThemedText>
        )}
      </View>

      {info.packageSince === null ? (
        <ActionButton
          label="Package waiting"
          variant="secondary"
          onPress={() => store({ ...info, packageSince: new Date().toISOString() })}
          accessibilityHint="Reminds you to pick it up while pickup is open"
        />
      ) : (
        <View style={styles.lines} accessibilityLiveRegion="polite">
          <View style={styles.row}>
            <Tag label="Package" tone="neutral" />
            <ThemedText type="small" style={styles.flex}>
              Package waiting since {formatClockTime(new Date(info.packageSince))} · pick up at{' '}
              {info.pickupPlace}
            </ThemedText>
          </View>
          {info.pickupHours === null && (
            <ThemedText type="small" themeColor="textSecondary">
              Reminders need pickup hours. Tap Edit to add them.
            </ThemedText>
          )}
          <ActionButton label="Picked up" onPress={() => store({ ...info, packageSince: null })} />
        </View>
      )}

      <View style={styles.calls}>
        <Pressable onPress={() => call(info.deskPhone)} accessibilityRole="link" hitSlop={8}>
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Call desk
          </ThemedText>
        </Pressable>
        <Pressable onPress={() => call(info.pickupPhone)} accessibilityRole="link" hitSlop={8}>
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Call {info.pickupPlace.split(' ')[0]}
          </ThemedText>
        </Pressable>
      </View>

      {notify && access !== null && access !== 'granted' && info.packageSince !== null && (
        <View style={styles.row}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
            Package reminders need notifications turned on.
          </ThemedText>
          <Pressable
            onPress={async () => {
              const answer = await requestNotificationAccess();
              setAccess(answer);
              if (answer !== 'granted') {
                await Linking.openSettings();
              }
            }}
            accessibilityRole="button"
            hitSlop={8}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Turn on
            </ThemedText>
          </Pressable>
        </View>
      )}
    </GlassCard>
  );
}

type FormErrors = Partial<
  Record<'deskPhone' | 'pickupPhone' | 'desk' | 'pickup' | 'quiet', string>
>;

/** Checks the form, or returns no errors when it can be saved. */
export function hallFormErrors(info: HallInfo): FormErrors {
  const errors: FormErrors = {
    deskPhone: phoneProblem(info.deskPhone) ?? undefined,
    pickupPhone: phoneProblem(info.pickupPhone) ?? undefined,
    desk: hoursProblem(info.deskHours) ?? undefined,
    pickup: info.pickupHours === null ? undefined : (hoursProblem(info.pickupHours) ?? undefined),
    quiet: info.quietHours === null ? undefined : (hoursProblem(info.quietHours) ?? undefined),
  };
  return Object.fromEntries(Object.entries(errors).filter(([, error]) => error !== undefined));
}

function HallForm({
  info,
  onCancel,
  onSave,
}: {
  info: HallInfo;
  onCancel: () => void;
  onSave: (info: HallInfo) => void;
}) {
  const [draft, setDraft] = useState(info);
  const [errors, setErrors] = useState<FormErrors>({});
  const update = (fields: Partial<HallInfo>) =>
    setDraft((previous) => ({ ...previous, ...fields }));

  const save = () => {
    const problems = hallFormErrors(draft);
    setErrors(problems);
    if (Object.keys(problems).length === 0) {
      onSave({
        ...draft,
        notes: draft.notes.trim(),
        pickupPlace: draft.pickupPlace.trim() || info.pickupPlace,
      });
    }
  };

  return (
    <View style={styles.card}>
      <Field label="Front desk hours" error={errors.desk}>
        <HoursFields hours={draft.deskHours} onChange={(deskHours) => update({ deskHours })} />
      </Field>
      <Field label="Front desk phone" error={errors.deskPhone}>
        <TextField
          value={draft.deskPhone}
          onChangeText={(deskPhone) => update({ deskPhone })}
          keyboardType="phone-pad"
          hasError={errors.deskPhone !== undefined}
          accessibilityLabel="Front desk phone"
        />
      </Field>
      <Field label="Package pickup place">
        <TextField
          value={draft.pickupPlace}
          onChangeText={(pickupPlace) => update({ pickupPlace })}
          accessibilityLabel="Package pickup place"
        />
      </Field>
      <Field label="Package pickup phone" error={errors.pickupPhone}>
        <TextField
          value={draft.pickupPhone}
          onChangeText={(pickupPhone) => update({ pickupPhone })}
          keyboardType="phone-pad"
          hasError={errors.pickupPhone !== undefined}
          accessibilityLabel="Package pickup phone"
        />
      </Field>
      <OptionalHours
        label="Package pickup hours"
        hours={draft.pickupHours}
        fallback={NEW_PICKUP_HOURS}
        error={errors.pickup}
        onChange={(pickupHours) => update({ pickupHours })}
      />
      <OptionalHours
        label="Quiet hours"
        hours={draft.quietHours}
        fallback={NEW_QUIET_HOURS}
        error={errors.quiet}
        onChange={(quietHours) => update({ quietHours })}
      />
      <Field label="Notes">
        <TextField
          value={draft.notes}
          onChangeText={(notes) => update({ notes })}
          placeholder="Bring your i-card"
          multiline
          accessibilityLabel="Notes"
        />
      </Field>
      <ActionButton label="Save" onPress={save} />
      <ActionButton label="Cancel" variant="secondary" onPress={onCancel} />
    </View>
  );
}

function HoursFields({
  hours,
  onChange,
}: {
  hours: WeeklyHours;
  onChange: (hours: WeeklyHours) => void;
}) {
  return (
    <View style={styles.lines}>
      <DaysPicker days={hours.days} onChange={(days) => onChange({ ...hours, days })} />
      <TimeRangeFields
        startMinutes={hours.startMinutes}
        endMinutes={hours.endMinutes}
        onChangeStart={(startMinutes) => onChange({ ...hours, startMinutes })}
        onChangeEnd={(endMinutes) => onChange({ ...hours, endMinutes })}
      />
    </View>
  );
}

/** Hours you may not have yet: "Add" to start them, "Remove" to go back to none. */
function OptionalHours({
  label,
  hours,
  fallback,
  error,
  onChange,
}: {
  label: string;
  hours: WeeklyHours | null;
  fallback: WeeklyHours;
  error?: string;
  onChange: (hours: WeeklyHours | null) => void;
}) {
  const theme = useTheme();
  return (
    <Field
      label={label}
      error={error}
      hint={hours === null ? 'Not added yet' : 'An end before the start runs past midnight.'}>
      {hours !== null && <HoursFields hours={hours} onChange={onChange} />}
      <Pressable
        onPress={() => onChange(hours === null ? fallback : null)}
        accessibilityRole="button"
        accessibilityLabel={
          hours === null ? `Add ${label.toLowerCase()}` : `Remove ${label.toLowerCase()}`
        }
        hitSlop={8}>
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          {hours === null ? 'Add' : 'Remove'}
        </ThemedText>
      </Pressable>
    </Field>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
  },
  lines: {
    gap: Spacing.one,
  },
  calls: {
    flexDirection: 'row',
    gap: Spacing.four,
  },
});
