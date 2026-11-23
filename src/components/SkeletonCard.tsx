/**
 * src/components/SkeletonCard.tsx
 * Skeleton loading card placeholder adhering to App Steps Design Rules:
 * - Uses useTheme() tokens for seamless Light, Pure-Black Dark, and System modes.
 * - Respects reduceMotion accessibility setting.
 */

import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  View,
  Animated,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';

export interface SkeletonCardProps {
  count?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonCard({ count = 1, style }: SkeletonCardProps) {
  const { colors, radii, isDark, reduceMotion } = useTheme();
  const [pulseAnim] = useState(() => new Animated.Value(0.35));

  useEffect(() => {
    if (reduceMotion) {
      pulseAnim.setValue(0.6);
      return;
    }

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
  }, [pulseAnim, reduceMotion]);

  const items = Array.from({ length: Math.max(1, count) });
  const blockBg = isDark ? colors.surfaceTint : '#EAEAE2';
  const trackBg = isDark ? '#1C1C1C' : '#EAEAE2';
  const fillBg = isDark ? '#303030' : '#D0D0C8';

  return (
    <View style={[styles.wrapper, style]}>
      {items.map((_, index) => (
        <View
          key={index}
          style={[
            styles.cardContainer,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.card,
              shadowOpacity: isDark ? 0 : 0.04,
            },
          ]}
        >
          {/* Top meta row */}
          <View style={styles.metaRow}>
            <Animated.View
              style={[
                styles.skeletonBlock,
                styles.tagPill,
                { backgroundColor: blockBg, borderRadius: radii.pill, opacity: pulseAnim },
              ]}
            />
            <Animated.View
              style={[
                styles.skeletonBlock,
                styles.badgePill,
                { backgroundColor: blockBg, borderRadius: radii.pill, opacity: pulseAnim },
              ]}
            />
          </View>

          {/* Title and subtitle bars */}
          <Animated.View
            style={[
              styles.skeletonBlock,
              styles.titleBar,
              { backgroundColor: blockBg, opacity: pulseAnim },
            ]}
          />
          <Animated.View
            style={[
              styles.skeletonBlock,
              styles.subtitleBar,
              { backgroundColor: blockBg, opacity: pulseAnim },
            ]}
          />

          {/* Progress row */}
          <View style={styles.progressRow}>
            <Animated.View
              style={[
                styles.skeletonBlock,
                styles.progressLabel,
                { backgroundColor: blockBg, opacity: pulseAnim },
              ]}
            />
            <Animated.View
              style={[
                styles.skeletonBlock,
                styles.progressPct,
                { backgroundColor: blockBg, opacity: pulseAnim },
              ]}
            />
          </View>

          {/* Progress bar line */}
          <View style={[styles.progressBarTrack, { backgroundColor: trackBg, borderRadius: radii.pill }]}>
            <Animated.View
              style={[
                styles.progressBarFill,
                { backgroundColor: fillBg, borderRadius: radii.pill, opacity: pulseAnim },
              ]}
            />
          </View>

          {/* Footer day info */}
          <Animated.View
            style={[
              styles.skeletonBlock,
              styles.footerInfoBar,
              { backgroundColor: blockBg, opacity: pulseAnim },
            ]}
          />

          {/* Button block placeholder */}
          <View style={[styles.buttonBlockRow, { borderTopColor: colors.border }]}>
            <Animated.View
              style={[
                styles.skeletonBlock,
                styles.buttonBlock,
                {
                  backgroundColor: blockBg,
                  borderRadius: radii.button,
                  opacity: pulseAnim,
                },
              ]}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 16,
  },
  cardContainer: {
    borderWidth: 1,
    padding: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 3,
    elevation: 1,
  },
  skeletonBlock: {
    borderRadius: 8,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  tagPill: {
    width: 84,
    height: 18,
  },
  badgePill: {
    width: 90,
    height: 18,
  },
  titleBar: {
    width: '75%',
    height: 20,
    marginBottom: 6,
  },
  subtitleBar: {
    width: '50%',
    height: 14,
    marginBottom: 16,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressLabel: {
    width: 130,
    height: 13,
  },
  progressPct: {
    width: 36,
    height: 13,
  },
  progressBarTrack: {
    width: '100%',
    height: 8,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressBarFill: {
    width: '40%',
    height: '100%',
  },
  footerInfoBar: {
    width: 140,
    height: 13,
    marginBottom: 16,
  },
  buttonBlockRow: {
    borderTopWidth: 1,
    paddingTop: 8,
  },
  buttonBlock: {
    width: '100%',
    height: 44,
  },
});
