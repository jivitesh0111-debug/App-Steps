/**
 * src/components/ui/UsernameInput.tsx
 * Instagram-style @username input wrapping AppInput with:
 * - Auto-stripping of leading '@' and lowercase normalization
 * - Debounced (350ms) availability checks via public.check_username_available
 * - Animated Acid Lime (#C6F36B) spring check badge & Coral (#FF805D) shake error badge
 * - ZERO emojis, respecting reduceMotion
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { AppInput } from './AppInput';
import { useTheme } from '../../context/ThemeContext';
import {
  checkUsernameAvailableRpc,
  evaluateUsernameBeforeCheck,
  normalizeUsernameInput,
  USERNAME_DEBOUNCE_MS,
  UsernameCheckState,
} from '../../lib/avatars';

export interface UsernameInputProps {
  label?: string;
  value: string;
  onChangeText: (normalizedText: string) => void;
  onAvailabilityChange?: (isAvailable: boolean) => void;
  currentUsername?: string | null;
  placeholder?: string;
  helperText?: string;
  editable?: boolean;
  disabled?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

export function UsernameInput({
  label = 'Username',
  value,
  onChangeText,
  onAvailabilityChange,
  currentUsername,
  placeholder = 'your_handle',
  helperText = '3-20 characters: lowercase letters, numbers, or underscores.',
  editable = true,
  disabled = false,
  containerStyle,
  testID,
}: UsernameInputProps) {
  const { colors, typography, isDark, reduceMotion } = useTheme();
  const isInteractive = editable && !disabled;

  const [asyncResult, setAsyncResult] = useState<UsernameCheckState | null>(null);
  const [availableScaleAnim] = useState(() => new Animated.Value(reduceMotion ? 1 : 0.6));
  const [shakeAnim] = useState(() => new Animated.Value(0));

  const onAvailabilityChangeRef = useRef(onAvailabilityChange);
  useEffect(() => {
    onAvailabilityChangeRef.current = onAvailabilityChange;
  }, [onAvailabilityChange]);

  const normalizedValue = useMemo(
    () => value.trim().replace(/^@+/, '').toLowerCase(),
    [value]
  );

  const syncState = useMemo(
    () => evaluateUsernameBeforeCheck(value, currentUsername),
    [value, currentUsername]
  );

  // Derive the active display & availability state without synchronous setState in effects
  const checkState: UsernameCheckState = useMemo(() => {
    if (syncState) {
      return syncState;
    }
    if (!isInteractive) {
      return {
        status: 'idle',
        normalized: normalizedValue,
        message: null,
        isAvailable: false,
      };
    }
    if (asyncResult && asyncResult.normalized === normalizedValue) {
      return asyncResult;
    }
    return {
      status: 'checking',
      normalized: normalizedValue,
      message: 'Checking availability...',
      isAvailable: false,
    };
  }, [syncState, isInteractive, asyncResult, normalizedValue]);

  // Notify parent whenever availability boolean changes
  useEffect(() => {
    onAvailabilityChangeRef.current?.(checkState.isAvailable);
  }, [checkState.isAvailable]);

  // Debounced (350ms) availability RPC when format is valid & changed
  useEffect(() => {
    if (!isInteractive || syncState !== null || !normalizedValue) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await checkUsernameAvailableRpc(normalizedValue);
      if (cancelled) return;

      if (result.error) {
        setAsyncResult({
          status: 'error',
          normalized: normalizedValue,
          message: 'Unable to check availability right now.',
          isAvailable: false,
        });
        return;
      }

      if (result.available) {
        setAsyncResult({
          status: 'available',
          normalized: normalizedValue,
          message: `@${normalizedValue} is available`,
          isAvailable: true,
        });
      } else {
        setAsyncResult({
          status: 'taken',
          normalized: normalizedValue,
          message: 'This username is already taken',
          isAvailable: false,
        });
      }
    }, USERNAME_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isInteractive, syncState, normalizedValue]);

  // Trigger Acid Lime spring scale-in when available
  useEffect(() => {
    if (checkState.status !== 'available') return;

    if (reduceMotion) {
      availableScaleAnim.setValue(1);
      return;
    }

    availableScaleAnim.setValue(0.6);
    Animated.spring(availableScaleAnim, {
      toValue: 1,
      friction: 6,
      tension: 140,
      useNativeDriver: true,
    }).start();
  }, [checkState.status, checkState.normalized, availableScaleAnim, reduceMotion]);

  // Trigger subtle Coral horizontal shake (260ms) when taken or invalid
  useEffect(() => {
    if (checkState.status !== 'taken' && checkState.status !== 'invalid') return;

    if (reduceMotion) {
      shakeAnim.setValue(0);
      return;
    }

    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: -6, duration: 52, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6, duration: 52, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -4, duration: 52, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 4, duration: 52, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 52, useNativeDriver: true }),
    ]).start();
  }, [checkState.status, checkState.normalized, shakeAnim, reduceMotion]);

  const handleTextChange = (raw: string) => {
    const cleaned = normalizeUsernameInput(raw);
    onChangeText(cleaned);
  };

  let borderColorOverride: string | null = null;
  let rightIcon: React.ReactNode = null;
  let statusText: string | null = helperText;
  let statusColor: string = colors.textSecondary;

  if (isInteractive) {
    if (checkState.status === 'checking') {
      rightIcon = <ActivityIndicator size="small" color={colors.textSecondary} />;
      statusText = checkState.message || 'Checking availability...';
      statusColor = colors.textSecondary;
    } else if (checkState.status === 'available') {
      borderColorOverride = '#C6F36B';
      rightIcon = (
        <Animated.View
          style={[
            styles.badgeCircle,
            styles.availableBadge,
            { transform: [{ scale: availableScaleAnim }] },
          ]}
        >
          <Feather name="check" size={13} color="#242424" />
        </Animated.View>
      );
      statusText = checkState.message;
      statusColor = isDark ? '#C6F36B' : '#2D6B10';
    } else if (checkState.status === 'taken' || checkState.status === 'invalid') {
      borderColorOverride = '#FF805D';
      rightIcon = (
        <View style={[styles.badgeCircle, styles.errorBadge]}>
          <Feather name="x" size={13} color="#242424" />
        </View>
      );
      statusText = checkState.message;
      statusColor = '#FF805D';
    } else if (checkState.status === 'error') {
      borderColorOverride = '#FF805D';
      statusText = checkState.message;
      statusColor = '#FF805D';
    } else if (checkState.message) {
      statusText = checkState.message;
      statusColor = colors.textSecondary;
    }
  } else if (checkState.message) {
    statusText = checkState.message;
    statusColor = colors.textTertiary;
  }

  return (
    <View style={[styles.container, containerStyle]}>
      <Animated.View style={{ transform: [{ translateX: shakeAnim }] }}>
        <AppInput
          label={label}
          value={value}
          onChangeText={handleTextChange}
          placeholder={placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          maxLength={20}
          editable={editable}
          disabled={disabled}
          borderColorOverride={borderColorOverride}
          focusAccent={checkState.status === 'available' ? 'lime' : 'blue'}
          leftIcon={
            <Text
              style={[
                typography.body,
                styles.atPrefix,
                {
                  color: isInteractive ? colors.textSecondary : colors.textTertiary,
                  fontFamily: typography.fontFamilies.bold,
                },
              ]}
            >
              @
            </Text>
          }
          rightIcon={rightIcon}
          containerStyle={styles.innerInputWrapper}
          testID={testID}
        />
      </Animated.View>

      {statusText ? (
        <Text
          style={[
            typography.caption,
            styles.statusText,
            { color: statusColor },
          ]}
          maxFontSizeMultiplier={1.3}
        >
          {statusText}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    marginVertical: 6,
  },
  innerInputWrapper: {
    marginVertical: 0,
  },
  atPrefix: {
    fontSize: 16,
    lineHeight: 20,
    includeFontPadding: false,
  },
  badgeCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  availableBadge: {
    backgroundColor: '#C6F36B',
  },
  errorBadge: {
    backgroundColor: '#FF805D',
  },
  statusText: {
    marginTop: 6,
  },
});
