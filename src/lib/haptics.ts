/**
 * src/lib/haptics.ts
 * Centralized soft-haptic engine for App Steps:
 * - Safe, non-blocking wrappers around expo-haptics.
 * - Gracefully no-ops on web, Node.js test runner, or when hapticsEnabled is false.
 * - Choreographed multi-stage confetti cannon feedback with cancelable timers.
 * - ZERO emojis.
 */

// Safe platform check without top-level react-native Flow import
function isWeb(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native');
    return rn?.Platform?.OS === 'web';
  } catch {
    return false;
  }
}

export type HapticsImpactStyle = 'light' | 'medium' | 'heavy';
export type HapticsNotificationType = 'success' | 'warning' | 'error';

export interface HapticsDriver {
  impact: (style: HapticsImpactStyle) => Promise<void>;
  selection: () => Promise<void>;
  notification: (type: HapticsNotificationType) => Promise<void>;
}

// Pluggable driver for tests and custom environments
let customDriver: HapticsDriver | null = null;

export function setHapticsDriver(driver: HapticsDriver | null): void {
  customDriver = driver;
}

export function getHapticsDriver(): HapticsDriver | null {
  return customDriver;
}

let cachedExpoHaptics: any = undefined;

function getExpoHaptics(): any {
  if (cachedExpoHaptics !== undefined) return cachedExpoHaptics;
  if (isWeb()) {
    cachedExpoHaptics = null;
    return null;
  }
  try {
    // Dynamic require so web and Node.js testing environments never throw
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedExpoHaptics = require('expo-haptics');
  } catch {
    cachedExpoHaptics = null;
  }
  return cachedExpoHaptics;
}

async function triggerImpact(style: HapticsImpactStyle): Promise<void> {
  if (customDriver) {
    return customDriver.impact(style);
  }
  const haptics = getExpoHaptics();
  if (!haptics?.impactAsync) return;
  try {
    const feedbackStyle =
      style === 'heavy'
        ? haptics.ImpactFeedbackStyle?.Heavy ?? 'heavy'
        : style === 'medium'
        ? haptics.ImpactFeedbackStyle?.Medium ?? 'medium'
        : haptics.ImpactFeedbackStyle?.Light ?? 'light';
    await haptics.impactAsync(feedbackStyle);
  } catch {
    // Graceful no-op on unsupported hardware
  }
}

async function triggerSelection(): Promise<void> {
  if (customDriver) {
    return customDriver.selection();
  }
  const haptics = getExpoHaptics();
  if (!haptics?.selectionAsync) return;
  try {
    await haptics.selectionAsync();
  } catch {
    // Graceful no-op on unsupported hardware
  }
}

async function triggerNotification(type: HapticsNotificationType): Promise<void> {
  if (customDriver) {
    return customDriver.notification(type);
  }
  const haptics = getExpoHaptics();
  if (!haptics?.notificationAsync) return;
  try {
    const feedbackType =
      type === 'error'
        ? haptics.NotificationFeedbackType?.Error ?? 'error'
        : type === 'warning'
        ? haptics.NotificationFeedbackType?.Warning ?? 'warning'
        : haptics.NotificationFeedbackType?.Success ?? 'success';
    await haptics.notificationAsync(feedbackType);
  } catch {
    // Graceful no-op on unsupported hardware
  }
}

/**
 * Ultra-light tactile tick (ImpactFeedbackStyle.Light) for tab switches,
 * pill switches, chips, and icon buttons.
 */
export async function softTap(enabled: boolean = true): Promise<void> {
  if (!enabled) return;
  return triggerImpact('light');
}

/**
 * Grounded, soft-crisp press (ImpactFeedbackStyle.Medium) for primary AppButton actions.
 */
export async function pressConfirm(enabled: boolean = true): Promise<void> {
  if (!enabled) return;
  return triggerImpact('medium');
}

/**
 * Subtle detent tick (Haptics.selectionAsync()) for segmented pill snaps,
 * avatar preset selection, and cropper zoom steps.
 */
export async function selectionTick(enabled: boolean = true): Promise<void> {
  if (!enabled) return;
  return triggerSelection();
}

/**
 * Soft confirmation (NotificationFeedbackType.Success) for saving a daily log,
 * updating profile, or syncing cache.
 */
export async function gentleSuccess(enabled: boolean = true): Promise<void> {
  if (!enabled) return;
  return triggerNotification('success');
}

/**
 * Subtle warning (NotificationFeedbackType.Error) paired with useErrorScroll
 * when validation or an API call fails.
 */
export async function softError(enabled: boolean = true): Promise<void> {
  if (!enabled) return;
  return triggerNotification('error');
}

export const CONFETTI_HAPTIC_TIMINGS = {
  stretch: [0, 100, 180, 235],
  pop: [280, 305],
  flutter: [420, 590, 810, 1080],
} as const;

/**
 * Multi-stage cancellable choreography returning a cancel() cleanup function.
 * Clears all scheduled setTimeout handles on unmount or cancellation.
 *
 * Phase 1 — Stretch / Tension Build (0ms, 100ms, 180ms, 235ms): Accelerating Light ticks.
 * Phase 2 — Crisp Pop (280ms, 305ms): Medium + Heavy pop as burst expands.
 * Phase 3 — Relaxed Flutter Taper (420ms, 590ms, 810ms, 1080ms): Decelerating Light & selection ticks.
 */
export function playConfettiCannonHaptic(enabled: boolean = true): () => void {
  if (!enabled) {
    return () => {};
  }

  const timers: ReturnType<typeof setTimeout>[] = [];

  const scheduleStep = (delayMs: number, fn: () => Promise<void>) => {
    if (delayMs <= 0) {
      fn().catch(() => {});
    } else {
      const handle = setTimeout(() => {
        fn().catch(() => {});
      }, delayMs);
      timers.push(handle);
    }
  };

  // Phase 1 - Stretch / Tension Build
  scheduleStep(0, () => triggerImpact('light'));
  scheduleStep(100, () => triggerImpact('light'));
  scheduleStep(180, () => triggerImpact('light'));
  scheduleStep(235, () => triggerImpact('light'));

  // Phase 2 - Crisp Pop
  scheduleStep(280, () => triggerImpact('medium'));
  scheduleStep(305, () => triggerImpact('heavy'));

  // Phase 3 - Relaxed Flutter Taper
  scheduleStep(420, () => triggerImpact('light'));
  scheduleStep(590, () => triggerSelection());
  scheduleStep(810, () => triggerSelection());
  scheduleStep(1080, () => triggerSelection());

  return () => {
    for (const t of timers) {
      clearTimeout(t);
    }
    timers.length = 0;
  };
}
