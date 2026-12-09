import dayjs from 'dayjs';
import { getTaskDateStr } from './filters.js';

/**
 * Parses an auto-reschedule cutoff time string like "23:59", "11:59 PM", or "06:30 AM"
 * into { hour, minute } in 24-hour time. Defaults to 23:59.
 */
export function parseAutoRescheduleCutoff(timeValue) {
  let hour = 23;
  let minute = 59;
  if (timeValue && timeValue !== '00:00') {
    const timeStr = String(timeValue).trim();
    const isPm = /pm/i.test(timeStr);
    const isAm = /am/i.test(timeStr);
    const cleanStr = timeStr.replace(/(am|pm)/i, '').trim();
    const parts = cleanStr.split(':').map(n => parseInt(n, 10));
    if (!isNaN(parts[0])) hour = parts[0];
    if (!isNaN(parts[1])) minute = parts[1];
    if (isPm && hour < 12) hour += 12;
    if (isAm && hour === 12) hour = 0;
  }
  return { hour, minute };
}

/**
 * Resolves effective automation settings for a specific board by merging
 * global themeState settings with any per-board override.
 */
export function resolveBoardAutomationSettings(themeState = {}, boardId = 'main') {
  const boardAutomations = themeState.boardAutomations || {};
  const boardCustom = boardAutomations[boardId];
  const isOverride = !!(boardCustom && boardCustom.overrideGlobal === true);

  const globalAutoRescheduleTime =
    themeState.autoRescheduleTime && themeState.autoRescheduleTime !== '00:00'
      ? themeState.autoRescheduleTime
      : '23:59';

  return {
    autoTransferMode:
      isOverride && boardCustom?.autoTransferMode !== undefined
        ? boardCustom.autoTransferMode
        : (themeState.autoTransferMode || 'none'),
    increasePriorityWhenOverdue:
      isOverride && boardCustom?.increasePriorityWhenOverdue !== undefined
        ? boardCustom.increasePriorityWhenOverdue
        : (themeState.increasePriorityWhenOverdue || false),
    priorityFrequency:
      isOverride && boardCustom?.priorityFrequency !== undefined
        ? boardCustom.priorityFrequency
        : (themeState.priorityFrequency || 'never'),
    removePriorityWhenCompleted:
      isOverride && boardCustom?.removePriorityWhenCompleted !== undefined
        ? boardCustom.removePriorityWhenCompleted
        : (themeState.removePriorityWhenCompleted || false),
    autoDeleteOverdueDays:
      isOverride && boardCustom?.autoDeleteOverdueDays !== undefined
        ? boardCustom.autoDeleteOverdueDays
        : (themeState.autoDeleteOverdueDays !== undefined ? themeState.autoDeleteOverdueDays : 0),
    autoDeleteCompletedDays:
      isOverride && boardCustom?.autoDeleteCompletedDays !== undefined
        ? boardCustom.autoDeleteCompletedDays
        : (themeState.autoDeleteCompletedDays !== undefined ? themeState.autoDeleteCompletedDays : 0),
    confirmBeforeDeletion:
      themeState.confirmBeforeDeletion !== undefined ? themeState.confirmBeforeDeletion : true,
    autoRescheduleTime:
      isOverride && boardCustom?.autoRescheduleTime && boardCustom?.autoRescheduleTime !== '00:00'
        ? boardCustom.autoRescheduleTime
        : globalAutoRescheduleTime,
    rescheduleTransferredReminders:
      isOverride && boardCustom?.rescheduleTransferredReminders !== undefined
        ? boardCustom.rescheduleTransferredReminders
        : (themeState.rescheduleTransferredReminders !== undefined ? themeState.rescheduleTransferredReminders : true),
  };
}

/**
 * Returns true if any global or per-board automation rule is active.
 */
export function hasAnyActiveAutomation(themeState = {}) {
  const hasGlobal = Boolean(
    (themeState.autoTransferMode && themeState.autoTransferMode !== 'none') ||
    themeState.increasePriorityWhenOverdue ||
    themeState.removePriorityWhenCompleted ||
    (themeState.autoDeleteOverdueDays > 0) ||
    (themeState.autoDeleteCompletedDays > 0)
  );
  if (hasGlobal) return true;

  const boardAutomations = themeState.boardAutomations || {};
  for (const key in boardAutomations) {
    if (boardAutomations[key]?.overrideGlobal === true) return true;
  }
  return false;
}

/**
 * Determines whether an overdue uncompleted task is eligible for automatic date transfer.
 * - Allows normal TaskFlow-created tasks, INCLUDING those exported to Google Calendar (calendarEventId).
 * - Skips externally imported Google Calendar events (syncedFromCalendar / cal_* IDs) so external
 *   calendar meetings are never shifted locally and then snapped back on sync.
 * - Skips birthdays, yearly/recurring series tasks, shared tasks, and tasks with doNotOverrideDate.
 */
export function isTaskEligibleForAutoTransfer(task, boardType = 'standard') {
  if (!task || task.completed) return false;
  if (task.isShared || task.doNotOverrideDate) return false;

  const repFreqNorm = task.repeatFrequency ? String(task.repeatFrequency).trim().toLowerCase() : '';
  const repPresetNorm = task.repeatConfig?.preset ? String(task.repeatConfig.preset).trim().toLowerCase() : '';
  const isBirthdayOrRecurring = Boolean(
    boardType === 'birthdays' ||
    task.isRecurring ||
    task.recurringSeriesId ||
    task.repeat === 'yearly' ||
    (repFreqNorm && repFreqNorm !== 'none') ||
    (repPresetNorm && repPresetNorm !== 'none')
  );
  if (isBirthdayOrRecurring) return false;

  const taskIdStr = String(task.id || task._id || '');
  const isImportedFromCalendar = Boolean(task.syncedFromCalendar || taskIdStr.startsWith('cal_'));
  if (isImportedFromCalendar) return false;

  return true;
}

/**
 * Pure, single-pass, low-RAM Auto-Manage processor shared between foreground (taskSlice)
 * and headless background fetch (backgroundTasks).
 *
 * Only allocates new task objects for tasks that actually change.
 */
export function applyAutoManageRulesToTasks({
  tasks = [],
  boards = [],
  themeState = {},
  now = new Date(),
} = {}) {
  if (!Array.isArray(tasks) || tasks.length === 0 || !hasAnyActiveAutomation(themeState)) {
    return {
      tasks,
      hasChanges: false,
      transferredTasks: [],
      tasksToDelete: [],
    };
  }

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

  const nowDayjs = dayjs(now);
  const actualToday = nowDayjs.startOf('day');
  const todayStr = actualToday.format('YYYY-MM-DD');

  // Cache resolved per-board settings for this pass (O(B) tiny map)
  const settingsCache = new Map();
  const getBoardSettings = (boardId) => {
    const key = String(boardId || 'main');
    let cached = settingsCache.get(key);
    if (!cached) {
      cached = resolveBoardAutomationSettings(themeState, key);
      settingsCache.set(key, cached);
    }
    return cached;
  };

  let hasChanges = false;
  const nextTasks = new Array(tasks.length);
  const transferredTasks = [];
  const tasksToDelete = [];

  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    if (!task) {
      nextTasks[i] = task;
      continue;
    }

    const taskDateStr = getTaskDateStr(task);
    if (!taskDateStr) {
      nextTasks[i] = task;
      continue;
    }

    const taskDate = dayjs(taskDateStr).startOf('day');
    if (!taskDate.isValid()) {
      nextTasks[i] = task;
      continue;
    }

    const taskBoardId = task.boardId || 'main';
    const settings = getBoardSettings(taskBoardId);
    const taskBoardType = boardTypeById.get(String(taskBoardId)) || 'standard';

    let updatedTask = task;
    let taskChanged = false;
    const ensureClone = () => {
      if (updatedTask === task) {
        updatedTask = { ...task };
      }
      return updatedTask;
    };

    const isOverdue = taskDateStr < todayStr;
    const { hour: cutoffHour, minute: cutoffMinute } = parseAutoRescheduleCutoff(settings.autoRescheduleTime);
    const rescheduleTimeToday = nowDayjs.hour(cutoffHour).minute(cutoffMinute).second(0).millisecond(0);
    const isCurrentCutoffPassed = nowDayjs.isAfter(rescheduleTimeToday);
    const isTodayPastCutoff = taskDateStr === todayStr && isCurrentCutoffPassed;

    if (task.completed) {
      if (settings.removePriorityWhenCompleted && task.priority && task.priority !== 'none') {
        ensureClone().priority = 'none';
        taskChanged = true;
      }
      if (settings.autoDeleteCompletedDays > 0) {
        const daysOld = actualToday.diff(taskDate, 'day');
        if (daysOld >= settings.autoDeleteCompletedDays) {
          tasksToDelete.push(task.id || task._id);
        }
      }
    } else if (isOverdue || isTodayPastCutoff) {
      const daysOverdue = isOverdue ? actualToday.diff(taskDate, 'day') : 0;
      if (isOverdue && settings.autoDeleteOverdueDays > 0 && daysOverdue >= settings.autoDeleteOverdueDays) {
        tasksToDelete.push(task.id || task._id);
      } else {
        let priorityDidIncrease = false;

        if (isOverdue && settings.increasePriorityWhenOverdue) {
          const curPrio = updatedTask.priority || 'none';
          if (settings.priorityFrequency === 'daily') {
            if (daysOverdue >= 2 && curPrio !== 'high') {
              ensureClone().priority = 'high';
              taskChanged = true;
              priorityDidIncrease = true;
            } else if (daysOverdue === 1 && (curPrio === 'none' || curPrio === 'low')) {
              ensureClone().priority = 'medium';
              taskChanged = true;
              priorityDidIncrease = true;
            }
          } else if (settings.priorityFrequency === 'weekly') {
            if (daysOverdue >= 14 && curPrio !== 'high') {
              ensureClone().priority = 'high';
              taskChanged = true;
              priorityDidIncrease = true;
            } else if (daysOverdue >= 7 && (curPrio === 'none' || curPrio === 'low')) {
              ensureClone().priority = 'medium';
              taskChanged = true;
              priorityDidIncrease = true;
            }
          } else if (settings.priorityFrequency === 'never' || !settings.priorityFrequency) {
            if (curPrio === 'none' || curPrio === 'low') {
              ensureClone().priority = 'medium';
              taskChanged = true;
              priorityDidIncrease = true;
            }
          }
        }

        if (
          settings.autoTransferMode &&
          settings.autoTransferMode !== 'none' &&
          isTaskEligibleForAutoTransfer(task, taskBoardType)
        ) {
          if (isOverdue && settings.increasePriorityWhenOverdue && !priorityDidIncrease && updatedTask.priority !== 'high') {
            const curPrio = updatedTask.priority || 'none';
            if (curPrio === 'none' || curPrio === 'low') {
              ensureClone().priority = 'medium';
              taskChanged = true;
            } else if (curPrio === 'medium') {
              ensureClone().priority = 'high';
              taskChanged = true;
            }
          }

          let targetDate = actualToday;
          if (settings.autoTransferMode === 'today') {
            if (isCurrentCutoffPassed) {
              targetDate = targetDate.add(1, 'day');
            }
          } else if (settings.autoTransferMode === 'tomorrow') {
            targetDate = targetDate.add(1, 'day');
          } else if (settings.autoTransferMode === 'next_workday') {
            if (isCurrentCutoffPassed || targetDate.day() === 0 || targetDate.day() === 6) {
              targetDate = targetDate.add(1, 'day');
              while (targetDate.day() === 0 || targetDate.day() === 6) {
                targetDate = targetDate.add(1, 'day');
              }
            }
          }

          const targetDateStr = targetDate.format('YYYY-MM-DD');
          const cloned = ensureClone();
          cloned.completionDate = targetDate.toISOString();
          cloned.dateString = targetDateStr;
          cloned.lastUpdatedDate = nowDayjs.toISOString();
          taskChanged = true;

          transferredTasks.push({
            index: i,
            task: cloned,
            previousDateStr: taskDateStr,
            targetDateStr,
            rescheduleReminders: settings.rescheduleTransferredReminders !== false,
          });
        }
      }
    }

    if (taskChanged) {
      hasChanges = true;
    }
    nextTasks[i] = updatedTask;
  }

  return {
    tasks: hasChanges ? nextTasks : tasks,
    hasChanges,
    transferredTasks,
    tasksToDelete,
  };
}
