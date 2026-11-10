import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { Field, TextField } from '@/components/form-field';
import { DetailsToggle } from '@/components/details-toggle';
import { GlassCard } from '@/components/glass-card';
import { DaysPicker, TimeRangeFields } from '@/components/schedule-fields';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { findPlace } from '@/lib/google-places';
import {
  describeRoutine,
  PLACE_SUGGESTIONS,
  type PlaceRoutine,
  type SavedPlace,
} from '@/lib/places';
import { usePlanner } from '@/state/planner-context';

const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? '';
/** A new routine starts at 5 PM for an hour, the most common gym or dinner time. */
const DEFAULT_ROUTINE: PlaceRoutine = { days: [], startMinutes: 17 * 60, endMinutes: 18 * 60 };

function newPlaceId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Couldn’t find that place. Try another name.';
}

/** Settings → Saved places: campus suggestions, any other place, and weekly routines. */
export function SavedPlacesSettings() {
  const theme = useTheme();
  const { state, setPlaces } = usePlanner();
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  if (state.status !== 'ready') {
    return null;
  }
  const { places } = state;
  const savedNames = new Set(places.map((place) => place.name.toLowerCase()));
  const suggestions = PLACE_SUGGESTIONS.filter(
    (suggestion) => !savedNames.has(suggestion.name.toLowerCase()),
  );

  /** Looks the place up with Google, so trips go to the right spot, then saves it. */
  const addPlace = async (placeName: string, search: string, busyKey: string) => {
    if (GOOGLE_MAPS_API_KEY === '') {
      setError('The Google Maps key is missing, so places can’t be looked up.');
      return;
    }
    setBusy(busyKey);
    setError(null);
    try {
      const found = await findPlace(search, GOOGLE_MAPS_API_KEY);
      await setPlaces([
        ...places,
        { id: newPlaceId(), name: placeName.trim(), found, routine: null },
      ]);
      if (busyKey === 'custom') {
        setName('');
        setQuery('');
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  const addCustom = () => {
    if (name.trim() === '' || query.trim() === '') {
      setError('Give the place a name and what to search for, like “Gym” and “ARC Champaign”.');
      return;
    }
    if (savedNames.has(name.trim().toLowerCase())) {
      setError(`You already have a place called ${name.trim()}.`);
      return;
    }
    addPlace(name, query, 'custom').catch(() => undefined);
  };

  const confirmRemove = (place: SavedPlace) =>
    Alert.alert(`Remove ${place.name}?`, 'Its routine stops being planned too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          setPlaces(places.filter((other) => other.id !== place.id)).catch(() =>
            setError('Couldn’t remove it. Try again.'),
          ),
      },
    ]);

  const saveRoutine = async (id: string, routine: PlaceRoutine | null) => {
    await setPlaces(places.map((place) => (place.id === id ? { ...place, routine } : place)));
    setEditingId(null);
  };

  return (
    <GlassCard style={styles.card}>
      <ThemedText type="smallBold" style={styles.heading} accessibilityRole="header">
        Saved places
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Places you go besides class, like the ARC or a dining hall.
      </ThemedText>
      <DetailsToggle details="Tap a place under Go somewhere on the Day tab for walk and bus times. Give it a routine (like the ARC M W F at 5 PM) and it's planned like a class, with reminders." />

      {places.map((place) =>
        editingId === place.id ? (
          <RoutineEditor
            key={place.id}
            place={place}
            onSave={(routine) => saveRoutine(place.id, routine)}
            onCancel={() => setEditingId(null)}
          />
        ) : (
          <View key={place.id} style={styles.placeRow}>
            <SymbolView name="mappin.circle.fill" size={22} tintColor={theme.textSecondary} />
            <View style={styles.flex}>
              <ThemedText type="smallBold">{place.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {describeRoutine(place.routine) || 'No routine'} · {place.found.formattedAddress}
              </ThemedText>
            </View>
            <Pressable
              onPress={() => setEditingId(place.id)}
              accessibilityRole="button"
              accessibilityLabel={`Edit the routine for ${place.name}`}
              hitSlop={6}
              style={styles.iconButton}>
              <SymbolView name="calendar.badge.clock" size={18} tintColor={theme.accent} />
            </Pressable>
            <Pressable
              onPress={() => confirmRemove(place)}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${place.name}`}
              hitSlop={6}
              style={styles.iconButton}>
              <SymbolView name="trash" size={18} tintColor={theme.textSecondary} />
            </Pressable>
          </View>
        ),
      )}

      {suggestions.length > 0 && (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Tap to add:
          </ThemedText>
          <View style={styles.chips}>
            {suggestions.map((suggestion) => (
              <Pressable
                key={suggestion.name}
                onPress={() =>
                  addPlace(suggestion.name, suggestion.query, suggestion.name).catch(
                    () => undefined,
                  )
                }
                disabled={busy !== null}
                accessibilityRole="button"
                accessibilityLabel={`Add ${suggestion.name}`}
                style={({ pressed }) => [
                  styles.chip,
                  { borderColor: theme.accent },
                  (pressed || (busy !== null && busy !== suggestion.name)) && styles.dimmed,
                ]}>
                {busy === suggestion.name ? (
                  <ActivityIndicator />
                ) : (
                  <ThemedText type="smallBold" style={{ color: theme.accent }}>
                    + {suggestion.name}
                  </ThemedText>
                )}
              </Pressable>
            ))}
          </View>
        </>
      )}

      <Field label="Another place">
        <TextField
          value={name}
          onChangeText={(text) => {
            setName(text);
            setError(null);
          }}
          placeholder="Name, like “Work”"
          accessibilityLabel="Place name"
        />
      </Field>
      <TextField
        value={query}
        onChangeText={(text) => {
          setQuery(text);
          setError(null);
        }}
        placeholder="Place or address, like “Espresso Royale Goodwin”"
        accessibilityLabel="Place or address to look up"
        autoCorrect={false}
      />
      <View style={styles.buttons}>
        <ActionButton
          label="Find and save"
          variant="secondary"
          busy={busy === 'custom'}
          disabled={busy !== null}
          onPress={addCustom}
        />
      </View>
      {error !== null && (
        <ThemedText type="small" style={{ color: theme.danger }} accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      )}
    </GlassCard>
  );
}

/** Turn a weekly routine on or off for a place, with its days and times. */
function RoutineEditor({
  place,
  onSave,
  onCancel,
}: {
  place: SavedPlace;
  onSave: (routine: PlaceRoutine | null) => Promise<void>;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [on, setOn] = useState(place.routine !== null);
  const [routine, setRoutine] = useState<PlaceRoutine>(place.routine ?? DEFAULT_ROUTINE);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (on && routine.days.length === 0) {
      setError('Pick at least one day, or turn the routine off.');
      return;
    }
    if (on && routine.endMinutes <= routine.startMinutes) {
      setError('The end time needs to be after the start time.');
      return;
    }
    setSaving(true);
    try {
      await onSave(on ? routine : null);
    } catch {
      setError('Couldn’t save the routine. Try again.');
      setSaving(false);
    }
  };

  return (
    <View style={[styles.editor, { borderColor: theme.border }]}>
      <View style={styles.placeRow}>
        <ThemedText type="smallBold" style={styles.flex}>
          {place.name}: regular visit
        </ThemedText>
        <Switch
          value={on}
          onValueChange={(value) => {
            setOn(value);
            setError(null);
          }}
          trackColor={{ true: theme.accent }}
          accessibilityLabel={`Regular visit to ${place.name}`}
        />
      </View>
      {on && (
        <>
          <DaysPicker days={routine.days} onChange={(days) => setRoutine({ ...routine, days })} />
          <TimeRangeFields
            startMinutes={routine.startMinutes}
            endMinutes={routine.endMinutes}
            onChangeStart={(startMinutes) => setRoutine({ ...routine, startMinutes })}
            onChangeEnd={(endMinutes) => setRoutine({ ...routine, endMinutes })}
          />
        </>
      )}
      {error !== null && (
        <ThemedText type="small" style={{ color: theme.danger }}>
          {error}
        </ThemedText>
      )}
      <View style={styles.buttons}>
        <ActionButton label="Save" busy={saving} onPress={save} />
        <ActionButton label="Cancel" variant="secondary" onPress={onCancel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  heading: {
    fontSize: 17,
  },
  flex: {
    flex: 1,
  },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    minHeight: 40,
    minWidth: 60,
    paddingHorizontal: Spacing.three,
    borderWidth: 1.5,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmed: {
    opacity: 0.5,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  editor: {
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: 14,
    padding: Spacing.three,
  },
});
