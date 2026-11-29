/**
 * src/components/ui/SmoothProgressBar.tsx
 * Reusable animated sprint progress bar for App Steps:
 * - Smooth Animated.timing width animation (550ms).
 * - Strictly respects effectiveReduceMotion from useTheme().
 * - Matches exact design tokens (#C6F36B fill, #E5E5DE light / #262626 dark track).
 * - ZERO emojis.
 */

import React, { useEffect, useState } from 'react';
import {
  Animated,
  View,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';

export interface SmoothProgressBarProps {
  progressPct: number;
  height?: number;
  borderRadius?: number;
  trackColor?: string;
  fillColor?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function SmoothProgressBar({
  progressPct,
  height = 8,
  borderRadius = 4,
  trackColor,
  fillColor,
  style,
  testID,
}: SmoothProgressBarProps) {
  const { colors, isDark, effectiveReduceMotion, reduceMotion } = useTheme();
  const isReduced = effectiveReduceMotion || reduceMotion;

  const clampedPct = Math.max(0, Math.min(100, Math.round(progressPct || 0)));
  const [anim] = useState(() => new Animated.Value(isReduced ? clampedPct : 0));

  useEffect(() => {
    if (isReduced) {
      anim.setValue(clampedPct);
    } else {
      Animated.timing(anim, {
        toValue: clampedPct,
        duration: 550,
        useNativeDriver: false,
      }).start();
    }
  }, [clampedPct, isReduced, anim]);

  const width = anim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  const resolvedTrackColor = trackColor ?? (isDark ? '#262626' : '#E5E5DE');
  const resolvedFillColor = fillColor ?? colors.lime;

  return (
    <View
      testID={testID}
      style={[
        styles.track,
        {
          height,
          borderRadius,
          backgroundColor: resolvedTrackColor,
        },
        style,
      ]}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            height: '100%',
            width,
            backgroundColor: resolvedFillColor,
            borderRadius,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
  },
});
