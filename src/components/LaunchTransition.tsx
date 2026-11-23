/**
 * src/components/LaunchTransition.tsx
 * Custom branded launch transition overlay for App Steps:
 * - Pure minimalism: zero floating pills or abstract filler shapes.
 * - Shows only the crisp App Steps icon (rounded squircle) and clean typography.
 * - Matches colors.bg (#F5F5F0 light / #000000 dark) for zero flash.
 * - Entrance: scale 0.92 -> 1.0 + fade in 0 -> 1 over 420ms.
 * - Exit: smooth upward glide (translateY 0 -> -20) + fade out 1 -> 0 over 380ms once isReady and >=700ms beat elapses.
 * - Respects reduceMotion (clean 200ms opacity-only fade).
 */

import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Image,
  Animated,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';

export interface LaunchTransitionProps {
  isReady: boolean;
  onComplete?: () => void;
}

export function LaunchTransition({ isReady, onComplete }: LaunchTransitionProps) {
  const { colors, typography, isDark, reduceMotion } = useTheme();

  const [mountTime] = useState(() => Date.now());
  const [opacityAnim] = useState(() => new Animated.Value(0));
  const [scaleAnim] = useState(() => new Animated.Value(reduceMotion ? 1 : 0.92));
  const [translateYAnim] = useState(() => new Animated.Value(0));
  const [isExiting, setIsExiting] = useState(false);
  const [isExited, setIsExited] = useState(false);

  // Entrance animation on mount
  useEffect(() => {
    if (reduceMotion) {
      Animated.timing(opacityAnim, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.parallel([
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 420,
          useNativeDriver: true,
        }),
        Animated.timing(scaleAnim, {
          toValue: 1,
          duration: 420,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [opacityAnim, scaleAnim, reduceMotion]);

  // Exit animation once isReady and min 700ms beat has elapsed
  useEffect(() => {
    if (!isReady || isExiting || isExited) return;

    const MIN_BRAND_BEAT_MS = 700;
    const elapsed = Date.now() - mountTime;
    const remainingTime = Math.max(0, MIN_BRAND_BEAT_MS - elapsed);

    const timer = setTimeout(() => {
      setIsExiting(true);

      if (reduceMotion) {
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }).start(() => {
          setIsExited(true);
          onComplete?.();
        });
      } else {
        Animated.parallel([
          Animated.timing(opacityAnim, {
            toValue: 0,
            duration: 380,
            useNativeDriver: true,
          }),
          Animated.timing(translateYAnim, {
            toValue: -20,
            duration: 380,
            useNativeDriver: true,
          }),
        ]).start(() => {
          setIsExited(true);
          onComplete?.();
        });
      }
    }, remainingTime);

    return () => clearTimeout(timer);
  }, [
    isReady,
    isExiting,
    isExited,
    mountTime,
    onComplete,
    opacityAnim,
    translateYAnim,
    reduceMotion,
  ]);

  if (isExited) return null;

  return (
    <Animated.View
      pointerEvents={isExiting ? 'none' : 'auto'}
      style={[
        styles.overlay,
        {
          backgroundColor: colors.bg,
          opacity: opacityAnim,
          transform: [
            { scale: scaleAnim },
            { translateY: translateYAnim },
          ],
        },
      ]}
    >
      <View style={styles.centerCard}>
        {/* Rounded Squircle Container for Icon */}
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

        {/* Branded Wordmark */}
        <Text
          style={[
            styles.wordmark,
            {
              fontFamily: typography.fontFamilies.bold,
              color: colors.textPrimary,
            },
          ]}
          maxFontSizeMultiplier={1.2}
        >
          App Steps
        </Text>

        <Text
          style={[
            styles.tagline,
            typography.bodyS,
            {
              color: colors.textSecondary,
            },
          ]}
          maxFontSizeMultiplier={1.2}
        >
          Build consistently
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerCard: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSquircle: {
    width: 96,
    height: 96,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    elevation: 4,
  },
  appIcon: {
    width: 96,
    height: 96,
  },
  wordmark: {
    fontSize: 26,
    lineHeight: 32,
    marginTop: 18,
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  tagline: {
    marginTop: 4,
    textAlign: 'center',
  },
});
