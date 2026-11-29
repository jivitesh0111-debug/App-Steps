/**
 * app/(auth)/consent.tsx
 * Post-Auth Consent screen ("Confirm to Continue") for App Steps:
 * - Clean 24dp horizontal padding with Plus Jakarta Sans typography.
 * - AppInput for Display Name (2-32 chars).
 * - Accessible >= 48dp AppCheckbox rows with Acid Lime #C6F36B checked state.
 * - Zero emojis, no beta wording.
 * - Acid Lime "Confirm & Continue" AppButton and subtle "Sign out" action.
 * - Preserves all existing validations and accept_terms RPC calls.
 */

import React, { useState } from 'react';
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
import { AppButton, AppInput, AppCheckbox, UsernameInput } from '../../src/components/ui';
import { supabase } from '../../src/lib/supabase';
import { validateUsername } from '../../src/lib/avatars';
import { useAuth } from '../../src/features/auth';
import { useTheme } from '../../src/context/ThemeContext';
import { useErrorScroll } from '../../src/hooks/useErrorScroll';

export default function ConsentScreen() {
  const router = useRouter();
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { colors, typography, isDark } = useTheme();

  const initialName = profile?.display_name || '';
  const initialUsername = profile?.username || '';
  const [prevProfileName, setPrevProfileName] = useState(initialName);
  const [prevProfileUsername, setPrevProfileUsername] = useState(initialUsername);
  const [displayName, setDisplayName] = useState(initialName);
  const [username, setUsername] = useState(initialUsername);
  const [isUsernameAvailable, setIsUsernameAvailable] = useState(Boolean(initialUsername));
  const [adultAttested, setAdultAttested] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { scrollViewRef, registerErrorY, scrollToError } = useErrorScroll(errorMessage);

  if (initialName && initialName !== prevProfileName && !displayName) {
    setPrevProfileName(initialName);
    setDisplayName(initialName);
  }

  if (initialUsername && initialUsername !== prevProfileUsername && !username) {
    setPrevProfileUsername(initialUsername);
    setUsername(initialUsername);
    setIsUsernameAvailable(true);
  }

  const canProceed = adultAttested && termsAccepted;

  const handleConfirm = async () => {
    if (!canProceed) return;

    const trimmedName = displayName.trim();
    if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 32) {
      setErrorMessage('Display name must be between 2 and 32 characters.');
      scrollToError();
      return;
    }

    const usernameValidation = validateUsername(username);
    if (!usernameValidation.valid) {
      setErrorMessage(usernameValidation.error || 'Please choose a valid @username.');
      scrollToError();
      return;
    }

    if (!isUsernameAvailable) {
      setErrorMessage('Please choose an available @username.');
      scrollToError();
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      if (user) {
        const { error: identityError } = await supabase.rpc(
          'update_user_profile_identity',
          {
            p_display_name: trimmedName,
            p_username: usernameValidation.normalized,
            p_avatar_url: profile?.avatar_url ?? null,
          }
        );

        if (identityError) {
          setErrorMessage(identityError.message);
          scrollToError();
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
        scrollToError();
        setIsSubmitting(false);
        return;
      }

      await refreshProfile();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred while confirming consent.';
      setErrorMessage(msg);
      scrollToError();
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
              Confirm to Continue
            </Text>
            <Text
              style={[
                typography.bodyL,
                styles.subtitle,
                { color: colors.textSecondary },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              To participate in App Steps, please confirm your display name, age requirement, and agreement to our terms.
            </Text>
          </View>

          {/* Error Banner */}
          {errorMessage ? (
            <View
              onLayout={registerErrorY}
              style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}
            >
              <Feather name="alert-circle" size={16} color={colors.coral} style={styles.errorIcon} />
              <Text style={[typography.bodyS, styles.errorText, { color: colors.coral }]}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {/* Input Section */}
          <View style={styles.formSection}>
            <AppInput
              label="Display Name"
              placeholder="e.g. Alex B."
              value={displayName}
              onChangeText={setDisplayName}
              maxLength={32}
              helperText="Your profile name displayed across your dashboard and challenges (2-32 chars)."
              autoCapitalize="words"
            />

            <UsernameInput
              label="Username"
              placeholder="alex_builds"
              value={username}
              onChangeText={setUsername}
              onAvailabilityChange={setIsUsernameAvailable}
              currentUsername={profile?.username}
              editable={!isSubmitting}
            />
          </View>

          {/* Accessible Checkbox Rows (No Emojis, No Beta Wording) */}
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

          {/* Confirm & Continue Primary CTA */}
          <AppButton
            title="Confirm & Continue"
            variant="primary"
            size="lg"
            onPress={handleConfirm}
            isLoading={isSubmitting}
            disabled={!canProceed || !isUsernameAvailable || isSubmitting}
            style={styles.submitBtn}
          />

          {/* Sign Out Action */}
          <View style={styles.footerSection}>
            <Pressable
              onPress={handleSignOut}
              disabled={isSubmitting}
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.signOutBtn}
            >
              <Text style={[typography.body, { color: colors.textSecondary }]}>
                Sign out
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
    paddingVertical: 20,
    justifyContent: 'center',
  },
  headerSection: {
    marginBottom: 20,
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
  errorText: {
    flex: 1,
    fontWeight: '500',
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
    marginBottom: 20,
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
  footerSection: {
    marginTop: 16,
    alignItems: 'center',
  },
  signOutBtn: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
});
