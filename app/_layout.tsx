import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { AuthProvider, useAuth } from '../src/features/auth';

function RootLayoutNav() {
  const { session, user, isEmailVerified, hasConsent, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const segs = segments as string[];
    const inAuthGroup = segs[0] === '(auth)';
    const onVerifyEmail = segs[1] === 'verify-email';
    const onConsent = segs[1] === 'consent';

    if (!session || !user) {
      if (!inAuthGroup) {
        router.replace('/(auth)/welcome');
      }
    } else if (!isEmailVerified) {
      if (!onVerifyEmail) {
        router.replace('/(auth)/verify-email');
      }
    } else if (!hasConsent) {
      if (!onConsent) {
        router.replace('/(auth)/consent');
      }
    } else {
      if (inAuthGroup) {
        router.replace('/');
      }
    }
  }, [session, user, isEmailVerified, hasConsent, isLoading, segments, router]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#0284c7" />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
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
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
