import { supabase } from '../../lib/supabase';
import { Milestone } from '../../types';

export interface CreateMilestoneParams {
  projectId: string;
  title: string;
  description?: string | null;
  dueDate?: string | null;
}

export interface UpdateMilestoneParams {
  title?: string;
  description?: string | null;
  dueDate?: string | null;
}

/**
 * Lists all milestones for a project.
 * Order: completed_at ASC NULLS FIRST, due_date ASC NULLS LAST, created_at ASC
 */
export async function listMilestones(
  projectId: string
): Promise<{ milestones: Milestone[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from('milestones')
      .select('*')
      .eq('project_id', projectId)
      .order('completed_at', { ascending: true, nullsFirst: true })
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true });

    if (error) {
      return { milestones: [], error: error.message };
    }

    return { milestones: data ?? [], error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load milestones.';
    return { milestones: [], error: msg };
  }
}

/**
 * Creates a new milestone for a project.
 * Validates:
 * - title: 1–100 characters
 * - description: <= 500 characters
 * - max 10 milestones per project
 * Never sends completed_at.
 */
export async function createMilestone(
  params: CreateMilestoneParams
): Promise<{ milestone: Milestone | null; error: string | null }> {
  try {
    const trimmedTitle = params.title.trim();
    if (!trimmedTitle || trimmedTitle.length > 100) {
      return {
        milestone: null,
        error: 'Milestone title must be between 1 and 100 characters.',
      };
    }

    const trimmedDesc = params.description ? params.description.trim() : null;
    if (trimmedDesc && trimmedDesc.length > 500) {
      return {
        milestone: null,
        error: 'Milestone description must not exceed 500 characters.',
      };
    }

    const trimmedDueDate = params.dueDate?.trim();
    if (!trimmedDueDate) {
      return {
        milestone: null,
        error: 'Target due date is required.',
      };
    }

    // Client-side count check before insert (trigger also enforces <= 10)
    const { count, error: countErr } = await supabase
      .from('milestones')
      .select('*', { count: 'exact', head: true })
      .eq('project_id', params.projectId);

    if (!countErr && count !== null && count >= 10) {
      return {
        milestone: null,
        error: 'You have reached the maximum limit of 10 milestones for this project.',
      };
    }

    const { data, error } = await supabase
      .from('milestones')
      .insert({
        project_id: params.projectId,
        title: trimmedTitle,
        description: trimmedDesc,
        due_date: trimmedDueDate,
      })
      .select()
      .single();

    if (error) {
      return { milestone: null, error: error.message };
    }

    return { milestone: data, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create milestone.';
    return { milestone: null, error: msg };
  }
}

/**
 * Updates an existing milestone.
 * IMPORTANT: Touches ONLY permitted columns (title, description, due_date)
 * to respect column-level RLS grants:
 * GRANT UPDATE (title, description, due_date) ON public.milestones TO authenticated;
 */
export async function updateMilestone(
  milestoneId: string,
  params: UpdateMilestoneParams
): Promise<{ milestone: Milestone | null; error: string | null }> {
  try {
    const payload: {
      title?: string;
      description?: string | null;
      due_date?: string | null;
    } = {};

    if (params.title !== undefined) {
      const trimmedTitle = params.title.trim();
      if (!trimmedTitle || trimmedTitle.length > 100) {
        return {
          milestone: null,
          error: 'Milestone title must be between 1 and 100 characters.',
        };
      }
      payload.title = trimmedTitle;
    }

    if (params.description !== undefined) {
      const trimmedDesc = params.description ? params.description.trim() : null;
      if (trimmedDesc && trimmedDesc.length > 500) {
        return {
          milestone: null,
          error: 'Milestone description must not exceed 500 characters.',
        };
      }
      payload.description = trimmedDesc;
    }

    if (params.dueDate !== undefined) {
      const trimmedDueDate = params.dueDate ? params.dueDate.trim() : '';
      if (!trimmedDueDate) {
        return {
          milestone: null,
          error: 'Target due date is required.',
        };
      }
      payload.due_date = trimmedDueDate;
    }

    const { data, error } = await supabase
      .from('milestones')
      .update(payload)
      .eq('id', milestoneId)
      .select()
      .single();

    if (error) {
      return { milestone: null, error: error.message };
    }

    return { milestone: data, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update milestone.';
    return { milestone: null, error: msg };
  }
}

/**
 * Deletes a milestone.
 */
export async function deleteMilestone(
  milestoneId: string
): Promise<{ success: boolean; error: string | null }> {
  try {
    const { error } = await supabase
      .from('milestones')
      .delete()
      .eq('id', milestoneId);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete milestone.';
    return { success: false, error: msg };
  }
}

/**
 * Completes or uncompletes a milestone via RPC set_milestone_completed.
 * Never updates completed_at directly to respect database trigger guards.
 */
export async function setMilestoneCompleted(
  milestoneId: string,
  completed: boolean
): Promise<{ milestone: Milestone | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc('set_milestone_completed', {
      p_milestone_id: milestoneId,
      p_completed: completed,
    });

    if (error) {
      return { milestone: null, error: error.message };
    }

    return { milestone: data as Milestone, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to toggle milestone.';
    return { milestone: null, error: msg };
  }
}
