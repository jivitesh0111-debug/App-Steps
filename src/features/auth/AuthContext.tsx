import React, { createContext, useContext, useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { Platform } from 'react-native';
import { Session, User } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../../lib/supabase';
import { getPendingOAuthConsent, clearPendingOAuthConsent } from '../../lib/consent-storage';
import { getCachedData, setCachedData, clearAllUserCaches, isNetworkError } from '../../lib/offlineCache';
import { Profile } from '../../types';
import {
  ProfileResolutionState,
  isProfileConsentComplete,
  needsProfileSetup,
} from '../../lib/consent-utils';
import { validateUsername } from '../../lib/avatars';

export type { ProfileResolutionState };
export { isProfileConsentComplete, needsProfileSetup };

export interface AuthContextType {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  isLoading: boolean;
  isAuthLoading: boolean;
  isProfileLoading: boolean;
  isEmailVerified: boolean;
  hasConsent: boolean;
  consentRequired: boolean;
  needsProfileSetup: boolean;
  isProfileOffline: boolean;
  profileState: ProfileResolutionState;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  profile: null,
  isLoading: true,
  isAuthLoading: true,
  isProfileLoading: false,
  isEmailVerified: false,
  hasConsent: false,
  consentRequired: false,
  needsProfileSetup: false,
  isProfileOffline: false,
  profileState: 'loading',
  refreshProfile: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [isProfileLoading, setIsProfileLoading] = useState<boolean>(false);
  const [consentRequired, setConsentRequired] = useState<boolean>(false);
  const [isProfileOffline, setIsProfileOffline] = useState<boolean>(false);
  const [profileState, setProfileState] = useState<ProfileResolutionState>('loading');

  const inFlightFetchRef = useRef<Promise<void> | null>(null);
  const lastFetchedUserIdRef = useRef<string | null>(null);

  const isLoading = isAuthLoading || isProfileLoading;

  const fetchProfileAndConsent = useCallback(async (
    userId: string,
    currentCachedProfile?: Profile | null,
    userMetadata?: Record<string, unknown>
  ) => {
    // If a fetch is already in flight for this user, reuse the exact same promise
    if (inFlightFetchRef.current) {
      return inFlightFetchRef.current;
    }

    const fetchPromise = (async () => {
      try {
        // If user accepted consent prior to OAuth redirect, record it automatically
        const pendingConsent = await getPendingOAuthConsent();
        if (pendingConsent) {
          try {
            await supabase.rpc('accept_terms', {
              p_terms_version: '1.0',
              p_privacy_version: '1.0',
            });
            await clearPendingOAuthConsent();
          } catch (rpcErr) {
            console.warn('[Auth] Error recording pending OAuth consent:', rpcErr);
          }
        }

        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        if (error) {
          if (isNetworkError(error)) {
            setIsProfileOffline(true);
            if (!currentCachedProfile) {
              setProfileState('offline_error');
            }
            return;
          }
          console.warn('[Auth] Error fetching profile:', error.message);
          return;
        }

        let resolvedProfile = data;

        // Sync username from signUp metadata on first session hydration if not yet stored
        if (resolvedProfile && !resolvedProfile.username && typeof userMetadata?.username === 'string') {
          const check = validateUsername(userMetadata.username);
          if (check.valid) {
            try {
              const { data: syncedProfile, error: syncErr } = await supabase.rpc(
                'update_user_profile_identity',
                {
                  p_display_name: resolvedProfile.display_name,
                  p_username: check.normalized,
                  p_avatar_url: resolvedProfile.avatar_url ?? null,
                }
              );
              if (!syncErr && syncedProfile) {
                resolvedProfile = syncedProfile;
              }
            } catch {
              // Best-effort sync; user can claim username on Consent or Profile if taken
            }
          }
        }

        // Explicit server response received
        setIsProfileOffline(false);
        setProfile(resolvedProfile);
        lastFetchedUserIdRef.current = userId;

        const serverHasConsent = isProfileConsentComplete(resolvedProfile);
        if (!serverHasConsent) {
          // Explicit server confirmation: missing profile or missing consent
          setConsentRequired(true);
          setProfileState('needs_consent');
        } else {
          setConsentRequired(false);
          setProfileState('ready');
          if (resolvedProfile) {
            await setCachedData(`profile_${userId}`, resolvedProfile);
          }
        }
      } catch (err: unknown) {
        if (isNetworkError(err)) {
          setIsProfileOffline(true);
          if (!currentCachedProfile) {
            setProfileState('offline_error');
          }
          return;
        }
        console.warn('[Auth] Exception fetching profile:', err);
      } finally {
        inFlightFetchRef.current = null;
      }
    })();

    inFlightFetchRef.current = fetchPromise;
    return fetchPromise;
  }, []);

  useEffect(() => {
    let isMounted = true;

    const syncSessionUser = async (targetUser: User | null) => {
      if (!targetUser) {
        if (isMounted) {
          lastFetchedUserIdRef.current = null;
          setProfile(null);
          setConsentRequired(false);
          setIsProfileOffline(false);
          setProfileState('ready');
          setIsProfileLoading(false);
          setIsAuthLoading(false);
        }
        return;
      }

      // Step a: Immediately hydrate from cache if available (<500ms startup)
      let cachedProfile: Profile | null = null;
      try {
        const cached = await getCachedData<Profile>(`profile_${targetUser.id}`);
        if (cached?.data && isMounted) {
          cachedProfile = cached.data;
          setProfile(cached.data);
          if (isProfileConsentComplete(cached.data)) {
            setConsentRequired(false);
            setProfileState('ready');
          }
          // Immediately unblock initial loader so app opens straight to dashboard offline
          setIsProfileLoading(false);
          setIsAuthLoading(false);
        }
      } catch (cacheErr) {
        console.warn('[Auth] Error reading cached profile:', cacheErr);
      }

      // If we already resolved the profile for this exact user and no cache was loaded, avoid redundant fetches
      if (lastFetchedUserIdRef.current === targetUser.id && !cachedProfile) {
        if (isMounted) {
          setIsAuthLoading(false);
        }
        return;
      }

      // Step b & c: Background live fetch with strict offline-vs-missing-consent handling
      if (!cachedProfile && isMounted) {
        setIsProfileLoading(true);
      }

      try {
        await fetchProfileAndConsent(targetUser.id, cachedProfile, targetUser.user_metadata);
      } finally {
        if (isMounted) {
          setIsProfileLoading(false);
          setIsAuthLoading(false);
        }
      }
    };

    // Fetch initial session from SecureStore
    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      if (!isMounted) return;
      setSession(initialSession);
      const initialUser = initialSession?.user ?? null;
      setUser(initialUser);
      syncSessionUser(initialUser);
    });

    // Subscribe to auth state updates
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, currentSession) => {
        if (!isMounted) return;

        const nextUser = currentSession?.user ?? null;
        setSession(currentSession);
        setUser(nextUser);

        if (nextUser) {
          await syncSessionUser(nextUser);
        } else {
          lastFetchedUserIdRef.current = null;
          setProfile(null);
          setConsentRequired(false);
          setIsProfileOffline(false);
          setProfileState('ready');
          setIsProfileLoading(false);
          setIsAuthLoading(false);
        }
      }
    );

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfileAndConsent]);

  const refreshProfile = useCallback(async () => {
    if (user) {
      lastFetchedUserIdRef.current = null;
      setIsProfileLoading(true);
      try {
        await fetchProfileAndConsent(user.id, profile, user.user_metadata);
      } finally {
        setIsProfileLoading(false);
      }
    }
  }, [user, profile, fetchProfileAndConsent]);

  const signOut = useCallback(async () => {
    try {
      WebBrowser.dismissAuthSession();
      if (Platform.OS === 'android') {
        await WebBrowser.coolDownAsync();
      }
    } catch {
      // Ignore
    }
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('[Auth] Error signing out:', err);
    } finally {
      await clearAllUserCaches().catch(() => {});
      lastFetchedUserIdRef.current = null;
      setSession(null);
      setUser(null);
      setProfile(null);
      setConsentRequired(false);
      setIsProfileOffline(false);
      setProfileState('loading');
      setIsProfileLoading(false);
      setIsAuthLoading(false);
    }
  }, []);

  const isEmailVerified = useMemo(() => {
    if (!user) return false;
    return !!user.email_confirmed_at;
  }, [user]);

  const hasConsent = useMemo(() => {
    return isProfileConsentComplete(profile);
  }, [profile]);

  const profileNeedsSetup = useMemo(() => {
    return needsProfileSetup(profile);
  }, [profile]);

  const value = useMemo(
    () => ({
      session,
      user,
      profile,
      isLoading,
      isAuthLoading,
      isProfileLoading,
      isEmailVerified,
      hasConsent,
      consentRequired,
      needsProfileSetup: profileNeedsSetup,
      isProfileOffline,
      profileState,
      refreshProfile,
      signOut,
    }),
    [
      session,
      user,
      profile,
      isLoading,
      isAuthLoading,
      isProfileLoading,
      isEmailVerified,
      hasConsent,
      consentRequired,
      profileNeedsSetup,
      isProfileOffline,
      profileState,
      refreshProfile,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
