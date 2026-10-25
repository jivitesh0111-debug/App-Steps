import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Modal,
  ScrollView,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../theme';

export interface StrideAiSidePillProps {
  category?: string;
  projectName?: string;
}

type ViewMode = 'none' | 'menu' | 'floating' | 'fullscreen';

export function StrideAiSidePill({ category, projectName }: StrideAiSidePillProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('none');
  const insets = useSafeAreaInsets();

  const closeAll = () => setViewMode('none');

  return (
    <>
      {/* Floating Stride AI Pill - Positioned bottom-right above safe area with margin */}
      <TouchableOpacity
        style={[
          styles.floatingPill,
          { bottom: Math.max(insets.bottom, 16) + 12 },
        ]}
        onPress={() => setViewMode('menu')}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Open Stride AI"
      >
        <Text style={styles.floatingPillText} maxFontSizeMultiplier={1.3}>
          Stride AI
        </Text>
      </TouchableOpacity>

      {/* Mode Selection Menu / Sheet */}
      <Modal
        visible={viewMode === 'menu'}
        transparent
        animationType="fade"
        onRequestClose={closeAll}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={closeAll}
        >
          <TouchableOpacity
            style={styles.menuSheet}
            activeOpacity={1}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.menuHeader}>
              <View style={styles.menuTitleRow}>
                <Text style={styles.menuTitle} maxFontSizeMultiplier={1.3}>
                  Stride AI
                </Text>
                <View style={styles.comingSoonBadge}>
                  <Text style={styles.comingSoonBadgeText} maxFontSizeMultiplier={1.3}>
                    COMING SOON
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={closeAll}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.closeBtn}
              >
                <Text style={styles.closeBtnText} maxFontSizeMultiplier={1.3}>
                  ✕
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.menuSubtitle} maxFontSizeMultiplier={1.3}>
              Select your preferred view mode for Stride AI:
            </Text>

            <TouchableOpacity
              style={styles.modeOptionCard}
              onPress={() => setViewMode('floating')}
              activeOpacity={0.7}
            >
              <View style={styles.modeOptionIconBox}>
                <Text style={styles.modeOptionIcon}>🗗</Text>
              </View>
              <View style={styles.modeOptionContent}>
                <Text style={styles.modeOptionTitle} maxFontSizeMultiplier={1.3}>
                  Floating Window
                </Text>
                <Text style={styles.modeOptionDesc} maxFontSizeMultiplier={1.3}>
                  Compact overlay card right on top of your screen.
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modeOptionCard}
              onPress={() => setViewMode('fullscreen')}
              activeOpacity={0.7}
            >
              <View style={styles.modeOptionIconBox}>
                <Text style={styles.modeOptionIcon}>⛶</Text>
              </View>
              <View style={styles.modeOptionContent}>
                <Text style={styles.modeOptionTitle} maxFontSizeMultiplier={1.3}>
                  Full Screen
                </Text>
                <Text style={styles.modeOptionDesc} maxFontSizeMultiplier={1.3}>
                  Expanded interactive preview with roadmap.
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={closeAll}>
              <Text style={styles.cancelBtnText} maxFontSizeMultiplier={1.3}>
                Cancel
              </Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Floating Window View Mode */}
      <Modal
        visible={viewMode === 'floating'}
        transparent
        animationType="fade"
        onRequestClose={closeAll}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.floatingCard}>
            {/* Header */}
            <View style={styles.floatingHeader}>
              <View style={styles.floatingTitleGroup}>
                <Text style={styles.floatingTitle} maxFontSizeMultiplier={1.3}>
                  Stride AI
                </Text>
                <View style={styles.comingSoonPill}>
                  <Text style={styles.comingSoonPillText} maxFontSizeMultiplier={1.3}>
                    COMING SOON
                  </Text>
                </View>
              </View>
              <View style={styles.floatingActionRow}>
                <TouchableOpacity
                  onPress={() => setViewMode('fullscreen')}
                  style={styles.switchModeBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="Switch to Full Screen"
                >
                  <Text style={styles.switchModeText}>⛶</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={closeAll}
                  style={styles.closeRoundBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="Close Floating Window"
                >
                  <Text style={styles.closeRoundText}>✕</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Subtitle */}
            <Text style={styles.copilotSubtitle} maxFontSizeMultiplier={1.3}>
              Stride AI Preview
            </Text>

            {/* Polished Core Copy */}
            <Text style={styles.copilotBody} maxFontSizeMultiplier={1.3}>
              Your context-aware build partner. Stride AI analyzes your project description, category, and daily blockers to turn vague roadblocks into concrete 15-minute execution steps.
            </Text>

            {/* Feature Pills */}
            <View style={styles.featurePillsRow}>
              <View style={styles.featurePill}>
                <Text style={styles.featurePillText} maxFontSizeMultiplier={1.3}>
                  🎯 Blocker Analysis
                </Text>
              </View>
              <View style={styles.featurePill}>
                <Text style={styles.featurePillText} maxFontSizeMultiplier={1.3}>
                  ⚡ 15-Min Execution
                </Text>
              </View>
              <View style={styles.featurePill}>
                <Text style={styles.featurePillText} maxFontSizeMultiplier={1.3}>
                  🧠 Context-Aware
                </Text>
              </View>
            </View>

            {/* Bottom Actions */}
            <View style={styles.floatingFooter}>
              <TouchableOpacity
                style={styles.expandToFullBtn}
                onPress={() => setViewMode('fullscreen')}
              >
                <Text style={styles.expandToFullText} maxFontSizeMultiplier={1.3}>
                  Expand to Full Screen →
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Full Screen View Mode */}
      <Modal
        visible={viewMode === 'fullscreen'}
        animationType="slide"
        onRequestClose={closeAll}
      >
        <SafeAreaView style={styles.fullScreenSafeArea}>
          {/* Header */}
          <View style={styles.fullScreenHeader}>
            <TouchableOpacity
              onPress={closeAll}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Back to Project"
            >
              <Text style={styles.backBtnText} maxFontSizeMultiplier={1.3}>
                ← Back
              </Text>
            </TouchableOpacity>

            <View style={styles.fullScreenHeaderRight}>
              <TouchableOpacity
                onPress={() => setViewMode('floating')}
                style={styles.floatSwitchBtn}
                accessibilityRole="button"
                accessibilityLabel="Switch to Floating Window"
              >
                <Text style={styles.floatSwitchText} maxFontSizeMultiplier={1.3}>
                  🗗 Floating Window
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={closeAll}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Text style={styles.closeBtnText} maxFontSizeMultiplier={1.3}>
                  ✕
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.fullScreenContent}>
            {/* Hero Card */}
            <View style={styles.fullScreenHero}>
              <View style={styles.heroBadgeRow}>
                <Text style={styles.heroBadgeTitle} maxFontSizeMultiplier={1.3}>
                  STRIDE AI
                </Text>
                <View style={styles.comingSoonBadge}>
                  <Text style={styles.comingSoonBadgeText} maxFontSizeMultiplier={1.3}>
                    COMING SOON
                  </Text>
                </View>
              </View>

              <Text style={styles.heroTitle} maxFontSizeMultiplier={1.3}>
                Stride AI
              </Text>

              {/* Polished Core Copy */}
              <Text style={styles.heroBody} maxFontSizeMultiplier={1.3}>
                Your context-aware build partner. Stride AI analyzes your project description, category, and daily blockers to turn vague roadblocks into concrete 15-minute execution steps.
              </Text>
            </View>

            {/* Interactive Preview of How Stride AI Works */}
            <View style={styles.previewSection}>
              <Text style={styles.previewHeading} maxFontSizeMultiplier={1.3}>
                HOW STRIDE AI WORKS
              </Text>

              <View style={styles.stepCard}>
                <View style={styles.stepBadge}>
                  <Text style={styles.stepBadgeText} maxFontSizeMultiplier={1.3}>
                    1. YOUR INPUT
                  </Text>
                </View>
                <Text style={styles.stepTitle} maxFontSizeMultiplier={1.3}>
                  Daily Blocker Logged
                </Text>
                <Text style={styles.stepExample} maxFontSizeMultiplier={1.3}>
                  &ldquo;Stuck on structuring the SQLite schema for local offline caching.&rdquo;
                </Text>
              </View>

              <View style={styles.stepCard}>
                <View style={[styles.stepBadge, styles.stepBadgeAi]}>
                  <Text style={[styles.stepBadgeText, styles.stepBadgeAiText]} maxFontSizeMultiplier={1.3}>
                    2. STRIDE AI
                  </Text>
                </View>
                <Text style={styles.stepTitle} maxFontSizeMultiplier={1.3}>
                  Actionable 15-Minute Slice
                </Text>
                <Text style={styles.stepExample} maxFontSizeMultiplier={1.3}>
                  &ldquo;Define just 2 core tables in a scratch file first, test one INSERT query, and commit.&rdquo;
                </Text>
              </View>

              <View style={styles.stepCard}>
                <View style={[styles.stepBadge, styles.stepBadgeSuccess]}>
                  <Text style={[styles.stepBadgeText, styles.stepBadgeSuccessText]} maxFontSizeMultiplier={1.3}>
                    3. OUTCOME
                  </Text>
                </View>
                <Text style={styles.stepTitle} maxFontSizeMultiplier={1.3}>
                  Unblocked Daily Momentum
                </Text>
                <Text style={styles.stepExampleSuccess} maxFontSizeMultiplier={1.3}>
                  ✓ Streak preserved • Progress made • No zero days
                </Text>
              </View>
            </View>

            {/* Capabilities Overview */}
            <View style={styles.featuresSection}>
              <Text style={styles.previewHeading} maxFontSizeMultiplier={1.3}>
                STRIDE AI CAPABILITIES
              </Text>

              <View style={styles.featureItem}>
                <Text style={styles.featureItemIcon}>🧩</Text>
                <View style={styles.featureItemTextGroup}>
                  <Text style={styles.featureItemTitle} maxFontSizeMultiplier={1.3}>
                    Contextual Problem Slicing
                  </Text>
                  <Text style={styles.featureItemDesc} maxFontSizeMultiplier={1.3}>
                    Breaks daunting challenges into 15-minute, single-focus micro-actions tailored to your project category.
                  </Text>
                </View>
              </View>

              <View style={styles.featureItem}>
                <Text style={styles.featureItemIcon}>🛡️</Text>
                <View style={styles.featureItemTextGroup}>
                  <Text style={styles.featureItemTitle} maxFontSizeMultiplier={1.3}>
                    Streak Shielding
                  </Text>
                  <Text style={styles.featureItemDesc} maxFontSizeMultiplier={1.3}>
                    Prevents zero days by offering minimum viable daily progress options when you are running short on time.
                  </Text>
                </View>
              </View>

              <View style={styles.featureItem}>
                <Text style={styles.featureItemIcon}>💡</Text>
                <View style={styles.featureItemTextGroup}>
                  <Text style={styles.featureItemTitle} maxFontSizeMultiplier={1.3}>
                    Blocker Antidotes
                  </Text>
                  <Text style={styles.featureItemDesc} maxFontSizeMultiplier={1.3}>
                    Analyzes patterns across past project logs to suggest solutions for recurring roadblocks.
                  </Text>
                </View>
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  floatingPill: {
    position: 'absolute',
    right: 16,
    zIndex: 999,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: theme.borderRadius.full,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 10,
  },
  floatingPillText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.extraBold,
    color: '#ffffff',
    letterSpacing: 0.5,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.lg,
  },
  menuSheet: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 8,
  },
  menuHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xs,
  },
  menuTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  menuTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  comingSoonBadge: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  comingSoonBadgeText: {
    fontSize: 9,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primaryHover,
    letterSpacing: 0.5,
  },
  closeBtn: {
    padding: theme.spacing.xs,
  },
  closeBtnText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.bold,
  },
  menuSubtitle: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
    lineHeight: 18,
  },
  modeOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    gap: theme.spacing.md,
  },
  modeOptionIconBox: {
    width: 38,
    height: 38,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeOptionIcon: {
    fontSize: 18,
  },
  modeOptionContent: {
    flex: 1,
  },
  modeOptionTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 2,
  },
  modeOptionDesc: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 16,
  },
  cancelBtn: {
    alignItems: 'center',
    paddingVertical: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  cancelBtnText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  floatingCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.primary,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 10,
  },
  floatingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  floatingTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  floatingTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
  },
  comingSoonPill: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 1,
    borderRadius: theme.borderRadius.full,
  },
  comingSoonPillText: {
    fontSize: 9,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primaryHover,
  },
  floatingActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs,
  },
  switchModeBtn: {
    padding: theme.spacing.xs,
  },
  switchModeText: {
    fontSize: 16,
    color: theme.colors.textSecondary,
  },
  closeRoundBtn: {
    padding: theme.spacing.xs,
  },
  closeRoundText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.bold,
  },
  copilotSubtitle: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    marginBottom: theme.spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  copilotBody: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
    marginBottom: theme.spacing.md,
  },
  featurePillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: theme.spacing.md,
  },
  featurePill: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
  },
  featurePillText: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  floatingFooter: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingTop: theme.spacing.sm,
    alignItems: 'flex-end',
  },
  expandToFullBtn: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.xs,
  },
  expandToFullText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  fullScreenSafeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  fullScreenHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
  },
  backBtn: {
    paddingVertical: theme.spacing.xs,
  },
  backBtnText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  fullScreenHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  floatSwitchBtn: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.md,
  },
  floatSwitchText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.textSecondary,
  },
  fullScreenContent: {
    padding: theme.spacing.lg,
    paddingBottom: theme.spacing.xxxl,
  },
  fullScreenHero: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.primaryLight,
    borderWidth: 1,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.primary,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.xl,
    marginBottom: theme.spacing.xl,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: theme.spacing.xs,
  },
  heroBadgeTitle: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.primary,
    letterSpacing: 0.8,
  },
  heroTitle: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  heroBody: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    lineHeight: 24,
  },
  previewSection: {
    marginBottom: theme.spacing.xl,
  },
  previewHeading: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: theme.spacing.md,
  },
  stepCard: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  stepBadge: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
    marginBottom: 4,
  },
  stepBadgeText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
    letterSpacing: 0.5,
  },
  stepBadgeAi: {
    backgroundColor: theme.colors.primaryLight,
  },
  stepBadgeAiText: {
    color: theme.colors.primaryHover,
  },
  stepBadgeSuccess: {
    backgroundColor: theme.colors.successBg,
  },
  stepBadgeSuccessText: {
    color: theme.colors.successText,
  },
  stepTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 2,
  },
  stepExample: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontStyle: 'italic',
    lineHeight: 18,
  },
  stepExampleSuccess: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.successText,
    fontWeight: theme.fontWeight.medium,
    lineHeight: 18,
  },
  featuresSection: {
    marginBottom: theme.spacing.xl,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    gap: theme.spacing.md,
  },
  featureItemIcon: {
    fontSize: 22,
    marginTop: 2,
  },
  featureItemTextGroup: {
    flex: 1,
  },
  featureItemTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 2,
  },
  featureItemDesc: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 18,
  },
});
