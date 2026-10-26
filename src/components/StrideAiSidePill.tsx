import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Modal,
  ScrollView,
  TextInput,
  Animated,
  PanResponder,
  PanResponderInstance,
  useWindowDimensions,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../theme';
import {
  ChatMessage,
  QUICK_PROMPTS,
  getInitialGreeting,
  generateAiResponse,
  createUserMessage,
  clampFloatingPosition,
  shouldSnapToFullScreen,
  clampWindowDimensions,
} from '../lib/stride-ai-chat';

export interface StrideAiSidePillProps {
  category?: string;
  projectName?: string;
}

type ViewMode = 'none' | 'menu' | 'floating' | 'fullscreen';
type FullScreenTab = 'chat' | 'capabilities';

export function StrideAiSidePill({ category, projectName }: StrideAiSidePillProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('none');
  const [fullScreenTab, setFullScreenTab] = useState<FullScreenTab>('chat');
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();

  // Persistent chat conversation state
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    getInitialGreeting(projectName, category),
  ]);
  const [inputText, setInputText] = useState('');
  const chatScrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const fullScreenChatScrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  // Floating Window dimension state
  const initialWidth = Math.min(340, screenWidth - 24);
  const initialHeight = Math.min(460, Math.round(screenHeight * 0.58));
  const [windowWidth, setWindowWidth] = useState(initialWidth);
  const [windowHeight, setWindowHeight] = useState(initialHeight);
  const [isNearFullScreenSnap, setIsNearFullScreenSnap] = useState(false);

  // Floating window position state
  const initialX = Math.max(8, Math.round((screenWidth - initialWidth) / 2));
  const initialY = Math.max(insets.top + 16, Math.round((screenHeight - initialHeight) / 3));

  const [pan] = useState(() => new Animated.ValueXY({ x: initialX, y: initialY }));
  const currentPos = useRef({ x: initialX, y: initialY });
  const startDragPos = useRef({ x: initialX, y: initialY });
  const startResizeHeight = useRef(initialHeight);
  const startResizeWidth = useRef(initialWidth);

  // Keep latest dimensions accessible to PanResponder callbacks without re-creating handlers
  const latestDims = useRef({
    windowWidth,
    windowHeight,
    screenWidth,
    screenHeight,
    insets,
  });
  useEffect(() => {
    latestDims.current = {
      windowWidth,
      windowHeight,
      screenWidth,
      screenHeight,
      insets,
    };
  }, [windowWidth, windowHeight, screenWidth, screenHeight, insets]);

  // Auto-scroll chat to latest message
  useEffect(() => {
    const timer = setTimeout(() => {
      chatScrollRef.current?.scrollToEnd({ animated: true });
      fullScreenChatScrollRef.current?.scrollToEnd({ animated: true });
    }, 80);
    return () => clearTimeout(timer);
  }, [messages, viewMode]);

  const closeAll = () => setViewMode('none');
  const minimizeToPill = () => setViewMode('none');
  const expandToFullScreen = () => {
    setIsNearFullScreenSnap(false);
    setViewMode('fullscreen');
  };
  const switchToFloating = () => {
    setIsNearFullScreenSnap(false);
    setViewMode('floating');
  };

  // PanResponders for moving and resizing the floating window
  const [headerPanResponder, setHeaderPanResponder] = useState<PanResponderInstance | null>(null);
  const [resizePanResponder, setResizePanResponder] = useState<PanResponderInstance | null>(null);

  useEffect(() => {
    const hPan = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) =>
        Math.abs(gestureState.dx) > 2 || Math.abs(gestureState.dy) > 2,
      onPanResponderGrant: () => {
        startDragPos.current = { ...currentPos.current };
      },
      onPanResponderMove: (_, gestureState) => {
        const rawX = startDragPos.current.x + gestureState.dx;
        const rawY = startDragPos.current.y + gestureState.dy;
        const { windowWidth: w, windowHeight: h, screenWidth: sw, screenHeight: sh, insets: ins } =
          latestDims.current;
        const clamped = clampFloatingPosition(rawX, rawY, w, h, sw, sh, ins);
        currentPos.current = clamped;
        pan.setValue(clamped);
      },
      onPanResponderRelease: () => {
        // Position remains at clamped coordinates
      },
    });

    const rPan = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) =>
        Math.abs(gestureState.dx) > 2 || Math.abs(gestureState.dy) > 2,
      onPanResponderGrant: () => {
        startResizeHeight.current = latestDims.current.windowHeight;
        startResizeWidth.current = latestDims.current.windowWidth;
      },
      onPanResponderMove: (_, gestureState) => {
        const targetH = startResizeHeight.current + gestureState.dy;
        const targetW = startResizeWidth.current + gestureState.dx;
        const { screenWidth: sw, screenHeight: sh } = latestDims.current;
        const dims = clampWindowDimensions(targetW, targetH, sw, sh);

        setWindowWidth(dims.width);
        setWindowHeight(dims.height);

        // Check if pulled downward past ~78% of viewport height
        const nearSnap = shouldSnapToFullScreen(targetH, sh, 0.78);
        setIsNearFullScreenSnap(nearSnap);
      },
      onPanResponderRelease: (_, gestureState) => {
        const finalH = startResizeHeight.current + gestureState.dy;
        if (shouldSnapToFullScreen(finalH, latestDims.current.screenHeight, 0.78)) {
          setIsNearFullScreenSnap(false);
          setViewMode('fullscreen');
        } else {
          setIsNearFullScreenSnap(false);
        }
      },
    });

    setHeaderPanResponder(hPan);
    setResizePanResponder(rPan);
  }, [pan]);

  // Message submission handler
  const handleSendMessage = (textToSend?: string) => {
    const query = (textToSend || inputText).trim();
    if (!query) return;

    setMessages((prev) => {
      const userMsg = createUserMessage(query, prev.length + 1);
      const aiMsg = generateAiResponse(query, projectName, category, prev.length + 2);
      return [...prev, userMsg, aiMsg];
    });
    setInputText('');
  };

  // Shared Chat Interface Renderer
  const renderChatInterface = (isCompact: boolean) => (
    <View style={[styles.chatContainer, isCompact && styles.chatContainerCompact]}>
      {/* Context Subtitle */}
      <View style={styles.chatContextBar}>
        <Text style={styles.chatContextText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {projectName
            ? `Copilot active for ${projectName} (${category ? category.replace('_', ' ') : 'General'})`
            : 'Stride AI • Daily momentum & blocker copilot preview'}
        </Text>
      </View>

      {/* Message List */}
      <ScrollView
        ref={isCompact ? chatScrollRef : fullScreenChatScrollRef}
        style={styles.chatMessagesScroll}
        contentContainerStyle={styles.chatMessagesContent}
        keyboardShouldPersistTaps="handled"
      >
        {messages.map((item) => {
          const isUser = item.sender === 'user';
          return (
            <View
              key={item.id}
              style={[styles.messageBubbleRow, isUser ? styles.messageRowUser : styles.messageRowAi]}
            >
              {!isUser && (
                <View style={styles.aiAvatar}>
                  <Text style={styles.aiAvatarText}>🤖</Text>
                </View>
              )}

              <View
                style={[
                  styles.messageBubble,
                  isUser ? styles.userBubble : styles.aiBubble,
                  isCompact && styles.compactBubble,
                ]}
              >
                {!isUser && (
                  <View style={styles.aiBubbleHeader}>
                    <Text style={styles.aiSenderLabel} maxFontSizeMultiplier={1.3}>
                      Stride AI
                    </Text>
                    {item.badge ? (
                      <View style={styles.previewBadgePill}>
                        <Text style={styles.previewBadgeText} maxFontSizeMultiplier={1.3}>
                          {item.badge}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                )}
                <Text
                  style={[styles.messageText, isUser ? styles.userMessageText : styles.aiMessageText]}
                  maxFontSizeMultiplier={1.3}
                >
                  {item.text}
                </Text>
                <Text
                  style={[styles.timestampText, isUser ? styles.userTimestamp : styles.aiTimestamp]}
                  maxFontSizeMultiplier={1.3}
                >
                  {item.timestamp}
                </Text>
              </View>
            </View>
          );
        })}
      </ScrollView>

      {/* Starter Quick-Prompt Chips */}
      <View style={styles.chipsSection}>
        <Text style={styles.chipsLabel} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          QUICK ACTIONS
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {QUICK_PROMPTS.map((prompt) => (
            <TouchableOpacity
              key={prompt}
              style={styles.promptChip}
              onPress={() => handleSendMessage(prompt)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Ask: ${prompt}`}
            >
              <Text style={styles.promptChipText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {prompt}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Text Input & Send Row */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
      >
        <View style={styles.inputBarRow}>
          <TextInput
            style={styles.chatTextInput}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Ask Stride AI for guidance..."
            placeholderTextColor={theme.colors.textMuted}
            multiline={false}
            returnKeyType="send"
            onSubmitEditing={() => handleSendMessage()}
            maxFontSizeMultiplier={1.3}
          />
          <TouchableOpacity
            style={[styles.sendBtn, !inputText.trim() && styles.sendBtnDisabled]}
            onPress={() => handleSendMessage()}
            disabled={!inputText.trim()}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Send message"
          >
            <Text style={styles.sendBtnText} maxFontSizeMultiplier={1.3}>
              Send
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );

  return (
    <>
      {/* 1. Floating Side-Docked Stride AI Pill */}
      <TouchableOpacity
        style={[styles.floatingPill, { bottom: Math.max(insets.bottom, 16) + 12 }]}
        onPress={() => setViewMode('menu')}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Open Stride AI"
      >
        <Text style={styles.floatingPillText} maxFontSizeMultiplier={1.3}>
          Stride AI
        </Text>
      </TouchableOpacity>

      {/* 2. Mode Selection Menu / Sheet */}
      <Modal
        visible={viewMode === 'menu'}
        transparent
        animationType="fade"
        onRequestClose={closeAll}
      >
        <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={closeAll}>
          <TouchableOpacity
            style={styles.menuSheet}
            activeOpacity={1}
            onPress={(e) => e.stopPropagation()}
          >
            {/* Header */}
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
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Text style={styles.closeBtnText} maxFontSizeMultiplier={1.3}>
                  ✕
                </Text>
              </TouchableOpacity>
            </View>

            {/* Comprehensive Capability Description Card */}
            <View style={styles.launcherDescriptionCard}>
              <Text style={styles.launcherCardTitle} maxFontSizeMultiplier={1.3}>
                Goal Breakdown &amp; Blocker Copilot
              </Text>
              <Text style={styles.launcherCardBody} maxFontSizeMultiplier={1.3}>
                Stride AI breaks 15/30-day goals into actionable milestones, unblocks daily roadblocks,
                suggests bite-sized 15-minute next steps when momentum dips, and reviews streak patterns.
              </Text>
              <View style={styles.interactivePreviewNotice}>
                <Text style={styles.interactivePreviewNoticeText} maxFontSizeMultiplier={1.3}>
                  ✨ Select either mode below to launch the interactive UI &amp; chat preview.
                </Text>
              </View>
            </View>

            <Text style={styles.menuSubtitle} maxFontSizeMultiplier={1.3}>
              Select your preferred view mode:
            </Text>

            {/* Mode Option 1: Floating Window */}
            <TouchableOpacity
              style={styles.modeOptionCard}
              onPress={() => setViewMode('floating')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Launch Floating Window"
            >
              <View style={styles.modeOptionIconBox}>
                {/* Crisp mini-window illustration */}
                <View style={styles.miniWindowIcon}>
                  <View style={styles.miniWindowTitleBar}>
                    <View style={styles.miniWindowDot} />
                    <View style={styles.miniWindowDot} />
                  </View>
                  <View style={styles.miniWindowBody}>
                    <View style={styles.miniWindowLine} />
                    <View style={styles.miniWindowLineShort} />
                  </View>
                </View>
              </View>
              <View style={styles.modeOptionContent}>
                <Text style={styles.modeOptionTitle} maxFontSizeMultiplier={1.3}>
                  Floating Window
                </Text>
                <Text style={styles.modeOptionDesc} maxFontSizeMultiplier={1.3}>
                  Draggable, resizable non-blocking OS overlay above the screen.
                </Text>
              </View>
            </TouchableOpacity>

            {/* Mode Option 2: Full Screen */}
            <TouchableOpacity
              style={styles.modeOptionCard}
              onPress={() => setViewMode('fullscreen')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Launch Full Screen"
            >
              <View style={styles.modeOptionIconBox}>
                <Text style={styles.fullScreenIconText} maxFontSizeMultiplier={1.3}>
                  ⤢
                </Text>
              </View>
              <View style={styles.modeOptionContent}>
                <Text style={styles.modeOptionTitle} maxFontSizeMultiplier={1.3}>
                  Full Screen
                </Text>
                <Text style={styles.modeOptionDesc} maxFontSizeMultiplier={1.3}>
                  Expanded interactive copilot workspace with chat &amp; capability walkthrough.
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

      {/* 3. Non-Blocking OS-Style Freeform Floating Window */}
      {viewMode === 'floating' && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.floatingWindow,
              {
                width: windowWidth,
                height: windowHeight,
                transform: pan.getTranslateTransform(),
              },
              isNearFullScreenSnap && styles.floatingWindowSnapping,
            ]}
            pointerEvents="auto"
          >
            {/* Top Header Drag Bar */}
            <View {...(headerPanResponder?.panHandlers ?? {})} style={styles.windowHeader}>
              <View style={styles.windowGrabber} />
              <View style={styles.windowHeaderMain}>
                <View style={styles.windowTitleGroup}>
                  <Text style={styles.windowTitle} maxFontSizeMultiplier={1.3}>
                    Stride AI
                  </Text>
                  <View style={styles.previewTagBadge}>
                    <Text style={styles.previewTagBadgeText} maxFontSizeMultiplier={1.3}>
                      Preview
                    </Text>
                  </View>
                </View>

                {/* Window Action Controls */}
                <View style={styles.windowControlsRow}>
                  <TouchableOpacity
                    onPress={minimizeToPill}
                    style={styles.windowControlBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Minimize to Pill"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.windowControlBtnText}>–</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={expandToFullScreen}
                    style={styles.windowControlBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Expand to Full Screen"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.windowControlBtnText}>⤢</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={closeAll}
                    style={[styles.windowControlBtn, styles.windowControlClose]}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.windowControlBtnText}>✕</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* Snap Cue Banner (When dragged past 78% of viewport) */}
            {isNearFullScreenSnap && (
              <View style={styles.snapCueBanner}>
                <Text style={styles.snapCueBannerText} maxFontSizeMultiplier={1.3}>
                  ⤢ Release for Full Screen
                </Text>
              </View>
            )}

            {/* Chat Body */}
            <View style={styles.windowChatBody}>{renderChatInterface(true)}</View>

            {/* Bottom Resize Handle */}
            <View {...(resizePanResponder?.panHandlers ?? {})} style={styles.windowResizeHandle}>
              <View style={styles.resizeBar} />
              <Text style={styles.resizeCornerIndicator} maxFontSizeMultiplier={1.3}>
                ◢
              </Text>
            </View>
          </Animated.View>
        </View>
      )}

      {/* 4. Full Screen Workspace View Mode */}
      <Modal visible={viewMode === 'fullscreen'} animationType="slide" onRequestClose={closeAll}>
        <SafeAreaView style={styles.fullScreenSafeArea}>
          {/* Header */}
          <View style={styles.fullScreenHeader}>
            <TouchableOpacity
              onPress={minimizeToPill}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Minimize to Pill"
            >
              <Text style={styles.backBtnText} maxFontSizeMultiplier={1.3}>
                – Minimize
              </Text>
            </TouchableOpacity>

            <View style={styles.fullScreenHeaderRight}>
              <TouchableOpacity
                onPress={switchToFloating}
                style={styles.floatSwitchBtn}
                accessibilityRole="button"
                accessibilityLabel="Switch to Floating Window"
              >
                <Text style={styles.floatSwitchText} maxFontSizeMultiplier={1.3}>
                  ❐ Floating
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

          {/* Full Screen Tabs */}
          <View style={styles.fullScreenTabsRow}>
            <TouchableOpacity
              style={[styles.fullScreenTab, fullScreenTab === 'chat' && styles.fullScreenTabActive]}
              onPress={() => setFullScreenTab('chat')}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.fullScreenTabText,
                  fullScreenTab === 'chat' && styles.fullScreenTabTextActive,
                ]}
                maxFontSizeMultiplier={1.3}
              >
                💬 Copilot Chat
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.fullScreenTab,
                fullScreenTab === 'capabilities' && styles.fullScreenTabActive,
              ]}
              onPress={() => setFullScreenTab('capabilities')}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.fullScreenTabText,
                  fullScreenTab === 'capabilities' && styles.fullScreenTabTextActive,
                ]}
                maxFontSizeMultiplier={1.3}
              >
                ⚙️ How It Works
              </Text>
            </TouchableOpacity>
          </View>

          {/* Full Screen Tab 1: Interactive Chat */}
          {fullScreenTab === 'chat' ? (
            <View style={styles.fullScreenChatWrapper}>{renderChatInterface(false)}</View>
          ) : (
            /* Full Screen Tab 2: Walkthrough & Capabilities */
            <ScrollView contentContainerStyle={styles.fullScreenContent}>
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

                <Text style={styles.heroBody} maxFontSizeMultiplier={1.3}>
                  Your context-aware build partner. Stride AI analyzes your project description,
                  category, and daily blockers to turn vague roadblocks into concrete 15-minute
                  execution steps.
                </Text>
              </View>

              {/* Step Walkthrough */}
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
                    <Text
                      style={[styles.stepBadgeText, styles.stepBadgeAiText]}
                      maxFontSizeMultiplier={1.3}
                    >
                      2. STRIDE AI
                    </Text>
                  </View>
                  <Text style={styles.stepTitle} maxFontSizeMultiplier={1.3}>
                    Actionable 15-Minute Slice
                  </Text>
                  <Text style={styles.stepExample} maxFontSizeMultiplier={1.3}>
                    &ldquo;Define just 2 core tables in a scratch file first, test one INSERT query, and
                    commit.&rdquo;
                  </Text>
                </View>

                <View style={styles.stepCard}>
                  <View style={[styles.stepBadge, styles.stepBadgeSuccess]}>
                    <Text
                      style={[styles.stepBadgeText, styles.stepBadgeSuccessText]}
                      maxFontSizeMultiplier={1.3}
                    >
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

              {/* Capabilities */}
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
                      Breaks daunting challenges into 15-minute, single-focus micro-actions tailored
                      to your project category.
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
                      Prevents zero days by offering minimum viable daily progress options when you
                      are running short on time.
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
                      Analyzes patterns across past project logs to suggest solutions for recurring
                      roadblocks.
                    </Text>
                  </View>
                </View>
              </View>
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
}

// Export alias for flexible imports
export const StrideAI = StrideAiSidePill;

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
    maxWidth: 380,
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
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surfaceSecondary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.bold,
  },
  launcherDescriptionCard: {
    backgroundColor: theme.colors.primarySubtle,
    borderColor: theme.colors.primaryLight,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginTop: theme.spacing.xs,
    marginBottom: theme.spacing.md,
  },
  launcherCardTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primaryHover,
    marginBottom: 4,
  },
  launcherCardBody: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.text,
    lineHeight: 18,
    marginBottom: theme.spacing.xs,
  },
  interactivePreviewNotice: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.sm,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    marginTop: 2,
  },
  interactivePreviewNoticeText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.primaryHover,
  },
  menuSubtitle: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
    fontWeight: theme.fontWeight.medium,
  },
  modeOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    gap: theme.spacing.md,
  },
  modeOptionIconBox: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primarySubtle,
    borderWidth: 1,
    borderColor: theme.colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  miniWindowIcon: {
    width: 22,
    height: 18,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
  },
  miniWindowTitleBar: {
    height: 5,
    backgroundColor: theme.colors.primaryLight,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 2,
    gap: 2,
  },
  miniWindowDot: {
    width: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: theme.colors.primary,
  },
  miniWindowBody: {
    flex: 1,
    padding: 2,
    gap: 2,
  },
  miniWindowLine: {
    height: 2,
    width: 12,
    backgroundColor: theme.colors.primaryLight,
    borderRadius: 1,
  },
  miniWindowLineShort: {
    height: 2,
    width: 8,
    backgroundColor: theme.colors.borderSubtle,
    borderRadius: 1,
  },
  fullScreenIconText: {
    fontSize: 18,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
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
    marginTop: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.medium,
  },
  /* Floating OS Window Styles */
  floatingWindow: {
    position: 'absolute',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 12,
    overflow: 'hidden',
  },
  floatingWindowSnapping: {
    borderColor: theme.colors.primary,
    borderWidth: 2,
    shadowColor: theme.colors.primary,
    shadowOpacity: 0.35,
  },
  windowHeader: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
    paddingHorizontal: theme.spacing.sm,
    paddingTop: 6,
    paddingBottom: 8,
  },
  windowGrabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
    alignSelf: 'center',
    marginBottom: 6,
  },
  windowHeaderMain: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  windowTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  windowTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  previewTagBadge: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: theme.borderRadius.full,
  },
  previewTagBadgeText: {
    fontSize: 9,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primaryHover,
  },
  windowControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  windowControlBtn: {
    width: 26,
    height: 26,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  windowControlClose: {
    backgroundColor: theme.colors.errorBg,
    borderColor: theme.colors.errorBorder,
  },
  windowControlBtnText: {
    fontSize: 12,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
  snapCueBanner: {
    backgroundColor: theme.colors.primaryLight,
    paddingVertical: 4,
    paddingHorizontal: theme.spacing.sm,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.primary,
  },
  snapCueBannerText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primaryHover,
  },
  windowChatBody: {
    flex: 1,
  },
  windowResizeHandle: {
    height: 18,
    backgroundColor: theme.colors.surfaceSecondary,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  resizeBar: {
    width: 40,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: theme.colors.border,
    alignSelf: 'center',
  },
  resizeCornerIndicator: {
    fontSize: 10,
    color: theme.colors.textMuted,
  },
  /* Shared Chat Interface Styles */
  chatContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  chatContainerCompact: {
    backgroundColor: theme.colors.surface,
  },
  chatContextBar: {
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 4,
    backgroundColor: theme.colors.surfaceMuted,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
  },
  chatContextText: {
    fontSize: 10,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  chatMessagesScroll: {
    flex: 1,
  },
  chatMessagesContent: {
    padding: theme.spacing.sm + 2,
    gap: theme.spacing.sm,
  },
  messageBubbleRow: {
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
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  aiAvatarText: {
    fontSize: 14,
  },
  messageBubble: {
    maxWidth: '85%',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm + 2,
    borderRadius: theme.borderRadius.lg,
  },
  compactBubble: {
    maxWidth: '92%',
  },
  userBubble: {
    backgroundColor: theme.colors.primary,
    borderBottomRightRadius: 2,
  },
  aiBubble: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderBottomLeftRadius: 2,
  },
  aiBubbleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  aiSenderLabel: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  previewBadgePill: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: theme.borderRadius.full,
  },
  previewBadgeText: {
    fontSize: 9,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primaryHover,
  },
  messageText: {
    fontSize: theme.fontSize.xs + 1,
    lineHeight: 18,
  },
  userMessageText: {
    color: '#ffffff',
  },
  aiMessageText: {
    color: theme.colors.text,
  },
  timestampText: {
    fontSize: 9,
    marginTop: 4,
  },
  userTimestamp: {
    color: 'rgba(255, 255, 255, 0.7)',
    alignSelf: 'flex-end',
  },
  aiTimestamp: {
    color: theme.colors.textMuted,
    alignSelf: 'flex-start',
  },
  chipsSection: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.surface,
    paddingTop: 6,
    paddingBottom: 4,
  },
  chipsLabel: {
    fontSize: 9,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
    letterSpacing: 0.5,
    paddingHorizontal: theme.spacing.sm,
    marginBottom: 4,
  },
  chipsScrollContent: {
    paddingHorizontal: theme.spacing.sm,
    gap: 6,
  },
  promptChip: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  promptChipText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.primaryHover,
  },
  inputBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.surface,
    gap: 8,
  },
  chatTextInput: {
    flex: 1,
    height: 38,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.full,
    paddingHorizontal: 12,
    fontSize: theme.fontSize.xs + 1,
    color: theme.colors.text,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  sendBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: theme.borderRadius.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: theme.colors.surfaceMuted,
  },
  sendBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: theme.fontWeight.bold,
  },
  /* Full Screen Workspace Styles */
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
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surfaceMuted,
  },
  backBtnText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
  fullScreenHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  floatSwitchBtn: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primarySubtle,
    borderWidth: 1,
    borderColor: theme.colors.primaryLight,
  },
  floatSwitchText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primaryHover,
  },
  fullScreenTabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  fullScreenTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  fullScreenTabActive: {
    borderBottomColor: theme.colors.primary,
    backgroundColor: theme.colors.surface,
  },
  fullScreenTabText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.textMuted,
  },
  fullScreenTabTextActive: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
  fullScreenChatWrapper: {
    flex: 1,
  },
  fullScreenContent: {
    padding: theme.spacing.lg,
  },
  fullScreenHero: {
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
    letterSpacing: 1,
  },
  heroTitle: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  heroBody: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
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
