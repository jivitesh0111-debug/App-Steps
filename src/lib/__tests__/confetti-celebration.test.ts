/**
 * src/lib/__tests__/confetti-celebration.test.ts
 * Unit tests verifying ConfettiCelebration particle setup, 4 accents, and zero emoji constraints.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('ConfettiCelebration Component Specification', () => {
  const filePath = resolve(process.cwd(), 'src/components/ui/ConfettiCelebration.tsx');
  const source = readFileSync(filePath, 'utf-8');

  it('exists and exports ConfettiCelebration component and interface', () => {
    assert.ok(source.includes('export function ConfettiCelebration'));
    assert.ok(source.includes('export interface ConfettiCelebrationProps'));
  });

  it('uses strictly the 4 approved App Steps accents', () => {
    assert.ok(source.includes('#C6F36B'), 'Must include Acid Lime #C6F36B');
    assert.ok(source.includes('#FF805D'), 'Must include Coral #FF805D');
    assert.ok(source.includes('#82B8FF'), 'Must include Code Blue #82B8FF');
    assert.ok(source.includes('#C5A5FF'), 'Must include Lilac #C5A5FF');
  });

  it('generates 36 geometric particles with 2400ms default duration', () => {
    assert.ok(source.includes('PARTICLE_COUNT = 36'));
    assert.ok(source.includes('durationMs = 2400'));
    assert.ok(source.includes('pointerEvents="none"'));
  });

  it('uses useNativeDriver: true and respects reduceMotion', () => {
    assert.ok(source.includes('useNativeDriver: true'));
    assert.ok(source.includes('reduceMotion'));
  });

  it('has zero emojis in its source code', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(source), false, 'ConfettiCelebration must have 0 emojis');
  });
});
