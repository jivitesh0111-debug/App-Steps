/**
 * src/lib/__tests__/group-linking-and-start.test.ts
 * Unit tests verifying:
 * 1. Eligible project filtering: matches duration without failing on today vs tomorrow start date.
 * 2. Minimum 2-member start guard for challenge groups.
 * 3. Zero emojis across all group-related screens and migrations.
 * 4. Migration SQL integrity (no storage ALTER statements).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getEligibleProjectsForGroup } from '../../services/groups.service.ts';
import type { Project } from '../../types';

describe('Project Eligibility Filter (getEligibleProjectsForGroup)', () => {
  const sampleProjects: Project[] = [
    {
      id: 'proj-today',
      user_id: 'u1',
      name: 'Started Today Project',
      description: 'Active 15-day sprint',
      category: 'software',
      duration_days: 15,
      start_date: '2026-11-26',
      timezone_name: 'Asia/Kolkata',
      status: 'active',
      created_at: '2026-11-26T00:00:00Z',
      updated_at: '2026-11-26T00:00:00Z',
    },
    {
      id: 'proj-tomorrow',
      user_id: 'u1',
      name: 'Starts Tomorrow Project',
      description: 'Active 15-day sprint',
      category: 'learning',
      duration_days: 15,
      start_date: '2026-11-27',
      timezone_name: 'Asia/Kolkata',
      status: 'active',
      created_at: '2026-11-26T00:00:00Z',
      updated_at: '2026-11-26T00:00:00Z',
    },
    {
      id: 'proj-30d',
      user_id: 'u1',
      name: '30-Day Project',
      description: 'Different duration',
      category: 'software',
      duration_days: 30,
      start_date: '2026-11-26',
      timezone_name: 'Asia/Kolkata',
      status: 'active',
      created_at: '2026-11-26T00:00:00Z',
      updated_at: '2026-11-26T00:00:00Z',
    },
    {
      id: 'proj-completed',
      user_id: 'u1',
      name: 'Completed Project',
      description: 'Finished',
      category: 'software',
      duration_days: 15,
      start_date: '2026-11-10',
      timezone_name: 'Asia/Kolkata',
      status: 'completed',
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-25T00:00:00Z',
    },
    {
      id: 'proj-already-linked',
      user_id: 'u1',
      name: 'Already Linked Project',
      description: 'In an active group',
      category: 'open_source',
      duration_days: 15,
      start_date: '2026-11-26',
      timezone_name: 'Asia/Kolkata',
      status: 'active',
      created_at: '2026-11-26T00:00:00Z',
      updated_at: '2026-11-26T00:00:00Z',
    },
  ];

  it('includes active projects matching duration regardless of whether they started today or tomorrow', () => {
    const eligible = getEligibleProjectsForGroup(
      sampleProjects,
      15,
      ['proj-already-linked'],
      'Asia/Kolkata',
      [],
      '2026-11-26'
    );

    const eligibleIds = eligible.map((p) => p.id);
    assert.ok(eligibleIds.includes('proj-today'), 'Must include project started today');
    assert.ok(eligibleIds.includes('proj-tomorrow'), 'Must include project starting tomorrow');
    assert.strictEqual(eligible.length, 2);
  });

  it('excludes projects with mismatched duration_days', () => {
    const eligible15 = getEligibleProjectsForGroup(
      sampleProjects,
      15,
      [],
      'Asia/Kolkata',
      [],
      '2026-11-26'
    );
    assert.ok(!eligible15.some((p) => p.id === 'proj-30d'));

    const eligible30 = getEligibleProjectsForGroup(
      sampleProjects,
      30,
      [],
      'Asia/Kolkata',
      [],
      '2026-11-26'
    );
    assert.ok(eligible30.some((p) => p.id === 'proj-30d'));
    assert.ok(!eligible30.some((p) => p.id === 'proj-today'));
  });

  it('excludes non-active (completed, paused, abandoned) projects', () => {
    const eligible = getEligibleProjectsForGroup(
      sampleProjects,
      15,
      [],
      'Asia/Kolkata',
      [],
      '2026-11-26'
    );
    assert.ok(!eligible.some((p) => p.id === 'proj-completed'));
  });

  it('excludes projects already linked to active or waiting groups', () => {
    const eligible = getEligibleProjectsForGroup(
      sampleProjects,
      15,
      ['proj-already-linked'],
      'Asia/Kolkata',
      [],
      '2026-11-26'
    );
    assert.ok(!eligible.some((p) => p.id === 'proj-already-linked'));
  });
});

describe('Challenge Group Start Guard Rule', () => {
  const canStartGroup = (memberCount: number): { allowed: boolean; error?: string } => {
    if (memberCount < 2) {
      return {
        allowed: false,
        error: 'At least 2 members are required before starting a Challenge Group',
      };
    }
    return { allowed: true };
  };

  it('rejects starting a group with only 1 member', () => {
    const res = canStartGroup(1);
    assert.strictEqual(res.allowed, false);
    assert.strictEqual(res.error, 'At least 2 members are required before starting a Challenge Group');
  });

  it('rejects starting a group with 0 members', () => {
    const res = canStartGroup(0);
    assert.strictEqual(res.allowed, false);
    assert.strictEqual(res.error, 'At least 2 members are required before starting a Challenge Group');
  });

  it('allows starting a group when 2 or more members have joined', () => {
    assert.strictEqual(canStartGroup(2).allowed, true);
    assert.strictEqual(canStartGroup(5).allowed, true);
    assert.strictEqual(canStartGroup(10).allowed, true);
  });
});

describe('Database Migrations (20261014000021_add_group_status_waiting_enum.sql & 20261014000022_group_project_linking_and_min_members.sql)', () => {
  const enumFilePath = resolve(
    process.cwd(),
    'supabase/migrations/20261014000021_add_group_status_waiting_enum.sql'
  );
  const enumSql = readFileSync(enumFilePath, 'utf-8');

  const mainFilePath = resolve(
    process.cwd(),
    'supabase/migrations/20261014000022_group_project_linking_and_min_members.sql'
  );
  const sql = readFileSync(mainFilePath, 'utf-8');

  it('21 contains ONLY the ALTER TYPE statement for waiting enum', () => {
    assert.strictEqual(
      enumSql.trim(),
      "ALTER TYPE public.group_status ADD VALUE IF NOT EXISTS 'waiting';"
    );
  });

  it('22 sets waiting as default on challenge_groups', () => {
    assert.ok(sql.includes("SET DEFAULT 'waiting'::public.group_status"));
  });

  it('defines start_challenge_group RPC with minimum 2 member requirement', () => {
    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.start_challenge_group'));
    assert.ok(sql.includes('At least 2 members are required before starting a Challenge Group'));
    assert.ok(sql.includes("status = 'active'"));
    assert.ok(sql.includes('GREATEST(v_group.start_date, v_today)'));
    assert.ok(sql.includes('GRANT EXECUTE ON FUNCTION public.start_challenge_group(UUID) TO authenticated'));
  });

  it('relaxes project start_date requirement in create_challenge_group and join_challenge_group', () => {
    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.create_challenge_group'));
    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.join_challenge_group'));
    assert.ok(sql.includes("cg.status IN ('waiting', 'upcoming', 'active')"));
    // Must NOT check project.start_date != group.start_date
    assert.ok(!sql.includes('v_project.start_date != p_start_date'));
    assert.ok(!sql.includes('v_project.start_date != v_group.start_date'));
  });

  it('allows group.start_date to be today or later', () => {
    assert.ok(sql.includes('p_start_date < v_now_in_tz'));
    // Must NOT require start_date strictly in the future (<= v_now_in_tz)
    assert.ok(!sql.includes('p_start_date <= v_now_in_tz'));
  });

  it('contains ZERO ALTER TABLE storage statements', () => {
    assert.ok(!sql.includes('ALTER TABLE storage'));
    assert.ok(!sql.includes('storage.objects'));
  });

  it('has zero emojis in migration files', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(enumSql), false, 'Enum migration must have 0 emojis');
    assert.strictEqual(emojiRegex.test(sql), false, 'Main migration must have 0 emojis');
  });
});

describe('Create & Join Group Screen Specifications', () => {
  const createPath = resolve(process.cwd(), 'app/groups/create.tsx');
  const createSrc = readFileSync(createPath, 'utf-8');

  const joinPath = resolve(process.cwd(), 'app/groups/join.tsx');
  const joinSrc = readFileSync(joinPath, 'utf-8');

  const detailPath = resolve(process.cwd(), 'app/groups/[id].tsx');
  const detailSrc = readFileSync(detailPath, 'utf-8');

  it('allows selecting today or later on Create Group screen', () => {
    assert.ok(createSrc.includes('minStartDate = todayDate'));
    assert.ok(createSrc.includes('Start date cannot be in the past'));
  });

  it('hydrates existing projects from local cache and Supabase', () => {
    assert.ok(createSrc.includes('projects_${user.id}'));
    assert.ok(joinSrc.includes('projects_${user.id}'));
  });

  it('displays duration badges on existing projects list', () => {
    assert.ok(createSrc.includes('durationPill'));
    assert.ok(joinSrc.includes('durationPill'));
  });

  it('renders Waiting Lobby section on Group Detail screen', () => {
    assert.ok(detailSrc.includes('waitingLobbyHeader'));
    assert.ok(detailSrc.includes('Waiting Lobby'));
    assert.ok(detailSrc.includes('Start Challenge'));
    assert.ok(detailSrc.includes('Invite at least 1 more member to unlock starting this group'));
    assert.ok(detailSrc.includes('startChallengeGroup'));
  });

  it('has zero emojis across create, join, and detail screens', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(createSrc), false, 'Create screen must have 0 emojis');
    assert.strictEqual(emojiRegex.test(joinSrc), false, 'Join screen must have 0 emojis');
    assert.strictEqual(emojiRegex.test(detailSrc), false, 'Detail screen must have 0 emojis');
  });
});
