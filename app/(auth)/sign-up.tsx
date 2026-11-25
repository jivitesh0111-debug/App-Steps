/**
 * app/(auth)/sign-up.tsx
 * Production Sign-Up screen for App Steps:
 * - 24dp horizontal padding with clean vertical rhythm.
 * - AppInput (56dp minHeight, 16dp radii, focus/error states, password toggle).
 * - AppCheckbox (accessible >= 48dp interactive rows, Acid Lime #C6F36B checked state).
 * - Official GoogleIcon & GitHubIcon SVGs.
 * - Zero emojis, clean production attestation copy (stripped beta wording).
 * - AppButton (Acid Lime #C6F36B with #242424 Ink text).
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { AppButton, AppInput, AppCheckbox, GoogleIcon, GitHubIcon, UsernameInput } from '../../src/components/ui';
import { supabase } from '../../src/lib/supabase';
import { signInWithOAuth } from '../../src/lib/oauth';
import { setPendingOAuthConsent, clearPendingOAuthConsent } from '../../src/lib/consent-storage';
import { validateUsername } from '../../src/lib/avatars';
import { GOOGLE_LOGIN_ENABLED } from '../../src/config';
import { useTheme } from '../../src/context/ThemeContext';

export default function SignUpScreen() {
  const router = useRouter();
  const { colors, typography, isDark, reduceMotion } = useTheme();
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [isUsernameAvailable, setIsUsernameAvailable] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adultAttested, setAdultAttested] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  const canProceed = adultAttested && termsAccepted;

  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [existingAccountEmail, setExistingAccountEmail] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [oauthLoadingProvider, setOauthLoadingProvider] = useState<'google' | 'github' | null>(null);

  const [fadeAnim] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  const [slideAnim] = useState(() => new Animated.Value(reduceMotion ? 0 : 12));

  useEffect(() => {
    if (reduceMotion) return;

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 320,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, slideAnim, reduceMotion]);

  const showError = (msg: string | null) => {
    setErrorMessage(msg);
    if (msg) {
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    }
  };

  useEffect(() => {
    if (errorMessage) {
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [errorMessage]);

  const validatePassword = (pass: string): string | null => {
    if (/\s/.test(pass)) {
      return 'Password cannot contain spaces.';
    }
    if (pass.length < 8) {
      return 'Password must be at least 8 characters long.';
    }
    return null;
  };

  const handleSignUp = async () => {
    setPasswordError(null);
    setConfirmPasswordError(null);
    setErrorMessage(null);
    setExistingAccountEmail(null);

    const trimmedName = displayName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 32) {
      showError('Display name must be between 2 and 32 characters.');
      return;
    }

    const usernameValidation = validateUsername(username);
    if (!usernameValidation.valid) {
      showError(usernameValidation.error || 'Please enter a valid @username.');
      return;
    }

    if (!isUsernameAvailable) {
      showError('Please choose an available @username.');
      return;
    }

    if (!trimmedEmail.includes('@') || !trimmedEmail.includes('.')) {
      showError('Please enter a valid email address.');
      return;
    }

    const pwdErr = validatePassword(password);
    if (pwdErr) {
      setPasswordError(pwdErr);
      return;
    }

    if (password !== confirmPassword) {
      setConfirmPasswordError('Passwords do not match.');
      return;
    }

    if (!adultAttested) {
      showError('You must attest that you are 18 years of age or older to participate.');
      return;
    }

    if (!termsAccepted) {
      showError('You must accept the Terms of Service and Privacy Notice.');
      return;
    }

    setIsLoading(true);

    try {
      const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            display_name: trimmedName,
            username: usernameValidation.normalized,
            timezone_name: userTimezone,
            consent_confirmed: true,
          },
        },
      });

      if (error) {
        showError(error.message);
        setIsLoading(false);
        return;
      }

      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setExistingAccountEmail(trimmedEmail);
        showError('An account with this email already exists. Please sign in or reset your password.');
        setIsLoading(false);
        return;
      }

      if (data.user) {
        if (!data.user.email_confirmed_at) {
          router.replace({
            pathname: '/(auth)/verify-email',
            params: { email: trimmedEmail },
          });
        } else {
          router.replace('/');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An unexpected error occurred.';
      showError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOAuth = async (provider: 'google' | 'github') => {
    if (!canProceed) return;

    setErrorMessage(null);
    setOauthLoadingProvider(provider);

    try {
      await setPendingOAuthConsent(true);
      const res = await signInWithOAuth(provider);
      if (res.error) {
        await clearPendingOAuthConsent();
        showError(res.error);
      } else if (res.cancelled) {
        await clearPendingOAuthConsent();
      }
    } catch (err: unknown) {
      await clearPendingOAuthConsent();
      const msg = err instanceof Error ? err.message : 'An error occurred during social registration.';
      showError(msg);
    } finally {
      setOauthLoadingProvider(null);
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
          <Animated.View
            style={[
              styles.animatedContent,
              {
                opacity: fadeAnim,
                transform: [{ translateY: slideAnim }],
              },
            ]}
          >
            {/* Header */}
            <View style={styles.headerSection}>
              <Text
                style={[
                  typography.h1,
                  styles.title,
                  { color: colors.textPrimary },
                ]}
                maxFontSizeMultiplier={1.2}
              >
                Join App Steps
              </Text>
              <Text
                style={[
                  typography.bodyL,
                  styles.subtitle,
                  { color: colors.textSecondary },
                ]}
                maxFontSizeMultiplier={1.2}
              >
                Create an account to start tracking your 15-day or 30-day challenge.
              </Text>
            </View>

            {/* Error Banner */}
            {errorMessage ? (
              <View style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}>
                <Feather name="alert-circle" size={16} color={colors.coral} style={styles.errorIcon} />
                <View style={styles.errorTextCol}>
                  <Text style={[typography.bodyS, { color: colors.coral, fontWeight: '500' }]}>
                    {errorMessage}
                  </Text>
                  {existingAccountEmail ? (
                    <Pressable
                      style={styles.signInLinkButton}
                      onPress={() => {
                        router.replace({
                          pathname: '/(auth)/sign-in',
                          params: { email: existingAccountEmail },
                        });
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Go to Sign In"
                    >
                      <Text style={[typography.caption, { color: colors.blue, fontWeight: '700' }]}>
                        Go to Sign In →
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ) : null}

            {/* Inputs */}
            <View style={styles.formSection}>
              <AppInput
                label="Display Name"
                placeholder="e.g. Alex B."
                value={displayName}
                onChangeText={setDisplayName}
                maxLength={32}
                helperText="Displayed across your dashboard and challenges (2-32 chars)."
                autoCapitalize="words"
              />

              <UsernameInput
                label="Username"
                placeholder="alex_builds"
                value={username}
                onChangeText={setUsername}
                onAvailabilityChange={setIsUsernameAvailable}
              />

              <AppInput
                label="Email Address"
                placeholder="name@example.com"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (existingAccountEmail) setExistingAccountEmail(null);
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
              />

              <AppInput
                label="Password"
                placeholder="At least 8 characters"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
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
              />

              <AppInput
                label="Confirm Password"
                placeholder="Re-enter password"
                value={confirmPassword}
                onChangeText={(text) => {
                  setConfirmPassword(text);
                  if (confirmPasswordError) {
                    if (text !== password) {
                      setConfirmPasswordError('Passwords do not match.');
                    } else {
                      setConfirmPasswordError(null);
                    }
                  }
                }}
                error={confirmPasswordError}
                secureTextEntry
                showPasswordToggle
                autoCapitalize="none"
              />
            </View>

            {/* Accessible Checkbox Rows (Zero Emojis, No Beta Text) */}
            <View style={styles.checkboxSection}>
              <AppCheckbox
                checked={adultAttested}
                onPress={() => setAdultAttested(!adultAttested)}
                label="I attest that I am 18 years of age or older."
              />

              <AppCheckbox
                checked={termsAccepted}
                onPress={() => setTermsAccepted(!termsAccepted)}
                label="I accept the Terms of Service and Privacy Notice."
              />

              {/* Policy Links Row */}
              <View style={styles.policyRow}>
                <Pressable
                  onPress={() => router.push('/terms')}
                  accessibilityRole="button"
                  accessibilityLabel="Read Terms of Service"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={styles.policyBtn}
                >
                  <Text style={[typography.caption, { color: colors.blue }]}>
                    Terms of Service
                  </Text>
                </Pressable>
                <Text style={[styles.policyDot, { color: colors.textTertiary }]}>·</Text>
                <Pressable
                  onPress={() => router.push('/privacy')}
                  accessibilityRole="button"
                  accessibilityLabel="Read Privacy Policy"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={styles.policyBtn}
                >
                  <Text style={[typography.caption, { color: colors.blue }]}>
                    Privacy Policy
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Submit Action */}
            <AppButton
              title="Create Account"
              variant="primary"
              size="lg"
              onPress={handleSignUp}
              isLoading={isLoading}
              disabled={!canProceed || !isUsernameAvailable || isLoading || !!oauthLoadingProvider}
              style={styles.submitBtn}
            />

            {/* Divider */}
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[typography.caption, styles.dividerText, { color: colors.textTertiary }]}>
                or continue with
              </Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            {/* Social Registration with Official SVGs */}
            <View style={styles.oauthSection}>
              {GOOGLE_LOGIN_ENABLED ? (
                <AppButton
                  title="Continue with Google"
                  variant="secondary"
                  size="md"
                  onPress={() => handleOAuth('google')}
                  isLoading={oauthLoadingProvider === 'google'}
                  disabled={!canProceed || isLoading || !!oauthLoadingProvider}
                  leftIcon={<GoogleIcon size={18} />}
                  style={styles.oauthBtn}
                />
              ) : null}

              <AppButton
                title="Continue with GitHub"
                variant="secondary"
                size="md"
                onPress={() => handleOAuth('github')}
                isLoading={oauthLoadingProvider === 'github'}
                disabled={!canProceed || isLoading || !!oauthLoadingProvider}
                leftIcon={<GitHubIcon size={18} />}
                style={styles.oauthBtn}
              />
            </View>

            {/* Footer Navigation */}
            <View style={styles.footerSection}>
              <View style={styles.signInLinkRow}>
                <Text style={[typography.body, { color: colors.textSecondary }]}>
                  Already have an account?{' '}
                </Text>
                <Pressable
                  onPress={() => router.replace('/(auth)/sign-in')}
                  accessibilityRole="button"
                  accessibilityLabel="Sign In"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={[typography.body, { color: colors.blue, fontWeight: '600' }]}>
                    Sign In
                  </Text>
                </Pressable>
              </View>
            </View>
          </Animated.View>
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
  animatedContent: {
    flex: 1,
  },
  headerSection: {
    marginBottom: 20,
    marginTop: 8,
  },
  title: {
    letterSpacing: -0.6,
    marginBottom: 6,
  },
  subtitle: {
    lineHeight: 22,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    gap: 10,
  },
  errorIcon: {
    marginTop: 2,
  },
  errorTextCol: {
    flex: 1,
  },
  signInLinkButton: {
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  formSection: {
    marginBottom: 12,
  },
  checkboxSection: {
    marginVertical: 10,
  },
  policyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 36,
    gap: 8,
    marginTop: 2,
    marginBottom: 16,
  },
  policyBtn: {
    minHeight: 32,
    justifyContent: 'center',
  },
  policyDot: {
    fontSize: 10,
  },
  submitBtn: {
    marginTop: 8,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 20,
    gap: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontWeight: '500',
  },
  oauthSection: {
    gap: 10,
    marginBottom: 24,
  },
  oauthBtn: {
    width: '100%',
  },
  footerSection: {
    marginTop: 'auto',
    alignItems: 'center',
    paddingBottom: 16,
  },
  signInLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
});
