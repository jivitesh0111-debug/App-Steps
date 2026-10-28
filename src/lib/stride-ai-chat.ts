/**
 * Pure helpers, static preview data, and geometric calculations for Stride AI.
 * Zero external libraries; safe for Node test runner and React Native UI.
 */

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  badge?: string;
}

export interface SamplePrompt {
  id: string;
  label: string;
  userText: string;
  cannedReply: string;
}

export type FloatingSnapState = 'small' | 'normal' | 'full';

export const STRIDE_AI_DESCRIPTION = {
  title: 'What is Stride AI?',
  body: 'Stride AI will suggest next steps from your logs, help analyze blockers, and give quick tips. Not available yet. This is a preview with sample data.',
} as const;

/**
 * Static sample chat showcasing user and assistant conversation regarding a blocker.
 * Does not show any user personal data, makes zero network calls, and stores nothing.
 */
export const STATIC_SAMPLE_CHAT: readonly ChatMessage[] = [
  {
    id: 'sample-user-1',
    sender: 'user',
    text: "I'm stuck on breaking down the database schema migration and don't know where to start today.",
    timestamp: '10:14 AM',
  },
  {
    id: 'sample-assistant-1',
    sender: 'assistant',
    text: 'Start by isolating one table: define its columns and primary key, run a local syntax check, and write down the next step. A 15-minute focused slice will keep your momentum moving.',
    timestamp: '10:15 AM',
    badge: 'Preview',
  },
] as const;

/**
 * 3 sample-prompt chips with deterministic canned replies.
 */
export const SAMPLE_PROMPT_CHIPS: readonly SamplePrompt[] = [
  {
    id: 'suggest-next-step',
    label: 'Suggest next step',
    userText: 'Suggest my next 15-minute step',
    cannedReply:
      'Pick the single smallest piece of your task that can be completed in 15 minutes. Complete it, test it, and record your daily log.',
  },
  {
    id: 'analyze-blocker',
    label: 'Analyze blocker',
    userText: 'Help me analyze this blocker',
    cannedReply:
      'Blockers usually stem from unclear requirements or tasks that are too broad. Divide the problem in half: what is the immediate unknown, and what is already working?',
  },
  {
    id: 'quick-tip',
    label: 'Quick tip',
    userText: 'Give me a quick momentum tip',
    cannedReply:
      'Keep your daily log focused on one small milestone. Even 10 characters describing a completed step preserves your streak and maintains consistency.',
  },
] as const;

/**
 * Session-only preference memory for chosen view mode ('floating' | 'fullscreen').
 * Resets on app restart (not persisted to disk).
 */
let sessionPreferredMode: 'floating' | 'fullscreen' | null = null;

export function getSessionPreferredMode(): 'floating' | 'fullscreen' | null {
  return sessionPreferredMode;
}

export function setSessionPreferredMode(mode: 'floating' | 'fullscreen' | null): void {
  sessionPreferredMode = mode;
}

export function resetSessionPreferredMode(): void {
  sessionPreferredMode = null;
}

export interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const DEFAULT_INSETS: Insets = { top: 16, bottom: 16, left: 8, right: 8 };

/**
 * Evaluates whether current window height exceeds the ~70% screen height threshold to snap to Full.
 */
export function isSnapToFullScreen(
  currentHeight: number,
  screenHeight: number,
  thresholdRatio: number = 0.70
): boolean {
  if (screenHeight <= 0) return false;
  return currentHeight >= screenHeight * thresholdRatio;
}

/**
 * Calculates the discrete snap state on gesture release.
 * - Dragging past ~70% of screen height snaps to Full.
 * - Dragging upward from Full below the 70% threshold returns to Normal.
 * - Dragging below small threshold (< 120dp) snaps to Small.
 * - Otherwise snaps to Normal.
 */
export function calculateSnapState(
  currentHeight: number,
  screenHeight: number,
  previousState: FloatingSnapState = 'normal'
): FloatingSnapState {
  if (screenHeight <= 0) return 'normal';

  // Small threshold: collapsed mini bar
  if (currentHeight < 120) {
    return 'small';
  }

  // Full screen threshold: ~70% of viewport
  const fullThreshold = screenHeight * 0.70;

  if (previousState === 'full') {
    // If previously full and dragged upward below 65% of screen height, return to normal
    if (currentHeight < screenHeight * 0.65) {
      return 'normal';
    }
    return 'full';
  }

  if (currentHeight >= fullThreshold) {
    return 'full';
  }

  return 'normal';
}

/**
 * Computes snapped dimensions for Small (about 160x56dp), Normal (about 320x420dp), and Full screen.
 */
export function getSnapDimensions(
  state: FloatingSnapState,
  screenWidth: number,
  screenHeight: number,
  insets: Insets = DEFAULT_INSETS
): { width: number; height: number } {
  const horizontalSafe = Math.max(16, insets.left + insets.right + 16);
  const verticalSafe = Math.max(16, insets.top + insets.bottom + 8);

  switch (state) {
    case 'small': {
      const w = Math.min(180, Math.max(140, screenWidth - horizontalSafe));
      return { width: Math.round(w), height: 56 };
    }
    case 'normal': {
      const w = Math.min(320, Math.max(220, screenWidth - horizontalSafe));
      const maxNormalH = Math.round(screenHeight * 0.60);
      const h = Math.min(420, Math.max(260, maxNormalH));
      return { width: Math.round(w), height: Math.round(h) };
    }
    case 'full': {
      const w = Math.max(240, screenWidth - (insets.left + insets.right + 8));
      const h = Math.max(300, screenHeight - verticalSafe);
      return { width: Math.round(w), height: Math.round(h) };
    }
  }
}

/**
 * Clamps floating window coordinates so the window stays safely inside safe area bounds.
 */
export function clampFloatingPosition(
  x: number,
  y: number,
  windowWidth: number,
  windowHeight: number,
  screenWidth: number,
  screenHeight: number,
  insets: Insets = DEFAULT_INSETS
): { x: number; y: number } {
  const minX = insets.left + 4;
  const maxX = Math.max(minX, screenWidth - windowWidth - insets.right - 4);

  const minY = insets.top + 4;
  const maxY = Math.max(minY, screenHeight - windowHeight - insets.bottom - 4);

  const clampedX = Math.min(Math.max(x, minX), maxX);
  const clampedY = Math.min(Math.max(y, minY), maxY);

  return { x: Math.round(clampedX), y: Math.round(clampedY) };
}

/**
 * Clamps in-flight drag resize dimensions between minimum mini size and screen bounds.
 */
export function clampWindowDimensions(
  width: number,
  height: number,
  screenWidth: number,
  screenHeight: number,
  insets: Insets = DEFAULT_INSETS
): { width: number; height: number } {
  const minW = Math.min(160, screenWidth - 16);
  const maxW = Math.max(minW, screenWidth - (insets.left + insets.right + 8));

  const minH = 56;
  const maxH = Math.max(minH, screenHeight - (insets.top + insets.bottom + 8));

  const clampedW = Math.min(Math.max(width, minW), maxW);
  const clampedH = Math.min(Math.max(height, minH), maxH);

  return { width: Math.round(clampedW), height: Math.round(clampedH) };
}
