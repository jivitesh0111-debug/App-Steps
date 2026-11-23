/**
 * app/terms.tsx
 * Production Terms of Service screen adhering to App Steps Design Rules:
 * - Free-flowing editorial typography directly on colors.bg (no bento cards).
 * - 24dp horizontal padding with Plus Jakarta Sans typography.
 * - Header bar with >= 48x48dp back button, Feather icon, and theme-adaptive StatusBar.
 * - Zero emojis, no "Beta Release" badge clutter, all legal clauses intact.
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

export default function TermsScreen() {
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
          Terms of Service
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
            Terms of Service
          </Text>
          <Text
            style={[
              typography.bodyL,
              styles.docSubtitle,
              { color: colors.textSecondary },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            These plain-language terms describe the agreement between you and App Steps for using
            the personal challenge tracker.
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 1. Eligibility */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            1. Eligibility
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            App Steps is strictly intended for individuals who are at least 18 years of age. By
            creating an account, confirming consent, or using the application, you affirm that you
            are 18 years of age or older and legally capable of agreeing to these terms.
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 2. Your Account */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            2. Your Account &amp; Security
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            You are responsible for maintaining the confidentiality of your account credentials
            (email, password, or connected third-party provider accounts) and for all actions taken
            under your account. If you suspect unauthorized access, please notify us immediately at{' '}
            <Text style={{ color: colors.blue, fontWeight: '700' }}>[CONTACT EMAIL]</Text>.
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 3. Your Logs Stay Yours */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            3. Your Logs Stay Yours (Ownership)
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            You retain 100% ownership, copyright, and intellectual property rights over everything
            you record in App Steps. This includes your project names, descriptions, daily progress
            notes, blockers, next steps, time logs, and milestone goals.
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            App Steps claims no intellectual property rights, commercial licenses, or ownership
            over what you write, design, or build.
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 4. Acceptable Use */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            4. Acceptable Use
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            You agree to use App Steps solely for lawful personal project tracking. You agree not to:
          </Text>
          <View style={styles.bulletList}>
            <View style={styles.bulletRow}>
              <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>•</Text>
              <Text style={[typography.body, styles.bulletText, { color: colors.textSecondary }]}>
                Attempt to probe, tamper with, bypass, or circumvent database Row-Level Security rules.
              </Text>
            </View>
            <View style={styles.bulletRow}>
              <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>•</Text>
              <Text style={[typography.body, styles.bulletText, { color: colors.textSecondary }]}>
                Interfere with or disrupt the application, servers, or networks connected to App Steps.
              </Text>
            </View>
            <View style={styles.bulletRow}>
              <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>•</Text>
              <Text style={[typography.body, styles.bulletText, { color: colors.textSecondary }]}>
                Transmit malicious code, automated scraping bots, or unauthorized API requests.
              </Text>
            </View>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 5. No Warranty */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            5. No Warranty (&ldquo;As-Is&rdquo; Service)
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            App Steps is currently provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo;
            basis. While we employ rigorous database safeguards and encrypted cloud storage, we make
            no express or implied warranties regarding 100% uninterrupted service availability,
            fitness for a specific purpose, or total error-free operation.
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 6. Termination and Deletion */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            6. Termination &amp; Self-Service Deletion
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            You may stop using App Steps at any time. You can permanently erase your entire account,
            authentication identity, and all stored projects and logs at any moment via the in-app
            &ldquo;Delete Account &amp; All Data&rdquo; button inside Manage Account.
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            We reserve the right to suspend or terminate access to accounts that violate these
            acceptable use rules or attempt security attacks against the service.
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 7. Changes to Terms */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            7. Changes to These Terms
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            We may update these terms as new features are added. When terms change, we will update the
            &ldquo;Last Updated&rdquo; date at the top of this document. Continued use of App Steps
            following updates indicates your agreement to the updated terms.
          </Text>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {/* 8. Contact & Action */}
        <View style={styles.sectionBlock}>
          <Text
            style={[
              typography.h3,
              styles.sectionHeading,
              { color: colors.textPrimary },
            ]}
          >
            8. Contact Us
          </Text>
          <Text style={[typography.body, styles.paragraph, { color: colors.textSecondary }]}>
            If you have questions, feedback, or concerns regarding these terms, please contact us
            at <Text style={{ color: colors.blue, fontWeight: '700' }}>[CONTACT EMAIL]</Text>.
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
            onPress={() => router.push('/privacy')}
            accessibilityRole="button"
            accessibilityLabel="View Privacy Policy"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.linkButton}
          >
            <Text
              style={[
                typography.button,
                { color: isDark ? colors.blue : colors.textPrimary },
              ]}
            >
              View Privacy Policy →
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
