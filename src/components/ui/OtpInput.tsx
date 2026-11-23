/**
 * src/components/ui/OtpInput.tsx
 * 6-box individual OTP input primitive adhering to App Steps Design Rules:
 * - 6 individual, evenly spaced rounded boxes (borderRadius: 14, height: 56, flex: 1, gap: 8-10).
 * - Rock-solid Android UX: single hidden/transparent TextInput overlaid so tapping anywhere focuses cleanly,
 *   pasting a full 6-digit code fills all 6 boxes at once, and backspace deletes smoothly.
 * - Digits centered horizontally and vertically (PlusJakartaSans_700Bold, fontSize: 22).
 * - Active/focused box has a crisp 2dp accent border and subtle soft tint fill (lilac #C5A5FF or coral #FF805D).
 * - Keyboard: number-pad, oneTimeCode, sms-otp, maxLength=6.
 * - Zero emojis.
 */

import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { sanitizeOtpCode, isOtpComplete } from '../../lib/otp-utils';

export type OtpAccent = 'lime' | 'coral' | 'lilac' | 'blue';

export interface OtpInputProps {
  value: string;
  onChangeText: (code: string) => void;
  accent?: OtpAccent;
  error?: boolean | string | null;
  autoFocus?: boolean;
  disabled?: boolean;
  onComplete?: (code: string) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export { sanitizeOtpCode, isOtpComplete };

export function OtpInput({
  value,
  onChangeText,
  accent = 'lime',
  error,
  autoFocus = false,
  disabled = false,
  onComplete,
  style,
  testID,
}: OtpInputProps) {
  const { colors, typography, isDark } = useTheme();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [isFocused, setIsFocused] = useState(false);

  // Accent determination
  const accentColor =
    accent === 'coral'
      ? colors.coral
      : accent === 'lilac'
      ? colors.lilac
      : accent === 'blue'
      ? colors.blue
      : colors.lime;

  const accentSoft =
    accent === 'coral'
      ? colors.coralSoft
      : accent === 'lilac'
      ? colors.lilacSoft
      : accent === 'blue'
      ? colors.blueSoft
      : colors.limeSoft;

  const sanitizedValue = sanitizeOtpCode(value);

  const handleChangeText = (text: string) => {
    const cleaned = sanitizeOtpCode(text);
    onChangeText(cleaned);
    if (cleaned.length === 6) {
      onComplete?.(cleaned);
    }
  };

  const handleContainerPress = () => {
    if (!disabled) {
      inputRef.current?.focus();
    }
  };

  // Determine active digit box index:
  // If focused and has less than 6 digits, highlight the next empty box.
  // If focused and all 6 digits are filled, highlight the last box.
  const activeIndex = isFocused ? Math.min(sanitizedValue.length, 5) : -1;

  return (
    <Pressable
      onPress={handleContainerPress}
      style={[styles.container, style]}
      accessible={true}
      accessibilityRole="spinbutton"
      accessibilityLabel={`Verification code, ${
        sanitizedValue ? sanitizedValue.split('').join(' ') : 'empty'
      }`}
      testID={testID}
    >
      <View style={styles.boxesRow}>
        {[0, 1, 2, 3, 4, 5].map((index) => {
          const digit = sanitizedValue[index] || '';
          const isFilled = digit.length > 0;
          const isCellActive = isFocused && index === activeIndex;

          let boxBg = colors.surface;
          let boxBorder = colors.border;
          let borderWidth = 1;

          if (error) {
            boxBorder = colors.coral;
            borderWidth = isCellActive ? 2 : 1.5;
            if (isCellActive) {
              boxBg = colors.coralSoft;
            }
          } else if (isCellActive) {
            boxBg = accentSoft;
            boxBorder = accentColor;
            borderWidth = 2;
          } else if (isFilled) {
            boxBorder = isDark ? '#444444' : '#D0D0CA';
            borderWidth = 1.5;
          }

          if (disabled) {
            boxBg = colors.disabledSurface;
            boxBorder = colors.border;
          }

          return (
            <View
              key={index}
              style={[
                styles.box,
                {
                  backgroundColor: boxBg,
                  borderColor: boxBorder,
                  borderWidth,
                },
              ]}
            >
              <Text
                style={[
                  styles.digitText,
                  {
                    color: colors.textPrimary,
                    fontFamily: typography.fontFamilies.bold,
                  },
                ]}
                maxFontSizeMultiplier={1.2}
              >
                {digit}
              </Text>
            </View>
          );
        })}
      </View>

      <TextInput
        ref={inputRef}
        value={sanitizedValue}
        onChangeText={handleChangeText}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={6}
        editable={!disabled}
        autoFocus={autoFocus}
        caretHidden={true}
        style={styles.hiddenInput}
        accessibilityRole="none"
        importantForAccessibility="no"
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    position: 'relative',
    marginVertical: 8,
  },
  boxesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
  },
  box: {
    flex: 1,
    height: 56,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitText: {
    fontSize: 22,
    textAlign: 'center',
    includeFontPadding: false,
  },
  hiddenInput: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
    color: 'transparent',
  },
});
