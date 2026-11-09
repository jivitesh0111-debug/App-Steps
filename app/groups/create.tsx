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
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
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
  parseGroupError,
} from '../../src/services/groups.service';
import { Button, Input } from '../../src/components/ui';
import { DatePickerField } from '../../src/components';
import { theme } from '../../src/theme';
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

  const timezoneName = profile?.timezone_name || 'UTC';
  const todayDate = useMemo(() => getProjectTodayDate(timezoneName), [timezoneName]);
  const minStartDate = useMemo(() => addDays(todayDate, 1), [todayDate]);
  const maxStartDate = useMemo(() => addDays(todayDate, 365), [todayDate]);

  // Group Form State
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [durationDays, setDurationDays] = useState<15 | 30>(15);
  const [startDate, setStartDate] = useState(minStartDate);
  const [startDateError, setStartDateError] = useState<string | null>(null);

  // Existing Projects & Linking Mode
  const [userProjects, setUserProjects] = useState<Project[]>([]);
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
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [createdGroup, setCreatedGroup] = useState<{
    groupId: string;
    inviteToken: string;
    inviteExpiresAt: string;
    groupName: string;
  } | null>(null);

  // Fetch user projects for eligibility checking
  useEffect(() => {
    let ignore = false;
    async function loadProjects() {
      const { projects } = await listUserProjects();
      if (!ignore) {
        setUserProjects(projects);
      }
    }
    loadProjects();
    return () => {
      ignore = true;
    };
  }, []);

  // Compute eligible existing projects based on current group settings
  const eligibleProjects = useMemo(() => {
    return getEligibleProjectsForGroup(
      userProjects,
      startDate,
      durationDays,
      timezoneName
    );
  }, [userProjects, startDate, durationDays, timezoneName]);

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
      return;
    }
    if (trimmedName.length > 60) {
      setNameError('Group name must not exceed 60 characters.');
      return;
    }

    if (startDate < minStartDate) {
      setStartDateError('Start date must be at least tomorrow.');
      return;
    }

    let linkedProjectId = selectedProjectId;

    if (projectMode === 'create') {
      const activeProjectName = projectName.trim() || trimmedName;
      if (activeProjectName.length < 1 || activeProjectName.length > 80) {
        setProjectNameError('Project name must be between 1 and 80 characters.');
        return;
      }
      if (projectCategory === 'other' && customCategory.trim().length < 2) {
        setCustomCategoryError('Please specify your custom category (at least 2 characters).');
        return;
      }
      linkedProjectId = null;
    } else {
      if (!linkedProjectId) {
        setErrorMessage('Please select an eligible project to link to this group.');
        return;
      }
    }

    if (!user?.id) {
      setErrorMessage('You must be signed in to create a challenge group.');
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
          setIsLoading(false);
          return;
        }

        linkedProjectId = project.id;
      }

      if (!linkedProjectId) {
        setErrorMessage('Failed to resolve linked project.');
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
      setIsLoading(false);
    }
  };

  // Render Post-Creation Success View
  if (createdGroup) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.successCard}>
            <View style={styles.successIconBadge}>
              <Text style={styles.successIconText}>🎉</Text>
            </View>

            <Text style={styles.successTitle} maxFontSizeMultiplier={1.3}>
              Group Created!
            </Text>
            <Text style={styles.successSubtitle} maxFontSizeMultiplier={1.3}>
              Your {durationDays}-day challenge group &ldquo;{createdGroup.groupName}&rdquo; is ready.
            </Text>

            <View style={styles.inviteBox}>
              <Text style={styles.inviteBoxLabel} maxFontSizeMultiplier={1.3}>
                ONE-TIME INVITE CODE
              </Text>
              <Text
                style={styles.inviteTokenText}
                selectable={true}
                maxFontSizeMultiplier={1.3}
              >
                {createdGroup.inviteToken}
              </Text>
              <View style={styles.inviteButtonRow}>
                <TouchableOpacity
                  style={[styles.copyBtn, copiedInvite && styles.copyBtnSuccess]}
                  onPress={() => handleCopyInviteCode(createdGroup.inviteToken)}
                  accessibilityRole="button"
                  accessibilityLabel="Copy Invite Code to Clipboard"
                >
                  <Text style={styles.copyBtnText} maxFontSizeMultiplier={1.3}>
                    {copiedInvite ? '✓ Code Copied to Clipboard' : '📋 Copy Code'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.shareBtn}
                  onPress={() => handleShareInvite(createdGroup.inviteToken)}
                  accessibilityRole="button"
                  accessibilityLabel="Share Invite Link or Code"
                >
                  <Text style={styles.shareBtnText} maxFontSizeMultiplier={1.3}>
                    🔗 Share Invite
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.infoBanner}>
              <Text style={styles.infoBannerText} maxFontSizeMultiplier={1.3}>
                💡 Share this 64-character invite code with peers. They can paste it on the &ldquo;Join with Code&rdquo; screen to join your challenge. The code expires when the sprint starts ({formatDisplayDate(startDate)}).
              </Text>
            </View>

            <View style={styles.successActions}>
              <Button
                title="Go to Group & Leaderboard"
                variant="primary"
                onPress={() => router.replace(`/groups/${createdGroup.groupId}`)}
                style={styles.actionBtnFull}
              />
              <Button
                title="Return to Dashboard"
                variant="outline"
                onPress={() => router.replace('/')}
                style={styles.actionBtnFull}
              />
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoid}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Text style={styles.backBtnText} maxFontSizeMultiplier={1.3}>← Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.screenTitle} maxFontSizeMultiplier={1.3}>
              New Challenge Group
            </Text>
            <View style={styles.headerSpacer} />
          </View>

          <Text style={styles.screenSubtitle} maxFontSizeMultiplier={1.3}>
            Form a private challenge group, recruit peers with an invite code, and compare daily progress on a shared leaderboard.
          </Text>

          {/* Error Banner */}
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText} maxFontSizeMultiplier={1.3}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {/* Section: Group Info */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle} maxFontSizeMultiplier={1.3}>
              1. Group Details
            </Text>

            <Input
              label="Group Name *"
              placeholder="e.g. November Ship Sprint"
              value={name}
              onChangeText={handleNameChange}
              error={nameError}
              helperText="3 to 60 characters. Visible to all members."
            />

            <Input
              label="Description (Optional)"
              placeholder="What are we building or committing to achieve together?"
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={3}
              helperText="Describe group goals, guidelines, or daily standards."
            />

            {/* Duration Selector */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel} maxFontSizeMultiplier={1.3}>
                Challenge Duration <Text style={styles.requiredAsterisk}>*</Text>
              </Text>
              <View style={styles.durationToggleRow}>
                <TouchableOpacity
                  style={[
                    styles.durationToggleBtn,
                    durationDays === 15 && styles.durationToggleBtnActive,
                  ]}
                  onPress={() => setDurationDays(15)}
                  accessibilityRole="button"
                  accessibilityLabel="15 Days duration"
                >
                  <Text
                    style={[
                      styles.durationToggleBtnText,
                      durationDays === 15 && styles.durationToggleBtnTextActive,
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    15 Days
                  </Text>
                  <Text
                    style={[
                      styles.durationToggleSub,
                      durationDays === 15 && styles.durationToggleSubActive,
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    Focused sprint
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.durationToggleBtn,
                    durationDays === 30 && styles.durationToggleBtnActive,
                  ]}
                  onPress={() => setDurationDays(30)}
                  accessibilityRole="button"
                  accessibilityLabel="30 Days duration"
                >
                  <Text
                    style={[
                      styles.durationToggleBtnText,
                      durationDays === 30 && styles.durationToggleBtnTextActive,
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    30 Days
                  </Text>
                  <Text
                    style={[
                      styles.durationToggleSub,
                      durationDays === 30 && styles.durationToggleSubActive,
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
              helperText={`Challenge starts in timezone ${timezoneName}. Must be tomorrow or later.`}
            />
          </View>

          {/* Section: Linked Project */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle} maxFontSizeMultiplier={1.3}>
              2. Your Linked Project
            </Text>
            <Text style={styles.sectionDesc} maxFontSizeMultiplier={1.3}>
              Every group member links an individual project whose start date and duration match the group window exactly. Daily logs from your project feed your group leaderboard score.
            </Text>

            {/* Project Mode Toggle */}
            <View style={styles.projectModeTabs}>
              <TouchableOpacity
                style={[
                  styles.projectModeTab,
                  projectMode === 'create' && styles.projectModeTabActive,
                ]}
                onPress={() => setProjectMode('create')}
                accessibilityRole="button"
                accessibilityLabel="Create matching project"
              >
                <Text
                  style={[
                    styles.projectModeTabText,
                    projectMode === 'create' && styles.projectModeTabTextActive,
                  ]}
                  maxFontSizeMultiplier={1.3}
                >
                  Create New Matching Project
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.projectModeTab,
                  projectMode === 'select' && styles.projectModeTabActive,
                ]}
                onPress={() => setProjectMode('select')}
                accessibilityRole="button"
                accessibilityLabel="Select existing project"
              >
                <Text
                  style={[
                    styles.projectModeTabText,
                    projectMode === 'select' && styles.projectModeTabTextActive,
                  ]}
                  maxFontSizeMultiplier={1.3}
                >
                  Select Existing ({eligibleProjects.length})
                </Text>
              </TouchableOpacity>
            </View>

            {projectMode === 'create' ? (
              <View style={styles.inlineProjectForm}>
                <Input
                  label="Project Name *"
                  placeholder={name ? `My ${name} Work` : 'e.g. Build Mobile App Feature'}
                  value={projectName}
                  onChangeText={setProjectName}
                  error={projectNameError}
                  helperText="Defaults to your group name if left blank."
                />

                {/* Category Picker */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel} maxFontSizeMultiplier={1.3}>
                    Category <Text style={styles.requiredAsterisk}>*</Text>
                  </Text>
                  <View style={styles.categoryPillsRow}>
                    {CATEGORIES.map((cat) => (
                      <TouchableOpacity
                        key={cat.value}
                        style={[
                          styles.categoryPill,
                          projectCategory === cat.value && styles.categoryPillActive,
                        ]}
                        onPress={() => setProjectCategory(cat.value)}
                        accessibilityRole="button"
                        accessibilityLabel={cat.label}
                      >
                        <Text
                          style={[
                            styles.categoryPillText,
                            projectCategory === cat.value && styles.categoryPillTextActive,
                          ]}
                          maxFontSizeMultiplier={1.3}
                        >
                          {cat.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {projectCategory === 'other' ? (
                  <Input
                    label="Custom Category Name *"
                    placeholder="e.g. Writing, Fitness, Music"
                    value={customCategory}
                    onChangeText={setCustomCategory}
                    error={customCategoryError}
                  />
                ) : null}

                <Input
                  label="Personal Scope / Outcome (Optional)"
                  placeholder="What will you specifically complete during this sprint?"
                  value={projectDescription}
                  onChangeText={setProjectDescription}
                  multiline
                  numberOfLines={2}
                />

                <View style={styles.alignedNoticeBox}>
                  <Text style={styles.alignedNoticeText} maxFontSizeMultiplier={1.3}>
                    ✓ Locked to group settings: <Text style={styles.boldText}>{durationDays} Days</Text>, starting <Text style={styles.boldText}>{formatDisplayDate(startDate)}</Text> ({timezoneName}).
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.existingProjectsList}>
                {eligibleProjects.length === 0 ? (
                  <View style={styles.noEligibleBox}>
                    <Text style={styles.noEligibleTitle} maxFontSizeMultiplier={1.3}>
                      No Eligible Projects Found
                    </Text>
                    <Text style={styles.noEligibleText} maxFontSizeMultiplier={1.3}>
                      You don’t have an active project starting on {formatDisplayDate(startDate)} with duration of {durationDays} days in {timezoneName}.
                    </Text>
                    <Button
                      title="Switch to Create New Project"
                      variant="outline"
                      onPress={() => setProjectMode('create')}
                      style={styles.switchModeBtn}
                    />
                  </View>
                ) : (
                  eligibleProjects.map((p) => {
                    const isSelected = selectedProjectId === p.id;
                    return (
                      <TouchableOpacity
                        key={p.id}
                        style={[
                          styles.projectSelectCard,
                          isSelected && styles.projectSelectCardActive,
                        ]}
                        onPress={() => setSelectedProjectId(p.id)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                      >
                        <View style={styles.projectSelectRadio}>
                          <View
                            style={[
                              styles.radioCircle,
                              isSelected && styles.radioCircleActive,
                            ]}
                          />
                        </View>
                        <View style={styles.projectSelectInfo}>
                          <Text style={styles.projectSelectTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                            {p.name}
                          </Text>
                          <Text style={styles.projectSelectMeta} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                            {p.category.toUpperCase()} • Starts {formatDisplayDate(p.start_date)}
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
            <Button
              title={isLoading ? 'Creating Group...' : 'Create Challenge Group'}
              variant="primary"
              onPress={handleCreate}
              disabled={isLoading}
              style={styles.actionBtnFull}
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
    backgroundColor: theme.colors.background,
  },
  keyboardAvoid: {
    flex: 1,
  },
  scrollContent: {
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.xxxl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.sm,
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
  screenTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  headerSpacer: {
    width: 60,
  },
  screenSubtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.lg,
    lineHeight: 20,
  },
  errorBanner: {
    backgroundColor: theme.colors.errorBg,
    borderColor: theme.colors.errorBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  errorBannerText: {
    color: theme.colors.errorText,
    fontSize: theme.fontSize.sm,
  },
  sectionCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  sectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  sectionDesc: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
    lineHeight: 18,
  },
  fieldGroup: {
    marginBottom: theme.spacing.md,
  },
  fieldLabel: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  requiredAsterisk: {
    color: theme.colors.error,
  },
  durationToggleRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  durationToggleBtn: {
    flex: 1,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
  },
  durationToggleBtnActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primaryLight,
  },
  durationToggleBtnText: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
  durationToggleBtnTextActive: {
    color: theme.colors.primaryHover,
  },
  durationToggleSub: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
    marginTop: 2,
  },
  durationToggleSubActive: {
    color: theme.colors.primaryHover,
  },
  projectModeTabs: {
    flexDirection: 'row',
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surfaceMuted,
    padding: 3,
    marginBottom: theme.spacing.md,
  },
  projectModeTab: {
    flex: 1,
    paddingVertical: theme.spacing.sm,
    alignItems: 'center',
    borderRadius: theme.borderRadius.sm,
  },
  projectModeTabActive: {
    backgroundColor: theme.colors.surface,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  projectModeTabText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.textSecondary,
  },
  projectModeTabTextActive: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
  inlineProjectForm: {
    gap: theme.spacing.xs,
  },
  categoryPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  categoryPill: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs + 2,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  categoryPillActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primaryLight,
  },
  categoryPillText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.secondary,
  },
  categoryPillTextActive: {
    color: theme.colors.primaryHover,
    fontWeight: theme.fontWeight.bold,
  },
  alignedNoticeBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    marginTop: theme.spacing.xs,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  alignedNoticeText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 18,
  },
  boldText: {
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  existingProjectsList: {
    gap: theme.spacing.sm,
  },
  noEligibleBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
  },
  noEligibleTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  noEligibleText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.md,
    lineHeight: 18,
  },
  switchModeBtn: {
    minWidth: 200,
  },
  projectSelectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.surface,
    gap: theme.spacing.md,
  },
  projectSelectCardActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySubtle,
  },
  projectSelectRadio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircle: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'transparent',
  },
  radioCircleActive: {
    backgroundColor: theme.colors.primary,
  },
  projectSelectInfo: {
    flex: 1,
  },
  projectSelectTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  projectSelectMeta: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  submitSection: {
    marginTop: theme.spacing.sm,
  },
  actionBtnFull: {
    width: '100%',
  },
  // Success View Styles
  successCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.xl,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
  },
  successIconBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.md,
  },
  successIconText: {
    fontSize: 32,
  },
  successTitle: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
    textAlign: 'center',
  },
  successSubtitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.xl,
  },
  inviteBox: {
    width: '100%',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  inviteBoxLabel: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
    letterSpacing: 1,
    marginBottom: theme.spacing.xs,
  },
  inviteTokenText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    textAlign: 'center',
    paddingHorizontal: theme.spacing.xs,
    marginBottom: theme.spacing.md,
    lineHeight: 20,
  },
  inviteButtonRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
  },
  copyBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.full,
  },
  copyBtnSuccess: {
    backgroundColor: theme.colors.success,
  },
  copyBtnText: {
    color: theme.colors.textLight,
    fontSize: theme.fontSize.xs + 1,
    fontWeight: theme.fontWeight.bold,
  },
  shareBtn: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.full,
  },
  shareBtnText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.xs + 1,
    fontWeight: theme.fontWeight.bold,
  },
  infoBanner: {
    backgroundColor: theme.colors.primarySubtle,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.primaryLight,
    marginBottom: theme.spacing.xl,
  },
  infoBannerText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.primaryHover,
    lineHeight: 18,
  },
  successActions: {
    width: '100%',
    gap: theme.spacing.sm,
  },
});
