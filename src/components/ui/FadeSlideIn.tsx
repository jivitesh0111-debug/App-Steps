/**
 * src/components/ui/FadeSlideIn.tsx
 * Lightweight staggered entrance wrapper component for App Steps:
 * - Animates opacity: 0 -> 1 and translateY: 12 -> 0 on mount using SPRING_GENTLE.
 * - Supports index-based auto-staggering capped at 6 items (STAGGER_DELAY_MS = 45ms).
 * - Strictly respects effectiveReduceMotion from useTheme() (renders immediately with zero offset).
 * - ZERO emojis.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  StyleProp,
  ViewStyle,
  View,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { SPRING_GENTLE, getStaggerDelay } from '../../lib/motion';

export interface FadeSlideInProps {
  children: React.ReactNode;
  delay?: number;
  index?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function FadeSlideIn({
  children,
  delay,
  index,
  style,
  testID,
}: FadeSlideInProps) {
  const { effectiveReduceMotion } = useTheme();

  const [opacityAnim] = useState(() => new Animated.Value(effectiveReduceMotion ? 1 : 0));
  const [translateYAnim] = useState(() => new Animated.Value(effectiveReduceMotion ? 0 : 12));
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (effectiveReduceMotion) {
      opacityAnim.setValue(1);
      translateYAnim.setValue(0);
      return;
    }

    const calculatedDelay =
      delay !== undefined
        ? delay
        : index !== undefined
        ? getStaggerDelay(index)
        : 0;

    let timerHandle: ReturnType<typeof setTimeout> | null = null;

    const startAnimation = () => {
      animRef.current = Animated.parallel([
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.spring(translateYAnim, {
          toValue: 0,
          ...SPRING_GENTLE,
          useNativeDriver: true,
        }),
      ]);
      animRef.current.start();
    };

    if (calculatedDelay > 0) {
      timerHandle = setTimeout(startAnimation, calculatedDelay);
    } else {
      startAnimation();
    }

    return () => {
      if (timerHandle !== null) {
        clearTimeout(timerHandle);
      }
      animRef.current?.stop();
    };
  }, [effectiveReduceMotion, delay, index, opacityAnim, translateYAnim]);

  if (effectiveReduceMotion) {
    return (
      <View testID={testID} style={style}>
        {children}
      </View>
    );
  }

  return (
    <Animated.View
      testID={testID}
      style={[
        style,
        {
          opacity: opacityAnim,
          transform: [{ translateY: translateYAnim }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
