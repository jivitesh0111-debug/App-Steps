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
};

export function getFriendlyErrorMessage(
  error: unknown,
  fallback: string = 'An unexpected error occurred. Please try again.'
): string {
  if (!error) return fallback;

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

  // Network / fetch errors
  if (
    message.toLowerCase().includes('failed to fetch') ||
    message.toLowerCase().includes('network request failed')
  ) {
    return 'Network connection issue. Please check your internet connection and try again.';
  }

  // Clean raw database error prefix if present
  if (message.length > 0) {
    return message.replace(/^Error:\s*/i, '');
  }

  return fallback;
}
