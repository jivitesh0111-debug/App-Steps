import React, { useState, useRef, useEffect, useCallback, useImperativeHandle, useMemo } from 'react';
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
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { ThemeColors } from '../theme';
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
  showFloatingPill?: boolean;
}

export interface StrideAiSidePillRef {
  open: () => void;
}

type ViewMode = 'none' | 'menu' | 'floating' | 'fullscreen';

export const StrideAiSidePill = React.forwardRef<StrideAiSidePillRef, StrideAiSidePillProps>(
  function StrideAiSidePill(props = {}, ref) {
    const { showFloatingPill = true } = props;
    const insets = useSafeAreaInsets();
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();
    const pathname = usePathname();
    const navigation = useNavigation();
    const { colors, typography, isDark } = useTheme();

    const styles = useMemo(() => createStyles(colors, isDark, typography), [colors, isDark, typography]);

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

    useImperativeHandle(ref, () => ({
      open: handlePillPress,
    }));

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
            <View style={styles.previewBadgeLilac}>
              <Text style={styles.previewBadgeTextLilac} maxFontSizeMultiplier={1.3}>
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
                    <Feather name="cpu" size={13} color={isDark ? colors.lilac : '#6D28D9'} />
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
                      <View style={styles.previewBadgeCoral}>
                        <Text style={styles.previewBadgeTextCoral} maxFontSizeMultiplier={1.3}>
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
                  {chip.label}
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
            placeholderTextColor={colors.textTertiary}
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
        {showFloatingPill ? (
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
            <Feather name="cpu" size={13} color={isDark ? colors.lilac : colors.blue} />
            <Text style={styles.floatingPillText} maxFontSizeMultiplier={1.3}>
              Stride AI
            </Text>
          </Pressable>
        ) : null}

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
                  <View style={styles.previewBadgeLilac}>
                    <Text style={styles.previewBadgeTextLilac} maxFontSizeMultiplier={1.3}>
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
                  <Feather name="x" size={18} color={colors.textSecondary} />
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
                  <Feather name="layers" size={20} color={isDark ? colors.lilac : '#6D28D9'} />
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
                  <Feather name="maximize-2" size={20} color={isDark ? colors.blue : '#2563EB'} />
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
                    <View style={styles.previewBadgeCoral}>
                      <Text style={styles.previewBadgeTextCoral} maxFontSizeMultiplier={1.3}>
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
                          <Feather name="plus" size={13} color={colors.textPrimary} />
                        </Pressable>
                        <Pressable
                          onPress={() => applySnapState('full')}
                          style={styles.windowControlBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Full screen"
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Feather name="maximize-2" size={12} color={colors.textPrimary} />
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
                          <Feather name="minus" size={13} color={colors.textPrimary} />
                        </Pressable>
                        <Pressable
                          onPress={() => applySnapState('full')}
                          style={styles.windowControlBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Full screen"
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Feather name="maximize-2" size={12} color={colors.textPrimary} />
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
                        <Feather name="minus" size={13} color={colors.textPrimary} />
                      </Pressable>
                    )}

                    <Pressable
                      onPress={closeAll}
                      style={[styles.windowControlBtn, styles.windowControlClose]}
                      accessibilityRole="button"
                      accessibilityLabel="Close"
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Feather name="x" size={13} color={colors.coral} />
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
                <View style={styles.resizeCornerIndicator}>
                  <Feather name="corner-down-right" size={10} color={colors.textTertiary} />
                </View>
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
                accessibilityLabel="Switch to floating"
              >
                <Feather name="arrow-left" size={16} color={colors.textPrimary} />
                <Text style={styles.backBtnText} maxFontSizeMultiplier={1.3}>
                  Floating
                </Text>
              </Pressable>

              <View style={styles.fullScreenTitleGroup}>
                <Text style={styles.fullScreenTitle} maxFontSizeMultiplier={1.3}>
                  Stride AI
                </Text>
                <View style={styles.previewBadgeLilac}>
                  <Text style={styles.previewBadgeTextLilac} maxFontSizeMultiplier={1.3}>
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
                <Feather name="x" size={18} color={colors.textSecondary} />
              </Pressable>
            </View>

            {/* Full Screen Body */}
            <View style={styles.fullScreenBody}>{renderPreviewChatBody(false)}</View>
          </SafeAreaView>
        </Modal>
      </>
    );
  }
);

export const StrideAI = StrideAiSidePill;

function createStyles(colors: ThemeColors, isDark: boolean, typography: typeof import('../theme').typography) {
  return StyleSheet.create({
    // Side Pill
    floatingPill: {
      position: 'absolute',
      right: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: isDark ? colors.surface : colors.darkSurface,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderTopLeftRadius: 999,
      borderBottomLeftRadius: 999,
      borderWidth: 1,
      borderRightWidth: 0,
      borderColor: colors.border,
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
      color: '#FFFFFF',
      fontSize: 13,
      fontFamily: typography.fontFamilies.semiBold,
      letterSpacing: 0.3,
    },

    // Modal Backdrop & Launcher Sheet
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
      justifyContent: 'flex-end',
    },
    menuSheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      paddingBottom: 36,
      borderWidth: 1,
      borderColor: colors.border,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -3 },
      shadowOpacity: 0.2,
      shadowRadius: 8,
      elevation: 10,
    },
    menuHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 14,
    },
    menuTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    menuTitle: {
      fontSize: 20,
      fontFamily: typography.fontFamilies.bold,
      color: colors.textPrimary,
    },
    previewBadgeLilac: {
      backgroundColor: colors.lilacSoft,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(197, 165, 255, 0.3)' : 'rgba(197, 165, 255, 0.5)',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
    },
    previewBadgeTextLilac: {
      fontSize: 10,
      fontFamily: typography.fontFamilies.bold,
      color: isDark ? colors.lilac : '#5B21B6',
      letterSpacing: 0.5,
      textTransform: 'uppercase',
    },
    previewBadgeCoral: {
      backgroundColor: colors.coralSoft,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 128, 93, 0.3)' : 'rgba(255, 128, 93, 0.5)',
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 999,
    },
    previewBadgeTextCoral: {
      fontSize: 9,
      fontFamily: typography.fontFamilies.bold,
      color: colors.coral,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
    },
    closeBtn: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.surfaceTint,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    launcherDescriptionCard: {
      backgroundColor: colors.surfaceTint,
      borderRadius: 16,
      padding: 14,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 4,
    },
    launcherCardTitle: {
      fontSize: 13,
      fontFamily: typography.fontFamilies.semiBold,
      color: colors.textPrimary,
    },
    launcherCardBody: {
      fontSize: 12,
      fontFamily: typography.fontFamilies.regular,
      color: colors.textSecondary,
      lineHeight: 18,
    },
    menuSubtitle: {
      fontSize: 13,
      color: colors.textSecondary,
      marginBottom: 12,
      fontFamily: typography.fontFamilies.medium,
    },
    modeOptionCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceTint,
      borderRadius: 16,
      padding: 14,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 12,
    },
    modeOptionCardPressed: {
      opacity: 0.8,
    },
    modeOptionIconBox: {
      width: 42,
      height: 42,
      borderRadius: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    modeOptionContent: {
      flex: 1,
    },
    modeOptionTitle: {
      fontSize: 14,
      fontFamily: typography.fontFamilies.bold,
      color: colors.textPrimary,
      marginBottom: 2,
    },
    modeOptionDesc: {
      fontSize: 12,
      fontFamily: typography.fontFamilies.regular,
      color: colors.textSecondary,
      lineHeight: 16,
    },
    cancelBtn: {
      marginTop: 8,
      paddingVertical: 14,
      alignItems: 'center',
      borderRadius: 14,
      backgroundColor: colors.surfaceTint,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cancelBtnText: {
      fontSize: 14,
      fontFamily: typography.fontFamilies.semiBold,
      color: colors.textSecondary,
    },

    // Floating Window Container
    floatingWindow: {
      position: 'absolute',
      backgroundColor: colors.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 10,
      elevation: 8,
      overflow: 'hidden',
    },
    floatingWindowSmall: {
      borderRadius: 14,
    },
    windowHeader: {
      backgroundColor: colors.surfaceTint,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      paddingTop: 6,
      paddingBottom: 8,
      paddingHorizontal: 12,
    },
    windowGrabber: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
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
      flex: 1,
    },
    windowTitle: {
      fontSize: 13,
      fontFamily: typography.fontFamilies.bold,
      color: colors.textPrimary,
    },
    windowControlsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    windowControlBtn: {
      width: 26,
      height: 26,
      borderRadius: 8,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    windowControlClose: {
      backgroundColor: colors.coralSoft,
      borderColor: isDark ? 'rgba(255, 128, 93, 0.3)' : 'rgba(255, 128, 93, 0.4)',
    },
    snapCueBanner: {
      backgroundColor: colors.lilacSoft,
      paddingVertical: 4,
      alignItems: 'center',
    },
    snapCueBannerText: {
      fontSize: 11,
      fontFamily: typography.fontFamilies.bold,
      color: isDark ? colors.lilac : '#5B21B6',
    },
    windowChatBody: {
      flex: 1,
    },
    windowResizeHandle: {
      height: 20,
      backgroundColor: colors.surfaceTint,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
      flexDirection: 'row',
    },
    resizeBar: {
      width: 32,
      height: 3,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    resizeCornerIndicator: {
      position: 'absolute',
      right: 6,
      bottom: 3,
    },

    // Description Card
    descriptionCard: {
      backgroundColor: colors.surfaceTint,
      borderRadius: 14,
      padding: 12,
      margin: 10,
      marginBottom: 4,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 4,
    },
    descriptionHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    descriptionTitle: {
      fontSize: 13,
      fontFamily: typography.fontFamilies.bold,
      color: colors.textPrimary,
    },
    descriptionBody: {
      fontSize: 12,
      fontFamily: typography.fontFamilies.regular,
      color: colors.textSecondary,
      lineHeight: 17,
    },

    // Chat Body & Messages
    chatBodyContainer: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    chatBodyContainerCompact: {
      paddingBottom: 2,
    },
    chatScrollView: {
      flex: 1,
    },
    chatScrollContent: {
      padding: 10,
      gap: 10,
    },
    messageBubbleRow: {
      flexDirection: 'row',
      marginVertical: 2,
      gap: 8,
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
      backgroundColor: colors.lilacSoft,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(197, 165, 255, 0.3)' : 'rgba(197, 165, 255, 0.4)',
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 2,
    },
    messageBubble: {
      maxWidth: '82%',
      borderRadius: 16,
      padding: 10,
    },
    compactBubble: {
      maxWidth: '88%',
      padding: 8,
    },
    userBubble: {
      backgroundColor: isDark ? colors.surfaceTint : '#242424',
      borderWidth: 1,
      borderColor: isDark ? colors.border : '#242424',
      borderBottomRightRadius: 4,
    },
    aiBubble: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderBottomLeftRadius: 4,
    },
    aiBubbleHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 4,
    },
    aiSenderLabel: {
      fontSize: 11,
      fontFamily: typography.fontFamilies.bold,
      color: isDark ? colors.lilac : '#5B21B6',
    },
    messageText: {
      fontSize: 13,
      lineHeight: 19,
      fontFamily: typography.fontFamilies.regular,
    },
    userMessageText: {
      color: '#FFFFFF',
    },
    aiMessageText: {
      color: colors.textPrimary,
    },
    timestampText: {
      fontSize: 10,
      marginTop: 4,
      alignSelf: 'flex-end',
      fontFamily: typography.fontFamilies.regular,
    },
    userTimestamp: {
      color: 'rgba(255, 255, 255, 0.7)',
    },
    aiTimestamp: {
      color: colors.textTertiary,
    },

    // Sample Prompts Section
    chipsSection: {
      paddingHorizontal: 10,
      paddingTop: 6,
      paddingBottom: 8,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.surfaceTint,
    },
    chipsSectionLabel: {
      fontSize: 10,
      fontFamily: typography.fontFamilies.bold,
      color: colors.textTertiary,
      marginBottom: 6,
      letterSpacing: 0.6,
    },
    chipsScrollRow: {
      gap: 8,
    },
    sampleChip: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
    },
    sampleChipPressed: {
      opacity: 0.8,
    },
    sampleChipText: {
      fontSize: 12,
      color: colors.textPrimary,
      fontFamily: typography.fontFamilies.medium,
    },

    // Disabled Input Row
    disabledInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 10,
      gap: 8,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
    disabledTextInput: {
      flex: 1,
      height: 40,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      fontSize: 13,
      fontFamily: typography.fontFamilies.regular,
      backgroundColor: colors.surfaceTint,
      color: colors.textTertiary,
    },
    disabledSendBtn: {
      height: 40,
      paddingHorizontal: 16,
      borderRadius: 12,
      backgroundColor: colors.surfaceTint,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    disabledSendBtnText: {
      fontSize: 13,
      fontFamily: typography.fontFamilies.semiBold,
      color: colors.textTertiary,
    },

    // Full Screen Modal Styles
    fullScreenSafeArea: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    fullScreenHeader: {
      height: 56,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 6,
      paddingRight: 8,
    },
    backBtnText: {
      fontSize: 14,
      color: colors.textPrimary,
      fontFamily: typography.fontFamilies.semiBold,
    },
    fullScreenTitleGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    fullScreenTitle: {
      fontSize: 16,
      fontFamily: typography.fontFamilies.bold,
      color: colors.textPrimary,
    },
    fullScreenBody: {
      flex: 1,
    },
  });
}
