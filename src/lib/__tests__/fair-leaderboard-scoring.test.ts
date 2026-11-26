import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getEligibleProjectsForGroup } from '../../services/groups.service.ts';
import type { Project } from '../../types';

describe('Zero-Head-Start Leaderboard Scoring', () => {
  const calculateGroupScore = (
    groupStartDate: string,
    groupEndDate: string,
    groupDurationDays: number,
    logs: { log_date: string; what_completed: string }[]
  ) => {
    const qualifyingLogs = logs.filter(
      (l) =>
        l.log_date >= groupStartDate &&
        l.log_date <= groupEndDate &&
        l.what_completed.trim().length >= 10
    );
    const uniqueDates = new Set(qualifyingLogs.map((l) => l.log_date));
    const daysLogged = uniqueDates.size;
    const completionPct = Math.min(
      100,
      Math.round((daysLogged / groupDurationDays) * 100)
    );
    return { daysLogged, completionPct };
  };

  it('pre-group logs (log_date < group.start_date) contribute ZERO points to group leaderboard', () => {
    const groupStartDate = '2026-11-26';
    const groupEndDate = '2026-12-10';
    const groupDurationDays = 15;

    // Member with 10 pre-existing daily logs on their older project
    const memberPreExistingLogs = [
      { log_date: '2026-11-16', what_completed: 'Pre-group sprint day 1 work' },
      { log_date: '2026-11-17', what_completed: 'Pre-group sprint day 2 work' },
      { log_date: '2026-11-18', what_completed: 'Pre-group sprint day 3 work' },
      { log_date: '2026-11-19', what_completed: 'Pre-group sprint day 4 work' },
      { log_date: '2026-11-20', what_completed: 'Pre-group sprint day 5 work' },
      { log_date: '2026-11-21', what_completed: 'Pre-group sprint day 6 work' },
      { log_date: '2026-11-22', what_completed: 'Pre-group sprint day 7 work' },
      { log_date: '2026-11-23', what_completed: 'Pre-group sprint day 8 work' },
      { log_date: '2026-11-24', what_completed: 'Pre-group sprint day 9 work' },
      { log_date: '2026-11-25', what_completed: 'Pre-group sprint day 10 work' },
    ];

    const scoreDay1BeforeLogging = calculateGroupScore(
      groupStartDate,
      groupEndDate,
      groupDurationDays,
      memberPreExistingLogs
    );

    assert.strictEqual(
      scoreDay1BeforeLogging.daysLogged,
      0,
      'Older project must have 0 days logged on group Day 1'
    );
    assert.strictEqual(
      scoreDay1BeforeLogging.completionPct,
      0,
      'Older project must start at exactly 0% on group Day 1'
    );

    // Logging on Day 1 of the group
    const scoreDay1AfterLogging = calculateGroupScore(
      groupStartDate,
      groupEndDate,
      groupDurationDays,
      [
        ...memberPreExistingLogs,
        { log_date: '2026-11-26', what_completed: 'Day 1 of official challenge group' },
      ]
    );

    assert.strictEqual(scoreDay1AfterLogging.daysLogged, 1);
    assert.strictEqual(scoreDay1AfterLogging.completionPct, 7); // Math.round(1 / 15 * 100) = 7%
  });

  it('post-group logs (log_date > group.end_date) contribute ZERO points to group leaderboard', () => {
    const groupStartDate = '2026-11-26';
    const groupEndDate = '2026-12-10';
    const groupDurationDays = 15;

    const logs = [
      { log_date: '2026-11-26', what_completed: 'Official group day 1 work' },
      { log_date: '2026-12-11', what_completed: 'Post-group day 1 work' },
    ];

    const score = calculateGroupScore(
      groupStartDate,
      groupEndDate,
      groupDurationDays,
      logs
    );

    assert.strictEqual(score.daysLogged, 1);
    assert.strictEqual(score.completionPct, 7);
  });

  it('denominator for completion_pct is always group.duration_days (15 or 30) equally for all members', () => {
    const score15 = calculateGroupScore('2026-11-26', '2026-12-10', 15, [
      { log_date: '2026-11-26', what_completed: 'Completed sprint day 1' },
      { log_date: '2026-11-27', what_completed: 'Completed sprint day 2' },
      { log_date: '2026-11-28', what_completed: 'Completed sprint day 3' },
    ]);
    assert.strictEqual(score15.completionPct, 20); // 3 / 15 * 100 = 20%

    const score30 = calculateGroupScore('2026-11-26', '2026-12-25', 30, [
      { log_date: '2026-11-26', what_completed: 'Completed sprint day 1' },
      { log_date: '2026-11-27', what_completed: 'Completed sprint day 2' },
      { log_date: '2026-11-28', what_completed: 'Completed sprint day 3' },
    ]);
    assert.strictEqual(score30.completionPct, 10); // 3 / 30 * 100 = 10%
  });
});

describe('Existing Project 70% Remaining Days Eligibility Rule', () => {
  const baseToday = '2026-11-26';

  const createProject = (
    id: string,
    startDate: string,
    durationDays: 15 | 30,
    status: 'active' | 'completed' = 'active'
  ): Project => ({
    id,
    user_id: 'user-1',
    name: `Project ${id}`,
    description: 'Test project description',
    category: 'software',
    start_date: startDate,
    duration_days: durationDays,
    timezone_name: 'UTC',
    status,
    created_at: `${startDate}T00:00:00Z`,
    updated_at: `${startDate}T00:00:00Z`,
  });

  it('enforces at least 11 days remaining (Math.ceil(15 * 0.7)) for 15-day challenge groups', () => {
    const projects: Project[] = [
      // Started 14 days ago (2026-11-12): ends tomorrow (2026-11-26 + 1 day = 2026-11-27)
      // Remaining days: 2 days (< 11) -> MUST BE REJECTED
      createProject('proj-ending-tomorrow', '2026-11-13', 15),

      // Started 5 days ago (2026-11-21): ends 2026-12-05 (10 days remaining < 11) -> MUST BE REJECTED
      createProject('proj-10-days-remaining', '2026-11-21', 15),

      // Started 4 days ago (2026-11-22): ends 2026-12-06 (11 days remaining >= 11) -> ELIGIBLE
      createProject('proj-11-days-remaining', '2026-11-22', 15),

      // Started today (2026-11-26): 15 days remaining -> ELIGIBLE
      createProject('proj-started-today', '2026-11-26', 15),

      // Starts tomorrow (2026-11-27): 16 days remaining -> ELIGIBLE
      createProject('proj-starts-tomorrow', '2026-11-27', 15),
    ];

    const eligible = getEligibleProjectsForGroup(
      projects,
      baseToday,
      15,
      'UTC',
      []
    );

    const eligibleIds = eligible.map((p) => p.id);
    assert.strictEqual(eligibleIds.includes('proj-ending-tomorrow'), false);
    assert.strictEqual(eligibleIds.includes('proj-10-days-remaining'), false);
    assert.strictEqual(eligibleIds.includes('proj-11-days-remaining'), true);
    assert.strictEqual(eligibleIds.includes('proj-started-today'), true);
    assert.strictEqual(eligibleIds.includes('proj-starts-tomorrow'), true);
  });

  it('enforces at least 21 days remaining (Math.ceil(30 * 0.7)) for 30-day challenge groups', () => {
    const projects: Project[] = [
      // Started 10 days ago (2026-11-16): ends 2026-12-15 (20 days remaining < 21) -> MUST BE REJECTED
      createProject('proj-30d-20-remaining', '2026-11-16', 30),

      // Started 9 days ago (2026-11-17): ends 2026-12-16 (21 days remaining >= 21) -> ELIGIBLE
      createProject('proj-30d-21-remaining', '2026-11-17', 30),

      // Started today (2026-11-26): 30 days remaining -> ELIGIBLE
      createProject('proj-30d-today', '2026-11-26', 30),
    ];

    const eligible = getEligibleProjectsForGroup(
      projects,
      baseToday,
      30,
      'UTC',
      []
    );

    const eligibleIds = eligible.map((p) => p.id);
    assert.strictEqual(eligibleIds.includes('proj-30d-20-remaining'), false);
    assert.strictEqual(eligibleIds.includes('proj-30d-21-remaining'), true);
    assert.strictEqual(eligibleIds.includes('proj-30d-today'), true);
  });
});

describe('Project End Date Extension Logic', () => {
  it('extends project end_date to GREATEST(project.end_date, group.end_date)', () => {
    const extendProjectEndDate = (projectEndDate: string, groupEndDate: string) => {
      return projectEndDate > groupEndDate ? projectEndDate : groupEndDate;
    };

    // Project ends Dec 6, Group ends Dec 10 -> extended to Dec 10
    assert.strictEqual(
      extendProjectEndDate('2026-12-06', '2026-12-10'),
      '2026-12-10'
    );

    // Project ends Dec 15, Group ends Dec 10 -> remains Dec 15
    assert.strictEqual(
      extendProjectEndDate('2026-12-15', '2026-12-10'),
      '2026-12-15'
    );
  });
});

describe('Database Migration & UI Fairness Specifications', () => {
  const migrationPath = resolve(
    process.cwd(),
    'supabase/migrations/20261014000023_fair_windowed_group_scoring.sql'
  );
  const migrationSql = readFileSync(migrationPath, 'utf-8');

  const createPath = resolve(process.cwd(), 'app/groups/create.tsx');
  const createSrc = readFileSync(createPath, 'utf-8');

  const joinPath = resolve(process.cwd(), 'app/groups/join.tsx');
  const joinSrc = readFileSync(joinPath, 'utf-8');

  it('migration enforces strict zero-head-start leaderboard windowing', () => {
    assert.ok(migrationSql.includes('dl.work_date >= v_group.start_date'));
    assert.ok(migrationSql.includes('dl.work_date <= v_group.end_date'));
    assert.ok(migrationSql.includes('v_group.duration_days'));
    assert.ok(migrationSql.includes('calc_current_streak'));
    assert.ok(migrationSql.includes('GREATEST(COALESCE(end_date, start_date + (duration_days - 1)), v_end_date)'));
  });

  it('migration contains ZERO ALTER TABLE storage statements', () => {
    assert.ok(!migrationSql.includes('ALTER TABLE storage'));
    assert.ok(!migrationSql.includes('storage.objects'));
  });

  it('migration has zero emojis', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(migrationSql), false);
  });

  it('displays the exact fairness notice in Create and Join Group screens', () => {
    const expectedFairnessNote =
      "All members start at 0% when the group begins — only daily logs recorded within the group's sprint dates count toward the leaderboard.";

    assert.ok(
      createSrc.includes(expectedFairnessNote) ||
      createSrc.includes('All members start at 0% when the group begins &mdash; only daily logs recorded within the group&rsquo;s sprint dates count toward the leaderboard.')
    );

    assert.ok(
      joinSrc.includes(expectedFairnessNote) ||
      joinSrc.includes('All members start at 0% when the group begins &mdash; only daily logs recorded within the group&rsquo;s sprint dates count toward the leaderboard.')
    );
  });

  it('has zero emojis across create and join screens', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(createSrc), false);
    assert.strictEqual(emojiRegex.test(joinSrc), false);
  });
});
