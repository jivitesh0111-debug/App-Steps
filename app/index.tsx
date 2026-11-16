import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { useAuth } from '../src/features/auth';
import { listUserProjects, parseProjectDescription } from '../src/features/projects';
import { supabase } from '../src/lib/supabase';
import { getRandomQuote, getAdaptiveQuote, Quote } from '../src/lib/quotes';
import {
  getProjectTodayDate,
  getChallengeDayInfo,
  calculateDaysLogged,
  calculateProgressPercentage,
  formatDisplayDate,
  calculateStreaks,
} from '../src/lib/date-utils';
import {
  getFriendlyErrorMessage,
  isOfflineOrNetworkError,
  OFFLINE_ERROR_MESSAGE,
} from '../src/lib/rpc-errors';
import { getCachedData, setCachedData, isNetworkError } from '../src/lib/offlineCache';
import { Button } from '../src/components/ui';
import { StrideAiSidePill, OfflineBanner, SkeletonCard } from '../src/components';
import { theme } from '../src/theme';
import { Project, DailyLog, GroupListItem } from '../src/types';
import { listMyGroups } from '../src/services/groups.service';

export interface ProjectWithStats extends Project {
  daysLogged: number;
  progressPct: number;
  dayInfo: ReturnType<typeof getChallengeDayInfo>;
  latestNextStep: string | null;
  isLoggedToday: boolean;
  displayCategory: string;
  cleanDescription: string;
  currentStreak: number;
  bestStreak: number;
}

async function fetchDashboardProjects(): Promise<{
  projects: ProjectWithStats[];
  error: string | null;
}> {
  try {
    const { projects, error: projErr } = await listUserProjects();
    if (projErr) {
      return { projects: [], error: getFriendlyErrorMessage(projErr) };
    }

    const { data: logsData, error: logsErr } = await supabase
      .from('daily_logs')
      .select('*')
      .order('work_date', { ascending: false });

    const allLogs = (logsData ?? []) as DailyLog[];

    const enriched: ProjectWithStats[] = projects.map((proj) => {
      const projLogs = allLogs.filter((l) => l.project_id === proj.id);
      let todayDate: string;
      try {
        todayDate = new Intl.DateTimeFormat('en-CA', {
          timeZone: proj.timezone_name,
        }).format(new Date());
      } catch {
        todayDate = getProjectTodayDate(proj.timezone_name);
      }
      const daysLogged = calculateDaysLogged(projLogs, proj.start_date, proj.duration_days);
      const progressPct = calculateProgressPercentage(daysLogged, proj.duration_days);
      const dayInfo = getChallengeDayInfo(proj.start_date, todayDate, proj.duration_days);

      const latestWithNextStep = projLogs.find(
        (l) => l.next_step && l.next_step.trim().length > 0
      );
      const latestNextStep = latestWithNextStep?.next_step?.trim() || null;
      const isLoggedToday = projLogs.some((l) => l.work_date === todayDate);
      const parsed = parseProjectDescription(proj.category, proj.description);

      const streakInfo = calculateStreaks(
        projLogs,
        proj.start_date,
        proj.duration_days,
        todayDate
      );

      return {
        ...proj,
        daysLogged,
        progressPct,
        dayInfo,
        latestNextStep,
        isLoggedToday,
        displayCategory: parsed.displayCategory,
        cleanDescription: parsed.cleanDescription,
        currentStreak: streakInfo.currentStreak,
        bestStreak: streakInfo.bestStreak,
      };
    });

    const errorMsg = logsErr ? getFriendlyErrorMessage(logsErr) : null;
    return { projects: enriched, error: errorMsg };
  } catch (err: unknown) {
    return { projects: [], error: getFriendlyErrorMessage(err) };
  }
}

export default function DashboardScreen() {
  const router = useRouter();
  const { user, profile, signOut } = useAuth();

  const [projectsWithStats, setProjectsWithStats] = useState<ProjectWithStats[]>([]);
  const [groups, setGroups] = useState<GroupListItem[]>([]);
  const [dailyQuote, setDailyQuote] = useState<Quote>(() => getRandomQuote());
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);

  const guardOfflineWrite = useCallback(
    (action: () => void) => {
      if (isOffline) {
        Alert.alert(
          "You're offline",
          "Connect to the internet to log progress or manage groups."
        );
        return;
      }
      action();
    },
    [isOffline]
  );

  useFocusEffect(
    useCallback(() => {
      let isSubscribed = true;
      const cacheKey = `dashboard_${user?.id || 'anonymous'}`;

      async function load() {
        // 1. Immediately hydrate from offline cache if available
        const cached = await getCachedData<{
          projects: ProjectWithStats[];
          groups: GroupListItem[];
          loggedTodayMap?: Record<string, boolean>;
        }>(cacheKey);

        if (cached && isSubscribed) {
          setProjectsWithStats(cached.data.projects || []);
          setGroups(cached.data.groups || []);
          setDailyQuote((prev) => getAdaptiveQuote(cached.data.projects || [], prev?.text));
          setIsLoading(false);
        }

        // 2. Fetch fresh live data from Supabase in background
        try {
          const [{ projects, error }, { groups: userGroups, error: grpError }] =
            await Promise.all([fetchDashboardProjects(), listMyGroups()]);

          if (!isSubscribed) return;

          const hasNetErr =
            (error && (isNetworkError(error) || isOfflineOrNetworkError(error))) ||
            (grpError && (isNetworkError(grpError) || isOfflineOrNetworkError(grpError)));

          if (hasNetErr) {
            setIsOffline(true);
            if (!cached || !cached.data.projects?.length) {
              setErrorMessage(OFFLINE_ERROR_MESSAGE);
            } else {
              setErrorMessage(null);
            }
          } else {
            setIsOffline(false);
            if (error) {
              setErrorMessage(error);
            } else if (grpError) {
              setErrorMessage(grpError);
            } else {
              setErrorMessage(null);
            }
            setProjectsWithStats(projects);
            setGroups(userGroups);
            setDailyQuote((prev) => getAdaptiveQuote(projects, prev?.text));

            const loggedTodayMap: Record<string, boolean> = {};
            projects.forEach((p) => {
              loggedTodayMap[p.id] = p.isLoggedToday;
            });

            await setCachedData(cacheKey, {
              projects,
              groups: userGroups,
              loggedTodayMap,
            });
          }
        } catch (err: unknown) {
          if (!isSubscribed) return;
          if (isNetworkError(err) || isOfflineOrNetworkError(err)) {
            setIsOffline(true);
            if (!cached || !cached.data.projects?.length) {
              setErrorMessage(OFFLINE_ERROR_MESSAGE);
            } else {
              setErrorMessage(null);
            }
          } else {
            setErrorMessage(getFriendlyErrorMessage(err));
          }
        } finally {
          if (isSubscribed) {
            setIsLoading(false);
          }
        }
      }

      load();

      return () => {
        isSubscribed = false;
      };
    }, [user?.id])
  );

  const onRefresh = async () => {
    setIsRefreshing(true);
    const cacheKey = `dashboard_${user?.id || 'anonymous'}`;
    try {
      const [{ projects, error }, { groups: userGroups, error: grpError }] = await Promise.all([
        fetchDashboardProjects(),
        listMyGroups(),
      ]);

      const hasNetErr =
        (error && (isNetworkError(error) || isOfflineOrNetworkError(error))) ||
        (grpError && (isNetworkError(grpError) || isOfflineOrNetworkError(grpError)));

      if (hasNetErr) {
        setIsOffline(true);
      } else {
        setIsOffline(false);
        if (error) {
          setErrorMessage(error);
        } else if (grpError) {
          setErrorMessage(grpError);
        } else {
          setErrorMessage(null);
        }
        setProjectsWithStats(projects);
        setGroups(userGroups);
        setDailyQuote((prev) => getAdaptiveQuote(projects, prev?.text));

        const loggedTodayMap: Record<string, boolean> = {};
        projects.forEach((p) => {
          loggedTodayMap[p.id] = p.isLoggedToday;
        });

        await setCachedData(cacheKey, {
          projects,
          groups: userGroups,
          loggedTodayMap,
        });
      }
    } catch (err: unknown) {
      if (isNetworkError(err) || isOfflineOrNetworkError(err)) {
        setIsOffline(true);
      } else {
        setErrorMessage(getFriendlyErrorMessage(err));
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const displayName =
    profile?.display_name || user?.user_metadata?.display_name || 'Builder';
  const profileTimezone = profile?.timezone_name || 'UTC';

  const activeProjects = projectsWithStats.filter((p) => p.status === 'active');
  const completedProjects = projectsWithStats.filter((p) => p.status === 'completed');
  const otherProjects = projectsWithStats.filter(
    (p) => p.status === 'paused' || p.status === 'abandoned'
  );

  if (isLoading && projectsWithStats.length === 0 && groups.length === 0) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.headerRow}>
            <View style={styles.greetingGroup}>
              <Text style={styles.greetingText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                Welcome back,
              </Text>
              <Text style={styles.displayName} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {displayName}
              </Text>
            </View>
          </View>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeading} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              Active Challenges
            </Text>
          </View>
          <SkeletonCard count={2} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (projectsWithStats.length === 0 && groups.length === 0 && errorMessage) {
    const isOfflineErr = isOffline || isOfflineOrNetworkError(errorMessage) || isNetworkError(errorMessage);
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <OfflineBanner
            isOffline={isOfflineErr}
            hasCachedData={false}
            onRetry={onRefresh}
            isRetrying={isRefreshing}
            style={{ width: '100%', marginBottom: theme.spacing.lg }}
          />
          <Text style={styles.offlineEmoji}>{isOfflineErr ? '📡' : '⚠️'}</Text>
          <Text style={styles.offlineTitle} maxFontSizeMultiplier={1.3}>
            {isOfflineErr ? 'Connection Issue' : 'Unable to Load Challenges'}
          </Text>
          <Text style={styles.offlineText} maxFontSizeMultiplier={1.3}>
            {isOfflineErr ? OFFLINE_ERROR_MESSAGE : errorMessage}
          </Text>
          <Button
            title="Retry"
            onPress={onRefresh}
            style={styles.retryBtnLarge}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={[theme.colors.primary]}
          />
        }
      >
        {/* Top App Header */}
        <View style={styles.headerRow}>
          <View style={styles.greetingGroup}>
            <Text style={styles.greetingText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              Welcome back,
            </Text>
            <Text style={styles.displayName} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {displayName}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.accountHeaderBtn}
              onPress={() => router.push('/account')}
              accessibilityRole="button"
              accessibilityLabel="Manage Account"
            >
              <Text style={styles.accountHeaderText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                Account
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.signOutHeaderBtn}
              onPress={signOut}
              accessibilityRole="button"
              accessibilityLabel="Sign Out"
            >
              <Text style={styles.signOutHeaderText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                Sign Out
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Timezone / Status Pill */}
        <View style={styles.subHeaderRow}>
          <View style={styles.tzBadge}>
            <Text style={styles.tzBadgeText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              Timezone: {profileTimezone}
            </Text>
          </View>
        </View>

        {/* Offline Status Banner */}
        <OfflineBanner
          isOffline={isOffline}
          hasCachedData={projectsWithStats.length > 0 || groups.length > 0}
          onRetry={onRefresh}
          isRetrying={isRefreshing}
        />

        {/* Fresh Motivational Quote Card */}
        <View style={styles.quoteCard}>
          <View style={styles.quoteTopRow}>
            <Text style={styles.quoteBadge} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {dailyQuote.category === 'universal'
                ? 'DAILY INSPIRATION'
                : `${dailyQuote.category.replace('_', ' ').toUpperCase()} INSPIRATION`}
            </Text>
          </View>
          <Text style={styles.quoteText} maxFontSizeMultiplier={1.3}>
            &ldquo;{dailyQuote.text}&rdquo;
          </Text>
          <Text style={styles.quoteAuthor} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            — {dailyQuote.author}
          </Text>
        </View>

        {/* Error Banner */}
        {errorMessage && !isOffline ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText} maxFontSizeMultiplier={1.3}>
              {errorMessage}
            </Text>
            <TouchableOpacity onPress={onRefresh} style={styles.retryLink}>
              <Text style={styles.retryLinkText} maxFontSizeMultiplier={1.3}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Create Project Action Row */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeading} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            Active Challenges
          </Text>
          <TouchableOpacity
            style={styles.createProjectBtn}
            onPress={() => guardOfflineWrite(() => router.push('/projects/new'))}
            accessibilityRole="button"
            accessibilityLabel="Create New Project"
          >
            <Text style={styles.createProjectBtnText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              + New Project
            </Text>
          </TouchableOpacity>
        </View>

        {/* Active Projects List */}
        {isLoading && activeProjects.length === 0 ? (
          <SkeletonCard count={2} />
        ) : activeProjects.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              No active challenges yet
            </Text>
            <Text style={styles.emptyDesc} maxFontSizeMultiplier={1.3}>
              Pick a 15-day or 30-day challenge, log a step every day, and build consistent momentum.
            </Text>
            <Button
              title="Create Your First Project"
              variant="primary"
              onPress={() => guardOfflineWrite(() => router.push('/projects/new'))}
              style={styles.emptyActionBtn}
            />
          </View>
        ) : (
          activeProjects.map((project) => (
            <View key={project.id} style={styles.projectCard}>
              <TouchableOpacity
                onPress={() => router.push(`/projects/${project.id}`)}
                activeOpacity={0.8}
              >
                {/* Meta Row: Category, Current Streak, Best Streak */}
                <View style={styles.cardMetaRow}>
                  <View style={styles.metaLeftGroup}>
                    <View style={styles.categoryBadge}>
                      <Text style={styles.categoryText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                        {project.displayCategory.toUpperCase()}
                      </Text>
                    </View>
                    {project.currentStreak >= 2 ? (
                      <View style={styles.streakBadge}>
                        <Text style={styles.streakBadgeText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          🔥 {project.currentStreak}d streak
                        </Text>
                      </View>
                    ) : null}
                    {project.bestStreak >= 2 ? (
                      <View style={styles.bestStreakBadge}>
                        <Text style={styles.bestStreakBadgeText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          🏆 {project.bestStreak}d best
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.durationBadge} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {project.duration_days}-Day Sprint
                  </Text>
                </View>

                {/* Project Title & Description */}
                <Text style={styles.cardTitle} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                  {project.name}
                </Text>
                {project.cleanDescription ? (
                  <Text style={styles.cardDesc} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                    {project.cleanDescription}
                  </Text>
                ) : null}

                {/* "X of N days logged" + Progress Bar */}
                <View style={styles.progressRow}>
                  <Text style={styles.progressDaysText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {project.daysLogged} of {project.duration_days} days logged
                  </Text>
                  <Text style={styles.progressPctText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {project.progressPct}%
                  </Text>
                </View>

                <View style={styles.progressBarTrack}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { width: `${project.progressPct}%` },
                    ]}
                  />
                </View>

                <View style={styles.cardFooterInfo}>
                  <Text style={styles.challengeDayText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {project.dayInfo.isUpcoming
                      ? `Starts ${formatDisplayDate(project.start_date)}`
                      : project.dayInfo.isCompleted
                      ? 'Challenge window ended'
                      : `Day ${project.dayInfo.dayNumber} of ${project.duration_days}`}
                  </Text>
                </View>

                {/* Latest Next Step */}
                {project.latestNextStep ? (
                  <View style={styles.nextStepBox}>
                    <Text style={styles.nextStepLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      Latest Next Step:
                    </Text>
                    <Text style={styles.nextStepValue} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                      &ldquo;{project.latestNextStep}&rdquo;
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>

              {/* Quick Log Action or Challenge Window Status */}
              <View style={styles.cardActionsRow}>
                {project.dayInfo.isUpcoming ? (
                  <View style={styles.cardWindowNotice}>
                    <Text style={styles.cardWindowNoticeText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      Starts on {formatDisplayDate(project.start_date)}
                    </Text>
                  </View>
                ) : project.dayInfo.isCompleted ? (
                  <View style={styles.cardWindowNoticeEnded}>
                    <Text style={styles.cardWindowNoticeEndedText} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                      Challenge ended. Finish your project to see your summary.
                    </Text>
                    <Button
                      title="Finish Project"
                      variant="primary"
                      onPress={() => guardOfflineWrite(() => router.push(`/projects/${project.id}`))}
                      style={styles.cardActionBtn}
                    />
                  </View>
                ) : project.isLoggedToday ? (
                  <View style={styles.loggedTodayContainer}>
                    <Text style={styles.loggedTodayBadge} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      ✓ Logged today
                    </Text>
                    <Button
                      title="Update Today's Progress"
                      variant="outline"
                      onPress={() => guardOfflineWrite(() => router.push(`/projects/${project.id}/log`))}
                      style={styles.cardActionBtn}
                    />
                  </View>
                ) : (
                  <Button
                    title="Log Today's Progress"
                    variant="primary"
                    onPress={() => guardOfflineWrite(() => router.push(`/projects/${project.id}/log`))}
                    style={styles.cardActionBtnFull}
                  />
                )}
              </View>
            </View>
          ))
        )}

        {/* Challenge Groups Section */}
        <View style={styles.groupsSection}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeading} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              Challenge Groups
            </Text>
            <View style={styles.sectionHeaderActions}>
              <TouchableOpacity
                style={styles.groupActionBtnOutline}
                onPress={() => guardOfflineWrite(() => router.push('/groups/join'))}
                accessibilityRole="button"
                accessibilityLabel="Join Group with Code"
              >
                <Text style={styles.groupActionBtnOutlineText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  Join with Code
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.groupActionBtnFilled}
                onPress={() => guardOfflineWrite(() => router.push('/groups/create'))}
                accessibilityRole="button"
                accessibilityLabel="Create Challenge Group"
              >
                <Text style={styles.groupActionBtnFilledText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  + Create Group
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {isLoading && groups.length === 0 ? (
            <SkeletonCard count={1} />
          ) : groups.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                No challenge groups yet
              </Text>
              <Text style={styles.emptyDesc} maxFontSizeMultiplier={1.3}>
                Team up with peers for a 15-day or 30-day challenge sprint. Stay consistent together and compare milestones on the shared leaderboard.
              </Text>
              <View style={styles.groupEmptyActions}>
                <Button
                  title="+ Create Group"
                  variant="primary"
                  onPress={() => guardOfflineWrite(() => router.push('/groups/create'))}
                  style={styles.emptyActionBtn}
                />
                <Button
                  title="Join with Code"
                  variant="outline"
                  onPress={() => guardOfflineWrite(() => router.push('/groups/join'))}
                  style={styles.emptyActionBtn}
                />
              </View>
            </View>
          ) : (
            groups.map((grp) => {
              const statusStyle =
                grp.status === 'upcoming'
                  ? styles.statusBadgeUpcoming
                  : grp.status === 'active'
                  ? styles.statusBadgeActive
                  : grp.status === 'completed'
                  ? styles.statusBadgeCompleted
                  : styles.statusBadgeClosed;

              const statusTextStyle =
                grp.status === 'upcoming'
                  ? styles.statusBadgeUpcomingText
                  : grp.status === 'active'
                  ? styles.statusBadgeActiveText
                  : grp.status === 'completed'
                  ? styles.statusBadgeCompletedText
                  : styles.statusBadgeClosedText;

              return (
                <TouchableOpacity
                  key={grp.group_id}
                  style={styles.groupCard}
                  onPress={() => router.push(`/groups/${grp.group_id}`)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Challenge Group: ${grp.name}`}
                >
                  <View style={styles.cardMetaRow}>
                    <View style={styles.metaLeftGroup}>
                      <View style={statusStyle}>
                        <Text style={statusTextStyle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          {grp.status.toUpperCase()}
                        </Text>
                      </View>
                      {grp.my_role === 'owner' ? (
                        <View style={styles.ownerBadgePill}>
                          <Text style={styles.ownerBadgePillText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                            👑 Owner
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
                    <Text style={styles.durationBadge} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      {grp.duration_days}-Day Sprint
                    </Text>
                  </View>

                  <Text style={styles.cardTitle} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                    {grp.name}
                  </Text>

                  <View style={styles.groupDatesRow}>
                    <Text style={styles.groupDatesText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      📅 {formatDisplayDate(grp.start_date)} – {formatDisplayDate(grp.end_date)}
                    </Text>
                    <Text style={styles.groupMembersText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      👥 {grp.member_count} / 10 members
                    </Text>
                  </View>

                  <View style={styles.groupStatsRow}>
                    <Text style={styles.groupStatLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      Status: <Text style={styles.groupStatHighlight}>{grp.final_rank != null ? `Rank #${grp.final_rank}` : (grp.status === 'upcoming' ? 'Upcoming Sprint' : 'Active Challenge')}</Text>
                    </Text>
                    <Text style={styles.groupStatLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      Progress: <Text style={styles.groupStatHighlight}>{grp.final_days_logged != null ? `${grp.final_days_logged} / ${grp.duration_days} days` : `${grp.member_count} members`}</Text>
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </View>

        {/* Dedicated Completed Challenges Section */}
        {completedProjects.length > 0 ? (
          <View style={styles.completedSection}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionHeading} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                Completed ({completedProjects.length})
              </Text>
            </View>
            {completedProjects.map((project) => (
              <View key={project.id} style={styles.completedProjectCard}>
                <TouchableOpacity
                  onPress={() => router.push(`/projects/${project.id}/summary`)}
                  activeOpacity={0.8}
                >
                  <View style={styles.cardMetaRow}>
                    <View style={styles.metaLeftGroup}>
                      <View style={styles.completedBadgePill}>
                        <Text style={styles.completedBadgePillText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          🏆 COMPLETED
                        </Text>
                      </View>
                      <View style={styles.categoryBadge}>
                        <Text style={styles.categoryText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          {project.displayCategory.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.durationBadge} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      {project.duration_days}-Day Sprint
                    </Text>
                  </View>

                  <Text style={styles.cardTitle} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                    {project.name}
                  </Text>
                  {project.cleanDescription ? (
                    <Text style={styles.cardDesc} numberOfLines={2} maxFontSizeMultiplier={1.3}>
                      {project.cleanDescription}
                    </Text>
                  ) : null}

                  {/* All 3 Streak Metrics */}
                  <View style={styles.completedStatsRow}>
                    <View style={styles.completedStatItem}>
                      <Text style={styles.completedStatLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                        TOTAL DAYS
                      </Text>
                      <Text style={styles.completedStatValue} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                        {project.daysLogged} of {project.duration_days}
                      </Text>
                    </View>
                    {project.currentStreak >= 2 ? (
                      <View style={styles.completedStatItem}>
                        <Text style={styles.completedStatLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          CURRENT STREAK
                        </Text>
                        <Text style={styles.completedStatValue} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          🔥 {project.currentStreak}d
                        </Text>
                      </View>
                    ) : null}
                    {project.bestStreak >= 2 ? (
                      <View style={styles.completedStatItem}>
                        <Text style={styles.completedStatLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          BEST STREAK
                        </Text>
                        <Text style={styles.completedStatValue} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          🏆 {project.bestStreak}d
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </TouchableOpacity>

                <View style={styles.completedActionsRow}>
                  <Button
                    title="View Summary"
                    variant="outline"
                    onPress={() => router.push(`/projects/${project.id}/summary`)}
                    style={styles.cardActionBtnFull}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {/* Other Projects Section (Paused, Abandoned) */}
        {otherProjects.length > 0 ? (
          <View style={styles.otherProjectsSection}>
            <Text style={styles.subHeading} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              Other Projects ({otherProjects.length})
            </Text>
            {otherProjects.map((project) => (
              <TouchableOpacity
                key={project.id}
                style={styles.otherProjectCard}
                onPress={() => router.push(`/projects/${project.id}`)}
                activeOpacity={0.7}
              >
                <View style={styles.otherHeaderRow}>
                  <Text style={styles.otherProjectTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {project.name}
                  </Text>
                  <View
                    style={[
                      styles.otherStatusBadge,
                      project.status === 'paused'
                        ? styles.pausedBadge
                        : styles.abandonedBadge,
                    ]}
                  >
                    <Text style={styles.otherStatusText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      {project.status.toUpperCase()}
                    </Text>
                  </View>
                </View>

                {/* Prominent Status Callout for Paused and Abandoned */}
                {project.status === 'paused' ? (
                  <View style={styles.otherCalloutCardPaused}>
                    <Text style={styles.otherCalloutEmoji}>⏸️</Text>
                    <Text style={styles.otherCalloutText} maxFontSizeMultiplier={1.3}>
                      Project Paused — Take a breath and resume when ready
                    </Text>
                  </View>
                ) : null}

                {project.status === 'abandoned' ? (
                  <View style={styles.otherCalloutCardAbandoned}>
                    <Text style={styles.otherCalloutEmoji}>🛑</Text>
                    <Text style={styles.otherCalloutText} maxFontSizeMultiplier={1.3}>
                      Challenge Abandoned — Every attempt builds experience
                    </Text>
                  </View>
                ) : null}

                {project.cleanDescription ? (
                  <Text style={styles.otherProjectDesc} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {project.cleanDescription}
                  </Text>
                ) : null}

                <View style={styles.otherFooterRow}>
                  <View style={styles.otherMetaLeft}>
                    <View style={styles.otherCategoryBadge}>
                      <Text style={styles.otherCategoryText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                        {project.displayCategory.toUpperCase()}
                      </Text>
                    </View>
                    {project.bestStreak >= 2 ? (
                      <View style={styles.otherStreakBadge}>
                        <Text style={styles.otherStreakBadgeText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                          🔥 {project.bestStreak}d best
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.otherProgressText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {project.daysLogged} of {project.duration_days} days logged ({project.progressPct}%)
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        {/* Account & Privacy Footer */}
        <View style={styles.dashboardFooter}>
          <Text style={styles.dashboardFooterEmail} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            Signed in as {user?.email || 'Active Member'}
          </Text>
          <View style={styles.dashboardFooterLinksRow}>
            <TouchableOpacity
              onPress={() => router.push('/account')}
              accessibilityRole="button"
              accessibilityLabel="Manage Account"
            >
              <Text style={styles.dashboardFooterLink} maxFontSizeMultiplier={1.3}>
                Manage Account
              </Text>
            </TouchableOpacity>
            <Text style={styles.dashboardFooterDot}>•</Text>
            <TouchableOpacity
              onPress={() => router.push('/terms')}
              accessibilityRole="button"
              accessibilityLabel="Terms of Service"
            >
              <Text style={styles.dashboardFooterLink} maxFontSizeMultiplier={1.3}>
                Terms
              </Text>
            </TouchableOpacity>
            <Text style={styles.dashboardFooterDot}>•</Text>
            <TouchableOpacity
              onPress={() => router.push('/privacy')}
              accessibilityRole="button"
              accessibilityLabel="Privacy Policy"
            >
              <Text style={styles.dashboardFooterLink} maxFontSizeMultiplier={1.3}>
                Privacy
              </Text>
            </TouchableOpacity>
            <Text style={styles.dashboardFooterDot}>•</Text>
            <TouchableOpacity
              onPress={signOut}
              accessibilityRole="button"
              accessibilityLabel="Sign Out"
            >
              <Text style={styles.dashboardFooterLink} maxFontSizeMultiplier={1.3}>
                Sign Out
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* Floating Stride AI Preview Pill */}
      <StrideAiSidePill
        category={activeProjects[0]?.displayCategory}
        projectName={activeProjects[0]?.name}
      />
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
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: 110,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xs,
    gap: 8,
  },
  greetingGroup: {
    flex: 1,
    flexShrink: 1,
  },
  greetingText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  displayName: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  accountHeaderBtn: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.sm,
  },
  accountHeaderText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  signOutHeaderBtn: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    flexShrink: 0,
  },
  signOutHeaderText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.medium,
  },
  subHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  tzBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  tzBadgeText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  errorBanner: {
    backgroundColor: theme.colors.errorBg,
    borderColor: theme.colors.errorBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  errorBannerText: {
    color: theme.colors.errorText,
    fontSize: theme.fontSize.sm,
    flex: 1,
    flexShrink: 1,
  },
  retryLink: {
    marginLeft: theme.spacing.sm,
    padding: theme.spacing.xs,
    flexShrink: 0,
  },
  retryLinkText: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
    fontSize: theme.fontSize.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
    gap: 8,
  },
  sectionHeading: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    flex: 1,
    flexShrink: 1,
  },
  createProjectBtn: {
    backgroundColor: theme.colors.primaryLight,
    paddingVertical: theme.spacing.xs + 2,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.full,
    flexShrink: 0,
  },
  createProjectBtnText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.xl,
    alignItems: 'center',
    marginVertical: theme.spacing.md,
  },
  emptyTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  emptyDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: theme.spacing.lg,
  },
  emptyActionBtn: {
    width: '100%',
  },
  projectCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
    marginBottom: theme.spacing.xs + 2,
  },
  metaLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.xs + 2,
    flexShrink: 1,
  },
  streakBadge: {
    backgroundColor: '#fff7ed',
    borderColor: '#fed7aa',
    borderWidth: 1,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  streakBadgeText: {
    fontSize: theme.fontSize.xs,
    color: '#ea580c',
    fontWeight: theme.fontWeight.bold,
  },
  categoryBadge: {
    backgroundColor: theme.colors.primarySubtle,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  categoryText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
  },
  durationBadge: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 0,
  },
  cardTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 4,
    flexShrink: 1,
  },
  cardDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 18,
    marginBottom: theme.spacing.sm,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: theme.spacing.xs,
    marginBottom: 4,
  },
  progressDaysText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    flexShrink: 1,
  },
  progressPctText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    flexShrink: 0,
  },
  progressBarTrack: {
    height: 8,
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.full,
    overflow: 'hidden',
    marginBottom: 4,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.full,
  },
  cardFooterInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.sm,
  },
  challengeDayText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
    flexShrink: 1,
  },
  nextStepBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    marginVertical: theme.spacing.xs,
  },
  nextStepLabel: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
    marginBottom: 2,
  },
  nextStepValue: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.infoText,
    fontStyle: 'italic',
  },
  cardActionsRow: {
    marginTop: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingTop: theme.spacing.sm,
  },
  loggedTodayContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  loggedTodayBadge: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.successText,
    flexShrink: 1,
  },
  cardActionBtn: {
    height: 38,
    paddingHorizontal: theme.spacing.md,
    marginVertical: 0,
    flexShrink: 0,
  },
  cardActionBtnFull: {
    height: 42,
    marginVertical: 0,
  },
  otherProjectsSection: {
    marginTop: theme.spacing.lg,
  },
  subHeading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  otherProjectCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  otherHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
    marginBottom: 4,
  },
  otherProjectTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    flex: 1,
    flexShrink: 1,
  },
  otherStatusBadge: {
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
    flexShrink: 0,
  },
  pausedBadge: {
    backgroundColor: theme.colors.surfaceMuted,
  },
  completedBadge: {
    backgroundColor: theme.colors.primarySubtle,
  },
  abandonedBadge: {
    backgroundColor: theme.colors.errorBg,
  },
  otherStatusText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
  otherProgressText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
    flexShrink: 1,
  },
  quoteCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  quoteTopRow: {
    marginBottom: theme.spacing.xs,
  },
  quoteBadge: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    letterSpacing: 0.8,
  },
  quoteText: {
    fontSize: theme.fontSize.sm,
    fontStyle: 'italic',
    color: theme.colors.text,
    lineHeight: 20,
    marginBottom: 4,
  },
  quoteAuthor: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.textSecondary,
    textAlign: 'right',
  },
  otherCalloutCardPaused: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 6,
    marginVertical: theme.spacing.xs,
  },
  otherCalloutCardAbandoned: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.errorBg,
    borderWidth: 1,
    borderColor: theme.colors.errorBorder,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 6,
    marginVertical: theme.spacing.xs,
  },
  otherCalloutEmoji: {
    fontSize: theme.fontSize.sm,
    marginRight: 6,
  },
  otherCalloutText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
    flex: 1,
    flexShrink: 1,
  },
  otherProjectDesc: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xs,
  },
  otherFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  otherCategoryBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 1,
    borderRadius: theme.borderRadius.sm,
  },
  otherCategoryText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
  otherMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
    flexShrink: 1,
  },
  otherStreakBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 1,
    borderRadius: theme.borderRadius.sm,
  },
  otherStreakBadgeText: {
    fontSize: 10,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.bold,
  },
  bestStreakBadge: {
    backgroundColor: '#fef3c7',
    borderColor: '#fde68a',
    borderWidth: 1,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  bestStreakBadgeText: {
    fontSize: theme.fontSize.xs,
    color: '#d97706',
    fontWeight: theme.fontWeight.bold,
  },
  cardWindowNotice: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
  },
  cardWindowNoticeText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.semiBold,
  },
  cardWindowNoticeEnded: {
    backgroundColor: theme.colors.primarySubtle,
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    gap: theme.spacing.xs,
  },
  cardWindowNoticeEndedText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.primaryHover,
    fontWeight: theme.fontWeight.semiBold,
    marginBottom: 4,
  },
  completedSection: {
    marginTop: theme.spacing.xl,
  },
  completedProjectCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  completedBadgePill: {
    backgroundColor: theme.colors.primarySubtle,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  completedBadgePillText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  completedStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    marginVertical: theme.spacing.sm,
    gap: 4,
  },
  completedStatItem: {
    alignItems: 'center',
    flex: 1,
    flexShrink: 1,
  },
  completedStatLabel: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
    marginBottom: 2,
  },
  completedStatValue: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  completedActionsRow: {
    marginTop: theme.spacing.xs,
  },
  offlineEmoji: {
    fontSize: 36,
    marginBottom: theme.spacing.sm,
  },
  offlineTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  offlineText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.lg,
    lineHeight: 20,
  },
  retryBtnLarge: {
    minWidth: 160,
  },
  dashboardFooter: {
    marginTop: theme.spacing.xl,
    paddingTop: theme.spacing.lg,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  dashboardFooterEmail: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
  },
  dashboardFooterLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  dashboardFooterLink: {
    fontSize: theme.fontSize.xs + 1,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.medium,
  },
  dashboardFooterDot: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
  },
  groupsSection: {
    marginTop: theme.spacing.xl,
  },
  sectionHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  groupActionBtnOutline: {
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: theme.spacing.xs + 2,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.surface,
  },
  groupActionBtnOutlineText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semiBold,
  },
  groupActionBtnFilled: {
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: theme.spacing.xs + 2,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.primary,
  },
  groupActionBtnFilledText: {
    color: theme.colors.textLight,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semiBold,
  },
  groupCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    marginBottom: theme.spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  statusBadgeUpcoming: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  statusBadgeUpcomingText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primaryHover,
  },
  statusBadgeActive: {
    backgroundColor: theme.colors.successBg,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  statusBadgeActiveText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.successText,
  },
  statusBadgeCompleted: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  statusBadgeCompletedText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.secondary,
  },
  statusBadgeClosed: {
    backgroundColor: theme.colors.errorBg,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  statusBadgeClosedText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.errorText,
  },
  ownerBadgePill: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  ownerBadgePillText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: '#92400e',
  },
  memberBadgePill: {
    backgroundColor: theme.colors.surfaceSecondary,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  memberBadgePillText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.textSecondary,
  },
  groupDatesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: theme.spacing.xs,
    flexWrap: 'wrap',
    gap: 4,
  },
  groupDatesText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
  },
  groupMembersText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  groupStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    marginTop: theme.spacing.xs,
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  groupStatLabel: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  groupStatHighlight: {
    color: theme.colors.text,
    fontWeight: theme.fontWeight.bold,
  },
  groupEmptyActions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.md,
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
});
