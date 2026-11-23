/**
 * src/lib/refresh-control.ts
 * Core constants and cycling logic for App Steps 4-accent pull-to-refresh spinner.
 * Accent sequence in order:
 *   1. #C6F36B (Acid Lime)
 *   2. #FF805D (Coral)
 *   3. #82B8FF (Code Blue)
 *   4. #C5A5FF (Lilac)
 */

export const REFRESH_ACCENT_COLORS = [
  '#C6F36B', // 1. Acid Lime
  '#FF805D', // 2. Coral
  '#82B8FF', // 3. Code Blue
  '#C5A5FF', // 4. Lilac
] as const;

export type RefreshAccent = (typeof REFRESH_ACCENT_COLORS)[number];

// Module-level cycle index so successive pulls across screens advance the 4-accent sequence
let globalRefreshCycle = 0;

export function resetGlobalRefreshCycle(): void {
  globalRefreshCycle = 0;
}

export function getGlobalRefreshCycle(): number {
  return globalRefreshCycle;
}

export function advanceGlobalRefreshCycle(): number {
  globalRefreshCycle = (globalRefreshCycle + 1) % REFRESH_ACCENT_COLORS.length;
  return globalRefreshCycle;
}
