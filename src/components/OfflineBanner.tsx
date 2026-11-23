/**
 * src/components/OfflineBanner.tsx
 * Offline status banner adhering to App Steps Design Rules:
 * - Uses useTheme() tokens for seamless Light, Pure-Black Dark, and System modes.
 * - Accessible alert role, polite live region, and high-contrast retry action.
 */

import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

export interface OfflineBannerProps {
  isOffline: boolean;
  hasCachedData?: boolean;
  onRetry?: () => void;
  isRetrying?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function OfflineBanner({
  isOffline,
  hasCachedData = true,
  onRetry,
  isRetrying = false,
  style,
}: OfflineBannerProps) {
  const { colors, typography, radii, isDark } = useTheme();

  if (!isOffline) return null;

  const message = hasCachedData
    ? 'Offline Mode — Showing saved progress. Connect to the internet to sync or log.'
    : 'No internet connection — Pull down to retry';

  return (
    <View
      style={[
        styles.bannerContainer,
        {
          backgroundColor: isDark ? colors.surface : colors.surfaceTint,
          borderColor: colors.border,
          borderRadius: radii.button,
          shadowOpacity: isDark ? 0 : 0.04,
        },
        style,
      ]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.textContainer}>
        <Feather name="wifi-off" size={15} color={colors.textSecondary} style={{ marginRight: 6 }} />
        <Text
          style={[
            styles.bannerText,
            {
              color: colors.textSecondary,
              fontFamily: typography.fontFamilies.medium,
            },
          ]}
          maxFontSizeMultiplier={1.3}
        >
          {message}
        </Text>
      </View>
      {onRetry ? (
        <TouchableOpacity
          style={[
            styles.retryButton,
            {
              backgroundColor: isDark ? colors.elevated : colors.surface,
              borderColor: colors.border,
              borderRadius: radii.pill,
            },
          ]}
          onPress={onRetry}
          disabled={isRetrying}
          accessibilityRole="button"
          accessibilityLabel="Retry connection"
          activeOpacity={0.7}
        >
          {isRetrying ? (
            <ActivityIndicator size="small" color={colors.blue} />
          ) : (
            <Text
              style={[
                styles.retryText,
                {
                  color: isDark ? colors.blue : colors.textPrimary,
                  fontFamily: typography.fontFamilies.semiBold,
                },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Retry
            </Text>
          )}
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bannerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginBottom: 16,
    gap: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 1,
  },
  textContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  icon: {
    fontSize: 16,
  },
  bannerText: {
    fontSize: 13,
    flex: 1,
    lineHeight: 18,
  },
  retryButton: {
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    flexShrink: 0,
  },
  retryText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
