import { SupabaseClient } from '@supabase/supabase-js';

/**
 * Checks if an error is an offline or network-connectivity failure.
 */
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

/**
 * Items permanently erased upon account deletion.
 */
export const ACCOUNT_DELETION_ERASED_ITEMS = [
  'User profile and authentication credentials',
  'All projects (active, paused, completed, and abandoned)',
  'All daily progress logs, blockers, notes, and next steps',
  'All project milestones and target due dates',
  'Current and best streak statistics',
  'All earned badges and project completion records',
  'Age attestation and legal consent records',
] as const;

export const DELETE_ACCOUNT_RETRY_MESSAGE =
  'Could not complete deletion right now. Your account is still intact—please check your connection and try again.';

export const DELETE_ACCOUNT_SESSION_EXPIRED_MESSAGE =
  'Your session has expired. Please sign in again.';

/**
 * Validates the explicit confirmation string entered by the user.
 * Must match "DELETE" (case-sensitive or trimmed uppercase match).
 */
export function isDeleteConfirmationValid(input: string): boolean {
  if (!input) return false;
  return input.trim() === 'DELETE';
}

export interface DeleteAccountErrorResult {
  message: string;
  isRetryable: boolean;
}

/**
 * Pure error mapper for account deletion failures.
 * Handles offline/network errors, 500 internal errors, 401 unauthenticated errors,
 * and edge function error payloads.
 */
export function mapDeleteAccountError(error: unknown): DeleteAccountErrorResult {
  if (!error) {
    return {
      message: DELETE_ACCOUNT_RETRY_MESSAGE,
      isRetryable: true,
    };
  }

  // Check offline / network disconnection
  if (isOfflineOrNetworkError(error)) {
    return {
      message: DELETE_ACCOUNT_RETRY_MESSAGE,
      isRetryable: true,
    };
  }

  // Extract message and status
  let errString = '';
  let status: number | undefined;

  if (typeof error === 'string') {
    errString = error;
  } else if (typeof error === 'object' && error !== null) {
    const errObj = error as Record<string, unknown>;
    errString = [
      String(errObj.message || ''),
      String(errObj.error || ''),
      String(errObj.details || ''),
    ].join(' ');

    if (typeof errObj.status === 'number') {
      status = errObj.status;
    } else if (
      errObj.context &&
      typeof errObj.context === 'object' &&
      'status' in (errObj.context as Record<string, unknown>)
    ) {
      status = (errObj.context as Record<string, unknown>).status as number;
    }
  }

  const normalized = errString.toUpperCase();

  // Authentication / Token expiry
  if (
    status === 401 ||
    normalized.includes('UNAUTHORIZED') ||
    normalized.includes('EXPIRED') ||
    normalized.includes('INVALID_TOKEN') ||
    normalized.includes('MISSING_TOKEN')
  ) {
    return {
      message: DELETE_ACCOUNT_SESSION_EXPIRED_MESSAGE,
      isRetryable: false,
    };
  }

  // 500, network, or server edge failure - account is intact, retryable
  return {
    message: DELETE_ACCOUNT_RETRY_MESSAGE,
    isRetryable: true,
  };
}

export interface DeleteAccountResponse {
  success: boolean;
  error?: string;
  isRetryable?: boolean;
}

/**
 * Service function to invoke the delete-account Supabase Edge Function
 * and clear local session state on success.
 */
export async function executeDeleteAccount(
  supabaseClient: SupabaseClient
): Promise<DeleteAccountResponse> {
  try {
    const { data, error } = await supabaseClient.functions.invoke('delete-account', {
      method: 'POST',
    });

    if (error) {
      const mapped = mapDeleteAccountError(error);
      return {
        success: false,
        error: mapped.message,
        isRetryable: mapped.isRetryable,
      };
    }

    if (!data || data.success !== true) {
      const mapped = mapDeleteAccountError(data?.error || data?.message || 'Deletion failed');
      return {
        success: false,
        error: mapped.message,
        isRetryable: mapped.isRetryable,
      };
    }

    // On 200 success from Edge Function, sign out locally to clear local SecureStore tokens.
    // The auth user identity was already removed from Supabase auth.users.
    await supabaseClient.auth.signOut({ scope: 'local' });

    return {
      success: true,
    };
  } catch (err: unknown) {
    const mapped = mapDeleteAccountError(err);
    return {
      success: false,
      error: mapped.message,
      isRetryable: mapped.isRetryable,
    };
  }
}
