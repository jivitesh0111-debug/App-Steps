/**
 * src/components/ui/AppButton.tsx
 * Reusable button primitive adhering to App Steps Design Rules:
 * - Variants: primary (Acid Lime #C6F36B with #242424 Ink text), primaryDark (high-contrast dark pill),
 *   secondary (bordered neutral surface), destructive (Coral #FF805D).
 * - minHeight: 52, borderRadius: 16, touch target >= 48x48dp.
 * - Subtle press scale (0.98 over 120ms, respecting reduceMotion).
 * - Loading spinner & accessible states.
 */

import React, { useState, useMemo } from 'react';
import {
  Pressable,
  Animated,
  Text,
  ActivityIndicator,
  StyleSheet,
  StyleProp,
  ViewStyle,
  TextStyle,
  GestureResponderEvent,
  View,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { SPRING_SNAPPY } from '../../lib/motion';
import { pressConfirm, softTap } from '../../lib/haptics';

export type AppButtonVariant = 'primary' | 'primaryDark' | 'secondary' | 'destructive' | 'coral' | 'lilac';
export type AppButtonSize = 'sm' | 'md' | 'lg';

export interface AppButtonProps {
  title?: string;
  children?: React.ReactNode;
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  isLoading?: boolean;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  numberOfLines?: number;
  onPress?: (event: GestureResponderEvent) => void;
  onPressIn?: (event: GestureResponderEvent) => void;
  onPressOut?: (event: GestureResponderEvent) => void;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

const LAYOUT_STYLE_KEYS = new Set([
  'flex',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'alignSelf',
  'width',
  'minWidth',
  'maxWidth',
  'margin',
  'marginHorizontal',
  'marginVertical',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'position',
  'top',
  'bottom',
  'left',
  'right',
  'zIndex',
]);

export function AppButton({
  title,
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  style,
  textStyle,
  numberOfLines = 1,
  onPress,
  onPressIn,
  onPressOut,
  testID,
  accessibilityLabel,
  accessibilityHint,
}: AppButtonProps) {
  const { colors, typography, radii, reduceMotion, effectiveReduceMotion, hapticsEnabled, isDark } = useTheme();
  const isReduced = effectiveReduceMotion || reduceMotion;
  const [scaleAnim] = useState(() => new Animated.Value(1));

  const isInteractive = !disabled && !isLoading;

  const handlePressIn = (e: GestureResponderEvent) => {
    if (!isReduced && isInteractive) {
      Animated.spring(scaleAnim, {
        toValue: 0.965,
        ...SPRING_SNAPPY,
        useNativeDriver: true,
      }).start();
    }
    onPressIn?.(e);
  };

  const handlePressOut = (e: GestureResponderEvent) => {
    if (!isReduced) {
      Animated.spring(scaleAnim, {
        toValue: 1,
        ...SPRING_SNAPPY,
        useNativeDriver: true,
      }).start();
    }
    onPressOut?.(e);
  };

  const handlePress = (e: GestureResponderEvent) => {
    if (!isInteractive) return;
    if (variant === 'primary' || variant === 'primaryDark') {
      pressConfirm(hapticsEnabled).catch(() => {});
    } else {
      softTap(hapticsEnabled).catch(() => {});
    }
    onPress?.(e);
  };

  // Resolve visual styling based on variant & state
  let backgroundColor: string;
  let borderColor: string | undefined;
  let borderWidth = 0;
  let textColor: string;

  switch (variant) {
    case 'primary':
      backgroundColor = colors.lime;
      textColor = colors.limeText; // #242424 for >=4.5:1 contrast
      break;
    case 'primaryDark':
      backgroundColor = colors.darkSurface;
      textColor = '#F5F5F0';
      break;
    case 'secondary':
      backgroundColor = colors.surface;
      borderColor = colors.border;
      borderWidth = 1;
      textColor = colors.textPrimary;
      break;
    case 'destructive':
    case 'coral':
      backgroundColor = colors.coral;
      textColor = '#242424'; // High-contrast Ink text on Coral
      break;
    case 'lilac':
      backgroundColor = colors.lilac;
      textColor = '#242424'; // High-contrast Ink text on Lilac
      break;
    default:
      backgroundColor = colors.lime;
      textColor = colors.limeText;
  }

  if (disabled) {
    backgroundColor = colors.disabledSurface;
    borderColor = isDark ? colors.border : undefined;
    borderWidth = isDark ? 1 : 0;
    textColor = colors.textTertiary;
  }

  const minHeight = size === 'sm' ? 48 : size === 'lg' ? 56 : 52;
  const paddingHorizontal = size === 'sm' ? 16 : size === 'lg' ? 24 : 20;

  // Separate layout styles for outer Animated.View from inner styles for Pressable
  const { containerLayoutStyle, innerPressableStyle } = useMemo(() => {
    const flat = StyleSheet.flatten(style) || {};
    const layout: Record<string, unknown> = {};
    const inner: Record<string, unknown> = {};

    for (const [key, val] of Object.entries(flat)) {
      if (LAYOUT_STYLE_KEYS.has(key)) {
        layout[key] = val;
      } else {
        inner[key] = val;
      }
    }

    // When flex is explicitly specified on button style (e.g. inside a flex row),
    // ensure minWidth: 0 so items shrink and wrap/balance properly without clipping.
    if (layout.flex !== undefined && layout.minWidth === undefined) {
      layout.minWidth = 0;
    }

    // Default container behavior: stretch if no width or flex is passed
    if (layout.flex === undefined && layout.width === undefined && layout.alignSelf === undefined) {
      layout.alignSelf = 'stretch';
    }

    return {
      containerLayoutStyle: layout as ViewStyle,
      innerPressableStyle: inner as ViewStyle,
    };
  }, [style]);

  return (
    <Animated.View
      style={[
        styles.outerContainer,
        containerLayoutStyle,
        { transform: [{ scale: scaleAnim }] },
      ]}
    >
      <Pressable
        onPress={isInteractive ? handlePress : undefined}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={!isInteractive}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: !isInteractive, busy: isLoading }}
        testID={testID}
        style={[
          styles.base,
          {
            minHeight,
            minWidth: 48,
            paddingHorizontal,
            borderRadius: radii.button,
            backgroundColor,
            borderColor,
            borderWidth,
          },
          disabled && styles.disabled,
          innerPressableStyle,
        ]}
      >
        {isLoading ? (
          <ActivityIndicator size="small" color={textColor} />
        ) : (
          <View style={styles.contentRow}>
            {leftIcon ? <View style={styles.iconLeft}>{leftIcon}</View> : null}
            {title ? (
              <Text
                style={[
                  typography.button,
                  { color: textColor },
                  textStyle,
                ]}
                numberOfLines={numberOfLines}
                ellipsizeMode="tail"
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.2}
              >
                {title}
              </Text>
            ) : (
              children
            )}
            {rightIcon ? <View style={styles.iconRight}>{rightIcon}</View> : null}
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    // Default layout handled via containerLayoutStyle
  },
  base: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.65,
  },
  iconLeft: {
    marginRight: 8,
  },
  iconRight: {
    marginLeft: 8,
  },
});
