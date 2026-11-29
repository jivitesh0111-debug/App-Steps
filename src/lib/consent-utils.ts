import type { Profile } from '../types';

export type ProfileResolutionState = 'loading' | 'ready' | 'needs_consent' | 'offline_error';

/**
 * Checks whether a user profile has all required consent timestamps and adult attestation.
 */
export function isProfileConsentComplete(p: Profile | null): boolean {
  if (!p) return false;
  return Boolean(
    p.adult_attested_at &&
    p.accepted_terms_at &&
    p.accepted_privacy_at
  );
}

/**
 * Checks whether an authenticated profile requires initial profile setup (claiming unique @username).
 * Returns true only when a profile exists and username is null or empty.
 */
export function needsProfileSetup(p: Profile | null): boolean {
  if (!p) return false;
  return !p.username || p.username.trim() === '';
}

export interface AuthRouteResolutionInput {
  session: unknown | null;
  user: unknown | null;
  isEmailVerified: boolean;
  consentRequired: boolean;
  profile: Profile | null;
  isProfileOffline?: boolean;
  profileState?: ProfileResolutionState;
}

/**
 * Pure decision function determining the appropriate auth destination:
 * 1. Unauthenticated -> /(auth)/welcome
 * 2. Unverified email -> /(auth)/verify-email
 * 3. Missing consent -> /(auth)/consent
 * 4. Verified with username null -> /(auth)/setup-profile
 * 5. Complete -> / (Dashboard)
 */
export function determineAuthRoute(input: AuthRouteResolutionInput): string {
  if (!input.session || !input.user) {
    return '/(auth)/welcome';
  }
  if (!input.isEmailVerified) {
    return '/(auth)/verify-email';
  }
  if (input.consentRequired) {
    return '/(auth)/consent';
  }
  if (needsProfileSetup(input.profile)) {
    return '/(auth)/setup-profile';
  }
  return '/';
}

export interface ProfileResolutionInput {
  serverResponded: boolean;
  serverResponse: Profile | null;
  isNetworkError: boolean;
  cachedProfile: Profile | null;
}

export interface ProfileResolutionResult {
  profile: Profile | null;
  consentRequired: boolean;
  isProfileOffline: boolean;
  profileState: ProfileResolutionState;
}

/**
 * Pure decision function enforcing the strict offline vs missing consent rule.
 * Redirect to "Confirm to Continue" ONLY when the server explicitly confirms
 * profile/consent is missing. NEVER redirect on network error or timeout.
 */
export function resolveProfileAuthState(input: ProfileResolutionInput): ProfileResolutionResult {
  let profile = input.cachedProfile;
  let consentRequired = false;
  let isProfileOffline = false;
  let profileState: ProfileResolutionState = 'loading';

  // 1. Initial hydration from cache
  if (input.cachedProfile) {
    profile = input.cachedProfile;
    if (isProfileConsentComplete(input.cachedProfile)) {
      consentRequired = false;
      profileState = 'ready';
    }
  }

  // 2. Server response / error processing
  if (input.serverResponded) {
    isProfileOffline = false;
    profile = input.serverResponse;
    const hasConsent = isProfileConsentComplete(input.serverResponse);
    if (!hasConsent) {
      consentRequired = true;
      profileState = 'needs_consent';
    } else {
      consentRequired = false;
      profileState = 'ready';
    }
  } else if (input.isNetworkError) {
    isProfileOffline = true;
    // CRITICAL: NEVER overwrite cached profile with null, NEVER set consentRequired = true on network/timeout error
    if (!profile) {
      profileState = 'offline_error';
    } else {
      profileState = 'ready';
    }
  }

  return { profile, consentRequired, isProfileOffline, profileState };
}
