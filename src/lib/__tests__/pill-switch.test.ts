/**
 * src/lib/__tests__/pill-switch.test.ts
 * Unit tests verifying PillSwitch design rules, specs, and zero emoji constraints.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('PillSwitch Component Specification', () => {
  const filePath = resolve(process.cwd(), 'src/components/ui/PillSwitch.tsx');
  const source = readFileSync(filePath, 'utf-8');

  it('exists and exports PillSwitch component', () => {
    assert.ok(source.includes('export function PillSwitch'));
    assert.ok(source.includes('export interface PillSwitchProps'));
  });

  it('uses 52x30dp track dimensions and 24x24dp circular thumb', () => {
    assert.ok(source.includes('width: 52'));
    assert.ok(source.includes('height: 30'));
    assert.ok(source.includes('width: 24'));
    assert.ok(source.includes('height: 24'));
    assert.ok(source.includes('borderRadius: 999'));
  });

  it('supports smooth 180ms animation respecting reduceMotion', () => {
    assert.ok(source.includes('duration: 180'));
    assert.ok(source.includes('useNativeDriver: true'));
    assert.ok(source.includes('reduceMotion'));
  });

  it('provides >= 48dp touch target with accessibilityRole switch', () => {
    assert.ok(source.includes('minWidth: 48'));
    assert.ok(source.includes('minHeight: 48'));
    assert.ok(source.includes('accessibilityRole="switch"'));
  });

  it('has zero emojis in its source code', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(source), false, 'PillSwitch must have 0 emojis');
  });
});
