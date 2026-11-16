import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
  Platform,
  Share,
  Switch,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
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
  setShareMilestones,
  parseGroupError,
  isOfflineOrNetworkError,
  OFFLINE_ERROR_MESSAGE,
} from '../../src/services/groups.service';
import { getCachedData, setCachedData, isNetworkError } from '../../src/lib/offlineCache';
import { Button } from '../../src/components/ui';
import { OfflineBanner, SkeletonCard } from '../../src/components';
import { theme } from '../../src/theme';
import { GroupOverview, LeaderboardEntry } from '../../src/types';

export default function GroupDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = Array.isArray(id) ? id[0] : id;
  const { user } = useAuth();

  const [overview, setOverview] = useState<GroupOverview | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  // Invite Token Copy Feedback
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Active Invite Token (can be updated by rotate)
  const [activeInviteToken, setActiveInviteToken] = useState<string | null>(null);

  // Modals state
  const [modalType, setModalType] = useState<
    'leave' | 'close' | 'remove' | 'transfer' | 'rotate' | null
  >(null);
  const [selectedMember, setSelectedMember] = useState<LeaderboardEntry | null>(null);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  const cacheKey = `group_detail_${user?.id || 'anonymous'}_${groupId}`;

  const guardOfflineWrite = useCallback(
    (action: () => void) => {
      if (isOffline) {
        Alert.alert(
          "You're offline",
          "Connect to the internet to manage groups or log progress."
        );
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
        if (!overview && !ovData) {
          setErrorMessage(OFFLINE_ERROR_MESSAGE);
        } else {
          setErrorMessage(null);
        }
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
        if (!overview) {
          setErrorMessage(OFFLINE_ERROR_MESSAGE);
        } else {
          setErrorMessage(null);
        }
      } else {
        setErrorMessage(parseGroupError(err));
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [groupId, cacheKey, overview]);

  useEffect(() => {
    let ignore = false;

    async function load() {
      if (!groupId) return;

      // 1. Immediately hydrate from cache if available
      const cached = await getCachedData<{
        overview: GroupOverview;
        leaderboard: LeaderboardEntry[];
      }>(cacheKey);

      if (cached && !ignore) {
        setOverview(cached.data.overview);
        setLeaderboard(cached.data.leaderboard || []);
        setIsLoading(false);
      }

      // 2. Fetch fresh live data from Supabase in background
      try {
        const [{ overview: ovData, error: ovErr }, { leaderboard: lbData, error: lbErr }] =
          await Promise.all([getGroupOverview(groupId), getGroupLeaderboard(groupId)]);

        if (ignore) return;

        const hasNetErr =
          (ovErr && (isNetworkError(ovErr) || isOfflineOrNetworkError(ovErr))) ||
          (lbErr && (isNetworkError(lbErr) || isOfflineOrNetworkError(lbErr)));

        if (hasNetErr) {
          setIsOffline(true);
          if (!cached) {
            setErrorMessage(OFFLINE_ERROR_MESSAGE);
          } else {
            setErrorMessage(null);
          }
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
        if (!ignore) {
          if (isNetworkError(err) || isOfflineOrNetworkError(err)) {
            setIsOffline(true);
            if (!cached) {
              setErrorMessage(OFFLINE_ERROR_MESSAGE);
            } else {
              setErrorMessage(null);
            }
          } else {
            setErrorMessage(parseGroupError(err));
          }
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    load();

    return () => {
      ignore = true;
    };
  }, [groupId, cacheKey]);

  const onRefresh = async () => {
    setIsRefreshing(true);
    await loadGroupData();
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
        message: `Join my ${overview ? `${overview.duration_days}-day ` : ''}challenge group "${overview?.name}" on App Steps! Invite code: ${token}`,
        title: 'Join App Steps Challenge Group',
      });
    } catch {
      // User cancelled share
    }
  };

  const handleToggleShareMilestones = async (newValue: boolean) => {
    if (isOffline) {
      Alert.alert(
        "You're offline",
        "Connect to the internet to update milestone sharing."
      );
      return;
    }
    if (!groupId || !user?.id || !overview) return;

    // Optimistic update
    const prevOverview = overview;
    const prevLeaderboard = leaderboard;
    setOverview({ ...overview, my_share_milestones: newValue });
    setLeaderboard(
      leaderboard.map((m) => (m.user_id === user?.id ? { ...m, share_milestones: newValue } : m))
    );

    const { success, error } = await setShareMilestones(groupId, user.id, newValue);
    if (!success || error) {
      // Rollback
      setOverview(prevOverview);
      setLeaderboard(prevLeaderboard);
      setErrorMessage(error || 'Failed to update milestone sharing.');
    }
  };

  // 1. Rotate Invite
  const handleRotateInviteConfirm = async () => {
    if (isOffline) {
      Alert.alert("You're offline", "Connect to the internet to rotate the invite code.");
      setModalType(null);
      return;
    }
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
      setActionSuccessMessage('Invite code refreshed successfully. The old code is now expired.');
      setTimeout(() => setActionSuccessMessage(null), 5000);
    }
  };

  // 2. Remove Member
  const handleRemoveMemberConfirm = async () => {
    if (isOffline) {
      Alert.alert("You're offline", "Connect to the internet to remove members.");
      setModalType(null);
      return;
    }
    if (!groupId || !selectedMember) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);

    const { success, error } = await removeGroupMember(groupId, selectedMember.user_id);
    setIsSubmittingAction(false);
    setModalType(null);
    setSelectedMember(null);

    if (!success || error) {
      setErrorMessage(error || 'Failed to remove member.');
    } else {
      setActionSuccessMessage(`Removed ${selectedMember.display_name} from the group.`);
      setTimeout(() => setActionSuccessMessage(null), 4000);
      await loadGroupData();
    }
  };

  // 3. Transfer Owner
  const handleTransferOwnerConfirm = async () => {
    if (isOffline) {
      Alert.alert("You're offline", "Connect to the internet to transfer ownership.");
      setModalType(null);
      return;
    }
    if (!groupId || !selectedMember) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);

    const { success, error } = await transferGroupOwner(groupId, selectedMember.user_id);
    setIsSubmittingAction(false);
    setModalType(null);
    setSelectedMember(null);

    if (!success || error) {
      setErrorMessage(error || 'Failed to transfer ownership.');
    } else {
      setActionSuccessMessage(
        `Ownership successfully transferred to ${selectedMember.display_name}.`
      );
      setTimeout(() => setActionSuccessMessage(null), 4000);
      await loadGroupData();
    }
  };

  // 4. Leave Group
  const handleLeaveGroupConfirm = async () => {
    if (isOffline) {
      Alert.alert("You're offline", "Connect to the internet to leave the group.");
      setModalType(null);
      return;
    }
    if (!groupId) return;
    setIsSubmittingAction(true);
    setErrorMessage(null);

    const { success, error } = await leaveGroup(groupId);
    setIsSubmittingAction(false);
    setModalType(null);

    if (!success || error) {
      setErrorMessage(error || 'Failed to leave group.');
    } else {
      router.replace('/');
    }
  };

  // 5. Close Group Early
  const handleCloseGroupConfirm = async () => {
    if (isOffline) {
      Alert.alert("You're offline", "Connect to the internet to close the group.");
      setModalType(null);
      return;
    }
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

  if (isLoading && !overview) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={() => router.replace('/')}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Back to Dashboard"
            >
              <Text style={styles.backBtnText} maxFontSizeMultiplier={1.3}>
                ← Dashboard
              </Text>
            </TouchableOpacity>
          </View>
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
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <OfflineBanner
            isOffline={!!isOfflineErr}
            hasCachedData={false}
            onRetry={onRefresh}
            isRetrying={isRefreshing}
            style={{ width: '100%', marginBottom: theme.spacing.lg }}
          />
          <Text style={styles.errorTitle} maxFontSizeMultiplier={1.3}>
            {isOfflineErr ? 'Connection Issue' : 'Group Not Found'}
          </Text>
          <Text style={styles.errorText} maxFontSizeMultiplier={1.3}>
            {isOfflineErr
              ? OFFLINE_ERROR_MESSAGE
              : errorMessage || 'This challenge group could not be loaded or you are not a member.'}
          </Text>
          {isOfflineErr ? (
            <Button
              title={isRefreshing ? 'Retrying...' : 'Retry Connection'}
              variant="primary"
              onPress={onRefresh}
              style={[styles.retryBtn, { marginBottom: theme.spacing.sm }]}
            />
          ) : null}
          <Button
            title="Return to Dashboard"
            variant="outline"
            onPress={() => router.replace('/')}
            style={styles.retryBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  const isOwner = overview.my_role === 'owner';
  const isUpcoming = overview.status === 'upcoming';
  const isActive = overview.status === 'active';
  const isEnded = overview.status === 'completed' || overview.status === 'closed';

  const statusStyle =
    overview.status === 'upcoming'
      ? styles.statusBadgeUpcoming
      : overview.status === 'active'
      ? styles.statusBadgeActive
      : overview.status === 'completed'
      ? styles.statusBadgeCompleted
      : styles.statusBadgeClosed;

  const statusTextStyle =
    overview.status === 'upcoming'
      ? styles.statusBadgeUpcomingText
      : overview.status === 'active'
      ? styles.statusBadgeActiveText
      : overview.status === 'completed'
      ? styles.statusBadgeCompletedText
      : styles.statusBadgeClosedText;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={[theme.colors.primary]}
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

        {/* Top Header */}
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => router.replace('/')}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back to Dashboard"
          >
            <Text style={styles.backBtnText} maxFontSizeMultiplier={1.3}>← Dashboard</Text>
          </TouchableOpacity>
          <View style={statusStyle}>
            <Text style={statusTextStyle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {overview.status.toUpperCase()}
            </Text>
          </View>
        </View>

        {/* Action Feedback Messages */}
        {actionSuccessMessage ? (
          <View style={styles.successBanner}>
            <Text style={styles.successBannerText} maxFontSizeMultiplier={1.3}>
              ✓ {actionSuccessMessage}
            </Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText} maxFontSizeMultiplier={1.3}>
              {errorMessage}
            </Text>
          </View>
        ) : null}

        {/* Group Overview Card */}
        <View style={styles.overviewCard}>
          <View style={styles.overviewTopRow}>
            <Text style={styles.groupName} maxFontSizeMultiplier={1.3}>
              {overview.name}
            </Text>
            {isOwner ? (
              <View style={styles.ownerBadgePill}>
                <Text style={styles.ownerBadgePillText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  👑 Group Owner
                </Text>
              </View>
            ) : (
              <View style={styles.memberBadgePill}>
                <Text style={styles.memberBadgePillText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  Member
                </Text>
              </View>
            )}
          </View>

          {overview.description ? (
            <Text style={styles.groupDesc} maxFontSizeMultiplier={1.3}>
              {overview.description}
            </Text>
          ) : null}

          <View style={styles.metaRow}>
            <Text style={styles.metaBadge} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              📅 {formatDisplayDate(overview.start_date)} – {formatDisplayDate(overview.end_date)}
            </Text>
            <Text style={styles.metaBadge} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              ⚡ {overview.duration_days}-Day Sprint
            </Text>
            <Text style={styles.metaBadge} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              👥 {overview.member_count} / {overview.max_members} Members
            </Text>
            <Text style={styles.metaBadge} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              🌐 {overview.timezone_name}
            </Text>
          </View>
        </View>

        {/* Linked Project Card */}
        {overview.my_project_id ? (
          <View style={styles.linkedProjectCard}>
            <View style={styles.linkedProjectLeft}>
              <Text style={styles.linkedProjectLabel} maxFontSizeMultiplier={1.3}>
                YOUR LINKED PROJECT
              </Text>
              <Text style={styles.linkedProjectTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                Personal logs count toward your group score
              </Text>
            </View>
            <View style={styles.linkedProjectActions}>
              {isActive ? (
                <Button
                  title="Log Today"
                  variant="primary"
                  onPress={() =>
                    guardOfflineWrite(() => router.push(`/projects/${overview.my_project_id}/log`))
                  }
                  style={styles.linkedProjectBtn}
                />
              ) : null}
              <Button
                title="View Project"
                variant="outline"
                onPress={() => router.push(`/projects/${overview.my_project_id}`)}
                style={styles.linkedProjectBtn}
              />
            </View>
          </View>
        ) : null}

        {/* Milestone Sharing Visibility Card */}
        <View style={styles.settingCard}>
          <View style={styles.settingTextGroup}>
            <Text style={styles.settingTitle} maxFontSizeMultiplier={1.3}>
              Share Milestone Count
            </Text>
            <Text style={styles.settingDesc} maxFontSizeMultiplier={1.3}>
              When enabled, other group members can see your completed milestone count on the leaderboard. When turned off, it appears as &ldquo;Hidden&rdquo;.
            </Text>
          </View>
          <Switch
            value={overview.my_share_milestones}
            onValueChange={handleToggleShareMilestones}
            trackColor={{ false: theme.colors.border, true: theme.colors.primaryLight }}
            thumbColor={overview.my_share_milestones ? theme.colors.primary : theme.colors.surface}
          />
        </View>

        {/* Leaderboard Standings Section */}
        <View style={styles.leaderboardSection}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeading} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              Leaderboard Standings
            </Text>
            <Text style={styles.leaderboardSubtitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              Ranked by days logged
            </Text>
          </View>

          {leaderboard.length === 0 ? (
            <View style={styles.emptyLeaderboard}>
              <Text style={styles.emptyLeaderboardText} maxFontSizeMultiplier={1.3}>
                No members found in this group yet.
              </Text>
            </View>
          ) : (
            leaderboard.map((member) => {
              const rankIcon =
                member.rank === 1
                  ? '🥇'
                  : member.rank === 2
                  ? '🥈'
                  : member.rank === 3
                  ? '🥉'
                  : `#${member.rank}`;

              const isYou = member.user_id === user?.id;
              const milestoneDisplay = member.share_milestones
                ? `🎯 ${member.milestones_completed ?? 0} milestones`
                : isYou
                ? `🎯 ${member.milestones_completed ?? 0} (private to you)`
                : '🔒 Milestones hidden';

              return (
                <View
                  key={member.user_id}
                  style={[
                    styles.memberCard,
                    isYou && styles.memberCardYou,
                  ]}
                >
                  <View style={styles.memberTopRow}>
                    <View style={styles.memberRankBadge}>
                      <Text style={styles.memberRankText} maxFontSizeMultiplier={1.3}>
                        {rankIcon}
                      </Text>
                    </View>

                    <View style={styles.memberInfoCol}>
                      <View style={styles.memberNameRow}>
                        <Text style={styles.memberName} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          {member.display_name}
                        </Text>
                        {isYou ? (
                          <View style={styles.youBadgePill}>
                            <Text style={styles.youBadgePillText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                              YOU
                            </Text>
                          </View>
                        ) : null}
                        {member.role === 'owner' ? (
                          <View style={styles.ownerBadgePill}>
                            <Text style={styles.ownerBadgePillText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                              👑 Owner
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.memberStatsRow}>
                        <Text style={styles.memberDaysLogged} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          📅 {member.days_logged} of {overview.duration_days} days logged
                        </Text>
                        <Text style={styles.memberMilestones} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          {milestoneDisplay}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Owner Controls on Other Members */}
                  {isOwner && !isYou && (isUpcoming || isActive) ? (
                    <View style={styles.ownerMemberActionsRow}>
                      <TouchableOpacity
                        style={styles.memberActionBtn}
                        onPress={() =>
                          guardOfflineWrite(() => {
                            setSelectedMember(member);
                            setModalType('transfer');
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Make ${member.display_name} owner`}
                      >
                        <Text style={styles.memberActionBtnText} maxFontSizeMultiplier={1.3}>
                          Make Owner
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.memberActionBtnDestructive}
                        onPress={() =>
                          guardOfflineWrite(() => {
                            setSelectedMember(member);
                            setModalType('remove');
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${member.display_name}`}
                      >
                        <Text style={styles.memberActionBtnDestructiveText} maxFontSizeMultiplier={1.3}>
                          Remove
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </View>

        {/* Owner Controls: Active Invite Code Card (Upcoming Only) */}
        {isOwner && isUpcoming ? (
          <View style={styles.inviteCard}>
            <View style={styles.inviteCardTop}>
              <Text style={styles.inviteCardTitle} maxFontSizeMultiplier={1.3}>
                Group Invite Code
              </Text>
              <TouchableOpacity
                onPress={() => guardOfflineWrite(() => setModalType('rotate'))}
                style={styles.rotateLink}
                accessibilityRole="button"
                accessibilityLabel="Rotate Invite Code"
              >
                <Text style={styles.rotateLinkText} maxFontSizeMultiplier={1.3}>
                  🔄 {activeInviteToken ? 'Rotate Code' : 'Generate Code'}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.inviteCardDesc} maxFontSizeMultiplier={1.3}>
              Share this code with up to {overview.max_members - overview.member_count} more peers to join this upcoming challenge.
            </Text>

            {activeInviteToken ? (
              <View style={styles.tokenDisplayBox}>
                <Text
                  style={styles.tokenDisplayText}
                  selectable={true}
                  maxFontSizeMultiplier={1.3}
                >
                  {activeInviteToken}
                </Text>
                <View style={styles.inviteButtonRow}>
                  <TouchableOpacity
                    style={[styles.copyBtn, copiedInvite && styles.copyBtnSuccess]}
                    onPress={() => handleCopyInviteCode(activeInviteToken)}
                    accessibilityRole="button"
                    accessibilityLabel="Copy Invite Code to Clipboard"
                  >
                    <Text style={styles.copyBtnText} maxFontSizeMultiplier={1.3}>
                      {copiedInvite ? '✓ Code Copied to Clipboard' : '📋 Copy Code'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.shareBtn}
                    onPress={() => handleShareInvite(activeInviteToken)}
                    accessibilityRole="button"
                    accessibilityLabel="Share Invite Link or Code"
                  >
                    <Text style={styles.shareBtnText} maxFontSizeMultiplier={1.3}>
                      🔗 Share Invite
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <Button
                title="Reveal / Rotate Invite Code"
                variant="outline"
                onPress={() => guardOfflineWrite(() => setModalType('rotate'))}
              />
            )}
          </View>
        ) : null}

        {/* Bottom Actions: Leave Group or Close Group */}
        {!isEnded ? (
          <View style={styles.bottomActionsSection}>
            {isOwner ? (
              <TouchableOpacity
                style={styles.destructiveBtn}
                onPress={() => guardOfflineWrite(() => setModalType('close'))}
                accessibilityRole="button"
                accessibilityLabel="Close Group Early"
              >
                <Text style={styles.destructiveBtnText} maxFontSizeMultiplier={1.3}>
                  Close Group Early
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.destructiveBtn}
                onPress={() => guardOfflineWrite(() => setModalType('leave'))}
                accessibilityRole="button"
                accessibilityLabel="Leave Challenge Group"
              >
                <Text style={styles.destructiveBtnText} maxFontSizeMultiplier={1.3}>
                  Leave Challenge Group
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}

        {/* Confirmation Modal */}
        <Modal
          visible={modalType !== null}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setModalType(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContainer}>
              {modalType === 'leave' && (
                <>
                  <Text style={styles.modalTitle} maxFontSizeMultiplier={1.3}>Leave Group?</Text>
                  <Text style={styles.modalDesc} maxFontSizeMultiplier={1.3}>
                    Leaving will unlink your project &ldquo;{overview.name}&rdquo; and remove your record from this leaderboard. You will not be able to rejoin with the same project.
                  </Text>
                  <View style={styles.modalActions}>
                    <Button
                      title="Cancel"
                      variant="outline"
                      onPress={() => setModalType(null)}
                      style={styles.modalBtn}
                    />
                    <Button
                      title={isSubmittingAction ? 'Leaving...' : 'Yes, Leave'}
                      variant="primary"
                      onPress={handleLeaveGroupConfirm}
                      disabled={isSubmittingAction}
                      style={styles.modalBtnDestructive}
                    />
                  </View>
                </>
              )}

              {modalType === 'close' && (
                <>
                  <Text style={styles.modalTitle} maxFontSizeMultiplier={1.3}>Close Group Early?</Text>
                  <Text style={styles.modalDesc} maxFontSizeMultiplier={1.3}>
                    Closing this challenge group early will snapshot the current leaderboard standings, finalize the challenge, and unlink all member projects. This action cannot be undone.
                  </Text>
                  <View style={styles.modalActions}>
                    <Button
                      title="Cancel"
                      variant="outline"
                      onPress={() => setModalType(null)}
                      style={styles.modalBtn}
                    />
                    <Button
                      title={isSubmittingAction ? 'Closing...' : 'Close Group'}
                      variant="primary"
                      onPress={handleCloseGroupConfirm}
                      disabled={isSubmittingAction}
                      style={styles.modalBtnDestructive}
                    />
                  </View>
                </>
              )}

              {modalType === 'remove' && selectedMember && (
                <>
                  <Text style={styles.modalTitle} maxFontSizeMultiplier={1.3}>Remove Member?</Text>
                  <Text style={styles.modalDesc} maxFontSizeMultiplier={1.3}>
                    Are you sure you want to remove &ldquo;{selectedMember.display_name}&rdquo; from the challenge group? Their linked project will be unlinked and their score removed.
                  </Text>
                  <View style={styles.modalActions}>
                    <Button
                      title="Cancel"
                      variant="outline"
                      onPress={() => {
                        setModalType(null);
                        setSelectedMember(null);
                      }}
                      style={styles.modalBtn}
                    />
                    <Button
                      title={isSubmittingAction ? 'Removing...' : 'Remove Member'}
                      variant="primary"
                      onPress={handleRemoveMemberConfirm}
                      disabled={isSubmittingAction}
                      style={styles.modalBtnDestructive}
                    />
                  </View>
                </>
              )}

              {modalType === 'transfer' && selectedMember && (
                <>
                  <Text style={styles.modalTitle} maxFontSizeMultiplier={1.3}>Transfer Ownership?</Text>
                  <Text style={styles.modalDesc} maxFontSizeMultiplier={1.3}>
                    Make &ldquo;{selectedMember.display_name}&rdquo; the new owner of this challenge group? You will remain a member but lose owner privileges.
                  </Text>
                  <View style={styles.modalActions}>
                    <Button
                      title="Cancel"
                      variant="outline"
                      onPress={() => {
                        setModalType(null);
                        setSelectedMember(null);
                      }}
                      style={styles.modalBtn}
                    />
                    <Button
                      title={isSubmittingAction ? 'Transferring...' : 'Transfer Ownership'}
                      variant="primary"
                      onPress={handleTransferOwnerConfirm}
                      disabled={isSubmittingAction}
                      style={styles.modalBtn}
                    />
                  </View>
                </>
              )}

              {modalType === 'rotate' && (
                <>
                  <Text style={styles.modalTitle} maxFontSizeMultiplier={1.3}>Rotate Invite Code?</Text>
                  <Text style={styles.modalDesc} maxFontSizeMultiplier={1.3}>
                    Generating a new invite code will immediately invalidate the current code. Anyone with the previous link or code will no longer be able to join.
                  </Text>
                  <View style={styles.modalActions}>
                    <Button
                      title="Cancel"
                      variant="outline"
                      onPress={() => setModalType(null)}
                      style={styles.modalBtn}
                    />
                    <Button
                      title={isSubmittingAction ? 'Rotating...' : 'Generate New Code'}
                      variant="primary"
                      onPress={handleRotateInviteConfirm}
                      disabled={isSubmittingAction}
                      style={styles.modalBtn}
                    />
                  </View>
                </>
              )}
            </View>
          </View>
        </Modal>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.lg,
  },
  scrollContent: {
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.xxxl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  backBtn: {
    paddingVertical: theme.spacing.xs,
    paddingRight: theme.spacing.sm,
  },
  backBtnText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.medium,
  },
  statusBadgeUpcoming: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
  },
  statusBadgeUpcomingText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primaryHover,
  },
  statusBadgeActive: {
    backgroundColor: theme.colors.successBg,
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
  },
  statusBadgeActiveText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.successText,
  },
  statusBadgeCompleted: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
  },
  statusBadgeCompletedText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.secondary,
  },
  statusBadgeClosed: {
    backgroundColor: theme.colors.errorBg,
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
  },
  statusBadgeClosedText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.errorText,
  },
  successBanner: {
    backgroundColor: theme.colors.successBg,
    borderColor: theme.colors.successBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  successBannerText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.successText,
    fontWeight: theme.fontWeight.medium,
  },
  errorBanner: {
    backgroundColor: theme.colors.errorBg,
    borderColor: theme.colors.errorBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  errorBannerText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.errorText,
  },
  errorTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  errorText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.lg,
  },
  retryBtn: {
    minWidth: 180,
  },
  overviewCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    marginBottom: theme.spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  overviewTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xs,
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  groupName: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    flex: 1,
  },
  ownerBadgePill: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  ownerBadgePillText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: '#92400e',
  },
  memberBadgePill: {
    backgroundColor: theme.colors.surfaceSecondary,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  memberBadgePillText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.textSecondary,
  },
  groupDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
    marginTop: theme.spacing.xs,
  },
  metaBadge: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    backgroundColor: theme.colors.surfaceSecondary,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.md,
    overflow: 'hidden',
  },
  linkedProjectCard: {
    backgroundColor: theme.colors.primarySubtle,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.primaryLight,
    marginBottom: theme.spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  linkedProjectLeft: {
    flex: 1,
    minWidth: 180,
  },
  linkedProjectLabel: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    letterSpacing: 0.5,
  },
  linkedProjectTitle: {
    fontSize: theme.fontSize.xs + 1,
    color: theme.colors.text,
    marginTop: 2,
  },
  linkedProjectActions: {
    flexDirection: 'row',
    gap: theme.spacing.xs,
  },
  linkedProjectBtn: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 6,
  },
  settingCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    marginBottom: theme.spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  settingTextGroup: {
    flex: 1,
  },
  settingTitle: {
    fontSize: theme.fontSize.sm + 1,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 2,
  },
  settingDesc: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 18,
  },
  leaderboardSection: {
    marginBottom: theme.spacing.xl,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  sectionHeading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  leaderboardSubtitle: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
  },
  emptyLeaderboard: {
    padding: theme.spacing.lg,
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
  },
  emptyLeaderboardText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  memberCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    marginBottom: theme.spacing.sm,
  },
  memberCardYou: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySubtle,
  },
  memberTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  memberRankBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.surfaceSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberRankText: {
    fontSize: 16,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  memberInfoCol: {
    flex: 1,
  },
  memberNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
    marginBottom: 4,
    flexWrap: 'wrap',
  },
  memberName: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  youBadgePill: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 1,
    borderRadius: theme.borderRadius.full,
  },
  youBadgePillText: {
    fontSize: 9,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primaryHover,
  },
  memberStatsRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    flexWrap: 'wrap',
  },
  memberDaysLogged: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  memberMilestones: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.primaryHover,
    fontWeight: theme.fontWeight.medium,
  },
  ownerMemberActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.sm,
    paddingTop: theme.spacing.xs,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
  },
  memberActionBtn: {
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  memberActionBtnText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.secondary,
    fontWeight: theme.fontWeight.medium,
  },
  memberActionBtnDestructive: {
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.errorBorder,
    backgroundColor: theme.colors.errorBg,
  },
  memberActionBtnDestructiveText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.errorText,
    fontWeight: theme.fontWeight.medium,
  },
  inviteCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    marginBottom: theme.spacing.xl,
  },
  inviteCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  inviteCardTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  rotateLink: {
    paddingVertical: 2,
  },
  rotateLinkText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  inviteCardDesc: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.sm,
    lineHeight: 18,
  },
  tokenDisplayBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  tokenDisplayText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: theme.fontSize.xs,
    color: theme.colors.text,
    textAlign: 'center',
    lineHeight: 16,
  },
  inviteButtonRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  copyBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 6,
    borderRadius: theme.borderRadius.full,
  },
  copyBtnSuccess: {
    backgroundColor: theme.colors.success,
  },
  copyBtnText: {
    color: theme.colors.textLight,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
  },
  shareBtn: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 5,
    borderRadius: theme.borderRadius.full,
  },
  shareBtnText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
  },
  bottomActionsSection: {
    marginTop: theme.spacing.md,
    alignItems: 'center',
  },
  destructiveBtn: {
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.errorBorder,
    backgroundColor: theme.colors.errorBg,
  },
  destructiveBtnText: {
    color: theme.colors.errorText,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semiBold,
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.lg,
  },
  modalContainer: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.xl,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  modalTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  modalDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.lg,
    lineHeight: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    justifyContent: 'flex-end',
  },
  modalBtn: {
    flex: 1,
  },
  modalBtnDestructive: {
    flex: 1,
    backgroundColor: theme.colors.error,
  },
});
