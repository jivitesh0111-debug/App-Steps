import { supabase } from '../../lib/supabase';
import { DailyLog } from '../../types';

export interface SaveDailyLogParams {
  projectId: string;
  workDate: string; // Must match project-local today
  whatCompleted: string; // Required >= 10 chars
  blockers?: string | null;
  nextStep?: string | null;
  minutesSpent?: number | null;
}

/**
 * Saves or updates a daily log strictly through the secure save_daily_log RPC.
 * Never touches the daily_logs table directly for writes.
 * Returns the saved DailyLog record or an error string.
 */
export async function saveDailyLog(
  params: SaveDailyLogParams
): Promise<{ log: DailyLog | null; error: string | null }> {
  try {
    const trimmedCompleted = params.whatCompleted.trim();
    if (trimmedCompleted.length < 10) {
      return {
        log: null,
        error: 'Please describe what you completed (at least 10 characters).',
      };
    }

    if (trimmedCompleted.length > 2000) {
      return {
        log: null,
        error: 'Completion summary must not exceed 2,000 characters.',
      };
    }

    if (params.blockers && params.blockers.length > 1000) {
      return {
        log: null,
        error: 'Blockers must not exceed 1,000 characters.',
      };
    }

    if (params.nextStep && params.nextStep.length > 1000) {
      return {
        log: null,
        error: 'Next step must not exceed 1,000 characters.',
      };
    }

    if (
      params.minutesSpent !== undefined &&
      params.minutesSpent !== null &&
      (params.minutesSpent < 0 || params.minutesSpent > 1440)
    ) {
      return {
        log: null,
        error: 'Minutes spent must be between 0 and 1,440 (24 hours).',
      };
    }

    const { data, error } = await supabase.rpc('save_daily_log', {
      p_project_id: params.projectId,
      p_work_date: params.workDate,
      p_what_completed: trimmedCompleted,
      p_blockers: params.blockers?.trim() || null,
      p_next_step: params.nextStep?.trim() || null,
      p_minutes_spent:
        params.minutesSpent !== undefined && params.minutesSpent !== null
          ? params.minutesSpent
          : null,
    });

    if (error) {
      return { log: null, error: error.message };
    }

    return { log: data as DailyLog, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to save daily log.';
    return { log: null, error: msg };
  }
}

/**
 * Fetches all daily logs for a given project ordered newest to oldest.
 * Read-only SELECT query guarded by RLS.
 */
export async function getProjectLogs(
  projectId: string
): Promise<{ logs: DailyLog[]; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from('daily_logs')
      .select('*')
      .eq('project_id', projectId)
      .order('work_date', { ascending: false });

    if (error) {
      return { logs: [], error: error.message };
    }

    return { logs: data ?? [], error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load daily logs.';
    return { logs: [], error: msg };
  }
}

/**
 * Finds the log submitted for today's project-local date, if one exists.
 */
export async function getTodayLog(
  projectId: string,
  projectTodayDate: string
): Promise<{ log: DailyLog | null; error: string | null }> {
  try {
    const { data, error } = await supabase
      .from('daily_logs')
      .select('*')
      .eq('project_id', projectId)
      .eq('work_date', projectTodayDate)
      .maybeSingle();

    if (error) {
      return { log: null, error: error.message };
    }

    return { log: data, error: null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to check today’s log.';
    return { log: null, error: msg };
  }
}
