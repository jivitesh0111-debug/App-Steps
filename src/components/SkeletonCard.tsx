import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  View,
  Animated,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { theme } from '../theme';

export interface SkeletonCardProps {
  count?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonCard({ count = 1, style }: SkeletonCardProps) {
  const [pulseAnim] = useState(() => new Animated.Value(0.35));

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.85,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.35,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    );

    animation.start();

    return () => animation.stop();
  }, [pulseAnim]);

  const items = Array.from({ length: Math.max(1, count) });

  return (
    <View style={[styles.wrapper, style]}>
      {items.map((_, index) => (
        <View key={index} style={styles.cardContainer}>
          {/* Top meta row */}
          <View style={styles.metaRow}>
            <Animated.View style={[styles.skeletonBlock, styles.tagPill, { opacity: pulseAnim }]} />
            <Animated.View style={[styles.skeletonBlock, styles.badgePill, { opacity: pulseAnim }]} />
          </View>

          {/* Title and subtitle bars */}
          <Animated.View style={[styles.skeletonBlock, styles.titleBar, { opacity: pulseAnim }]} />
          <Animated.View style={[styles.skeletonBlock, styles.subtitleBar, { opacity: pulseAnim }]} />

          {/* Progress row */}
          <View style={styles.progressRow}>
            <Animated.View style={[styles.skeletonBlock, styles.progressLabel, { opacity: pulseAnim }]} />
            <Animated.View style={[styles.skeletonBlock, styles.progressPct, { opacity: pulseAnim }]} />
          </View>

          {/* Progress bar line */}
          <View style={styles.progressBarTrack}>
            <Animated.View style={[styles.progressBarFill, { opacity: pulseAnim }]} />
          </View>

          {/* Footer day info */}
          <Animated.View style={[styles.skeletonBlock, styles.footerInfoBar, { opacity: pulseAnim }]} />

          {/* Button block placeholder */}
          <View style={styles.buttonBlockRow}>
            <Animated.View style={[styles.skeletonBlock, styles.buttonBlock, { opacity: pulseAnim }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: theme.spacing.lg,
  },
  cardContainer: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  skeletonBlock: {
    backgroundColor: theme.colors.surfaceMuted,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  tagPill: {
    width: 84,
    height: 18,
    borderRadius: theme.borderRadius.full,
  },
  badgePill: {
    width: 90,
    height: 18,
    borderRadius: theme.borderRadius.sm,
  },
  titleBar: {
    width: '75%',
    height: 20,
    borderRadius: theme.borderRadius.sm,
    marginBottom: theme.spacing.xs + 2,
  },
  subtitleBar: {
    width: '50%',
    height: 14,
    borderRadius: theme.borderRadius.sm,
    marginBottom: theme.spacing.md,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xs + 2,
  },
  progressLabel: {
    width: 130,
    height: 13,
    borderRadius: theme.borderRadius.sm,
  },
  progressPct: {
    width: 36,
    height: 13,
    borderRadius: theme.borderRadius.sm,
  },
  progressBarTrack: {
    width: '100%',
    height: 8,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surfaceMuted,
    overflow: 'hidden',
    marginBottom: theme.spacing.sm,
  },
  progressBarFill: {
    width: '40%',
    height: '100%',
    backgroundColor: theme.colors.border,
    borderRadius: theme.borderRadius.full,
  },
  footerInfoBar: {
    width: 140,
    height: 13,
    borderRadius: theme.borderRadius.sm,
    marginBottom: theme.spacing.md,
  },
  buttonBlockRow: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingTop: theme.spacing.sm,
  },
  buttonBlock: {
    width: '100%',
    height: 40,
    borderRadius: theme.borderRadius.xl,
  },
});
