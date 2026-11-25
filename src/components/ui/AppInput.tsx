/**
 * src/components/ui/AppInput.tsx
 * Reusable input primitive adhering to App Steps Design Rules:
 * - minHeight: 56, borderRadius: 16 (from radii.input).
 * - Distinct states: default, focused (#82B8FF border), error (#FF805D border + icon), and disabled.
 * - Password visibility toggle support, helper text, and accessibility.
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TextInputProps,
  Pressable,
  StyleSheet,
  StyleProp,
  ViewStyle,
  TextStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';

export interface AppInputProps extends TextInputProps {
  label?: string;
  error?: string | null;
  helperText?: string;
  showPasswordToggle?: boolean;
  disabled?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  focusAccent?: 'blue' | 'lime' | 'coral' | 'lilac';
  borderColorOverride?: string | null;
}

export function AppInput({
  label,
  error,
  helperText,
  showPasswordToggle,
  containerStyle,
  inputStyle,
  leftIcon,
  rightIcon,
  focusAccent = 'blue',
  borderColorOverride,
  secureTextEntry,
  disabled,
  editable = true,
  onFocus,
  onBlur,
  ...props
}: AppInputProps) {
  const { colors, typography, radii, isDark } = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  const isEffectivelyDisabled = Boolean(disabled) || editable === false;
  const hasToggle = showPasswordToggle ?? Boolean(secureTextEntry);
  const effectiveSecure = hasToggle ? !isPasswordVisible && Boolean(secureTextEntry) : secureTextEntry;

  const handleFocus = (e: Parameters<NonNullable<TextInputProps['onFocus']>>[0]) => {
    setIsFocused(true);
    onFocus?.(e);
  };

  const handleBlur = (e: Parameters<NonNullable<TextInputProps['onBlur']>>[0]) => {
    setIsFocused(false);
    onBlur?.(e);
  };

  // Border & background determination
  let borderColor: string = colors.border;
  let borderWidth = 1;
  let backgroundColor: string = colors.surface;

  const focusBorderColor =
    focusAccent === 'coral'
      ? colors.coral
      : focusAccent === 'lilac'
      ? colors.lilac
      : focusAccent === 'lime'
      ? colors.lime
      : colors.blue;

  if (error) {
    borderColor = colors.coral; // #FF805D
    borderWidth = 1.5;
  } else if (borderColorOverride) {
    borderColor = borderColorOverride;
    borderWidth = 1.5;
  } else if (isFocused) {
    borderColor = focusBorderColor;
    borderWidth = 1.5;
  }

  if (isEffectivelyDisabled) {
    backgroundColor = colors.disabledSurface;
    borderColor = colors.border;
    borderWidth = isDark ? 1 : 0;
  }

  return (
    <View style={[styles.wrapper, containerStyle]}>
      {label ? (
        <Text
          style={[
            typography.bodyS,
            styles.label,
            { color: error ? colors.coral : colors.textSecondary },
          ]}
          maxFontSizeMultiplier={1.3}
        >
          {label}
        </Text>
      ) : null}

      <View
        style={[
          styles.inputContainer,
          {
            minHeight: 54,
            borderRadius: radii.input,
            borderColor,
            borderWidth,
            backgroundColor,
          },
          isEffectivelyDisabled && styles.disabledContainer,
        ]}
      >
        {leftIcon ? <View style={styles.iconSlotLeft}>{leftIcon}</View> : null}

        <TextInput
          style={[
            styles.textInput,
            !props.multiline && styles.singleLineTextInput,
            typography.body,
            { color: isEffectivelyDisabled ? colors.textTertiary : colors.textPrimary },
            inputStyle,
          ]}
          placeholderTextColor={colors.textTertiary}
          editable={!isEffectivelyDisabled}
          secureTextEntry={effectiveSecure}
          onFocus={handleFocus}
          onBlur={handleBlur}
          maxFontSizeMultiplier={1.3}
          {...props}
        />

        {hasToggle ? (
          <Pressable
            onPress={() => setIsPasswordVisible((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={isPasswordVisible ? 'Hide password' : 'Show password'}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={styles.toggleButton}
          >
            <Text
              style={[
                typography.caption,
                { color: colors.blue },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              {isPasswordVisible ? 'Hide' : 'Show'}
            </Text>
          </Pressable>
        ) : rightIcon ? (
          <View style={styles.iconSlotRight}>{rightIcon}</View>
        ) : null}
      </View>

      {error ? (
        <View style={styles.messageRow}>
          <Feather name="alert-circle" size={14} color={colors.coral} style={styles.errorIcon} />
          <Text
            style={[
              typography.caption,
              styles.errorText,
              { color: colors.coral },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            {error}
          </Text>
        </View>
      ) : helperText ? (
        <Text
          style={[
            typography.caption,
            styles.helperText,
            { color: colors.textSecondary },
          ]}
          maxFontSizeMultiplier={1.3}
        >
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    marginVertical: 6,
  },
  label: {
    marginBottom: 6,
    fontWeight: '500',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    minHeight: 54,
  },
  disabledContainer: {
    opacity: 0.65,
  },
  textInput: {
    flex: 1,
    paddingVertical: 12,
  },
  singleLineTextInput: {
    paddingVertical: 0,
    textAlignVertical: 'center',
  },
  iconSlotLeft: {
    marginRight: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconSlotRight: {
    marginLeft: 10,
  },
  toggleButton: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 4,
  },
  errorIcon: {
    fontSize: 12,
  },
  errorText: {
    flex: 1,
  },
  helperText: {
    marginTop: 6,
  },
});
