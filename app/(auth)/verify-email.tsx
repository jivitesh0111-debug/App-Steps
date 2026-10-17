import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Button } from '../../src/components/ui';
import { useAuth } from '../../src/features/auth';
import { supabase } from '../../src/lib/supabase';
import { theme } from '../../src/theme';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { user, signOut } = useAuth();

  const emailParam = typeof params.email === 'string' ? params.email.trim().toLowerCase() : '';
  const targetEmail = emailParam || (user?.email ? user.email.trim().toLowerCase() : '');

  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = setInterval(() => {
      setCooldown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldown]);

  const handleResendEmail = async () => {
    if (!targetEmail) {
      setErrorMessage('No email address found. Please return to sign in.');
      return;
    }

    if (cooldown > 0) return;

    setIsLoading(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: targetEmail,
      });

      if (error) {
        const lowerMsg = error.message.toLowerCase();
        if (lowerMsg.includes('rate') || lowerMsg.includes('security') || error.status === 429) {
          setErrorMessage('Please wait a moment before requesting another verification email.');
        } else {
          setErrorMessage(error.message);
        }
      } else {
        setCooldown(60);
        setStatusMessage(`Verification email sent to ${targetEmail}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error resending verification email.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifiedSignIn = () => {
    router.replace({
      pathname: '/(auth)/sign-in',
      params: targetEmail ? { email: targetEmail } : {},
    });
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch {
      // ignore
    }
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
        <Text style={styles.emailText}>{targetEmail || 'your email'}</Text>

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
            title="I've verified, sign in"
            variant="primary"
            onPress={handleVerifiedSignIn}
          />

          <Button
            title={cooldown > 0 ? `Resend email (${cooldown}s)` : 'Resend Verification Email'}
            variant="outline"
            onPress={handleResendEmail}
            disabled={isLoading || cooldown > 0 || !targetEmail}
            isLoading={isLoading}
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
    backgroundColor: theme.colors.background,
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: theme.spacing.xxl,
    paddingVertical: theme.spacing.xxxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: theme.borderRadius.round,
    backgroundColor: theme.colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.xl,
  },
  icon: {
    fontSize: 40,
  },
  title: {
    fontSize: theme.fontSize.title,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  emailText: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    marginVertical: theme.spacing.sm - 2,
    textAlign: 'center',
  },
  instructions: {
    fontSize: theme.fontSize.md,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginVertical: theme.spacing.lg,
    paddingHorizontal: theme.spacing.md,
  },
  successBox: {
    backgroundColor: theme.colors.successBg,
    borderWidth: 1,
    borderColor: theme.colors.successBorder,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginVertical: theme.spacing.sm + 2,
    width: '100%',
  },
  successText: {
    color: theme.colors.successText,
    fontSize: theme.fontSize.md,
    textAlign: 'center',
  },
  errorBox: {
    backgroundColor: theme.colors.errorBg,
    borderWidth: 1,
    borderColor: theme.colors.errorBorder,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginVertical: theme.spacing.sm + 2,
    width: '100%',
  },
  errorText: {
    color: theme.colors.errorText,
    fontSize: theme.fontSize.md,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    marginTop: theme.spacing.xl,
  },
});
