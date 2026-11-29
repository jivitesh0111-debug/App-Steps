/**
 * src/components/ui/ConfirmModal.tsx
 * Reusable themed confirmation dialog overlay adhering to
 * App_Steps_Design_Rules_FINAL.pdf (Section 8.7 & Section 11.9).
 *
 * - Smooth backdrop fade (180ms) with translucent dark backdrop (rgba(0, 0, 0, 0.72)).
 * - Card entrance with SPRING_GENTLE scale (0.94 -> 1.0) and opacity fade.
 * - Centered card: colors.surface (#1C1C1C Dark / #FFFFFF Light), borderRadius: 24, 24dp padding, 1dp border.
 * - H3 title (PlusJakartaSans_700Bold), Body description (14/21, colors.textSecondary).
 * - Properly aligned 2-button row: Cancel (Secondary AppButton) + Confirm (AppButton).
 * - Respects effectiveReduceMotion from useTheme().
 * - ZERO emojis anywhere. Crisp vector Feather icons only.
 */

import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  Animated,
  StyleSheet,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { AppButton } from './AppButton';
import { SPRING_GENTLE } from '../../lib/motion';

export interface ConfirmModalProps {
  visible: boolean;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  confirmVariant?: 'primary' | 'destructive' | 'secondary';
  singleAction?: boolean;
  icon?: React.ReactNode;
  isLoading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  cardStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

export function ConfirmModal({
  visible,
  title,
  description,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  confirmVariant = 'primary',
  singleAction = false,
  icon,
  isLoading = false,
  onConfirm,
  onCancel,
  cardStyle,
  children,
}: ConfirmModalProps) {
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
      onRequestClose={isLoading ? undefined : onCancel}
    >
      <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={isLoading ? undefined : onCancel}
          accessibilityRole="button"
          accessibilityLabel="Dismiss confirmation dialog"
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
            cardStyle,
          ]}
        >
          {icon ? <View style={styles.iconContainer}>{icon}</View> : null}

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
              {title}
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
              {description}
            </Text>
          </View>

          {children}

          <View style={styles.actionsRow}>
            {!singleAction && (
              <View style={styles.buttonFlex}>
                <AppButton
                  title={cancelText}
                  variant="secondary"
                  size="sm"
                  onPress={onCancel}
                  disabled={isLoading}
                />
              </View>
            )}
            <View style={styles.buttonFlex}>
              <AppButton
                title={confirmText}
                variant={confirmVariant}
                size="sm"
                onPress={onConfirm}
                isLoading={isLoading}
              />
            </View>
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
    width: '88%',
    maxWidth: 360,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 12,
  },
  iconContainer: {
    alignSelf: 'flex-start',
  },
  textGroup: {
    gap: 8,
  },
  title: {
    fontSize: 20,
    lineHeight: 28,
  },
  description: {
    fontSize: 14,
    lineHeight: 21,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonFlex: {
    flex: 1,
    minWidth: 0,
  },
});
