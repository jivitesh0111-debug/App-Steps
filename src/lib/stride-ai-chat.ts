/**
 * Pure helpers and deterministic response engine for the Stride AI interactive preview.
 * Zero external dependencies; safe for unit testing and responsive UI calculations.
 */

export interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  badge?: string;
}

export const QUICK_PROMPTS = [
  'Break project into milestones',
  'Unblock my next step',
  'Give me a 15-min task',
  'Review my streak',
] as const;

export type QuickPromptType = (typeof QUICK_PROMPTS)[number];

/**
 * Returns formatted local time string e.g. "2:30 PM".
 */
export function formatTime(date: Date = new Date()): string {
  try {
    return date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return 'Just now';
  }
}

/**
 * Generates the context-aware initial greeting message.
 */
export function getInitialGreeting(projectName?: string, category?: string): ChatMessage {
  const isProject = Boolean(projectName && projectName.trim().length > 0);
  const cleanCategory = category ? category.replace('_', ' ') : 'build';

  let greetingText: string;
  if (isProject) {
    greetingText =
      `Hi! I'm your Stride AI copilot for "${projectName}". ` +
      `I'm tailored to your ${cleanCategory} workflow to break down milestones, ` +
      `slice daily roadblocks into 15-minute execution tasks, and safeguard your streak. ` +
      `Tap a starter prompt below or tell me what's holding you back!`;
  } else {
    greetingText =
      `Hi! I'm Stride AI, your daily momentum copilot. ` +
      `I analyze your active sprints, turn vague roadblocks into concrete 15-minute execution steps, ` +
      `and keep zero days off your calendar. Tap a starter prompt below or ask how to optimize your build!`;
  }

  return {
    id: 'initial-greeting',
    sender: 'ai',
    text: greetingText,
    timestamp: 'Just now',
    badge: 'Preview',
  };
}

/**
 * Creates a formatted user message.
 */
export function createUserMessage(text: string, index: number): ChatMessage {
  return {
    id: `user-${index}-${Date.now()}`,
    sender: 'user',
    text: text.trim(),
    timestamp: formatTime(),
  };
}

/**
 * Generates deterministic, context-aware AI preview responses.
 */
export function generateAiResponse(
  userMessage: string,
  projectName?: string,
  category?: string,
  index?: number
): ChatMessage {
  const normalized = userMessage.trim().toLowerCase();
  const projLabel = projectName || 'your project';
  const catLabel = category ? category.replace('_', ' ') : 'challenge';

  let reply: string;

  if (normalized.includes('break') && normalized.includes('milestone')) {
    if (projectName) {
      reply =
        `Here is a recommended 3-phase milestone blueprint for "${projLabel}" (${catLabel}):\n\n` +
        `1. Foundation & Scope (Days 1–4): Finalize core architecture, setup repo/DB schemas, and log baseline setup.\n` +
        `2. Core Feature Delivery (Days 5–11): Build and integrate the primary user path end-to-end.\n` +
        `3. Polish & Hardening (Days 12–15): Edge case handling, responsive UI verification, and final sprint review.\n\n` +
        `Tip: You can add these directly in the Target Due Date milestone section above!`;
    } else {
      reply =
        `Here is how to divide any 15 or 30-day challenge into concrete milestones:\n\n` +
        `• Phase 1 (First 25%): Setup & architecture verification.\n` +
        `• Phase 2 (Middle 50%): Core feature execution & daily qualifying logs.\n` +
        `• Phase 3 (Final 25%): Testing, polish, and completion retrospective.\n\n` +
        `Open any active project screen to configure milestone checkpoints with strict target due dates!`;
    }
  } else if (normalized.includes('unblock') || normalized.includes('roadblock')) {
    reply =
      `When you hit a roadblock on ${projLabel}, use the Stride 15-Minute Unblocking Protocol:\n\n` +
      `1. Deconstruct: Identify the single smallest question or task you can answer in 15 minutes (e.g. write one unit test or sketch one component).\n` +
      `2. Isolate: Close all other tabs and work in a scratch file or isolated branch.\n` +
      `3. Ship Minimum Progress: Even 10+ characters of focused progress logged preserves your streak and maintains psychological momentum.\n\n` +
      `What specific blocker are you facing right now?`;
  } else if (normalized.includes('15-min') || normalized.includes('task') || normalized.includes('bite-sized')) {
    if (projectName) {
      reply =
        `Here is a 15-minute bite-sized action for "${projLabel}":\n\n` +
        `👉 Define the input and expected output for the next single function or view, write one verification check, and log your progress.\n\n` +
        `Completing this unlocks your daily log requirement (10+ characters) and protects your streak!`;
    } else {
      reply =
        `Here is your 15-minute momentum action for today:\n\n` +
        `👉 Pick your top active project from the dashboard, review today's pending daily log, and record one concrete step completed.\n\n` +
        `Small daily wins beat sporadic weekend marathons every time!`;
    }
  } else if (normalized.includes('streak') || normalized.includes('review')) {
    reply =
      `🔥 Streak Health Check & Rules:\n\n` +
      `• Qualifying Logs: Must be in the challenge window and contain at least 10 trimmed characters.\n` +
      `• Grace Period: If you haven't logged today yet, yesterday's log holds your streak alive until midnight.\n` +
      `• Streak Display: Current and best streak badges appear whenever your streak reaches 2+ days.\n` +
      `• Consistency: Missing a day resets the active streak, but your total days logged and best streak are permanently preserved!`;
  } else {
    reply =
      `Thanks for your question about ${projLabel}! As an interactive preview copilot, I've analyzed your ${catLabel} context.\n\n` +
      `💡 Next Best Action: Break this down into a single 15-minute execution block. Complete that micro-step and record your log to advance your challenge!\n\n` +
      `*(Note: Full LLM reasoning models and live task synchronization will be active in an upcoming release.)*`;
  }

  return {
    id: `reply-${index !== undefined ? index : Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    sender: 'ai',
    text: reply,
    timestamp: formatTime(),
    badge: 'Preview',
  };
}

/**
 * Clamps floating window coordinates so the window stays safely within safe area bounds.
 */
export function clampFloatingPosition(
  x: number,
  y: number,
  windowWidth: number,
  windowHeight: number,
  screenWidth: number,
  screenHeight: number,
  insets: { top: number; bottom: number; left: number; right: number } = {
    top: 16,
    bottom: 16,
    left: 8,
    right: 8,
  }
): { x: number; y: number } {
  const minX = insets.left + 4;
  const maxX = Math.max(minX, screenWidth - windowWidth - insets.right - 4);

  const minY = insets.top + 4;
  const maxY = Math.max(minY, screenHeight - windowHeight - insets.bottom - 4);

  const clampedX = Math.min(Math.max(x, minX), maxX);
  const clampedY = Math.min(Math.max(y, minY), maxY);

  return { x: clampedX, y: clampedY };
}

/**
 * Determines whether a pull-down resize gesture should snap to full screen (past ~78% height).
 */
export function shouldSnapToFullScreen(
  currentHeight: number,
  screenHeight: number,
  thresholdRatio: number = 0.78
): boolean {
  if (screenHeight <= 0) return false;
  return currentHeight >= screenHeight * thresholdRatio;
}

/**
 * Clamps window width and height between compact mini-window and viewport boundaries.
 */
export function clampWindowDimensions(
  width: number,
  height: number,
  screenWidth: number,
  screenHeight: number
): { width: number; height: number } {
  const minW = Math.min(240, screenWidth - 24);
  const maxW = Math.max(minW, screenWidth - 16);

  const minH = 220;
  const maxH = Math.max(minH, Math.round(screenHeight * 0.75));

  const clampedW = Math.min(Math.max(width, minW), maxW);
  const clampedH = Math.min(Math.max(height, minH), maxH);

  return { width: clampedW, height: clampedH };
}
