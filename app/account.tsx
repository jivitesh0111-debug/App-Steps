/**
 * app/account.tsx
 * Profile & Settings Screen adhering to App Steps Design Rules (Section 13).
 * Features:
 * - Clean 4th tab Profile screen with BottomNav.
 * - Profile header card with Lilac monogram squircle, user metadata, and inline/modal display name editor.
 * - Appearance & Theme Selector (Section 13.2) with 3 modes (Light, Dark, System) in 1 tap.
 * - Settings & Legal list with clean rows and >= 48dp touch targets.
 * - Self-service Danger Zone account deletion flow with confirmation.
 * - ZERO emojis across the entire screen.
 */

import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/features/auth';
import { supabase } from '../src/lib/supabase';
import {
  executeDeleteAccount,
  isDeleteConfirmationValid,
  ACCOUNT_DELETION_ERASED_ITEMS,
} from '../src/lib/account-service';
import { clearAllUserCaches, setCachedData } from '../src/lib/offlineCache';
import { BottomNav } from '../src/components/BottomNav';
import { useTheme } from '../src/context/ThemeContext';
import { ThemeMode } from '../src/theme';
import {
  AppButton,
  AppCard,
  AppInput,
  ThemedRefreshControl,
  ConfirmModal,
} from '../src/components/ui';

export default function AccountScreen() {
  const router = useRouter();
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { colors, typography, isDark, themeMode, setThemeMode } = useTheme();

  // Refresh state
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Edit Display Name state
  const [isEditingName, setIsEditingName] = useState(false);
  const [editNameValue, setEditNameValue] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [isSavingName, setIsSavingName] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);

  // Delete modal state
  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
  const [isSignOutModalVisible, setIsSignOutModalVisible] = useState(false);
  const [confirmationInput, setConfirmationInput] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);
  const [isRetryableError, setIsRetryableError] = useState(false);
  const [isSignOutLoading, setIsSignOutLoading] = useState(false);

  const canConfirmDelete = isDeleteConfirmationValid(confirmationInput);

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await refreshProfile();
    } catch {
      // Offline fallback preserves existing profile
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshProfile]);

  // Edit Display Name Handlers
  const openEditName = () => {
    setEditNameValue(profile?.display_name || '');
    setNameError(null);
    setSaveSuccessMessage(null);
    setIsEditingName(true);
  };

  const closeEditName = () => {
    if (isSavingName) return;
    setIsEditingName(false);
    setNameError(null);
  };

  const handleSaveDisplayName = async () => {
    const trimmed = editNameValue.trim();
    if (trimmed.length < 2) {
      setNameError('Display name must be at least 2 characters.');
      return;
    }
    if (trimmed.length > 32) {
      setNameError('Display name cannot exceed 32 characters.');
      return;
    }

    if (!user) {
      setNameError('User session expired. Please sign in again.');
      return;
    }

    setIsSavingName(true);
    setNameError(null);

    try {
      // 1. Try update_display_name RPC first
      const { error: rpcErr } = await supabase.rpc('update_display_name', {
        p_display_name: trimmed,
      });

      if (rpcErr) {
        // Fallback to direct table update (strictly display_name only, no updated_at)
        const { error: tableErr } = await supabase
          .from('profiles')
          .update({ display_name: trimmed })
          .eq('id', user.id);

        if (tableErr) {
          setNameError(tableErr.message || rpcErr.message || 'Failed to update display name.');
          return;
        }
      }

      // Update local offline cache and refresh AuthContext
      if (profile) {
        const updated = { ...profile, display_name: trimmed };
        await setCachedData(`profile_${user.id}`, updated).catch(() => {});
      }
      await refreshProfile().catch(() => {});

      setIsEditingName(false);
      setSaveSuccessMessage('Display name updated successfully.');
      setTimeout(() => setSaveSuccessMessage(null), 3500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An unexpected error occurred.';
      setNameError(msg);
    } finally {
      setIsSavingName(false);
    }
  };

  // Sign out confirmation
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

  // Avatar initial letter
  const avatarLetter = (
    profile?.display_name?.trim()?.charAt(0) ||
    user?.email?.charAt(0) ||
    'U'
  ).toUpperCase();

  // Theme mode selector options
  const themeOptions: { mode: ThemeMode; label: string; icon: 'sun' | 'moon' | 'smartphone' }[] = [
    { mode: 'light', label: 'Light', icon: 'sun' },
    { mode: 'dark', label: 'Dark', icon: 'moon' },
    { mode: 'system', label: 'System', icon: 'smartphone' },
  ];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ScrollView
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
        {/* Header Title Section */}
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
            Account preferences, appearance, and data stewardship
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

        {/* 1. Profile Header Card */}
        <AppCard style={styles.profileCard}>
          <View style={styles.profileCardContent}>
            {/* Lilac Monogram Avatar Squircle */}
            <View
              style={[
                styles.avatarSquircle,
                {
                  backgroundColor: colors.lilacSoft,
                  borderColor: isDark ? 'rgba(197, 165, 255, 0.3)' : 'rgba(197, 165, 255, 0.4)',
                },
              ]}
            >
              <Text
                style={[
                  styles.avatarText,
                  {
                    color: isDark ? colors.lilac : '#7C3AED',
                    fontFamily: typography.fontFamilies.bold,
                  },
                ]}
              >
                {avatarLetter}
              </Text>
            </View>

            {/* Profile Info */}
            <View style={styles.profileInfoBlock}>
              <View style={styles.nameRow}>
                <Text
                  style={[
                    styles.displayNameText,
                    { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                  ]}
                  numberOfLines={1}
                >
                  {profile?.display_name || 'Builder'}
                </Text>
                <Pressable
                  onPress={openEditName}
                  style={({ pressed }) => [
                    styles.editIconBtn,
                    {
                      backgroundColor: colors.surfaceTint,
                      borderColor: colors.border,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Edit display name"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Feather name="edit-2" size={13} color={colors.textPrimary} />
                  <Text style={[styles.editIconBtnText, { color: colors.textPrimary }]}>Edit</Text>
                </Pressable>
              </View>

              <Text style={[styles.emailText, { color: colors.textSecondary }]} numberOfLines={1}>
                {user?.email || 'No email registered'}
              </Text>

              {/* Timezone pill */}
              <View style={styles.timezoneRow}>
                <Feather name="clock" size={12} color={colors.textTertiary} />
                <Text style={[styles.timezoneText, { color: colors.textSecondary }]}>
                  {profile?.timezone_name || 'UTC'}
                </Text>
              </View>
            </View>
          </View>

          {/* Inline Edit Form when editing name */}
          {isEditingName && (
            <View style={[styles.inlineEditBlock, { borderTopColor: colors.border }]}>
              <AppInput
                label="Edit Display Name"
                value={editNameValue}
                onChangeText={setEditNameValue}
                placeholder="Enter your name"
                error={nameError}
                autoFocus
                maxLength={32}
              />
              <View style={styles.inlineEditActions}>
                <AppButton
                  title="Cancel"
                  variant="secondary"
                  size="md"
                  onPress={closeEditName}
                  disabled={isSavingName}
                  style={styles.inlineButtonFlex}
                />
                <AppButton
                  title="Save Name"
                  variant="primary"
                  size="md"
                  onPress={handleSaveDisplayName}
                  isLoading={isSavingName}
                  style={styles.inlineButtonFlex}
                />
              </View>
            </View>
          )}
        </AppCard>

        {/* 2. Appearance & Theme Selector (Section 13.2) */}
        <View style={styles.sectionContainer}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
          >
            Appearance
          </Text>
          <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
            Switch between Warm-White Light, Pure-Black Dark, and System modes in one tap.
          </Text>

          <View
            style={[
              styles.themeSegmentTrack,
              {
                backgroundColor: colors.surfaceTint,
                borderColor: colors.border,
              },
            ]}
          >
            {themeOptions.map((opt) => {
              const isActive = themeMode === opt.mode;
              return (
                <Pressable
                  key={opt.mode}
                  onPress={() => setThemeMode(opt.mode)}
                  style={({ pressed }) => [
                    styles.themeSegmentBtn,
                    {
                      backgroundColor: isActive
                        ? isDark
                          ? '#242424'
                          : '#FFFFFF'
                        : 'transparent',
                      borderColor: isActive ? colors.border : 'transparent',
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  accessibilityLabel={`${opt.label} mode`}
                >
                  <Feather
                    name={opt.icon}
                    size={16}
                    color={isActive ? (isDark ? colors.lime : '#1D4ED8') : colors.textTertiary}
                  />
                  <Text
                    style={[
                      styles.themeSegmentText,
                      {
                        color: isActive ? colors.textPrimary : colors.textSecondary,
                        fontFamily: isActive
                          ? typography.fontFamilies.bold
                          : typography.fontFamilies.regular,
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 3. Settings & Legal List */}
        <View style={styles.sectionContainer}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
          >
            Settings & Legal
          </Text>

          <AppCard style={styles.listCard}>
            {/* Privacy Policy Row */}
            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                { borderBottomColor: colors.border, opacity: pressed ? 0.75 : 1 },
              ]}
              onPress={() => router.push('/privacy')}
              accessibilityRole="button"
              accessibilityLabel="Read Privacy Policy"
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
                    Privacy Policy
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Data handling & PostgreSQL RLS
                  </Text>
                </View>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </Pressable>

            {/* Terms of Service Row */}
            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                { borderBottomColor: colors.border, opacity: pressed ? 0.75 : 1 },
              ]}
              onPress={() => router.push('/terms')}
              accessibilityRole="button"
              accessibilityLabel="Read Terms of Service"
            >
              <View style={styles.navRowLeft}>
                <View style={[styles.navIconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="file-text" size={17} color={colors.textPrimary} />
                </View>
                <View style={styles.navRowTextGroup}>
                  <Text
                    style={[
                      styles.navRowTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Terms of Service
                  </Text>
                  <Text style={[styles.navRowSubtitle, { color: colors.textSecondary }]}>
                    Plain-language builder terms
                  </Text>
                </View>
              </View>
              <Feather name="chevron-right" size={18} color={colors.textTertiary} />
            </Pressable>

            {/* Sign Out Row */}
            <Pressable
              style={({ pressed }) => [
                styles.navRow,
                styles.navRowLast,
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
          </AppCard>
        </View>

        {/* 4. Danger Zone Card */}
        <View style={styles.sectionContainer}>
          <AppCard
            style={[
              styles.dangerCard,
              {
                backgroundColor: isDark ? '#140C0A' : '#FFF8F6',
                borderColor: isDark ? 'rgba(255, 128, 93, 0.35)' : 'rgba(255, 128, 93, 0.4)',
              },
            ]}
          >
            <View style={styles.dangerHeaderRow}>
              <View style={[styles.dangerIconSquircle, { backgroundColor: colors.coralSoft }]}>
                <Feather name="alert-triangle" size={17} color={colors.coral} />
              </View>
              <View style={styles.dangerHeaderTextGroup}>
                <Text
                  style={[
                    styles.dangerTitle,
                    { color: colors.coral, fontFamily: typography.fontFamilies.bold },
                  ]}
                >
                  Danger Zone
                </Text>
                <Text style={[styles.dangerSubtitle, { color: colors.textSecondary }]}>
                  Irreversible account and data removal
                </Text>
              </View>
            </View>

            <Text style={[styles.dangerDescription, { color: colors.textSecondary }]}>
              Permanently delete your account, authentication identity, and all stored projects,
              daily logs, milestones, streaks, and achievements.
            </Text>

            <AppButton
              title="Delete Account & Data"
              variant="destructive"
              size="md"
              onPress={openDeleteModal}
              leftIcon={<Feather name="trash-2" size={16} color="#FFFFFF" />}
              style={styles.dangerButton}
            />
          </AppCard>
        </View>
      </ScrollView>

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

            <ScrollView
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* Warning Banner (Feather alert-triangle, zero emojis) */}
              <View
                style={[
                  styles.warningBanner,
                  { backgroundColor: colors.coralSoft, borderColor: colors.coral },
                ]}
              >
                <Feather name="alert-triangle" size={18} color={colors.coral} style={styles.warningIcon} />
                <Text style={[styles.warningBannerText, { color: isDark ? colors.coral : '#C2410C' }]}>
                  This action is permanent and cannot be undone. All your progress will be irreversibly erased.
                </Text>
              </View>

              {/* Erased entities checklist */}
              <Text
                style={[
                  styles.erasedSectionTitle,
                  { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                ]}
              >
                The following data will be permanently wiped immediately:
              </Text>
              <View style={styles.erasedList}>
                {ACCOUNT_DELETION_ERASED_ITEMS.map((item, idx) => (
                  <View key={idx} style={styles.erasedItemRow}>
                    <Feather name="x-circle" size={13} color={colors.coral} style={styles.erasedBullet} />
                    <Text style={[styles.erasedItemText, { color: colors.textSecondary }]}>
                      {item}
                    </Text>
                  </View>
                ))}
              </View>

              {/* Error Message & Retry */}
              {deleteErrorMessage && (
                <View
                  style={[
                    styles.modalErrorBanner,
                    { backgroundColor: colors.coralSoft, borderColor: colors.coral },
                  ]}
                >
                  <Text style={[styles.modalErrorText, { color: isDark ? colors.coral : '#C2410C' }]}>
                    {deleteErrorMessage}
                  </Text>
                  {isRetryableError && (
                    <AppButton
                      title="Retry Deletion"
                      variant="destructive"
                      size="sm"
                      onPress={handleConfirmDeletion}
                      disabled={isDeleting}
                      style={styles.retryBtn}
                    />
                  )}
                </View>
              )}

              {/* Confirmation Input */}
              <View style={styles.confirmationInputBlock}>
                <Text style={[styles.confirmationPrompt, { color: colors.textSecondary }]}>
                  To confirm permanent deletion, type{' '}
                  <Text style={[styles.boldPrompt, { color: colors.textPrimary }]}>DELETE</Text>{' '}
                  in all caps below:
                </Text>
                <AppInput
                  value={confirmationInput}
                  onChangeText={setConfirmationInput}
                  placeholder="DELETE"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!isDeleting}
                  focusAccent="coral"
                />
              </View>

              {/* Action Buttons */}
              <View style={styles.modalActionsRow}>
                <AppButton
                  title="Cancel"
                  variant="secondary"
                  size="md"
                  onPress={closeDeleteModal}
                  disabled={isDeleting}
                  style={styles.modalActionBtn}
                />
                <AppButton
                  title="Confirm Deletion"
                  variant="destructive"
                  size="md"
                  onPress={handleConfirmDeletion}
                  disabled={!canConfirmDelete || isDeleting}
                  isLoading={isDeleting}
                  style={styles.modalActionBtn}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Sign Out Themed Confirmation Modal */}
      <ConfirmModal
        visible={isSignOutModalVisible}
        title="Sign Out"
        description="Are you sure you want to sign out of App Steps?"
        confirmText="Sign Out"
        confirmVariant="destructive"
        isLoading={isSignOutLoading}
        onCancel={() => setIsSignOutModalVisible(false)}
        onConfirm={handleConfirmSignOut}
      />

      {/* 4-Tab Bottom Navigation */}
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
    paddingTop: 16,
    paddingBottom: 40,
    gap: 20,
  },
  screenHeader: {
    marginBottom: 4,
  },
  screenTitle: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.6,
  },
  screenSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  successBannerText: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  profileCard: {
    padding: 18,
  },
  profileCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avatarSquircle: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  avatarText: {
    fontSize: 26,
    lineHeight: 32,
  },
  profileInfoBlock: {
    flex: 1,
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  displayNameText: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
    flex: 1,
  },
  editIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  editIconBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  emailText: {
    fontSize: 13,
    lineHeight: 17,
  },
  timezoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  timezoneText: {
    fontSize: 12,
    lineHeight: 16,
  },
  inlineEditBlock: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
  },
  inlineEditActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  inlineButtonFlex: {
    flex: 1,
  },
  sectionContainer: {
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  themeSegmentTrack: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 4,
    borderWidth: 1,
  },
  themeSegmentBtn: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  themeSegmentText: {
    fontSize: 13,
  },
  listCard: {
    padding: 0,
    overflow: 'hidden',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  navRowLast: {
    borderBottomWidth: 0,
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
  dangerCard: {
    padding: 18,
    borderWidth: 1,
    gap: 12,
  },
  dangerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dangerIconSquircle: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerHeaderTextGroup: {
    flex: 1,
    gap: 2,
  },
  dangerTitle: {
    fontSize: 16,
    lineHeight: 20,
  },
  dangerSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  dangerDescription: {
    fontSize: 13,
    lineHeight: 18,
  },
  dangerButton: {
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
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
  modalScrollContent: {
    padding: 24,
    gap: 16,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  warningIcon: {
    marginTop: 2,
  },
  warningBannerText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    flex: 1,
  },
  erasedSectionTitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  erasedList: {
    gap: 6,
  },
  erasedItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  erasedBullet: {
    marginTop: 1,
  },
  erasedItemText: {
    fontSize: 13,
    lineHeight: 17,
  },
  modalErrorBanner: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  modalErrorText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  retryBtn: {
    alignSelf: 'flex-start',
  },
  confirmationInputBlock: {
    gap: 8,
    marginTop: 4,
  },
  confirmationPrompt: {
    fontSize: 13,
    lineHeight: 18,
  },
  boldPrompt: {
    fontWeight: '700',
  },
  modalActionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  modalActionBtn: {
    flex: 1,
  },
});
