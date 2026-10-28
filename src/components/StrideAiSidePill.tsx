import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Modal,
  ScrollView,
  TextInput,
  Animated,
  PanResponder,
  PanResponderInstance,
  useWindowDimensions,
  AccessibilityInfo,
  Pressable,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useNavigation } from 'expo-router';
import { theme } from '../theme';
import {
  ChatMessage,
  SamplePrompt,
  FloatingSnapState,
  STRIDE_AI_DESCRIPTION,
  STATIC_SAMPLE_CHAT,
  SAMPLE_PROMPT_CHIPS,
  getSessionPreferredMode,
  setSessionPreferredMode,
  calculateSnapState,
  getSnapDimensions,
  clampFloatingPosition,
  clampWindowDimensions,
} from '../lib/stride-ai-chat';

export interface StrideAiSidePillProps {
  category?: string;
  projectName?: string;
}

type ViewMode = 'none' | 'menu' | 'floating' | 'fullscreen';

export function StrideAiSidePill(_props: StrideAiSidePillProps = {}) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const pathname = usePathname();
  const navigation = useNavigation();

  // Active view mode and floating snap state
  const [viewMode, setViewMode] = useState<ViewMode>('none');
  const [snapState, setSnapState] = useState<FloatingSnapState>('normal');

  // Accessibility: Reduce Motion check
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      sub?.remove?.();
    };
  }, []);

  // Closes when leaving the screen (route change or navigation blur)
  const prevPathname = useRef(pathname);
  useEffect(() => {
    if (prevPathname.current !== pathname) {
      prevPathname.current = pathname;
      setViewMode('none');
    }
  }, [pathname]);

  useEffect(() => {
    const unsub = navigation?.addListener?.('blur', () => {
      setViewMode('none');
    });
    return () => {
      unsub?.();
    };
  }, [navigation]);

  // Static sample chat state (starts with static blocker conversation)
  const [messages, setMessages] = useState<ChatMessage[]>(() => [...STATIC_SAMPLE_CHAT]);
  const chatScrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const fullScreenChatScrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  // Floating Window dimension state
  const initialDims = getSnapDimensions('normal', screenWidth, screenHeight, insets);
  const [windowWidth, setWindowWidth] = useState(initialDims.width);
  const [windowHeight, setWindowHeight] = useState(initialDims.height);
  const [snapCue, setSnapCue] = useState<string | null>(null);

  // Floating window position state
  const initialX = Math.max(8, Math.round((screenWidth - initialDims.width) / 2));
  const initialY = Math.max(insets.top + 16, Math.round((screenHeight - initialDims.height) / 3));

  const [pan] = useState(() => new Animated.ValueXY({ x: initialX, y: initialY }));
  const currentPos = useRef({ x: initialX, y: initialY });
  const startDragPos = useRef({ x: initialX, y: initialY });
  const startResizeHeight = useRef(initialDims.height);
  const startResizeWidth = useRef(initialDims.width);

  // Keep latest dimensions accessible to PanResponder callbacks
  const latestDims = useRef({
    windowWidth,
    windowHeight,
    screenWidth,
    screenHeight,
    insets,
    snapState,
    reduceMotion,
  });

  useEffect(() => {
    latestDims.current = {
      windowWidth,
      windowHeight,
      screenWidth,
      screenHeight,
      insets,
      snapState,
      reduceMotion,
    };
  }, [windowWidth, windowHeight, screenWidth, screenHeight, insets, snapState, reduceMotion]);

  // Transitions smoothly between Small, Normal, and Full snap states
  const applySnapState = useCallback((nextState: FloatingSnapState) => {
    setSnapState(nextState);
    const targetDims = getSnapDimensions(nextState, screenWidth, screenHeight, insets);

    let targetPos = currentPos.current;
    if (nextState === 'full') {
      targetPos = { x: insets.left + 4, y: insets.top + 4 };
    } else if (snapState === 'full') {
      targetPos = clampFloatingPosition(
        Math.round((screenWidth - targetDims.width) / 2),
        Math.max(insets.top + 16, Math.round((screenHeight - targetDims.height) / 3)),
        targetDims.width,
        targetDims.height,
        screenWidth,
        screenHeight,
        insets
      );
    } else {
      targetPos = clampFloatingPosition(
        currentPos.current.x,
        currentPos.current.y,
        targetDims.width,
        targetDims.height,
        screenWidth,
        screenHeight,
        insets
      );
    }

    currentPos.current = targetPos;
    setWindowWidth(targetDims.width);
    setWindowHeight(targetDims.height);

    if (reduceMotion) {
      pan.setValue(targetPos);
    } else {
      Animated.spring(pan, {
        toValue: targetPos,
        useNativeDriver: false,
        friction: 8,
        tension: 50,
      }).start();
    }
  }, [insets, pan, reduceMotion, screenHeight, screenWidth, snapState]);

  const closeAll = () => {
    setSnapCue(null);
    setViewMode('none');
  };

  const openFloatingMode = () => {
    setSessionPreferredMode('floating');
    setSnapCue(null);
    setViewMode('floating');
    applySnapState('normal');
  };

  const openFullScreenMode = () => {
    setSessionPreferredMode('fullscreen');
    setSnapCue(null);
    setViewMode('fullscreen');
  };

  const switchToFloating = () => {
    setSessionPreferredMode('floating');
    setViewMode('floating');
    applySnapState('normal');
  };

  // Header pill click: remembers session mode preference
  const handlePillPress = () => {
    const preferred = getSessionPreferredMode();
    if (preferred === 'fullscreen') {
      openFullScreenMode();
    } else if (preferred === 'floating') {
      openFloatingMode();
    } else {
      setViewMode('menu');
    }
  };

  // PanResponders for moving and resizing
  const [headerPanResponder, setHeaderPanResponder] = useState<PanResponderInstance | null>(null);
  const [resizePanResponder, setResizePanResponder] = useState<PanResponderInstance | null>(null);

  useEffect(() => {
    // 1. Header Drag PanResponder
    const hPan = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) =>
        Math.abs(gestureState.dx) > 2 || Math.abs(gestureState.dy) > 2,
      onPanResponderGrant: () => {
        startDragPos.current = { ...currentPos.current };
      },
      onPanResponderMove: (_, gestureState) => {
        const { snapState: currentSnap, windowWidth: w, windowHeight: h, screenWidth: sw, screenHeight: sh, insets: ins } =
          latestDims.current;

        // If in full mode, dragging down by > 30dp breaks out of full screen into normal
        if (currentSnap === 'full' && gestureState.dy > 30) {
          applySnapState('normal');
          return;
        }

        const rawX = startDragPos.current.x + gestureState.dx;
        const rawY = startDragPos.current.y + gestureState.dy;
        const clamped = clampFloatingPosition(rawX, rawY, w, h, sw, sh, ins);
        currentPos.current = clamped;
        pan.setValue(clamped);
      },
      onPanResponderRelease: () => {
        // Stays at clamped coordinates
      },
    });

    // 2. Bottom Handle Resize PanResponder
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
        const { screenWidth: sw, screenHeight: sh, insets: ins, snapState: currentSnap } = latestDims.current;

        const clamped = clampWindowDimensions(targetW, targetH, sw, sh, ins);
        setWindowWidth(clamped.width);
        setWindowHeight(clamped.height);

        // Visual cues for snapping
        if (currentSnap === 'full') {
          if (gestureState.dy < -30 || targetH < sh * 0.70) {
            setSnapCue('Release for Normal');
          } else {
            setSnapCue(null);
          }
        } else {
          if (targetH >= sh * 0.70) {
            setSnapCue('Release for Full Screen');
          } else if (targetH < 120) {
            setSnapCue('Release for Small');
          } else {
            setSnapCue(null);
          }
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        const finalH = startResizeHeight.current + gestureState.dy;
        const { screenHeight: sh, snapState: currentSnap } = latestDims.current;
        setSnapCue(null);

        const nextSnap = calculateSnapState(finalH, sh, currentSnap);
        applySnapState(nextSnap);
      },
    });

    setHeaderPanResponder(hPan);
    setResizePanResponder(rPan);
  }, [pan, screenWidth, screenHeight, insets, applySnapState]);

  // Canned reply chip interaction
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
      fullScreenChatScrollRef.current?.scrollToEnd({ animated: true });
    }, 60);
  };

  // Shared Preview Content Renderer
  const renderPreviewChatBody = (isCompact: boolean) => (
    <View style={[styles.chatBodyContainer, isCompact && styles.chatBodyContainerCompact]}>
      {/* 1. What is Stride AI? Description Box */}
      <View style={styles.descriptionCard}>
        <View style={styles.descriptionHeaderRow}>
          <Text style={styles.descriptionTitle} maxFontSizeMultiplier={1.3}>
            {STRIDE_AI_DESCRIPTION.title}
          </Text>
          <View style={styles.previewBadge}>
            <Text style={styles.previewBadgeText} maxFontSizeMultiplier={1.3}>
              Preview
            </Text>
          </View>
        </View>
        <Text style={styles.descriptionBody} maxFontSizeMultiplier={1.3}>
          {STRIDE_AI_DESCRIPTION.body}
        </Text>
      </View>

      {/* 2. Static Sample Chat Thread */}
      <ScrollView
        ref={isCompact ? chatScrollRef : fullScreenChatScrollRef}
        style={styles.chatScrollView}
        contentContainerStyle={styles.chatScrollContent}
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
                    <View style={styles.previewBadgeSmall}>
                      <Text style={styles.previewBadgeTextSmall} maxFontSizeMultiplier={1.3}>
                        Preview
                      </Text>
                    </View>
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

      {/* 3. 3 Sample-Prompt Chips */}
      <View style={styles.chipsSection}>
        <Text style={styles.chipsSectionLabel} maxFontSizeMultiplier={1.3}>
          SAMPLE PROMPTS
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsScrollRow}
          keyboardShouldPersistTaps="handled"
        >
          {SAMPLE_PROMPT_CHIPS.map((chip) => (
            <Pressable
              key={chip.id}
              style={({ pressed }) => [styles.sampleChip, pressed && styles.sampleChipPressed]}
              onPress={() => handleChipPress(chip)}
              accessibilityRole="button"
              accessibilityLabel={`Sample prompt: ${chip.label}`}
            >
              <Text style={styles.sampleChipText} maxFontSizeMultiplier={1.3}>
                💡 {chip.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* 4. Disabled Input & Disabled Send Button */}
      <View style={styles.disabledInputRow}>
        <TextInput
          style={styles.disabledTextInput}
          editable={false}
          value=""
          placeholder="Coming soon"
          placeholderTextColor={theme.colors.textMuted}
          maxFontSizeMultiplier={1.3}
        />
        <Pressable
          style={styles.disabledSendBtn}
          disabled={true}
          accessibilityRole="button"
          accessibilityLabel="Send (Disabled - Coming soon)"
        >
          <Text style={styles.disabledSendBtnText} maxFontSizeMultiplier={1.3}>
            Send
          </Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <>
      {/* 1. Floating Side-Docked Stride AI Pill */}
      <Pressable
        style={({ pressed }) => [
          styles.floatingPill,
          { bottom: Math.max(insets.bottom, 16) + 12 },
          pressed && styles.floatingPillPressed,
        ]}
        onPress={handlePillPress}
        accessibilityRole="button"
        accessibilityLabel="Open Stride AI Preview"
      >
        <Text style={styles.floatingPillText} maxFontSizeMultiplier={1.3}>
          Stride AI
        </Text>
      </Pressable>

      {/* 2. Mode Selection Modal (Shown first time in session) */}
      <Modal
        visible={viewMode === 'menu'}
        transparent
        animationType={reduceMotion ? 'none' : 'fade'}
        onRequestClose={closeAll}
      >
        <Pressable style={styles.modalBackdrop} onPress={closeAll}>
          <Pressable style={styles.menuSheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.menuHeader}>
              <View style={styles.menuTitleRow}>
                <Text style={styles.menuTitle} maxFontSizeMultiplier={1.3}>
                  Stride AI
                </Text>
                <View style={styles.previewBadge}>
                  <Text style={styles.previewBadgeText} maxFontSizeMultiplier={1.3}>
                    Preview
                  </Text>
                </View>
              </View>
              <Pressable
                onPress={closeAll}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Text style={styles.closeBtnText} maxFontSizeMultiplier={1.3}>
                  ✕
                </Text>
              </Pressable>
            </View>

            {/* Description Card */}
            <View style={styles.launcherDescriptionCard}>
              <Text style={styles.launcherCardTitle} maxFontSizeMultiplier={1.3}>
                {STRIDE_AI_DESCRIPTION.title}
              </Text>
              <Text style={styles.launcherCardBody} maxFontSizeMultiplier={1.3}>
                {STRIDE_AI_DESCRIPTION.body}
              </Text>
            </View>

            <Text style={styles.menuSubtitle} maxFontSizeMultiplier={1.3}>
              Choose preview mode for this session:
            </Text>

            {/* Option 1: Floating Window */}
            <Pressable
              style={({ pressed }) => [styles.modeOptionCard, pressed && styles.modeOptionCardPressed]}
              onPress={openFloatingMode}
              accessibilityRole="button"
              accessibilityLabel="Launch Floating Window"
            >
              <View style={styles.modeOptionIconBox}>
                <Text style={styles.floatingWindowIconText} maxFontSizeMultiplier={1.3}>
                  ❐
                </Text>
              </View>
              <View style={styles.modeOptionContent}>
                <Text style={styles.modeOptionTitle} maxFontSizeMultiplier={1.3}>
                  Floating Window
                </Text>
                <Text style={styles.modeOptionDesc} maxFontSizeMultiplier={1.3}>
                  Draggable, resizable overlay clamped to safe screen bounds.
                </Text>
              </View>
            </Pressable>

            {/* Option 2: Full Screen */}
            <Pressable
              style={({ pressed }) => [styles.modeOptionCard, pressed && styles.modeOptionCardPressed]}
              onPress={openFullScreenMode}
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
                  Full-screen view with sample interaction and navigation back.
                </Text>
              </View>
            </Pressable>

            <Pressable
              style={styles.cancelBtn}
              onPress={closeAll}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={styles.cancelBtnText} maxFontSizeMultiplier={1.3}>
                Cancel
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* 3. Non-Blocking Freeform Floating Window */}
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
              snapState === 'small' && styles.floatingWindowSmall,
            ]}
            pointerEvents="auto"
          >
            {/* Top Title Bar (Draggable anywhere) */}
            <View {...(headerPanResponder?.panHandlers ?? {})} style={styles.windowHeader}>
              <View style={styles.windowGrabber} />
              <View style={styles.windowHeaderMain}>
                <View style={styles.windowTitleGroup}>
                  <Text style={styles.windowTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                    Stride AI
                  </Text>
                  <View style={styles.previewTagBadge}>
                    <Text style={styles.previewTagBadgeText} maxFontSizeMultiplier={1.3}>
                      Preview
                    </Text>
                  </View>
                </View>

                {/* Accessible Button Alternatives for All Gestures */}
                <View style={styles.windowControlsRow}>
                  {snapState === 'small' ? (
                    <>
                      <Pressable
                        onPress={() => applySnapState('normal')}
                        style={styles.windowControlBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Make larger"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={styles.windowControlBtnText}>+</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => applySnapState('full')}
                        style={styles.windowControlBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Full screen"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={styles.windowControlBtnText}>⤢</Text>
                      </Pressable>
                    </>
                  ) : snapState === 'normal' ? (
                    <>
                      <Pressable
                        onPress={() => applySnapState('small')}
                        style={styles.windowControlBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Make smaller"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={styles.windowControlBtnText}>–</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => applySnapState('full')}
                        style={styles.windowControlBtn}
                        accessibilityRole="button"
                        accessibilityLabel="Full screen"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={styles.windowControlBtnText}>⤢</Text>
                      </Pressable>
                    </>
                  ) : (
                    <Pressable
                      onPress={() => applySnapState('normal')}
                      style={styles.windowControlBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Make smaller"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Text style={styles.windowControlBtnText}>–</Text>
                    </Pressable>
                  )}

                  <Pressable
                    onPress={closeAll}
                    style={[styles.windowControlBtn, styles.windowControlClose]}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.windowControlBtnText}>✕</Text>
                  </Pressable>
                </View>
              </View>
            </View>

            {/* Snap Cue Indicator Banner */}
            {snapCue ? (
              <View style={styles.snapCueBanner}>
                <Text style={styles.snapCueBannerText} maxFontSizeMultiplier={1.3}>
                  {snapCue}
                </Text>
              </View>
            ) : null}

            {/* Content Body (Visible in Normal & Full modes) */}
            {snapState !== 'small' ? (
              <View style={styles.windowChatBody}>{renderPreviewChatBody(true)}</View>
            ) : null}

            {/* Bottom Drag Handle for Resizing */}
            <View {...(resizePanResponder?.panHandlers ?? {})} style={styles.windowResizeHandle}>
              <View style={styles.resizeBar} />
              <Text style={styles.resizeCornerIndicator} maxFontSizeMultiplier={1.3}>
                ◢
              </Text>
            </View>
          </Animated.View>
        </View>
      )}

      {/* 4. Full Screen Mode Modal */}
      <Modal
        visible={viewMode === 'fullscreen'}
        animationType={reduceMotion ? 'none' : 'slide'}
        onRequestClose={closeAll}
      >
        <SafeAreaView style={styles.fullScreenSafeArea}>
          {/* Header */}
          <View style={styles.fullScreenHeader}>
            <Pressable
              onPress={switchToFloating}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Make smaller"
            >
              <Text style={styles.backBtnText} maxFontSizeMultiplier={1.3}>
                ← Floating
              </Text>
            </Pressable>

            <View style={styles.fullScreenTitleGroup}>
              <Text style={styles.fullScreenTitle} maxFontSizeMultiplier={1.3}>
                Stride AI
              </Text>
              <View style={styles.previewTagBadge}>
                <Text style={styles.previewTagBadgeText} maxFontSizeMultiplier={1.3}>
                  Preview
                </Text>
              </View>
            </View>

            <Pressable
              onPress={closeAll}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Text style={styles.closeBtnText} maxFontSizeMultiplier={1.3}>
                ✕
              </Text>
            </Pressable>
          </View>

          {/* Full Screen Body */}
          <View style={styles.fullScreenBody}>{renderPreviewChatBody(false)}</View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

export const StrideAI = StrideAiSidePill;

const styles = StyleSheet.create({
  // Side Pill
  floatingPill: {
    position: 'absolute',
    right: 0,
    backgroundColor: theme.colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderTopLeftRadius: theme.borderRadius.full,
    borderBottomLeftRadius: theme.borderRadius.full,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 6,
    zIndex: 999,
  },
  floatingPillPressed: {
    opacity: 0.85,
  },
  floatingPillText: {
    color: '#ffffff',
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    letterSpacing: 0.5,
  },

  // Modal Backdrop & Launcher Sheet
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  menuSheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
    padding: theme.spacing.xl,
    paddingBottom: theme.spacing.xxxl,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 10,
  },
  menuHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  menuTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  menuTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  previewBadge: {
    backgroundColor: theme.colors.primarySubtle,
    borderWidth: 1,
    borderColor: theme.colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  previewBadgeText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    fontSize: 16,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.bold,
  },
  launcherDescriptionCard: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
    gap: 4,
  },
  launcherCardTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  launcherCardBody: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 18,
  },
  menuSubtitle: {
    fontSize: theme.fontSize.sm,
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
  modeOptionCardPressed: {
    backgroundColor: theme.colors.surfaceMuted,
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
  floatingWindowIconText: {
    fontSize: 20,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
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
    marginTop: theme.spacing.md,
    paddingVertical: theme.spacing.md,
    alignItems: 'center',
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surfaceMuted,
  },
  cancelBtnText: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.textSecondary,
  },

  // Floating Window Container
  floatingWindow: {
    position: 'absolute',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 8,
    overflow: 'hidden',
  },
  floatingWindowSmall: {
    borderRadius: theme.borderRadius.md,
  },
  windowHeader: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
    paddingTop: 6,
    paddingBottom: 8,
    paddingHorizontal: 10,
  },
  windowGrabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
    alignSelf: 'center',
    marginBottom: 4,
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
    flex: 1,
  },
  windowTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  previewTagBadge: {
    backgroundColor: theme.colors.primarySubtle,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: theme.borderRadius.sm,
    borderWidth: 1,
    borderColor: theme.colors.primaryLight,
  },
  previewTagBadgeText: {
    fontSize: 9,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    textTransform: 'uppercase',
  },
  windowControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  windowControlBtn: {
    width: 24,
    height: 24,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  windowControlClose: {
    backgroundColor: theme.colors.errorBg,
  },
  windowControlBtnText: {
    fontSize: 12,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
    lineHeight: 14,
  },
  snapCueBanner: {
    backgroundColor: theme.colors.primaryLight,
    paddingVertical: 4,
    alignItems: 'center',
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
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  resizeBar: {
    width: 32,
    height: 3,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
  },
  resizeCornerIndicator: {
    position: 'absolute',
    right: 4,
    bottom: 1,
    fontSize: 10,
    color: theme.colors.textMuted,
  },

  // Description Card
  descriptionCard: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    margin: theme.spacing.sm,
    marginBottom: 4,
    gap: 4,
  },
  descriptionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  descriptionTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  descriptionBody: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 18,
  },

  // Chat Body & Messages
  chatBodyContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  chatBodyContainerCompact: {
    paddingBottom: 2,
  },
  chatScrollView: {
    flex: 1,
  },
  chatScrollContent: {
    padding: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  messageBubbleRow: {
    flexDirection: 'row',
    marginVertical: 2,
    gap: 6,
  },
  messageRowUser: {
    justifyContent: 'flex-end',
  },
  messageRowAi: {
    justifyContent: 'flex-start',
  },
  aiAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  aiAvatarText: {
    fontSize: 12,
  },
  messageBubble: {
    maxWidth: '82%',
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
  },
  compactBubble: {
    maxWidth: '88%',
    padding: 8,
  },
  userBubble: {
    backgroundColor: theme.colors.primary,
    borderBottomRightRadius: 2,
  },
  aiBubble: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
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
    color: theme.colors.primary,
  },
  previewBadgeSmall: {
    backgroundColor: theme.colors.primarySubtle,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
  },
  previewBadgeTextSmall: {
    fontSize: 9,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  messageText: {
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
  },
  userMessageText: {
    color: '#ffffff',
  },
  aiMessageText: {
    color: theme.colors.text,
  },
  timestampText: {
    fontSize: 10,
    marginTop: 4,
    alignSelf: 'flex-end',
  },
  userTimestamp: {
    color: 'rgba(255, 255, 255, 0.75)',
  },
  aiTimestamp: {
    color: theme.colors.textMuted,
  },

  // Sample Prompts Section
  chipsSection: {
    paddingHorizontal: theme.spacing.sm,
    paddingTop: 4,
    paddingBottom: 6,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.surfaceSecondary,
  },
  chipsSectionLabel: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  chipsScrollRow: {
    gap: 6,
  },
  sampleChip: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.borderRadius.full,
  },
  sampleChipPressed: {
    backgroundColor: theme.colors.primaryLight,
    borderColor: theme.colors.primary,
  },
  sampleChipText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.text,
    fontWeight: theme.fontWeight.medium,
  },

  // Disabled Input Row
  disabledInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: theme.spacing.sm,
    gap: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.surface,
  },
  disabledTextInput: {
    flex: 1,
    height: 38,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.sm,
    fontSize: theme.fontSize.sm,
    backgroundColor: theme.colors.surfaceMuted,
    color: theme.colors.textMuted,
  },
  disabledSendBtn: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.borderSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  disabledSendBtnText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
  },

  // Full Screen Modal Styles
  fullScreenSafeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  fullScreenHeader: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  backBtn: {
    paddingVertical: theme.spacing.xs,
    paddingRight: theme.spacing.sm,
  },
  backBtnText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  fullScreenTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fullScreenTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  fullScreenBody: {
    flex: 1,
  },
});
