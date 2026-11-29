/**
 * src/lib/__tests__/motion-components.test.ts
 * Unit tests verifying FadeSlideIn, SmoothProgressBar, and motion integration across screens.
 * Strictly verifies zero emojis, proper spring/timing configurations, and reduce motion respect.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

describe('FadeSlideIn Component Specification', () => {
  const filePath = resolve(process.cwd(), 'src/components/ui/FadeSlideIn.tsx');
  const source = readFileSync(filePath, 'utf-8');

  it('exists and exports FadeSlideIn component and interface', () => {
    assert.ok(source.includes('export function FadeSlideIn'));
    assert.ok(source.includes('export interface FadeSlideInProps'));
  });

  it('uses SPRING_GENTLE and supports index-based staggering', () => {
    assert.ok(source.includes('SPRING_GENTLE'));
    assert.ok(source.includes('getStaggerDelay'));
    assert.ok(source.includes('useNativeDriver: true'));
  });

  it('strictly respects effectiveReduceMotion and bypasses slide offset when reduced', () => {
    assert.ok(source.includes('effectiveReduceMotion'));
    assert.ok(source.includes('opacityAnim.setValue(1)'));
    assert.ok(source.includes('translateYAnim.setValue(0)'));
  });

  it('has zero emojis in source code', () => {
    assert.strictEqual(EMOJI_REGEX.test(source), false, 'FadeSlideIn must have zero emojis');
  });
});

describe('SmoothProgressBar Component Specification', () => {
  const filePath = resolve(process.cwd(), 'src/components/ui/SmoothProgressBar.tsx');
  const source = readFileSync(filePath, 'utf-8');

  it('exists and exports SmoothProgressBar component and interface', () => {
    assert.ok(source.includes('export function SmoothProgressBar'));
    assert.ok(source.includes('export interface SmoothProgressBarProps'));
  });

  it('uses 550ms timing animation with useNativeDriver: false for width', () => {
    assert.ok(source.includes('duration: 550'));
    assert.ok(source.includes('useNativeDriver: false'));
  });

  it('strictly respects effectiveReduceMotion', () => {
    assert.ok(source.includes('effectiveReduceMotion'));
    assert.ok(source.includes('anim.setValue(clampedPct)'));
  });

  it('defaults to 8dp height, 4dp radius, and exact design tokens', () => {
    assert.ok(source.includes('height = 8'));
    assert.ok(source.includes('borderRadius = 4'));
    assert.ok(source.includes('#262626'));
    assert.ok(source.includes('#E5E5DE'));
  });

  it('has zero emojis in source code', () => {
    assert.strictEqual(EMOJI_REGEX.test(source), false, 'SmoothProgressBar must have zero emojis');
  });
});

describe('Screen Integration & Zero Emoji Verification', () => {
  const screens = [
    'app/index.tsx',
    'app/projects/index.tsx',
    'app/projects/[id]/index.tsx',
    'app/groups/[id].tsx',
  ];

  for (const screen of screens) {
    it(`verifies ${screen} uses motion components and has zero emojis`, () => {
      const screenPath = resolve(process.cwd(), screen);
      const content = readFileSync(screenPath, 'utf-8');

      assert.ok(
        content.includes('SmoothProgressBar'),
        `${screen} must use SmoothProgressBar`
      );
      if (screen !== 'app/projects/[id]/index.tsx') {
        assert.ok(
          content.includes('FadeSlideIn'),
          `${screen} must use FadeSlideIn`
        );
      }
      assert.strictEqual(
        EMOJI_REGEX.test(content),
        false,
        `${screen} must have zero emojis`
      );
    });
  }
});
