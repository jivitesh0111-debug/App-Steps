import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Modal,
  ScrollView,
  Pressable,
  ActivityIndicator,
  Animated,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { AppInput, ConfirmModal } from './ui';
import { Milestone, ProjectStatus } from '../types';
import { formatDisplayDate } from '../lib/date-utils';
import { getFriendlyErrorMessage } from '../lib/rpc-errors';
import { DatePickerField } from './DatePickerField';
import { SPRING_SNAPPY, SPRING_BOUNCY_SOFT } from '../lib/motion';
import { gentleSuccess, softTap } from '../lib/haptics';
import {
  createMilestone,
  updateMilestone,
  deleteMilestone,
  setMilestoneCompleted,
} from '../features/milestones';

interface MilestoneCheckboxProps {
  isCompleted: boolean;
  isToggling: boolean;
  onPress: () => void;
  disabled: boolean;
  title: string;
  colors: any;
  isReduced: boolean;
}

function MilestoneCheckbox({
  isCompleted,
  isToggling,
  onPress,
  disabled,
  title,
  colors,
  isReduced,
}: MilestoneCheckboxProps) {
  const [popScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (isCompleted && !isReduced) {
      Animated.sequence([
        Animated.spring(popScale, {
          toValue: 1.15,
          ...SPRING_SNAPPY,
          useNativeDriver: true,
        }),
        Animated.spring(popScale, {
          toValue: 1,
          ...SPRING_BOUNCY_SOFT,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isCompleted, isReduced, popScale]);

  return (
    <Animated.View style={{ transform: [{ scale: popScale }] }}>
      <TouchableOpacity
        style={[
          styles.checkbox,
          {
            backgroundColor: isCompleted ? colors.lilac : colors.surface,
            borderColor: isCompleted ? colors.lilac : colors.border,
          },
          disabled && styles.checkboxDisabled,
        ]}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isCompleted }}
        accessibilityLabel={`Milestone ${title}: ${
          isCompleted ? 'Completed' : 'Pending'
        }`}
      >
        {isToggling ? (
          <ActivityIndicator size="small" color={colors.lilac} />
        ) : isCompleted ? (
          <Feather name="check" size={13} color="#242424" />
        ) : null}
      </TouchableOpacity>
    </Animated.View>
  );
}

export interface ProjectMilestonesSectionProps {
  projectId: string;
  projectStatus: ProjectStatus;
  milestones: Milestone[];
  startDate?: string;
  endDate?: string;
  timezone?: string;
  onMilestonesChange: () => void | Promise<void>;
}

export function ProjectMilestonesSection({
  projectId,
  projectStatus,
  milestones,
  startDate,
  endDate,
  timezone,
  onMilestonesChange,
}: ProjectMilestonesSectionProps) {
  const { colors, typography, isDark, hapticsEnabled, effectiveReduceMotion, reduceMotion } = useTheme();
  const isReduced = effectiveReduceMotion || reduceMotion;
  const [modalVisible, setModalVisible] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<Milestone | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueDateError, setDueDateError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Milestone | null>(null);
  const [infoTarget, setInfoTarget] = useState<{ title: string; description: string } | null>(null);

  const isTerminal = projectStatus === 'abandoned' || projectStatus === 'completed';
  const completedCount = milestones.filter((m) => !!m.completed_at).length;
  const totalCount = milestones.length;
  const remainingCount = totalCount - completedCount;
  const isAtLimit = totalCount >= 10;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const handleOpenAdd = () => {
    if (isTerminal) return;
    if (isAtLimit) {
      setInfoTarget({
        title: 'Milestone Limit',
        description: 'You have reached the maximum limit of 10 milestones for this project.',
      });
      return;
    }
    setEditingMilestone(null);
    setTitle('');
    setDescription('');
    setDueDate('');
    setDueDateError(null);
    setModalError(null);
    setModalVisible(true);
  };

  const handleOpenEdit = (m: Milestone) => {
    if (isTerminal) return;
    setEditingMilestone(m);
    setTitle(m.title);
    setDescription(m.description || '');
    setDueDate(m.due_date || '');
    setDueDateError(null);
    setModalError(null);
    setModalVisible(true);
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    setModalVisible(false);
    setEditingMilestone(null);
    setDueDateError(null);
    setModalError(null);
  };

  const handleSave = async () => {
    setDueDateError(null);
    setModalError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle || trimmedTitle.length > 100) {
      setModalError('Milestone title must be between 1 and 100 characters.');
      return;
    }

    const trimmedDesc = description.trim();
    if (trimmedDesc.length > 500) {
      setModalError('Milestone description must not exceed 500 characters.');
      return;
    }

    const trimmedDueDate = dueDate.trim();
    if (!trimmedDueDate) {
      setDueDateError('Target due date is required.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDueDate)) {
      setDueDateError('Due date must be in YYYY-MM-DD format (e.g. 2026-10-25).');
      return;
    }

    if (startDate && endDate && (trimmedDueDate < startDate || trimmedDueDate > endDate)) {
      setDueDateError(
        `Due date must be within project challenge window (${startDate} to ${endDate}).`
      );
      return;
    }

    setIsSubmitting(true);
    setDueDateError(null);
    setModalError(null);

    try {
      if (editingMilestone) {
        const { error } = await updateMilestone(editingMilestone.id, {
          title: trimmedTitle,
          description: trimmedDesc || null,
          dueDate: trimmedDueDate,
        });

        if (error) {
          setModalError(getFriendlyErrorMessage(error));
          setIsSubmitting(false);
          return;
        }
      } else {
        const { error } = await createMilestone({
          projectId,
          title: trimmedTitle,
          description: trimmedDesc || null,
          dueDate: trimmedDueDate,
        });

        if (error) {
          setModalError(getFriendlyErrorMessage(error));
          setIsSubmitting(false);
          return;
        }
      }

      setIsSubmitting(false);
      setModalVisible(false);
      await onMilestonesChange();
    } catch (err) {
      setModalError(getFriendlyErrorMessage(err));
      setIsSubmitting(false);
    }
  };

  const handleDelete = (m: Milestone) => {
    if (isTerminal) return;
    setDeleteTarget(m);
  };

  const handleToggleCompleted = async (m: Milestone) => {
    if (isTerminal || togglingId === m.id) return;

    const newCompleted = !m.completed_at;
    if (newCompleted) {
      gentleSuccess(hapticsEnabled).catch(() => {});
    } else {
      softTap(hapticsEnabled).catch(() => {});
    }
    setTogglingId(m.id);

    try {
      const { error } = await setMilestoneCompleted(m.id, newCompleted);
      if (error) {
        setInfoTarget({ title: 'Unable to Update Milestone', description: getFriendlyErrorMessage(error) });
      } else {
        await onMilestonesChange();
      }
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Text
            style={[
              styles.sectionTitle,
              {
                color: colors.textPrimary,
                fontFamily: typography.fontFamilies.bold,
              },
            ]}
          >
            Project Milestones
          </Text>
          <Text style={[styles.progressSubtitle, { color: colors.textSecondary }]}>
            {totalCount > 0
              ? `${completedCount} completed · ${remainingCount} remaining (${totalCount} total)`
              : 'Break challenge goals into checkpoints'}
          </Text>
        </View>

        {!isTerminal && (
          <TouchableOpacity
            style={[
              styles.addBtn,
              { backgroundColor: colors.lilac },
              isAtLimit && { backgroundColor: colors.disabledSurface },
            ]}
            onPress={handleOpenAdd}
            accessibilityRole="button"
            accessibilityLabel={
              isAtLimit ? 'Milestone limit reached (10 max)' : 'Add Milestone'
            }
          >
            <Text
              style={[
                styles.addBtnText,
                { color: '#242424', fontFamily: typography.fontFamilies.bold },
                isAtLimit && { color: colors.textTertiary },
              ]}
            >
              + Add
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Progress Track */}
      {totalCount > 0 && (
        <View
          style={[
            styles.progressBarTrack,
            { backgroundColor: isDark ? '#262626' : '#E5E5DE' },
          ]}
        >
          <View
            style={[
              styles.progressBarFill,
              { width: `${progressPct}%`, backgroundColor: colors.lilac },
            ]}
          />
        </View>
      )}

      {/* Limit Notice if at 10 */}
      {isAtLimit && !isTerminal && (
        <View
          style={[
            styles.limitNoticeBox,
            { backgroundColor: colors.surfaceTint, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.limitNoticeText, { color: colors.textSecondary }]}>
            You have reached the maximum limit of 10 milestones for this project.
          </Text>
        </View>
      )}

      {/* Terminal Notice */}
      {isTerminal && (
        <View
          style={[
            styles.terminalNoticeBox,
            { backgroundColor: colors.surfaceTint, borderColor: colors.border },
          ]}
        >
          <Feather name="lock" size={14} color={colors.textSecondary} />
          <Text style={[styles.terminalNoticeText, { color: colors.textSecondary }]}>
            Milestones are locked because this challenge is {projectStatus}.
          </Text>
        </View>
      )}

      {/* Milestones List */}
      {totalCount === 0 ? (
        <View
          style={[
            styles.emptyBox,
            {
              backgroundColor: colors.surfaceTint,
              borderColor: colors.border,
            },
          ]}
        >
          <View
            style={[
              styles.emptyIconWrap,
              { backgroundColor: colors.lilacSoft },
            ]}
          >
            <Feather
              name="target"
              size={22}
              color={isDark ? colors.lilac : '#7C3AED'}
            />
          </View>
          <Text
            style={[
              styles.emptyTitle,
              {
                color: colors.textPrimary,
                fontFamily: typography.fontFamilies.bold,
              },
            ]}
          >
            No milestones added yet
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
            Divide your 15 or 30-day challenge into concrete checkpoints (e.g.
            &ldquo;Complete DB schema&rdquo;, &ldquo;Draft first 3 screens&rdquo;).
          </Text>
          {!isTerminal && (
            <TouchableOpacity
              style={[
                styles.emptyAddBtn,
                {
                  backgroundColor: colors.lilacSoft,
                  borderColor: colors.lilac,
                },
              ]}
              onPress={handleOpenAdd}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.emptyAddBtnText,
                  {
                    color: isDark ? colors.lilac : '#5B21B6',
                    fontFamily: typography.fontFamilies.semiBold,
                  },
                ]}
              >
                + Add First Milestone
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View style={styles.listContainer}>
          {milestones.map((m) => {
            const isCompleted = !!m.completed_at;
            const isToggling = togglingId === m.id;

            return (
              <View
                key={m.id}
                style={[
                  styles.milestoneCard,
                  {
                    backgroundColor: colors.surfaceTint,
                    borderColor: colors.border,
                  },
                  isCompleted && { opacity: 0.8 },
                ]}
              >
                {/* Checkbox */}
                <MilestoneCheckbox
                  isCompleted={isCompleted}
                  isToggling={isToggling}
                  onPress={() => handleToggleCompleted(m)}
                  disabled={isTerminal || isToggling}
                  title={m.title}
                  colors={colors}
                  isReduced={isReduced}
                />

                {/* Milestone Details */}
                <View style={styles.milestoneDetails}>
                  <Text
                    style={[
                      styles.milestoneTitle,
                      {
                        color: isCompleted
                          ? colors.textTertiary
                          : colors.textPrimary,
                        fontFamily: typography.fontFamilies.semiBold,
                      },
                      isCompleted && styles.milestoneTitleCompleted,
                    ]}
                  >
                    {m.title}
                  </Text>

                  {m.description ? (
                    <Text
                      style={[
                        styles.milestoneDesc,
                        {
                          color: isCompleted
                            ? colors.textTertiary
                            : colors.textSecondary,
                        },
                        isCompleted && styles.milestoneDescCompleted,
                      ]}
                      numberOfLines={2}
                    >
                      {m.description}
                    </Text>
                  ) : null}

                  {/* Meta Badges */}
                  <View style={styles.metaBadgesRow}>
                    {m.due_date && (
                      <View
                        style={[
                          styles.dueDateBadge,
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dueDateText,
                            { color: colors.textSecondary },
                          ]}
                        >
                          Due {formatDisplayDate(m.due_date)}
                        </Text>
                      </View>
                    )}
                    {isCompleted && m.completed_at && (
                      <View
                        style={[
                          styles.completedDateBadge,
                          {
                            backgroundColor: colors.lilacSoft,
                            borderColor: colors.lilac,
                          },
                        ]}
                      >
                        <Feather
                          name="check"
                          size={11}
                          color={isDark ? colors.lilac : '#5B21B6'}
                          style={{ marginRight: 3 }}
                        />
                        <Text
                          style={[
                            styles.completedDateText,
                            {
                              color: isDark ? colors.lilac : '#5B21B6',
                            },
                          ]}
                        >
                          Done {formatDisplayDate(m.completed_at.slice(0, 10))}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                {/* Edit & Delete Action Buttons (only if not terminal) */}
                {!isTerminal && (
                  <View style={styles.actionButtonsCol}>
                    <TouchableOpacity
                      onPress={() => handleOpenEdit(m)}
                      style={styles.actionBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit milestone ${m.title}`}
                    >
                      <Feather
                        name="edit-2"
                        size={15}
                        color={isDark ? colors.lilac : '#7C3AED'}
                      />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleDelete(m)}
                      style={styles.actionBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete milestone ${m.title}`}
                    >
                      <Feather name="trash-2" size={15} color={colors.coral} />
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      {/* Add / Edit Milestone Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCloseModal}
      >
        <Pressable
          style={[
            styles.modalOverlay,
            {
              backgroundColor: isDark
                ? 'rgba(0, 0, 0, 0.75)'
                : 'rgba(15, 23, 42, 0.6)',
            },
          ]}
          onPress={handleCloseModal}
        >
          <Pressable
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <ScrollView contentContainerStyle={styles.modalScrollContent}>
              {/* Modal Header */}
              <View
                style={[
                  styles.modalHeader,
                  { borderBottomColor: colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.modalTitle,
                    {
                      color: colors.textPrimary,
                      fontFamily: typography.fontFamilies.bold,
                    },
                  ]}
                >
                  {editingMilestone ? 'Edit Milestone' : 'Add Milestone'}
                </Text>
                <TouchableOpacity
                  onPress={handleCloseModal}
                  style={styles.modalCloseBtn}
                  disabled={isSubmitting}
                >
                  <Feather name="x" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              {/* Error Banner */}
              {modalError ? (
                <View
                  style={[
                    styles.modalErrorBanner,
                    {
                      backgroundColor: colors.coralSoft,
                      borderColor: colors.coral,
                    },
                  ]}
                >
                  <Text style={[styles.modalErrorText, { color: colors.coral }]}>
                    {modalError}
                  </Text>
                </View>
              ) : null}

              {/* Title Field */}
              <View style={styles.inputGroup}>
                <AppInput
                  label="Title *"
                  placeholder="e.g. Build authentication & session gate"
                  value={title}
                  onChangeText={setTitle}
                  maxLength={100}
                  editable={!isSubmitting}
                  focusAccent="blue"
                />
              </View>

              {/* Description Field */}
              <View style={styles.inputGroup}>
                <AppInput
                  label="Description (optional)"
                  placeholder="Additional context, deliverables, or checklist..."
                  value={description}
                  onChangeText={setDescription}
                  maxLength={500}
                  multiline
                  numberOfLines={3}
                  inputStyle={styles.textArea}
                  editable={!isSubmitting}
                  focusAccent="blue"
                />
              </View>

              {/* Due Date Field */}
              <DatePickerField
                label="Target Due Date"
                required
                value={dueDate}
                onChange={(date) => {
                  setDueDate(date);
                  setDueDateError(null);
                  setModalError(null);
                }}
                minDate={startDate}
                maxDate={endDate}
                timezone={timezone}
                error={dueDateError}
                disabled={isSubmitting}
                helperText={
                  startDate && endDate
                    ? `Within challenge window (${formatDisplayDate(startDate)} – ${formatDisplayDate(endDate)})`
                    : undefined
                }
              />

              {/* Modal Buttons */}
              <View style={styles.modalButtonsRow}>
                <TouchableOpacity
                  style={[
                    styles.cancelBtn,
                    {
                      backgroundColor: colors.surfaceTint,
                      borderColor: colors.border,
                    },
                  ]}
                  onPress={handleCloseModal}
                  disabled={isSubmitting}
                >
                  <Text
                    style={[
                      styles.cancelBtnText,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Cancel
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.saveBtn,
                    { backgroundColor: colors.lilac },
                    isSubmitting && styles.saveBtnDisabled,
                  ]}
                  onPress={handleSave}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color="#242424" />
                  ) : (
                    <Text
                      style={[
                        styles.saveBtnText,
                        {
                          color: '#242424',
                          fontFamily: typography.fontFamilies.bold,
                        },
                      ]}
                    >
                      {editingMilestone ? 'Save Changes' : 'Create Milestone'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Delete Milestone Confirm Modal */}
      <ConfirmModal
        visible={!!deleteTarget}
        title="Delete Milestone"
        description={`Are you sure you want to delete "${deleteTarget?.title || ''}"? This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        confirmVariant="destructive"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          const { error } = await deleteMilestone(target.id);
          if (error) {
            setInfoTarget({
              title: 'Unable to Delete Milestone',
              description: getFriendlyErrorMessage(error),
            });
          } else {
            await onMilestonesChange();
          }
        }}
      />

      {/* Information / Error Alert Modal */}
      <ConfirmModal
        visible={!!infoTarget}
        title={infoTarget?.title || ''}
        description={infoTarget?.description || ''}
        confirmText="Understood"
        singleAction
        onCancel={() => setInfoTarget(null)}
        onConfirm={() => setInfoTarget(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  titleWrap: {
    flex: 1,
    marginRight: 12,
  },
  sectionTitle: {
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  progressSubtitle: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  addBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  addBtnText: {
    fontSize: 12,
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  limitNoticeBox: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  limitNoticeText: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  terminalNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  terminalNoticeText: {
    fontSize: 12,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  emptyIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 15,
    lineHeight: 20,
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
    marginBottom: 14,
  },
  emptyAddBtn: {
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
  },
  emptyAddBtnText: {
    fontSize: 13,
  },
  listContainer: {
    gap: 10,
  },
  milestoneCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  checkboxDisabled: {
    opacity: 0.6,
  },
  milestoneDetails: {
    flex: 1,
  },
  milestoneTitle: {
    fontSize: 14,
    lineHeight: 18,
    marginBottom: 2,
  },
  milestoneTitleCompleted: {
    textDecorationLine: 'line-through',
  },
  milestoneDesc: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 4,
  },
  milestoneDescCompleted: {
    textDecorationLine: 'line-through',
  },
  metaBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  dueDateBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  dueDateText: {
    fontSize: 11,
    fontWeight: '500',
  },
  completedDateBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  completedDateText: {
    fontSize: 11,
    fontWeight: '600',
  },
  actionButtonsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionBtn: {
    padding: 6,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    width: '100%',
    maxHeight: '85%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 6,
  },
  modalScrollContent: {
    paddingBottom: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    borderBottomWidth: 1,
    paddingBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    lineHeight: 22,
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalErrorBanner: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  modalErrorText: {
    fontSize: 12,
    lineHeight: 16,
  },
  inputGroup: {
    marginBottom: 8,
  },
  textArea: {
    minHeight: 64,
    textAlignVertical: 'top',
    paddingTop: 10,
  },
  modalButtonsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  saveBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    fontSize: 14,
  },
});
