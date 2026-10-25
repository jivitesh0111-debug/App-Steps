/**
 * Error parsing and friendly mapping for database and RPC operations.
 */

const ERROR_MESSAGE_MAP: Record<string, string> = {
  // RPC / Constraint errors from save_daily_log
  UNAUTHENTICATED: 'You must be signed in to perform this action.',
  TERMS_NOT_ACCEPTED: 'Please accept the Terms of Service and Privacy Policy before continuing.',
  PROJECT_ID_REQUIRED: 'A project ID is required.',
  PROJECT_NOT_OWNED: 'You do not have permission to log progress for this project.',
  PROJECT_NOT_ACTIVE: 'This project is not currently active. Resume the project to record daily logs.',
  LOG_DATE_INVALID: "Logs can only be submitted for today's date in the project's time zone.",
  LOG_BEFORE_PROJECT_START:
    'This challenge hasn’t started yet. Your first log opens on its start date.',
  LOG_AFTER_CHALLENGE_END:
    'This challenge has ended. Finish your project to see your summary.',
  INVALID_COMPLETION_SUMMARY: 'Please describe what you completed (at least 10 characters).',
  INVALID_BLOCKERS_LENGTH: 'Blockers must not exceed 1,000 characters.',
  INVALID_NEXT_STEP_LENGTH: 'Next step must not exceed 1,000 characters.',
  INVALID_MINUTES_SPENT: 'Minutes spent must be between 0 and 1,440 (24 hours).',

  // Project table constraints
  chk_project_name_length: 'Project name must be between 1 and 80 characters.',
  chk_project_description_length: 'Project description must not exceed 500 characters.',
  chk_project_duration: 'Project duration must be either 15 or 30 days.',
  uq_daily_logs_project_date: 'A daily log already exists for this project on this date.',

  // Milestone constraints & RPC errors
  MILESTONE_LIMIT_EXCEEDED: 'You have reached the maximum limit of 10 milestones for this project.',
  INVALID_MILESTONE_TITLE: 'Milestone title must be between 1 and 100 characters.',
  MILESTONE_DESCRIPTION_TOO_LONG: 'Milestone description must not exceed 500 characters.',
  MILESTONE_DUE_DATE_REQUIRED: 'Milestone target due date is required.',
  MILESTONE_DUE_DATE_OUT_OF_RANGE: 'Milestone due date must be within the project challenge window.',
  CANNOT_UPDATE_ABANDONED_PROJECT_MILESTONE: 'Cannot modify milestones on an abandoned project.',
  CANNOT_COMPLETE_ABANDONED_PROJECT: 'An abandoned project cannot be marked as completed.',
  CANNOT_CHANGE_TERMINAL_PROJECT_STATUS: 'This project has reached a final status and cannot be reopened.',
  INVALID_PROJECT_STATUS_TRANSITION: 'This project status transition is not permitted.',
  MILESTONE_NOT_FOUND: 'The requested milestone could not be found.',
  NOT_MILESTONE_OWNER: 'You do not have permission to modify this milestone.',
  PROJECT_NOT_FOUND: 'The requested project could not be found.',
  NOT_PROJECT_OWNER: 'You do not have permission to complete this project.',
  FORGED_COMPLETED_AT_DENIED: 'Milestone and project completion must be processed through official completion actions.',
  INVALID_PROJECT_NAME: 'Project name must be between 1 and 80 characters.',
  DESCRIPTION_TOO_LONG: 'Project description must not exceed 500 characters.',
  PROJECT_START_DATE_OUT_OF_RANGE: 'Project start date must be between yesterday and one year ahead.',
  INVALID_TIMEZONE: 'Please select a valid timezone.',
};

export const OFFLINE_ERROR_MESSAGE = 'You appear to be offline. Check your connection and try again.';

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

export function getFriendlyErrorMessage(
  error: unknown,
  fallback: string = 'An unexpected error occurred. Please try again.'
): string {
  if (!error) return fallback;

  // Check offline / network status first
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

  // Check direct error code or key matches in error message/details
  for (const [key, friendlyMsg] of Object.entries(ERROR_MESSAGE_MAP)) {
    if (message.includes(key) || details.includes(key)) {
      return friendlyMsg;
    }
  }

  // Postgres insufficient privilege
  if (code === '42501' || message.includes('42501') || message.includes('permission denied')) {
    if (message.includes('TERMS_NOT_ACCEPTED')) {
      return ERROR_MESSAGE_MAP.TERMS_NOT_ACCEPTED;
    }
    return 'Permission denied. You cannot modify restricted project attributes or another user’s data.';
  }

  // Clean raw database error prefix if present
  if (message.length > 0) {
    return message.replace(/^Error:\s*/i, '');
  }

  return fallback;
}
