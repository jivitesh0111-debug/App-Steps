/**
 * app/projects/[id]/index.tsx
 * Project Detail Screen for App Steps:
 * - Adheres to App Steps Design Rules (Sections 1, 4, 11, 12, 14, 15):
 *   - 24dp horizontal padding, matching colors.bg header with >= 48x48dp back arrow (no white flash).
 *   - Project title, Code Blue category pill, Acid Lime "Active" status badge, Coral days-remaining pill.
 *   - Prominent sprint progress section (XX% bold + X of Y days logged + smooth Acid Lime progress bar).
 *   - Primary Acid Lime "Log Today's Progress" / "Update Today's Progress" AppButton (timezone & offline guarded).
 *   - Structured metadata card (Start date, Target end date, Sprint length, Timezone).
 *   - Project milestones and challenge calendar grid.
 *   - Clean Daily Logs History list in clean AppCard rows.
 *   - Secondary "Finish Project" and "Pause Project" actions at bottom.
 *   - Zero emojis anywhere. PRD data fidelity only.
 */

import React, { useEffect, useState, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  ActivityIndicator,
  Pressable,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import {
  getProjectById,
  pauseProject,
  resumeProject,
  getProjectLogs,
  parseProjectDescription,
  completeProject,
} from '../../../src/features/projects';
import { listMilestones } from '../../../src/features/milestones';
import {
  getProjectTodayDate,
  calculateProjectEndDate,
  getChallengeDayInfo,
  calculateDaysLogged,
  calculateProgressPercentage,
  formatDisplayDate,
  calculateStreaks,
} from '../../../src/lib/date-utils';
import {
  getFriendlyErrorMessage,
  isOfflineOrNetworkError,
  OFFLINE_ERROR_MESSAGE,
} from '../../../src/lib/rpc-errors';
import { AppButton, AppCard, AppBadge, ThemedRefreshControl, ConfirmModal } from '../../../src/components/ui';
import {
  ProjectOutcomeBanner,
  ChallengeCalendarGrid,
  ProjectMilestonesSection,
} from '../../../src/components';
import { getSuggestionsForCategory } from '../../../src/lib/project-suggestions';
import { useTheme } from '../../../src/context/ThemeContext';
import { Project, DailyLog, Milestone } from '../../../src/types';

export default function ProjectDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, typography, isDark, reduceMotion } = useTheme();

  const [project, setProject] = useState<Project | null>(null);
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [completeLoading, setCompleteLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [suggestionIndex, setSuggestionIndex] = useState(0);

  // Smooth animated progress bar (500ms)
  const [progressAnim] = useState(() => new Animated.Value(0));
  const [isFinishModalVisible, setIsFinishModalVisible] = useState(false);
  const [isPauseModalVisible, setIsPauseModalVisible] = useState(false);

  const refreshMilestones = useCallback(async () => {
    if (!id) return;
    const res = await listMilestones(id);
    if (!res.error) {
      setMilestones(res.milestones);
    }
  }, [id]);

  const fetchData = async () => {
    if (!id) return;

    try {
      const [projRes, logsRes, milesRes] = await Promise.all([
        getProjectById(id),
        getProjectLogs(id),
        listMilestones(id),
      ]);

      setErrorMessage(null);
      if (projRes.error || !projRes.project) {
        setErrorMessage(getFriendlyErrorMessage(projRes.error || 'Project not found.'));
      } else {
        setProject(projRes.project);
      }

      if (logsRes.error) {
        if (!projRes.error) {
          setErrorMessage(getFriendlyErrorMessage(logsRes.error));
        }
      } else {
        setLogs(logsRes.logs);
      }

      if (milesRes.milestones) {
        setMilestones(milesRes.milestones);
      }
    } catch (err) {
      setErrorMessage(getFriendlyErrorMessage(err));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    let ignore = false;

    async function load() {
      if (!id) return;
      try {
        const [projRes, logsRes, milesRes] = await Promise.all([
          getProjectById(id),
          getProjectLogs(id),
          listMilestones(id),
        ]);
        if (ignore) return;

        setErrorMessage(null);
        if (projRes.error || !projRes.project) {
          setErrorMessage(getFriendlyErrorMessage(projRes.error || 'Project not found.'));
        } else {
          setProject(projRes.project);
        }

        if (logsRes.error) {
          if (!projRes.error) {
            setErrorMessage(getFriendlyErrorMessage(logsRes.error));
          }
        } else {
          setLogs(logsRes.logs);
        }

        if (milesRes.milestones) {
          setMilestones(milesRes.milestones);
        }
      } catch (err) {
        if (!ignore) {
          setErrorMessage(getFriendlyErrorMessage(err));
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
  }, [id]);

  const onRefresh = async () => {
    setIsRefreshing(true);
    await fetchData();
  };

  const handleTogglePause = async () => {
    if (!project) return;
    setActionLoading(true);
    setErrorMessage(null);

    const isPausing = project.status === 'active';
    const res = isPausing ? await pauseProject(project.id) : await resumeProject(project.id);

    if (res.error || !res.project) {
      setErrorMessage(getFriendlyErrorMessage(res.error));
    } else {
      setProject(res.project);
    }
    setActionLoading(false);
  };

  const handleFinishProject = () => {
    if (!project) return;
    if (project.status === 'completed' || project.status === 'abandoned') return;

    setIsFinishModalVisible(true);
  };

  const handleConfirmFinishProject = async () => {
    if (!project) return;
    setCompleteLoading(true);
    setErrorMessage(null);
    const { summary, error } = await completeProject(project.id);
    if (error || !summary) {
      setErrorMessage(getFriendlyErrorMessage(error));
      setCompleteLoading(false);
      setIsFinishModalVisible(false);
    } else {
      setCompleteLoading(false);
      setIsFinishModalVisible(false);
      router.push({ pathname: '/projects/[id]/summary', params: { id: project.id, celebrate: '1' } });
    }
  };

  const todayDate = project ? getProjectTodayDate(project.timezone_name) : '';
  const endDate = project ? calculateProjectEndDate(project.start_date, project.duration_days) : '';
  const dayInfo = project
    ? getChallengeDayInfo(project.start_date, todayDate, project.duration_days)
    : { dayNumber: 0, isUpcoming: false, isActive: false, isCompleted: false };
  const daysLogged = project ? calculateDaysLogged(logs, project.start_date, project.duration_days) : 0;
  const progressPct = project ? calculateProgressPercentage(daysLogged, project.duration_days) : 0;
  const todayLog = logs.find((l) => l.work_date === todayDate);
  const parsedDesc = project ? parseProjectDescription(project.category, project.description) : { displayCategory: '', cleanDescription: '', customCategory: null };
  const suggestions = project ? getSuggestionsForCategory(project.category, parsedDesc.customCategory) : [];
  const currentSuggestion = suggestions.length > 0 ? suggestions[suggestionIndex % suggestions.length] : null;

  const streakInfo = project
    ? calculateStreaks(logs, project.start_date, project.duration_days, todayDate)
    : { currentStreak: 0, bestStreak: 0 };

  const daysRemaining = dayInfo.isCompleted
    ? 0
    : dayInfo.isUpcoming
    ? project?.duration_days || 0
    : Math.max(0, (project?.duration_days || 0) - dayInfo.dayNumber);

  useEffect(() => {
    if (reduceMotion) {
      progressAnim.setValue(progressPct);
    } else {
      Animated.timing(progressAnim, {
        toValue: progressPct,
        duration: 500,
        useNativeDriver: false,
      }).start();
    }
  }, [progressPct, reduceMotion, progressAnim]);

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  const completedMilestonesCount = milestones.filter((m) => !!m.completed_at).length;

  const outcomeSummary =
    project && project.status === 'completed'
      ? {
          days_logged: daysLogged,
          duration_days: project.duration_days,
          milestones_completed: completedMilestonesCount,
          total_milestones: milestones.length,
          completed_at: project.completed_at || undefined,
        }
      : null;

  const handleNextTip = () => {
    if (suggestions.length === 0) return;
    setSuggestionIndex((prev) => (prev + 1) % suggestions.length);
  };

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.blue} />
        </View>
      </SafeAreaView>
    );
  }

  if (!project) {
    const isOffline = isOfflineOrNetworkError(errorMessage);
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          {isOffline ? (
            <Feather name="wifi-off" size={48} color={colors.textSecondary} style={{ marginBottom: 16 }} />
          ) : null}
          <Text style={[styles.errorText, { color: colors.textPrimary }]}>
            {isOffline ? OFFLINE_ERROR_MESSAGE : errorMessage || 'Project could not be found.'}
          </Text>
          <AppButton
            title="Retry"
            variant="primary"
            onPress={fetchData}
            style={styles.retryButton}
          />
          <Pressable
            onPress={() => router.replace('/')}
            style={styles.backLink}
            accessibilityRole="button"
            accessibilityLabel="Back to Dashboard"
          >
            <Text style={[styles.backLinkText, { color: isDark ? colors.blue : '#1D4ED8' }]}>
              ← Back to Dashboard
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header Bar with >= 48x48dp back arrow */}
      <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.headerBackBtn}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={24} color={colors.textPrimary} />
        </Pressable>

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
          Project Details
        </Text>

        {project.status !== 'completed' && project.status !== 'abandoned' ? (
          <Pressable
            onPress={() => router.push(`/projects/${project.id}/edit`)}
            style={styles.headerEditBtn}
            accessibilityRole="button"
            accessibilityLabel="Edit Project"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather name="edit-2" size={20} color={colors.textSecondary} />
          </Pressable>
        ) : (
          <View style={styles.headerSpacer} />
        )}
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
        {/* Error Banner */}
        {errorMessage ? (
          <View style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}>
            <Feather name="alert-circle" size={16} color={colors.coral} />
            <Text style={[typography.bodyS, { color: colors.coral, flex: 1 }]}>
              {errorMessage}
            </Text>
          </View>
        ) : null}

        {/* Celebration vs. Empathetic Outcome Banner */}
        <ProjectOutcomeBanner
          status={project.status}
          category={project.category}
          displayCategory={parsedDesc.displayCategory}
          isExpired={dayInfo.isCompleted && project.status !== 'completed'}
          onNewChallengePress={() => router.push('/projects/new')}
          summary={outcomeSummary}
        />

        {/* 1. Hero Header directly on colors.bg */}
        <View style={styles.heroSection}>
          {/* Wrapping pills row (guaranteed never to clip) */}
          <View style={styles.topBadgesRow}>
            {/* Understated Neutral Category Pill */}
            <View
              style={[
                styles.categoryPill,
                {
                  backgroundColor: colors.surfaceTint,
                  borderWidth: 1,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.categoryPillText, { color: colors.textSecondary }]}>
                {parsedDesc.displayCategory.toUpperCase()} · {project.duration_days}-DAY
              </Text>
            </View>

            {/* Acid Lime Active Badge */}
            <AppBadge
              label={project.status.toUpperCase()}
              variant={project.status === 'active' ? 'lime' : 'neutral'}
              size="sm"
              style={
                project.status === 'active'
                  ? { backgroundColor: colors.lime }
                  : undefined
              }
              textStyle={
                project.status === 'active'
                  ? { color: colors.limeText, fontWeight: '700' }
                  : undefined
              }
            />

            {/* Coral Days Remaining Pill */}
            <View style={[styles.coralUrgencyPill, { backgroundColor: colors.coralSoft }]}>
              <Feather name="clock" size={11} color={isDark ? colors.coral : '#C2410C'} />
              <Text style={[styles.coralUrgencyText, { color: isDark ? colors.coral : '#C2410C' }]}>
                {dayInfo.isCompleted ? 'Ended' : `${daysRemaining}d left`}
              </Text>
            </View>

            {streakInfo.currentStreak >= 2 ? (
              <View style={[styles.streakBadge, { backgroundColor: colors.lilacSoft }]}>
                <Feather name="zap" size={12} color={isDark ? colors.lilac : '#5B21B6'} />
                <Text style={[styles.streakText, { color: isDark ? colors.lilac : '#5B21B6' }]}>
                  {streakInfo.currentStreak}d streak
                </Text>
              </View>
            ) : null}
          </View>

          {/* Bold H1 Project Title */}
          <Text
            style={[
              styles.projectTitle,
              {
                color: colors.textPrimary,
                fontFamily: typography.fontFamilies.bold,
              },
            ]}
            maxFontSizeMultiplier={1.2}
          >
            {project.name}
          </Text>

          {parsedDesc.cleanDescription ? (
            <Text
              style={[
                styles.projectDesc,
                { color: colors.textSecondary },
              ]}
            >
              {parsedDesc.cleanDescription}
            </Text>
          ) : null}

          {/* Inline Sprint Progress block */}
          <View style={styles.inlineProgressBlock}>
            <View style={styles.progressHeaderRow}>
              <Text
                style={[
                  styles.inlineProgressTitle,
                  {
                    color: colors.textPrimary,
                    fontFamily: typography.fontFamilies.bold,
                  },
                ]}
              >
                Sprint Progress
              </Text>
              <Text
                style={[
                  styles.progressScore,
                  {
                    color: colors.textPrimary,
                    fontFamily: typography.fontFamilies.bold,
                  },
                ]}
              >
                {progressPct}%
              </Text>
            </View>

            {/* 8dp Progress Bar Track */}
            <View style={[styles.progressBarTrack, { backgroundColor: isDark ? '#262626' : '#E5E5DE' }]}>
              <Animated.View
                style={[
                  styles.progressBarFill,
                  {
                    width: progressWidth,
                    backgroundColor: colors.lime,
                  },
                ]}
              />
            </View>

            <View style={styles.progressFooterRow}>
              <Text style={[styles.progressSubtext, { color: colors.textSecondary }]}>
                {daysLogged} of {project.duration_days} days logged
              </Text>
              <Text style={[styles.progressSubtext, { color: colors.textSecondary }]}>
                {dayInfo.isUpcoming
                  ? `Starts in ${Math.abs(dayInfo.dayNumber)} days`
                  : dayInfo.isCompleted
                  ? 'Challenge window ended'
                  : `Day ${dayInfo.dayNumber} of ${project.duration_days}`}
              </Text>
            </View>
          </View>
        </View>

        {/* 3. Daily Log Action Card */}
        <AppCard style={styles.logActionCard}>
          <Text
            style={[
              styles.sectionTitle,
              {
                color: colors.textPrimary,
                fontFamily: typography.fontFamilies.bold,
              },
            ]}
          >
            Today&apos;s Progress ({todayDate})
          </Text>

          {project.status === 'completed' ? (
            <View style={styles.completedNoticeBox}>
              <Text style={[styles.noticeText, { color: colors.textSecondary }]}>
                Challenge completed. Your final sprint progress and achievements are recorded.
              </Text>
              <AppButton
                title="View Completion Summary"
                variant="primary"
                onPress={() => router.push(`/projects/${project.id}/summary`)}
                style={styles.actionBtn}
              />
            </View>
          ) : todayDate < project.start_date ? (
            <View style={[styles.noticeBox, { backgroundColor: colors.surfaceTint }]}>
              <Text style={[styles.noticeText, { color: colors.textSecondary }]}>
                Starts on {formatDisplayDate(project.start_date)}. Daily logging opens on the start date.
              </Text>
            </View>
          ) : todayDate > endDate && project.status === 'active' ? (
            <View style={styles.completedNoticeBox}>
              <Text style={[styles.noticeText, { color: colors.textSecondary }]}>
                Challenge ended. Finish your project to generate your final sprint summary.
              </Text>
              <AppButton
                title="Finish Project"
                variant="primary"
                onPress={handleFinishProject}
                isLoading={completeLoading}
                style={styles.actionBtn}
              />
            </View>
          ) : todayLog ? (
            <View style={styles.todayLoggedBox}>
              <View style={styles.todayLoggedHeader}>
                <Feather name="check-circle" size={16} color={isDark ? colors.lime : '#2D6B10'} />
                <Text
                  style={[
                    styles.todayLoggedTitle,
                    {
                      color: isDark ? colors.lime : '#2D6B10',
                      fontFamily: typography.fontFamilies.semiBold,
                    },
                  ]}
                >
                  Logged for today
                </Text>
              </View>
              <Text
                style={[
                  styles.todayLoggedSummary,
                  { color: colors.textPrimary },
                ]}
                numberOfLines={2}
              >
                &ldquo;{todayLog.what_completed}&rdquo;
              </Text>
              <AppButton
                title="Update Today's Progress"
                variant="secondary"
                leftIcon={<Feather name="check" size={16} color={colors.textPrimary} style={{ marginRight: 6 }} />}
                onPress={() => router.push(`/projects/${project.id}/log`)}
                style={styles.actionBtn}
              />
            </View>
          ) : project.status === 'abandoned' ? (
            <View style={styles.unloggedBox}>
              <Text style={[styles.noticeText, { color: colors.textSecondary }]}>
                This project was permanently archived and is preserved in read-only mode.
              </Text>
              <AppButton
                title="View Archived Summary"
                variant="secondary"
                leftIcon={<Feather name="archive" size={16} color={colors.textPrimary} style={{ marginRight: 6 }} />}
                onPress={() => router.push(`/projects/${project.id}/abandoned`)}
                style={styles.actionBtn}
              />
            </View>
          ) : project.status === 'paused' ? (
            <View style={[styles.noticeBox, { backgroundColor: colors.surfaceTint }]}>
              <Text style={[styles.noticeText, { color: colors.textSecondary }]}>
                Project is paused. Resume the project below to record your daily log.
              </Text>
            </View>
          ) : (
            <View style={styles.unloggedBox}>
              <Text style={[styles.noticeText, { color: colors.textSecondary }]}>
                You haven&apos;t logged your progress for today yet. Record a small step to keep momentum.
              </Text>
              <AppButton
                title="Log Today's Progress"
                variant="primary"
                onPress={() => router.push(`/projects/${project.id}/log`)}
                style={styles.actionBtn}
              />
            </View>
          )}
        </AppCard>

        {/* 4. Structured Metadata Card */}
        <AppCard variant="tinted" style={styles.metadataCard}>
          <Text
            style={[
              styles.sectionTitle,
              {
                color: colors.textPrimary,
                fontFamily: typography.fontFamilies.bold,
              },
            ]}
          >
            Sprint Schedule
          </Text>

          <View style={styles.metaGrid}>
            <View style={styles.metaCol}>
              <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Start Date</Text>
              <Text style={[styles.metaValue, { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold }]}>
                {formatDisplayDate(project.start_date)}
              </Text>
            </View>
            <View style={styles.metaCol}>
              <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Target End Date</Text>
              <Text style={[styles.metaValue, { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold }]}>
                {formatDisplayDate(endDate)}
              </Text>
            </View>
            <View style={styles.metaCol}>
              <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Sprint Length</Text>
              <Text style={[styles.metaValue, { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold }]}>
                {project.duration_days} Days
              </Text>
            </View>
            <View style={styles.metaCol}>
              <Text style={[styles.metaLabel, { color: colors.textSecondary }]}>Timezone</Text>
              <Text style={[styles.metaValue, { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold }]}>
                {project.timezone_name}
              </Text>
            </View>
          </View>
        </AppCard>

        {/* 5. Challenge Calendar Grid */}
        <ChallengeCalendarGrid
          logs={logs}
          startDate={project.start_date}
          durationDays={project.duration_days}
          todayDate={todayDate}
        />

        {/* 6. Project Milestones Section */}
        <ProjectMilestonesSection
          projectId={project.id}
          projectStatus={project.status}
          milestones={milestones}
          startDate={project.start_date}
          endDate={endDate}
          timezone={project.timezone_name}
          onMilestonesChange={refreshMilestones}
        />

        {/* 7. Common Roadblocks & Solutions Card */}
        {currentSuggestion ? (
          <AppCard variant="tinted" style={styles.roadblockCard}>
            <View style={styles.roadblockHeaderRow}>
              <View style={styles.roadblockTitleWrap}>
                <Feather name="alert-circle" size={16} color={colors.coral} />
                <Text
                  style={[
                    styles.roadblockTitle,
                    {
                      color: colors.textPrimary,
                      fontFamily: typography.fontFamilies.bold,
                    },
                  ]}
                >
                  Common Roadblock & Solution
                </Text>
              </View>
              <View style={[styles.roadblockBadge, { backgroundColor: colors.coralSoft }]}>
                <Text style={[styles.roadblockBadgeText, { color: colors.coral }]}>
                  {suggestionIndex + 1} of {suggestions.length}
                </Text>
              </View>
            </View>

            <View style={styles.roadblockContentBox}>
              <Text style={[styles.roadblockSectionLabel, { color: colors.textSecondary }]}>
                ROADBLOCK
              </Text>
              <Text style={[styles.roadblockProblemText, { color: colors.textPrimary }]}>
                {currentSuggestion.problem}
              </Text>

              <Text style={[styles.roadblockSectionLabel, { color: colors.textSecondary, marginTop: 8 }]}>
                ACTIONABLE SOLUTION
              </Text>
              <Text style={[styles.roadblockSolutionText, { color: colors.textPrimary }]}>
                {currentSuggestion.solution}
              </Text>

              {currentSuggestion.actionableStep ? (
                <View style={[styles.actionStepBox, { backgroundColor: colors.surface }]}>
                  <Text style={[styles.actionStepLabel, { color: colors.coral }]}>
                    10-Minute Next Step:
                  </Text>
                  <Text style={[styles.actionStepText, { color: colors.textPrimary }]}>
                    {currentSuggestion.actionableStep}
                  </Text>
                </View>
              ) : null}
            </View>

            <Pressable
              onPress={handleNextTip}
              style={styles.nextTipBtn}
              accessibilityRole="button"
              accessibilityLabel="Next Roadblock Tip"
            >
              <Text style={[styles.nextTipText, { color: isDark ? colors.blue : '#1D4ED8' }]}>
                Next Tip →
              </Text>
            </Pressable>
          </AppCard>
        ) : null}

        {/* 8. Daily Log History List in Clean AppCard Rows */}
        <View style={styles.logHistorySection}>
          <Text
            style={[
              styles.sectionTitle,
              {
                color: colors.textPrimary,
                fontFamily: typography.fontFamilies.bold,
              },
            ]}
          >
            Daily Log History ({logs.length})
          </Text>

          {logs.length === 0 ? (
            <AppCard variant="tinted" style={styles.emptyLogsCard}>
              <Text style={[styles.emptyLogsText, { color: colors.textSecondary }]}>
                No daily logs recorded yet.
              </Text>
            </AppCard>
          ) : (
            logs.map((log) => (
              <AppCard key={log.id} variant="tinted" style={styles.logCard}>
                <View style={styles.logCardHeader}>
                  <Text
                    style={[
                      styles.logDateText,
                      {
                        color: colors.textPrimary,
                        fontFamily: typography.fontFamilies.semiBold,
                      },
                    ]}
                  >
                    {formatDisplayDate(log.work_date)}
                  </Text>
                  {log.minutes_spent ? (
                    <View style={[styles.minutesPill, { backgroundColor: colors.surface }]}>
                      <Text style={[styles.minutesText, { color: colors.textSecondary }]}>
                        {log.minutes_spent} min
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={[styles.logCompletedText, { color: colors.textPrimary }]}>
                  {log.what_completed}
                </Text>

                {log.blockers ? (
                  <View style={[styles.logSubRow, { backgroundColor: colors.surface }]}>
                    <Feather name="alert-circle" size={13} color={colors.coral} />
                    <Text style={[styles.logSubText, { color: colors.textSecondary }]}>
                      <Text style={{ fontWeight: '600', color: colors.coral }}>Blocker: </Text>
                      {log.blockers}
                    </Text>
                  </View>
                ) : null}

                {log.next_step ? (
                  <View style={[styles.logSubRow, { backgroundColor: colors.surface }]}>
                    <Feather name="arrow-right" size={13} color={isDark ? colors.blue : '#1D4ED8'} />
                    <Text style={[styles.logSubText, { color: colors.textSecondary }]}>
                      <Text style={{ fontWeight: '600', color: isDark ? colors.blue : '#1D4ED8' }}>Next: </Text>
                      {log.next_step}
                    </Text>
                  </View>
                ) : null}
              </AppCard>
            ))
          )}
        </View>

        {/* 9. Lifecycle Actions & Secondary Finish Project Button */}
        {project.status !== 'abandoned' && project.status !== 'completed' ? (
          <View style={styles.lifecycleSection}>
            <AppButton
              title={project.status === 'active' ? 'Pause Project' : 'Resume Project'}
              variant="secondary"
              isLoading={actionLoading}
              onPress={() => {
                if (project.status === 'active') {
                  setIsPauseModalVisible(true);
                } else {
                  handleTogglePause();
                }
              }}
              style={styles.lifecycleBtn}
            />

            <AppButton
              title="Finish Project"
              variant="secondary"
              isLoading={completeLoading}
              onPress={handleFinishProject}
              style={styles.lifecycleBtn}
            />
          </View>
        ) : null}
      </ScrollView>

      {/* Finish Project Themed Confirmation Modal */}
      <ConfirmModal
        visible={isFinishModalVisible}
        title="Finish Project"
        description="Are you sure you want to finish this project? Once completed, this challenge becomes read-only and your completion summary will be generated."
        confirmText="Finish Project"
        confirmVariant="primary"
        isLoading={completeLoading}
        onCancel={() => setIsFinishModalVisible(false)}
        onConfirm={handleConfirmFinishProject}
      />

      {/* Pause Project Themed Confirmation Modal */}
      <ConfirmModal
        visible={isPauseModalVisible}
        title="Pause Project"
        description="Pausing stops active log prompts, but your sprint window dates remain fixed. You can resume at any time."
        confirmText="Pause Project"
        confirmVariant="primary"
        isLoading={actionLoading}
        onCancel={() => setIsPauseModalVisible(false)}
        onConfirm={async () => {
          setIsPauseModalVisible(false);
          await handleTogglePause();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    height: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBackBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -12,
  },
  headerTitle: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  headerEditBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -12,
  },
  headerSpacer: {
    width: 48,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 40,
    gap: 18,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  heroSection: {
    gap: 12,
  },
  topBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  categoryPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  categoryPillText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  coralUrgencyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  coralUrgencyText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  projectTitle: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.5,
  },
  projectDesc: {
    fontSize: 14,
    lineHeight: 20,
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  streakText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  inlineProgressBlock: {
    gap: 8,
    marginTop: 4,
  },
  inlineProgressTitle: {
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  progressHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  progressScore: {
    fontSize: 18,
    lineHeight: 22,
  },
  progressBarTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressSubtext: {
    fontSize: 12,
    lineHeight: 16,
  },
  logActionCard: {
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  noticeBox: {
    padding: 14,
    borderRadius: 14,
  },
  noticeText: {
    fontSize: 13,
    lineHeight: 18,
  },
  completedNoticeBox: {
    gap: 12,
  },
  todayLoggedBox: {
    gap: 10,
  },
  todayLoggedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  todayLoggedTitle: {
    fontSize: 14,
    lineHeight: 18,
  },
  todayLoggedSummary: {
    fontSize: 14,
    lineHeight: 20,
    fontStyle: 'italic',
  },
  unloggedBox: {
    gap: 12,
  },
  actionBtn: {
    width: '100%',
    height: 48,
    borderRadius: 14,
  },
  metadataCard: {
    borderRadius: 20,
    padding: 18,
    gap: 14,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  metaCol: {
    width: '45%',
    gap: 2,
  },
  metaLabel: {
    fontSize: 11,
    lineHeight: 14,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  metaValue: {
    fontSize: 13,
    lineHeight: 18,
  },
  roadblockCard: {
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  roadblockHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  roadblockTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  roadblockTitle: {
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  roadblockBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  roadblockBadgeText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
  },
  roadblockContentBox: {
    gap: 4,
  },
  roadblockSectionLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  roadblockProblemText: {
    fontSize: 13,
    lineHeight: 18,
  },
  roadblockSolutionText: {
    fontSize: 13,
    lineHeight: 18,
  },
  actionStepBox: {
    padding: 12,
    borderRadius: 12,
    marginTop: 8,
    gap: 2,
  },
  actionStepLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  actionStepText: {
    fontSize: 13,
    lineHeight: 18,
  },
  nextTipBtn: {
    alignSelf: 'flex-end',
    paddingVertical: 4,
  },
  nextTipText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  logHistorySection: {
    gap: 12,
  },
  emptyLogsCard: {
    borderRadius: 18,
    padding: 18,
    alignItems: 'center',
  },
  emptyLogsText: {
    fontSize: 13,
    lineHeight: 18,
  },
  logCard: {
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  logCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logDateText: {
    fontSize: 14,
    lineHeight: 18,
  },
  minutesPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  minutesText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
  logCompletedText: {
    fontSize: 14,
    lineHeight: 20,
  },
  logSubRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    padding: 8,
    borderRadius: 8,
  },
  logSubText: {
    fontSize: 12,
    lineHeight: 16,
    flex: 1,
  },
  lifecycleSection: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 4,
  },
  lifecycleBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
  },
  errorText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    minWidth: 160,
    marginBottom: 12,
  },
  backLink: {
    padding: 8,
  },
  backLinkText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
