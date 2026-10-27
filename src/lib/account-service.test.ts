import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isDeleteConfirmationValid,
  mapDeleteAccountError,
  executeDeleteAccount,
  ACCOUNT_DELETION_ERASED_ITEMS,
  DELETE_ACCOUNT_RETRY_MESSAGE,
  DELETE_ACCOUNT_SESSION_EXPIRED_MESSAGE,
} from './account-service.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

describe('Account Service - Confirmation Validation', () => {
  it('accepts exact uppercase "DELETE"', () => {
    assert.strictEqual(isDeleteConfirmationValid('DELETE'), true);
  });

  it('accepts "DELETE" with leading or trailing whitespace', () => {
    assert.strictEqual(isDeleteConfirmationValid('  DELETE  '), true);
    assert.strictEqual(isDeleteConfirmationValid('DELETE '), true);
    assert.strictEqual(isDeleteConfirmationValid(' DELETE'), true);
  });

  it('rejects lowercase and mixed-case variants', () => {
    assert.strictEqual(isDeleteConfirmationValid('delete'), false);
    assert.strictEqual(isDeleteConfirmationValid('Delete'), false);
    assert.strictEqual(isDeleteConfirmationValid('dElEtE'), false);
  });

  it('rejects empty input or arbitrary text', () => {
    assert.strictEqual(isDeleteConfirmationValid(''), false);
    assert.strictEqual(isDeleteConfirmationValid('   '), false);
    assert.strictEqual(isDeleteConfirmationValid('REMOVE'), false);
    assert.strictEqual(isDeleteConfirmationValid('CONFIRM'), false);
    assert.strictEqual(isDeleteConfirmationValid('YES'), false);
  });
});

describe('Account Service - Erased Items Inventory', () => {
  it('covers all critical user and relational data entities', () => {
    assert.ok(ACCOUNT_DELETION_ERASED_ITEMS.length >= 7);
    const combined = ACCOUNT_DELETION_ERASED_ITEMS.join(' ').toLowerCase();
    assert.ok(combined.includes('profile'));
    assert.ok(combined.includes('project'));
    assert.ok(combined.includes('log'));
    assert.ok(combined.includes('milestone'));
    assert.ok(combined.includes('streak'));
    assert.ok(combined.includes('badge') || combined.includes('achievement'));
    assert.ok(combined.includes('consent'));
  });
});

describe('Account Service - Error Mapping & Retry Logic', () => {
  it('maps offline / network errors to clear retry message and marks isRetryable=true', () => {
    const offlineErr = new Error('Network request failed');
    const result = mapDeleteAccountError(offlineErr);
    assert.strictEqual(result.message, DELETE_ACCOUNT_RETRY_MESSAGE);
    assert.strictEqual(result.isRetryable, true);
  });

  it('maps 500 edge function errors to retry message with account intact assurance', () => {
    const serverErr = {
      message: 'Edge Function returned a non-2xx status code',
      error: 'RELATIONAL_CLEANUP_FAILED',
      status: 500,
    };
    const result = mapDeleteAccountError(serverErr);
    assert.strictEqual(result.message, DELETE_ACCOUNT_RETRY_MESSAGE);
    assert.strictEqual(result.isRetryable, true);
  });

  it('maps 401 unauthenticated / token expired errors to non-retryable message', () => {
    const authErr = {
      message: 'UNAUTHORIZED_INVALID_TOKEN',
      status: 401,
    };
    const result = mapDeleteAccountError(authErr);
    assert.strictEqual(result.message, DELETE_ACCOUNT_SESSION_EXPIRED_MESSAGE);
    assert.strictEqual(result.isRetryable, false);
  });

  it('safely handles null or undefined errors with retryable fallback', () => {
    const result = mapDeleteAccountError(null);
    assert.strictEqual(result.message, DELETE_ACCOUNT_RETRY_MESSAGE);
    assert.strictEqual(result.isRetryable, true);
  });
});

describe('Account Service - executeDeleteAccount Workflow', () => {
  it('calls edge function, signs out locally on 200 success, and returns success', async () => {
    let invokedFunction = '';
    let invokedOptions: unknown = null;
    let localSignOutCalled = false;

    const mockSupabase = {
      functions: {
        invoke: async (name: string, options?: unknown) => {
          invokedFunction = name;
          invokedOptions = options;
          return { data: { success: true }, error: null };
        },
      },
      auth: {
        signOut: async (opts?: { scope?: string }) => {
          if (opts?.scope === 'local') {
            localSignOutCalled = true;
          }
          return { error: null };
        },
      },
    } as unknown as SupabaseClient;

    const res = await executeDeleteAccount(mockSupabase);
    assert.strictEqual(res.success, true);
    assert.strictEqual(invokedFunction, 'delete-account');
    assert.deepStrictEqual(invokedOptions, { method: 'POST' });
    assert.strictEqual(localSignOutCalled, true, 'Must clear local auth session on success');
  });

  it('does NOT sign out locally if edge function fails, preserving account intact', async () => {
    let localSignOutCalled = false;

    const mockSupabase = {
      functions: {
        invoke: async () => ({
          data: null,
          error: { message: 'Failed to fetch', status: 500 },
        }),
      },
      auth: {
        signOut: async () => {
          localSignOutCalled = true;
          return { error: null };
        },
      },
    } as unknown as SupabaseClient;

    const res = await executeDeleteAccount(mockSupabase);
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.error, DELETE_ACCOUNT_RETRY_MESSAGE);
    assert.strictEqual(res.isRetryable, true);
    assert.strictEqual(localSignOutCalled, false, 'Should not sign out if deletion failed');
  });
});
