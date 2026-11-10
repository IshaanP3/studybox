import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/action-button';
import { AppBackground } from '@/components/app-background';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAppMode } from '@/state/app-mode-context';

const CARDS: { icon: 'alarm' | 'checklist' | 'bus'; title: string; body: string }[] = [
  {
    icon: 'alarm',
    title: 'Know when to wake up and leave',
    body: 'Add your classes and home once. Every class day, the app works out when to wake up and when to leave, walking or by the next MTD bus.',
  },
  {
    icon: 'checklist',
    title: 'Your homework, planned',
    body: 'Canvas assignments land in your To-Do list with a time guess for each, and study sessions are fitted into the gaps between your classes.',
  },
  {
    icon: 'bus',
    title: 'Buses, weather, and reminders',
    body: 'Live bus countdowns, a heads-up when rain or snow means taking the bus, and a nudge when it’s time to leave.',
  },
];

/** The first thing a new user sees: three cards, then sample data or their own setup. */
export function Welcome() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { enterSample, finishWelcome } = useAppMode();
  const [page, setPage] = useState(0);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cardWidth = width - Spacing.three * 2;

  const trySample = async () => {
    setStarting(true);
    setError(null);
    try {
      await enterSample();
    } catch {
      setError('Couldn’t load the sample week. Try again.');
      setStarting(false);
    }
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.background, paddingTop: insets.top + Spacing.five },
      ]}>
      <AppBackground />
      <View style={styles.header}>
        <ThemedText type="title" accessibilityRole="header">
          StudyBox
        </ThemedText>
        <ThemedText themeColor="textSecondary">
          Your classes, buses, and homework in one place.
        </ThemedText>
      </View>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) =>
          setPage(Math.round(event.nativeEvent.contentOffset.x / width))
        }
        style={styles.pager}>
        {CARDS.map((card) => (
          <View key={card.title} style={[styles.page, { width }]}>
            <GlassCard style={[styles.card, { width: cardWidth }]}>
              <SymbolView name={card.icon} size={44} tintColor={theme.text} />
              <ThemedText type="subtitle">{card.title}</ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.body}>
                {card.body}
              </ThemedText>
            </GlassCard>
          </View>
        ))}
      </ScrollView>
      <View style={styles.dots} accessibilityLabel={`Card ${page + 1} of ${CARDS.length}`}>
        {CARDS.map((card, index) => (
          <View
            key={card.title}
            style={[styles.dot, { backgroundColor: index === page ? theme.accent : theme.border }]}
          />
        ))}
      </View>
      <View style={[styles.actions, { paddingBottom: insets.bottom + Spacing.four }]}>
        <ActionButton
          label="Try with sample data"
          busy={starting}
          onPress={trySample}
          accessibilityHint="Fills the app with a made-up student's week to explore"
        />
        <ActionButton
          label="Set up my own"
          variant="secondary"
          disabled={starting}
          onPress={() => finishWelcome().catch(() => undefined)}
          accessibilityHint="Starts with an empty app so you can add your classes"
        />
        {error !== null && (
          <ThemedText type="small" style={{ color: theme.danger }}>
            {error}
          </ThemedText>
        )}
        <ThemedText type="small" themeColor="textSecondary" style={styles.footnote}>
          Swipe the cards to see more. You can switch to sample data any time in Settings.
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: Spacing.three,
    gap: Spacing.one,
  },
  pager: {
    flexGrow: 0,
    marginTop: Spacing.four,
  },
  page: {
    alignItems: 'center',
  },
  card: {
    gap: Spacing.three,
    paddingVertical: Spacing.five,
  },
  body: {
    lineHeight: 22,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.two,
    marginTop: Spacing.three,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  actions: {
    marginTop: 'auto',
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  footnote: {
    textAlign: 'center',
  },
});
