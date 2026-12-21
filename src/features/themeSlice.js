import AsyncStorage from '@react-native-async-storage/async-storage';
import { CryptoStorage } from '../utils/cryptoStorage.js';
import { createSlice } from '@reduxjs/toolkit';

const getNativeThemeMode = () => {
  try {
    const alarmMod = require('../../modules/expo-task-alarm');
    if (alarmMod && typeof alarmMod.getSavedThemeMode === 'function') {
      return alarmMod.getSavedThemeMode();
    }
  } catch (e) {}
  return null;
};

const setNativeThemeMode = (mode) => {
  try {
    const alarmMod = require('../../modules/expo-task-alarm');
    if (alarmMod && typeof alarmMod.setSavedThemeMode === 'function') {
      return alarmMod.setSavedThemeMode(mode);
    }
  } catch (e) {}
  return false;
};

const setNativeAndroidAutoMute = (enabled) => {
  try {
    const alarmMod = require('../../modules/expo-task-alarm');
    if (alarmMod && typeof alarmMod.setSavedAndroidAutoMute === 'function') {
      return alarmMod.setSavedAndroidAutoMute(!!enabled);
    }
  } catch (e) {}
  return false;
};

const getSystemScheme = () => {
  try {
    const { Appearance } = require('react-native');
    if (Appearance && typeof Appearance.getColorScheme === 'function') {
      return Appearance.getColorScheme();
    }
  } catch (e) {}
  return 'light';
};

export const loadInitialThemeMode = (loadedTheme = null) => {
  // 1. Pre-loaded theme state if available
  if (loadedTheme?.themeMode) {
    return loadedTheme.themeMode;
  }

  // 2. Web LocalStorage
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const mode = window.localStorage.getItem('app_theme_mode');
      if (mode && (mode === 'dark' || mode === 'light' || mode === 'contrast')) {
        return mode;
      }
      const saved = window.localStorage.getItem('customTheme');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.themeMode) return parsed.themeMode;
      }
    } catch (e) {}
  }

  // 3. Android Native SharedPreferences (synchronous 0ms query from the start)
  try {
    const nativeMode = getNativeThemeMode();
    if (nativeMode && (nativeMode === 'dark' || nativeMode === 'light' || nativeMode === 'contrast')) {
      return nativeMode;
    }
  } catch (e) {}

  // 4. Device System Appearance fallback (Appearance.getColorScheme)
  try {
    const sys = getSystemScheme();
    if (sys === 'dark') return 'dark';
  } catch (e) {}

  return 'light';
};

const loadThemeState = () => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = window.localStorage.getItem('customTheme');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
  }
  return undefined;
};

const loaded = loadThemeState();
const initialState = {
  colors: loaded?.colors || {
    sidebarBg: null,
    mainBg: null,
    textColor: null
  },
  fontSize: loaded?.fontSize || 'normal', // 'small', 'normal', 'big'
  columnWidths: loaded?.columnWidths || {
    taskName: 55,
    dueDate: 15,
    priority: 10
  },
  defaultTaskLimit: loaded?.defaultTaskLimit !== undefined ? loaded.defaultTaskLimit : 10,
  isSettingsOpen: false,
  dateFormat: loaded?.dateFormat || 'short',
  taskNameWrap: loaded?.taskNameWrap || 'wrap',
  timeFormat: loaded?.timeFormat || '12h',
  userPicture: loaded?.userPicture || null,
  headerBackgroundFit: loaded?.headerBackgroundFit || 'cover',
  sourceColor: loaded?.sourceColor || '#6750A4',
  themeMode: loadInitialThemeMode(loaded),
  calendarPanePosition: loaded?.calendarPanePosition || null,
  progressMode: loaded?.progressMode || 'daily',
  defaultSnoozeTime: loaded?.defaultSnoozeTime || 30,
  autoRescheduleTime: loaded?.autoRescheduleTime || '23:59',
  isBoardsCollapsed: loaded?.isBoardsCollapsed || false,
  randomColorDaily: loaded?.randomColorDaily || false,
  lastRandomColorDate: loaded?.lastRandomColorDate || null,
  showRecurringTasksOnBoard: loaded?.showRecurringTasksOnBoard !== undefined ? loaded.showRecurringTasksOnBoard : false,
  
  // Auto-Manage settings
  autoTransferMode: loaded?.autoTransferMode || 'none', // 'none', 'today', 'tomorrow', 'next_workday'
  increasePriorityWhenOverdue: loaded?.increasePriorityWhenOverdue || false,
  priorityFrequency: loaded?.priorityFrequency || 'never', // 'daily', 'weekly', 'never'
  removePriorityWhenCompleted: loaded?.removePriorityWhenCompleted || false,
  autoDeleteOverdueDays: loaded?.autoDeleteOverdueDays !== undefined ? loaded.autoDeleteOverdueDays : 0,
  autoDeleteCompletedDays: loaded?.autoDeleteCompletedDays !== undefined ? loaded.autoDeleteCompletedDays : 0,
  confirmBeforeDeletion: loaded?.confirmBeforeDeletion !== undefined ? loaded.confirmBeforeDeletion : true,
  rescheduleTransferredReminders: loaded?.rescheduleTransferredReminders !== undefined ? loaded.rescheduleTransferredReminders : true,
  
  // Reminders
  morningReminder: loaded?.morningReminder || false,
  morningReminderTime: loaded?.morningReminderTime || '08:00',
  eveningReminder: loaded?.eveningReminder || false,
  eveningReminderTime: loaded?.eveningReminderTime || '20:00',
  summaryReminder: loaded?.summaryReminder || false,
  summaryReminderTime: loaded?.summaryReminderTime || '09:00',
  
  // Notification Settings
  alarmPresentationStyle: loaded?.alarmPresentationStyle || 'adaptive',
  alarmSound: loaded?.alarmSound || 'bass_alarm.mp3',
  notificationSound: loaded?.notificationSound || 'notification.wav',
  vibrationEnabled: loaded?.vibrationEnabled !== undefined ? loaded.vibrationEnabled : true,
  // Default false so notifications & alarms play audibly over Android Auto / CarPlay unless user opts in to mute.
  // One-time V2 migration resets legacy persisted `true` defaults from older builds to `false`.
  androidAutoEnabled: loaded?.androidAutoMuteMigratedV2 === true ? Boolean(loaded.androidAutoEnabled) : false,
  androidAutoMuteMigratedV2: true,
  
  // Security
  appPin: loaded?.appPin || null,
  biometricUnlockEnabled: loaded?.biometricUnlockEnabled !== undefined ? loaded.biometricUnlockEnabled : true,
  blockScreenshots: loaded?.blockScreenshots !== undefined ? loaded.blockScreenshots : false,

  // Default Reminder Settings for New Tasks (Google Calendar style global + per-board default reminders)
  defaultReminderEnabled: loaded?.defaultReminderEnabled !== undefined ? loaded.defaultReminderEnabled : false,
  defaultReminderTime: loaded?.defaultReminderTime || '30 min before',
  boardDefaultReminders: loaded?.boardDefaultReminders || {},

  // DB Sync
  dbSyncEnabled: loaded?.dbSyncEnabled !== undefined ? loaded.dbSyncEnabled : true,

  // Calendar Sync (expo-calendar)
  // calendarAlarmsEnabled is always false so TaskFlow's own notification/alarm engine
  // is the single source of truth and Google Calendar never fires duplicate reminders.
  // calendarPushEnabled defaults to false (fetch-only mode: fetch meetings/events from calendar without pushing tasks).
  calendarSyncEnabled: loaded?.calendarSyncEnabled || false,
  calendarPushEnabled: false,
  calendarAlarmsEnabled: false,
  selectedCalendarId: loaded?.selectedCalendarId || null,
  selectedCalendarIds: Array.isArray(loaded?.selectedCalendarIds)
    ? loaded.selectedCalendarIds.filter(Boolean).map(String)
    : (loaded?.selectedCalendarId ? [String(loaded.selectedCalendarId)] : []),
  lastCalendarSyncAt: loaded?.lastCalendarSyncAt || null,
  boardCalendarSync: loaded?.boardCalendarSync || {},

  // Per-Board Automations Map
  boardAutomations: loaded?.boardAutomations || {},

  // Regional Currency & Habit Streak Preferences
  currencyCode: loaded?.currencyCode || 'auto',
  boardCurrencies: loaded?.boardCurrencies || {},
  habitStreakMode: loaded?.habitStreakMode || 'grace',
  boardExpensesSettings: loaded?.boardExpensesSettings || {},

  // Voice Dictation Secondary Language ('' = disabled / single language)
  secondaryDictationLanguage: loaded?.secondaryDictationLanguage || '',

  // Navigation & Drawer
  isGoogleDrawerOpen: false,
  jumpToTodayTrigger: 0
};

const themeSlice = createSlice({
  name: 'theme',
  initialState,
  reducers: {
    setGoogleDrawerOpen: (state, action) => {
      state.isGoogleDrawerOpen = action.payload;
    },
    triggerJumpToToday: (state) => {
      state.jumpToTodayTrigger = Date.now();
    },
    hydrateThemeState: (state, action) => {
      if (action.payload?.themeMode) {
        try { setNativeThemeMode(action.payload.themeMode); } catch (e) {}
        if (typeof window !== 'undefined' && window.localStorage) {
          try { window.localStorage.setItem('app_theme_mode', action.payload.themeMode); } catch (e) {}
        }
      }
      const hasV2AutoMuteFlag = action.payload?.androidAutoMuteMigratedV2 === true;
      const resolvedAndroidAutoMute = hasV2AutoMuteFlag ? Boolean(action.payload.androidAutoEnabled) : false;
      try { setNativeAndroidAutoMute(resolvedAndroidAutoMute); } catch (e) {}
      const next = {
        ...state,
        ...action.payload,
        calendarAlarmsEnabled: false,
        calendarPushEnabled: false,
        androidAutoEnabled: resolvedAndroidAutoMute,
        androidAutoMuteMigratedV2: true,
      };
      if (!Array.isArray(next.selectedCalendarIds) || (next.selectedCalendarIds.length === 0 && next.selectedCalendarId)) {
        next.selectedCalendarIds = next.selectedCalendarId ? [String(next.selectedCalendarId)] : [];
      }
      return next;
    },
    setThemeColor: (state, action) => {
      const { key, value } = action.payload;
      state.colors[key] = value;
    },
    setFontSize: (state, action) => {
      state.fontSize = action.payload;
    },
    setSourceColor: (state, action) => {
      state.sourceColor = action.payload;
    },
    setThemeMode: (state, action) => {
      state.themeMode = action.payload;
      try { setNativeThemeMode(action.payload); } catch (e) {}
      if (typeof window !== 'undefined' && window.localStorage) {
        try { window.localStorage.setItem('app_theme_mode', action.payload); } catch (e) {}
      }
    },
    setColumnWidth: (state, action) => {
      const { key, value } = action.payload;
      state.columnWidths[key] = value;
    },
    toggleSettingsOpen: (state, action) => {
      if (action.payload !== undefined) {
        state.isSettingsOpen = action.payload;
      } else {
        state.isSettingsOpen = !state.isSettingsOpen;
      }
    },
    setAppPin: (state, action) => {
      state.appPin = action.payload;
    },
    setBiometricUnlockEnabled: (state, action) => {
      state.biometricUnlockEnabled = action.payload;
    },
    setAlarmSound: (state, action) => {
      state.alarmSound = action.payload;
    },
    setAlarmPresentationStyle: (state, action) => {
      state.alarmPresentationStyle = action.payload;
    },
    setNotificationSound: (state, action) => {
      state.notificationSound = action.payload;
    },
    setVibrationEnabled: (state, action) => {
      state.vibrationEnabled = action.payload;
    },
    resetTheme: (state) => {
      state.colors = {
        sidebarBg: null,
        mainBg: null,
        textColor: null
      };
      state.fontSize = 'normal';
      state.columnWidths = {
        taskName: 55,
        dueDate: 15,
        priority: 10
      };
      state.defaultTaskLimit = 10;
      state.dateFormat = 'short';
      state.taskNameWrap = 'wrap';
      state.timeFormat = '12h';
      state.sourceColor = '#6750A4';
      state.themeMode = 'system';
      state.userPicture = null;
      state.headerBackgroundFit = 'cover';
      state.calendarPanePosition = null;
      state.progressMode = 'daily';
      state.defaultSnoozeTime = 30;
      state.autoRescheduleTime = '09:00';
      state.isBoardsCollapsed = false;
      state.randomColorDaily = false;
      state.lastRandomColorDate = null;
      state.showRecurringTasksOnBoard = false;
      state.blockScreenshots = false;
      
      // Reset auto-manage settings
      state.autoTransferMode = 'none';
      state.increasePriorityWhenOverdue = false;
      state.priorityFrequency = 'never';
      state.removePriorityWhenCompleted = false;
      state.autoDeleteOverdueDays = 0;
      state.autoDeleteCompletedDays = 0;
      state.confirmBeforeDeletion = true;
      state.morningReminder = false;
      state.morningReminderTime = '08:00';
      state.eveningReminder = false;
      state.eveningReminderTime = '20:00';
      state.summaryReminder = false;
      state.summaryReminderTime = '09:00';
      state.currencyCode = 'auto';
      state.boardCurrencies = {};
      state.habitStreakMode = 'grace';

      AsyncStorage.removeItem('customTheme');
    },
    setDefaultTaskLimit: (state, action) => {
      state.defaultTaskLimit = Math.max(1, Number(action.payload) || 1);
    },
    setDateFormat: (state, action) => {
      state.dateFormat = action.payload;
    },
    setTaskNameWrap: (state, action) => {
      state.taskNameWrap = action.payload;
    },
    setTimeFormat: (state, action) => {
      state.timeFormat = action.payload;
    },
    setUserPicture: (state, action) => {
      state.userPicture = action.payload;
    },
    setHeaderBackgroundFit: (state, action) => {
      state.headerBackgroundFit = action.payload;
    },
    setCalendarPanePosition: (state, action) => {
      state.calendarPanePosition = action.payload;
    },
    setProgressMode: (state, action) => {
      state.progressMode = action.payload;
    },
    setDefaultSnoozeTime: (state, action) => {
      state.defaultSnoozeTime = action.payload;
    },
    setAutoRescheduleTime: (state, action) => {
      state.autoRescheduleTime = action.payload;
    },
    setAutoManageSettings: (state, action) => {
      Object.keys(action.payload).forEach(key => {
        state[key] = action.payload[key];
      });
    },
    setBoardAutoManageSettings: (state, action) => {
      const { boardId, settings } = action.payload;
      if (!state.boardAutomations) {
        state.boardAutomations = {};
      }
      state.boardAutomations[boardId] = settings;
    },
    removeBoardAutoManageSettings: (state, action) => {
      const { boardId } = action.payload;
      if (state.boardAutomations && state.boardAutomations[boardId]) {
        delete state.boardAutomations[boardId];
      }
    },
    setBoardsCollapsed: (state, action) => {
      state.isBoardsCollapsed = action.payload;
    },
    setRandomColorDaily: (state, action) => {
      state.randomColorDaily = action.payload;
    },
    setLastRandomColorDate: (state, action) => {
      state.lastRandomColorDate = action.payload;
    },
    setShowRecurringTasksOnBoard: (state, action) => {
      state.showRecurringTasksOnBoard = action.payload;
    },
    setAndroidAutoEnabled: (state, action) => {
      state.androidAutoEnabled = Boolean(action.payload);
      state.androidAutoMuteMigratedV2 = true;
      try { setNativeAndroidAutoMute(Boolean(action.payload)); } catch (e) {}
    },
    setDefaultReminderEnabled: (state, action) => {
      state.defaultReminderEnabled = action.payload;
    },
    setDefaultReminderTime: (state, action) => {
      state.defaultReminderTime = action.payload;
      if (action.payload && action.payload !== 'None') {
        state.defaultReminderEnabled = true;
      } else if (action.payload === 'None') {
        state.defaultReminderEnabled = false;
      }
    },
    setBoardDefaultReminder: (state, action) => {
      const { boardId, reminder } = action.payload || {};
      if (!boardId) return;
      if (!state.boardDefaultReminders) state.boardDefaultReminders = {};
      if (!reminder || reminder === 'default') {
        delete state.boardDefaultReminders[boardId];
      } else {
        state.boardDefaultReminders[boardId] = reminder;
      }
    },
    setDbSyncEnabled: (state, action) => {
      state.dbSyncEnabled = action.payload;
    },
    setCalendarSyncEnabled: (state, action) => {
      state.calendarSyncEnabled = action.payload;
    },
    setCalendarPushEnabled: (state, action) => {
      state.calendarPushEnabled = Boolean(action.payload);
    },
    setCalendarAlarmsEnabled: (state) => {
      state.calendarAlarmsEnabled = false;
    },
    setSelectedCalendarId: (state, action) => {
      const payload = action.payload;
      if (payload === null || payload === undefined || payload === '') {
        state.selectedCalendarId = null;
        state.selectedCalendarIds = [];
      } else if (Array.isArray(payload)) {
        const clean = Array.from(new Set(payload.filter(Boolean).map(String)));
        state.selectedCalendarIds = clean;
        state.selectedCalendarId = clean[0] || null;
      } else {
        const idStr = String(payload);
        state.selectedCalendarId = idStr;
        state.selectedCalendarIds = [idStr];
      }
    },
    setSelectedCalendarIds: (state, action) => {
      const list = Array.isArray(action.payload) ? action.payload : [];
      const clean = Array.from(new Set(list.filter(Boolean).map(String)));
      state.selectedCalendarIds = clean;
      state.selectedCalendarId = clean[0] || null;
    },
    toggleSelectedCalendarId: (state, action) => {
      const rawId = action.payload;
      if (rawId === null || rawId === undefined || rawId === '') {
        state.selectedCalendarId = null;
        state.selectedCalendarIds = [];
        return;
      }
      const idStr = String(rawId);
      const current = Array.isArray(state.selectedCalendarIds) && state.selectedCalendarIds.length > 0
        ? state.selectedCalendarIds.map(String)
        : (state.selectedCalendarId ? [String(state.selectedCalendarId)] : []);
      const exists = current.includes(idStr);
      const next = exists ? current.filter(id => id !== idStr) : [...current, idStr];
      state.selectedCalendarIds = next;
      state.selectedCalendarId = next[0] || null;
    },
    setLastCalendarSyncAt: (state, action) => {
      state.lastCalendarSyncAt = action.payload;
    },
    setBoardCalendarSync: (state, action) => {
      const { boardId, enabled } = action.payload || {};
      if (!boardId) return;
      if (!state.boardCalendarSync) state.boardCalendarSync = {};
      const key = (String(boardId).toLowerCase() === 'main' || String(boardId).toLowerCase() === 'tasks')
        ? 'main'
        : String(boardId);
      state.boardCalendarSync[key] = Boolean(enabled);
    },
    setBlockScreenshots: (state, action) => {
      state.blockScreenshots = action.payload;
    },
    setCurrencyCode: (state, action) => {
      state.currencyCode = action.payload || 'auto';
    },
    setBoardCurrency: (state, action) => {
      const { boardId, currencyCode } = action.payload || {};
      if (!boardId) return;
      if (!state.boardCurrencies) state.boardCurrencies = {};
      if (!currencyCode || currencyCode === 'auto') {
        delete state.boardCurrencies[boardId];
      } else {
        state.boardCurrencies[boardId] = currencyCode;
      }
    },
    setHabitStreakMode: (state, action) => {
      state.habitStreakMode = action.payload === 'strict' ? 'strict' : 'grace';
    },
    setBoardExpensesSettings: (state, action) => {
      const { boardId, settings } = action.payload || {};
      if (!boardId) return;
      if (!state.boardExpensesSettings) state.boardExpensesSettings = {};
      state.boardExpensesSettings[boardId] = {
        ...(state.boardExpensesSettings[boardId] || {}),
        ...settings,
      };
      persistThemeToStorage(state);
    },
    setSecondaryDictationLanguage: (state, action) => {
      state.secondaryDictationLanguage = action.payload ? String(action.payload) : '';
    }
  }
});

let saveThemeTimeout = null;
let lastThemeToSave = null;

const sanitizeThemeForStorage = (themeState) => {
  if (!themeState) return null;
  const { isSettingsOpen, isGoogleDrawerOpen, jumpToTodayTrigger, ...persisted } = themeState;
  return persisted;
};

export const persistThemeToStorage = (themeState) => {
  lastThemeToSave = themeState;
  if (saveThemeTimeout) {
    clearTimeout(saveThemeTimeout);
  }
  saveThemeTimeout = setTimeout(async () => {
    try {
      const clean = sanitizeThemeForStorage(lastThemeToSave);
      if (clean) {
        await CryptoStorage.setItem('customTheme', JSON.stringify(clean));
        if (clean.themeMode) {
          try { setNativeThemeMode(clean.themeMode); } catch (e) {}
          if (typeof window !== 'undefined' && window.localStorage) {
            try { window.localStorage.setItem('app_theme_mode', clean.themeMode); } catch (e) {}
          }
        }
      }
    } catch (e) {
      console.error('Error saving theme to AsyncStorage:', e);
    }
  }, 300);
};

export const flushPendingThemeSaves = async (getState) => {
  if (saveThemeTimeout) {
    clearTimeout(saveThemeTimeout);
    saveThemeTimeout = null;
  }
  try {
    const raw = getState ? getState().themeReducer : lastThemeToSave;
    const clean = sanitizeThemeForStorage(raw);
    if (clean) {
      await CryptoStorage.setItem('customTheme', JSON.stringify(clean));
      if (clean.themeMode) {
        try { setNativeThemeMode(clean.themeMode); } catch (e) {}
        if (typeof window !== 'undefined' && window.localStorage) {
          try { window.localStorage.setItem('app_theme_mode', clean.themeMode); } catch (e) {}
        }
      }
    }
  } catch (e) {
    console.error('Error flushing theme to storage:', e);
  }
};

export const DEFAULT_REMINDER_OPTIONS = [
  { label: 'None', value: 'None' },
  { label: 'At time of task', value: 'At time of task' },
  { label: '5 min before', value: '5 min before' },
  { label: '10 min before', value: '10 min before' },
  { label: '15 min before', value: '15 min before' },
  { label: '30 min before', value: '30 min before' },
  { label: '1 hr before', value: '1 hr before' },
  { label: '1 day before', value: '1 day before' },
  { label: 'Day of', value: 'Day of' },
];

/**
 * Returns true if a reminder string is day/week-based (e.g. "Day of", "1 day before", "1 week before")
 * and therefore meaningful on all-day tasks without a specific due time.
 */
export const isDayBasedReminder = (reminderVal) => {
  if (!reminderVal || typeof reminderVal !== 'string') return false;
  const norm = reminderVal.trim().toLowerCase();
  if (norm === 'day of') return true;
  return /\b(?:day|days|week|weeks)\s+before\b/i.test(norm);
};

/**
 * Resolves the effective default reminder for a board/task (Google Calendar style):
 * 1. Explicit per-board default reminder in `themeState.boardDefaultReminders[boardId]`
 * 2. Legacy expenses board default reminder in `themeState.boardExpensesSettings[boardId]?.defaultReminder`
 * 3. Global default reminder (`themeState.defaultReminderTime` when `defaultReminderEnabled` is true)
 * 4. If `whenSelectingTime` is true and global default is not explicitly set, falls back to `themeState.defaultReminderTime || '30 min before'`
 *
 * When `hasTime` is false (quick-added task with no due time `--:--`), time-relative defaults
 * like "At time of task" or "30 min before" return 'None' so no unexpected 9:00 AM notification fires;
 * day-based defaults ("1 day before", "Day of") still apply.
 */
export const resolveEffectiveDefaultReminder = (themeState = {}, boardId = 'main', { whenSelectingTime = false, hasTime = true } = {}) => {
  const filterByTime = (val) => {
    if (!val || val === 'None') return 'None';
    if (!hasTime && !whenSelectingTime && !isDayBasedReminder(val)) {
      return 'None';
    }
    return val;
  };

  const bKey = boardId || 'main';
  const boardOverride = themeState?.boardDefaultReminders?.[bKey];
  if (boardOverride && boardOverride !== 'default') {
    return filterByTime(boardOverride);
  }
  const expenseDefault = themeState?.boardExpensesSettings?.[bKey]?.defaultReminder;
  if (expenseDefault && expenseDefault !== 'default') {
    return filterByTime(expenseDefault);
  }
  if (themeState?.defaultReminderEnabled) {
    return filterByTime(themeState?.defaultReminderTime || '30 min before');
  }
  if (whenSelectingTime && themeState?.defaultReminderTime !== 'None') {
    return themeState?.defaultReminderTime || '30 min before';
  }
  return 'None';
};

export const {
  hydrateThemeState, setThemeColor, setFontSize, setSourceColor, setThemeMode, setColumnWidth, toggleSettingsOpen, resetTheme,
  setUserPicture, setHeaderBackgroundFit, setCalendarPanePosition, setProgressMode, setDefaultSnoozeTime, setAutoRescheduleTime,
  setAutoManageSettings, setBoardAutoManageSettings, removeBoardAutoManageSettings, setBoardsCollapsed, setAppPin, setBiometricUnlockEnabled, setAlarmSound, setAlarmPresentationStyle, setNotificationSound, setVibrationEnabled,
  setDefaultTaskLimit, setDateFormat, setTaskNameWrap, setTimeFormat, setRandomColorDaily, setLastRandomColorDate,
  setShowRecurringTasksOnBoard, setAndroidAutoEnabled, setDefaultReminderEnabled, setDefaultReminderTime, setBoardDefaultReminder, setDbSyncEnabled,
  setCalendarSyncEnabled, setCalendarPushEnabled, setCalendarAlarmsEnabled, setSelectedCalendarId, setSelectedCalendarIds, toggleSelectedCalendarId, setLastCalendarSyncAt, setBoardCalendarSync,
  setBlockScreenshots, setCurrencyCode, setBoardCurrency, setHabitStreakMode, setBoardExpensesSettings,
  setSecondaryDictationLanguage,
  setGoogleDrawerOpen, triggerJumpToToday
} = themeSlice.actions;

export default themeSlice.reducer;
