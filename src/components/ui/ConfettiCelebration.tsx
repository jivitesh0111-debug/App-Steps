/**
 * src/components/ui/ConfettiCelebration.tsx
 * Full-Screen 4-Accent Confetti Celebration for App Steps:
 * - Choreographed with playConfettiCannonHaptic(hapticsEnabled) for synchronized touch & visual rhythm.
 * - Stage 1 (0–280ms — Anticipation & Launch): Particles rocket upward from dual bottom cannons.
 * - Stage 2 (280–650ms — Burst Fan-Out): Smooth deceleration arc at peak height as ribbons and pieces fan out.
 * - Stage 3 (650–2600ms — Relaxed Gravity & Air-Drag Flutter): Sinusoidal drift, 3D flip tumble, and silky fade.
 * - Colors: 4-accent palette (#C6F36B Acid Lime, #FF805D Coral, #82B8FF Code Blue, #C5A5FF Lilac) + crisp white.
 * - When effectiveReduceMotion is true, skips particle burst and shows a subtle accent glow with gentleSuccess().
 * - Locked 60fps/120fps with useNativeDriver: true.
 * - ZERO emojis.
 */

import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  StyleSheet,
  View,
  Animated,
  Dimensions,
  Easing,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { playConfettiCannonHaptic, gentleSuccess } from '../../lib/haptics';

export interface ConfettiCelebrationProps {
  active: boolean;
  durationMs?: number;
  onComplete?: () => void;
  testID?: string;
}

const ACCENT_COLORS = ['#C6F36B', '#FF805D', '#82B8FF', '#C5A5FF', '#FFFFFF'] as const;

type ParticleShape = 'ribbon' | 'circle' | 'square' | 'pill';

interface ParticleDef {
  id: number;
  startX: number;
  startY: number;
  burstX: number;
  burstY: number;
  fallY: number;
  swayX: number;
  color: string;
  shape: ParticleShape;
  size: number;
  rotations: number;
}

export const PARTICLE_COUNT = 36;

function generateParticles(width: number, height: number): ParticleDef[] {
  const particles: ParticleDef[] = [];
  const shapes: ParticleShape[] = ['ribbon', 'circle', 'square', 'pill'];

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const color = ACCENT_COLORS[i % ACCENT_COLORS.length];
    const shape = shapes[i % shapes.length];

    // Dual bottom cannons (left cannon: 25% width, right cannon: 75% width)
    const isLeftCannon = i % 2 === 0;
    const originBaseX = isLeftCannon ? width * 0.22 : width * 0.78;
    const startX = originBaseX + (Math.sin(i * 1.7) * 28);
    const startY = height + 10;

    // Upward launch trajectories angling toward center and fanning outward
    const baseAngle = isLeftCannon
      ? -(Math.PI * 0.48) + ((i / PARTICLE_COUNT) * Math.PI * 0.35)
      : -(Math.PI * 0.52) - ((i / PARTICLE_COUNT) * Math.PI * 0.35);

    const speed = height * 0.58 + (Math.cos(i * 2.3) * height * 0.16);

    const burstX = Math.cos(baseAngle) * speed * (isLeftCannon ? 0.9 : 0.9);
    const burstY = Math.sin(baseAngle) * speed;
    const fallY = height * 0.62 + (Math.sin(i * 3.1) * 90);
    const swayX = 35 + (Math.sin(i * 4.2) * 25);

    const size = shape === 'circle' ? 8 : shape === 'ribbon' ? 7 : shape === 'pill' ? 10 : 8;
    const rotations = 2 + (i % 3);

    particles.push({
      id: i,
      startX,
      startY,
      burstX,
      burstY,
      fallY,
      swayX,
      color,
      shape,
      size,
      rotations,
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
  const { reduceMotion, effectiveReduceMotion, hapticsEnabled, colors } = useTheme();
  const isReduced = effectiveReduceMotion || reduceMotion;

  const { width, height } = Dimensions.get('window');

  const [animProgress] = useState(() => new Animated.Value(0));
  const [glowAnim] = useState(() => new Animated.Value(0));
  const particles = useMemo(() => generateParticles(width, height), [width, height]);
  const cancelHapticsRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!active) {
      animProgress.setValue(0);
      glowAnim.setValue(0);
      cancelHapticsRef.current?.();
      return;
    }

    if (isReduced) {
      // Accessible reduced motion: subtle accent glow pulse + single gentleSuccess haptic
      gentleSuccess(hapticsEnabled).catch(() => {});
      glowAnim.setValue(0);

      const glow = Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 350,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(glowAnim, {
          toValue: 0,
          duration: 450,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ]);

      glow.start(({ finished }) => {
        if (finished) {
          onComplete?.();
        }
      });

      return () => {
        glow.stop();
      };
    }

    // Motion Enabled: Synchronized cannon haptic choreography + 3-stage particle physics
    cancelHapticsRef.current = playConfettiCannonHaptic(hapticsEnabled);
    animProgress.setValue(0);

    const anim = Animated.timing(animProgress, {
      toValue: 1,
      duration: durationMs,
      easing: Easing.bezier(0.18, 0.85, 0.28, 1),
      useNativeDriver: true,
    });

    anim.start(({ finished }) => {
      if (finished) {
        onComplete?.();
      }
    });

    return () => {
      cancelHapticsRef.current?.();
      anim.stop();
    };
  }, [active, durationMs, isReduced, hapticsEnabled, animProgress, glowAnim, onComplete]);

  if (!active) return null;

  if (isReduced) {
    return (
      <Animated.View
        testID={testID}
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.glowLayer,
          {
            backgroundColor: colors.lime,
            opacity: glowAnim.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 0.16],
            }),
          },
        ]}
        accessibilityElementsHidden={true}
        importantForAccessibility="no-hide-descendants"
      />
    );
  }

  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden={true}
      importantForAccessibility="no-hide-descendants"
    >
      {particles.map((p) => {
        // Stage 1 (0-0.11): launch upward
        // Stage 2 (0.11-0.26): peak deceleration arc fanning across screen
        // Stage 3 (0.26-1.0): flutter downward with sway and air resistance
        const translateX = animProgress.interpolate({
          inputRange: [0, 0.11, 0.26, 0.58, 0.82, 1],
          outputRange: [
            p.startX,
            p.startX + p.burstX * 0.35,
            p.startX + p.burstX,
            p.startX + p.burstX + p.swayX,
            p.startX + p.burstX - p.swayX * 0.6,
            p.startX + p.burstX + p.swayX * 0.3,
          ],
        });

        const translateY = animProgress.interpolate({
          inputRange: [0, 0.11, 0.26, 0.65, 1],
          outputRange: [
            p.startY,
            p.startY + p.burstY * 0.72,
            p.startY + p.burstY,
            p.startY + p.burstY + p.fallY * 0.48,
            p.startY + p.burstY + p.fallY,
          ],
        });

        // 3D tumble flip rotation (rotateZ + scaleX flip oscillation)
        const rotate = animProgress.interpolate({
          inputRange: [0, 0.26, 1],
          outputRange: ['0deg', `${p.rotations * 90}deg`, `${p.rotations * 360}deg`],
        });

        const scaleX = animProgress.interpolate({
          inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1],
          outputRange: [1, -0.85, 0.95, -0.75, 0.85, -0.65],
        });

        const scale = animProgress.interpolate({
          inputRange: [0, 0.1, 0.26, 1],
          outputRange: [0.35, 1.1, 1, 0.82],
        });

        const opacity = animProgress.interpolate({
          inputRange: [0, 0.06, 0.76, 1],
          outputRange: [0, 1, 0.9, 0],
        });

        const particleShapeStyle =
          p.shape === 'circle'
            ? { width: p.size, height: p.size, borderRadius: 999 }
            : p.shape === 'ribbon'
            ? { width: p.size * 0.85, height: p.size * 2.2, borderRadius: 2 }
            : p.shape === 'pill'
            ? { width: p.size * 1.6, height: p.size * 0.75, borderRadius: 999 }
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
                  { scaleX },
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
  glowLayer: {
    zIndex: 999,
  },
});
