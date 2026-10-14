import React from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Button } from '../../src/components/ui';

export default function WelcomeScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Android Beta · 18+ Only</Text>
          </View>
          <Text style={styles.title}>App Steps</Text>
          <Text style={styles.subtitle}>
            Finish your personal projects through structured 15-day or 30-day challenges.
          </Text>
        </View>

        <View style={styles.featureList}>
          <View style={styles.featureItem}>
            <Text style={styles.featureIcon}>🎯</Text>
            <View style={styles.featureTextContainer}>
              <Text style={styles.featureTitle}>Clear Timeframes</Text>
              <Text style={styles.featureDesc}>
                Focus on one realistic 15 or 30-day goal without project management overhead.
              </Text>
            </View>
          </View>

          <View style={styles.featureItem}>
            <Text style={styles.featureIcon}>👥</Text>
            <View style={styles.featureTextContainer}>
              <Text style={styles.featureTitle}>Private Challenge Groups</Text>
              <Text style={styles.featureDesc}>
                Show up alongside up to 10 peers. Ranked strictly by days logged, not hours or volume.
              </Text>
            </View>
          </View>

          <View style={styles.featureItem}>
            <Text style={styles.featureIcon}>🔒</Text>
            <View style={styles.featureTextContainer}>
              <Text style={styles.featureTitle}>Private by Default</Text>
              <Text style={styles.featureDesc}>
                Your daily notes, blockers, and project details are never exposed to other members.
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.actions}>
          <Button
            title="Create Account"
            variant="primary"
            onPress={() => router.push('/(auth)/sign-up')}
          />
          <Button
            title="Sign In"
            variant="outline"
            onPress={() => router.push('/(auth)/sign-in')}
          />
          <Text style={styles.disclaimer}>
            By continuing, you agree to our Terms of Service and acknowledge our Privacy Notice.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingVertical: 32,
    justifyContent: 'space-between',
  },
  header: {
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 28,
  },
  badge: {
    backgroundColor: '#e0f2fe',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginBottom: 16,
  },
  badgeText: {
    color: '#0369a1',
    fontSize: 12,
    fontWeight: '600',
  },
  title: {
    fontSize: 34,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 10,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 16,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 24,
    paddingHorizontal: 8,
  },
  featureList: {
    marginVertical: 12,
  },
  featureItem: {
    flexDirection: 'row',
    marginBottom: 20,
    alignItems: 'flex-start',
  },
  featureIcon: {
    fontSize: 24,
    marginRight: 14,
    marginTop: 2,
  },
  featureTextContainer: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1e293b',
    marginBottom: 4,
  },
  featureDesc: {
    fontSize: 14,
    color: '#64748b',
    lineHeight: 20,
  },
  actions: {
    marginTop: 24,
  },
  disclaimer: {
    fontSize: 12,
    color: '#94a3b8',
    textAlign: 'center',
    marginTop: 14,
    lineHeight: 18,
  },
});
