import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Button, Input } from '../../src/components/ui';
import { useAuth } from '../../src/features/auth';
import { supabase } from '../../src/lib/supabase';
import { theme } from '../../src/theme';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { user } = useAuth();

  const emailParam = typeof params.email === 'string' ? params.email.trim().toLowerCase() : '';
  const targetEmail = emailParam || (user?.email ? user.email.trim().toLowerCase() : '');

  const [otpCode, setOtpCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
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

  const handleVerifyOtp = async () => {
    setErrorMessage(null);
    setStatusMessage(null);

    const token = otpCode.trim();
    if (token.length !== 6) {
      setErrorMessage('Please enter the full 6-digit verification code.');
      return;
    }

    if (!targetEmail) {
      setErrorMessage('No email address found. Please return to sign in or sign up.');
      return;
    }

    setIsVerifying(true);

    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: targetEmail,
        token,
        type: 'signup',
      });

      if (error) {
        setErrorMessage(error.message);
        setIsVerifying(false);
        return;
      }

      if (data.session) {
        setStatusMessage('Email verified successfully! Opening App Steps...');
        router.replace('/');
      } else {
        router.replace({
          pathname: '/(auth)/sign-in',
          params: { email: targetEmail },
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error verifying confirmation code.';
      setErrorMessage(msg);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResendCode = async () => {
    if (!targetEmail) {
      setErrorMessage('No email address found. Please return to sign in.');
      return;
    }

    if (cooldown > 0) return;

    setIsResending(true);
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
          setErrorMessage('Please wait a moment before requesting another verification code.');
        } else {
          setErrorMessage(error.message);
        }
      } else {
        setCooldown(60);
        setStatusMessage(`Verification code sent to ${targetEmail}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error resending verification code.';
      setErrorMessage(msg);
    } finally {
      setIsResending(false);
    }
  };

  const handleBackToSignIn = () => {
    router.replace({
      pathname: '/(auth)/sign-in',
      params: targetEmail ? { email: targetEmail } : {},
    });
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.iconContainer}>
            <Text style={styles.icon}>✉️</Text>
          </View>

          <Text style={styles.title}>Enter Verification Code</Text>
          <Text style={styles.subtitle}>
            We sent a 6-digit confirmation code to:
          </Text>
          <Text style={styles.emailText}>{targetEmail || 'your email'}</Text>

          <Text style={styles.instructions}>
            Enter the 6-digit code below to confirm your account and get started.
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

          <View style={styles.otpInputContainer}>
            <Input
              label="6-Digit Code"
              placeholder="123456"
              value={otpCode}
              onChangeText={(text) => setOtpCode(text.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              maxLength={6}
              style={styles.otpInput}
              autoFocus
            />
          </View>

          <View style={styles.actions}>
            <Button
              title="Verify Code"
              variant="primary"
              onPress={handleVerifyOtp}
              isLoading={isVerifying}
              disabled={otpCode.trim().length !== 6 || isVerifying}
              style={styles.actionBtn}
            />

            <Button
              title={cooldown > 0 ? `Resend Code (${cooldown}s)` : 'Resend Code'}
              variant="outline"
              onPress={handleResendCode}
              disabled={isResending || cooldown > 0 || !targetEmail}
              isLoading={isResending}
              style={styles.actionBtn}
            />

            <Button
              title="Back to Sign In"
              variant="secondary"
              onPress={handleBackToSignIn}
              disabled={isVerifying || isResending}
              style={styles.actionBtn}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  keyboardView: {
    flex: 1,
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
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.xl,
    paddingHorizontal: theme.spacing.md,
  },
  otpInputContainer: {
    width: '100%',
    marginBottom: theme.spacing.lg,
  },
  otpInput: {
    textAlign: 'center',
    fontSize: theme.fontSize.title,
    fontWeight: theme.fontWeight.bold,
    letterSpacing: 8,
    height: 56,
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
    marginTop: theme.spacing.md,
    gap: theme.spacing.sm + 2,
  },
  actionBtn: {
    width: '100%',
    marginVertical: 0,
  },
});
