/**
 * app/privacy.tsx
 * Production Privacy Policy screen adhering to App Steps Design Rules:
 * - Free-flowing editorial typography directly on colors.bg (no bento cards).
 * - 24dp horizontal padding with Plus Jakarta Sans typography.
 * - Header bar with >= 48x48dp back button, Feather icon, and theme-adaptive StatusBar.
 * - Zero emojis (removed shield, lock, and bolt icons), no "Beta Release" badge clutter, all privacy clauses intact.
 */

import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../src/features/auth';
import { useTheme } from '../src/context/ThemeContext';
import { AppButton } from '../src/components/ui';

export default function PrivacyPolicyScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { colors, typography, isDark } = useTheme();

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else if (session) {
      router.replace('/');
    } else {
      router.replace('/(auth)/welcome');
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header bar with >= 48x48dp touch target back button */}
      <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={handleBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text
          style={[
            typography.h4,
            styles.headerTitle,
            { color: colors.textPrimary },
          ]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
        >
          Privacy Policy
        </Text>
        <View style={styles.headerRightSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Document Header */}
        <View style={styles.docHeader}>
          <Text
            style={[
              typography.caption,
              styles.metaDate,
              { color: colors.textSecondary },
            ]}
          >
            LAST UPDATED: OCTOBER 2026
          </Text>
          <Text
            style={[
              typography.h1,
              styles.docTitle,
              { color: colors.textPrimary },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            Privacy Policy
          </Text>
          <Text
            style={[
              typography.bodyL,
              styles.docSubtitle,
              { color: colors.textSecondary },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            This policy describes what data App Steps collects, how it is stored in the cloud, and
            how third-party services are used. We believe your project notes and habits belong to you alone.
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 1. Core Principles */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            1. Core Principles
          </Text>

          <View style={styles.subsectionBlock}>
            <Text style={[typography.h4, { color: colors.textPrimary }]}>
              Zero Third-Party Ad Tracking
            </Text>
            <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
              We do not include advertising SDKs, behavioral ad networks, or cross-app tracking
              beacons. We do not sell, rent, or trade your personal information.
            </Text>
          </View>

          <View style={styles.subsectionBlock}>
            <Text style={[typography.h4, { color: colors.textPrimary }]}>
              Row-Level Database Protection
            </Text>
            <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
              Database tables enforce PostgreSQL Row-Level Security (RLS) rules. Your
              authenticated user session can query and update only your own records.
            </Text>
          </View>

          <View style={styles.subsectionBlock}>
            <Text style={[typography.h4, { color: colors.textPrimary }]}>
              Self-Service Deletion
            </Text>
            <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
              You can permanently erase your entire account, authentication record, and all
              stored cloud data anytime directly within the app.
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 2. What Data We Store */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            2. Data We Collect &amp; Cloud Storage
          </Text>

          <View style={styles.subsectionBlock}>
            <Text style={[typography.h4, { color: colors.textPrimary }]}>
              Account Credentials &amp; Profile
            </Text>
            <View style={styles.bulletList}>
              <View style={styles.bulletRow}>
                <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>•</Text>
                <Text style={[typography.body, styles.bulletText, { color: colors.textSecondary }]}>
                  <Text style={{ fontWeight: '700', color: colors.textPrimary }}>Email &amp; Password: </Text>
                  Handled by Supabase Auth using salted password hashes.
                </Text>
              </View>
              <View style={styles.bulletRow}>
                <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>•</Text>
                <Text style={[typography.body, styles.bulletText, { color: colors.textSecondary }]}>
                  <Text style={{ fontWeight: '700', color: colors.textPrimary }}>Display Name &amp; Timezone: </Text>
                  Your profile name and preferred timezone (used to align daily challenge windows to your local calendar).
                </Text>
              </View>
              <View style={styles.bulletRow}>
                <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>•</Text>
                <Text style={[typography.body, styles.bulletText, { color: colors.textSecondary }]}>
                  <Text style={{ fontWeight: '700', color: colors.textPrimary }}>Age &amp; Terms Records: </Text>
                  Timestamps recording your affirmation of being 18+ and acceptance of our terms.
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.subsectionBlock}>
            <Text style={[typography.h4, { color: colors.textPrimary }]}>
              Cloud Storage of Projects &amp; Progress
            </Text>
            <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
              Your project tracking data is stored in the cloud in our Supabase PostgreSQL database
              so your progress syncs reliably across your sessions:
            </Text>
            <View style={styles.bulletList}>
              <View style={styles.bulletRow}>
                <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>•</Text>
                <Text style={[typography.body, styles.bulletText, { color: colors.textSecondary }]}>
                  <Text style={{ fontWeight: '700', color: colors.textPrimary }}>Projects: </Text>
                  Title, category, duration (15 or 30 days), start date, and status (active, paused, completed, abandoned).
                </Text>
              </View>
              <View style={styles.bulletRow}>
                <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>•</Text>
                <Text style={[typography.body, styles.bulletText, { color: colors.textSecondary }]}>
                  <Text style={{ fontWeight: '700', color: colors.textPrimary }}>Daily Work Logs: </Text>
                  The date worked, completion notes, optional blockers, next step, and time spent.
                </Text>
              </View>
              <View style={styles.bulletRow}>
                <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>•</Text>
                <Text style={[typography.body, styles.bulletText, { color: colors.textSecondary }]}>
                  <Text style={{ fontWeight: '700', color: colors.textPrimary }}>Milestones: </Text>
                  Milestone titles, target due dates, and completion status.
                </Text>
              </View>
              <View style={styles.bulletRow}>
                <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>•</Text>
                <Text style={[typography.body, styles.bulletText, { color: colors.textSecondary }]}>
                  <Text style={{ fontWeight: '700', color: colors.textPrimary }}>Streaks &amp; Badges: </Text>
                  Consecutive daily runs and earned milestone badges.
                </Text>
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 3. Third-Party Service Providers */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            3. Third-Party Services
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            App Steps relies on the following third-party infrastructure providers:
          </Text>

          <View style={styles.subsectionBlock}>
            <Text style={[typography.h4, { color: colors.textPrimary }]}>
              Supabase
            </Text>
            <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
              Hosts our cloud PostgreSQL database, handles user authentication, and runs our
              backend functions and account deletion workflows.
            </Text>
          </View>

          <View style={styles.subsectionBlock}>
            <Text style={[typography.h4, { color: colors.textPrimary }]}>
              Brevo
            </Text>
            <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
              Sends transactional authentication emails, such as 6-digit confirmation codes and
              password recovery links. Brevo does not receive your project notes or daily progress logs.
            </Text>
          </View>

          <View style={styles.subsectionBlock}>
            <Text style={[typography.h4, { color: colors.textPrimary }]}>
              Google &amp; GitHub Sign-In
            </Text>
            <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
              Optional social authentication providers that allow you to sign in using your existing
              Google or GitHub account. We only receive your verified email and authentication token;
              we do not access your repositories, files, or contacts.
            </Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 4. Self-Service Deletion */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            4. Self-Service Account Deletion
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            You can permanently purge your data at any time from within the application:
          </Text>

          <View style={[styles.deletionCard, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
            <Text style={[typography.h4, styles.deletionTitle, { color: colors.textPrimary }]}>
              How Account Deletion Works
            </Text>
            <View style={styles.deletionSteps}>
              <Text style={[typography.bodyS, styles.deletionStepText, { color: colors.textSecondary }]}>
                1. Open Manage Account → Delete Account &amp; All Data.
              </Text>
              <Text style={[typography.bodyS, styles.deletionStepText, { color: colors.textSecondary }]}>
                2. Confirm by typing DELETE.
              </Text>
              <Text style={[typography.bodyS, styles.deletionStepText, { color: colors.textSecondary }]}>
                3. Our server function immediately removes your user profile, projects, logs, milestones, streaks, and consent records from the database.
              </Text>
              <Text style={[typography.bodyS, styles.deletionStepText, { color: colors.textSecondary }]}>
                4. Your authentication identity is deleted from Supabase Auth, and local session tokens are cleared from your device.
              </Text>
            </View>
          </View>

          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary, marginTop: 4 }]}>
            Once completed, this deletion is immediate and cannot be recovered.
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 5. Contact & Actions */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            5. Questions or Feedback?
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            For inquiries regarding our privacy practices or data handling, contact us at{' '}
            <Text style={{ color: colors.blue, fontWeight: '700' }}>[CONTACT EMAIL]</Text>.
          </Text>
        </View>

        {/* Action Buttons & Secondary Link */}
        <View style={styles.actionDock}>
          {session ? (
            <AppButton
              title="Manage Account & Data"
              variant="secondary"
              onPress={() => router.push('/account')}
            />
          ) : (
            <AppButton
              title="Return to App"
              variant="primary"
              onPress={handleBack}
            />
          )}

          <Pressable
            onPress={() => router.push('/terms')}
            accessibilityRole="button"
            accessibilityLabel="View Terms of Service"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.linkButton}
          >
            <Text
              style={[
                typography.button,
                { color: isDark ? colors.blue : colors.textPrimary },
              ]}
            >
              View Terms of Service →
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
  },
  headerRightSpacer: {
    width: 48,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 48,
  },
  docHeader: {
    marginBottom: 20,
  },
  metaDate: {
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 8,
    fontWeight: '600',
  },
  docTitle: {
    marginBottom: 10,
  },
  docSubtitle: {
    lineHeight: 22,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 20,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionHeading: {
    marginBottom: 4,
  },
  subsectionBlock: {
    marginTop: 8,
    gap: 4,
  },
  paragraph: {
    lineHeight: 22,
  },
  bulletList: {
    gap: 8,
    marginTop: 4,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletDot: {
    fontSize: 14,
    lineHeight: 22,
  },
  bulletText: {
    flex: 1,
    lineHeight: 22,
  },
  deletionCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    marginVertical: 8,
  },
  deletionTitle: {
    marginBottom: 8,
  },
  deletionSteps: {
    gap: 6,
  },
  deletionStepText: {
    lineHeight: 20,
  },
  actionDock: {
    marginTop: 32,
    gap: 16,
  },
  linkButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
