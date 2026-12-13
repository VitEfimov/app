import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TouchableWithoutFeedback, Alert, Modal as RNModal, Switch, Platform, useWindowDimensions, LayoutAnimation, UIManager } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { clearTasks, updateTask, batchSyncCalendarTasks, toggleBoardCalendarSync } from '../features/taskSlice';
import { rescheduleAllActiveTasks, testAndroidDefaultNotification, scheduleLocalNotification } from '../utils/notifications';
import { setTaskNameWrap, setFontSize, setProgressMode, setDefaultSnoozeTime, setThemeMode, setAppPin, setBiometricUnlockEnabled, setBlockScreenshots, setAlarmSound, setNotificationSound, setVibrationEnabled, setShowRecurringTasksOnBoard, setAndroidAutoEnabled, setDefaultReminderEnabled, setDefaultReminderTime, setBoardDefaultReminder, DEFAULT_REMINDER_OPTIONS, setDbSyncEnabled, setCalendarSyncEnabled, setCalendarAlarmsEnabled, setSelectedCalendarId, setSelectedCalendarIds, toggleSelectedCalendarId, setSecondaryDictationLanguage, setWidgetCardStyle } from '../features/themeSlice';
import { checkCalendarPermissionsAsync, requestCalendarPermissionsAsync, getWritableCalendarsAsync, getCalendarSyncScheduleStateAsync, getNextScheduledSyncTime, isBoardCalendarSyncEnabled, getBoardCalendarSyncKey, isCalendarSyncSupportedForBoard } from '../utils/calendarSync';
import { getBoardColor } from '../utils/boardColors';
import { registerBackgroundFetchAsync } from '../utils/backgroundTasks';
import dayjs from 'dayjs';
import { togglePomodoroSettings } from '../features/pomodoroSlice';
import { toggleDevPremium } from '../features/entitlementSlice';
import { useTheme } from '../styles/ThemeContext';
import { useToast } from '../styles/ToastContext';
import { formatAppVersionDisplay, recordDebugUnlockTap, DEBUG_UNLOCK_TAP_COUNT, DEBUG_UNLOCK_WINDOW_MS } from '../utils/appVersion';
import Svg, { Path, Circle, Line, Rect } from 'react-native-svg';
import ThemeSettingsModal from '../components/ThemeSettingsModal';
import ChooseLanguageModal from '../components/ChooseLanguageModal';
import AutoManageSettings from '../components/AutoManageSettings';
import ConfirmModal from '../components/ConfirmModal';
import PremiumModal from '../components/PremiumModal';
import CustomDropdown from '../components/CustomDropdown';
import PromptModal from '../components/PromptModal';
import PrivacyPolicyModal from '../components/PrivacyPolicyModal';
import { exportDataAsJsonAsync, exportTasksAsCsvAsync, importDataFromJsonAsync, importTasksFromCsvAsync, pickAndReadTextFileAsync, wipeAllUserDataAsync } from '../utils/gdprHelper';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Audio } from 'expo-av';
import { logoutUser, logout } from '../features/userSlice';
import { BiometricHelper } from '../utils/biometricHelper';
import { CryptoStorage } from '../utils/cryptoStorage';
import { A11yHelper } from '../utils/a11yHelper';
import { ResponsiveHelper } from '../utils/responsiveHelper';
import { DevLogger } from '../utils/logger';

const SOUND_ASSETS = {
  'pisk.mp3': require('../../assets/audio/pisk.mp3'),
  'tucktuck.mp3': require('../../assets/audio/tucktuck.mp3'),
  'alarm_02.mp3': require('../../assets/audio/alarm_02.mp3'),
  'bass_alarm.mp3': require('../../assets/audio/bass_alarm.mp3'),
  'bell.mp3': require('../../assets/audio/bell.mp3'),
  'bell01.mp3': require('../../assets/audio/bell01.mp3'),
  'bonjo.mp3': require('../../assets/audio/bonjo.mp3'),
  'cellos_pizz.mp3': require('../../assets/audio/cellos_pizz.mp3'),
  'cellos_pizzdgg.mp3': require('../../assets/audio/cellos_pizzdgg.mp3'),
  'cellos_pizzedf.mp3': require('../../assets/audio/cellos_pizzedf.mp3'),
  'cellos_tremolo.mp3': require('../../assets/audio/cellos_tremolo.mp3'),
  'chime.wav': require('../../assets/audio/chime.wav'),
  'fireworks.mp3': require('../../assets/audio/fireworks.mp3'),
  'keys.mp3': require('../../assets/audio/keys.mp3'),
  'keys2.mp3': require('../../assets/audio/keys2.mp3'),
  'koto.mp3': require('../../assets/audio/koto.mp3'),
  'koto_notification.mp3': require('../../assets/audio/koto_notification.mp3'),
  'koto_shamisen.mp3': require('../../assets/audio/koto_shamisen.mp3'),
  'light_ping.mp3': require('../../assets/audio/light_ping.mp3'),
  'light_scrub.mp3': require('../../assets/audio/light_scrub.mp3'),
  'low_piano.mp3': require('../../assets/audio/low_piano.mp3'),
  'marinba.mp3': require('../../assets/audio/marinba.mp3'),
  'marinbaeefge.mp3': require('../../assets/audio/marinbaeefge.mp3'),
  'notification.wav': require('../../assets/audio/notification.wav'),
  'overdue_nudge.wav': require('../../assets/audio/overdue_nudge.wav'),
  'shamisen.mp3': require('../../assets/audio/shamisen.mp3'),
  'viola_solo_pizzicatoegabeb.mp3': require('../../assets/audio/viola_solo_pizzicatoegabeb.mp3'),
  'viola_solo_pizzicatoegag.mp3': require('../../assets/audio/viola_solo_pizzicatoegag.mp3'),
  'violin_pizzicatobefe.mp3': require('../../assets/audio/violin_pizzicatobefe.mp3'),
  'violla_pizzicatoegf.mp3': require('../../assets/audio/violla_pizzicatoegf.mp3'),
  'vpizzicato.mp3': require('../../assets/audio/vpizzicato.mp3'),
  'xelod.mp3': require('../../assets/audio/xelod.mp3'),
  'xelodfs.mp3': require('../../assets/audio/xelodfs.mp3'),
  'xelof.mp3': require('../../assets/audio/xelof.mp3'),
  'xylo.mp3': require('../../assets/audio/xylo.mp3'),
};

const IconClock = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="10" />
    <Path d="M12 6v6l4 2" />
  </Svg>
);

const IconSliders = ({ color = '#000', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Line x1="4" y1="7" x2="20" y2="7" />
    <Line x1="4" y1="17" x2="20" y2="17" />
    <Circle cx="9" cy="7" r="2.5" fill="none" />
    <Circle cx="15" cy="17" r="2.5" fill="none" />
  </Svg>
);

const IconPalette = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="13.5" cy="6.5" r=".5" fill={color} />
    <Circle cx="17.5" cy="10.5" r=".5" fill={color} />
    <Circle cx="8.5" cy="7.5" r=".5" fill={color} />
    <Circle cx="6.5" cy="12.5" r=".5" fill={color} />
    <Path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.563-2.512 5.563-5.563C22 6.5 17.5 2 12 2z" />
  </Svg>
);

const IconTranslate = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1" />
    <Path d="M22 22l-5-10-5 10M14 18h6" />
  </Svg>
);

const IconMic = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
    <Path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <Path d="M12 19v4M8 23h8" />
  </Svg>
);

const IconWidgetLayout = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="3" y="3" width="18" height="7" rx="2" />
    <Rect x="3" y="14" width="18" height="7" rx="2" />
  </Svg>
);

const IconRepeat = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M17 1l4 4-4 4" />
    <Path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <Path d="M7 23l-4-4 4-4" />
    <Path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </Svg>
);

const IconLock = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <Path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </Svg>
);

const IconBell = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <Path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </Svg>
);

const IconSpeaker = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M11 5L6 9H2v6h4l5 4V5z" />
    <Path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
  </Svg>
);

const IconAlarm = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="13" r="8" />
    <Path d="M12 9v4l2 2" />
    <Path d="M5 3L2 6" />
    <Path d="M19 3l3 3" />
  </Svg>
);

const IconInfo = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Circle cx="12" cy="12" r="10" />
    <Line x1="12" y1="16" x2="12" y2="12" />
    <Line x1="12" y1="8" x2="12.01" y2="8" />
  </Svg>
);

const IconCar = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M5 17H3v-4l2-5h14l2 5v4h-2" />
    <Circle cx="7.5" cy="17.5" r="2.5" />
    <Circle cx="16.5" cy="17.5" r="2.5" />
  </Svg>
);

const IconChevronRight = ({ color = '#888', size = 18 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M9 18l6-6-6-6" />
  </Svg>
);

const IconChevronDown = ({ color = '#888', size = 18, isExpanded = true }) => (
  <Svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ transform: [{ rotate: isExpanded ? '0deg' : '-90deg' }] }}
  >
    <Path d="M6 9l6 6 6-6" />
  </Svg>
);

if (Platform.OS === 'android' && UIManager?.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const IconFingerprint = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none">
    <Path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
    <Path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
    <Path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
    <Path d="M2 12a10 10 0 0 1 18-6" />
    <Path d="M2 16h.01" />
    <Path d="M21.8 16c.2-2 .131-5.354 0-6" />
    <Path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
    <Path d="M8.65 22c.21-.66.45-1.32.57-2" />
    <Path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
  </Svg>
);

const IconShield = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <Path d="M9 12l2 2 4-4" />
  </Svg>
);

const IconDownload = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <Path d="M7 10l5 5 5-5" />
    <Path d="M12 15V3" />
  </Svg>
);

const IconSpreadsheet = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <Path d="M14 2v6h6" />
    <Path d="M8 13h8" />
    <Path d="M8 17h8" />
  </Svg>
);

const IconUpload = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <Path d="M17 8l-5-5-5 5" />
    <Path d="M12 3v12" />
  </Svg>
);

const IconImportCsv = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <Path d="M14 2v6h6" />
    <Path d="M12 18v-6" />
    <Path d="M9 15l3-3 3 3" />
  </Svg>
);

const IconTrash = ({ color = '#E53935', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M3 6h18" />
    <Path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </Svg>
);

const IconCalendarSync = ({ color = '#6246EA', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
    <Line x1="16" y1="2" x2="16" y2="6" />
    <Line x1="8" y1="2" x2="8" y2="6" />
    <Line x1="3" y1="10" x2="21" y2="10" />
    <Path d="M10 15l2 2 4-4" />
  </Svg>
);

export default function SettingsScreen({ navigation }) {
  const { width: windowWidth } = useWindowDimensions();
  const dispatch = useDispatch();
  const { colors, isDark, mode } = useTheme();
  const { showToast } = useToast() || {};
  const { t, i18n } = useTranslation();

  const theme = useSelector(state => state.themeReducer);
  const isPremium = useSelector(state => state.entitlementReducer?.isPremium);
  const tasks = useSelector(state => state.taskReducer?.tasks || []);
  const boards = useSelector(state => state.userReducer?.boards || state.taskReducer?.boards || []);
  const stats = useSelector(state => state.statsReducer || {});
  const pomodoro = useSelector(state => state.pomodoroReducer || {});
  const user = useSelector(state => state.userReducer || {});

  const [isThemeModalVisible, setThemeModalVisible] = useState(false);
  const [isLanguageModalVisible, setLanguageModalVisible] = useState(false);
  const [isSecondaryLanguageModalVisible, setSecondaryLanguageModalVisible] = useState(false);
  const [isPrivacyModalVisible, setPrivacyModalVisible] = useState(false);
  const [isNotificationsExpanded, setIsNotificationsExpanded] = useState(true);
  const [isPrivacyExpanded, setIsPrivacyExpanded] = useState(false);
  const [isMoreExpanded, setIsMoreExpanded] = useState(true);
  const [isDebuggerUnlocked, setIsDebuggerUnlocked] = useState(false);
  const versionTapTimestampsRef = useRef([]);
  const appVersionDisplay = formatAppVersionDisplay();
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [deviceCalendars, setDeviceCalendars] = useState([]);
  const [isCalendarPickerOpen, setCalendarPickerOpen] = useState(false);
  const [isSyncedBoardsOpen, setSyncedBoardsOpen] = useState(false);
  const [isSyncingCalendar, setIsSyncingCalendar] = useState(false);
  const isSyncingCalendarRef = useRef(false);
  const [lastSyncedAtState, setLastSyncedAtState] = useState(null);

  const handleVersionPress = () => {
    if (isDebuggerUnlocked) return;
    const res = recordDebugUnlockTap(
      versionTapTimestampsRef.current,
      Date.now(),
      DEBUG_UNLOCK_TAP_COUNT,
      DEBUG_UNLOCK_WINDOW_MS
    );
    versionTapTimestampsRef.current = res.timestamps;
    if (res.unlocked) {
      if (Platform.OS !== 'web' && LayoutAnimation?.configureNext) {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }
      setIsDebuggerUnlocked(true);
      if (showToast) {
        showToast(t('Debugger & System Logs unlocked') || 'Debugger & System Logs unlocked');
      }
    }
  };

  useEffect(() => {
    if (theme.calendarSyncEnabled && Platform.OS !== 'web') {
      if (!isSyncingCalendarRef.current) {
        getWritableCalendarsAsync().then(cals => {
          setDeviceCalendars(cals || []);
        }).catch(() => {});
      }
      getCalendarSyncScheduleStateAsync().then(st => {
        if (st?.lastSyncedAt) setLastSyncedAtState(st.lastSyncedAt);
      }).catch(() => {});
    }
  }, [theme.calendarSyncEnabled, theme.lastCalendarSyncAt]);

  const handleToggleCalendarSync = async (enabled) => {
    if (Platform.OS === 'web') {
      setConfirmConfig({
        isVisible: true,
        title: t('Google & Device Calendar') || 'Google & Device Calendar',
        message: t('Device calendar sync is available on Android and iOS.') || 'Device calendar sync is available on Android and iOS.',
        confirmText: t('OK') || 'OK',
        hideCancel: true,
        onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
      });
      return;
    }

    if (enabled) {
      if (isSyncingCalendarRef.current) return;
      isSyncingCalendarRef.current = true;
      setIsSyncingCalendar(true);
      try {
        const hasPerm = await checkCalendarPermissionsAsync();
        if (!hasPerm) {
          const granted = await requestCalendarPermissionsAsync();
          if (!granted) {
            setConfirmConfig({
              isVisible: true,
              title: t('Calendar Permission Required') || 'Calendar Permission Required',
              message: t('Please allow calendar permissions to synchronize your tasks with Google & device calendars.') || 'Please allow calendar permissions to synchronize your tasks with Google & device calendars.',
              confirmText: t('OK') || 'OK',
              hideCancel: true,
              onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
            });
            return;
          }
        }
        dispatch(setCalendarSyncEnabled(true));
        registerBackgroundFetchAsync().catch(() => {});
        const cals = await getWritableCalendarsAsync();
        setDeviceCalendars(cals || []);
        await dispatch(batchSyncCalendarTasks());
        const st = await getCalendarSyncScheduleStateAsync();
        if (st?.lastSyncedAt) setLastSyncedAtState(st.lastSyncedAt);
      } catch (err) {
        DevLogger.error('[SettingsScreen] handleToggleCalendarSync failed', err?.message || String(err));
        setConfirmConfig({
          isVisible: true,
          title: t('Google & Device Calendar') || 'Google & Device Calendar',
          message: err?.message || t('Something went wrong. Please try again.') || 'Something went wrong. Please try again.',
          confirmText: t('OK') || 'OK',
          hideCancel: true,
          onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
        });
      } finally {
        isSyncingCalendarRef.current = false;
        setIsSyncingCalendar(false);
      }
    } else {
      setCalendarPickerOpen(false);
      dispatch(setCalendarSyncEnabled(false));
    }
  };

  const handleManualCalendarSync = async () => {
    if (Platform.OS === 'web') {
      setConfirmConfig({
        isVisible: true,
        title: t('Google & Device Calendar') || 'Google & Device Calendar',
        message: t('Device calendar sync is available on Android and iOS.') || 'Device calendar sync is available on Android and iOS.',
        confirmText: t('OK') || 'OK',
        hideCancel: true,
        onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
      });
      return;
    }

    if (isSyncingCalendarRef.current) return;
    isSyncingCalendarRef.current = true;
    setIsSyncingCalendar(true);
    try {
      const hasPerm = await checkCalendarPermissionsAsync();
      if (!hasPerm) {
        const granted = await requestCalendarPermissionsAsync();
        if (!granted) {
          setConfirmConfig({
            isVisible: true,
            title: t('Calendar Permission Required') || 'Calendar Permission Required',
            message: t('Please allow calendar permissions to synchronize your tasks with Google & device calendars.') || 'Please allow calendar permissions to synchronize your tasks with Google & device calendars.',
            confirmText: t('OK') || 'OK',
            hideCancel: true,
            onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
          });
          return;
        }
      }

      const cals = await getWritableCalendarsAsync();
      setDeviceCalendars(cals || []);
      const res = await dispatch(batchSyncCalendarTasks());
      const st = await getCalendarSyncScheduleStateAsync();
      if (st?.lastSyncedAt) setLastSyncedAtState(st.lastSyncedAt);

      const exported = res?.exportedCount || 0;
      const imported = res?.importedCount || 0;
      setConfirmConfig({
        isVisible: true,
        title: t('Calendar Synced') || 'Calendar Synced',
        message: `${exported} ${t('tasks synced to your calendar.') || 'tasks synced to your calendar.'}\n${imported} ${t('events imported from calendar.') || 'events imported from calendar.'}`,
        confirmText: t('OK') || 'OK',
        hideCancel: true,
        onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
      });
    } catch (err) {
      DevLogger.error('[SettingsScreen] handleManualCalendarSync failed', err?.message || String(err));
      setConfirmConfig({
        isVisible: true,
        title: t('Google & Device Calendar') || 'Google & Device Calendar',
        message: err?.message || t('Something went wrong. Please try again.') || 'Something went wrong. Please try again.',
        confirmText: t('OK') || 'OK',
        hideCancel: true,
        onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
      });
    } finally {
      isSyncingCalendarRef.current = false;
      setIsSyncingCalendar(false);
    }
  };

  useEffect(() => {
    AsyncStorage.getItem('@settings_notifications_expanded').then(val => {
      if (val !== null) {
        try {
          setIsNotificationsExpanded(JSON.parse(val));
        } catch (e) {}
      }
    }).catch(() => {});
    AsyncStorage.getItem('@settings_privacy_expanded').then(val => {
      if (val !== null) {
        try {
          setIsPrivacyExpanded(JSON.parse(val));
        } catch (e) {}
      }
    }).catch(() => {});
    AsyncStorage.getItem('@settings_more_expanded').then(val => {
      if (val !== null) {
        try {
          setIsMoreExpanded(JSON.parse(val));
        } catch (e) {}
      }
    }).catch(() => {});
  }, []);

  const toggleNotificationsSection = () => {
    if (Platform.OS !== 'web' && LayoutAnimation?.configureNext) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setIsNotificationsExpanded(prev => {
      const nextVal = !prev;
      AsyncStorage.setItem('@settings_notifications_expanded', JSON.stringify(nextVal)).catch(() => {});
      return nextVal;
    });
  };

  const togglePrivacySection = () => {
    if (Platform.OS !== 'web' && LayoutAnimation?.configureNext) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setIsPrivacyExpanded(prev => {
      const nextVal = !prev;
      AsyncStorage.setItem('@settings_privacy_expanded', JSON.stringify(nextVal)).catch(() => {});
      return nextVal;
    });
  };

  const toggleMoreSection = () => {
    if (Platform.OS !== 'web' && LayoutAnimation?.configureNext) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    setIsMoreExpanded(prev => {
      const nextVal = !prev;
      AsyncStorage.setItem('@settings_more_expanded', JSON.stringify(nextVal)).catch(() => {});
      return nextVal;
    });
  };

  const [isNotificationSettingsOpen, setNotificationSettingsOpen] = useState(false);
  const [openReminderDropdownId, setOpenReminderDropdownId] = useState(null);
  const [isSoundPickerOpen, setSoundPickerOpen] = useState(false);
  const [isAlarmSoundPickerOpen, setAlarmSoundPickerOpen] = useState(false);
  const [isAutoManageModalVisible, setAutoManageModalVisible] = useState(false);
  const [isPremiumModalVisible, setPremiumModalVisible] = useState(false);
  const [premiumFeatureName, setPremiumFeatureName] = useState('');
  const [pinPromptVisible, setPinPromptVisible] = useState(false);
  const [confirmConfig, setConfirmConfig] = useState({ isVisible: false, title: '', message: '', confirmText: 'Confirm', cancelText: 'Cancel', isDestructive: false, hideCancel: false, onConfirm: null });
  const defaultSnoozeTime = theme.defaultSnoozeTime || 30;
  const [isSnoozePickerOpen, setSnoozePickerOpen] = useState(false);
  const [isBiometricHardwareAvailable, setIsBiometricHardwareAvailable] = useState(false);

  useEffect(() => {
    BiometricHelper.isAvailable().then(avail => {
      setIsBiometricHardwareAvailable(!!avail);
    }).catch(() => {});
  }, []);

  const handleOpenPinPrompt = async () => {
    const isAvail = await BiometricHelper.isAvailable();
    if (isAvail) {
      const result = await BiometricHelper.authenticate({
        promptMessage: theme.appPin
          ? (t('Authenticate to change App PIN') || 'Authenticate to change App PIN')
          : (t('Authenticate with fingerprint to enable App PIN') || 'Authenticate with fingerprint to enable App PIN'),
        cancelLabel: t('Cancel') || 'Cancel'
      });

      if (!result.success) {
        setConfirmConfig({
          isVisible: true,
          title: t('Authentication Failed') || 'Authentication Failed',
          message: t('Biometric authentication is required to configure or change the App PIN to prevent unauthorized lockouts.') || 'Biometric authentication is required to configure or change the App PIN to prevent unauthorized lockouts.',
          confirmText: t('OK') || 'OK',
          hideCancel: true,
          onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
        });
        return;
      }
    }
    setPinPromptVisible(true);
  };

  const handleTogglePin = async (value) => {
    if (value) {
      await handleOpenPinPrompt();
    } else {
      const isAvail = await BiometricHelper.isAvailable();
      if (isAvail) {
        const result = await BiometricHelper.authenticate({
          promptMessage: t('Authenticate to remove App PIN') || 'Authenticate to remove App PIN',
          cancelLabel: t('Cancel') || 'Cancel'
        });

        if (!result.success) {
          setConfirmConfig({
            isVisible: true,
            title: t('Authentication Failed') || 'Authentication Failed',
            message: t('Biometric authentication is required to turn off App PIN.') || 'Biometric authentication is required to turn off App PIN.',
            confirmText: t('OK') || 'OK',
            hideCancel: true,
            onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
          });
          return;
        }
      }
      dispatch(setAppPin(null));
    }
  };

  const handleSetPin = (pin) => {
    const cleaned = String(pin || '').replace(/[^0-9]/g, '');
    if (cleaned.length === 4) {
      dispatch(setAppPin(CryptoStorage.hashPin(cleaned)));
      setPinPromptVisible(false);
    } else {
      setConfirmConfig({
        isVisible: true,
        title: t('Invalid PIN') || 'Invalid PIN',
        message: t('Please enter a 4-digit PIN') || 'Please enter a 4-digit PIN',
        confirmText: t('OK') || 'OK',
        hideCancel: true,
        onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
      });
    }
  };

  const formatSnoozeTime = (val) => {
    if (val >= 1440) return `${val / 1440} ${t('day') || 'day'}`;
    if (val >= 60) return `${val / 60} ${val >= 120 ? (t('hours') || 'hours') : (t('hour') || 'hour')}`;
    return `${val} ${t('min') || 'min'}`;
  };

  const snoozeOptions = [
    { label: `5 ${t('min') || 'min'}`, value: 5 },
    { label: `10 ${t('min') || 'min'}`, value: 10 },
    { label: `15 ${t('min') || 'min'}`, value: 15 },
    { label: `30 ${t('min') || 'min'}`, value: 30 },
    { label: `1 ${t('hour') || 'hour'}`, value: 60 },
    { label: `2 ${t('hours') || 'hours'}`, value: 120 },
    { label: `1 ${t('day') || 'day'}`, value: 1440 },
  ];

  const handleToggleTheme = () => {
    const modes = ['light', 'dark', 'contrast'];
    let currentIndex = modes.indexOf(mode);
    if (currentIndex === -1) {
      currentIndex = isDark ? 1 : 0; 
    }
    const nextIndex = (currentIndex + 1) % modes.length;
    dispatch(setThemeMode(modes[nextIndex]));
  };

  const renderThemeIcon = () => {
    if (mode === 'contrast') {
      return (
        <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.textPrimary} strokeWidth="2">
          <Circle cx="12" cy="12" r="10" />
          <Path d="M12 2a10 10 0 0 0 0 20V2z" fill={colors.textPrimary} />
        </Svg>
      );
    }
    if (isDark) {
      return (
        <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <Path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" fill={`${colors.primary}33`} />
        </Svg>
      );
    }
    return (
      <Svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <Circle cx="12" cy="12" r="5" fill={`${colors.primary}33`} />
        <Line x1="12" y1="1" x2="12" y2="3" />
        <Line x1="12" y1="21" x2="12" y2="23" />
        <Line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
        <Line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
        <Line x1="1" y1="12" x2="3" y2="12" />
        <Line x1="21" y1="12" x2="23" y2="12" />
        <Line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
        <Line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
      </Svg>
    );
  };

  const currentSoundRef = useRef(null);
  useEffect(() => {
    return () => {
      if (currentSoundRef.current) {
        currentSoundRef.current.stopAsync().catch(() => {});
        currentSoundRef.current.unloadAsync().catch(() => {});
        currentSoundRef.current = null;
      }
    };
  }, []);
  const primaryAccent = colors.primary || '#5D45DB';
  const iconBg = isDark ? 'rgba(93, 69, 219, 0.22)' : 'rgba(93, 69, 219, 0.12)';

  const LANGUAGE_LABELS = {
    en: 'English',
    ru: 'Русский',
    es: 'Español',
    zh: '中文',
    ja: '日本語',
    fr: 'Français',
    de: 'Deutsch',
    it: 'Italiano',
    hi: 'हिन्दी',
    ko: '한국어',
  };
  const currentLanguageLabel = LANGUAGE_LABELS[i18n.language] || 'English';
  const secondaryDictationLanguageLabel = theme.secondaryDictationLanguage
    ? (LANGUAGE_LABELS[theme.secondaryDictationLanguage] || theme.secondaryDictationLanguage)
    : (t('None') || 'None');

  const currentThemeLabel = {
    system: t('System') || 'System',
    light: t('Light') || 'Light',
    dark: t('Dark') || 'Dark',
    contrast: t('Contrast') || 'Contrast',
  }[mode || 'light'] || 'Light';

  const ALL_SOUND_OPTIONS = [
    { label: t('Device Default') || 'Device Default', value: 'default' },
    { label: 'Alarm 02', value: 'alarm_02.mp3' },
    { label: 'Bass Alarm', value: 'bass_alarm.mp3' },
    { label: 'Bell', value: 'bell.mp3' },
    { label: 'Bell 01', value: 'bell01.mp3' },
    { label: 'Bonjo', value: 'bonjo.mp3' },
    { label: 'Cellos Pizzicato', value: 'cellos_pizz.mp3' },
    { label: 'Cellos Pizz DGG', value: 'cellos_pizzdgg.mp3' },
    { label: 'Cellos Pizz EDF', value: 'cellos_pizzedf.mp3' },
    { label: 'Cellos Tremolo', value: 'cellos_tremolo.mp3' },
    { label: 'Chime', value: 'chime.wav' },
    { label: 'Fireworks', value: 'fireworks.mp3' },
    { label: 'Keys', value: 'keys.mp3' },
    { label: 'Keys 2', value: 'keys2.mp3' },
    { label: 'Koto', value: 'koto.mp3' },
    { label: 'Koto Notification', value: 'koto_notification.mp3' },
    { label: 'Koto Shamisen', value: 'koto_shamisen.mp3' },
    { label: 'Light Ping', value: 'light_ping.mp3' },
    { label: 'Light Scrub', value: 'light_scrub.mp3' },
    { label: 'Low Piano', value: 'low_piano.mp3' },
    { label: 'Marimba', value: 'marinba.mp3' },
    { label: 'Marimba EEFGE', value: 'marinbaeefge.mp3' },
    { label: 'Notification', value: 'notification.wav' },
    { label: 'Overdue Nudge', value: 'overdue_nudge.wav' },
    { label: 'Pisk', value: 'pisk.mp3' },
    { label: 'Shamisen', value: 'shamisen.mp3' },
    { label: 'Tucktuck', value: 'tucktuck.mp3' },
    { label: 'Viola Solo Pizzicato EGABEB', value: 'viola_solo_pizzicatoegabeb.mp3' },
    { label: 'Viola Solo Pizzicato EGAG', value: 'viola_solo_pizzicatoegag.mp3' },
    { label: 'Violin Pizzicato BEFE', value: 'violin_pizzicatobefe.mp3' },
    { label: 'Viola Pizzicato EGF', value: 'violla_pizzicatoegf.mp3' },
    { label: 'V Pizzicato', value: 'vpizzicato.mp3' },
    { label: 'Xelod', value: 'xelod.mp3' },
    { label: 'Xelod FS', value: 'xelodfs.mp3' },
    { label: 'Xelof', value: 'xelof.mp3' },
    { label: 'Xylo', value: 'xylo.mp3' },
  ];

  const currentNotificationSoundName = theme.notificationSound === 'default' 
    ? (t('Device Default') || 'Device Default') 
    : (ALL_SOUND_OPTIONS.find(o => o.value === theme.notificationSound)?.label || (theme.notificationSound || 'notification.wav').replace(/\.(wav|mp3)$/i, ''));

  const currentAlarmSoundName = theme.alarmSound === 'default' 
    ? (t('Device Default') || 'Device Default') 
    : (ALL_SOUND_OPTIONS.find(o => o.value === theme.alarmSound)?.label || (theme.alarmSound || 'bass_alarm.mp3').replace(/\.(wav|mp3)$/i, ''));

  const playSoundPreview = async (soundFilename) => {
    try {
      if (currentSoundRef.current) {
        await currentSoundRef.current.stopAsync();
        await currentSoundRef.current.unloadAsync();
        currentSoundRef.current = null;
      }
      if (soundFilename === 'default') {
        const defaultAsset = SOUND_ASSETS['notification.wav'];
        if (defaultAsset) {
          const { sound } = await Audio.Sound.createAsync(defaultAsset);
          currentSoundRef.current = sound;
          await sound.playAsync();
          sound.setOnPlaybackStatusUpdate((status) => {
            if (status.didJustFinish) {
              sound.unloadAsync();
              if (currentSoundRef.current === sound) {
                currentSoundRef.current = null;
              }
            }
          });
        }
        return;
      }
      const asset = SOUND_ASSETS[soundFilename];
      if (asset) {
        const { sound } = await Audio.Sound.createAsync(asset);
        currentSoundRef.current = sound;
        await sound.playAsync();
        sound.setOnPlaybackStatusUpdate((status) => {
          if (status.didJustFinish) {
            sound.unloadAsync();
            if (currentSoundRef.current === sound) {
              currentSoundRef.current = null;
            }
          }
        });
      }
    } catch (error) {
      console.log('Error playing sound preview:', error);
    }
  };

  const handleExportJson = async () => {
    try {
      setIsExporting(true);
      await exportDataAsJsonAsync({ tasks, boards, stats, pomodoro, theme, user });
    } catch (error) {
      console.error('Failed to export JSON:', error);
      Alert.alert(t('Export Failed') || 'Export Failed', error?.message || String(error));
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      setIsExporting(true);
      await exportTasksAsCsvAsync({ tasks, boards });
    } catch (error) {
      console.error('Failed to export CSV:', error);
      Alert.alert(t('Export Failed') || 'Export Failed', error?.message || String(error));
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportJson = async () => {
    try {
      setIsImporting(true);
      const fileData = await pickAndReadTextFileAsync(['application/json', '*/*']);
      if (!fileData || !fileData.content) {
        return; // User cancelled file picker
      }

      const result = await importDataFromJsonAsync({
        jsonString: fileData.content,
        dispatch,
        existingBoards: boards
      });

      if (result.success) {
        Alert.alert(
          t('Import Successful') || 'Import Successful',
          t('Successfully imported {{count}} task(s)!', { count: result.count }) || `Successfully imported ${result.count} task(s)!`
        );
      }
    } catch (error) {
      console.error('Failed to import JSON:', error);
      Alert.alert(t('Import Failed') || 'Import Failed', error?.message || String(error));
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportCsv = async () => {
    try {
      setIsImporting(true);
      const fileData = await pickAndReadTextFileAsync(['text/csv', 'text/comma-separated-values', 'text/plain', '*/*']);
      if (!fileData || !fileData.content) {
        return; // User cancelled file picker
      }

      const result = await importTasksFromCsvAsync({
        csvString: fileData.content,
        dispatch,
        defaultBoardId: 'main',
        existingBoards: boards
      });

      if (result.success) {
        Alert.alert(
          t('Import Successful') || 'Import Successful',
          t('Successfully imported {{count}} task(s)!', { count: result.count }) || `Successfully imported ${result.count} task(s)!`
        );
      }
    } catch (error) {
      console.error('Failed to import CSV:', error);
      Alert.alert(t('Import Failed') || 'Import Failed', error?.message || String(error));
    } finally {
      setIsImporting(false);
    }
  };

  const handleEraseAllData = () => {
    setConfirmConfig({
      isVisible: true,
      title: t('Erase All Data (GDPR Art. 17)') || 'Erase All Data (GDPR Art. 17)',
      message: t('Are you sure you want to permanently erase all tasks, boards, settings, alarms, and history from this device? This action is irreversible.') || 'Are you sure you want to permanently erase all tasks, boards, settings, alarms, and history from this device? This action is irreversible.',
      confirmText: t('Erase Everything') || 'Erase Everything',
      cancelText: t('Cancel') || 'Cancel',
      isDestructive: true,
      hideCancel: false,
      onConfirm: async () => {
        setConfirmConfig(prev => ({ ...prev, isVisible: false }));

        if (theme.appPin) {
          const isAvail = await BiometricHelper.isAvailable();
          if (isAvail) {
            const authResult = await BiometricHelper.authenticate({
              promptMessage: t('Authenticate to authorize data erasure') || 'Authenticate to authorize data erasure',
              cancelLabel: t('Cancel') || 'Cancel'
            });
            if (!authResult.success) {
              setConfirmConfig({
                isVisible: true,
                title: t('Authentication Failed') || 'Authentication Failed',
                message: t('Biometric authentication is required to erase all data.') || 'Biometric authentication is required to erase all data.',
                confirmText: t('OK') || 'OK',
                hideCancel: true,
                onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
              });
              return;
            }
          }
        }

        try {
          await wipeAllUserDataAsync({
            dispatch,
            getState: () => ({ taskReducer: { tasks } })
          });
          setConfirmConfig({
            isVisible: true,
            title: t('Data Erased') || 'Data Erased',
            message: t('All your personal data, alarms, and storage have been permanently erased.') || 'All your personal data, alarms, and storage have been permanently erased.',
            confirmText: t('OK') || 'OK',
            hideCancel: true,
            onConfirm: () => setConfirmConfig(prev => ({ ...prev, isVisible: false }))
          });
        } catch (err) {
          Alert.alert(t('Error') || 'Error', err?.message || String(err));
        }
      }
    });
  };

  const isAnyModalOpen = isThemeModalVisible ||
    isLanguageModalVisible ||
    isAutoManageModalVisible ||
    isPremiumModalVisible ||
    pinPromptVisible ||
    confirmConfig.isVisible ||
    isPrivacyModalVisible;

  return (
    <View style={[styles.container, { backgroundColor: colors.bgMain || (isDark ? '#141419' : '#FAF9F6') }]}>
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, ResponsiveHelper.getCenteredContainerStyle(windowWidth, 760)]}
        {...A11yHelper.getModalFocusTrapProps(isAnyModalOpen)}
      >
        {/* Top Header */}
        <View style={styles.topHeaderRow}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <Text style={[styles.screenTitle, { color: colors.textPrimary }]}>
              {t('Settings') || 'Settings'}
            </Text>
            <Text style={[styles.screenSubtitle, { color: colors.textSecondary }]}>
              {t('A planner that feels like you.') || 'A planner that feels like you.'}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleToggleTheme}
              style={[styles.headerIconCircle, { backgroundColor: colors.bgCard, borderColor: colors.borderColor }]}
              accessibilityRole="button"
              accessibilityLabel="Toggle theme"
            >
              {renderThemeIcon()}
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => setThemeModalVisible(true)}
              style={[styles.headerIconCircle, { backgroundColor: colors.bgCard, borderColor: colors.borderColor }]}
              accessibilityRole="button"
              accessibilityLabel="Appearance settings"
            >
              <IconSliders color={colors.textPrimary} size={18} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Section 1: Make it yours */}
        <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>
          {t('Make it yours') || 'Make it yours'}
        </Text>

        <View style={[styles.groupedCard, { backgroundColor: colors.bgCard, borderColor: colors.borderColor }]}>
          {/* Appearance Row */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setThemeModalVisible(true)}
            style={styles.cardItemRow}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={`${t('Appearance') || 'Appearance'}. ${currentThemeLabel} · ${t('Theme, colors & contrast') || 'Theme, colors & contrast'}`}
            accessibilityHint={t('Opens theme and color settings') || 'Opens theme and color settings'}
          >
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconPalette color={primaryAccent} />
            </View>
            <View style={{ flex: 1, marginRight: 12, justifyContent: 'center' }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Appearance') || 'Appearance'}
              </Text>
              <Text style={[styles.itemSubtitleValue, { color: colors.textSecondary }]}>
                {currentThemeLabel} · {t('Theme, colors & contrast') || 'Theme, colors & contrast'}
              </Text>
            </View>
            <IconChevronRight color={colors.textSecondary} />
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          {/* Language Row */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setLanguageModalVisible(true)}
            style={styles.cardItemRow}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={`${t('Language') || 'Language'}. ${currentLanguageLabel}`}
            accessibilityHint={t('Opens language selection modal') || 'Opens language selection modal'}
          >
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconTranslate color={primaryAccent} />
            </View>
            <View style={{ flex: 1, marginRight: 12, justifyContent: 'center' }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Language') || 'Language'}
              </Text>
              <Text style={[styles.itemSubtitleValue, { color: colors.textSecondary }]}>
                {currentLanguageLabel}
              </Text>
            </View>
            <IconChevronRight color={colors.textSecondary} />
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          {/* Secondary Dictation Language Row */}
          <TouchableOpacity
            testID="settings_secondary_dictation_language_row"
            activeOpacity={0.75}
            onPress={() => setSecondaryLanguageModalVisible(true)}
            style={styles.cardItemRow}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={`${t('Secondary Dictation Language') || 'Secondary Dictation Language'}. ${secondaryDictationLanguageLabel}`}
            accessibilityHint={t('Opens language selection modal') || 'Opens language selection modal'}
          >
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconMic color={primaryAccent} />
            </View>
            <View style={{ flex: 1, marginRight: 12, justifyContent: 'center' }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Secondary Dictation Language') || 'Secondary Dictation Language'}
              </Text>
              <Text style={[styles.itemSubtitleValue, { color: colors.textSecondary }]}>
                {secondaryDictationLanguageLabel}
              </Text>
            </View>
            <IconChevronRight color={colors.textSecondary} />
          </TouchableOpacity>

          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          {/* Show Recurring Tasks */}
          <View style={styles.cardItemRow}>
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconRepeat color={primaryAccent} />
            </View>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Show recurring tasks') || 'Show recurring tasks'}
              </Text>
            </View>
            <Switch
              value={theme.showRecurringTasksOnBoard || false}
              onValueChange={val => dispatch(setShowRecurringTasksOnBoard(val))}
              trackColor={{ false: colors.borderColor || '#CCC', true: primaryAccent }}
              accessibilityRole="switch"
              accessibilityState={{ checked: !!theme.showRecurringTasksOnBoard }}
              accessibilityLabel={t('Show recurring tasks') || 'Show recurring tasks'}
              accessibilityHint={t('Toggles display of recurring tasks in upcoming section') || 'Toggles display of recurring tasks in upcoming section'}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          {/* Widget Card Style Toggle (Board Badges vs Tinted Cards) */}
          <View style={[styles.cardItemRow, { flexDirection: 'column', alignItems: 'stretch', gap: 10 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
                <IconWidgetLayout color={primaryAccent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                  {t('Widget Card Style') || 'Widget Card Style'}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 48 }}>
              {[
                { key: 'badges', label: t('Board Badges') || 'Board Badges', testID: 'widget_style_badges_btn' },
                { key: 'tinted', label: t('Tinted Cards') || 'Tinted Cards', testID: 'widget_style_tinted_btn' },
              ].map((opt) => {
                const activeStyle = theme.widgetCardStyle === 'tinted' ? 'tinted' : 'badges';
                const isSelected = activeStyle === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    testID={opt.testID}
                    activeOpacity={0.75}
                    onPress={() => dispatch(setWidgetCardStyle(opt.key))}
                    accessible={true}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected, checked: isSelected }}
                    accessibilityLabel={opt.label}
                    style={{
                      flex: 1,
                      paddingVertical: 8,
                      paddingHorizontal: 10,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: isSelected ? primaryAccent : (colors.borderColor || '#E5E5EA'),
                      backgroundColor: isSelected ? iconBg : (isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)'),
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: isSelected ? '700' : '600', color: isSelected ? primaryAccent : colors.textPrimary }}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          {/* App PIN Lock */}
          <View style={styles.cardItemRow}>
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconLock color={primaryAccent} />
            </View>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleOpenPinPrompt}
              style={{ flex: 1, marginRight: 10 }}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={theme.appPin ? `${t('App PIN Lock') || 'App PIN Lock'}. ${t('PIN Active') || 'PIN Active'}` : (t('App PIN Lock') || 'App PIN Lock')}
              accessibilityHint={t('Configure or change App PIN') || 'Configure or change App PIN'}
            >
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('App PIN Lock') || 'App PIN Lock'}
              </Text>
              <Text style={[styles.itemSubtitle, { color: theme.appPin ? primaryAccent : colors.textSecondary }]}>
                {theme.appPin
                  ? `PIN: •••• · ${t('Tap to change') || 'Tap to change'} · ${t('Reset with fingerprint if forgotten') || 'Reset with fingerprint if forgotten'}`
                  : (t('Protect app with a 4-digit PIN') || 'Protect app with a 4-digit PIN')}
              </Text>
            </TouchableOpacity>
            <Switch
              value={!!theme.appPin}
              onValueChange={handleTogglePin}
              trackColor={{ false: colors.borderColor || '#CCC', true: primaryAccent }}
              accessibilityRole="switch"
              accessibilityState={{ checked: !!theme.appPin }}
              accessibilityLabel={t('App PIN Lock') || 'App PIN Lock'}
              accessibilityHint={t('Enables or disables App PIN lock') || 'Enables or disables App PIN lock'}
            />
          </View>

          {/* Biometric Unlock (Fingerprint / Face ID) */}
          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          <View style={styles.cardItemRow}>
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconFingerprint color={primaryAccent} />
            </View>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Biometric Unlock') || 'Biometric Unlock'}
              </Text>
              <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                {isBiometricHardwareAvailable
                  ? (t('Unlock with fingerprint or Face ID') || 'Unlock with fingerprint or Face ID')
                  : (t('Not available on this device') || 'Not available on this device')}
              </Text>
            </View>
            <Switch
              disabled={!isBiometricHardwareAvailable}
              value={isBiometricHardwareAvailable && (theme.biometricUnlockEnabled !== false)}
              onValueChange={(val) => dispatch(setBiometricUnlockEnabled(val))}
              trackColor={{ false: colors.borderColor || '#CCC', true: primaryAccent }}
              accessibilityRole="switch"
              accessibilityState={{ checked: isBiometricHardwareAvailable && (theme.biometricUnlockEnabled !== false) }}
              accessibilityLabel={t('Biometric Unlock') || 'Biometric Unlock'}
              accessibilityHint={t('Enables or disables unlocking with device biometrics') || 'Enables or disables unlocking with device biometrics'}
            />
          </View>

          {/* Block Screenshots (Screen Privacy) */}
          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          <View style={styles.cardItemRow}>
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconShield color={primaryAccent} />
            </View>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Block screenshots') || 'Block screenshots'}
              </Text>
              <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                {t('Prevent screenshots and screen recording for extra privacy') || 'Prevent screenshots and screen recording for extra privacy'}
              </Text>
            </View>
            <Switch
              value={!!theme.blockScreenshots}
              onValueChange={(val) => dispatch(setBlockScreenshots(val))}
              trackColor={{ false: colors.borderColor || '#CCC', true: primaryAccent }}
              accessibilityRole="switch"
              accessibilityState={{ checked: !!theme.blockScreenshots }}
              accessibilityLabel={t('Block screenshots') || 'Block screenshots'}
              accessibilityHint={t('Enables or disables blocking screenshots and screen recording') || 'Enables or disables blocking screenshots and screen recording'}
            />
          </View>
        </View>

        {/* Section: Google & Device Calendar Synchronization (Open to all users) */}
        <Text style={[styles.sectionHeading, { color: colors.textSecondary, marginTop: 24 }]}>
          {t('Google & Device Calendar') || 'Google & Device Calendar'}
        </Text>

        <View style={[styles.groupedCard, { backgroundColor: colors.bgCard, borderColor: colors.borderColor }]}>
          {/* Sync Tasks to Calendar Toggle */}
          <View style={styles.cardItemRow}>
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconCalendarSync color={primaryAccent} />
            </View>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Sync Tasks to Calendar') || 'Sync Tasks to Calendar'}
              </Text>
              <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                {t('Syncs tasks with due dates to Google Calendar & device calendar') || 'Syncs tasks with due dates to Google Calendar & device calendar'}
              </Text>
            </View>
            <Switch
              testID="settings_calendar_sync_switch"
              value={!!theme.calendarSyncEnabled}
              onValueChange={handleToggleCalendarSync}
              trackColor={{ false: colors.borderColor || '#CCC', true: primaryAccent }}
              accessibilityRole="switch"
              accessibilityState={{ checked: !!theme.calendarSyncEnabled }}
              accessibilityLabel={t('Sync Tasks to Calendar') || 'Sync Tasks to Calendar'}
            />
          </View>

          {theme.calendarSyncEnabled && (
            <>
              <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

              {/* Target Calendar Picker (Multi-Select Supported) */}
              {(() => {
                const selectedCalIds = Array.isArray(theme.selectedCalendarIds) && theme.selectedCalendarIds.length > 0
                  ? theme.selectedCalendarIds.map(String)
                  : (theme.selectedCalendarId ? [String(theme.selectedCalendarId)] : []);
                const selectedTitles = selectedCalIds
                  .map(id => {
                    const found = deviceCalendars.find(c => String(c.id) === String(id));
                    return found ? (found.title || found.source?.name || found.ownerAccount || 'Calendar') : null;
                  })
                  .filter(Boolean);
                const summaryLabel = selectedCalIds.length === 0
                  ? (t('Auto (Default / Google Calendar)') || 'Auto (Default / Google Calendar)')
                  : (selectedTitles.length > 0
                      ? selectedTitles.join(', ')
                      : `${selectedCalIds.length} ${t('selected') || 'selected'}`);

                return (
                  <>
                    <TouchableOpacity
                      testID="settings_target_calendars_picker_btn"
                      activeOpacity={0.75}
                      onPress={() => setCalendarPickerOpen(!isCalendarPickerOpen)}
                      style={styles.cardItemRow}
                      accessible={true}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isCalendarPickerOpen }}
                      accessibilityLabel={t('Target Calendar') || 'Target Calendar'}
                    >
                      <View style={{ flex: 1, marginLeft: 52, marginRight: 12 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                            {t('Target Calendar') || 'Target Calendar'}
                          </Text>
                          {selectedCalIds.length > 1 && (
                            <View style={{ backgroundColor: isDark ? 'rgba(93, 69, 219, 0.22)' : 'rgba(93, 69, 219, 0.10)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 }}>
                              <Text style={{ fontSize: 11, fontWeight: '700', color: primaryAccent }}>
                                {selectedCalIds.length}
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text style={[styles.itemSubtitleValue, { color: colors.textSecondary }]} numberOfLines={2}>
                          {summaryLabel}
                        </Text>
                      </View>
                      <IconChevronDown color={colors.textSecondary} isExpanded={isCalendarPickerOpen} />
                    </TouchableOpacity>

                    {isCalendarPickerOpen && (
                      <ScrollView nestedScrollEnabled={true} style={[styles.expandedSubOptions, { maxHeight: 240 }]} showsVerticalScrollIndicator={true}>
                        {[
                          { id: null, title: t('Auto (Default / Google Calendar)') || 'Auto (Default / Google Calendar)', subtitle: null },
                          ...deviceCalendars.map(cal => ({
                            id: cal.id,
                            title: cal.title || cal.source?.name || cal.ownerAccount || 'Calendar',
                            subtitle: cal.ownerAccount || cal.source?.name || null
                          }))
                        ].map((calOpt, idx) => {
                          const isSelected = calOpt.id === null
                            ? selectedCalIds.length === 0
                            : selectedCalIds.includes(String(calOpt.id));
                          return (
                            <TouchableOpacity
                              key={`cal_opt_${calOpt.id || 'auto'}_${idx}`}
                              testID={`settings_calendar_opt_${calOpt.id || 'auto'}`}
                              style={styles.soundItemRow}
                              onPress={() => {
                                if (calOpt.id === null) {
                                  dispatch(setSelectedCalendarId(null));
                                } else {
                                  dispatch(toggleSelectedCalendarId(calOpt.id));
                                }
                              }}
                              accessible={true}
                              accessibilityRole="checkbox"
                              accessibilityState={{ checked: isSelected }}
                            >
                              <View style={{ flex: 1, marginRight: 8 }}>
                                <Text style={[
                                  styles.soundItemText,
                                  {
                                    color: isSelected ? primaryAccent : colors.textPrimary,
                                    fontWeight: isSelected ? '700' : '500'
                                  }
                                ]}>
                                  {calOpt.title}
                                </Text>
                                {calOpt.subtitle && calOpt.subtitle !== calOpt.title && (
                                  <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                                    {calOpt.subtitle}
                                  </Text>
                                )}
                              </View>
                              {isSelected && (
                                <Text style={{ color: primaryAccent, fontWeight: 'bold' }}>✓</Text>
                              )}
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    )}
                  </>
                );
              })()}

              <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

              {/* Per-Board Calendar Sync Selection */}
              {(() => {
                const rawBoards = Array.isArray(boards) && boards.length > 0
                  ? boards
                  : [{ id: 'main', name: 'Main', type: 'standard' }];
                const boardList = rawBoards.filter(b => isCalendarSyncSupportedForBoard(b));
                const syncedCount = boardList.filter(b => isBoardCalendarSyncEnabled(b, theme.boardCalendarSync)).length;
                return (
                  <>
                    <TouchableOpacity
                      testID="settings_synced_boards_toggle"
                      activeOpacity={0.75}
                      onPress={() => setSyncedBoardsOpen(!isSyncedBoardsOpen)}
                      style={styles.cardItemRow}
                      accessible={true}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isSyncedBoardsOpen }}
                      accessibilityLabel={t('Synced Boards') || 'Synced Boards'}
                    >
                      <View style={{ flex: 1, marginLeft: 52, marginRight: 12 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                            {t('Synced Boards') || 'Synced Boards'}
                          </Text>
                          <View style={{ backgroundColor: isDark ? 'rgba(93, 69, 219, 0.22)' : 'rgba(93, 69, 219, 0.10)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: primaryAccent }}>
                              {syncedCount} / {boardList.length}
                            </Text>
                          </View>
                        </View>
                        <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                          {t('Choose which boards sync with your calendar') || 'Choose which boards sync with your calendar'}
                        </Text>
                      </View>
                      <IconChevronDown color={colors.textSecondary} isExpanded={isSyncedBoardsOpen} />
                    </TouchableOpacity>

                    {isSyncedBoardsOpen && (
                      <View style={[styles.expandedSubOptions, { paddingLeft: 52, paddingRight: 16, paddingBottom: 10 }]}>
                        {boardList.map((b, idx) => {
                          const boardKey = getBoardCalendarSyncKey(b);
                          const isBoardOn = isBoardCalendarSyncEnabled(b, theme.boardCalendarSync);
                          const dotColor = getBoardColor(b, boardList);
                          const displayName = b.name === 'Main' ? (t('Main') || 'Main') : b.name;
                          return (
                            <View
                              key={`board_cal_sync_${boardKey}_${idx}`}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                paddingVertical: 8,
                                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                                borderTopColor: colors.borderColor || '#E5E7EB',
                              }}
                            >
                              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 10 }}>
                                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dotColor, marginRight: 10 }} />
                                <View style={{ flex: 1 }}>
                                  <Text style={{ fontSize: 14, fontWeight: '600', color: colors.textPrimary }} numberOfLines={1}>
                                    {displayName}
                                  </Text>
                                  <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                                    {isBoardOn
                                      ? (t('Synced to calendar') || 'Synced to calendar')
                                      : (t('Local only') || 'Local only')}
                                  </Text>
                                </View>
                              </View>
                              <Switch
                                testID={`settings_board_cal_sync_${boardKey}`}
                                value={isBoardOn}
                                onValueChange={(val) => {
                                  dispatch(toggleBoardCalendarSync({ boardId: boardKey, enabled: val }));
                                }}
                                trackColor={{ false: colors.borderColor || '#CCC', true: primaryAccent }}
                                accessibilityRole="switch"
                                accessibilityState={{ checked: isBoardOn }}
                                accessibilityLabel={`${displayName} - ${t('Sync with Google Calendar') || 'Sync with Google Calendar'}`}
                              />
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </>
                );
              })()}

              <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

              {/* Automatic 3x/Day Sync Status & Manual Sync Button */}
              {(() => {
                const effectiveLastSync = theme.lastCalendarSyncAt || lastSyncedAtState;
                const nextSlot = getNextScheduledSyncTime(new Date());
                const nextSlotFormatted = dayjs(nextSlot.time).format('MMM D, HH:mm');
                return (
                  <View style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#10B981', marginRight: 8 }} />
                      <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>
                        {t('Automatic Sync Active') || 'Automatic Sync Active'}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17, marginLeft: 16 }}>
                      {t('Auto-syncs 3x daily (8:00 AM, 12:00 PM, 5:00 PM) & on changes') || 'Auto-syncs 3x daily (8:00 AM, 12:00 PM, 5:00 PM) & on changes'}
                    </Text>
                    <View style={{ marginLeft: 16, marginTop: 6, gap: 2 }}>
                      {effectiveLastSync ? (
                        <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                          {t('Last synced') || 'Last synced'}: {dayjs(effectiveLastSync).format('MMM D, HH:mm')}
                        </Text>
                      ) : null}
                      <Text style={{ fontSize: 11, color: colors.textSecondary }}>
                        {t('Next scheduled sync') || 'Next scheduled sync'}: {nextSlotFormatted}
                      </Text>
                    </View>

                    <TouchableOpacity
                      testID="settings_sync_calendar_now_btn"
                      activeOpacity={0.75}
                      accessible={true}
                      accessibilityRole="button"
                      accessibilityLabel={t('Sync All Tasks to Calendar Now') || 'Sync All Tasks to Calendar Now'}
                      onPress={handleManualCalendarSync}
                      disabled={isSyncingCalendar}
                      style={[
                        styles.calendarSyncNowBtn,
                        {
                          borderColor: primaryAccent,
                          backgroundColor: isDark ? 'rgba(93, 69, 219, 0.16)' : 'rgba(93, 69, 219, 0.08)',
                          opacity: isSyncingCalendar ? 0.6 : 1,
                        }
                      ]}
                    >
                      <Text style={[styles.calendarSyncNowBtnText, { color: primaryAccent }]}>
                        {isSyncingCalendar
                          ? (t('Syncing...') || 'Syncing...')
                          : (t('Sync All Tasks to Calendar Now') || 'Sync All Tasks to Calendar Now')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })()}
            </>
          )}
        </View>

        {/* Section 2: Notifications - Collapsible & Adjustable */}
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={toggleNotificationsSection}
          style={[styles.collapsibleSectionHeader, { marginTop: 24 }]}
          accessible={true}
          accessibilityRole="button"
          accessibilityState={{ expanded: isNotificationsExpanded }}
          accessibilityLabel={`${t('Notifications') || 'Notifications'}. ${isNotificationsExpanded ? (t('Tap to collapse') || 'Tap to collapse') : (t('Tap to expand') || 'Tap to expand')}`}
        >
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginRight: 8 }}>
            <Text style={[styles.sectionHeadingText, { color: colors.textSecondary, flexShrink: 1 }]}>
              {t('Notifications') || 'Notifications'}
            </Text>
            <View style={[styles.badgePill, { backgroundColor: isDark ? 'rgba(93, 69, 219, 0.20)' : 'rgba(93, 69, 219, 0.10)', flexShrink: 0 }]}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: primaryAccent }}>
                {isNotificationsExpanded ? (t('Tap to collapse') || 'Tap to collapse') : (t('Tap to expand') || 'Tap to expand')}
              </Text>
            </View>
          </View>
          <IconChevronDown color={colors.textSecondary} size={18} isExpanded={isNotificationsExpanded} />
        </TouchableOpacity>

        {isNotificationsExpanded && (
          <>
            <View style={[styles.groupedCard, { backgroundColor: colors.bgCard, borderColor: colors.borderColor }]}>
              {/* Notification settings */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setNotificationSettingsOpen(!isNotificationSettingsOpen)}
            style={styles.cardItemRow}
            accessible={true}
            accessibilityRole="button"
            accessibilityState={{ expanded: isNotificationSettingsOpen }}
            accessibilityLabel={t('Notification settings') || 'Notification settings'}
            accessibilityHint={isNotificationSettingsOpen ? 'Double tap to collapse notification settings' : 'Double tap to expand notification settings'}
          >
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconBell color={primaryAccent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Notification settings') || 'Notification settings'}
              </Text>
            </View>
            <IconChevronDown color={colors.textSecondary} isExpanded={isNotificationSettingsOpen} />
          </TouchableOpacity>

          {/* Expanded notification options */}
          {isNotificationSettingsOpen && (
            <View style={[styles.expandedSubOptions, { paddingLeft: 16, paddingRight: 16 }]}>
              <View style={styles.subOptionRow}>
                <Text style={[styles.subOptionLabel, { color: colors.textPrimary }]}>
                  {t('Vibration') || 'Vibration'}
                </Text>
                <Switch
                  value={theme.vibrationEnabled !== false}
                  onValueChange={val => dispatch(setVibrationEnabled(val))}
                  trackColor={{ false: colors.borderColor || '#CCC', true: primaryAccent }}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: theme.vibrationEnabled !== false }}
                  accessibilityLabel={t('Vibration') || 'Vibration'}
                />
              </View>
              <View style={styles.subOptionRow}>
                <Text style={[styles.subOptionLabel, { color: colors.textPrimary }]}>
                  {t('Default reminder on new tasks') || 'Default reminder on new tasks'}
                </Text>
                <Switch
                  value={Boolean(theme.defaultReminderEnabled)}
                  onValueChange={val => dispatch(setDefaultReminderEnabled(val))}
                  trackColor={{ false: colors.borderColor || '#CCC', true: primaryAccent }}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: !!theme.defaultReminderEnabled }}
                  accessibilityLabel={t('Default reminder on new tasks') || 'Default reminder on new tasks'}
                />
              </View>

              {/* Global Default Reminder Time (Dropdown Select for Full Visibility) */}
              {(() => {
                const currentGlobal = theme.defaultReminderEnabled
                  ? (theme.defaultReminderTime || '30 min before')
                  : 'None';
                const currentGlobalOpt =
                  DEFAULT_REMINDER_OPTIONS.find((o) => o.value === currentGlobal) || DEFAULT_REMINDER_OPTIONS[0];
                const isGlobalOpen = openReminderDropdownId === 'global';
                return (
                  <View style={{ marginTop: 8, marginBottom: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textPrimary, flex: 1 }}>
                        {t('Default reminder time') || 'Default reminder time'}
                      </Text>
                      <TouchableOpacity
                        testID="global_default_reminder_dropdown"
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: isGlobalOpen }}
                        accessibilityLabel={`${t('Default reminder time') || 'Default reminder time'}: ${t(currentGlobalOpt.label) || currentGlobalOpt.label}`}
                        onPress={() => setOpenReminderDropdownId(isGlobalOpen ? null : 'global')}
                        style={[
                          styles.reminderDropdownBtn,
                          {
                            backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F4F3F8',
                            borderColor: isGlobalOpen ? primaryAccent : (colors.borderColor || '#E5E7EB'),
                          },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 13,
                            fontWeight: '700',
                            color: currentGlobal !== 'None' ? primaryAccent : colors.textPrimary,
                            marginRight: 8,
                            flexShrink: 1,
                          }}
                        >
                          {t(currentGlobalOpt.label) || currentGlobalOpt.label}
                        </Text>
                        <IconChevronDown color={colors.textSecondary} size={15} isExpanded={isGlobalOpen} />
                      </TouchableOpacity>
                    </View>

                    {isGlobalOpen && (
                      <View
                        style={[
                          styles.reminderDropdownMenu,
                          {
                            backgroundColor: isDark ? '#23222E' : '#F8F7FC',
                            borderColor: colors.borderColor || '#E5E7EB',
                          },
                        ]}
                      >
                        {DEFAULT_REMINDER_OPTIONS.map((opt, idx) => {
                          const isSelected = currentGlobal === opt.value;
                          const isLast = idx === DEFAULT_REMINDER_OPTIONS.length - 1;
                          return (
                            <TouchableOpacity
                              key={`global_rem_${opt.value}`}
                              testID={`global_default_reminder_${opt.value}`}
                              accessible={true}
                              accessibilityRole="button"
                              accessibilityState={{ selected: isSelected }}
                              accessibilityLabel={t(opt.label) || opt.label}
                              onPress={() => {
                                if (opt.value === 'None') {
                                  dispatch(setDefaultReminderTime('None'));
                                  dispatch(setDefaultReminderEnabled(false));
                                } else {
                                  dispatch(setDefaultReminderTime(opt.value));
                                  dispatch(setDefaultReminderEnabled(true));
                                }
                                setOpenReminderDropdownId(null);
                              }}
                              style={[
                                styles.reminderDropdownItem,
                                !isLast && { borderBottomWidth: 1, borderBottomColor: colors.borderColor || 'rgba(128,128,128,0.15)' },
                                isSelected && { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(103,80,164,0.08)' },
                              ]}
                            >
                              <Text
                                style={{
                                  fontSize: 13,
                                  fontWeight: isSelected ? '700' : '500',
                                  color: isSelected ? primaryAccent : colors.textPrimary,
                                  flex: 1,
                                }}
                              >
                                {t(opt.label) || opt.label}
                              </Text>
                              {isSelected && (
                                <Text style={{ fontSize: 14, fontWeight: '700', color: primaryAccent }}>✓</Text>
                              )}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}
                  </View>
                );
              })()}

              {/* Per-Board Default Reminders (Dropdown Selects for Full Visibility) */}
              {Array.isArray(boards) && boards.length > 0 && (
                <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.borderColor || 'rgba(128,128,128,0.15)' }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginBottom: 8 }}>
                    {t('Board default reminders') || 'Board default reminders'}
                  </Text>
                  {boards.map((b) => {
                    const bId = b.id || b._id;
                    if (!bId) return null;
                    const boardOverride = theme.boardDefaultReminders?.[bId] || 'default';
                    const bColor = getBoardColor(b, boards);
                    const boardReminderOpts = [
                      { label: t('Global') || 'Global', value: 'default' },
                      ...DEFAULT_REMINDER_OPTIONS,
                    ];
                    const selectedBoardOpt =
                      boardReminderOpts.find((o) => o.value === boardOverride) || boardReminderOpts[0];
                    const isBoardDropdownOpen = openReminderDropdownId === `board_${bId}`;
                    const boardDisplayName = b.name === 'Main' ? (t('Main') || 'Main') : b.name;

                    return (
                      <View key={`board_rem_row_${bId}`} style={{ marginBottom: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, marginRight: 6 }}>
                            <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: bColor }} />
                            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: colors.textPrimary, flex: 1 }}>
                              {boardDisplayName}
                            </Text>
                          </View>

                          <TouchableOpacity
                            testID={`board_default_reminder_dropdown_${bId}`}
                            accessible={true}
                            accessibilityRole="button"
                            accessibilityState={{ expanded: isBoardDropdownOpen }}
                            accessibilityLabel={`${boardDisplayName}: ${t(selectedBoardOpt.label) || selectedBoardOpt.label}`}
                            onPress={() => setOpenReminderDropdownId(isBoardDropdownOpen ? null : `board_${bId}`)}
                            style={[
                              styles.reminderDropdownBtn,
                              {
                                backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F4F3F8',
                                borderColor: isBoardDropdownOpen
                                  ? primaryAccent
                                  : boardOverride !== 'default'
                                  ? primaryAccent
                                  : (colors.borderColor || '#E5E7EB'),
                              },
                            ]}
                          >
                            <Text
                              numberOfLines={1}
                              style={{
                                fontSize: 12,
                                fontWeight: boardOverride !== 'default' ? '700' : '600',
                                color: boardOverride !== 'default' ? primaryAccent : colors.textPrimary,
                                marginRight: 8,
                                flexShrink: 1,
                              }}
                            >
                              {t(selectedBoardOpt.label) || selectedBoardOpt.label}
                            </Text>
                            <IconChevronDown color={colors.textSecondary} size={14} isExpanded={isBoardDropdownOpen} />
                          </TouchableOpacity>
                        </View>

                        {isBoardDropdownOpen && (
                          <View
                            style={[
                              styles.reminderDropdownMenu,
                              {
                                backgroundColor: isDark ? '#23222E' : '#F8F7FC',
                                borderColor: colors.borderColor || '#E5E7EB',
                              },
                            ]}
                          >
                            {boardReminderOpts.map((opt, idx) => {
                              const isSel = boardOverride === opt.value;
                              const isLast = idx === boardReminderOpts.length - 1;
                              return (
                                <TouchableOpacity
                                  key={`b_rem_${bId}_${opt.value}`}
                                  accessible={true}
                                  accessibilityRole="button"
                                  accessibilityState={{ selected: isSel }}
                                  accessibilityLabel={t(opt.label) || opt.label}
                                  onPress={() => {
                                    dispatch(setBoardDefaultReminder({ boardId: bId, reminder: opt.value }));
                                    setOpenReminderDropdownId(null);
                                  }}
                                  style={[
                                    styles.reminderDropdownItem,
                                    !isLast && { borderBottomWidth: 1, borderBottomColor: colors.borderColor || 'rgba(128,128,128,0.15)' },
                                    isSel && { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(103,80,164,0.08)' },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      fontSize: 13,
                                      fontWeight: isSel ? '700' : '500',
                                      color: isSel ? primaryAccent : colors.textPrimary,
                                      flex: 1,
                                    }}
                                  >
                                    {t(opt.label) || opt.label}
                                  </Text>
                                  {isSel && (
                                    <Text style={{ fontSize: 14, fontWeight: '700', color: primaryAccent }}>✓</Text>
                                  )}
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          {/* Notification sound */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              setSoundPickerOpen(!isSoundPickerOpen);
              if (!isSoundPickerOpen) setAlarmSoundPickerOpen(false);
            }}
            style={styles.cardItemRow}
            accessible={true}
            accessibilityRole="button"
            accessibilityState={{ expanded: isSoundPickerOpen }}
            accessibilityLabel={`${t('Notification sound') || 'Notification sound'}. ${currentNotificationSoundName}`}
            accessibilityHint={isSoundPickerOpen ? 'Double tap to close sound list' : 'Double tap to open sound list'}
          >
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconSpeaker color={primaryAccent} />
            </View>
            <View style={{ flex: 1, marginRight: 12, justifyContent: 'center' }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Notification sound') || 'Notification sound'}
              </Text>
              <Text style={[styles.itemSubtitleValue, { color: colors.textSecondary }]}>
                {currentNotificationSoundName}
              </Text>
            </View>
            <IconChevronDown color={colors.textSecondary} isExpanded={isSoundPickerOpen} />
          </TouchableOpacity>

          {/* Expanded notification sound options */}
          {isSoundPickerOpen && (
            <ScrollView nestedScrollEnabled={true} style={[styles.expandedSubOptions, { maxHeight: 280 }]} showsVerticalScrollIndicator={true}>
              {ALL_SOUND_OPTIONS.map(snd => {
                const isSelected = (theme.notificationSound || 'notification.wav') === snd.value;
                return (
                  <TouchableOpacity
                    key={`notif_${snd.value}`}
                    style={styles.soundItemRow}
                    onPress={() => {
                      dispatch(setNotificationSound(snd.value));
                      playSoundPreview(snd.value);
                    }}
                    accessible={true}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    accessibilityLabel={`${snd.label}${isSelected ? ', selected' : ''}`}
                    accessibilityHint="Double tap to select this sound"
                  >
                    <Text style={[
                      styles.soundItemText, 
                      { 
                        color: isSelected ? primaryAccent : colors.textPrimary,
                        fontWeight: isSelected ? '700' : '500'
                      }
                    ]}>
                      {snd.label}
                    </Text>
                    {isSelected && (
                      <Text style={{ color: primaryAccent, fontWeight: 'bold' }}>✓</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          {/* Alarm sound */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              setAlarmSoundPickerOpen(!isAlarmSoundPickerOpen);
              if (!isAlarmSoundPickerOpen) setSoundPickerOpen(false);
            }}
            style={styles.cardItemRow}
            accessible={true}
            accessibilityRole="button"
            accessibilityState={{ expanded: isAlarmSoundPickerOpen }}
            accessibilityLabel={`${t('Alarm sound') || 'Alarm sound'}. ${currentAlarmSoundName}`}
            accessibilityHint={isAlarmSoundPickerOpen ? 'Double tap to close alarm sound list' : 'Double tap to open alarm sound list'}
          >
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconAlarm color={primaryAccent} />
            </View>
            <View style={{ flex: 1, marginRight: 12, justifyContent: 'center' }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Alarm sound') || 'Alarm sound'}
              </Text>
              <Text style={[styles.itemSubtitleValue, { color: colors.textSecondary }]}>
                {currentAlarmSoundName}
              </Text>
            </View>
            <IconChevronDown color={colors.textSecondary} isExpanded={isAlarmSoundPickerOpen} />
          </TouchableOpacity>

          {/* Expanded alarm sound options */}
          {isAlarmSoundPickerOpen && (
            <ScrollView nestedScrollEnabled={true} style={[styles.expandedSubOptions, { maxHeight: 280 }]} showsVerticalScrollIndicator={true}>
              {ALL_SOUND_OPTIONS.map(snd => {
                const isSelected = (theme.alarmSound || 'bass_alarm.mp3') === snd.value;
                return (
                  <TouchableOpacity
                    key={`alarm_${snd.value}`}
                    style={styles.soundItemRow}
                    onPress={() => {
                      dispatch(setAlarmSound(snd.value));
                      playSoundPreview(snd.value);
                    }}
                    accessible={true}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    accessibilityLabel={`${snd.label}${isSelected ? ', selected' : ''}`}
                    accessibilityHint="Double tap to select this alarm sound"
                  >
                    <Text style={[
                      styles.soundItemText, 
                      { 
                        color: isSelected ? primaryAccent : colors.textPrimary,
                        fontWeight: isSelected ? '700' : '500'
                      }
                    ]}>
                      {snd.label}
                    </Text>
                    {isSelected && (
                      <Text style={{ color: primaryAccent, fontWeight: 'bold' }}>✓</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          {/* Default snooze */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => setSnoozePickerOpen(!isSnoozePickerOpen)}
            style={styles.cardItemRow}
            accessible={true}
            accessibilityRole="button"
            accessibilityState={{ expanded: isSnoozePickerOpen }}
            accessibilityLabel={`${t('Default Snooze') || 'Default snooze'}. ${formatSnoozeTime(defaultSnoozeTime)}`}
          >
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconClock color={primaryAccent} />
            </View>
            <View style={{ flex: 1, marginRight: 12, justifyContent: 'center' }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Default Snooze') || 'Default snooze'}
              </Text>
              <Text style={[styles.itemSubtitleValue, { color: colors.textSecondary }]}>
                {formatSnoozeTime(defaultSnoozeTime)}
              </Text>
            </View>
            <IconChevronDown color={colors.textSecondary} isExpanded={isSnoozePickerOpen} />
          </TouchableOpacity>

          {/* Expanded snooze options */}
          {isSnoozePickerOpen && (
            <View style={styles.expandedSubOptions}>
              {snoozeOptions.map(opt => {
                const isSelected = defaultSnoozeTime === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={styles.soundItemRow}
                    onPress={() => {
                      dispatch(setDefaultSnoozeTime(opt.value));
                      setSnoozePickerOpen(false);
                    }}
                    accessible={true}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    accessibilityLabel={`${opt.label}${isSelected ? ', selected' : ''}`}
                  >
                    <Text style={[
                      styles.soundItemText, 
                      { 
                        color: isSelected ? primaryAccent : colors.textPrimary,
                        fontWeight: isSelected ? '700' : '500'
                      }
                    ]}>
                      {opt.label}
                    </Text>
                    {isSelected && (
                      <Text style={{ color: primaryAccent, fontWeight: 'bold' }}>✓</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

          {/* Android Auto mute sounds toggle */}
          <View style={styles.cardItemRow}>
            <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
              <IconCar color={primaryAccent} />
            </View>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                {t('Mute on Android Auto') || 'Mute on Android Auto'}
              </Text>
              <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                {t('Silence alarm and notification sounds while connected to car') || 'Silence alarm and notification sounds while connected to car'}
              </Text>
            </View>
            <Switch
              value={theme.androidAutoEnabled !== false}
              onValueChange={(val) => dispatch(setAndroidAutoEnabled(val))}
              trackColor={{ true: primaryAccent, false: colors.borderColor }}
              accessibilityRole="switch"
              accessibilityState={{ checked: theme.androidAutoEnabled !== false }}
              accessibilityLabel={t('Mute on Android Auto') || 'Mute on Android Auto'}
              accessibilityHint={t('Silence alarm and notification sounds while connected to car') || 'Silence alarm and notification sounds while connected to car'}
            />
          </View>
        </View>

        {/* Tip Banner Card (matching Image 3 lavender card) */}
        <View style={[styles.tipBannerCard, { backgroundColor: isDark ? 'rgba(93, 69, 219, 0.20)' : 'rgba(93, 69, 219, 0.08)' }]}>
          <View style={styles.tipHeaderRow}>
            <IconInfo color={primaryAccent} size={18} />
            <Text style={[styles.tipTitle, { color: colors.textPrimary, marginLeft: 8 }]}>
              {t('Your day, your rhythm') || 'Your day, your rhythm'}
            </Text>
          </View>
          <Text style={[styles.tipBody, { color: colors.textSecondary }]}>
            {t("Set reminders on individual tasks. You're in control of when they notify you.") || "Set reminders on individual tasks. You're in control of when they notify you."}
          </Text>
        </View>
          </>
        )}

        {/* Privacy & Data (GDPR & CCPA Compliance) - Collapsible & Adjustable */}
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={togglePrivacySection}
          style={styles.collapsibleSectionHeader}
          accessible={true}
          accessibilityRole="button"
          accessibilityState={{ expanded: isPrivacyExpanded }}
          accessibilityLabel={`${t('Privacy & Data (GDPR)') || 'Privacy & Data (GDPR)'}. ${isPrivacyExpanded ? (t('Tap to collapse') || 'Tap to collapse') : (t('Tap to expand') || 'Tap to expand')}`}
        >
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginRight: 8 }}>
            <Text style={[styles.sectionHeadingText, { color: colors.textSecondary, flexShrink: 1 }]}>
              {t('Privacy & Data (GDPR)') || 'Privacy & Data (GDPR)'}
            </Text>
            <View style={[styles.badgePill, { backgroundColor: isDark ? 'rgba(93, 69, 219, 0.20)' : 'rgba(93, 69, 219, 0.10)', flexShrink: 0 }]}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: primaryAccent }}>
                {isPrivacyExpanded ? (t('Tap to collapse') || 'Tap to collapse') : (t('Tap to expand') || 'Tap to expand')}
              </Text>
            </View>
          </View>
          <IconChevronDown color={colors.textSecondary} size={18} isExpanded={isPrivacyExpanded} />
        </TouchableOpacity>

        {isPrivacyExpanded && (
          <View style={[styles.groupedCard, { backgroundColor: colors.bgCard, borderColor: colors.borderColor }]}>
            {/* Privacy Policy */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => setPrivacyModalVisible(true)}
              style={styles.cardItemRow}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`${t('Privacy & Security Policy') || 'Privacy & Security Policy'}. ${t('Local storage, AES-256 encryption, zero ad trackers') || 'Local storage, AES-256 encryption, zero ad trackers'}`}
              accessibilityHint={t('Opens privacy policy and data protection disclosures') || 'Opens privacy policy and data protection disclosures'}
            >
              <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
                <IconShield color={primaryAccent} />
              </View>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                  {t('Privacy & Security Policy') || 'Privacy & Security Policy'}
                </Text>
                <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                  {t('Local storage, AES-256 encryption, zero ad trackers') || 'Local storage, AES-256 encryption, zero ad trackers'}
                </Text>
              </View>
              <IconChevronRight color={colors.textSecondary} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

            {/* Export JSON (GDPR Art. 20 Data Portability) */}
            <TouchableOpacity
              activeOpacity={0.75}
              disabled={isExporting || isImporting}
              onPress={handleExportJson}
              style={styles.cardItemRow}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`${t('Export All Data (JSON)') || 'Export All Data (JSON)'}. ${t('GDPR Art. 20 Data Portability · Full JSON backup') || 'GDPR Art. 20 Data Portability · Full JSON backup'}`}
              accessibilityHint={t('Exports complete data backup as a JSON file') || 'Exports complete data backup as a JSON file'}
            >
              <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
                <IconDownload color={primaryAccent} />
              </View>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                  {t('Export All Data (JSON)') || 'Export All Data (JSON)'}
                </Text>
                <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                  {t('GDPR Art. 20 Data Portability · Full JSON backup') || 'GDPR Art. 20 Data Portability · Full JSON backup'}
                </Text>
              </View>
              <IconChevronRight color={colors.textSecondary} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

            {/* Import JSON */}
            <TouchableOpacity
              activeOpacity={0.75}
              disabled={isExporting || isImporting}
              onPress={handleImportJson}
              style={styles.cardItemRow}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`${t('Import Data (JSON)') || 'Import Data (JSON)'}. ${t('Restore backup or task list from JSON') || 'Restore backup or task list from JSON'}`}
              accessibilityHint={t('Restores data backup or tasks from a JSON file') || 'Restores data backup or tasks from a JSON file'}
            >
              <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
                <IconUpload color={primaryAccent} />
              </View>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                  {t('Import Data (JSON)') || 'Import Data (JSON)'}
                </Text>
                <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                  {t('Restore backup or task list from JSON') || 'Restore backup or task list from JSON'}
                </Text>
              </View>
              <IconChevronRight color={colors.textSecondary} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

            {/* Export CSV (Spreadsheet) */}
            <TouchableOpacity
              activeOpacity={0.75}
              disabled={isExporting || isImporting}
              onPress={handleExportCsv}
              style={styles.cardItemRow}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`${t('Export Tasks (CSV)') || 'Export Tasks (CSV)'}. ${t('Formatted for spreadsheets · Excel, Sheets, Numbers') || 'Formatted for spreadsheets · Excel, Sheets, Numbers'}`}
              accessibilityHint={t('Exports tasks as a CSV spreadsheet') || 'Exports tasks as a CSV spreadsheet'}
            >
              <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
                <IconSpreadsheet color={primaryAccent} />
              </View>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                  {t('Export Tasks (CSV)') || 'Export Tasks (CSV)'}
                </Text>
                <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                  {t('Formatted for spreadsheets · Excel, Sheets, Numbers') || 'Formatted for spreadsheets · Excel, Sheets, Numbers'}
                </Text>
              </View>
              <IconChevronRight color={colors.textSecondary} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

            {/* Import CSV */}
            <TouchableOpacity
              activeOpacity={0.75}
              disabled={isExporting || isImporting}
              onPress={handleImportCsv}
              style={styles.cardItemRow}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`${t('Import Tasks (CSV)') || 'Import Tasks (CSV)'}. ${t('Import spreadsheet tasks from Excel or Google Sheets') || 'Import spreadsheet tasks from Excel or Google Sheets'}`}
              accessibilityHint={t('Imports tasks from a CSV spreadsheet') || 'Imports tasks from a CSV spreadsheet'}
            >
              <View style={[styles.iconWrapper, { backgroundColor: iconBg }]} accessible={false} importantForAccessibility="no">
                <IconImportCsv color={primaryAccent} />
              </View>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                  {t('Import Tasks (CSV)') || 'Import Tasks (CSV)'}
                </Text>
                <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                  {t('Import spreadsheet tasks from Excel or Google Sheets') || 'Import spreadsheet tasks from Excel or Google Sheets'}
                </Text>
              </View>
              <IconChevronRight color={colors.textSecondary} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.borderColor || '#F0F0F4' }]} />

            {/* Erase All Data & Reset (GDPR Art. 17 Right to Erasure) */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={handleEraseAllData}
              style={styles.cardItemRow}
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={`${t('Erase All Data & Reset') || 'Erase All Data & Reset'}. ${t('GDPR Art. 17 Right to Erasure · Permanent wipe') || 'GDPR Art. 17 Right to Erasure · Permanent wipe'}`}
              accessibilityHint={t('Permanently deletes all tasks, lists, settings and resets the app') || 'Permanently deletes all tasks, lists, settings and resets the app'}
            >
              <View style={[styles.iconWrapper, { backgroundColor: isDark ? 'rgba(229, 57, 53, 0.15)' : '#FFEBEE' }]} accessible={false} importantForAccessibility="no">
                <IconTrash color="#E53935" />
              </View>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.itemTitle, { color: '#E53935' }]}>
                  {t('Erase All Data & Reset') || 'Erase All Data & Reset'}
                </Text>
                <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                  {t('GDPR Art. 17 Right to Erasure · Permanent wipe') || 'GDPR Art. 17 Right to Erasure · Permanent wipe'}
                </Text>
              </View>
              <IconChevronRight color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
        )}

        {/* More Options / Advanced Card - Collapsible & Adjustable */}
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={toggleMoreSection}
          style={[styles.collapsibleSectionHeader, { marginTop: 24 }]}
          accessible={true}
          accessibilityRole="button"
          accessibilityState={{ expanded: isMoreExpanded }}
          accessibilityLabel={`${t('More') || 'More'}. ${isMoreExpanded ? (t('Tap to collapse') || 'Tap to collapse') : (t('Tap to expand') || 'Tap to expand')}`}
        >
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginRight: 8 }}>
            <Text style={[styles.sectionHeadingText, { color: colors.textSecondary, flexShrink: 1 }]}>
              {t('More') || 'More'}
            </Text>
            <View style={[styles.badgePill, { backgroundColor: isDark ? 'rgba(93, 69, 219, 0.20)' : 'rgba(93, 69, 219, 0.10)', flexShrink: 0 }]}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: primaryAccent }}>
                {isMoreExpanded ? (t('Tap to collapse') || 'Tap to collapse') : (t('Tap to expand') || 'Tap to expand')}
              </Text>
            </View>
          </View>
          <IconChevronDown color={colors.textSecondary} size={18} isExpanded={isMoreExpanded} />
        </TouchableOpacity>

        {isMoreExpanded && (
          <View style={[styles.groupedCard, { backgroundColor: colors.bgCard, borderColor: colors.borderColor }]}>
            <TouchableOpacity accessibilityRole="button"
              activeOpacity={0.75}
              onPress={() => setAutoManageModalVisible(true)}
              style={styles.cardItemRow}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                  {t('Task Automations & Cleanup') || 'Task Automations & Cleanup'}
                </Text>
              </View>
              <IconChevronRight color={colors.textSecondary} />
            </TouchableOpacity>

            {isDebuggerUnlocked && (
              <>
                <View style={[styles.divider, { marginLeft: 16, backgroundColor: colors.borderColor || '#F0F0F4' }]} />

                <TouchableOpacity accessibilityRole="button"
                  testID="settings_debugger_btn"
                  activeOpacity={0.75}
                  onPress={() => navigation.navigate('DevLogs')}
                  style={styles.cardItemRow}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                      {t('Debugger & System Logs') || 'Debugger & System Logs'}
                    </Text>
                    <Text style={[styles.itemSubtitle, { color: colors.textSecondary }]}>
                      {t('Diagnose notifications, alarms, scheduler & logs') || 'Diagnose notifications, alarms, scheduler & logs'}
                    </Text>
                  </View>
                  <IconChevronRight color={colors.textSecondary} />
                </TouchableOpacity>
              </>
            )}

            <View style={[styles.divider, { marginLeft: 16, backgroundColor: colors.borderColor || '#F0F0F4' }]} />

            <TouchableWithoutFeedback
              testID="settings_version_row"
              onPress={handleVersionPress}
            >
              <View
                style={[
                  styles.cardItemRow,
                  Platform.OS === 'web' && { cursor: 'default', userSelect: 'none' },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                    {t('Version') || 'Version'}
                  </Text>
                </View>
                <Text testID="settings_version_text" style={[styles.itemValueText, { color: colors.textSecondary }]}>
                  {appVersionDisplay}
                </Text>
              </View>
            </TouchableWithoutFeedback>
          </View>
        )}
      </ScrollView>

      {/* Modals */}
      <ThemeSettingsModal
        isVisible={isThemeModalVisible}
        onClose={() => setThemeModalVisible(false)}
      />

      <ChooseLanguageModal
        isVisible={isLanguageModalVisible}
        onClose={() => setLanguageModalVisible(false)}
      />

      <ChooseLanguageModal
        isVisible={isSecondaryLanguageModalVisible}
        onClose={() => setSecondaryLanguageModalVisible(false)}
        mode="secondary"
        selectedValue={theme.secondaryDictationLanguage || ''}
        onSelectLanguage={(code) => dispatch(setSecondaryDictationLanguage(code))}
        titleText={t('Secondary Dictation Language') || 'Secondary Dictation Language'}
        subtitleText={t('Switch between two languages when dictating notes.') || 'Switch between two languages when dictating notes.'}
      />

      <AutoManageSettings
        isVisible={isAutoManageModalVisible}
        onClose={() => setAutoManageModalVisible(false)}
      />

      <PromptModal
        isVisible={pinPromptVisible}
        title={t('Set PIN') || 'Set PIN'}
        message={t('Enter a 4-digit PIN') || 'Enter a 4-digit PIN'}
        defaultValue=""
        onCancel={() => setPinPromptVisible(false)}
        onSubmit={handleSetPin}
        submitText={t('Save') || 'Save'}
        maxLength={4}
        keyboardType="numeric"
      />

      <PrivacyPolicyModal
        isVisible={isPrivacyModalVisible}
        onClose={() => setPrivacyModalVisible(false)}
      />

      <ConfirmModal
        isVisible={confirmConfig.isVisible}
        title={confirmConfig.title}
        message={confirmConfig.message}
        confirmText={confirmConfig.confirmText}
        cancelText={confirmConfig.cancelText}
        isDestructive={confirmConfig.isDestructive}
        hideCancel={confirmConfig.hideCancel}
        onConfirm={confirmConfig.onConfirm}
        onCancel={() => setConfirmConfig(prev => ({ ...prev, isVisible: false }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 28,
  },
  topHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  screenTitle: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 2,
  },
  screenSubtitle: {
    fontSize: 13,
  },
  headerIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionHeading: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 10,
    marginLeft: 4,
  },
  collapsibleSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 10,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  sectionHeadingText: {
    fontSize: 13,
    fontWeight: '600',
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  groupedCard: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 2,
  },
  cardItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  iconWrapper: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  itemTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  itemSubtitle: {
    fontSize: 12,
  },
  itemSubtitleValue: {
    fontSize: 13,
    fontWeight: '400',
    marginTop: 2,
  },
  itemValueText: {
    fontSize: 13,
    fontWeight: '500',
  },
  divider: {
    height: 1,
    marginLeft: 68,
  },
  expandedSubOptions: {
    paddingLeft: 68,
    paddingRight: 16,
    paddingBottom: 12,
  },
  subOptionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  subOptionLabel: {
    fontSize: 13,
    flex: 1,
    flexShrink: 1,
    marginRight: 12,
  },
  reminderDropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    minWidth: 138,
    maxWidth: 195,
  },
  reminderDropdownMenu: {
    marginTop: 6,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  reminderDropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  soundItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  soundItemText: {
    fontSize: 14,
  },
  tipBannerCard: {
    borderRadius: 20,
    padding: 16,
    marginTop: 8,
    marginBottom: 10,
  },
  tipHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  tipTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  tipBody: {
    fontSize: 13,
    lineHeight: 18,
    marginLeft: 26,
  },
  calendarSyncNowBtn: {
    marginTop: 12,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarSyncNowBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
