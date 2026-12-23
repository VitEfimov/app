import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
  Keyboard,
  Animated,
  Easing,
  LayoutAnimation,
  UIManager,
  AccessibilityInfo,
} from 'react-native';
import Svg, { Path, Circle, Rect, Polyline } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { HapticHelper } from '../utils/hapticHelper';
import { suppressTabSwipe } from '../utils/tabSwipeCoordinator';
import { A11yHelper } from '../utils/a11yHelper';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
let quickListReduceMotionEnabled = false;
try {
  AccessibilityInfo?.isReduceMotionEnabled?.().then((val) => {
    quickListReduceMotionEnabled = Boolean(val);
  }).catch(() => {});
  AccessibilityInfo?.addEventListener?.('reduceMotionChanged', (val) => {
    quickListReduceMotionEnabled = Boolean(val);
  });
} catch (e) {}

export const QUICK_LIST_ANIMATION_CONFIG = {
  enterDurationMs: 220,
  exitDurationMs: 240,
  checkPopScale: 1.18,
  checkPopUpMs: 110,
  checkPopDownMs: 150,
  exitEndScale: 0.96,
  exitTranslateY: -8,
  easingCurve: Easing.bezier(0.25, 0.1, 0.25, 1),
};

const IconCircle = ({ color = '#999', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2">
    <Circle cx="12" cy="12" r="10" />
  </Svg>
);

const IconCheckCircle = ({ color = '#5D45DB', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
    <Path d="M22 4L12 14.01l-3-3" />
  </Svg>
);

const IconSquare = ({ color = '#999', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="3" y="3" width="18" height="18" rx="4" ry="4" />
  </Svg>
);

const IconCheckSquare = ({ color = '#5D45DB', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="3" y="3" width="18" height="18" rx="4" ry="4" fill={`${color}1F`} />
    <Polyline points="8.5 12 11 14.5 16 9.5" />
  </Svg>
);

const IconShare = ({ color = '#5D45DB', size = 16 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
    <Polyline points="16 6 12 2 8 6" />
    <Path d="M12 2v13" />
  </Svg>
);

const IconClose = ({ color = '#888', size = 18 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M18 6L6 18M6 6l12 12" />
  </Svg>
);

/**
 * Extracts a stable numeric creation timestamp (ms) from a Quick List task.
 * Falls back to parsing a leading epoch timestamp from IDs like "1763699123456_a1b2".
 */
export function extractQuickListTimestamp(task) {
  if (!task) return 0;
  const parsed = Date.parse(task.creationDate || task.createdAt || '');
  if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  const rawId = String(task.id || task._id || '');
  const leadingNum = parseInt(rawId, 10);
  if (!Number.isNaN(leadingNum) && leadingNum > 1000000000000) return leadingNum;
  return 0;
}

/**
 * Pure helper to order Quick List items stably in creation order
 * so checked and edited items stay right in place (just like Subtasks in Edit Task).
 */
export function sortQuickListItems(tasks = []) {
  return [...(tasks || [])]
    .filter(Boolean)
    .sort((a, b) => {
      const timeA = extractQuickListTimestamp(a);
      const timeB = extractQuickListTimestamp(b);
      if (timeA !== timeB) return timeA - timeB;
      return String(a.id || a._id || '').localeCompare(String(b.id || b._id || ''));
    });
}

const QuickListRow = React.memo(({
  item,
  accentColor,
  colors,
  placeholder,
  isSelectionMode = false,
  isSelected = false,
  isEditing = false,
  shouldAutoFocus = false,
  animateEnter = false,
  inputRefCallback,
  onRowLayout,
  onFocusItem,
  onStartEdit,
  onEndEdit,
  onToggle,
  onSaveText,
  onDelete,
  onBlurEmpty,
  onLongPressItem,
  onToggleSelectItem,
}) => {
  const rawItemId = item.id ?? item._id;
  const itemId = String(rawItemId);
  const [draftText, setDraftText] = useState(item.taskname || '');
  const lastSavedRef = useRef(item.taskname || '');
  const debounceRef = useRef(null);
  const isCompleted = Boolean(item.completed);

  // Board-matching enter, exit collapse, and checkmark pop animations
  const shouldPlayEnter = Boolean(animateEnter && !quickListReduceMotionEnabled);
  const enterAnim = useRef(new Animated.Value(shouldPlayEnter ? 0 : 1)).current;
  const exitAnim = useRef(new Animated.Value(1)).current;
  const checkScaleAnim = useRef(new Animated.Value(1)).current;
  const collapseHeightAnim = useRef(new Animated.Value(1)).current;
  const rowHeightRef = useRef(46);
  const [isCollapsing, setIsCollapsing] = useState(false);
  const isDeletingRef = useRef(false);

  useEffect(() => {
    if (!shouldPlayEnter) return;
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: QUICK_LIST_ANIMATION_CONFIG.enterDurationMs,
      easing: QUICK_LIST_ANIMATION_CONFIG.easingCurve,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  }, [shouldPlayEnter, enterAnim]);

  useEffect(() => {
    const incoming = item.taskname || '';
    if (incoming !== lastSavedRef.current) {
      lastSavedRef.current = incoming;
      setDraftText(incoming);
    }
  }, [item.taskname]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleChangeText = (text) => {
    setDraftText(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const trimmed = text.trim();
      if (trimmed !== lastSavedRef.current) {
        lastSavedRef.current = trimmed;
        onSaveText(itemId, trimmed);
      }
    }, 300);
  };

  const handleBlur = () => {
    if (isDeletingRef.current) return;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const trimmed = draftText.trim();
    if (!trimmed) {
      if (onEndEdit) onEndEdit(itemId);
      onBlurEmpty(itemId);
      return;
    }
    if (trimmed !== lastSavedRef.current) {
      lastSavedRef.current = trimmed;
      onSaveText(itemId, trimmed);
    }
    if (onEndEdit) onEndEdit(itemId);
  };

  const handleSubmit = () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const trimmed = draftText.trim();
    if (!trimmed) {
      if (onEndEdit) onEndEdit(itemId);
      onBlurEmpty(itemId, { fromSubmit: true });
      return;
    }
    if (trimmed !== lastSavedRef.current) {
      lastSavedRef.current = trimmed;
      onSaveText(itemId, trimmed);
    }
    if (onEndEdit) onEndEdit(itemId);
    // Pressing Done/Enter on keyboard finishes editing this item in place (just like Subtasks in Edit Task)
    // and never creates a new task or jumps to the bottom.
  };

  const handleAnimatedDelete = () => {
    if (isDeletingRef.current) return;
    isDeletingRef.current = true;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    HapticHelper.trigger('light');
    if (onEndEdit) onEndEdit(itemId);

    if (quickListReduceMotionEnabled) {
      onDelete(itemId);
      return;
    }

    const measuredH = Math.max(44, rowHeightRef.current || 46);
    collapseHeightAnim.setValue(measuredH);
    setIsCollapsing(true);

    Animated.parallel([
      Animated.timing(exitAnim, {
        toValue: 0,
        duration: QUICK_LIST_ANIMATION_CONFIG.exitDurationMs - 20,
        easing: QUICK_LIST_ANIMATION_CONFIG.easingCurve,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(collapseHeightAnim, {
        toValue: 0,
        duration: QUICK_LIST_ANIMATION_CONFIG.exitDurationMs,
        easing: QUICK_LIST_ANIMATION_CONFIG.easingCurve,
        useNativeDriver: false,
      }),
    ]).start(() => {
      onDelete(itemId);
    });
  };

  const handleAnimatedToggle = () => {
    const next = !isCompleted;
    HapticHelper.trigger(next ? 'success' : 'light');
    A11yHelper.announce(next ? 'Item completed' : 'Item uncompleted');
    if (!quickListReduceMotionEnabled) {
      checkScaleAnim.stopAnimation();
      Animated.sequence([
        Animated.timing(checkScaleAnim, {
          toValue: QUICK_LIST_ANIMATION_CONFIG.checkPopScale,
          duration: QUICK_LIST_ANIMATION_CONFIG.checkPopUpMs,
          easing: QUICK_LIST_ANIMATION_CONFIG.easingCurve,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(checkScaleAnim, {
          toValue: 1,
          duration: QUICK_LIST_ANIMATION_CONFIG.checkPopDownMs,
          easing: QUICK_LIST_ANIMATION_CONFIG.easingCurve,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]).start();
    }
    onToggle(itemId, next);
  };

  const handleLongPress = () => {
    if (!onLongPressItem || isDeletingRef.current) return;
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const trimmed = draftText.trim();
    if (trimmed && trimmed !== lastSavedRef.current) {
      lastSavedRef.current = trimmed;
      onSaveText(itemId, trimmed);
    }
    onLongPressItem(rawItemId);
  };

  const handleRowSelectionPress = () => {
    if (!onToggleSelectItem) return;
    HapticHelper.trigger('light');
    onToggleSelectItem(rawItemId);
  };

  const rowAnimatedStyle = {
    opacity: Animated.multiply(enterAnim, exitAnim),
    transform: [
      {
        translateY: Animated.add(
          enterAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [-10, 0],
          }),
          exitAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [QUICK_LIST_ANIMATION_CONFIG.exitTranslateY, 0],
          })
        ),
      },
      {
        scale: Animated.multiply(
          enterAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [0.97, 1],
          }),
          exitAnim.interpolate({
            inputRange: [0, 1],
            outputRange: [QUICK_LIST_ANIMATION_CONFIG.exitEndScale, 1],
          })
        ),
      },
    ],
  };

  if (isSelectionMode) {
    return (
      <TouchableOpacity
        testID={`quick_list_item_${itemId}`}
        accessible={true}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isSelected }}
        accessibilityLabel={`${draftText || placeholder}${isSelected ? ', selected' : ''}`}
        activeOpacity={0.75}
        onPress={handleRowSelectionPress}
        onLayout={(e) => {
          const h = e?.nativeEvent?.layout?.height;
          if (h > 20 && !isCollapsing) rowHeightRef.current = h;
          if (onRowLayout) onRowLayout(itemId);
        }}
        style={[
          styles.itemRow,
          styles.itemRowSelectable,
          { borderBottomColor: colors.borderColor || colors.outlineVariant },
          isSelected && { backgroundColor: `${accentColor}1A` },
        ]}
      >
        <View
          testID={`quick_list_select_check_${itemId}`}
          style={styles.checkBtn}
        >
          {isSelected ? (
            <IconCheckSquare color={accentColor} size={21} />
          ) : (
            <IconSquare color={colors.onSurfaceVariant || colors.textSecondary} size={21} />
          )}
        </View>

        <Text
          numberOfLines={3}
          style={[
            styles.itemText,
            { color: colors.textPrimary },
            isCompleted && styles.itemInputCompleted,
          ]}
        >
          {draftText || placeholder}
        </Text>
      </TouchableOpacity>
    );
  }

  return (
    <Animated.View
      onTouchStart={() => suppressTabSwipe(420)}
      style={isCollapsing ? { height: collapseHeightAnim, overflow: 'hidden' } : undefined}
    >
      <Animated.View
        testID={`quick_list_item_${itemId}`}
        onLayout={(e) => {
          const h = e?.nativeEvent?.layout?.height;
          if (h > 20 && !isCollapsing) rowHeightRef.current = h;
          if (onRowLayout) onRowLayout(itemId);
        }}
        onContextMenu={(e) => {
          if (e && e.preventDefault) e.preventDefault();
          handleLongPress();
        }}
        style={[
          styles.itemRow,
          { borderBottomColor: colors.borderColor || colors.outlineVariant },
          rowAnimatedStyle,
        ]}
      >
        <TouchableOpacity
          testID={`quick_list_check_${itemId}`}
          accessible={true}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isCompleted }}
          accessibilityLabel={isCompleted ? 'Mark item incomplete' : 'Mark item complete'}
          delayLongPress={300}
          onLongPress={handleLongPress}
          onPress={handleAnimatedToggle}
          style={styles.checkBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Animated.View style={{ transform: [{ scale: checkScaleAnim }] }}>
            {isCompleted ? (
              <IconCheckCircle color={accentColor} size={21} />
            ) : (
              <IconCircle color={colors.onSurfaceVariant || colors.textSecondary} size={21} />
            )}
          </Animated.View>
        </TouchableOpacity>

        {isEditing ? (
          <TextInput
            ref={(node) => inputRefCallback(itemId, node)}
            testID={`quick_list_input_${itemId}`}
            accessible={true}
            accessibilityRole="text"
            accessibilityLabel={draftText || placeholder}
            autoFocus={shouldAutoFocus}
            style={[
              styles.itemInput,
              { color: colors.textPrimary },
              isCompleted && styles.itemInputCompleted,
            ]}
            value={draftText}
            onChangeText={handleChangeText}
            onFocus={() => {
              if (onFocusItem) onFocusItem(itemId);
            }}
            onBlur={handleBlur}
            onSubmitEditing={handleSubmit}
            placeholder={placeholder}
            placeholderTextColor={colors.onSurfaceVariant || colors.textSecondary}
            returnKeyType="done"
            blurOnSubmit={true}
          />
        ) : (
          <TouchableOpacity
            testID={`quick_list_text_${itemId}`}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={draftText || placeholder}
            accessibilityHint="Tap to edit, long press to select items"
            activeOpacity={0.7}
            delayLongPress={300}
            onPress={() => {
              if (onStartEdit) onStartEdit(itemId);
            }}
            onLongPress={handleLongPress}
            style={styles.itemTextTouchable}
          >
            <Text
              style={[
                styles.itemText,
                { color: draftText ? colors.textPrimary : (colors.onSurfaceVariant || colors.textSecondary) },
                isCompleted && styles.itemInputCompleted,
              ]}
            >
              {draftText || placeholder}
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          testID={`quick_list_delete_${itemId}`}
          accessible={true}
          accessibilityRole="button"
          accessibilityLabel="Delete item"
          delayLongPress={300}
          onLongPress={handleLongPress}
          onPress={handleAnimatedDelete}
          style={styles.deleteBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <IconClose color={colors.onSurfaceVariant || colors.textSecondary} size={18} />
        </TouchableOpacity>
      </Animated.View>
    </Animated.View>
  );
});

export default function QuickListBoard({
  board,
  boardColor,
  tasks = [],
  colors,
  isDark,
  isSelectionMode = false,
  selectedTaskIdsSet = null,
  onToggleSelect,
  onShareAll,
  onAddItem,
  onUpdateItemText,
  onToggleItem,
  onDeleteItem,
  onClearCompleted,
}) {
  const { t } = useTranslation();
  const [editingItemId, setEditingItemId] = useState(null);
  const [autoFocusItemId, setAutoFocusItemId] = useState(null);
  const enteringIdsRef = useRef(new Set());
  const inputRefs = useRef(new Map());
  const laidOutRowsRef = useRef(new Set());
  const contentSizeReadyForIdRef = useRef(null);
  const scrollRef = useRef(null);
  const focusedItemIdRef = useRef(null);
  const pendingFocusIdRef = useRef(null);
  const suppressFocusBounceUntilRef = useRef(0);
  const emptyBlurTimersRef = useRef(new Map());
  const pendingScrollToEndRef = useRef(false);
  const lastItemIdRef = useRef(null);

  const orderedItems = useMemo(() => sortQuickListItems(tasks), [tasks]);
  const totalCount = orderedItems.length;
  lastItemIdRef.current = totalCount > 0
    ? String(orderedItems[totalCount - 1].id || orderedItems[totalCount - 1]._id)
    : null;
  const completedItems = useMemo(
    () => orderedItems.filter(it => Boolean(it.completed)),
    [orderedItems]
  );
  const completedCount = completedItems.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  // Material You (M3) dynamic palette tokens derived from user's theme sourceColor
  const accentColor = colors.primary;
  const addButtonBg = colors.primaryContainer || colors.primaryLight;
  const addButtonTextColor = colors.onPrimaryContainer || colors.primary;
  const clearBtnBg = colors.errorContainer;
  const clearBtnTextColor = colors.onErrorContainer || colors.danger;
  const progressTrackBg = colors.surfaceContainerHighest || colors.surfaceContainerHigh;

  const scrollListToEnd = useCallback((animated = false) => {
    if (scrollRef.current && typeof scrollRef.current.scrollToEnd === 'function') {
      scrollRef.current.scrollToEnd({ animated });
    }
  }, []);

  /**
   * Commits focus to a newly added item ONLY AFTER both its native row layout (`onLayout`)
   * and the ScrollView's content size (`onContentSizeChange`) have updated, and AFTER
   * positioning the ScrollView at the bottom with `animated: false`.
   * This prevents Android's `ScrollView.requestChildFocus()` from seeing (0, 0) un-laid-out
   * bounds and jumping the ScrollView to the top of the list.
   */
  const commitPendingNewItemFocus = useCallback((force = false) => {
    const targetId = pendingFocusIdRef.current;
    if (!targetId) return;
    const isRowLaidOut = laidOutRowsRef.current.has(targetId);
    const isContentReady = contentSizeReadyForIdRef.current === targetId;
    if (!force && (!isRowLaidOut || !isContentReady)) {
      return;
    }
    const input = inputRefs.current.get(targetId);
    if (!input) return;

    pendingScrollToEndRef.current = false;
    contentSizeReadyForIdRef.current = null;

    // 1. Position ScrollView at the bottom synchronously so the new row is already inside
    //    the visible viewport before requesting focus.
    scrollListToEnd(false);

    // 2. Focus on the next frame so Android requestChildFocus sees scrollDelta = 0 (no jump!)
    const focusAfterScroll = () => {
      const latestInput = inputRefs.current.get(targetId);
      if (latestInput && typeof latestInput.focus === 'function') {
        latestInput.focus();
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(focusAfterScroll);
    } else {
      setTimeout(focusAfterScroll, 16);
    }
  }, [scrollListToEnd]);

  const registerInputRef = useCallback((id, node) => {
    const idStr = String(id);
    if (node) {
      inputRefs.current.set(idStr, node);
    } else {
      inputRefs.current.delete(idStr);
      laidOutRowsRef.current.delete(idStr);
    }
  }, []);

  const handleRowLayout = useCallback((id) => {
    const idStr = String(id);
    laidOutRowsRef.current.add(idStr);
    if (pendingFocusIdRef.current === idStr) {
      commitPendingNewItemFocus(false);
    }
  }, [commitPendingNewItemFocus]);

  useEffect(() => {
    return () => {
      emptyBlurTimersRef.current.forEach((timerId) => clearTimeout(timerId));
      emptyBlurTimersRef.current.clear();
    };
  }, []);

  // Automatically clean up any stale unfocused empty rows stuck in the middle of the list
  useEffect(() => {
    const now = Date.now();
    for (let i = 0; i < orderedItems.length; i++) {
      const it = orderedItems[i];
      if (!it) continue;
      const idStr = String(it.id || it._id);
      const hasText = Boolean(String(it.taskname || '').trim());
      if (hasText) continue;
      if (
        idStr === focusedItemIdRef.current ||
        idStr === pendingFocusIdRef.current ||
        emptyBlurTimersRef.current.has(idStr)
      ) {
        continue;
      }
      const isMiddleItem = i < orderedItems.length - 1;
      const ageMs = now - extractQuickListTimestamp(it);
      if (isMiddleItem || ageMs > 2500) {
        onDeleteItem(idStr);
      }
    }
  }, [orderedItems, onDeleteItem]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let scrollTimer = null;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const sub = Keyboard.addListener(showEvent, () => {
      const focusedId = focusedItemIdRef.current;
      const pendingId = pendingFocusIdRef.current;
      // Only keep the bottom in view if the user is actively focused on the very last item.
      // Never scroll to the bottom when the user is editing an existing item higher in the list!
      if ((pendingId && pendingId === lastItemIdRef.current) || (focusedId && focusedId === lastItemIdRef.current)) {
        if (scrollTimer) clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          scrollListToEnd(false);
        }, 60);
      }
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      // Do not interrupt a brand-new item that is in the middle of its post-layout focus handoff
      if (pendingFocusIdRef.current && Date.now() < suppressFocusBounceUntilRef.current) {
        return;
      }
      // Prevent Android rootViewRequestFocus() from bouncing focus to the first item when keyboard closes
      suppressFocusBounceUntilRef.current = Date.now() + 400;
      pendingFocusIdRef.current = null;
      pendingScrollToEndRef.current = false;
      const activeId = focusedItemIdRef.current;
      focusedItemIdRef.current = null;
      setEditingItemId(null);
      setAutoFocusItemId(null);
      if (activeId) {
        const activeNode = inputRefs.current.get(String(activeId));
        if (activeNode && typeof activeNode.blur === 'function') {
          activeNode.blur();
        }
      }
      if (scrollTimer) {
        clearTimeout(scrollTimer);
        scrollTimer = null;
      }
    });
    return () => {
      sub.remove();
      hideSub.remove();
      if (scrollTimer) clearTimeout(scrollTimer);
    };
  }, [scrollListToEnd]);

  const handleFocusItem = useCallback((itemId) => {
    const idStr = String(itemId);
    const now = Date.now();
    if (now < suppressFocusBounceUntilRef.current) {
      const targetId = pendingFocusIdRef.current;
      if (targetId && idStr !== targetId) {
        // Android attempted to focus another item before the newly added last row claimed focus
        const strayNode = inputRefs.current.get(idStr);
        if (strayNode && typeof strayNode.blur === 'function') {
          strayNode.blur();
        }
        commitPendingNewItemFocus(true);
        return;
      }
      if (!targetId) {
        // Keyboard just closed or empty trailing row was dismissed -> block bounce to first task
        const strayNode = inputRefs.current.get(idStr);
        if (strayNode && typeof strayNode.blur === 'function') {
          strayNode.blur();
        }
        return;
      }
    }
    if (pendingFocusIdRef.current === idStr) {
      pendingFocusIdRef.current = null;
    } else if (pendingFocusIdRef.current && pendingFocusIdRef.current !== idStr) {
      // User explicitly tapped a different existing item
      pendingFocusIdRef.current = null;
      pendingScrollToEndRef.current = false;
    }
    focusedItemIdRef.current = idStr;
    // Keep this row locked in TextInput editing mode so typing its first character never unmounts the input!
    setEditingItemId(idStr);
  }, [commitPendingNewItemFocus]);

  const handleAddNewItem = useCallback(() => {
    HapticHelper.trigger('light');

    // If the trailing item is already empty, reuse and focus it in place instead of
    // deleting and recreating a second empty item (which causes a layout height bounce).
    if (orderedItems.length > 0) {
      const lastItem = orderedItems[orderedItems.length - 1];
      const lastId = String(lastItem.id || lastItem._id);
      if (!String(lastItem.taskname || '').trim()) {
        if (emptyBlurTimersRef.current.has(lastId)) {
          clearTimeout(emptyBlurTimersRef.current.get(lastId));
          emptyBlurTimersRef.current.delete(lastId);
        }
        setEditingItemId(lastId);
        setAutoFocusItemId(null);
        pendingFocusIdRef.current = lastId;
        focusedItemIdRef.current = lastId;
        suppressFocusBounceUntilRef.current = Date.now() + 450;
        scrollListToEnd(false);
        const existingInput = inputRefs.current.get(lastId);
        if (existingInput && typeof existingInput.focus === 'function') {
          existingInput.focus();
        }
        return;
      }
    }

    const createdId = onAddItem();
    if (createdId) {
      const idStr = String(createdId);
      enteringIdsRef.current.add(idStr);
      setTimeout(() => {
        enteringIdsRef.current.delete(idStr);
      }, 450);
      // Lock editingItemId immediately so saving the first typed symbol never unmounts TextInput & closes keyboard!
      setEditingItemId(idStr);
      setAutoFocusItemId(null);
      pendingFocusIdRef.current = idStr;
      focusedItemIdRef.current = idStr;
      suppressFocusBounceUntilRef.current = Date.now() + 500;
      pendingScrollToEndRef.current = true;
      contentSizeReadyForIdRef.current = null;
      // Fallback timer in case onContentSizeChange/onLayout coalesces on web or fast renders
      setTimeout(() => {
        if (pendingFocusIdRef.current === idStr) {
          commitPendingNewItemFocus(true);
        }
      }, 90);
    }
  }, [onAddItem, orderedItems, scrollListToEnd, commitPendingNewItemFocus]);

  const handleContentSizeChange = useCallback(() => {
    if (pendingScrollToEndRef.current && pendingFocusIdRef.current) {
      contentSizeReadyForIdRef.current = pendingFocusIdRef.current;
      commitPendingNewItemFocus(false);
    }
  }, [commitPendingNewItemFocus]);

  const handleBlurEmpty = useCallback((itemId, options = {}) => {
    const idStr = String(itemId);
    suppressFocusBounceUntilRef.current = Math.max(suppressFocusBounceUntilRef.current, Date.now() + 400);
    if (pendingFocusIdRef.current === idStr) {
      pendingFocusIdRef.current = null;
    }
    if (focusedItemIdRef.current === idStr) {
      focusedItemIdRef.current = null;
    }
    const node = inputRefs.current.get(idStr);
    if (node && typeof node.blur === 'function') {
      node.blur();
    }
    if (options?.fromSubmit) {
      Keyboard.dismiss();
    }
    if (emptyBlurTimersRef.current.has(idStr)) {
      clearTimeout(emptyBlurTimersRef.current.get(idStr));
    }
    // Defer unmounting the empty row until after focus/blur settles so Android ViewGroup
    // never fires rootViewRequestFocus() onto the first task in the ScrollView.
    const timerId = setTimeout(() => {
      emptyBlurTimersRef.current.delete(idStr);
      onDeleteItem(itemId);
    }, 45);
    emptyBlurTimersRef.current.set(idStr, timerId);
  }, [onDeleteItem]);

  useEffect(() => {
    if (isSelectionMode) {
      setEditingItemId(null);
      setAutoFocusItemId(null);
      focusedItemIdRef.current = null;
      pendingFocusIdRef.current = null;
      try { Keyboard?.dismiss?.(); } catch (e) {}
    }
  }, [isSelectionMode]);

  const handleStartEdit = useCallback((itemId) => {
    if (isSelectionMode) return;
    const idStr = String(itemId);
    setEditingItemId(idStr);
    setAutoFocusItemId(idStr);
  }, [isSelectionMode]);

  const handleEndEdit = useCallback((itemId) => {
    const idStr = String(itemId);
    setEditingItemId((prev) => (prev === idStr ? null : prev));
    setAutoFocusItemId((prev) => (prev === idStr ? null : prev));
  }, []);

  const handleLongPressItem = useCallback((rawItemId) => {
    if (!onToggleSelect) return;
    setEditingItemId(null);
    setAutoFocusItemId(null);
    focusedItemIdRef.current = null;
    pendingFocusIdRef.current = null;
    try { Keyboard?.dismiss?.(); } catch (e) {}
    HapticHelper.trigger('medium');
    onToggleSelect(rawItemId, 'quick_list');
  }, [onToggleSelect]);

  const handleToggleSelectItem = useCallback((rawItemId) => {
    if (!onToggleSelect) return;
    onToggleSelect(rawItemId, 'quick_list');
  }, [onToggleSelect]);

  const handleClearCompleted = useCallback(() => {
    if (completedItems.length === 0) return;
    HapticHelper.trigger('medium');
    if (Platform.OS !== 'web' && !quickListReduceMotionEnabled) {
      try {
        if (UIManager.setLayoutAnimationEnabledExperimental) {
          UIManager.setLayoutAnimationEnabledExperimental(true);
        }
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      } catch (e) {}
    }
    const ids = completedItems.map(it => it.id || it._id).filter(Boolean);
    onClearCompleted(ids);
  }, [completedItems, onClearCompleted]);

  const shareableItemCount = useMemo(
    () => orderedItems.filter(it => Boolean(String(it?.taskname || '').trim())).length,
    [orderedItems]
  );

  return (
    <ScrollView
      ref={scrollRef}
      testID="quick_list_board_container"
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      onContentSizeChange={handleContentSizeChange}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Compact Progress & Clear Completed Card */}
      <View
        style={[
          styles.summaryCard,
          {
            backgroundColor: colors.bgCard,
            borderColor: colors.cardBorder || colors.borderColor,
          },
        ]}
      >
        <View style={styles.summaryTopRow}>
          <View style={styles.summaryStats}>
            <Text style={[styles.summaryCount, { color: colors.textPrimary }]}>
              {completedCount} / {totalCount}
            </Text>
            <Text style={[styles.summaryLabel, { color: colors.onSurfaceVariant || colors.textSecondary }]}>
              {t('Completed') || 'Completed'}
            </Text>
          </View>

          <View style={styles.summaryActions}>
            {completedCount > 0 && !isSelectionMode && (
              <TouchableOpacity
                testID="quick_list_clear_completed_btn"
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('Clear completed') || 'Clear completed'}
                activeOpacity={0.75}
                onPress={handleClearCompleted}
                style={[
                  styles.clearBtn,
                  { backgroundColor: clearBtnBg },
                ]}
              >
                <Text style={[styles.clearBtnText, { color: clearBtnTextColor }]}>
                  {t('Clear completed') || 'Clear completed'} ({completedCount})
                </Text>
              </TouchableOpacity>
            )}

            {shareableItemCount > 0 && !isSelectionMode && onShareAll && (
              <TouchableOpacity
                testID="quick_list_share_btn"
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('Share') || 'Share'}
                activeOpacity={0.75}
                onPress={() => {
                  HapticHelper.trigger('light');
                  try { Keyboard?.dismiss?.(); } catch (e) {}
                  onShareAll(orderedItems);
                }}
                style={[
                  styles.shareHeaderBtn,
                  { backgroundColor: addButtonBg },
                ]}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <IconShare color={addButtonTextColor} size={15} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View
          style={[
            styles.progressTrack,
            { backgroundColor: progressTrackBg },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              { width: `${progressPct}%`, backgroundColor: accentColor },
            ]}
          />
        </View>
      </View>

      {/* Inline Subtask-Style Checklist Card */}
      <View
        style={[
          styles.listCard,
          {
            backgroundColor: colors.bgCard,
            borderColor: colors.cardBorder || colors.borderColor,
          },
        ]}
      >
        {orderedItems.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={[styles.emptyText, { color: colors.onSurfaceVariant || colors.textSecondary }]}>
              {t('Tap + Add item to start your quick list') || 'Tap + Add item to start your quick list'}
            </Text>
          </View>
        ) : (
          orderedItems.map((item) => {
            const rawItemId = item.id ?? item._id;
            const itemId = String(rawItemId);
            const isSelected = Boolean(
              selectedTaskIdsSet &&
              (selectedTaskIdsSet.has(rawItemId) || selectedTaskIdsSet.has(itemId))
            );
            const isDraftEmpty = !String(item.taskname || '').trim();
            const isRowEditing = !isSelectionMode && (editingItemId === itemId || isDraftEmpty);
            const shouldAutoFocus = autoFocusItemId === itemId && pendingFocusIdRef.current !== itemId;
            const shouldAnimateEnter = enteringIdsRef.current.has(itemId);
            return (
              <QuickListRow
                key={itemId}
                item={item}
                accentColor={accentColor}
                colors={colors}
                placeholder={t('List item...') || 'List item...'}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                isEditing={isRowEditing}
                shouldAutoFocus={shouldAutoFocus}
                animateEnter={shouldAnimateEnter}
                inputRefCallback={registerInputRef}
                onRowLayout={handleRowLayout}
                onFocusItem={handleFocusItem}
                onStartEdit={handleStartEdit}
                onEndEdit={handleEndEdit}
                onToggle={onToggleItem}
                onSaveText={onUpdateItemText}
                onDelete={onDeleteItem}
                onBlurEmpty={handleBlurEmpty}
                onLongPressItem={handleLongPressItem}
                onToggleSelectItem={handleToggleSelectItem}
              />
            );
          })
        )}

        {!isSelectionMode && (
          <TouchableOpacity
            testID="quick_list_add_item_btn"
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={t('Add item') || 'Add item'}
            activeOpacity={0.75}
            onPress={handleAddNewItem}
            style={[
              styles.addItemBtn,
              { backgroundColor: addButtonBg },
            ]}
          >
            <Text style={[styles.addItemBtnText, { color: addButtonTextColor }]}>
              + {t('Add item') || 'Add item'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 16,
  },
  summaryCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 10,
  },
  summaryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  summaryStats: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  summaryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  shareHeaderBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCount: {
    fontSize: 16,
    fontWeight: '700',
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  listCard: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 12,
  },
  emptyState: {
    paddingVertical: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
  },
  itemRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 2,
  },
  itemRowSelectable: {
    borderRadius: 8,
    paddingHorizontal: 6,
    marginHorizontal: -6,
  },
  checkBtn: {
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    paddingVertical: 6,
  },
  itemTextTouchable: {
    flex: 1,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  itemText: {
    fontSize: 15,
    lineHeight: 21,
  },
  itemInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 10,
    paddingHorizontal: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    ...(Platform.OS === 'web' ? { outlineStyle: 'none', outlineWidth: 0 } : {}),
  },
  itemInputCompleted: {
    textDecorationLine: 'line-through',
    opacity: 0.5,
  },
  deleteBtn: {
    padding: 6,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 6,
  },
  addItemBtn: {
    marginTop: 12,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addItemBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
