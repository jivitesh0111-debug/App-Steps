import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './__tests__/date-utils.test.ts';
import {
  getProjectTodayDate,
  parseDateParts,
  addDays,
  calculateProjectEndDate,
  getDaysDifference,
  isDateInChallengeWindow,
  getChallengeDayInfo,
  calculateDaysLogged,
  formatChallengeProgress,
  calculateProgressPercentage,
  formatDisplayDate,
} from './date-utils.ts';

describe('Date Utils - Midnight Transitions Across Timezones', () => {
  it('correctly transitions across midnight in Tokyo (Asia/Tokyo, UTC+9)', () => {
    // 14:59:59 UTC on 2026-10-19 is 23:59:59 in Tokyo -> 2026-10-19
    const beforeMidnightUtc = new Date('2026-10-19T14:59:59.000Z');
    assert.strictEqual(
      getProjectTodayDate('Asia/Tokyo', beforeMidnightUtc),
      '2026-10-19',
      'Should be Oct 19 before midnight in Tokyo'
    );

    // 15:00:00 UTC on 2026-10-19 is 00:00:00 in Tokyo -> 2026-10-20
    const atMidnightUtc = new Date('2026-10-19T15:00:00.000Z');
    assert.strictEqual(
      getProjectTodayDate('Asia/Tokyo', atMidnightUtc),
      '2026-10-20',
      'Should be Oct 20 at midnight in Tokyo'
    );
  });

  it('correctly transitions across midnight in New York (America/New_York, UTC-4 in daylight savings)', () => {
    // In October (EDT, UTC-4), 03:59:59 UTC on 2026-10-20 is 23:59:59 on Oct 19 in New York
    const beforeMidnightNy = new Date('2026-10-20T03:59:59.000Z');
    assert.strictEqual(
      getProjectTodayDate('America/New_York', beforeMidnightNy),
      '2026-10-19',
      'Should be Oct 19 before midnight in New York'
    );

    // 04:00:00 UTC on 2026-10-20 is 00:00:00 on Oct 20 in New York
    const atMidnightNy = new Date('2026-10-20T04:00:00.000Z');
    assert.strictEqual(
      getProjectTodayDate('America/New_York', atMidnightNy),
      '2026-10-20',
      'Should be Oct 20 at midnight in New York'
    );
  });

  it('correctly reports differing calendar dates at the same instant for different timezones', () => {
    // At 2026-10-19T16:00:00Z:
    // Tokyo (UTC+9) is 01:00 on Oct 20
    // London (UTC+1 BST) is 17:00 on Oct 19
    // New York (UTC-4 EDT) is 12:00 on Oct 19
    // Honolulu (UTC-10) is 06:00 on Oct 19
    const instant = new Date('2026-10-19T16:00:00.000Z');
    assert.strictEqual(getProjectTodayDate('Asia/Tokyo', instant), '2026-10-20');
    assert.strictEqual(getProjectTodayDate('Europe/London', instant), '2026-10-19');
    assert.strictEqual(getProjectTodayDate('America/New_York', instant), '2026-10-19');
    assert.strictEqual(getProjectTodayDate('Pacific/Honolulu', instant), '2026-10-19');
  });

  it('safely falls back to UTC if timezone is invalid or unparseable', () => {
    const instant = new Date('2026-10-19T16:00:00.000Z');
    assert.strictEqual(getProjectTodayDate('Invalid/Timezone', instant), '2026-10-19');
  });
});

describe('Date Utils - Month and Year Boundaries', () => {
  it('correctly handles non-leap year February to March boundary (2025, 28 days in Feb)', () => {
    assert.strictEqual(addDays('2025-02-28', 1), '2025-03-01');
    assert.strictEqual(addDays('2025-03-01', -1), '2025-02-28');

    // 15-day challenge starting 2025-02-20:
    // Feb 20..28 = 9 days. Remaining 6 days in March: Mar 1..6
    // End date = start + 14 days = 2025-03-06
    assert.strictEqual(calculateProjectEndDate('2025-02-20', 15), '2025-03-06');
  });

  it('correctly handles leap year February 29 (2024, 29 days in Feb)', () => {
    assert.strictEqual(addDays('2024-02-28', 1), '2024-02-29');
    assert.strictEqual(addDays('2024-02-29', 1), '2024-03-01');

    // 15-day challenge starting 2024-02-20:
    // Feb 20..29 = 10 days. Remaining 5 days in March: Mar 1..5
    // End date = start + 14 days = 2024-03-05
    assert.strictEqual(calculateProjectEndDate('2024-02-20', 15), '2024-03-05');
  });

  it('correctly handles December to January year transition', () => {
    assert.strictEqual(addDays('2026-12-31', 1), '2027-01-01');

    // 15-day challenge starting 2026-12-25:
    // Dec 25..31 = 7 days. Remaining 8 days: Jan 1..8
    // End date = 2027-01-08
    assert.strictEqual(calculateProjectEndDate('2026-12-25', 15), '2027-01-08');

    // 30-day challenge starting 2026-12-15:
    // Dec 15..31 = 17 days. Remaining 13 days: Jan 1..13
    // End date = 2027-01-13
    assert.strictEqual(calculateProjectEndDate('2026-12-15', 30), '2027-01-13');
  });
});

describe('Date Utils - Challenge Window and Days Difference', () => {
  it('calculates 15-day and 30-day project end dates correctly', () => {
    // 15 days starting Oct 1 -> Oct 1 to Oct 15 inclusive (15 days)
    assert.strictEqual(calculateProjectEndDate('2026-10-01', 15), '2026-10-15');

    // 30 days starting Oct 1 -> Oct 1 to Oct 30 inclusive (30 days)
    assert.strictEqual(calculateProjectEndDate('2026-10-01', 30), '2026-10-30');

    // Verify parseDateParts and getDaysDifference
    assert.deepStrictEqual(parseDateParts('2026-10-01'), { year: 2026, month: 10, day: 1 });
    assert.strictEqual(getDaysDifference('2026-10-01', '2026-10-15'), 14);
  });

  it('checks if a date is inside the challenge window', () => {
    const start = '2026-10-01';
    const duration = 15; // window: 2026-10-01 to 2026-10-15

    assert.strictEqual(isDateInChallengeWindow('2026-09-30', start, duration), false);
    assert.strictEqual(isDateInChallengeWindow('2026-10-01', start, duration), true);
    assert.strictEqual(isDateInChallengeWindow('2026-10-10', start, duration), true);
    assert.strictEqual(isDateInChallengeWindow('2026-10-15', start, duration), true);
    assert.strictEqual(isDateInChallengeWindow('2026-10-16', start, duration), false);
  });

  it('evaluates challenge day info accurately across lifecycle phases', () => {
    const start = '2026-10-05';
    const duration = 15; // window: Oct 5 to Oct 19

    // 1. Upcoming
    const upcoming = getChallengeDayInfo(start, '2026-10-04', duration);
    assert.strictEqual(upcoming.isUpcoming, true);
    assert.strictEqual(upcoming.isActive, false);
    assert.strictEqual(upcoming.isCompleted, false);
    assert.strictEqual(upcoming.dayNumber, 0);

    // 2. First day (Active Day 1)
    const day1 = getChallengeDayInfo(start, '2026-10-05', duration);
    assert.strictEqual(day1.isActive, true);
    assert.strictEqual(day1.dayNumber, 1);

    // 3. Middle day (Active Day 10)
    const day10 = getChallengeDayInfo(start, '2026-10-14', duration);
    assert.strictEqual(day10.isActive, true);
    assert.strictEqual(day10.dayNumber, 10);

    // 4. Final day (Active Day 15)
    const day15 = getChallengeDayInfo(start, '2026-10-19', duration);
    assert.strictEqual(day15.isActive, true);
    assert.strictEqual(day15.dayNumber, 15);

    // 5. Post challenge window (Completed)
    const postChallenge = getChallengeDayInfo(start, '2026-10-20', duration);
    assert.strictEqual(postChallenge.isCompleted, true);
    assert.strictEqual(postChallenge.isActive, false);
    assert.strictEqual(postChallenge.dayNumber, 16);
  });
});

describe('Date Utils - Progress and Days Logged Calculation', () => {
  it('counts distinct qualifying days and respects >= 10 char minimum', () => {
    const start = '2026-10-01';
    const duration = 15;

    const sampleLogs = [
      { work_date: '2026-10-01', what_completed: 'Implemented auth gate and tests' },
      { work_date: '2026-10-01', what_completed: 'Duplicate entry on same day' },
      { work_date: '2026-10-02', what_completed: 'Short' }, // Only 5 chars, disqualified
      { work_date: '2026-10-03', what_completed: 'Fixed issue with button styling' },
      { work_date: '2026-10-20', what_completed: 'Work logged after challenge completed' }, // Outside window
    ];

    const count = calculateDaysLogged(sampleLogs, start, duration);
    assert.strictEqual(count, 2, 'Should only count Oct 1 and Oct 3');
  });

  it('formats progress and percentage correctly', () => {
    assert.strictEqual(formatChallengeProgress(5, 15), '5 of 15 days logged');
    assert.strictEqual(calculateProgressPercentage(5, 15), 33);
    assert.strictEqual(calculateProgressPercentage(15, 15), 100);
    assert.strictEqual(calculateProgressPercentage(20, 15), 100, 'Should cap at 100%');
  });

  it('formats display date correctly', () => {
    assert.strictEqual(formatDisplayDate('2026-10-19'), 'Oct 19, 2026');
  });
});
