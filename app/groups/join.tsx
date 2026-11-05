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
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/features/auth';
import { listUserProjects } from '../../src/features/projects';
import { formatDisplayDate } from '../../src/lib/date-utils';
import {
  previewGroupInvite,
  joinChallengeGroup,
  createAlignedProjectForGroup,
  getEligibleProjectsForGroup,
  parseGroupError,
} from '../../src/services/groups.service';
import { Button, Input } from '../../src/components/ui';
import { theme } from '../../src/theme';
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

  // Invite Token & Preview State
  const [tokenInput, setTokenInput] = useState('');
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<GroupInvitePreview | null>(null);

  // User Projects & Linking Mode
  const [userProjects, setUserProjects] = useState<Project[]>([]);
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

  // Fetch user projects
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

  // Compute eligible existing projects once preview is loaded
  const eligibleProjects = useMemo(() => {
    if (!previewData) return [];
    return getEligibleProjectsForGroup(
      userProjects,
      previewData.start_date,
      previewData.duration_days,
      previewData.timezone_name
    );
  }, [userProjects, previewData]);

  const resolvedProjectId = selectedProjectId || eligibleProjects[0]?.id || null;

  const handlePreview = async () => {
    const cleanToken = tokenInput.trim();
    if (!cleanToken) {
      setPreviewError('Please paste or type an invite code.');
      return;
    }

    setPreviewError(null);
    setJoinError(null);
    setIsPreviewing(true);

    try {
      const { preview, error } = await previewGroupInvite(cleanToken);
      if (error || !preview) {
        setPreviewError(error || 'Failed to resolve group invite.');
        setPreviewData(null);
      } else {
        setPreviewData(preview);
        setProjectName(`My ${preview.name} Work`);
      }
    } catch (err: unknown) {
      setPreviewError(parseGroupError(err));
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
        return;
      }
      if (projectCategory === 'other' && customCategory.trim().length < 2) {
        setCustomCategoryError('Please specify your custom category (at least 2 characters).');
        return;
      }
      linkedProjectId = null;
    } else {
      if (!linkedProjectId) {
        setJoinError('Please select an eligible project to link to this group.');
        return;
      }
    }

    if (!user?.id) {
      setJoinError('You must be signed in to join a challenge group.');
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
          setIsJoining(false);
          return;
        }

        linkedProjectId = project.id;
      }

      if (!linkedProjectId) {
        setJoinError('Failed to resolve linked project.');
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
        setIsJoining(false);
        return;
      }

      // Navigate to joined group screen
      router.replace(`/groups/${data.group_id}`);
    } catch (err: unknown) {
      setJoinError(parseGroupError(err));
      setIsJoining(false);
    }
  };

  const isGroupFull =
    previewData && previewData.current_members >= previewData.max_members;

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
              Join Challenge Group
            </Text>
            <View style={styles.headerSpacer} />
          </View>

          <Text style={styles.screenSubtitle} maxFontSizeMultiplier={1.3}>
            Have an invite code? Paste it below to preview the challenge group and link your personal project.
          </Text>

          {/* Token Input Section */}
          <View style={styles.sectionCard}>
            <Input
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
            />

            <Button
              title={isPreviewing ? 'Verifying Invite...' : 'Preview Group'}
              variant="outline"
              onPress={handlePreview}
              disabled={isPreviewing || tokenInput.trim().length === 0}
              style={styles.previewBtn}
            />
          </View>

          {/* Preview Loading Indicator */}
          {isPreviewing ? (
            <View style={styles.centerLoading}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={styles.centerLoadingText} maxFontSizeMultiplier={1.3}>
                Resolving challenge details...
              </Text>
            </View>
          ) : null}

          {/* Resolved Group Preview Card */}
          {previewData ? (
            <>
              <View style={styles.sectionCard}>
                <View style={styles.previewHeaderRow}>
                  <View style={styles.statusBadgeUpcoming}>
                    <Text style={styles.statusBadgeUpcomingText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                      UPCOMING SPRINT
                    </Text>
                  </View>
                  <Text style={styles.durationBadge} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    {previewData.duration_days}-Day Sprint
                  </Text>
                </View>

                <Text style={styles.groupName} maxFontSizeMultiplier={1.3}>
                  {previewData.name}
                </Text>

                {previewData.description ? (
                  <Text style={styles.groupDesc} maxFontSizeMultiplier={1.3}>
                    {previewData.description}
                  </Text>
                ) : null}

                <View style={styles.metaGrid}>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel} maxFontSizeMultiplier={1.3}>START DATE</Text>
                    <Text style={styles.metaValue} maxFontSizeMultiplier={1.3}>
                      {formatDisplayDate(previewData.start_date)}
                    </Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel} maxFontSizeMultiplier={1.3}>END DATE</Text>
                    <Text style={styles.metaValue} maxFontSizeMultiplier={1.3}>
                      {formatDisplayDate(previewData.end_date)}
                    </Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel} maxFontSizeMultiplier={1.3}>TIMEZONE</Text>
                    <Text style={styles.metaValue} maxFontSizeMultiplier={1.3}>
                      {previewData.timezone_name}
                    </Text>
                  </View>
                  <View style={styles.metaItem}>
                    <Text style={styles.metaLabel} maxFontSizeMultiplier={1.3}>MEMBERS</Text>
                    <Text style={styles.metaValue} maxFontSizeMultiplier={1.3}>
                      {previewData.current_members} / {previewData.max_members}
                    </Text>
                  </View>
                </View>

                {isGroupFull ? (
                  <View style={styles.warningBox}>
                    <Text style={styles.warningBoxText} maxFontSizeMultiplier={1.3}>
                      ⚠️ This challenge group is full ({previewData.max_members}/{previewData.max_members} members). No more members can join.
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* Project Linking Section (Only shown if group is open) */}
              {!isGroupFull ? (
                <View style={styles.sectionCard}>
                  <Text style={styles.sectionTitle} maxFontSizeMultiplier={1.3}>
                    Link Your Challenge Project
                  </Text>
                  <Text style={styles.sectionDesc} maxFontSizeMultiplier={1.3}>
                    Your daily logs from this project feed your standing on the group leaderboard.
                  </Text>

                  {/* Mode Toggle */}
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
                        placeholder="e.g. My Sprint Focus"
                        value={projectName}
                        onChangeText={setProjectName}
                        error={projectNameError}
                        helperText="The project where you will record your daily steps."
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
                        label="Personal Goal / Scope (Optional)"
                        placeholder="What will you specifically complete?"
                        value={projectDescription}
                        onChangeText={setProjectDescription}
                        multiline
                        numberOfLines={2}
                      />

                      <View style={styles.alignedNoticeBox}>
                        <Text style={styles.alignedNoticeText} maxFontSizeMultiplier={1.3}>
                          ✓ Automatically locked to group window: <Text style={styles.boldText}>{previewData.duration_days} Days</Text>, starting <Text style={styles.boldText}>{formatDisplayDate(previewData.start_date)}</Text> ({previewData.timezone_name}).
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.existingProjectsList}>
                      {eligibleProjects.length === 0 ? (
                        <View style={styles.noEligibleBox}>
                          <Text style={styles.noEligibleTitle} maxFontSizeMultiplier={1.3}>
                            No Matching Active Projects
                          </Text>
                          <Text style={styles.noEligibleText} maxFontSizeMultiplier={1.3}>
                            None of your active projects match this group’s start date ({formatDisplayDate(previewData.start_date)}), duration ({previewData.duration_days} days), and timezone ({previewData.timezone_name}).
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
                          const isSelected = resolvedProjectId === p.id;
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

                  {joinError ? (
                    <View style={styles.joinErrorBanner}>
                      <Text style={styles.joinErrorText} maxFontSizeMultiplier={1.3}>
                        {joinError}
                      </Text>
                    </View>
                  ) : null}

                  <Button
                    title={isJoining ? 'Joining Group...' : 'Join Challenge Group'}
                    variant="primary"
                    onPress={handleJoin}
                    disabled={isJoining}
                    style={styles.joinActionBtn}
                  />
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
  previewBtn: {
    marginTop: theme.spacing.xs,
  },
  centerLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  centerLoadingText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  previewHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.sm,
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
  durationBadge: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.textSecondary,
  },
  groupName: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  groupDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
    lineHeight: 20,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: theme.colors.surfaceSecondary,
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    gap: theme.spacing.md,
    marginVertical: theme.spacing.sm,
  },
  metaItem: {
    flex: 1,
    minWidth: '40%',
  },
  metaLabel: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
    letterSpacing: 0.5,
  },
  metaValue: {
    fontSize: theme.fontSize.xs + 1,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.text,
    marginTop: 2,
  },
  warningBox: {
    backgroundColor: '#fffbeb',
    borderColor: '#fde68a',
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  warningBoxText: {
    color: '#92400e',
    fontSize: theme.fontSize.xs + 1,
    lineHeight: 18,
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
  joinErrorBanner: {
    backgroundColor: theme.colors.errorBg,
    borderColor: theme.colors.errorBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginTop: theme.spacing.md,
  },
  joinErrorText: {
    color: theme.colors.errorText,
    fontSize: theme.fontSize.sm,
  },
  joinActionBtn: {
    marginTop: theme.spacing.lg,
    width: '100%',
  },
});
