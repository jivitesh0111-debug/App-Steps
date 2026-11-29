/**
 * app/groups/create.tsx
 * Create Challenge Group screen for App Steps:
 * - Adheres strictly to App Steps Design Rules (Sections 1, 4, 5, 8, 11, 12, 15):
 *   - Themed canvas: colors.bg (#000000 Pure-Black Dark / #F5F5F0 Light).
 *   - Top header with >= 48x48dp back button (Feather arrow-left) and center title.
 *   - Lilac squircle (48x48dp, lilacSoft) with Feather users vector icon.
 *   - Clean AppCard sections for Group Details and Linked Project.
 *   - Dual sprint duration selector pills (15-Day and 30-Day) in Acid Lime.
 *   - Project linking (Create matching project or Select existing eligible project).
 *   - Primary CTA in Acid Lime (#C6F36B) with PlusJakartaSans_700Bold.
 *   - Zero emojis anywhere — crisp monochrome Feather vector icons only.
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
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../src/features/auth';
import { listUserProjects } from '../../src/features/projects';
import {
  getProjectTodayDate,
  addDays,
  formatDisplayDate,
} from '../../src/lib/date-utils';
import {
  createChallengeGroup,
  createAlignedProjectForGroup,
  getEligibleProjectsForGroup,
  listMyGroups,
  parseGroupError,
} from '../../src/services/groups.service';
import { getCachedData, setCachedData } from '../../src/lib/offlineCache';
import { AppButton, AppInput, AppCard, SegmentedPillControl } from '../../src/components/ui';
import { DatePickerField } from '../../src/components';
import { useTheme } from '../../src/context/ThemeContext';
import { useErrorScroll } from '../../src/hooks/useErrorScroll';
import { Project, ProjectCategory } from '../../src/types';

const CATEGORIES: { label: string; value: ProjectCategory }[] = [
  { label: 'Software / App', value: 'software' },
  { label: 'Open Source', value: 'open_source' },
  { label: 'Learning', value: 'learning' },
  { label: 'Design / Creative', value: 'design' },
  { label: 'Other', value: 'other' },
];

export default function CreateChallengeGroupScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const { colors, typography, isDark } = useTheme();

  const timezoneName = profile?.timezone_name || 'UTC';
  const todayDate = useMemo(() => getProjectTodayDate(timezoneName), [timezoneName]);
  const minStartDate = todayDate;
  const maxStartDate = useMemo(() => addDays(todayDate, 365), [todayDate]);

  // Group Form State
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [durationDays, setDurationDays] = useState<15 | 30>(15);
  const [startDate, setStartDate] = useState(todayDate);
  const [startDateError, setStartDateError] = useState<string | null>(null);

  // Existing Projects & Linking Mode
  const [userProjects, setUserProjects] = useState<Project[]>([]);
  const [linkedProjectIds, setLinkedProjectIds] = useState<string[]>([]);
  const [projectMode, setProjectMode] = useState<'create' | 'select'>('create');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  // Inline New Project Form State
  const [projectName, setProjectName] = useState('');
  const [projectNameError, setProjectNameError] = useState<string | null>(null);
  const [projectCategory, setProjectCategory] = useState<ProjectCategory>('software');
  const [customCategory, setCustomCategory] = useState('');
  const [customCategoryError, setCustomCategoryError] = useState<string | null>(null);
  const [projectDescription, setProjectDescription] = useState('');

  // Submission & Post-Creation State
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { scrollViewRef, registerErrorY, scrollToError } = useErrorScroll(errorMessage);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [createdGroup, setCreatedGroup] = useState<{
    groupId: string;
    inviteToken: string;
    inviteExpiresAt: string;
    groupName: string;
  } | null>(null);

  // Hydrate user projects & active linked groups from cache and Supabase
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

  // Compute eligible existing projects based on duration, remaining days (>= 70%), and unlinked status
  const eligibleProjects = useMemo(() => {
    return getEligibleProjectsForGroup(
      userProjects,
      startDate,
      durationDays,
      timezoneName,
      linkedProjectIds
    );
  }, [userProjects, startDate, durationDays, timezoneName, linkedProjectIds]);

  const resolvedProjectId =
    selectedProjectId && eligibleProjects.some((p) => p.id === selectedProjectId)
      ? selectedProjectId
      : eligibleProjects[0]?.id || null;

  const handleNameChange = (text: string) => {
    setName(text);
    if (nameError && text.trim().length >= 3 && text.trim().length <= 60) {
      setNameError(null);
    }
  };

  const handleStartDateChange = (date: string) => {
    setStartDate(date);
    if (startDateError && date >= minStartDate && date <= maxStartDate) {
      setStartDateError(null);
    }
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
        message: `Join my ${durationDays}-day challenge group "${name || createdGroup?.groupName}" on App Steps! Invite code: ${token}`,
        title: 'Join App Steps Challenge Group',
      });
    } catch {
      // User cancelled share dialog
    }
  };

  const handleCreate = async () => {
    setErrorMessage(null);
    setNameError(null);
    setStartDateError(null);
    setProjectNameError(null);
    setCustomCategoryError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 3) {
      setNameError('Group name must be at least 3 characters.');
      scrollToError();
      return;
    }
    if (trimmedName.length > 60) {
      setNameError('Group name must not exceed 60 characters.');
      scrollToError();
      return;
    }

    if (startDate < minStartDate) {
      setStartDateError('Start date cannot be in the past.');
      scrollToError();
      return;
    }

    let linkedProjectId = resolvedProjectId;

    if (projectMode === 'create') {
      const activeProjectName = projectName.trim() || trimmedName;
      if (activeProjectName.length < 1 || activeProjectName.length > 80) {
        setProjectNameError('Project name must be between 1 and 80 characters.');
        scrollToError();
        return;
      }
      if (projectCategory === 'other' && customCategory.trim().length < 2) {
        setCustomCategoryError('Please specify your custom category (at least 2 characters).');
        scrollToError();
        return;
      }
      linkedProjectId = null;
    } else {
      if (!linkedProjectId) {
        setErrorMessage('Please select an eligible project to link to this group.');
        scrollToError();
        return;
      }
    }

    if (!user?.id) {
      setErrorMessage('You must be signed in to create a challenge group.');
      scrollToError();
      return;
    }

    setIsLoading(true);

    try {
      // 1. Create matching project if in create mode
      if (projectMode === 'create') {
        const activeProjectName = projectName.trim() || trimmedName;
        const { project, error: projErr } = await createAlignedProjectForGroup({
          userId: user.id,
          name: activeProjectName,
          category: projectCategory,
          customCategory: projectCategory === 'other' ? customCategory.trim() : null,
          description: projectDescription.trim() || null,
          startDate,
          durationDays,
          timezoneName,
        });

        if (projErr || !project) {
          setErrorMessage(projErr || 'Failed to create matching project.');
          scrollToError();
          setIsLoading(false);
          return;
        }

        linkedProjectId = project.id;
      }

      if (!linkedProjectId) {
        setErrorMessage('Failed to resolve linked project.');
        scrollToError();
        setIsLoading(false);
        return;
      }

      // 2. Create challenge group via verified RPC
      const { data, error: groupErr } = await createChallengeGroup({
        name: trimmedName,
        description: description.trim() || null,
        durationDays,
        startDate,
        timezoneName,
        projectId: linkedProjectId,
      });

      if (groupErr || !data) {
        setErrorMessage(groupErr || 'Failed to create challenge group.');
        scrollToError();
        setIsLoading(false);
        return;
      }

      // Display success view with one-time invite token
      setCreatedGroup({
        groupId: data.group_id,
        inviteToken: data.invite_token,
        inviteExpiresAt: data.invite_expires_at,
        groupName: trimmedName,
      });
      setIsLoading(false);
    } catch (err: unknown) {
      setErrorMessage(parseGroupError(err));
      scrollToError();
      setIsLoading(false);
    }
  };

  // Render Post-Creation Success View
  if (createdGroup) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ScrollView contentContainerStyle={styles.successScrollContent}>
          <AppCard style={styles.successCard}>
            <View style={[styles.successIconBadge, { backgroundColor: colors.limeSoft }]}>
              <Feather name="check-circle" size={36} color={colors.lime} />
            </View>

            <Text
              style={[
                styles.successTitle,
                { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Group Created!
            </Text>
            <Text
              style={[
                styles.successSubtitle,
                { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Your {durationDays}-day challenge group &ldquo;{createdGroup.groupName}&rdquo; is ready.
            </Text>

            <View
              style={[
                styles.inviteBox,
                { backgroundColor: colors.surfaceTint, borderColor: colors.border },
              ]}
            >
              <Text
                style={[
                  styles.inviteBoxLabel,
                  { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                ONE-TIME INVITE CODE
              </Text>
              <Text
                style={[
                  styles.inviteTokenText,
                  { color: colors.textPrimary },
                ]}
                selectable={true}
                maxFontSizeMultiplier={1.3}
              >
                {createdGroup.inviteToken}
              </Text>
              <View style={styles.inviteButtonRow}>
                <View style={styles.inviteButtonFlex}>
                  <AppButton
                    title={copiedInvite ? 'Copied' : 'Copy Code'}
                    variant={copiedInvite ? 'primary' : 'secondary'}
                    size="sm"
                    leftIcon={
                      <Feather
                        name={copiedInvite ? 'check' : 'copy'}
                        size={15}
                        color={copiedInvite ? '#242424' : colors.textPrimary}
                      />
                    }
                    onPress={() => handleCopyInviteCode(createdGroup.inviteToken)}
                  />
                </View>

                <View style={styles.inviteButtonFlex}>
                  <AppButton
                    title="Share Invite"
                    variant="secondary"
                    size="sm"
                    leftIcon={<Feather name="share-2" size={15} color={colors.textPrimary} />}
                    onPress={() => handleShareInvite(createdGroup.inviteToken)}
                  />
                </View>
              </View>
            </View>

            <View
              style={[
                styles.infoBanner,
                { backgroundColor: colors.surfaceTint, borderColor: colors.border },
              ]}
            >
              <Feather name="info" size={16} color={colors.blue} style={styles.infoBannerIcon} />
              <Text
                style={[
                  styles.infoBannerText,
                  { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                Share this 64-character invite code with peers. They can paste it on the &ldquo;Join with Code&rdquo; screen to join your challenge. The code expires when the sprint starts ({formatDisplayDate(startDate)}).
              </Text>
            </View>

            <View style={styles.successActions}>
              <AppButton
                title="Go to Group & Leaderboard"
                variant="primary"
                size="lg"
                onPress={() => router.replace(`/groups/${createdGroup.groupId}`)}
              />
              <AppButton
                title="Return to Dashboard"
                variant="secondary"
                size="lg"
                onPress={() => router.replace('/')}
              />
            </View>
          </AppCard>
        </ScrollView>
      </SafeAreaView>
    );
  }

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
            Create Group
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
              <Feather name="users" size={24} color={isDark ? colors.lilac : '#7C3AED'} />
            </View>
            <View style={styles.heroTextWrap}>
              <Text
                style={[
                  styles.heroTitle,
                  { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                Create Challenge Group
              </Text>
              <Text
                style={[
                  styles.heroSubtitle,
                  { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                Form a private challenge group, recruit peers with an invite code, and compare daily progress on a shared leaderboard.
              </Text>
            </View>
          </View>

          {/* Error Banner */}
          {errorMessage ? (
            <View
              onLayout={registerErrorY}
              style={[
                styles.errorBanner,
                { backgroundColor: colors.coralSoft, borderColor: colors.coral },
              ]}
            >
              <Feather name="alert-circle" size={18} color={colors.coral} />
              <Text
                style={[
                  styles.errorBannerText,
                  { color: colors.coral, fontFamily: typography.fontFamilies.medium },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {/* Section: Group Info */}
          <View style={styles.sectionBlock}>
            <Text
              style={[
                styles.sectionTitle,
                { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              1. Group Details
            </Text>

            <View style={styles.fieldGroup}>
              <AppInput
                label="Group Name *"
                placeholder="e.g. November Ship Sprint"
                value={name}
                onChangeText={handleNameChange}
                error={nameError}
                helperText="3 to 60 characters. Visible to all members."
                focusAccent="blue"
              />
            </View>

            <View style={styles.fieldGroup}>
              <AppInput
                label="Description (Optional)"
                placeholder="What are we building or committing to achieve together?"
                value={description}
                onChangeText={setDescription}
                multiline
                numberOfLines={3}
                helperText="Describe group goals, guidelines, or daily standards."
                focusAccent="blue"
              />
            </View>

            {/* Duration Selector */}
            <View style={styles.fieldGroup}>
              <Text
                style={[
                  styles.fieldLabel,
                  { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                Challenge Duration <Text style={{ color: colors.coral }}>*</Text>
              </Text>
              <View style={styles.durationToggleRow}>
                <TouchableOpacity
                  style={[
                    styles.durationToggleBtn,
                    {
                      backgroundColor: durationDays === 15 ? colors.limeSoft : colors.surfaceTint,
                      borderColor: durationDays === 15 ? colors.lime : colors.border,
                    },
                  ]}
                  onPress={() => setDurationDays(15)}
                  accessibilityRole="button"
                  accessibilityLabel="15 Days duration"
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.durationToggleBtnText,
                      {
                        color: durationDays === 15 ? colors.textPrimary : colors.textSecondary,
                        fontFamily: typography.fontFamilies.bold,
                      },
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    15 Days
                  </Text>
                  <Text
                    style={[
                      styles.durationToggleSub,
                      {
                        color: durationDays === 15 ? (isDark ? colors.lime : '#3E6B00') : colors.textTertiary,
                        fontFamily: typography.fontFamilies.medium,
                      },
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    Focused sprint
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.durationToggleBtn,
                    {
                      backgroundColor: durationDays === 30 ? colors.limeSoft : colors.surfaceTint,
                      borderColor: durationDays === 30 ? colors.lime : colors.border,
                    },
                  ]}
                  onPress={() => setDurationDays(30)}
                  accessibilityRole="button"
                  accessibilityLabel="30 Days duration"
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.durationToggleBtnText,
                      {
                        color: durationDays === 30 ? colors.textPrimary : colors.textSecondary,
                        fontFamily: typography.fontFamilies.bold,
                      },
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    30 Days
                  </Text>
                  <Text
                    style={[
                      styles.durationToggleSub,
                      {
                        color: durationDays === 30 ? (isDark ? colors.lime : '#3E6B00') : colors.textTertiary,
                        fontFamily: typography.fontFamilies.medium,
                      },
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    Deep habit builder
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Start Date Picker */}
            <DatePickerField
              label="Group Start Date"
              value={startDate}
              onChange={handleStartDateChange}
              minDate={minStartDate}
              maxDate={maxStartDate}
              timezone={timezoneName}
              required
              error={startDateError}
              helperText={`Challenge starts in timezone ${timezoneName}. Can be today or in the future.`}
            />
          </View>

          {/* Section: Linked Project */}
          <View style={[styles.sectionBlock, styles.sectionBlockBordered, { borderTopColor: colors.border }]}>
            <Text
              style={[
                styles.sectionTitle,
                { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              2. Your Linked Project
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

            {/* Project Mode Draggable Animated Pill Toggle */}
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
                <View style={styles.fieldGroup}>
                  <AppInput
                    label="Project Name *"
                    placeholder={name ? `My ${name} Work` : 'e.g. Build Mobile App Feature'}
                    value={projectName}
                    onChangeText={setProjectName}
                    error={projectNameError}
                    helperText="Defaults to your group name if left blank."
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
                  <View style={styles.fieldGroup}>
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
                    label="Personal Scope / Outcome (Optional)"
                    placeholder="What will you specifically complete during this sprint?"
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
                    Locked to group settings: <Text style={{ color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }}>{durationDays} Days</Text>, starting <Text style={{ color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }}>{formatDisplayDate(startDate)}</Text> ({timezoneName}).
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
                      No Eligible Projects Found
                    </Text>
                    <Text
                      style={[
                        styles.noEligibleText,
                        { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      You don&rsquo;t have an active project with at least {Math.ceil(durationDays * 0.7)} days remaining for this {durationDays}-day sprint. Switch to Create New Project to create one now.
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
          </View>

          {/* Submit Button */}
          <View style={styles.submitSection}>
            <AppButton
              title={isLoading ? 'Creating Challenge Group...' : 'Create Challenge Group'}
              variant="primary"
              size="lg"
              onPress={handleCreate}
              isLoading={isLoading}
            />
          </View>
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
  successScrollContent: {
    padding: 16,
    paddingBottom: 40,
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
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginHorizontal: 24,
    marginBottom: 8,
    gap: 10,
  },
  errorBannerText: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  sectionBlock: {
    paddingHorizontal: 24,
    paddingVertical: 20,
    gap: 16,
  },
  sectionBlockBordered: {
    borderTopWidth: 1,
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
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    lineHeight: 18,
  },
  durationToggleRow: {
    flexDirection: 'row',
    gap: 12,
  },
  durationToggleBtn: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
  },
  durationToggleBtnText: {
    fontSize: 16,
    lineHeight: 20,
  },
  durationToggleSub: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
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
  submitSection: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 40,
  },
  // Success View Styles
  successCard: {
    padding: 24,
    borderRadius: 24,
    alignItems: 'center',
    gap: 16,
  },
  successIconBadge: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  successTitle: {
    fontSize: 24,
    lineHeight: 30,
    textAlign: 'center',
  },
  successSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: -8,
  },
  inviteBox: {
    width: '100%',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 10,
  },
  inviteBoxLabel: {
    fontSize: 10,
    letterSpacing: 1,
  },
  inviteTokenText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  inviteButtonRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 4,
  },
  inviteButtonFlex: {
    flex: 1,
    minWidth: 0,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    width: '100%',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  infoBannerIcon: {
    marginTop: 2,
  },
  infoBannerText: {
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  successActions: {
    width: '100%',
    gap: 10,
    marginTop: 8,
  },
});
