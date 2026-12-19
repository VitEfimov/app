import dayjs from 'dayjs';
import { getTaskDateStr } from './filters.js';
import {
  resolveBoardAutomationSettings,
  isTaskEligibleForAutoTransfer,
} from './autoManageEngine.js';

export const HEALTH_SNAPSHOT_STORAGE_KEY = '@bg_health_snapshot';
export const FOREGROUND_HEALTH_CHECK_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
const CALENDAR_SYNC_STALE_HOURS = 24;
const MAX_ISSUES_IN_SNAPSHOT = 5;

// Strictly scalar module state (zero retained arrays/task references for minimum RAM)
let lastForegroundHealthCheckMs = 0;
let lastLoggedStatus = null;

function pushIssue(issues, msg) {
  if (issues.length < MAX_ISSUES_IN_SNAPSHOT) {
    issues.push(msg);
  }
}

/**
 * Loads the last persisted compact health snapshot (<1.5KB) if available.
 */
export async function getLastBackgroundHealthSnapshotAsync(storageOverride = null) {
  try {
    const storage = storageOverride || require('@react-native-async-storage/async-storage').default;
    const raw = await storage.getItem(HEALTH_SNAPSHOT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

/**
 * Resets internal scalar throttle state (intended for unit tests).
 */
export function resetHealthCheckerState() {
  lastForegroundHealthCheckMs = 0;
  lastLoggedStatus = null;
}

/**
 * Ultra-low-RAM background & foreground health checker.
 *
 * Design constraints:
 * - Reuses the already-loaded `tasks`, `boards`, and `themeState` in memory (zero duplicate storage reads).
 * - Single-pass O(N) scan with O(1) auxiliary memory (scalar counters only; no filtered/cloned task arrays).
 * - Lazily invokes OS queries only when needed and drops returned lists immediately after extracting counts.
 * - Persists a single compact JSON record (<1.5 KB) and only writes to DevLogger on anomalies, auto-heals,
 *   or status transitions so memory and storage stay minimal.
 */
export async function runBackgroundHealthCheckAsync({
  tasks = null,
  boards = [],
  themeState = null,
  now = new Date(),
  source = 'background',
  autoHeal = true,
  calendarSyncError = null,
  deps = {},
} = {}) {
  const startedMs = Date.now();
  const nowDayjs = dayjs(now);
  const todayStr = nowDayjs.format('YYYY-MM-DD');
  const horizonStr = nowDayjs.add(7, 'day').format('YYYY-MM-DD');
  const nowMinutesOfDay = nowDayjs.hour() * 60 + nowDayjs.minute();

  const issues = [];
  const healed = [];

  // 1. Storage & data integrity check (O(1) + single-pass count below)
  const hasValidTheme = Boolean(themeState && typeof themeState === 'object');
  const hasValidTasks = Array.isArray(tasks);
  let malformedTasks = 0;

  // 2 & 3. Single-pass O(N) / O(1)-RAM scan for Auto-Manage & Notification health
  let stuckOverdueCount = 0;
  let activeReminderTasks = 0;
  let activeTasksMissingNotifId = 0;

  if (hasValidTasks) {
    // Small O(B) lookup map for board types & resolved automation settings
    const boardTypeById = new Map();
    if (Array.isArray(boards)) {
      for (let i = 0; i < boards.length; i++) {
        const b = boards[i];
        if (!b) continue;
        const bType = b.type || 'standard';
        if (b.id !== undefined && b.id !== null) boardTypeById.set(String(b.id), bType);
        if (b._id !== undefined && b._id !== null) boardTypeById.set(String(b._id), bType);
      }
    }

    const transferEnabledByBoard = new Map();
    const isTransferActiveForBoard = (boardId) => {
      const key = String(boardId || 'main');
      let cached = transferEnabledByBoard.get(key);
      if (cached === undefined) {
        const cfg = hasValidTheme ? resolveBoardAutomationSettings(themeState, key) : null;
        cached = Boolean(cfg && cfg.autoTransferMode && cfg.autoTransferMode !== 'none');
        transferEnabledByBoard.set(key, cached);
      }
      return cached;
    };

    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i];
      if (!t || typeof t !== 'object' || (!t.id && !t._id)) {
        malformedTasks++;
        continue;
      }
      if (t.completed) continue;

      const dateStr = getTaskDateStr(t);
      const boardId = t.boardId || 'main';
      const boardType = boardTypeById.get(String(boardId)) || 'standard';

      // Check if an eligible overdue task failed to transfer when autoTransferMode is enabled
      if (dateStr && dateStr < todayStr && isTransferActiveForBoard(boardId)) {
        if (isTaskEligibleForAutoTransfer(t, boardType)) {
          stuckOverdueCount++;
        }
      }

      // Check upcoming/today tasks within the active 7-day OS scheduling horizon
      // (skipping far-future recurring instances > 7 days out, tasks whose trigger time already passed,
      // e.g. 08:05 AM checked at 08:46 AM or "1 day before" on today's date,
      // and no-time tasks carrying only a time-relative reminder that intentionally doesn't fire at 9:00 AM)
      if (dateStr && dateStr >= todayStr && dateStr <= horizonStr) {
        const reminderStr = typeof t.reminder === 'string' ? t.reminder.trim() : '';
        const extraReminders = Array.isArray(t.additionalReminders)
          ? t.additionalReminders.filter((r) => typeof r === 'string' && r.trim() && r.trim() !== 'None')
          : [];
        const allRems = [
          ...(reminderStr && reminderStr !== 'None' ? [reminderStr] : []),
          ...extraReminders,
        ];
        const hasTaskTime = Boolean(t.time && String(t.time).trim() && String(t.time).trim() !== '--:--');

        let baseTrigger = dayjs(`${dateStr}T09:00:00`);
        if (hasTaskTime) {
          const timeParts = String(t.time).replace(/(am|pm)/i, '').trim().split(':');
          let hh = parseInt(timeParts[0], 10);
          const mm = parseInt(timeParts[1], 10) || 0;
          if (!isNaN(hh)) {
            if (/pm/i.test(t.time) && hh < 12) hh += 12;
            if (/am/i.test(t.time) && hh === 12) hh = 0;
            baseTrigger = dayjs(`${dateStr}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`);
          }
        }

        let hasFutureExpectedTrigger = false;
        if (t.keepNotificationAllDay) {
          hasFutureExpectedTrigger = true;
        } else if (t.isAlarm && (!hasTaskTime || baseTrigger.isAfter(nowDayjs))) {
          hasFutureExpectedTrigger = true;
        } else if (allRems.length > 0) {
          for (let rIdx = 0; rIdx < allRems.length; rIdx++) {
            const rem = allRems[rIdx].trim();
            const low = rem.toLowerCase();
            if (/^snoozed\s+\d+\s*min$/i.test(rem)) {
              const snoozeUntil = t.snoozedUntil ? dayjs(t.snoozedUntil) : null;
              if (snoozeUntil && snoozeUntil.isValid() && snoozeUntil.isAfter(nowDayjs)) {
                hasFutureExpectedTrigger = true;
                break;
              }
              continue;
            }
            const dayMatch = rem.match(/^(\d+)\s*(day|days|week|weeks)\s+before$/i);
            if (dayMatch) {
              const qty = parseInt(dayMatch[1], 10);
              const unit = dayMatch[2].toLowerCase().startsWith('w') ? 'week' : 'day';
              if (baseTrigger.subtract(qty, unit).isAfter(nowDayjs)) {
                hasFutureExpectedTrigger = true;
                break;
              }
              continue;
            }
            if (low === 'day of') {
              if (baseTrigger.isAfter(nowDayjs)) {
                hasFutureExpectedTrigger = true;
                break;
              }
              continue;
            }
            if (!hasTaskTime) continue;
            const timeOffMatch = rem.match(/^(\d+)\s*(min|mins|minute|minutes|hr|hrs|hour|hours)\s+before$/i);
            if (timeOffMatch) {
              const qty = parseInt(timeOffMatch[1], 10);
              const unit = timeOffMatch[2].toLowerCase().startsWith('h') ? 'hour' : 'minute';
              if (baseTrigger.subtract(qty, unit).isAfter(nowDayjs)) {
                hasFutureExpectedTrigger = true;
                break;
              }
              continue;
            }
            // "At time of task", "Escalating Reminder", "Nag Mode (Every 10 min)", etc.
            if (baseTrigger.isAfter(nowDayjs)) {
              hasFutureExpectedTrigger = true;
              break;
            }
          }
        }

        if (hasFutureExpectedTrigger) {
          activeReminderTasks++;
          const hasNotifId = Array.isArray(t.notificationId)
            ? t.notificationId.length > 0
            : Boolean(t.notificationId);
          if (!hasNotifId) {
            activeTasksMissingNotifId++;
          }
        }
      }
    }
  }

  const storageOk = hasValidTheme && hasValidTasks && malformedTasks === 0;
  if (!hasValidTheme) pushIssue(issues, 'storage: missing themeState');
  if (!hasValidTasks) pushIssue(issues, 'storage: tasks array unavailable');
  if (malformedTasks > 0) pushIssue(issues, `storage: ${malformedTasks} malformed task(s)`);

  const autoManageOk = stuckOverdueCount === 0;
  if (!autoManageOk) {
    pushIssue(issues, `autoManage: ${stuckOverdueCount} eligible overdue task(s) not transferred`);
  }

  // 3. Notifications OS check (only queries OS when reminders are actually expected)
  let scheduledOsCount = -1;
  let notificationsOk = true;
  if (activeReminderTasks > 0) {
    try {
      const getScheduledFn =
        deps.getAllScheduledNotificationsAsync ||
        (() => {
          const Notifications = require('expo-notifications');
          return Notifications.getAllScheduledNotificationsAsync();
        });
      const scheduledList = await getScheduledFn();
      scheduledOsCount = Array.isArray(scheduledList) ? scheduledList.length : 0;
      // Do NOT retain `scheduledList` — immediately drops out of scope for GC
    } catch (e) {
      scheduledOsCount = -1;
    }

    if (scheduledOsCount === 0) {
      notificationsOk = false;
      pushIssue(
        issues,
        `notifications: 0 OS notifications scheduled for ${activeReminderTasks} active reminder task(s)`
      );
      if (autoHeal && hasValidTheme && hasValidTasks) {
        try {
          const healNotificationsFn =
            deps.updateRecurringAutomations ||
            require('./notifications').updateRecurringAutomations;
          if (typeof healNotificationsFn === 'function') {
            await healNotificationsFn(themeState, tasks);
            healed.push('rebuilt_recurring_notifications');
          }
        } catch (e) {}
      }
    } else if (activeTasksMissingNotifId > 0) {
      pushIssue(
        issues,
        `notifications: ${activeTasksMissingNotifId}/${activeReminderTasks} reminder task(s) missing notificationId`
      );
    }
  }

  // 4. Calendar Sync freshness check
  let calendarSyncStatus = 'disabled';
  let calendarSyncStaleHours = null;
  if (hasValidTheme && themeState.calendarSyncEnabled) {
    if (calendarSyncError) {
      calendarSyncStatus = 'error';
      pushIssue(issues, `calendarSync: ${String(calendarSyncError).slice(0, 80)}`);
    } else if (themeState.lastCalendarSyncAt) {
      const lastSync = dayjs(themeState.lastCalendarSyncAt);
      if (lastSync.isValid()) {
        calendarSyncStaleHours = Math.max(0, Math.round(nowDayjs.diff(lastSync, 'minute') / 60));
        if (calendarSyncStaleHours > CALENDAR_SYNC_STALE_HOURS) {
          calendarSyncStatus = 'stale';
          pushIssue(issues, `calendarSync: stale (${calendarSyncStaleHours}h since last sync)`);
        } else {
          calendarSyncStatus = 'ok';
        }
      } else {
        calendarSyncStatus = 'unknown';
      }
    } else {
      calendarSyncStatus = 'never_synced';
    }
  }

  // 5. Background Fetch registration check (+ auto-re-register if OS dropped it)
  let backgroundFetchStatus = 'skipped';
  try {
    const isWeb =
      deps.platformOS !== undefined
        ? deps.platformOS === 'web'
        : require('react-native').Platform?.OS === 'web';
    if (!isWeb) {
      const taskName = deps.backgroundTaskName || 'BACKGROUND_NOTIFICATION_TASK';
      const isRegisteredFn =
        deps.isTaskRegisteredAsync ||
        ((name) => require('expo-task-manager').isTaskRegisteredAsync(name));
      const isRegistered = await isRegisteredFn(taskName);
      if (isRegistered) {
        backgroundFetchStatus = 'registered';
      } else {
        backgroundFetchStatus = 'unregistered';
        pushIssue(issues, 'backgroundFetch: task unregistered');
        if (autoHeal) {
          try {
            const registerFn =
              deps.registerBackgroundFetchAsync ||
              require('./backgroundTasks').registerBackgroundFetchAsync;
            if (typeof registerFn === 'function') {
              await registerFn();
              backgroundFetchStatus = 're-registered';
              healed.push('re_registered_background_fetch');
            }
          } catch (e) {}
        }
      }
    }
  } catch (e) {
    backgroundFetchStatus = 'unavailable';
  }

  // Overall status
  let status = 'healthy';
  if (issues.length > 0) {
    status = healed.length > 0 && storageOk && autoManageOk ? 'healed' : 'degraded';
  }

  // Compact snapshot (<1.5 KB) — strictly scalars & short strings, no task payloads
  const snapshot = {
    checkedAt: nowDayjs.toISOString(),
    source,
    status,
    durationMs: Math.max(0, Date.now() - startedMs),
    checks: {
      storage: { ok: storageOk, taskCount: hasValidTasks ? tasks.length : 0, malformedTasks },
      autoManage: { ok: autoManageOk, stuckOverdueCount },
      notifications: {
        ok: notificationsOk,
        activeReminderTasks,
        missingNotifId: activeTasksMissingNotifId,
        scheduledOsCount,
      },
      calendarSync: { status: calendarSyncStatus, staleHours: calendarSyncStaleHours },
      backgroundFetch: { status: backgroundFetchStatus },
    },
    healed,
    issues,
  };

  // Persist single compact snapshot (overwrites previous key — O(1) storage)
  try {
    const storage =
      deps.storage || require('@react-native-async-storage/async-storage').default;
    if (storage && typeof storage.setItem === 'function') {
      await storage.setItem(HEALTH_SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
    }
  } catch (e) {}

  // Log only on degraded/healed or status change to avoid log/RAM churn
  try {
    const logger = deps.logger || require('./logger').DevLogger;
    if (logger) {
      if (status === 'degraded' && typeof logger.warn === 'function') {
        logger.warn(`[HealthCheck:${source}] Degraded (${issues.length} issue(s))`, {
          issues,
          healed,
          checks: snapshot.checks,
        });
      } else if (status === 'healed' && typeof logger.info === 'function') {
        logger.info(`[HealthCheck:${source}] Auto-healed background subsystem`, {
          healed,
          issues,
        });
      } else if (lastLoggedStatus !== null && lastLoggedStatus !== 'healthy' && typeof logger.success === 'function') {
        logger.success(`[HealthCheck:${source}] Recovered — all systems healthy`, {
          checks: snapshot.checks,
        });
      }
      lastLoggedStatus = status;
    }
  } catch (e) {}

  return snapshot;
}

/**
 * Throttled foreground wrapper (runs at most once every 30 minutes) so opening the app
 * verifies critical subsystems with virtually zero CPU/RAM overhead.
 */
export async function runForegroundHealthCheckIfDueAsync({
  tasks,
  boards,
  themeState,
  force = false,
  now = new Date(),
  deps = {},
} = {}) {
  const nowMs = now instanceof Date ? now.getTime() : Date.now();
  if (!force && lastForegroundHealthCheckMs > 0 && nowMs - lastForegroundHealthCheckMs < FOREGROUND_HEALTH_CHECK_INTERVAL_MS) {
    return { ran: false, throttled: true };
  }
  lastForegroundHealthCheckMs = nowMs;
  const snapshot = await runBackgroundHealthCheckAsync({
    tasks,
    boards,
    themeState,
    now,
    source: 'foreground',
    autoHeal: true,
    deps,
  });
  return { ran: true, snapshot };
}
