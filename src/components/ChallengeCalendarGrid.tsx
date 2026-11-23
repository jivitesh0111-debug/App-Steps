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
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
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
  const { colors, typography, isDark } = useTheme();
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
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      {/* Grid Header & Progress */}
      <View style={styles.headerRow}>
        <View style={styles.headerTextGroup}>
          <Text
            style={[
              styles.headerTitle,
              {
                color: colors.textPrimary,
                fontFamily: typography.fontFamilies.bold,
              },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            Challenge Calendar
          </Text>
          <Text
            style={[styles.headerSubtitle, { color: colors.textSecondary }]}
            maxFontSizeMultiplier={1.3}
          >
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
                {
                  backgroundColor: colors.surfaceTint,
                  borderColor: colors.border,
                },
                currentMonthIndex === 0 && styles.monthNavBtnDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
            >
              <Text
                style={[styles.monthNavArrow, { color: colors.textPrimary }]}
                maxFontSizeMultiplier={1.3}
              >
                ‹
              </Text>
            </TouchableOpacity>

            <Text
              style={[
                styles.monthLabelText,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.semiBold,
                },
              ]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
              {monthView.monthLabel}
            </Text>

            <TouchableOpacity
              onPress={handleNextMonth}
              disabled={currentMonthIndex === availableMonths.length - 1}
              style={[
                styles.monthNavBtn,
                {
                  backgroundColor: colors.surfaceTint,
                  borderColor: colors.border,
                },
                currentMonthIndex === availableMonths.length - 1 &&
                  styles.monthNavBtnDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Next month"
            >
              <Text
                style={[styles.monthNavArrow, { color: colors.textPrimary }]}
                maxFontSizeMultiplier={1.3}
              >
                ›
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text
            style={[
              styles.singleMonthLabelText,
              {
                color: colors.textSecondary,
                fontFamily: typography.fontFamilies.semiBold,
              },
            ]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {monthView.monthLabel}
          </Text>
        )}
      </View>

      {/* 4-Accent Legend */}
      <View style={[styles.legendContainer, { borderBottomColor: colors.border }]}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.lime }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            Logged
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.blue }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            Today
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.coral }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            Missed
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.surfaceTint, borderColor: colors.border, borderWidth: 1 }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            Upcoming
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: colors.border }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            Outside
          </Text>
        </View>
      </View>

      {/* 7-Column Days of Week Header */}
      <View style={styles.daysOfWeekRow}>
        {monthView.daysOfWeek.map((dayName, idx) => (
          <View key={idx} style={styles.dayOfWeekCol}>
            <Text
              style={[styles.dayOfWeekText, { color: colors.textTertiary }]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
              {dayName.slice(0, 1)}
            </Text>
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
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                    isLogged && {
                      backgroundColor: colors.limeSoft,
                      borderColor: colors.lime,
                    },
                    isToday && {
                      backgroundColor: colors.blueSoft,
                      borderColor: colors.blue,
                      borderWidth: 2,
                    },
                    isMissed && {
                      backgroundColor: colors.surfaceTint,
                      borderColor: colors.border,
                    },
                    isUpcoming && {
                      backgroundColor: colors.surfaceTint,
                      borderColor: colors.border,
                    },
                    isOutside && {
                      backgroundColor: 'transparent',
                      borderColor: 'transparent',
                      opacity: 0.25,
                    },
                  ]}
                  accessibilityRole={isLogged ? 'button' : 'text'}
                  accessibilityLabel={cell.accessibleLabel}
                  accessibilityHint={
                    isLogged ? 'Double tap to view log details' : undefined
                  }
                >
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.3}
                    style={[
                      styles.dayNumberText,
                      { color: colors.textPrimary },
                      isLogged && {
                        color: isDark ? colors.lime : '#2D6B10',
                        fontWeight: '700',
                      },
                      isToday && {
                        color: isDark ? colors.blue : '#1D4ED8',
                        fontWeight: '700',
                      },
                      isMissed && {
                        color: colors.textSecondary,
                      },
                      isUpcoming && {
                        color: colors.textTertiary,
                      },
                      isOutside && {
                        color: colors.textTertiary,
                      },
                    ]}
                  >
                    {cell.dayOfMonth}
                  </Text>

                  {/* Indicator Icon / Subscript */}
                  <View style={styles.cellSubscriptWrap}>
                    {isLogged ? (
                      <Text
                        style={[
                          styles.checkmarkIcon,
                          { color: isDark ? colors.lime : '#2D6B10' },
                        ]}
                        maxFontSizeMultiplier={1.3}
                      >
                        ✓
                      </Text>
                    ) : isToday ? (
                      <View
                        style={[
                          styles.todayIndicatorDot,
                          { backgroundColor: colors.blue },
                        ]}
                      />
                    ) : isMissed ? (
                      // Subtle Coral dot for missed challenge days
                      <View
                        style={[
                          styles.missedNeutralDot,
                          { backgroundColor: colors.coral },
                        ]}
                      />
                    ) : isUpcoming ? (
                      <Text
                        style={[styles.upcomingDot, { color: colors.textTertiary }]}
                        maxFontSizeMultiplier={1.3}
                      >
                        ·
                      </Text>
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
        <Pressable
          style={[
            styles.modalOverlay,
            {
              backgroundColor: isDark ? 'rgba(0, 0, 0, 0.75)' : 'rgba(15, 23, 42, 0.6)',
            },
          ]}
          onPress={closeModal}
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
            {selectedCell && selectedCell.log ? (
              <ScrollView contentContainerStyle={styles.modalScrollContent}>
                {/* Modal Header */}
                <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
                  <View style={styles.modalHeaderTitleCol}>
                    <View style={styles.modalBadgeRow}>
                      <View
                        style={[
                          styles.dayBadge,
                          {
                            backgroundColor: colors.limeSoft,
                            borderColor: colors.lime,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayBadgeText,
                            { color: isDark ? colors.lime : '#2D6B10' },
                          ]}
                          numberOfLines={1}
                          maxFontSizeMultiplier={1.3}
                        >
                          Day {selectedCell.dayNumber} of {durationDays}
                        </Text>
                      </View>
                      {selectedCell.log.minutes_spent ? (
                        <View
                          style={[
                            styles.minutesBadge,
                            {
                              backgroundColor: colors.surfaceTint,
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          <Feather name="clock" size={11} color={colors.textSecondary} />
                          <Text
                            style={[
                              styles.minutesBadgeText,
                              { color: colors.textSecondary },
                            ]}
                            numberOfLines={1}
                            maxFontSizeMultiplier={1.3}
                          >
                            {selectedCell.log.minutes_spent} min
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text
                      style={[
                        styles.modalDateTitle,
                        {
                          color: colors.textPrimary,
                          fontFamily: typography.fontFamilies.bold,
                        },
                      ]}
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.3}
                    >
                      {formatDisplayDate(selectedCell.date)}
                    </Text>
                  </View>

                  <TouchableOpacity
                    onPress={closeModal}
                    style={styles.closeButton}
                    accessibilityRole="button"
                    accessibilityLabel="Close Details Modal"
                  >
                    <Feather name="x" size={20} color={colors.textSecondary} />
                  </TouchableOpacity>
                </View>

                {/* What Was Completed */}
                <View style={styles.detailSection}>
                  <Text
                    style={[
                      styles.detailSectionLabel,
                      { color: colors.textSecondary },
                    ]}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.3}
                  >
                    WHAT WAS ACCOMPLISHED
                  </Text>
                  <View
                    style={[
                      styles.completedTextBox,
                      {
                        backgroundColor: colors.limeSoft,
                        borderColor: colors.lime,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.completedText,
                        { color: colors.textPrimary },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      {selectedCell.log.what_completed}
                    </Text>
                  </View>
                </View>

                {/* Blockers */}
                {selectedCell.log.blockers ? (
                  <View style={styles.detailSection}>
                    <Text
                      style={[
                        styles.detailSectionLabel,
                        { color: colors.coral },
                      ]}
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.3}
                    >
                      BLOCKERS & ROADBLOCKS
                    </Text>
                    <View
                      style={[
                        styles.blockersTextBox,
                        {
                          backgroundColor: colors.coralSoft,
                          borderColor: colors.coral,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.blockersText,
                          { color: colors.textPrimary },
                        ]}
                        maxFontSizeMultiplier={1.3}
                      >
                        {selectedCell.log.blockers}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {/* Next Step */}
                {selectedCell.log.next_step ? (
                  <View style={styles.detailSection}>
                    <Text
                      style={[
                        styles.detailSectionLabel,
                        { color: isDark ? colors.blue : '#1D4ED8' },
                      ]}
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.3}
                    >
                      NEXT STEP PLANNED
                    </Text>
                    <View
                      style={[
                        styles.nextStepTextBox,
                        {
                          backgroundColor: colors.blueSoft,
                          borderColor: colors.blue,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.nextStepText,
                          { color: colors.textPrimary },
                        ]}
                        maxFontSizeMultiplier={1.3}
                      >
                        {selectedCell.log.next_step}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {/* Close Button */}
                <TouchableOpacity
                  onPress={closeModal}
                  style={[
                    styles.modalCloseBtn,
                    {
                      backgroundColor: colors.surfaceTint,
                      borderColor: colors.border,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.modalCloseBtnText,
                      {
                        color: colors.textPrimary,
                        fontFamily: typography.fontFamilies.semiBold,
                      },
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    Close
                  </Text>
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
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 6,
    marginBottom: 10,
  },
  headerTextGroup: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 160,
  },
  headerTitle: {
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  monthNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  monthNavBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthNavBtnDisabled: {
    opacity: 0.35,
  },
  monthNavArrow: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },
  monthLabelText: {
    fontSize: 12,
    lineHeight: 16,
  },
  singleMonthLabelText: {
    fontSize: 12,
    lineHeight: 16,
    flexShrink: 0,
  },
  legendContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    paddingVertical: 8,
    borderBottomWidth: 1,
    marginBottom: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '600',
  },
  daysOfWeekRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  dayOfWeekCol: {
    flex: 1,
    flexShrink: 1,
    alignItems: 'center',
  },
  dayOfWeekText: {
    fontSize: 11,
    fontWeight: '700',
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
    flexShrink: 1,
    aspectRatio: 1,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 2,
  },
  dayNumberText: {
    fontSize: 12,
    fontWeight: '600',
  },
  cellSubscriptWrap: {
    height: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 1,
  },
  checkmarkIcon: {
    fontSize: 9,
    fontWeight: '800',
  },
  todayIndicatorDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  missedNeutralDot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
  },
  upcomingDot: {
    fontSize: 10,
    lineHeight: 10,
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
    maxHeight: '80%',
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
    alignItems: 'flex-start',
    marginBottom: 14,
    borderBottomWidth: 1,
    paddingBottom: 10,
  },
  modalHeaderTitleCol: {
    flex: 1,
    flexShrink: 1,
  },
  modalBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
    flexWrap: 'wrap',
  },
  dayBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  dayBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  minutesBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  minutesBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  modalDateTitle: {
    fontSize: 18,
    lineHeight: 24,
  },
  closeButton: {
    padding: 4,
    marginLeft: 8,
  },
  detailSection: {
    marginBottom: 14,
  },
  detailSectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  completedTextBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  completedText: {
    fontSize: 13,
    lineHeight: 18,
  },
  blockersTextBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  blockersText: {
    fontSize: 13,
    lineHeight: 18,
  },
  nextStepTextBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  nextStepText: {
    fontSize: 13,
    lineHeight: 18,
  },
  modalCloseBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  modalCloseBtnText: {
    fontSize: 14,
    lineHeight: 18,
  },
});
