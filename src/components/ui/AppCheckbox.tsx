/**
 * src/components/ui/AppCheckbox.tsx
 * Reusable accessible checkbox row adhering to App Steps Design Rules:
 * - >= 48dp touch target for accessibility (WCAG AA).
 * - Acid Lime (#C6F36B) checked state with high-contrast #242424 checkmark.
 * - Subtle spring settle animation respecting reduceMotion.
 * - Supports rich interactive labels (e.g. inline legal links).
 */

import React, { useState, useEffect } from 'react';
import {
  Pressable,
  View,
  Text,
  Animated,
  StyleSheet,
  StyleProp,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';

export interface AppCheckboxProps {
  checked: boolean;
  onPress: () => void;
  label: React.ReactNode | string;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  testID?: string;
}

export function AppCheckbox({
  checked,
  onPress,
  label,
  disabled = false,
  accessibilityLabel,
  style,
  labelStyle,
  testID,
}: AppCheckboxProps) {
  const { colors, typography, reduceMotion } = useTheme();
  const [scaleAnim] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reduceMotion) return;

    if (checked) {
      Animated.sequence([
        Animated.spring(scaleAnim, {
          toValue: 1.15,
          friction: 4,
          tension: 180,
          useNativeDriver: true,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 6,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      scaleAnim.setValue(1);
    }
  }, [checked, reduceMotion, scaleAnim]);

  const accessibilityText =
    accessibilityLabel ?? (typeof label === 'string' ? label : undefined);

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={accessibilityText}
      testID={testID}
      style={[styles.container, disabled && styles.disabled, style]}
    >
      <Animated.View
        style={[
          styles.box,
          {
            borderColor: checked ? colors.lime : colors.border,
            backgroundColor: checked ? colors.lime : colors.surface,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        {checked ? (
          <Text style={[styles.checkmark, { color: colors.limeText }]}>✓</Text>
        ) : null}
      </Animated.View>

      <View style={styles.labelContainer}>
        {typeof label === 'string' ? (
          <Text
            style={[
              typography.body,
              styles.labelText,
              { color: colors.textPrimary },
              labelStyle,
            ]}
            maxFontSizeMultiplier={1.3}
          >
            {label}
          </Text>
        ) : (
          label
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 12,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  checkmark: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 16,
    textAlign: 'center',
  },
  labelContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  labelText: {
    lineHeight: 20,
  },
  disabled: {
    opacity: 0.5,
  },
});
