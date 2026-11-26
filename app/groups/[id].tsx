/**
 * app/groups/[id].tsx
 * Challenge Group Detail & Leaderboard Screen for App Steps:
 * - Adheres strictly to App Steps Design Rules (Sections 1, 4, 5, 8, 11, 12, 15):
 *   - Structured editorial section layout directly on colors.bg with 24dp horizontal padding.
 *   - Sections separated by subtle 1dp horizontal hairline dividers (colors.border).
 *   - 1. Properly aligned Navigation Header (height: 56dp, back arrow, centered title, right-aligned status badge).
 *   - 2. Clean open Hero Section (no outer bento box, 48x48dp Lilac squircle, H1 title, inline metadata).
 *   - 3. Flat Action & Settings Rows:
 *     - Invite Code Row with single horizontal action buttons (Reveal / Copy / Rotate).
 *     - Linked Project Row with clean View Project link (Feather arrow-up-right in Code Blue).
 *     - Share Milestone Count Row with standard clean React Native <Switch>.
 *   - 4. Leaderboard Standings: clean compact cards for ranked members with Coral award badge (#1) and Acid Lime progress bar.
 *   - 5. Bottom Actions: Close Group Early / Leave Group, or Delete Closed Group via secure delete_closed_group RPC.
 *   - Themed ConfirmModal dialogs with single-line button labels (Zero native Alert.alert).
 *   - ZERO emojis anywhere — crisp monochrome Feather vector icons only.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Platform,
  Share,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../src/features/auth';
import { formatDisplayDate } from '../../src/lib/date-utils';
import {
  getGroupOverview,
  getGroupLeaderboard,
  rotateGroupInvite,
  leaveGroup,
  removeGroupMember,
  transferGroupOwner,
  closeGroup,
  deleteClosedGroup,
  startChallengeGroup,
  setShareMilestones,
  parseGroupError,
  isOfflineOrNetworkError,
  OFFLINE_ERROR_MESSAGE,
} from '../../src/services/groups.service';
import { getCachedData, setCachedData, isNetworkError } from '../../src/lib/offlineCache';
import {
  AppButton,
  AppCard,
  AppBadge,
  ThemedRefreshControl,
  ConfirmModal,
  PillSwitch,
  UserAvatar,
} from '../../src/components/ui';
import { OfflineBanner, SkeletonCard } from '../../src/components';
import { useTheme } from '../../src/context/ThemeContext';
import { GroupOverview, LeaderboardEntry } from '../../src/types';

export default function GroupDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = Array.isArray(id) ? id[0] : id;
  const { user } = useAuth();
  const { colors, typography, isDark } = useTheme();

  const [overview, setOverview] = useState<GroupOverview | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  // Invite Token Copy Feedback & Revealed State
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [activeInviteToken, setActiveInviteToken] = useState<string | null>(null);
  const [isTokenRevealed, setIsTokenRevealed] = useState(false);

  // Modal dialog states
  const [modalType, setModalType] = useState<
    'leave' | 'close' | 'delete' | 'remove' | 'transfer' | 'rotate' | 'offline' | null
  >(null);
  const [offlineActionPrompt, setOfflineActionPrompt] = useState<string>(
    'Connect to the internet to manage groups or log progress.'
  );
  const [selectedMember, setSelectedMember] = useState<LeaderboardEntry | null>(null);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [isStartingGroup, setIsStartingGroup] = useState(false);

  const cacheKey = `group_detail_${user?.id || 'anonymous'}_${groupId}`;

  const guardOfflineWrite = useCallback(
    (action: () => void, promptMsg?: string) => {
      if (isOffline) {
        if (promptMsg) setOfflineActionPrompt(promptMsg);
        setModalType('offline');
        return;
      }
      action();
    },
    [isOffline]
  );

  const loadGroupData = useCallback(async () => {
    if (!groupId) return;
    try {
      const [{ overview: ovData, error: ovErr }, { leaderboard: lbData, error: lbErr }] =
        await Promise.all([getGroupOverview(groupId), getGroupLeaderboard(groupId)]);

      const hasNetErr =
        (ovErr && (isNetworkError(ovErr) || isOfflineOrNetworkError(ovErr))) ||
        (lbErr && (isNetworkError(lbErr) || isOfflineOrNetworkError(lbErr)));

      if (hasNetErr) {
        setIsOffline(true);
        setOverview((curr) => {
          if (!curr && !ovData) {
            setErrorMessage(OFFLINE_ERROR_MESSAGE);
          } else {
            setErrorMessage(null);
          }
          return curr;
        });
      } else {
        setIsOffline(false);
        if (ovErr) {
          setErrorMessage(ovErr);
        } else if (lbErr) {
          setErrorMessage(lbErr);
        } else {
          setErrorMessage(null);
        }

        if (ovData) {
          setOverview(ovData);
          setLeaderboard(lbData);
          await setCachedData(cacheKey, {
            overview: ovData,
            leaderboard: lbData,
          });
        }
      }
    } catch (err: unknown) {
      if (isNetworkError(err) || isOfflineOrNetworkError(err)) {
        setIsOffline(true);
        setOverview((curr) => {
          if (!curr) {
            setErrorMessage(OFFLINE_ERROR_MESSAGE);
          } else {
            setErrorMessage(null);
          }
          return curr;
        });
      } else {
        setErrorMessage(parseGroupError(err));
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [groupId, cacheKey]);

  useEffect(() => {
    let ignore = false;

    async function load() {
      if (!groupId) return;

      const cached = await getCachedData<{
        overview: GroupOverview;
        leaderboard: LeaderboardEntry[];
      }>(cacheKey);

      if (cached && !ignore) {
        setOverview(cached.data.overview);
        setLeaderboard(cached.data.leaderboard || []);
        setIsLoading(false);
      }

      await loadGroupData();
    }

    load();

    return () => {
      ignore = true;
    };
  }, [groupId, cacheKey, loadGroupData]);

  const onRefresh = () => {
    setIsRefreshing(true);
    loadGroupData();
  };

  const handleCopyInviteCode = async (token: string) => {
    try {
      await Clipboard.setStringAsync(token);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(token);
        setCopiedInvite(true);
        setTimeout(() => setCopiedInvite(false), 2500);
      }
    }
  };

  const handleShareInvite = async (token: string) => {
    try {
      await Share.share({
        message: `Join our challenge group "${overview?.name}" on App Steps! Use invite code: ${token}`,
        title: 'Join Challenge Group',
      });
    } catch {
      // User cancelled share
    }
  };

  const handleToggleShareMilestones = (newValue: boolean) => {
    guardOfflineWrite(async () => {
      if (!groupId || !user?.id || !overview) return;
      if (overview.status === 'closed') return;

      const previousValue = overview.my_share_milestones;
      const updatedOverview: GroupOverview = {
        ...overview,
        my_share_milestones: newValue,
      };
      setOverview(updatedOverview);

      const updatedLeaderboard = leaderboard.map((entry) =>
        entry.user_id === user.id ? { ...entry, share_milestones: newValue } : entry
      );
      setLeaderboard(updatedLeaderboard);

      await setCachedData(cacheKey, {
        overview: updatedOverview,
        leaderboard: updatedLeaderboard,
      });
      await setCachedData(`group_${groupId}`, updatedOverview);

      const { success, error } = await setShareMilestones(groupId, user.id, newValue);
      if (!success || error) {
        const revertedOverview: GroupOverview = {
          ...overview,
          my_share_milestones: previousValue,
        };
        const revertedLeaderboard = leaderboard.map((entry) =>
          entry.user_id === user.id ? { ...entry, share_milestones: previousValue } : entry
        );
        setOverview(revertedOverview);
        setLeaderboard(revertedLeaderboard);
        await setCachedData(cacheKey, {
          overview: revertedOverview,
          leaderboard: revertedLeaderboard,
        });
        await setCachedData(`group_${groupId}`, revertedOverview);
        setErrorMessage(error || 'Failed to update milestone sharing preference.');
      }
    }, 'Connect to the internet to update milestone sharing preferences.');
  };

  // Actions Confirmations
  const handleRotateInviteConfirm = async () => {
    if (!groupId) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);

    const { data, error } = await rotateGroupInvite(groupId);
    setIsSubmittingAction(false);
    setModalType(null);

    if (error || !data) {
      setErrorMessage(error || 'Failed to rotate invite code.');
    } else {
      setActiveInviteToken(data.invite_token);
      setIsTokenRevealed(true);
      setActionSuccessMessage('New invite code generated.');
      setTimeout(() => setActionSuccessMessage(null), 4000);
      await loadGroupData();
    }
  };

  const handleRemoveMemberConfirm = async () => {
    if (!groupId || !selectedMember) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);

    const { success, error } = await removeGroupMember(groupId, selectedMember.user_id);
    setIsSubmittingAction(false);
    setModalType(null);
    const memberName = selectedMember.display_name;
    setSelectedMember(null);

    if (!success || error) {
      setErrorMessage(error || 'Failed to remove member.');
    } else {
      setActionSuccessMessage(`Removed ${memberName} from the group.`);
      setTimeout(() => setActionSuccessMessage(null), 4000);
      await loadGroupData();
    }
  };

  const handleTransferOwnerConfirm = async () => {
    if (!groupId || !selectedMember) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);

    const { success, error } = await transferGroupOwner(groupId, selectedMember.user_id);
    setIsSubmittingAction(false);
    setModalType(null);
    const memberName = selectedMember.display_name;
    setSelectedMember(null);

    if (!success || error) {
      setErrorMessage(error || 'Failed to transfer ownership.');
    } else {
      setActionSuccessMessage(`Ownership successfully transferred to ${memberName}.`);
      setTimeout(() => setActionSuccessMessage(null), 4000);
      await loadGroupData();
    }
  };

  const handleLeaveGroupConfirm = async () => {
    if (!groupId) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);

    const { success, error } = await leaveGroup(groupId);
    setIsSubmittingAction(false);
    setModalType(null);

    if (!success || error) {
      setErrorMessage(error || 'Failed to leave group.');
    } else {
      router.replace('/groups');
    }
  };

  const handleCloseGroupConfirm = async () => {
    if (!groupId) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);

    const { success, error } = await closeGroup(groupId);
    setIsSubmittingAction(false);
    setModalType(null);

    if (!success || error) {
      setErrorMessage(error || 'Failed to close group.');
    } else {
      setActionSuccessMessage('Challenge group closed. Standings have been finalized.');
      await loadGroupData();
    }
  };

  const handleDeleteClosedGroupConfirm = async () => {
    if (!groupId) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);

    const { success, error } = await deleteClosedGroup(groupId);
    setIsSubmittingAction(false);
    setModalType(null);

    if (!success || error) {
      setErrorMessage(error || 'Failed to delete closed group.');
    } else {
      router.replace('/groups');
    }
  };

  const handleStartGroup = () => {
    guardOfflineWrite(async () => {
      if (!groupId) return;
      setIsStartingGroup(true);
      setErrorMessage(null);
      try {
        const { error: startErr } = await startChallengeGroup(groupId);
        if (startErr) {
          setErrorMessage(startErr);
        } else {
          setActionSuccessMessage("Challenge started! Let's build.");
          setTimeout(() => setActionSuccessMessage(null), 3500);
          await onRefresh();
        }
      } catch (err: unknown) {
        setErrorMessage(parseGroupError(err));
      } finally {
        setIsStartingGroup(false);
      }
    }, 'Connect to the internet to start this challenge group.');
  };

  if (isLoading && !overview) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
          <Pressable
            onPress={() => router.replace('/groups')}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back to Groups"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather name="arrow-left" size={24} color={colors.textPrimary} />
          </Pressable>
          <Text
            style={[styles.headerTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}
            numberOfLines={1}
          >
            Challenge Group
          </Text>
          <View style={styles.headerSpacer} />
        </View>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <SkeletonCard count={3} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (!overview) {
    const isOfflineErr =
      isOffline ||
      (errorMessage && (isOfflineOrNetworkError(errorMessage) || isNetworkError(errorMessage)));
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
          <Pressable
            onPress={() => router.replace('/groups')}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back to Groups"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather name="arrow-left" size={24} color={colors.textPrimary} />
          </Pressable>
          <Text
            style={[styles.headerTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}
            numberOfLines={1}
          >
            Challenge Group
          </Text>
          <View style={styles.headerSpacer} />
        </View>
        <View style={styles.centerContainer}>
          <OfflineBanner
            isOffline={!!isOfflineErr}
            hasCachedData={false}
            onRetry={onRefresh}
            isRetrying={isRefreshing}
            style={{ width: '100%', marginBottom: 16 }}
          />
          <Text style={[styles.errorTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
            {isOfflineErr ? 'Connection Issue' : 'Group Not Found'}
          </Text>
          <Text style={[styles.errorText, { color: colors.textSecondary }]}>
            {isOfflineErr
              ? OFFLINE_ERROR_MESSAGE
              : errorMessage || 'This challenge group could not be loaded or you are not a member.'}
          </Text>
          {isOfflineErr ? (
            <AppButton
              title={isRefreshing ? 'Retrying...' : 'Retry Connection'}
              variant="primary"
              onPress={onRefresh}
              style={{ marginBottom: 12 }}
            />
          ) : null}
          <AppButton
            title="Return to Groups"
            variant="secondary"
            onPress={() => router.replace('/groups')}
          />
        </View>
      </SafeAreaView>
    );
  }

  const isOwner = overview.my_role === 'owner';
  const isWaiting = overview.status === 'waiting';
  const isUpcoming = overview.status === 'upcoming' || isWaiting;
  const isActive = overview.status === 'active';
  const isClosed = overview.status === 'closed';

  const statusLabel =
    overview.status === 'active'
      ? 'OPEN'
      : overview.status === 'waiting'
      ? 'WAITING LOBBY'
      : overview.status === 'upcoming'
      ? 'UPCOMING'
      : overview.status === 'completed'
      ? 'COMPLETED'
      : 'CLOSED';

  const statusVariant =
    overview.status === 'active'
      ? 'lime'
      : overview.status === 'waiting' || overview.status === 'upcoming'
      ? 'blue'
      : 'neutral';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* 1. Properly Aligned Navigation Header (height: 56dp) */}
      <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => router.replace('/groups')}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to Groups"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={24} color={colors.textPrimary} />
        </Pressable>

        <Text
          style={[styles.headerTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
        >
          Challenge Group
        </Text>

        <View style={styles.headerRightBadge}>
          <AppBadge
            label={statusLabel}
            variant={statusVariant}
            size="sm"
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <ThemedRefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
          />
        }
      >
        {/* Offline Status Banner */}
        <OfflineBanner
          isOffline={isOffline}
          hasCachedData={true}
          onRetry={onRefresh}
          isRetrying={isRefreshing}
        />

        {/* Action Feedback Messages */}
        {actionSuccessMessage ? (
          <View style={[styles.feedbackBanner, { backgroundColor: colors.limeSoft, borderColor: colors.lime }]}>
            <Feather name="check-circle" size={16} color={colors.lime} />
            <Text style={[styles.feedbackBannerText, { color: colors.textPrimary }]}>
              {actionSuccessMessage}
            </Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={[styles.feedbackBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}>
            <Feather name="alert-circle" size={16} color={colors.coral} />
            <Text style={[styles.feedbackBannerText, { color: colors.coral }]}>
              {errorMessage}
            </Text>
          </View>
        ) : null}

        {/* 2. Clean Open Hero Section (No Outer Bento Box) */}
        <View style={styles.heroSection}>
          <View style={styles.heroTopRow}>
            <View style={[styles.heroIconSquircle, { backgroundColor: colors.lilacSoft }]}>
              <Feather name="users" size={24} color={isDark ? colors.lilac : '#7C3AED'} />
            </View>

            <View style={styles.heroTitleCol}>
              <Text
                style={[styles.groupTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}
                maxFontSizeMultiplier={1.3}
              >
                {overview.name}
              </Text>

              {isOwner ? (
                <View style={[styles.ownerBadgePill, { backgroundColor: colors.lilacSoft }]}>
                  <Feather name="shield" size={11} color={isDark ? colors.lilac : '#7C3AED'} />
                  <Text style={[styles.ownerBadgePillText, { color: isDark ? colors.lilac : '#7C3AED', fontFamily: typography.fontFamilies.bold }]}>
                    Group Owner
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {overview.description ? (
            <Text
              style={[styles.groupDesc, { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular }]}
              maxFontSizeMultiplier={1.3}
            >
              {overview.description}
            </Text>
          ) : null}

          {/* Clean inline metadata row (NOT stacked mini-pills) */}
          <View style={styles.inlineMetaRow}>
            <View style={styles.metaInlineItem}>
              <Feather name="calendar" size={14} color={colors.textTertiary} />
              <Text style={[styles.inlineMetaText, { color: colors.textSecondary }]}>
                {formatDisplayDate(overview.start_date)} – {formatDisplayDate(overview.end_date)}
              </Text>
            </View>
            <Text style={[styles.metaDot, { color: colors.textTertiary }]}>·</Text>
            <View style={styles.metaInlineItem}>
              <Feather name="clock" size={14} color={colors.textTertiary} />
              <Text style={[styles.inlineMetaText, { color: colors.textSecondary }]}>
                {overview.duration_days}-Day Sprint
              </Text>
            </View>
            <Text style={[styles.metaDot, { color: colors.textTertiary }]}>·</Text>
            <View style={styles.metaInlineItem}>
              <Feather name="users" size={14} color={colors.textTertiary} />
              <Text style={[styles.inlineMetaText, { color: colors.textSecondary }]}>
                {overview.member_count}/{overview.max_members} Members
              </Text>
            </View>
            <Text style={[styles.metaDot, { color: colors.textTertiary }]}>·</Text>
            <View style={styles.metaInlineItem}>
              <Feather name="globe" size={14} color={colors.textTertiary} />
              <Text style={[styles.inlineMetaText, { color: colors.textSecondary }]}>
                {overview.timezone_name}
              </Text>
            </View>
          </View>
        </View>

        {/* Waiting Lobby Status Card */}
        {isWaiting ? (
          <View style={styles.waitingLobbySection}>
            <View style={[styles.waitingLobbyCard, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
              <View style={styles.waitingLobbyHeader}>
                <View style={[styles.waitingLobbyBadge, { backgroundColor: colors.blueSoft }]}>
                  <Feather name="clock" size={14} color={colors.blue} />
                  <Text
                    style={[
                      styles.waitingLobbyBadgeText,
                      { color: colors.blue, fontFamily: typography.fontFamilies.bold },
                    ]}
                    numberOfLines={1}
                  >
                    WAITING LOBBY
                  </Text>
                </View>

                <Text
                  style={[
                    styles.rosterCountText,
                    { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                  ]}
                  numberOfLines={1}
                >
                  {overview.member_count < 2
                    ? `${overview.member_count} / 2 minimum members joined`
                    : `${overview.member_count} members ready`}
                </Text>
              </View>

              {/* 1-Tap Copyable Invite Code */}
              {activeInviteToken ? (
                <View style={[styles.waitingInviteBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={styles.waitingInviteHeader}>
                    <Text
                      style={[
                        styles.waitingInviteLabel,
                        { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold },
                      ]}
                    >
                      ONE-TIME INVITE CODE
                    </Text>
                    <Pressable
                      onPress={() => handleCopyInviteCode(activeInviteToken)}
                      style={({ pressed }) => [
                        styles.quickCopyBtn,
                        {
                          backgroundColor: copiedInvite ? colors.limeSoft : colors.surfaceTint,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Copy invite code"
                    >
                      <Feather
                        name={copiedInvite ? 'check' : 'copy'}
                        size={13}
                        color={copiedInvite ? (isDark ? colors.lime : '#2D6B10') : colors.textPrimary}
                      />
                      <Text
                        style={[
                          styles.quickCopyBtnText,
                          {
                            color: copiedInvite ? (isDark ? colors.lime : '#2D6B10') : colors.textPrimary,
                            fontFamily: typography.fontFamilies.semiBold,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {copiedInvite ? 'Copied' : 'Copy Code'}
                      </Text>
                    </Pressable>
                  </View>
                  <Text
                    style={[styles.tokenMonospaceText, { color: colors.textPrimary }]}
                    numberOfLines={1}
                    selectable
                  >
                    {activeInviteToken}
                  </Text>
                </View>
              ) : isOwner ? (
                <View style={styles.waitingRevealWrap}>
                  <AppButton
                    title="Reveal Invite Code"
                    variant="secondary"
                    size="sm"
                    onPress={() =>
                      guardOfflineWrite(() => {
                        setIsTokenRevealed(true);
                        setModalType('rotate');
                      }, 'Connect to the internet to reveal or rotate the invite code.')
                    }
                    leftIcon={<Feather name="eye" size={14} color={colors.textPrimary} />}
                  />
                </View>
              ) : null}

              {/* Creator action vs Non-creator waiting status */}
              {isOwner ? (
                <View style={styles.creatorActionWrap}>
                  <AppButton
                    title="Start Challenge"
                    variant="primary"
                    size="lg"
                    disabled={overview.member_count < 2 || isStartingGroup}
                    isLoading={isStartingGroup}
                    onPress={handleStartGroup}
                  />
                  {overview.member_count < 2 ? (
                    <Text style={[styles.waitingHelperText, { color: colors.textSecondary }]}>
                      Invite at least 1 more member to unlock starting this group.
                    </Text>
                  ) : null}
                </View>
              ) : (
                <Text style={[styles.waitingHelperText, { color: colors.textSecondary }]}>
                  {overview.member_count < 2
                    ? 'Waiting for at least 2 members to join before the creator starts the sprint.'
                    : 'Ready to start! Waiting for the group creator to begin the sprint.'}
                </Text>
              )}
            </View>
          </View>
        ) : null}

        {/* 3. Flat Action & Settings Rows (Separated by 1dp Hairlines — No Nested Cards) */}

        {/* Invite Code Row */}
        {isOwner && isUpcoming && !isWaiting ? (
          <View style={[styles.flatSectionRow, { borderTopColor: colors.border }]}>
            <View style={styles.flatRowHeader}>
              <View style={styles.flatRowTitleGroup}>
                <Text style={[styles.flatRowTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
                  Invite Code
                </Text>
                <Text style={[styles.flatRowSubtitle, { color: colors.textSecondary }]}>
                  Share with up to {overview.max_members - overview.member_count} peers
                </Text>
              </View>

              {!isTokenRevealed && !activeInviteToken ? (
                <AppButton
                  title="Reveal"
                  variant="secondary"
                  size="sm"
                  onPress={() =>
                    guardOfflineWrite(() => {
                      setIsTokenRevealed(true);
                      setModalType('rotate');
                    }, 'Connect to the internet to reveal or rotate the invite code.')
                  }
                  leftIcon={<Feather name="eye" size={14} color={colors.textPrimary} />}
                />
              ) : null}
            </View>

            {isTokenRevealed || activeInviteToken ? (
              <View style={[styles.tokenStripBox, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
                <Text
                  style={[styles.tokenMonospaceText, { color: colors.textPrimary }]}
                  selectable
                >
                  {activeInviteToken || 'Tap rotate to generate fresh code'}
                </Text>

                <View style={styles.tokenActionButtonsRow}>
                  {activeInviteToken ? (
                    <View style={styles.tokenActionBtnFlex}>
                      <AppButton
                        title={copiedInvite ? 'Copied' : 'Copy'}
                        variant={copiedInvite ? 'primary' : 'secondary'}
                        size="sm"
                        leftIcon={<Feather name={copiedInvite ? 'check' : 'copy'} size={14} color={copiedInvite ? '#242424' : colors.textPrimary} />}
                        onPress={() => handleCopyInviteCode(activeInviteToken)}
                      />
                    </View>
                  ) : null}

                  {activeInviteToken ? (
                    <View style={styles.tokenActionBtnFlex}>
                      <AppButton
                        title="Share"
                        variant="secondary"
                        size="sm"
                        leftIcon={<Feather name="share-2" size={14} color={colors.textPrimary} />}
                        onPress={() => handleShareInvite(activeInviteToken)}
                      />
                    </View>
                  ) : null}

                  <View style={styles.tokenActionBtnFlex}>
                    <AppButton
                      title="Rotate"
                      variant="secondary"
                      size="sm"
                      leftIcon={<Feather name="refresh-cw" size={14} color={colors.textPrimary} />}
                      onPress={() =>
                        guardOfflineWrite(
                          () => setModalType('rotate'),
                          'Connect to the internet to rotate the invite code.'
                        )
                      }
                    />
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Linked Project Row */}
        {overview.my_project_id ? (
          <View style={[styles.flatSectionRow, { borderTopColor: colors.border }]}>
            <View style={styles.flatRowHeader}>
              <View style={styles.flatRowTitleGroup}>
                <Text style={[styles.flatRowSmallLabel, { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold }]}>
                  LINKED PROJECT
                </Text>
                <Text style={[styles.flatRowTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
                  Daily Logs Standings
                </Text>
                <Text style={[styles.flatRowSubtitle, { color: colors.textSecondary }]}>
                  Personal logs count toward your group standing
                </Text>
              </View>

              <Pressable
                onPress={() => router.push(`/projects/${overview.my_project_id}`)}
                style={styles.viewProjectLinkBtn}
                accessibilityRole="button"
                accessibilityLabel="View Linked Project"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={[styles.viewProjectLinkText, { color: colors.blue, fontFamily: typography.fontFamilies.bold }]}>
                  View Project
                </Text>
                <Feather name="arrow-up-right" size={16} color={colors.blue} />
              </Pressable>
            </View>

            {isActive ? (
              <View style={styles.logTodayActionRow}>
                <AppButton
                  title="Log Today"
                  variant="primary"
                  size="md"
                  onPress={() =>
                    guardOfflineWrite(
                      () => router.push(`/projects/${overview.my_project_id}/log`),
                      'Connect to the internet to record your daily log.'
                    )
                  }
                  leftIcon={<Feather name="edit-3" size={16} color="#242424" />}
                />
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Share Milestone Count Row (Custom Animated Pill Toggle) */}
        <View style={[styles.flatSectionRow, { borderTopColor: colors.border }]}>
          <View style={styles.switchRowContainer}>
            <View style={styles.switchTextCol}>
              <Text style={[styles.flatRowTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
                Share Milestone Count
              </Text>
              <Text style={[styles.flatRowSubtitle, { color: colors.textSecondary }]}>
                When enabled, peers on this leaderboard can see your completed milestone count.
              </Text>
            </View>

            <PillSwitch
              value={overview.my_share_milestones}
              onValueChange={handleToggleShareMilestones}
              disabled={isClosed}
              accessibilityLabel="Share Milestone Count"
            />
          </View>
        </View>

        {/* 4. Leaderboard Standings Section */}
        <View style={[styles.flatSectionRow, { borderTopColor: colors.border, paddingBottom: 8 }]}>
          <View style={styles.sectionHeadingGroup}>
            <Text style={[styles.sectionMainTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
              Leaderboard Standings
            </Text>
            <Text style={[styles.sectionMainSubtitle, { color: colors.textSecondary }]}>
              Ranked by days logged
            </Text>
          </View>

          {leaderboard.length === 0 ? (
            <View style={[styles.emptyLeaderboardBox, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
              <Feather name="users" size={28} color={colors.textTertiary} style={{ marginBottom: 8 }} />
              <Text style={[styles.emptyLeaderboardText, { color: colors.textSecondary }]}>
                No members found in this group yet.
              </Text>
            </View>
          ) : (
            <View style={styles.leaderboardList}>
              {leaderboard.map((member) => {
                const isYou = member.user_id === user?.id;
                const isRankOne = member.rank === 1;
                const progressPct =
                  member.completion_pct !== undefined
                    ? member.completion_pct
                    : Math.min(
                        100,
                        Math.round(((member.days_logged || 0) / overview.duration_days) * 100)
                      );

                return (
                  <AppCard
                    key={member.user_id}
                    style={[
                      styles.memberCard,
                      isYou && { borderColor: colors.lime, borderWidth: 1.5 },
                    ]}
                  >
                    <View style={styles.memberTopRow}>
                      {/* Rank Badge */}
                      <View
                        style={[
                          styles.rankBadge,
                          {
                            backgroundColor: isRankOne ? colors.coralSoft : colors.surfaceTint,
                            borderColor: isRankOne ? colors.coral : colors.border,
                          },
                        ]}
                      >
                        {isRankOne ? (
                          <Feather name="award" size={16} color={colors.coral} />
                        ) : (
                          <Text style={[styles.rankText, { color: colors.textSecondary, fontFamily: typography.fontFamilies.bold }]}>
                            #{member.rank}
                          </Text>
                        )}
                      </View>

                      {/* Member Avatar */}
                      <UserAvatar
                        avatarUrl={member.avatar_url}
                        displayName={member.display_name}
                        size={38}
                      />

                      {/* Member Info */}
                      <View style={styles.memberInfoCol}>
                        <View style={styles.memberNameRow}>
                          <Text
                            style={[styles.memberNameText, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}
                            numberOfLines={1}
                          >
                            {member.display_name}
                          </Text>

                          {member.username ? (
                            <Text
                              style={[styles.memberUsernameText, { color: colors.textTertiary }]}
                              numberOfLines={1}
                            >
                              @{member.username}
                            </Text>
                          ) : null}

                          {isYou ? (
                            <View style={[styles.youPill, { backgroundColor: colors.limeSoft }]}>
                              <Text style={[styles.youPillText, { color: isDark ? colors.lime : '#3E6B00', fontFamily: typography.fontFamilies.bold }]}>
                                YOU
                              </Text>
                            </View>
                          ) : null}

                          {member.role === 'owner' ? (
                            <View style={[styles.ownerPill, { backgroundColor: colors.lilacSoft }]}>
                              <Feather name="shield" size={10} color={isDark ? colors.lilac : '#7C3AED'} />
                              <Text style={[styles.ownerPillText, { color: isDark ? colors.lilac : '#7C3AED', fontFamily: typography.fontFamilies.bold }]}>
                                Owner
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        {/* Stats line */}
                        <Text style={[styles.memberStatsText, { color: colors.textSecondary }]}>
                          {member.days_logged} of {overview.duration_days} days logged · {progressPct}%
                        </Text>
                      </View>
                    </View>

                    {/* Acid Lime Progress Bar */}
                    <View style={[styles.progressBarTrack, { backgroundColor: colors.surfaceTint }]}>
                      <View style={[styles.progressBarFill, { width: `${progressPct}%`, backgroundColor: colors.lime }]} />
                    </View>

                    {/* Milestone Privacy & Owner Controls Footer */}
                    <View style={styles.memberFooterRow}>
                      <View style={styles.milestoneMetaRow}>
                        <Feather
                          name={member.share_milestones ? 'check-circle' : 'lock'}
                          size={12}
                          color={member.share_milestones ? colors.lime : colors.textTertiary}
                        />
                        <Text style={[styles.milestoneMetaText, { color: colors.textTertiary }]}>
                          {member.share_milestones
                            ? `${member.milestones_completed ?? 0} milestones shared`
                            : isYou
                            ? `${member.milestones_completed ?? 0} milestones (private to you)`
                            : 'Milestones hidden'}
                        </Text>
                      </View>

                      {/* Owner controls on other members */}
                      {isOwner && !isYou && (isUpcoming || isActive) ? (
                        <View style={styles.ownerActionsGroup}>
                          <Pressable
                            style={[styles.ownerActionBtn, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}
                            onPress={() =>
                              guardOfflineWrite(() => {
                                setSelectedMember(member);
                                setModalType('transfer');
                              }, 'Connect to the internet to transfer ownership.')
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`Make ${member.display_name} owner`}
                          >
                            <Text style={[styles.ownerActionBtnText, { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold }]}>
                              Make Owner
                            </Text>
                          </Pressable>

                          <Pressable
                            style={[styles.ownerActionBtn, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}
                            onPress={() =>
                              guardOfflineWrite(() => {
                                setSelectedMember(member);
                                setModalType('remove');
                              }, 'Connect to the internet to remove members.')
                            }
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${member.display_name}`}
                          >
                            <Text style={[styles.ownerActionBtnText, { color: colors.coral, fontFamily: typography.fontFamilies.semiBold }]}>
                              Remove
                            </Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  </AppCard>
                );
              })}
            </View>
          )}
        </View>

        {/* 5. Bottom Group Action (Close or Delete) */}
        <View style={[styles.flatSectionRow, { borderTopColor: colors.border, paddingBottom: 24 }]}>
          {isClosed && isOwner ? (
            <AppButton
              title="Delete Closed Group"
              variant="destructive"
              size="md"
              onPress={() =>
                guardOfflineWrite(
                  () => setModalType('delete'),
                  'Connect to the internet to delete the closed group.'
                )
              }
              leftIcon={<Feather name="trash-2" size={16} color="#242424" />}
            />
          ) : !isClosed ? (
            isOwner ? (
              <AppButton
                title="Close Group Early"
                variant="destructive"
                size="md"
                onPress={() =>
                  guardOfflineWrite(
                    () => setModalType('close'),
                    'Connect to the internet to close the group.'
                  )
                }
                leftIcon={<Feather name="x-circle" size={16} color="#242424" />}
              />
            ) : (
              <AppButton
                title="Leave Challenge Group"
                variant="destructive"
                size="md"
                onPress={() =>
                  guardOfflineWrite(
                    () => setModalType('leave'),
                    'Connect to the internet to leave the group.'
                  )
                }
                leftIcon={<Feather name="log-out" size={16} color="#242424" />}
              />
            )
          ) : null}
        </View>
      </ScrollView>

      {/* Themed Confirmation Modals with Single-Line Labels */}

      {/* Leave Group Modal */}
      <ConfirmModal
        visible={modalType === 'leave'}
        title="Leave Group?"
        description={`Leaving will unlink your project from "${overview.name}" and remove your record from this leaderboard. You will not be able to rejoin with the same project.`}
        confirmText="Leave"
        cancelText="Cancel"
        confirmVariant="destructive"
        isLoading={isSubmittingAction}
        onCancel={() => setModalType(null)}
        onConfirm={handleLeaveGroupConfirm}
      />

      {/* Close Group Early Modal */}
      <ConfirmModal
        visible={modalType === 'close'}
        title="Close Group Early?"
        description="Closing this challenge group early will snapshot the current leaderboard standings, finalize the challenge, and unlink all member projects. This action cannot be undone."
        confirmText="Close"
        cancelText="Cancel"
        confirmVariant="destructive"
        isLoading={isSubmittingAction}
        onCancel={() => setModalType(null)}
        onConfirm={handleCloseGroupConfirm}
      />

      {/* Delete Closed Group Modal */}
      <ConfirmModal
        visible={modalType === 'delete'}
        title="Delete Closed Group?"
        description={`Permanently delete "${overview.name}"? All member records and challenge history will be removed. This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        confirmVariant="destructive"
        isLoading={isSubmittingAction}
        onCancel={() => setModalType(null)}
        onConfirm={handleDeleteClosedGroupConfirm}
      />

      {/* Remove Member Modal */}
      <ConfirmModal
        visible={modalType === 'remove' && !!selectedMember}
        title="Remove Member?"
        description={`Are you sure you want to remove "${selectedMember?.display_name}" from the challenge group? Their linked project will be unlinked and their score removed.`}
        confirmText="Remove"
        cancelText="Cancel"
        confirmVariant="destructive"
        isLoading={isSubmittingAction}
        onCancel={() => {
          setModalType(null);
          setSelectedMember(null);
        }}
        onConfirm={handleRemoveMemberConfirm}
      />

      {/* Transfer Owner Modal */}
      <ConfirmModal
        visible={modalType === 'transfer' && !!selectedMember}
        title="Transfer Ownership?"
        description={`Make "${selectedMember?.display_name}" the new owner of this challenge group? You will remain a member but lose owner privileges.`}
        confirmText="Transfer"
        cancelText="Cancel"
        confirmVariant="primary"
        isLoading={isSubmittingAction}
        onCancel={() => {
          setModalType(null);
          setSelectedMember(null);
        }}
        onConfirm={handleTransferOwnerConfirm}
      />

      {/* Rotate Invite Modal */}
      <ConfirmModal
        visible={modalType === 'rotate'}
        title="Rotate Invite Code?"
        description="Rotating the invite code will immediately invalidate the previous invite token. Anyone with the old link or code will not be able to join."
        confirmText="Rotate"
        cancelText="Cancel"
        confirmVariant="primary"
        isLoading={isSubmittingAction}
        onCancel={() => setModalType(null)}
        onConfirm={handleRotateInviteConfirm}
      />

      {/* Offline Action Modal */}
      <ConfirmModal
        visible={modalType === 'offline'}
        title="Connection Required"
        description={offlineActionPrompt}
        confirmText="Understood"
        singleAction
        onCancel={() => setModalType(null)}
        onConfirm={() => setModalType(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  backBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    lineHeight: 22,
    textAlign: 'center',
  },
  headerRightBadge: {
    minWidth: 48,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  headerSpacer: {
    width: 48,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 24,
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  feedbackBannerText: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  heroSection: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 18,
    gap: 12,
  },
  waitingLobbySection: {
    paddingHorizontal: 24,
    marginBottom: 8,
  },
  waitingLobbyCard: {
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    gap: 14,
  },
  waitingLobbyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  waitingLobbyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  waitingLobbyBadgeText: {
    fontSize: 11,
    lineHeight: 15,
  },
  rosterCountText: {
    fontSize: 13,
    lineHeight: 17,
  },
  waitingInviteBox: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  waitingInviteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  waitingInviteLabel: {
    fontSize: 11,
    lineHeight: 15,
  },
  quickCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  quickCopyBtnText: {
    fontSize: 12,
    lineHeight: 16,
  },
  creatorActionWrap: {
    gap: 8,
    marginTop: 4,
  },
  waitingHelperText: {
    fontSize: 12,
    lineHeight: 17,
  },
  waitingRevealWrap: {
    alignSelf: 'flex-start',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  heroIconSquircle: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  heroTitleCol: {
    flex: 1,
    gap: 6,
  },
  groupTitle: {
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.5,
  },
  ownerBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  ownerBadgePillText: {
    fontSize: 11,
    lineHeight: 14,
  },
  groupDesc: {
    fontSize: 14,
    lineHeight: 20,
  },
  inlineMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  metaInlineItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  inlineMetaText: {
    fontSize: 12,
    lineHeight: 16,
  },
  metaDot: {
    fontSize: 12,
  },
  flatSectionRow: {
    paddingHorizontal: 24,
    paddingVertical: 18,
    borderTopWidth: 1,
    gap: 12,
  },
  flatRowHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  flatRowTitleGroup: {
    flex: 1,
    gap: 2,
  },
  flatRowSmallLabel: {
    fontSize: 10,
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  flatRowTitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  flatRowSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  tokenStripBox: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  tokenMonospaceText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    lineHeight: 18,
  },
  tokenActionButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  tokenActionBtnFlex: {
    flex: 1,
    minWidth: 0,
  },
  viewProjectLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  viewProjectLinkText: {
    fontSize: 13,
    lineHeight: 18,
  },
  logTodayActionRow: {
    marginTop: 4,
  },
  switchRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  switchTextCol: {
    flex: 1,
    gap: 3,
  },
  sectionHeadingGroup: {
    gap: 2,
    marginBottom: 4,
  },
  sectionMainTitle: {
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  sectionMainSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  emptyLeaderboardBox: {
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    marginTop: 8,
  },
  emptyLeaderboardText: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  leaderboardList: {
    gap: 12,
    marginTop: 8,
  },
  memberCard: {
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  memberTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rankBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontSize: 13,
  },
  memberInfoCol: {
    flex: 1,
    gap: 2,
  },
  memberNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  memberNameText: {
    fontSize: 14,
    lineHeight: 18,
  },
  memberUsernameText: {
    fontSize: 12,
    lineHeight: 16,
  },
  youPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  youPillText: {
    fontSize: 10,
    lineHeight: 13,
  },
  ownerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  ownerPillText: {
    fontSize: 10,
    lineHeight: 13,
  },
  memberStatsText: {
    fontSize: 12,
    lineHeight: 16,
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  memberFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  milestoneMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  milestoneMetaText: {
    fontSize: 11,
    lineHeight: 15,
  },
  ownerActionsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ownerActionBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  ownerActionBtnText: {
    fontSize: 11,
    lineHeight: 14,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: {
    fontSize: 20,
    lineHeight: 26,
    marginBottom: 8,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
});
