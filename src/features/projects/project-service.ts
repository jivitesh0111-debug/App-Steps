import { supabase } from '../../lib/supabase';
import { Project, ProjectCategory, ProjectStatus, ProjectCompletionSummary } from '../../types';

export type { ProjectCompletionSummary };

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

export interface ParsedProjectDescription {
  customCategory: string | null;
  cleanDescription: string;
  displayCategory: string;
}

/**
 * Encodes custom category into description prefix [Category: <custom>]\n
 * if category === 'other' and customCategory is provided.
 */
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

/**
 * Extracts any [Category: <custom>] prefix from stored project description,
 * returning the custom category, clean description without prefix, and displayCategory.
 */
export function parseProjectDescription(
  category: ProjectCategory,
  storedDescription?: string | null
): ParsedProjectDescription {
  const categoryLabels: Record<ProjectCategory, string> = {
    software: 'Software / App',
    open_source: 'Open Source',
    learning: 'Learning',
    design: 'Design / Creative',
    other: 'Other',
  };

  if (!storedDescription) {
    return {
      customCategory: null,
      cleanDescription: '',
      displayCategory: categoryLabels[category] || category,
    };
  }

  const match = storedDescription.match(/^\[Category:\s*([^\]]+)\](?:\n)?([\s\S]*)$/);
  if (match) {
    const customCat = match[1].trim();
    const cleanDesc = match[2].trim();
    return {
      customCategory: customCat,
      cleanDescription: cleanDesc,
      displayCategory: customCat || 'Other',
    };
  }

  return {
    customCategory: null,
    cleanDescription: storedDescription.trim(),
    displayCategory: categoryLabels[category] || category,
  };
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

    const trimmedDesc = params.description?.trim() || null;
    if (trimmedDesc && trimmedDesc.length > 500) {
      return {
        project: null,
        error: 'Total description (including category specification) must not exceed 500 characters.',
      };
    }

    const { data, error } = await supabase
      .from('projects')
      .insert({
        user_id: params.userId,
        name: trimmedName,
        description: trimmedDesc,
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
      const trimmedDesc = params.description ? params.description.trim() : null;
      if (trimmedDesc && trimmedDesc.length > 500) {
        return {
          project: null,
          error: 'Total description (including category specification) must not exceed 500 characters.',
        };
      }
      payload.description = trimmedDesc;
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

/**
 * Completes a project via RPC complete_project.
 * Strictly calls supabase.rpc('complete_project', { p_project_id: projectId })
 * and returns the completion summary:
 * (days_logged, duration_days, milestones_completed, total_milestones, completed_at).
 */
export async function completeProject(
  projectId: string
): Promise<{ summary: ProjectCompletionSummary | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc('complete_project', {
      p_project_id: projectId,
    });

    if (error) {
      return { summary: null, error: error.message };
    }

    return { summary: data as ProjectCompletionSummary, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to complete project.';
    return { summary: null, error: msg };
  }
}

