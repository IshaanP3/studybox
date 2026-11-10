import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useWeekMenus } from '@/hooks/use-dining';
import { useTheme } from '@/hooks/use-theme';
import { describeServing, findFavorites, type MealPeriod } from '@/lib/dining';
import { useFavorites } from '@/state/favorites-context';

/** Only the soonest few are listed, so the card stays short. */
const MAX_SHOWN = 5;

/** "Your favorites this week": where and when your starred dishes are served next. */
export function FavoritesCard({
  periods,
  now,
  refreshCount,
}: {
  periods: MealPeriod[];
  now: Date;
  /** Changes on pull-to-refresh, to look the menus up again. */
  refreshCount: number;
}) {
  const theme = useTheme();
  const { favorites } = useFavorites();
  const starred = favorites ?? [];
  const menus = useWeekMenus(periods, now, starred.length > 0, refreshCount);

  let body;
  if (favorites === null) {
    return null;
  } else if (starred.length === 0) {
    body = (
      <ThemedText type="small" themeColor="textSecondary">
        Tap the star next to a dish below, and this shows when and where it&apos;s served this week.
      </ThemedText>
    );
  } else if (menus.status === 'error') {
    body = (
      <ThemedText type="small" themeColor="textSecondary">
        Couldn&apos;t check this week&apos;s menus. Pull down to try again.
      </ThemedText>
    );
  } else if (menus.status !== 'ready') {
    body = (
      <View style={styles.row}>
        <ActivityIndicator />
        <ThemedText type="small" themeColor="textSecondary">
          Checking this week&apos;s menus…
        </ThemedText>
      </View>
    );
  } else {
    const servings = findFavorites(menus.data, periods, starred, now);
    body =
      servings.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          None of your {starred.length} {starred.length === 1 ? 'favorite is' : 'favorites are'} on
          this week&apos;s posted menus yet.
        </ThemedText>
      ) : (
        <View style={styles.list}>
          {servings.slice(0, MAX_SHOWN).map((serving) => (
            <ThemedText
              key={`${serving.dish}-${serving.hall.id}-${serving.meal.startsAt.getTime()}`}
              type="small">
              <ThemedText type="smallBold">{serving.dish}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {' '}
                · {describeServing(serving, now)}
              </ThemedText>
            </ThemedText>
          ))}
          {servings.length > MAX_SHOWN && (
            <ThemedText type="small" themeColor="textSecondary">
              and {servings.length - MAX_SHOWN} more this week
            </ThemedText>
          )}
        </View>
      );
  }

  return (
    <GlassCard style={styles.card}>
      <View style={styles.row}>
        <SymbolView name="star.fill" size={18} tintColor={theme.accent} />
        <ThemedText type="smallBold" accessibilityRole="header">
          Your favorites this week
        </ThemedText>
      </View>
      {body}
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
  },
  list: {
    gap: Spacing.one,
  },
});
