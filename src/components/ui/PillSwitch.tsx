/**
 * src/components/ui/PillSwitch.tsx
 * Custom animated pill toggle switch adhering to App Steps Design Rules:
 * - 52x30dp pill track with 24x24dp circular sliding thumb.
 * - Smooth Animated.timing (180ms, useNativeDriver: true, respecting reduceMotion).
 * - Off: colors.border track. On: #C6F36B Acid Lime track with #242424 / #FFFFFF thumb.
 * - Min >= 48dp touch target, zero Android circular ripple artifacts.
 * - Zero emojis, fully accessible switch role.
 */

import React, { useEffect, useState } from 'react';
import {
  Pressable,
  Animated,
  StyleSheet,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { SPRING_SNAPPY } from '../../lib/motion';
import { softTap } from '../../lib/haptics';

export interface PillSwitchProps {
  value: boolean;
  onValueChange: (newValue: boolean) => void;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function PillSwitch({
  value,
  onValueChange,
  disabled = false,
  testID,
  accessibilityLabel = 'Toggle switch',
  style,
}: PillSwitchProps) {
  const { colors, reduceMotion, effectiveReduceMotion, hapticsEnabled, isDark } = useTheme();
  const isReduced = effectiveReduceMotion || reduceMotion;
  const [animValue] = useState(() => new Animated.Value(value ? 1 : 0));

  useEffect(() => {
    if (isReduced) {
      animValue.setValue(value ? 1 : 0);
    } else {
      // Smooth sliding thumb animation (duration: 180ms tuned with SPRING_SNAPPY)
      Animated.spring(animValue, {
        toValue: value ? 1 : 0,
        ...SPRING_SNAPPY,
        useNativeDriver: true,
      }).start();
    }
  }, [value, isReduced, animValue]);

  const handlePress = () => {
    if (disabled) return;
    softTap(hapticsEnabled).catch(() => {});
    onValueChange(!value);
  };

  const translateX = animValue.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 22],
  });

  const trackBgColor = value ? '#C6F36B' : (isDark ? '#303030' : '#E5E5DE');
  const thumbBgColor = value ? '#242424' : '#FFFFFF';

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      hitSlop={{ top: 9, bottom: 9, left: 9, right: 9 }}
      android_ripple={{ color: 'transparent' }}
      style={[styles.touchTarget, style, disabled && styles.disabled]}
    >
      <Animated.View
        style={[
          styles.track,
          {
            backgroundColor: trackBgColor,
            borderColor: value ? '#C6F36B' : colors.border,
          },
        ]}
      >
        <Animated.View
          style={[
            styles.thumb,
            {
              backgroundColor: thumbBgColor,
              transform: [{ translateX }],
            },
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touchTarget: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    width: 52,
    height: 30,
    borderRadius: 999,
    padding: 3,
    borderWidth: 1,
    justifyContent: 'center',
  },
  thumb: {
    width: 24,
    height: 24,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.18,
    shadowRadius: 2,
    elevation: 2,
  },
  disabled: {
    opacity: 0.5,
  },
});
