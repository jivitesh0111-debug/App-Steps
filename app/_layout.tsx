import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { AuthProvider, useAuth } from '../src/features/auth';
import { theme } from '../src/theme';

function RootLayoutNav() {
  const { session, user, isEmailVerified, hasConsent, isLoading, isAuthLoading, isProfileLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    // Do NOT allow route guards to evaluate consent status until BOTH any
    // pending consent submission (accept_terms) AND the initial profile fetch
    // from public.profiles have completed.
    if (isLoading || isProfileLoading) return;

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
    } else if (!hasConsent) {
      if (!onConsent && !isPublicLegal) {
        router.replace('/(auth)/consent');
      }
    } else {
      if (inAuthGroup || onAuthCallback) {
        router.replace('/');
      }
    }
  }, [session, user, isEmailVerified, hasConsent, isLoading, isProfileLoading, segments, router]);

  // Only render initial full-screen splash before stored session check finishes.
  // Once the navigator is active, never unmount <Stack> during transitions.
  if (isAuthLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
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
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
