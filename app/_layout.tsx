import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { Feather } from '@expo/vector-icons';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { AuthProvider, useAuth, needsProfileSetup } from '../src/features/auth';
import { ThemeProvider, useTheme } from '../src/context/ThemeContext';
import { AppButton } from '../src/components/ui/AppButton';
import { OfflineBanner, LaunchTransition } from '../src/components';

// Keep native splash screen visible while fonts, session, and route determination run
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
  const { isDark, colors, typography } = useTheme();
  const segments = useSegments();
  const router = useRouter();

  // Load Plus Jakarta Sans font weights
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  const fontsReady = fontsLoaded || Boolean(fontError);

  useEffect(() => {
    // Do NOT allow route guards to evaluate until initial auth check has resolved.
    if (isAuthLoading) return;

    // If profile is still loading on initial cold start without cache, wait until it finishes
    if (!profile && isProfileLoading && !isProfileOffline && profileState === 'loading') return;

    const segs = segments as string[];
    const inAuthGroup = segs[0] === '(auth)';
    const onVerifyEmail = segs[1] === 'verify-email';
    const onConsent = segs[1] === 'consent';
    const onSetupProfile = segs[1] === 'setup-profile';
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
    } else if (needsProfileSetup(profile)) {
      // Route verified users who have not yet claimed their @username to setup-profile
      if (!onSetupProfile && !isPublicLegal) {
        router.replace('/(auth)/setup-profile');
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

  const isAppReady =
    fontsReady &&
    !isAuthLoading &&
    !(session && !profile && isProfileLoading && !isProfileOffline && profileState === 'loading');

  // Once fonts are ready, smoothly hide the native splash screen so LaunchTransition takes over
  useEffect(() => {
    if (fontsReady) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsReady]);

  // Loading state before fonts or initial auth resolve
  if (!fontsReady) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ActivityIndicator size="large" color={colors.blue} />
      </View>
    );
  }

  // Cold offline boot: session exists, no cached profile, and live fetch failed with network/timeout error
  if (session && !profile && (isProfileOffline || profileState === 'offline_error')) {
    return (
      <SafeAreaView style={[styles.offlineSafeArea, { backgroundColor: colors.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <OfflineBanner
          isOffline={true}
          hasCachedData={false}
          onRetry={refreshProfile}
          isRetrying={isProfileLoading}
          style={styles.offlineBannerTop}
        />
        <View style={styles.offlineCenter}>
          <Feather name="wifi-off" size={48} color={colors.textSecondary} style={{ marginBottom: 16 }} />
          <Text
            style={[
              styles.offlineTitle,
              typography.h2,
              { color: colors.textPrimary },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            Unable to Connect
          </Text>
          <Text
            style={[
              styles.offlineDesc,
              typography.bodyL,
              { color: colors.textSecondary },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            We couldn&rsquo;t connect to the server to load your account. Check your connection and try again.
          </Text>
          <AppButton
            title={isProfileLoading ? 'Retrying...' : 'Retry Connection'}
            variant="primary"
            onPress={refreshProfile}
            style={styles.offlineBtn}
          />
          <AppButton
            title="Sign Out"
            variant="secondary"
            onPress={signOut}
            style={styles.offlineBtn}
          />
        </View>
        <LaunchTransition isReady={true} />
      </SafeAreaView>
    );
  }

  return (
    <View style={[styles.rootContainer, { backgroundColor: colors.bg }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="projects/index" options={{ animation: 'fade' }} />
        <Stack.Screen name="groups/index" options={{ animation: 'fade' }} />
        <Stack.Screen name="account" options={{ animation: 'fade' }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="auth/callback" options={{ animation: 'none', contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="terms" options={{ animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="privacy" options={{ animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="projects/new" options={{ animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="projects/[id]/index" options={{ animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="projects/[id]/edit" options={{ animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="projects/[id]/log" options={{ animation: 'slide_from_bottom', contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="groups/create" options={{ animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="groups/join" options={{ animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="groups/[id]" options={{ animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }} />
        <Stack.Screen name="permissions" options={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: colors.bg } }} />
      </Stack>
      <LaunchTransition isReady={isAppReady} />
    </View>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RootLayoutNav />
      </AuthProvider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineSafeArea: {
    flex: 1,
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
    padding: 24,
  },
  offlineEmoji: {
    fontSize: 48,
    marginBottom: 16,
  },
  offlineTitle: {
    marginBottom: 8,
    textAlign: 'center',
  },
  offlineDesc: {
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 24,
    maxWidth: 320,
  },
  offlineBtn: {
    minWidth: 220,
    marginBottom: 12,
  },
});
