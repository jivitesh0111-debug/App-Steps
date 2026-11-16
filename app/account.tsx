import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/features/auth';
import { supabase } from '../src/lib/supabase';
import {
  executeDeleteAccount,
  isDeleteConfirmationValid,
  ACCOUNT_DELETION_ERASED_ITEMS,
} from '../src/lib/account-service';
import { clearAllUserCaches } from '../src/lib/offlineCache';
import { theme } from '../src/theme';

export default function AccountScreen() {
  const router = useRouter();
  const { user, profile, signOut } = useAuth();

  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState(false);
  const [confirmationInput, setConfirmationInput] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);
  const [isRetryableError, setIsRetryableError] = useState(false);
  const [isSignOutLoading, setIsSignOutLoading] = useState(false);

  const canConfirmDelete = isDeleteConfirmationValid(confirmationInput);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const handleSignOutPress = () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out of App Steps?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            setIsSignOutLoading(true);
            try {
              await signOut();
            } catch (err: unknown) {
              console.warn('[Account] Error signing out:', err);
            } finally {
              setIsSignOutLoading(false);
            }
          },
        },
      ]
    );
  };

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

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Header Bar */}
      <View style={styles.headerBar}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Back to Dashboard"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={styles.backButtonText} maxFontSizeMultiplier={1.3}>
            ← Dashboard
          </Text>
        </TouchableOpacity>
        <Text style={styles.headerBarTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          Manage Account
        </Text>
        <View style={styles.headerRightSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Account Details Card */}
        <View style={styles.card}>
          <Text style={styles.cardHeader} maxFontSizeMultiplier={1.3}>
            Account Details
          </Text>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel} maxFontSizeMultiplier={1.3}>
              Email Address
            </Text>
            <Text style={styles.infoValue} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {user?.email || 'Not available'}
            </Text>
          </View>

          <View style={styles.infoDivider} />

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel} maxFontSizeMultiplier={1.3}>
              Display Name
            </Text>
            <Text style={styles.infoValue} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {profile?.display_name || 'Not set'}
            </Text>
          </View>

          <View style={styles.infoDivider} />

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel} maxFontSizeMultiplier={1.3}>
              Account Timezone
            </Text>
            <Text style={styles.infoValue} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {profile?.timezone_name || 'UTC'}
            </Text>
          </View>

          <View style={styles.infoDivider} />

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel} maxFontSizeMultiplier={1.3}>
              Membership Status
            </Text>
            <View style={styles.activeBadge}>
              <Text style={styles.activeBadgeText} maxFontSizeMultiplier={1.3}>
                Active Member
              </Text>
            </View>
          </View>
        </View>

        {/* Privacy & Stewardship Card */}
        <View style={styles.card}>
          <Text style={styles.cardHeader} maxFontSizeMultiplier={1.3}>
            Privacy & Legal
          </Text>
          <Text style={styles.cardDescription} maxFontSizeMultiplier={1.3}>
            App Steps maintains strict data privacy with PostgreSQL Row-Level Security, zero ad
            trackers, and full self-service data deletion.
          </Text>

          <TouchableOpacity
            style={styles.policyLinkRow}
            onPress={() => router.push('/privacy')}
            accessibilityRole="button"
            accessibilityLabel="Read Privacy Policy"
          >
            <View style={styles.policyLinkContent}>
              <Text style={styles.policyLinkIcon}>📜</Text>
              <View>
                <Text style={styles.policyLinkTitle} maxFontSizeMultiplier={1.3}>
                  In-App Privacy Policy
                </Text>
                <Text style={styles.policyLinkSubtitle} maxFontSizeMultiplier={1.3}>
                  Data handling &amp; cloud storage
                </Text>
              </View>
            </View>
            <Text style={styles.policyLinkChevron}>→</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.policyLinkRow}
            onPress={() => router.push('/terms')}
            accessibilityRole="button"
            accessibilityLabel="Read Terms of Service"
          >
            <View style={styles.policyLinkContent}>
              <Text style={styles.policyLinkIcon}>⚖️</Text>
              <View>
                <Text style={styles.policyLinkTitle} maxFontSizeMultiplier={1.3}>
                  Terms of Service
                </Text>
                <Text style={styles.policyLinkSubtitle} maxFontSizeMultiplier={1.3}>
                  Plain-language usage terms
                </Text>
              </View>
            </View>
            <Text style={styles.policyLinkChevron}>→</Text>
          </TouchableOpacity>
        </View>

        {/* Session Actions Card */}
        <View style={styles.card}>
          <Text style={styles.cardHeader} maxFontSizeMultiplier={1.3}>
            Session
          </Text>
          <Text style={styles.cardDescription} maxFontSizeMultiplier={1.3}>
            Sign out of your active session on this device. Your data will remain safe and intact
            in the cloud.
          </Text>

          <TouchableOpacity
            style={styles.signOutBtn}
            onPress={handleSignOutPress}
            disabled={isSignOutLoading}
            accessibilityRole="button"
            accessibilityLabel="Sign Out"
          >
            {isSignOutLoading ? (
              <ActivityIndicator color={theme.colors.text} size="small" />
            ) : (
              <Text style={styles.signOutBtnText} maxFontSizeMultiplier={1.3}>
                Sign Out
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Danger Zone Card */}
        <View style={[styles.card, styles.dangerCard]}>
          <Text style={styles.dangerHeader} maxFontSizeMultiplier={1.3}>
            Danger Zone
          </Text>
          <Text style={styles.dangerDescription} maxFontSizeMultiplier={1.3}>
            Permanently delete your account, authentication identity, and all stored projects,
            logs, milestones, streaks, and achievements. This cannot be undone.
          </Text>

          <TouchableOpacity
            style={styles.deleteAccountTriggerBtn}
            onPress={openDeleteModal}
            accessibilityRole="button"
            accessibilityLabel="Delete Account and Data"
          >
            <Text style={styles.deleteAccountTriggerBtnText} maxFontSizeMultiplier={1.3}>
              Delete Account & All Data
            </Text>
          </TouchableOpacity>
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
          <View style={styles.modalContent}>
            {/* Modal Header */}
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle} maxFontSizeMultiplier={1.3}>
                Delete Account & Data
              </Text>
              <TouchableOpacity
                onPress={closeDeleteModal}
                disabled={isDeleting}
                style={styles.modalCloseBtn}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Text style={styles.modalCloseBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              contentContainerStyle={styles.modalScrollContent}
              keyboardShouldPersistTaps="handled"
            >
              {/* Warning Banner */}
              <View style={styles.warningBanner}>
                <Text style={styles.warningBannerEmoji}>⚠️</Text>
                <Text style={styles.warningBannerText} maxFontSizeMultiplier={1.3}>
                  This action is permanent and cannot be undone. All your progress will be
                  irreversibly erased.
                </Text>
              </View>

              {/* Erased entities checklist */}
              <Text style={styles.erasedSectionTitle} maxFontSizeMultiplier={1.3}>
                The following data will be permanently wiped immediately:
              </Text>
              <View style={styles.erasedList}>
                {ACCOUNT_DELETION_ERASED_ITEMS.map((item, idx) => (
                  <View key={idx} style={styles.erasedItemRow}>
                    <Text style={styles.erasedItemBullet}>•</Text>
                    <Text style={styles.erasedItemText} maxFontSizeMultiplier={1.3}>
                      {item}
                    </Text>
                  </View>
                ))}
              </View>

              {/* Error Message & Retry */}
              {deleteErrorMessage ? (
                <View style={styles.modalErrorBanner}>
                  <Text style={styles.modalErrorText} maxFontSizeMultiplier={1.3}>
                    {deleteErrorMessage}
                  </Text>
                  {isRetryableError ? (
                    <TouchableOpacity
                      onPress={handleConfirmDeletion}
                      disabled={isDeleting}
                      style={styles.retryButton}
                      accessibilityRole="button"
                      accessibilityLabel="Retry Account Deletion"
                    >
                      <Text style={styles.retryButtonText} maxFontSizeMultiplier={1.3}>
                        Retry Deletion
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}

              {/* Confirmation Input */}
              <View style={styles.confirmationInputBlock}>
                <Text style={styles.confirmationPrompt} maxFontSizeMultiplier={1.3}>
                  To confirm permanent deletion, type <Text style={styles.boldPrompt}>DELETE</Text>{' '}
                  in all caps below:
                </Text>
                <TextInput
                  style={[
                    styles.confirmationInput,
                    canConfirmDelete && styles.confirmationInputValid,
                  ]}
                  value={confirmationInput}
                  onChangeText={setConfirmationInput}
                  placeholder="DELETE"
                  placeholderTextColor={theme.colors.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!isDeleting}
                  maxFontSizeMultiplier={1.3}
                />
              </View>

              {/* Action Buttons */}
              <View style={styles.modalActionsRow}>
                <TouchableOpacity
                  style={styles.cancelModalBtn}
                  onPress={closeDeleteModal}
                  disabled={isDeleting}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel"
                >
                  <Text style={styles.cancelModalBtnText} maxFontSizeMultiplier={1.3}>
                    Cancel
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.destructiveDeleteBtn,
                    (!canConfirmDelete || isDeleting) && styles.destructiveDeleteBtnDisabled,
                  ]}
                  onPress={handleConfirmDeletion}
                  disabled={!canConfirmDelete || isDeleting}
                  accessibilityRole="button"
                  accessibilityLabel="Permanently Delete Account"
                >
                  {isDeleting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.destructiveDeleteBtnText} maxFontSizeMultiplier={1.3}>
                      Permanently Delete
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  headerBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  backButton: {
    paddingVertical: theme.spacing.xs,
    paddingRight: theme.spacing.md,
  },
  backButtonText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  headerBarTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  headerRightSpacer: {
    width: 48,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.xxxl + 8,
    gap: theme.spacing.lg,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  cardHeader: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  cardDescription: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  infoValue: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.text,
    maxWidth: '60%',
    textAlign: 'right',
  },
  infoDivider: {
    height: 1,
    backgroundColor: theme.colors.borderSubtle,
  },
  activeBadge: {
    backgroundColor: '#DEF7EC',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
  },
  activeBadgeText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: '#03543F',
  },
  policyLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surfaceMuted,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    marginTop: theme.spacing.xs,
  },
  policyLinkContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    flex: 1,
  },
  policyLinkIcon: {
    fontSize: 22,
  },
  policyLinkTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  policyLinkSubtitle: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
  },
  policyLinkChevron: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    marginLeft: theme.spacing.sm,
  },
  signOutBtn: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
  },
  signOutBtnText: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.text,
  },
  dangerCard: {
    borderColor: '#FECACA',
    backgroundColor: '#FFF8F8',
  },
  dangerHeader: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: '#B91C1C',
  },
  dangerDescription: {
    fontSize: theme.fontSize.sm,
    color: '#7F1D1D',
    lineHeight: 20,
  },
  deleteAccountTriggerBtn: {
    backgroundColor: '#DC2626',
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    marginTop: theme.spacing.xs,
  },
  deleteAccountTriggerBtnText: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
    maxHeight: '90%',
    paddingBottom: theme.spacing.xxxl,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  modalTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  modalCloseBtn: {
    padding: theme.spacing.xs,
  },
  modalCloseBtnText: {
    fontSize: theme.fontSize.lg,
    color: theme.colors.textSecondary,
  },
  modalScrollContent: {
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.xxl,
    gap: theme.spacing.lg,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  warningBannerEmoji: {
    fontSize: 20,
  },
  warningBannerText: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: '#991B1B',
    lineHeight: 20,
    fontWeight: theme.fontWeight.medium,
  },
  erasedSectionTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  erasedList: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    gap: 6,
  },
  erasedItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.sm,
  },
  erasedItemBullet: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.error,
    fontWeight: theme.fontWeight.bold,
  },
  erasedItemText: {
    flex: 1,
    fontSize: theme.fontSize.xs + 1,
    color: theme.colors.text,
    lineHeight: 18,
  },
  modalErrorBanner: {
    backgroundColor: theme.colors.errorBg,
    borderWidth: 1,
    borderColor: theme.colors.errorBorder,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  modalErrorText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.errorText,
    lineHeight: 20,
  },
  retryButton: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.error,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 6,
    borderRadius: theme.borderRadius.sm,
  },
  retryButtonText: {
    fontSize: theme.fontSize.xs + 1,
    fontWeight: theme.fontWeight.bold,
    color: '#FFFFFF',
  },
  confirmationInputBlock: {
    gap: theme.spacing.xs,
  },
  confirmationPrompt: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  boldPrompt: {
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  confirmationInput: {
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.md,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    letterSpacing: 1.5,
    backgroundColor: theme.colors.surface,
  },
  confirmationInputValid: {
    borderColor: '#DC2626',
    backgroundColor: '#FFF8F8',
  },
  modalActionsRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginTop: theme.spacing.xs,
  },
  cancelModalBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
  },
  cancelModalBtnText: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.text,
  },
  destructiveDeleteBtn: {
    flex: 1.5,
    backgroundColor: '#DC2626',
    borderRadius: theme.borderRadius.md,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  destructiveDeleteBtnDisabled: {
    backgroundColor: '#FCA5A5',
    opacity: 0.6,
  },
  destructiveDeleteBtnText: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: '#FFFFFF',
  },
});
