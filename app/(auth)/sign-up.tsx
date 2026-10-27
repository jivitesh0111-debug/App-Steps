import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Input } from '../../src/components/ui';
import { supabase } from '../../src/lib/supabase';
import { signInWithOAuth } from '../../src/lib/oauth';
import { setPendingOAuthConsent, clearPendingOAuthConsent } from '../../src/lib/consent-storage';
import { GOOGLE_LOGIN_ENABLED } from '../../src/config';
import { theme } from '../../src/theme';

export default function SignUpScreen() {
  const router = useRouter();
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  const [displayName, setDisplayName] = useState('');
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
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.keyboardView}
    >
      <ScrollView ref={scrollViewRef} contentContainerStyle={styles.container}>
        <Text style={styles.title}>Join App Steps</Text>
        <Text style={styles.subtitle}>
          Create an account to start tracking your 15-day or 30-day challenge.
        </Text>

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
            {existingAccountEmail ? (
              <TouchableOpacity
                style={styles.signInLinkButton}
                activeOpacity={0.7}
                onPress={() => {
                  router.replace({
                    pathname: '/(auth)/sign-in',
                    params: { email: existingAccountEmail },
                  });
                }}
              >
                <Text style={styles.signInLinkText}>Go to Sign In →</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        <Input
          label="Display Name"
          placeholder="e.g. Alex B."
          value={displayName}
          onChangeText={setDisplayName}
          maxLength={32}
          helperText="Your profile name displayed across your dashboard and challenges (2-32 chars)."
        />

        <Input
          label="Email Address"
          placeholder="name@example.com"
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            if (existingAccountEmail) {
              setExistingAccountEmail(null);
            }
          }}
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <Input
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
        />

        <Input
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
        />

        {/* 18+ Attestation Checkbox */}
        <TouchableOpacity
          style={styles.checkboxContainer}
          activeOpacity={0.7}
          onPress={() => setAdultAttested(!adultAttested)}
        >
          <View style={[styles.checkbox, adultAttested && styles.checkboxChecked]}>
            {adultAttested ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.checkboxLabel}>
            I attest that I am 18 years of age or older. (Required for beta participation)
          </Text>
        </TouchableOpacity>

        {/* Terms & Privacy Checkbox */}
        <TouchableOpacity
          style={styles.checkboxContainer}
          activeOpacity={0.7}
          onPress={() => setTermsAccepted(!termsAccepted)}
        >
          <View style={[styles.checkbox, termsAccepted && styles.checkboxChecked]}>
            {termsAccepted ? <Text style={styles.checkmark}>✓</Text> : null}
          </View>
          <Text style={styles.checkboxLabel}>
            I accept the Terms of Service and Privacy Notice.
          </Text>
        </TouchableOpacity>

        <View style={styles.policyLinksRow}>
          <TouchableOpacity
            style={styles.policyLink}
            onPress={() => router.push('/terms')}
            accessibilityRole="button"
            accessibilityLabel="Read Terms of Service"
          >
            <Text style={styles.policyLinkText}>Terms of Service</Text>
          </TouchableOpacity>
          <Text style={styles.policyLinkDot}>•</Text>
          <TouchableOpacity
            style={styles.policyLink}
            onPress={() => router.push('/privacy')}
            accessibilityRole="button"
            accessibilityLabel="Read Privacy Policy"
          >
            <Text style={styles.policyLinkText}>Privacy Policy</Text>
          </TouchableOpacity>
        </View>

        <Button
          title="Create Account"
          variant="primary"
          onPress={handleSignUp}
          isLoading={isLoading}
          disabled={!canProceed || isLoading || !!oauthLoadingProvider}
          style={styles.submitBtn}
        />

        <View style={styles.dividerContainer}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>or continue with</Text>
          <View style={styles.dividerLine} />
        </View>

        <View style={styles.oauthContainer}>
          {GOOGLE_LOGIN_ENABLED ? (
            <Button
              title="Continue with Google"
              variant="outline"
              onPress={() => handleOAuth('google')}
              isLoading={oauthLoadingProvider === 'google'}
              disabled={!canProceed || isLoading || !!oauthLoadingProvider}
              style={styles.oauthBtn}
            />
          ) : null}

          <Button
            title="Continue with GitHub"
            variant="outline"
            onPress={() => handleOAuth('github')}
            isLoading={oauthLoadingProvider === 'github'}
            disabled={!canProceed || isLoading || !!oauthLoadingProvider}
            style={styles.oauthBtn}
          />
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Already have an account? </Text>
          <TouchableOpacity onPress={() => router.replace('/(auth)/sign-in')}>
            <Text style={styles.footerLink}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardView: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    paddingHorizontal: theme.spacing.xxl,
    paddingVertical: theme.spacing.xxxl,
  },
  title: {
    fontSize: theme.fontSize.title,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm - 2,
  },
  subtitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xxl,
    lineHeight: 22,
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
  signInLinkButton: {
    marginTop: theme.spacing.sm + 2,
    paddingVertical: theme.spacing.xs + 2,
    paddingHorizontal: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.errorBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.sm,
    alignSelf: 'flex-start',
  },
  signInLinkText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semiBold,
  },
  checkboxContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: theme.spacing.sm + 2,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 2,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm - 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: theme.spacing.md - 2,
    backgroundColor: theme.colors.surface,
  },
  checkboxChecked: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  checkmark: {
    color: theme.colors.textLight,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
  },
  checkboxLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.secondary,
    flex: 1,
    lineHeight: 18,
  },
  submitBtn: {
    marginTop: theme.spacing.lg,
  },
  policyLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginTop: -theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  policyLink: {
    paddingVertical: 4,
  },
  policyLinkText: {
    fontSize: theme.fontSize.xs + 1,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  policyLinkDot: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
  },
  dividerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: theme.spacing.xl,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.colors.borderSubtle,
  },
  dividerText: {
    paddingHorizontal: theme.spacing.md,
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.medium,
    textTransform: 'uppercase',
  },
  oauthContainer: {
    gap: theme.spacing.sm + 2,
  },
  oauthBtn: {
    marginVertical: 0,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: theme.spacing.xxl,
    marginBottom: theme.spacing.xl,
  },
  footerText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.textSecondary,
  },
  footerLink: {
    fontSize: theme.fontSize.md,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
});
