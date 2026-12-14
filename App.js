import 'react-native-gesture-handler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import React, { useEffect, useState, useRef, useContext } from 'react';
import './src/i18n';
import { Provider, useDispatch, useSelector } from 'react-redux';
import AsyncStorage from '@react-native-async-storage/async-storage';
import store from './src/store';
if (typeof window !== 'undefined') window.__store = store;
import AppNavigator from './src/navigation/AppNavigator';
import { View, Text, ActivityIndicator, TouchableOpacity, AppState, LogBox, StyleSheet, Animated, Modal } from 'react-native';

LogBox.ignoreAllLogs(true);

import { hydrateUserState } from './src/features/userSlice';
import { hydrateThemeState } from './src/features/themeSlice';
import { hydratePomodoroState } from './src/features/pomodoroSlice';
import { hydrateStatsState } from './src/features/statsSlice';
import { hydrateEntitlementState } from './src/features/entitlementSlice';
import { fetchTasks, hydrateTaskState } from './src/features/taskSlice';
import axios from 'axios';
import { Platform, Dimensions, StatusBar } from 'react-native';
import { registerForPushNotificationsAsync } from './src/utils/notifications';
import { registerBackgroundFetchAsync } from './src/utils/backgroundTasks';
import i18n from './src/i18n';
import AutomaticCleanupModal from './src/components/AutomaticCleanupModal';
import { useShareIntent } from 'expo-share-intent';
import { addTask, updateTask, deleteTask, addMultipleTasks } from './src/features/taskSlice';
import * as Notifications from 'expo-notifications';
import { scheduleTaskReminder, scheduleExactTaskReminder, cancelNotification, getChannelId, attachNotificationDiagnostics, deduplicatePresentedNotificationsAsync, configureNotificationCategoriesAsync, configureAndroidNotificationChannels, rescheduleAllActiveTasks, updateRecurringAutomations, tNotif } from './src/utils/notifications';
import { syncWidgetsWithStore, consumePendingWidgetActionsAsync, consumePendingWidgetLaunchAction, addWidgetActionListener } from './src/utils/widgetSync';
import dayjs from 'dayjs';
import { navigationRef } from './src/navigation/AppNavigator';
import PinLockScreen from './src/screens/PinLockScreen';
import { SecurityLockHelper } from './src/utils/securityLockHelper';
import {
  validateCorsRequestConfig,
  enforceAntiFramingGuard,
  sanitizeIncomingShareIntent,
} from './src/utils/securitySanitizer';
import { CryptoStorage } from './src/utils/cryptoStorage';
import { setScreenSecurityAsync, setSavedAppLanguage } from './modules/expo-task-alarm';
import { CrashLogger } from './src/utils/crashLogger';
import { DevLogger } from './src/utils/logger';
import { A11yHelper } from './src/utils/a11yHelper';
import { HapticHelper } from './src/utils/hapticHelper';
import { ThemeProvider, useTheme } from './src/styles/ThemeContext';
import { ToastProvider } from './src/styles/ToastContext';
import { SafeAreaProvider, SafeAreaInsetsContext, initialWindowMetrics } from 'react-native-safe-area-context';
import { TaskRowConfigProvider } from './src/components/TaskRowConfigContext';

// Guaranteed non-null initial safe area metrics for React Native 0.76+ Fabric / Bridgeless.
// Without initialMetrics, SafeAreaProvider renders `null` (blank #141419 screen) until the native
// RNCSafeAreaProvider fires its first onInsetsChange event, which can stall on Android cold start.
const SAFE_INITIAL_METRICS = (() => {
  if (
    initialWindowMetrics &&
    initialWindowMetrics.insets != null &&
    initialWindowMetrics.frame != null &&
    initialWindowMetrics.frame.height > 0
  ) {
    return initialWindowMetrics;
  }
  const win = Dimensions.get('window') || {};
  return {
    frame: {
      x: 0,
      y: 0,
      width: win.width || 360,
      height: win.height || 800,
    },
    insets: {
      top: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0,
      left: 0,
      right: 0,
      bottom: 0,
    },
  };
})();

// WCAG 1.4.4: Configure global font scaling upper bound to prevent UI clipping
A11yHelper.configureGlobalFontScaling(1.5);

// Polyfill for Hermes / Reanimated warnings
if (typeof structuredClone === 'undefined') {
  global.structuredClone = function(obj) {
    return JSON.parse(JSON.stringify(obj));
  };
}
if (typeof queueMicrotask === 'undefined') {
  global.queueMicrotask = function(callback) {
    Promise.resolve().then(callback);
  };
}

// Initialize persistent dev logs & crash logs early
CrashLogger.init().catch(() => {});
DevLogger.init().catch(() => {});

// Global unhandled error and promise rejection listeners
if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    console.warn('[Global Guard] Handled unhandledrejection:', event.reason);
    DevLogger.error('Unhandled Promise Rejection', event.reason?.message || String(event.reason));
    CrashLogger.recordCrash({
      screenName: 'GlobalWeb',
      error: event.reason,
      context: { type: 'unhandledrejection' }
    });
    // Prevent unhandled rejection from killing the app
    event.preventDefault();
  });
  window.addEventListener('error', (event) => {
    console.error('[Global Guard] Handled window error:', event.error || event.message);
    DevLogger.error('Global Window Error', event.error?.message || event.message);
    CrashLogger.recordCrash({
      screenName: 'GlobalWeb',
      error: event.error || new Error(event.message || 'Window error'),
      context: { filename: event.filename, lineno: event.lineno }
    });
  });
}
if (global.ErrorUtils && !global.__customErrorUtilsGuardSet) {
  global.__customErrorUtilsGuardSet = true;
  const originalHandler = global.ErrorUtils.getGlobalHandler();
  global.ErrorUtils.setGlobalHandler((error, isFatal) => {
    console.error('[Global ErrorUtils Guard]', error, 'isFatal:', isFatal);
    DevLogger.error(`Global Error (fatal: ${isFatal})`, error?.message || String(error));
    CrashLogger.recordCrash({
      screenName: 'GlobalNative',
      error,
      context: { isFatal }
    });
    if (originalHandler) {
      originalHandler(error, false);
    }
  });
}

// Configure Axios for remote Vercel backend with CORS, SameSite & Redirect Guard
axios.defaults.baseURL = process.env.EXPO_PUBLIC_API_URL || 'https://task-manager-v2-indol.vercel.app';
axios.defaults.withCredentials = true;
axios.interceptors.request.use((config) => {
  const { config: safeConfig } = validateCorsRequestConfig(config);
  return safeConfig;
});

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  enforceAntiFramingGuard(window);
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
    DevLogger.error('ErrorBoundary caught error', { message: error?.message, stack: error?.stack, componentStack: errorInfo?.componentStack });
    CrashLogger.recordCrash({
      screenName: 'ErrorBoundary',
      error,
      errorInfo
    });
    this.setState({ errorInfo });
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 10, color: 'red' }}>Oops! Something went wrong.</Text>
          <Text style={{ textAlign: 'center', color: '#333', marginBottom: 10 }}>{this.state.error?.toString()}</Text>
          <Text style={{ fontSize: 10, color: '#666', marginBottom: 20, textAlign: 'left' }}>
            {this.state.errorInfo?.componentStack || 'No component stack available'}
          </Text>
          <TouchableOpacity 
            onPress={() => this.setState({ hasError: false, error: null, errorInfo: null })} 
            style={{ padding: 12, backgroundColor: '#2196f3', borderRadius: 8 }}
          >
            <Text style={{ color: 'white', fontWeight: 'bold' }}>Try Again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

import AnimatedLoadingScreen from './src/components/AnimatedLoadingScreen';

function InitApp() {
  const dispatch = useDispatch();
  const { colors, isDark, mode } = useTheme();
  const insets = useContext(SafeAreaInsetsContext);
  const [ready, setReady] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [loadingDismissed, setLoadingDismissed] = useState(false);
  const loadingFadeAnim = useRef(new Animated.Value(1)).current;
  const [isUnlocked, setIsUnlocked] = useState(false);
  const isUnlockedRef = useRef(isUnlocked);
  isUnlockedRef.current = isUnlocked;
  const [isAppBackgrounded, setIsAppBackgrounded] = useState(false);
  const [pendingNotificationPayload, setPendingNotificationPayload] = useState(null);
  const shareIntentResult = Platform.OS !== 'web' ? useShareIntent({ resetOnBackground: false }) : null;
  const { hasShareIntent, shareIntent, resetShareIntent } = shareIntentResult || {};
  const resetShareIntentRef = useRef(resetShareIntent);
  resetShareIntentRef.current = resetShareIntent;
  const processingShareRef = useRef(false);
  const lastProcessedShareRef = useRef({ key: '', ts: 0 });
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const appPin = useSelector(state => state.themeReducer?.appPin);
  const blockScreenshots = useSelector(state => state.themeReducer?.blockScreenshots);
  const vibrationEnabled = useSelector(state => state.themeReducer?.vibrationEnabled);
  const calendarSyncEnabled = useSelector(state => state.themeReducer?.calendarSyncEnabled);
  const lastBackgroundTimestampRef = useRef(null);

  // Automatic 3x/day scheduled calendar sync timer (8:00 AM, 12:00 PM, 5:00 PM) while app is active
  useEffect(() => {
    if (!isHydrated || !calendarSyncEnabled || Platform.OS === 'web') return;

    let timerId = null;
    let isCancelled = false;

    registerBackgroundFetchAsync().catch(() => {});

    const scheduleNextSlot = () => {
      if (isCancelled) return;
      const { getNextScheduledSyncTime } = require('./src/utils/calendarSync');
      const nextSlot = getNextScheduledSyncTime(new Date());
      const delayMs = Math.max(1000, nextSlot.time.getTime() - Date.now());
      // Cap setTimeout to 24h max safe window and re-evaluate cleanly
      const cappedDelay = Math.min(delayMs, 24 * 60 * 60 * 1000);

      timerId = setTimeout(async () => {
        if (isCancelled) return;
        try {
          const { performScheduledCalendarSync } = require('./src/features/taskSlice');
          await dispatch(performScheduledCalendarSync(true));
        } catch (err) {
          console.warn('Scheduled foreground calendar sync error:', err);
        } finally {
          scheduleNextSlot();
        }
      }, cappedDelay);
    };

    scheduleNextSlot();

    return () => {
      isCancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [isHydrated, calendarSyncEnabled, dispatch]);

  // Sync global haptic engine with user's vibration preference
  useEffect(() => {
    HapticHelper.setVibrationEnabled(vibrationEnabled !== false);
  }, [vibrationEnabled]);

  // OWASP MASVS-RESILIENCE-1 & Screen Privacy:
  // Native window FLAG_SECURE prevents screenshots and app switcher snooping.
  // - If user explicitly toggles 'Block screenshots' in Settings -> always protected
  // - If app is actively locked with PIN -> protected on PIN screen
  // - Otherwise -> allowed, so the user can freely capture screenshots when 'Block screenshots' is OFF!
  useEffect(() => {
    const isLocked = !!(appPin && !isUnlocked);
    if (blockScreenshots || isLocked) {
      setScreenSecurityAsync(true);
    } else {
      setScreenSecurityAsync(false);
    }
  }, [blockScreenshots, appPin, isUnlocked]);

  useEffect(() => {
    const isLocked = !!(appPin && !isUnlocked);
    if (!isLocked && pendingNotificationPayload) {
      let attempts = 0;
      const interval = setInterval(() => {
        attempts++;
        if (navigationRef.isReady()) {
          const { type, taskId, boardId, automationType, actionIdentifier } = pendingNotificationPayload;
          setPendingNotificationPayload(null);
          clearInterval(interval);

          if (type === 'task' && taskId) {
            if (actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER || actionIdentifier === 'reschedule') {
              if (boardId) {
                const { setActiveBoardId } = require('./src/features/userSlice');
                dispatch(setActiveBoardId(boardId));
              }
              try {
                navigationRef.navigate('MainTabs', {
                  screen: 'Board',
                  params: { editTaskId: taskId, boardId: boardId || 'main', focusTaskId: taskId }
                });
              } catch (e) {
                navigationRef.navigate('Board', { editTaskId: taskId, boardId: boardId || 'main', focusTaskId: taskId });
              }
            }
          } else if (type === 'widget_board') {
            if (boardId) {
              const { setActiveBoardId } = require('./src/features/userSlice');
              dispatch(setActiveBoardId(boardId));
            }
            try {
              navigationRef.navigate('MainTabs', {
                screen: 'Board',
                params: { triggerOpenBoardTs: Date.now() }
              });
            } catch (e) {
              navigationRef.navigate('Board', { triggerOpenBoardTs: Date.now() });
            }
          } else if (type === 'widget_add_task') {
            const targetDate = pendingNotificationPayload.dateKey || dayjs().format('YYYY-MM-DD');
            try {
              navigationRef.navigate('MainTabs', {
                screen: 'Board',
                params: { widgetAddTaskDate: targetDate, triggerAddTaskTs: Date.now() }
              });
            } catch (e) {
              navigationRef.navigate('Board', { widgetAddTaskDate: targetDate, triggerAddTaskTs: Date.now() });
            }
          } else if (type === 'widget_calendar') {
            const targetDate = pendingNotificationPayload.dateKey || dayjs().format('YYYY-MM-DD');
            try {
              navigationRef.navigate('MainTabs', {
                screen: 'Calendar',
                params: { selectedDate: targetDate }
              });
            } catch (e) {
              navigationRef.navigate('Calendar', { selectedDate: targetDate });
            }
          } else if (type === 'automation' || automationType) {
            const targetSection = automationType === 'summary' ? 'missed' : 'today';
            navigationRef.navigate('Board', { sectionId: targetSection });
          }
        } else if (attempts > 30) {
          clearInterval(interval);
        }
      }, 100);
      return () => clearInterval(interval);
    }
  }, [isUnlocked, appPin, pendingNotificationPayload]);

  useEffect(() => {
    const removeDiagnostics = attachNotificationDiagnostics();
    return removeDiagnostics;
  }, []);

  // Bi-directional Android Home Screen Widgets synchronization (Schedule, Month & Compact widgets)
  useEffect(() => {
    if (Platform.OS !== 'android' || !isHydrated) return;

    const handleWidgetLaunch = async (launchPayload) => {
      if (!launchPayload || !launchPayload.actionType) return;
      try {
        await consumePendingWidgetActionsAsync(store, dispatch, updateTask, cancelNotification, addTask, deleteTask);
      } catch (e) {}
      const { actionType, taskId, boardId, dateKey } = launchPayload;
      if (actionType === 'open_task' && taskId) {
        setPendingNotificationPayload({
          type: 'task',
          taskId,
          boardId: boardId || 'main',
          actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
        });
      } else if (actionType === 'open_board' || actionType === 'open_calendar') {
        setPendingNotificationPayload({
          type: 'widget_board',
          boardId: boardId || null,
        });
      } else if (actionType === 'add_task') {
        setPendingNotificationPayload({
          type: 'widget_add_task',
          dateKey: dateKey || dayjs().format('YYYY-MM-DD'),
          boardId: boardId || 'main',
        });
      } else if (actionType === 'open_calendar_date') {
        setPendingNotificationPayload({
          type: 'widget_calendar',
          dateKey: dateKey || dayjs().format('YYYY-MM-DD'),
          taskId: taskId || null,
        });
      }
    };

    // Initial sync & consume any home-screen widget check-offs, widget-created tasks, deletions, or launch taps
    consumePendingWidgetActionsAsync(store, dispatch, updateTask, cancelNotification, addTask, deleteTask).finally(() => {
      syncWidgetsWithStore(store.getState(), true);
    });
    const initialLaunch = consumePendingWidgetLaunchAction();
    if (initialLaunch) {
      handleWidgetLaunch(initialLaunch);
    }

    let debounceTimer = null;
    const unsubscribeStore = store.subscribe(() => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        syncWidgetsWithStore(store.getState(), false);
      }, 180);
    });

    const widgetEventSub = addWidgetActionListener((event) => {
      if (!event) return;
      if (event.type === 'TOGGLE_TASK' || event.type === 'CREATE_TASK' || event.type === 'DELETE_TASK') {
        consumePendingWidgetActionsAsync(store, dispatch, updateTask, cancelNotification, addTask, deleteTask).catch(() => {});
      } else if (event.type === 'LAUNCH_ACTION') {
        const launch = consumePendingWidgetLaunchAction() || event;
        handleWidgetLaunch(launch);
      }
    });

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      unsubscribeStore();
      widgetEventSub.remove();
    };
  }, [isHydrated, dispatch]);

  // Dynamic language switch synchronization for Home Screen Widgets, Notification Categories, Channels, Automations & Alarms
  useEffect(() => {
    if (!isHydrated) return;

    const handleLanguageChanged = (newLang) => {
      if (Platform.OS === 'android') {
        try {
          setSavedAppLanguage(newLang);
        } catch (e) {}
        syncWidgetsWithStore(store.getState(), true, { language: newLang });
      }
      if (Platform.OS !== 'web') {
        configureNotificationCategoriesAsync(newLang).catch(() => {});
        const latestState = store.getState();
        const th = latestState.themeReducer || {};
        configureAndroidNotificationChannels(
          th.notificationSound || 'default',
          th.alarmSound || 'default',
          th.vibrationEnabled !== false
        ).catch(() => {});
        updateRecurringAutomations(
          th,
          latestState.taskReducer?.tasks || [],
          true,
          { force: true, language: newLang }
        ).catch(() => {});
        rescheduleAllActiveTasks(
          latestState.taskReducer?.tasks || [],
          th,
          dispatch,
          updateTask
        ).catch(() => {});
      }
    };

    i18n.on('languageChanged', handleLanguageChanged);
    return () => {
      i18n.off('languageChanged', handleLanguageChanged);
    };
  }, [isHydrated, dispatch]);

  useEffect(() => {
    const loadStorage = async () => {
      const startTime = Date.now();
      try {
        const keys = [
          'customTheme',
          'isTaskOptionsCollapsed',
          'isGuest',
          'rememberedUser',
          'boards',
          'deleted_boards',
          'dashboardFilterType',
          'pomodoro',
          'appLanguage',
          'stats',
          'entitlement',
          'tasks',
          'tasks_guest'
        ];
        const entries = await CryptoStorage.multiGet(keys);
        const storageMap = Object.fromEntries(entries);

        const theme = storageMap.customTheme;
        if (theme) {
          let themeData = JSON.parse(theme);
          
          if (themeData.randomColorDaily) {
            const today = dayjs().format('YYYY-MM-DD');
            if (themeData.lastRandomColorDate !== today) {
              const PREDEFINED_COLORS = [
                '#6750A4', '#3F51B5', '#1E88E5', '#00897B', '#2E7D32', '#C9A227',
                '#FB8C00', '#D32F2F', '#795548', '#8E24AA', '#455A64', '#52525B'
              ];
              themeData.sourceColor = PREDEFINED_COLORS[Math.floor(Math.random() * PREDEFINED_COLORS.length)];
              themeData.lastRandomColorDate = today;
              await CryptoStorage.setItem('customTheme', JSON.stringify(themeData));
            }
          }
          
          dispatch(hydrateThemeState(themeData));
        }

        const taskOptionsCollapsed = storageMap.isTaskOptionsCollapsed;
        if (taskOptionsCollapsed !== null && taskOptionsCollapsed !== undefined) {
          dispatch(hydrateUserState({ isTaskOptionsCollapsed: taskOptionsCollapsed === 'true' }));
        }

        const isGuestVal = storageMap.isGuest;
        const rememberedVal = storageMap.rememberedUser;
        console.log("[InitApp Debug] isGuestVal from storage:", isGuestVal, "rememberedVal:", rememberedVal);
        let authenticatedEmail = null;

        if (isGuestVal !== 'true' && rememberedVal) {
          try {
            const remUser = JSON.parse(rememberedVal);
            if (remUser && remUser.rememberMe && remUser.email) {
              authenticatedEmail = remUser.email;
              const { hydrateUserState } = require('./src/features/userSlice');
              dispatch(hydrateUserState({ isAuthenticated: true, userEmail: remUser.email, isGuest: false }));
            }
          } catch (e) {
            console.error("Failed to parse rememberedUser", e);
          }
        }

        if (!authenticatedEmail) {
          const { continueAsGuest } = require('./src/features/userSlice');
          dispatch(continueAsGuest());
        }

        let initialUserHydration = {};
        if (storageMap.deleted_boards) {
          try {
            const parsed = JSON.parse(storageMap.deleted_boards);
            if (Array.isArray(parsed)) initialUserHydration.deletedBoardIds = parsed;
          } catch (e) {}
        }
        if (storageMap.boards) {
          try {
            const parsed = JSON.parse(storageMap.boards);
            if (Array.isArray(parsed)) initialUserHydration.boards = parsed;
          } catch (e) {}
        }
        if (Object.keys(initialUserHydration).length > 0) {
          dispatch(hydrateUserState(initialUserHydration));
        }

        const dashboardFilterType = storageMap.dashboardFilterType;
        if (dashboardFilterType) dispatch(hydrateUserState({ dashboardFilterType }));

        const pomodoroJson = storageMap.pomodoro;
        if (pomodoroJson) dispatch(hydratePomodoroState(JSON.parse(pomodoroJson)));

        const appLanguage = storageMap.appLanguage || await AsyncStorage.getItem('appLanguage');
        if (appLanguage) {
          try { setSavedAppLanguage(appLanguage); } catch (e) {}
          await i18n.changeLanguage(appLanguage);
        } else if (i18n.language) {
          try { setSavedAppLanguage(i18n.language); } catch (e) {}
        }

        const statsJson = storageMap.stats;
        if (statsJson) dispatch(hydrateStatsState(JSON.parse(statsJson)));

        const entitlementJson = storageMap.entitlement;
        if (entitlementJson) dispatch(hydrateEntitlementState(JSON.parse(entitlementJson)));

        // Immediately load cached tasks from local storage so Board and Calendar pre-render instantly
        let cachedTasksJson = null;
        if (authenticatedEmail) {
          cachedTasksJson = await CryptoStorage.getItem(`tasks_${authenticatedEmail.toLowerCase().trim()}`);
        }
        if (!cachedTasksJson) {
          cachedTasksJson = isGuestVal === 'true' ? storageMap.tasks_guest : (storageMap.tasks || storageMap.tasks_guest);
        }
        if (cachedTasksJson) {
          try {
            const parsedCached = JSON.parse(cachedTasksJson);
            if (Array.isArray(parsedCached) && parsedCached.length > 0) {
              dispatch(hydrateTaskState(parsedCached));
              try {
                const { rolloverHabitTasks } = require('./src/features/taskSlice');
                await dispatch(rolloverHabitTasks());
              } catch (e) {}
            }
          } catch (parseErr) {
            console.error("Failed to parse cached tasks", parseErr);
          }
        }

        // Ingest any tasks created or completed on the Android Home Screen widgets BEFORE fetchTasks() runs
        if (Platform.OS === 'android') {
          try {
            await consumePendingWidgetActionsAsync(store, dispatch, updateTask, cancelNotification, addTask);
          } catch (e) {}
        }

        // Signal that state is hydrated — mounts AppNavigator, BoardScreen & CalendarScreen behind the loading screen
        setIsHydrated(true);

        // Kick off heavy network, auth, notification, auto-manage & calendar sync work NON-BLOCKING
        // so the loading screen dismisses in ~400ms instead of waiting 15-20s on network/OS calls.
        const customThemeParsed = storageMap.customTheme ? (() => { try { return JSON.parse(storageMap.customTheme); } catch { return {}; } })() : {};
        const runPostStartupSyncAsync = async () => {
          try {
            registerBackgroundFetchAsync().catch(() => {});
            registerForPushNotificationsAsync(customThemeParsed).catch(err => {
              console.warn('registerForPushNotificationsAsync init warning:', err);
            });

            if (authenticatedEmail) {
              const { checkAuth } = require('./src/features/userSlice');
              await dispatch(checkAuth());
            }

            // Fetch/sync latest tasks with remote DB in background
            await dispatch(fetchTasks());

            const { processAutoManageTasks, performScheduledCalendarSync, performForegroundCalendarSync } = require('./src/features/taskSlice');
            const { updateRecurringAutomations } = require('./src/utils/notifications');
            await dispatch(processAutoManageTasks());

            const latestState = store.getState();
            updateRecurringAutomations(latestState.themeReducer, latestState.taskReducer?.tasks || [], true).catch(() => {});

            // Catch up any missed 8am / 12pm / 5pm calendar sync slot on startup, or run fast differential sync
            if (latestState.themeReducer?.calendarSyncEnabled && Platform.OS !== 'web') {
              const schedRes = await dispatch(performScheduledCalendarSync(false));
              if (!schedRes?.ran) {
                dispatch(performForegroundCalendarSync()).catch(() => {});
              }
            }

            // Run throttled low-RAM health check after startup
            try {
              const { runForegroundHealthCheckIfDueAsync } = require('./src/utils/backgroundHealthChecker');
              const postState = store.getState();
              runForegroundHealthCheckIfDueAsync({
                tasks: postState.taskReducer?.tasks || [],
                boards: postState.userReducer?.boards || [],
                themeState: postState.themeReducer || {},
              }).catch(() => {});
            } catch (e) {}
          } catch (e) {
            console.warn('Post-startup background sync warning:', e);
          }
        };
        setTimeout(() => {
          runPostStartupSyncAsync();
        }, 50);
      } catch (e) {
        console.error("Initialization failed", e);
      } finally {
        // Ensure the loading screen displays for at least a minimum smooth duration (~400ms)
        // so background layout can complete cleanly without frame drop
        const elapsed = Date.now() - startTime;
        const remainingDelay = Math.max(0, 400 - elapsed);
        setTimeout(() => {
          setReady(true);
          Animated.timing(loadingFadeAnim, {
            toValue: 0,
            duration: 250,
            useNativeDriver: true,
          }).start(() => {
            setLoadingDismissed(true);
          });
        }, remainingDelay);
      }
    };
    loadStorage();
  }, []);

  // Proactively pull any cold-start or warm-start Android share intent once `ready` is true
  // so shared pictures/links open immediately without needing to minimize & reopen the app.
  useEffect(() => {
    if (!ready || Platform.OS !== 'android' || hasShareIntent) return;
    const pullNativeShare = () => {
      try {
        const mod = require('expo-share-intent');
        const nativeMod =
          mod?.ShareIntentModule ||
          mod?.ExpoShareIntentModule ||
          mod?.default?.ShareIntentModule ||
          mod?.default?.ExpoShareIntentModule;
        if (nativeMod && typeof nativeMod.getShareIntent === 'function') {
          nativeMod.getShareIntent('');
        }
      } catch (e) {}
    };
    pullNativeShare();
    const retryTimer = setTimeout(pullNativeShare, 250);
    return () => clearTimeout(retryTimer);
  }, [ready, hasShareIntent]);

  useEffect(() => {
    if (!hasShareIntent || !shareIntent || !ready || processingShareRef.current) return;

    const shareFingerprint = JSON.stringify({
      type: shareIntent?.type || null,
      text: shareIntent?.text || shareIntent?.value || null,
      webUrl: shareIntent?.webUrl || null,
      files: Array.isArray(shareIntent?.files)
        ? shareIntent.files.map((f) => f?.path || f?.uri || f?.contentUri || f?.filePath || f?.fileName || '')
        : [],
    });
    const nowTs = Date.now();
    if (
      shareFingerprint &&
      lastProcessedShareRef.current.key === shareFingerprint &&
      nowTs - lastProcessedShareRef.current.ts < 3000
    ) {
      resetShareIntentRef.current?.();
      return;
    }

    processingShareRef.current = true;
    lastProcessedShareRef.current = { key: shareFingerprint, ts: nowTs };

    const handleIncomingShare = async () => {
      try {
        const { buildTasksFromShareIntentAsync } = require('./src/utils/shareIntentHandler');
        const currentState = store.getState();
        const activeBoardId = currentState.userReducer?.activeBoardId || 'main';
        const result = await buildTasksFromShareIntentAsync(shareIntent, {
          activeBoardId,
          themeReducer: currentState.themeReducer || {},
          persistFiles: Platform.OS !== 'web',
        });

        if (!isMountedRef.current) return;

        if (!result.isValid || !result.tasks || result.tasks.length === 0) {
          try {
            const { DevLogger } = require('./src/utils/logger');
            DevLogger.warn('[ShareIntent] Ignored empty or blocked incoming share', {
              type: shareIntent?.type || null,
              hasText: Boolean(shareIntent?.text || shareIntent?.value),
              hasWebUrl: Boolean(shareIntent?.webUrl),
              fileCount: Array.isArray(shareIntent?.files) ? shareIntent.files.length : 0,
              blockedCount: result?.blockedUris?.length || 0,
            });
          } catch (e) {}
          resetShareIntentRef.current?.();
          return;
        }

        const { addMultipleTasks, addTask } = require('./src/features/taskSlice');
        const { setActiveBoardId } = require('./src/features/userSlice');
        const firstTask = result.tasks[0];
        const targetBoardId = firstTask?.boardId || (activeBoardId !== 'all' ? activeBoardId : 'main');

        if (result.tasks.length === 1) {
          dispatch(addTask({ task: firstTask }));
        } else {
          dispatch(addMultipleTasks({ tasks: result.tasks }));
        }

        dispatch(setActiveBoardId(targetBoardId));
        resetShareIntentRef.current?.();

        const isPinLocked = Boolean(currentState.themeReducer?.appPin && !isUnlockedRef.current);
        const navParams =
          result.tasks.length === 1
            ? { editTaskId: firstTask.id, focusTaskId: firstTask.id, boardId: targetBoardId }
            : { boardId: targetBoardId };

        if (isPinLocked || !navigationRef.isReady()) {
          if (result.tasks.length === 1) {
            setPendingNotificationPayload({
              type: 'task',
              taskId: firstTask.id,
              boardId: targetBoardId,
              actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
            });
          }
        } else {
          try {
            navigationRef.navigate('MainTabs', {
              screen: 'Board',
              params: navParams,
            });
          } catch (navErr) {
            navigationRef.navigate('Board', navParams);
          }
        }
      } catch (err) {
        console.warn('Incoming share intent handling failed:', err);
        resetShareIntentRef.current?.();
      } finally {
        processingShareRef.current = false;
      }
    };

    handleIncomingShare();
  }, [hasShareIntent, shareIntent, ready, dispatch]);

  useEffect(() => {
    const handleAppStateChange = async (nextAppState) => {
      if (nextAppState === 'active') {
        setIsAppBackgrounded(false);
        deduplicatePresentedNotificationsAsync().catch(() => {});
        await consumePendingWidgetActionsAsync(store, dispatch, updateTask, cancelNotification, addTask);
        const pendingLaunch = consumePendingWidgetLaunchAction();
        if (pendingLaunch && pendingLaunch.actionType) {
          if (pendingLaunch.actionType === 'open_task' && pendingLaunch.taskId) {
            setPendingNotificationPayload({
              type: 'task',
              taskId: pendingLaunch.taskId,
              boardId: pendingLaunch.boardId || 'main',
              actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
            });
          } else if (pendingLaunch.actionType === 'open_board' || pendingLaunch.actionType === 'open_calendar') {
            setPendingNotificationPayload({
              type: 'widget_board',
              boardId: pendingLaunch.boardId || null,
            });
          } else if (pendingLaunch.actionType === 'add_task') {
            setPendingNotificationPayload({
              type: 'widget_add_task',
              dateKey: pendingLaunch.dateKey || dayjs().format('YYYY-MM-DD'),
            });
          } else if (pendingLaunch.actionType === 'open_calendar_date') {
            setPendingNotificationPayload({
              type: 'widget_calendar',
              dateKey: pendingLaunch.dateKey || dayjs().format('YYYY-MM-DD'),
              taskId: pendingLaunch.taskId || null,
            });
          }
        }
        const currentTheme = store.getState().themeReducer;
        const shouldBlockScreenshots = !!(currentTheme?.blockScreenshots || (currentTheme?.appPin && !isUnlocked));
        setScreenSecurityAsync(shouldBlockScreenshots);
        const { processAutoManageTasks, performForegroundCalendarSync, performScheduledCalendarSync } = require('./src/features/taskSlice');
        // 1. Auto-manage overdue/completed tasks FIRST (and push transferred TaskFlow dates to Google Calendar)
        //    before running differential calendar sync so external sync never reverts newly transferred dates.
        await dispatch(processAutoManageTasks());

        // 2. Scheduled 3x/day calendar sync catch-up (8am, 12pm, 5pm) + Hybrid foreground differential sync
        dispatch(performScheduledCalendarSync(false))
          .then((schedRes) => {
            if (!schedRes?.ran) {
              dispatch(performForegroundCalendarSync()).catch(() => {});
            }
          })
          .catch(() => {
            dispatch(performForegroundCalendarSync()).catch(() => {});
          });

        // 3. Lightweight throttled health check (max once per 30 min, O(1) RAM)
        try {
          const { runForegroundHealthCheckIfDueAsync } = require('./src/utils/backgroundHealthChecker');
          const latestState = store.getState();
          runForegroundHealthCheckIfDueAsync({
            tasks: latestState.taskReducer?.tasks || [],
            boards: latestState.userReducer?.boards || [],
            themeState: latestState.themeReducer || {},
          }).catch(() => {});
        } catch (e) {}

        // 3. Smart PIN lock on resume: only lock if minimized for more than 30 seconds and not picking an attachment or authenticating biometrically
        if (lastBackgroundTimestampRef.current && store.getState().themeReducer?.appPin) {
          const elapsed = Date.now() - lastBackgroundTimestampRef.current;
          if (elapsed > 30000 && !SecurityLockHelper.isAttachmentPickerActive() && !SecurityLockHelper.isAuthenticatingBiometric()) {
            setIsUnlocked(false);
            SecurityLockHelper.notifyAppLocked();
          }
          lastBackgroundTimestampRef.current = null;
        }
      } else if (nextAppState === 'background' || nextAppState === 'inactive') {
        setIsAppBackgrounded(true);
        if (nextAppState === 'background' && store.getState().themeReducer?.appPin) {
          if (!SecurityLockHelper.isAttachmentPickerActive() && !SecurityLockHelper.isAuthenticatingBiometric()) {
            lastBackgroundTimestampRef.current = Date.now();
          }
        }
        const { flushPendingTaskSaves } = require('./src/features/taskSlice');
        const { flushPendingThemeSaves } = require('./src/features/themeSlice');
        await Promise.all([
          flushPendingTaskSaves(store.getState),
          flushPendingThemeSaves(store.getState),
        ]);
      }
    };
    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      subscription.remove();
    };
  }, [dispatch]);

  useEffect(() => {
    let lastHandledResponseId = null;

    const handleNotificationResponse = async (response) => {
      if (!response || !response.notification) return;
      const responseId = response.notification?.request?.identifier;
      const actionIdentifier = response.actionIdentifier;
      const data = response.notification.request.content.data || {};
      const taskId = data.taskId;
      const isAutomation = data.isAutomation;
      const automationType = data.automationType;

      if (responseId && actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
        if (lastHandledResponseId === responseId) return;
        lastHandledResponseId = responseId;
      }
      
      // Dismiss the notification from the system tray since Android doesn't always do this automatically for background actions
      if (responseId && actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
        const isPersistent = !!(data.keepNotificationAllDay);
        if (!isPersistent || actionIdentifier === 'complete_task') {
          try {
            await Notifications.dismissNotificationAsync(responseId);
          } catch (err) {
            console.warn("Failed to dismiss notification", err);
          }
        }
      }

      const isLocked = !!(store.getState().themeReducer.appPin && !isUnlocked);

      if (isAutomation || automationType) {
        if (actionIdentifier === 'cancel_automation' || actionIdentifier === 'dismiss') {
          if (responseId) {
            try {
              await Notifications.dismissNotificationAsync(responseId);
            } catch (e) {}
          }
          return;
        }
        if (isLocked) {
          setPendingNotificationPayload({ type: 'automation', automationType, actionIdentifier });
        } else {
          const targetSection = automationType === 'summary' ? 'missed' : 'today';
          if (navigationRef.isReady()) {
            try {
              navigationRef.navigate('MainTabs', { screen: 'Board', params: { sectionId: targetSection } });
            } catch (e) {
              navigationRef.navigate('Board', { sectionId: targetSection });
            }
          } else {
            setPendingNotificationPayload({ type: 'automation', automationType, actionIdentifier });
          }
        }
        return;
      }

      if (taskId) {
        const state = store.getState();
        let tasks = state.taskReducer?.tasks || [];
        let task = tasks.find(t => t && (String(t.id) === String(taskId) || String(t._id) === String(taskId)));
        
        if (!task) {
          const { getTaskStorageKey } = require('./src/features/taskSlice');
          const taskKey = getTaskStorageKey(state);
          const tasksJson = await AsyncStorage.getItem(taskKey) || await AsyncStorage.getItem('tasks') || await AsyncStorage.getItem('tasks_guest');
          if (tasksJson) {
            try {
              const parsedTasks = JSON.parse(tasksJson);
              task = parsedTasks.find(t => t && (String(t.id) === String(taskId) || String(t._id) === String(taskId)));
            } catch (e) {}
          }
        }
        
        const taskBoardId = task?.boardId || task?.board_id || data.boardId || 'main';
        const taskName = task?.taskname || task?.name || response.notification.request.content.body || response.notification.request.content.title || 'Task';
        const isAlarm = task?.isAlarm || false;

        if (actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER || actionIdentifier === 'reschedule') {
          const { setActiveBoardId } = require('./src/features/userSlice');
          dispatch(setActiveBoardId(taskBoardId));

          if (isLocked) {
            setPendingNotificationPayload({ type: 'task', taskId, boardId: taskBoardId, actionIdentifier });
          } else {
            if (navigationRef.isReady()) {
              try {
                navigationRef.navigate('MainTabs', {
                  screen: 'Board',
                  params: { editTaskId: taskId, boardId: taskBoardId, focusTaskId: taskId }
                });
              } catch (e) {
                navigationRef.navigate('Board', { editTaskId: taskId, boardId: taskBoardId, focusTaskId: taskId });
              }
            } else {
              setPendingNotificationPayload({ type: 'task', taskId, boardId: taskBoardId, actionIdentifier });
            }
          }
        } else if (actionIdentifier === 'complete_task') {
          dispatch(updateTask({ taskId, completed: true }));
          try {
            const { cancelAlarm } = require('./modules/expo-task-alarm');
            cancelAlarm(taskId);
          } catch (e) {}
          if (responseId) {
            try {
              await Notifications.dismissNotificationAsync(responseId);
            } catch (e) {}
          }
        } else if (actionIdentifier === 'snooze') {
          try {
            const { cancelAlarm } = require('./modules/expo-task-alarm');
            cancelAlarm(taskId);
          } catch (e) {}
          if (responseId) {
            try {
              await Notifications.dismissNotificationAsync(responseId);
            } catch (e) {}
          }
          const themeState = store.getState().themeReducer || {};
          const snoozeMins = themeState.defaultSnoozeTime || 30;

          const newTime = dayjs().add(snoozeMins, 'minute');
          
          const boardsList = store.getState().userReducer?.boards || [];
          const snoozeBoardObj = boardsList.find(
            (b) => b && (String(b.id) === String(taskBoardId) || String(b._id) === String(taskBoardId))
          );
          // Schedule new reminder without changing the actual task's time
          const notifId = await scheduleExactTaskReminder(
            taskName,
            newTime.toDate(),
            taskId,
            isAlarm,
            'task_reminder',
            themeState,
            {
              boardId: taskBoardId,
              boardName: snoozeBoardObj?.name || '',
              keepNotificationAllDay: Boolean(task?.keepNotificationAllDay),
            }
          );
          if (notifId && task) {
            const prevNotifIds = Array.isArray(task.notificationId)
              ? task.notificationId
              : (task.notificationId ? [task.notificationId] : []);
            const updatedNotifIds = [...prevNotifIds, notifId];
            dispatch(updateTask({
              taskId,
              notificationId: updatedNotifIds
            }));
          }

          try {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: tNotif('Task Snoozed'),
                body: tNotif("Snoozed '{{taskName}}' for {{count}} minute(s)", { taskName, count: snoozeMins }),
                priority: Notifications.AndroidNotificationPriority.MAX,
              },
              trigger: null,
            });
          } catch (notifErr) {
            console.warn("Failed to schedule snooze confirmation toast:", notifErr);
          }
        }
      }
    };

    // Cold-start notification response check (app launched from killed state by tapping notification)
    Notifications.getLastNotificationResponseAsync().then(initialResponse => {
      if (initialResponse && initialResponse.notification) {
        handleNotificationResponse(initialResponse);
      }
    }).catch(err => {
      console.warn("Failed to retrieve initial notification response:", err);
    });

    const subscription = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
    return () => subscription.remove();
  }, [dispatch, isUnlocked]);

  const isLocked = !!(appPin && !isUnlocked);

  return (
    <View style={{ flex: 1 }}>
      {isHydrated && (
        <View 
          style={{
            flex: 1,
            paddingTop: insets?.top || 0,
            paddingLeft: insets?.left || 0,
            paddingRight: insets?.right || 0,
          }}
          {...A11yHelper.getModalFocusTrapProps(isLocked)}
        >
          <AppNavigator />
          <AutomaticCleanupModal />
        </View>
      )}

      {isLocked && (
        <Modal
          visible={isLocked}
          transparent={false}
          animationType="none"
          statusBarTranslucent={true}
          onRequestClose={() => {}}
        >
          <View style={StyleSheet.absoluteFillObject}>
            <PinLockScreen correctPin={appPin} onUnlock={() => setIsUnlocked(true)} />
          </View>
        </Modal>
      )}

      {/* OWASP MASVS-RESILIENCE-1: Privacy Shield covering app switcher snapshot when minimized */}
      {isAppBackgrounded && !!appPin && (
        <View 
          style={[
            StyleSheet.absoluteFillObject, 
            { 
              zIndex: 999998, 
              backgroundColor: colors?.bgMain || (isDark ? '#141419' : '#FAF9F6'), 
              justifyContent: 'center', 
              alignItems: 'center' 
            }
          ]}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          <Text style={{ fontSize: 24, fontWeight: '700', color: colors?.textPrimary || '#ffffff', letterSpacing: 0.5 }}>TaskCalendar</Text>
        </View>
      )}

      {!loadingDismissed && (
        <Animated.View
          style={[
            StyleSheet.absoluteFillObject,
            {
              zIndex: 9999,
              backgroundColor: colors?.bgMain || (isDark ? '#141419' : '#FAF9F6'),
              opacity: loadingFadeAnim,
            },
          ]}
          pointerEvents={ready ? 'none' : 'auto'}
        >
          <AnimatedLoadingScreen />
        </Animated.View>
      )}
    </View>
  );
}

function RootWrapper({ children }) {
  const { colors, isDark } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors?.bgMain || (isDark ? '#141419' : '#FAF9F6') }}>
      {children}
    </View>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Provider store={store}>
        <ThemeProvider>
          <SafeAreaProvider initialMetrics={SAFE_INITIAL_METRICS}>
            <ToastProvider>
              <RootWrapper>
                <GestureHandlerRootView style={{ flex: 1, backgroundColor: 'transparent' }}>
                  <TaskRowConfigProvider>
                    <InitApp />
                  </TaskRowConfigProvider>
                </GestureHandlerRootView>
              </RootWrapper>
            </ToastProvider>
          </SafeAreaProvider>
        </ThemeProvider>
      </Provider>
    </ErrorBoundary>
  );
}
