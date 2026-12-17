import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { CryptoStorage } from './cryptoStorage';
import { updateRecurringAutomations, scheduleTaskReminder, cancelNotification } from './notifications';
import { applyAutoManageRulesToTasks } from './autoManageEngine';
import { runBackgroundHealthCheckAsync } from './backgroundHealthChecker';

export const BACKGROUND_NOTIFICATION_TASK = 'BACKGROUND_NOTIFICATION_TASK';

/**
 * Resolves the active encrypted task storage key matching App.js & taskSlice.js
 * (authenticated user email key -> guest key -> default 'tasks' key).
 */
async function resolveActiveTaskStorageKeyAsync() {
  try {
    const [isGuestVal, rememberedVal] = await Promise.all([
      CryptoStorage.getItem('isGuest'),
      CryptoStorage.getItem('rememberedUser'),
    ]);

    if (isGuestVal !== 'true' && rememberedVal) {
      const remUser = JSON.parse(rememberedVal);
      if (remUser && remUser.rememberMe && remUser.email) {
        return `tasks_${remUser.email.toLowerCase().trim()}`;
      }
    }

    if (isGuestVal === 'true') {
      return 'tasks_guest';
    }
  } catch (e) {}

  return 'tasks_guest';
}

/**
 * Performs headless bi-directional calendar sync if enabled and a scheduled
 * 3x/day sync slot (08:00, 12:00, 17:00) is due.
 */
export async function runHeadlessCalendarSyncIfDueAsync(themeState, tasks = [], taskKey = 'tasks_guest', now = new Date(), boards = []) {
  if (Platform.OS === 'web' || !themeState?.calendarSyncEnabled) {
    return { ran: false, tasks };
  }

  try {
    const {
      fetchCalendarWindowEventsAsync,
      buildTaskDeduplicationPlan,
      syncAllTasksToCalendarAsync,
      performDifferentialCalendarSyncAsync,
      getCalendarSyncScheduleStateAsync,
      markCalendarSyncCompletedAsync,
      isScheduledCalendarSyncDue,
    } = require('./calendarSync');

    const scheduleState = await getCalendarSyncScheduleStateAsync();
    const dueInfo = isScheduledCalendarSyncDue(scheduleState.lastSyncedSlotKey, now);

    if (!dueInfo.isDue) {
      return { ran: false, tasks, nextSyncTime: dueInfo.nextSyncTime };
    }

    // 0. Prefetch calendar window ONCE & deduplicate previously imported main duplicates
    const prefetchedWindow = await fetchCalendarWindowEventsAsync(themeState);
    const dedupPlan = buildTaskDeduplicationPlan(tasks, boards, themeState?.boardCalendarSync);
    const dupIdSet = new Set(dedupPlan.duplicateTaskIds.map(String));
    const transferMap = new Map(dedupPlan.linkTransfers.map(tr => [String(tr.taskId), tr.calendarEventId]));

    const tasksBeforeExport = (tasks || [])
      .filter(t => {
        if (!t) return false;
        const tid = t.id || t._id;
        return !tid || !dupIdSet.has(String(tid));
      })
      .map(t => {
        const tid = t.id || t._id;
        if (tid && transferMap.has(String(tid))) {
          return { ...t, calendarEventId: transferMap.get(String(tid)) };
        }
        return t;
      });

    // 1. Export/link eligible board tasks & remove old [Synced from TaskFlow] events for unsynced boards
    const {
      syncedCount = 0,
      removedCount = 0,
      eventMap = {},
      hashMap = {},
      clearedEventTaskIds: exportClearedIds = [],
    } = await syncAllTasksToCalendarAsync(
      tasksBeforeExport,
      themeState,
      prefetchedWindow,
      boards
    );

    const exportClearedSet = new Set((exportClearedIds || []).map(String));

    let currentList = (tasks || []).map(t => {
      if (!t) return t;
      const tid = t.id || t._id;
      if (tid && exportClearedSet.has(String(tid))) {
        return { ...t, calendarEventId: null, calendarSyncHash: null };
      }
      const nextCalId = (tid && eventMap && eventMap[tid]) || (tid && transferMap.get(String(tid))) || t.calendarEventId;
      const nextHash = (tid && hashMap && hashMap[tid]) || t.calendarSyncHash;
      if (nextCalId !== t.calendarEventId || nextHash !== t.calendarSyncHash) {
        return {
          ...t,
          ...(nextCalId ? { calendarEventId: nextCalId } : {}),
          ...(nextHash ? { calendarSyncHash: nextHash } : {}),
        };
      }
      return t;
    });

    // 2. Differential sync from Google / device calendar back to local tasks (reusing prefetchedWindow)
    const diffResult = await performDifferentialCalendarSyncAsync(themeState, currentList, prefetchedWindow, boards);
    const hasEventMapChanges =
      Object.keys(eventMap || {}).length > 0 ||
      dedupPlan.duplicateTaskIds.length > 0 ||
      dedupPlan.linkTransfers.length > 0 ||
      exportClearedIds.length > 0;

    if (diffResult && diffResult.hasChanges) {
      const { deletedTaskIds = [], clearedEventTaskIds: diffClearedIds = [], updatedTasks = [], newTasks = [] } = diffResult;
      const mergedDeletedIds = Array.from(new Set([...dedupPlan.duplicateTaskIds, ...deletedTaskIds].map(String)));
      if (mergedDeletedIds.length > 0) {
        const delSet = new Set(mergedDeletedIds);
        currentList = currentList.filter(t => t && !delSet.has(String(t.id || t._id)));
      }
      if (Array.isArray(diffClearedIds) && diffClearedIds.length > 0) {
        const diffClearSet = new Set(diffClearedIds.map(String));
        currentList = currentList.map(t => (t && diffClearSet.has(String(t.id || t._id))) ? { ...t, calendarEventId: null, calendarSyncHash: null } : t);
      }
      if (Array.isArray(updatedTasks) && updatedTasks.length > 0) {
        updatedTasks.forEach(u => {
          const item = currentList.find(t => t && String(t.id || t._id) === String(u.taskId));
          if (item) {
            if (u.name !== undefined) item.taskname = u.name;
            if (u.completionDate !== undefined) {
              item.completionDate = u.completionDate;
              item.dateString = u.completionDate;
            }
            if (u.time !== undefined) item.time = u.time;
            if (u.completed !== undefined) item.completed = u.completed;
            if (u.calendarEventId !== undefined) item.calendarEventId = u.calendarEventId;
            if (u.calendarSyncHash !== undefined) item.calendarSyncHash = u.calendarSyncHash;
            if (u.description !== undefined) item.description = u.description;
          }
        });
      }
      if (Array.isArray(newTasks) && newTasks.length > 0) {
        const { sortTasksChronologically } = require('./binaryInsert');
        currentList = sortTasksChronologically([...currentList, ...newTasks]);
      }
    } else if (dedupPlan.duplicateTaskIds.length > 0) {
      const delSet = new Set(dedupPlan.duplicateTaskIds.map(String));
      currentList = currentList.filter(t => t && !delSet.has(String(t.id || t._id)));
    }

    if (hasEventMapChanges || (diffResult && diffResult.hasChanges)) {
      await CryptoStorage.setItem(taskKey, JSON.stringify(currentList));
    }

    const summary = {
      slotKey: dueInfo.dueSlotKey,
      exportedCount: syncedCount || 0,
      importedCount: diffResult?.importedCount || 0,
      removedCount: removedCount || 0,
      deletedCount: diffResult?.deletedCount || 0,
    };

    await markCalendarSyncCompletedAsync(summary, now);

    // Update lastCalendarSyncAt inside persisted theme state
    try {
      const updatedTheme = { ...themeState, lastCalendarSyncAt: now.toISOString() };
      await CryptoStorage.setItem('customTheme', JSON.stringify(updatedTheme));
    } catch (e) {}

    return { ran: true, tasks: currentList, summary };
  } catch (calErr) {
    console.warn('Background headless calendar sync error:', calErr);
    return { ran: false, tasks, error: calErr?.message };
  }
}

// Synchronous concurrency & cooldown guard (scalars only — zero extra RAM)
// Prevents Android WorkManager/BackgroundFetch from executing overlapping copies at the same second.
let isBackgroundTaskRunning = false;
let lastBackgroundTaskRunMs = 0;
const BACKGROUND_TASK_MIN_COOLDOWN_MS = 60 * 1000;

// Define the headless background task globally
TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async () => {
  const nowMs = Date.now();
  if (isBackgroundTaskRunning || (lastBackgroundTaskRunMs > 0 && nowMs - lastBackgroundTaskRunMs < BACKGROUND_TASK_MIN_COOLDOWN_MS)) {
    return BackgroundFetch.BackgroundFetchResult.NoData;
  }
  isBackgroundTaskRunning = true;
  lastBackgroundTaskRunMs = nowMs;
  try {
    const themeJson = await CryptoStorage.getItem('customTheme');
    const activeTaskKey = await resolveActiveTaskStorageKeyAsync();
    let tasksJson = await CryptoStorage.getItem(activeTaskKey);
    if (!tasksJson && activeTaskKey !== 'tasks') {
      tasksJson = await CryptoStorage.getItem('tasks');
    }

    if (themeJson) {
      const themeState = JSON.parse(themeJson);
      let tasks = tasksJson ? JSON.parse(tasksJson) : [];
      let boards = [{ id: 'main', name: 'Main', type: 'standard' }];
      try {
        const boardsJson = await CryptoStorage.getItem('boards');
        if (boardsJson) {
          const parsedBoards = JSON.parse(boardsJson);
          if (Array.isArray(parsedBoards) && parsedBoards.length > 0) {
            boards = parsedBoards;
          }
        }
      } catch (e) {}

      const now = new Date();

      // 1. Headless Auto-Manage: transfer overdue tasks, adjust priorities, and reschedule reminders
      //    so tasks from previous days advance automatically even when the app is not opened.
      const autoRes = applyAutoManageRulesToTasks({
        tasks,
        boards,
        themeState,
        now,
      });
      if (autoRes.hasChanges || (autoRes.tasksToDelete.length > 0 && themeState.confirmBeforeDeletion === false)) {
        tasks = autoRes.tasks;

        if (autoRes.transferredTasks.length > 0) {
          for (let i = 0; i < autoRes.transferredTasks.length; i++) {
            const item = autoRes.transferredTasks[i];
            if (!item.rescheduleReminders || item.task.completed) continue;
            try {
              const reminderValue = item.task.reminder || (themeState.defaultReminderEnabled ? themeState.defaultReminderTime : 'None');
              const hasExtraReminders = Array.isArray(item.task.additionalReminders) && item.task.additionalReminders.length > 0;
              if (item.task.time || (reminderValue && reminderValue !== 'None') || hasExtraReminders) {
                const newNotifIds = await scheduleTaskReminder(
                  item.task.taskname,
                  reminderValue,
                  item.targetDateStr,
                  item.task.time,
                  item.task.id || item.task._id,
                  !!item.task.isAlarm,
                  themeState,
                  {
                    dateString: item.targetDateStr,
                    additionalReminders: item.task.additionalReminders || [],
                    isNagMode: item.task.isNagMode,
                    escalationLevel: item.task.escalationLevel,
                    keepNotificationAllDay: item.task.keepNotificationAllDay,
                    snoozedUntil: item.task.snoozedUntil,
                    reminderBeforeSnooze: item.task.reminderBeforeSnooze,
                  }
                );
                if (newNotifIds && newNotifIds.length > 0) {
                  item.task.notificationId = newNotifIds;
                }
              }
            } catch (e) {}
          }

          // Push updated dates for transferred TaskFlow tasks to Google Calendar (only if calendar sync is ON)
          if (themeState.calendarSyncEnabled && Platform.OS !== 'web') {
            try {
              const { syncTaskToCalendarAsync, isTaskEligibleForCalendarSync, getTaskCalendarFingerprint } = require('./calendarSync');
              for (let i = 0; i < autoRes.transferredTasks.length; i++) {
                const t = autoRes.transferredTasks[i].task;
                if (!t || t.completed) continue;
                if (!isTaskEligibleForCalendarSync(t, boards, themeState?.boardCalendarSync)) continue;
                try {
                  const newCalId = await syncTaskToCalendarAsync(t, themeState);
                  if (newCalId) {
                    t.calendarEventId = newCalId;
                    t.calendarSyncHash = getTaskCalendarFingerprint(t, Boolean(themeState?.calendarAlarmsEnabled));
                  }
                } catch (e) {}
              }
            } catch (e) {}
          }
        }

        if (autoRes.tasksToDelete.length > 0 && themeState.confirmBeforeDeletion === false) {
          const delSet = new Set(autoRes.tasksToDelete.map(String));
          for (let i = 0; i < tasks.length; i++) {
            const t = tasks[i];
            if (t && delSet.has(String(t.id || t._id))) {
              await cancelNotification(t.notificationId, t.id || t._id).catch(() => {});
            }
          }
          tasks = tasks.filter(t => t && !delSet.has(String(t.id || t._id)));
        }

        await CryptoStorage.setItem(activeTaskKey, JSON.stringify(tasks));
      }

      // 2. Headless 3x/day scheduled calendar sync (08:00, 12:00, 17:00) - open to all users
      let calendarSyncError = null;
      if (themeState.calendarSyncEnabled) {
        const syncRes = await runHeadlessCalendarSyncIfDueAsync(themeState, tasks, activeTaskKey, now, boards);
        if (syncRes && Array.isArray(syncRes.tasks)) {
          tasks = syncRes.tasks;
        }
        if (syncRes && syncRes.error) {
          calendarSyncError = syncRes.error;
        }
      }

      // 3. Rebuild the exact scheduled notifications for the next 24-48 hours based on current state
      await updateRecurringAutomations(themeState, tasks);

      // 4. Minimal-RAM background health checker (reuses already-loaded tasks/themeState, O(1) extra memory)
      await runBackgroundHealthCheckAsync({
        tasks,
        boards,
        themeState,
        now,
        source: 'background',
        autoHeal: true,
        calendarSyncError,
      });

      return BackgroundFetch.BackgroundFetchResult.NewData;
    }

    return BackgroundFetch.BackgroundFetchResult.NoData;
  } catch (error) {
    console.error('Background fetch failed:', error);
    return BackgroundFetch.BackgroundFetchResult.Failed;
  } finally {
    isBackgroundTaskRunning = false;
  }
});

/**
 * Registers the background fetch task with the OS so scheduled 3x/day calendar sync
 * (8:00 AM, 12:00 PM, 5:00 PM) and recurring automations execute reliably in the background.
 */
export async function registerBackgroundFetchAsync() {
  if (Platform.OS === 'web') return;
  try {
    await BackgroundFetch.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK, {
      minimumInterval: 60 * 15, // 15 minutes so 08:00, 12:00, 17:00 sync slots trigger promptly
      stopOnTerminate: false, // Android only
      startOnBoot: true, // Android only
    });
  } catch (err) {
    console.error("Task Register failed:", err);
  }
}
