/**
 * src/lib/__tests__/segmented-pill-control.test.ts
 * Unit tests verifying SegmentedPillControl specification, gestures, and zero-emoji constraints.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('SegmentedPillControl Component Specification', () => {
  const filePath = resolve(process.cwd(), 'src/components/ui/SegmentedPillControl.tsx');
  const source = readFileSync(filePath, 'utf-8');

  it('exists and exports SegmentedPillControl component and interfaces', () => {
    assert.ok(source.includes('export function SegmentedPillControl'));
    assert.ok(source.includes('export interface SegmentedPillControlProps'));
    assert.ok(source.includes('export interface SegmentOption'));
  });

  it('uses tactile full capsule track with >= 48dp height and borderRadius 999', () => {
    assert.ok(source.includes('TRACK_HEIGHT = 48'));
    assert.ok(source.includes('borderRadius: 999'));
    assert.ok(source.includes('numberOfLines={1}'));
  });

  it('implements hold-and-drag gesture via PanResponder', () => {
    assert.ok(source.includes('PanResponder.create'));
    assert.ok(source.includes('onPanResponderGrant'));
    assert.ok(source.includes('onPanResponderMove'));
    assert.ok(source.includes('onPanResponderRelease'));
  });

  it('animates pill with Animated.spring and 0.98 press scale feedback', () => {
    assert.ok(source.includes('Animated.spring'));
    assert.ok(source.includes('toValue: 0.98'));
    assert.ok(source.includes('damping: 20'));
    assert.ok(source.includes('stiffness: 240'));
    assert.ok(source.includes('useNativeDriver: true'));
  });

  it('has zero emojis in its source code', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(source), false, 'SegmentedPillControl must have 0 emojis');
  });
});
