/**
 * src/lib/__tests__/motion.test.ts
 * Unit tests for Shared Motion Presets & FadeSlideIn:
 * - Tests SPRING_SNAPPY, SPRING_GENTLE, SPRING_BOUNCY_SOFT specifications.
 * - Tests getStaggerDelay calculation and max item clamping.
 * - Verifies zero emojis across motion.ts and FadeSlideIn.tsx.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SPRING_SNAPPY,
  SPRING_GENTLE,
  SPRING_BOUNCY_SOFT,
  STAGGER_DELAY_MS,
  STAGGER_MAX_ITEMS,
  getStaggerDelay,
} from '../motion.ts';

describe('Shared Motion Presets Specification', () => {
  it('defines SPRING_SNAPPY with exact tuned physics', () => {
    assert.deepEqual(SPRING_SNAPPY, {
      damping: 18,
      stiffness: 280,
      mass: 0.7,
      useNativeDriver: true,
    });
  });

  it('defines SPRING_GENTLE with exact tuned physics', () => {
    assert.deepEqual(SPRING_GENTLE, {
      damping: 22,
      stiffness: 180,
      mass: 0.9,
      useNativeDriver: true,
    });
  });

  it('defines SPRING_BOUNCY_SOFT with exact tuned physics', () => {
    assert.deepEqual(SPRING_BOUNCY_SOFT, {
      damping: 14,
      stiffness: 210,
      mass: 0.8,
      useNativeDriver: true,
    });
  });

  it('calculates stagger delay correctly and caps at 6 items', () => {
    assert.equal(STAGGER_DELAY_MS, 45);
    assert.equal(STAGGER_MAX_ITEMS, 6);

    assert.equal(getStaggerDelay(0), 0);
    assert.equal(getStaggerDelay(1), 45);
    assert.equal(getStaggerDelay(2), 90);
    assert.equal(getStaggerDelay(5), 225);

    // Any index >= 5 caps at index 5 (6th item, 225ms)
    assert.equal(getStaggerDelay(6), 225);
    assert.equal(getStaggerDelay(20), 225);

    // Negative index clamped to 0
    assert.equal(getStaggerDelay(-3), 0);

    // Respects baseDelay
    assert.equal(getStaggerDelay(2, 100), 190);
  });

  it('has zero emojis in motion.ts and FadeSlideIn.tsx', () => {
    const motionPath = resolve(process.cwd(), 'src/lib/motion.ts');
    const fadePath = resolve(process.cwd(), 'src/components/ui/FadeSlideIn.tsx');

    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(readFileSync(motionPath, 'utf-8')), false, 'motion.ts must have 0 emojis');
    assert.strictEqual(emojiRegex.test(readFileSync(fadePath, 'utf-8')), false, 'FadeSlideIn.tsx must have 0 emojis');
  });
});
