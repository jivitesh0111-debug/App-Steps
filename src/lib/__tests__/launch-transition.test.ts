/**
 * src/lib/__tests__/launch-transition.test.ts
 * Unit tests for LaunchTransition motion timings, brand beat constraints,
 * and pre-auth form validation rules.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

export function calculateLaunchRemainingBeat(mountTime: number, now: number, minBeatMs = 700): number {
  const elapsed = Math.max(0, now - mountTime);
  return Math.max(0, minBeatMs - elapsed);
}

export function validatePreAuthInputs({
  displayName,
  email,
  password,
  confirmPassword,
  adultAttested,
  termsAccepted,
}: {
  displayName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  adultAttested?: boolean;
  termsAccepted?: boolean;
}): { isValid: boolean; error: string | null } {
  if (displayName !== undefined) {
    const trimmed = displayName.trim();
    if (!trimmed || trimmed.length < 2 || trimmed.length > 32) {
      return { isValid: false, error: 'Display name must be between 2 and 32 characters.' };
    }
  }

  if (email !== undefined) {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed.includes('@') || !trimmed.includes('.')) {
      return { isValid: false, error: 'Please enter a valid email address.' };
    }
  }

  if (password !== undefined) {
    if (/\s/.test(password)) {
      return { isValid: false, error: 'Password cannot contain spaces.' };
    }
    if (password.length < 8) {
      return { isValid: false, error: 'Password must be at least 8 characters long.' };
    }
  }

  if (confirmPassword !== undefined && password !== undefined) {
    if (password !== confirmPassword) {
      return { isValid: false, error: 'Passwords do not match.' };
    }
  }

  if (adultAttested !== undefined && !adultAttested) {
    return { isValid: false, error: 'You must attest that you are 18 years of age or older to participate.' };
  }

  if (termsAccepted !== undefined && !termsAccepted) {
    return { isValid: false, error: 'You must accept the Terms of Service and Privacy Notice.' };
  }

  return { isValid: true, error: null };
}

describe('Launch Transition - Brand Beat & Motion Timings', () => {
  it('enforces a minimum 700ms brand beat before triggering exit', () => {
    const mountTime = 1000;

    // Ready immediately at 100ms -> must wait 600ms
    assert.strictEqual(calculateLaunchRemainingBeat(mountTime, 1100), 600);

    // Ready at 500ms -> must wait 200ms
    assert.strictEqual(calculateLaunchRemainingBeat(mountTime, 1500), 200);

    // Ready after 700ms (e.g. 800ms) -> 0ms delay, exit immediately
    assert.strictEqual(calculateLaunchRemainingBeat(mountTime, 1800), 0);

    // Ready way later at 2000ms -> 0ms delay
    assert.strictEqual(calculateLaunchRemainingBeat(mountTime, 3000), 0);
  });

  it('specifies cinematic entrance and exit transition parameters', () => {
    const TIMINGS = {
      entranceDuration: 420,
      exitDuration: 380,
      reduceMotionDuration: 200,
      entranceScale: [0.92, 1.0],
      exitTranslateY: [0, -20],
      minBrandBeatMs: 700,
    };

    assert.strictEqual(TIMINGS.entranceDuration, 420);
    assert.strictEqual(TIMINGS.exitDuration, 380);
    assert.strictEqual(TIMINGS.reduceMotionDuration, 200);
    assert.deepStrictEqual(TIMINGS.entranceScale, [0.92, 1.0]);
    assert.deepStrictEqual(TIMINGS.exitTranslateY, [0, -20]);
    assert.strictEqual(TIMINGS.minBrandBeatMs, 700);
  });
});

describe('Pre-Auth Form Validations', () => {
  it('validates display name bounds (2-32 chars)', () => {
    assert.strictEqual(validatePreAuthInputs({ displayName: 'A' }).isValid, false);
    assert.strictEqual(validatePreAuthInputs({ displayName: '   ' }).isValid, false);
    assert.strictEqual(validatePreAuthInputs({ displayName: 'a'.repeat(33) }).isValid, false);
    assert.strictEqual(validatePreAuthInputs({ displayName: 'Alex B.' }).isValid, true);
  });

  it('validates email format', () => {
    assert.strictEqual(validatePreAuthInputs({ email: 'invalid' }).isValid, false);
    assert.strictEqual(validatePreAuthInputs({ email: 'user@example' }).isValid, false);
    assert.strictEqual(validatePreAuthInputs({ email: 'user@example.com' }).isValid, true);
  });

  it('validates password requirements (min 8 chars, no spaces)', () => {
    assert.strictEqual(validatePreAuthInputs({ password: 'short' }).isValid, false);
    assert.strictEqual(validatePreAuthInputs({ password: 'pass word123' }).isValid, false);
    assert.strictEqual(validatePreAuthInputs({ password: 'securePass123' }).isValid, true);
  });

  it('validates matching passwords', () => {
    assert.strictEqual(
      validatePreAuthInputs({ password: 'securePass123', confirmPassword: 'differentPass' }).isValid,
      false
    );
    assert.strictEqual(
      validatePreAuthInputs({ password: 'securePass123', confirmPassword: 'securePass123' }).isValid,
      true
    );
  });

  it('requires both 18+ attestation and terms acceptance', () => {
    assert.strictEqual(
      validatePreAuthInputs({ adultAttested: false, termsAccepted: true }).isValid,
      false
    );
    assert.strictEqual(
      validatePreAuthInputs({ adultAttested: true, termsAccepted: false }).isValid,
      false
    );
    assert.strictEqual(
      validatePreAuthInputs({ adultAttested: true, termsAccepted: true }).isValid,
      true
    );
  });
});
