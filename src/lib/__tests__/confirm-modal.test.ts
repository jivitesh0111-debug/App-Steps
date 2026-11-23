/**
 * src/lib/__tests__/confirm-modal.test.ts
 * Unit tests verifying ConfirmModal design rules, specs, and zero emoji constraints.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('ConfirmModal Component Specification', () => {
  const filePath = resolve(process.cwd(), 'src/components/ui/ConfirmModal.tsx');
  const source = readFileSync(filePath, 'utf-8');

  it('exists and exports ConfirmModal component', () => {
    assert.ok(source.includes('export function ConfirmModal'));
    assert.ok(source.includes('export interface ConfirmModalProps'));
  });

  it('uses translucent dark backdrop rgba(0, 0, 0, 0.72)', () => {
    assert.ok(source.includes('rgba(0, 0, 0, 0.72)'));
  });

  it('supports H3 title and Body description with theme colors', () => {
    assert.ok(source.includes('typography.fontFamilies.bold'));
    assert.ok(source.includes('colors.textPrimary'));
    assert.ok(source.includes('colors.textSecondary'));
  });

  it('renders 2-button row with Cancel (secondary) and Confirm AppButton', () => {
    assert.ok(source.includes('AppButton'));
    assert.ok(source.includes('variant="secondary"'));
    assert.ok(source.includes('variant={confirmVariant}'));
  });

  it('has zero emojis in its source code', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(source), false, 'ConfirmModal must have 0 emojis');
  });
});
