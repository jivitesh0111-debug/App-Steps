/**
 * app/(auth)/sign-in.tsx
 * Production Sign-In screen for App Steps:
 * - 24dp horizontal padding with clean vertical rhythm.
 * - AppInput (56dp minHeight, 16dp radii, focus/error states, password toggle).
 * - AppButton (Acid Lime #C6F36B with #242424 Ink text).
 * - Official GoogleIcon and GitHubIcon SVGs.
 * - Zero emojis anywhere.
 * - Entrance animation (fade + 12dp slide over 320ms, respecting reduceMotion).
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
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { AppButton, AppInput, GoogleIcon, GitHubIcon } from '../../src/components/ui';
import { supabase } from '../../src/lib/supabase';
import { signInWithOAuth } from '../../src/lib/oauth';
import { GOOGLE_LOGIN_ENABLED } from '../../src/config';
import { useTheme } from '../../src/context/ThemeContext';

export default function SignInScreen() {
  const router = useRouter();
  const { colors, typography, isDark, reduceMotion } = useTheme();
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  const params = useLocalSearchParams<{ email?: string; accountDeleted?: string }>();
  const initialEmail = typeof params.email === 'string' ? params.email : '';
  const isAccountDeleted = params.accountDeleted === 'true';

  const [prevInitialEmail, setPrevInitialEmail] = useState(initialEmail);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [oauthLoadingProvider, setOauthLoadingProvider] = useState<'google' | 'github' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  if (initialEmail !== prevInitialEmail) {
    setPrevInitialEmail(initialEmail);
    setEmail(initialEmail);
  }

  const handleSignIn = async () => {
    setErrorMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      showError('Please enter your email address.');
      return;
    }

    if (!password) {
      showError('Please enter your password.');
      return;
    }

    setIsLoading(true);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        showError(error.message);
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
    setErrorMessage(null);
    setOauthLoadingProvider(provider);

    try {
      const res = await signInWithOAuth(provider);
      if (res.error) {
        showError(res.error);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred during social sign in.';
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
                Welcome back
              </Text>
              <Text
                style={[
                  typography.bodyL,
                  styles.subtitle,
                  { color: colors.textSecondary },
                ]}
                maxFontSizeMultiplier={1.2}
              >
                Sign in to continue your challenge projects, daily logs, and momentum.
              </Text>
            </View>

            {/* Account Deleted Banner */}
            {isAccountDeleted ? (
              <View style={[styles.infoBanner, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
                <Text style={[typography.bodyS, { color: colors.textPrimary }]}>
                  Your account and all associated project data have been permanently deleted.
                </Text>
              </View>
            ) : null}

            {/* Error Banner with Monochrome Feather Icon */}
            {errorMessage ? (
              <View style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}>
                <Feather name="alert-circle" size={16} color={colors.coral} style={styles.errorIcon} />
                <Text style={[typography.bodyS, styles.errorBannerText, { color: colors.coral }]}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {/* Input Fields */}
            <View style={styles.formSection}>
              <AppInput
                label="Email Address"
                placeholder="name@example.com"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
              />

              <AppInput
                label="Password"
                placeholder="Enter your password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                showPasswordToggle
                autoCapitalize="none"
              />

              <View style={styles.forgotPasswordRow}>
                <Pressable
                  onPress={() => router.push('/(auth)/forgot-password')}
                  accessibilityRole="button"
                  accessibilityLabel="Forgot password?"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={styles.forgotPasswordBtn}
                >
                  <Text style={[typography.caption, { color: colors.blue }]}>
                    Forgot password?
                  </Text>
                </Pressable>
              </View>

              <AppButton
                title="Sign In"
                variant="primary"
                size="lg"
                onPress={handleSignIn}
                isLoading={isLoading}
                disabled={isLoading || !!oauthLoadingProvider}
                style={styles.submitBtn}
              />
            </View>

            {/* Divider */}
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[typography.caption, styles.dividerText, { color: colors.textTertiary }]}>
                or continue with
              </Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            {/* Social Auth Buttons with Official Vector SVGs */}
            <View style={styles.oauthSection}>
              {GOOGLE_LOGIN_ENABLED ? (
                <AppButton
                  title="Continue with Google"
                  variant="secondary"
                  size="md"
                  onPress={() => handleOAuth('google')}
                  isLoading={oauthLoadingProvider === 'google'}
                  disabled={isLoading || !!oauthLoadingProvider}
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
                disabled={isLoading || !!oauthLoadingProvider}
                leftIcon={<GitHubIcon size={18} />}
                style={styles.oauthBtn}
              />
            </View>

            {/* Footer Navigation */}
            <View style={styles.footerSection}>
              <View style={styles.signUpLinkRow}>
                <Text style={[typography.body, { color: colors.textSecondary }]}>
                  Don&rsquo;t have an account?{' '}
                </Text>
                <Pressable
                  onPress={() => router.replace('/(auth)/sign-up')}
                  accessibilityRole="button"
                  accessibilityLabel="Create Account"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={[typography.body, { color: colors.blue, fontWeight: '600' }]}>
                    Create Account
                  </Text>
                </Pressable>
              </View>

              <View style={styles.legalRow}>
                <Pressable
                  onPress={() => router.push('/terms')}
                  accessibilityRole="button"
                  accessibilityLabel="Terms of Service"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={styles.legalBtn}
                >
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    Terms of Service
                  </Text>
                </Pressable>
                <Text style={[styles.legalDot, { color: colors.textTertiary }]}>·</Text>
                <Pressable
                  onPress={() => router.push('/privacy')}
                  accessibilityRole="button"
                  accessibilityLabel="Privacy Policy"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  style={styles.legalBtn}
                >
                  <Text style={[typography.caption, { color: colors.textSecondary }]}>
                    Privacy Policy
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
  infoBanner: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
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
  errorIcon: {
    marginTop: 1,
  },
  errorBannerText: {
    flex: 1,
    fontWeight: '500',
  },
  formSection: {
    marginBottom: 16,
  },
  forgotPasswordRow: {
    alignItems: 'flex-end',
    marginTop: 2,
    marginBottom: 14,
  },
  forgotPasswordBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingVertical: 4,
  },
  submitBtn: {
    marginTop: 4,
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
    paddingTop: 8,
    paddingBottom: 16,
  },
  signUpLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  legalBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  legalDot: {
    fontSize: 10,
  },
});
