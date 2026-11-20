import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { AuthProvider, useAuth } from '../src/features/auth';
import { Button } from '../src/components/ui';
import { OfflineBanner } from '../src/components';
import { theme } from '../src/theme';

// Keep the native splash screen visible while initial session and route determination runs
SplashScreen.preventAutoHideAsync().catch(() => {});

function RootLayoutNav() {
  const {
    session,
    user,
    profile,
    isEmailVerified,
    consentRequired,
    isProfileOffline,
    profileState,
    isAuthLoading,
    isProfileLoading,
    refreshProfile,
    signOut,
  } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    // Do NOT allow route guards to evaluate until initial auth check has resolved.
    if (isAuthLoading) return;

    // If profile is still loading on initial cold start without cache, wait until it finishes
    if (!profile && isProfileLoading && !isProfileOffline && profileState === 'loading') return;

    const segs = segments as string[];
    const inAuthGroup = segs[0] === '(auth)';
    const onVerifyEmail = segs[1] === 'verify-email';
    const onConsent = segs[1] === 'consent';
    const onAuthCallback = segs[0] === 'auth' && segs[1] === 'callback';
    const onPrivacy = segs[0] === 'privacy';
    const onTerms = segs[0] === 'terms';
    const isPublicLegal = onPrivacy || onTerms;

    if (!session || !user) {
      if (!inAuthGroup && !onAuthCallback && !isPublicLegal) {
        router.replace('/(auth)/welcome');
      }
    } else if (!isEmailVerified) {
      if (!onVerifyEmail && !isPublicLegal) {
        router.replace('/(auth)/verify-email');
      }
    } else if (consentRequired) {
      // ONLY redirect to consent when explicitly confirmed by the server!
      if (!onConsent && !isPublicLegal) {
        router.replace('/(auth)/consent');
      }
    } else if (session && !profile && (isProfileOffline || profileState === 'offline_error')) {
      // Cold offline start: stay on current screen or let offline retry view render below.
      // NEVER redirect to consent!
    } else {
      if (inAuthGroup || onAuthCallback) {
        router.replace('/');
      }
    }
  }, [
    session,
    user,
    profile,
    isEmailVerified,
    consentRequired,
    isProfileOffline,
    profileState,
    isAuthLoading,
    isProfileLoading,
    segments,
    router,
  ]);

  // Once initial route/auth state is determined, smoothly hide the native splash screen
  useEffect(() => {
    const isReady =
      !isAuthLoading &&
      !(session && !profile && isProfileLoading && !isProfileOffline && profileState === 'loading');

    if (isReady) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isAuthLoading, session, profile, isProfileLoading, isProfileOffline, profileState]);

  // Only render initial full-screen splash before stored session check finishes
  // or during initial cold uncached profile fetch.
  if (isAuthLoading || (session && !profile && isProfileLoading && !isProfileOffline && profileState === 'loading')) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  // Cold offline boot: session exists, no cached profile, and live fetch failed with network/timeout error
  if (session && !profile && (isProfileOffline || profileState === 'offline_error')) {
    return (
      <SafeAreaView style={styles.offlineSafeArea}>
        <OfflineBanner
          isOffline={true}
          hasCachedData={false}
          onRetry={refreshProfile}
          isRetrying={isProfileLoading}
          style={styles.offlineBannerTop}
        />
        <View style={styles.offlineCenter}>
          <Text style={styles.offlineEmoji}>📡</Text>
          <Text style={styles.offlineTitle} maxFontSizeMultiplier={1.3}>
            Unable to Connect
          </Text>
          <Text style={styles.offlineDesc} maxFontSizeMultiplier={1.3}>
            We couldn&rsquo;t connect to the server to load your account. Check your connection and try again.
          </Text>
          <Button
            title={isProfileLoading ? 'Retrying...' : 'Retry Connection'}
            variant="primary"
            onPress={refreshProfile}
            style={styles.offlineBtn}
          />
          <Button
            title="Sign Out"
            variant="outline"
            onPress={signOut}
            style={styles.offlineBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" options={{ animation: 'fade' }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen name="auth/callback" options={{ animation: 'none' }} />
      <Stack.Screen name="account" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="terms" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="privacy" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="projects/new" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="projects/[id]/index" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="projects/[id]/edit" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="projects/[id]/log" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="groups/create" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="groups/join" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="groups/[id]" options={{ animation: 'slide_from_right' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineSafeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  offlineBannerTop: {
    width: '100%',
    borderRadius: 0,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderTopWidth: 0,
  },
  offlineCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.xl,
  },
  offlineEmoji: {
    fontSize: 48,
    marginBottom: theme.spacing.md,
  },
  offlineTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
    textAlign: 'center',
  },
  offlineDesc: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: theme.spacing.xl,
    maxWidth: 320,
  },
  offlineBtn: {
    minWidth: 220,
    marginBottom: theme.spacing.sm,
  },
});
