import { Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { type ReactElement, type ReactNode, useState } from 'react';
import { Pressable, type RefreshControlProps, ScrollView, StyleSheet, View } from 'react-native';

import { AppBackground } from '@/components/app-background';
import { TimerBar } from '@/components/study-timer';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAppMode } from '@/state/app-mode-context';

type ScreenProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  refreshControl?: ReactElement<RefreshControlProps>;
  /**
   * Show the title as the tab stack's native large title, which shrinks as you scroll, instead
   * of in the page. The stack's layout draws the background then.
   */
  nativeTitle?: boolean;
};

/**
 * Scrolling page with a large title, sized to stay clear of the status bar and tab bar. In
 * sample mode it starts with a banner saying so, with a way out.
 */
export function Screen({
  title,
  subtitle,
  children,
  refreshControl,
  nativeTitle = false,
}: ScreenProps) {
  const theme = useTheme();
  const { mode } = useAppMode();
  return (
    <View style={[styles.container, !nativeTitle && { backgroundColor: theme.background }]}>
      {nativeTitle ? <Stack.Screen options={{ title }} /> : <AppBackground />}
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        refreshControl={refreshControl}>
        {(!nativeTitle || subtitle !== undefined) && (
          <View style={styles.header}>
            {!nativeTitle && (
              <ThemedText type="subtitle" accessibilityRole="header">
                {title}
              </ThemedText>
            )}
            {subtitle !== undefined && (
              <ThemedText themeColor="textSecondary">{subtitle}</ThemedText>
            )}
          </View>
        )}
        {mode === 'sample' && <SampleBanner />}
        <TimerBar />
        {children}
      </ScrollView>
    </View>
  );
}

function SampleBanner() {
  const theme = useTheme();
  const { exitSample } = useAppMode();
  const [leaving, setLeaving] = useState(false);
  return (
    <View style={[styles.banner, { borderColor: theme.border }]}>
      <SymbolView name="sparkles" size={18} tintColor={theme.textSecondary} />
      <ThemedText type="small" style={styles.bannerText}>
        <ThemedText type="smallBold">Sample data</ThemedText> · a made-up student&apos;s week. Your
        own data is safe.
      </ThemedText>
      <Pressable
        onPress={() => {
          setLeaving(true);
          exitSample().catch(() => setLeaving(false));
        }}
        disabled={leaving}
        accessibilityRole="button"
        accessibilityLabel="Exit sample data"
        accessibilityHint="Goes back to your own classes and to-dos"
        hitSlop={8}
        style={({ pressed }) => [styles.bannerButton, pressed && styles.pressed]}>
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          {leaving ? 'Leaving…' : 'Exit'}
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  bannerText: {
    flex: 1,
  },
  bannerButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
  },
  pressed: {
    opacity: 0.7,
  },
  container: {
    flex: 1,
  },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
  header: {
    marginBottom: Spacing.one,
  },
});
