/**
 * src/components/ui/AppCard.tsx
 * Reusable card primitive adhering to App Steps Design Rules:
 * - Rounded rectangle (borderRadius: 20 from radii.card).
 * - 1dp neutral border (#E5E5DE light / #303030 dark).
 * - 20dp internal padding.
 * - Minimal elevation & optional press handling.
 */

import React from 'react';
import {
  View,
  Pressable,
  StyleSheet,
  StyleProp,
  ViewStyle,
  GestureResponderEvent,
  AccessibilityRole,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';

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
  const { colors, radii, isDark } = useTheme();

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
    return (
      <Pressable
        onPress={onPress}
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
