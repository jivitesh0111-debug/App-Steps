import React from 'react';
import { StyleSheet, Text, View, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../src/components/ui';
import { useAuth } from '../src/features/auth';

export default function HomeScreen() {
  const { user, profile, signOut } = useAuth();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Sprint 1: Auth Verified</Text>
          </View>

          <Text style={styles.welcomeText}>Hello,</Text>
          <Text style={styles.displayName}>
            {profile?.display_name ?? user?.user_metadata?.display_name ?? 'Builder'}
          </Text>

          <View style={styles.infoRow}>
            <Text style={styles.label}>Email:</Text>
            <Text style={styles.value}>{user?.email ?? 'Unknown'}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>Timezone:</Text>
            <Text style={styles.value}>
              {profile?.timezone_name ?? user?.user_metadata?.timezone_name ?? 'UTC'}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>Status:</Text>
            <Text style={[styles.value, styles.verifiedText]}>Email Verified ✓</Text>
          </View>
        </View>

        <View style={styles.statusSection}>
          <Text style={styles.statusTitle}>Sprint 1 Gate Passed</Text>
          <Text style={styles.statusDesc}>
            Database migrations, Row-Level Security, secure RPCs, and Supabase Auth integration are active.
          </Text>
        </View>

        <Button
          title="Sign Out"
          variant="outline"
          onPress={signOut}
          style={styles.signOutBtn}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingVertical: 32,
    justifyContent: 'space-between',
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    marginTop: 16,
  },
  badge: {
    backgroundColor: '#e0f2fe',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 16,
  },
  badgeText: {
    color: '#0284c7',
    fontSize: 12,
    fontWeight: '700',
  },
  welcomeText: {
    fontSize: 16,
    color: '#64748b',
  },
  displayName: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 20,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  label: {
    fontSize: 14,
    color: '#64748b',
    fontWeight: '500',
  },
  value: {
    fontSize: 14,
    color: '#1e293b',
    fontWeight: '600',
  },
  verifiedText: {
    color: '#16a34a',
  },
  statusSection: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 20,
    marginVertical: 20,
    borderLeftWidth: 4,
    borderLeftColor: '#0284c7',
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 4,
  },
  statusDesc: {
    fontSize: 14,
    color: '#64748b',
    lineHeight: 20,
  },
  signOutBtn: {
    marginTop: 16,
  },
});
