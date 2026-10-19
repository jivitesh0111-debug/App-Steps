import React, { createContext, useContext, useEffect, useState, useMemo } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { getPendingOAuthConsent, clearPendingOAuthConsent } from '../../lib/consent-storage';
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

  const isLoading = isAuthLoading || isProfileLoading;

  const fetchProfileAndConsent = async (userId: string) => {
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
    } catch (err) {
      console.warn('[Auth] Exception fetching profile:', err);
    }
  };

  useEffect(() => {
    let isMounted = true;

    // Fetch initial session
    supabase.auth.getSession().then(async ({ data: { session: initialSession } }) => {
      if (!isMounted) return;
      setSession(initialSession);
      setUser(initialSession?.user ?? null);
      if (initialSession?.user) {
        setIsProfileLoading(true);
        try {
          await fetchProfileAndConsent(initialSession.user.id);
        } finally {
          if (isMounted) {
            setIsProfileLoading(false);
            setIsAuthLoading(false);
          }
        }
      } else {
        if (isMounted) {
          setIsProfileLoading(false);
          setIsAuthLoading(false);
        }
      }
    });

    // Subscribe to auth state updates
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, currentSession) => {
        if (!isMounted) return;

        const nextUser = currentSession?.user ?? null;
        setSession(currentSession);
        setUser(nextUser);

        if (nextUser) {
          // When a user signs in or completes OAuth, do NOT allow route guards
          // to evaluate consent status until BOTH any pending consent submission
          // (accept_terms) AND the initial profile fetch have completed.
          setIsProfileLoading(true);
          try {
            await fetchProfileAndConsent(nextUser.id);
          } finally {
            if (isMounted) {
              setIsProfileLoading(false);
            }
          }
        } else {
          setProfile(null);
          setIsProfileLoading(false);
        }

        if (isMounted) {
          setIsAuthLoading(false);
        }
      }
    );

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const refreshProfile = React.useCallback(async () => {
    if (user) {
      setIsProfileLoading(true);
      try {
        await fetchProfileAndConsent(user.id);
      } finally {
        setIsProfileLoading(false);
      }
    }
  }, [user]);

  const signOut = React.useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('[Auth] Error signing out:', err);
    } finally {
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
