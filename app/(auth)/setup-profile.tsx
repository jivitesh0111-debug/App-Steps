/**
 * app/(auth)/setup-profile.tsx
 * Post-Verification Profile Creation screen for App Steps:
 * - 24dp horizontal padding with clean vertical rhythm.
 * - Avatar selection: 8 Discord-style flat-vector preset character illustrations or device gallery photo crop.
 * - Display Name input (2-32 characters).
 * - Real-time @username claiming via check_username_available and update_user_profile_identity RPC.
 * - Zero emojis, Plus Jakarta Sans typography, single-line button text.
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
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  AppButton,
  AppInput,
  UserAvatar,
  UsernameInput,
  AvatarCropModal,
} from '../../src/components/ui';
import {
  PRESET_AVATARS,
  validateUsername,
  uploadUserAvatar,
} from '../../src/lib/avatars';
import { supabase } from '../../src/lib/supabase';
import { setCachedData } from '../../src/lib/offlineCache';
import { useAuth } from '../../src/features/auth';
import { useTheme } from '../../src/context/ThemeContext';
import { useErrorScroll } from '../../src/hooks/useErrorScroll';

export default function SetupProfileScreen() {
  const router = useRouter();
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { colors, typography, isDark, reduceMotion } = useTheme();

  const [rawDisplayName, setRawDisplayName] = useState<string | null>(null);
  const displayName = rawDisplayName !== null ? rawDisplayName : (profile?.display_name || '');
  const [username, setUsername] = useState('');
  const [isUsernameAvailable, setIsUsernameAvailable] = useState(false);

  // Avatar state: defaults to first preset avatar
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(
    profile?.avatar_url || PRESET_AVATARS[0].id
  );
  const [localGalleryUri, setLocalGalleryUri] = useState<string | null>(null);
  const [localGalleryBase64, setLocalGalleryBase64] = useState<string | null>(null);
  const [pendingCrop, setPendingCrop] = useState<{
    uri: string;
    width?: number;
    height?: number;
  } | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { scrollViewRef, registerErrorY, scrollToError } = useErrorScroll(errorMessage);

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
      scrollToError();
    }
  };

  const handlePickFromGallery = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showError('Photo library permission is required to select an avatar.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 1,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setPendingCrop({
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
        });
        setErrorMessage(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to pick photo.';
      showError(msg);
    }
  };

  const handleCompleteProfile = async () => {
    if (!user) {
      showError('Session expired. Please sign in again.');
      return;
    }

    const trimmedDisplay = displayName.trim();
    if (trimmedDisplay.length < 2) {
      showError('Display name must be at least 2 characters.');
      return;
    }
    if (trimmedDisplay.length > 32) {
      showError('Display name cannot exceed 32 characters.');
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

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      let finalAvatarUrl: string | null = selectedPresetId;

      const hasPickedNewGalleryImage =
        Boolean(localGalleryBase64) ||
        Boolean(
          localGalleryUri &&
            (localGalleryUri.startsWith('file://') ||
              localGalleryUri.startsWith('content://'))
        );

      if (hasPickedNewGalleryImage) {
        finalAvatarUrl = await uploadUserAvatar(user.id, {
          base64: localGalleryBase64,
          localUri: localGalleryUri,
        });
      }

      const { data: updatedProfile, error: rpcErr } = await supabase.rpc(
        'update_user_profile_identity',
        {
          p_display_name: trimmedDisplay,
          p_username: usernameValidation.normalized,
          p_avatar_url: finalAvatarUrl,
        }
      );

      if (rpcErr) {
        showError(rpcErr.message || 'Failed to complete profile.');
        setIsSubmitting(false);
        return;
      }

      if (updatedProfile) {
        await setCachedData(`profile_${user.id}`, updatedProfile).catch(() => {});
      }
      await refreshProfile().catch(() => {});

      router.replace('/');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An unexpected error occurred.';
      showError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      router.replace('/(auth)/welcome');
    } catch (err: unknown) {
      console.warn('[SetupProfile] Error signing out:', err);
    }
  };

  const activeAvatarPreview = localGalleryUri || selectedPresetId || PRESET_AVATARS[0].id;
  const isFormValid = displayName.trim().length >= 2 && isUsernameAvailable;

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
            {/* Header Section */}
            <View style={styles.headerSection}>
              <Text
                style={[
                  typography.h1,
                  styles.title,
                  { color: colors.textPrimary },
                ]}
                maxFontSizeMultiplier={1.2}
              >
                Create your profile
              </Text>
              <Text
                style={[
                  typography.bodyL,
                  styles.subtitle,
                  { color: colors.textSecondary },
                ]}
                maxFontSizeMultiplier={1.2}
              >
                Choose your avatar, display name, and unique handle to get started.
              </Text>
            </View>

            {/* Error Banner */}
            {errorMessage ? (
              <View
                onLayout={registerErrorY}
                style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}
              >
                <Feather name="alert-circle" size={16} color={colors.coral} style={styles.errorIcon} />
                <Text style={[typography.bodyS, { color: colors.coral, fontWeight: '500', flex: 1 }]}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            {/* Avatar Selector Block */}
            <View style={[styles.avatarSection, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
                Choose Avatar
              </Text>

              {/* Gallery button row */}
              <View style={styles.galleryRow}>
                <UserAvatar
                  avatarUrl={activeAvatarPreview}
                  displayName={displayName || 'Builder'}
                  size={64}
                />
                <View style={styles.galleryButtonWrap}>
                  <AppButton
                    title="Choose from Gallery"
                    variant="secondary"
                    size="sm"
                    onPress={handlePickFromGallery}
                    disabled={isSubmitting}
                    leftIcon={<Feather name="image" size={15} color={colors.textPrimary} />}
                  />
                </View>
              </View>

              {/* 4x2 Built-in Preset Avatars Grid */}
              <Text style={[styles.presetsHeader, { color: colors.textSecondary }]}>
                Or select a built-in avatar:
              </Text>
              <View style={styles.presetsGrid}>
                {PRESET_AVATARS.map((preset) => {
                  const isSelected = selectedPresetId === preset.id && !localGalleryUri;
                  return (
                    <Pressable
                      key={preset.id}
                      onPress={() => {
                        setSelectedPresetId(preset.id);
                        setLocalGalleryUri(null);
                        setLocalGalleryBase64(null);
                        setErrorMessage(null);
                      }}
                      disabled={isSubmitting}
                      style={({ pressed }) => [
                        styles.presetItem,
                        {
                          borderColor: isSelected ? colors.lime : 'transparent',
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Select ${preset.name} avatar`}
                    >
                      <UserAvatar avatarUrl={preset.id} size={44} />
                      {isSelected && (
                        <View style={[styles.presetCheckmark, { backgroundColor: colors.lime }]}>
                          <Feather name="check" size={10} color="#172E03" />
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Inputs Section */}
            <View style={styles.formSection}>
              <AppInput
                label="Display Name"
                placeholder="e.g. Alex B."
                value={displayName}
                onChangeText={setRawDisplayName}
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
            </View>

            {/* Submit Action */}
            <AppButton
              title="Complete Profile"
              variant="primary"
              size="lg"
              onPress={handleCompleteProfile}
              isLoading={isSubmitting}
              disabled={!isFormValid || isSubmitting}
              style={styles.submitBtn}
            />

            {/* Sign Out Fallback */}
            <View style={styles.footerSection}>
              <Pressable
                onPress={handleSignOut}
                disabled={isSubmitting}
                style={styles.signOutButton}
                accessibilityRole="button"
                accessibilityLabel="Sign Out"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Text style={[typography.caption, { color: colors.textSecondary }]}>
                  Signed in as {user?.email || 'user'}.{' '}
                  <Text style={{ color: colors.blue, fontWeight: '600' }}>Sign Out</Text>
                </Text>
              </Pressable>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* In-App Circular Avatar Crop Modal */}
      <AvatarCropModal
        visible={Boolean(pendingCrop)}
        imageUri={pendingCrop?.uri ?? null}
        initialWidth={pendingCrop?.width}
        initialHeight={pendingCrop?.height}
        onCancel={() => setPendingCrop(null)}
        onComplete={({ uri, base64 }) => {
          setLocalGalleryUri(uri);
          setLocalGalleryBase64(base64);
          setSelectedPresetId(null);
          setErrorMessage(null);
          setPendingCrop(null);
        }}
      />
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
    paddingTop: 16,
    paddingBottom: 40,
  },
  animatedContent: {
    flex: 1,
  },
  headerSection: {
    marginBottom: 24,
  },
  title: {
    marginBottom: 8,
  },
  subtitle: {
    lineHeight: 22,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 20,
    gap: 10,
  },
  errorIcon: {
    flexShrink: 0,
  },
  avatarSection: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 14,
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  galleryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  galleryButtonWrap: {
    flex: 1,
  },
  presetsHeader: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  presetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  presetItem: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderWidth: 2,
  },
  presetCheckmark: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formSection: {
    gap: 16,
    marginBottom: 24,
  },
  submitBtn: {
    marginTop: 8,
  },
  footerSection: {
    marginTop: 24,
    alignItems: 'center',
    paddingBottom: 16,
  },
  signOutButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
});
