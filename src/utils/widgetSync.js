import { Platform } from 'react-native';
import dayjs from 'dayjs';
import {
  syncWidgetData,
  getPendingWidgetActions,
  clearPendingWidgetActions,
  getPendingWidgetLaunchAction,
  getActiveWidgetCounts,
  requestPinWidget,
  addWidgetActionListener,
  setSavedAppLanguage,
} from '../../modules/expo-task-alarm';
import {
  CURRENCIES,
  resolveCurrencyCode,
  extractTaskAmountFromTitle,
  extractTaskAmountAndCurrency,
  extractGroceryQuantity,
  isPriceBoardType,
} from './currencyHelper';
import { computeHabitStats, normalizeHabitSchedule } from './habitHelper';
import { getBoardColor } from './boardColors';

export const WIDGET_MONDAY_FIRST_LANGUAGES = [
  'ru', 'de', 'fr', 'es', 'it', 'zh', 'uk', 'be', 'pl', 'pt', 'nl', 'sv', 'no', 'da', 'fi', 'cs', 'tr',
];

export function resolveWidgetWeekStartDay(langCode, themeState = {}) {
  if (themeState && (themeState.weekStartDay === 0 || themeState.weekStartDay === 1)) {
    return themeState.weekStartDay;
  }
  const explicitFirst = String(themeState?.firstDayOfWeek || '').trim().toLowerCase();
  if (explicitFirst === 'monday') return 1;
  if (explicitFirst === 'sunday') return 0;

  const base = String(langCode || 'en').trim().toLowerCase().split(/[-_]/)[0] || 'en';
  return WIDGET_MONDAY_FIRST_LANGUAGES.includes(base) ? 1 : 0;
}

const WIDGET_META_TRANSLATIONS = {
  en: {
    'All Tasks': 'All Tasks',
    'Tasks': 'Tasks',
    'Main': 'Main',
    'Untitled Task': 'Untitled Task',
    'ea': 'ea',
    'Overdue': 'Overdue',
    'Due Today': 'Due Today',
    'Recurring': 'Recurring',
    'Morning': 'Morning',
    'Afternoon': 'Afternoon',
    'Evening': 'Evening',
    'Anytime': 'Anytime',
    'Qty': 'Qty',
    'Media': 'Media',
    'HIGH': 'HIGH',
    'Alarm': 'Alarm',
    'subtasks': 'subtasks',
    'dayShort': 'd',
  },
  ru: {
    'All Tasks': 'Все задачи',
    'Tasks': 'Задачи',
    'Main': 'Главная',
    'Untitled Task': 'Задача без названия',
    'ea': 'шт',
    'Overdue': 'Просрочено',
    'Due Today': 'На сегодня',
    'Recurring': 'Повтор',
    'Morning': 'Утро',
    'Afternoon': 'День',
    'Evening': 'Вечер',
    'Anytime': 'В любое время',
    'Qty': 'Кол-во',
    'Media': 'Медиа',
    'HIGH': 'ВЫСОКИЙ',
    'Alarm': 'Будильник',
    'subtasks': 'подзадач',
    'dayShort': 'дн',
  },
  es: {
    'All Tasks': 'Todas las tareas',
    'Tasks': 'Tareas',
    'Main': 'Principal',
    'Untitled Task': 'Tarea sin título',
    'ea': 'c/u',
    'Overdue': 'Vencida',
    'Due Today': 'Para hoy',
    'Recurring': 'Recurrente',
    'Morning': 'Mañana',
    'Afternoon': 'Tarde',
    'Evening': 'Noche',
    'Anytime': 'Cualquier momento',
    'Qty': 'Cant.',
    'Media': 'Multimedia',
    'HIGH': 'ALTA',
    'Alarm': 'Alarma',
    'subtasks': 'subtareas',
    'dayShort': 'd',
  },
  zh: {
    'All Tasks': '所有任务',
    'Tasks': '任务',
    'Main': '主看板',
    'Untitled Task': '未命名任务',
    'ea': '每件',
    'Overdue': '已逾期',
    'Due Today': '今日到期',
    'Recurring': '重复',
    'Morning': '晨间',
    'Afternoon': '午后',
    'Evening': '晚间',
    'Anytime': '随时',
    'Qty': '数量',
    'Media': '影音',
    'HIGH': '高',
    'Alarm': '闹钟',
    'subtasks': '个子任务',
    'dayShort': '天',
  },
  ja: {
    'All Tasks': 'すべてのタスク',
    'Tasks': 'タスク',
    'Main': 'メイン',
    'Untitled Task': '無題のタスク',
    'ea': '個',
    'Overdue': '期限切れ',
    'Due Today': '今日期限',
    'Recurring': '繰り返し',
    'Morning': '朝',
    'Afternoon': '午後',
    'Evening': '夜',
    'Anytime': 'いつでも',
    'Qty': '数量',
    'Media': 'メディア',
    'HIGH': '高',
    'Alarm': 'アラーム',
    'subtasks': '件のサブタスク',
    'dayShort': '日',
  },
  fr: {
    'All Tasks': 'Toutes les tâches',
    'Tasks': 'Tâches',
    'Main': 'Principal',
    'Untitled Task': 'Tâche sans titre',
    'ea': 'unité',
    'Overdue': 'En retard',
    'Due Today': "Pour aujourd'hui",
    'Recurring': 'Récurrente',
    'Morning': 'Matin',
    'Afternoon': 'Après-midi',
    'Evening': 'Soir',
    'Anytime': "N'importe quand",
    'Qty': 'Qté',
    'Media': 'Média',
    'HIGH': 'HAUTE',
    'Alarm': 'Alarme',
    'subtasks': 'sous-tâches',
    'dayShort': 'j',
  },
  de: {
    'All Tasks': 'Alle Aufgaben',
    'Tasks': 'Aufgaben',
    'Main': 'Hauptboard',
    'Untitled Task': 'Unbenannte Aufgabe',
    'ea': 'Stk.',
    'Overdue': 'Überfällig',
    'Due Today': 'Heute fällig',
    'Recurring': 'Wiederkehrend',
    'Morning': 'Morgens',
    'Afternoon': 'Nachmittags',
    'Evening': 'Abends',
    'Anytime': 'Jederzeit',
    'Qty': 'Anz.',
    'Media': 'Medien',
    'HIGH': 'HOCH',
    'Alarm': 'Alarm',
    'subtasks': 'Unteraufgaben',
    'dayShort': 'T',
  },
  it: {
    'All Tasks': 'Tutte le attività',
    'Tasks': 'Attività',
    'Main': 'Principale',
    'Untitled Task': 'Attività senza titolo',
    'ea': 'cad.',
    'Overdue': 'Scaduta',
    'Due Today': 'Per oggi',
    'Recurring': 'Ricorrente',
    'Morning': 'Mattina',
    'Afternoon': 'Pomeriggio',
    'Evening': 'Sera',
    'Anytime': 'Qualsiasi momento',
    'Qty': 'Qtà',
    'Media': 'Media',
    'HIGH': 'ALTA',
    'Alarm': 'Sveglia',
    'subtasks': 'sottoattività',
    'dayShort': 'g',
  },
  hi: {
    'All Tasks': 'सभी कार्य',
    'Tasks': 'कार्य',
    'Main': 'मुख्य',
    'Untitled Task': 'शीर्षकहीन कार्य',
    'ea': 'प्रति',
    'Overdue': 'अतिदेय',
    'Due Today': 'आज देय',
    'Recurring': 'आवर्ती',
    'Morning': 'सुबह',
    'Afternoon': 'दोपहर',
    'Evening': 'शाम',
    'Anytime': 'कभी भी',
    'Qty': 'मात्रा',
    'Media': 'मीडिया',
    'HIGH': 'उच्च',
    'Alarm': 'अलार्म',
    'subtasks': 'उप-कार्य',
    'dayShort': 'दि',
  },
  ko: {
    'All Tasks': '모든 할 일',
    'Tasks': '할 일',
    'Main': '메인',
    'Untitled Task': '제목 없는 할 일',
    'ea': '개당',
    'Overdue': '기한 지남',
    'Due Today': '오늘 마감',
    'Recurring': '반복',
    'Morning': '아침',
    'Afternoon': '오후',
    'Evening': '저녁',
    'Anytime': '언제든지',
    'Qty': '수량',
    'Media': '미디어',
    'HIGH': '높음',
    'Alarm': '알람',
    'subtasks': '개 하위 작업',
    'dayShort': '일',
  },
};

let cachedI18nInstance = undefined;
function getCachedI18n() {
  if (cachedI18nInstance !== undefined) return cachedI18nInstance;
  try {
    const i18nMod = require('../i18n');
    cachedI18nInstance = i18nMod?.default || i18nMod || null;
  } catch (e) {
    cachedI18nInstance = null;
  }
  return cachedI18nInstance;
}

export function resolveWidgetLanguage(explicitLang = null) {
  let raw = explicitLang;
  if (!raw) {
    const i18nInst = getCachedI18n();
    if (i18nInst && typeof i18nInst.language === 'string' && i18nInst.language) {
      raw = i18nInst.language;
    }
  }
  const base = String(raw || 'en').trim().toLowerCase().split(/[-_]/)[0] || 'en';
  return WIDGET_META_TRANSLATIONS[base] ? base : 'en';
}

export function getRussianPluralForm(count, one, few, many) {
  const n = Math.abs(Math.trunc(Number(count) || 0));
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

/**
 * CLDR-compliant plural category resolver for all 10 supported app languages:
 * - 'ru': 'one' (1, 21, 101...), 'few' (2..4, 22..24, 102..104...), 'many' (0, 5..20, 25..30, 100, 105...)
 * - 'fr', 'hi': 'one' for 0 and 1; 'other' for >= 2
 * - 'en', 'es', 'de', 'it': 'one' for 1; 'other' for != 1
 * - 'zh', 'ja', 'ko': 'other' (invariable nouns with measure words/counters)
 */
export function resolvePluralCategory(langCode, count) {
  const lang = resolveWidgetLanguage(langCode);
  const n = Math.abs(Math.trunc(Number(count) || 0));
  if (lang === 'ru') {
    const mod100 = n % 100;
    const mod10 = n % 10;
    if (mod100 >= 11 && mod100 <= 14) return 'many';
    if (mod10 === 1) return 'one';
    if (mod10 >= 2 && mod10 <= 4) return 'few';
    return 'many';
  }
  if (lang === 'fr' || lang === 'hi') {
    return n === 0 || n === 1 ? 'one' : 'other';
  }
  if (lang === 'en' || lang === 'es' || lang === 'de' || lang === 'it') {
    return n === 1 ? 'one' : 'other';
  }
  return 'other';
}

export function formatTasksCountLabel(count, langCode = null, t = null) {
  const n = Math.abs(Math.trunc(Number(count) || 0));
  const lang = resolveWidgetLanguage(langCode);
  const cat = resolvePluralCategory(lang, n);
  if (lang === 'ru') {
    return `${count} ${getRussianPluralForm(n, 'задача', 'задачи', 'задач')}`;
  }
  if (lang === 'es') return `${count} ${cat === 'one' ? 'tarea' : 'tareas'}`;
  if (lang === 'de') return `${count} ${cat === 'one' ? 'Aufgabe' : 'Aufgaben'}`;
  if (lang === 'fr') return `${count} ${cat === 'one' ? 'tâche' : 'tâches'}`;
  if (lang === 'it') return `${count} attività`;
  if (lang === 'zh') return `${count} 项任务`;
  if (lang === 'ja') return `${count} 件のタスク`;
  if (lang === 'ko') return `${count}개 할 일`;
  if (lang === 'hi') return `${count} कार्य`;
  if (typeof t === 'function') {
    return cat === 'one' ? `${count} ${t('task') || 'task'}` : `${count} ${t('tasks') || 'tasks'}`;
  }
  return `${count} ${cat === 'one' ? 'task' : 'tasks'}`;
}

export function formatTasksInMonthLabel(count, langCode = null) {
  const n = Math.abs(Math.trunc(Number(count) || 0));
  const lang = resolveWidgetLanguage(langCode);
  const cat = resolvePluralCategory(lang, n);
  if (lang === 'ru') {
    return `${count} ${getRussianPluralForm(n, 'задача', 'задачи', 'задач')} в месяце`;
  }
  if (lang === 'es') return `${count} ${cat === 'one' ? 'tarea' : 'tareas'} en el mes`;
  if (lang === 'de') return `${count} ${cat === 'one' ? 'Aufgabe' : 'Aufgaben'} im Monat`;
  if (lang === 'fr') return `${count} ${cat === 'one' ? 'tâche' : 'tâches'} ce mois`;
  if (lang === 'it') return `${count} attività nel mese`;
  if (lang === 'zh') return `${count} 项本月任务`;
  if (lang === 'ja') return `${count} 件の月間タスク`;
  if (lang === 'ko') return `${count}개 월간 할 일`;
  if (lang === 'hi') return `${count} महीने में कार्य`;
  return `${count} ${cat === 'one' ? 'task' : 'tasks'} in month`;
}

export function formatItemsCountLabel(count, langCode = null) {
  const n = Math.abs(Math.trunc(Number(count) || 0));
  const lang = resolveWidgetLanguage(langCode);
  const cat = resolvePluralCategory(lang, n);
  if (lang === 'ru') {
    return `${count} ${getRussianPluralForm(n, 'пункт', 'пункта', 'пунктов')}`;
  }
  if (lang === 'es') return `${count} ${cat === 'one' ? 'elemento' : 'elementos'}`;
  if (lang === 'de') return `${count} ${cat === 'one' ? 'Eintrag' : 'Einträge'}`;
  if (lang === 'fr') return `${count} ${cat === 'one' ? 'élément' : 'éléments'}`;
  if (lang === 'it') return `${count} ${cat === 'one' ? 'elemento' : 'elementi'}`;
  if (lang === 'zh') return `${count} 项`;
  if (lang === 'ja') return `${count} 項目`;
  if (lang === 'ko') return `${count}개 항목`;
  if (lang === 'hi') return `${count} आइटम`;
  return `${count} ${cat === 'one' ? 'item' : 'items'}`;
}

export function translateWidgetMeta(key, langCode = 'en') {
  const normLang = resolveWidgetLanguage(langCode);
  if (key !== 'dayShort') {
    const i18nInst = getCachedI18n();
    if (i18nInst && typeof i18nInst.t === 'function') {
      try {
        const res = i18nInst.t(key, { lng: normLang });
        if (res && res !== key) return res;
      } catch (e) {}
    }
  }
  const table = WIDGET_META_TRANSLATIONS[normLang] || WIDGET_META_TRANSLATIONS.en;
  if (table && table[key] !== undefined) {
    return table[key];
  }
  return WIDGET_META_TRANSLATIONS.en[key] || key;
}

export function inferHabitTimeOfDay(task) {
  if (!task) return 'Anytime';
  if (task.itemCategory && ['Morning', 'Afternoon', 'Evening', 'Anytime'].includes(task.itemCategory)) {
    if (task.itemCategory !== 'Anytime') return task.itemCategory;
  }
  if (task.time && typeof task.time === 'string' && task.time.includes(':')) {
    const hour = parseInt(task.time.split(':')[0], 10);
    if (!isNaN(hour)) {
      if (hour >= 4 && hour < 12) return 'Morning';
      if (hour >= 12 && hour < 17) return 'Afternoon';
      if (hour >= 17 && hour <= 23) return 'Evening';
    }
  }
  return task.itemCategory || 'Anytime';
}

let lastSyncedWidgetJson = null;

export function parseTaskTimeForWidget(timeStr, use24Hour = false) {
  if (!timeStr || typeof timeStr !== 'string') {
    return { timeLabel: '', sortTimeMinutes: 9999 };
  }
  const clean = timeStr.trim();
  const isPm = /pm/i.test(clean);
  const isAm = /am/i.test(clean);
  const numeric = clean.replace(/(am|pm)/i, '').trim();
  const parts = numeric.split(':').map((n) => parseInt(n, 10));
  if (isNaN(parts[0])) {
    return { timeLabel: clean, sortTimeMinutes: 9999 };
  }
  let hour = parts[0];
  const minute = !isNaN(parts[1]) ? parts[1] : 0;
  if (isPm && hour < 12) hour += 12;
  if (isAm && hour === 12) hour = 0;
  hour = Math.max(0, Math.min(23, hour));
  const safeMin = Math.max(0, Math.min(59, minute));
  const sortTimeMinutes = hour * 60 + safeMin;

  const minPadded = String(safeMin).padStart(2, '0');
  if (use24Hour) {
    return {
      timeLabel: `${String(hour).padStart(2, '0')}:${minPadded}`,
      sortTimeMinutes,
    };
  }
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return {
    timeLabel: `${hour12}:${minPadded} ${period}`,
    sortTimeMinutes,
  };
}

export function extractWidgetTaskDateKey(task, fallbackToday) {
  if (!task) return fallbackToday;
  const raw = task.dateString || task.completionDate || task.dueDate || task.date;
  if (!raw) return fallbackToday;
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.trim())) {
    return raw.trim().slice(0, 10);
  }
  const parsed = dayjs(raw);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD') : fallbackToday;
}

export function buildWidgetSnapshotFromState(state = {}, options = {}) {
  const todayKey = dayjs().format('YYYY-MM-DD');
  const themeState = state?.themeReducer || {};
  const userState = state?.userReducer || {};
  const taskState = state?.taskReducer || {};

  const language = resolveWidgetLanguage(options?.language || themeState.language || themeState.appLanguage);
  const twCache = new Map();
  const tw = (key) => {
    if (twCache.has(key)) return twCache.get(key);
    const val = translateWidgetMeta(key, language);
    twCache.set(key, val);
    return val;
  };

  const themeMode = themeState.themeMode || 'dark';
  const accentHex = themeState.sourceColor || '#6C5CE7';
  const use24Hour = themeState.timeFormat === '24h';
  const weekStartDay = resolveWidgetWeekStartDay(language, themeState);
  const rawCurrency = themeState.currency || themeState.currencyCode || 'USD';
  const currencyCode = resolveCurrencyCode({ settingCode: rawCurrency });
  const currencySymbol = CURRENCIES[currencyCode]?.symbol || '$';
  const habitStreakMode = themeState.habitStreakMode || 'strict';

  const boards = Array.isArray(userState.boards) ? userState.boards : [];
  const boardMap = new Map();
  const boardColorMap = new Map();
  for (const b of boards) {
    if (!b) continue;
    const bid = String(b.id || b._id || '');
    if (bid) {
      boardMap.set(bid, b);
      boardColorMap.set(bid, getBoardColor(b, boards));
    }
  }
  const fallbackMainColor = getBoardColor('main', boards);

  const activeBoardId = String(userState.activeBoardId || 'main');
  const activeBoardObj = boardMap.get(activeBoardId);
  const rawActiveName = activeBoardObj?.name || tw('All Tasks');
  const activeBoardName = rawActiveName === 'Main' ? tw('Main') : rawActiveName;

  const rawTasks = Array.isArray(taskState.tasks) ? taskState.tasks : [];
  let bestHabitStreak = 0;
  let dueTodayCount = 0;
  let completedTodayCount = 0;
  let overdueCount = 0;

  const widgetTasks = [];
  const dayShort = tw('dayShort');

  for (const t of rawTasks) {
    if (!t) continue;
    const id = String(t.id || t._id || '');
    if (!id) continue;

    const rawBoardId = String(t.boardId || t.board_id || 'main');
    const boardObj = boardMap.get(rawBoardId);
    const rawBoardName = boardObj?.name || (rawBoardId === 'main' || rawBoardId === 'tasks' ? tw('Tasks') : rawBoardId);
    const boardName = rawBoardName === 'Main' ? tw('Main') : rawBoardName;
    const boardType = String(boardObj?.type || t.boardType || (t.isQuickListItem ? 'simple_list' : 'standard')).toLowerCase();
    const boardColor = boardColorMap.get(rawBoardId)
      || (rawBoardId === 'main' || rawBoardId === 'tasks' ? fallbackMainColor : accentHex);

    const isQuickList = boardType === 'simple_list' || boardType === 'quick_list' || Boolean(t.isQuickListItem);
    const dateKey = isQuickList ? extractWidgetTaskDateKey(t, '') : extractWidgetTaskDateKey(t, todayKey);
    const completed = Boolean(t.completed);
    const { timeLabel, sortTimeMinutes } = parseTaskTimeForWidget(t.time, use24Hour);
    const priority = String(t.priority || 'none').toLowerCase();

    const isListItem =
      isQuickList ||
      boardType === 'grocery' ||
      boardType === 'shopping' ||
      boardType === 'packing' ||
      boardType === 'media';

    if (!isQuickList && dateKey === todayKey) {
      if (completed) completedTodayCount++;
      else dueTodayCount++;
    } else if (!completed && dateKey && dateKey < todayKey && !isListItem) {
      overdueCount++;
    }

    const baseTitle = String(t.taskname || t.title || t.name || tw('Untitled Task')).trim();
    const qty = Math.max(1, Number(t.itemQuantity) || 1);
    const isPriceBoard = boardType === 'grocery' || boardType === 'shopping' || boardType === 'expenses';
    const hasExplicitPositivePrice =
      t.itemPrice !== undefined && t.itemPrice !== null && t.itemPrice !== '' && Number(t.itemPrice) > 0;
    const unitPrice = hasExplicitPositivePrice
      ? Number(t.itemPrice)
      : isPriceBoard
      ? extractTaskAmountFromTitle(baseTitle, { allowBareTrailing: true, boardType }) || 0
      : 0;
    const priceTotal =
      boardType === 'grocery' || boardType === 'shopping' ? unitPrice * qty : unitPrice;

    const subtasks = Array.isArray(t.subtasks) ? t.subtasks : [];
    const doneSubtasks = subtasks.filter((s) => s && s.completed).length;
    const subtaskSummary = subtasks.length > 0 ? `${doneSubtasks}/${subtasks.length}` : '';

    let streakDays = 0;
    if (boardType === 'habits' || (Array.isArray(t.habitCompletedDates) && t.habitCompletedDates.length > 0)) {
      const stats = computeHabitStats(t, todayKey, habitStreakMode);
      streakDays = Number(stats?.currentStreak) || 0;
      if (streakDays > bestHabitStreak) bestHabitStreak = streakDays;
      if (Number(stats?.bestStreak) > bestHabitStreak) bestHabitStreak = Number(stats.bestStreak);
    }

    const isRecurring = Boolean(
      (t.recurring && t.recurring !== 'none' && t.recurring !== 'None') ||
      (t.repeat && t.repeat !== 'none' && t.repeat !== 'None')
    );
    const isAlarm = Boolean(t.isAlarm);

    let displayTitle = baseTitle;
    let badgeText = '';
    let metaText = '';

    if (boardType === 'grocery' || boardType === 'shopping') {
      if (qty > 1 && !/×\d+|\bx\d+\b/i.test(displayTitle)) {
        displayTitle = `${displayTitle} ×${qty}`;
      }
      if (priceTotal > 0) {
        badgeText = `${currencySymbol}${priceTotal.toFixed(2)}`;
      } else if (qty > 1) {
        badgeText = `×${qty}`;
      }
      const metaParts = [];
      if (qty > 1 && unitPrice > 0) {
        metaParts.push(`${currencySymbol}${unitPrice.toFixed(2)} ${tw('ea')}`);
      }
      if (t.itemCategory) metaParts.push(String(t.itemCategory));
      metaParts.push(boardName);
      metaText = metaParts.join(' • ');
    } else if (boardType === 'expenses') {
      if (priceTotal > 0) {
        badgeText = `${currencySymbol}${priceTotal.toFixed(2)}`;
      }
      const metaParts = [];
      if (dateKey < todayKey && !completed) metaParts.push(tw('Overdue'));
      else if (dateKey === todayKey) metaParts.push(tw('Due Today'));
      else metaParts.push(dayjs(dateKey).isValid() ? dayjs(dateKey).format('ddd, MMM D') : dateKey);
      if (isRecurring) metaParts.push(`↻ ${tw('Recurring')}`);
      metaParts.push(boardName);
      metaText = metaParts.join(' • ');
    } else if (boardType === 'habits') {
      if (streakDays > 0) {
        badgeText = `🔥 ${streakDays}${dayShort}`;
      }
      const tod = tw(inferHabitTimeOfDay(t));
      const metaParts = [tod];
      if (timeLabel) metaParts.push(timeLabel);
      metaParts.push(boardName);
      metaText = metaParts.join(' • ');
    } else if (boardType === 'packing') {
      badgeText = t.itemCategory ? String(t.itemCategory) : (qty > 1 ? `×${qty}` : '');
      metaText = [qty > 1 ? `${tw('Qty')} ${qty}` : null, boardName].filter(Boolean).join(' • ');
    } else if (boardType === 'media') {
      const rating = Number(t.itemRating) || 0;
      badgeText = rating > 0 ? `★ ${rating}/5` : (t.itemCategory || '');
      metaText = [t.itemCategory || tw('Media'), t.itemProgress || null, boardName].filter(Boolean).join(' • ');
    } else if (isQuickList) {
      badgeText = '';
      metaText = boardName;
    } else {
      // Standard / Calendar task
      if (timeLabel) {
        badgeText = timeLabel;
      } else if (priority === 'high' || priority === 'urgent') {
        badgeText = tw('HIGH');
      } else if (subtaskSummary) {
        badgeText = subtaskSummary;
      }
      const metaParts = [];
      if (dateKey && dateKey < todayKey && !completed) metaParts.push(tw('Overdue'));
      if (timeLabel) metaParts.push(timeLabel);
      if (isAlarm) metaParts.push(`⏰ ${tw('Alarm')}`);
      if (isRecurring) metaParts.push('↻');
      if (subtaskSummary) metaParts.push(`${subtaskSummary} ${tw('subtasks')}`);
      metaParts.push(boardName);
      metaText = metaParts.join(' • ');
    }

    widgetTasks.push({
      id,
      title: displayTitle,
      dateKey,
      timeLabel,
      sortTimeMinutes,
      completed,
      priority,
      boardId: rawBoardId,
      boardName,
      boardType,
      isQuickListItem: isQuickList,
      isAlarm,
      isRecurring,
      subtaskSummary,
      badgeText,
      metaText,
      priceTotal,
      streakDays,
      accentHex: boardColor || accentHex,
    });
  }

  const MAX_WIDGET_SNAPSHOT_TASKS = 200;
  let finalTasks = widgetTasks;
  if (widgetTasks.length > MAX_WIDGET_SNAPSHOT_TASKS) {
    finalTasks = widgetTasks
      .slice()
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const aIsToday = a.dateKey === todayKey ? 0 : a.dateKey < todayKey && a.dateKey !== '' ? 1 : 2;
        const bIsToday = b.dateKey === todayKey ? 0 : b.dateKey < todayKey && b.dateKey !== '' ? 1 : 2;
        if (aIsToday !== bIsToday) return aIsToday - bIsToday;
        if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
        return a.sortTimeMinutes - b.sortTimeMinutes;
      })
      .slice(0, MAX_WIDGET_SNAPSHOT_TASKS);
  }

  const widgetBoards = boards
    .filter((b) => b && (b.id || b._id))
    .map((b) => {
      const bId = String(b.id || b._id);
      const rawName = String(b.name || (bId === 'main' ? 'Main' : bId)).trim();
      const localizedName = rawName === 'Main' ? tw('Main') : rawName;
      return {
        id: bId,
        name: localizedName,
        type: String(b.type || 'standard').toLowerCase(),
        accentHex: boardColorMap.get(bId) || accentHex,
      };
    });

  return {
    todayKey,
    language,
    themeMode,
    accentHex,
    weekStartDay,
    currencySymbol,
    activeBoardName,
    bestHabitStreak,
    dueTodayCount,
    completedTodayCount,
    overdueCount,
    boards: widgetBoards,
    tasks: finalTasks,
  };
}

export function syncWidgetsWithStore(state, force = false, options = {}) {
  if (Platform.OS !== 'android') return false;
  try {
    const snapshot = buildWidgetSnapshotFromState(state, options);
    if (typeof setSavedAppLanguage === 'function' && snapshot.language) {
      try {
        setSavedAppLanguage(snapshot.language);
      } catch (e) {}
    }
    const json = JSON.stringify(snapshot);
    if (!force && json === lastSyncedWidgetJson) {
      return false;
    }
    lastSyncedWidgetJson = json;
    return syncWidgetData(json);
  } catch (e) {
    return false;
  }
}

export function buildTaskFromWidgetCreateAction(
  item,
  { boards = [], todayKey = dayjs().format('YYYY-MM-DD'), nowIso = new Date().toISOString() } = {}
) {
  const newId = String(item?.taskId || `wtask_${Date.now()}`);
  const cleanTitle = String(item?.title || '').trim();
  const targetBoardId = String(item?.boardId || 'main');
  const boardObj = Array.isArray(boards)
    ? boards.find((b) => b && (String(b.id) === targetBoardId || String(b._id) === targetBoardId))
    : null;
  const boardType = String(
    boardObj?.type || item?.boardType || (item?.isQuickListItem ? 'simple_list' : 'standard')
  ).toLowerCase();

  const isQuickList =
    boardType === 'simple_list' || boardType === 'quick_list' || Boolean(item?.isQuickListItem);
  const isGrocery = boardType === 'grocery' || boardType === 'shopping';
  const isPriceBoard = isPriceBoardType(boardType);

  let itemPrice = Number(item?.itemPrice) > 0 ? Number(item.itemPrice) : undefined;
  let itemCurrency = item?.itemCurrency || undefined;

  let finalCleanTitle = cleanTitle;
  if (!isQuickList && (itemPrice === undefined || !itemCurrency)) {
    const parsedFromTitle = extractTaskAmountAndCurrency(finalCleanTitle, {
      allowBareTrailing: isPriceBoard,
      boardType,
    });
    if (itemPrice === undefined && parsedFromTitle.amount > 0) {
      itemPrice = parsedFromTitle.amount;
    }
    if (!itemCurrency && parsedFromTitle.currency) {
      itemCurrency = parsedFromTitle.currency;
    }
  }

  // On Grocery / Shopping boards, strip extracted trailing price token from display title ("Soap 12" -> "Soap")
  if (isGrocery && itemPrice > 0) {
    let stripped = finalCleanTitle
      .replace(/(?:^|\s)[$€£¥₽₹₩]\s*\d+(?:[.,]\d{1,2})?\s*$/i, '')
      .replace(/(?:^|\s)\d+(?:[.,]\d{1,2})?\s*[$€£¥₽₹₩]\s*$/i, '')
      .trim();
    const bareMatch = stripped.match(/^(.*\S)\s+(\d+(?:[.,]\d{1,2})?)\s*$/);
    if (bareMatch && parseFloat(bareMatch[2].replace(',', '.')) === itemPrice) {
      stripped = bareMatch[1].trim();
    }
    if (/[A-Za-zА-Яа-яЁёÀ-ÖØ-öø-ÿ\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF\u0900-\u097F]/.test(stripped)) {
      finalCleanTitle = stripped;
    }
  }

  let itemQuantity = undefined;
  if (isGrocery) {
    const parsedQty = extractGroceryQuantity(cleanTitle);
    const rawQty = Number(item?.itemQuantity);
    itemQuantity =
      parsedQty !== null
        ? parsedQty
        : Number.isFinite(rawQty) && rawQty >= 1
        ? rawQty
        : 1;
  }

  let itemCategory = undefined;
  if (boardType === 'packing') itemCategory = 'Carry-On';
  else if (boardType === 'habits') itemCategory = 'Anytime';
  else if (boardType === 'media') itemCategory = 'Books';

  const rawDate =
    item?.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(String(item.dateKey).trim())
      ? String(item.dateKey).trim()
      : todayKey;

  return {
    id: newId,
    taskname: finalCleanTitle,
    creationDate: nowIso,
    createdAt: nowIso,
    lastUpdatedDate: null,
    completionDate: isQuickList ? null : dayjs(`${rawDate}T12:00:00`).toISOString(),
    dateString: isQuickList ? null : rawDate,
    time: isQuickList ? null : item?.time || null,
    priority: isQuickList ? 'none' : item?.priority || 'none',
    boardId: targetBoardId,
    completed: false,
    isLocalDraft: true,
    isQuickListItem: isQuickList,
    reminder: isQuickList ? 'None' : undefined,
    isAlarm: false,
    ...(itemPrice !== undefined ? { itemPrice } : {}),
    ...(itemCurrency !== undefined ? { itemCurrency } : {}),
    ...(itemQuantity !== undefined ? { itemQuantity } : {}),
    ...(itemCategory !== undefined ? { itemCategory } : {}),
    ...(boardType === 'habits'
      ? {
          habitStreak: 0,
          habitBestStreak: 0,
          habitCompletedDates: [],
          habitSchedule: normalizeHabitSchedule({ preset: 'daily' }),
          habitCreatedAt: todayKey,
          habitLastRolloverDate: todayKey,
        }
      : {}),
    description: { text: '', img: '', attachments: [], url: '' },
    subtasks: [],
  };
}

let isConsumingWidgetActions = false;
const processedWidgetActionIds = new Set();

export function resetWidgetSyncDedupState() {
  isConsumingWidgetActions = false;
  processedWidgetActionIds.clear();
}

export async function consumePendingWidgetActionsAsync(
  store,
  dispatch,
  updateTaskAction,
  cancelNotificationFn,
  addTaskAction = null,
  deleteTaskAction = null
) {
  if (Platform.OS !== 'android') return 0;
  if (isConsumingWidgetActions) return 0;
  isConsumingWidgetActions = true;
  let processed = 0;
  try {
    const pending = getPendingWidgetActions();
    if (!Array.isArray(pending) || pending.length === 0) return 0;

    const state = store.getState();
    const tasks = state?.taskReducer?.tasks || [];
    const boards = state?.userReducer?.boards || [];
    const batchCreatedIds = new Set();

    for (const item of pending) {
      if (!item) continue;
      const actionKey = String(
        item.actionId ||
          `${item.type || ''}|${item.taskId || ''}|${item.timestamp || item.createdAt || ''}|${item.title || ''}`
      );
      if (processedWidgetActionIds.has(actionKey)) {
        continue;
      }

      if (item.type === 'TOGGLE_TASK' && item.taskId) {
        const targetId = String(item.taskId);
        const completed = Boolean(item.completed);
        const existingTask = tasks.find(
          (t) => t && (String(t.id) === targetId || String(t._id) === targetId)
        );
        // Conflict resolution: ignore stale widget toggle if app modified task more recently
        const actionTs = Number(item.timestamp) || Date.parse(item.updatedAt || '') || 0;
        const appUpdatedTs = existingTask?.lastUpdatedDate ? Date.parse(existingTask.lastUpdatedDate) : 0;
        if (actionTs > 0 && appUpdatedTs > actionTs) {
          processedWidgetActionIds.add(actionKey);
          continue;
        }

        dispatch(updateTaskAction({ taskId: targetId, completed }));
        if (completed && typeof cancelNotificationFn === 'function') {
          try {
            await cancelNotificationFn(existingTask?.notificationId, targetId);
          } catch (e) {}
        }
        processedWidgetActionIds.add(actionKey);
        processed++;
      } else if (item.type === 'DELETE_TASK' && item.taskId) {
        const targetId = String(item.taskId);
        const existingTask = tasks.find(
          (t) => t && (String(t.id) === targetId || String(t._id) === targetId)
        );
        if (typeof cancelNotificationFn === 'function') {
          try {
            await cancelNotificationFn(existingTask?.notificationId, targetId);
          } catch (e) {}
        }
        const resolveDeleteTask =
          typeof deleteTaskAction === 'function'
            ? deleteTaskAction
            : require('../features/taskSlice').deleteTask;
        dispatch(resolveDeleteTask({ taskId: targetId }));
        processedWidgetActionIds.add(actionKey);
        processed++;
      } else if (item.type === 'CREATE_TASK' && item.title) {
        const newId = String(item.taskId || `wtask_${Date.now()}`);
        const alreadyExists =
          batchCreatedIds.has(newId) ||
          tasks.some((t) => t && (String(t.id) === newId || String(t._id) === newId));
        if (!alreadyExists) {
          const resolveAddTask =
            typeof addTaskAction === 'function'
              ? addTaskAction
              : require('../features/taskSlice').addTask;
          const newTask = buildTaskFromWidgetCreateAction(item, { boards });
          dispatch(resolveAddTask({ task: newTask }));
          batchCreatedIds.add(newId);
          processed++;
        }
        processedWidgetActionIds.add(actionKey);
      }
    }

    if (processedWidgetActionIds.size > 200) {
      processedWidgetActionIds.clear();
    }

    if (processed > 0) {
      try {
        const { flushPendingTaskSaves } = require('../features/taskSlice');
        if (typeof flushPendingTaskSaves === 'function') {
          await flushPendingTaskSaves(store.getState);
        }
      } catch (e) {}
      syncWidgetsWithStore(store.getState(), true);
      clearPendingWidgetActions();
    } else if (pending.length > 0) {
      // All pending items were already present in Redux; flush and acknowledge
      syncWidgetsWithStore(store.getState(), true);
      clearPendingWidgetActions();
    }
  } catch (e) {
  } finally {
    isConsumingWidgetActions = false;
  }
  return processed;
}

export function consumePendingWidgetLaunchAction() {
  if (Platform.OS !== 'android') return null;
  try {
    return getPendingWidgetLaunchAction();
  } catch (e) {
    return null;
  }
}

export { getActiveWidgetCounts, requestPinWidget, addWidgetActionListener };
