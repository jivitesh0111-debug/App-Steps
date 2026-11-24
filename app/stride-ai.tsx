/**
 * app/stride-ai.tsx
 * Stride AI Preview Screen for App Steps:
 * - Adheres to App Steps Design Rules:
 *   - colors.bg (#F5F5F0 Light / #000000 Pure-Black Dark) with 24dp horizontal padding.
 *   - Clean >= 48x48dp back arrow button.
 *   - "Coming soon · Sample data" pill badge clearly displayed in soft Lilac.
 *   - Description card explaining the preview.
 *   - Static sample chat thread showcasing realistic blocker resolution.
 *   - 3 sample prompt chips with soft Lilac/Coral cues.
 *   - Disabled input row with "Coming soon".
 *   - ZERO emojis anywhere. Crisp Feather vector icons only.
 */

import React, { useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../src/context/ThemeContext';
import { AppCard } from '../src/components/ui';
import {
  ChatMessage,
  SamplePrompt,
  STRIDE_AI_DESCRIPTION,
  STATIC_SAMPLE_CHAT,
  SAMPLE_PROMPT_CHIPS,
} from '../src/lib/stride-ai-chat';

export default function StrideAiScreen() {
  const router = useRouter();
  const { colors, typography, isDark } = useTheme();

  const [messages, setMessages] = useState<ChatMessage[]>(() => [...STATIC_SAMPLE_CHAT]);
  const chatScrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  const handleChipPress = (chip: SamplePrompt) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `user-${Date.now()}`,
        sender: 'user',
        text: chip.userText,
        timestamp: 'Just now',
      },
      {
        id: `assistant-${Date.now() + 1}`,
        sender: 'assistant',
        text: chip.cannedReply,
        timestamp: 'Just now',
        badge: 'Preview',
      },
    ]);

    setTimeout(() => {
      chatScrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header bar */}
      <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.headerBackBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={24} color={colors.textPrimary} />
        </Pressable>

        <Text
          style={[
            styles.headerTitle,
            {
              color: colors.textPrimary,
              fontFamily: typography.fontFamilies.bold,
            },
          ]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
        >
          Stride AI
        </Text>

        <View
          style={[
            styles.badgePill,
            {
              backgroundColor: colors.lilacSoft,
              borderColor: colors.lilac,
            },
          ]}
        >
          <Text
            style={[
              styles.badgePillText,
              {
                color: isDark ? colors.lilac : '#5B21B6',
                fontFamily: typography.fontFamilies.semiBold,
              },
            ]}
            numberOfLines={1}
          >
            Coming soon · Sample data
          </Text>
        </View>
      </View>

      <View style={styles.content}>
        {/* Description Banner Card */}
        <AppCard variant="tinted" style={styles.descriptionCard}>
          <View style={styles.descTitleRow}>
            <View style={[styles.descIconWrap, { backgroundColor: colors.lilacSoft }]}>
              <Feather name="cpu" size={16} color={isDark ? colors.lilac : '#7C3AED'} />
            </View>
            <Text
              style={[
                styles.descTitle,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.bold,
                },
              ]}
            >
              {STRIDE_AI_DESCRIPTION.title}
            </Text>
          </View>

          <Text style={[styles.descBody, { color: colors.textSecondary }]}>
            {STRIDE_AI_DESCRIPTION.body}
          </Text>

          <View style={[styles.sampleNoticePill, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}>
            <Feather name="info" size={12} color={colors.coral} />
            <Text style={[styles.sampleNoticeText, { color: isDark ? colors.coral : '#C2410C' }]}>
              Sample interaction below • No network calls or data sent
            </Text>
          </View>
        </AppCard>

        {/* Scrollable Chat Conversation */}
        <ScrollView
          ref={chatScrollRef}
          style={styles.chatScroll}
          contentContainerStyle={styles.chatContent}
          showsVerticalScrollIndicator={false}
        >
          {messages.map((item) => {
            const isUser = item.sender === 'user';
            return (
              <View
                key={item.id}
                style={[
                  styles.messageRow,
                  isUser ? styles.messageRowUser : styles.messageRowAi,
                ]}
              >
                {!isUser ? (
                  <View style={[styles.aiAvatar, { backgroundColor: colors.lilacSoft }]}>
                    <Feather name="cpu" size={14} color={isDark ? colors.lilac : '#7C3AED'} />
                  </View>
                ) : null}

                <View
                  style={[
                    styles.messageBubble,
                    isUser
                      ? [styles.userBubble, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]
                      : [styles.aiBubble, { backgroundColor: colors.surface, borderColor: colors.border }],
                  ]}
                >
                  {!isUser ? (
                    <View style={styles.aiSenderRow}>
                      <Text
                        style={[
                          styles.aiSenderText,
                          {
                            color: isDark ? colors.lilac : '#5B21B6',
                            fontFamily: typography.fontFamilies.semiBold,
                          },
                        ]}
                      >
                        Stride AI
                      </Text>
                      <View style={[styles.aiPreviewTag, { backgroundColor: colors.coralSoft }]}>
                        <Text style={[styles.aiPreviewTagText, { color: isDark ? colors.coral : '#C2410C' }]}>
                          Sample data
                        </Text>
                      </View>
                    </View>
                  ) : null}

                  <Text
                    style={[
                      styles.messageText,
                      {
                        color: colors.textPrimary,
                        fontFamily: typography.fontFamilies.regular,
                      },
                    ]}
                  >
                    {item.text}
                  </Text>

                  <Text style={[styles.timestampText, { color: colors.textTertiary }]}>
                    {item.timestamp}
                  </Text>
                </View>
              </View>
            );
          })}
        </ScrollView>

        {/* Sample Prompt Chips Row */}
        <View style={[styles.chipsContainer, { borderTopColor: colors.border, backgroundColor: colors.bg }]}>
          <Text
            style={[
              styles.chipsLabel,
              {
                color: colors.textTertiary,
                fontFamily: typography.fontFamilies.semiBold,
              },
            ]}
          >
            SAMPLE PROMPTS
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsScroll}
          >
            {SAMPLE_PROMPT_CHIPS.map((chip) => (
              <Pressable
                key={chip.id}
                style={[
                  styles.chipPill,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
                onPress={() => handleChipPress(chip)}
                accessibilityRole="button"
                accessibilityLabel={`Sample prompt: ${chip.label}`}
              >
                <Text
                  style={[
                    styles.chipText,
                    {
                      color: colors.textPrimary,
                      fontFamily: typography.fontFamilies.medium,
                    },
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Disabled Input Row */}
        <View style={[styles.inputRow, { borderTopColor: colors.border, backgroundColor: colors.surface }]}>
          <TextInput
            style={[
              styles.disabledInput,
              {
                backgroundColor: colors.surfaceTint,
                borderColor: colors.border,
                color: colors.textTertiary,
              },
            ]}
            editable={false}
            value=""
            placeholder="Coming soon"
            placeholderTextColor={colors.textTertiary}
          />
          <Pressable
            style={[styles.disabledSendBtn, { backgroundColor: colors.disabledSurface }]}
            disabled
            accessibilityRole="button"
            accessibilityLabel="Send button (disabled)"
          >
            <Feather name="arrow-up" size={18} color={colors.textTertiary} />
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    height: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBackBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -12,
  },
  headerTitle: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  badgePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgePillText: {
    fontSize: 11,
    lineHeight: 14,
  },
  content: {
    flex: 1,
  },
  descriptionCard: {
    marginHorizontal: 24,
    marginTop: 14,
    marginBottom: 8,
    padding: 14,
    borderRadius: 16,
    gap: 8,
  },
  descTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  descIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  descTitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  descBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  sampleNoticePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  sampleNoticeText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
  chatScroll: {
    flex: 1,
  },
  chatContent: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    gap: 12,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  messageRowUser: {
    justifyContent: 'flex-end',
  },
  messageRowAi: {
    justifyContent: 'flex-start',
  },
  aiAvatar: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  messageBubble: {
    maxWidth: '82%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  userBubble: {
    borderBottomRightRadius: 4,
  },
  aiBubble: {
    borderBottomLeftRadius: 4,
  },
  aiSenderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  aiSenderText: {
    fontSize: 12,
    lineHeight: 16,
  },
  aiPreviewTag: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  aiPreviewTagText: {
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  timestampText: {
    fontSize: 10,
    lineHeight: 13,
    alignSelf: 'flex-end',
    marginTop: 2,
  },
  chipsContainer: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  chipsLabel: {
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.5,
  },
  chipsScroll: {
    gap: 8,
  },
  chipPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 12,
    lineHeight: 16,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 12,
    gap: 10,
    borderTopWidth: 1,
  },
  disabledInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  disabledSendBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
