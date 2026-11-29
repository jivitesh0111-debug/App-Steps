/**
 * app/groups/join.tsx
 * Join Challenge Group screen for App Steps:
 * - Adheres strictly to App Steps Design Rules (Sections 1, 4, 5, 8, 11, 12, 15):
 *   - Themed canvas: colors.bg (#000000 Pure-Black Dark / #F5F5F0 Light).
 *   - Top header with >= 48x48dp back button (Feather arrow-left) and center title.
 *   - Lilac squircle (48x48dp, lilacSoft) with Feather user-plus vector icon.
 *   - Invite code AppInput with Code Blue focus border and preview resolution.
 *   - Preview Group Card with real sprint window, member count, and zero emojis.
 *   - Dual project linking modes (Create matching project or Select existing eligible project).
 *   - Primary CTA in Acid Lime (#C6F36B) with PlusJakartaSans_700Bold.
 *   - Zero emojis anywhere — crisp monochrome/accent Feather vector icons only.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../src/features/auth';
import { listUserProjects } from '../../src/features/projects';
import { formatDisplayDate } from '../../src/lib/date-utils';
import {
  previewGroupInvite,
  joinChallengeGroup,
  createAlignedProjectForGroup,
  getEligibleProjectsForGroup,
  listMyGroups,
  parseGroupError,
} from '../../src/services/groups.service';
import { getCachedData, setCachedData } from '../../src/lib/offlineCache';
import { AppButton, AppInput, SegmentedPillControl } from '../../src/components/ui';
import { useTheme } from '../../src/context/ThemeContext';
import { useErrorScroll } from '../../src/hooks/useErrorScroll';
import { sendGroupPushNotification } from '../../src/lib/notifications';
import { Project, ProjectCategory, GroupInvitePreview } from '../../src/types';

const CATEGORIES: { label: string; value: ProjectCategory }[] = [
  { label: 'Software / App', value: 'software' },
  { label: 'Open Source', value: 'open_source' },
  { label: 'Learning', value: 'learning' },
  { label: 'Design / Creative', value: 'design' },
  { label: 'Other', value: 'other' },
];

export default function JoinChallengeGroupScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { colors, typography, isDark } = useTheme();

  // Invite Token & Preview State
  const [tokenInput, setTokenInput] = useState('');
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<GroupInvitePreview | null>(null);

  // User Projects & Linking Mode
  const [userProjects, setUserProjects] = useState<Project[]>([]);
  const [linkedProjectIds, setLinkedProjectIds] = useState<string[]>([]);
  const [projectMode, setProjectMode] = useState<'create' | 'select'>('create');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  // New Matching Project Form State
  const [projectName, setProjectName] = useState('');
  const [projectNameError, setProjectNameError] = useState<string | null>(null);
  const [projectCategory, setProjectCategory] = useState<ProjectCategory>('software');
  const [customCategory, setCustomCategory] = useState('');
  const [customCategoryError, setCustomCategoryError] = useState<string | null>(null);
  const [projectDescription, setProjectDescription] = useState('');

  // Joining Submission State
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const activeError = joinError || previewError || projectNameError || customCategoryError;
  const { scrollViewRef, registerErrorY, scrollToError } = useErrorScroll(activeError);

  // Fetch user projects & active linked groups from cache and Supabase
  useEffect(() => {
    let ignore = false;
    async function loadProjectsAndGroups() {
      if (user?.id) {
        try {
          const cached = await getCachedData<{ projects: Project[] } | Project[]>(`projects_${user.id}`);
          const cachedList = Array.isArray(cached?.data) ? cached.data : cached?.data?.projects;
          if (cachedList && cachedList.length > 0 && !ignore) {
            setUserProjects(cachedList);
          } else {
            const dashCached = await getCachedData<{ projects: Project[] }>(`dashboard_${user.id}`);
            if (dashCached?.data?.projects?.length && !ignore) {
              setUserProjects(dashCached.data.projects);
            }
          }
        } catch {
          // Ignore cache read errors
        }
      }

      try {
        const [{ projects }, { groups: myGroups }] = await Promise.all([
          listUserProjects(),
          listMyGroups(),
        ]);

        if (!ignore) {
          if (projects && projects.length > 0) {
            setUserProjects(projects);
            if (user?.id) {
              setCachedData(`projects_${user.id}`, projects).catch(() => {});
            }
          }
          const linked = (myGroups || [])
            .filter((g) => g.status === 'waiting' || g.status === 'upcoming' || g.status === 'active')
            .map((g) => g.my_project_id)
            .filter(Boolean) as string[];
          setLinkedProjectIds(linked);
        }
      } catch {
        // Fall back to existing cached projects
      }
    }
    loadProjectsAndGroups();
    return () => {
      ignore = true;
    };
  }, [user?.id]);

  // Compute eligible existing projects once preview is loaded (matching duration, remaining days >= 70%)
  const eligibleProjects = useMemo(() => {
    if (!previewData) return [];
    return getEligibleProjectsForGroup(
      userProjects,
      previewData.start_date,
      previewData.duration_days,
      previewData.timezone_name,
      linkedProjectIds
    );
  }, [userProjects, previewData, linkedProjectIds]);

  const resolvedProjectId = selectedProjectId || eligibleProjects[0]?.id || null;

  const handlePreview = async () => {
    const cleanToken = tokenInput.trim();
    if (!cleanToken) {
      setPreviewError('Please paste or type an invite code.');
      scrollToError('tokenInput');
      return;
    }

    setPreviewError(null);
    setJoinError(null);
    setIsPreviewing(true);

    try {
      const { preview, error } = await previewGroupInvite(cleanToken);
      if (error || !preview) {
        setPreviewError(error || 'Failed to resolve group invite.');
        scrollToError('tokenInput');
        setPreviewData(null);
      } else {
        setPreviewData(preview);
        setProjectName(`My ${preview.name} Work`);
      }
    } catch (err: unknown) {
      setPreviewError(parseGroupError(err));
      scrollToError('tokenInput');
      setPreviewData(null);
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleJoin = async () => {
    if (!previewData) return;
    setJoinError(null);
    setProjectNameError(null);
    setCustomCategoryError(null);

    let linkedProjectId = resolvedProjectId;

    if (projectMode === 'create') {
      const activeProjectName = projectName.trim();
      if (activeProjectName.length < 1 || activeProjectName.length > 80) {
        setProjectNameError('Project name must be between 1 and 80 characters.');
        scrollToError('projectName');
        return;
      }
      if (projectCategory === 'other' && customCategory.trim().length < 2) {
        setCustomCategoryError('Please specify your custom category (at least 2 characters).');
        scrollToError('customCategory');
        return;
      }
      linkedProjectId = null;
    } else {
      if (!linkedProjectId) {
        setJoinError('Please select an eligible project to link to this group.');
        scrollToError('joinError');
        return;
      }
    }

    if (!user?.id) {
      setJoinError('You must be signed in to join a challenge group.');
      scrollToError('joinError');
      return;
    }

    setIsJoining(true);

    try {
      // 1. Create matching project if in create mode
      if (projectMode === 'create') {
        const { project, error: projErr } = await createAlignedProjectForGroup({
          userId: user.id,
          name: projectName.trim(),
          category: projectCategory,
          customCategory: projectCategory === 'other' ? customCategory.trim() : null,
          description: projectDescription.trim() || null,
          startDate: previewData.start_date,
          durationDays: previewData.duration_days as 15 | 30,
          timezoneName: previewData.timezone_name,
        });

        if (projErr || !project) {
          setJoinError(projErr || 'Failed to create matching project.');
          scrollToError('joinError');
          setIsJoining(false);
          return;
        }

        linkedProjectId = project.id;
      }

      if (!linkedProjectId) {
        setJoinError('Failed to resolve linked project.');
        scrollToError('joinError');
        setIsJoining(false);
        return;
      }

      // 2. Call join RPC
      const { data, error: groupErr } = await joinChallengeGroup(
        tokenInput.trim(),
        linkedProjectId
      );

      if (groupErr || !data?.success) {
        setJoinError(groupErr || 'Failed to join challenge group.');
        scrollToError('joinError');
        setIsJoining(false);
        return;
      }

      // Fire-and-forget push notification to other lobby members
      sendGroupPushNotification({
        groupId: data.group_id,
        eventType: 'member_joined',
      }).catch(() => {});

      // Navigate to joined group screen
      router.replace(`/groups/${data.group_id}`);
    } catch (err: unknown) {
      setJoinError(parseGroupError(err));
      scrollToError('joinError');
      setIsJoining(false);
    }
  };

  const isGroupFull =
    previewData && previewData.current_members >= previewData.max_members;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoid}
      >
        {/* Top Header */}
        <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Cancel and go back"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather name="arrow-left" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text
            style={[
              styles.screenHeaderTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
          >
            Join Group
          </Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Hero Section */}
          <View style={styles.heroRow}>
            <View style={[styles.heroSquircle, { backgroundColor: colors.lilacSoft }]}>
              <Feather name="user-plus" size={24} color={isDark ? colors.lilac : '#7C3AED'} />
            </View>
            <View style={styles.heroTextWrap}>
              <Text
                style={[
                  styles.heroTitle,
                  { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                Join Challenge Group
              </Text>
              <Text
                style={[
                  styles.heroSubtitle,
                  { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                Have an invite code? Paste it below to preview the challenge group and link your personal project.
              </Text>
            </View>
          </View>

          {/* Token Input Section */}
          <View onLayout={registerErrorY('tokenInput')} style={styles.sectionBlock}>
            <View style={styles.fieldGroup}>
              <AppInput
                label="Invite Code"
                placeholder="Paste 64-character invite token..."
                value={tokenInput}
                onChangeText={(text) => {
                  setTokenInput(text);
                  if (previewError) setPreviewError(null);
                  if (previewData) setPreviewData(null);
                }}
                error={previewError}
                autoCapitalize="none"
                autoCorrect={false}
                helperText="Invite tokens are generated by the challenge group owner."
                focusAccent="blue"
                style={styles.monospaceInput}
              />
            </View>

            <AppButton
              title={isPreviewing ? 'Verifying Invite...' : 'Preview Group'}
              variant="secondary"
              size="md"
              onPress={handlePreview}
              disabled={isPreviewing || tokenInput.trim().length === 0}
              isLoading={isPreviewing}
            />
          </View>

          {/* Preview Loading Indicator */}
          {isPreviewing ? (
            <View style={styles.centerLoading}>
              <ActivityIndicator size="small" color={colors.textPrimary} />
              <Text
                style={[
                  styles.centerLoadingText,
                  { color: colors.textSecondary, fontFamily: typography.fontFamilies.medium },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                Resolving challenge details...
              </Text>
            </View>
          ) : null}

          {/* Resolved Group Preview Card */}
          {previewData ? (
            <>
              <View style={[styles.sectionBlock, styles.sectionBlockBordered, { borderTopColor: colors.border }]}>
                <View style={styles.previewHeaderRow}>
                  <View style={[styles.statusBadgeUpcoming, { backgroundColor: colors.limeSoft }]}>
                    <Text
                      style={[
                        styles.statusBadgeUpcomingText,
                        { color: isDark ? colors.lime : '#3E6B00', fontFamily: typography.fontFamilies.bold },
                      ]}
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.3}
                    >
                      UPCOMING SPRINT
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.durationBadge,
                      { color: colors.textSecondary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.3}
                  >
                    {previewData.duration_days}-Day Sprint
                  </Text>
                </View>

                <Text
                  style={[
                    styles.groupName,
                    { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                  ]}
                  maxFontSizeMultiplier={1.3}
                >
                  {previewData.name}
                </Text>

                {previewData.description ? (
                  <Text
                    style={[
                      styles.groupDesc,
                      { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    {previewData.description}
                  </Text>
                ) : null}

                <View
                  style={[
                    styles.metaGrid,
                    { backgroundColor: colors.surfaceTint, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.metaItem}>
                    <Text
                      style={[
                        styles.metaLabel,
                        { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      START DATE
                    </Text>
                    <Text
                      style={[
                        styles.metaValue,
                        { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      {formatDisplayDate(previewData.start_date)}
                    </Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text
                      style={[
                        styles.metaLabel,
                        { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      END DATE
                    </Text>
                    <Text
                      style={[
                        styles.metaValue,
                        { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      {formatDisplayDate(previewData.end_date)}
                    </Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text
                      style={[
                        styles.metaLabel,
                        { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      TIMEZONE
                    </Text>
                    <Text
                      style={[
                        styles.metaValue,
                        { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      {previewData.timezone_name}
                    </Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text
                      style={[
                        styles.metaLabel,
                        { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      MEMBERS
                    </Text>
                    <Text
                      style={[
                        styles.metaValue,
                        { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      {previewData.current_members} / {previewData.max_members}
                    </Text>
                  </View>
                </View>

                {isGroupFull ? (
                  <View
                    style={[
                      styles.warningBox,
                      { backgroundColor: colors.coralSoft, borderColor: colors.coral },
                    ]}
                  >
                    <Feather name="alert-circle" size={16} color={colors.coral} style={{ marginRight: 8 }} />
                    <Text
                      style={[
                        styles.warningBoxText,
                        { color: colors.coral, fontFamily: typography.fontFamilies.medium },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      This challenge group is full ({previewData.max_members}/{previewData.max_members} members). No more members can join.
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* Project Linking Section (Only shown if group is open) */}
              {!isGroupFull ? (
                <View style={[styles.sectionBlock, styles.sectionBlockBordered, { borderTopColor: colors.border }]}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    Link Your Challenge Project
                  </Text>
                  <Text
                    style={[
                      styles.sectionDesc,
                      { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    All members start at 0% when the group begins &mdash; only daily logs recorded within the group&rsquo;s sprint dates count toward the leaderboard.
                  </Text>

                  {/* Mode Draggable Animated Pill Toggle */}
                  <SegmentedPillControl
                    options={[
                      { value: 'create', label: 'New Project' },
                      { value: 'select', label: `Existing (${eligibleProjects.length})` },
                    ]}
                    value={projectMode}
                    onChange={setProjectMode}
                    accessibilityLabel="Select project linking mode"
                  />

                  {projectMode === 'create' ? (
                    <View style={styles.inlineProjectForm}>
                      <View onLayout={registerErrorY('projectName')} style={styles.fieldGroup}>
                        <AppInput
                          label="Project Name *"
                          placeholder="e.g. My Sprint Focus"
                          value={projectName}
                          onChangeText={setProjectName}
                          error={projectNameError}
                          helperText="The project where you will record your daily steps."
                          focusAccent="blue"
                        />
                      </View>

                      {/* Category Picker */}
                      <View style={styles.fieldGroup}>
                        <Text
                          style={[
                            styles.fieldLabel,
                            { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                          ]}
                          maxFontSizeMultiplier={1.3}
                        >
                          Category <Text style={{ color: colors.coral }}>*</Text>
                        </Text>
                        <View style={styles.categoryPillsRow}>
                          {CATEGORIES.map((cat) => {
                            const isActive = projectCategory === cat.value;
                            return (
                              <TouchableOpacity
                                key={cat.value}
                                style={[
                                  styles.categoryPill,
                                  {
                                    backgroundColor: isActive ? colors.lilacSoft : colors.surfaceTint,
                                    borderColor: isActive ? colors.lilac : colors.border,
                                  },
                                ]}
                                onPress={() => setProjectCategory(cat.value)}
                                accessibilityRole="button"
                                accessibilityLabel={cat.label}
                                activeOpacity={0.8}
                              >
                                <Text
                                  style={[
                                    styles.categoryPillText,
                                    {
                                      color: isActive
                                        ? (isDark ? colors.lilac : '#6D28D9')
                                        : colors.textSecondary,
                                      fontFamily: isActive ? typography.fontFamilies.bold : typography.fontFamilies.medium,
                                    },
                                  ]}
                                  maxFontSizeMultiplier={1.3}
                                >
                                  {cat.label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </View>

                      {projectCategory === 'other' ? (
                        <View onLayout={registerErrorY('customCategory')} style={styles.fieldGroup}>
                          <AppInput
                            label="Custom Category Name *"
                            placeholder="e.g. Writing, Fitness, Music"
                            value={customCategory}
                            onChangeText={setCustomCategory}
                            error={customCategoryError}
                            focusAccent="blue"
                          />
                        </View>
                      ) : null}

                      <View style={styles.fieldGroup}>
                        <AppInput
                          label="Personal Goal / Scope (Optional)"
                          placeholder="What will you specifically complete?"
                          value={projectDescription}
                          onChangeText={setProjectDescription}
                          multiline
                          numberOfLines={2}
                          focusAccent="blue"
                        />
                      </View>

                      <View
                        style={[
                          styles.alignedNoticeBox,
                          { backgroundColor: colors.surfaceTint, borderColor: colors.border },
                        ]}
                      >
                        <Feather name="lock" size={14} color={colors.blue} style={{ marginRight: 8 }} />
                        <Text
                          style={[
                            styles.alignedNoticeText,
                            { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
                          ]}
                          maxFontSizeMultiplier={1.3}
                        >
                          Automatically locked to group window: <Text style={{ color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }}>{previewData.duration_days} Days</Text>, starting <Text style={{ color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }}>{formatDisplayDate(previewData.start_date)}</Text> ({previewData.timezone_name}).
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.existingProjectsList}>
                      {eligibleProjects.length === 0 ? (
                        <View
                          style={[
                            styles.noEligibleBox,
                            { backgroundColor: colors.surfaceTint, borderColor: colors.border },
                          ]}
                        >
                          <Feather name="folder" size={28} color={colors.textTertiary} style={{ marginBottom: 8 }} />
                          <Text
                            style={[
                              styles.noEligibleTitle,
                              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                            ]}
                            maxFontSizeMultiplier={1.3}
                          >
                            No Matching Active Projects
                          </Text>
                          <Text
                            style={[
                              styles.noEligibleText,
                              { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
                            ]}
                            maxFontSizeMultiplier={1.3}
                          >
                            No active {previewData.duration_days}-day projects with at least {Math.ceil(previewData.duration_days * 0.7)} days remaining found. Switch to Create New Project to create one now.
                          </Text>
                          <AppButton
                            title="Switch to Create New Project"
                            variant="secondary"
                            size="sm"
                            onPress={() => setProjectMode('create')}
                          />
                        </View>
                      ) : (
                        eligibleProjects.map((p) => {
                          const isSelected = resolvedProjectId === p.id;
                          return (
                            <TouchableOpacity
                              key={p.id}
                              style={[
                                styles.projectSelectCard,
                                {
                                  backgroundColor: isSelected ? colors.limeSoft : colors.surfaceTint,
                                  borderColor: isSelected ? colors.lime : colors.border,
                                },
                              ]}
                              onPress={() => setSelectedProjectId(p.id)}
                              accessibilityRole="radio"
                              accessibilityState={{ selected: isSelected }}
                              activeOpacity={0.8}
                            >
                              <View
                                style={[
                                  styles.projectSelectRadio,
                                  { borderColor: isSelected ? colors.lime : colors.border },
                                ]}
                              >
                                {isSelected && (
                                  <View
                                    style={[
                                      styles.radioCircleActive,
                                      { backgroundColor: colors.lime },
                                    ]}
                                  />
                                )}
                              </View>
                              <View style={styles.projectSelectInfo}>
                                <View style={styles.projectSelectHeaderRow}>
                                  <Text
                                    style={[
                                      styles.projectSelectTitle,
                                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                                    ]}
                                    numberOfLines={1}
                                    maxFontSizeMultiplier={1.3}
                                  >
                                    {p.name}
                                  </Text>
                                  <View style={[styles.durationPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                                    <Text style={[styles.durationPillText, { color: colors.textSecondary, fontFamily: typography.fontFamilies.semiBold }]} numberOfLines={1}>
                                      {p.duration_days}d
                                    </Text>
                                  </View>
                                </View>
                                <Text
                                  style={[
                                    styles.projectSelectMeta,
                                    { color: colors.textSecondary, fontFamily: typography.fontFamilies.medium },
                                  ]}
                                  numberOfLines={1}
                                  maxFontSizeMultiplier={1.3}
                                >
                                  {p.category.toUpperCase()} • Started {formatDisplayDate(p.start_date)}
                                </Text>
                              </View>
                            </TouchableOpacity>
                          );
                        })
                      )}
                    </View>
                  )}

                  {joinError ? (
                    <View
                      onLayout={registerErrorY('joinError')}
                      style={[
                        styles.joinErrorBanner,
                        { backgroundColor: colors.coralSoft, borderColor: colors.coral },
                      ]}
                    >
                      <Feather name="alert-circle" size={16} color={colors.coral} style={{ marginRight: 8 }} />
                      <Text
                        style={[
                          styles.joinErrorText,
                          { color: colors.coral, fontFamily: typography.fontFamilies.medium },
                        ]}
                        maxFontSizeMultiplier={1.3}
                      >
                        {joinError}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.joinActionWrap}>
                    <AppButton
                      title={isJoining ? 'Joining Group...' : 'Join Challenge Group'}
                      variant="primary"
                      size="lg"
                      onPress={handleJoin}
                      isLoading={isJoining}
                      disabled={isJoining}
                    />
                  </View>
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  keyboardAvoid: {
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
    justifyContent: 'center',
    alignItems: 'center',
  },
  screenHeaderTitle: {
    fontSize: 17,
    lineHeight: 22,
    textAlign: 'center',
  },
  headerSpacer: {
    width: 48,
  },
  scrollContent: {
    paddingVertical: 12,
    gap: 0,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 16,
  },
  heroSquircle: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  heroTextWrap: {
    flex: 1,
  },
  heroTitle: {
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  heroSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  sectionBlock: {
    paddingHorizontal: 24,
    paddingVertical: 20,
    gap: 16,
  },
  sectionBlockBordered: {
    borderTopWidth: 1,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    lineHeight: 18,
  },
  monospaceInput: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
  },
  centerLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 10,
  },
  centerLoadingText: {
    fontSize: 13,
    lineHeight: 18,
  },
  previewHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusBadgeUpcoming: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusBadgeUpcomingText: {
    fontSize: 10,
    letterSpacing: 0.5,
  },
  durationBadge: {
    fontSize: 12,
    lineHeight: 16,
  },
  groupName: {
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.4,
  },
  groupDesc: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: -6,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  metaItem: {
    flex: 1,
    minWidth: '40%',
  },
  metaLabel: {
    fontSize: 10,
    letterSpacing: 0.6,
  },
  metaValue: {
    fontSize: 13,
    lineHeight: 17,
    marginTop: 2,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  warningBoxText: {
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  sectionTitle: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  sectionDesc: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: -8,
  },
  projectModeTabs: {
    flexDirection: 'row',
    borderRadius: 999,
    padding: 4,
    borderWidth: 1,
  },
  projectModeTab: {
    flex: 1,
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  projectModeTabActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  projectModeTabText: {
    fontSize: 13,
    lineHeight: 18,
  },
  inlineProjectForm: {
    gap: 12,
  },
  categoryPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  categoryPillText: {
    fontSize: 12,
    lineHeight: 16,
  },
  alignedNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  alignedNoticeText: {
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  existingProjectsList: {
    gap: 10,
  },
  noEligibleBox: {
    padding: 18,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  noEligibleTitle: {
    fontSize: 15,
    lineHeight: 20,
    marginBottom: 4,
  },
  noEligibleText: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginBottom: 14,
  },
  projectSelectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 12,
  },
  projectSelectRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleActive: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  projectSelectInfo: {
    flex: 1,
    gap: 2,
  },
  projectSelectHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  durationPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  durationPillText: {
    fontSize: 11,
    lineHeight: 15,
  },
  projectSelectTitle: {
    fontSize: 14,
    lineHeight: 18,
  },
  projectSelectMeta: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  joinErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  joinErrorText: {
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  joinActionWrap: {
    marginTop: 4,
  },
});
