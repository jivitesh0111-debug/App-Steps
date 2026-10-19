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
import { useRouter } from 'expo-router';
import { Button, Input } from '../../src/components/ui';
import { supabase } from '../../src/lib/supabase';
import { theme } from '../../src/theme';

export default function ForgotPasswordScreen() {
  const router = useRouter();

  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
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

  const validatePassword = (pass: string): string | null => {
    if (/\s/.test(pass)) {
      return 'Password cannot contain spaces.';
    }
    if (pass.length < 8) {
      return 'Password must be at least 8 characters long.';
    }
    return null;
  };

  // Step 1: Send Reset Code
  const handleSendResetCode = async () => {
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    setIsLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail);

      if (error) {
        setErrorMessage(error.message);
      } else {
        setStep(2);
        setCooldown(60);
        setInfoMessage(
          `If an account exists with ${trimmedEmail}, you will receive password reset instructions with a 6-digit code shortly.`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred while sending reset code.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  // Step 2: Resend Code
  const handleResendCode = async () => {
    if (cooldown > 0) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setIsResending(true);

    const trimmedEmail = email.trim().toLowerCase();
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail);

      if (error) {
        const lowerMsg = error.message.toLowerCase();
        if (lowerMsg.includes('rate') || lowerMsg.includes('security') || error.status === 429) {
          setErrorMessage('Please wait a moment before requesting another reset code.');
        } else {
          setErrorMessage(error.message);
        }
      } else {
        setCooldown(60);
        setStatusMessage(`A new 6-digit code has been sent to ${trimmedEmail}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error resending reset code.';
      setErrorMessage(msg);
    } finally {
      setIsResending(false);
    }
  };

  // Step 3: Verify OTP and Reset Password
  const handleResetPassword = async () => {
    setErrorMessage(null);
    setPasswordError(null);
    setStatusMessage(null);

    const trimmedCode = otpCode.trim();
    if (trimmedCode.length !== 6) {
      setErrorMessage('Please enter the full 6-digit reset code.');
      return;
    }

    const pwdErr = validatePassword(newPassword);
    if (pwdErr) {
      setPasswordError(pwdErr);
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsLoading(true);

    const trimmedEmail = email.trim().toLowerCase();

    try {
      // 1. Verify OTP code to obtain an active recovery session if one does not exist
      const { data: sessionData } = await supabase.auth.getSession();
      const hasActiveSession = Boolean(sessionData?.session);

      if (!hasActiveSession) {
        const { error: otpError } = await supabase.auth.verifyOtp({
          email: trimmedEmail,
          token: trimmedCode,
          type: 'recovery',
        });

        if (otpError) {
          setErrorMessage(otpError.message);
          setIsLoading(false);
          return;
        }
      }

      // 2. Update user's password with the authenticated recovery session
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        setErrorMessage(updateError.message);
        setIsLoading(false);
        return;
      }

      // 3. Clear session and redirect to sign in with prefilled email
      await supabase.auth.signOut();
      setStatusMessage('Password reset successfully! Redirecting to sign in...');

      setTimeout(() => {
        router.replace({
          pathname: '/(auth)/sign-in',
          params: { email: trimmedEmail },
        });
      }, 1200);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred while resetting password.';
      setErrorMessage(msg);
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.iconContainer}>
            <Text style={styles.icon}>{step === 1 ? '🔒' : '🔑'}</Text>
          </View>

          <Text style={styles.title}>
            {step === 1 ? 'Reset Password' : 'Create New Password'}
          </Text>

          <Text style={styles.subtitle}>
            {step === 1
              ? 'Enter your registered email address and we will send you a 6-digit reset code.'
              : 'Enter the 6-digit code sent to your email along with your new password.'}
          </Text>

          {infoMessage ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoText}>{infoMessage}</Text>
            </View>
          ) : null}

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

          {step === 1 ? (
            /* STEP 1: Email Entry */
            <View style={styles.stepContainer}>
              <Input
                label="Email Address"
                placeholder="name@example.com"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <View style={styles.buttonStack}>
                <Button
                  title="Send Reset Code"
                  variant="primary"
                  onPress={handleSendResetCode}
                  isLoading={isLoading}
                  style={styles.actionBtn}
                />

                <Button
                  title="Back to Sign In"
                  variant="outline"
                  onPress={() => router.back()}
                  disabled={isLoading}
                  style={styles.actionBtn}
                />
              </View>
            </View>
          ) : (
            /* STEP 2: 6-Digit OTP + New Password */
            <View style={styles.stepContainer}>
              <View style={styles.emailBadge}>
                <Text style={styles.emailBadgeLabel}>Sent to: </Text>
                <Text style={styles.emailBadgeValue}>{email.trim().toLowerCase()}</Text>
              </View>

              <Input
                label="6-Digit Reset Code"
                placeholder="123456"
                value={otpCode}
                onChangeText={(text) => setOtpCode(text.replace(/[^0-9]/g, ''))}
                keyboardType="number-pad"
                maxLength={6}
                style={styles.otpInput}
                autoFocus
              />

              <Input
                label="New Password"
                placeholder="At least 8 characters"
                value={newPassword}
                onChangeText={(text) => {
                  setNewPassword(text);
                  if (passwordError) {
                    if (/\s/.test(text)) {
                      setPasswordError('Password cannot contain spaces.');
                    } else if (text.length < 8) {
                      setPasswordError('Password must be at least 8 characters long.');
                    } else {
                      setPasswordError(null);
                    }
                  }
                }}
                error={passwordError}
                secureTextEntry
              />

              <Input
                label="Confirm New Password"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
              />

              <View style={styles.buttonStack}>
                <Button
                  title="Reset Password"
                  variant="primary"
                  onPress={handleResetPassword}
                  isLoading={isLoading}
                  disabled={isLoading || otpCode.trim().length !== 6}
                  style={styles.actionBtn}
                />

                <Button
                  title={cooldown > 0 ? `Resend Code (${cooldown}s)` : 'Resend Code'}
                  variant="outline"
                  onPress={handleResendCode}
                  disabled={isResending || cooldown > 0}
                  isLoading={isResending}
                  style={styles.actionBtn}
                />

                <Button
                  title="Change Email"
                  variant="secondary"
                  onPress={() => {
                    setStep(1);
                    setOtpCode('');
                    setNewPassword('');
                    setConfirmPassword('');
                    setErrorMessage(null);
                    setInfoMessage(null);
                  }}
                  disabled={isLoading || isResending}
                  style={styles.actionBtn}
                />
              </View>
            </View>
          )}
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
    paddingHorizontal: theme.spacing.xxl,
    paddingVertical: theme.spacing.xxxl,
  },
  iconContainer: {
    width: 72,
    height: 72,
    borderRadius: theme.borderRadius.round,
    backgroundColor: theme.colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.xl,
    alignSelf: 'center',
  },
  icon: {
    fontSize: 34,
  },
  title: {
    fontSize: theme.fontSize.title,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm - 2,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xl,
    lineHeight: 22,
    textAlign: 'center',
  },
  stepContainer: {
    width: '100%',
  },
  emailBadge: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.borderRadius.md,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  emailBadgeLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  emailBadgeValue: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  otpInput: {
    textAlign: 'center',
    fontSize: theme.fontSize.title,
    fontWeight: theme.fontWeight.bold,
    letterSpacing: 8,
    height: 56,
  },
  buttonStack: {
    marginTop: theme.spacing.md,
    gap: theme.spacing.sm + 2,
  },
  actionBtn: {
    width: '100%',
    marginVertical: 0,
  },
  infoBox: {
    backgroundColor: theme.colors.infoBg,
    borderWidth: 1,
    borderColor: theme.colors.infoBorder,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  infoText: {
    color: theme.colors.infoText,
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
  },
  successBox: {
    backgroundColor: theme.colors.successBg,
    borderWidth: 1,
    borderColor: theme.colors.successBorder,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  successText: {
    color: theme.colors.successText,
    fontSize: theme.fontSize.md,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorBox: {
    backgroundColor: theme.colors.errorBg,
    borderWidth: 1,
    borderColor: theme.colors.errorBorder,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  errorText: {
    color: theme.colors.errorText,
    fontSize: theme.fontSize.md,
    lineHeight: 20,
  },
});
