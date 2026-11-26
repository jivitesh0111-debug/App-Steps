import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  GROUP_ERROR_MAP,
  parseGroupError,
  listMyGroups,
  getGroupOverview,
  getGroupLeaderboard,
  createChallengeGroup,
  previewGroupInvite,
  joinChallengeGroup,
  rotateGroupInvite,
  leaveGroup,
  removeGroupMember,
  transferGroupOwner,
  closeGroup,
  deleteClosedGroup,
  setShareMilestones,
  getEligibleProjectsForGroup,
  createAlignedProjectForGroup,
  setSupabaseClient,
} from '../groups.service.ts';
import type { Project } from '../../types/index.ts';

describe('Group Service - Error Mapping (parseGroupError)', () => {
  it('maps all defined database constraint / business rule error codes to user-friendly messages', () => {
    for (const [code, expectedMessage] of Object.entries(GROUP_ERROR_MAP)) {
      // In error message
      const errWithMessage = { message: `PostgreSQL error: ${code} raised by trigger` };
      assert.strictEqual(
        parseGroupError(errWithMessage),
        expectedMessage,
        `Expected ${code} to map to: ${expectedMessage}`
      );

      // In error details
      const errWithDetails = { message: 'RPC call failed', details: `Check constraint: ${code}` };
      assert.strictEqual(
        parseGroupError(errWithDetails),
        expectedMessage,
        `Expected ${code} in details to map to: ${expectedMessage}`
      );
    }
  });

  it('maps network / offline errors correctly', () => {
    const offlineErr = new Error('Network request failed');
    assert.strictEqual(
      parseGroupError(offlineErr),
      'You are offline. Reconnect to sync changes and continue.'
    );
  });

  it('handles 42501 permission denied gracefully with specific fallbacks and preserves backend reason', () => {
    const termsErr = { code: '42501', message: 'permission denied: TERMS_NOT_ACCEPTED' };
    assert.strictEqual(parseGroupError(termsErr), GROUP_ERROR_MAP.TERMS_NOT_ACCEPTED);

    const ownerErr = { code: '42501', message: 'permission denied: NOT_GROUP_OWNER' };
    assert.strictEqual(parseGroupError(ownerErr), GROUP_ERROR_MAP.NOT_GROUP_OWNER);

    const memberErr = { code: '42501', message: 'permission denied: NOT_GROUP_MEMBER' };
    assert.strictEqual(parseGroupError(memberErr), GROUP_ERROR_MAP.NOT_GROUP_MEMBER);

    const authErr = { code: '42501', message: 'permission denied: UNAUTHENTICATED' };
    assert.strictEqual(parseGroupError(authErr), GROUP_ERROR_MAP.UNAUTHENTICATED);

    // Preserves specific backend permission error reason so it is never masked
    const specificPermErr = { code: '42501', message: 'permission denied for function sync_group_lifecycle' };
    assert.strictEqual(
      parseGroupError(specificPermErr),
      'permission denied for function sync_group_lifecycle'
    );

    const genericPermErr = { code: '42501', message: '' };
    assert.strictEqual(
      parseGroupError(genericPermErr),
      'Permission denied. You do not have access to perform this group operation.'
    );
  });

  it('returns fallback string for unknown or empty errors', () => {
    assert.strictEqual(parseGroupError(null), 'An unexpected group error occurred. Please try again.');
    assert.strictEqual(
      parseGroupError(undefined, 'Custom fallback'),
      'Custom fallback'
    );
  });
});

describe('Group Service - Project Eligibility Filter (getEligibleProjectsForGroup)', () => {
  const sampleProjects: Project[] = [
    {
      id: 'p1',
      user_id: 'u1',
      name: 'Eligible Software App',
      description: 'Building app',
      category: 'software',
      duration_days: 15,
      start_date: '2026-11-10',
      timezone_name: 'America/New_York',
      status: 'active',
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    },
    {
      id: 'p2',
      user_id: 'u1',
      name: 'Mismatched Start Date',
      description: 'Starts later',
      category: 'software',
      duration_days: 15,
      start_date: '2026-11-12',
      timezone_name: 'America/New_York',
      status: 'active',
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    },
    {
      id: 'p3',
      user_id: 'u1',
      name: 'Mismatched Duration',
      description: '30 days instead of 15',
      category: 'learning',
      duration_days: 30,
      start_date: '2026-11-10',
      timezone_name: 'America/New_York',
      status: 'active',
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    },
    {
      id: 'p4',
      user_id: 'u1',
      name: 'Mismatched Timezone',
      description: 'UTC instead of New York',
      category: 'design',
      duration_days: 15,
      start_date: '2026-11-10',
      timezone_name: 'UTC',
      status: 'active',
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    },
    {
      id: 'p5',
      user_id: 'u1',
      name: 'Completed Project',
      description: 'Already finished',
      category: 'software',
      duration_days: 15,
      start_date: '2026-11-10',
      timezone_name: 'America/New_York',
      status: 'completed',
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    },
    {
      id: 'p6',
      user_id: 'u1',
      name: 'Already Linked Project',
      description: 'Already linked to another group',
      category: 'software',
      duration_days: 15,
      start_date: '2026-11-10',
      timezone_name: 'America/New_York',
      status: 'active',
      created_at: '2026-11-01T00:00:00Z',
      updated_at: '2026-11-01T00:00:00Z',
    },
  ];

  it('returns active projects matching duration_days and unlinked', () => {
    const eligible = getEligibleProjectsForGroup(
      sampleProjects,
      '2026-11-10',
      15,
      'America/New_York',
      ['p6'] // p6 is already linked
    );

    assert.ok(eligible.some((p) => p.id === 'p1'));
    assert.ok(eligible.some((p) => p.id === 'p2'));
    assert.ok(!eligible.some((p) => p.id === 'p3')); // 30-day
    assert.ok(!eligible.some((p) => p.id === 'p5')); // completed
    assert.ok(!eligible.some((p) => p.id === 'p6')); // linked
  });

  it('returns empty array when no projects qualify', () => {
    const eligible = getEligibleProjectsForGroup(
      sampleProjects,
      '2026-12-01',
      45
    );
    assert.strictEqual(eligible.length, 0);
  });
});

describe('Group Service - Input Validations Before RPC', () => {
  it('createChallengeGroup rejects name shorter than 3 characters', async () => {
    const res = await createChallengeGroup({
      name: 'ab',
      durationDays: 15,
      startDate: '2026-11-15',
      timezoneName: 'UTC',
      projectId: 'p1',
    });
    assert.strictEqual(res.data, null);
    assert.strictEqual(res.error, 'Group name must be between 3 and 60 characters.');
  });

  it('createChallengeGroup rejects name longer than 60 characters', async () => {
    const res = await createChallengeGroup({
      name: 'A'.repeat(61),
      durationDays: 15,
      startDate: '2026-11-15',
      timezoneName: 'UTC',
      projectId: 'p1',
    });
    assert.strictEqual(res.data, null);
    assert.strictEqual(res.error, 'Group name must be between 3 and 60 characters.');
  });

  it('previewGroupInvite rejects empty or whitespace invite code', async () => {
    const res = await previewGroupInvite('   ');
    assert.strictEqual(res.preview, null);
    assert.strictEqual(res.error, 'Please enter a valid invite code.');
  });

  it('joinChallengeGroup rejects empty invite code', async () => {
    const res = await joinChallengeGroup('', 'project-123');
    assert.strictEqual(res.data, null);
    assert.strictEqual(res.error, 'Please enter a valid invite code.');
  });

  it('joinChallengeGroup rejects empty projectId', async () => {
    const res = await joinChallengeGroup('valid-token', '');
    assert.strictEqual(res.data, null);
    assert.strictEqual(res.error, 'Please select or create a project to link.');
  });
});

describe('Group Service - RPC Calls & Mutations', () => {
  let mockRpc: (fnName: string, args?: any) => Promise<{ data: any; error: any }>;
  let mockFrom: (table: string) => any;

  beforeEach(() => {
    mockRpc = async () => ({ data: null, error: null });
    mockFrom = () => ({});
    setSupabaseClient({
      rpc: ((fn: string, args?: any) => mockRpc(fn, args)) as any,
      from: ((tbl: string) => mockFrom(tbl)) as any,
    } as any);
  });

  it('listMyGroups calls list_my_groups RPC and returns data on success', async () => {
    const mockGroups = [
      {
        group_id: 'g1',
        name: 'Sprint Builders',
        duration_days: 15,
        start_date: '2026-11-10',
        end_date: '2026-11-24',
        status: 'upcoming' as const,
        member_count: 3,
        my_role: 'owner' as const,
        my_days_logged: 0,
        my_rank: 1,
      },
    ];

    mockRpc = async (fnName: string) => {
      assert.strictEqual(fnName, 'list_my_groups');
      return { data: mockGroups, error: null };
    };

    const res = await listMyGroups();
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.groups.length, 1);
    assert.strictEqual(res.groups[0].name, 'Sprint Builders');
  });

  it('getGroupOverview calls get_group_overview RPC with p_group_id', async () => {
    const mockOverview = {
      group_id: 'g1',
      name: 'Sprint Builders',
      description: 'Goal: build an app',
      duration_days: 15,
      start_date: '2026-11-10',
      end_date: '2026-11-24',
      timezone_name: 'UTC',
      status: 'active' as const,
      member_count: 5,
      max_members: 10,
      is_owner: true,
      my_role: 'owner' as const,
      my_project_id: 'p1',
      my_share_milestones: true,
      active_invite_token: 'tok123',
    };

    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'get_group_overview');
      assert.deepStrictEqual(args, { p_group_id: 'g1' });
      return { data: mockOverview, error: null };
    };

    const res = await getGroupOverview('g1');
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.overview?.name, 'Sprint Builders');
    assert.strictEqual(res.overview?.is_owner, true);
  });

  it('getGroupLeaderboard calls get_group_leaderboard RPC', async () => {
    const mockLeaderboard = [
      {
        user_id: 'u1',
        display_name: 'Alice',
        role: 'owner' as const,
        days_logged: 5,
        milestones_completed: 2,
        rank: 1,
        is_you: true,
        share_milestones: true,
      },
    ];

    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'get_group_leaderboard');
      assert.deepStrictEqual(args, { p_group_id: 'g1' });
      return { data: mockLeaderboard, error: null };
    };

    const res = await getGroupLeaderboard('g1');
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.leaderboard.length, 1);
    assert.strictEqual(res.leaderboard[0].rank, 1);
  });

  it('createChallengeGroup calls create_challenge_group RPC with trimmed params', async () => {
    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'create_challenge_group');
      assert.strictEqual(args.p_name, 'Nov Builders');
      assert.strictEqual(args.p_description, 'Building daily');
      assert.strictEqual(args.p_duration_days, 15);
      assert.strictEqual(args.p_start_date, '2026-11-10');
      assert.strictEqual(args.p_timezone_name, 'America/New_York');
      assert.strictEqual(args.p_project_id, 'p1');
      return {
        data: {
          group_id: 'g-new',
          invite_token: '64char_token_string',
          invite_expires_at: '2026-11-10T00:00:00Z',
        },
        error: null,
      };
    };

    const res = await createChallengeGroup({
      name: '  Nov Builders  ',
      description: '  Building daily  ',
      durationDays: 15,
      startDate: '2026-11-10',
      timezoneName: 'America/New_York',
      projectId: 'p1',
    });

    assert.strictEqual(res.error, null);
    assert.strictEqual(res.data?.group_id, 'g-new');
    assert.strictEqual(res.data?.invite_token, '64char_token_string');
  });

  it('previewGroupInvite calls preview_group_invite RPC', async () => {
    const mockPreview = {
      group_id: 'g1',
      name: 'Sprint Builders',
      description: 'Goal: build an app',
      duration_days: 15,
      start_date: '2026-11-10',
      end_date: '2026-11-24',
      timezone_name: 'UTC',
      status: 'upcoming' as const,
      member_count: 4,
      max_members: 10,
    };

    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'preview_group_invite');
      assert.deepStrictEqual(args, { p_token: 'my-token' });
      return { data: mockPreview, error: null };
    };

    const res = await previewGroupInvite('my-token');
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.preview?.name, 'Sprint Builders');
    assert.strictEqual(res.preview?.member_count, 4);
  });

  it('joinChallengeGroup calls join_challenge_group RPC', async () => {
    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'join_challenge_group');
      assert.deepStrictEqual(args, { p_token: 'join-token', p_project_id: 'p1' });
      return { data: { success: true, group_id: 'g1' }, error: null };
    };

    const res = await joinChallengeGroup('join-token', 'p1');
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.data?.success, true);
    assert.strictEqual(res.data?.group_id, 'g1');
  });

  it('rotateGroupInvite calls rotate_group_invite RPC', async () => {
    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'rotate_group_invite');
      assert.deepStrictEqual(args, { p_group_id: 'g1' });
      return {
        data: { invite_token: 'fresh-token', invite_expires_at: '2026-11-10T00:00:00Z' },
        error: null,
      };
    };

    const res = await rotateGroupInvite('g1');
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.data?.invite_token, 'fresh-token');
  });

  it('leaveGroup calls leave_group RPC', async () => {
    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'leave_group');
      assert.deepStrictEqual(args, { p_group_id: 'g1' });
      return { data: { success: true }, error: null };
    };

    const res = await leaveGroup('g1');
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.success, true);
  });

  it('removeGroupMember calls remove_group_member RPC', async () => {
    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'remove_group_member');
      assert.deepStrictEqual(args, { p_group_id: 'g1', p_member_user_id: 'u2' });
      return { data: { success: true }, error: null };
    };

    const res = await removeGroupMember('g1', 'u2');
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.success, true);
  });

  it('transferGroupOwner calls transfer_group_owner RPC', async () => {
    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'transfer_group_owner');
      assert.deepStrictEqual(args, { p_group_id: 'g1', p_new_owner_user_id: 'u3' });
      return { data: { success: true }, error: null };
    };

    const res = await transferGroupOwner('g1', 'u3');
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.success, true);
  });

  it('closeGroup calls close_group RPC', async () => {
    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'close_group');
      assert.deepStrictEqual(args, { p_group_id: 'g1' });
      return { data: { success: true }, error: null };
    };

    const res = await closeGroup('g1');
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.success, true);
  });

  it('deleteClosedGroup calls delete_closed_group RPC', async () => {
    mockRpc = async (fnName: string, args: any) => {
      assert.strictEqual(fnName, 'delete_closed_group');
      assert.deepStrictEqual(args, { p_group_id: 'g-closed-1' });
      return { data: { success: true, group_id: 'g-closed-1' }, error: null };
    };

    const res = await deleteClosedGroup('g-closed-1');
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.success, true);
  });

  it('setShareMilestones updates public.group_members directly', async () => {
    let capturedTable = '';
    let capturedUpdates: any = null;
    const capturedFilters: Record<string, string> = {};

    mockFrom = (table: string) => {
      capturedTable = table;
      return {
        update: (payload: any) => {
          capturedUpdates = payload;
          return {
            eq: (col1: string, val1: string) => {
              capturedFilters[col1] = val1;
              return {
                eq: (col2: string, val2: string) => {
                  capturedFilters[col2] = val2;
                  return Promise.resolve({ error: null });
                },
              };
            },
          };
        },
      };
    };

    const res = await setShareMilestones('g1', 'u1', false);
    assert.strictEqual(res.error, null);
    assert.strictEqual(res.success, true);
    assert.strictEqual(capturedTable, 'group_members');
    assert.deepStrictEqual(capturedUpdates, { share_milestones: false });
    assert.strictEqual(capturedFilters.group_id, 'g1');
    assert.strictEqual(capturedFilters.user_id, 'u1');
  });

  it('createAlignedProjectForGroup creates an active project matching group settings', async () => {
    let insertedPayload: any = null;
    let selectedTable = '';

    mockFrom = (table: string) => {
      selectedTable = table;
      return {
        insert: (payload: any) => {
          insertedPayload = payload;
          return {
            select: () => ({
              single: () =>
                Promise.resolve({
                  data: {
                    id: 'p-aligned',
                    ...payload,
                  },
                  error: null,
                }),
            }),
          };
        },
      };
    };

    const res = await createAlignedProjectForGroup({
      userId: 'usr-1',
      name: 'Group Challenge Project',
      category: 'software',
      description: 'Daily focus',
      startDate: '2026-11-10',
      durationDays: 15,
      timezoneName: 'America/New_York',
    });

    assert.strictEqual(res.error, null);
    assert.strictEqual(selectedTable, 'projects');
    assert.strictEqual(insertedPayload.start_date, '2026-11-10');
    assert.strictEqual(insertedPayload.duration_days, 15);
    assert.strictEqual(insertedPayload.timezone_name, 'America/New_York');
    assert.strictEqual(insertedPayload.status, 'active');
  });
});
