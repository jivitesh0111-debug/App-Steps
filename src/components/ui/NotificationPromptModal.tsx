/**
 * src/components/ui/NotificationPromptModal.tsx
 * Option A branded permission pre-prompt modal for App Steps:
 * - High-contrast modal adhering to App Steps Design Rules.
 * - Feather bell icon in subtle Acid Lime circle.
 * - Clean title & body explaining smart silencing and group alerts.
 * - Single-line primary ("Enable Notifications") & secondary ("Not Now") buttons.
 * - ZERO emojis.
 */

import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  Animated,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../context/ThemeContext';
import { AppButton } from './AppButton';
import { SPRING_GENTLE } from '../../lib/motion';

export interface NotificationPromptModalProps {
  visible: boolean;
  onEnable: () => void | Promise<void>;
  onDismiss: () => void;
  isLoading?: boolean;
}

export function NotificationPromptModal({
  visible,
  onEnable,
  onDismiss,
  isLoading = false,
}: NotificationPromptModalProps) {
  const { colors, typography, isDark, reduceMotion, effectiveReduceMotion } = useTheme();
  const isReduced = effectiveReduceMotion || reduceMotion;

  const [backdropAnim] = useState(() => new Animated.Value(isReduced ? 1 : 0));
  const [cardScaleAnim] = useState(() => new Animated.Value(isReduced ? 1 : 0.94));
  const [cardOpacityAnim] = useState(() => new Animated.Value(isReduced ? 1 : 0));

  useEffect(() => {
    if (visible) {
      if (isReduced) {
        backdropAnim.setValue(1);
        cardScaleAnim.setValue(1);
        cardOpacityAnim.setValue(1);
      } else {
        backdropAnim.setValue(0);
        cardScaleAnim.setValue(0.94);
        cardOpacityAnim.setValue(0);

        Animated.parallel([
          Animated.timing(backdropAnim, {
            toValue: 1,
            duration: 180,
            useNativeDriver: true,
          }),
          Animated.timing(cardOpacityAnim, {
            toValue: 1,
            duration: 180,
            useNativeDriver: true,
          }),
          Animated.spring(cardScaleAnim, {
            toValue: 1,
            ...SPRING_GENTLE,
            useNativeDriver: true,
          }),
        ]).start();
      }
    }
  }, [visible, isReduced, backdropAnim, cardScaleAnim, cardOpacityAnim]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={isLoading ? undefined : onDismiss}
    >
      <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={isLoading ? undefined : onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification prompt"
        />

        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: isDark ? colors.surfaceTint : colors.surface,
              borderColor: colors.border,
              opacity: cardOpacityAnim,
              transform: [{ scale: cardScaleAnim }],
            },
          ]}
        >
          {/* Subtle Acid Lime Bell Icon */}
          <View
            style={[
              styles.iconCircle,
              {
                backgroundColor: isDark ? 'rgba(198, 243, 107, 0.15)' : '#E7F8C4',
                borderColor: isDark ? 'rgba(198, 243, 107, 0.3)' : '#D0F19B',
              },
            ]}
          >
            <Feather
              name="bell"
              size={24}
              color={isDark ? colors.lime : '#2D6B10'}
            />
          </View>

          <View style={styles.textGroup}>
            <Text
              style={[
                styles.title,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.bold,
                },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Stay on track
            </Text>

            <Text
              style={[
                styles.description,
                {
                  color: colors.textSecondary,
                  fontFamily: typography.fontFamilies.regular,
                },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Get smart daily log reminders that silence automatically once you log, plus live Challenge Group alerts.
            </Text>
          </View>

          <View style={styles.buttonGroup}>
            <AppButton
              title="Not Now"
              variant="secondary"
              onPress={onDismiss}
              disabled={isLoading}
              style={styles.cancelBtn}
            />
            <AppButton
              title="Enable Notifications"
              variant="primary"
              onPress={onEnable}
              isLoading={isLoading}
              style={styles.enableBtn}
            />
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 12,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  textGroup: {
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    textAlign: 'center',
    marginBottom: 8,
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  buttonGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: 12,
  },
  cancelBtn: {
    flex: 1,
  },
  enableBtn: {
    flex: 1.4,
  },
});
