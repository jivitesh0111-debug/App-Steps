/**
 * src/services/groups.service.ts
 *
 * Sprint 2C Group Service Layer.
 *
 * Database Safety Rules:
 * - NEVER perform .from('challenge_groups').select('*') because invite_token_hash is revoked
 *   at the column level for authenticated users, which would fail with 42501.
 * - All challenge group queries and mutations execute strictly through verified PostgreSQL RPCs.
 * - group_members.share_milestones updates are allowed directly on the caller's own row
 *   where user_id = auth.uid() and group_id = p_group_id.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database.types';
import type {
  GroupOverview,
  GroupListItem,
  LeaderboardEntry,
  GroupInvitePreview,
  CreateChallengeGroupParams,
  Project,
  ProjectCategory,
} from '../types';

let _activeClient: SupabaseClient<Database> | null = null;

/**
 * Allows injecting or overriding the Supabase client (e.g. in test suites).
 */
export function setSupabaseClient(client: SupabaseClient<Database> | null): void {
  _activeClient = client;
}

/**
 * Returns the active Supabase client. Lazily loads the application client in React Native runtime.
 */
export function getSupabaseClient(): SupabaseClient<Database> {
  if (!_activeClient) {
    try {
      // In Metro / React Native runtime
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('../lib/supabase');
      _activeClient = mod.supabase;
    } catch {
      // Handled below if client is uninitialized
    }
  }
  if (!_activeClient) {
    throw new Error('Supabase client is not initialized.');
  }
  return _activeClient;
}

export const OFFLINE_ERROR_MESSAGE = 'You are offline. Reconnect to sync changes and continue.';

export function isOfflineOrNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && 'onLine' in navigator && navigator.onLine === false) {
    return true;
  }
  if (!error) return false;
  const msg =
    typeof error === 'string'
      ? error.toLowerCase()
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message).toLowerCase()
      : '';
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network request failed') ||
    msg.includes('network connection') ||
    msg.includes('network error') ||
    msg.includes('you appear to be offline') ||
    msg.includes('aborterror')
  );
}

export const GROUP_ERROR_MAP: Record<string, string> = {
  PROJECT_START_MISMATCH:
    'The linked project’s start date and duration must match the challenge group window exactly.',
  PROJECT_TIMEZONE_MISMATCH:
    'The linked project’s timezone must match the challenge group timezone.',
  TERMS_NOT_ACCEPTED:
    'Please accept the Terms of Service and Privacy Policy before continuing.',
  INVITE_INVALID: 'This invite link or code is invalid or has expired.',
  INVITE_EXPIRED: 'This invite code has expired.',
  GROUP_ALREADY_STARTED: 'Cannot join a challenge group that has already started.',
  GROUP_FULL: 'This challenge group has reached its maximum member capacity (10 members).',
  ALREADY_A_MEMBER: 'You are already a member of this challenge group.',
  MEMBER_PREVIOUSLY_LEFT: 'You previously left this group and cannot rejoin.',
  NOT_GROUP_MEMBER: 'You are not an active member of this challenge group.',
  NOT_GROUP_OWNER: 'Only the group owner can perform this action.',
  OWNER_CANNOT_LEAVE_MUST_TRANSFER_OR_CLOSE:
    'As the group owner, you must transfer ownership or close the group before leaving.',
  CANNOT_LEAVE_COMPLETED_OR_CLOSED_GROUP: 'Cannot leave a group that has already ended.',
  CANNOT_REMOVE_MEMBERS_FROM_COMPLETED_OR_CLOSED_GROUP:
    'Cannot remove members from a group that has already ended.',
  CANNOT_REMOVE_SELF_AS_OWNER: 'The group owner cannot be removed as a member.',
  TARGET_NOT_ACTIVE_MEMBER: 'The target user is not an active member of this group.',
  CANNOT_TRANSFER_OWNERSHIP_NON_UPCOMING_OR_ACTIVE:
    'Ownership can only be transferred for upcoming or active groups.',
  RECIPIENT_NOT_ACTIVE_MEMBER: 'The new owner must be an active member of the group.',
  GROUP_ALREADY_COMPLETED_OR_CLOSED: 'This group has already ended.',
  CANNOT_ROTATE_INVITE_NON_UPCOMING:
    'Invite codes can only be rotated while the group is upcoming.',
  PROJECT_ALREADY_LINKED_TO_ACTIVE_GROUP:
    'This project is already linked to an active challenge group.',
  START_DATE_MUST_BE_IN_FUTURE:
    'The group start date must be at least tomorrow in the selected timezone.',
  INVALID_GROUP_NAME_LENGTH: 'Group name must be between 3 and 60 characters.',
  INVALID_DURATION_DAYS: 'Group duration must be either 15 or 30 days.',
  INVALID_TIMEZONE_NAME: 'Invalid timezone specified.',
  GROUP_NOT_FOUND: 'The challenge group could not be found.',
  PROJECT_NOT_FOUND_OR_NOT_OWNED:
    'The selected project was not found or is not owned by you.',
  PROJECT_MUST_BE_ACTIVE: 'The selected project must be active.',
  UNAUTHENTICATED: 'You must be signed in to perform this action.',
  CANNOT_DELETE_NON_CLOSED_GROUP: 'Only closed challenge groups can be deleted.',
};

/**
 * Extracts and translates Supabase / PostgreSQL errors into friendly user-facing messages.
 */
export function parseGroupError(
  error: unknown,
  fallback = 'An unexpected group error occurred. Please try again.'
): string {
  if (!error) return fallback;

  if (isOfflineOrNetworkError(error)) {
    return OFFLINE_ERROR_MESSAGE;
  }

  let message = '';
  let code = '';
  let details = '';

  if (typeof error === 'string') {
    message = error;
  } else if (typeof error === 'object' && error !== null) {
    const errObj = error as Record<string, unknown>;
    message = typeof errObj.message === 'string' ? errObj.message : '';
    code = typeof errObj.code === 'string' ? errObj.code : '';
    details = typeof errObj.details === 'string' ? errObj.details : '';
  }

  for (const [key, friendlyMsg] of Object.entries(GROUP_ERROR_MAP)) {
    if (message.includes(key) || details.includes(key)) {
      return friendlyMsg;
    }
  }

  if (code === '42501' || message.includes('42501') || message.toLowerCase().includes('permission denied')) {
    if (message.includes('TERMS_NOT_ACCEPTED') || details.includes('TERMS_NOT_ACCEPTED')) {
      return GROUP_ERROR_MAP.TERMS_NOT_ACCEPTED;
    }
    if (message.includes('NOT_GROUP_OWNER') || details.includes('NOT_GROUP_OWNER')) {
      return GROUP_ERROR_MAP.NOT_GROUP_OWNER;
    }
    if (message.includes('NOT_GROUP_MEMBER') || details.includes('NOT_GROUP_MEMBER')) {
      return GROUP_ERROR_MAP.NOT_GROUP_MEMBER;
    }
    if (message.includes('UNAUTHENTICATED') || details.includes('UNAUTHENTICATED')) {
      return GROUP_ERROR_MAP.UNAUTHENTICATED;
    }

    const rawReason = (message || details || '').replace(/^Error:\s*/i, '').trim();
    if (rawReason && !rawReason.toLowerCase().startsWith('permission denied')) {
      return `Permission denied: ${rawReason}`;
    }
    return rawReason || 'Permission denied. You do not have access to perform this group operation.';
  }

  if (message.length > 0) {
    return message.replace(/^Error:\s*/i, '');
  }

  return fallback;
}

/**
 * 1. listMyGroups
 * Retrieves all active, upcoming, completed, and closed challenge groups where the caller is a member.
 */
export async function listMyGroups(): Promise<{
  groups: GroupListItem[];
  error: string | null;
}> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('list_my_groups');
    if (error) {
      return { groups: [], error: parseGroupError(error) };
    }
    return { groups: (data ?? []) as GroupListItem[], error: null };
  } catch (err: unknown) {
    return { groups: [], error: parseGroupError(err) };
  }
}

/**
 * 2. getGroupOverview
 * Retrieves metadata for a specific challenge group and the caller's membership details.
 */
export async function getGroupOverview(
  groupId: string
): Promise<{ overview: GroupOverview | null; error: string | null }> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('get_group_overview', {
      p_group_id: groupId,
    });
    if (error) {
      return { overview: null, error: parseGroupError(error) };
    }
    return { overview: data as GroupOverview, error: null };
  } catch (err: unknown) {
    return { overview: null, error: parseGroupError(err) };
  }
}

/**
 * 3. getGroupLeaderboard
 * Retrieves the full ranked leaderboard of active members in a challenge group.
 */
export async function getGroupLeaderboard(
  groupId: string
): Promise<{ leaderboard: LeaderboardEntry[]; error: string | null }> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('get_group_leaderboard', {
      p_group_id: groupId,
    });
    if (error) {
      return { leaderboard: [], error: parseGroupError(error) };
    }
    return { leaderboard: (data ?? []) as LeaderboardEntry[], error: null };
  } catch (err: unknown) {
    return { leaderboard: [], error: parseGroupError(err) };
  }
}

/**
 * 4. createChallengeGroup
 * Provisions a new upcoming challenge group and links the caller's matching project as owner.
 */
export async function createChallengeGroup(params: CreateChallengeGroupParams): Promise<{
  data: {
    group_id: string;
    invite_token: string;
    invite_expires_at: string;
  } | null;
  error: string | null;
}> {
  try {
    const trimmedName = params.name.trim();
    if (trimmedName.length < 3 || trimmedName.length > 60) {
      return { data: null, error: 'Group name must be between 3 and 60 characters.' };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('create_challenge_group', {
      p_name: trimmedName,
      p_description: params.description?.trim() || null,
      p_duration_days: params.durationDays,
      p_start_date: params.startDate,
      p_timezone_name: params.timezoneName,
      p_project_id: params.projectId,
    });

    if (error) {
      return { data: null, error: parseGroupError(error) };
    }

    return {
      data: data as {
        group_id: string;
        invite_token: string;
        invite_expires_at: string;
      },
      error: null,
    };
  } catch (err: unknown) {
    return { data: null, error: parseGroupError(err) };
  }
}

/**
 * 5. previewGroupInvite
 * Safely resolves group parameters from an invite token prior to joining.
 */
export async function previewGroupInvite(
  token: string
): Promise<{ preview: GroupInvitePreview | null; error: string | null }> {
  try {
    const cleanToken = token.trim();
    if (!cleanToken) {
      return { preview: null, error: 'Please enter a valid invite code.' };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('preview_group_invite', {
      p_token: cleanToken,
    });

    if (error) {
      return { preview: null, error: parseGroupError(error) };
    }

    return { preview: data as GroupInvitePreview, error: null };
  } catch (err: unknown) {
    return { preview: null, error: parseGroupError(err) };
  }
}

/**
 * 6. joinChallengeGroup
 * Adds the authenticated user to an upcoming challenge group with a matching project.
 */
export async function joinChallengeGroup(
  token: string,
  projectId: string
): Promise<{
  data: { success: boolean; group_id: string } | null;
  error: string | null;
}> {
  try {
    const cleanToken = token.trim();
    if (!cleanToken) {
      return { data: null, error: 'Please enter a valid invite code.' };
    }
    if (!projectId) {
      return { data: null, error: 'Please select or create a project to link.' };
    }

    const client = getSupabaseClient();
    const { data, error } = await client.rpc('join_challenge_group', {
      p_token: cleanToken,
      p_project_id: projectId,
    });

    if (error) {
      return { data: null, error: parseGroupError(error) };
    }

    return {
      data: data as { success: boolean; group_id: string },
      error: null,
    };
  } catch (err: unknown) {
    return { data: null, error: parseGroupError(err) };
  }
}

/**
 * 7. rotateGroupInvite
 * Re-rolls the 256-bit invite token for an upcoming challenge group. Only callable by group owner.
 */
export async function rotateGroupInvite(groupId: string): Promise<{
  data: { invite_token: string; invite_expires_at: string } | null;
  error: string | null;
}> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('rotate_group_invite', {
      p_group_id: groupId,
    });

    if (error) {
      return { data: null, error: parseGroupError(error) };
    }

    return {
      data: data as { invite_token: string; invite_expires_at: string },
      error: null,
    };
  } catch (err: unknown) {
    return { data: null, error: parseGroupError(err) };
  }
}

/**
 * 8. leaveGroup
 * Removes the authenticated member from an upcoming or active challenge group and unlinks their project.
 */
export async function leaveGroup(
  groupId: string
): Promise<{ success: boolean; error: string | null }> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('leave_group', {
      p_group_id: groupId,
    });

    if (error) {
      return { success: false, error: parseGroupError(error) };
    }

    return { success: (data as { success: boolean })?.success ?? true, error: null };
  } catch (err: unknown) {
    return { success: false, error: parseGroupError(err) };
  }
}

/**
 * 9. removeGroupMember
 * Allows group owner to eject a member from an upcoming or active challenge group.
 */
export async function removeGroupMember(
  groupId: string,
  memberUserId: string
): Promise<{ success: boolean; error: string | null }> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('remove_group_member', {
      p_group_id: groupId,
      p_member_user_id: memberUserId,
    });

    if (error) {
      return { success: false, error: parseGroupError(error) };
    }

    return { success: (data as { success: boolean })?.success ?? true, error: null };
  } catch (err: unknown) {
    return { success: false, error: parseGroupError(err) };
  }
}

/**
 * 10. transferGroupOwner
 * Transfers group ownership from current owner to an active member.
 */
export async function transferGroupOwner(
  groupId: string,
  newOwnerUserId: string
): Promise<{ success: boolean; error: string | null }> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('transfer_group_owner', {
      p_group_id: groupId,
      p_new_owner_user_id: newOwnerUserId,
    });

    if (error) {
      return { success: false, error: parseGroupError(error) };
    }

    return { success: (data as { success: boolean })?.success ?? true, error: null };
  } catch (err: unknown) {
    return { success: false, error: parseGroupError(err) };
  }
}

/**
 * 11. closeGroup
 * Closes an upcoming or active group early, snapshotting standings up to now and unlinking projects.
 */
export async function closeGroup(
  groupId: string
): Promise<{ success: boolean; error: string | null }> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('close_group', {
      p_group_id: groupId,
    });

    if (error) {
      return { success: false, error: parseGroupError(error) };
    }

    return { success: (data as { success: boolean })?.success ?? true, error: null };
  } catch (err: unknown) {
    return { success: false, error: parseGroupError(err) };
  }
}

/**
 * 12. deleteClosedGroup
 * Permanently deletes a closed challenge group and its member records.
 * Only the group owner can delete a closed group.
 */
export async function deleteClosedGroup(
  groupId: string
): Promise<{ success: boolean; error: string | null }> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('delete_closed_group', {
      p_group_id: groupId,
    });

    if (error) {
      return { success: false, error: parseGroupError(error) };
    }

    return { success: (data as { success: boolean })?.success ?? true, error: null };
  } catch (err: unknown) {
    return { success: false, error: parseGroupError(err) };
  }
}

/**
 * 13. setShareMilestones
 * Updates public.group_members setting share_milestones for the caller's own membership row.
 */
export async function setShareMilestones(
  groupId: string,
  userId: string,
  shareMilestones: boolean
): Promise<{ success: boolean; error: string | null }> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('group_members')
      .update({ share_milestones: shareMilestones })
      .eq('group_id', groupId)
      .eq('user_id', userId);

    if (error) {
      return { success: false, error: parseGroupError(error) };
    }

    return { success: true, error: null };
  } catch (err: unknown) {
    return { success: false, error: parseGroupError(err) };
  }
}

export const updateShareMilestones = setShareMilestones;

// ---------------------------------------------------------------------
// Auto-Aligned Project Creation & Eligibility Helpers
// ---------------------------------------------------------------------

/**
 * Filters the user's active projects to those that match the exact start date, duration,
 * and timezone required by the challenge group, excluding any projects already linked.
 */
export function getEligibleProjectsForGroup(
  projects: Project[],
  groupStartDate: string,
  groupDurationDays: number,
  groupTimezone: string,
  linkedProjectIds: string[] = []
): Project[] {
  const linkedSet = new Set(linkedProjectIds.filter(Boolean));
  return projects.filter(
    (p) =>
      p.status === 'active' &&
      p.start_date === groupStartDate &&
      p.duration_days === groupDurationDays &&
      p.timezone_name === groupTimezone &&
      !linkedSet.has(p.id)
  );
}

export function formatProjectDescription(
  category: ProjectCategory,
  customCategory?: string | null,
  rawDescription?: string | null
): string | null {
  const trimmedDesc = rawDescription?.trim() || '';
  if (category === 'other' && customCategory?.trim()) {
    const trimmedCustom = customCategory.trim();
    const prefix = `[Category: ${trimmedCustom}]\n`;
    return trimmedDesc ? `${prefix}${trimmedDesc}` : `[Category: ${trimmedCustom}]`;
  }
  return trimmedDesc || null;
}

export interface AlignedProjectParams {
  userId: string;
  name: string;
  category?: ProjectCategory;
  customCategory?: string | null;
  description?: string | null;
  startDate: string;
  durationDays: 15 | 30;
  timezoneName: string;
}

/**
 * Helper to provision a new project pre-aligned to a challenge group's start date,
 * duration, and timezone.
 */
export async function createAlignedProjectForGroup(
  params: AlignedProjectParams
): Promise<{ project: Project | null; error: string | null }> {
  try {
    const client = getSupabaseClient();
    const category = params.category || 'software';
    const formattedDesc = formatProjectDescription(
      category,
      params.customCategory,
      params.description
    );

    const { data, error } = await client
      .from('projects')
      .insert({
        user_id: params.userId,
        name: params.name,
        description: formattedDesc,
        category,
        start_date: params.startDate,
        duration_days: params.durationDays,
        timezone_name: params.timezoneName,
        status: 'active',
      })
      .select()
      .single();

    if (error) {
      return { project: null, error: parseGroupError(error) };
    }

    return { project: data as Project, error: null };
  } catch (err: unknown) {
    return { project: null, error: parseGroupError(err) };
  }
}
