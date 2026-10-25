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

export type MonthGridCellStatus = 'logged' | 'missed' | 'today' | 'upcoming' | 'outside';

export interface MonthGridCell<T = unknown> {
  date: string;
  dayOfMonth: number;
  dayNumber?: number;
  isCurrentMonth: boolean;
  isInChallengeWindow: boolean;
  isToday: boolean;
  status: MonthGridCellStatus;
  log?: T;
  accessibleLabel: string;
}

export interface ChallengeMonthView<T = unknown> {
  year: number;
  month: number;
  monthLabel: string;
  daysOfWeek: string[];
  weeks: MonthGridCell<T>[][];
}

/**
 * Returns the number of days in a given calendar month (1-indexed month: 1=Jan, 12=Dec).
 */
export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Returns formatted month label e.g. "October 2026".
 */
export function getMonthLabel(year: number, month: number): string {
  const d = new Date(Date.UTC(year, month - 1, 1));
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Returns distinct calendar months covered by the challenge window.
 */
export function getChallengeMonths(
  startDate: string,
  durationDays: number
): { year: number; month: number; label: string }[] {
  const endDate = calculateProjectEndDate(startDate, durationDays);
  const startParts = parseDateParts(startDate);
  const endParts = parseDateParts(endDate);

  const months: { year: number; month: number; label: string }[] = [];
  let y = startParts.year;
  let m = startParts.month;

  while (y < endParts.year || (y === endParts.year && m <= endParts.month)) {
    months.push({
      year: y,
      month: m,
      label: getMonthLabel(y, m),
    });
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }

  return months;
}

/**
 * Builds a 7-column month grid calendar for the challenge window.
 * Cell states: 'logged', 'missed' (neutral), 'today', 'upcoming', and 'outside' (outside the window).
 */
export function buildChallengeMonthGrid<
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
  todayDate: string,
  targetYear?: number,
  targetMonth?: number
): ChallengeMonthView<T> {
  const endDate = calculateProjectEndDate(startDate, durationDays);

  let year: number;
  let month: number;

  if (targetYear !== undefined && targetMonth !== undefined) {
    year = targetYear;
    month = targetMonth;
  } else {
    // Default to the month containing todayDate if inside challenge window, else startDate or endDate
    if (todayDate >= startDate && todayDate <= endDate) {
      const p = parseDateParts(todayDate);
      year = p.year;
      month = p.month;
    } else if (todayDate > endDate) {
      const p = parseDateParts(endDate);
      year = p.year;
      month = p.month;
    } else {
      const p = parseDateParts(startDate);
      year = p.year;
      month = p.month;
    }
  }

  const logMap = new Map<string, T>();
  for (const log of logs) {
    if (!log.work_date) continue;
    if (log.what_completed !== undefined && log.what_completed !== null) {
      if (log.what_completed.trim().length < 10) continue;
    }
    logMap.set(log.work_date, log);
  }

  const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const daysInCurrentMonth = getDaysInMonth(year, month);
  const firstDayOfWeek = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();

  const allCells: MonthGridCell<T>[] = [];

  // Helper to format YYYY-MM-DD
  const formatIso = (yNum: number, mNum: number, dNum: number) => {
    const mm = String(mNum).padStart(2, '0');
    const dd = String(dNum).padStart(2, '0');
    return `${yNum}-${mm}-${dd}`;
  };

  // Helper to build a single cell
  const createCell = (
    cellYear: number,
    cellMonth: number,
    dayNum: number,
    isCurMonth: boolean
  ): MonthGridCell<T> => {
    const dateStr = formatIso(cellYear, cellMonth, dayNum);
    const inWindow = dateStr >= startDate && dateStr <= endDate;
    const isToday = dateStr === todayDate;
    const matchingLog = inWindow ? logMap.get(dateStr) : undefined;
    const dayNumber = inWindow ? getDaysDifference(startDate, dateStr) + 1 : undefined;

    let status: MonthGridCellStatus;
    let accessibleLabel = '';

    if (!inWindow) {
      status = 'outside';
      accessibleLabel = `${formatDisplayDate(dateStr)}, Outside challenge window`;
    } else if (matchingLog) {
      status = 'logged';
      accessibleLabel = `${formatDisplayDate(dateStr)}, Day ${dayNumber}: Logged`;
    } else if (isToday) {
      status = 'today';
      accessibleLabel = `${formatDisplayDate(dateStr)}, Day ${dayNumber}: Today (Not logged yet)`;
    } else if (dateStr < todayDate) {
      status = 'missed';
      accessibleLabel = `${formatDisplayDate(dateStr)}, Day ${dayNumber}: Not logged`;
    } else {
      status = 'upcoming';
      accessibleLabel = `${formatDisplayDate(dateStr)}, Day ${dayNumber}: Upcoming`;
    }

    return {
      date: dateStr,
      dayOfMonth: dayNum,
      dayNumber,
      isCurrentMonth: isCurMonth,
      isInChallengeWindow: inWindow,
      isToday,
      status,
      log: matchingLog,
      accessibleLabel,
    };
  };

  // 1. Padding days before first day of month
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const daysInPrevMonth = getDaysInMonth(prevYear, prevMonth);

  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const prevDay = daysInPrevMonth - i;
    allCells.push(createCell(prevYear, prevMonth, prevDay, false));
  }

  // 2. Days of current month
  for (let d = 1; d <= daysInCurrentMonth; d++) {
    allCells.push(createCell(year, month, d, true));
  }

  // 3. Trailing days to round out to complete 7-day weeks
  const remainder = allCells.length % 7;
  if (remainder !== 0) {
    const trailingCount = 7 - remainder;
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;

    for (let d = 1; d <= trailingCount; d++) {
      allCells.push(createCell(nextYear, nextMonth, d, false));
    }
  }

  // Chunk into 7-cell weeks
  const weeks: MonthGridCell<T>[][] = [];
  for (let i = 0; i < allCells.length; i += 7) {
    weeks.push(allCells.slice(i, i + 7));
  }

  return {
    year,
    month,
    monthLabel: getMonthLabel(year, month),
    daysOfWeek,
    weeks,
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

// ============================================================================
// DatePicker pure helpers & types
// ============================================================================

export interface DatePickerDayCell {
  date: string; // YYYY-MM-DD
  dayOfMonth: number;
  year: number;
  month: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  isAvailable: boolean;
  isDisabled: boolean;
  accessibleLabel: string;
}

export interface DatePickerMonthView {
  year: number;
  month: number;
  monthLabel: string;
  daysOfWeek: string[];
  weeks: DatePickerDayCell[][];
}

/**
 * Formats 'YYYY-MM-DD' into an accessible string, e.g. 'November 4, 2026'.
 */
export function formatAccessibleDate(dateStr: string): string {
  try {
    const { year, month, day } = parseDateParts(dateStr);
    const d = new Date(Date.UTC(year, month - 1, day));
    return d.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return dateStr;
  }
}

/**
 * Checks whether a 'YYYY-MM-DD' date string falls within [minDate, maxDate] inclusive.
 */
export function isDateInRange(date: string, minDate?: string, maxDate?: string): boolean {
  if (minDate && date < minDate) return false;
  if (maxDate && date > maxDate) return false;
  return true;
}

/**
 * Determines whether month navigation can proceed in the given direction
 * without moving entirely outside [minDate, maxDate].
 */
export function canNavigateMonth(
  year: number,
  month: number,
  direction: 'prev' | 'next',
  minDate?: string,
  maxDate?: string
): boolean {
  if (direction === 'prev') {
    if (!minDate) return true;
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    const daysInPrev = getDaysInMonth(prevYear, prevMonth);
    const lastDay = `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(daysInPrev).padStart(2, '0')}`;
    return lastDay >= minDate;
  } else {
    if (!maxDate) return true;
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const firstDay = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;
    return firstDay <= maxDate;
  }
}

/**
 * Builds a 7-column month grid tailored for DatePickerField modal calendar.
 * - Computes complete 7-day rows with padding days for leading/trailing slots.
 * - Evaluates isAvailable, isSelected, isToday, isDisabled, and accessibleLabel for each cell.
 */
export function buildDatePickerMonthGrid(
  year: number,
  month: number,
  selectedDate?: string,
  minDate?: string,
  maxDate?: string,
  todayDate?: string
): DatePickerMonthView {
  const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const daysInCurrentMonth = getDaysInMonth(year, month);
  const firstDayOfWeek = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();

  const allCells: DatePickerDayCell[] = [];

  const formatIso = (y: number, m: number, d: number) => {
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  const createCell = (
    cYear: number,
    cMonth: number,
    cDay: number,
    isCurMonth: boolean
  ): DatePickerDayCell => {
    const dateStr = formatIso(cYear, cMonth, cDay);
    const inRange = isDateInRange(dateStr, minDate, maxDate);
    const isAvailable = isCurMonth && inRange;
    const isToday = dateStr === todayDate;
    const isSelected = dateStr === selectedDate;
    const isDisabled = !isAvailable;

    const readableDate = formatAccessibleDate(dateStr);
    let accessibleLabel: string;
    if (isSelected) {
      accessibleLabel = `${readableDate}, selected, ${isAvailable ? 'available' : 'unavailable'}`;
    } else {
      accessibleLabel = `${readableDate}, ${isAvailable ? 'available' : 'unavailable'}`;
    }

    return {
      date: dateStr,
      dayOfMonth: cDay,
      year: cYear,
      month: cMonth,
      isCurrentMonth: isCurMonth,
      isToday,
      isSelected,
      isAvailable,
      isDisabled,
      accessibleLabel,
    };
  };

  // 1. Padding days before first day of month
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const daysInPrevMonth = getDaysInMonth(prevYear, prevMonth);

  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const prevDay = daysInPrevMonth - i;
    allCells.push(createCell(prevYear, prevMonth, prevDay, false));
  }

  // 2. Days of current month
  for (let d = 1; d <= daysInCurrentMonth; d++) {
    allCells.push(createCell(year, month, d, true));
  }

  // 3. Trailing days to complete 7-day rows
  const remainder = allCells.length % 7;
  if (remainder !== 0) {
    const trailingCount = 7 - remainder;
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;

    for (let d = 1; d <= trailingCount; d++) {
      allCells.push(createCell(nextYear, nextMonth, d, false));
    }
  }

  // Chunk into 7-cell weeks
  const weeks: DatePickerDayCell[][] = [];
  for (let i = 0; i < allCells.length; i += 7) {
    weeks.push(allCells.slice(i, i + 7));
  }

  return {
    year,
    month,
    monthLabel: getMonthLabel(year, month),
    daysOfWeek,
    weeks,
  };
}
