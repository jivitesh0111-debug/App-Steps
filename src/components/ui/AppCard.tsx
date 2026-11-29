/**
 * src/components/ui/AppCard.tsx
 * Reusable card primitive adhering to App Steps Design Rules:
 * - Rounded rectangle (borderRadius: 20 from radii.card).
 * - 1dp neutral border (#E5E5DE light / #303030 dark).
 * - 20dp internal padding.
 * - Minimal elevation & subtle tactile press scale (0.985) + softTap() when pressable.
 * - ZERO emojis.
 */

import React, { useState } from 'react';
import {
  View,
  Pressable,
  Animated,
  StyleSheet,
  StyleProp,
  ViewStyle,
  GestureResponderEvent,
  AccessibilityRole,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { SPRING_SNAPPY } from '../../lib/motion';
import { softTap } from '../../lib/haptics';

export interface AppCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: (event: GestureResponderEvent) => void;
  variant?: 'default' | 'tinted' | 'elevated';
  testID?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

export function AppCard({
  children,
  style,
  onPress,
  variant = 'default',
  testID,
  accessibilityRole,
  accessibilityLabel,
  accessibilityHint,
}: AppCardProps) {
  const { colors, radii, isDark, reduceMotion, effectiveReduceMotion, hapticsEnabled } = useTheme();
  const isReduced = effectiveReduceMotion || reduceMotion;

  const [scaleAnim] = useState(() => new Animated.Value(1));

  const backgroundColor =
    variant === 'tinted'
      ? colors.surfaceTint
      : variant === 'elevated'
      ? colors.elevated
      : colors.surface;

  const cardStyle: ViewStyle = {
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
    backgroundColor,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: isDark ? 0 : 0.04,
    shadowRadius: 3,
    elevation: 1,
  };

  if (onPress) {
    const handlePressIn = () => {
      if (!isReduced) {
        Animated.spring(scaleAnim, {
          toValue: 0.985,
          ...SPRING_SNAPPY,
          useNativeDriver: true,
        }).start();
      }
    };

    const handlePressOut = () => {
      if (!isReduced) {
        Animated.spring(scaleAnim, {
          toValue: 1,
          ...SPRING_SNAPPY,
          useNativeDriver: true,
        }).start();
      }
    };

    const handlePress = (e: GestureResponderEvent) => {
      softTap(hapticsEnabled).catch(() => {});
      onPress(e);
    };

    return (
      <Animated.View style={[{ transform: [{ scale: scaleAnim }] }, styles.container]}>
        <Pressable
          onPress={handlePress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          accessibilityRole={accessibilityRole ?? 'button'}
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={accessibilityHint}
          testID={testID}
          style={({ pressed }) => [
            styles.container,
            cardStyle,
            pressed && { opacity: 0.94 },
            style,
          ]}
        >
          {children}
        </Pressable>
      </Animated.View>
    );
  }

  return (
    <View
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[styles.container, cardStyle, style]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
});
