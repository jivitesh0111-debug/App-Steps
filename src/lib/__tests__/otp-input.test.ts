/**
 * src/lib/__tests__/otp-input.test.ts
 * Unit tests for OtpInput helpers and accent color specifications.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeOtpCode, isOtpComplete } from '../otp-utils.ts';
import { sharedAccents, lightColors, darkColors } from '../../theme.ts';

describe('OtpInput - Sanitization & Input Rules', () => {
  it('preserves valid 6-digit numeric strings', () => {
    assert.strictEqual(sanitizeOtpCode('123456'), '123456');
    assert.strictEqual(sanitizeOtpCode('000000'), '000000');
    assert.strictEqual(sanitizeOtpCode('987654'), '987654');
    assert.strictEqual(isOtpComplete('123456'), true);
  });

  it('strips dashes, spaces, and non-numeric characters from pasted input', () => {
    assert.strictEqual(sanitizeOtpCode('123-456'), '123456');
    assert.strictEqual(sanitizeOtpCode(' 4 5 6 7 8 9 '), '456789');
    assert.strictEqual(sanitizeOtpCode('code: 981240'), '981240');
    assert.strictEqual(sanitizeOtpCode('OTP #452190!'), '452190');
    assert.strictEqual(isOtpComplete('code: 981240'), true);
  });

  it('truncates inputs longer than 6 digits to exactly 6 digits', () => {
    assert.strictEqual(sanitizeOtpCode('123456789'), '123456');
    assert.strictEqual(sanitizeOtpCode('9999999999'), '999999');
    assert.strictEqual(isOtpComplete('123456789'), true);
  });

  it('handles partial codes and empty inputs cleanly', () => {
    assert.strictEqual(sanitizeOtpCode(''), '');
    assert.strictEqual(isOtpComplete(''), false);
    assert.strictEqual(sanitizeOtpCode('1'), '1');
    assert.strictEqual(isOtpComplete('1'), false);
    assert.strictEqual(sanitizeOtpCode('123'), '123');
    assert.strictEqual(isOtpComplete('123'), false);
    assert.strictEqual(sanitizeOtpCode(null), '');
    assert.strictEqual(isOtpComplete(null), false);
    assert.strictEqual(sanitizeOtpCode(undefined), '');
    assert.strictEqual(isOtpComplete(undefined), false);
  });
});

describe('Design Tokens - Coral & Lilac Accents', () => {
  it('defines Coral (#FF805D) and coralSoft in sharedAccents', () => {
    assert.strictEqual(sharedAccents.coral, '#FF805D');
    assert.strictEqual(sharedAccents.coralSoft, 'rgba(255, 128, 93, 0.16)');
    assert.strictEqual(lightColors.coral, '#FF805D');
    assert.strictEqual(darkColors.coral, '#FF805D');
  });

  it('defines Lilac (#C5A5FF) and lilacSoft in sharedAccents', () => {
    assert.strictEqual(sharedAccents.lilac, '#C5A5FF');
    assert.strictEqual(sharedAccents.lilacSoft, 'rgba(197, 165, 255, 0.16)');
    assert.strictEqual(lightColors.lilac, '#C5A5FF');
    assert.strictEqual(darkColors.lilac, '#C5A5FF');
  });
});
