/**
 * src/lib/motion.ts
 * Shared physics-tuned animation presets for App Steps:
 * - SPRING_SNAPPY: for micro-press scale, pill switches, tab indicators.
 * - SPRING_GENTLE: for modals, bottom sheets, expanded drawers, staggered cards.
 * - SPRING_BOUNCY_SOFT: for completion badges, milestone checkmarks, rank updates.
 * - STAGGER_DELAY_MS: 45ms per item (capped at 6 items = 270ms max total stagger).
 * - Helpers for computing clamped stagger delay.
 * - ZERO emojis.
 */

export interface SpringConfig {
  damping: number;
  stiffness: number;
  mass: number;
  useNativeDriver: boolean;
}

export const SPRING_SNAPPY: SpringConfig = {
  damping: 18,
  stiffness: 280,
  mass: 0.7,
  useNativeDriver: true,
};

export const SPRING_GENTLE: SpringConfig = {
  damping: 22,
  stiffness: 180,
  mass: 0.9,
  useNativeDriver: true,
};

export const SPRING_BOUNCY_SOFT: SpringConfig = {
  damping: 14,
  stiffness: 210,
  mass: 0.8,
  useNativeDriver: true,
};

export const STAGGER_DELAY_MS = 45;
export const STAGGER_MAX_ITEMS = 6;

/**
 * Calculates a clamped stagger delay in milliseconds (capped at 6 items / 270ms max).
 */
export function getStaggerDelay(index: number, baseDelay: number = 0): number {
  const clampedIndex = Math.max(0, Math.min(STAGGER_MAX_ITEMS - 1, index));
  return baseDelay + clampedIndex * STAGGER_DELAY_MS;
}
