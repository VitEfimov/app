import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, Animated, Keyboard, Platform, Dimensions } from 'react-native';
import Svg, { Path, Circle, Polyline, Rect } from 'react-native-svg';
import { useDispatch } from 'react-redux';
import { updateTask, deleteTask, addTask, deleteRecurringSeries } from '../features/taskSlice';
import ConfirmModal from './ConfirmModal';
import ReanimatedSwipeRow from './ReanimatedSwipeRow';
import { useTaskRowConfig } from './TaskRowConfigContext';
import { useTheme } from '../styles/ThemeContext';
import { useToast } from '../styles/ToastContext';
import dayjs from 'dayjs';
import * as Localization from 'expo-localization';
import { useTranslation } from 'react-i18next';
import { getBoardColor } from '../utils/boardColors';
import { A11yHelper } from '../utils/a11yHelper';
import { HapticHelper } from '../utils/hapticHelper';
import { setTaskFocusActive, setTaskSwipeOpen } from '../utils/tabSwipeCoordinator';
import { extractTaskAmountFromTitle, formatCurrency, isPriceBoardType, resolveCurrencyCode, convertCurrency, getCachedTaskCurrency } from '../utils/currencyHelper';
import { computeHabitStats, toggleHabitCompletionForDate } from '../utils/habitHelper';

const inlineEditingListeners = new Set();

export function cancelAllInlineEditing() {
  inlineEditingListeners.forEach(fn => {
    try { fn(); } catch (e) {}
  });
  Keyboard.dismiss();
}

const SwipeIconComplete = ({ color }) => (
  <Svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Polyline points="20 6 9 17 4 12" />
  </Svg>
);

const SwipeIconSnooze = ({ color }) => (
  <Svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="10" />
    <Polyline points="12 6 12 12 16 14" />
  </Svg>
);

const SwipeIconDelete = ({ color }) => (
  <Svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M3 6h18" />
    <Path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </Svg>
);

const SwipeIconMore = ({ color }) => (
  <Svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="1" />
    <Circle cx="12" cy="5" r="1" />
    <Circle cx="12" cy="19" r="1" />
  </Svg>
);

const IconDotsVertical = ({ color = '#666', size = 18 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="5" r="1.5" fill={color} />
    <Circle cx="12" cy="12" r="1.5" fill={color} />
    <Circle cx="12" cy="19" r="1.5" fill={color} />
  </Svg>
);

const IconClock = ({ color = '#666', size = 13 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="10" />
    <Polyline points="12 6 12 12 16 14" />
  </Svg>
);

const IconNote = ({ color }) => (
  <Svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <Path d="M14 2v6h6" />
    <Path d="M16 13H8" />
    <Path d="M16 17H8" />
    <Path d="M10 9H8" />
  </Svg>
);

const IconAlarm = ({ color }) => (
  <Svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="13" r="8" />
    <Path d="M12 9v4l2 2" />
    <Path d="M5 3L2 6" />
    <Path d="M19 3l3 3" />
  </Svg>
);

const IconRepeat = ({ color }) => (
  <Svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Polyline points="17 1 21 5 17 9" />
    <Path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <Polyline points="7 23 3 19 7 15" />
    <Path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </Svg>
);

const IconLuggageMini = ({ color = '#3B82F6', size = 12 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="6" y="7" width="12" height="14" rx="2" />
    <Path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" />
  </Svg>
);

const IconFlameMini = ({ color = '#D97706', size = 12 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
  </Svg>
);

const IconSquare = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
  </Svg>
);

const IconCheckSquare = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
    <Path d="M9 12l2 2 4-4" />
  </Svg>
);

const IconCircle = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="10" />
  </Svg>
);

const IconCheckCircle = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="10" />
    <Path d="M8 12l3 3 5-6" />
  </Svg>
);

const SYSTEM_USES_24H = (() => {
  try {
    return Localization.getCalendars?.()?.[0]?.uses24hourClock ?? false;
  } catch {
    return false;
  }
})();

// Bounded O(1) caches shared across rows & BoardScreen to avoid per-frame regex & dayjs allocations
const PRICE_PARSE_CACHE = new Map();
const DUE_DATE_CACHE = new Map();
const TIME_DISPLAY_CACHE = new Map();

export function getCachedTaskAmount(t, boardType = null) {
  if (!t) return 0;
  if (t.itemPrice !== undefined && t.itemPrice !== null && t.itemPrice !== '' && !isNaN(Number(t.itemPrice))) {
    return Number(t.itemPrice);
  }
  if (t.amount !== undefined && t.amount !== null && t.amount !== '' && !isNaN(Number(t.amount))) {
    return Number(t.amount);
  }
  const name = String(t.taskname || t.name || '');
  if (!name) return 0;
  const allowBare = isPriceBoardType(boardType);
  const cacheKey = `${allowBare ? '1' : '0'}_${name}`;
  const cached = PRICE_PARSE_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  const parsed = extractTaskAmountFromTitle(name, { allowBareTrailing: allowBare, boardType }) || 0;
  if (PRICE_PARSE_CACHE.size > 1000) PRICE_PARSE_CACHE.clear();
  PRICE_PARSE_CACHE.set(cacheKey, parsed);
  return parsed;
}

const INVALID_DUE_DATE_INFO = Object.freeze({
  isValid: false,
  isDifferentYear: false,
  yearStr: '',
  shortDateStr: '',
});

export function clearDueDateCache() {
  DUE_DATE_CACHE.clear();
}

function getCachedDueDateInfo(rawDueDate) {
  if (!rawDueDate) return INVALID_DUE_DATE_INFO;
  const currentYear = new Date().getFullYear();
  const currentLocale = dayjs.locale() || 'en';
  const cacheKey = `${currentLocale}_${currentYear}_${rawDueDate}`;
  const cached = DUE_DATE_CACHE.get(cacheKey);
  if (cached) return cached;

  const parsed = dayjs(rawDueDate);
  if (!parsed.isValid()) {
    if (DUE_DATE_CACHE.size > 500) DUE_DATE_CACHE.clear();
    DUE_DATE_CACHE.set(cacheKey, INVALID_DUE_DATE_INFO);
    return INVALID_DUE_DATE_INFO;
  }
  const yr = parsed.year();
  const info = {
    isValid: true,
    isDifferentYear: yr !== currentYear,
    yearStr: String(yr),
    shortDateStr: parsed.format('MMM D'),
  };
  if (DUE_DATE_CACHE.size > 500) DUE_DATE_CACHE.clear();
  DUE_DATE_CACHE.set(cacheKey, info);
  return info;
}

function getCachedDisplayTime(timeStr) {
  if (!timeStr || timeStr === '--:--') return '--:--';
  const cacheKey = `${SYSTEM_USES_24H ? '24' : '12'}_${timeStr}`;
  const cached = TIME_DISPLAY_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;

  try {
    const [h, m] = timeStr.split(':');
    if (!h || !m || isNaN(h) || isNaN(m)) return timeStr;
    let hour = parseInt(h, 10);
    let ampm = '';
    if (!SYSTEM_USES_24H) {
      ampm = hour >= 12 ? ' PM' : ' AM';
      if (hour > 12) hour -= 12;
      if (hour === 0) hour = 12;
    } else {
      hour = hour.toString().padStart(2, '0');
    }
    const formatted = `${hour}:${m.padStart(2, '0')}${ampm}`;
    if (TIME_DISPLAY_CACHE.size > 300) TIME_DISPLAY_CACHE.clear();
    TIME_DISPLAY_CACHE.set(cacheKey, formatted);
    return formatted;
  } catch {
    return timeStr;
  }
}

let activeOpenSwipeable = null;
export const closeOpenSwipeableRow = () => {
  if (activeOpenSwipeable) {
    try {
      activeOpenSwipeable.close();
    } catch (e) {}
    activeOpenSwipeable = null;
  }
  setTaskSwipeOpen(false);
};

function areTaskRowPropsEqual(prev, next) {
  return (
    prev.task === next.task &&
    prev.sectionId === next.sectionId &&
    prev.isSelectionMode === next.isSelectionMode &&
    prev.isSelected === next.isSelected &&
    prev.isHighlighted === next.isHighlighted &&
    prev.backgroundColor === next.backgroundColor &&
    prev.hideDate === next.hideDate &&
    prev.hideBoardBadge === next.hideBoardBadge &&
    prev.hideUnderline === next.hideUnderline &&
    prev.disableInlineEdit === next.disableInlineEdit &&
    prev.boardTypeProp === next.boardTypeProp &&
    prev.testIDPrefix === next.testIDPrefix &&
    prev.onPress === next.onPress &&
    prev.onLongPress === next.onLongPress &&
    prev.onToggleSelect === next.onToggleSelect &&
    prev.onPressSnooze === next.onPressSnooze &&
    prev.onPressMore === next.onPressMore &&
    prev.collapseOnComplete === next.collapseOnComplete
  );
}

const TaskRowInner = React.memo(function TaskRowInner({ task, sectionId, hideDate = false, hideBoardBadge = false, hideUnderline = false, onPress, onLongPress, disableInlineEdit = false, isSelectionMode = false, isSelected = false, isHighlighted = false, backgroundColor, onToggleSelect, onPressSnooze, onPressMore, boardTypeProp, testIDPrefix = "", collapseOnComplete }) {
  const shouldCollapseOnComplete = collapseOnComplete !== undefined ? Boolean(collapseOnComplete) : testIDPrefix !== 'calendar_';
  const dispatch = useDispatch();
  const { colors, isDark } = useTheme();
  const { showToast } = useToast();
  const { t, i18n } = useTranslation();

  // Read shared preferences & O(1) board maps from single top-level context (0 per-row Redux subscriptions)
  const {
    taskNameWrap,
    fontSizeSetting,
    boards,
    boardsByIdMap,
    boardColorsMap,
    currencyCode,
    boardCurrencies,
    effectiveCurrencyCode,
    deviceCurrencyCode,
    habitStreakMode,
  } = useTaskRowConfig();

  const titleFontSize = fontSizeSetting === 'small' ? 13 : fontSizeSetting === 'big' ? 18 : 15;

  const taskTitleText = task?.taskname || task?.name || '';
  const taskIdKey = task?.id || task?._id;

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(taskTitleText);
  const [cursorSelection, setCursorSelection] = useState(null);
  const swipeableRef = useRef(null);
  const checkboxScale = useRef(new Animated.Value(1)).current;
  const checkboxAnimStyle = useMemo(() => ({
    transform: [{ scale: checkboxScale }],
  }), [checkboxScale]);

  // Reset inline editing & pulse animation cleanly if virtualized FlashList recycles this component for another task
  const prevTaskIdRef = useRef(taskIdKey);
  if (prevTaskIdRef.current !== taskIdKey) {
    prevTaskIdRef.current = taskIdKey;
    checkboxScale.setValue(1);
    if (isEditing) {
      setIsEditing(false);
    }
  }

  useEffect(() => {
    const focusKey = `task_inline_edit_${taskIdKey || 'row'}`;
    setTaskFocusActive(focusKey, Boolean(isEditing));
    return () => {
      setTaskFocusActive(focusKey, false);
    };
  }, [isEditing, taskIdKey]);

  useEffect(() => {
    return () => {
      if (activeOpenSwipeable === swipeableRef.current) {
        activeOpenSwipeable = null;
        setTaskSwipeOpen(false);
      }
    };
  }, []);

  const isRepeatingTask = !!(task?.recurringSeriesId || task?.isRecurring || (task?.repeatConfig && task?.repeatConfig?.preset && task?.repeatConfig?.preset !== 'None') || (task?.repeatFrequency && task?.repeatFrequency !== 'None'));

  const currentBoard = useMemo(() => {
    if (boardTypeProp) return null;
    if (!task) return null;
    const bId = task.boardId || task.board_id;
    if (!bId) return null;
    const fastHit = boardsByIdMap?.get(String(bId));
    if (fastHit) return fastHit;
    return boards?.find?.(b => b && (b.id === bId || b._id === bId)) || null;
  }, [boardTypeProp, boardsByIdMap, boards, task?.boardId, task?.board_id]);
  const boardType = boardTypeProp || currentBoard?.type || 'standard';

  const rawTaskBoardId = task?.boardId || task?.board_id || 'main';
  const rowCurrencyCode = useMemo(() => {
    const boardCur = boardCurrencies?.[rawTaskBoardId];
    if (boardCur && boardCur !== 'auto') {
      return resolveCurrencyCode({
        boardCurrencyCode: boardCur,
        settingCode: currencyCode,
        langCode: i18n?.language,
        deviceCurrencyCode,
      });
    }
    return effectiveCurrencyCode || 'USD';
  }, [boardCurrencies, rawTaskBoardId, currencyCode, i18n?.language, deviceCurrencyCode, effectiveCurrencyCode]);

  const taskCurrency = getCachedTaskCurrency(task, boardType);
  const taskCurrencyCode = taskCurrency && taskCurrency !== 'auto' ? taskCurrency : rowCurrencyCode;
  const hasDifferentCurrency = taskCurrencyCode !== rowCurrencyCode;

  const itemQty = task?.itemQuantity !== undefined && !isNaN(Number(task.itemQuantity)) ? Math.max(1, Number(task.itemQuantity)) : 1;
  const unitPrice = getCachedTaskAmount(task, boardType);
  const unitPriceFormatted = unitPrice > 0 ? formatCurrency(unitPrice, taskCurrencyCode) : null;
  const itemTotalFormatted = unitPrice > 0 ? formatCurrency(itemQty * unitPrice, taskCurrencyCode) : null;
  const convertedTotalFormatted = (unitPrice > 0 && hasDifferentCurrency)
    ? formatCurrency(convertCurrency(itemQty * unitPrice, taskCurrencyCode, rowCurrencyCode), rowCurrencyCode)
    : null;

  const habitStats = useMemo(() => {
    if (boardType !== 'habits' || !task) return null;
    return computeHabitStats(task, dayjs().format('YYYY-MM-DD'), habitStreakMode);
  }, [boardType, task, habitStreakMode]);

  const [confirmConfig, setConfirmConfig] = useState({
    isVisible: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    isDestructive: false,
    secondaryIsDestructive: false,
    secondaryConfirmText: null,
    onSecondaryConfirm: null,
    onConfirm: null,
  });

  const closeSwipeable = useCallback(() => {
    if (swipeableRef.current) {
      swipeableRef.current.close();
    }
  }, []);

  const handleToggleComplete = useCallback((options = {}) => {
    if (!task) return;
    const { skipFeedback = false } = options;
    const newCompletedState = !task.completed;
    if (!skipFeedback) {
      // Native-driver tactile pop animation on checkbox (avoids Reanimated CommitHook modal collision on Fabric)
      const useNative = Platform.OS !== 'web';
      checkboxScale.setValue(1);
      Animated.sequence([
        Animated.spring(checkboxScale, { toValue: 1.22, friction: 4, tension: 220, useNativeDriver: useNative }),
        Animated.spring(checkboxScale, { toValue: 1, friction: 5, tension: 180, useNativeDriver: useNative }),
      ]).start();
    }
    const todayStr = dayjs().format('YYYY-MM-DD');
    let habitUpdates = {};
    let undoHabitUpdates = {};
    let targetCompletedState = newCompletedState;

    if (boardType === 'habits') {
      const toggled = toggleHabitCompletionForDate(task, todayStr, todayStr, habitStreakMode);
      habitUpdates = toggled.patch;
      undoHabitUpdates = toggled.undoPatch;
      targetCompletedState = toggled.patch.completed;
    }

    dispatch(updateTask({
      taskId: task.id || task._id,
      completed: targetCompletedState,
      ...habitUpdates
    }));
    
    A11yHelper.announce(targetCompletedState ? (t('Task Completed') || 'Task Completed') : (t('Task Uncompleted') || 'Task Uncompleted'));

    if (!skipFeedback) {
      if (targetCompletedState) {
        HapticHelper.success();
      } else {
        HapticHelper.light();
      }
    }

    showToast(
      targetCompletedState ? t('Task Completed') : t('Task Uncompleted'),
      t('Undo'),
      () => {
        dispatch(updateTask({
          taskId: task.id || task._id,
          completed: !targetCompletedState,
          isUndo: true,
          ...undoHabitUpdates
        }));
      }
    );
  }, [task, boardType, habitStreakMode, checkboxScale, dispatch, showToast, t]);

  const handleSwipeThresholdReach = useCallback(() => {
    const useNative = Platform.OS !== 'web';
    checkboxScale.setValue(1);
    Animated.sequence([
      Animated.spring(checkboxScale, { toValue: 1.32, friction: 4, tension: 240, useNativeDriver: useNative }),
      Animated.spring(checkboxScale, { toValue: 1.05, friction: 5, tension: 180, useNativeDriver: useNative }),
    ]).start();
    if (!task?.completed) {
      HapticHelper.success();
    } else {
      HapticHelper.light();
    }
  }, [checkboxScale, task?.completed]);

  const handleSwipeComplete = useCallback(() => {
    handleToggleComplete({ skipFeedback: true });
  }, [handleToggleComplete]);

  const handleSwipeDelete = useCallback(() => {
    if (!task) return;
    if (activeOpenSwipeable === swipeableRef.current) {
      activeOpenSwipeable = null;
    }
    if (isRepeatingTask) {
      closeSwipeable();
      setConfirmConfig({
        isVisible: true,
        title: t('Delete Recurring Task'),
        message: t('Do you want to delete only this task or all recurring tasks?'),
        confirmText: t('This task only'),
        isDestructive: true,
        secondaryIsDestructive: true,
        onConfirm: () => {
          setConfirmConfig(prev => ({ ...prev, isVisible: false }));
          const commitSingleDelete = () => {
            dispatch(deleteTask({ taskId: task.id }));
            showToast(
              t('Task Deleted'),
              t('Undo'),
              () => {
                dispatch(addTask({ task, isUndo: true }));
              }
            );
          };
          if (shouldCollapseOnComplete && swipeableRef.current && typeof swipeableRef.current.collapse === 'function') {
            swipeableRef.current.collapse(commitSingleDelete);
          } else {
            commitSingleDelete();
          }
        },
        secondaryConfirmText: t('All recurring tasks'),
        onSecondaryConfirm: () => {
          setConfirmConfig(prev => ({ ...prev, isVisible: false }));
          const commitSeriesDelete = () => {
            dispatch(deleteTask({ taskId: task.id }));
            if (task.recurringSeriesId) {
              dispatch(deleteRecurringSeries({ seriesId: task.recurringSeriesId }));
            }
            showToast(t('Recurring tasks deleted'));
          };
          if (shouldCollapseOnComplete && swipeableRef.current && typeof swipeableRef.current.collapse === 'function') {
            swipeableRef.current.collapse(commitSeriesDelete);
          } else {
            commitSeriesDelete();
          }
        }
      });
    } else {
      const commitDelete = () => {
        dispatch(deleteTask({ taskId: task.id }));
        showToast(
          t('Task Deleted'),
          t('Undo'),
          () => {
            dispatch(addTask({ task, isUndo: true }));
          }
        );
      };
      if (shouldCollapseOnComplete && swipeableRef.current && typeof swipeableRef.current.collapse === 'function') {
        swipeableRef.current.collapse(commitDelete);
      } else {
        closeSwipeable();
        commitDelete();
      }
    }
  }, [shouldCollapseOnComplete, closeSwipeable, dispatch, task, isRepeatingTask, showToast, t]);

  const handleSwipeSnooze = useCallback(() => {
    closeSwipeable();
    if (onPressSnooze && task) onPressSnooze(task);
  }, [closeSwipeable, onPressSnooze, task]);

  const handleSwipeMore = useCallback(() => {
    closeSwipeable();
    if (onPressMore && task) onPressMore(task);
  }, [closeSwipeable, onPressMore, task]);

  const screenWidth = Dimensions.get('window').width;
  // Trigger completion reliably at horizontal median (~35%-40% of screen width, max 160px)
  const middleCompleteThreshold = Math.min(160, Math.round(screenWidth * 0.38));
  const rightActionsWidth = onPressMore ? 144 : 106;

  const renderLeftDrawer = useCallback((animStyle) => {
    const isUncompleting = Boolean(task?.completed);
    const accentColor = isUncompleting ? (colors.primary || '#6750A4') : '#10B981';
    const bgTint = isUncompleting
      ? (isDark ? 'rgba(103, 80, 164, 0.22)' : 'rgba(103, 80, 164, 0.12)')
      : (isDark ? 'rgba(16, 185, 129, 0.22)' : 'rgba(16, 185, 129, 0.14)');

    return (
      <View
        style={[
          styles.leftAction,
          {
            backgroundColor: bgTint,
            borderBottomColor: colors.borderColor,
          },
          hideUnderline && { borderBottomWidth: 0 },
        ]}
      >
        <Animated.View style={[{ flexDirection: 'row', alignItems: 'center' }, animStyle]}>
          <View
            style={{
              width: 30,
              height: 30,
              borderRadius: 15,
              backgroundColor: accentColor,
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: accentColor,
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.35,
              shadowRadius: 4,
              elevation: 3,
            }}
          >
            <SwipeIconComplete color="#FFFFFF" />
          </View>
          <Text style={[styles.actionText, { color: accentColor, marginLeft: 10, fontWeight: '700' }]}>
            {isUncompleting ? (t('Mark Uncomplete') || 'Uncomplete') : (t('Complete') || 'Complete')}
          </Text>
        </Animated.View>
      </View>
    );
  }, [task?.completed, isDark, colors.borderColor, colors.primary, t, hideUnderline]);

  const renderRightDrawer = useCallback((animStyle) => {
    const btnWidth = onPressMore ? 48 : 53;
    return (
      <View style={styles.rightActionOverlay}>
        <View
          style={[
            styles.rightActionContainer,
            {
              width: rightActionsWidth,
              backgroundColor: colors.surfaceContainer,
              borderBottomColor: colors.borderColor,
            },
            hideUnderline && { borderBottomWidth: 0 },
          ]}
        >
          <TouchableOpacity
            style={[styles.rightActionBtn, { width: btnWidth, backgroundColor: colors.surfaceContainer }]}
            onPress={handleSwipeSnooze}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel={t('Snooze task') || 'Snooze task'}
            accessibilityHint={t('Opens menu to postpone or reschedule task') || 'Opens menu to postpone or reschedule task'}
          >
            <Animated.View style={animStyle}>
              <SwipeIconSnooze color={colors.textPrimary} />
            </Animated.View>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.rightActionBtn, { width: btnWidth, backgroundColor: colors.surfaceContainerHigh }]}
            onPress={handleSwipeDelete}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel={t('Delete task') || 'Delete task'}
            accessibilityHint={t('Permanently deletes this task') || 'Permanently deletes this task'}
          >
            <Animated.View style={animStyle}>
              <SwipeIconDelete color="#f44336" />
            </Animated.View>
          </TouchableOpacity>
          {onPressMore ? (
            <TouchableOpacity
              style={[styles.rightActionKebabBtn, { width: 48, backgroundColor: colors.surfaceContainer }]}
              onPress={handleSwipeMore}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel={t('Task options') || 'Task options'}
              accessibilityHint={t('Opens actions menu') || 'Opens actions menu'}
            >
              <Animated.View style={animStyle}>
                <IconDotsVertical color={colors.textSecondary} size={18} />
              </Animated.View>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  }, [rightActionsWidth, colors.surfaceContainer, colors.surfaceContainerHigh, colors.borderColor, colors.textPrimary, colors.textSecondary, handleSwipeSnooze, handleSwipeDelete, handleSwipeMore, onPressMore, hideUnderline, t]);

  const isCompletedSection = sectionId === 'completed' || !!task?.completed;

  const handleTextPress = useCallback(() => {
    if (isSelectionMode) {
      if (onToggleSelect && task) onToggleSelect(task.id, sectionId);
      return;
    }
    if (disableInlineEdit) {
      if (onPress) onPress(task);
      return;
    }
    cancelAllInlineEditing();
    setEditName(taskTitleText);
    setCursorSelection({ start: taskTitleText.length, end: taskTitleText.length });
    setIsEditing(true);
  }, [isSelectionMode, onToggleSelect, sectionId, disableInlineEdit, onPress, taskTitleText, task]);

  const submitEdit = useCallback(() => {
    setIsEditing(false);
    Keyboard.dismiss();
    if (editName.trim() !== '' && editName !== task?.taskname) {
      dispatch(updateTask({ taskId: task.id, name: editName }));
    }
  }, [editName, task, dispatch]);

  useEffect(() => {
    const handleCancel = () => {
      if (isEditing) {
        submitEdit();
      }
    };
    inlineEditingListeners.add(handleCancel);
    return () => {
      inlineEditingListeners.delete(handleCancel);
    };
  }, [isEditing, submitEdit]);

  const getEffectiveHabitCategory = useCallback(() => {
    if (!task) return 'Anytime';
    if (task.itemCategory && ['Morning', 'Afternoon', 'Evening', 'Anytime'].includes(task.itemCategory)) {
      if (task.itemCategory !== 'Anytime') return task.itemCategory;
    }
    if (task.time && typeof task.time === 'string' && task.time.includes(':')) {
      const [h] = task.time.split(':');
      const hour = parseInt(h, 10);
      if (!isNaN(hour)) {
        if (hour >= 4 && hour < 12) return 'Morning';
        if (hour >= 12 && hour < 17) return 'Afternoon';
        if (hour >= 17 && hour <= 23) return 'Evening';
      }
    }
    return task.itemCategory || 'Anytime';
  }, [task?.itemCategory, task?.time]);

  const handleCycleHabitCategory = useCallback((e) => {
    if (!task) return;
    if (e && e.stopPropagation) e.stopPropagation();
    const cycle = ['Morning', 'Afternoon', 'Evening', 'Anytime'];
    const current = getEffectiveHabitCategory();
    const nextIdx = (cycle.indexOf(current) + 1) % cycle.length;
    const nextCategory = cycle[nextIdx];
    dispatch(updateTask({
      taskId: task.id || task._id,
      itemCategory: nextCategory
    }));
  }, [getEffectiveHabitCategory, task?.id, task?._id, dispatch]);

  const handleCyclePackingCategory = useCallback((e) => {
    if (!task) return;
    if (e && e.stopPropagation) e.stopPropagation();
    const cycle = ['Carry-On', 'Checked Bag', 'Backpack', 'Essentials'];
    const current = task.itemCategory || 'Carry-On';
    const nextIdx = (cycle.indexOf(current) + 1) % cycle.length;
    const nextCategory = cycle[nextIdx];
    dispatch(updateTask({
      taskId: task.id || task._id,
      itemCategory: nextCategory
    }));
  }, [task, dispatch]);

  const handleCycleMediaCategory = useCallback((e) => {
    if (!task) return;
    if (e && e.stopPropagation) e.stopPropagation();
    const cycle = ['Books', 'Movies/TV', 'Courses'];
    const current = task.itemCategory || 'Books';
    const nextIdx = (cycle.indexOf(current) + 1) % cycle.length;
    const nextCategory = cycle[nextIdx];
    dispatch(updateTask({
      taskId: task.id || task._id,
      itemCategory: nextCategory
    }));
  }, [task, dispatch]);

  const getPriorityColor = (priority) => {
    switch (priority?.toLowerCase()) {
      case 'high': return '#B3261E';
      case 'medium': return '#d89415';
      case 'low': return '#3F7D3F';
      default: return null;
    }
  };

  const rawDueDate = task.completionDate || task.dateString || task.dueDate || task.date;
  const dueDateInfo = getCachedDueDateInfo(rawDueDate);
  const isDueDateValid = dueDateInfo.isValid;
  const priorityColor = getPriorityColor(task.priority);
  const hasNotes = Boolean((task.description?.text && task.description.text.trim() !== '') || (task.description?.img && task.description.img.trim() !== '') || (task.description?.attachments && task.description.attachments.length > 0));
  const subtasks = task.subtasks || [];
  const totalSubtasksCount = subtasks.length;
  const completedSubtasksCount = totalSubtasksCount > 0 ? subtasks.filter(s => s.completed).length : 0;
  const hasSubtasks = totalSubtasksCount > 0;

  const taskBoardId = task.boardId || 'main';
  const taskBoard = !hideBoardBadge ? (boardsByIdMap?.get(String(taskBoardId)) || boards?.find?.(b => b.id === taskBoardId)) : null;
  const boardName = !hideBoardBadge ? (taskBoard ? (taskBoard.name === 'Main' ? t('Main') : taskBoard.name) : (taskBoardId === 'main' ? t('Main') : 'Board')) : '';
  const boardColor = !hideBoardBadge ? (boardColorsMap?.get(String(taskBoardId)) || getBoardColor(taskBoardId, boards)) : null;

  const handleLongPress = useCallback(() => {
    closeOpenSwipeableRow();
    if (onLongPress) {
      onLongPress(task);
      return;
    }
    if (onToggleSelect) onToggleSelect(task.id, sectionId);
  }, [onLongPress, task, onToggleSelect, sectionId]);

  const taskRowContent = (
    <TouchableOpacity
      testID={testIDPrefix ? `${testIDPrefix}task_row_${task.taskname || task.name}` : `task_row_${task.taskname || task.name}`}
      accessible={true}
      accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
      accessibilityLabel={A11yHelper.formatTaskAccessibilityLabel(task, { t })}
      accessibilityHint={t('Double tap to view or edit task details') || 'Double tap to view or edit task details'}
      accessibilityState={{ checked: task.completed }}
      style={[
        styles.container,
        {
          borderBottomColor: colors.borderColor,
          backgroundColor: isHighlighted
            ? `${colors.primary || '#8E24AA'}26`
            : (backgroundColor || colors.bgMain || (isDark ? '#141419' : '#FAF9F6'))
        },
        hideUnderline && { borderBottomWidth: 0 },
        isHighlighted && {
          borderWidth: 1.5,
          borderColor: colors.primary || '#8E24AA',
          borderRadius: 8,
          marginVertical: 2,
        }
      ]}
      onLongPress={handleLongPress}
      onPress={() => {
        closeOpenSwipeableRow();
        if (isSelectionMode) {
          if (onToggleSelect) onToggleSelect(task.id, sectionId);
          return;
        }
        if (isEditing) {
          submitEdit();
        }
        if (onPress) onPress(task);
      }}
      activeOpacity={0.7}
    >
      {priorityColor ? (
        <View style={[styles.priorityIndicator, { backgroundColor: priorityColor }]} accessible={false} importantForAccessibility="no" />
      ) : null}

      {/* Region 2: Checkbox */}
      <TouchableOpacity
        testID="task_checkbox"
        accessible={true}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isSelectionMode ? isSelected : task.completed }}
        accessibilityLabel={
          isSelectionMode 
            ? (isSelected ? (t('Deselect task') || 'Deselect task') : (t('Select task') || 'Select task'))
            : (task.completed ? (t('Mark task as incomplete') || 'Mark task as incomplete') : (t('Mark task as complete') || 'Mark task as complete'))
        }
        accessibilityHint={t('Toggles completion status for {{name}}', { name: task.taskname || task.name }) || `Toggles completion status for ${task.taskname || task.name}`}
        style={styles.checkbox}
        onPress={() => {
          closeOpenSwipeableRow();
          if (isSelectionMode) {
            if (onToggleSelect) onToggleSelect(task.id, sectionId);
          } else if (shouldCollapseOnComplete && swipeableRef.current && typeof swipeableRef.current.collapse === 'function') {
            handleSwipeThresholdReach();
            swipeableRef.current.collapse(() => handleToggleComplete({ skipFeedback: true }));
          } else {
            handleToggleComplete();
          }
        }}
        hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
      >
        <Animated.View style={checkboxAnimStyle}>
          {isSelectionMode ? (
            isSelected ? <IconCheckSquare color={colors.primary} /> : <IconSquare color={colors.textSecondary} />
          ) : (
            task.completed ? <IconCheckCircle color={colors.primary} /> : <IconCircle color={colors.textSecondary} />
          )}
        </Animated.View>
      </TouchableOpacity>
      {/* Region 3: Content */}
      <View style={styles.content}>
        <View style={styles.taskNameBox}>
          {isEditing ? (
            <View style={{ position: 'relative', flexShrink: 1, justifyContent: 'center' }}>
              <Text
                numberOfLines={taskNameWrap === 'nowrap' ? 1 : 2}
                style={[
                  styles.title,
                  { color: 'transparent', fontSize: titleFontSize, flexShrink: 1 }
                ]}
                accessible={false}
                importantForAccessibility="no"
              >
                {editName}
              </Text>
              <TextInput
                style={[
                  styles.title,
                  styles.titleInput,
                  { color: colors.textPrimary, fontSize: titleFontSize, position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }
                ]}
                value={editName}
                onChangeText={setEditName}
                onBlur={submitEdit}
                onSubmitEditing={submitEdit}
                autoFocus={true}
                selection={cursorSelection}
                onSelectionChange={(e) => setCursorSelection(e.nativeEvent.selection)}
                multiline={true}
                blurOnSubmit={true}
                returnKeyType="done"
                accessibilityRole="text"
                accessibilityLabel={t('Edit task name') || 'Edit task name'}
                accessibilityHint={t('Type new task name and submit') || 'Type new task name and submit'}
              />
            </View>
          ) : (
            <TouchableOpacity 
              activeOpacity={0.7} 
              onPress={handleTextPress} 
              onLongPress={handleLongPress} 
              style={{ alignSelf: 'flex-start', maxWidth: '100%', justifyContent: 'center' }}
              accessibilityRole="button"
              accessibilityLabel={task.taskname || task.name}
              accessibilityHint={t('Double tap to edit task name') || 'Double tap to edit task name'}
            >
              <Text
                testID="task_name_text"
                numberOfLines={taskNameWrap === 'nowrap' ? 1 : 2}
                ellipsizeMode="tail"
                style={[
                  styles.title,
                  { color: colors.textPrimary, fontSize: titleFontSize },
                  task.completed && { textDecorationLine: 'line-through', opacity: 0.5 }
                ]}
              >
                {task.taskname}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Indicators under task name: Reminder/time, Category badge, Recurring, Notes, Subtasks */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 8, paddingHorizontal: 4, flexWrap: 'wrap', maxWidth: '100%' }}>
          {/* Due Time / Reminder: Shows due time with Alarm icon if reminder set, or Clock icon if no reminder */}
          {task.time && task.time.trim() !== '' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {task.reminder && task.reminder !== 'None' ? (
                <IconAlarm color={colors.textSecondary} />
              ) : (
                <IconClock color={colors.textSecondary} size={13} />
              )}
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                {getCachedDisplayTime(task.time)}
              </Text>
            </View>
          ) : (task.reminder && task.reminder !== 'None') ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <IconAlarm color={colors.textSecondary} />
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                {task.reminder}
              </Text>
            </View>
          ) : null}

          {/* Board badge with colored dot like Image 3 */}
          {!hideBoardBadge && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <View style={[styles.categoryDot, { backgroundColor: boardColor }]} />
              <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                {boardName}
              </Text>
            </View>
          )}

          {/* Interactive controls for specialized list types */}
          {(boardType === 'grocery' || boardType === 'shopping') && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', maxWidth: '100%' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgCard || '#F3F4F6', borderRadius: 10, paddingHorizontal: 3, paddingVertical: 1, borderWidth: 1, borderColor: colors.borderColor || '#E5E7EB', gap: 2, flexShrink: 0 }}>
                <TouchableOpacity accessibilityRole="button"
                  onPress={(e) => {
                    e.stopPropagation();
                    const nextQty = Math.max(1, itemQty - 1);
                    dispatch(updateTask({ taskId: task.id || task._id, itemQuantity: nextQty }));
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{ width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}
                >
                  <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.textPrimary, lineHeight: 14 }}>-</Text>
                </TouchableOpacity>
                <Text style={{ fontSize: 11, fontWeight: 'bold', color: colors.textPrimary, minWidth: 16, textAlign: 'center' }}>
                  {itemQty}
                </Text>
                <TouchableOpacity accessibilityRole="button"
                  onPress={(e) => {
                    e.stopPropagation();
                    const nextQty = itemQty + 1;
                    dispatch(updateTask({ taskId: task.id || task._id, itemQuantity: nextQty }));
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{ width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}
                >
                  <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.textPrimary, lineHeight: 14 }}>+</Text>
                </TouchableOpacity>
              </View>

              {unitPrice > 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#10B9811A', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, gap: 4, maxWidth: '100%', flexWrap: 'wrap' }}>
                  <Text style={{ fontSize: 11, fontWeight: '600', color: '#10B981' }}>
                    {itemQty > 1 ? `${unitPriceFormatted} ${t('ea') || 'ea'} · ${itemTotalFormatted}` : unitPriceFormatted}
                  </Text>
                  {hasDifferentCurrency && convertedTotalFormatted ? (
                    <Text style={{ fontSize: 10, color: colors.textSecondary, fontWeight: '500' }}>
                      (≈ {convertedTotalFormatted})
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          )}

          {boardType === 'expenses' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', maxWidth: '100%' }}>
              {unitPrice > 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: task.completed ? '#10B9811A' : '#EF44441A', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, gap: 4, maxWidth: '100%', flexWrap: 'wrap' }}>
                  <Text style={{ fontSize: 11, fontWeight: 'bold', color: task.completed ? '#10B981' : '#EF4444' }}>
                    {unitPriceFormatted}
                  </Text>
                  {hasDifferentCurrency && convertedTotalFormatted ? (
                    <Text style={{ fontSize: 10, color: colors.textSecondary, fontWeight: '500' }}>
                      (≈ {convertedTotalFormatted})
                    </Text>
                  ) : null}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: task.completed ? '#10B9811A' : '#F59E0B1A', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, flexShrink: 0 }}>
                <Text style={{ fontSize: 10, fontWeight: '600', color: task.completed ? '#10B981' : '#D97706' }}>
                  {task.completed ? (t('Paid Bills') || 'Paid') : (t('Bills Due') || 'Due')}
                </Text>
              </View>
            </View>
          )}

          {boardType === 'packing' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', maxWidth: '100%' }}>
              <TouchableOpacity accessibilityRole="button"
                onPress={handleCyclePackingCategory}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#3B82F61A', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, maxWidth: '100%' }}
              >
                <IconLuggageMini color="#3B82F6" size={12} />
                <Text style={{ fontSize: 11, fontWeight: '600', color: '#3B82F6' }} numberOfLines={1} ellipsizeMode="tail">
                  {t(task.itemCategory || 'Carry-On') || (task.itemCategory || 'Carry-On')}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {boardType === 'habits' && habitStats && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', maxWidth: '100%' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F59E0B1A', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, gap: 4 }}>
                <IconFlameMini color="#D97706" size={12} />
                <Text style={{ fontSize: 11, fontWeight: 'bold', color: '#D97706' }}>
                  {habitStats.currentStreak} {t('days') || 'd'}
                </Text>
              </View>

              {habitStats.status === 'missed_yesterday' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#EF44441A', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 }}>
                  <Text style={{ fontSize: 10, fontWeight: '700', color: '#EF4444' }}>
                    {t('Missed yesterday') || 'Missed yesterday'}
                  </Text>
                </View>
              ) : habitStats.status === 'missed_days' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#EF44441A', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 }}>
                  <Text style={{ fontSize: 10, fontWeight: '700', color: '#EF4444' }}>
                    {t('Missed {{count}}d ago', { count: habitStats.missedScheduledDays }) || `Missed ${habitStats.missedScheduledDays}d ago`}
                  </Text>
                </View>
              ) : habitStats.status === 'rest_day' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgCard || '#F3F4F6', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 }}>
                  <Text style={{ fontSize: 10, fontWeight: '600', color: colors.textSecondary }}>
                    {t('Rest day') || 'Rest day'}
                  </Text>
                </View>
              ) : null}

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }} accessible={false}>
                {habitStats.last7Days.map((dot) => {
                  const dotStyle =
                    dot.state === 'done'
                      ? { backgroundColor: '#10B981', borderColor: '#10B981', borderWidth: 1 }
                      : dot.state === 'pending_today'
                      ? { backgroundColor: 'transparent', borderColor: '#F59E0B', borderWidth: 1.5 }
                      : dot.state === 'missed'
                      ? { backgroundColor: '#EF444460', borderColor: '#EF444480', borderWidth: 0.5 }
                      : { backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)', borderColor: 'transparent', borderWidth: 0 };
                  return (
                    <View
                      key={dot.dateStr}
                      style={{
                        width: dot.isToday ? 7 : 6,
                        height: dot.isToday ? 7 : 6,
                        borderRadius: 4,
                        ...dotStyle,
                      }}
                    />
                  );
                })}
              </View>

              <TouchableOpacity accessibilityRole="button"
                onPress={handleCycleHabitCategory}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgCard || '#F3F4F6', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, borderWidth: 1, borderColor: colors.borderColor || '#E5E7EB' }}
              >
                <Text style={{ fontSize: 10, fontWeight: '600', color: colors.textSecondary }}>
                  {t(getEffectiveHabitCategory()) || getEffectiveHabitCategory()}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {boardType === 'media' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity accessibilityRole="button"
                    key={star}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    onPress={(e) => {
                      e.stopPropagation();
                      dispatch(updateTask({ taskId: task.id || task._id, itemRating: star === task.itemRating ? 0 : star }));
                    }}
                  >
                    <Text style={{ fontSize: 13, color: star <= (task.itemRating || 0) ? '#F59E0B' : (colors.borderColor || '#D1D5DB') }}>
                      ★
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {task.itemCategory ? (
                <TouchableOpacity accessibilityRole="button"
                  onPress={handleCycleMediaCategory}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#8B5CF61A', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6 }}
                >
                  <Text style={{ fontSize: 10, fontWeight: '600', color: '#8B5CF6' }}>
                    {t(task.itemCategory) || task.itemCategory}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {task.itemProgress ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgCard || '#F3F4F6', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6, borderWidth: 1, borderColor: colors.borderColor || '#E5E7EB' }}>
                  <Text style={{ fontSize: 10, color: colors.textSecondary }}>
                    {task.itemProgress}
                  </Text>
                </View>
              ) : null}
            </View>
          )}

          {isRepeatingTask ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <IconRepeat color={colors.primary} />
            </View>
          ) : null}

          {hasNotes ? <IconNote color={colors.primary} /> : null}

          {hasSubtasks ? (
            <View style={[styles.subtaskBadge, { backgroundColor: colors.bgCard, marginBottom: 0 }]}>
              <Text style={{ fontSize: 9, color: colors.textSecondary, fontWeight: 'bold' }}>{completedSubtasksCount}/{totalSubtasksCount}</Text>
            </View>
          ) : null}

          {isDueDateValid && dueDateInfo.isDifferentYear ? (
            <Text style={{ fontSize: 10, color: colors.primary, fontWeight: 'bold' }}>
              {dueDateInfo.yearStr}
            </Text>
          ) : null}
        </View>
      </View>

      {/* Region 4: Metadata (Date) - Aligned with section header kebab menu */}
      {(!hideDate && isDueDateValid) ? (
        <TouchableOpacity
          style={styles.metadata}
          onPress={(e) => {
            e?.stopPropagation?.();
            closeOpenSwipeableRow();
            if (isSelectionMode) {
              if (onToggleSelect) onToggleSelect(task.id, sectionId);
              return;
            }
            if (isEditing) {
              submitEdit();
            }
            if (onPress) onPress(task);
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel={`${t('Due') || 'Due'}: ${dueDateInfo.shortDateStr}`}
        >
          <Text style={[styles.date, { color: colors.textPrimary }]} numberOfLines={1}>
            {dueDateInfo.shortDateStr}
          </Text>
        </TouchableOpacity>
      ) : null}

    </TouchableOpacity>
  );

  if (Platform.OS === 'web') {
    return (
      <>
        {taskRowContent}
        {confirmConfig.isVisible && (
          <ConfirmModal
            isVisible={confirmConfig.isVisible}
            title={confirmConfig.title}
            message={confirmConfig.message}
            confirmText={confirmConfig.confirmText}
            cancelText={confirmConfig.cancelText}
            isDestructive={confirmConfig.isDestructive}
            secondaryIsDestructive={confirmConfig.secondaryIsDestructive}
            secondaryConfirmText={confirmConfig.secondaryConfirmText}
            onSecondaryConfirm={confirmConfig.onSecondaryConfirm}
            onConfirm={confirmConfig.onConfirm}
            onCancel={() => setConfirmConfig(prev => ({ ...prev, isVisible: false }))}
          />
        )}
      </>
    );
  }

  return (
    <>
      <ReanimatedSwipeRow
        ref={swipeableRef}
        taskId={taskIdKey}
        collapseOnComplete={shouldCollapseOnComplete}
        itemKey={`${taskIdKey}_${sectionId || 'sec'}_${task.completed ? '1' : '0'}`}
        enabled={!isSelectionMode && !isEditing}
        leftThreshold={middleCompleteThreshold}
        rightActionsWidth={rightActionsWidth}
        rightThreshold={40}
        renderLeftDrawer={renderLeftDrawer}
        renderRightDrawer={renderRightDrawer}
        onSwipeLeftThresholdReach={handleSwipeThresholdReach}
        onSwipeLeftOpen={handleSwipeComplete}
        onWillOpen={() => {
          if (activeOpenSwipeable && activeOpenSwipeable !== swipeableRef.current) {
            try {
              activeOpenSwipeable.close();
            } catch (e) {}
          }
          activeOpenSwipeable = swipeableRef.current;
          setTaskSwipeOpen(true);
        }}
        onClose={() => {
          if (activeOpenSwipeable === swipeableRef.current) {
            activeOpenSwipeable = null;
            setTaskSwipeOpen(false);
          }
        }}
      >
        {taskRowContent}
      </ReanimatedSwipeRow>
      {confirmConfig.isVisible && (
        <ConfirmModal
          isVisible={confirmConfig.isVisible}
          title={confirmConfig.title}
          message={confirmConfig.message}
          confirmText={confirmConfig.confirmText}
          cancelText={confirmConfig.cancelText}
          isDestructive={confirmConfig.isDestructive}
          secondaryIsDestructive={confirmConfig.secondaryIsDestructive}
          secondaryConfirmText={confirmConfig.secondaryConfirmText}
          onSecondaryConfirm={confirmConfig.onSecondaryConfirm}
          onConfirm={confirmConfig.onConfirm}
          onCancel={() => setConfirmConfig(prev => ({ ...prev, isVisible: false }))}
        />
      )}
    </>
  );
}, areTaskRowPropsEqual);

const TaskRow = React.memo(function TaskRow(props) {
  if (!props.task) return null;
  return <TaskRowInner {...props} />;
}, areTaskRowPropsEqual);

export default TaskRow;

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    width: '95%',
    alignSelf: 'center',
    paddingVertical: 8,
    paddingRight: 15,
    paddingLeft: 20,
    position: 'relative',
    overflow: 'hidden',
  },
  priorityIndicator: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  checkbox: {
    width: 24,
    height: 24,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginRight: 10,
  },
  content: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    marginRight: 10,
    overflow: 'hidden',
  },
  taskNameBox: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  title: {
    fontSize: 15,
    includeFontPadding: false,
  },
  titleInput: {
    padding: 0,
    paddingTop: 0,
    paddingBottom: 0,
    margin: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    outlineStyle: 'none',
    outlineWidth: 0,
    minHeight: 22,
    includeFontPadding: false,
    textAlignVertical: 'top',
  },
  metadata: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    minWidth: 46,
    flexShrink: 0,
    marginLeft: 6,
  },
  metadataStack: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  date: {
    fontSize: 13,
  },
  time: {
    fontSize: 11,
    marginLeft: 3,
  },
  subtaskBadge: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
    marginBottom: 4,
  },
  leftAction: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginHorizontal: '2.5%',
    marginVertical: 2,
    paddingLeft: 20,
    borderRadius: 12,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  leftActionIconWrapper: {
    width: 24,
    height: 24,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  actionText: {
    fontWeight: '600',
    fontSize: 16,
  },
  rightActionOverlay: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'stretch',
  },
  rightActionContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: '2.5%',
    paddingRight: 0,
    borderBottomWidth: 1,
    overflow: 'hidden',
  },
  rightActionBtn: {
    width: 48,
    justifyContent: 'center',
    alignItems: 'center',
    height: '100%',
  },
  rightActionKebabBtn: {
    width: 48,
    justifyContent: 'center',
    alignItems: 'center',
    height: '100%',
    marginLeft: 0,
  },
  kebabBtnWrapper: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  kebabBtn: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 4,
  },
  categoryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
  }
});
