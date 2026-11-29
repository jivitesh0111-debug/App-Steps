/**
 * Pure helper to compute clamped vertical scroll position.
 */
export function calculateClampedErrorScrollY(
  targetY: number,
  padding: number = 16
): number {
  if (!Number.isFinite(targetY)) return 0;
  return Math.max(0, targetY - padding);
}

/**
 * Pure helper to determine whether scroll should be animated based on reduce-motion setting.
 */
export function shouldAnimateErrorScroll(effectiveReduceMotion: boolean): boolean {
  return !effectiveReduceMotion;
}
