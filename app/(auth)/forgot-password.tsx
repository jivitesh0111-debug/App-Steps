/**
 * app/(auth)/forgot-password.tsx
 * Production Forgot / Reset Password flow for App Steps:
 * - App Steps Hybrid system: colors.bg, 24dp horizontal padding.
 * - Coral (#FF805D / coralSoft) distinct recovery accent.
 * - Subtle coralSoft squircle icon container with Feather "key" or "shield" icon.
 * - Coral input focus rings across all text inputs.
 * - 6-box dedicated OtpInput with centered numbers and crisp Coral active box highlight.
 * - High-contrast Coral primary AppButton ("Send reset code" / "Update password") with #242424 Ink text.
 * - Step 1: "Reset password" -> AppInput for Email -> "Send reset code".
 * - Step 2: "Set a new password" -> 6-box OtpInput + New Password + Confirm New Password -> "Update password".
 * - Resend code with 60s cooldown timer.
 * - Zero emojis anywhere.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { AppButton, AppInput, OtpInput } from '../../src/components/ui';
import { supabase } from '../../src/lib/supabase';
import { useTheme } from '../../src/context/ThemeContext';
import { useErrorScroll } from '../../src/hooks/useErrorScroll';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { colors, typography, isDark } = useTheme();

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
  const { scrollViewRef, registerErrorY, scrollToError } = useErrorScroll(errorMessage);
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
      scrollToError();
      return;
    }

    setIsLoading(true);

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail);

      if (error) {
        setErrorMessage(error.message);
        scrollToError();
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
      scrollToError();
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
        scrollToError();
      } else {
        setCooldown(60);
        setStatusMessage(`A new 6-digit code has been sent to ${trimmedEmail}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error resending reset code.';
      setErrorMessage(msg);
      scrollToError();
    } finally {
      setIsResending(false);
    }
  };

  // Step 2 Completion: Verify OTP and Reset Password
  const handleResetPassword = async () => {
    setErrorMessage(null);
    setPasswordError(null);
    setStatusMessage(null);

    const trimmedCode = otpCode.trim();
    if (trimmedCode.length !== 6) {
      setErrorMessage('Please enter the full 6-digit reset code.');
      scrollToError();
      return;
    }

    const pwdErr = validatePassword(newPassword);
    if (pwdErr) {
      setPasswordError(pwdErr);
      scrollToError();
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      scrollToError();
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
          scrollToError();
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
        scrollToError();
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
      scrollToError();
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['bottom', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.scrollContainer}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header Section with Coral Squircle Icon */}
          <View style={styles.headerSection}>
            <View
              style={[
                styles.iconSquircle,
                {
                  backgroundColor: colors.coralSoft,
                  borderColor: isDark ? colors.coral : 'rgba(255, 128, 93, 0.5)',
                },
              ]}
            >
              <Feather name={step === 1 ? 'key' : 'shield'} size={24} color={colors.coral} />
            </View>

            <Text
              style={[
                typography.h1,
                styles.title,
                { color: colors.textPrimary },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              {step === 1 ? 'Reset password' : 'Set a new password'}
            </Text>
            <Text
              style={[
                typography.bodyL,
                styles.subtitle,
                { color: colors.textSecondary },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              {step === 1
                ? "Enter your registered email address and we'll send you a 6-digit reset code."
                : `Enter the 6-digit code sent to ${email.trim().toLowerCase()} and your new password.`}
            </Text>
          </View>

          {/* Info Banner */}
          {infoMessage ? (
            <View style={[styles.infoBanner, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
              <Feather name="info" size={16} color={colors.textPrimary} style={styles.bannerIcon} />
              <Text style={[typography.bodyS, { color: colors.textPrimary, flex: 1 }]}>
                {infoMessage}
              </Text>
            </View>
          ) : null}

          {/* Success Banner */}
          {statusMessage ? (
            <View style={[styles.successBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}>
              <Feather name="check-circle" size={16} color={colors.coral} style={styles.bannerIcon} />
              <Text style={[typography.bodyS, { color: colors.textPrimary, flex: 1, fontWeight: '600' }]}>
                {statusMessage}
              </Text>
            </View>
          ) : null}

          {/* Error Banner */}
          {errorMessage ? (
            <View
              onLayout={registerErrorY}
              style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}
            >
              <Feather name="alert-circle" size={16} color={colors.coral} style={styles.bannerIcon} />
              <Text style={[typography.bodyS, { color: colors.coral, flex: 1, fontWeight: '500' }]}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {step === 1 ? (
            /* STEP 1: Email Entry */
            <View style={styles.formSection}>
              <AppInput
                label="Email Address"
                placeholder="name@example.com"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                focusAccent="coral"
                autoFocus
              />

              <AppButton
                title="Send reset code"
                variant="coral"
                size="lg"
                onPress={handleSendResetCode}
                isLoading={isLoading}
                style={styles.submitBtn}
              />

              <Pressable
                onPress={() => router.replace('/(auth)/sign-in')}
                accessibilityRole="button"
                accessibilityLabel="Back to Sign In"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.backLinkBtn}
              >
                <Text style={[typography.button, { color: colors.textSecondary }]}>
                  Back to Sign In
                </Text>
              </Pressable>
            </View>
          ) : (
            /* STEP 2: 6-Digit OtpInput + Set New Password */
            <View style={styles.formSection}>
              <Text
                style={[
                  typography.bodyS,
                  styles.inputLabel,
                  { color: colors.textSecondary },
                ]}
              >
                6-Digit Reset Code
              </Text>

              <OtpInput
                value={otpCode}
                onChangeText={setOtpCode}
                accent="coral"
                error={Boolean(errorMessage && !passwordError)}
                autoFocus
              />

              <AppInput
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
                showPasswordToggle
                autoCapitalize="none"
                focusAccent="coral"
              />

              <AppInput
                label="Confirm New Password"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                showPasswordToggle
                autoCapitalize="none"
                focusAccent="coral"
              />

              <AppButton
                title="Update password"
                variant="coral"
                size="lg"
                onPress={handleResetPassword}
                isLoading={isLoading}
                disabled={isLoading || otpCode.trim().length !== 6}
                style={styles.submitBtn}
              />

              <AppButton
                title={isResending ? 'Sending...' : cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
                variant="secondary"
                size="md"
                onPress={handleResendCode}
                disabled={cooldown > 0 || isResending}
                style={styles.resendBtn}
              />

              <Pressable
                onPress={() => router.replace('/(auth)/sign-in')}
                accessibilityRole="button"
                accessibilityLabel="Back to Sign In"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.backLinkBtn}
              >
                <Text style={[typography.button, { color: colors.textSecondary }]}>
                  Back to Sign In
                </Text>
              </Pressable>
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
  },
  keyboardView: {
    flex: 1,
  },
  scrollContainer: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingVertical: 16,
  },
  headerSection: {
    marginBottom: 20,
    marginTop: 8,
  },
  iconSquircle: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    letterSpacing: -0.6,
    marginBottom: 6,
  },
  subtitle: {
    lineHeight: 22,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    gap: 10,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    gap: 10,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    gap: 10,
  },
  bannerIcon: {
    marginTop: 1,
  },
  formSection: {
    gap: 8,
  },
  inputLabel: {
    fontWeight: '600',
    marginBottom: 2,
  },
  submitBtn: {
    marginTop: 8,
  },
  resendBtn: {
    marginTop: 4,
  },
  backLinkBtn: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
});
