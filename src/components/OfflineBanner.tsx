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
import { theme } from '../theme';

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
  if (!isOffline) return null;

  const message = hasCachedData
    ? 'Offline Mode — Showing saved progress. Connect to the internet to sync or log.'
    : 'No internet connection — Pull down to retry';

  return (
    <View
      style={[styles.bannerContainer, style]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.textContainer}>
        <Text style={styles.icon}>📡</Text>
        <Text style={styles.bannerText} maxFontSizeMultiplier={1.3}>
          {message}
        </Text>
      </View>
      {onRetry ? (
        <TouchableOpacity
          style={styles.retryButton}
          onPress={onRetry}
          disabled={isRetrying}
          accessibilityRole="button"
          accessibilityLabel="Retry connection"
          activeOpacity={0.7}
        >
          {isRetrying ? (
            <ActivityIndicator size="small" color={theme.colors.primary} />
          ) : (
            <Text style={styles.retryText} maxFontSizeMultiplier={1.3}>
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
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.sm + 2,
    paddingHorizontal: theme.spacing.md,
    marginBottom: theme.spacing.md,
    gap: theme.spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  textContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: theme.spacing.sm,
  },
  icon: {
    fontSize: 16,
  },
  bannerText: {
    fontSize: theme.fontSize.xs + 1,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
    flex: 1,
    lineHeight: 18,
  },
  retryButton: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.full,
    paddingVertical: 5,
    paddingHorizontal: theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  retryText: {
    fontSize: theme.fontSize.xs + 1,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
});
