import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
} from 'react-native';
import { Button, Input } from '../../src/components/ui';
import { useRouter } from 'expo-router';
import { supabase } from '../../src/lib/supabase';
import { useAuth } from '../../src/features/auth';
import { theme } from '../../src/theme';

export default function ConsentScreen() {
  const router = useRouter();
  const { user, profile, refreshProfile, signOut } = useAuth();

  const initialName = profile?.display_name || '';
  const [prevProfileName, setPrevProfileName] = useState(initialName);
  const [displayName, setDisplayName] = useState(initialName);
  const [adultAttested, setAdultAttested] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (initialName && initialName !== prevProfileName && !displayName) {
    setPrevProfileName(initialName);
    setDisplayName(initialName);
  }

  const canProceed = adultAttested && termsAccepted;

  const handleConfirm = async () => {
    if (!canProceed) return;

    const trimmedName = displayName.trim();
    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 32) {
      setErrorMessage('Display name must be between 2 and 32 characters.');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      if (user && trimmedName !== profile?.display_name) {
        const { error: nameError } = await supabase
          .from('profiles')
          .update({ display_name: trimmedName })
          .eq('id', user.id);

        if (nameError) {
          setErrorMessage(nameError.message);
          setIsSubmitting(false);
          return;
        }
      }

      const { error } = await supabase.rpc('accept_terms', {
        p_terms_version: '1.0',
        p_privacy_version: '1.0',
      });

      if (error) {
        setErrorMessage(error.message);
        setIsSubmitting(false);
        return;
      }

      await refreshProfile();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred while confirming consent.';
      setErrorMessage(msg);
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (err: unknown) {
      console.warn('[Consent] Error signing out:', err);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.keyboardView}
    >
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Confirm to Continue</Text>
        <Text style={styles.subtitle}>
          To participate in App Steps, please confirm that you meet our age requirement and agree to our terms.
        </Text>

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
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
          title="Confirm & Continue"
          variant="primary"
          onPress={handleConfirm}
          isLoading={isSubmitting}
          disabled={!canProceed || isSubmitting}
          style={styles.submitBtn}
        />

        <View style={styles.footer}>
          <TouchableOpacity onPress={handleSignOut} disabled={isSubmitting}>
            <Text style={styles.footerLink}>Sign out</Text>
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
    flexGrow: 1,
    justifyContent: 'center',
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
    color: theme.colors.error,
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
  },
  checkboxContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: theme.spacing.lg,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: theme.spacing.md,
    marginTop: 2,
    backgroundColor: theme.colors.surface,
  },
  checkboxChecked: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  checkmark: {
    color: theme.colors.textLight,
    fontSize: 14,
    fontWeight: theme.fontWeight.bold,
  },
  checkboxLabel: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  submitBtn: {
    marginTop: theme.spacing.sm,
    marginBottom: theme.spacing.xl,
  },
  policyLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginTop: -theme.spacing.sm,
    marginBottom: theme.spacing.lg,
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
  footer: {
    alignItems: 'center',
    marginTop: theme.spacing.md,
  },
  footerLink: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.textMuted,
  },
});
