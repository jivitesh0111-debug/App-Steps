import React, { useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '../../src/components/ui';
import { useAuth } from '../../src/features/auth';
import { supabase } from '../../src/lib/supabase';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();

  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleCheckVerification = async () => {
    setIsLoading(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error) {
        setErrorMessage(error.message);
        setIsLoading(false);
        return;
      }

      if (data.user?.email_confirmed_at) {
        setStatusMessage('Email verified successfully! Redirecting...');
        setTimeout(() => {
          router.replace('/');
        }, 1000);
      } else {
        setErrorMessage('Email has not been verified yet. Please check your inbox and click the verification link.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error refreshing verification status.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendEmail = async () => {
    if (!user?.email) {
      setErrorMessage('User email not found. Please sign in again.');
      return;
    }

    setIsLoading(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: user.email,
      });

      if (error) {
        setErrorMessage(error.message);
      } else {
        setStatusMessage(`A new verification link has been sent to ${user.email}.`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error resending email.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace('/(auth)/welcome');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.iconContainer}>
          <Text style={styles.icon}>✉️</Text>
        </View>

        <Text style={styles.title}>Check Your Inbox</Text>
        <Text style={styles.subtitle}>
          We sent a verification link to:
        </Text>
        <Text style={styles.emailText}>{user?.email ?? 'your email'}</Text>

        <Text style={styles.instructions}>
          Email verification is required before you can create projects, log daily progress, or join challenge groups.
        </Text>

        {statusMessage ? (
          <View style={styles.successBox}>
            <Text style={styles.successText}>{statusMessage}</Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          <Button
            title="I've Verified My Email"
            variant="primary"
            onPress={handleCheckVerification}
            isLoading={isLoading}
          />

          <Button
            title="Resend Verification Email"
            variant="outline"
            onPress={handleResendEmail}
            disabled={isLoading}
          />

          <Button
            title="Sign Out"
            variant="secondary"
            onPress={handleSignOut}
            disabled={isLoading}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#f0f9ff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  icon: {
    fontSize: 40,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    color: '#64748b',
    textAlign: 'center',
  },
  emailText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0284c7',
    marginVertical: 6,
    textAlign: 'center',
  },
  instructions: {
    fontSize: 14,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 20,
    marginVertical: 16,
    paddingHorizontal: 12,
  },
  successBox: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: 8,
    padding: 12,
    marginVertical: 10,
    width: '100%',
  },
  successText: {
    color: '#15803d',
    fontSize: 14,
    textAlign: 'center',
  },
  errorBox: {
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 8,
    padding: 12,
    marginVertical: 10,
    width: '100%',
  },
  errorText: {
    color: '#b91c1c',
    fontSize: 14,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    marginTop: 20,
  },
});
