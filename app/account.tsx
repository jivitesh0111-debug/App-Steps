/**
 * app/account.tsx
 * Profile & Settings Screen adhering to App Steps Design Rules (Sections 8, 11, 12, 13, 14, 15):
 * - Clean editorial sectioned layout directly on colors.bg with 24dp horizontal padding.
 * - Identity Hero Section: 76x76dp UserAvatar, display_name, Code Blue @username badge,
 *   email (internal user ID kept strictly hidden), and standalone "Edit Profile" pill button.
 * - Edit Identity & Avatar Section: 1:1 image gallery upload (expo-image-picker), 4x2 grid
 *   of 8 geometric preset avatars with Acid Lime selection ring, live client username
 *   validation, and server-enforced 30-day cooldown banner with unlock date.
 * - Sub-Categorized Settings:
 *   1. Appearance: draggable SegmentedPillControl (Light | Dark | System).
 *   2. Motion & Experience: Reduce Animations (PillSwitch) and Haptic Feedback (PillSwitch).
 *   3. Challenge Preferences: Default Sprint Duration (15 | 30 Days) and Account Timezone.
 *   4. Data & Sync: Sync Profile & Projects (refresh-cw) and Clear Local Cache (database).
 *   5. Account: Sign Out (log-out) and Delete Account & Data (trash-2 Coral).
 * - Compact Legal Footer: Privacy Policy · Terms of Service · App Steps v1.0.0.
 * - ZERO emojis across the entire screen.
 * - ZERO stacked button text (numberOfLines={1}).
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../src/features/auth';
import { supabase } from '../src/lib/supabase';
import {
  executeDeleteAccount,
  isDeleteConfirmationValid,
  ACCOUNT_DELETION_ERASED_ITEMS,
} from '../src/lib/account-service';
import { clearAllUserCaches, setCachedData } from '../src/lib/offlineCache';
import {
  PRESET_AVATARS,
  isPresetAvatarId,
  validateUsername,
  getUsernameCooldownStatus,
  uploadUserAvatar,
} from '../src/lib/avatars';
import { BottomNav } from '../src/components/BottomNav';
import { useTheme } from '../src/context/ThemeContext';
import { useErrorScroll } from '../src/hooks/useErrorScroll';
import { ThemeMode } from '../src/theme';
import { listUserProjects } from '../src/features/projects';
import {
  getNotificationPermissionStatusAsync,
  syncDailyReminderSchedule,
  getNotifPrePromptKey,
  NOTIF_PREPROMPT_SEEN_KEY,
  PermissionStatus,
  ReminderHour,
} from '../src/lib/notifications';
import {
  AppButton,
  AppInput,
  ThemedRefreshControl,
  ConfirmModal,
  SegmentedPillControl,
  PillSwitch,
  UserAvatar,
  UsernameInput,
  AvatarCropModal,
} from '../src/components/ui';

export default function AccountScreen() {
  const router = useRouter();
  const { user, profile, refreshProfile, signOut } = useAuth();
  const {
    colors,
    typography,
    isDark,
    themeMode,
    setThemeMode,
    reduceAnimations,
    setReduceAnimations,
    hapticsEnabled,
    setHapticsEnabled,
    defaultSprintDays,
    setDefaultSprintDays,
    dailyRemindersEnabled,
    setDailyRemindersEnabled,
    reminderHour,
    setReminderHour,
  } = useTheme();

  // Notifications State
  const [permissionStatus, setPermissionStatus] = useState<PermissionStatus>('undetermined');
  const [localGroupAlertsEnabled, setLocalGroupAlertsEnabled] = useState<boolean | null>(null);

  const groupAlertsEnabled =
    localGroupAlertsEnabled !== null
      ? localGroupAlertsEnabled
      : ((profile as any)?.group_notifications_enabled ?? true);

  // Check notification permission status
  useEffect(() => {
    let isMounted = true;
    getNotificationPermissionStatusAsync()
      .then((status) => {
        if (isMounted) setPermissionStatus(status);
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  const resyncReminders = useCallback(
    async (enabled: boolean, hour: ReminderHour) => {
      try {
        const { projects } = await listUserProjects();
        const active = (projects || []).filter((p) => p.status === 'active');
        await syncDailyReminderSchedule({
          enabled,
          hour,
          hasActiveProjects: active.length > 0,
          loggedToday: false,
        });
      } catch (err) {
        console.warn('[notifications] Failed to resync reminder schedule:', err);
      }
    },
    []
  );

  const handleToggleDailyReminders = useCallback(
    async (val: boolean) => {
      await setDailyRemindersEnabled(val);
      await resyncReminders(val, reminderHour);
    },
    [setDailyRemindersEnabled, resyncReminders, reminderHour]
  );

  const handleReminderHourChange = useCallback(
    async (val: string) => {
      const parsed = Number(val) as ReminderHour;
      if (parsed === 19 || parsed === 20 || parsed === 21 || parsed === 22) {
        await setReminderHour(parsed);
        await resyncReminders(dailyRemindersEnabled, parsed);
      }
    },
    [setReminderHour, resyncReminders, dailyRemindersEnabled]
  );

  const handleToggleGroupAlerts = useCallback(
    async (val: boolean) => {
      setLocalGroupAlertsEnabled(val);
      if (user?.id) {
        try {
          await supabase
            .from('profiles')
            .update({ group_notifications_enabled: val })
            .eq('id', user.id);
          await refreshProfile();
        } catch (err) {
          console.warn('[notifications] Failed to update group_notifications_enabled:', err);
        }
      }
    },
    [user, refreshProfile]
  );

  // Refresh state
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Identity Editing state
  const [isEditingIdentity, setIsEditingIdentity] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [isUsernameAvailable, setIsUsernameAvailable] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [localGalleryUri, setLocalGalleryUri] = useState<string | null>(null);
  const [localGalleryBase64, setLocalGalleryBase64] = useState<string | null>(null);
  const [pendingCrop, setPendingCrop] = useState<{
    uri: string;
    width?: number;
    height?: number;
  } | null>(null);
  const [savedAvatarState, setSavedAvatarState] = useState<{
    userId: string;
    url: string | null;
  } | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const { scrollViewRef, registerErrorY, scrollToError } = useErrorScroll(identityError);
  const [isSavingIdentity, setIsSavingIdentity] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);

  // Data & Sync state
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncSuccess, setSyncSuccess] = useState(false);
  const [isClearCacheModalVisible, setIsClearCacheModalVisible] = useState(false);
  const [isClearingCache, setIsClearingCache] = useState(false);

  // Sign out confirmation modal state
  const [isSignOutModalVisible, setIsSignOutModalVisible] = useState(false);
  const [isSignOutLoading, setIsSignOutLoading] = useState(false);

  // Delete account modal state
  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
  const [confirmationInput, setConfirmationInput] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);
  const [isRetryableError, setIsRetryableError] = useState(false);

  const canConfirmDelete = isDeleteConfirmationValid(confirmationInput);

  // Compute 30-day username change cooldown
  const cooldownStatus = useMemo(() => {
    return getUsernameCooldownStatus(profile?.username_changed_at);
  }, [profile?.username_changed_at]);

  const canChangeUsername = cooldownStatus.canChange || !profile?.username;

  const activeProfileAvatarUrl =
    (savedAvatarState && savedAvatarState.userId === user?.id
      ? savedAvatarState.url
      : undefined) ?? profile?.avatar_url ?? null;

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    setSavedAvatarState(null);
    try {
      await refreshProfile();
    } catch {
      // Offline fallback preserves existing profile
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshProfile]);

  // Open Identity Editor
  const openEditIdentity = () => {
    const activeAvatarUrl = activeProfileAvatarUrl;
    setEditDisplayName(profile?.display_name || '');
    setEditUsername(profile?.username || '');
    setIsUsernameAvailable(Boolean(profile?.username));
    setLocalGalleryBase64(null);
    if (activeAvatarUrl && isPresetAvatarId(activeAvatarUrl)) {
      setSelectedPresetId(activeAvatarUrl);
      setLocalGalleryUri(null);
    } else if (activeAvatarUrl) {
      setSelectedPresetId(null);
      setLocalGalleryUri(activeAvatarUrl);
    } else {
      setSelectedPresetId(null);
      setLocalGalleryUri(null);
    }
    setIdentityError(null);
    setSaveSuccessMessage(null);
    setIsEditingIdentity(true);
  };

  const closeEditIdentity = () => {
    if (isSavingIdentity) return;
    setIsEditingIdentity(false);
    setLocalGalleryBase64(null);
    setIdentityError(null);
  };

  // Pick Image from Device Gallery -> open in-app circular AvatarCropModal
  const handlePickFromGallery = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setIdentityError('Photo library permission is required to select an avatar.');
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
        setIdentityError(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to pick photo.';
      setIdentityError(msg);
    }
  };

  // Save Identity Changes (Display Name, Username, Avatar)
  const handleSaveIdentity = async () => {
    if (!user) {
      setIdentityError('Session expired. Please sign in again.');
      return;
    }

    const trimmedDisplay = editDisplayName.trim();
    if (trimmedDisplay.length < 2) {
      setIdentityError('Display name must be at least 2 characters.');
      return;
    }
    if (trimmedDisplay.length > 32) {
      setIdentityError('Display name cannot exceed 32 characters.');
      scrollToError();
      return;
    }

    // Validate username if user can change and entered one
    let normalizedUsername: string | null = null;
    const trimmedUser = editUsername.trim().replace(/^@+/, '');

    if (canChangeUsername && trimmedUser) {
      const userValidation = validateUsername(trimmedUser);
      if (!userValidation.valid) {
        setIdentityError(userValidation.error || 'Invalid username format.');
        scrollToError();
        return;
      }
      if (!isUsernameAvailable) {
        setIdentityError('Please choose an available @username.');
        scrollToError();
        return;
      }
      normalizedUsername = userValidation.normalized;
    } else if (!canChangeUsername && profile?.username) {
      normalizedUsername = profile.username;
    }

    setIsSavingIdentity(true);
    setIdentityError(null);

    try {
      let finalAvatarUrl: string | null = activeProfileAvatarUrl;

      // 1. If a new local gallery image was picked, upload bytes to Supabase Storage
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
      } else if (selectedPresetId) {
        finalAvatarUrl = selectedPresetId;
      }

      // 2. Call update_user_profile_identity RPC
      const { data: updatedProfile, error: rpcErr } = await supabase.rpc(
        'update_user_profile_identity',
        {
          p_display_name: trimmedDisplay,
          p_username: normalizedUsername,
          p_avatar_url: finalAvatarUrl,
        }
      );

      if (rpcErr) {
        setIdentityError(rpcErr.message || 'Failed to update profile identity.');
        scrollToError();
        return;
      }

      // 3. Update local cache and component state immediately, then refresh profile
      const nextAvatarUrl = updatedProfile?.avatar_url ?? finalAvatarUrl ?? null;
      setSavedAvatarState({ userId: user.id, url: nextAvatarUrl });
      setLocalGalleryBase64(null);
      setLocalGalleryUri(null);
      if (updatedProfile) {
        await setCachedData(`profile_${user.id}`, updatedProfile).catch(() => {});
      }
      await refreshProfile().catch(() => {});

      setIsEditingIdentity(false);
      setSaveSuccessMessage('Profile identity updated successfully.');
      setTimeout(() => setSaveSuccessMessage(null), 3500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An unexpected error occurred.';
      setIdentityError(msg);
      scrollToError();
    } finally {
      setIsSavingIdentity(false);
    }
  };

  // Sync Profile & Projects action
  const handleSyncProfileAndProjects = async () => {
    if (isSyncing || !user) return;
    setIsSyncing(true);
    try {
      await refreshProfile();
      const { data: projects } = await supabase
        .from('projects')
        .select('*')
        .eq('user_id', user.id);

      if (projects) {
        await setCachedData(`dashboard_${user.id}`, { projects });
      }

      setSyncSuccess(true);
      setTimeout(() => setSyncSuccess(false), 3000);
    } catch (err: unknown) {
      console.warn('[Account] Sync failed:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  // Clear Local Cache confirmation action
  const handleConfirmClearCache = async () => {
    setIsClearingCache(true);
    try {
      await clearAllUserCaches();
      if (user?.id) {
        await AsyncStorage.removeItem(getNotifPrePromptKey(user.id));
      }
      await AsyncStorage.removeItem(NOTIF_PREPROMPT_SEEN_KEY);
      setSaveSuccessMessage('Local cache cleared successfully.');
      setTimeout(() => setSaveSuccessMessage(null), 3500);
    } catch (err: unknown) {
      console.warn('[Account] Failed to clear local cache:', err);
    } finally {
      setIsClearingCache(false);
      setIsClearCacheModalVisible(false);
    }
  };

  // Sign out confirmation handlers
  const handleSignOutPress = () => {
    setIsSignOutModalVisible(true);
  };

  const handleConfirmSignOut = async () => {
    setIsSignOutLoading(true);
    try {
      await signOut();
    } catch (err: unknown) {
      console.warn('[Account] Error signing out:', err);
    } finally {
      setIsSignOutLoading(false);
      setIsSignOutModalVisible(false);
    }
  };

  // Delete modal handlers
  const openDeleteModal = () => {
    setConfirmationInput('');
    setDeleteErrorMessage(null);
    setIsRetryableError(false);
    setIsDeleteModalVisible(true);
  };

  const closeDeleteModal = () => {
    if (isDeleting) return;
    setIsDeleteModalVisible(false);
    setConfirmationInput('');
    setDeleteErrorMessage(null);
    setIsRetryableError(false);
  };

  const handleConfirmDeletion = async () => {
    if (!canConfirmDelete || isDeleting) return;

    setIsDeleting(true);
    setDeleteErrorMessage(null);
    setIsRetryableError(false);

    try {
      const res = await executeDeleteAccount(supabase);
      if (res.success) {
        await clearAllUserCaches().catch(() => {});
        setIsDeleteModalVisible(false);
        router.replace({
          pathname: '/(auth)/sign-in',
          params: { accountDeleted: 'true' },
        });
      } else {
        setDeleteErrorMessage(res.error || 'Failed to delete account.');
        setIsRetryableError(res.isRetryable ?? true);
      }
    } catch {
      setDeleteErrorMessage(
        'Could not complete deletion right now. Your account is still intact—please check your connection and try again.'
      );
      setIsRetryableError(true);
    } finally {
      setIsDeleting(false);
    }
  };

  // Appearance theme options
  const themeOptions: { mode: ThemeMode; label: string; icon: 'sun' | 'moon' | 'smartphone' }[] = [
    { mode: 'light', label: 'Light', icon: 'sun' },
    { mode: 'dark', label: 'Dark', icon: 'moon' },
    { mode: 'system', label: 'System', icon: 'smartphone' },
  ];

  const isUsernameSaveBlocked =
    canChangeUsername &&
    Boolean(editUsername.trim().replace(/^@+/, '')) &&
    !isUsernameAvailable;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <ThemedRefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
          />
        }
      >
        {/* Screen Header */}
        <View style={styles.screenHeader}>
          <Text
            style={[
              styles.screenTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
          >
            Profile & Settings
          </Text>
          <Text style={[styles.screenSubtitle, { color: colors.textSecondary }]}>
            Identity, appearance, and account preferences
          </Text>
        </View>

        {/* Success feedback toast */}
        {saveSuccessMessage && (
          <View style={[styles.successBanner, { backgroundColor: colors.limeSoft, borderColor: colors.lime }]}>
            <Feather name="check-circle" size={16} color={isDark ? colors.lime : '#2D6B10'} />
            <Text style={[styles.successBannerText, { color: isDark ? colors.lime : '#2D6B10' }]}>
              {saveSuccessMessage}
            </Text>
          </View>
        )}

        {/* ================================================================= */}
        {/* A. Identity Hero Section (Clean Editorial Header on colors.bg)    */}
        {/* ================================================================= */}
        <View style={styles.identityHero}>
          {/* Avatar with Camera / Edit Badge */}
          <Pressable
            onPress={openEditIdentity}
            style={({ pressed }) => [
              styles.avatarContainer,
              { opacity: pressed ? 0.85 : 1 },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Edit profile identity and avatar"
          >
            <UserAvatar
              avatarUrl={activeProfileAvatarUrl}
              displayName={profile?.display_name}
              size={76}
            />
            <View
              style={[
                styles.avatarEditBadge,
                {
                  backgroundColor: colors.lime,
                  borderColor: colors.bg,
                },
              ]}
            >
              <Feather name="camera" size={13} color="#172E03" />
            </View>
          </Pressable>

          {/* User Details */}
          <View style={styles.identityTextGroup}>
            <Text
              style={[
                styles.displayNameText,
                { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
              ]}
              numberOfLines={1}
            >
              {profile?.display_name || 'Builder'}
            </Text>

            {/* Code Blue @username Badge */}
            <Pressable
              onPress={openEditIdentity}
              style={({ pressed }) => [
                styles.usernameBadge,
                {
                  backgroundColor: colors.blueSoft,
                  borderColor: isDark ? 'rgba(130, 184, 255, 0.35)' : 'rgba(130, 184, 255, 0.4)',
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={profile?.username ? `@${profile.username}` : 'Claim username'}
            >
              <Feather name="at-sign" size={13} color={colors.blue} />
              <Text
                style={[
                  styles.usernameBadgeText,
                  { color: colors.blue, fontFamily: typography.fontFamilies.bold },
                ]}
                numberOfLines={1}
              >
                {profile?.username ? profile.username : 'Claim @username'}
              </Text>
            </Pressable>

            {/* Email (Strictly hides internal user ID) */}
            <Text style={[styles.emailText, { color: colors.textSecondary }]} numberOfLines={1}>
              {user?.email || 'No email registered'}
            </Text>

            {/* Standalone Edit Profile Button */}
            <Pressable
              onPress={openEditIdentity}
              style={({ pressed }) => [
                styles.editProfileButton,
                {
                  backgroundColor: colors.surfaceTint,
                  borderColor: colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Edit Profile"
            >
              <Feather name="edit-2" size={14} color={colors.textPrimary} />
              <Text
                style={[
                  styles.editProfileButtonText,
                  { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                ]}
                numberOfLines={1}
              >
                Edit Profile
              </Text>
            </Pressable>
          </View>
        </View>

        {/* ================================================================= */}
        {/* B. Edit Identity & Avatar Section (Collapsible / Toggleable)      */}
        {/* ================================================================= */}
        {isEditingIdentity && (
          <View
            style={[
              styles.editSectionCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.editSectionHeader}>
              <View style={styles.editSectionTitleGroup}>
                <Text
                  style={[
                    styles.editSectionTitle,
                    { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                  ]}
                >
                  Edit Identity & Avatar
                </Text>
                <Text style={[styles.editSectionSubtitle, { color: colors.textSecondary }]}>
                  Customize your presence across projects and leaderboards
                </Text>
              </View>
              <Pressable
                onPress={closeEditIdentity}
                disabled={isSavingIdentity}
                style={({ pressed }) => [
                  styles.closeEditBtn,
                  { backgroundColor: colors.surfaceTint, opacity: pressed ? 0.7 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Close editor"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Feather name="x" size={16} color={colors.textPrimary} />
              </Pressable>
            </View>

            {/* Avatar Selector Block */}
            <View style={styles.avatarPickerBlock}>
              <Text style={[styles.inputGroupLabel, { color: colors.textSecondary }]}>
                Choose Avatar
              </Text>

              {/* Gallery button row */}
              <View style={styles.galleryRow}>
                <UserAvatar
                  avatarUrl={localGalleryUri || selectedPresetId || profile?.avatar_url}
                  displayName={editDisplayName || profile?.display_name}
                  size={56}
                />
                <View style={styles.galleryButtonWrap}>
                  <AppButton
                    title="Choose from Gallery"
                    variant="secondary"
                    size="sm"
                    onPress={handlePickFromGallery}
                    disabled={isSavingIdentity}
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
                  const isSelected = selectedPresetId === preset.id;
                  return (
                    <Pressable
                      key={preset.id}
                      onPress={() => {
                        setSelectedPresetId(preset.id);
                        setLocalGalleryUri(null);
                        setLocalGalleryBase64(null);
                        setIdentityError(null);
                      }}
                      disabled={isSavingIdentity}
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

            {/* Display Name Input */}
            <AppInput
              label="Display Name"
              value={editDisplayName}
              onChangeText={setEditDisplayName}
              placeholder="e.g. Volt Builder"
              maxLength={32}
              autoCapitalize="words"
            />

            {/* Username Input with Real-Time Availability & Cooldown Lock */}
            <View style={styles.usernameInputBlock}>
              <UsernameInput
                label="Username"
                value={editUsername}
                onChangeText={setEditUsername}
                onAvailabilityChange={setIsUsernameAvailable}
                currentUsername={profile?.username}
                placeholder="volt"
                editable={canChangeUsername && !isSavingIdentity}
              />

              {/* 30-Day Cooldown Notice */}
              {!canChangeUsername ? (
                <View
                  style={[
                    styles.cooldownBanner,
                    {
                      backgroundColor: colors.coralSoft,
                      borderColor: colors.coral,
                    },
                  ]}
                >
                  <Feather name="lock" size={14} color={colors.coral} style={{ marginTop: 2 }} />
                  <Text style={[styles.cooldownText, { color: colors.coral }]}>
                    Next username change available on {cooldownStatus.nextChangeDate} (
                    {cooldownStatus.daysRemaining}d remaining). Display name and avatar can still be updated.
                  </Text>
                </View>
              ) : (
                <Text style={[styles.cooldownNotice, { color: colors.textTertiary }]}>
                  You can change your @username once every 30 days.
                </Text>
              )}
            </View>

            {/* Error Message */}
            {identityError && (
              <View
                onLayout={registerErrorY}
                style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}
              >
                <Feather name="alert-circle" size={15} color={colors.coral} />
                <Text style={[styles.errorBannerText, { color: colors.coral }]}>
                  {identityError}
                </Text>
              </View>
            )}

            {/* Action Row */}
            <View style={styles.editActionRow}>
              <AppButton
                title="Cancel"
                variant="secondary"
                size="md"
                onPress={closeEditIdentity}
                disabled={isSavingIdentity}
                style={styles.halfButton}
              />
              <AppButton
                title="Save Changes"
                variant="primary"
                size="md"
                onPress={handleSaveIdentity}
                isLoading={isSavingIdentity}
                disabled={isSavingIdentity || isUsernameSaveBlocked}
                style={styles.halfButton}
              />
            </View>
          </View>
        )}

        {/* ================================================================= */}
        {/* 1. Appearance & Theme Selector (Draggable SegmentedPillControl)   */}
        {/* ================================================================= */}
        <View style={styles.sectionWrap}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
          >
            Appearance
          </Text>
          <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
            Switch between Warm-White Light, Pure-Black Dark, and System modes in 1 tap.
          </Text>

          <SegmentedPillControl
            options={themeOptions.map((opt) => ({
              value: opt.mode,
              label: opt.label,
              icon: (
                <Feather
                  name={opt.icon}
                  size={15}
                  color={
                    themeMode === opt.mode
                      ? isDark
                        ? colors.lime
                        : '#1D4ED8'
                      : colors.textTertiary
                  }
                />
              ),
            }))}
            value={themeMode}
            onChange={(mode) => setThemeMode(mode as ThemeMode)}
            accessibilityLabel="Select appearance theme mode"
          />
        </View>

        {/* ================================================================= */}
        {/* 2. Motion & Experience Section                                    */}
        {/* ================================================================= */}
        <View style={styles.sectionWrap}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
          >
            Motion & Experience
          </Text>

          <View style={styles.hairlineList}>
            {/* Reduce Animations Row */}
            <View style={styles.navRow}>
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="zap-off" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Reduce Animations
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Minimize UI motion, spring physics, and confetti
                  </Text>
                </View>
              </View>
              <PillSwitch
                value={reduceAnimations}
                onValueChange={setReduceAnimations}
                accessibilityLabel="Toggle reduce animations"
              />
            </View>

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            {/* Haptic Feedback Row */}
            <View style={styles.navRow}>
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="smartphone" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Haptic Feedback
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Tactile vibrations for taps and completions
                  </Text>
                </View>
              </View>
              <PillSwitch
                value={hapticsEnabled}
                onValueChange={setHapticsEnabled}
                accessibilityLabel="Toggle haptic feedback"
              />
            </View>
          </View>
        </View>

        {/* ================================================================= */}
        {/* 3. Notifications Section                                          */}
        {/* ================================================================= */}
        <View style={styles.sectionWrap}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
          >
            Notifications
          </Text>

          <View style={styles.hairlineList}>
            {/* Daily Reminders Row */}
            <View style={styles.navRow}>
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="bell" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Daily Reminders
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Smart local reminder that silences once you log
                  </Text>
                </View>
              </View>
              <PillSwitch
                value={dailyRemindersEnabled}
                onValueChange={handleToggleDailyReminders}
                accessibilityLabel="Toggle daily reminders"
              />
            </View>

            {dailyRemindersEnabled ? (
              <>
                <View style={[styles.hairline, { backgroundColor: colors.border }]} />

                {/* Reminder Time Row */}
                <View style={styles.sprintDurationWrap}>
                  <View style={styles.navRowLeft}>
                    <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                      <Feather name="clock" size={17} color={colors.textPrimary} />
                    </View>
                    <View style={styles.navRowTextGroup}>
                      <Text
                        style={[
                          styles.navRowTitle,
                          { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                        ]}
                      >
                        Reminder Time
                      </Text>
                      <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                        When to notify you each evening
                      </Text>
                    </View>
                  </View>

                  <SegmentedPillControl
                    options={[
                      { value: '19', label: '7 PM' },
                      { value: '20', label: '8 PM' },
                      { value: '21', label: '9 PM' },
                      { value: '22', label: '10 PM' },
                    ]}
                    value={String(reminderHour)}
                    onChange={handleReminderHourChange}
                    accessibilityLabel="Select reminder time"
                  />
                </View>
              </>
            ) : null}

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            {/* Group Activity Alerts Row */}
            <View style={styles.navRow}>
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="users" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Group Activity Alerts
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Push notifications when members join or groups start
                  </Text>
                </View>
              </View>
              <PillSwitch
                value={groupAlertsEnabled}
                onValueChange={handleToggleGroupAlerts}
                accessibilityLabel="Toggle group activity alerts"
              />
            </View>

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            {/* Permissions Navigation Row */}
            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                { opacity: pressed ? 0.7 : 1 },
              ]}
              onPress={() => router.push('/permissions')}
              accessibilityRole="button"
              accessibilityLabel="Manage system permissions"
            >
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="shield" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Permissions
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Manage notifications, photos, and device access
                  </Text>
                </View>
              </View>

              <View style={styles.navRowRightPillGroup}>
                <View
                  style={[
                    styles.statusPillBadge,
                    {
                      backgroundColor:
                        permissionStatus === 'granted' ? colors.limeSoft : colors.coralSoft,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillBadgeText,
                      {
                        color:
                          permissionStatus === 'granted'
                            ? isDark
                              ? colors.lime
                              : '#2D6B10'
                            : colors.coral,
                      },
                    ]}
                  >
                    {permissionStatus === 'granted' ? 'All Set' : 'Action Needed'}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.textTertiary} />
              </View>
            </Pressable>
          </View>
        </View>

        {/* ================================================================= */}
        {/* 4. Challenge Preferences Section                                  */}
        {/* ================================================================= */}
        <View style={styles.sectionWrap}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
          >
            Challenge Preferences
          </Text>

          <View style={styles.hairlineList}>
            {/* Default Sprint Duration Row */}
            <View style={styles.sprintDurationWrap}>
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="clock" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Default Sprint Duration
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Preset length when creating new challenges
                  </Text>
                </View>
              </View>

              <SegmentedPillControl
                options={[
                  { value: '15', label: '15 Days' },
                  { value: '30', label: '30 Days' },
                ]}
                value={String(defaultSprintDays)}
                onChange={(val) => setDefaultSprintDays(Number(val) as 15 | 30)}
                accessibilityLabel="Select default sprint duration"
              />
            </View>

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            {/* Account Timezone Row */}
            <View style={styles.navRow}>
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="globe" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Account Timezone
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Based on your challenge schedule
                  </Text>
                </View>
              </View>
              <View style={[styles.timezonePill, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
                <Text style={[styles.timezonePillText, { color: colors.textSecondary }]}>
                  {profile?.timezone_name || 'Asia/Kolkata'}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* ================================================================= */}
        {/* 4. Data & Sync Section                                            */}
        {/* ================================================================= */}
        <View style={styles.sectionWrap}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
          >
            Data & Sync
          </Text>

          <View style={styles.hairlineList}>
            {/* Sync Profile & Projects Row */}
            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                { opacity: pressed ? 0.75 : 1 },
              ]}
              onPress={handleSyncProfileAndProjects}
              disabled={isSyncing}
              accessibilityRole="button"
              accessibilityLabel="Sync profile and projects data"
            >
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="refresh-cw" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Sync Profile & Projects
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Refresh cloud data and update local storage
                  </Text>
                </View>
              </View>
              {isSyncing ? (
                <ActivityIndicator size="small" color={isDark ? colors.lime : colors.textPrimary} />
              ) : syncSuccess ? (
                <View
                  style={[
                    styles.syncedBadge,
                    {
                      backgroundColor: colors.limeSoft,
                      borderColor: colors.lime,
                    },
                  ]}
                >
                  <Feather name="check" size={11} color={isDark ? colors.lime : '#2D6B10'} />
                  <Text
                    style={[
                      styles.syncedBadgeText,
                      { color: isDark ? colors.lime : '#2D6B10', fontFamily: typography.fontFamilies.bold },
                    ]}
                    numberOfLines={1}
                  >
                    Synced
                  </Text>
                </View>
              ) : (
                <Feather name="chevron-right" size={18} color={colors.textTertiary} />
              )}
            </Pressable>

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            {/* Clear Local Cache Row */}
            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                { opacity: pressed ? 0.75 : 1 },
              ]}
              onPress={() => setIsClearCacheModalVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Clear local cache"
            >
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="database" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Clear Local Cache
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Free up device storage without logging out
                  </Text>
                </View>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </Pressable>
          </View>
        </View>

        {/* ================================================================= */}
        {/* 5. Account Section                                                */}
        {/* ================================================================= */}
        <View style={styles.sectionWrap}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
          >
            Account
          </Text>

          <View style={styles.hairlineList}>
            {/* Sign Out Row */}
            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                { opacity: pressed ? 0.75 : 1 },
              ]}
              onPress={handleSignOutPress}
              disabled={isSignOutLoading}
              accessibilityRole="button"
              accessibilityLabel="Sign out of account"
            >
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="log-out" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Sign Out
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Safely log out of this device
                  </Text>
                </View>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </Pressable>

            <View style={[styles.hairline, { backgroundColor: colors.border }]} />

            {/* Delete Account & Data Row */}
            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                { opacity: pressed ? 0.75 : 1 },
              ]}
              onPress={openDeleteModal}
              accessibilityRole="button"
              accessibilityLabel="Delete Account and Data"
            >
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.coralSoft }]}>
                  <Feather name="trash-2" size={17} color={colors.coral} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.coral, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Delete Account & Data
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Permanently erase account and history
                  </Text>
                </View>
              </View>
              <Feather name="chevron-right" size={18} color={colors.coral} />
            </Pressable>
          </View>
        </View>

        {/* ================================================================= */}
        {/* Compact Legal Footer                                              */}
        {/* ================================================================= */}
        <View style={styles.legalFooter}>
          <View style={styles.legalLinksRow}>
            <Pressable
              onPress={() => router.push('/privacy')}
              accessibilityRole="link"
              accessibilityLabel="Privacy Policy"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.legalLinkText, { color: colors.textSecondary }]}>
                Privacy Policy
              </Text>
            </Pressable>
            <Text style={[styles.legalDividerText, { color: colors.textTertiary }]}>·</Text>
            <Pressable
              onPress={() => router.push('/terms')}
              accessibilityRole="link"
              accessibilityLabel="Terms of Service"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={[styles.legalLinkText, { color: colors.textSecondary }]}>
                Terms of Service
              </Text>
            </Pressable>
          </View>
          <Text style={[styles.appVersionText, { color: colors.textTertiary }]}>
            App Steps v1.0.0
          </Text>
        </View>
      </ScrollView>

      {/* Themed Sign Out Confirmation Modal */}
      <ConfirmModal
        visible={isSignOutModalVisible}
        title="Sign Out?"
        description="You can sign back in at any time with your credentials. Your cached data will remain secure on this device."
        confirmText="Sign Out"
        cancelText="Cancel"
        confirmVariant="destructive"
        isLoading={isSignOutLoading}
        onCancel={() => setIsSignOutModalVisible(false)}
        onConfirm={handleConfirmSignOut}
      />

      {/* Themed Clear Local Cache Confirmation Modal */}
      <ConfirmModal
        visible={isClearCacheModalVisible}
        title="Clear Local Cache?"
        description="This will clear locally stored project and log caches. Your account remains signed in, and fresh data will reload on your next visit."
        confirmText="Clear Cache"
        cancelText="Cancel"
        confirmVariant="destructive"
        isLoading={isClearingCache}
        onCancel={() => setIsClearCacheModalVisible(false)}
        onConfirm={handleConfirmClearCache}
      />

      {/* Delete Account Confirmation Modal */}
      <Modal
        visible={isDeleteModalVisible}
        animationType="slide"
        transparent
        onRequestClose={closeDeleteModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { backgroundColor: colors.surface }]}>
            {/* Modal Header */}
            <View style={[styles.modalHeaderRow, { borderBottomColor: colors.border }]}>
              <Text
                style={[
                  styles.modalTitle,
                  { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                ]}
              >
                Delete Account & Data
              </Text>
              <Pressable
                onPress={closeDeleteModal}
                disabled={isDeleting}
                style={({ pressed }) => [
                  styles.modalCloseBtn,
                  { backgroundColor: colors.surfaceTint, opacity: pressed ? 0.7 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Close delete confirmation"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Feather name="x" size={16} color={colors.textPrimary} />
              </Pressable>
            </View>

            {/* Modal Body */}
            <ScrollView
              style={styles.modalBodyScroll}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={[styles.warningBox, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}>
                <Feather name="alert-triangle" size={16} color={colors.coral} style={{ marginTop: 2 }} />
                <Text style={[styles.warningBoxText, { color: colors.coral }]}>
                  This action is irreversible. All of your personal data will be wiped permanently from our systems.
                </Text>
              </View>

              <Text
                style={[
                  styles.erasedListTitle,
                  { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                ]}
              >
                What will be permanently erased:
              </Text>

              <View style={styles.erasedItemsList}>
                {ACCOUNT_DELETION_ERASED_ITEMS.map((item, index) => (
                  <View key={index} style={styles.erasedItemRow}>
                    <Feather name="check" size={13} color={colors.coral} style={{ marginTop: 2 }} />
                    <Text style={[styles.erasedItemText, { color: colors.textSecondary }]}>
                      {item}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.confirmationInputSection}>
                <Text
                  style={[
                    styles.confirmationInputLabel,
                    { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                  ]}
                >
                  Type <Text style={{ color: colors.coral, fontFamily: typography.fontFamilies.bold }}>DELETE</Text> to confirm:
                </Text>
                <AppInput
                  value={confirmationInput}
                  onChangeText={setConfirmationInput}
                  placeholder="DELETE"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!isDeleting}
                  error={deleteErrorMessage || undefined}
                  testID="delete-confirmation-input"
                />
              </View>

              {isRetryableError && (
                <Text style={[styles.retryableNote, { color: colors.coral }]}>
                  Connection issue detected. Your account has NOT been modified. You may safely retry.
                </Text>
              )}

              {/* Action Buttons */}
              <View style={styles.modalActionRow}>
                <AppButton
                  title="Cancel"
                  variant="secondary"
                  size="md"
                  onPress={closeDeleteModal}
                  disabled={isDeleting}
                  style={styles.halfButton}
                />
                <AppButton
                  title="Delete"
                  variant="destructive"
                  size="md"
                  onPress={handleConfirmDeletion}
                  disabled={!canConfirmDelete || isDeleting}
                  isLoading={isDeleting}
                  style={styles.halfButton}
                  testID="confirm-delete-button"
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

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
          setIdentityError(null);
          setPendingCrop(null);
        }}
      />

      {/* Global Tab Navigation */}
      <BottomNav activeTab="profile" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 110,
    gap: 28,
  },
  screenHeader: {
    gap: 4,
  },
  screenTitle: {
    fontSize: 26,
    lineHeight: 32,
  },
  screenSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },

  // Success Feedback Toast
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  successBannerText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    flex: 1,
  },

  // Permissions Status Pill
  navRowRightPillGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusPillBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  statusPillBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },

  // Identity Hero Section
  identityHero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  avatarContainer: {
    position: 'relative',
  },
  avatarEditBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  identityTextGroup: {
    flex: 1,
    gap: 6,
    alignItems: 'flex-start',
  },
  displayNameText: {
    fontSize: 22,
    lineHeight: 28,
  },
  usernameBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  usernameBadgeText: {
    fontSize: 13,
    lineHeight: 17,
  },
  emailText: {
    fontSize: 13,
    lineHeight: 18,
  },
  editProfileButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  editProfileButtonText: {
    fontSize: 13,
    lineHeight: 18,
  },

  // Edit Identity Section Card
  editSectionCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 16,
  },
  editSectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  editSectionTitleGroup: {
    flex: 1,
    gap: 2,
  },
  editSectionTitle: {
    fontSize: 17,
    lineHeight: 23,
  },
  editSectionSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  closeEditBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Avatar Picker Block
  avatarPickerBlock: {
    gap: 10,
  },
  inputGroupLabel: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  galleryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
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

  // Username Input Block
  usernameInputBlock: {
    gap: 6,
  },
  cooldownBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 4,
  },
  cooldownText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    flex: 1,
  },
  cooldownNotice: {
    fontSize: 12,
    lineHeight: 16,
    paddingHorizontal: 4,
  },

  // Error Banner
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  errorBannerText: {
    fontSize: 13,
    lineHeight: 17,
    flex: 1,
  },

  // Edit Action Row
  editActionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
  halfButton: {
    flex: 1,
    minWidth: 0,
  },

  // Appearance & List Section
  sectionWrap: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 17,
    lineHeight: 23,
  },
  sectionSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },

  // Sprint Duration Block inside Hairline List
  sprintDurationWrap: {
    paddingVertical: 14,
    gap: 12,
  },

  // Hairline List
  hairlineList: {
    marginTop: 4,
  },
  hairline: {
    height: 1,
    width: '100%',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    minHeight: 52,
  },
  navRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  navIconSquircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navRowTextGroup: {
    flex: 1,
    gap: 2,
  },
  navRowTitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  navRowSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  timezonePill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  timezonePillText: {
    fontSize: 12,
    lineHeight: 16,
  },
  syncedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  syncedBadgeText: {
    fontSize: 12,
    lineHeight: 16,
  },

  // Compact Legal Footer
  legalFooter: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 28,
    marginBottom: 24,
    gap: 8,
  },
  legalLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  legalLinkText: {
    fontSize: 12,
    lineHeight: 16,
  },
  legalDividerText: {
    fontSize: 12,
    lineHeight: 16,
  },
  appVersionText: {
    fontSize: 12,
    lineHeight: 16,
  },

  // Delete Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingBottom: 32,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 18,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 18,
    lineHeight: 24,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBodyScroll: {
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  warningBoxText: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  erasedListTitle: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 10,
  },
  erasedItemsList: {
    gap: 8,
    marginBottom: 18,
  },
  erasedItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  erasedItemText: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  confirmationInputSection: {
    gap: 8,
    marginBottom: 16,
  },
  confirmationInputLabel: {
    fontSize: 13,
    lineHeight: 18,
  },
  retryableNote: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 12,
  },
  modalActionRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
    marginBottom: 12,
  },
});
