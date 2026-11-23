/**
 * src/components/ui/AppBadge.tsx
 * Reusable badge / pill primitive adhering to App Steps Design Rules:
 * - Pill shape (borderRadius: 999 from radii.pill).
 * - Semantic soft tints (limeSoft, coralSoft, blueSoft, lilacSoft, surfaceTint).
 * - Always includes icon + text (never relies on color alone).
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  StyleProp,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';

export type AppBadgeVariant = 'lime' | 'coral' | 'blue' | 'lilac' | 'neutral';
export type AppBadgeSize = 'sm' | 'md';

export interface AppBadgeProps {
  label: string;
  icon?: React.ReactNode | string;
  variant?: AppBadgeVariant;
  size?: AppBadgeSize;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

export function AppBadge({
  label,
  icon,
  variant = 'neutral',
  size = 'md',
  style,
  textStyle,
}: AppBadgeProps) {
  const { colors, typography, radii, isDark } = useTheme();

  // Resolve tint & colors
  let backgroundColor: string;
  let textColor: string;
  let borderColor: string | undefined;
  let borderWidth = 0;

  switch (variant) {
    case 'lime':
      backgroundColor = colors.limeSoft;
      textColor = isDark ? colors.lime : colors.limeText;
      break;
    case 'coral':
      backgroundColor = colors.coralSoft;
      textColor = colors.coral;
      break;
    case 'blue':
      backgroundColor = colors.blueSoft;
      textColor = colors.blue;
      break;
    case 'lilac':
      backgroundColor = colors.lilacSoft;
      textColor = colors.lilac;
      break;
    case 'neutral':
    default:
      backgroundColor = colors.surfaceTint;
      textColor = colors.textSecondary;
      borderColor = colors.border;
      borderWidth = 1;
      break;
  }

  const isSmall = size === 'sm';
  const paddingVertical = isSmall ? 2 : 4;
  const paddingHorizontal = isSmall ? 8 : 10;
  const fontSize = isSmall ? 11 : 12;

  const renderedIcon =
    icon !== undefined ? (
      typeof icon === 'string' ? (
        <Text style={[styles.iconText, { color: textColor, fontSize }]} maxFontSizeMultiplier={1.3}>
          {icon}
        </Text>
      ) : (
        icon
      )
    ) : null;

  return (
    <View
      style={[
        styles.badge,
        {
          borderRadius: radii.pill,
          backgroundColor,
          paddingVertical,
          paddingHorizontal,
          borderColor,
          borderWidth,
        },
        style,
      ]}
      accessibilityRole="text"
    >
      <View style={styles.iconContainer}>{renderedIcon}</View>
      <Text
        style={[
          typography.caption,
          styles.labelText,
          {
            color: textColor,
            fontSize,
          },
          textStyle,
        ]}
        maxFontSizeMultiplier={1.3}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
  },
  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    fontWeight: '700',
  },
  labelText: {
    fontWeight: '600',
  },
});
