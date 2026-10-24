import React, { useState, useMemo } from 'react';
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
  buildChallengeMonthGrid,
  getChallengeMonths,
  MonthGridCell,
  formatDisplayDate,
  calculateProjectEndDate,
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
  const [selectedCell, setSelectedCell] = useState<MonthGridCell<DailyLog> | null>(null);

  const availableMonths = useMemo(
    () => getChallengeMonths(startDate, durationDays),
    [startDate, durationDays]
  );

  // Default to the month containing todayDate if in window, else default to first month
  const initialMonthIndex = useMemo(() => {
    const endDate = calculateProjectEndDate(startDate, durationDays);
    const targetDate =
      todayDate >= startDate && todayDate <= endDate
        ? todayDate
        : todayDate > endDate
        ? endDate
        : startDate;
    const [yStr, mStr] = targetDate.split('-');
    const y = parseInt(yStr, 10);
    const m = parseInt(mStr, 10);
    const idx = availableMonths.findIndex((item) => item.year === y && item.month === m);
    return idx >= 0 ? idx : 0;
  }, [availableMonths, startDate, durationDays, todayDate]);

  const [currentMonthIndex, setCurrentMonthIndex] = useState(initialMonthIndex);

  const activeMonthInfo = availableMonths[currentMonthIndex] || availableMonths[0];

  const monthView = useMemo(
    () =>
      buildChallengeMonthGrid<DailyLog>(
        logs,
        startDate,
        durationDays,
        todayDate,
        activeMonthInfo?.year,
        activeMonthInfo?.month
      ),
    [logs, startDate, durationDays, todayDate, activeMonthInfo]
  );

  const loggedCount = useMemo(() => {
    const qualifyingDates = new Set<string>();
    const endDate = calculateProjectEndDate(startDate, durationDays);
    for (const log of logs) {
      if (!log.work_date) continue;
      if (log.work_date >= startDate && log.work_date <= endDate) {
        if ((log.what_completed?.trim().length ?? 0) >= 10) {
          qualifyingDates.add(log.work_date);
        }
      }
    }
    return qualifyingDates.size;
  }, [logs, startDate, durationDays]);

  const handleCellPress = (cell: MonthGridCell<DailyLog>) => {
    if (cell.status === 'logged' && cell.log) {
      setSelectedCell(cell);
    }
  };

  const closeModal = () => {
    setSelectedCell(null);
  };

  const handlePrevMonth = () => {
    if (currentMonthIndex > 0) {
      setCurrentMonthIndex((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonthIndex < availableMonths.length - 1) {
      setCurrentMonthIndex((prev) => prev + 1);
    }
  };

  return (
    <View style={styles.container}>
      {/* Grid Header & Progress */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.headerTitle}>Challenge Calendar</Text>
          <Text style={styles.headerSubtitle}>
            {loggedCount} of {durationDays} days logged
          </Text>
        </View>

        {/* Month Switcher if challenge spans multiple calendar months */}
        {availableMonths.length > 1 ? (
          <View style={styles.monthNavRow}>
            <TouchableOpacity
              onPress={handlePrevMonth}
              disabled={currentMonthIndex === 0}
              style={[
                styles.monthNavBtn,
                currentMonthIndex === 0 && styles.monthNavBtnDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
            >
              <Text style={styles.monthNavArrow}>‹</Text>
            </TouchableOpacity>

            <Text style={styles.monthLabelText}>{monthView.monthLabel}</Text>

            <TouchableOpacity
              onPress={handleNextMonth}
              disabled={currentMonthIndex === availableMonths.length - 1}
              style={[
                styles.monthNavBtn,
                currentMonthIndex === availableMonths.length - 1 &&
                  styles.monthNavBtnDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Next month"
            >
              <Text style={styles.monthNavArrow}>›</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={styles.singleMonthLabelText}>{monthView.monthLabel}</Text>
        )}
      </View>

      {/* Neutral Legend (No punishing/red colors) */}
      <View style={styles.legendContainer}>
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
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.legendUpcoming]} />
          <Text style={styles.legendText}>Upcoming</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.legendOutside]} />
          <Text style={styles.legendText}>Outside</Text>
        </View>
      </View>

      {/* 7-Column Days of Week Header */}
      <View style={styles.daysOfWeekRow}>
        {monthView.daysOfWeek.map((dayName, idx) => (
          <View key={idx} style={styles.dayOfWeekCol}>
            <Text style={styles.dayOfWeekText}>{dayName.slice(0, 1)}</Text>
          </View>
        ))}
      </View>

      {/* Month Weeks Grid */}
      <View style={styles.weeksContainer}>
        {monthView.weeks.map((week, weekIdx) => (
          <View key={weekIdx} style={styles.weekRow}>
            {week.map((cell) => {
              const isLogged = cell.status === 'logged';
              const isToday = cell.status === 'today' || cell.isToday;
              const isMissed = cell.status === 'missed';
              const isUpcoming = cell.status === 'upcoming';
              const isOutside = cell.status === 'outside';

              return (
                <TouchableOpacity
                  key={cell.date}
                  onPress={() => handleCellPress(cell)}
                  disabled={!isLogged}
                  activeOpacity={isLogged ? 0.7 : 1}
                  style={[
                    styles.dayCell,
                    isLogged && styles.cellLogged,
                    isToday && styles.cellToday,
                    isMissed && styles.cellMissed,
                    isUpcoming && styles.cellUpcoming,
                    isOutside && styles.cellOutside,
                  ]}
                  accessibilityRole={isLogged ? 'button' : 'text'}
                  accessibilityLabel={cell.accessibleLabel}
                  accessibilityHint={
                    isLogged ? 'Double tap to view log details' : undefined
                  }
                >
                  <Text
                    style={[
                      styles.dayNumberText,
                      isLogged && styles.textLogged,
                      isToday && styles.textToday,
                      isMissed && styles.textMissed,
                      isUpcoming && styles.textUpcoming,
                      isOutside && styles.textOutside,
                    ]}
                  >
                    {cell.dayOfMonth}
                  </Text>

                  {/* Indicator Icon / Subscript */}
                  <View style={styles.cellSubscriptWrap}>
                    {isLogged ? (
                      <Text style={styles.checkmarkIcon}>✓</Text>
                    ) : isToday ? (
                      <View style={styles.todayIndicatorDot} />
                    ) : isMissed ? (
                      // Neutral subtle dot for missed days (never red or punishing)
                      <View style={styles.missedNeutralDot} />
                    ) : isUpcoming ? (
                      <Text style={styles.upcomingDot}>·</Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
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
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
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
  monthNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  monthNavBtn: {
    width: 26,
    height: 26,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthNavBtnDisabled: {
    opacity: 0.35,
  },
  monthNavArrow: {
    fontSize: 16,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    lineHeight: 18,
  },
  monthLabelText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  singleMonthLabelText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.textSecondary,
  },
  legendContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
    marginBottom: theme.spacing.sm,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: theme.borderRadius.full,
  },
  legendLogged: {
    backgroundColor: theme.colors.success,
  },
  legendToday: {
    backgroundColor: theme.colors.primary,
  },
  legendMissed: {
    backgroundColor: theme.colors.textMuted,
  },
  legendUpcoming: {
    backgroundColor: theme.colors.border,
  },
  legendOutside: {
    backgroundColor: theme.colors.surfaceMuted,
  },
  legendText: {
    fontSize: 10,
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.medium,
  },
  daysOfWeekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  dayOfWeekCol: {
    flex: 1,
    alignItems: 'center',
  },
  dayOfWeekText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
  },
  weeksContainer: {
    gap: 6,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 6,
  },
  dayCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 2,
    backgroundColor: theme.colors.surface,
  },
  cellLogged: {
    backgroundColor: theme.colors.successBg,
    borderColor: theme.colors.successBorder,
  },
  cellToday: {
    backgroundColor: theme.colors.primarySubtle,
    borderColor: theme.colors.primary,
    borderWidth: 2,
  },
  // Neutral missed styling (no red, non-punishing)
  cellMissed: {
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.colors.borderSubtle,
  },
  cellUpcoming: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
  },
  cellOutside: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    opacity: 0.25,
  },
  dayNumberText: {
    fontSize: 12,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.text,
  },
  textLogged: {
    color: theme.colors.successText,
    fontWeight: theme.fontWeight.bold,
  },
  textToday: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
  textMissed: {
    color: theme.colors.textSecondary,
  },
  textUpcoming: {
    color: theme.colors.textMuted,
  },
  textOutside: {
    color: theme.colors.textMuted,
  },
  cellSubscriptWrap: {
    height: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 1,
  },
  checkmarkIcon: {
    fontSize: 9,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.successText,
  },
  todayIndicatorDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.primary,
  },
  // Neutral subtle dot for missed days (slate/neutral)
  missedNeutralDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: theme.colors.textMuted,
  },
  upcomingDot: {
    fontSize: 10,
    color: theme.colors.textMuted,
    lineHeight: 10,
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
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
  },
  blockersText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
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
