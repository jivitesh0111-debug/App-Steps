import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Modal,
  ScrollView,
  Pressable,
} from 'react-native';
import { theme } from '../theme';
import { DailyLog } from '../types';
import {
  buildChallengeCalendarGrid,
  CalendarDayCell,
  formatDisplayDate,
} from '../lib/date-utils';

export interface ChallengeCalendarGridProps {
  logs: DailyLog[];
  startDate: string;
  durationDays: number;
  todayDate: string;
  onLogPress?: (log: DailyLog) => void;
}

export function ChallengeCalendarGrid({
  logs,
  startDate,
  durationDays,
  todayDate,
}: ChallengeCalendarGridProps) {
  const [selectedCell, setSelectedCell] = useState<CalendarDayCell | null>(null);

  const cells = buildChallengeCalendarGrid(logs, startDate, durationDays, todayDate);

  const loggedCount = cells.filter((c) => c.status === 'logged').length;

  const handleCellPress = (cell: CalendarDayCell) => {
    if (cell.status === 'logged' && cell.log) {
      setSelectedCell(cell);
    }
  };

  const closeModal = () => {
    setSelectedCell(null);
  };

  return (
    <View style={styles.container}>
      {/* Grid Header & Summary */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.headerTitle}>Challenge Calendar</Text>
          <Text style={styles.headerSubtitle}>
            {loggedCount} of {durationDays} days completed
          </Text>
        </View>

        {/* Legend */}
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, styles.legendLogged]} />
            <Text style={styles.legendText}>Logged</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, styles.legendToday]} />
            <Text style={styles.legendText}>Today</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, styles.legendMissed]} />
            <Text style={styles.legendText}>Missed</Text>
          </View>
        </View>
      </View>

      {/* 5-Columns Grid */}
      <View style={styles.gridContainer}>
        {cells.map((cell) => {
          const isLogged = cell.status === 'logged';
          const isTodayPending = cell.status === 'today_pending';
          const isMissed = cell.status === 'missed';

          return (
            <TouchableOpacity
              key={cell.dayNumber}
              onPress={() => handleCellPress(cell)}
              disabled={!isLogged}
              activeOpacity={isLogged ? 0.7 : 1}
              style={[
                styles.dayCell,
                isLogged && styles.cellLogged,
                isTodayPending && styles.cellTodayPending,
                isMissed && styles.cellMissed,
                cell.status === 'upcoming' && styles.cellUpcoming,
              ]}
              accessibilityRole={isLogged ? 'button' : 'text'}
              accessibilityLabel={`Day ${cell.dayNumber}, ${formatDisplayDate(cell.date)}, status: ${cell.status}`}
              accessibilityHint={isLogged ? 'Double tap to view log details' : undefined}
            >
              <Text
                style={[
                  styles.dayNumberText,
                  isLogged && styles.textLogged,
                  isTodayPending && styles.textTodayPending,
                  isMissed && styles.textMissed,
                  cell.status === 'upcoming' && styles.textUpcoming,
                ]}
              >
                {cell.dayNumber}
              </Text>

              <View style={styles.indicatorContainer}>
                {isLogged ? (
                  <Text style={styles.checkmarkIcon}>✓</Text>
                ) : isTodayPending ? (
                  <View style={styles.todayIndicatorDot} />
                ) : isMissed ? (
                  <Text style={styles.missedIcon}>✕</Text>
                ) : (
                  <Text style={styles.upcomingDot}>·</Text>
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Day Log Detail Modal */}
      <Modal
        visible={!!selectedCell}
        transparent
        animationType="fade"
        onRequestClose={closeModal}
      >
        <Pressable style={styles.modalOverlay} onPress={closeModal}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {selectedCell && selectedCell.log ? (
              <ScrollView contentContainerStyle={styles.modalScrollContent}>
                {/* Modal Header */}
                <View style={styles.modalHeader}>
                  <View>
                    <View style={styles.modalBadgeRow}>
                      <View style={styles.dayBadge}>
                        <Text style={styles.dayBadgeText}>
                          Day {selectedCell.dayNumber} of {durationDays}
                        </Text>
                      </View>
                      {selectedCell.log.minutes_spent ? (
                        <View style={styles.minutesBadge}>
                          <Text style={styles.minutesBadgeText}>
                            ⏱ {selectedCell.log.minutes_spent} min
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.modalDateTitle}>
                      {formatDisplayDate(selectedCell.date)}
                    </Text>
                  </View>

                  <TouchableOpacity
                    onPress={closeModal}
                    style={styles.closeButton}
                    accessibilityRole="button"
                    accessibilityLabel="Close Details Modal"
                  >
                    <Text style={styles.closeButtonText}>✕</Text>
                  </TouchableOpacity>
                </View>

                {/* What Was Completed */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionLabel}>WHAT WAS ACCOMPLISHED</Text>
                  <View style={styles.completedTextBox}>
                    <Text style={styles.completedText}>
                      {selectedCell.log.what_completed}
                    </Text>
                  </View>
                </View>

                {/* Blockers */}
                {selectedCell.log.blockers ? (
                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionLabel}>BLOCKERS & ROADBLOCKS</Text>
                    <View style={styles.blockersTextBox}>
                      <Text style={styles.blockersText}>
                        {selectedCell.log.blockers}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {/* Next Step */}
                {selectedCell.log.next_step ? (
                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionLabel}>NEXT STEP PLANNED</Text>
                    <View style={styles.nextStepTextBox}>
                      <Text style={styles.nextStepText}>
                        {selectedCell.log.next_step}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {/* Close Button */}
                <TouchableOpacity
                  onPress={closeModal}
                  style={styles.modalCloseBtn}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalCloseBtnText}>Close</Text>
                </TouchableOpacity>
              </ScrollView>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: theme.spacing.md,
  },
  headerTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  headerSubtitle: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: theme.borderRadius.full,
  },
  legendLogged: {
    backgroundColor: theme.colors.success,
  },
  legendToday: {
    backgroundColor: theme.colors.primary,
  },
  legendMissed: {
    backgroundColor: theme.colors.error,
  },
  legendText: {
    fontSize: 11,
    color: theme.colors.textMuted,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'flex-start',
  },
  dayCell: {
    width: '18%', // 5 columns with gap
    aspectRatio: 1,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 2,
  },
  cellLogged: {
    backgroundColor: theme.colors.successBg,
    borderColor: theme.colors.successBorder,
  },
  cellTodayPending: {
    backgroundColor: theme.colors.primarySubtle,
    borderColor: theme.colors.primary,
    borderWidth: 2,
  },
  cellMissed: {
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.colors.borderSubtle,
    opacity: 0.7,
  },
  cellUpcoming: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    opacity: 0.5,
  },
  dayNumberText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
  },
  textLogged: {
    color: theme.colors.successText,
  },
  textTodayPending: {
    color: theme.colors.primary,
  },
  textMissed: {
    color: theme.colors.textMuted,
  },
  textUpcoming: {
    color: theme.colors.textMuted,
  },
  indicatorContainer: {
    height: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 1,
  },
  checkmarkIcon: {
    fontSize: 11,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.successText,
  },
  todayIndicatorDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.primary,
  },
  missedIcon: {
    fontSize: 9,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.errorText,
  },
  upcomingDot: {
    fontSize: 14,
    color: theme.colors.textMuted,
    lineHeight: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.lg,
  },
  modalCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    width: '100%',
    maxHeight: '80%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 6,
  },
  modalScrollContent: {
    paddingBottom: theme.spacing.sm,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
    paddingBottom: theme.spacing.sm,
  },
  modalBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs + 2,
    marginBottom: 4,
  },
  dayBadge: {
    backgroundColor: theme.colors.successBg,
    borderColor: theme.colors.successBorder,
    borderWidth: 1,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  dayBadgeText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.successText,
  },
  minutesBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  minutesBadgeText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.textSecondary,
  },
  modalDateTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.bold,
  },
  detailSection: {
    marginBottom: theme.spacing.md,
  },
  detailSectionLabel: {
    fontSize: 10,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.textMuted,
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  completedTextBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
  },
  completedText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    lineHeight: 20,
  },
  blockersTextBox: {
    backgroundColor: theme.colors.errorBg,
    borderColor: theme.colors.errorBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
  },
  blockersText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.errorText,
    lineHeight: 18,
  },
  nextStepTextBox: {
    backgroundColor: theme.colors.primarySubtle,
    borderColor: theme.colors.primaryLight,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
  },
  nextStepText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primaryHover,
    lineHeight: 18,
  },
  modalCloseBtn: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.sm + 2,
    alignItems: 'center',
    marginTop: theme.spacing.xs,
  },
  modalCloseBtnText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
});
