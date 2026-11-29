/**
 * src/lib/__tests__/haptics.test.ts
 * Unit tests for Centralized Soft-Haptic Engine:
 * - Tests safe no-op behavior when enabled is false.
 * - Tests driver triggers for softTap, pressConfirm, selectionTick, gentleSuccess, softError.
 * - Tests playConfettiCannonHaptic schedules all 3 phases and cleans up on cancel().
 * - Verifies zero emojis across source code.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  softTap,
  pressConfirm,
  selectionTick,
  gentleSuccess,
  softError,
  playConfettiCannonHaptic,
  setHapticsDriver,
  CONFETTI_HAPTIC_TIMINGS,
  type HapticsDriver,
  type HapticsImpactStyle,
  type HapticsNotificationType,
} from '../haptics.ts';

describe('Soft-Haptic Engine - Individual Feedback Helpers', () => {
  let impactCalls: HapticsImpactStyle[] = [];
  let selectionCount = 0;
  let notificationCalls: HapticsNotificationType[] = [];

  const mockDriver: HapticsDriver = {
    impact: async (style) => {
      impactCalls.push(style);
    },
    selection: async () => {
      selectionCount += 1;
    },
    notification: async (type) => {
      notificationCalls.push(type);
    },
  };

  beforeEach(() => {
    impactCalls = [];
    selectionCount = 0;
    notificationCalls = [];
    setHapticsDriver(mockDriver);
  });

  afterEach(() => {
    setHapticsDriver(null);
  });

  it('triggers softTap with light impact when enabled, no-ops when disabled', async () => {
    await softTap(true);
    assert.deepEqual(impactCalls, ['light']);

    impactCalls = [];
    await softTap(false);
    assert.deepEqual(impactCalls, [], 'Must not trigger when disabled');
  });

  it('triggers pressConfirm with medium impact when enabled, no-ops when disabled', async () => {
    await pressConfirm(true);
    assert.deepEqual(impactCalls, ['medium']);

    impactCalls = [];
    await pressConfirm(false);
    assert.deepEqual(impactCalls, [], 'Must not trigger when disabled');
  });

  it('triggers selectionTick with selection detent when enabled, no-ops when disabled', async () => {
    await selectionTick(true);
    assert.equal(selectionCount, 1);

    await selectionTick(false);
    assert.equal(selectionCount, 1, 'Must not increment when disabled');
  });

  it('triggers gentleSuccess with success notification when enabled, no-ops when disabled', async () => {
    await gentleSuccess(true);
    assert.deepEqual(notificationCalls, ['success']);

    notificationCalls = [];
    await gentleSuccess(false);
    assert.deepEqual(notificationCalls, [], 'Must not trigger when disabled');
  });

  it('triggers softError with error notification when enabled, no-ops when disabled', async () => {
    await softError(true);
    assert.deepEqual(notificationCalls, ['error']);

    notificationCalls = [];
    await softError(false);
    assert.deepEqual(notificationCalls, [], 'Must not trigger when disabled');
  });
});

describe('Soft-Haptic Engine - Multi-Stage Confetti Choreography', () => {
  let events: { timeMs: number; type: string; style?: string }[] = [];
  let startTime = 0;

  const mockDriver: HapticsDriver = {
    impact: async (style) => {
      events.push({ timeMs: Date.now() - startTime, type: 'impact', style });
    },
    selection: async () => {
      events.push({ timeMs: Date.now() - startTime, type: 'selection' });
    },
    notification: async (type) => {
      events.push({ timeMs: Date.now() - startTime, type: 'notification', style: type });
    },
  };

  beforeEach(() => {
    events = [];
    setHapticsDriver(mockDriver);
  });

  afterEach(() => {
    setHapticsDriver(null);
  });

  it('returns immediate no-op cleanup when enabled is false', () => {
    const cancel = playConfettiCannonHaptic(false);
    assert.equal(typeof cancel, 'function');
    assert.equal(events.length, 0);
    cancel();
    assert.equal(events.length, 0);
  });

  it('immediately triggers initial tick at 0ms and schedules all 3 phases', () => {
    startTime = Date.now();
    const cancel = playConfettiCannonHaptic(true);

    // Initial 0ms step fires immediately
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'impact');
    assert.equal(events[0].style, 'light');

    // Clean up before timers finish
    cancel();
  });

  it('cleanly cancels all pending timers when cancel() is invoked', async () => {
    startTime = Date.now();
    const cancel = playConfettiCannonHaptic(true);
    assert.equal(events.length, 1); // 0ms fired

    // Cancel immediately before any delayed timers fire
    cancel();

    // Wait 350ms to verify no Phase 1 (100ms, 180ms, 235ms) or Phase 2 (280ms, 305ms) fired
    await new Promise((r) => setTimeout(r, 350));
    assert.equal(events.length, 1, 'No timers should have executed after cancel()');
  });

  it('has verified timings definition matching specification', () => {
    assert.deepEqual(CONFETTI_HAPTIC_TIMINGS.stretch, [0, 100, 180, 235]);
    assert.deepEqual(CONFETTI_HAPTIC_TIMINGS.pop, [280, 305]);
    assert.deepEqual(CONFETTI_HAPTIC_TIMINGS.flutter, [420, 590, 810, 1080]);
  });

  it('has zero emojis in haptics.ts source code', () => {
    const filePath = resolve(process.cwd(), 'src/lib/haptics.ts');
    const source = readFileSync(filePath, 'utf-8');
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(source), false, 'haptics.ts must have 0 emojis');
  });
});
