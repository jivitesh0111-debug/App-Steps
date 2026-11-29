/**
 * app/(auth)/verify-email.tsx
 * Production Verification Code entry screen for App Steps:
 * - App Steps Hybrid system: colors.bg, 24dp horizontal padding.
 * - Lilac (#C5A5FF / lilacSoft) verification accent.
 * - Subtle lilacSoft squircle icon container with Feather "mail" outline icon.
 * - 6-box dedicated OtpInput with centered numbers and crisp Lilac active box highlight.
 * - Lilac primary AppButton ("Verify code") with #242424 Ink text.
 * - Bordered neutral Secondary AppButton ("Resend code" with cooldown).
 * - Minimal text link ("Back to Sign In").
 * - Zero emojis.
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
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { AppButton, OtpInput } from '../../src/components/ui';
import { useAuth } from '../../src/features/auth';
import { supabase } from '../../src/lib/supabase';
import { useTheme } from '../../src/context/ThemeContext';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { user } = useAuth();
  const { colors, typography, isDark } = useTheme();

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
        setStatusMessage('Email verified successfully! Setting up your profile...');
        router.replace('/(auth)/setup-profile');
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

    setErrorMessage(null);
    setStatusMessage(null);
    setIsResending(true);

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: targetEmail,
      });

      if (error) {
        const lowerMsg = error.message.toLowerCase();
        if (lowerMsg.includes('rate') || lowerMsg.includes('security') || error.status === 429) {
          setErrorMessage('Please wait a moment before requesting another code.');
        } else {
          setErrorMessage(error.message);
        }
      } else {
        setCooldown(60);
        setStatusMessage(`A new 6-digit confirmation code has been sent to ${targetEmail}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to resend confirmation code.';
      setErrorMessage(msg);
    } finally {
      setIsResending(false);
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
          contentContainerStyle={styles.scrollContainer}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={styles.headerSection}>
            {/* Lilac Accent Icon Squircle */}
            <View
              style={[
                styles.iconSquircle,
                {
                  backgroundColor: colors.lilacSoft,
                  borderColor: isDark ? colors.lilac : 'rgba(197, 165, 255, 0.5)',
                },
              ]}
            >
              <Feather name="mail" size={24} color={isDark ? colors.lilac : '#7239EA'} />
            </View>

            <Text
              style={[
                typography.h1,
                styles.title,
                { color: colors.textPrimary },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              Enter verification code
            </Text>
            <Text
              style={[
                typography.bodyL,
                styles.subtitle,
                { color: colors.textSecondary },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              We sent a 6-digit confirmation code to{' '}
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                {targetEmail || 'your email'}
              </Text>
              . Enter it below to activate your account.
            </Text>
          </View>

          {/* Status Feedback */}
          {statusMessage ? (
            <View style={[styles.successBanner, { backgroundColor: colors.lilacSoft, borderColor: colors.lilac }]}>
              <Feather name="check-circle" size={16} color={isDark ? colors.lilac : '#7239EA'} style={styles.bannerIcon} />
              <Text style={[typography.bodyS, { color: colors.textPrimary, flex: 1, fontWeight: '600' }]}>
                {statusMessage}
              </Text>
            </View>
          ) : null}

          {/* Error Feedback */}
          {errorMessage ? (
            <View style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}>
              <Feather name="alert-circle" size={16} color={colors.coral} style={styles.bannerIcon} />
              <Text style={[typography.bodyS, { color: colors.coral, flex: 1, fontWeight: '500' }]}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {/* Code Input & Actions */}
          <View style={styles.formSection}>
            <Text
              style={[
                typography.bodyS,
                styles.inputLabel,
                { color: colors.textSecondary },
              ]}
            >
              6-Digit Verification Code
            </Text>

            <OtpInput
              value={otpCode}
              onChangeText={setOtpCode}
              accent="lilac"
              error={Boolean(errorMessage)}
              autoFocus
            />

            <AppButton
              title="Verify code"
              variant="lilac"
              size="lg"
              onPress={handleVerifyOtp}
              isLoading={isVerifying}
              disabled={isVerifying || otpCode.trim().length !== 6}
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
