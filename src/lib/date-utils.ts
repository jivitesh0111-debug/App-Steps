/**
 * Pure date utility functions for App Steps.
 * Handles project-local dates, challenge windows, and progress calculation
 * without relying on device-local clocks or mutating inputs.
 */

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

/**
 * Returns the current calendar date ('YYYY-MM-DD') in the given IANA timezone.
 * Falls back to 'UTC' if the timezone is invalid or unsupported.
 */
export function getProjectTodayDate(timezone: string, now: Date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(now);
  } catch {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(now);
  }
}

/**
 * Parses an ISO date string ('YYYY-MM-DD') into numeric components.
 */
export function parseDateParts(dateStr: string): DateParts {
  const parts = dateStr.split('-');
  if (parts.length !== 3) {
    throw new Error(`Invalid date format (expected YYYY-MM-DD): "${dateStr}"`);
  }
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);

  if (isNaN(year) || isNaN(month) || isNaN(day)) {
    throw new Error(`Invalid date components in "${dateStr}"`);
  }
  return { year, month, day };
}

/**
 * Adds (or subtracts) a number of days to a 'YYYY-MM-DD' date string.
 * Uses UTC epoch timestamps to avoid DST drift.
 */
export function addDays(dateStr: string, days: number): string {
  const { year, month, day } = parseDateParts(dateStr);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return d.toISOString().slice(0, 10);
}

/**
 * Calculates the inclusive project end date as:
 *   start_date + duration_days - 1
 * e.g., 2026-10-01 with 15 days ends on 2026-10-15 (15 calendar days).
 */
export function calculateProjectEndDate(startDate: string, durationDays: number): string {
  if (durationDays <= 0) {
    throw new Error('Project duration must be a positive integer.');
  }
  return addDays(startDate, durationDays - 1);
}

/**
 * Calculates the whole-day difference between two 'YYYY-MM-DD' dates.
 * Positive if targetDate is after baseDate.
 */
export function getDaysDifference(baseDate: string, targetDate: string): number {
  const b = parseDateParts(baseDate);
  const t = parseDateParts(targetDate);
  const utcBase = Date.UTC(b.year, b.month - 1, b.day);
  const utcTarget = Date.UTC(t.year, t.month - 1, t.day);
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.round((utcTarget - utcBase) / MS_PER_DAY);
}

/**
 * Checks whether a given date falls within the challenge window:
 * [startDate, calculateProjectEndDate(startDate, durationDays)] inclusive.
 */
export function isDateInChallengeWindow(
  dateStr: string,
  startDate: string,
  durationDays: number
): boolean {
  const endDate = calculateProjectEndDate(startDate, durationDays);
  return dateStr >= startDate && dateStr <= endDate;
}

export interface ChallengeDayInfo {
  dayNumber: number; // 1-indexed for active days, 0 if upcoming, or total + days past if completed
  isUpcoming: boolean;
  isActive: boolean;
  isCompleted: boolean;
}

/**
 * Computes the 1-indexed challenge day number and lifecycle status
 * relative to the project's start date and duration.
 */
export function getChallengeDayInfo(
  startDate: string,
  currentDate: string,
  durationDays: number
): ChallengeDayInfo {
  const diff = getDaysDifference(startDate, currentDate);
  if (diff < 0) {
    return {
      dayNumber: 0,
      isUpcoming: true,
      isActive: false,
      isCompleted: false,
    };
  }
  const dayNumber = diff + 1;
  if (dayNumber > durationDays) {
    return {
      dayNumber,
      isUpcoming: false,
      isActive: false,
      isCompleted: true,
    };
  }
  return {
    dayNumber,
    isUpcoming: false,
    isActive: true,
    isCompleted: false,
  };
}

/**
 * Counts the distinct project-local work dates that have a qualifying log
 * (what_completed trimmed length >= 10) within the project's challenge window.
 */
export function calculateDaysLogged(
  logs: { work_date: string; what_completed?: string | null }[],
  startDate?: string,
  durationDays?: number
): number {
  const distinctDates = new Set<string>();

  for (const log of logs) {
    // If what_completed is provided, check qualifying threshold >= 10 chars
    if (log.what_completed !== undefined && log.what_completed !== null) {
      if (log.what_completed.trim().length < 10) {
        continue;
      }
    }

    if (startDate && durationDays) {
      if (!isDateInChallengeWindow(log.work_date, startDate, durationDays)) {
        continue;
      }
    }

    distinctDates.add(log.work_date);
  }

  return distinctDates.size;
}

/**
 * Formats the challenge progress string: e.g. "5 of 15 days logged"
 */
export function formatChallengeProgress(daysLogged: number, durationDays: number): string {
  return `${daysLogged} of ${durationDays} days logged`;
}

/**
 * Calculates progress percentage capped at 100%.
 */
export function calculateProgressPercentage(daysLogged: number, durationDays: number): number {
  if (durationDays <= 0) return 0;
  return Math.min(100, Math.round((daysLogged / durationDays) * 100));
}

/**
 * Formats 'YYYY-MM-DD' into a user-friendly display date, e.g. 'Oct 19, 2026'.
 */
export function formatDisplayDate(dateStr: string): string {
  try {
    const { year, month, day } = parseDateParts(dateStr);
    const d = new Date(Date.UTC(year, month - 1, day));
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return dateStr;
  }
}

export interface StreakResult {
  currentStreak: number;
  bestStreak: number;
}

export type CalendarDayStatus = 'logged' | 'missed' | 'today_pending' | 'upcoming';

export interface CalendarDayCell {
  dayNumber: number;
  date: string;
  status: CalendarDayStatus;
  log?: {
    id?: string;
    work_date: string;
    what_completed?: string | null;
    blockers?: string | null;
    next_step?: string | null;
    minutes_spent?: number | null;
    [key: string]: unknown;
  };
}

/**
 * Calculates current and best streaks for a project challenge.
 * - Considers only qualifying logs (`what_completed` trimmed length >= 10)
 *   whose `work_date` falls within the challenge window [startDate, startDate + durationDays - 1].
 * - Deduplicates multiple logs on the same `work_date` and sorts dates chronologically.
 * - bestStreak: Longest consecutive daily run of qualifying logs within the challenge window.
 * - currentStreak: Consecutive daily run ending on `todayDate` (if logged today)
 *   OR ending on `yesterday` (todayDate - 1, if today is not yet logged and todayDate is
 *   still within or at the end of the challenge window). If neither todayDate nor yesterday is logged, currentStreak is 0.
 */
export function calculateStreaks(
  logs: { work_date: string; what_completed?: string | null; [key: string]: unknown }[],
  startDate: string,
  durationDays: number,
  todayDate: string
): StreakResult {
  if (durationDays <= 0) {
    return { currentStreak: 0, bestStreak: 0 };
  }

  const endDate = calculateProjectEndDate(startDate, durationDays);
  const qualifyingDateSet = new Set<string>();

  for (const log of logs) {
    if (!log.work_date) continue;
    if (log.work_date < startDate || log.work_date > endDate) continue;
    if (log.what_completed !== undefined && log.what_completed !== null) {
      if (log.what_completed.trim().length < 10) continue;
    }
    qualifyingDateSet.add(log.work_date);
  }

  if (qualifyingDateSet.size === 0) {
    return { currentStreak: 0, bestStreak: 0 };
  }

  // Calculate best streak across the entire challenge window
  const sortedDates = Array.from(qualifyingDateSet).sort();
  let bestStreak = 1;
  let currentRun = 1;

  for (let i = 1; i < sortedDates.length; i++) {
    const diff = getDaysDifference(sortedDates[i - 1], sortedDates[i]);
    if (diff === 1) {
      currentRun++;
      if (currentRun > bestStreak) {
        bestStreak = currentRun;
      }
    } else {
      currentRun = 1;
    }
  }

  // Calculate current streak
  let currentStreak = 0;
  if (qualifyingDateSet.has(todayDate)) {
    // Today is logged: count consecutive days backwards from todayDate
    let cur = todayDate;
    while (qualifyingDateSet.has(cur)) {
      currentStreak++;
      cur = addDays(cur, -1);
    }
  } else {
    // Today is not logged: check yesterday if todayDate is still within or at the end of the challenge window
    const dayAfterEnd = addDays(endDate, 1);
    const withinOrAtEnd = todayDate >= startDate && todayDate <= dayAfterEnd;
    const yesterday = addDays(todayDate, -1);
    if (withinOrAtEnd && qualifyingDateSet.has(yesterday)) {
      let cur = yesterday;
      while (qualifyingDateSet.has(cur)) {
        currentStreak++;
        cur = addDays(cur, -1);
      }
    }
  }

  return { currentStreak, bestStreak };
}

/**
 * Builds a visual progress calendar grid for a 15-day or 30-day challenge.
 * Returns an array of durationDays items with status: 'logged' | 'missed' | 'today_pending' | 'upcoming'.
 */
export function buildChallengeCalendarGrid<
  T extends {
    id?: string;
    work_date: string;
    what_completed?: string | null;
    blockers?: string | null;
    next_step?: string | null;
    minutes_spent?: number | null;
    [key: string]: unknown;
  },
>(
  logs: T[],
  startDate: string,
  durationDays: number,
  todayDate: string
): CalendarDayCell[] {
  const logMap = new Map<string, T>();
  for (const log of logs) {
    if (!log.work_date) continue;
    if (log.what_completed !== undefined && log.what_completed !== null) {
      if (log.what_completed.trim().length < 10) continue;
    }
    logMap.set(log.work_date, log);
  }

  const cells: CalendarDayCell[] = [];
  for (let i = 1; i <= durationDays; i++) {
    const date = addDays(startDate, i - 1);
    const matchingLog = logMap.get(date);

    let status: CalendarDayStatus;
    if (matchingLog) {
      status = 'logged';
    } else if (date < todayDate) {
      status = 'missed';
    } else if (date === todayDate) {
      status = 'today_pending';
    } else {
      status = 'upcoming';
    }

    cells.push({
      dayNumber: i,
      date,
      status,
      log: matchingLog,
    });
  }

  return cells;
}
