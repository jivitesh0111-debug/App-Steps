/**
 * src/lib/__tests__/username-availability.test.ts
 * Unit tests for real-time @username availability checking, debounced RPC controller,
 * UsernameInput animation/token specs, and zero-emoji / zero-exposed-ID audits.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  USERNAME_DEBOUNCE_MS,
  normalizeUsernameInput,
  evaluateUsernameBeforeCheck,
  checkUsernameAvailableRpc,
  createDebouncedUsernameChecker,
  type UsernameCheckState,
} from '../avatars.ts';

describe('Username Availability - Normalization & Pre-Check Evaluation', () => {
  it('strips leading @ symbols and spaces and lowercases input as the user types', () => {
    assert.strictEqual(normalizeUsernameInput('@Volt_Dev'), 'volt_dev');
    assert.strictEqual(normalizeUsernameInput('  @@Alex2026'), 'alex2026');
    assert.strictEqual(normalizeUsernameInput('Builder-1'), 'builder-1');
  });

  it('evaluates empty, current, invalid, and valid usernames accurately', () => {
    const emptyState = evaluateUsernameBeforeCheck('   @@@  ');
    assert.deepStrictEqual(emptyState, {
      status: 'idle',
      normalized: '',
      message: null,
      isAvailable: false,
    });

    const ownState = evaluateUsernameBeforeCheck('@Volt_Dev', 'volt_dev');
    assert.deepStrictEqual(ownState, {
      status: 'idle',
      normalized: 'volt_dev',
      message: 'Your current username',
      isAvailable: true,
    });

    const shortState = evaluateUsernameBeforeCheck('ab');
    assert.strictEqual(shortState?.status, 'invalid');
    assert.strictEqual(shortState?.isAvailable, false);
    assert.strictEqual(shortState?.message, 'Username must be at least 3 characters.');

    const badCharState = evaluateUsernameBeforeCheck('alex-b');
    assert.strictEqual(badCharState?.status, 'invalid');
    assert.strictEqual(badCharState?.isAvailable, false);

    // Valid different username defers to debounced RPC check (returns null)
    const needsCheck = evaluateUsernameBeforeCheck('@new_handle', 'volt_dev');
    assert.strictEqual(needsCheck, null);
  });
});

describe('Username Availability - check_username_available RPC & 350ms Debounce', () => {
  it('calls check_username_available RPC with normalized p_username', async () => {
    const calls: { fn: string; args: Record<string, unknown> }[] = [];
    const mockClient = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args });
        return { data: true, error: null };
      },
    };

    const res = await checkUsernameAvailableRpc('  @Volt_2026 ', mockClient);
    assert.deepStrictEqual(res, { available: true, error: null });
    assert.deepStrictEqual(calls, [
      { fn: 'check_username_available', args: { p_username: 'volt_2026' } },
    ]);
  });

  it('handles taken username and RPC error responses safely', async () => {
    const takenRes = await checkUsernameAvailableRpc('taken_user', {
      rpc: async () => ({ data: false, error: null }),
    });
    assert.deepStrictEqual(takenRes, { available: false, error: null });

    const errorRes = await checkUsernameAvailableRpc('valid_user', {
      rpc: async () => ({ data: null, error: { message: 'Network timeout' } }),
    });
    assert.deepStrictEqual(errorRes, { available: false, error: 'Network timeout' });
  });

  it('debounces rapid typing at 350ms and emits checking -> available/taken states', async () => {
    assert.strictEqual(USERNAME_DEBOUNCE_MS, 350);

    const states: UsernameCheckState[] = [];
    const rpcCalls: string[] = [];

    const checker = createDebouncedUsernameChecker({
      debounceMs: 30,
      checkFn: async (username) => {
        rpcCalls.push(username);
        return { available: username !== 'taken_handle', error: null };
      },
      onStateChange: (state) => states.push(state),
    });

    checker.check('vol');
    checker.check('volt');
    checker.check('volt_');
    checker.check('@Volt_OK');

    // Only the final valid call should be in checking state so far; no RPC fired yet
    assert.strictEqual(rpcCalls.length, 0);
    assert.strictEqual(states[states.length - 1]?.status, 'checking');

    await new Promise((r) => setTimeout(r, 60));

    assert.deepStrictEqual(rpcCalls, ['volt_ok']);
    assert.deepStrictEqual(states[states.length - 1], {
      status: 'available',
      normalized: 'volt_ok',
      message: '@volt_ok is available',
      isAvailable: true,
    });

    checker.check('taken_handle');
    await new Promise((r) => setTimeout(r, 60));

    assert.deepStrictEqual(states[states.length - 1], {
      status: 'taken',
      normalized: 'taken_handle',
      message: 'This username is already taken',
      isAvailable: false,
    });

    checker.cancel();
  });

  it('ignores stale out-of-order RPC responses when user types a new handle', async () => {
    const states: UsernameCheckState[] = [];
    let resolveFirst!: (val: { available: boolean; error: string | null }) => void;

    const checker = createDebouncedUsernameChecker({
      debounceMs: 10,
      checkFn: (username) => {
        if (username === 'first_handle') {
          return new Promise((resolve) => {
            resolveFirst = resolve;
          });
        }
        return Promise.resolve({ available: false, error: null });
      },
      onStateChange: (state) => states.push(state),
    });

    checker.check('first_handle');
    await new Promise((r) => setTimeout(r, 20));

    // User types a second handle before first RPC resolves
    checker.check('second_handle');
    await new Promise((r) => setTimeout(r, 25));

    // Now resolve the stale first request as available
    resolveFirst({ available: true, error: null });
    await new Promise((r) => setTimeout(r, 10));

    const finalState = states[states.length - 1];
    assert.strictEqual(finalState?.normalized, 'second_handle');
    assert.strictEqual(finalState?.status, 'taken');
    assert.strictEqual(finalState?.isAvailable, false);
  });
});

describe('UsernameInput & Auth/Profile Screen Audits', () => {
  const emojiRegex = /\p{Extended_Pictographic}/u;

  it('verifies UsernameInput specification, animations, accents, and zero emojis', () => {
    const filePath = path.resolve(process.cwd(), 'src/components/ui/UsernameInput.tsx');
    const source = fs.readFileSync(filePath, 'utf8');

    assert.ok(source.includes('export function UsernameInput'));
    assert.ok(source.includes('#C6F36B'), 'Must use Acid Lime #C6F36B');
    assert.ok(source.includes('#FF805D'), 'Must use Coral #FF805D');
    assert.ok(source.includes('Animated.spring'), 'Must use Animated.spring for check badge');
    assert.ok(source.includes('Animated.sequence'), 'Must use Animated.sequence for shake');
    assert.ok(source.includes('reduceMotion'), 'Must respect reduceMotion');
    assert.ok(source.includes('useNativeDriver: true'), 'Must use native driver');
    assert.strictEqual(emojiRegex.test(source), false, 'Found emoji in UsernameInput.tsx');
  });

  it('audits account.tsx, sign-up.tsx, consent.tsx, and setup-profile.tsx for zero emojis and zero exposed User IDs', () => {
    const accountSource = fs.readFileSync(
      path.resolve(process.cwd(), 'app/account.tsx'),
      'utf8'
    );
    const signUpSource = fs.readFileSync(
      path.resolve(process.cwd(), 'app/(auth)/sign-up.tsx'),
      'utf8'
    );
    const consentSource = fs.readFileSync(
      path.resolve(process.cwd(), 'app/(auth)/consent.tsx'),
      'utf8'
    );
    const setupProfileSource = fs.readFileSync(
      path.resolve(process.cwd(), 'app/(auth)/setup-profile.tsx'),
      'utf8'
    );
    const migrationSource = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261014000026_claim_username_after_verification.sql'),
      'utf8'
    );

    // Zero emojis
    assert.strictEqual(emojiRegex.test(accountSource), false, 'Found emoji in account.tsx');
    assert.strictEqual(emojiRegex.test(signUpSource), false, 'Found emoji in sign-up.tsx');
    assert.strictEqual(emojiRegex.test(consentSource), false, 'Found emoji in consent.tsx');
    assert.strictEqual(emojiRegex.test(setupProfileSource), false, 'Found emoji in setup-profile.tsx');
    assert.strictEqual(emojiRegex.test(migrationSource), false, 'Found emoji in migration');

    // Zero exposed User IDs in account.tsx
    assert.strictEqual(accountSource.includes('userIdPill'), false, 'userIdPill must be removed');
    assert.strictEqual(accountSource.includes('Copy user ID'), false, 'Copy user ID must be removed');
    assert.strictEqual(accountSource.includes('expo-clipboard'), false, 'Clipboard import must be removed');
    assert.strictEqual(accountSource.includes('ID Copied'), false, 'ID Copied text must be removed');

    // UsernameInput wired on post-verification screens, removed from pre-verification sign-up
    assert.ok(accountSource.includes('<UsernameInput'));
    assert.ok(setupProfileSource.includes('<UsernameInput'));
    assert.ok(consentSource.includes('<UsernameInput'));
    assert.strictEqual(signUpSource.includes('<UsernameInput'), false, 'UsernameInput must not be in sign-up');

    // Zero ALTER TABLE storage in new migration
    assert.strictEqual(
      /ALTER\s+TABLE\s+storage/i.test(migrationSource),
      false,
      'Migration must not contain ALTER TABLE storage'
    );
  });
});
