import React, { createContext, useContext, useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { Platform } from 'react-native';
import { Session, User } from '@supabase/supabase-js';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '../../lib/supabase';
import { getPendingOAuthConsent, clearPendingOAuthConsent } from '../../lib/consent-storage';
import { clearAllUserCaches } from '../../lib/offlineCache';
import { Profile } from '../../types';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  isLoading: boolean;
  isAuthLoading: boolean;
  isProfileLoading: boolean;
  isEmailVerified: boolean;
  hasConsent: boolean;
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
  refreshProfile: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [isProfileLoading, setIsProfileLoading] = useState<boolean>(false);

  const inFlightFetchRef = useRef<Promise<void> | null>(null);
  const lastFetchedUserIdRef = useRef<string | null>(null);

  const isLoading = isAuthLoading || isProfileLoading;

  const fetchProfileAndConsent = useCallback(async (userId: string) => {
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
          console.warn('[Auth] Error fetching profile:', error.message);
          return;
        }
        setProfile(data);
        lastFetchedUserIdRef.current = userId;
      } catch (err) {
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
          setIsProfileLoading(false);
          setIsAuthLoading(false);
        }
        return;
      }

      // If we already resolved the profile for this exact user, do not toggle
      // isProfileLoading: true -> false again
      if (lastFetchedUserIdRef.current === targetUser.id) {
        if (isMounted) {
          setIsAuthLoading(false);
        }
        return;
      }

      if (isMounted) {
        setIsProfileLoading(true);
      }
      try {
        await fetchProfileAndConsent(targetUser.id);
      } finally {
        if (isMounted) {
          setIsProfileLoading(false);
          setIsAuthLoading(false);
        }
      }
    };

    // Fetch initial session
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
        await fetchProfileAndConsent(user.id);
      } finally {
        setIsProfileLoading(false);
      }
    }
  }, [user, fetchProfileAndConsent]);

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
      setIsProfileLoading(false);
      setIsAuthLoading(false);
    }
  }, []);

  const isEmailVerified = useMemo(() => {
    if (!user) return false;
    // Check Supabase email confirmation timestamp
    return !!user.email_confirmed_at;
  }, [user]);

  const hasConsent = useMemo(() => {
    if (!profile) return false;
    return Boolean(
      profile.adult_attested_at &&
      profile.accepted_terms_at &&
      profile.accepted_privacy_at
    );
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
