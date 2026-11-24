/**
 * src/components/ui/ConfettiCelebration.tsx
 * Full-Screen 4-Accent Confetti Celebration for App Steps:
 * - Lightweight, non-blocking (pointerEvents="none") full-screen particle burst.
 * - Uses React Native Animated API with useNativeDriver: true.
 * - 36 crisp geometric confetti ribbons, circles, and diamonds.
 * - Colored strictly in 4 approved App Steps accents:
 *   #C6F36B Acid Lime, #FF805D Coral, #82B8FF Code Blue, #C5A5FF Lilac.
 * - Natural upward burst + gentle flutter/fall with rotation and fade-out over 2400ms.
 * - Respects reduceMotion by completing cleanly without motion.
 * - ZERO emojis.
 */

import React, { useEffect, useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Animated,
  Dimensions,
  Easing,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';

export interface ConfettiCelebrationProps {
  active: boolean;
  durationMs?: number;
  onComplete?: () => void;
  testID?: string;
}

const ACCENT_COLORS = ['#C6F36B', '#FF805D', '#82B8FF', '#C5A5FF'] as const;

type ParticleShape = 'ribbon' | 'circle' | 'square' | 'pill';

interface ParticleDef {
  id: number;
  startX: number;
  startY: number;
  burstX: number;
  burstY: number;
  fallY: number;
  color: string;
  shape: ParticleShape;
  size: number;
  rotations: number;
  delay: number;
}

const PARTICLE_COUNT = 36;

function generateParticles(width: number, height: number): ParticleDef[] {
  const particles: ParticleDef[] = [];
  const shapes: ParticleShape[] = ['ribbon', 'circle', 'square', 'pill'];

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const color = ACCENT_COLORS[i % ACCENT_COLORS.length];
    const shape = shapes[i % shapes.length];

    // Origin concentrated around center-bottom of upper third
    const startX = width * 0.5 + (Math.sin(i * 1.3) * width * 0.15);
    const startY = height * 0.45;

    // Upward explosion velocities
    const angle = (Math.PI * 0.15) + ((i / PARTICLE_COUNT) * Math.PI * 0.7);
    const speed = 220 + (Math.cos(i * 2.1) * 120);

    const burstX = Math.cos(angle) * (speed * 1.3) * (i % 2 === 0 ? 1 : -1);
    const burstY = -Math.abs(Math.sin(angle) * speed * 1.4);
    const fallY = height * 0.55 + (Math.sin(i * 3.7) * 80);

    const size = shape === 'circle' ? 8 : shape === 'ribbon' ? 7 : shape === 'pill' ? 10 : 8;
    const rotations = 2 + (i % 3);
    const delay = (i % 6) * 30;

    particles.push({
      id: i,
      startX,
      startY,
      burstX,
      burstY,
      fallY,
      color,
      shape,
      size,
      rotations,
      delay,
    });
  }

  return particles;
}

export function ConfettiCelebration({
  active,
  durationMs = 2400,
  onComplete,
  testID,
}: ConfettiCelebrationProps) {
  const { reduceMotion } = useTheme();
  const { width, height } = Dimensions.get('window');

  const [animProgress] = useState(() => new Animated.Value(0));
  const particles = useMemo(() => generateParticles(width, height), [width, height]);

  useEffect(() => {
    if (!active) {
      animProgress.setValue(0);
      return;
    }

    if (reduceMotion) {
      onComplete?.();
      return;
    }

    animProgress.setValue(0);

    const anim = Animated.timing(animProgress, {
      toValue: 1,
      duration: durationMs,
      easing: Easing.bezier(0.2, 0.8, 0.25, 1),
      useNativeDriver: true,
    });

    anim.start(({ finished }) => {
      if (finished) {
        onComplete?.();
      }
    });

    return () => {
      anim.stop();
    };
  }, [active, durationMs, reduceMotion, animProgress, onComplete]);

  if (!active || reduceMotion) return null;

  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden={true}
      importantForAccessibility="no-hide-descendants"
    >
      {particles.map((p) => {
        // Horizontal interpolation: initial burst outward
        const translateX = animProgress.interpolate({
          inputRange: [0, 0.35, 1],
          outputRange: [p.startX, p.startX + p.burstX, p.startX + p.burstX * 1.15],
        });

        // Vertical interpolation: burst up then fall under gravity
        const translateY = animProgress.interpolate({
          inputRange: [0, 0.35, 1],
          outputRange: [p.startY, p.startY + p.burstY, p.startY + p.burstY + p.fallY],
        });

        // Rotation interpolation
        const rotate = animProgress.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', `${p.rotations * 360}deg`],
        });

        // Opacity interpolation: stays solid then fades out in final third
        const opacity = animProgress.interpolate({
          inputRange: [0, 0.65, 1],
          outputRange: [1, 1, 0],
        });

        const scale = animProgress.interpolate({
          inputRange: [0, 0.15, 1],
          outputRange: [0.3, 1, 0.85],
        });

        const particleShapeStyle =
          p.shape === 'circle'
            ? { width: p.size, height: p.size, borderRadius: 999 }
            : p.shape === 'ribbon'
            ? { width: p.size * 0.9, height: p.size * 2, borderRadius: 2 }
            : p.shape === 'pill'
            ? { width: p.size * 1.6, height: p.size * 0.7, borderRadius: 999 }
            : { width: p.size, height: p.size, borderRadius: 2 };

        return (
          <Animated.View
            key={p.id}
            style={[
              styles.particle,
              particleShapeStyle,
              {
                backgroundColor: p.color,
                opacity,
                transform: [
                  { translateX },
                  { translateY },
                  { rotate },
                  { scale },
                ],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  particle: {
    position: 'absolute',
    top: 0,
    left: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 3,
  },
});
