import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStreaks,
  buildChallengeCalendarGrid,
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
