import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStreaks,
  buildChallengeCalendarGrid,
  buildChallengeMonthGrid,
  getChallengeMonths,
  calculateDaysLogged,
  getProjectTodayDate,
  buildDatePickerMonthGrid,
  isDateInRange,
  canNavigateMonth,
  formatAccessibleDate,
} from '../date-utils.ts';

describe('Date Utils - Streak Calculation', () => {
  const startDate = '2026-10-01';
  const durationDays = 15;

  it('calculates active streak when today is logged', () => {
    const today = '2026-10-04';
    const logs = [
      { work_date: '2026-10-01', what_completed: 'Set up repository and structure' },
      { work_date: '2026-10-02', what_completed: 'Configured database schema and RLS' },
      { work_date: '2026-10-03', what_completed: 'Built auth context and token exchange' },
      { work_date: '2026-10-04', what_completed: 'Implemented date helpers and streaks' },
    ];

    const result = calculateStreaks(logs, startDate, durationDays, today);
    assert.strictEqual(result.currentStreak, 4, 'Current streak should be 4 when today is logged');
    assert.strictEqual(result.bestStreak, 4, 'Best streak should be 4');
  });

  it('preserves active streak when yesterday is logged (grace period before logging today)', () => {
    const today = '2026-10-04';
    // User logged Oct 1, 2, 3. Oct 4 is today and NOT yet logged.
    const logs = [
      { work_date: '2026-10-01', what_completed: 'Set up repository and structure' },
      { work_date: '2026-10-02', what_completed: 'Configured database schema and RLS' },
      { work_date: '2026-10-03', what_completed: 'Built auth context and token exchange' },
    ];

    const result = calculateStreaks(logs, startDate, durationDays, today);
    assert.strictEqual(
      result.currentStreak,
      3,
      'Current streak should be 3 via yesterday grace period before today is logged'
    );
    assert.strictEqual(result.bestStreak, 3);
  });

  it('resets current streak to 0 when a day is missed, while preserving bestStreak', () => {
    const today = '2026-10-06';
    // User logged Oct 1, 2, 3, missed Oct 4 and 5, has not logged Oct 6 yet.
    const logs = [
      { work_date: '2026-10-01', what_completed: 'Set up repository and structure' },
      { work_date: '2026-10-02', what_completed: 'Configured database schema and RLS' },
      { work_date: '2026-10-03', what_completed: 'Built auth context and token exchange' },
    ];

    const result = calculateStreaks(logs, startDate, durationDays, today);
    assert.strictEqual(result.currentStreak, 0, 'Current streak must reset to 0 after missed days');
    assert.strictEqual(result.bestStreak, 3, 'Best streak must remain 3');
  });

  it('correctly tracks new current streak lower than past best streak', () => {
    const today = '2026-10-08';
    // User logged Oct 1, 2, 3, 4 (streak 4), missed Oct 5, then logged Oct 6, 7, 8 (streak 3)
    const logs = [
      { work_date: '2026-10-01', what_completed: 'Day 1 completed qualifying summary' },
      { work_date: '2026-10-02', what_completed: 'Day 2 completed qualifying summary' },
      { work_date: '2026-10-03', what_completed: 'Day 3 completed qualifying summary' },
      { work_date: '2026-10-04', what_completed: 'Day 4 completed qualifying summary' },
      { work_date: '2026-10-06', what_completed: 'Day 6 completed qualifying summary' },
      { work_date: '2026-10-07', what_completed: 'Day 7 completed qualifying summary' },
      { work_date: '2026-10-08', what_completed: 'Day 8 completed qualifying summary' },
    ];

    const result = calculateStreaks(logs, startDate, durationDays, today);
    assert.strictEqual(result.currentStreak, 3, 'Current streak should be 3');
    assert.strictEqual(result.bestStreak, 4, 'Best streak should be 4');
  });

  it('deduplicates multiple logs on the same date and ignores short non-qualifying logs (< 10 chars)', () => {
    const today = '2026-10-03';
    const logs = [
      { work_date: '2026-10-01', what_completed: 'Day 1 first qualifying summary' },
      { work_date: '2026-10-01', what_completed: 'Day 1 second log on same day' },
      { work_date: '2026-10-02', what_completed: 'Short' }, // Only 5 chars -> rejected!
      { work_date: '2026-10-03', what_completed: 'Day 3 valid qualifying summary' },
    ];

    const result = calculateStreaks(logs, startDate, durationDays, today);
    // Since Oct 2 log is < 10 chars, it is non-qualifying, so streak breaks at Oct 2!
    assert.strictEqual(result.currentStreak, 1, 'Current streak should be 1 (only Oct 3)');
    assert.strictEqual(result.bestStreak, 1, 'Best streak should be 1');
  });

  it('excludes logs outside the challenge window [startDate, startDate + durationDays - 1]', () => {
    const today = '2026-10-02';
    const logs = [
      { work_date: '2026-09-30', what_completed: 'Log before project started window' },
      { work_date: '2026-10-01', what_completed: 'Valid day 1 qualifying summary' },
      { work_date: '2026-10-02', what_completed: 'Valid day 2 qualifying summary' },
      { work_date: '2026-10-25', what_completed: 'Log way after 15-day challenge window' },
    ];

    const result = calculateStreaks(logs, startDate, durationDays, today);
    assert.strictEqual(result.currentStreak, 2);
    assert.strictEqual(result.bestStreak, 2);
  });

  it('handles month boundaries correctly (e.g. October 31 to November 1)', () => {
    const octStart = '2026-10-28';
    const octDuration = 15;
    const today = '2026-11-02';

    const logs = [
      { work_date: '2026-10-28', what_completed: 'Day 1 valid qualifying log entry' },
      { work_date: '2026-10-29', what_completed: 'Day 2 valid qualifying log entry' },
      { work_date: '2026-10-30', what_completed: 'Day 3 valid qualifying log entry' },
      { work_date: '2026-10-31', what_completed: 'Day 4 valid qualifying log entry' },
      { work_date: '2026-11-01', what_completed: 'Day 5 valid qualifying log entry' },
      { work_date: '2026-11-02', what_completed: 'Day 6 valid qualifying log entry' },
    ];

    const result = calculateStreaks(logs, octStart, octDuration, today);
    assert.strictEqual(result.currentStreak, 6, 'Should cleanly cross month boundary');
    assert.strictEqual(result.bestStreak, 6);
  });

  it('handles year boundaries correctly (e.g. December 30 to January 2)', () => {
    const decStart = '2026-12-28';
    const decDuration = 15;
    const today = '2027-01-02';

    const logs = [
      { work_date: '2026-12-30', what_completed: 'Day 3 valid qualifying log entry' },
      { work_date: '2026-12-31', what_completed: 'Day 4 valid qualifying log entry' },
      { work_date: '2027-01-01', what_completed: 'Day 5 valid qualifying log entry' },
      { work_date: '2027-01-02', what_completed: 'Day 6 valid qualifying log entry' },
    ];

    const result = calculateStreaks(logs, decStart, decDuration, today);
    assert.strictEqual(result.currentStreak, 4, 'Should cleanly cross year boundary');
    assert.strictEqual(result.bestStreak, 4);
  });

  it('returns currentStreak 0 if empty logs array is provided', () => {
    const result = calculateStreaks([], startDate, durationDays, '2026-10-05');
    assert.strictEqual(result.currentStreak, 0);
    assert.strictEqual(result.bestStreak, 0);
  });
});

describe('Date Utils - Calendar Grid Construction', () => {
  it('builds a 15-day challenge calendar grid with accurate cell statuses', () => {
    const startDate = '2026-10-01';
    const durationDays = 15;
    const todayDate = '2026-10-04';

    // Day 1: logged
    // Day 2: missed
    // Day 3: logged
    // Day 4 (today): today_pending (not yet logged)
    // Day 5..15: upcoming
    const logs = [
      {
        id: 'log-1',
        work_date: '2026-10-01',
        what_completed: 'Completed Day 1 initial setup and scaffolding',
        blockers: null,
        next_step: 'Build API layer',
        minutes_spent: 60,
      },
      {
        id: 'log-3',
        work_date: '2026-10-03',
        what_completed: 'Finished Day 3 data model integration',
        blockers: 'Minor CORS issue',
        next_step: 'Add unit tests',
        minutes_spent: 90,
      },
    ];

    const grid = buildChallengeCalendarGrid(logs, startDate, durationDays, todayDate);

    assert.strictEqual(grid.length, 15, '15-day challenge should yield 15 cells');

    // Day 1
    assert.strictEqual(grid[0].dayNumber, 1);
    assert.strictEqual(grid[0].date, '2026-10-01');
    assert.strictEqual(grid[0].status, 'logged');
    assert.strictEqual(grid[0].log?.id, 'log-1');

    // Day 2 (past, not logged)
    assert.strictEqual(grid[1].dayNumber, 2);
    assert.strictEqual(grid[1].date, '2026-10-02');
    assert.strictEqual(grid[1].status, 'missed');
    assert.strictEqual(grid[1].log, undefined);

    // Day 3 (past, logged)
    assert.strictEqual(grid[2].dayNumber, 3);
    assert.strictEqual(grid[2].date, '2026-10-03');
    assert.strictEqual(grid[2].status, 'logged');
    assert.strictEqual(grid[2].log?.id, 'log-3');

    // Day 4 (today, not logged)
    assert.strictEqual(grid[3].dayNumber, 4);
    assert.strictEqual(grid[3].date, '2026-10-04');
    assert.strictEqual(grid[3].status, 'today_pending');

    // Day 5 (future)
    assert.strictEqual(grid[4].dayNumber, 5);
    assert.strictEqual(grid[4].date, '2026-10-05');
    assert.strictEqual(grid[4].status, 'upcoming');

    // Day 15 (last day)
    assert.strictEqual(grid[14].dayNumber, 15);
    assert.strictEqual(grid[14].date, '2026-10-15');
    assert.strictEqual(grid[14].status, 'upcoming');
  });

  it('marks today as "logged" when today has a qualifying daily log', () => {
    const startDate = '2026-10-01';
    const durationDays = 15;
    const todayDate = '2026-10-04';

    const logs = [
      {
        id: 'log-4',
        work_date: '2026-10-04',
        what_completed: 'Completed Day 4 documentation and tests',
        minutes_spent: 45,
      },
    ];

    const grid = buildChallengeCalendarGrid(logs, startDate, durationDays, todayDate);
    assert.strictEqual(grid[3].dayNumber, 4);
    assert.strictEqual(grid[3].status, 'logged');
    assert.strictEqual(grid[3].log?.id, 'log-4');
  });

  it('builds a 30-day challenge calendar grid correctly', () => {
    const startDate = '2026-10-01';
    const durationDays = 30;
    const todayDate = '2026-10-10';

    const logs = [
      { work_date: '2026-10-01', what_completed: 'Qualifying log Day 1' },
      { work_date: '2026-10-02', what_completed: 'Qualifying log Day 2' },
    ];

    const grid = buildChallengeCalendarGrid(logs, startDate, durationDays, todayDate);
    assert.strictEqual(grid.length, 30, '30-day challenge should yield 30 cells');
    assert.strictEqual(grid[0].status, 'logged');
    assert.strictEqual(grid[1].status, 'logged');
    assert.strictEqual(grid[2].status, 'missed'); // Oct 3
    assert.strictEqual(grid[9].dayNumber, 10);
    assert.strictEqual(grid[9].status, 'today_pending'); // Oct 10
    assert.strictEqual(grid[10].status, 'upcoming'); // Oct 11
    assert.strictEqual(grid[29].dayNumber, 30);
    assert.strictEqual(grid[29].date, '2026-10-30');
    assert.strictEqual(grid[29].status, 'upcoming');
  });
});

describe('Date Utils - Month Grid Calendar Construction', () => {
  it('builds a 7-column month grid with states: logged, missed, today, upcoming, outside', () => {
    // Challenge runs Oct 10 to Oct 24 (15 days)
    const startDate = '2026-10-10';
    const durationDays = 15;
    const todayDate = '2026-10-14';

    const logs = [
      { work_date: '2026-10-10', what_completed: 'Qualifying log Day 1 description' },
      { work_date: '2026-10-11', what_completed: 'Qualifying log Day 2 description' },
      // Oct 12 missed
      { work_date: '2026-10-13', what_completed: 'Qualifying log Day 4 description' },
      // Oct 14 is today (not logged yet)
      // Oct 15..24 upcoming
    ];

    const monthView = buildChallengeMonthGrid(logs, startDate, durationDays, todayDate, 2026, 10);

    assert.strictEqual(monthView.year, 2026);
    assert.strictEqual(monthView.month, 10);
    assert.strictEqual(monthView.monthLabel, 'October 2026');
    assert.strictEqual(monthView.daysOfWeek.length, 7);

    // Flatten cells
    const allCells = monthView.weeks.flat();
    assert.strictEqual(allCells.length % 7, 0, 'Grid must have complete 7-day rows');

    // Oct 1..9 are in October but outside the challenge window [Oct 10, Oct 24]
    const oct5 = allCells.find((c) => c.date === '2026-10-05');
    assert.ok(oct5);
    assert.strictEqual(oct5.status, 'outside');
    assert.strictEqual(oct5.isInChallengeWindow, false);

    // Padding day from Sep (e.g. Sep 30)
    const sep30 = allCells.find((c) => c.date === '2026-09-30');
    assert.ok(sep30);
    assert.strictEqual(sep30.status, 'outside');
    assert.strictEqual(sep30.isCurrentMonth, false);

    // Oct 10 (Day 1): logged
    const oct10 = allCells.find((c) => c.date === '2026-10-10');
    assert.ok(oct10);
    assert.strictEqual(oct10.status, 'logged');
    assert.strictEqual(oct10.dayNumber, 1);
    assert.ok(oct10.log);

    // Oct 12 (Day 3): missed (neutral)
    const oct12 = allCells.find((c) => c.date === '2026-10-12');
    assert.ok(oct12);
    assert.strictEqual(oct12.status, 'missed');
    assert.strictEqual(oct12.dayNumber, 3);
    assert.strictEqual(oct12.log, undefined);

    // Oct 14 (Day 5, today): today
    const oct14 = allCells.find((c) => c.date === '2026-10-14');
    assert.ok(oct14);
    assert.strictEqual(oct14.status, 'today');
    assert.strictEqual(oct14.isToday, true);

    // Oct 15 (Day 6): upcoming
    const oct15 = allCells.find((c) => c.date === '2026-10-15');
    assert.ok(oct15);
    assert.strictEqual(oct15.status, 'upcoming');
    assert.strictEqual(oct15.dayNumber, 6);

    // Oct 25: in October but outside the 15-day window
    const oct25 = allCells.find((c) => c.date === '2026-10-25');
    assert.ok(oct25);
    assert.strictEqual(oct25.status, 'outside');
  });

  it('correctly reports distinct challenge months across month boundaries', () => {
    // 30-day challenge starting Oct 20 ends Nov 18
    const months = getChallengeMonths('2026-10-20', 30);
    assert.strictEqual(months.length, 2);
    assert.strictEqual(months[0].label, 'October 2026');
    assert.strictEqual(months[1].label, 'November 2026');

    // 15-day challenge within single month
    const singleMonth = getChallengeMonths('2026-10-01', 15);
    assert.strictEqual(singleMonth.length, 1);
    assert.strictEqual(singleMonth[0].label, 'October 2026');
  });
});

describe('Date Utils - Timezones and Daylight Saving Time (DST)', () => {
  it('correctly handles New York DST fall-back transition (Nov 1, 2026)', () => {
    // In America/New_York on Nov 1, 2026 at 02:00 EDT clocks fall back to 01:00 EST
    // 05:59:00 UTC is 01:59 EDT -> 2026-11-01
    const t1 = new Date('2026-11-01T05:59:00.000Z');
    assert.strictEqual(getProjectTodayDate('America/New_York', t1), '2026-11-01');

    // 06:00:00 UTC is 01:00 EST -> 2026-11-01
    const t2 = new Date('2026-11-01T06:00:00.000Z');
    assert.strictEqual(getProjectTodayDate('America/New_York', t2), '2026-11-01');
  });

  it('correctly handles New York DST spring-forward transition (Mar 8, 2026)', () => {
    // In America/New_York on Mar 8, 2026 at 02:00 EST clocks jump to 03:00 EDT
    // 06:59:00 UTC is 01:59 EST -> 2026-03-08
    const t1 = new Date('2026-03-08T06:59:00.000Z');
    assert.strictEqual(getProjectTodayDate('America/New_York', t1), '2026-03-08');

    // 07:00:00 UTC is 03:00 EDT -> 2026-03-08
    const t2 = new Date('2026-03-08T07:00:00.000Z');
    assert.strictEqual(getProjectTodayDate('America/New_York', t2), '2026-03-08');
  });

  it('evaluates project-local work dates consistently in Tokyo, New York, and Honolulu', () => {
    // At instant 2026-10-24T14:30:00Z:
    // Tokyo (UTC+9) is 23:30 on Oct 24
    // New York (EDT, UTC-4) is 10:30 on Oct 24
    // Honolulu (HST, UTC-10) is 04:30 on Oct 24
    const instant = new Date('2026-10-24T14:30:00.000Z');
    const tokyoToday = getProjectTodayDate('Asia/Tokyo', instant);
    const nyToday = getProjectTodayDate('America/New_York', instant);
    const honoluluToday = getProjectTodayDate('Pacific/Honolulu', instant);

    assert.strictEqual(tokyoToday, '2026-10-24');
    assert.strictEqual(nyToday, '2026-10-24');
    assert.strictEqual(honoluluToday, '2026-10-24');

    // 1 hour later (15:30 UTC):
    // Tokyo becomes 00:30 on Oct 25 (next day!)
    // New York is 11:30 on Oct 24
    // Honolulu is 05:30 on Oct 24
    const laterInstant = new Date('2026-10-24T15:30:00.000Z');
    assert.strictEqual(getProjectTodayDate('Asia/Tokyo', laterInstant), '2026-10-25');
    assert.strictEqual(getProjectTodayDate('America/New_York', laterInstant), '2026-10-24');
    assert.strictEqual(getProjectTodayDate('Pacific/Honolulu', laterInstant), '2026-10-24');
  });

  it('ensures missing a day never reduces total days logged', () => {
    const logs = [
      { work_date: '2026-10-01', what_completed: 'Day 1 qualifying description' },
      { work_date: '2026-10-02', what_completed: 'Day 2 qualifying description' },
      // Oct 3 missed
      { work_date: '2026-10-04', what_completed: 'Day 4 qualifying description' },
    ];

    const totalDays = calculateDaysLogged(logs, '2026-10-01', 15);
    assert.strictEqual(totalDays, 3, 'Total days logged must remain 3 despite missed Oct 3');

    // Missing day resets current streak to 0 (if neither today nor yesterday logged), but bestStreak remains 2
    const streaks = calculateStreaks(logs, '2026-10-01', 15, '2026-10-06');
    assert.strictEqual(streaks.currentStreak, 0);
    assert.strictEqual(streaks.bestStreak, 2);
  });
});

describe('Date Utils - DatePicker Month Grid & Range Logic', () => {
  it('constructs a 7-column month grid with correct dimensions and padding', () => {
    // November 2026: Nov 1 is Sunday (index 0). 30 days total.
    // 30 days starting on Sunday fills 4 full weeks + 2 days = 5 weeks (35 cells).
    const view = buildDatePickerMonthGrid(2026, 11, '2026-11-04', '2026-11-01', '2026-11-30');
    assert.strictEqual(view.year, 2026);
    assert.strictEqual(view.month, 11);
    assert.strictEqual(view.monthLabel, 'November 2026');
    assert.strictEqual(view.daysOfWeek.length, 7);
    assert.ok(view.weeks.length >= 4 && view.weeks.length <= 6);

    for (const week of view.weeks) {
      assert.strictEqual(week.length, 7, 'Every week row must have exactly 7 cells');
    }

    // Flatten cells
    const allCells = view.weeks.flat();
    const currentMonthCells = allCells.filter((c) => c.isCurrentMonth);
    assert.strictEqual(currentMonthCells.length, 30, 'November must have exactly 30 current month cells');

    // Nov 4 should be marked selected
    const nov4 = currentMonthCells.find((c) => c.date === '2026-11-04');
    assert.ok(nov4);
    assert.strictEqual(nov4.isSelected, true);
    assert.strictEqual(nov4.isAvailable, true);
    assert.strictEqual(nov4.isDisabled, false);
    assert.strictEqual(nov4.accessibleLabel, 'November 4, 2026, selected, available');
  });

  it('greys out and disables days outside minDate and maxDate', () => {
    // Challenge window: 2026-10-10 to 2026-10-24
    const minDate = '2026-10-10';
    const maxDate = '2026-10-24';
    const view = buildDatePickerMonthGrid(2026, 10, '2026-10-15', minDate, maxDate);

    const octDays = view.weeks.flat().filter((c) => c.isCurrentMonth);

    // Day 1 to 9 must be disabled (< minDate)
    for (let d = 1; d <= 9; d++) {
      const cell = octDays.find((c) => c.dayOfMonth === d);
      assert.ok(cell, `Cell for day ${d} must exist`);
      assert.strictEqual(cell.isAvailable, false, `Day ${d} must be unavailable`);
      assert.strictEqual(cell.isDisabled, true, `Day ${d} must be disabled`);
      assert.ok(
        cell.accessibleLabel.endsWith('unavailable'),
        `Accessible label for day ${d} must indicate unavailable: ${cell.accessibleLabel}`
      );
    }

    // Day 10 to 24 must be available
    for (let d = 10; d <= 24; d++) {
      const cell = octDays.find((c) => c.dayOfMonth === d);
      assert.ok(cell, `Cell for day ${d} must exist`);
      assert.strictEqual(cell.isAvailable, true, `Day ${d} must be available`);
      assert.strictEqual(cell.isDisabled, false, `Day ${d} must not be disabled`);
      assert.ok(
        cell.accessibleLabel.endsWith('available'),
        `Accessible label for day ${d} must indicate available`
      );
    }

    // Day 25 to 31 must be disabled (> maxDate)
    for (let d = 25; d <= 31; d++) {
      const cell = octDays.find((c) => c.dayOfMonth === d);
      assert.ok(cell, `Cell for day ${d} must exist`);
      assert.strictEqual(cell.isAvailable, false, `Day ${d} must be unavailable`);
      assert.strictEqual(cell.isDisabled, true, `Day ${d} must be disabled`);
      assert.ok(
        cell.accessibleLabel.endsWith('unavailable'),
        `Accessible label for day ${d} must indicate unavailable`
      );
    }
  });

  it('correctly handles leap year February (29 days) and non-leap February (28 days)', () => {
    const leapView = buildDatePickerMonthGrid(2024, 2);
    const leapCurrentDays = leapView.weeks.flat().filter((c) => c.isCurrentMonth);
    assert.strictEqual(leapCurrentDays.length, 29, 'Feb 2024 (leap year) must have 29 days');

    const nonLeapView = buildDatePickerMonthGrid(2025, 2);
    const nonLeapCurrentDays = nonLeapView.weeks.flat().filter((c) => c.isCurrentMonth);
    assert.strictEqual(nonLeapCurrentDays.length, 28, 'Feb 2025 (non-leap year) must have 28 days');
  });

  it('evaluates isDateInRange pure helper correctly', () => {
    assert.strictEqual(isDateInRange('2026-10-15', '2026-10-10', '2026-10-20'), true);
    assert.strictEqual(isDateInRange('2026-10-10', '2026-10-10', '2026-10-20'), true);
    assert.strictEqual(isDateInRange('2026-10-20', '2026-10-10', '2026-10-20'), true);
    assert.strictEqual(isDateInRange('2026-10-09', '2026-10-10', '2026-10-20'), false);
    assert.strictEqual(isDateInRange('2026-10-21', '2026-10-10', '2026-10-20'), false);
    assert.strictEqual(isDateInRange('2026-10-15', '2026-10-10', undefined), true);
    assert.strictEqual(isDateInRange('2026-10-09', '2026-10-10', undefined), false);
    assert.strictEqual(isDateInRange('2026-10-15', undefined, '2026-10-20'), true);
    assert.strictEqual(isDateInRange('2026-10-25', undefined, '2026-10-20'), false);
  });

  it('determines month navigation boundaries via canNavigateMonth', () => {
    // If minDate is 2026-10-15, navigating back from October (to Sept) should be blocked because Sept 30 < 2026-10-15
    assert.strictEqual(canNavigateMonth(2026, 10, 'prev', '2026-10-15'), false);
    // If minDate is 2026-09-15, navigating back to Sept is allowed because Sept 30 >= 2026-09-15
    assert.strictEqual(canNavigateMonth(2026, 10, 'prev', '2026-09-15'), true);

    // If maxDate is 2026-10-25, navigating forward from October (to Nov) should be blocked because Nov 1 > 2026-10-25
    assert.strictEqual(canNavigateMonth(2026, 10, 'next', undefined, '2026-10-25'), false);
    // If maxDate is 2026-11-15, navigating forward to Nov is allowed because Nov 1 <= 2026-11-15
    assert.strictEqual(canNavigateMonth(2026, 10, 'next', undefined, '2026-11-15'), true);
  });

  it('formats accessible date labels correctly', () => {
    assert.strictEqual(formatAccessibleDate('2026-11-04'), 'November 4, 2026');
    assert.strictEqual(formatAccessibleDate('2026-01-01'), 'January 1, 2026');
  });

  it('marks isToday accurately based on provided todayDate', () => {
    const today = '2026-10-25';
    const view = buildDatePickerMonthGrid(2026, 10, undefined, undefined, undefined, today);
    const oct25 = view.weeks.flat().find((c) => c.date === '2026-10-25');
    assert.ok(oct25);
    assert.strictEqual(oct25.isToday, true);

    const oct24 = view.weeks.flat().find((c) => c.date === '2026-10-24');
    assert.ok(oct24);
    assert.strictEqual(oct24.isToday, false);
  });
});

