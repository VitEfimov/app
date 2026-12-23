import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Platform, Share, Image, KeyboardAvoidingView, Keyboard, Alert, Switch, AppState, Linking, useWindowDimensions, BackHandler, Animated, Easing, PanResponder } from 'react-native';
import Modal from 'react-native-modal';
import CustomTimePicker from './CustomTimePicker';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';
import * as IntentLauncher from 'expo-intent-launcher';
import { useDispatch, useSelector } from 'react-redux';

let RNShare;
if (Platform.OS !== 'web') {
  RNShare = require('react-native-share').default;
}
import { updateTask, deleteTask, updateRecurringSeries, deleteRecurringSeries } from '../features/taskSlice';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { useTheme, hexToRgba } from '../styles/ThemeContext';
import { getFirstDayOfWeek, getTaskDateStr } from '../utils/filters';
import dayjs from 'dayjs';
import * as Localization from 'expo-localization';
import Svg, { Path, Circle, Rect, Polyline, Line } from 'react-native-svg';
import { Calendar } from 'react-native-calendars';
import { scheduleTaskReminder, cancelNotification } from '../utils/notifications';
import { useTaskRepeat } from '../custom-hooks/useTaskRepeat';
import { takePhotoAsync, shareTaskAsync, openDocumentAsync as nativeOpenDocumentAsync } from '../../modules/expo-task-alarm';
import CustomDropdown from './CustomDropdown';
import CustomRepeatModal from './CustomRepeatModal';
import CustomReminderModal from './CustomReminderModal';
import YearPickerModal, { parseCalendarHeaderDate } from './YearPickerModal';
import ConfirmModal from './ConfirmModal';
import PremiumModal from './PremiumModal';
import { toggleTaskOptionsCollapsed, setTaskOptionsCollapsed } from '../features/userSlice';
import { resolveEffectiveDefaultReminder } from '../features/themeSlice';
import { useTranslation } from 'react-i18next';
import { getBoardColor } from '../utils/boardColors';
import { SecurityLockHelper } from '../utils/securityLockHelper';
import { A11yHelper } from '../utils/a11yHelper';
import { HapticHelper } from '../utils/hapticHelper';
import { setTaskFocusActive } from '../utils/tabSwipeCoordinator';
import { formatSingleItemForShare } from '../utils/shareFormatter';
import { extractTaskAmountFromTitle, getCurrencyMeta, isPriceBoardType, parseLocalizedNumber, resolveCurrencyCode, extractTaskAmountAndCurrency, convertCurrency, formatCurrency, CURRENCIES, SYMBOL_TO_CURRENCY_CODE } from '../utils/currencyHelper';
import { computeHabitStats, isHabitTask, normalizeHabitSchedule } from '../utils/habitHelper';
import { Audio } from 'expo-av';
import {
  DEFAULT_WAVEFORM_BARS,
  downsampleWaveform,
  formatVoiceDuration,
  mergeTranscriptIntoNotes,
  createVoiceRecorderSession,
  createStandaloneDictationSession,
} from '../utils/voiceRecorderHelper';

const MemoizedNotesInput = React.memo(React.forwardRef(({ initialValue, placeholder, placeholderTextColor, style, onTextChange, disableSpellCheck = false }, ref) => {
  const [text, setText] = useState(initialValue || '');

  useEffect(() => {
    setText(initialValue || '');
  }, [initialValue]);

  React.useImperativeHandle(ref, () => ({
    getText: () => text,
    setText: (nextVal) => {
      const normalized = typeof nextVal === 'string' ? nextVal : '';
      setText(normalized);
      if (onTextChange) onTextChange(normalized);
    },
    appendText: (chunk) => {
      if (!chunk || !String(chunk).trim()) return;
      setText((prev) => {
        const merged = mergeTranscriptIntoNotes(prev, chunk);
        if (onTextChange) onTextChange(merged);
        return merged;
      });
    },
  }));

  const handleChangeText = (val) => {
    setText(val);
    if (onTextChange) onTextChange(val);
  };

  return (
    <TextInput
      accessible={true}
      accessibilityRole="text"
      accessibilityLabel="Task Notes"
      style={[{ outlineStyle: 'none', outlineWidth: 0, borderWidth: 0, backgroundColor: 'transparent' }, style]}
      value={text}
      onChangeText={handleChangeText}
      placeholder={placeholder}
      placeholderTextColor={placeholderTextColor}
      multiline={true}
      scrollEnabled={false}
      textAlignVertical="top"
      autoCorrect={true}
      spellCheck={!disableSpellCheck}
    />
  );
}));

export const normalizeSubtasks = (rawSubtasks) => {
  if (!rawSubtasks || !Array.isArray(rawSubtasks)) return [];
  return rawSubtasks.map((st, idx) => {
    if (typeof st === 'string') {
      return { id: `st_${idx}`, text: st, completed: false };
    }
    if (st && typeof st === 'object') {
      return {
        id: st.id || `st_${idx}`,
        text: st.text || st.name || st.title || '',
        completed: Boolean(st.completed || st.done || st.isCompleted),
      };
    }
    return { id: `st_${idx}`, text: String(st || ''), completed: false };
  });
};

const IconClose = ({ color, size = 24 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M18 6L6 18M6 6l12 12" />
  </Svg>
);

const IconShare = ({ color }) => (
  <Svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8" />
    <Path d="M16 6l-4-4-4 4" />
    <Path d="M12 2v13" />
  </Svg>
);

const IconCalendar = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M19 4H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V6a2 2 0 00-2-2zM16 2v4M8 2v4M3 10h18" />
  </Svg>
);

const IconCircle = ({ color, size = 24 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="10" />
  </Svg>
);

const IconCheckCircle = ({ color, size = 24 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="10" />
    <Path d="M8 12l3 3 5-6" />
  </Svg>
);

const IconClock = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="10" />
    <Path d="M12 6v6l4 2" />
  </Svg>
);

const IconList = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
  </Svg>
);

const IconListNumbered = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M4 14h2M4 18h2" />
  </Svg>
);

const IconSquare = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
  </Svg>
);

const IconFile = ({ color }) => (
  <Svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M13 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V9z" />
    <Polyline points="13 2 13 9 20 9" />
  </Svg>
);

const IconAttachment = ({ color }) => (
  <Svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
  </Svg>
);

const IconCamera = ({ color }) => (
  <Svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
    <Circle cx="12" cy="13" r="4" />
  </Svg>
);

const IconImage = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
    <Circle cx="8.5" cy="8.5" r="1.5" />
    <Polyline points="21 15 16 10 5 21" />
  </Svg>
);

const IconCheckSquare = ({ color }) => (
  <Svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M9 11l3 3L22 4" />
    <Path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
  </Svg>
);

const IconTune = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
  </Svg>
);

const IconFlag = ({ color }) => (
  <Svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7" />
  </Svg>
);

const IconCheck = ({ color }) => (
  <Svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <Polyline points="20 6 9 17 4 12" />
  </Svg>
);

const IconTrash = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2M10 11v6M14 11v6" />
  </Svg>
);

const IconPlus = ({ color }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 5v14M5 12h14" />
  </Svg>
);

const IconChevronDown = ({ color, isCollapsed }) => (
  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ transform: [{ rotate: isCollapsed ? '0deg' : '180deg' }] }}>
    <Path d="M6 9l6 6 6-6" />
  </Svg>
);

const IconMic = ({ color, size = 18 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
    <Path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <Path d="M12 19v4M8 23h8" />
  </Svg>
);

const IconPlay = ({ color, size = 16 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color} stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M5 3l14 9-14 9V3z" />
  </Svg>
);

const IconPause = ({ color, size = 16 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color} stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="6" y="4" width="4" height="16" rx="1" />
    <Rect x="14" y="4" width="4" height="16" rx="1" />
  </Svg>
);

const IconLuggageMini = ({ color = '#3B82F6', size = 14 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="6" y="7" width="12" height="14" rx="2" />
    <Path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" />
  </Svg>
);

const IconMediaMini = ({ color = '#8B5CF6', size = 14 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <Path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
  </Svg>
);

const IconFlameMini = ({ color = '#D97706', size = 14 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
  </Svg>
);

const FALLBACK_EMPTY_TASK = {
  id: '__empty__',
  taskname: '',
  name: '',
  completed: false,
  subtasks: [],
  priority: 'none',
  boardId: 'main',
};

const TaskDetailsModal = React.memo(function TaskDetailsModal({ task: rawTask, isVisible, onClose }) {
  const lastValidTaskRef = useRef(null);
  if (rawTask) {
    lastValidTaskRef.current = rawTask;
  }
  const hasTask = Boolean(rawTask || lastValidTaskRef.current);
  const task = rawTask || lastValidTaskRef.current || FALLBACK_EMPTY_TASK;

  const { colors, isDark } = useTheme();
  useEffect(() => {
    setTaskFocusActive('task_details_modal', Boolean(isVisible));
    return () => setTaskFocusActive('task_details_modal', false);
  }, [isVisible]);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isCompact = windowHeight < 820;
  const isVeryCompact = windowHeight < 700;
  const isWideScreen = windowWidth >= 768;
  const dispatch = useDispatch();
  const themeState = useSelector(state => state.themeReducer);
  const boards = useSelector(state => state.userReducer.boards || []);
  const isPremium = useSelector(state => state.entitlementReducer?.isPremium);
  const isTaskOptionsCollapsed = useSelector(state => state.userReducer?.isTaskOptionsCollapsed !== undefined ? state.userReducer.isTaskOptionsCollapsed : true);
  const scrollViewRef = useRef(null);
  const notesRef = useRef(null);
  const initialSnapshotRef = useRef(null);
  const { t, i18n } = useTranslation();
  const [scrollOffset, setScrollOffset] = useState(0);
  const scrollOffsetRef = useRef(0);
  const sheetTranslateY = useRef(new Animated.Value(0)).current;
  const handleCloseRef = useRef(null);
  const hasUnsavedChangesRef = useRef(null);

  const finishSwipeDownDrag = (_, gestureState) => {
    if (gestureState.dy > 45 || gestureState.vy > 0.45) {
      try { Keyboard?.dismiss?.(); } catch (_) { }
      const dirty = hasUnsavedChangesRef.current ? hasUnsavedChangesRef.current() : false;
      if (dirty) {
        Animated.spring(sheetTranslateY, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
        if (handleCloseRef.current) handleCloseRef.current();
      } else {
        if (handleCloseRef.current) handleCloseRef.current();
      }
    } else {
      Animated.spring(sheetTranslateY, {
        toValue: 0,
        useNativeDriver: true,
      }).start();
    }
  };

  const dragHandlePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dy) > 3,
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) {
          sheetTranslateY.setValue(gs.dy);
        }
      },
      onPanResponderRelease: finishSwipeDownDrag,
      onPanResponderTerminate: finishSwipeDownDrag,
    })
  ).current;

  const headerSwipePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gs) => gs.dy > 6 && Math.abs(gs.dy) > Math.abs(gs.dx) * 1.15,
      onMoveShouldSetPanResponderCapture: (_, gs) => gs.dy > 6 && Math.abs(gs.dy) > Math.abs(gs.dx) * 1.15,
      onPanResponderMove: (_, gs) => {
        if (gs.dy > 0) {
          sheetTranslateY.setValue(gs.dy);
        }
      },
      onPanResponderRelease: finishSwipeDownDrag,
      onPanResponderTerminate: finishSwipeDownDrag,
    })
  ).current;

  const [taskName, setTaskName] = useState('');
  const estimateTaskNameHeight = useCallback((text, compactMode = isVeryCompact) => {
    const str = String(text || '');
    const lh = compactMode ? 22 : 25;
    if (!str) return lh + 4;
    const approxCharsPerLine = isWideScreen ? 52 : 30;
    const explicitLines = str.split('\n');
    let totalLines = 0;
    for (const line of explicitLines) {
      totalLines += Math.max(1, Math.ceil((line.length || 1) / approxCharsPerLine));
    }
    return Math.max(lh + 4, totalLines * lh + 6);
  }, [isVeryCompact, isWideScreen]);
  // Derive minHeight deterministically from taskName (never ratcheted via onContentSizeChange feedback,
  // which previously caused Android EditText minHeight += 4 loops creating 300-600px empty voids).
  const nameInputHeight = useMemo(
    () => estimateTaskNameHeight(taskName, isVeryCompact),
    [taskName, isVeryCompact, estimateTaskNameHeight]
  );
  const [scrollViewHeight, setScrollViewHeight] = useState(0);
  const [scrollContentHeight, setScrollContentHeight] = useState(0);
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [subtasks, setSubtasks] = useState(rawTask ? normalizeSubtasks(rawTask.subtasks) : []);
  const [priority, setPriority] = useState('none');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [datePickerType, setDatePickerType] = useState('due');
  const [isYearPickerVisible, setYearPickerVisible] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState(null);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [reminder, setReminder] = useState('None');
  const [additionalReminders, setAdditionalReminders] = useState([]);
  const [showAddReminderPicker, setShowAddReminderPicker] = useState(false);
  const [customReminderTarget, setCustomReminderTarget] = useState('primary'); // 'primary' | 'additional'
  const [isCustomReminderModalVisible, setIsCustomReminderModalVisible] = useState(false);
  const [selectedBoardId, setSelectedBoardId] = useState('main');
  const [isAlarm, setIsAlarm] = useState(false);
  const [keepNotificationAllDay, setKeepNotificationAllDay] = useState(false);
  const [repeatConfig, setRepeatConfig] = useState({ preset: 'None' });
  const [isRepeatModalVisible, setIsRepeatModalVisible] = useState(false);
  const [repeatStartDate, setRepeatStartDate] = useState('');
  const [repeatEndDate, setRepeatEndDate] = useState('');
  const [itemPriceInput, setItemPriceInput] = useState('');
  const [itemCategoryState, setItemCategoryState] = useState('');
  const [itemRatingState, setItemRatingState] = useState(0);
  const [itemCurrencyState, setItemCurrencyState] = useState('');
  const [showCurrencyModal, setShowCurrencyModal] = useState(false);
  const [habitSchedule, setHabitSchedule] = useState({ preset: 'daily', daysOfWeek: [0, 1, 2, 3, 4, 5, 6] });
  const [habitCompletedDatesState, setHabitCompletedDatesState] = useState([]);
  const [confirmConfig, setConfirmConfig] = useState({ isVisible: false, title: '', message: '', onConfirm: null, confirmText: 'Confirm', isDestructive: false, secondaryIsDestructive: false, secondaryConfirmText: null, onSecondaryConfirm: null, hideCancel: false, cancelText: '' });
  const { generateRepeatingTasks } = useTaskRepeat();

  const [isPremiumModalVisible, setPremiumModalVisible] = useState(false);
  const [premiumFeatureName, setPremiumFeatureName] = useState('');
  const [selectedFullscreenImage, setSelectedFullscreenImage] = useState(null);
  const [isAttachmentOptionsVisible, setAttachmentOptionsVisible] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const saveBtnScaleAnim = useRef(new Animated.Value(1)).current;

  // Voice Recorder, Live Speech-to-Text Transcription & Audio Player States
  const [voiceRecordState, setVoiceRecordState] = useState('idle'); // 'idle' | 'recording' | 'paused'
  const [voiceRecordDurationMs, setVoiceRecordDurationMs] = useState(0);
  const [voiceWaveformBars, setVoiceWaveformBars] = useState(() => Array.from({ length: DEFAULT_WAVEFORM_BARS }, () => 0.12));
  const [voiceLiveTranscript, setVoiceLiveTranscript] = useState('');
  const [isDictatingOnly, setIsDictatingOnly] = useState(false);
  const [dictationTarget, setDictationTarget] = useState('notes'); // 'notes' | 'name'
  const [activeDictationLangMode, setActiveDictationLangMode] = useState('primary'); // 'primary' | 'secondary'
  const dictationTargetRef = useRef('notes');
  const preRecordNameRef = useRef('');
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const [audioPlaybackPosMs, setAudioPlaybackPosMs] = useState(0);
  const [audioPlaybackDurMs, setAudioPlaybackDurMs] = useState(0);
  const [audioPlaybackRate, setAudioPlaybackRate] = useState(1);

  const voiceSessionRef = useRef(null);
  const dictationSessionRef = useRef(null);
  const preRecordNotesRef = useRef('');
  const activeSoundRef = useRef(null);
  const loadedAudioIdRef = useRef(null);
  const playingAudioIdRef = useRef(null);
  const hasStartedPlaybackRef = useRef(false);
  const recPulseAnim = useRef(new Animated.Value(1)).current;

  const primaryDictationLangCode = String(i18n?.language || 'en').split('-')[0].toLowerCase();
  const secondaryDictationLangCode = String(themeState?.secondaryDictationLanguage || '').split('-')[0].toLowerCase();
  const hasSecondaryDictationLang = Boolean(
    secondaryDictationLangCode && secondaryDictationLangCode !== primaryDictationLangCode
  );
  const effectiveDictationLangCode =
    hasSecondaryDictationLang && activeDictationLangMode === 'secondary'
      ? secondaryDictationLangCode
      : primaryDictationLangCode;

  const hasNonPrimaryScript = (str) => {
    if (!str || typeof str !== 'string') return false;
    const isPrimaryLatin = ['en', 'es', 'fr', 'de', 'it'].includes(primaryDictationLangCode);
    if (isPrimaryLatin) {
      // Cyrillic, CJK, Hiragana/Katakana, Hangul, Devanagari
      return /[\u0400-\u04FF\u0900-\u097F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(str);
    }
    return /[A-Za-z]{2,}/.test(str);
  };
  const disableNotesSpellCheck = hasSecondaryDictationLang || isDictatingOnly || hasNonPrimaryScript(notes);
  const disableNameSpellCheck = hasSecondaryDictationLang || hasNonPrimaryScript(taskName);

  useEffect(() => {
    if (!hasSecondaryDictationLang && activeDictationLangMode !== 'primary') {
      setActiveDictationLangMode('primary');
    }
  }, [hasSecondaryDictationLang, activeDictationLangMode]);

  const setPlayingAudioState = (id) => {
    playingAudioIdRef.current = id;
    setPlayingAudioId(id);
  };

  const stopActiveAudioPlayback = async () => {
    hasStartedPlaybackRef.current = false;
    if (activeSoundRef.current) {
      const soundToStop = activeSoundRef.current;
      activeSoundRef.current = null;
      loadedAudioIdRef.current = null;
      try {
        await soundToStop.stopAsync();
      } catch (_) { }
      try {
        await soundToStop.unloadAsync();
      } catch (_) { }
    } else {
      loadedAudioIdRef.current = null;
    }
    setPlayingAudioState(null);
    setAudioPlaybackPosMs(0);
  };

  useEffect(() => {
    if (voiceRecordState === 'recording' || isDictatingOnly) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(recPulseAnim, { toValue: 0.35, duration: 550, useNativeDriver: true }),
          Animated.timing(recPulseAnim, { toValue: 1, duration: 550, useNativeDriver: true }),
        ])
      );
      loop.start();
      return () => loop.stop();
    } else {
      recPulseAnim.setValue(1);
    }
  }, [voiceRecordState, isDictatingOnly, recPulseAnim]);

  const cleanupVoiceAndAudioSessions = async () => {
    try {
      if (voiceSessionRef.current) {
        await voiceSessionRef.current.cancel();
        voiceSessionRef.current = null;
      }
    } catch (_) { }
    try {
      if (dictationSessionRef.current) {
        await dictationSessionRef.current.stop();
        dictationSessionRef.current = null;
      }
    } catch (_) { }
    try {
      await stopActiveAudioPlayback();
    } catch (_) { }
    setVoiceRecordState('idle');
    setVoiceRecordDurationMs(0);
    setVoiceLiveTranscript('');
    setIsDictatingOnly(false);
    setPlayingAudioState(null);
    setAudioPlaybackPosMs(0);
  };

  useEffect(() => {
    if (!isVisible) {
      cleanupVoiceAndAudioSessions();
    }
    return () => {
      cleanupVoiceAndAudioSessions();
    };
  }, [isVisible]);

  // Security & Privacy Shield: Instantly close modal if device locks to prevent background leaks
  useEffect(() => {
    const unsubscribe = SecurityLockHelper.subscribeLock(() => {
      setSelectedFullscreenImage(null);
      setAttachmentOptionsVisible(false);
      onClose();
    });
    return unsubscribe;
  }, [onClose]);

  const cardBg = colors.cardBg || (isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)');
  const cardBorder = colors.cardBorder || colors.outlineVariant || colors.borderColor;
  const cardBgNested = colors.surfaceContainerHigh || (isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.05)');

  const priorityBadgeStyle = useMemo(() => {
    switch (priority) {
      case 'high':
        return {
          bg: isDark ? 'rgba(239, 68, 68, 0.18)' : 'rgba(220, 38, 38, 0.12)',
          text: isDark ? '#f87171' : (colors.danger || '#dc2626'),
        };
      case 'medium':
        return {
          bg: isDark ? 'rgba(251, 146, 60, 0.18)' : 'rgba(234, 88, 12, 0.12)',
          text: isDark ? '#fb923c' : '#ea580c',
        };
      case 'low':
        return {
          bg: isDark ? 'rgba(74, 222, 128, 0.18)' : 'rgba(22, 163, 74, 0.12)',
          text: isDark ? '#4ade80' : '#16a34a',
        };
      default:
        return {
          bg: colors.surfaceContainerHigh || (isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)'),
          text: colors.textSecondary,
        };
    }
  }, [priority, isDark, colors]);

  const selectedBoardObj = useMemo(() => {
    return boards.find(b => b && (b.id === selectedBoardId || b._id === selectedBoardId)) || null;
  }, [boards, selectedBoardId]);

  const selectedBoardName = useMemo(() => {
    if (!selectedBoardObj) return 'Main';
    return selectedBoardObj.name === 'Main' ? t('Main') : selectedBoardObj.name;
  }, [selectedBoardObj, t]);

  const selectedBoardType = selectedBoardObj?.type || 'standard';
  const showPriceEditor = isPriceBoardType(selectedBoardType);
  const showHabitEditor = isHabitTask(task, selectedBoardObj);

  const modalCurrencyCode = useMemo(() => {
    let deviceCur = null;
    try {
      deviceCur = Localization.getLocales?.()?.[0]?.currencyCode || null;
    } catch (e) { }
    return resolveCurrencyCode({
      boardCurrencyCode: themeState?.boardCurrencies?.[selectedBoardId],
      settingCode: themeState?.currencyCode || 'auto',
      langCode: i18n?.language,
      deviceCurrencyCode: deviceCur,
    });
  }, [themeState?.boardCurrencies, themeState?.currencyCode, selectedBoardId, i18n?.language]);

  const modalCurrencyMeta = useMemo(() => getCurrencyMeta(modalCurrencyCode), [modalCurrencyCode]);
  const habitStreakMode = themeState?.habitStreakMode || 'grace';
  const liveHabitStats = useMemo(() => {
    if (!showHabitEditor || !task) return null;
    return computeHabitStats(
      { ...task, habitCompletedDates: habitCompletedDatesState, habitSchedule },
      dayjs().format('YYYY-MM-DD'),
      habitStreakMode
    );
  }, [showHabitEditor, task, habitCompletedDatesState, habitSchedule, habitStreakMode]);

  const getValidDateString = (dateVal) => {
    if (!dateVal) return dayjs().format('YYYY-MM-DD');
    const d = dayjs(dateVal);
    if (!d.isValid() || d.year() < 2000 || d.year() > 2100) return dayjs().format('YYYY-MM-DD');
    return d.format('YYYY-MM-DD');
  };

  const getCalendarMarkedDates = () => {
    const rawActiveDate = datePickerType === 'due'
      ? selectedDate
      : datePickerType === 'repeatStart'
        ? repeatStartDate
        : repeatEndDate;

    const activeDate = rawActiveDate ? getValidDateString(rawActiveDate) : null;
    const todayStr = dayjs().format('YYYY-MM-DD');
    const marks = {};

    if (activeDate) {
      const isToday = activeDate === todayStr;
      marks[activeDate] = {
        customStyles: {
          container: {
            backgroundColor: colors.primary,
            borderRadius: 18,
            borderWidth: isToday ? 2 : 0,
            borderColor: isToday ? (colors.textInverse || '#ffffff') : 'transparent',
          },
          text: {
            color: colors.textInverse || '#ffffff',
            fontWeight: '900',
            fontSize: 15,
          }
        }
      };
    }

    if (!marks[todayStr]) {
      marks[todayStr] = {
        customStyles: {
          container: {
            borderWidth: 2,
            borderColor: colors.primary,
            borderRadius: 18,
            backgroundColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.06)',
          },
          text: {
            color: colors.primary,
            fontWeight: '900',
            fontSize: 15,
          }
        }
      };
    }

    return marks;
  };

  const stripHtml = (html) => html ? html.replace(/<[^>]+>/g, '').trim() : '';

  useEffect(() => {
    if (isVisible && hasTask && task.id !== '__empty__') {
      const initialTaskName = task.taskname || task.name || '';
      const initialNotesText = stripHtml(task.description?.text) || '';

      // Backwards compatibility for old base64 img
      const existingAttachments = task.description?.attachments ? [...task.description.attachments] : [];
      if (task.description?.img && existingAttachments.length === 0) {
        existingAttachments.push({
          id: 'legacy_img',
          type: 'image',
          uri: task.description.img,
          name: 'Attached Image',
          size: 0
        });
      }
      const initialSubtasks = normalizeSubtasks(task.subtasks);
      const initialPriority = (task.priority || 'none').toLowerCase();
      const initialBoardId = task.boardId || 'main';
      const initialDate = getTaskDateStr(task) || '';
      const initialTimeVal = task.time || null;

      let config = task.repeatConfig || { preset: task.repeatFrequency || (task.repeat === 'yearly' ? 'every_year' : 'None') };
      if (typeof config === 'string') {
        try { config = JSON.parse(config); } catch (e) { config = { preset: 'None' }; }
      }
      if ((!config || !config.preset || config.preset === 'None') && (task.repeat === 'yearly' || task.repeatFrequency === 'Every year')) {
        config = { preset: 'every_year' };
      }

      // Repeat start date should ALWAYS be in sync with the task's completion date (due date)
      const initialRepStartDate = initialDate || task.repeatStartDate || '';
      let initialRepEndDate = task.repeatEndDate || '';
      if (config && config.preset && config.preset !== 'None' && !initialRepEndDate && initialRepStartDate) {
        initialRepEndDate = dayjs(initialRepStartDate).add(1, 'year').format('YYYY-MM-DD');
      }

      let initialReminderVal = task.reminder || 'None';
      if (task.isNagMode) {
        initialReminderVal = 'Nag Mode (Every 10 min)';
      } else if (task.escalationLevel === 'active') {
        initialReminderVal = 'Escalating Reminder';
      }
      const initialAdditionalReminders = Array.isArray(task.additionalReminders)
        ? task.additionalReminders.filter((r) => typeof r === 'string' && r.trim() && r.trim() !== 'None' && r.trim() !== initialReminderVal)
        : [];
      const initialAlarmVal = task.isAlarm || false;
      const initialKeepNotificationVal = task.keepNotificationAllDay || false;

      const initialPriceStr = (task.itemPrice !== undefined && task.itemPrice !== null && task.itemPrice !== '' && !isNaN(Number(task.itemPrice)))
        ? String(task.itemPrice)
        : '';
      const initialHabitSchedule = normalizeHabitSchedule(task.habitSchedule);
      const boardForTask = boards.find(b => b && (b.id === initialBoardId || b._id === initialBoardId)) || null;
      const initialHabitDates = isHabitTask(task, boardForTask)
        ? computeHabitStats(task, dayjs().format('YYYY-MM-DD'), habitStreakMode).completedDates
        : [];

      setTaskName(initialTaskName);
      setScrollOffset(0);
      scrollOffsetRef.current = 0;
      sheetTranslateY.stopAnimation();
      sheetTranslateY.setValue(0);
      setNotes(initialNotesText);
      setAttachments(existingAttachments);
      setSubtasks(initialSubtasks);
      setPriority(initialPriority);
      setSelectedBoardId(initialBoardId);
      setSelectedDate(initialDate);
      setSelectedTime(initialTimeVal);
      setRepeatConfig(config);
      setRepeatStartDate(initialRepStartDate);
      setRepeatEndDate(initialRepEndDate);
      setReminder(initialReminderVal);
      setAdditionalReminders(initialAdditionalReminders);
      setShowAddReminderPicker(false);
      setCustomReminderTarget('primary');
      setIsAlarm(initialAlarmVal);
      setKeepNotificationAllDay(initialKeepNotificationVal);
      const taskBoardType = boardForTask?.type || 'standard';
      const initialCategoryVal = task.itemCategory || (taskBoardType === 'packing' ? 'Carry-On' : taskBoardType === 'media' ? 'Books' : '');
      const initialRatingVal = Number(task.itemRating) || 0;
      const initialCurrencyVal = task.itemCurrency || '';
      setItemCategoryState(initialCategoryVal);
      setItemRatingState(initialRatingVal);
      setItemCurrencyState(initialCurrencyVal);
      setItemPriceInput(initialPriceStr);
      setHabitSchedule(initialHabitSchedule);
      setHabitCompletedDatesState(initialHabitDates);
      setIsSaving(false);
      saveBtnScaleAnim.setValue(1);
      dispatch(setTaskOptionsCollapsed(true));

      initialSnapshotRef.current = {
        taskName: initialTaskName,
        notes: initialNotesText,
        attachmentsJson: JSON.stringify(existingAttachments),
        subtasksJson: JSON.stringify(initialSubtasks),
        priority: initialPriority,
        boardId: initialBoardId,
        date: initialDate,
        time: initialTimeVal,
        repeatConfigJson: JSON.stringify(config),
        repeatStartDate: initialRepStartDate,
        repeatEndDate: initialRepEndDate,
        reminder: initialReminderVal,
        additionalRemindersJson: JSON.stringify(initialAdditionalReminders),
        isAlarm: initialAlarmVal,
        keepNotificationAllDay: initialKeepNotificationVal,
        itemPriceInput: initialPriceStr,
        itemCategory: initialCategoryVal,
        itemRating: initialRatingVal,
        itemCurrency: initialCurrencyVal,
        habitScheduleJson: JSON.stringify(initialHabitSchedule),
        habitCompletedDatesJson: JSON.stringify(initialHabitDates),
      };
    }
  }, [isVisible, task?.id]);


  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const recoverPickerResult = async () => {
      try {
        const pending = await ImagePicker.getPendingResultAsync();
        if (pending && !pending.canceled && pending.assets) {
          await processPickedImages(pending);
        }
      } catch (error) {
        console.error('Pending ImagePicker recovery failed:', error);
      }
    };
    recoverPickerResult();
  }, []);

  const formatDisplayTime = (timeStr) => {
    if (!timeStr || timeStr === '--:--') return '--:--';
    try {
      const [h, m] = timeStr.split(':');
      if (!h || !m || isNaN(h) || isNaN(m)) return timeStr;

      const is24Hour = Localization.getCalendars()[0]?.uses24hourClock ?? false;
      let hour = parseInt(h, 10);
      let ampm = '';

      if (!is24Hour) {
        ampm = hour >= 12 ? ' PM' : ' AM';
        if (hour > 12) hour -= 12;
        if (hour === 0) hour = 12;
      } else {
        hour = hour.toString().padStart(2, '0');
      }

      return `${hour}:${m.padStart(2, '0')}${ampm}`;
    } catch {
      return timeStr;
    }
  };

  const prepareAttachmentsForShare = async () => {
    const urls = [];

    for (let i = 0; i < attachments.length; i++) {
      const attachment = attachments[i];
      let uri = attachment.uri;

      if (attachment.type === 'image' && uri.startsWith('data:image')) {
        const comma = uri.indexOf(',');
        const base64Data = uri.substring(comma + 1);
        const ext = attachment.name?.split('.').pop() || 'jpg';
        const tempUri = `${FileSystem.cacheDirectory}share-${Date.now()}-${i}.${ext}`;

        await FileSystem.writeAsStringAsync(tempUri, base64Data, {
          encoding: FileSystem.EncodingType.Base64,
        });

        uri = tempUri;
      }

      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists) {
        console.warn('Skipping missing attachment:', attachment.name, uri);
        continue;
      }
      urls.push(uri);
    }
    return urls;
  };

  const handleShare = async () => {
    try {
      const currentNotes = notesRef.current ? notesRef.current.getText() : notes;
      const parsedPriceNum =
        itemPriceInput !== undefined && itemPriceInput !== null && String(itemPriceInput).trim() !== ''
          ? parseLocalizedNumber(String(itemPriceInput))
          : task.itemPrice;
      const liveTaskSnapshot = {
        ...task,
        taskname: taskName,
        name: taskName,
        boardId: selectedBoardId,
        completionDate: selectedDate,
        dateString: selectedDate,
        time: selectedTime,
        priority,
        subtasks,
        itemPrice: !isNaN(Number(parsedPriceNum)) && String(itemPriceInput).trim() !== '' ? Number(parsedPriceNum) : task.itemPrice,
        itemCurrency: itemCurrencyState || task.itemCurrency,
        itemCategory: itemCategoryState || task.itemCategory,
        itemRating: itemRatingState || task.itemRating,
        habitSchedule: habitSchedule || task.habitSchedule,
        habitCompletedDates: habitCompletedDatesState || task.habitCompletedDates,
      };
      const targetBoard = boards.find(b => b && (String(b.id) === String(selectedBoardId) || String(b._id) === String(selectedBoardId))) || null;
      const message = formatSingleItemForShare(liveTaskSnapshot, {
        board: targetBoard,
        boards,
        currencyCode: themeState?.currencyCode || 'auto',
        boardCurrencies: themeState?.boardCurrencies || {},
        habitStreakMode: themeState?.habitStreakMode || 'grace',
        langCode: i18n?.language,
        notesOverride: currentNotes,
        subtasksOverride: subtasks,
        t,
      });

      if (attachments.length > 0 && Platform.OS !== 'web') {
        await Clipboard.setStringAsync(message);

        setConfirmConfig({
          isVisible: true,
          title: t('Sharing with Attachments'),
          message: t('Task text copied to clipboard! You can paste it into your message after selecting where to share.'),
          hideCancel: true,
          confirmText: t('Continue'),
          onConfirm: async () => {
            setConfirmConfig(prev => ({ ...prev, isVisible: false }));
            try {
              const urlsToShare = await prepareAttachmentsForShare();

              if (urlsToShare.length === 0) {
                return;
              }

              requestAnimationFrame(async () => {
                try {
                  if (Platform.OS === 'android') {
                    await shareTaskAsync(message, urlsToShare);
                  } else {
                    await RNShare.open({
                      urls: urlsToShare,
                      type: '*/*',
                      title: t('Share Task'),
                      failOnCancel: false
                    });
                  }
                } catch (e) {
                  if (e.message !== 'User did not share') {
                    console.error(e);
                  }
                }
              });
            } catch (e) {
              console.error(e);
            }
          }
        });
      } else {
        await Share.share({
          message,
          title: t('Share Task')
        });
      }
    } catch (error) {
      console.error(error.message);
    }
  };

  const handleUpdate = (updates) => {
    if (!task) return;
    // Only used for immediate local updates like priority or subtask check
    dispatch(updateTask({ taskId: task.id || task._id, ...updates }));
  };

  const hasUnsavedChanges = () => {
    if (!task || !initialSnapshotRef.current) return false;
    const currentNotes = notesRef.current ? notesRef.current.getText() : notes;
    const snap = initialSnapshotRef.current;

    if (taskName !== snap.taskName) return true;
    if ((currentNotes || '').trim() !== (snap.notes || '').trim()) return true;
    if (JSON.stringify(attachments) !== snap.attachmentsJson) return true;
    if (JSON.stringify(subtasks) !== snap.subtasksJson) return true;
    if (priority !== snap.priority) return true;
    if (selectedBoardId !== snap.boardId) return true;
    if (selectedDate !== snap.date) return true;
    if ((selectedTime || null) !== (snap.time || null)) return true;
    if (JSON.stringify(repeatConfig) !== snap.repeatConfigJson) return true;
    if (repeatStartDate !== snap.repeatStartDate) return true;
    if (repeatEndDate !== snap.repeatEndDate) return true;
    if (reminder !== snap.reminder) return true;
    if (JSON.stringify(additionalReminders) !== (snap.additionalRemindersJson || '[]')) return true;
    if (isAlarm !== snap.isAlarm) return true;
    if (keepNotificationAllDay !== snap.keepNotificationAllDay) return true;
    if (itemPriceInput !== snap.itemPriceInput) return true;
    if (itemCategoryState !== snap.itemCategory) return true;
    if (itemRatingState !== snap.itemRating) return true;
    if (itemCurrencyState !== snap.itemCurrency) return true;
    if (JSON.stringify(habitSchedule) !== snap.habitScheduleJson) return true;
    if (JSON.stringify(habitCompletedDatesState) !== snap.habitCompletedDatesJson) return true;

    return false;
  };

  const executeSave = async ({ updateSeries = false } = {}) => {
    const currentNotes = notesRef.current ? notesRef.current.getText() : notes;
    let updates = {};

    const initialAttachments = task.description?.attachments || (task.description?.img ? [{ id: 'legacy_img', type: 'image', uri: task.description.img }] : []);
    if (currentNotes !== stripHtml(task.description?.text) || JSON.stringify(attachments) !== JSON.stringify(initialAttachments)) {
      updates.description = {
        text: currentNotes,
        img: attachments.length > 0 && attachments[0].type === 'image' ? attachments[0].uri : '', // keep first img for legacy support
        attachments: attachments,
        url: ''
      };
    }

    const snap = initialSnapshotRef.current;
    const baseTime = snap ? snap.time : (task.time || null);
    const baseDate = snap ? snap.date : (getTaskDateStr(task) || '');
    const baseReminder = snap ? snap.reminder : (task.reminder || 'None');
    const baseAdditionalRemindersJson = snap ? (snap.additionalRemindersJson || '[]') : JSON.stringify(task.additionalReminders || []);
    const baseIsAlarm = snap ? snap.isAlarm : (task.isAlarm || false);
    const baseKeepAllDay = snap ? snap.keepNotificationAllDay : (task.keepNotificationAllDay || false);
    const baseName = snap ? snap.taskName : (task.taskname || task.name || '');

    const dateChanged = selectedDate !== baseDate;
    const timeChanged = (selectedTime || null) !== (baseTime || null);
    const reminderChanged = reminder !== baseReminder || JSON.stringify(additionalReminders) !== baseAdditionalRemindersJson;
    const isAlarmChanged = isAlarm !== baseIsAlarm;
    const keepNotificationAllDayChanged = keepNotificationAllDay !== baseKeepAllDay;
    const nameChanged = taskName !== baseName;

    if (nameChanged) updates.name = taskName;
    if (timeChanged) {
      updates.time = selectedTime;
      if (selectedTime) updates.hasUserSelectedTime = true;
    }
    if (dateChanged) updates.completionDate = selectedDate;
    if (priority !== (task.priority || 'none').toLowerCase()) updates.priority = priority;
    if (selectedBoardId !== (task.boardId || 'main')) updates.boardId = selectedBoardId;

    const hasRepeat = Boolean(repeatConfig?.preset && repeatConfig.preset !== 'None');
    const effectiveStartDate = hasRepeat ? (selectedDate || repeatStartDate || dayjs().format('YYYY-MM-DD')) : '';
    const effectiveEndDate = hasRepeat ? (repeatEndDate || dayjs(effectiveStartDate).add(1, 'year').format('YYYY-MM-DD')) : '';

    const initialConfig = task.repeatConfig || { preset: task.repeatFrequency || 'None' };
    const repeatConfigChanged = JSON.stringify(repeatConfig) !== JSON.stringify(initialConfig);
    const repeatStartDateChanged = repeatStartDate !== (task.repeatStartDate || getTaskDateStr(task) || '');
    const repeatEndDateChanged = repeatEndDate !== (task.repeatEndDate || '');

    if (repeatConfigChanged) {
      updates.repeatConfig = repeatConfig;
      updates.repeatFrequency = repeatConfig.preset; // backwards compatibility
    }

    if (hasRepeat) {
      if (repeatStartDateChanged || effectiveStartDate !== (task.repeatStartDate || '')) updates.repeatStartDate = effectiveStartDate;
      if (repeatEndDateChanged || effectiveEndDate !== (task.repeatEndDate || '')) updates.repeatEndDate = effectiveEndDate;
    }

    if (isAlarmChanged) updates.isAlarm = isAlarm;
    if (keepNotificationAllDayChanged) updates.keepNotificationAllDay = keepNotificationAllDay;

    const effectiveTaskId = task.id || task._id;
    let didScheduleInSave = false;
    let deferredNotificationJob = null;
    if (timeChanged || dateChanged || reminderChanged || isAlarmChanged || keepNotificationAllDayChanged || nameChanged) {
      const combinedReminders = [reminder, ...additionalReminders];
      updates.reminder = reminder;
      updates.additionalReminders = additionalReminders;
      updates.isNagMode = combinedReminders.includes('Nag Mode (Every 10 min)');
      updates.escalationLevel = combinedReminders.includes('Escalating Reminder') ? 'active' : 'none';
      updates.keepNotificationAllDay = keepNotificationAllDay;
      updates.notificationId = null;
      didScheduleInSave = true;

      const targetDateStr = selectedDate || dayjs().format('YYYY-MM-DD');
      const nextNagMode = updates.isNagMode;
      const nextEscalation = updates.escalationLevel;
      const nextAdditionalReminders = [...additionalReminders];
      deferredNotificationJob = async () => {
        try {
          await cancelNotification(task.notificationId, effectiveTaskId);
          const activeBoardObj = boards.find(
            (b) => b && (String(b.id) === String(selectedBoardId) || String(b._id) === String(selectedBoardId))
          );
          const notifIds = await scheduleTaskReminder(
            taskName,
            reminder,
            targetDateStr,
            selectedTime,
            effectiveTaskId,
            isAlarm,
            themeState,
            {
              boardId: selectedBoardId || task.boardId || 'main',
              boardName: activeBoardObj?.name || '',
              dateString: targetDateStr,
              additionalReminders: nextAdditionalReminders,
              isNagMode: nextNagMode,
              escalationLevel: nextEscalation,
              keepNotificationAllDay: keepNotificationAllDay
            }
          );
          if (notifIds && notifIds.length > 0) {
            dispatch(updateTask({ taskId: effectiveTaskId, skipReschedule: true, notificationId: notifIds }));
          }
        } catch (e) { }
      };
    }

    if (JSON.stringify(subtasks) !== JSON.stringify(task.subtasks || [])) {
      updates.subtasks = subtasks;
    }

    if (snap && itemPriceInput !== snap.itemPriceInput) {
      const trimmedPrice = itemPriceInput.trim();
      if (!trimmedPrice) {
        updates.itemPrice = null;
      } else {
        const parsedPrice = parseLocalizedNumber(trimmedPrice);
        if (!isNaN(parsedPrice)) {
          updates.itemPrice = parsedPrice;
        }
      }
    } else if (updates.itemPrice === undefined && (task.itemPrice === undefined || task.itemPrice === null) && showPriceEditor) {
      const detected = extractTaskAmountFromTitle(taskName, { allowBareTrailing: true, boardType: selectedBoardType });
      if (detected > 0) {
        updates.itemPrice = detected;
      }
    }

    if (snap && itemCategoryState !== snap.itemCategory) {
      updates.itemCategory = itemCategoryState;
    }
    if (snap && itemRatingState !== snap.itemRating) {
      updates.itemRating = itemRatingState;
    }
    if (snap && itemCurrencyState !== snap.itemCurrency) {
      updates.itemCurrency = itemCurrencyState;
    }

    const effectivePrice = updates.itemPrice !== undefined
      ? updates.itemPrice
      : (task.itemPrice !== undefined ? task.itemPrice : undefined);
    const effectiveCurrency = updates.itemCurrency !== undefined
      ? updates.itemCurrency
      : (task.itemCurrency !== undefined ? task.itemCurrency : undefined);
    const effectiveQuantity = updates.itemQuantity !== undefined
      ? updates.itemQuantity
      : (task.itemQuantity !== undefined ? task.itemQuantity : undefined);
    const effectiveCategory = updates.itemCategory !== undefined
      ? updates.itemCategory
      : (task.itemCategory !== undefined ? task.itemCategory : undefined);

    if (
      snap &&
      isHabitTask(task, selectedBoardObj) &&
      (JSON.stringify(habitSchedule) !== snap.habitScheduleJson ||
        JSON.stringify(habitCompletedDatesState) !== snap.habitCompletedDatesJson)
    ) {
      const todayKey = dayjs().format('YYYY-MM-DD');
      const nextHabitStats = computeHabitStats(
        { ...task, habitCompletedDates: habitCompletedDatesState, habitSchedule },
        todayKey,
        habitStreakMode
      );
      updates.habitSchedule = nextHabitStats.schedule;
      updates.habitCompletedDates = nextHabitStats.completedDates;
      updates.completed = nextHabitStats.completedToday;
      updates.habitStreak = nextHabitStats.currentStreak;
      updates.habitBestStreak = nextHabitStats.bestStreak;
      updates.habitLastCompleted = nextHabitStats.lastCompletedDate;
      updates.habitLastRolloverDate = todayKey;
    }

    // If repeat is newly configured or task does not have a recurring series yet
    if (repeatConfig.preset !== 'None' && effectiveEndDate && !task.recurringSeriesId) {
      const result = generateRepeatingTasks(
        task,
        {
          name: taskName,
          priority,
          date: selectedDate,
          completionDate: selectedDate,
          time: selectedTime,
          reminder,
          additionalReminders,
          isAlarm,
          keepNotificationAllDay,
          attachments,
          subtasks,
          description: { text: currentNotes, img: attachments.length > 0 && attachments[0].type === 'image' ? attachments[0].uri : '', url: '', attachments },
          itemPrice: effectivePrice,
          itemCurrency: effectiveCurrency,
          itemQuantity: effectiveQuantity,
          itemCategory: effectiveCategory,
          itemRating: updates.itemRating !== undefined ? updates.itemRating : task.itemRating
        },
        { ...repeatConfig, startDate: effectiveStartDate, endDate: effectiveEndDate }
      );
      if (result && result.seriesId) {
        updates.recurringSeriesId = result.seriesId;
        updates.isRecurring = true;
        updates.repeatStartDate = effectiveStartDate;
        updates.repeatEndDate = effectiveEndDate;
      }
    } else if (task.recurringSeriesId && updateSeries) {
      // If user chose to update all upcoming tasks in this series:
      if (repeatConfig.preset === 'None') {
        // Stop repeat: delete future instances
        dispatch(deleteRecurringSeries({ seriesId: task.recurringSeriesId, fromDate: task.completionDate, excludeTaskId: task.id }));
        updates.recurringSeriesId = null;
        updates.isRecurring = false;
        updates.repeatConfig = { preset: 'None' };
        updates.repeatFrequency = 'None';
        updates.repeatStartDate = '';
        updates.repeatEndDate = '';
      } else if (repeatConfigChanged || dateChanged || repeatStartDateChanged || repeatEndDateChanged) {
        // Schedule changed: delete upcoming instances and regenerate
        const oldDate = task.completionDate ? dayjs(task.completionDate) : dayjs(effectiveStartDate);
        const newDate = dayjs(effectiveStartDate);
        const earliestDate = oldDate.isBefore(newDate) ? oldDate : newDate;

        dispatch(deleteRecurringSeries({
          seriesId: task.recurringSeriesId,
          fromDate: earliestDate.toISOString(),
          excludeTaskId: task.id
        }));

        generateRepeatingTasks(
          task,
          {
            name: taskName,
            priority,
            date: selectedDate,
            completionDate: selectedDate,
            time: selectedTime,
            reminder,
            additionalReminders,
            isAlarm,
            keepNotificationAllDay,
            attachments,
            subtasks,
            description: { text: currentNotes, img: attachments.length > 0 && attachments[0].type === 'image' ? attachments[0].uri : '', url: '', attachments },
            itemPrice: effectivePrice,
            itemCurrency: effectiveCurrency,
            itemQuantity: effectiveQuantity,
            itemCategory: effectiveCategory,
            itemRating: updates.itemRating !== undefined ? updates.itemRating : task.itemRating
          },
          { ...repeatConfig, startDate: effectiveStartDate, endDate: effectiveEndDate }
        );

        updates.repeatConfig = repeatConfig;
        updates.repeatFrequency = repeatConfig.preset;
        updates.repeatStartDate = effectiveStartDate;
        updates.repeatEndDate = effectiveEndDate;
      } else {
        // Update all upcoming instances with the modified fields!
        dispatch(updateRecurringSeries({
          seriesId: task.recurringSeriesId,
          fromDate: task.completionDate,
          updates: {
            name: taskName,
            priority: priority,
            time: selectedTime,
            reminder: reminder,
            additionalReminders: additionalReminders,
            isAlarm: isAlarm,
            keepNotificationAllDay: keepNotificationAllDay,
            description: {
              text: currentNotes,
              img: attachments.length > 0 && attachments[0].type === 'image' ? attachments[0].uri : '',
              url: '',
              attachments: attachments
            },
            subtasks: subtasks,
            repeatConfig: repeatConfig,
            repeatFrequency: repeatConfig.preset,
            repeatStartDate: effectiveStartDate,
            repeatEndDate: effectiveEndDate,
            itemPrice: effectivePrice,
            itemCurrency: effectiveCurrency,
            itemQuantity: effectiveQuantity,
            itemCategory: effectiveCategory,
            itemRating: updates.itemRating !== undefined ? updates.itemRating : task.itemRating
          }
        }));
      }
    }

    if (Object.keys(updates).length > 0) {
      dispatch(updateTask({ taskId: task.id || task._id, skipReschedule: didScheduleInSave, ...updates }));
    }

    if (deferredNotificationJob) {
      setTimeout(deferredNotificationJob, 0);
    }

    HapticHelper.trigger('success');
    try { Keyboard?.dismiss?.(); } catch (e) { }
    onClose();
  };

  const handleSave = () => {
    const isRecurring = !!(task.recurringSeriesId || (task.isRecurring && task.recurringSeriesId));
    if (isRecurring && hasUnsavedChanges()) {
      setConfirmConfig({
        isVisible: true,
        title: t('Recurring Task'),
        message: t('Do you want to apply changes to only this task or to all upcoming tasks in this series?'),
        confirmText: t('This task only'),
        isDestructive: false,
        onConfirm: () => {
          setConfirmConfig(prev => ({ ...prev, isVisible: false }));
          executeSave({ updateSeries: false });
        },
        secondaryConfirmText: t('All upcoming tasks'),
        onSecondaryConfirm: () => {
          setConfirmConfig(prev => ({ ...prev, isVisible: false }));
          executeSave({ updateSeries: true });
        }
      });
    } else {
      executeSave({ updateSeries: false });
    }
  };

  const handleClose = () => {
    if (hasUnsavedChanges()) {
      setConfirmConfig({
        isVisible: true,
        title: t('Unsaved Changes'),
        message: t('You have unsaved changes. Are you sure you want to discard them?'),
        confirmText: t('Discard'),
        isDestructive: true,
        onConfirm: () => {
          setConfirmConfig(prev => ({ ...prev, isVisible: false }));
          onClose();
        },
        secondaryConfirmText: t('Save'),
        onSecondaryConfirm: () => {
          setConfirmConfig(prev => ({ ...prev, isVisible: false }));
          handleSave();
        }
      });
    } else {
      onClose();
    }
  };
  handleCloseRef.current = handleClose;
  hasUnsavedChangesRef.current = hasUnsavedChanges;

  const handleHardwareBack = () => {
    if (confirmConfig.isVisible) {
      setConfirmConfig(prev => ({ ...prev, isVisible: false }));
      return true;
    }
    if (showCurrencyModal) {
      setShowCurrencyModal(false);
      return true;
    }
    if (isAttachmentOptionsVisible) {
      setAttachmentOptionsVisible(false);
      return true;
    }
    if (isYearPickerVisible) {
      setYearPickerVisible(false);
      return true;
    }
    if (showDatePicker) {
      setShowDatePicker(false);
      return true;
    }
    if (showTimePicker) {
      setShowTimePicker(false);
      return true;
    }
    if (isRepeatModalVisible) {
      setIsRepeatModalVisible(false);
      return true;
    }
    if (isCustomReminderModalVisible) {
      setIsCustomReminderModalVisible(false);
      return true;
    }
    if (isPremiumModalVisible) {
      setPremiumModalVisible(false);
      return true;
    }
    handleClose();
    return true;
  };

  useEffect(() => {
    if (!isVisible || !hasTask) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', handleHardwareBack);
    return () => sub.remove();
  }, [
    isVisible,
    hasTask,
    confirmConfig.isVisible,
    showCurrencyModal,
    isAttachmentOptionsVisible,
    isYearPickerVisible,
    showDatePicker,
    showTimePicker,
    isRepeatModalVisible,
    isCustomReminderModalVisible,
    isPremiumModalVisible,
    handleClose,
  ]);

  const handleReminderSelect = (selectedVal) => {
    if (selectedVal === 'custom') {
      setCustomReminderTarget('primary');
      setIsCustomReminderModalVisible(true);
      return;
    }
    if (selectedVal === 'None' && additionalReminders.length > 0) {
      setReminder(additionalReminders[0]);
      setAdditionalReminders((prev) => prev.slice(1));
      return;
    }
    setReminder(selectedVal);
    if (selectedVal && selectedVal !== 'None') {
      setAdditionalReminders((prev) => prev.filter((r) => r !== selectedVal));
    }
  };

  const handleAddAdditionalReminder = (selectedVal) => {
    if (selectedVal === 'custom') {
      setShowAddReminderPicker(false);
      setCustomReminderTarget('additional');
      setIsCustomReminderModalVisible(true);
      return;
    }
    if (!selectedVal || selectedVal === 'None') return;
    if (selectedVal === reminder || additionalReminders.includes(selectedVal)) {
      setShowAddReminderPicker(false);
      return;
    }
    setAdditionalReminders((prev) => [...prev, selectedVal]);
    setShowAddReminderPicker(false);
    HapticHelper.trigger('selection');
  };

  const handleRemoveAdditionalReminder = (remToRemove) => {
    setAdditionalReminders((prev) => prev.filter((r) => r !== remToRemove));
    HapticHelper.trigger('light');
  };

  const handleCustomReminderSave = (customReminderStr) => {
    if (!customReminderStr || customReminderStr === 'None') return;
    if (customReminderTarget === 'additional') {
      if (customReminderStr !== reminder && !additionalReminders.includes(customReminderStr)) {
        setAdditionalReminders((prev) => [...prev, customReminderStr]);
      }
      setCustomReminderTarget('primary');
      return;
    }
    setReminder(customReminderStr);
    setAdditionalReminders((prev) => prev.filter((r) => r !== customReminderStr));
  };

  const handleNameBlur = () => {
    // Removed auto-save
  };

  const handleNotesBlur = () => {
    // Removed auto-save
  };

  const saveFileToDocuments = async (uri, name) => {
    if (Platform.OS === 'web' || !FileSystem.documentDirectory) {
      return uri;
    }
    try {
      const fileExt = name.split('.').pop();
      const newFileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
      const newUri = `${FileSystem.documentDirectory}${newFileName}`;
      await FileSystem.copyAsync({ from: uri, to: newUri });
      return newUri;
    } catch (e) {
      console.error(e);
      return uri; // fallback
    }
  };

  const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

  const handleAttachPhoto = () => {
    launchCamera();
  };

  const handleAttachDocument = () => {
    requestAnimationFrame(() => pickDocument());
  };

  const handleOpenAttachmentOptions = () => {
    setAttachmentOptionsVisible(true);
  };

  const processPickedImages = async (result) => {
    if (result?.canceled || !result?.assets?.length) {
      return;
    }

    const added = [];

    for (const asset of result.assets) {
      if (asset.fileSize && asset.fileSize > MAX_FILE_SIZE) {
        setConfirmConfig({
          isVisible: true,
          title: t('File Too Large'),
          message: t('Images must be less than 5MB.'),
          hideCancel: true,
          confirmText: t('OK'),
          onConfirm: () =>
            setConfirmConfig(prev => ({
              ...prev,
              isVisible: false,
            })),
        });

        continue;
      }

      const savedUri = await saveFileToDocuments(
        asset.uri,
        asset.fileName || `photo-${Date.now()}.jpg`
      );

      added.push({
        id:
          Date.now().toString() +
          Math.random().toString(36),
        type: 'image',
        uri: savedUri,
        name:
          asset.fileName ||
          `Photo-${Date.now()}.jpg`,
        size: asset.fileSize || 0,
        mimeType:
          asset.mimeType || 'image/jpeg',
      });
    }

    if (added.length) {
      setAttachments(prev => [
        ...prev,
        ...added,
      ]);
    }
  };

  const launchCamera = async () => {
    SecurityLockHelper.markPickingAttachment(true);
    try {
      console.log('[Camera] start');
      let permission = await ImagePicker.getCameraPermissionsAsync();
      console.log('[Camera] current permission:', {
        status: permission.status,
        granted: permission.granted,
        canAskAgain: permission.canAskAgain,
      });

      if (!permission.granted) {
        const requested = await ImagePicker.requestCameraPermissionsAsync();
        console.log('[Camera] permission response:', {
          status: requested.status,
          granted: requested.granted,
          canAskAgain: requested.canAskAgain,
        });

        if (!requested.granted) {
          return;
        }

        await new Promise(resolve => setTimeout(resolve, 300));
      }

      console.log('[Camera] calling launchCameraAsync');
      let result;
      if (Platform.OS === 'android') {
        const uri = await takePhotoAsync();
        if (uri) {
          result = { canceled: false, assets: [{ uri }] };
        } else {
          result = { canceled: true };
        }
      } else {
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: false,
          quality: 0.7,
        });
      }

      console.log('[Camera] picker returned', {
        canceled: result.canceled,
        assets: result.assets?.length ?? 0,
      });

      if (!result.canceled) {
        await processPickedImages(result);
      }
    } catch (error) {
      console.error('[Camera] exception', {
        name: error?.name,
        message: error?.message,
        stack: error?.stack,
      });
    } finally {
      SecurityLockHelper.markPickingAttachment(false);
    }
  };

  const launchImageLibrary = async () => {
    SecurityLockHelper.markPickingAttachment(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        allowsMultipleSelection: true,
        quality: 0.7,
      });

      if (!result.canceled) {
        await processPickedImages(result);
      }
    } catch (error) {
      console.error('[Gallery] launch failed:', error);
    } finally {
      SecurityLockHelper.markPickingAttachment(false);
    }
  };


  const pickDocument = async () => {
    SecurityLockHelper.markPickingAttachment(true);
    try {
      const result =
        await DocumentPicker.getDocumentAsync({
          type: '*/*',
          copyToCacheDirectory: true,
          multiple: true,
        });

      if (
        result.canceled ||
        !result.assets?.length
      ) {
        return;
      }

      const added = [];

      for (const asset of result.assets) {
        if (
          asset.size &&
          asset.size > MAX_FILE_SIZE
        ) {
          setConfirmConfig({
            isVisible: true,
            title: t('File Too Large'),
            message:
              `${asset.name} ` +
              t('is larger than 5MB limit.'),
            hideCancel: true,
            confirmText: t('OK'),
            onConfirm: () =>
              setConfirmConfig(prev => ({
                ...prev,
                isVisible: false,
              })),
          });

          continue;
        }

        const savedUri =
          await saveFileToDocuments(
            asset.uri,
            asset.name
          );

        added.push({
          id:
            Date.now().toString() +
            Math.random().toString(36),
          type: 'document',
          uri: savedUri,
          name:
            asset.name ||
            `document-${Date.now()}`,
          size: asset.size || 0,
          mimeType:
            asset.mimeType ||
            'application/octet-stream',
        });
      }

      if (added.length) {
        setAttachments(prev => [
          ...prev,
          ...added,
        ]);
      }
    } catch (error) {
      console.error(
        'Error picking document:',
        error
      );
    } finally {
      SecurityLockHelper.markPickingAttachment(false);
    }
  };

  const openDocument = async (uri, mimeType) => {
    try {
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined') {
          window.open(uri, '_blank');
        }
        return;
      }
      if (Platform.OS === 'android') {
        await nativeOpenDocumentAsync(uri, mimeType);
      } else {
        const isAvailable = await Sharing.isAvailableAsync();
        if (isAvailable) {
          await Sharing.shareAsync(uri);
        } else {
          setConfirmConfig({
            isVisible: true,
            title: t('Error'),
            message: t('Sharing is not available on this device'),
            confirmText: t('OK'),
            hideCancel: true,
            onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
          });
        }
      }
    } catch (e) {
      console.error(e);
      setConfirmConfig({
        isVisible: true,
        title: t('Error'),
        message: t('Could not open document.'),
        confirmText: t('OK'),
        hideCancel: true,
        onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
      });
    }
  };


  const removeAttachment = async (id) => {
    if ((playingAudioId === id || loadedAudioIdRef.current === id) && activeSoundRef.current) {
      await stopActiveAudioPlayback();
    }
    setAttachments(attachments.filter(a => a.id !== id));
  };

  const getSpeechLocaleTag = (overrideCode) => {
    const lang = String(overrideCode || effectiveDictationLangCode || i18n?.language || 'en')
      .split('-')[0]
      .toLowerCase();
    const map = {
      en: 'en-US',
      ru: 'ru-RU',
      es: 'es-ES',
      de: 'de-DE',
      fr: 'fr-FR',
      it: 'it-IT',
      ja: 'ja-JP',
      ko: 'ko-KR',
      zh: 'zh-CN',
      hi: 'hi-IN',
    };
    return map[lang] || lang;
  };

  const handleStartVoiceRecording = async () => {
    try {
      if (isDictatingOnly && dictationSessionRef.current) {
        await dictationSessionRef.current.stop();
        dictationSessionRef.current = null;
        setIsDictatingOnly(false);
      }
      await stopActiveAudioPlayback();

      const currentNotesText = notesRef.current ? notesRef.current.getText() : notes;
      preRecordNotesRef.current = currentNotesText || '';
      setVoiceLiveTranscript('');
      setVoiceRecordDurationMs(0);
      setVoiceWaveformBars(Array.from({ length: DEFAULT_WAVEFORM_BARS }, () => 0.12));

      const session = createVoiceRecorderSession({
        language: getSpeechLocaleTag(),
        onMetering: ({ bars, durationMs }) => {
          if (Array.isArray(bars)) setVoiceWaveformBars(bars);
          if (typeof durationMs === 'number') setVoiceRecordDurationMs(durationMs);
        },
        onStatusChange: (st) => {
          if (st === 'recording' || st === 'paused') {
            setVoiceRecordState(st);
          }
        },
      });

      SecurityLockHelper.markPickingAttachment(true);
      await session.start();
      SecurityLockHelper.markPickingAttachment(false);
      voiceSessionRef.current = session;
      setVoiceRecordState('recording');
      HapticHelper.trigger('light');
    } catch (err) {
      SecurityLockHelper.markPickingAttachment(false);
      setVoiceRecordState('idle');
      setConfirmConfig({
        isVisible: true,
        title: t('Microphone Permission') || 'Microphone Permission',
        message: t('Please allow microphone access to record voice notes and transcribe speech.') || 'Please allow microphone access to record voice notes and transcribe speech.',
        hideCancel: true,
        confirmText: t('OK') || 'OK',
        onConfirm: () => setConfirmConfig((prev) => ({ ...prev, isVisible: false })),
      });
    }
  };

  const handleTogglePauseVoiceRecording = async () => {
    const session = voiceSessionRef.current;
    if (!session) return;
    if (voiceRecordState === 'recording') {
      await session.pause();
      setVoiceRecordState('paused');
      HapticHelper.trigger('selection');
    } else if (voiceRecordState === 'paused') {
      await session.resume();
      setVoiceRecordState('recording');
      HapticHelper.trigger('selection');
    }
  };

  const handleCancelVoiceRecording = async () => {
    const session = voiceSessionRef.current;
    voiceSessionRef.current = null;
    if (session) {
      await session.cancel();
    }
    setVoiceRecordState('idle');
    setVoiceRecordDurationMs(0);
    setVoiceLiveTranscript('');
    HapticHelper.trigger('light');
  };

  const handleSaveVoiceRecording = async () => {
    const session = voiceSessionRef.current;
    voiceSessionRef.current = null;
    if (!session) {
      setVoiceRecordState('idle');
      return;
    }

    setVoiceRecordState('idle');
    const result = await session.stop();
    if (!result || !result.uri) {
      return;
    }

    const savedUri = await saveFileToDocuments(
      result.uri,
      result.name || `Voice-${Date.now()}.m4a`
    );

    const newAudioAttachment = {
      id: `voice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'audio',
      uri: savedUri,
      name: result.name || `Voice-${dayjs().format('HH-mm-ss')}.m4a`,
      size: result.size || 0,
      mimeType: result.mimeType || 'audio/mp4',
      durationMs: result.durationMs || voiceRecordDurationMs || 1000,
      waveform: downsampleWaveform(result.waveform || voiceWaveformBars, DEFAULT_WAVEFORM_BARS),
    };

    setAttachments((prev) => [...prev, newAudioAttachment]);
    setVoiceRecordDurationMs(0);
    setVoiceLiveTranscript('');
    HapticHelper.trigger('success');
  };

  const startDictationWithLang = async (langCode, targetOverride) => {
    // Always stop any playing voice note cleanly before starting microphone dictation
    await stopActiveAudioPlayback();

    const activeTarget = targetOverride || dictationTargetRef.current || 'notes';
    dictationTargetRef.current = activeTarget;
    setDictationTarget(activeTarget);

    if (activeTarget === 'name') {
      preRecordNameRef.current = taskName || '';
    } else {
      const currentNotesText = notesRef.current ? notesRef.current.getText() : notes;
      preRecordNotesRef.current = currentNotesText || '';
    }
    setVoiceLiveTranscript('');

    const targetCode = langCode || effectiveDictationLangCode;
    const altCode = hasSecondaryDictationLang
      ? (targetCode === primaryDictationLangCode ? secondaryDictationLangCode : primaryDictationLangCode)
      : '';

    const session = createStandaloneDictationSession({
      language: getSpeechLocaleTag(targetCode),
      secondaryLanguage: altCode ? getSpeechLocaleTag(altCode) : '',
      onTranscript: ({ text }) => {
        const spoken = (text || '').trim();
        setVoiceLiveTranscript(spoken);
        if (spoken) {
          if (dictationTargetRef.current === 'name') {
            setTaskName(mergeTranscriptIntoNotes(preRecordNameRef.current, spoken));
          } else {
            const merged = mergeTranscriptIntoNotes(preRecordNotesRef.current, spoken);
            if (notesRef.current?.setText) notesRef.current.setText(merged);
            setNotes(merged);
          }
        }
      },
    });

    SecurityLockHelper.markPickingAttachment(true);
    const started = await session.start();
    SecurityLockHelper.markPickingAttachment(false);
    if (started) {
      dictationSessionRef.current = session;
      setIsDictatingOnly(true);
      HapticHelper.trigger('light');
    }
    return started;
  };

  const handleToggleDictation = async (target = 'notes') => {
    const resolvedTarget = typeof target === 'string' ? target : 'notes';
    if (isDictatingOnly && dictationSessionRef.current) {
      const prevTarget = dictationTargetRef.current;
      const session = dictationSessionRef.current;
      dictationSessionRef.current = null;
      setIsDictatingOnly(false);
      const finalTxt = await session.stop();
      if (finalTxt) {
        if (prevTarget === 'name') {
          setTaskName(mergeTranscriptIntoNotes(preRecordNameRef.current, finalTxt));
        } else {
          const merged = mergeTranscriptIntoNotes(preRecordNotesRef.current, finalTxt);
          if (notesRef.current?.setText) notesRef.current.setText(merged);
          setNotes(merged);
        }
      }
      setVoiceLiveTranscript('');
      HapticHelper.trigger('success');
      if (prevTarget === resolvedTarget) {
        return;
      }
    }

    try {
      await startDictationWithLang(effectiveDictationLangCode, resolvedTarget);
    } catch (e) {
      SecurityLockHelper.markPickingAttachment(false);
      setIsDictatingOnly(false);
    }
  };

  const handleSwitchDictationLanguage = async () => {
    if (!hasSecondaryDictationLang) return;
    const nextMode = activeDictationLangMode === 'primary' ? 'secondary' : 'primary';
    const nextCode = nextMode === 'secondary' ? secondaryDictationLangCode : primaryDictationLangCode;
    setActiveDictationLangMode(nextMode);
    HapticHelper.trigger('selection');

    // If dictation is already active, commit current transcript and restart seamlessly in the new language
    if (isDictatingOnly && dictationSessionRef.current) {
      try {
        const prevTarget = dictationTargetRef.current;
        const prevSession = dictationSessionRef.current;
        dictationSessionRef.current = null;
        const finalTxt = await prevSession.stop();
        if (finalTxt) {
          if (prevTarget === 'name') {
            const mergedName = mergeTranscriptIntoNotes(preRecordNameRef.current, finalTxt);
            preRecordNameRef.current = mergedName;
            setTaskName(mergedName);
          } else {
            const merged = mergeTranscriptIntoNotes(preRecordNotesRef.current, finalTxt);
            preRecordNotesRef.current = merged;
            if (notesRef.current?.setText) notesRef.current.setText(merged);
            setNotes(merged);
          }
        }
        await startDictationWithLang(nextCode, prevTarget);
      } catch (e) {
        SecurityLockHelper.markPickingAttachment(false);
        setIsDictatingOnly(false);
      }
    }
  };

  const handleTogglePlayAudio = async (att) => {
    try {
      if (!att || !att.uri) return;

      // Stop live dictation if user taps play on a saved voice note
      if (isDictatingOnly && dictationSessionRef.current) {
        try {
          const session = dictationSessionRef.current;
          dictationSessionRef.current = null;
          setIsDictatingOnly(false);
          const finalTxt = await session.stop();
          if (finalTxt) {
            const merged = mergeTranscriptIntoNotes(preRecordNotesRef.current, finalTxt);
            if (notesRef.current?.setText) notesRef.current.setText(merged);
            setNotes(merged);
          }
          setVoiceLiveTranscript('');
        } catch (_) { }
      }

      // Pause or resume if this exact attachment is already loaded in activeSoundRef
      if (loadedAudioIdRef.current === att.id && activeSoundRef.current) {
        const status = await activeSoundRef.current.getStatusAsync();
        if (status?.isLoaded) {
          if (status.isPlaying) {
            hasStartedPlaybackRef.current = false;
            await activeSoundRef.current.pauseAsync();
            setPlayingAudioState(null);
            return;
          } else {
            hasStartedPlaybackRef.current = false;
            const atEnd =
              status.didJustFinish ||
              (status.durationMillis > 0 && status.positionMillis >= status.durationMillis - 120);
            const resumed = atEnd
              ? await activeSoundRef.current.playFromPositionAsync(0)
              : await activeSoundRef.current.playAsync();
            if (resumed?.isLoaded && !resumed?.error) {
              setPlayingAudioState(att.id);
              return;
            }
          }
        }
      }

      await stopActiveAudioPlayback();

      const rawUri = String(att.uri).trim();
      const normalizedUri = rawUri.startsWith('/') ? `file://${rawUri}` : rawUri;

      // Verify local audio file exists and is non-empty on native before loading ExoPlayer/AVPlayer
      if (Platform.OS !== 'web' && normalizedUri.startsWith('file://')) {
        try {
          const info = await FileSystem.getInfoAsync(normalizedUri);
          if (!info?.exists || (typeof info.size === 'number' && info.size <= 44)) {
            try {
              const { DevLogger } = require('../utils/logger');
              DevLogger.warn('[VoicePlayer] Audio file missing or empty', {
                uri: normalizedUri,
                exists: Boolean(info?.exists),
                size: info?.size ?? null,
              });
            } catch (_) { }
            setPlayingAudioState(null);
            Alert.alert(
              t('Error') || 'Error',
              'Audio file could not be found on this device.'
            );
            return;
          }
        } catch (_) { }
      }

      // Explicitly route Android playback to main speaker (not earpiece left over from VoiceNoteManager/SpeechRecognizer)
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
        staysActiveInBackground: false,
      });

      const onPlaybackStatusUpdate = (status) => {
        if (!status) return;
        if (status.error) {
          try {
            const { DevLogger } = require('../utils/logger');
            DevLogger.warn('[VoicePlayer] Playback status error', { error: status.error, uri: normalizedUri });
          } catch (_) { }
          hasStartedPlaybackRef.current = false;
          setPlayingAudioState(null);
          return;
        }
        if (!status.isLoaded) return;
        setAudioPlaybackPosMs(status.positionMillis || 0);
        if (status.durationMillis && status.durationMillis > 0) {
          setAudioPlaybackDurMs(status.durationMillis);
        }
        if (status.isPlaying) {
          hasStartedPlaybackRef.current = true;
        } else if (status.didJustFinish) {
          hasStartedPlaybackRef.current = false;
          setPlayingAudioState(null);
          setAudioPlaybackPosMs(0);
          activeSoundRef.current?.setPositionAsync?.(0).catch(() => {});
        } else if (
          hasStartedPlaybackRef.current &&
          !status.isBuffering &&
          playingAudioIdRef.current === att.id
        ) {
          // OS audio focus loss (e.g., incoming call, SpeechRecognizer, or another player) paused playback
          hasStartedPlaybackRef.current = false;
          setPlayingAudioState(null);
        }
      };

      // Load with shouldPlay: false and NO shouldCorrectPitch in initialStatus (prevents Android ExoPlayer WAV stall)
      const { sound, status: loadStatus } = await Audio.Sound.createAsync(
        { uri: normalizedUri },
        { shouldPlay: false, volume: 1.0, isMuted: false, progressUpdateIntervalMillis: 80 },
        onPlaybackStatusUpdate
      );

      if (!loadStatus?.isLoaded) {
        try { await sound.unloadAsync(); } catch (_) { }
        setPlayingAudioState(null);
        return;
      }

      activeSoundRef.current = sound;
      loadedAudioIdRef.current = att.id;
      hasStartedPlaybackRef.current = false;
      setAudioPlaybackPosMs(0);
      setAudioPlaybackDurMs(loadStatus.durationMillis || att.durationMs || 1000);

      if (audioPlaybackRate && audioPlaybackRate !== 1) {
        try {
          await sound.setRateAsync(audioPlaybackRate, true);
        } catch (_) { }
      }

      let playStatus = await sound.playFromPositionAsync(0);
      if (playStatus?.isLoaded && !playStatus.isPlaying) {
        playStatus = await sound.playAsync();
      }

      if (playStatus?.isLoaded && !playStatus?.error) {
        setPlayingAudioState(att.id);
        HapticHelper.trigger('selection');
      } else {
        setPlayingAudioState(null);
        try {
          const { DevLogger } = require('../utils/logger');
          DevLogger.warn('[VoicePlayer] Sound loaded but failed to start playing', {
            uri: normalizedUri,
            error: playStatus?.error || null,
          });
        } catch (_) { }
      }
    } catch (e) {
      console.warn('[VoicePlayer] Playback error:', e);
      try {
        const { DevLogger } = require('../utils/logger');
        DevLogger.warn('[VoicePlayer] Playback exception', { error: e?.message || String(e), uri: att?.uri });
      } catch (_) { }
      hasStartedPlaybackRef.current = false;
      setPlayingAudioState(null);
    }
  };

  const handleSeekAudio = async (att, barIndex, totalBars) => {
    const ratio = Math.max(0, Math.min(1, barIndex / Math.max(1, totalBars)));
    const targetMs = Math.round(ratio * (att.durationMs || audioPlaybackDurMs || 1000));
    if (playingAudioId === att.id && activeSoundRef.current) {
      try {
        await activeSoundRef.current.setPositionAsync(targetMs);
        setAudioPlaybackPosMs(targetMs);
      } catch (_) { }
    } else {
      await handleTogglePlayAudio(att);
      if (activeSoundRef.current) {
        try {
          await activeSoundRef.current.setPositionAsync(targetMs);
          setAudioPlaybackPosMs(targetMs);
        } catch (_) { }
      }
    }
  };

  const handleCycleAudioSpeed = async () => {
    const nextRate = audioPlaybackRate === 1 ? 1.5 : audioPlaybackRate === 1.5 ? 2 : 1;
    setAudioPlaybackRate(nextRate);
    if (activeSoundRef.current) {
      try {
        await activeSoundRef.current.setRateAsync(nextRate, true);
      } catch (_) { }
    }
    HapticHelper.trigger('selection');
  };

  const addSubtask = () => {
    const newSubtasks = [...subtasks, { id: `st_${subtasks.length}_${Date.now()}`, text: '', completed: false }];
    setSubtasks(newSubtasks);
  };

  const updateSubtask = (id, text) => {
    const newSubtasks = subtasks.map(s => s.id === id ? { ...s, text } : s);
    setSubtasks(newSubtasks);
  };

  const toggleSubtask = (id) => {
    const newSubtasks = subtasks.map(s => s.id === id ? { ...s, completed: !s.completed } : s);
    setSubtasks(newSubtasks);
  };

  const removeSubtask = (id) => {
    const newSubtasks = subtasks.filter(s => s.id !== id);
    setSubtasks(newSubtasks);
  };

  const handlePrioritySelect = (level) => {
    setPriority(level.toLowerCase());
  };

  const handleDateSelect = (dateStr) => {
    if (datePickerType === 'due') {
      setSelectedDate(dateStr);
      if (!repeatStartDate) {
        setRepeatStartDate(dateStr);
      }
      if (repeatEndDate && !dayjs(repeatEndDate).isAfter(dayjs(dateStr))) {
        setRepeatEndDate(dayjs(dateStr).add(1, 'year').format('YYYY-MM-DD'));
      }
    } else if (datePickerType === 'repeatStart') {
      setRepeatStartDate(dateStr);
      if (repeatEndDate && !dayjs(repeatEndDate).isAfter(dayjs(dateStr))) {
        setRepeatEndDate(dayjs(dateStr).add(1, 'year').format('YYYY-MM-DD'));
      }
    } else if (datePickerType === 'repeatEnd') {
      setRepeatEndDate(dateStr);
    }
    setShowDatePicker(false);
  };

  const handleDelete = () => {
    const isRecurring = !!(task.recurringSeriesId || task.isRecurring || (task.repeatConfig && task.repeatConfig.preset && task.repeatConfig.preset !== 'None') || (task.repeatFrequency && task.repeatFrequency !== 'None'));
    if (isRecurring) {
      setConfirmConfig({
        isVisible: true,
        title: t('Delete Recurring Task'),
        message: t('Do you want to delete only this task or all recurring tasks?'),
        confirmText: t('This task only'),
        isDestructive: true,
        secondaryIsDestructive: true,
        onConfirm: () => {
          dispatch(deleteTask({ taskId: task.id || task._id }));
          setConfirmConfig(prev => ({ ...prev, isVisible: false }));
          onClose();
        },
        secondaryConfirmText: t('All recurring tasks'),
        onSecondaryConfirm: () => {
          dispatch(deleteTask({ taskId: task.id || task._id }));
          if (task.recurringSeriesId) {
            dispatch(deleteRecurringSeries({ seriesId: task.recurringSeriesId }));
          }
          setConfirmConfig(prev => ({ ...prev, isVisible: false }));
          onClose();
        }
      });
    } else {
      setConfirmConfig({
        isVisible: true,
        title: t('Delete Task'),
        message: t('Are you sure you want to delete this task?'),
        confirmText: t('Delete'),
        isDestructive: true,
        onConfirm: () => {
          dispatch(deleteTask({ taskId: task.id || task._id }));
          setConfirmConfig(prev => ({ ...prev, isVisible: false }));
          onClose();
        }
      });
    }
  };

  const toggleComplete = () => {
    if (!hasTask) return;
    const newCompletedState = !task.completed;
    handleUpdate({ completed: newCompletedState });
    if (newCompletedState) {
      onClose();
    }
  };

  return (
    <Modal accessibilityViewIsModal={true}
      testID="task_details_modal"
      isVisible={Boolean(isVisible && hasTask)}
      onSwipeComplete={handleClose}
      swipeDirection={(scrollOffset > 2 || showTimePicker) ? undefined : ['down']}
      propagateSwipe={true}
      onBackdropPress={handleClose}
      onBackButtonPress={handleHardwareBack}
      onModalWillShow={() => sheetTranslateY.setValue(0)}
      onModalHide={() => sheetTranslateY.setValue(0)}
      useNativeDriver={true}
      useNativeDriverForBackdrop={true}
      animationOutTiming={220}
      scrollTo={(p) => scrollViewRef.current?.scrollTo(p)}
      scrollOffset={scrollOffset}
      scrollOffsetMax={Math.max(0, scrollContentHeight - scrollViewHeight)}
      style={{ margin: 0, justifyContent: 'flex-end', height: '100%' }}
    >
      <Animated.View
        style={[
          styles.modalContent,
          {
            backgroundColor: colors.bgCard,
            paddingTop: Platform.OS === 'ios' ? (isCompact ? 34 : 42) : (isVeryCompact ? 6 : 10),
            transform: [{ translateY: sheetTranslateY }],
          },
        ]}
      >
        <View
          {...dragHandlePanResponder.panHandlers}
          style={[styles.dragHandleContainer, { paddingTop: 4, paddingBottom: isVeryCompact ? 6 : 8, width: '100%' }]}
        >
          <View style={[styles.dragHandle, { backgroundColor: colors.textSecondary }]} />
        </View>

        {/* Top navigation row with Back button and Cancel */}
        <View
          {...headerSwipePanResponder.panHandlers}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: isWideScreen ? 32 : 20, marginBottom: isVeryCompact ? 4 : (isCompact ? 6 : 10), maxWidth: isWideScreen ? 680 : '100%', width: '100%', alignSelf: 'center' }}
        >
          <TouchableOpacity
            onPress={handleClose}
            activeOpacity={0.7}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={t('Back') || 'Back'}
            accessibilityHint={t('Close task details and return') || 'Close task details and return'}
            style={{ width: isVeryCompact ? 32 : 36, height: isVeryCompact ? 32 : 36, borderRadius: 18, borderWidth: 1, borderColor: colors.borderColor || '#E5E5EA', backgroundColor: colors.bgCard, justifyContent: 'center', alignItems: 'center' }}
          >
            <Svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke={colors.textPrimary} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <Path d="M19 12H5M12 19l-7-7 7-7" />
            </Svg>
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <TouchableOpacity
              onPress={handleShare}
              activeOpacity={0.7}
              style={{ padding: 4 }}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={t('Share task') || 'Share task'}
              accessibilityHint={t('Share task details with other apps') || 'Share task details with other apps'}
            >
              <IconShare color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleClose}
              activeOpacity={0.7}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={t('Cancel') || 'Cancel'}
              accessibilityHint={t('Discard changes and close') || 'Discard changes and close'}
            >
              <Text style={{ fontSize: 14, fontWeight: '500', color: colors.textSecondary }}>{t('Cancel') || 'Cancel'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* <ScrollView
          ref={scrollViewRef}
          onScroll={(e) => {
            const y = e.nativeEvent.contentOffset.y;
            scrollOffsetRef.current = y;
            setScrollOffset(y);
          }}
          onLayout={(e) => setScrollViewHeight(e.nativeEvent.layout.height)}
          // onContentSizeChange={(_, h) => setScrollContentHeight(h)}
          //             onContentSizeChange={(event) => {
          //   const newHeight = event.nativeEvent.contentSize.height;

          //   setNotesHeight((prevHeight) => {
          //     if (Math.abs(prevHeight - newHeight) < 1) {
          //       return prevHeight;
          //     }

          //     return newHeight;
          //   });
          // }}
          onContentSizeChange={(_, contentHeight) => {
            setScrollContentHeight((prev) => {
              if (Math.abs((prev ?? 0) - contentHeight) < 1) {
                return prev;
              }

              return contentHeight;
            });
          }}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          bounces={false}
          style={styles.body}
          contentContainerStyle={[
            styles.bodyContent,
            {
              paddingHorizontal: isWideScreen ? 32 : 20,
              paddingTop: 2,
              paddingBottom: isVeryCompact ? 6 : 12,
              maxWidth: isWideScreen ? 680 : '100%',
              width: '100%',
              alignSelf: 'center',
              justifyContent: (isTaskOptionsCollapsed && subtasks.length === 0 && attachments.length === 0) ? 'space-between' : 'flex-start',
            }
          ]}
          keyboardShouldPersistTaps="handled"
        > */}


        <ScrollView
          ref={scrollViewRef}
          onScroll={(e) => {
            const y = e.nativeEvent.contentOffset.y;
            scrollOffsetRef.current = y;
            setScrollOffset(y);
          }}
          onLayout={(e) => {
            const height = e.nativeEvent.layout.height;

            setScrollViewHeight((prev) =>
              Math.abs((prev ?? 0) - height) < 1 ? prev : height
            );
          }}
          onContentSizeChange={(_, contentHeight) => {
            if (!Number.isFinite(contentHeight)) return;

            setScrollContentHeight((prev) => {
              if (Math.abs((prev ?? 0) - contentHeight) < 1) {
                return prev;
              }

              return contentHeight;
            });
          }}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          bounces={false}
          style={styles.body}
          contentContainerStyle={[
            styles.bodyContent,
            {
              paddingHorizontal: isWideScreen ? 32 : 20,
              paddingTop: 2,
              paddingBottom: isVeryCompact ? 6 : 12,
              maxWidth: isWideScreen ? 680 : '100%',
              width: '100%',
              alignSelf: 'center',
              justifyContent:
                isTaskOptionsCollapsed &&
                  subtasks.length === 0 &&
                  attachments.length === 0
                  ? 'space-between'
                  : 'flex-start',
            },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ width: '100%' }}>
            {/* Screen Title: Edit task */}
            <View {...headerSwipePanResponder.panHandlers}>
              <Text
                accessibilityRole="header"
                style={{ fontSize: isVeryCompact ? 20 : (isCompact ? 22 : 25), fontWeight: '700', letterSpacing: -0.5, color: colors.textPrimary, marginBottom: isVeryCompact ? 6 : (isCompact ? 8 : 12) }}
              >
                {t('Edit task') || 'Edit task'}
              </Text>
            </View>

            {/* Task Name Section */}
            <View style={{ marginBottom: isVeryCompact ? 8 : (isCompact ? 10 : 12) }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                  {t('Task name') || 'Task name'}
                </Text>
                <TouchableOpacity
                  testID="dictate_task_name_btn"
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={isDictatingOnly && dictationTarget === 'name' ? (t('Stop') || 'Stop') : (t('Dictate task') || 'Dictate task')}
                  onPress={() => handleToggleDictation('name')}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 12,
                    backgroundColor: isDictatingOnly && dictationTarget === 'name'
                      ? '#EF444420'
                      : (isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'),
                  }}
                >
                  <IconMic color={isDictatingOnly && dictationTarget === 'name' ? '#EF4444' : colors.primary} size={13} />
                  <Text style={{ fontSize: 11, fontWeight: '600', color: isDictatingOnly && dictationTarget === 'name' ? '#EF4444' : colors.primary }}>
                    {isDictatingOnly && dictationTarget === 'name' ? (t('Listening...') || 'Listening...') : (t('Dictate') || 'Dictate')}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* <TextInput
                testID="task_details_name_input"
                accessible={true}
                accessibilityRole="text"
                accessibilityLabel={t('Task name') || 'Task name'}
                accessibilityHint={t('Edit task name') || 'Edit task name'}
                style={[
                  styles.input,
                  {
                    color: colors.textPrimary,
                    borderColor: 'transparent',
                    borderWidth: 0,
                    backgroundColor: 'transparent',
                    width: '100%',
                    minHeight: Math.max(isVeryCompact ? 26 : 30, nameInputHeight),
                    fontSize: isVeryCompact ? 18 : 20,
                    lineHeight: isVeryCompact ? 22 : 25,
                    fontWeight: '700',
                    padding: 0,
                    paddingHorizontal: 0,
                    paddingVertical: 2,
                    textAlignVertical: 'top',
                    outlineStyle: 'none',
                    outlineWidth: 0,
                  },
                  // Platform.OS === 'web' && { fieldSizing: 'content', height: Math.max(isVeryCompact ? 26 : 30, nameInputHeight) },
                  Platform.OS === 'web' && {
                    fieldSizing: 'content',
                    minHeight: isVeryCompact ? 26 : 30,
                  },

                  Platform.OS !== 'web' && {
                    height: Math.max(isVeryCompact ? 26 : 30, nameInputHeight),
                  },
                ]}
                value={taskName}
                onChangeText={(val) => {
                  setTaskName(val);
                  const est = estimateTaskNameHeight(val, isVeryCompact);
                  setNameInputHeight((prev) => Math.max(prev, est));
                }}
                // onContentSizeChange={(e) => {
                //   const h = e.nativeEvent?.contentSize?.height;
                //   if (h && h > 0) {
                //     setNameInputHeight(Math.max(Math.ceil(h) + 4, estimateTaskNameHeight(taskName, isVeryCompact)));
                //   }
                // }}
                value={taskName}

                onChangeText={setTaskName}

                onContentSizeChange={
                  Platform.OS === 'web'
                    ? undefined
                    : (e) => {
                      const h = e.nativeEvent?.contentSize?.height;

                      if (!Number.isFinite(h) || h <= 0) return;

                      const minHeight = isVeryCompact ? 26 : 30;
                      const newHeight = Math.max(minHeight, Math.ceil(h) + 4);

                      setNameInputHeight((prev) => {
                        if (Math.abs(prev - newHeight) < 1) {
                          return prev;
                        }

                        return newHeight;
                      });
                    }
                }
                onBlur={handleNameBlur}
                placeholder={t("What needs to be done?")}
                placeholderTextColor={colors.textSecondary}
                multiline={true}
                scrollEnabled={false}
              /> */}




              <TextInput
                testID="task_details_name_input"
                accessible={true}
                accessibilityRole="text"
                accessibilityLabel={t('Task name') || 'Task name'}
                accessibilityHint={t('Edit task name') || 'Edit task name'}
                style={[
                  styles.input,
                  {
                    color: colors.textPrimary,
                    borderColor: 'transparent',
                    borderWidth: 0,
                    backgroundColor: 'transparent',
                    width: '100%',
                    minHeight: isVeryCompact ? 26 : 30,
                    fontSize: isVeryCompact ? 18 : 20,
                    lineHeight: isVeryCompact ? 22 : 25,
                    fontWeight: '700',
                    padding: 0,
                    paddingHorizontal: 0,
                    paddingVertical: 2,
                    textAlignVertical: 'top',
                    outlineStyle: 'none',
                    outlineWidth: 0,
                  },

                  Platform.OS === 'web' && {
                    fieldSizing: 'content',
                  },

                  Platform.OS !== 'web' && {
                    minHeight: Math.max(
                      isVeryCompact ? 26 : 30,
                      nameInputHeight
                    ),
                  },
                ]}
                value={taskName}
                onChangeText={setTaskName}
                onBlur={handleNameBlur}
                placeholder={t('What needs to be done?')}
                placeholderTextColor={colors.textSecondary}
                multiline={true}
                scrollEnabled={false}
                autoCorrect={true}
                spellCheck={!disableNameSpellCheck}
              />

              {/* Category indicator below task name */}
              <View
                style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}
                accessible={true}
                accessibilityRole="text"
                accessibilityLabel={`${t('Category') || 'Category'}: ${selectedBoardName}`}
              >
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: getBoardColor(boards.find(b => b.id === selectedBoardId || b._id === selectedBoardId), boards), marginRight: 6 }} accessible={false} importantForAccessibility="no" />
                <Text style={{ fontSize: 12, color: colors.textSecondary, fontWeight: '500' }}>
                  {selectedBoardName}
                </Text>
              </View>
            </View>

            {/* Date and Time picker pills row */}
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: isVeryCompact ? 8 : (isCompact ? 10 : 12) }}>
              <TouchableOpacity
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={`${t('Due date') || 'Due date'}: ${selectedDate ? dayjs(selectedDate).format('MMM D, YYYY') : (t('Not set') || 'Not set')}`}
                accessibilityHint={t('Opens calendar to select due date') || 'Opens calendar to select due date'}
                style={[styles.dateTimePill, { borderWidth: 1, borderColor: colors.borderColor || '#E5E5EA', backgroundColor: colors.bgCard, borderRadius: 12, height: isVeryCompact ? 38 : (isCompact ? 42 : 44), paddingHorizontal: 12, flex: 1, justifyContent: 'space-between', outlineStyle: 'none' }]}
                onPress={() => { setDatePickerType('due'); setShowDatePicker(true); }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <IconCalendar color={colors.primary} />
                  <Text style={[styles.dateTimeText, { color: colors.textPrimary, fontSize: 13, fontWeight: '600' }]} numberOfLines={1}>
                    {selectedDate ? dayjs(selectedDate).format('MMM D, YYYY') : t('Select date')}
                  </Text>
                </View>
                <Svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={colors.textSecondary} strokeWidth="2.5"><Path d="M6 9l6 6 6-6" /></Svg>
              </TouchableOpacity>

              <TouchableOpacity
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={`${t('Time') || 'Time'}: ${formatDisplayTime(selectedTime) || (t('No time') || 'No time')}`}
                accessibilityHint={t('Opens time picker') || 'Opens time picker'}
                style={[styles.dateTimePill, { borderWidth: 1, borderColor: colors.borderColor || '#E5E5EA', backgroundColor: colors.bgCard, borderRadius: 12, height: isVeryCompact ? 38 : (isCompact ? 42 : 44), paddingHorizontal: 12, flex: 1, justifyContent: 'space-between', outlineStyle: 'none' }]}
                onPress={() => setShowTimePicker(true)}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <IconClock color={colors.primary} />
                  <Text style={[styles.dateTimeText, { color: colors.textPrimary, fontSize: 13, fontWeight: '600' }]} numberOfLines={1}>
                    {formatDisplayTime(selectedTime) || t('No time') || 'No time'}
                  </Text>
                </View>
                <Svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={colors.textSecondary} strokeWidth="2.5"><Path d="M6 9l6 6 6-6" /></Svg>
              </TouchableOpacity>
            </View>

            {showPriceEditor && (() => {
              const effectiveTaskCurrencyCode = itemCurrencyState || modalCurrencyCode;
              const effectiveTaskCurrencyMeta = getCurrencyMeta(effectiveTaskCurrencyCode);
              const parsedPriceNum = parseLocalizedNumber(itemPriceInput);
              const isDifferentCurrencyFromBoard = effectiveTaskCurrencyCode !== modalCurrencyCode;
              const convertedBoardAmount = isDifferentCurrencyFromBoard && !isNaN(parsedPriceNum) && parsedPriceNum > 0
                ? convertCurrency(parsedPriceNum, effectiveTaskCurrencyCode, modalCurrencyCode)
                : null;

              return (
                <View style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, marginBottom: isVeryCompact ? 8 : (isCompact ? 10 : 12), gap: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <TouchableOpacity
                        onPress={() => setShowCurrencyModal(true)}
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityLabel={`Change currency, current ${effectiveTaskCurrencyCode}`}
                        style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: '#10B9811A', borderWidth: 1, borderColor: '#10B98140', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Text style={{ fontSize: 14, fontWeight: '700', color: '#10B981' }}>{effectiveTaskCurrencyMeta.symbol}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity accessibilityRole="button" onPress={() => setShowCurrencyModal(true)}>
                        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }}>
                          {t('Price') || 'Price'} ({effectiveTaskCurrencyMeta.code})
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.bgCard, borderRadius: 10, borderWidth: 1, borderColor: colors.borderColor || '#E5E5EA', paddingHorizontal: 10, minWidth: 110, height: 36 }}>
                      <Text style={{ fontSize: 14, fontWeight: '600', color: colors.textSecondary, marginRight: 4 }}>
                        {effectiveTaskCurrencyMeta.symbol}
                      </Text>
                      <TextInput
                        accessibilityLabel={t('Price') || 'Price'}
                        testID="task_details_price_input"
                        value={itemPriceInput}
                        onChangeText={(txt) => {
                          const detected = extractTaskAmountAndCurrency(txt);
                          if (detected.currency) {
                            setItemCurrencyState(detected.currency);
                          }
                          if (detected.amount > 0 && txt.match(/[$€£¥₽₹₩₴₺₸]|USD|EUR|RUB/i)) {
                            setItemPriceInput(String(detected.amount));
                          } else {
                            setItemPriceInput(txt);
                          }
                        }}
                        placeholder={(() => {
                          const detected = extractTaskAmountFromTitle(taskName, { allowBareTrailing: true, boardType: selectedBoardType });
                          return detected > 0 ? String(detected) : '0.00';
                        })()}
                        placeholderTextColor={colors.textSecondary}
                        keyboardType="default"
                        style={{ flex: 1, fontSize: 14, fontWeight: '600', color: colors.textPrimary, paddingVertical: 4, textAlign: 'right' }}
                      />
                      {itemPriceInput.length > 0 && (
                        <TouchableOpacity accessibilityRole="button" onPress={() => setItemPriceInput('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ marginLeft: 6 }}>
                          <Text style={{ fontSize: 14, color: colors.textSecondary, fontWeight: '700' }}>×</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                  {isDifferentCurrencyFromBoard && convertedBoardAmount !== null && (
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 4 }}>
                      <Text style={{ fontSize: 11, fontWeight: '600', color: '#10B981' }}>
                        ≈ {formatCurrency(convertedBoardAmount, modalCurrencyCode)} ({t('Converted total') || 'Converted total'})
                      </Text>
                    </View>
                  )}
                </View>
              );
            })()}

            {selectedBoardType === 'packing' && (
              <View style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, marginBottom: isVeryCompact ? 8 : (isCompact ? 10 : 12), gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <IconLuggageMini color="#3B82F6" size={15} />
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>
                      {t('Luggage Category') || 'Luggage Category'}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 11, fontWeight: '600', color: '#3B82F6' }}>
                    {t(itemCategoryState || 'Carry-On') || (itemCategoryState || 'Carry-On')}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {['Carry-On', 'Checked Bag', 'Backpack', 'Essentials'].map((cat) => {
                    const isSel = (itemCategoryState || 'Carry-On') === cat;
                    return (
                      <TouchableOpacity accessibilityRole="button"
                        key={cat}
                        onPress={() => setItemCategoryState(cat)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 10,
                          backgroundColor: isSel ? '#3B82F6' : (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)'),
                          borderWidth: 1,
                          borderColor: isSel ? '#3B82F6' : (isDark ? 'rgba(255,255,255,0.12)' : (colors.borderColor || '#E5E7EB'))
                        }}
                      >
                        <IconLuggageMini color={isSel ? '#FFFFFF' : '#3B82F6'} size={13} />
                        <Text style={{ fontSize: 12, fontWeight: isSel ? '700' : '500', color: isSel ? '#FFFFFF' : colors.textPrimary }}>
                          {t(cat) || cat}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {selectedBoardType === 'media' && (
              <View style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, marginBottom: isVeryCompact ? 8 : (isCompact ? 10 : 12), gap: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <IconMediaMini color="#8B5CF6" size={15} />
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>
                      {t('Media Category & Rating') || 'Media Category & Rating'}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <TouchableOpacity accessibilityRole="button"
                        key={star}
                        onPress={() => setItemRatingState(prev => prev === star ? 0 : star)}
                        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      >
                        <Text style={{ fontSize: 18, color: star <= (itemRatingState || 0) ? '#F59E0B' : (isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)') }}>
                          ★
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {['Books', 'Movies/TV', 'Courses'].map((cat) => {
                    const isSel = (itemCategoryState || 'Books') === cat;
                    return (
                      <TouchableOpacity accessibilityRole="button"
                        key={cat}
                        onPress={() => setItemCategoryState(cat)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 10,
                          backgroundColor: isSel ? '#8B5CF6' : (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)'),
                          borderWidth: 1,
                          borderColor: isSel ? '#8B5CF6' : (isDark ? 'rgba(255,255,255,0.12)' : (colors.borderColor || '#E5E7EB'))
                        }}
                      >
                        <IconMediaMini color={isSel ? '#FFFFFF' : '#8B5CF6'} size={13} />
                        <Text style={{ fontSize: 12, fontWeight: isSel ? '700' : '500', color: isSel ? '#FFFFFF' : colors.textPrimary }}>
                          {t(cat) || cat}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {showHabitEditor && liveHabitStats && (
              <View style={{ backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, marginBottom: isVeryCompact ? 8 : (isCompact ? 10 : 12), gap: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F59E0B1A', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 }}>
                      <IconFlameMini color="#D97706" size={13} />
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#D97706' }}>
                        {liveHabitStats.currentStreak} {t('days') || 'd'}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 12, color: colors.textSecondary, fontWeight: '600' }}>
                      {t('Best Streak') || 'Best Streak'}: {liveHabitStats.bestStreak} {t('days') || 'd'}
                    </Text>
                  </View>

                  {liveHabitStats.status === 'missed_yesterday' ? (
                    <View style={{ backgroundColor: '#EF44441A', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#EF4444' }}>
                        {t('Missed yesterday') || 'Missed yesterday'}
                      </Text>
                    </View>
                  ) : liveHabitStats.status === 'missed_days' ? (
                    <View style={{ backgroundColor: '#EF44441A', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#EF4444' }}>
                        {t('Missed {{count}} days ago', { count: liveHabitStats.missedScheduledDays }) || `Missed ${liveHabitStats.missedScheduledDays} days ago`}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {liveHabitStats.last7Days.map((dot) => {
                      const dotBg =
                        dot.state === 'done'
                          ? '#10B981'
                          : dot.state === 'missed'
                            ? '#EF444440'
                            : 'transparent';
                      const dotBorder =
                        dot.state === 'done'
                          ? '#10B981'
                          : dot.state === 'pending_today'
                            ? '#F59E0B'
                            : dot.state === 'missed'
                              ? '#EF4444'
                              : (colors.borderColor || '#D1D5DB');
                      return (
                        <TouchableOpacity accessibilityRole="button"
                          key={dot.dateStr}
                          onPress={() => {
                            setHabitCompletedDatesState(prev => {
                              const s = new Set(prev);
                              if (s.has(dot.dateStr)) s.delete(dot.dateStr);
                              else s.add(dot.dateStr);
                              return Array.from(s).sort();
                            });
                          }}
                          style={{ alignItems: 'center', gap: 2 }}
                        >
                          <Text style={{ fontSize: 9, fontWeight: dot.isToday ? '800' : '600', color: dot.isToday ? colors.primary : colors.textSecondary }}>
                            {dayjs(dot.dateStr).format('dd').slice(0, 1)}
                          </Text>
                          <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: dotBg, borderWidth: 1.5, borderColor: dotBorder, alignItems: 'center', justifyContent: 'center' }}>
                            {dot.state === 'done' && <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>✓</Text>}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <TouchableOpacity accessibilityRole="button"
                    onPress={() => {
                      const yesterdayKey = dayjs().subtract(1, 'day').format('YYYY-MM-DD');
                      setHabitCompletedDatesState(prev => {
                        const s = new Set(prev);
                        if (s.has(yesterdayKey)) s.delete(yesterdayKey);
                        else s.add(yesterdayKey);
                        return Array.from(s).sort();
                      });
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 10,
                      backgroundColor: liveHabitStats.completedYesterday ? '#10B9811A' : hexToRgba(colors.primary, 0.12),
                      borderWidth: 1,
                      borderColor: liveHabitStats.completedYesterday ? '#10B981' : colors.primary,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: liveHabitStats.completedYesterday ? '#10B981' : colors.primary }}>
                      {liveHabitStats.completedYesterday ? (t('Done yesterday') || 'Done yesterday') : (t('Mark yesterday done') || 'Mark yesterday done')}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                    {t('Habit Schedule') || 'Habit Schedule'}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    {[
                      { id: 'daily', label: t('Daily') || 'Daily' },
                      { id: 'weekdays', label: t('Weekdays') || 'Weekdays' },
                      { id: 'weekends', label: t('Weekends') || 'Weekends' },
                      { id: 'custom_days', label: t('Custom days') || 'Custom days' },
                    ].map((opt) => {
                      const selected = habitSchedule?.preset === opt.id;
                      return (
                        <TouchableOpacity accessibilityRole="button"
                          key={opt.id}
                          onPress={() => setHabitSchedule(normalizeHabitSchedule({ preset: opt.id, daysOfWeek: habitSchedule?.daysOfWeek }))}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 10,
                            backgroundColor: selected ? '#F59E0B' : colors.bgCard,
                            borderWidth: 1,
                            borderColor: selected ? '#F59E0B' : (colors.borderColor || '#E5E5EA'),
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '700', color: selected ? '#FFFFFF' : colors.textPrimary }}>
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>

                  {habitSchedule?.preset === 'custom_days' && (
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
                      {[0, 1, 2, 3, 4, 5, 6].map((dow) => {
                        const active = (habitSchedule.daysOfWeek || []).includes(dow);
                        const dayLabel = dayjs().day(dow).format('dd').slice(0, 2);
                        return (
                          <TouchableOpacity accessibilityRole="button"
                            key={dow}
                            onPress={() => {
                              const current = new Set(habitSchedule.daysOfWeek || []);
                              if (current.has(dow) && current.size > 1) current.delete(dow);
                              else current.add(dow);
                              setHabitSchedule(normalizeHabitSchedule({ preset: 'custom_days', daysOfWeek: Array.from(current) }));
                            }}
                            style={{
                              width: 32,
                              height: 30,
                              borderRadius: 8,
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: active ? '#F59E0B' : colors.bgCard,
                              borderWidth: 1,
                              borderColor: active ? '#F59E0B' : (colors.borderColor || '#E5E5EA'),
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : colors.textPrimary }}>
                              {dayLabel}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>
              </View>
            )}

            {/* Collapsible Section Card: Priority, Reminder, Repeat */}
            <View style={[styles.optionsCard, { borderWidth: 0, backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)', borderRadius: 14, paddingVertical: isVeryCompact ? 8 : (isCompact ? 10 : 12), paddingHorizontal: 12, marginBottom: isVeryCompact ? 8 : (isCompact ? 10 : 12) }]}>
              <TouchableOpacity
                accessible={true}
                accessibilityRole="button"
                accessibilityState={{ expanded: !isTaskOptionsCollapsed }}
                accessibilityLabel={`${t('Priority, Reminder, Repeat') || 'Priority, Reminder, Repeat'}, ${isTaskOptionsCollapsed ? (t('collapsed') || 'collapsed') : (t('expanded') || 'expanded')}`}
                accessibilityHint={isTaskOptionsCollapsed ? (t('Double tap to expand options') || 'Double tap to expand options') : (t('Double tap to collapse options') || 'Double tap to collapse options')}
                style={[styles.optionsCardHeader, { borderWidth: 0, backgroundColor: 'transparent', outlineStyle: 'none' }]}
                onPress={() => {
                  A11yHelper.announce(isTaskOptionsCollapsed ? (t('Options expanded') || 'Options expanded') : (t('Options collapsed') || 'Options collapsed'));
                  dispatch(toggleTaskOptionsCollapsed());
                }}
                activeOpacity={0.7}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, paddingRight: 8 }}>
                  <View style={[styles.tuneIconBadge, { width: 30, height: 30, borderRadius: 8, marginRight: 10, backgroundColor: hexToRgba(colors.primary, isDark ? 0.16 : 0.12) }]}>
                    <IconTune color={colors.primary} />
                  </View>
                  <Text style={[styles.optionsCardTitle, { color: colors.textPrimary, fontSize: 14 }]}>
                    {t('Priority, Reminder, Repeat') || 'Priority, Reminder, Repeat'}
                  </Text>
                </View>
                <IconChevronDown color={colors.textSecondary} isCollapsed={isTaskOptionsCollapsed} />
              </TouchableOpacity>

              {isTaskOptionsCollapsed ? (
                <View style={[styles.optionsSummaryRow, { marginTop: isVeryCompact ? 4 : 6 }]}>
                  {priority !== 'none' && (
                    <View style={[styles.priorityPillBadge, { backgroundColor: priorityBadgeStyle.bg }]}>
                      <Text style={[styles.priorityPillText, { color: priorityBadgeStyle.text }]}>
                        {priority.charAt(0).toUpperCase() + priority.slice(1)}
                      </Text>
                    </View>
                  )}
                  <Text style={[styles.optionsSummaryText, { color: colors.textSecondary }]} numberOfLines={1}>
                    {[
                      reminder !== 'None'
                        ? [reminder, ...additionalReminders].map((r) => t(r) || r).join(' + ')
                        : (additionalReminders.length > 0 ? additionalReminders.map((r) => t(r) || r).join(' + ') : null),
                      isAlarm ? `⏰ ${t('Alarm') || 'Alarm'}` : null,
                      selectedBoardName,
                      repeatConfig?.preset && repeatConfig.preset !== 'None' ? (t(repeatConfig.preset) || repeatConfig.preset) : null
                    ].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              ) : (
                <View style={styles.optionsExpandedContent}>
                  <View style={[styles.twoColumnRow, { marginBottom: 14 }]}>
                    <View style={styles.column}>
                      <CustomDropdown
                        label={t("Priority")}
                        value={priority.charAt(0).toUpperCase() + priority.slice(1)}
                        options={[
                          { label: t('None'), value: 'None' },
                          { label: t('Low'), value: 'Low' },
                          { label: t('Medium'), value: 'Medium' },
                          { label: t('High'), value: 'High' }
                        ]}
                        onSelect={handlePrioritySelect}
                        colors={colors}
                        leftIcon={<IconFlag color={priority === 'high' ? (colors.danger || '#f87171') : priority === 'medium' ? '#fb923c' : priority === 'low' ? '#4ade80' : colors.textSecondary} />}
                        customBtnStyle={{ height: 46, borderRadius: 12, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)', borderWidth: 0 }}
                      />
                    </View>
                    <View style={styles.column}>
                      <CustomDropdown
                        label={t("Reminder")}
                        value={reminder === 'Nag Mode (Every 10 min)' ? t('Nag Mode (Every 10 min)') : reminder === 'Escalating Reminder' ? t('Escalating Reminder') : (t(reminder) || reminder)}
                        options={[
                          { label: t('None'), value: 'None' },
                          { label: t('At time of task') || 'At time of task', value: 'At time of task' },
                          { label: t('5 min before') || '5 min before', value: '5 min before' },
                          { label: t('10 min before') || '10 min before', value: '10 min before' },
                          { label: t('15 min before'), value: '15 min before' },
                          { label: t('30 min before'), value: '30 min before' },
                          { label: t('1 hr before'), value: '1 hr before' },
                          { label: t('2 hr before') || '2 hr before', value: '2 hr before' },
                          { label: t('1 day before'), value: '1 day before' },
                          { label: t('2 days before') || '2 days before', value: '2 days before' },
                          { label: t('1 week before') || '1 week before', value: '1 week before' },
                          { label: t('Day of'), value: 'Day of' },
                          { label: t('Escalating Reminder') || 'Escalating Reminder', value: 'Escalating Reminder' },
                          { label: t('Nag Mode (Every 10 min)') || 'Nag Mode (Every 10 min)', value: 'Nag Mode (Every 10 min)' },
                          { label: t('Custom...'), value: 'custom' }
                        ]}
                        onSelect={handleReminderSelect}
                        colors={colors}
                        customBtnStyle={{ height: 46, borderRadius: 12, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)', borderWidth: 0 }}
                      />
                    </View>
                  </View>

                  {/* Multiple Reminders: Extra Reminder Chips + "+ Add another reminder" */}
                  {(reminder !== 'None' || additionalReminders.length > 0) && (
                    <View style={{ marginBottom: 14 }}>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        {additionalReminders.map((extraRem, idx) => (
                          <View
                            key={`${extraRem}_${idx}`}
                            testID={`additional_reminder_chip_${idx}`}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                              paddingHorizontal: 10,
                              paddingVertical: 6,
                              borderRadius: 16,
                              backgroundColor: `${colors.primary}1A`,
                              borderWidth: 1,
                              borderColor: `${colors.primary}55`,
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textPrimary }}>
                              🔔 {t(extraRem) || extraRem}
                            </Text>
                            <TouchableOpacity
                              testID={`remove_additional_reminder_${idx}`}
                              accessible={true}
                              accessibilityRole="button"
                              accessibilityLabel={`Remove reminder ${t(extraRem) || extraRem}`}
                              onPress={() => handleRemoveAdditionalReminder(extraRem)}
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary }}>✕</Text>
                            </TouchableOpacity>
                          </View>
                        ))}

                        {additionalReminders.length < 4 && (
                          <TouchableOpacity
                            testID="add_another_reminder_btn"
                            accessible={true}
                            accessibilityRole="button"
                            accessibilityLabel={t('Add another reminder') || 'Add another reminder'}
                            onPress={() => setShowAddReminderPicker((v) => !v)}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              paddingHorizontal: 10,
                              paddingVertical: 6,
                              borderRadius: 16,
                              borderWidth: 1,
                              borderStyle: 'dashed',
                              borderColor: showAddReminderPicker ? colors.primary : (colors.borderColor || '#888'),
                              backgroundColor: showAddReminderPicker ? `${colors.primary}14` : 'transparent',
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.primary }}>
                              + {t('Add another reminder') || 'Add another reminder'}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>

                      {showAddReminderPicker && (
                        <View
                          testID="additional_reminder_picker"
                          style={{
                            marginTop: 8,
                            padding: 8,
                            borderRadius: 12,
                            backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)',
                            flexDirection: 'row',
                            flexWrap: 'wrap',
                            gap: 6,
                          }}
                        >
                          {[
                            'At time of task',
                            '5 min before',
                            '10 min before',
                            '15 min before',
                            '30 min before',
                            '1 hr before',
                            '2 hr before',
                            '1 day before',
                            '2 days before',
                            '1 week before',
                            'Day of',
                            'Escalating Reminder',
                            'Nag Mode (Every 10 min)',
                            'custom',
                          ]
                            .filter((opt) => opt === 'custom' || (opt !== reminder && !additionalReminders.includes(opt)))
                            .map((opt) => (
                              <TouchableOpacity
                                key={opt}
                                testID={`additional_reminder_opt_${opt.replace(/\s+/g, '_').toLowerCase()}`}
                                accessible={true}
                                accessibilityRole="button"
                                accessibilityLabel={opt === 'custom' ? (t('Custom...') || 'Custom...') : (t(opt) || opt)}
                                onPress={() => handleAddAdditionalReminder(opt)}
                                style={{
                                  paddingHorizontal: 10,
                                  paddingVertical: 6,
                                  borderRadius: 10,
                                  backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#FFFFFF',
                                  borderWidth: 1,
                                  borderColor: colors.borderColor || 'rgba(0,0,0,0.1)',
                                }}
                              >
                                <Text style={{ fontSize: 12, fontWeight: '600', color: opt === 'custom' ? colors.primary : colors.textPrimary }}>
                                  {opt === 'custom' ? (t('Custom...') || 'Custom...') : (t(opt) || opt)}
                                </Text>
                              </TouchableOpacity>
                            ))}
                        </View>
                      )}
                    </View>
                  )}

                  {boards.length > 1 && (
                    <View style={{ marginBottom: 14 }}>
                      <CustomDropdown
                        label={t("Board")}
                        value={selectedBoardName}
                        options={boards.map(b => ({ label: b.name === 'Main' ? t('Main') : b.name, value: b.id }))}
                        onSelect={(val) => setSelectedBoardId(val)}
                        colors={colors}
                        customBtnStyle={{ height: 46, borderRadius: 12, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)', borderWidth: 0 }}
                      />
                    </View>
                  )}

                  <View style={{ marginBottom: 16 }}>
                    <Text style={[styles.label, { color: colors.textSecondary }]}>{t('Repeat')}</Text>
                    <TouchableOpacity
                      accessible={true}
                      accessibilityRole="button"
                      accessibilityLabel={`${t('Repeat') || 'Repeat'}: ${repeatConfig.preset === 'custom' ? (t('Custom...') || 'Custom...') : repeatConfig.preset === 'None' ? (t('None') || 'None') : (t(repeatConfig.preset) || repeatConfig.preset.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()))}`}
                      accessibilityHint={t('Opens repeat frequency options') || 'Opens repeat frequency options'}
                      style={[styles.dropdownLikeBtn, { borderWidth: 0, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)', height: 46, borderRadius: 12 }]}
                      onPress={() => setIsRepeatModalVisible(true)}
                    >
                      <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '500' }}>
                        {repeatConfig.preset === 'custom' ? t('Custom...') :
                          repeatConfig.preset === 'None' ? t('None') :
                            (t(repeatConfig.preset) || repeatConfig.preset.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase()))}
                      </Text>
                      <IconChevronDown color={colors.textSecondary} isCollapsed={true} />
                    </TouchableOpacity>
                  </View>

                  {repeatConfig.preset !== 'None' && (
                    <View style={[styles.repeatConfigBox, { borderWidth: 0, backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.02)', borderRadius: 12, marginBottom: 16, padding: 14 }]}>
                      <Text style={[styles.repeatConfigTitle, { color: colors.textSecondary }]}>{t('Repeat configuration')}</Text>
                      <View style={styles.twoColumnRow}>
                        <View style={styles.column}>
                          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 6 }]}>{t('From')}</Text>
                          <TouchableOpacity
                            accessible={true}
                            accessibilityRole="button"
                            accessibilityLabel={`${t('From') || 'From'}: ${repeatStartDate || selectedDate ? dayjs(repeatStartDate || selectedDate).format('MM/DD/YYYY') : (t('Select') || 'Select')}`}
                            accessibilityHint={t('Opens calendar to select start date') || 'Opens calendar to select start date'}
                            style={[styles.dateBtn, { borderWidth: 0, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)', height: 46, borderRadius: 10 }]}
                            onPress={() => { setDatePickerType('repeatStart'); setShowDatePicker(true); }}
                          >
                            <IconCalendar color={colors.textPrimary} />
                            <Text style={[styles.dateText, { color: colors.textPrimary }]} numberOfLines={1}>
                              {repeatStartDate || selectedDate ? dayjs(repeatStartDate || selectedDate).format('MM/DD/YYYY') : t('Select')}
                            </Text>
                          </TouchableOpacity>
                        </View>
                        <View style={styles.column}>
                          <Text style={[styles.label, { color: colors.textSecondary, marginTop: 6 }]}>{t('To')}</Text>
                          <TouchableOpacity
                            accessible={true}
                            accessibilityRole="button"
                            accessibilityLabel={`${t('To') || 'To'}: ${repeatEndDate ? dayjs(repeatEndDate).format('MM/DD/YYYY') : (t('Select') || 'Select')}`}
                            accessibilityHint={t('Opens calendar to select end date') || 'Opens calendar to select end date'}
                            style={[styles.dateBtn, { borderWidth: 0, backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)', height: 46, borderRadius: 10 }]}
                            onPress={() => { setDatePickerType('repeatEnd'); setShowDatePicker(true); }}
                          >
                            <IconCalendar color={colors.textPrimary} />
                            <Text style={[styles.dateText, { color: colors.textPrimary }]} numberOfLines={1}>
                              {repeatEndDate ? dayjs(repeatEndDate).format('MM/DD/YYYY') : t('Select')}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  )}

                  <View style={[styles.cardDivider, { backgroundColor: colors.borderColor }]} />

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 }}>
                    <View style={{ flex: 1, marginRight: 12 }}>
                      <Text style={{ color: colors.textPrimary, fontWeight: '600', fontSize: 14 }}>
                        {t('Play Reminder as Alarm')}
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                        {t('Use an alarm instead of a notification.')}
                      </Text>
                    </View>
                    <Switch
                      accessible={true}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: isAlarm }}
                      accessibilityLabel={t('Play Reminder as Alarm') || 'Play Reminder as Alarm'}
                      accessibilityHint={t('Use an alarm instead of a notification') || 'Use an alarm instead of a notification'}
                      value={isAlarm}
                      onValueChange={setIsAlarm}
                      trackColor={{ true: colors.primary, false: colors.borderColor }}
                    />
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 }}>
                    <View style={{ flex: 1, marginRight: 12 }}>
                      <Text style={{ color: colors.textPrimary, fontWeight: '600', fontSize: 14 }}>
                        {t('Keep notification all day')}
                      </Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                        {t('Cannot be closed until task is modified or completed')}
                      </Text>
                    </View>
                    <Switch
                      testID="keep_notification_all_day_switch"
                      accessible={true}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: keepNotificationAllDay }}
                      accessibilityLabel={t('Keep notification all day') || 'Keep notification all day'}
                      accessibilityHint={t('Cannot be closed until task is modified or completed') || 'Cannot be closed until task is modified or completed'}
                      value={keepNotificationAllDay}
                      onValueChange={setKeepNotificationAllDay}
                      trackColor={{ true: colors.primary, false: colors.borderColor }}
                    />
                  </View>
                </View>
              )}
            </View>

            {/* Notes & Attachments Card */}
            <View style={{ marginBottom: isVeryCompact ? 8 : (isCompact ? 10 : 12) }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginBottom: 4 }}>
                {t('Notes & attachments') || 'Notes & attachments'}
              </Text>

              <View style={{ borderWidth: 1, borderColor: colors.borderColor || '#E5E5EA', borderRadius: 14, paddingVertical: isVeryCompact ? 8 : 10, paddingHorizontal: 12, backgroundColor: colors.bgCard }}>
                <MemoizedNotesInput
                  ref={notesRef}
                  initialValue={notes}
                  onTextChange={setNotes}
                  disableSpellCheck={disableNotesSpellCheck}
                  placeholder={t("Add details") || t("Add notes...") || "Add details"}
                  placeholderTextColor={colors.textSecondary}
                  style={[styles.notesInput, { color: colors.textPrimary, borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: 0, minHeight: isVeryCompact ? 32 : (isCompact ? 38 : 48) }]}
                />

                {/* Inline Live Voice Recorder & Real-Time Speech-to-Text Panel */}
                {voiceRecordState !== 'idle' && (
                  <View
                    testID="voice_recorder_active_panel"
                    style={{
                      marginTop: 8,
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: isDark ? 'rgba(239,68,68,0.12)' : 'rgba(239,68,68,0.07)',
                      borderWidth: 1,
                      borderColor: isDark ? 'rgba(239,68,68,0.32)' : 'rgba(239,68,68,0.22)',
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
                        <Animated.View
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: 4.5,
                            backgroundColor: voiceRecordState === 'paused' ? '#F59E0B' : '#EF4444',
                            opacity: voiceRecordState === 'paused' ? 1 : recPulseAnim,
                          }}
                        />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textPrimary }} numberOfLines={1}>
                          {voiceRecordState === 'paused'
                            ? (t('Recording paused') || 'Recording paused')
                            : (t('Recording voice note...') || 'Recording voice note...')}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#EF4444', fontVariant: ['tabular-nums'] }}>
                        {formatVoiceDuration(voiceRecordDurationMs)}
                      </Text>
                    </View>

                    {/* 36-Bar Live Animated Waveform Visualizer */}
                    <View style={{ height: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 2, paddingHorizontal: 2 }}>
                      {voiceWaveformBars.map((lvl, idx) => {
                        const barHeight = Math.max(4, Math.round((Number(lvl) || 0.12) * 32));
                        return (
                          <View
                            key={`rec_bar_${idx}`}
                            style={{
                              flex: 1,
                              height: barHeight,
                              borderRadius: 2,
                              backgroundColor: voiceRecordState === 'paused' ? '#F59E0B' : '#EF4444',
                              opacity: 0.45 + 0.55 * (idx / Math.max(1, voiceWaveformBars.length)),
                            }}
                          />
                        );
                      })}
                    </View>

                    {Boolean(voiceLiveTranscript) && (
                      <Text style={{ fontSize: 11, fontStyle: 'italic', color: colors.textSecondary }} numberOfLines={2}>
                        “{voiceLiveTranscript}”
                      </Text>
                    )}

                    {/* Recorder Controls: Cancel, Pause/Resume, Save */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
                      <TouchableOpacity accessibilityRole="button"
                        testID="voice_record_cancel_btn"
                        onPress={handleCancelVoiceRecording}
                        activeOpacity={0.75}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          paddingVertical: 6,
                          paddingHorizontal: 10,
                          borderRadius: 8,
                          backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
                        }}
                      >
                        <IconClose color={colors.textSecondary} size={14} />
                        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                          {t('Cancel') || 'Cancel'}
                        </Text>
                      </TouchableOpacity>

                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <TouchableOpacity accessibilityRole="button"
                          testID="voice_record_pause_btn"
                          onPress={handleTogglePauseVoiceRecording}
                          activeOpacity={0.75}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 5,
                            paddingVertical: 6,
                            paddingHorizontal: 11,
                            borderRadius: 8,
                            backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.07)',
                          }}
                        >
                          {voiceRecordState === 'paused' ? (
                            <IconPlay color={colors.textPrimary} size={13} />
                          ) : (
                            <IconPause color={colors.textPrimary} size={13} />
                          )}
                          <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textPrimary }}>
                            {voiceRecordState === 'paused' ? (t('Resume') || 'Resume') : (t('Pause') || 'Pause')}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity accessibilityRole="button"
                          testID="voice_record_save_btn"
                          onPress={handleSaveVoiceRecording}
                          activeOpacity={0.8}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 5,
                            paddingVertical: 6,
                            paddingHorizontal: 12,
                            borderRadius: 8,
                            backgroundColor: '#10B981',
                          }}
                        >
                          <IconCheck color="#FFFFFF" />
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>
                            {t('Save voice') || 'Save voice'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                )}

                {/* Saved Voice Note Attachments (Playable Waveform Cards inside Notes block) */}
                {attachments.some(att => att.type === 'audio' || att.mimeType?.startsWith('audio/')) && (
                  <View style={{ marginTop: 8, gap: 8 }}>
                    {attachments
                      .filter(att => att.type === 'audio' || att.mimeType?.startsWith('audio/'))
                      .map((att) => {
                        const isPlayingThis = playingAudioId === att.id;
                        const bars = Array.isArray(att.waveform) && att.waveform.length > 0
                          ? att.waveform
                          : downsampleWaveform([], DEFAULT_WAVEFORM_BARS);
                        const totalMs = Math.max(500, Number(isPlayingThis ? (audioPlaybackDurMs || att.durationMs) : att.durationMs) || 1000);
                        const currentMs = isPlayingThis ? audioPlaybackPosMs : 0;
                        const progressRatio = Math.max(0, Math.min(1, currentMs / totalMs));

                        return (
                          <View
                            key={att.id}
                            testID={`voice_attachment_card_${att.id}`}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              paddingVertical: 8,
                              paddingHorizontal: 10,
                              borderRadius: 12,
                              backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.035)',
                              borderWidth: 1,
                              borderColor: isPlayingThis ? colors.primary : (colors.borderColor || '#E5E5EA'),
                              gap: 10,
                            }}
                          >
                            {/* Play / Pause Button */}
                            <TouchableOpacity
                              onPress={() => handleTogglePlayAudio(att)}
                              activeOpacity={0.8}
                              accessible={true}
                              accessibilityRole="button"
                              accessibilityLabel={isPlayingThis ? (t('Pause voice note') || 'Pause voice note') : (t('Play voice note') || 'Play voice note')}
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 17,
                                backgroundColor: colors.primary,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              {isPlayingThis ? (
                                <IconPause color={colors.textInverse || '#FFFFFF'} size={15} />
                              ) : (
                                <IconPlay color={colors.textInverse || '#FFFFFF'} size={15} />
                              )}
                            </TouchableOpacity>

                            {/* Interactive Waveform Scrubber & Metadata */}
                            <View style={{ flex: 1, gap: 4 }}>
                              <View style={{ height: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
                                {bars.map((lvl, bIdx) => {
                                  const barProgress = bIdx / Math.max(1, bars.length);
                                  const isPlayed = isPlayingThis && barProgress <= progressRatio;
                                  const h = Math.max(4, Math.round((Number(lvl) || 0.15) * 22));
                                  return (
                                    <TouchableOpacity accessibilityRole="button"
                                      key={`${att.id}_bar_${bIdx}`}
                                      activeOpacity={0.7}
                                      onPress={() => handleSeekAudio(att, bIdx, bars.length)}
                                      style={{ flex: 1, height: 24, justifyContent: 'center', alignItems: 'center' }}
                                    >
                                      <View
                                        style={{
                                          width: '100%',
                                          height: h,
                                          borderRadius: 1.5,
                                          backgroundColor: isPlayed
                                            ? colors.primary
                                            : (isDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.24)'),
                                        }}
                                      />
                                    </TouchableOpacity>
                                  );
                                })}
                              </View>

                              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textSecondary, fontVariant: ['tabular-nums'] }}>
                                  {isPlayingThis
                                    ? `${formatVoiceDuration(currentMs)} / ${formatVoiceDuration(totalMs)}`
                                    : `${formatVoiceDuration(totalMs)} · ${t('Voice note') || 'Voice note'}`}
                                </Text>

                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                  {Boolean(att.transcript) && (
                                    <TouchableOpacity accessibilityRole="button"
                                      onPress={() => {
                                        if (notesRef.current?.appendText) {
                                          notesRef.current.appendText(att.transcript);
                                        }
                                        HapticHelper.trigger('selection');
                                      }}
                                      style={{
                                        paddingHorizontal: 6,
                                        paddingVertical: 2,
                                        borderRadius: 6,
                                        backgroundColor: hexToRgba(colors.primary, 0.14),
                                      }}
                                    >
                                      <Text style={{ fontSize: 10, fontWeight: '700', color: colors.primary }}>
                                        + {t('Transcript') || 'Transcript'}
                                      </Text>
                                    </TouchableOpacity>
                                  )}

                                  <TouchableOpacity accessibilityRole="button"
                                    onPress={handleCycleAudioSpeed}
                                    style={{
                                      paddingHorizontal: 6,
                                      paddingVertical: 2,
                                      borderRadius: 6,
                                      backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)',
                                    }}
                                  >
                                    <Text style={{ fontSize: 10, fontWeight: '700', color: colors.textPrimary }}>
                                      {audioPlaybackRate}x
                                    </Text>
                                  </TouchableOpacity>
                                </View>
                              </View>
                            </View>

                            {/* Delete Voice Attachment Button */}
                            <TouchableOpacity
                              onPress={() => removeAttachment(att.id)}
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              accessible={true}
                              accessibilityRole="button"
                              accessibilityLabel={`${t('Remove voice note') || 'Remove voice note'}`}
                              style={{
                                width: 24,
                                height: 24,
                                borderRadius: 12,
                                backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.07)',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <IconClose color={colors.textSecondary} size={14} />
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                  </View>
                )}

                {/* Image & Document Attachments Scroll */}
                {/* {attachments.some(att => att.type !== 'audio' && !att.mimeType?.startsWith('audio/')) && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.attachmentsScroll}>
                    {attachments
                      .filter(att => att.type !== 'audio' && !att.mimeType?.startsWith('audio/'))
                      .map(att => (
                        <View key={att.id} style={styles.attachmentItem}>
                          {att.type === 'image' ? (
                            <TouchableOpacity accessibilityRole="button"
                              onPress={() => setSelectedFullscreenImage(att.uri)}
                              activeOpacity={0.8}
                              accessible={true}
                              accessibilityRole="button"
                              accessibilityLabel={`${t('View image attachment') || 'View image attachment'}`}
                              accessibilityHint={t('Double tap to view full screen') || 'Double tap to view full screen'}
                            >
                              <Image source={{ uri: att.uri }} style={styles.attachmentThumb} />
                            </TouchableOpacity>
                          ) : (
                            <TouchableOpacity accessibilityRole="button"
                              onPress={() => openDocument(att.uri, att.mimeType)}
                              activeOpacity={0.8}
                              accessible={true}
                              accessibilityRole="button"
                              accessibilityLabel={`${t('Open document') || 'Open document'}: ${att.name || 'File'}`}
                              accessibilityHint={t('Double tap to view document') || 'Double tap to view document'}
                            >
                              <View style={[styles.attachmentThumb, { backgroundColor: colors.bgMain, justifyContent: 'center', alignItems: 'center', borderColor: colors.borderColor, borderWidth: 1 }]}>
                                <IconFile color={colors.primary} />
                                <Text style={{ color: colors.textSecondary, fontSize: 10, marginTop: 4, textAlign: 'center', paddingHorizontal: 2 }} numberOfLines={1}>{att.name}</Text>
                              </View>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity accessibilityRole="button"
                            style={styles.attachmentRemoveBtn}
                            onPress={() => removeAttachment(att.id)}
                            accessible={true}
                            accessibilityRole="button"
                            accessibilityLabel={`${t('Remove attachment') || 'Remove attachment'}: ${att.name || 'Image'}`}
                            accessibilityHint={t('Deletes this attachment from task') || 'Deletes this attachment from task'}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <IconClose color="#fff" />
                          </TouchableOpacity>
                        </View>
                      ))}
                  </ScrollView>
                )} */}


                {attachments.some(
                  att => att.type !== 'audio' && !att.mimeType?.startsWith('audio/')
                ) && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={styles.attachmentsScroll}
                    >
                      {attachments
                        .filter(
                          att => att.type !== 'audio' && !att.mimeType?.startsWith('audio/')
                        )
                        .map(att => (
                          <View key={att.id} style={styles.attachmentItem}>
                            {att.type === 'image' ? (
                              <TouchableOpacity
                                onPress={() => setSelectedFullscreenImage(att.uri)}
                                activeOpacity={0.8}
                                accessible={true}
                                accessibilityRole="button"
                                accessibilityLabel={t('View image attachment') || 'View image attachment'}
                                accessibilityHint={t('Double tap to view full screen') || 'Double tap to view full screen'}
                              >
                                <Image
                                  source={{ uri: att.uri }}
                                  style={styles.attachmentThumb}
                                />
                              </TouchableOpacity>
                            ) : (
                              <TouchableOpacity
                                onPress={() => openDocument(att.uri, att.mimeType)}
                                activeOpacity={0.8}
                                accessible={true}
                                accessibilityRole="button"
                                accessibilityLabel={`${t('Open document') || 'Open document'}: ${att.name || 'File'}`}
                                accessibilityHint={t('Double tap to view document') || 'Double tap to view document'}
                              >
                                <View
                                  style={[
                                    styles.attachmentThumb,
                                    {
                                      backgroundColor: colors.bgMain,
                                      justifyContent: 'center',
                                      alignItems: 'center',
                                      borderColor: colors.borderColor,
                                      borderWidth: 1,
                                    },
                                  ]}
                                >
                                  <IconFile color={colors.primary} />
                                  <Text
                                    style={{
                                      color: colors.textSecondary,
                                      fontSize: 10,
                                      marginTop: 4,
                                      textAlign: 'center',
                                      paddingHorizontal: 2,
                                    }}
                                    numberOfLines={1}
                                  >
                                    {att.name}
                                  </Text>
                                </View>
                              </TouchableOpacity>
                            )}

                            <TouchableOpacity
                              style={styles.attachmentRemoveBtn}
                              onPress={() => removeAttachment(att.id)}
                              accessible={true}
                              accessibilityRole="button"
                              accessibilityLabel={`${t('Remove attachment') || 'Remove attachment'}: ${att.name || 'Image'}`}
                              accessibilityHint={t('Deletes this attachment from task') || 'Deletes this attachment from task'}
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                              <IconClose color="#fff" />
                            </TouchableOpacity>
                          </View>
                        ))}
                    </ScrollView>
                  )}

                {/* Bottom Action Footer: Add attachment (plus active dictation stop chip when dictating) */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: isVeryCompact ? 6 : 8, flexWrap: 'wrap', gap: 8 }}>
                  <TouchableOpacity
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={t('Add attachment') || 'Add attachment'}
                    accessibilityHint={t('Opens camera, photo gallery, voice recorder, or file picker') || 'Opens camera, photo gallery, voice recorder, or file picker'}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 0, backgroundColor: 'transparent', outlineStyle: 'none' }}
                    onPress={handleOpenAttachmentOptions}
                  >
                    <Svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <Path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                    </Svg>
                    <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '600' }}>
                      {t('Add attachment') || 'Add attachment'}
                    </Text>
                  </TouchableOpacity>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {hasSecondaryDictationLang && (
                      <TouchableOpacity
                        testID="dictation_lang_toggle_btn"
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityLabel={`${t('Switch dictation language') || 'Switch dictation language'}: ${effectiveDictationLangCode.toUpperCase()}`}
                        onPress={handleSwitchDictationLanguage}
                        activeOpacity={0.75}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                          paddingVertical: 4,
                          paddingHorizontal: 9,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: isDictatingOnly ? '#EF4444' : colors.borderColor,
                          backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)',
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: activeDictationLangMode === 'primary' ? '800' : '500', color: activeDictationLangMode === 'primary' ? colors.primary : colors.textSecondary }}>
                          {primaryDictationLangCode.toUpperCase()}
                        </Text>
                        <Text style={{ fontSize: 10, color: colors.textSecondary }}>⇄</Text>
                        <Text style={{ fontSize: 11, fontWeight: activeDictationLangMode === 'secondary' ? '800' : '500', color: activeDictationLangMode === 'secondary' ? colors.primary : colors.textSecondary }}>
                          {secondaryDictationLangCode.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {isDictatingOnly && (
                      <TouchableOpacity
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityLabel={t('Stop dictation') || 'Stop dictation'}
                        onPress={handleToggleDictation}
                        activeOpacity={0.75}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          paddingVertical: 5,
                          paddingHorizontal: 10,
                          borderRadius: 10,
                          backgroundColor: '#EF4444',
                        }}
                      >
                        <IconMic color="#FFFFFF" size={14} />
                        <Text style={{ fontSize: 12, fontWeight: '600', color: '#FFFFFF' }}>
                          {t('Stop dictation') || 'Stop dictation'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>
            </View>

            {/* Section: Subtasks */}
            <View style={{ marginBottom: isVeryCompact ? 6 : (isCompact ? 8 : 10) }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                  {t('Subtasks') || 'Subtasks'}
                </Text>
                <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                  {subtasks.length}
                </Text>
              </View>

              {subtasks.length > 0 && (
                <View style={{ marginBottom: 6 }}>
                  {subtasks.map((subtask) => (
                    <View
                      key={subtask.id}
                      style={[styles.subtaskPillRow, { borderWidth: 0, backgroundColor: 'transparent' }]}
                    >
                      <TouchableOpacity
                        accessible={true}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: subtask.completed }}
                        accessibilityLabel={subtask.completed ? (t('Mark subtask as incomplete') || 'Mark subtask as incomplete') : (t('Mark subtask as complete') || 'Mark subtask as complete')}
                        accessibilityHint={subtask.text}
                        onPress={() => {
                          const next = !subtask.completed;
                          A11yHelper.announce(next ? (t('Subtask completed') || 'Subtask completed') : (t('Subtask uncompleted') || 'Subtask uncompleted'));
                          toggleSubtask(subtask.id);
                        }}
                        style={styles.subtaskCheckBtn}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        {subtask.completed ? <IconCheckCircle color={colors.primary} size={20} /> : <IconCircle color={colors.textSecondary} size={20} />}
                      </TouchableOpacity>
                      <TextInput
                        accessible={true}
                        accessibilityRole="text"
                        accessibilityLabel={t('Subtask text') || 'Subtask text'}
                        accessibilityHint={t('Type subtask description') || 'Type subtask description'}
                        style={[
                          styles.subtaskTextInput,
                          { color: colors.textPrimary, borderWidth: 0, backgroundColor: 'transparent' },
                          subtask.completed && { textDecorationLine: 'line-through', opacity: 0.5 }
                        ]}
                        value={subtask.text}
                        onChangeText={(text) => updateSubtask(subtask.id, text)}
                        placeholder={t("Subtask...")}
                        placeholderTextColor={colors.textSecondary}
                        blurOnSubmit={true}
                      />
                      <TouchableOpacity
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityLabel={t('Delete subtask') || 'Delete subtask'}
                        accessibilityHint={subtask.text}
                        onPress={() => removeSubtask(subtask.id)}
                        style={styles.subtaskDeleteBtn}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <IconClose color={colors.textSecondary} size={18} />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              <TouchableOpacity
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('Add subtask') || 'Add subtask'}
                accessibilityHint={t('Creates a new checklist item') || 'Creates a new checklist item'}
                style={{ height: isVeryCompact ? 36 : (isCompact ? 40 : 42), borderRadius: 12, backgroundColor: isDark ? 'rgba(93, 69, 219, 0.22)' : 'rgba(93, 69, 219, 0.10)', justifyContent: 'center', alignItems: 'center', borderWidth: 0, outlineStyle: 'none' }}
                onPress={addSubtask}
              >
                <Text style={{ color: colors.primary, fontSize: 13, fontWeight: '700' }}>
                  + {t('Add subtask') || 'Add subtask'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Bottom Actions */}
          <View style={{ marginTop: isVeryCompact ? 6 : 10, marginBottom: 4 }}>
            <Animated.View style={{ transform: [{ scale: saveBtnScaleAnim }] }}>
              <TouchableOpacity
                testID="task_details_save_btn_bottom"
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={isSaving ? (t('Saved') || 'Saved') : (t('Save changes') || 'Save changes')}
                accessibilityHint={t('Saves all changes made to this task') || 'Saves all changes made to this task'}
                onPress={handleSave}
                disabled={isSaving}
                style={[
                  styles.saveBtnFull,
                  {
                    backgroundColor: isSaving ? '#10B981' : colors.primary,
                    height: isVeryCompact ? 42 : (isCompact ? 46 : 48),
                    borderRadius: 24,
                    justifyContent: 'center',
                    alignItems: 'center',
                    borderWidth: 0,
                    outlineStyle: 'none',
                  },
                ]}
                activeOpacity={0.85}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <IconCheck color="#ffffff" />
                  <Text style={[styles.saveBtnText, { color: '#ffffff', fontSize: 15, fontWeight: '700' }]}>
                    {isSaving ? (t('Saved') || 'Saved') : (t('Save changes') || 'Save changes')}
                  </Text>
                </View>
              </TouchableOpacity>
            </Animated.View>

            <TouchableOpacity
              testID="task_details_delete_btn_bottom"
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={t('Delete task') || 'Delete task'}
              accessibilityHint={t('Permanently deletes this task') || 'Permanently deletes this task'}
              onPress={handleDelete}
              style={[styles.deleteLink, { marginTop: isVeryCompact ? 4 : 6, marginBottom: 0, paddingVertical: isVeryCompact ? 4 : 6, borderWidth: 0, backgroundColor: 'transparent', outlineStyle: 'none' }]}
              activeOpacity={0.7}
            >
              <IconTrash color={colors.danger || '#f87171'} />
              <Text style={[styles.deleteLinkText, { color: colors.danger || '#f87171', fontSize: 13, fontWeight: '600', marginLeft: 6 }]}>
                {t('Delete task') || 'Delete task'}
              </Text>
            </TouchableOpacity>
          </View>

        </ScrollView>

        <ConfirmModal
          isVisible={confirmConfig.isVisible}
          inline={true}
          title={confirmConfig.title}
          message={confirmConfig.message}
          confirmText={confirmConfig.confirmText}
          cancelText={confirmConfig.cancelText || t('Cancel')}
          hideCancel={confirmConfig.hideCancel}
          isDestructive={confirmConfig.isDestructive}
          secondaryIsDestructive={confirmConfig.secondaryIsDestructive}
          secondaryConfirmText={confirmConfig.secondaryConfirmText}
          onSecondaryConfirm={confirmConfig.onSecondaryConfirm}
          onCancel={() => setConfirmConfig(prev => ({ ...prev, isVisible: false }))}
          onConfirm={confirmConfig.onConfirm}
        />

        <PremiumModal
          isVisible={isPremiumModalVisible}
          onClose={() => setPremiumModalVisible(false)}
          featureName={premiumFeatureName}
        />

        {Boolean(isAttachmentOptionsVisible) && (
          <View style={[StyleSheet.absoluteFillObject, styles.calendarOverlay, { zIndex: 99999, elevation: 99999 }]}>
            <TouchableOpacity
              activeOpacity={1}
              style={StyleSheet.absoluteFill}
              onPress={() => setAttachmentOptionsVisible(false)}
              accessible={true}
              accessibilityRole={Platform.OS === 'web' ? undefined : 'button'}
              accessibilityLabel={t('Close overlay') || 'Close overlay'}
            />
            <View
              style={[
                styles.calendarContainer,
                {
                  backgroundColor: colors.bgCard,
                  maxWidth: 360,
                  width: '90%',
                  padding: 18,
                  borderRadius: 20,
                  zIndex: 1,
                }
              ]}
            >
              <Text
                accessibilityRole="header"
                style={{ fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginBottom: 4 }}
              >
                {t('Add Attachment') || 'Add Attachment'}
              </Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, marginBottom: 14 }}>
                {t('Choose an attachment type:') || 'Choose an attachment type:'}
              </Text>

              <TouchableOpacity
                activeOpacity={0.75}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('Take Photo') || 'Take Photo'}
                accessibilityHint={t('Opens camera to capture an image') || 'Opens camera to capture an image'}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                  marginBottom: 8,
                  gap: 12,
                }}
                onPress={() => {
                  setAttachmentOptionsVisible(false);
                  setTimeout(() => launchCamera(), 150);
                }}
              >
                <IconCamera color={colors.primary} />
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.textPrimary }}>
                  {t('Take Photo') || 'Take Photo'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('Choose Image') || t('Choose from Gallery') || 'Choose Image'}
                accessibilityHint={t('Opens photo gallery') || 'Opens photo gallery'}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                  marginBottom: 8,
                  gap: 12,
                }}
                onPress={() => {
                  setAttachmentOptionsVisible(false);
                  setTimeout(() => launchImageLibrary(), 150);
                }}
              >
                <IconImage color={colors.primary} />
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.textPrimary }}>
                  {t('Choose Image') || t('Choose from Gallery') || 'Choose Image'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.75}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('Attach File') || t('Attach Document') || 'Attach File'}
                accessibilityHint={t('Opens document file browser') || 'Opens document file browser'}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                  marginBottom: 8,
                  gap: 12,
                }}
                onPress={() => {
                  setAttachmentOptionsVisible(false);
                  setTimeout(() => pickDocument(), 150);
                }}
              >
                <IconFile color={colors.primary} />
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.textPrimary }}>
                  {t('Attach File') || t('Attach Document') || 'Attach File'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="record_voice_note_btn"
                activeOpacity={0.75}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('Record Voice Note') || 'Record Voice Note'}
                accessibilityHint={t('Records a voice note attachment') || 'Records a voice note attachment'}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                  marginBottom: 8,
                  gap: 12,
                }}
                onPress={() => {
                  setAttachmentOptionsVisible(false);
                  setTimeout(() => handleStartVoiceRecording(), 120);
                }}
              >
                <IconMic color={colors.primary} size={20} />
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.textPrimary }}>
                  {t('Record Voice Note') || 'Record Voice Note'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="dictate_to_notes_btn"
                activeOpacity={0.75}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={isDictatingOnly ? (t('Stop Dictation') || 'Stop Dictation') : (t('Dictate to Notes') || 'Dictate to Notes')}
                accessibilityHint={t('Transcribes your speech directly into task notes') || 'Transcribes your speech directly into task notes'}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  backgroundColor: isDictatingOnly
                    ? 'rgba(239,68,68,0.14)'
                    : (isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)'),
                  marginBottom: 12,
                  gap: 12,
                }}
                onPress={() => {
                  setAttachmentOptionsVisible(false);
                  setTimeout(() => handleToggleDictation(), 120);
                }}
              >
                <IconMic color={isDictatingOnly ? '#EF4444' : colors.primary} size={20} />
                <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: isDictatingOnly ? '#EF4444' : colors.textPrimary }}>
                  {isDictatingOnly ? (t('Stop Dictation') || 'Stop Dictation') : (t('Dictate to Notes') || 'Dictate to Notes')}
                </Text>
                {hasSecondaryDictationLang && (
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 8,
                      backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)',
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>
                      {effectiveDictationLangCode.toUpperCase()}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.7}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('Cancel') || 'Cancel'}
                style={{ alignItems: 'center', paddingVertical: 8 }}
                onPress={() => setAttachmentOptionsVisible(false)}
              >
                <Text style={{ fontSize: 14, fontWeight: '600', color: colors.textSecondary }}>
                  {t('Cancel') || 'Cancel'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {Boolean(showDatePicker) && (
          <View style={[StyleSheet.absoluteFillObject, styles.calendarOverlay, { zIndex: 99998, elevation: 99998 }]}>
            <TouchableOpacity accessibilityRole="button"
              activeOpacity={1}
              style={StyleSheet.absoluteFill}
              onPress={() => setShowDatePicker(false)}
            />
            <View style={[styles.calendarContainer, { backgroundColor: colors.bgCard, zIndex: 1 }]}>
              {(() => {
                const activeCalendarDate = getValidDateString(
                  datePickerType === 'due'
                    ? selectedDate
                    : datePickerType === 'repeatStart'
                      ? (repeatStartDate || selectedDate)
                      : (repeatEndDate || repeatStartDate || selectedDate)
                );
                return (
                  <Calendar
                    key={`${activeCalendarDate}-${i18n.language}`}
                    markingType={'custom'}
                    firstDay={getFirstDayOfWeek(i18n.language)}
                    current={activeCalendarDate}
                    onDayPress={(day) => handleDateSelect(day.dateString)}
                    markedDates={getCalendarMarkedDates()}
                    enableSwipeMonths={true}
                    renderHeader={(date) => {
                      const dateObj = parseCalendarHeaderDate(date, activeCalendarDate);
                      const monthStr = dateObj.format('MMMM YYYY');
                      return (
                        <TouchableOpacity
                          accessible={true}
                          accessibilityRole="button"
                          accessibilityLabel={`Select month and year`}
                          style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, backgroundColor: cardBgNested }}
                          onPress={() => setYearPickerVisible(true)}
                        >
                          <Text style={{ fontSize: 16, fontWeight: 'bold', color: colors.textPrimary, marginRight: 6 }}>
                            {monthStr}
                          </Text>
                          <Text style={{ fontSize: 12, color: colors.primary }}>▼</Text>
                        </TouchableOpacity>
                      );
                    }}
                    theme={{
                      backgroundColor: colors.bgCard,
                      calendarBackground: colors.bgCard,
                      textSectionTitleColor: colors.textSecondary,
                      selectedDayBackgroundColor: colors.primary,
                      selectedDayTextColor: colors.textInverse,
                      todayTextColor: colors.primary,
                      dayTextColor: colors.textPrimary,
                      textDisabledColor: colors.surfaceContainerHigh,
                      dotColor: colors.primary,
                      selectedDotColor: colors.textInverse,
                      arrowColor: colors.textPrimary,
                      monthTextColor: colors.textPrimary,
                      indicatorColor: colors.primary,
                      textDayFontWeight: '600',
                      todayButtonFontWeight: 'bold',
                      textMonthFontWeight: 'bold',
                      textDayHeaderFontWeight: '600',
                      textDayFontSize: 14,
                      textMonthFontSize: 16,
                      textDayHeaderFontSize: 12,
                      'stylesheet.calendar.header': {
                        header: {
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          paddingLeft: 10,
                          paddingRight: 10,
                          marginTop: 6,
                          alignItems: 'center'
                        }
                      }
                    }}
                  />
                );
              })()}
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 15, paddingRight: 10 }}>
                <TouchableOpacity accessibilityRole="button"
                  style={{ padding: 10, paddingHorizontal: 20 }}
                  onPress={() => setShowDatePicker(false)}
                >
                  <Text style={{ color: colors.primary, fontWeight: 'bold' }}>{t('Cancel')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        <YearPickerModal
          isVisible={isYearPickerVisible}
          inline={true}
          onClose={() => setYearPickerVisible(false)}
          currentYear={dayjs(
            datePickerType === 'due'
              ? (selectedDate || dayjs().format('YYYY-MM-DD'))
              : datePickerType === 'repeatStart'
                ? (repeatStartDate || selectedDate || dayjs().format('YYYY-MM-DD'))
                : (repeatEndDate || repeatStartDate || selectedDate || dayjs().format('YYYY-MM-DD'))
          ).year()}
          currentMonth={dayjs(
            datePickerType === 'due'
              ? (selectedDate || dayjs().format('YYYY-MM-DD'))
              : datePickerType === 'repeatStart'
                ? (repeatStartDate || selectedDate || dayjs().format('YYYY-MM-DD'))
                : (repeatEndDate || repeatStartDate || selectedDate || dayjs().format('YYYY-MM-DD'))
          ).month()}
          onSelectYear={(year) => {
            if (datePickerType === 'due') {
              const newDate = dayjs(selectedDate || dayjs()).year(year).format('YYYY-MM-DD');
              setSelectedDate(newDate);
              if (!repeatStartDate) {
                setRepeatStartDate(newDate);
              }
              if (repeatEndDate && !dayjs(repeatEndDate).isAfter(dayjs(newDate))) {
                setRepeatEndDate(dayjs(newDate).add(1, 'year').format('YYYY-MM-DD'));
              }
            } else if (datePickerType === 'repeatStart') {
              const newDate = dayjs(repeatStartDate || selectedDate || dayjs()).year(year).format('YYYY-MM-DD');
              setRepeatStartDate(newDate);
              if (repeatEndDate && !dayjs(repeatEndDate).isAfter(dayjs(newDate))) {
                setRepeatEndDate(dayjs(newDate).add(1, 'year').format('YYYY-MM-DD'));
              }
            } else if (datePickerType === 'repeatEnd') {
              const newDate = dayjs(repeatEndDate || repeatStartDate || selectedDate || dayjs()).year(year).format('YYYY-MM-DD');
              setRepeatEndDate(newDate);
            }
          }}
          onSelectMonthYear={(year, month) => {
            if (datePickerType === 'due') {
              const newDate = dayjs(selectedDate || dayjs()).year(year).month(month).format('YYYY-MM-DD');
              setSelectedDate(newDate);
              if (!repeatStartDate) {
                setRepeatStartDate(newDate);
              }
              if (repeatEndDate && !dayjs(repeatEndDate).isAfter(dayjs(newDate))) {
                setRepeatEndDate(dayjs(newDate).add(1, 'year').format('YYYY-MM-DD'));
              }
            } else if (datePickerType === 'repeatStart') {
              const newDate = dayjs(repeatStartDate || selectedDate || dayjs()).year(year).month(month).format('YYYY-MM-DD');
              setRepeatStartDate(newDate);
              if (repeatEndDate && !dayjs(repeatEndDate).isAfter(dayjs(newDate))) {
                setRepeatEndDate(dayjs(newDate).add(1, 'year').format('YYYY-MM-DD'));
              }
            } else if (datePickerType === 'repeatEnd') {
              const newDate = dayjs(repeatEndDate || repeatStartDate || selectedDate || dayjs()).year(year).month(month).format('YYYY-MM-DD');
              setRepeatEndDate(newDate);
            }
          }}
          colors={colors}
        />

        {selectedFullscreenImage && (
          <View style={[StyleSheet.absoluteFillObject, styles.fullscreenImageOverlay, { zIndex: 999999, elevation: 999999 }]}>
            <View style={styles.fullscreenImageContainer}>
              <View style={styles.fullscreenImageTopBar}>
                <TouchableOpacity
                  style={styles.fullscreenActionButton}
                  onPress={() => openDocument(selectedFullscreenImage, 'image/jpeg')}
                  activeOpacity={0.8}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={t('Open full image') || 'Open full image'}
                  accessibilityHint={t('Open screenshot with external viewer or share') || 'Open screenshot with external viewer or share'}
                >
                  <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <Path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <Polyline points="15 3 21 3 21 9" />
                    <Line x1="10" y1="14" x2="21" y2="3" />
                  </Svg>
                  <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600', marginLeft: 8 }}>
                    {t('Open full image') || 'Open full image'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.fullscreenImageClose}
                  onPress={() => setSelectedFullscreenImage(null)}
                  activeOpacity={0.8}
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={t('Close full screen view') || 'Close full screen view'}
                >
                  <IconClose color="#fff" />
                </TouchableOpacity>
              </View>

              <Image
                source={{ uri: selectedFullscreenImage }}
                style={styles.fullscreenImage}
                resizeMode="contain"
              />
            </View>
          </View>
        )}
        <CustomRepeatModal
          isVisible={isRepeatModalVisible}
          inline={true}
          onClose={() => setIsRepeatModalVisible(false)}
          initialConfig={repeatConfig}
          onSave={(newConfig) => {
            setRepeatConfig(newConfig);
            if (newConfig && newConfig.preset && newConfig.preset !== 'None') {
              const currentStart = selectedDate || repeatStartDate || dayjs().format('YYYY-MM-DD');
              setRepeatStartDate(currentStart);
              if (!repeatEndDate || !dayjs(repeatEndDate).isAfter(dayjs(currentStart))) {
                setRepeatEndDate(dayjs(currentStart).add(1, 'year').format('YYYY-MM-DD'));
              }
            }
          }}
        />
        <CustomReminderModal
          isVisible={isCustomReminderModalVisible}
          inline={true}
          initialValue={customReminderTarget === 'additional' ? '1 hr before' : reminder}
          onClose={() => {
            setIsCustomReminderModalVisible(false);
            setCustomReminderTarget('primary');
          }}
          onSave={handleCustomReminderSave}
        />
        {showTimePicker && (
          <CustomTimePicker
            visible={showTimePicker}
            inline={true}
            value={selectedTime}
            colors={colors}
            isDark={isDark}
            onClose={() => setShowTimePicker(false)}
            onSave={(newTime) => {
              setSelectedTime(newTime);
              if (newTime && (!reminder || reminder === 'None')) {
                const autoReminder = resolveEffectiveDefaultReminder(
                  themeState,
                  selectedBoardId,
                  { whenSelectingTime: true }
                );
                if (autoReminder && autoReminder !== 'None') {
                  setReminder(autoReminder);
                }
              }
              setShowTimePicker(false);
            }}
          />
        )}

        {/* Quick Currency Selector Overlay */}
        {Boolean(showCurrencyModal) && (
          <View style={[StyleSheet.absoluteFillObject, styles.calendarOverlay, { zIndex: 99999, elevation: 99999 }]}>
            <TouchableOpacity accessibilityRole="button"
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setShowCurrencyModal(false)}
            />
            <View
              style={{
                width: '88%',
                maxWidth: 380,
                backgroundColor: colors.bgCard || '#FFFFFF',
                borderRadius: 18,
                padding: 16,
                borderWidth: 1,
                borderColor: colors.borderColor || '#E5E7EB',
                elevation: 10,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.15,
                shadowRadius: 12,
                alignSelf: 'center',
                zIndex: 1,
              }}
              onStartShouldSetResponder={() => true}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ fontSize: 16, fontWeight: 'bold', color: colors.textPrimary }}>
                  {t('Currency') || 'Currency'}
                </Text>
                <TouchableOpacity accessibilityRole="button"
                  onPress={() => setShowCurrencyModal(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{ padding: 4 }}
                >
                  <Text style={{ fontSize: 16, color: colors.textSecondary, fontWeight: 'bold' }}>✕</Text>
                </TouchableOpacity>
              </View>

              <TextInput accessibilityLabel={t('Type currency code e.g. USD, EUR, $') || 'USD, EUR, RUB, $...'}
                style={{
                  backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)',
                  borderWidth: 1,
                  borderColor: colors.borderColor || '#E5E7EB',
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  fontSize: 14,
                  fontWeight: '600',
                  color: colors.textPrimary,
                  marginBottom: 12,
                }}
                placeholder={t('Type currency code e.g. USD, EUR, $') || 'USD, EUR, RUB, $...'}
                placeholderTextColor={colors.textSecondary}
                autoCapitalize="characters"
                onChangeText={(txt) => {
                  const cleaned = txt.trim().toUpperCase();
                  const matched = SYMBOL_TO_CURRENCY_CODE[cleaned] || (CURRENCIES[cleaned] ? cleaned : null);
                  if (matched) {
                    setItemCurrencyState(matched);
                    setShowCurrencyModal(false);
                  }
                }}
              />

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {['USD', 'EUR', 'RUB', 'UAH', 'GBP', 'KZT', 'TRY', 'CNY', 'JPY', 'INR', 'KRW'].map((code) => {
                  const isSel = (itemCurrencyState || modalCurrencyCode) === code;
                  const meta = getCurrencyMeta(code);
                  return (
                    <TouchableOpacity accessibilityRole="button"
                      key={code}
                      onPress={() => {
                        setItemCurrencyState(code);
                        setShowCurrencyModal(false);
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        paddingHorizontal: 10,
                        paddingVertical: 7,
                        borderRadius: 10,
                        backgroundColor: isSel ? '#10B981' : (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)'),
                        borderWidth: 1,
                        borderColor: isSel ? '#10B981' : (isDark ? 'rgba(255,255,255,0.12)' : (colors.borderColor || '#E5E7EB')),
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '700', color: isSel ? '#FFFFFF' : '#10B981' }}>
                        {meta.symbol}
                      </Text>
                      <Text style={{ fontSize: 12, fontWeight: isSel ? '700' : '500', color: isSel ? '#FFFFFF' : colors.textPrimary }}>
                        {code}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </View>
        )}
      </Animated.View>
    </Modal>
  );
}, (prev, next) => (
  prev.isVisible === next.isVisible &&
  prev.task === next.task &&
  (!next.isVisible || prev.onClose === next.onClose)
));

export default TaskDetailsModal;

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    height: '100%',
    maxHeight: '100%',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    overflow: 'hidden',
    paddingTop: Platform.OS === 'ios' ? 44 : 16,
  },
  dragHandleContainer: {
    paddingBottom: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dragHandle: {
    width: 40,
    height: 5,
    borderRadius: 3,
    opacity: 0.5,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  headerBtn: {
    padding: 8,
    marginLeft: 8,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 20,
    flexGrow: 1,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 6,
    marginTop: 0,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
  },
  descContainer: {
    borderWidth: 1,
    borderRadius: 8,
    overflow: 'hidden',
    flex: 1,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 5,
  },
  toolBtn: {
    padding: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  toolIcon: {
    fontSize: 16,
  },
  separator: {
    width: 1,
    height: 20,
    marginHorizontal: 10,
  },
  inputArea: {
    padding: 15,
    fontSize: 15,
    height: 150,
  },
  dateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 0,
    gap: 8,
  },
  dateText: {
    fontSize: 14,
    includeFontPadding: false,
  },

  twoColumnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 15,
  },
  threeColumnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  column: {
    flex: 1,
    minWidth: '28%',
  },
  timeInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 46, // Match typical dateBtn height
  },
  timeIconBtn: {
    paddingRight: 10,
    paddingVertical: 10,
  },
  timeInput: {
    flex: 1,
    fontSize: 15,
  },
  repeatConfigBox: {
    marginTop: 20,
    padding: 15,
    borderWidth: 1,
    borderRadius: 8,
  },
  repeatConfigTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 0.5,
    marginBottom: 5,
  },
  closeCalBtn: {
    marginTop: 10,
    padding: 12,
    alignItems: 'center',
    borderRadius: 8,
  },
  calendarOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  calendarContainer: {
    width: 320,
    borderRadius: 24,
    padding: 16,
    overflow: 'hidden',
  },
  imagePreviewContainer: {
    padding: 10,
    alignItems: 'center',
  },
  attachmentsScroll: {
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128,128,128,0.2)'
  },
  attachmentItem: {
    marginRight: 15,
    paddingTop: 6,
    paddingRight: 6,
    position: 'relative'
  },
  attachmentThumb: {
    width: 72,
    height: 72,
    borderRadius: 8,
    resizeMode: 'cover'
  },
  attachmentRemoveBtn: {
    position: 'absolute',
    top: 0,
    right: 0,
    backgroundColor: '#f44336',
    borderRadius: 11,
    width: 22,
    height: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
  },
  fullscreenImageOverlay: {
    backgroundColor: 'rgba(0,0,0,0.96)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullscreenImageContainer: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullscreenImageTopBar: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 52 : 24,
    left: 16,
    right: 16,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fullscreenActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  fullscreenImageClose: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 20,
    padding: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  fullscreenImage: {
    width: '100%',
    height: '82%',
  },
  optionsCollapsibleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  optionsCollapsibleTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  optionsSummaryBadge: {
    marginLeft: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  collapsibleContent: {
    paddingTop: 4,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#8b9bb4',
    marginBottom: 8,
    marginTop: 18,
  },
  dateTimePill: {
    flex: 1,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  dateTimeText: {
    fontSize: 15,
    fontWeight: '500',
  },
  optionsCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 8,
  },
  optionsCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tuneIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  optionsCardTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  optionsSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 8,
    flexWrap: 'wrap',
  },
  priorityPillBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  priorityPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  optionsSummaryText: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  optionsExpandedContent: {
    marginTop: 16,
  },
  dropdownLikeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  cardDivider: {
    height: 1,
    marginVertical: 12,
  },
  notesCard: {
    borderRadius: 8,
    borderWidth: 0,
    padding: 0,
    minHeight: 120,
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  notesInput: {
    fontSize: 15,
    minHeight: 100,
    textAlignVertical: 'top',
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    outlineStyle: 'none',
    outlineWidth: 0,
  },
  addAttachmentBtn: {
    display: 'none',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
  },
  addAttachmentText: {
    fontSize: 14,
    fontWeight: '600',
  },
  subtaskPillRow: {
    height: 44,
    borderRadius: 8,
    borderWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 0,
    marginBottom: 4,
  },
  subtaskCheckBtn: {
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  subtaskTextInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 8,
    paddingHorizontal: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    outlineStyle: 'none',
    outlineWidth: 0,
  },
  subtaskDeleteBtn: {
    padding: 6,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 6,
  },
  addSubtaskPill: {
    height: 44,
    borderRadius: 8,
    borderWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 0,
    gap: 10,
    marginBottom: 8,
  },
  addSubtaskText: {
    fontSize: 15,
    fontWeight: '600',
  },
  saveBtnFull: {
    height: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  saveBtnText: {
    fontWeight: 'bold',
    fontSize: 16,
    marginLeft: 8,
  },
  deleteLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginTop: 6,
    marginBottom: 10,
    gap: 6,
  },
  deleteLinkText: {
    color: '#f87171',
    fontWeight: '600',
    fontSize: 15,
  },
});
