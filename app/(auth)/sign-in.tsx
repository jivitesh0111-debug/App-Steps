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
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Button, Input } from '../../src/components/ui';
import { supabase } from '../../src/lib/supabase';
import { signInWithOAuth } from '../../src/lib/oauth';
import { GOOGLE_LOGIN_ENABLED } from '../../src/config';
import { theme } from '../../src/theme';

export default function SignInScreen() {
  const router = useRouter();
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
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.keyboardView}
    >
      <ScrollView ref={scrollViewRef} contentContainerStyle={styles.container}>
        <Text style={styles.title}>Welcome Back</Text>
        <Text style={styles.subtitle}>
          Sign in to access your challenge projects, daily logs, and momentum.
        </Text>

        {isAccountDeleted ? (
          <View style={styles.successBox}>
            <Text style={styles.successText}>
              Your account and all associated project data have been permanently deleted.
            </Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <Input
          label="Email Address"
          placeholder="name@example.com"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />

        <Input
          label="Password"
          placeholder="Enter your password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />

        <View style={styles.forgotPasswordContainer}>
          <TouchableOpacity onPress={() => router.push('/(auth)/forgot-password')}>
            <Text style={styles.forgotPasswordText}>Forgot password?</Text>
          </TouchableOpacity>
        </View>

        <Button
          title="Sign In"
          variant="primary"
          onPress={handleSignIn}
          isLoading={isLoading}
          disabled={isLoading || !!oauthLoadingProvider}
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
              disabled={isLoading || !!oauthLoadingProvider}
              style={styles.oauthBtn}
            />
          ) : null}

          <Button
            title="Continue with GitHub"
            variant="outline"
            onPress={() => handleOAuth('github')}
            isLoading={oauthLoadingProvider === 'github'}
            disabled={isLoading || !!oauthLoadingProvider}
            style={styles.oauthBtn}
          />
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Don&apos;t have an account? </Text>
          <TouchableOpacity onPress={() => router.replace('/(auth)/sign-up')}>
            <Text style={styles.footerLink}>Create Account</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.legalFooter}>
          <TouchableOpacity onPress={() => router.push('/terms')}>
            <Text style={styles.legalFooterLink}>Terms of Service</Text>
          </TouchableOpacity>
          <Text style={styles.legalFooterDot}>•</Text>
          <TouchableOpacity onPress={() => router.push('/privacy')}>
            <Text style={styles.legalFooterLink}>Privacy Policy</Text>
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
  forgotPasswordContainer: {
    alignItems: 'flex-end',
    marginBottom: theme.spacing.lg,
    marginTop: theme.spacing.xs,
  },
  forgotPasswordText: {
    fontSize: theme.fontSize.md,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.medium,
  },
  submitBtn: {
    marginTop: theme.spacing.sm,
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
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
    fontWeight: theme.fontWeight.medium,
  },
  legalFooter: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  legalFooterLink: {
    fontSize: theme.fontSize.xs + 1,
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.medium,
  },
  legalFooterDot: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
  },
});
