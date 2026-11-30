/**
 * app/index.tsx
 * Production Home (Sprint Overview) Screen for App Steps:
 * - Adheres to App Steps Design Rules (Sections 1, 4, 5, 6, 8, 11, 12, 14, 15):
 *   - ~90% neutral canvas (#F5F5F0 Light / #000000 Pure-Black Dark) and ~10% purposeful color accents.
 *   - Grounded header surface with subtle atmospheric border accent.
 *   - Purposeful distribution of all 4 accent colors:
 *     - Acid Lime (#C6F36B): Primary sprint progress bar, Active badge, primary CTA button.
 *     - Code Blue (#82B8FF): Soft category pills, "See all" interactive links.
 *     - Coral (#FF805D): Urgency / days-remaining countdown pills, Stride AI quick-action tile.
 *     - Lilac (#C5A5FF): 42x42dp squircle on groups, X/10 members pill, streak callouts.
 *   - Zero emojis anywhere. PRD data fidelity only.
 */

import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Animated,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/features/auth';
import { listUserProjects, parseProjectDescription } from '../src/features/projects';
import { supabase } from '../src/lib/supabase';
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
import { useTheme } from '../src/context/ThemeContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AppButton,
  AppCard,
  ThemedRefreshControl,
  ConfirmModal,
  FadeSlideIn,
  SmoothProgressBar,
  NotificationPromptModal,
} from '../src/components/ui';
import {
  setupNotificationsOnLaunch,
  getNotificationPermissionResponseAsync,
  registerForPushNotificationsAsync,
  shouldShowNotificationPrePrompt,
  syncDailyReminderSchedule,
  getNotifPrePromptKey,
  NOTIF_PREPROMPT_SEEN_KEY,
} from '../src/lib/notifications';
import { getAdaptiveQuote, Quote } from '../src/lib/quotes';
import {
  OfflineBanner,
  SkeletonCard,
  BottomNav,
  StrideAiSidePill,
  StrideAiSidePillRef,
} from '../src/components';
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

const QUOTE_ACCENT_COLORS = ['#C6F36B', '#FF805D', '#82B8FF', '#C5A5FF'] as const;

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

function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning,';
  if (hour < 18) return 'Good afternoon,';
  return 'Good evening,';
}

interface SquircleTileProps {
  label: string;
  icon: keyof typeof Feather.glyphMap;
  iconColor: string;
  bgColor: string;
  subLabel?: string;
  onPress: () => void;
  reduceMotion: boolean;
  labelFontFamily?: string;
  labelColor: string;
  subLabelColor?: string;
}

function SquircleTile({
  label,
  icon,
  iconColor,
  bgColor,
  subLabel,
  onPress,
  reduceMotion,
  labelFontFamily,
  labelColor,
  subLabelColor,
}: SquircleTileProps) {
  const [scaleAnim] = useState(() => new Animated.Value(1));

  const handlePressIn = () => {
    if (!reduceMotion) {
      Animated.timing(scaleAnim, {
        toValue: 0.97,
        duration: 110,
        useNativeDriver: true,
      }).start();
    }
  };

  const handlePressOut = () => {
    if (!reduceMotion) {
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 110,
        useNativeDriver: true,
      }).start();
    }
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.actionTilePressable}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
    >
      <Animated.View
        style={[
          styles.actionTileSquircle,
          {
            backgroundColor: bgColor,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        <Feather name={icon} size={22} color={iconColor} />
      </Animated.View>
      <Text
        style={[
          styles.actionTileLabel,
          {
            color: labelColor,
            fontFamily: labelFontFamily,
          },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {subLabel ? (
        <Text
          style={[
            styles.actionTileSubLabel,
            {
              color: subLabelColor,
            },
          ]}
          numberOfLines={1}
        >
          {subLabel}
        </Text>
      ) : null}
    </Pressable>
  );
}

export default function DashboardScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const {
    colors,
    typography,
    isDark,
    reduceMotion,
    effectiveReduceMotion,
    dailyRemindersEnabled,
    reminderHour,
  } = useTheme();
  const isReduced = effectiveReduceMotion || reduceMotion;
  const strideAiRef = useRef<StrideAiSidePillRef>(null);

  // Option A Notification Pre-Prompt state
  const [showPrePrompt, setShowPrePrompt] = useState(false);
  const [isPromptLoading, setIsPromptLoading] = useState(false);

  const [projectsWithStats, setProjectsWithStats] = useState<ProjectWithStats[]>([]);
  const [groups, setGroups] = useState<GroupListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [offlineAlertVisible, setOfflineAlertVisible] = useState(false);

  // Section 7 Screen entrance animation (320ms fade + 10dp upward slide)
  const [fadeAnim] = useState(() => new Animated.Value(isReduced ? 1 : 0));
  const [slideAnim] = useState(() => new Animated.Value(isReduced ? 0 : 10));

  // Dynamic 4-Accent Motivational Quote State & Smooth Fade Transition
  const [quoteIndex, setQuoteIndex] = useState(0);
  const [customQuote, setCustomQuote] = useState<Quote | null>(null);
  const [quoteFadeAnim] = useState(() => new Animated.Value(1));
  const isQuoteFadingRef = useRef(false);

  const currentQuote = useMemo(() => {
    if (customQuote) return customQuote;
    return getAdaptiveQuote(projectsWithStats);
  }, [customQuote, projectsWithStats]);

  const cycleQuote = useCallback(() => {
    if (isQuoteFadingRef.current) return;
    if (reduceMotion) {
      setQuoteIndex((prev) => (prev + 1) % QUOTE_ACCENT_COLORS.length);
      setCustomQuote(getAdaptiveQuote(projectsWithStats, currentQuote.text));
      return;
    }

    isQuoteFadingRef.current = true;
    Animated.timing(quoteFadeAnim, {
      toValue: 0.1,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      setQuoteIndex((prev) => (prev + 1) % QUOTE_ACCENT_COLORS.length);
      setCustomQuote(getAdaptiveQuote(projectsWithStats, currentQuote.text));
      Animated.timing(quoteFadeAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start(() => {
        isQuoteFadingRef.current = false;
      });
    });
  }, [projectsWithStats, currentQuote.text, reduceMotion, quoteFadeAnim]);

  useEffect(() => {
    if (reduceMotion) {
      fadeAnim.setValue(1);
      slideAnim.setValue(0);
      return;
    }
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
  }, [reduceMotion, fadeAnim, slideAnim]);

  useEffect(() => {
    setupNotificationsOnLaunch().catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) return;
    let isSubscribed = true;
    (async () => {
      try {
        const userKey = getNotifPrePromptKey(user.id);
        const seen = await AsyncStorage.getItem(userKey);
        const permRes = await getNotificationPermissionResponseAsync();
        if (
          isSubscribed &&
          shouldShowNotificationPrePrompt({
            prepromptSeen: seen,
            permissionStatus: permRes.status,
            canAskAgain: permRes.canAskAgain,
            isSignedIn: Boolean(user),
          })
        ) {
          setShowPrePrompt(true);
        }
      } catch {
        // Continue cleanly
      }
    })();
    return () => {
      isSubscribed = false;
    };
  }, [user]);

  const handleEnableNotifications = useCallback(async () => {
    setIsPromptLoading(true);
    try {
      if (user?.id) {
        await AsyncStorage.setItem(getNotifPrePromptKey(user.id), 'true');
      }
      await AsyncStorage.setItem(NOTIF_PREPROMPT_SEEN_KEY, 'true');
      setShowPrePrompt(false);
      if (user?.id) {
        await registerForPushNotificationsAsync(user.id);
      }
      const active = projectsWithStats.filter((p) => p.status === 'active');
      const hasActive = active.length > 0;
      const allLogged = hasActive && active.every((p) => p.isLoggedToday);
      const finalDay = active.find((p) => p.dayInfo.dayNumber === p.duration_days);
      await syncDailyReminderSchedule({
        enabled: dailyRemindersEnabled,
        hour: reminderHour,
        hasActiveProjects: hasActive,
        loggedToday: allLogged,
        finalDayProjectTitle: finalDay?.name || null,
      });
    } catch (err) {
      console.warn('[notifications] Failed to enable notifications from pre-prompt:', err);
    } finally {
      setIsPromptLoading(false);
    }
  }, [user, projectsWithStats, dailyRemindersEnabled, reminderHour]);

  const handleDismissPrePrompt = useCallback(async () => {
    try {
      if (user?.id) {
        await AsyncStorage.setItem(getNotifPrePromptKey(user.id), 'true');
      }
      await AsyncStorage.setItem(NOTIF_PREPROMPT_SEEN_KEY, 'true');
    } catch {
      // Continue cleanly
    }
    setShowPrePrompt(false);
  }, [user]);

  const guardOfflineWrite = useCallback(
    (action: () => void) => {
      if (isOffline) {
        setOfflineAlertVisible(true);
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
        const cached = await getCachedData<{
          projects: ProjectWithStats[];
          groups: GroupListItem[];
          loggedTodayMap?: Record<string, boolean>;
        }>(cacheKey);

        if (cached && isSubscribed) {
          setProjectsWithStats(cached.data.projects || []);
          setGroups(cached.data.groups || []);
          setIsLoading(false);
        }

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

            const active = projects.filter((p) => p.status === 'active');
            const hasActive = active.length > 0;
            const allLogged = hasActive && active.every((p) => p.isLoggedToday);
            const finalDay = active.find((p) => p.dayInfo.dayNumber === p.duration_days);
            syncDailyReminderSchedule({
              enabled: dailyRemindersEnabled,
              hour: reminderHour,
              hasActiveProjects: hasActive,
              loggedToday: allLogged,
              finalDayProjectTitle: finalDay?.name || null,
            }).catch(() => {});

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
    }, [user?.id, dailyRemindersEnabled, reminderHour])
  );

  const onRefresh = async () => {
    setIsRefreshing(true);
    cycleQuote();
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

        const active = projects.filter((p) => p.status === 'active');
        const hasActive = active.length > 0;
        const allLogged = hasActive && active.every((p) => p.isLoggedToday);
        const finalDay = active.find((p) => p.dayInfo.dayNumber === p.duration_days);
        syncDailyReminderSchedule({
          enabled: dailyRemindersEnabled,
          hour: reminderHour,
          hasActiveProjects: hasActive,
          loggedToday: allLogged,
          finalDayProjectTitle: finalDay?.name || null,
        }).catch(() => {});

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

  const activeProjects = projectsWithStats.filter((p) => p.status === 'active');
  const primaryProject = activeProjects[0] || null;
  const otherActiveProjects = activeProjects.slice(1);

  const daysLeft = primaryProject
    ? primaryProject.dayInfo.isCompleted
      ? 0
      : primaryProject.dayInfo.isUpcoming
      ? primaryProject.duration_days
      : Math.max(0, primaryProject.duration_days - primaryProject.dayInfo.dayNumber)
    : 0;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Pinned Offline Status Banner */}
      <OfflineBanner
        isOffline={isOffline}
        hasCachedData={projectsWithStats.length > 0 || groups.length > 0}
        onRetry={onRefresh}
        isRetrying={isRefreshing}
      />

      <Animated.View
        style={[
          styles.mainContentWrapper,
          {
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }],
          },
        ]}
      >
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
          {/* 1. Grounded Greeting rendered directly on canvas */}
          <View style={styles.greetingContainer}>
            <Text
              style={[
                styles.greetingTimeText,
                {
                  color: colors.textSecondary,
                  fontFamily: typography.fontFamilies.medium,
                },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              {getTimeOfDayGreeting()}{' '}
            </Text>
            <Text
              style={[
                styles.greetingDisplayName,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.bold,
                },
              ]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
            >
              {displayName}
            </Text>
          </View>

          {/* Dynamic 4-Accent Motivational Quote Box (Smooth Fade Transition) */}
          <Animated.View style={{ opacity: quoteFadeAnim }}>
            <Pressable
              onPress={cycleQuote}
              style={[
                styles.quoteCard,
                { backgroundColor: QUOTE_ACCENT_COLORS[quoteIndex] },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Motivational quote: "${currentQuote.text}" by ${currentQuote.author}. Tap to view next quote.`}
              accessibilityHint="Tap to cycle to the next motivational quote and accent color"
            >
              <Text
                style={[
                  styles.quoteText,
                  {
                    fontFamily: typography.fontFamilies.semiBold,
                  },
                ]}
              >
                &ldquo;{currentQuote.text}&rdquo;
              </Text>
              <Text
                style={[
                  styles.quoteAuthor,
                  {
                    fontFamily: typography.fontFamilies.medium,
                  },
                ]}
              >
                — {currentQuote.author}
              </Text>
            </Pressable>
          </Animated.View>

          {/* Error Banner (Non-offline live error) */}
          {errorMessage && !isOffline ? (
            <View style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}>
              <Feather name="alert-circle" size={16} color={colors.coral} />
              <Text style={[typography.bodyS, { color: colors.coral, flex: 1 }]}>
                {errorMessage}
              </Text>
              <Pressable onPress={onRefresh} hitSlop={8}>
                <Text style={[typography.button, { color: colors.coral, fontSize: 13 }]}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          {/* Cold Fetch Loading State */}
          {isLoading && projectsWithStats.length === 0 && groups.length === 0 ? (
            <SkeletonCard count={2} />
          ) : (
            <>
              {/* 2. Primary Active Sprint Card (Balancing Acid Lime, Code Blue, Coral & Lilac) */}
              {primaryProject ? (
                <FadeSlideIn index={0}>
                  <AppCard style={styles.primarySprintCard}>
                    {/* Top Row: Understated Neutral Category Pill + Acid Lime Active Badge */}
                    <View style={styles.cardTopRow}>
                      <View
                        style={[
                          styles.categoryPill,
                          {
                            backgroundColor: colors.surfaceTint,
                            borderColor: colors.border,
                            borderWidth: 1,
                          },
                        ]}
                      >
                        <Text style={[styles.categoryPillText, { color: colors.textSecondary }]}>
                          {primaryProject.displayCategory.toUpperCase()} · {primaryProject.duration_days}-DAY
                        </Text>
                      </View>
                      <View style={styles.activePillBadge}>
                        <Text
                          style={[
                            styles.activePillText,
                            { fontFamily: typography.fontFamilies.semiBold },
                          ]}
                        >
                          Active
                        </Text>
                      </View>
                    </View>

                    {/* Project Title */}
                    <Pressable
                      style={styles.cardTitlePressable}
                      onPress={() => router.push(`/projects/${primaryProject.id}`)}
                      accessibilityRole="button"
                      accessibilityLabel={`Project: ${primaryProject.name}`}
                    >
                      <Text
                        style={[
                          styles.primaryProjectTitle,
                          {
                            color: colors.textPrimary,
                            fontFamily: typography.fontFamilies.bold,
                          },
                        ]}
                        numberOfLines={2}
                        maxFontSizeMultiplier={1.2}
                      >
                        {primaryProject.name}
                      </Text>
                    </Pressable>

                    {/* Middle Row: 8dp Progress Track + Bold XX% */}
                    <View style={styles.progressRow}>
                      <SmoothProgressBar
                        progressPct={primaryProject.progressPct}
                        height={8}
                        borderRadius={4}
                        style={styles.progressTrack}
                      />
                      <Text
                        style={[
                          styles.progressPctText,
                          {
                            color: colors.textPrimary,
                            fontFamily: typography.fontFamilies.bold,
                          },
                        ]}
                      >
                        {primaryProject.progressPct}%
                      </Text>
                    </View>

                    {/* Sub-caption Row: Days Logged + Soft Coral Urgency Pill & Soft Lilac Streak */}
                    <View style={styles.subCaptionRow}>
                      <Text
                        style={[
                          styles.subCaptionText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {primaryProject.daysLogged} of {primaryProject.duration_days} days logged
                      </Text>
                      <View style={styles.badgesInlineGroup}>
                        {primaryProject.currentStreak >= 2 ? (
                          <View style={[styles.streakBadge, { backgroundColor: colors.lilacSoft }]}>
                            <Feather name="zap" size={11} color={isDark ? colors.lilac : '#5B21B6'} />
                            <Text style={[styles.streakText, { color: isDark ? colors.lilac : '#5B21B6' }]}>
                              {primaryProject.currentStreak}d streak
                            </Text>
                          </View>
                        ) : null}
                        <View style={[styles.coralUrgencyPill, { backgroundColor: colors.coralSoft }]}>
                          <Feather name="clock" size={11} color={isDark ? colors.coral : '#C2410C'} />
                          <Text style={[styles.coralUrgencyText, { color: isDark ? colors.coral : '#C2410C' }]}>
                            {primaryProject.dayInfo.isCompleted ? 'Ended' : `${daysLeft} days left`}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {/* Action Button: Compact 48dp Acid Lime Primary Button */}
                    <View style={styles.ctaRow}>
                      {primaryProject.dayInfo.isUpcoming ? (
                        <View style={[styles.windowNoticeBox, { backgroundColor: colors.surfaceTint }]}>
                          <Text style={[typography.bodyS, { color: colors.textSecondary }]}>
                            Challenge starts on {formatDisplayDate(primaryProject.start_date)}
                          </Text>
                        </View>
                      ) : primaryProject.dayInfo.isCompleted ? (
                        <AppButton
                          title="Finish Project"
                          variant="primary"
                          onPress={() => guardOfflineWrite(() => router.push(`/projects/${primaryProject.id}`))}
                          style={styles.actionBtn}
                        />
                      ) : primaryProject.isLoggedToday ? (
                        <AppButton
                          title="Update Today's Progress"
                          variant="secondary"
                          leftIcon={<Feather name="check" size={16} color={colors.textPrimary} style={{ marginRight: 6 }} />}
                          onPress={() => guardOfflineWrite(() => router.push(`/projects/${primaryProject.id}/log`))}
                          style={styles.actionBtn}
                        />
                      ) : (
                        <AppButton
                          title="Log Today's Progress"
                          variant="primary"
                          onPress={() => guardOfflineWrite(() => router.push(`/projects/${primaryProject.id}/log`))}
                          style={styles.actionBtn}
                        />
                      )}
                    </View>
                  </AppCard>
                </FadeSlideIn>
              ) : (
                /* Compact Empty Active Challenge State Card */
                <FadeSlideIn index={0}>
                  <AppCard style={styles.emptyPrimaryCard}>
                    <View
                      style={[
                        styles.emptyIconSquircle,
                        {
                          backgroundColor: isDark ? '#232E14' : '#E7F8C4',
                        },
                      ]}
                    >
                      <Feather name="target" size={24} color={isDark ? colors.lime : '#242424'} />
                    </View>
                    <Text
                      style={[
                        styles.emptyCardTitle,
                        {
                          color: colors.textPrimary,
                          fontFamily: typography.fontFamilies.bold,
                        },
                      ]}
                      maxFontSizeMultiplier={1.2}
                    >
                      No active challenges
                    </Text>
                    <Text
                      style={[
                        styles.emptyCardSubtitle,
                        {
                          color: colors.textSecondary,
                          fontFamily: typography.fontFamilies.regular,
                        },
                      ]}
                      maxFontSizeMultiplier={1.2}
                    >
                      Start a focused 15-day or 30-day challenge project, log a small step every day, and build momentum.
                    </Text>
                    <AppButton
                      title="+ Start a Challenge Project"
                      variant="primary"
                      onPress={() => guardOfflineWrite(() => router.push('/projects/new'))}
                      style={styles.actionBtn}
                    />
                  </AppCard>
                </FadeSlideIn>
              )}

              {/* 3. 4 Quick Action Squircle Tiles */}
              <View style={styles.quickActionsRow}>
                {/* Tile 1: Log today */}
                <SquircleTile
                  label="Log today"
                  icon="check-square"
                  iconColor={isDark ? '#C6F36B' : '#242424'}
                  bgColor={isDark ? '#232E14' : '#E7F8C4'}
                  onPress={() =>
                    guardOfflineWrite(() => {
                      if (primaryProject) {
                        router.push(`/projects/${primaryProject.id}/log`);
                      } else {
                        router.push('/projects/new');
                      }
                    })
                  }
                  reduceMotion={reduceMotion}
                  labelFontFamily={typography.fontFamilies.semiBold}
                  labelColor={colors.textPrimary}
                />

                {/* Tile 2: New project */}
                <SquircleTile
                  label="New project"
                  icon="plus"
                  iconColor={isDark ? '#82B8FF' : '#1E40AF'}
                  bgColor={isDark ? '#152538' : '#E2EEFF'}
                  onPress={() => guardOfflineWrite(() => router.push('/projects/new'))}
                  reduceMotion={reduceMotion}
                  labelFontFamily={typography.fontFamilies.semiBold}
                  labelColor={colors.textPrimary}
                />

                {/* Tile 3: Groups */}
                <SquircleTile
                  label="Groups"
                  icon="users"
                  iconColor={isDark ? '#C5A5FF' : '#5B21B6'}
                  bgColor={isDark ? '#251D36' : '#EFE7FF'}
                  onPress={() => router.push('/groups')}
                  reduceMotion={reduceMotion}
                  labelFontFamily={typography.fontFamilies.semiBold}
                  labelColor={colors.textPrimary}
                />

                {/* Tile 4: Stride AI */}
                <SquircleTile
                  label="Stride AI"
                  icon="zap"
                  iconColor={isDark ? '#FF805D' : '#9A3412'}
                  bgColor={isDark ? '#331B14' : '#FFE7DF'}
                  subLabel="Sample"
                  onPress={() => strideAiRef.current?.open()}
                  reduceMotion={reduceMotion}
                  labelFontFamily={typography.fontFamilies.semiBold}
                  labelColor={colors.textPrimary}
                  subLabelColor={colors.textSecondary}
                />
              </View>

              {/* 4. Other Active Challenges & Groups Overview */}
              {otherActiveProjects.length > 0 && (
                <View style={styles.sectionContainer}>
                  <Text
                    style={[
                      styles.sectionHeading,
                      {
                        color: colors.textPrimary,
                        fontFamily: typography.fontFamilies.bold,
                      },
                    ]}
                    maxFontSizeMultiplier={1.2}
                  >
                    Other Active Challenges
                  </Text>

                  {otherActiveProjects.map((project, idx) => (
                    <FadeSlideIn key={project.id} index={idx + 1}>
                      <AppCard
                        style={styles.otherProjectCard}
                        onPress={() => router.push(`/projects/${project.id}`)}
                      >
                        <View style={styles.otherCardTopRow}>
                          <View
                            style={[
                              styles.categoryPillSmall,
                              {
                                backgroundColor: colors.surfaceTint,
                                borderColor: colors.border,
                                borderWidth: 1,
                              },
                            ]}
                          >
                            <Text style={[styles.categoryPillSmallText, { color: colors.textSecondary }]}>
                              {project.displayCategory.toUpperCase()} · {project.duration_days}-DAY
                            </Text>
                          </View>
                          {project.isLoggedToday ? (
                            <View style={styles.loggedSmallBadge}>
                              <Feather name="check" size={11} color={isDark ? colors.lime : '#2D6B10'} />
                              <Text
                                style={[
                                  styles.loggedSmallText,
                                  { color: isDark ? colors.lime : '#2D6B10' },
                                ]}
                              >
                                Logged today
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        <Text
                          style={[
                            styles.otherProjectTitle,
                            {
                              color: colors.textPrimary,
                              fontFamily: typography.fontFamilies.bold,
                            },
                          ]}
                          numberOfLines={1}
                        >
                          {project.name}
                        </Text>

                        <View style={styles.otherProgressRow}>
                          <Text style={[styles.otherDaysText, { color: colors.textSecondary }]}>
                            {project.daysLogged} of {project.duration_days} days
                          </Text>
                          <Text
                            style={[
                              styles.otherPctText,
                              {
                                color: colors.textPrimary,
                                fontFamily: typography.fontFamilies.bold,
                              },
                            ]}
                          >
                            {project.progressPct}%
                          </Text>
                        </View>

                        <SmoothProgressBar
                          progressPct={project.progressPct}
                          height={6}
                          borderRadius={3}
                          style={styles.progressTrackSlim}
                        />
                      </AppCard>
                    </FadeSlideIn>
                  ))}
                </View>
              )}

              {/* Challenge Groups Overview with 42x42dp Lilac squircle */}
              <View style={styles.sectionContainer}>
                <View style={styles.sectionHeaderRow}>
                  <Text
                    style={[
                      styles.sectionHeading,
                      {
                        color: colors.textPrimary,
                        fontFamily: typography.fontFamilies.bold,
                      },
                    ]}
                    maxFontSizeMultiplier={1.2}
                  >
                    Challenge Groups
                  </Text>
                  <Pressable
                    onPress={() => router.push('/groups')}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel="View All Challenge Groups"
                  >
                    <Text
                      style={[
                        styles.seeAllLink,
                        {
                          color: isDark ? colors.blue : '#2563EB',
                          fontFamily: typography.fontFamilies.semiBold,
                        },
                      ]}
                    >
                      See all
                    </Text>
                  </Pressable>
                </View>

                {groups.length === 0 ? (
                  <AppCard style={styles.emptyGroupsCard}>
                    <Text
                      style={[
                        styles.emptyGroupsTitle,
                        {
                          color: colors.textPrimary,
                          fontFamily: typography.fontFamilies.bold,
                        },
                      ]}
                      maxFontSizeMultiplier={1.2}
                    >
                      Sprint with peers
                    </Text>
                    <Text
                      style={[
                        typography.bodyS,
                        styles.emptyGroupsDesc,
                        { color: colors.textSecondary },
                      ]}
                      maxFontSizeMultiplier={1.2}
                    >
                      Join an accountability group or create one with an invite code to compare daily milestones.
                    </Text>
                    <View style={styles.emptyGroupsActions}>
                      <AppButton
                        title="+ Create Group"
                        variant="primary"
                        size="sm"
                        onPress={() => guardOfflineWrite(() => router.push('/groups/create'))}
                        style={styles.emptyGroupBtn}
                      />
                      <AppButton
                        title="Join with Code"
                        variant="secondary"
                        size="sm"
                        onPress={() => guardOfflineWrite(() => router.push('/groups/join'))}
                        style={styles.emptyGroupBtn}
                      />
                    </View>
                  </AppCard>
                ) : (
                  groups.slice(0, 3).map((grp) => {
                    const statusLabel =
                      grp.status === 'active'
                        ? 'Active'
                        : grp.status === 'upcoming'
                        ? 'Upcoming'
                        : grp.status === 'completed'
                        ? 'Completed'
                        : 'Closed';

                    return (
                      <AppCard
                        key={grp.group_id}
                        style={styles.groupOverviewCard}
                        onPress={() => router.push(`/groups/${grp.group_id}`)}
                      >
                        <View style={styles.groupCardContent}>
                          {/* 42x42dp Lilac soft-tinted squircle icon */}
                          <View
                            style={[
                              styles.groupIconSquircle,
                              { backgroundColor: colors.lilacSoft },
                            ]}
                          >
                            <Feather name="users" size={20} color={isDark ? colors.lilac : '#5B21B6'} />
                          </View>

                          <View style={styles.groupMainInfo}>
                            <View style={styles.groupTagsRow}>
                              <View
                                style={[
                                  styles.groupStatusPill,
                                  {
                                    backgroundColor: grp.status === 'active' ? colors.lime : colors.surfaceTint,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.groupStatusText,
                                    {
                                      color: grp.status === 'active' ? '#242424' : colors.textSecondary,
                                      fontFamily: typography.fontFamilies.semiBold,
                                    },
                                  ]}
                                >
                                  {statusLabel}
                                </Text>
                              </View>
                              {/* Member count pill in soft Lilac */}
                              <View style={[styles.memberPill, { backgroundColor: colors.lilacSoft }]}>
                                <Text style={[styles.memberPillText, { color: isDark ? colors.lilac : '#5B21B6' }]}>
                                  {grp.member_count}/10 members
                                </Text>
                              </View>
                            </View>

                            <Text
                              style={[
                                styles.groupNameText,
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

                            <View style={styles.groupMetaRow}>
                              <Feather name="calendar" size={12} color={colors.textTertiary} />
                              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                                {formatDisplayDate(grp.start_date)} – {formatDisplayDate(grp.end_date)} · {grp.duration_days}-Day
                              </Text>
                            </View>
                          </View>
                        </View>
                      </AppCard>
                    );
                  })
                )}
              </View>
            </>
          )}
        </ScrollView>
      </Animated.View>

      {/* Pinned 4-Tab Bottom Navigation */}
      <BottomNav activeTab="home" />

      {/* Stride AI Preview Modal (Triggered via Quick Action squircle ref; floating pill suppressed on Home) */}
      <StrideAiSidePill
        ref={strideAiRef}
        showFloatingPill={false}
        category={activeProjects[0]?.displayCategory}
        projectName={activeProjects[0]?.name}
      />

      {/* Offline Guard Themed Confirmation Modal */}
      <ConfirmModal
        visible={offlineAlertVisible}
        title="You're offline"
        description="Connect to the internet to log progress or manage challenges."
        confirmText="OK"
        cancelText="Dismiss"
        onConfirm={() => setOfflineAlertVisible(false)}
        onCancel={() => setOfflineAlertVisible(false)}
      />

      {/* Option A Branded Notification Pre-Prompt Modal */}
      <NotificationPromptModal
        visible={showPrePrompt}
        onEnable={handleEnableNotifications}
        onDismiss={handleDismissPrePrompt}
        isLoading={isPromptLoading}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  mainContentWrapper: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 20,
  },
  greetingContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    paddingTop: 4,
    marginBottom: -4,
  },
  greetingTimeText: {
    fontSize: 18,
    lineHeight: 26,
  },
  greetingDisplayName: {
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.5,
  },
  quoteCard: {
    borderRadius: 20,
    padding: 18,
    gap: 8,
  },
  quoteText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#242424',
  },
  quoteAuthor: {
    fontSize: 12,
    lineHeight: 16,
    color: 'rgba(36, 36, 36, 0.78)',
  },
  primarySprintCard: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    gap: 12,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  categoryPill: {
    alignSelf: 'flex-start',
    flexShrink: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  categoryPillText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  categoryPillSmall: {
    alignSelf: 'flex-start',
    flexShrink: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  categoryPillSmallText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  activePillBadge: {
    backgroundColor: '#C6F36B',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    flexShrink: 0,
  },
  activePillText: {
    color: '#242424',
    fontSize: 12,
    lineHeight: 16,
  },
  cardTitlePressable: {
    marginTop: -2,
  },
  primaryProjectTitle: {
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.4,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    marginRight: 12,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  progressPctText: {
    fontSize: 16,
    lineHeight: 20,
  },
  subCaptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  subCaptionText: {
    fontSize: 13,
    lineHeight: 18,
  },
  badgesInlineGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  coralUrgencyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  coralUrgencyText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  streakText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
  },
  ctaRow: {
    marginTop: 2,
  },
  windowNoticeBox: {
    padding: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  actionBtn: {
    width: '100%',
    height: 48,
    borderRadius: 14,
  },
  emptyPrimaryCard: {
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  emptyIconSquircle: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyCardTitle: {
    fontSize: 20,
    lineHeight: 26,
    textAlign: 'center',
  },
  emptyCardSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    maxWidth: 300,
  },
  quickActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  actionTilePressable: {
    flex: 1,
    alignItems: 'center',
    minHeight: 82,
    gap: 6,
  },
  actionTileSquircle: {
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTileLabel: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  actionTileSubLabel: {
    fontSize: 10,
    lineHeight: 14,
    textAlign: 'center',
    marginTop: -2,
  },
  sectionContainer: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionHeading: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  seeAllLink: {
    fontSize: 13,
    lineHeight: 18,
  },
  otherProjectCard: {
    borderRadius: 18,
    padding: 16,
    gap: 8,
  },
  otherCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  otherProjectTitle: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.3,
    flex: 1,
    marginRight: 8,
  },
  loggedSmallBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  loggedSmallText: {
    fontSize: 11,
    fontWeight: '700',
  },
  otherProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  otherDaysText: {
    fontSize: 12,
    lineHeight: 16,
  },
  otherPctText: {
    fontSize: 12,
    lineHeight: 16,
  },
  progressTrackSlim: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  emptyGroupsCard: {
    borderRadius: 18,
    padding: 18,
    gap: 8,
  },
  emptyGroupsTitle: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  emptyGroupsDesc: {
    lineHeight: 20,
  },
  emptyGroupsActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  emptyGroupBtn: {
    flex: 1,
  },
  groupOverviewCard: {
    borderRadius: 18,
    padding: 16,
  },
  groupCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  groupIconSquircle: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupMainInfo: {
    flex: 1,
    gap: 4,
  },
  groupTagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  groupStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  groupStatusText: {
    fontSize: 11,
    lineHeight: 14,
  },
  memberPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  memberPillText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
  groupNameText: {
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  groupMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    fontSize: 12,
    lineHeight: 16,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
});
