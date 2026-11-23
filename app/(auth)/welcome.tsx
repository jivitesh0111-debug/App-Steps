/**
 * app/(auth)/welcome.tsx
 * Production-grade, calm, non-scrolling single-viewport native entry screen:
 * - Unified upper-middle stack: Brand mark + "App Steps" wordmark, H1 headline, subtitle,
 *   subtle hairline divider, and minimal 3-line real-value list with tiny monochrome Feather icons.
 * - Bottom action dock: Primary AppButton ("Get started" -> Sign-Up), secondary text link ("Already have an account? Sign in"),
 *   and subtle legal footer (Terms of Service · Privacy Policy).
 * - Zero awkward dead gap in the middle; grounded, balanced vertical rhythm.
 * - Zero emojis, zero filler illustrations, zero AI-style bulky cards.
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Animated,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { AppButton } from '../../src/components/ui';

export default function WelcomeScreen() {
  const router = useRouter();
  const { colors, typography, isDark, reduceMotion } = useTheme();

  const [fadeAnim] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  const [slideAnim] = useState(() => new Animated.Value(reduceMotion ? 0 : 12));

  useEffect(() => {
    if (reduceMotion) return;

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 320,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, slideAnim, reduceMotion]);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Animated.View
        style={[
          styles.container,
          {
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }],
          },
        ]}
      >
        {/* Upper/Center Stack: Brand + Hero + Value Highlights */}
        <View style={styles.mainStack}>
          {/* Brand Header */}
          <View style={styles.brandRow}>
            <View
              style={[
                styles.iconSquircle,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  shadowOpacity: isDark ? 0 : 0.08,
                },
              ]}
            >
              <Image
                source={require('../../assets/icon.png')}
                style={styles.appIcon}
                resizeMode="cover"
                accessibilityLabel="App Steps logo"
              />
            </View>
            <Text
              style={[
                typography.h3,
                styles.brandName,
                { color: colors.textPrimary },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              App Steps
            </Text>
          </View>

          {/* Hero Headline & Subtitle */}
          <View style={styles.heroTextGroup}>
            <Text
              style={[
                typography.h1,
                styles.headline,
                { color: colors.textPrimary },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              Build consistently with App Steps.
            </Text>
            <Text
              style={[
                typography.bodyL,
                styles.subtitle,
                { color: colors.textSecondary },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              Finish personal projects through focused 15 or 30-day challenges with daily progress tracking, streaks, and accountability.
            </Text>
          </View>

          {/* Subtle Hairline Structural Divider */}
          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {/* Minimal 3-Line Real-Value List (Tiny Monochrome Feather Icons) */}
          <View style={styles.valueList}>
            <View style={styles.valueRow}>
              <View style={[styles.valueIconContainer, { backgroundColor: colors.surfaceTint }]}>
                <Feather name="target" size={14} color={colors.textPrimary} />
              </View>
              <Text style={[typography.body, styles.valueText, { color: colors.textSecondary }]}>
                Structured 15 or 30-day challenge sprints
              </Text>
            </View>

            <View style={styles.valueRow}>
              <View style={[styles.valueIconContainer, { backgroundColor: colors.surfaceTint }]}>
                <Feather name="calendar" size={14} color={colors.textPrimary} />
              </View>
              <Text style={[typography.body, styles.valueText, { color: colors.textSecondary }]}>
                Daily progress logs and unbroken streak tracking
              </Text>
            </View>

            <View style={styles.valueRow}>
              <View style={[styles.valueIconContainer, { backgroundColor: colors.surfaceTint }]}>
                <Feather name="users" size={14} color={colors.textPrimary} />
              </View>
              <Text style={[typography.body, styles.valueText, { color: colors.textSecondary }]}>
                Group accountability with aligned cohort windows
              </Text>
            </View>
          </View>
        </View>

        {/* Bottom-Anchored Action Dock */}
        <View style={styles.actionDock}>
          <AppButton
            title="Get started"
            variant="primary"
            size="lg"
            onPress={() => router.push('/(auth)/sign-up')}
          />

          <Pressable
            onPress={() => router.push('/(auth)/sign-in')}
            accessibilityRole="button"
            accessibilityLabel="Already have an account? Sign in"
            style={styles.signInButton}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text
              style={[
                typography.button,
                { color: colors.textPrimary },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Already have an account? <Text style={{ color: colors.blue }}>Sign in</Text>
            </Text>
          </Pressable>

          <View style={styles.legalFooter}>
            <Pressable
              onPress={() => router.push('/terms')}
              accessibilityRole="button"
              accessibilityLabel="Terms of Service"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              style={styles.legalLink}
            >
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Terms of Service
              </Text>
            </Pressable>
            <Text style={[styles.legalDot, { color: colors.textTertiary }]}>·</Text>
            <Pressable
              onPress={() => router.push('/privacy')}
              accessibilityRole="button"
              accessibilityLabel="Privacy Policy"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              style={styles.legalLink}
            >
              <Text style={[typography.caption, { color: colors.textSecondary }]}>
                Privacy Policy
              </Text>
            </Pressable>
          </View>
        </View>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 16,
    justifyContent: 'space-between',
  },
  mainStack: {
    paddingTop: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 24,
  },
  iconSquircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 4,
    elevation: 2,
  },
  appIcon: {
    width: 44,
    height: 44,
  },
  brandName: {
    letterSpacing: -0.3,
  },
  heroTextGroup: {
    marginBottom: 20,
  },
  headline: {
    letterSpacing: -0.8,
    marginBottom: 10,
  },
  subtitle: {
    lineHeight: 24,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 18,
  },
  valueList: {
    gap: 12,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  valueIconContainer: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueText: {
    flex: 1,
    lineHeight: 20,
    fontSize: 14,
  },
  actionDock: {
    gap: 12,
    marginTop: 16,
  },
  signInButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  legalLink: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  legalDot: {
    fontSize: 12,
  },
});
