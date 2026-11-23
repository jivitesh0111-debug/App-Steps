/**
 * app/groups/index.tsx
 * Challenge Groups Tab screen for App Steps:
 * - Adheres strictly to App Steps Design Rules (Sections 1, 4, 5, 11, 15):
 *   - Clean horizontal header row: "Groups" (28/34 Bold) + 48x48dp Acid Lime squircle "+" button.
 *   - Full-width "Join with invite code" secondary button directly beneath header with zero overflow.
 *   - Group cards structured cleanly without cramped 3-item horizontal headers:
 *     - Top Row: Group Name (H3, flex: 1, single-line) + clean Status Pill (Upcoming / Open / Closed).
 *     - Middle Line: Plain inline text (e.g. "15-Day Sprint · Nov 24 – Dec 8 · 1/10 members").
 *     - Bottom Row: Role pill + status summary on left, and for Closed Groups, a clean >= 48x48dp Coral trash button.
 *   - Delete Closed Group flow via secure delete_closed_group RPC and themed ConfirmModal dialog.
 *   - Pinned 4-Tab BottomNav (activeTab="groups").
 *   - Zero emojis anywhere, 3-mode theme via useTheme().
 */

import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { listMyGroups, deleteClosedGroup } from '../../src/services/groups.service';
import { formatDisplayDate } from '../../src/lib/date-utils';
import { useTheme } from '../../src/context/ThemeContext';
import {
  AppButton,
  AppCard,
  AppBadge,
  ThemedRefreshControl,
  ConfirmModal,
} from '../../src/components/ui';
import { BottomNav, SkeletonCard } from '../../src/components';
import { GroupListItem } from '../../src/types';

export default function GroupsScreen() {
  const router = useRouter();
  const { colors, typography, isDark } = useTheme();

  const [groups, setGroups] = useState<GroupListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [groupToDelete, setGroupToDelete] = useState<GroupListItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadGroups = useCallback(async () => {
    try {
      const { groups: userGroups, error } = await listMyGroups();
      if (!error && userGroups) {
        setGroups(userGroups);
      }
    } catch {
      // Keep existing state
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadGroups();
    }, [loadGroups])
  );

  const onRefresh = () => {
    setIsRefreshing(true);
    loadGroups();
  };

  const handleDeleteClosedGroup = async () => {
    if (!groupToDelete) return;
    setIsDeleting(true);
    try {
      const { success } = await deleteClosedGroup(groupToDelete.group_id);
      if (success) {
        setGroupToDelete(null);
        await loadGroups();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header: Clean horizontal header row with compact 48x48dp Acid Lime + button */}
      <View style={styles.headerBar}>
        <Text
          style={[
            styles.headerTitle,
            {
              color: colors.textPrimary,
              fontFamily: typography.fontFamilies.bold,
            },
          ]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
        >
          Groups
        </Text>
        <Pressable
          onPress={() => router.push('/groups/create')}
          style={styles.headerAddBtn}
          accessibilityRole="button"
          accessibilityLabel="Create Group"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="plus" size={24} color="#242424" />
        </Pressable>
      </View>

      {/* Full-width Join with Invite Code Button directly below header */}
      <View style={styles.joinActionRow}>
        <AppButton
          title="Join with invite code"
          variant="secondary"
          leftIcon={<Feather name="hash" size={16} color={colors.textPrimary} style={{ marginRight: 6 }} />}
          onPress={() => router.push('/groups/join')}
          style={styles.joinFullBtn}
        />
      </View>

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
        {isLoading && groups.length === 0 ? (
          <SkeletonCard count={2} />
        ) : groups.length === 0 ? (
          <AppCard style={styles.emptyCard}>
            <View
              style={[
                styles.emptyIconSquircle,
                {
                  backgroundColor: isDark ? '#251D36' : '#EFE7FF',
                },
              ]}
            >
              <Feather name="users" size={26} color={isDark ? colors.lilac : '#5B21B6'} />
            </View>
            <Text
              style={[
                styles.emptyTitle,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.bold,
                },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              No challenge groups yet
            </Text>
            <Text
              style={[
                styles.emptySubtitle,
                {
                  color: colors.textSecondary,
                  fontFamily: typography.fontFamilies.regular,
                },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              Team up with peers for a 15-day or 30-day challenge sprint. Stay consistent together and compare milestones on the shared leaderboard.
            </Text>
            <View style={styles.emptyActionsRow}>
              <AppButton
                title="+ Create Group"
                variant="primary"
                onPress={() => router.push('/groups/create')}
                style={styles.emptyBtn}
              />
              <AppButton
                title="Join with Code"
                variant="secondary"
                onPress={() => router.push('/groups/join')}
                style={styles.emptyBtn}
              />
            </View>
          </AppCard>
        ) : (
          <View style={styles.groupsList}>
            {groups.map((grp) => {
              const isClosed = grp.status === 'closed';
              const isOwner = grp.my_role === 'owner';

              const statusVariant =
                grp.status === 'active'
                  ? 'lime'
                  : grp.status === 'upcoming'
                  ? 'blue'
                  : 'neutral';

              const statusLabel =
                grp.status === 'active'
                  ? 'Open'
                  : grp.status === 'upcoming'
                  ? 'Upcoming'
                  : grp.status === 'completed'
                  ? 'Completed'
                  : 'Closed';

              return (
                <AppCard
                  key={grp.group_id}
                  style={styles.groupCard}
                  onPress={() => router.push(`/groups/${grp.group_id}`)}
                >
                  {/* Top Row: Group Name on left + single clean Status Pill on right */}
                  <View style={styles.cardTopRow}>
                    <Text
                      style={[
                        styles.groupTitle,
                        {
                          color: colors.textPrimary,
                          fontFamily: typography.fontFamilies.bold,
                        },
                      ]}
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.2}
                    >
                      {grp.name}
                    </Text>

                    <AppBadge
                      label={statusLabel}
                      variant={statusVariant}
                      size="sm"
                    />
                  </View>

                  {/* Middle Line: Plain inline text, NO nested mini-boxes */}
                  <Text
                    style={[
                      styles.middleMetaLine,
                      {
                        color: colors.textSecondary,
                        fontFamily: typography.fontFamilies.regular,
                      },
                    ]}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.2}
                  >
                    {grp.duration_days}-Day Sprint · {formatDisplayDate(grp.start_date)} – {formatDisplayDate(grp.end_date)} · {grp.member_count}/10 members
                  </Text>

                  {/* Bottom Row: Role pill + status summary on left, and for Closed Groups a Coral delete icon button */}
                  <View style={styles.cardBottomRow}>
                    <View style={styles.bottomLeftGroup}>
                      <View
                        style={[
                          styles.rolePill,
                          {
                            backgroundColor: colors.surfaceTint,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Feather
                          name={isOwner ? 'shield' : 'user'}
                          size={11}
                          color={isOwner ? (isDark ? colors.lilac : '#7C3AED') : colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.rolePillText,
                            {
                              color: isOwner ? (isDark ? colors.lilac : '#7C3AED') : colors.textSecondary,
                              fontFamily: typography.fontFamilies.semiBold,
                            },
                          ]}
                        >
                          {isOwner ? 'Owner' : 'Member'}
                        </Text>
                      </View>

                      <Text
                        style={[
                          styles.footerStatusText,
                          {
                            color: colors.textSecondary,
                            fontFamily: typography.fontFamilies.regular,
                          },
                        ]}
                        numberOfLines={1}
                        maxFontSizeMultiplier={1.2}
                      >
                        {grp.final_rank != null
                          ? `Finished: Rank #${grp.final_rank}`
                          : grp.status === 'upcoming'
                          ? 'Sprint window starts soon'
                          : `${grp.member_count} active builders`}
                      </Text>
                    </View>

                    {isClosed && isOwner ? (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setGroupToDelete(grp);
                        }}
                        style={styles.deleteClosedBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete closed group ${grp.name}`}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Feather name="trash-2" size={18} color={colors.coral} />
                      </Pressable>
                    ) : (
                      <Feather name="chevron-right" size={16} color={colors.textTertiary} />
                    )}
                  </View>
                </AppCard>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Delete Closed Group Confirmation Modal */}
      <ConfirmModal
        visible={!!groupToDelete}
        title="Delete Closed Group?"
        description={`Permanently delete "${groupToDelete?.name}"? All member records and challenge history will be removed. This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        confirmVariant="destructive"
        isLoading={isDeleting}
        onCancel={() => setGroupToDelete(null)}
        onConfirm={handleDeleteClosedGroup}
      />

      {/* Pinned 4-Tab BottomNav */}
      <BottomNav activeTab="groups" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 14,
    paddingBottom: 6,
  },
  headerTitle: {
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.5,
  },
  headerAddBtn: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#C6F36B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinActionRow: {
    paddingHorizontal: 24,
    paddingTop: 6,
    paddingBottom: 10,
  },
  joinFullBtn: {
    width: '100%',
    height: 48,
    borderRadius: 14,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 28,
  },
  groupsList: {
    gap: 14,
  },
  groupCard: {
    borderRadius: 18,
    padding: 16,
    gap: 10,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  groupTitle: {
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
    flex: 1,
  },
  middleMetaLine: {
    fontSize: 13,
    lineHeight: 18,
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  bottomLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  rolePillText: {
    fontSize: 11,
    lineHeight: 14,
  },
  footerStatusText: {
    fontSize: 12,
    lineHeight: 16,
    flex: 1,
  },
  deleteClosedBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginTop: 12,
    gap: 10,
  },
  emptyIconSquircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 20,
    lineHeight: 26,
    textAlign: 'center',
  },
  emptySubtitle: {
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 300,
  },
  emptyActionsRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 8,
  },
  emptyBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
  },
});
