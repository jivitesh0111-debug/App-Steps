/**
 * app/projects/[id]/log.tsx
 * Daily Log Screen for App Steps — Layout C (Writing & Editing State):
 * - Adheres to App Steps Design Rules (Sections 3, 4, 5, 7, 8, 9, 11, 12, 15):
 *   - colors.bg header with >= 48x48dp back arrow button and "Day X of Y" pill badge (no white flash).
 *   - Editorial H1 prompt: "What did you build today?" + subtitle.
 *   - Primary writing surface (AppCard, borderRadius: 20) with Code Blue focus border and multi-line TextInput.
 *   - Optional Details (Layout C):
 *     - Time Spent quick pills (< 15m, 15–30m, 30–60m, > 1h) with Lilac (#C5A5FF) active state.
 *     - Optional Blocker AppInput with subtle Coral cue.
 *     - Optional Next Step AppInput with subtle Code Blue cue.
 *     - Category unblocking suggestion card.
 *   - Anchored bottom 52dp Acid Lime primary CTA ("Save log" / "Update log").
 *   - Clean "Log saved!" confirmation state overlay (Section 3.3 & 8.7):
 *     - 64x64dp Acid Lime circle with spring-animated Feather checkmark.
 *     - Updated Sprint Progress card with +X% Coral momentum pill badge and smooth progress bar.
 *     - "Back to project" and "Done" actions.
 *   - ZERO emojis anywhere. 100% PRD data fidelity only.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Pressable,
  TextInput,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import {
  getProjectById,
  saveDailyLog,
  getTodayLog,
  getProjectLogs,
  parseProjectDescription,
} from '../../../src/features/projects';
import { getSuggestionsForCategory } from '../../../src/lib/project-suggestions';
import {
  getProjectTodayDate,
  formatDisplayDate,
  calculateProjectEndDate,
  getChallengeDayInfo,
  calculateDaysLogged,
  calculateProgressPercentage,
} from '../../../src/lib/date-utils';
import {
  getFriendlyErrorMessage,
  isOfflineOrNetworkError,
  OFFLINE_ERROR_MESSAGE,
} from '../../../src/lib/rpc-errors';
import { AppButton, AppInput, AppCard } from '../../../src/components/ui';
import { useTheme } from '../../../src/context/ThemeContext';
import { useErrorScroll } from '../../../src/hooks/useErrorScroll';
import { gentleSuccess } from '../../../src/lib/haptics';
import { SPRING_BOUNCY_SOFT } from '../../../src/lib/motion';
import { syncDailyReminderSchedule } from '../../../src/lib/notifications';
import { Project, DailyLog } from '../../../src/types';

interface TimePillOption {
  label: string;
  minutes: number;
}

const TIME_PILLS: TimePillOption[] = [
  { label: '< 15m', minutes: 15 },
  { label: '15–30m', minutes: 30 },
  { label: '30–60m', minutes: 60 },
  { label: '> 1h', minutes: 90 },
];

export default function DailyLogScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    colors,
    typography,
    isDark,
    reduceMotion,
    effectiveReduceMotion,
    hapticsEnabled,
    dailyRemindersEnabled,
    reminderHour,
  } = useTheme();
  const isReduced = effectiveReduceMotion || reduceMotion;

  const [project, setProject] = useState<Project | null>(null);
  const [existingLog, setExistingLog] = useState<DailyLog | null>(null);
  const [historyLogs, setHistoryLogs] = useState<DailyLog[]>([]);

  // Form State
  const [whatCompleted, setWhatCompleted] = useState('');
  const [blockers, setBlockers] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [selectedPillMinutes, setSelectedPillMinutes] = useState<number | null>(null);
  const [customMinutes, setCustomMinutes] = useState('');
  const [isNoteFocused, setIsNoteFocused] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);

  // Status & Confirmation State
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { scrollViewRef, registerErrorY, scrollToError } = useErrorScroll(errorMessage);
  const [showSavedConfirmation, setShowSavedConfirmation] = useState(false);
  const [confirmationData, setConfirmationData] = useState<{
    oldProgressPct: number;
    newProgressPct: number;
    gainPct: number;
    daysLogged: number;
    durationDays: number;
  } | null>(null);

  // Animations
  const [checkScaleAnim] = useState(() => new Animated.Value(reduceMotion ? 1 : 0.6));
  const [progressAnim] = useState(() => new Animated.Value(0));

  const fetchData = async () => {
    if (!id) return;
    setIsLoading(true);

    try {
      const { project: proj, error: projErr } = await getProjectById(id);

      if (projErr || !proj) {
        setErrorMessage(getFriendlyErrorMessage(projErr || 'Project not found.'));
        setIsLoading(false);
        return;
      }

      setProject(proj);
      const today = getProjectTodayDate(proj.timezone_name);

      const [todayRes, historyRes] = await Promise.all([
        getTodayLog(proj.id, today),
        getProjectLogs(proj.id),
      ]);

      setErrorMessage(null);
      if (todayRes.log) {
        setExistingLog(todayRes.log);
        setWhatCompleted(todayRes.log.what_completed);
        setBlockers(todayRes.log.blockers || '');
        setNextStep(todayRes.log.next_step || '');
        if (todayRes.log.minutes_spent !== null && todayRes.log.minutes_spent !== undefined) {
          const m = todayRes.log.minutes_spent;
          setCustomMinutes(String(m));
          const matchingPill = TIME_PILLS.find((p) => p.minutes === m);
          if (matchingPill) {
            setSelectedPillMinutes(matchingPill.minutes);
          }
        }
      }

      if (historyRes.logs) {
        setHistoryLogs(historyRes.logs);
      }
    } catch (err) {
      setErrorMessage(getFriendlyErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;

    async function load() {
      if (!id) return;
      try {
        const { project: proj, error: projErr } = await getProjectById(id);
        if (ignore) return;

        if (projErr || !proj) {
          setErrorMessage(getFriendlyErrorMessage(projErr || 'Project not found.'));
          setIsLoading(false);
          return;
        }

        setProject(proj);
        const today = getProjectTodayDate(proj.timezone_name);

        const [todayRes, historyRes] = await Promise.all([
          getTodayLog(proj.id, today),
          getProjectLogs(proj.id),
        ]);
        if (ignore) return;

        setErrorMessage(null);
        if (todayRes.log) {
          setExistingLog(todayRes.log);
          setWhatCompleted(todayRes.log.what_completed);
          setBlockers(todayRes.log.blockers || '');
          setNextStep(todayRes.log.next_step || '');
          if (todayRes.log.minutes_spent !== null && todayRes.log.minutes_spent !== undefined) {
            const m = todayRes.log.minutes_spent;
            setCustomMinutes(String(m));
            const matchingPill = TIME_PILLS.find((p) => p.minutes === m);
            if (matchingPill) {
              setSelectedPillMinutes(matchingPill.minutes);
            }
          }
        }

        if (historyRes.logs) {
          setHistoryLogs(historyRes.logs);
        }
      } catch (err) {
        if (!ignore) {
          setErrorMessage(getFriendlyErrorMessage(err));
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    load();

    return () => {
      ignore = true;
    };
  }, [id]);

  const handlePillSelect = (pill: TimePillOption) => {
    if (selectedPillMinutes === pill.minutes) {
      setSelectedPillMinutes(null);
      setCustomMinutes('');
    } else {
      setSelectedPillMinutes(pill.minutes);
      setCustomMinutes(String(pill.minutes));
    }
  };

  const handleCustomMinutesChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    setCustomMinutes(cleaned);
    const num = parseInt(cleaned, 10);
    const matchingPill = TIME_PILLS.find((p) => p.minutes === num);
    setSelectedPillMinutes(matchingPill ? matchingPill.minutes : null);
  };

  const handleSubmit = async () => {
    if (!project) return;
    setErrorMessage(null);

    const trimmedCompleted = whatCompleted.trim();
    if (trimmedCompleted.length < 10) {
      setErrorMessage('Please describe what you completed (at least 10 characters).');
      scrollToError();
      return;
    }
    if (trimmedCompleted.length > 2000) {
      setErrorMessage('Completion summary must not exceed 2,000 characters.');
      scrollToError();
      return;
    }

    if (blockers.length > 1000) {
      setErrorMessage('Blockers must not exceed 1,000 characters.');
      scrollToError();
      return;
    }

    if (nextStep.length > 1000) {
      setErrorMessage('Next step must not exceed 1,000 characters.');
      scrollToError();
      return;
    }

    let parsedMinutes: number | null = null;
    const minutesString = customMinutes.trim();
    if (minutesString) {
      const num = parseInt(minutesString, 10);
      if (isNaN(num) || num < 0 || num > 1440) {
        setErrorMessage('Minutes spent must be a number between 0 and 1,440 (24 hours).');
        scrollToError();
        return;
      }
      parsedMinutes = num;
    }

    const todayDate = getProjectTodayDate(project.timezone_name);
    const oldDaysLogged = calculateDaysLogged(historyLogs, project.start_date, project.duration_days);
    const oldProgressPct = calculateProgressPercentage(oldDaysLogged, project.duration_days);

    setIsSubmitting(true);
    try {
      const { log, error } = await saveDailyLog({
        projectId: project.id,
        workDate: todayDate,
        whatCompleted: trimmedCompleted,
        blockers: blockers.trim() || null,
        nextStep: nextStep.trim() || null,
        minutesSpent: parsedMinutes,
      });

      if (error || !log) {
        setErrorMessage(getFriendlyErrorMessage(error));
        scrollToError();
        setIsSubmitting(false);
        return;
      }

      setExistingLog(log);

      // Compute new progress data for the rewarding confirmation overlay
      const updatedHistory = historyLogs.some((l) => l.id === log.id)
        ? historyLogs.map((l) => (l.id === log.id ? log : l))
        : [log, ...historyLogs];
      setHistoryLogs(updatedHistory);

      const newDaysLogged = calculateDaysLogged(updatedHistory, project.start_date, project.duration_days);
      const newProgressPct = calculateProgressPercentage(newDaysLogged, project.duration_days);
      const gainPct = Math.max(1, newProgressPct - oldProgressPct || Math.round(100 / project.duration_days));

      setConfirmationData({
        oldProgressPct,
        newProgressPct,
        gainPct,
        daysLogged: newDaysLogged,
        durationDays: project.duration_days,
      });

      gentleSuccess(hapticsEnabled).catch(() => {});

      // Reschedule smart daily reminder so tonight's reminder is silenced automatically
      syncDailyReminderSchedule({
        enabled: dailyRemindersEnabled,
        hour: reminderHour,
        hasActiveProjects: true,
        loggedToday: true,
      }).catch(() => {});

      // Prepare and trigger spring confirmation animation
      if (isReduced) {
        checkScaleAnim.setValue(1);
        progressAnim.setValue(newProgressPct);
      } else {
        checkScaleAnim.setValue(0.6);
        progressAnim.setValue(oldProgressPct);
      }

      setShowSavedConfirmation(true);
      setIsSubmitting(false);

      if (!isReduced) {
        Animated.parallel([
          Animated.spring(checkScaleAnim, {
            toValue: 1,
            ...SPRING_BOUNCY_SOFT,
            useNativeDriver: true,
          }),
          Animated.timing(progressAnim, {
            toValue: newProgressPct,
            duration: 600,
            useNativeDriver: false,
          }),
        ]).start();
      }
    } catch (err: unknown) {
      setErrorMessage(getFriendlyErrorMessage(err));
      setIsSubmitting(false);
    }
  };

  const todayDate = project ? getProjectTodayDate(project.timezone_name) : '';
  const endDate = project ? calculateProjectEndDate(project.start_date, project.duration_days) : '';
  const dayInfo = useMemo(() => {
    if (!project) return { dayNumber: 1, isUpcoming: false, isActive: false, isCompleted: false };
    return getChallengeDayInfo(project.start_date, todayDate, project.duration_days);
  }, [project, todayDate]);

  const parsedDesc = project ? parseProjectDescription(project.category, project.description) : { displayCategory: '', cleanDescription: '', customCategory: null };
  const suggestions = project ? getSuggestionsForCategory(project.category, parsedDesc.customCategory) : [];
  const quickTip = suggestions.length > 0 ? suggestions[tipIndex % suggestions.length] : null;

  const handleCycleTip = () => {
    if (suggestions.length === 0) return;
    setTipIndex((prev) => (prev + 1) % suggestions.length);
  };

  const progressFillWidth = progressAnim.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  const displayDayNumber = useMemo(() => {
    if (!project) return 1;
    if (dayInfo.isUpcoming) return 1;
    return Math.max(1, Math.min(dayInfo.dayNumber, project.duration_days));
  }, [project, dayInfo]);

  // Loading State
  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.lime} />
        </View>
      </SafeAreaView>
    );
  }

  // Not Found or Offline Error State
  if (!project) {
    const isOffline = isOfflineOrNetworkError(errorMessage);
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          {isOffline ? (
            <Feather name="wifi-off" size={48} color={colors.textSecondary} style={{ marginBottom: 16 }} />
          ) : (
            <Feather name="alert-circle" size={48} color={colors.coral} style={{ marginBottom: 16 }} />
          )}
          <Text style={[styles.statusScreenTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
            {isOffline ? 'You are offline' : 'Project Not Found'}
          </Text>
          <Text style={[styles.statusScreenDesc, { color: colors.textSecondary }]}>
            {isOffline ? OFFLINE_ERROR_MESSAGE : errorMessage || 'Project could not be found.'}
          </Text>
          <AppButton
            title="Retry"
            variant="primary"
            onPress={fetchData}
            style={styles.statusActionBtn}
          />
          <Pressable
            style={styles.backLink}
            onPress={() => router.replace('/')}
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

  // Edge State 1: Completed Challenge
  if (project.status === 'completed') {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <View style={[styles.statusIconWrap, { backgroundColor: colors.limeSoft }]}>
            <Feather name="award" size={36} color={isDark ? colors.lime : '#2D6B10'} />
          </View>
          <Text style={[styles.statusScreenTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
            Challenge Completed
          </Text>
          <Text style={[styles.statusScreenDesc, { color: colors.textSecondary }]}>
            This sprint is complete! Your final progress has been permanently preserved.
          </Text>
          <AppButton
            title="View Challenge Summary"
            variant="primary"
            onPress={() => router.replace(`/projects/${project.id}/summary`)}
            style={styles.statusActionBtn}
          />
          <Pressable
            style={styles.backLink}
            onPress={() => router.replace(`/projects/${project.id}`)}
            accessibilityRole="button"
            accessibilityLabel="Back to Project Details"
          >
            <Text style={[styles.backLinkText, { color: isDark ? colors.blue : '#1D4ED8' }]}>
              ← Back to Project Details
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // Edge State 2: Abandoned Challenge
  if (project.status === 'abandoned') {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <View style={[styles.statusIconWrap, { backgroundColor: colors.surfaceTint }]}>
            <Feather name="slash" size={36} color={colors.textSecondary} />
          </View>
          <Text style={[styles.statusScreenTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
            Challenge Closed
          </Text>
          <Text style={[styles.statusScreenDesc, { color: colors.textSecondary }]}>
            This project has been archived and is read-only. Daily logs are no longer accepted.
          </Text>
          <AppButton
            title="Back to Dashboard"
            variant="secondary"
            onPress={() => router.replace('/')}
            style={styles.statusActionBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  // Edge State 3: Not Started Yet
  if (todayDate < project.start_date) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <View style={[styles.statusIconWrap, { backgroundColor: colors.coralSoft }]}>
            <Feather name="calendar" size={36} color={colors.coral} />
          </View>
          <Text style={[styles.statusScreenTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
            Starts on {formatDisplayDate(project.start_date)}
          </Text>
          <Text style={[styles.statusScreenDesc, { color: colors.textSecondary }]}>
            This sprint has not started yet. Daily logging opens automatically on the start date ({project.timezone_name}).
          </Text>
          <AppButton
            title="Back to Project Details"
            variant="secondary"
            onPress={() => router.replace(`/projects/${project.id}`)}
            style={styles.statusActionBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  // Edge State 4: Challenge Window Ended
  if (todayDate > endDate && project.status === 'active') {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <View style={[styles.statusIconWrap, { backgroundColor: colors.coralSoft }]}>
            <Feather name="flag" size={36} color={colors.coral} />
          </View>
          <Text style={[styles.statusScreenTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
            Challenge Window Ended
          </Text>
          <Text style={[styles.statusScreenDesc, { color: colors.textSecondary }]}>
            The scheduled sprint window has concluded. Finish your challenge to generate your completion report.
          </Text>
          <AppButton
            title="Finish Project"
            variant="primary"
            onPress={() => router.replace(`/projects/${project.id}`)}
            style={styles.statusActionBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  // Edge State 5: Project Paused
  if (project.status === 'paused') {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <View style={[styles.statusIconWrap, { backgroundColor: colors.surfaceTint }]}>
            <Feather name="pause-circle" size={36} color={colors.textSecondary} />
          </View>
          <Text style={[styles.statusScreenTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
            Project Paused
          </Text>
          <Text style={[styles.statusScreenDesc, { color: colors.textSecondary }]}>
            This sprint is currently paused. Resume the project on the details screen to record your daily log.
          </Text>
          <AppButton
            title="Back to Project Details"
            variant="secondary"
            onPress={() => router.replace(`/projects/${project.id}`)}
            style={styles.statusActionBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  const trimmedLength = whatCompleted.trim().length;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* 1. Header (colors.bg, no white flash, >=48x48dp back arrow, Day X of Y pill) */}
      <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.headerBackBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={24} color={colors.textPrimary} />
        </Pressable>

        <Text
          style={[
            styles.headerTitle,
            {
              color: colors.textPrimary,
              fontFamily: typography.fontFamilies.semiBold,
            },
          ]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
        >
          Daily log
        </Text>

        <View
          style={[
            styles.dayBadgePill,
            {
              backgroundColor: colors.surfaceTint,
              borderColor: colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.dayBadgeText,
              {
                color: colors.textSecondary,
                fontFamily: typography.fontFamilies.semiBold,
              },
            ]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
          >
            Day {displayDayNumber} of {project.duration_days}
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Error Banner */}
          {errorMessage ? (
            <View
              onLayout={registerErrorY}
              style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}
            >
              <Feather name="alert-circle" size={16} color={colors.coral} />
              <Text style={[styles.errorBannerText, { color: colors.coral }]}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {/* 2. Editorial Prompt Heading */}
          <View style={styles.editorialHeading}>
            <Text
              style={[
                styles.h1Title,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.bold,
                },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              What did you build today?
            </Text>
            <Text
              style={[
                styles.h1Subtitle,
                {
                  color: colors.textSecondary,
                  fontFamily: typography.fontFamilies.regular,
                },
              ]}
            >
              Small steps add up to big progress.
            </Text>
          </View>

          {/* 3. Primary Writing Surface (Layout C Writing Box, AppCard borderRadius: 20) */}
          <View
            style={[
              styles.writingCard,
              {
                backgroundColor: colors.surface,
                borderColor: isNoteFocused ? colors.blue : colors.border,
              },
            ]}
          >
            <TextInput
              style={[
                styles.noteInput,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.regular,
                },
              ]}
              placeholder="Describe what you accomplished today (at least 10 characters)..."
              placeholderTextColor={colors.textTertiary}
              value={whatCompleted}
              onChangeText={setWhatCompleted}
              maxLength={2000}
              multiline
              textAlignVertical="top"
              onFocus={() => setIsNoteFocused(true)}
              onBlur={() => setIsNoteFocused(false)}
              autoFocus={!existingLog}
              maxFontSizeMultiplier={1.3}
            />

            <View style={styles.writingFooterRow}>
              <Text
                style={[
                  styles.charCounterText,
                  {
                    color:
                      trimmedLength < 10 && whatCompleted.length > 0
                        ? colors.coral
                        : colors.textTertiary,
                  },
                ]}
              >
                {trimmedLength}/2000 (min 10)
              </Text>
            </View>
          </View>

          {/* 4. Optional Details Section Directly Below the Note (Layout C) */}
          <View style={styles.detailsSection}>
            <Text
              style={[
                styles.detailsSectionTitle,
                {
                  color: colors.textSecondary,
                  fontFamily: typography.fontFamilies.semiBold,
                },
              ]}
            >
              Details (optional)
            </Text>

            {/* Time Spent Quick Pills */}
            <View style={styles.timePillsBlock}>
              <Text
                style={[
                  styles.fieldLabel,
                  {
                    color: colors.textSecondary,
                    fontFamily: typography.fontFamilies.medium,
                  },
                ]}
              >
                Time spent
              </Text>

              <View style={styles.timePillsRow}>
                {TIME_PILLS.map((pill) => {
                  const isSelected = selectedPillMinutes === pill.minutes;
                  return (
                    <Pressable
                      key={pill.label}
                      style={[
                        styles.timePill,
                        {
                          backgroundColor: isSelected ? colors.lilac : colors.surface,
                          borderColor: isSelected ? colors.lilac : colors.border,
                        },
                      ]}
                      onPress={() => handlePillSelect(pill)}
                      accessibilityRole="button"
                      accessibilityLabel={`Time spent: ${pill.label}`}
                      accessibilityState={{ selected: isSelected }}
                    >
                      <Text
                        style={[
                          styles.timePillText,
                          {
                            color: isSelected ? '#242424' : colors.textSecondary,
                            fontFamily: isSelected
                              ? typography.fontFamilies.bold
                              : typography.fontFamilies.medium,
                          },
                        ]}
                      >
                        {pill.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Optional Custom Minutes Input */}
              <View style={styles.customMinutesRow}>
                <AppInput
                  placeholder="Or exact minutes (e.g. 45)"
                  value={customMinutes}
                  onChangeText={handleCustomMinutesChange}
                  keyboardType="number-pad"
                  maxLength={4}
                  focusAccent="lilac"
                  helperText="Personal metric only; never used for ranking."
                />
              </View>
            </View>

            {/* Optional Blocker Input */}
            <View style={styles.fieldItem}>
              <AppInput
                label="Blocker (optional)"
                placeholder="Any obstacles or blockers encountered?"
                value={blockers}
                onChangeText={setBlockers}
                maxLength={1000}
                focusAccent="coral"
                containerStyle={styles.singleLineContainer}
                inputStyle={styles.singleLineTextInput}
                leftIcon={<Feather name="alert-circle" size={16} color={colors.coral} />}
              />
            </View>

            {/* Quick Unblocking Tip Box (if suggestions exist) */}
            {quickTip ? (
              <View
                style={[
                  styles.quickTipCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <View style={styles.quickTipHeader}>
                  <View style={styles.quickTipTitleRow}>
                    <Feather name="compass" size={16} color={colors.blue} />
                    <Text
                      style={[
                        styles.quickTipTitle,
                        {
                          color: colors.textPrimary,
                          fontFamily: typography.fontFamilies.semiBold,
                        },
                      ]}
                    >
                      Unblocking Tip
                    </Text>
                  </View>

                  <Pressable
                    onPress={handleCycleTip}
                    style={styles.cycleTipBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Next unblocking tip"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text
                      style={[
                        styles.cycleTipText,
                        {
                          color: colors.blue,
                          fontFamily: typography.fontFamilies.semiBold,
                        },
                      ]}
                    >
                      Next tip
                    </Text>
                  </Pressable>
                </View>

                <Text
                  style={[
                    styles.quickTipSolution,
                    {
                      color: colors.textPrimary,
                      fontFamily: typography.fontFamilies.regular,
                    },
                  ]}
                  numberOfLines={2}
                >
                  {quickTip.solution}
                </Text>
              </View>
            ) : null}

            {/* Optional Next Step Input */}
            <View style={styles.fieldItem}>
              <AppInput
                label="Next step for tomorrow (optional)"
                placeholder="What will you work on next?"
                value={nextStep}
                onChangeText={setNextStep}
                maxLength={1000}
                focusAccent="blue"
                containerStyle={styles.singleLineContainer}
                inputStyle={styles.singleLineTextInput}
                leftIcon={<Feather name="arrow-right" size={16} color={colors.blue} />}
              />
            </View>
          </View>

          {/* 5. Anchored Bottom Primary CTA */}
          <View style={styles.actionContainer}>
            <AppButton
              title={existingLog ? 'Update log' : 'Save log'}
              variant="primary"
              size="lg"
              onPress={handleSubmit}
              isLoading={isSubmitting}
              style={styles.saveBtn}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* 6. Clean "Log Saved!" Rewarding Confirmation State / Overlay (Sections 3.3 & 8.7) */}
      {showSavedConfirmation && confirmationData ? (
        <View style={[styles.confirmationOverlay, { backgroundColor: colors.bg }]}>
          <SafeAreaView style={styles.confirmationContent} edges={['top', 'bottom', 'left', 'right']}>
            <View style={styles.confirmationCenterBlock}>
              {/* 64x64dp Acid Lime Circle with Spring Animated Feather Checkmark */}
              <Animated.View
                style={[
                  styles.celebrationCheckCircle,
                  {
                    backgroundColor: colors.limeSoft,
                    borderColor: colors.lime,
                    transform: [{ scale: checkScaleAnim }],
                  },
                ]}
              >
                <Feather
                  name="check"
                  size={28}
                  color={isDark ? colors.lime : '#2D6B10'}
                />
              </Animated.View>

              {/* Bold H2: Log saved! */}
              <Text
                style={[
                  styles.confirmationH2,
                  {
                    color: colors.textPrimary,
                    fontFamily: typography.fontFamilies.bold,
                  },
                ]}
                maxFontSizeMultiplier={1.2}
              >
                Log saved!
              </Text>
              <Text
                style={[
                  styles.confirmationSubtitle,
                  {
                    color: colors.textSecondary,
                    fontFamily: typography.fontFamilies.regular,
                  },
                ]}
              >
                Keep going. Every step counts.
              </Text>

              {/* Updated Sprint Progress Summary Card (AppCard) */}
              <AppCard style={styles.progressSummaryCard}>
                <Text
                  style={[
                    styles.summaryProjectName,
                    {
                      color: colors.textPrimary,
                      fontFamily: typography.fontFamilies.semiBold,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {project.name}
                </Text>

                <View style={styles.summaryStatsRow}>
                  <Text style={[styles.summaryDaysText, { color: colors.textSecondary }]}>
                    {confirmationData.daysLogged} of {confirmationData.durationDays} days logged
                  </Text>

                  <View style={styles.summaryScoreGroup}>
                    <Text
                      style={[
                        styles.summaryScoreText,
                        {
                          color: colors.textPrimary,
                          fontFamily: typography.fontFamilies.bold,
                        },
                      ]}
                    >
                      {confirmationData.newProgressPct}%
                    </Text>

                    {/* Coral +X% Momentum Pill Badge */}
                    <View style={[styles.momentumPill, { backgroundColor: colors.coralSoft }]}>
                      <Text style={[styles.momentumPillText, { color: isDark ? colors.coral : '#C2410C' }]}>
                        +{confirmationData.gainPct}%
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Animated 8dp Acid Lime Progress Bar */}
                <View style={[styles.progressBarTrack, { backgroundColor: isDark ? '#262626' : '#E5E5DE' }]}>
                  <Animated.View
                    style={[
                      styles.progressBarFill,
                      {
                        width: progressFillWidth,
                        backgroundColor: colors.lime,
                      },
                    ]}
                  />
                </View>
              </AppCard>
            </View>

            {/* Bottom Actions: Back to project & Done */}
            <View style={styles.confirmationActions}>
              <AppButton
                title="Back to project"
                variant="primary"
                size="lg"
                onPress={() => router.replace(`/projects/${project.id}`)}
                style={styles.confirmationBtn}
              />

              <AppButton
                title="Done"
                variant="secondary"
                size="lg"
                onPress={() => router.replace('/')}
                style={styles.confirmationBtn}
              />
            </View>
          </SafeAreaView>
        </View>
      ) : null}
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
  dayBadgePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  dayBadgeText: {
    fontSize: 12,
    lineHeight: 16,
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
  errorBannerText: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  editorialHeading: {
    gap: 4,
  },
  h1Title: {
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.6,
  },
  h1Subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  writingCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  noteInput: {
    minHeight: 130,
    fontSize: 16,
    lineHeight: 24,
    textAlignVertical: 'top',
    padding: 0,
  },
  writingFooterRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  charCounterText: {
    fontSize: 11,
    lineHeight: 14,
  },
  detailsSection: {
    gap: 16,
  },
  detailsSectionTitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  timePillsBlock: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 13,
    lineHeight: 18,
  },
  timePillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  timePill: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timePillText: {
    fontSize: 13,
    lineHeight: 18,
  },
  customMinutesRow: {
    marginTop: 4,
  },
  fieldItem: {
    gap: 4,
  },
  singleLineContainer: {
    minHeight: 54,
  },
  singleLineTextInput: {
    paddingVertical: 0,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  quickTipCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    marginTop: 8,
    marginBottom: 4,
  },
  quickTipHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quickTipTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickTipTitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  cycleTipBtn: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  cycleTipText: {
    fontSize: 13,
    lineHeight: 18,
  },
  quickTipSolution: {
    fontSize: 14,
    lineHeight: 21,
    marginTop: 10,
  },
  actionStepLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  actionStepText: {
    fontSize: 12,
    lineHeight: 16,
  },
  actionContainer: {
    marginTop: 8,
  },
  saveBtn: {
    width: '100%',
    height: 52,
    borderRadius: 16,
  },
  statusIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  statusScreenTitle: {
    fontSize: 22,
    lineHeight: 28,
    textAlign: 'center',
    marginBottom: 8,
    letterSpacing: -0.4,
  },
  statusScreenDesc: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 24,
    maxWidth: 320,
  },
  statusActionBtn: {
    minWidth: 200,
    height: 50,
  },
  backLink: {
    marginTop: 16,
    padding: 8,
  },
  backLinkText: {
    fontSize: 14,
    fontWeight: '600',
  },

  // Confirmation Overlay Styles
  confirmationOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
  },
  confirmationContent: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
    paddingVertical: 16,
  },
  confirmationCenterBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  celebrationCheckCircle: {
    width: 64,
    height: 64,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  confirmationH2: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  confirmationSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
  progressSummaryCard: {
    width: '100%',
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  summaryProjectName: {
    fontSize: 16,
    lineHeight: 22,
  },
  summaryStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryDaysText: {
    fontSize: 13,
    lineHeight: 18,
  },
  summaryScoreGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  summaryScoreText: {
    fontSize: 18,
    lineHeight: 22,
  },
  momentumPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  momentumPillText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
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
  confirmationActions: {
    gap: 12,
    paddingBottom: 8,
  },
  confirmationBtn: {
    width: '100%',
    height: 52,
    borderRadius: 16,
  },
});
