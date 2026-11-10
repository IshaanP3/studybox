import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ActionButton } from '@/components/action-button';
import { GlassCard } from '@/components/glass-card';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function LoadingCard({ label }: { label: string }) {
  return (
    <GlassCard style={styles.row}>
      <ActivityIndicator />
      <ThemedText themeColor="textSecondary">{label}</ThemedText>
    </GlassCard>
  );
}

/** The SF Symbols a message card can show before its title. */
export type MessageIcon =
  | 'sun.max'
  | 'checkmark.circle'
  | 'exclamationmark.triangle'
  | 'house'
  | 'mappin.slash'
  | 'figure.walk'
  | 'doc.on.doc'
  | 'calendar.badge.plus'
  | 'tray'
  | 'cloud.rain'
  | 'cloud.snow'
  | 'cloud.sleet'
  | 'thermometer.snowflake'
  | 'bus'
  | 'calendar.badge.clock';

type MessageCardProps = {
  title: string;
  /** One short line under the title. */
  message: string;
  /** The longer explanation, shown when the card is tapped. */
  details?: string;
  icon?: MessageIcon;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'info' | 'error';
};

/**
 * Explains an empty or error state in one glance: a title, one line, and (when there's more to
 * say) details that open on tap. The one action that fixes it sits below, outside the tap area,
 * so pressing it never toggles the details.
 */
export function MessageCard({
  title,
  message,
  details,
  icon,
  actionLabel,
  onAction,
  tone = 'info',
}: MessageCardProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const iconColor = tone === 'error' ? theme.danger : theme.textSecondary;
  return (
    <GlassCard>
      <Pressable
        onPress={() => setOpen((shown) => !shown)}
        disabled={details === undefined}
        accessibilityRole={details === undefined ? undefined : 'button'}
        accessibilityState={details === undefined ? undefined : { expanded: open }}
        accessibilityLabel={[title, message, details].filter(Boolean).join('. ')}
        accessibilityHint={
          details === undefined ? undefined : open ? 'Hides the details' : 'Shows the details'
        }
        style={styles.body}>
        <View style={styles.titleRow}>
          {icon !== undefined && <SymbolView name={icon} size={18} tintColor={iconColor} />}
          <ThemedText
            type="smallBold"
            style={[styles.title, tone === 'error' && { color: theme.danger }]}>
            {title}
          </ThemedText>
          {details !== undefined && (
            <SymbolView
              name={open ? 'chevron.up' : 'chevron.down'}
              size={12}
              tintColor={theme.textSecondary}
            />
          )}
        </View>
        <ThemedText themeColor="textSecondary">{message}</ThemedText>
        {open && details !== undefined && (
          <Animated.View entering={FadeIn.duration(150)}>
            <ThemedText type="small" themeColor="textSecondary">
              {details}
            </ThemedText>
          </Animated.View>
        )}
      </Pressable>
      {actionLabel !== undefined && onAction !== undefined && (
        <View style={styles.action}>
          <ActionButton label={actionLabel} onPress={onAction} />
        </View>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  body: {
    gap: Spacing.one,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  title: {
    flex: 1,
    fontSize: 17,
  },
  action: {
    marginTop: Spacing.two,
    alignSelf: 'flex-start',
  },
});
