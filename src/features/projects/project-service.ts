import { supabase } from '../../lib/supabase';
import { Project, ProjectCategory, ProjectStatus } from '../../types';

export interface CreateProjectParams {
  userId: string;
  name: string;
  description?: string | null;
  category: ProjectCategory;
  startDate: string;
  durationDays: 15 | 30;
  timezoneName: string;
}

export interface UpdateProjectParams {
  name?: string;
  description?: string | null;
  category?: ProjectCategory;
  status?: ProjectStatus;
}

/**
 * Fetches all projects owned by the authenticated user.
 */
export async function listUserProjects(): Promise<{ projects: Project[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      return { projects: [], error: error.message };
    }

    return { projects: data ?? [], error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load projects.';
    return { projects: [], error: msg };
  }
}

/**
 * Fetches a single project by ID.
 */
export async function getProjectById(
  projectId: string
): Promise<{ project: Project | null; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .maybeSingle();

    if (error) {
      return { project: null, error: error.message };
    }

    return { project: data, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load project.';
    return { project: null, error: msg };
  }
}

/**
 * Creates a new 15-day or 30-day challenge project.
 * Uses the user's profile timezone as the canonical project timezone.
 */
export async function createProject(
  params: CreateProjectParams
): Promise<{ project: Project | null; error: string | null }> {
  try {
    const trimmedName = params.name.trim();
    if (!trimmedName || trimmedName.length > 80) {
      return { project: null, error: 'Project name must be between 1 and 80 characters.' };
    }

    const { data, error } = await supabase
      .from('projects')
      .insert({
        user_id: params.userId,
        name: trimmedName,
        description: params.description?.trim() || null,
        category: params.category,
        start_date: params.startDate,
        duration_days: params.durationDays,
        timezone_name: params.timezoneName,
        status: 'active',
      })
      .select()
      .single();

    if (error) {
      return { project: null, error: error.message };
    }

    return { project: data, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create project.';
    return { project: null, error: msg };
  }
}

/**
 * Updates an existing project.
 * IMPORTANT: Respects the column-level update grant:
 * GRANT UPDATE (name, description, category, status) ON public.projects TO authenticated;
 * Never sends start_date, duration_days, timezone_name, user_id, or timestamps.
 */
export async function updateProject(
  projectId: string,
  params: UpdateProjectParams
): Promise<{ project: Project | null; error: string | null }> {
  try {
    const payload: {
      name?: string;
      description?: string | null;
      category?: ProjectCategory;
      status?: ProjectStatus;
    } = {};

    if (params.name !== undefined) {
      const trimmed = params.name.trim();
      if (!trimmed || trimmed.length > 80) {
        return { project: null, error: 'Project name must be between 1 and 80 characters.' };
      }
      payload.name = trimmed;
    }

    if (params.description !== undefined) {
      payload.description = params.description ? params.description.trim() : null;
    }

    if (params.category !== undefined) {
      payload.category = params.category;
    }

    if (params.status !== undefined) {
      payload.status = params.status;
    }

    const { data, error } = await supabase
      .from('projects')
      .update(payload)
      .eq('id', projectId)
      .select()
      .single();

    if (error) {
      return { project: null, error: error.message };
    }

    return { project: data, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update project.';
    return { project: null, error: msg };
  }
}

/**
 * Pauses an active project. Start and end dates remain fixed.
 */
export async function pauseProject(
  projectId: string
): Promise<{ project: Project | null; error: string | null }> {
  return updateProject(projectId, { status: 'paused' });
}

/**
 * Resumes a paused project back to active.
 */
export async function resumeProject(
  projectId: string
): Promise<{ project: Project | null; error: string | null }> {
  return updateProject(projectId, { status: 'active' });
}
