import { SecureStoreAdapter } from './secure-storage';

const PENDING_OAUTH_CONSENT_KEY = 'app_steps_pending_oauth_consent';

export async function setPendingOAuthConsent(pending: boolean): Promise<void> {
  if (pending) {
    await SecureStoreAdapter.setItem(PENDING_OAUTH_CONSENT_KEY, 'true');
  } else {
    await SecureStoreAdapter.removeItem(PENDING_OAUTH_CONSENT_KEY);
  }
}

export async function getPendingOAuthConsent(): Promise<boolean> {
  const val = await SecureStoreAdapter.getItem(PENDING_OAUTH_CONSENT_KEY);
  return val === 'true';
}

export async function clearPendingOAuthConsent(): Promise<void> {
  await SecureStoreAdapter.removeItem(PENDING_OAUTH_CONSENT_KEY);
}
