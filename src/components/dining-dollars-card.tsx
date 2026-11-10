import DateTimePicker from '@react-native-community/datetimepicker';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Field, TextField } from '@/components/form-field';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  balanceProblem,
  defaultSemesterEnd,
  type DiningDollars,
  formatDollars,
  formatWholeDollars,
  parseCents,
  type Purchase,
  purchaseProblem,
  semesterEndProblem,
  summarize,
} from '@/lib/dining-dollars';
import { formatShortDate } from '@/lib/format';
import { dayKey } from '@/lib/prep-time';
import { loadDiningDollars, saveDiningDollars } from '@/lib/storage';

/** Purchases listed before "Show all". */
const RECENT_SHOWN = 3;
/** How long "Saved" and its Undo stay up. */
const UNDO_MS = 6_000;

type Mode = 'view' | 'setup' | 'spend';

/** "Dining Dollars" on the Dorm tab: what's left, the weekly pace, and what you've spent. */
export function DiningDollarsCard({ now }: { now: Date }) {
  const theme = useTheme();
  const [dollars, setDollars] = useState<DiningDollars | null | undefined>(undefined);
  const [mode, setMode] = useState<Mode>('view');
  const [justSaved, setJustSaved] = useState<Purchase | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadDiningDollars().then(
      (loaded) => !cancelled && setDollars(loaded),
      () => !cancelled && setDollars(null),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (justSaved === null) {
      return;
    }
    const timer = setTimeout(() => setJustSaved(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [justSaved]);

  const store = (next: DiningDollars | null) => {
    setDollars(next);
    saveDiningDollars(next).catch(() =>
      Alert.alert('Couldn’t save', 'Your Dining Dollars change wasn’t saved. Try again.'),
    );
  };

  if (dollars === undefined) {
    return (
      <GlassCard style={styles.row}>
        <ActivityIndicator />
        <ThemedText type="small" themeColor="textSecondary">
          Loading Dining Dollars…
        </ThemedText>
      </GlassCard>
    );
  }

  const header = (
    <View style={styles.row}>
      <SymbolView name="creditcard" size={18} tintColor={theme.textSecondary} />
      <ThemedText type="smallBold" accessibilityRole="header" style={styles.flex}>
        Dining Dollars
      </ThemedText>
      {dollars !== null && mode === 'view' && (
        <Pressable
          onPress={() => setMode('setup')}
          accessibilityRole="button"
          accessibilityLabel="Edit balance and semester end"
          hitSlop={8}>
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Edit
          </ThemedText>
        </Pressable>
      )}
    </View>
  );

  if (dollars === null || mode === 'setup') {
    return (
      <GlassCard style={styles.card}>
        {header}
        <SetupForm
          now={now}
          current={dollars}
          onCancel={dollars === null ? undefined : () => setMode('view')}
          onSave={(next) => {
            store(next);
            setMode('view');
          }}
        />
      </GlassCard>
    );
  }

  const summary = summarize(dollars, now);
  if (summary.semesterOver) {
    return (
      <GlassCard style={styles.card}>
        {header}
        <ThemedText type="small" themeColor="textSecondary">
          The semester is over. Set a new balance to start again.
        </ThemedText>
        <ActionButton
          label="Set a new balance"
          variant="secondary"
          onPress={() => setMode('setup')}
        />
      </GlassCard>
    );
  }

  const end = new Date(`${dollars.semesterEnd}T00:00:00`);
  const newestFirst = [...dollars.purchases].sort((a, b) => b.at.localeCompare(a.at));
  const shown = showAll ? newestFirst : newestFirst.slice(0, RECENT_SHOWN);
  const paceColor = summary.overPace ? theme.accent : theme.text;

  return (
    <GlassCard style={styles.card}>
      {header}
      <View>
        <ThemedText type="subtitle" style={{ color: paceColor }}>
          {formatDollars(summary.leftCents)} left
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          About {formatWholeDollars(summary.weeklyPaceCents)} a week until {formatShortDate(end)}
        </ThemedText>
        {summary.overPace && (
          <ThemedText type="small" style={{ color: theme.accent }}>
            You spent {formatWholeDollars(summary.spentThisWeekCents)} this week,{' '}
            {formatWholeDollars(summary.spentThisWeekCents - summary.weeklyPaceCents)} over pace
          </ThemedText>
        )}
      </View>

      {justSaved !== null && (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <ThemedText type="small" style={styles.flex}>
            Saved: {formatDollars(justSaved.cents)}
            {justSaved.place === '' ? '' : ` at ${justSaved.place}`}
          </ThemedText>
          <Pressable
            onPress={() => {
              store({
                ...dollars,
                purchases: dollars.purchases.filter((purchase) => purchase.id !== justSaved.id),
              });
              setJustSaved(null);
            }}
            accessibilityRole="button"
            hitSlop={8}>
            <ThemedText type="smallBold" style={{ color: theme.accent }}>
              Undo
            </ThemedText>
          </Pressable>
        </View>
      )}

      {mode === 'spend' ? (
        <SpendForm
          leftCents={summary.leftCents}
          onCancel={() => setMode('view')}
          onSave={(purchase) => {
            store({ ...dollars, purchases: [...dollars.purchases, purchase] });
            setJustSaved(purchase);
            setMode('view');
          }}
        />
      ) : (
        <ActionButton label="Spent" variant="secondary" onPress={() => setMode('spend')} />
      )}

      {newestFirst.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          No purchases yet. Tap Spent after you buy something with Dining Dollars.
        </ThemedText>
      ) : (
        <View style={styles.list}>
          {shown.map((purchase) => (
            <View key={purchase.id} style={styles.row}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
                {formatShortDate(new Date(purchase.at))}
                {purchase.place === '' ? '' : ` · ${purchase.place}`}
              </ThemedText>
              <ThemedText type="small">{formatDollars(purchase.cents)}</ThemedText>
              <Pressable
                onPress={() =>
                  Alert.alert(`Delete ${formatDollars(purchase.cents)}?`, undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () =>
                        store({
                          ...dollars,
                          purchases: dollars.purchases.filter((item) => item.id !== purchase.id),
                        }),
                    },
                  ])
                }
                accessibilityRole="button"
                accessibilityLabel={`Delete ${formatDollars(purchase.cents)} purchase`}
                hitSlop={8}>
                <SymbolView name="trash" size={14} tintColor={theme.textSecondary} />
              </Pressable>
            </View>
          ))}
          {newestFirst.length > RECENT_SHOWN && (
            <Pressable onPress={() => setShowAll(!showAll)} accessibilityRole="button" hitSlop={8}>
              <ThemedText type="smallBold" style={{ color: theme.accent }}>
                {showAll ? 'Show less' : `Show all ${newestFirst.length}`}
              </ThemedText>
            </Pressable>
          )}
        </View>
      )}
    </GlassCard>
  );
}

function SetupForm({
  now,
  current,
  onCancel,
  onSave,
}: {
  now: Date;
  current: DiningDollars | null;
  onCancel?: () => void;
  onSave: (dollars: DiningDollars) => void;
}) {
  const left = current === null ? null : summarize(current, now);
  const [balance, setBalance] = useState(
    left === null || left.semesterOver ? '' : (left.leftCents / 100).toFixed(2),
  );
  const [end, setEnd] = useState(() =>
    current === null || left?.semesterOver
      ? defaultSemesterEnd(now)
      : new Date(`${current.semesterEnd}T00:00:00`),
  );
  const [errors, setErrors] = useState<{ balance?: string; end?: string }>({});

  const save = () => {
    const problems = {
      balance: balanceProblem(balance) ?? undefined,
      end: semesterEndProblem(end, now) ?? undefined,
    };
    setErrors(problems);
    if (problems.balance !== undefined || problems.end !== undefined) {
      return;
    }
    const cents = parseCents(balance) ?? 0;
    // Fixing the balance keeps your purchases; a new semester starts the list over.
    const kept = current === null || left?.semesterOver ? [] : current.purchases;
    const spent = kept.reduce((total, purchase) => total + purchase.cents, 0);
    onSave({ startCents: cents + spent, semesterEnd: dayKey(end), purchases: kept });
  };

  return (
    <View style={styles.card}>
      {current === null && (
        <ThemedText type="small" themeColor="textSecondary">
          Enter your balance from the Illinois app to see how much you can spend each week.
        </ThemedText>
      )}
      <Field label="Balance" error={errors.balance}>
        <TextField
          value={balance}
          onChangeText={(text) => {
            setBalance(text);
            setErrors({ ...errors, balance: undefined });
          }}
          placeholder="212.40"
          keyboardType="decimal-pad"
          hasError={errors.balance !== undefined}
          accessibilityLabel="Balance"
        />
      </Field>
      <Field label="Last day of the semester" error={errors.end} hint="Finals end Thu, Dec 17">
        <DateTimePicker
          value={end}
          mode="date"
          display="compact"
          onValueChange={(_, date) => {
            setEnd(date);
            setErrors({ ...errors, end: undefined });
          }}
          accessibilityLabel="Last day of the semester"
        />
      </Field>
      <ActionButton label="Save" onPress={save} />
      {onCancel !== undefined && (
        <ActionButton label="Cancel" variant="secondary" onPress={onCancel} />
      )}
    </View>
  );
}

function SpendForm({
  leftCents,
  onCancel,
  onSave,
}: {
  leftCents: number;
  onCancel: () => void;
  onSave: (purchase: Purchase) => void;
}) {
  const [amount, setAmount] = useState('');
  const [place, setPlace] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);

  const save = () => {
    const problem = purchaseProblem(amount, leftCents);
    if (problem !== null) {
      setError(problem);
      return;
    }
    const at = new Date();
    onSave({
      id: `${at.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      at: at.toISOString(),
      cents: parseCents(amount) ?? 0,
      place: place.trim(),
    });
  };

  return (
    <View style={styles.card}>
      <Field label="Amount" error={error}>
        <TextField
          value={amount}
          onChangeText={(text) => {
            setAmount(text);
            setError(undefined);
          }}
          placeholder="6.50"
          keyboardType="decimal-pad"
          hasError={error !== undefined}
          accessibilityLabel="Amount spent"
          autoFocus
        />
      </Field>
      <Field label="Where (optional)">
        <TextField
          value={place}
          onChangeText={setPlace}
          placeholder="Caffeinator"
          accessibilityLabel="Where you spent it"
        />
      </Field>
      <ActionButton label="Save purchase" onPress={save} />
      <ActionButton label="Cancel" variant="secondary" onPress={onCancel} />
    </View>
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
  flex: {
    flex: 1,
  },
  list: {
    gap: Spacing.one,
  },
});
