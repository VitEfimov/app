import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Modal, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { addTask } from '../features/taskSlice';
import { resolveEffectiveDefaultReminder } from '../features/themeSlice';
import { useTheme } from '../styles/ThemeContext';
import { useTaskRepeat } from '../custom-hooks/useTaskRepeat';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import Svg, { Path } from 'react-native-svg';
import { Calendar } from 'react-native-calendars';
import getFilters, { getFirstDayOfWeek } from '../utils/filters';
import { getBoardColor } from '../utils/boardColors';
import YearPickerModal, { parseCalendarHeaderDate } from './YearPickerModal';
import { extractTaskAmountFromTitle, extractGroceryQuantity, isPriceBoardType, parseLocalizedNumber, resolveCurrencyCode, getCurrencyMeta, extractTaskAmountAndCurrency, CURRENCIES, SYMBOL_TO_CURRENCY_CODE } from '../utils/currencyHelper';
import { normalizeHabitSchedule } from '../utils/habitHelper';
import { createStandaloneDictationSession, mergeTranscriptIntoNotes } from '../utils/voiceRecorderHelper';
import { SecurityLockHelper } from '../utils/securityLockHelper';
import { HapticHelper } from '../utils/hapticHelper';

const INLINE_SPEECH_LOCALE_MAP = {
  en: 'en-US', ru: 'ru-RU', es: 'es-ES', de: 'de-DE', fr: 'fr-FR',
  it: 'it-IT', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', hi: 'hi-IN',
};
const getInlineSpeechLocaleTag = (code) => {
  const base = String(code || 'en').split('-')[0].toLowerCase();
  return INLINE_SPEECH_LOCALE_MAP[base] || 'en-US';
};

const IconMic = ({ color = '#FFFFFF', size = 18 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
    <Path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <Path d="M12 19v3" />
  </Svg>
);

const IconStopMic = ({ color = '#FFFFFF', size = 16 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Path d="M6 6h12v12H6z" />
  </Svg>
);

const IconPlus = ({ color }) => (
  <Svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M12 5v14M5 12h14" />
  </Svg>
);

const IconCalendar = ({ color }) => (
  <Svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M19 4H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2z" />
    <Path d="M16 2v4M8 2v4M3 10h18" />
  </Svg>
);

const IconDetails = ({ color }) => (
  <Svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
    <Path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
  </Svg>
);

const IconLuggageMini = ({ color = '#2563EB', size = 13 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M6 9a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9z" />
    <Path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3" />
  </Svg>
);

const IconMediaMini = ({ color = '#7C3AED', size = 13 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <Path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
  </Svg>
);

const InlineAddTask = React.memo(function InlineAddTask({ sectionId, isActive, onToggle, onToggleSection, onAddDetails, onAddTask, defaultBoardId, hideUnderline = false }) {
  const { generateRepeatingTasks } = useTaskRepeat();
  const [internalIsEditing, setInternalIsEditing] = useState(false);
  const isEditing = isActive !== undefined ? isActive : internalIsEditing;
  const setIsEditing = (val) => {
    if (onToggleSection) onToggleSection(sectionId, val);
    else if (onToggle) onToggle(val);
    setInternalIsEditing(val);
  };
  const [taskName, setTaskName] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [isYearPickerVisible, setYearPickerVisible] = useState(false);
  const [inputHeight, setInputHeight] = useState(46);
  const inputRef = useRef(null);
  
  const { colors, isDark } = useTheme();
  const dispatch = useDispatch();
  const activeBoardId = useSelector(state => state.userReducer.activeBoardId || 'main');
  const boards = useSelector(state => state.userReducer.boards || []);
  const [selectedBoardId, setSelectedBoardId] = useState(defaultBoardId || activeBoardId || 'main');
  const [showBoardPicker, setShowBoardPicker] = useState(false);
  const [explicitPriceText, setExplicitPriceText] = useState('');
  const [explicitCurrency, setExplicitCurrency] = useState(null);
  const [showCurrencyModal, setShowCurrencyModal] = useState(false);
  const [showPriceInput, setShowPriceInput] = useState(false);
  const [habitPreset, setHabitPreset] = useState('daily');
  const [selectedPackingCategory, setSelectedPackingCategory] = useState('Carry-On');
  const [selectedMediaCategory, setSelectedMediaCategory] = useState('Books');
  const currencySetting = useSelector(state => state.themeReducer?.currencyCode || 'auto');
  const boardCurrencies = useSelector(state => state.themeReducer?.boardCurrencies || {});
  const boardExpensesSettings = useSelector(state => state.themeReducer?.boardExpensesSettings || {});
  const themeState = useSelector(state => state.themeReducer || {});
  const defaultReminderEnabled = useSelector(state => state.themeReducer?.defaultReminderEnabled || false);
  const defaultReminderTime = useSelector(state => state.themeReducer?.defaultReminderTime || '30 min before');
  const { t, i18n } = useTranslation();

  // Built-in speech-to-text dictation inside the Add Task modal
  const [isDictating, setIsDictating] = useState(false);
  const [dictationLangMode, setDictationLangMode] = useState('primary');
  const dictationSessionRef = useRef(null);
  const preDictateNameRef = useRef('');
  const primaryDictationLangCode = String(i18n?.language || 'en').split('-')[0].toLowerCase();
  const secondaryDictationLangCode = String(themeState?.secondaryDictationLanguage || '').split('-')[0].toLowerCase();
  const hasSecondaryDictationLang = Boolean(
    secondaryDictationLangCode && secondaryDictationLangCode !== primaryDictationLangCode
  );
  const effectiveDictationLangCode =
    hasSecondaryDictationLang && dictationLangMode === 'secondary'
      ? secondaryDictationLangCode
      : primaryDictationLangCode;

  const stopInlineDictation = async () => {
    const session = dictationSessionRef.current;
    dictationSessionRef.current = null;
    setIsDictating(false);
    if (session) {
      try {
        const finalTxt = await session.stop();
        if (finalTxt) {
          setTaskName(mergeTranscriptIntoNotes(preDictateNameRef.current, finalTxt));
        }
      } catch (e) {}
    }
  };

  const startInlineDictation = async (langOverride) => {
    preDictateNameRef.current = taskName || '';
    const targetCode = langOverride || effectiveDictationLangCode;
    const altCode = hasSecondaryDictationLang
      ? (targetCode === primaryDictationLangCode ? secondaryDictationLangCode : primaryDictationLangCode)
      : '';

    const session = createStandaloneDictationSession({
      language: getInlineSpeechLocaleTag(targetCode),
      secondaryLanguage: altCode ? getInlineSpeechLocaleTag(altCode) : '',
      onTranscript: ({ text }) => {
        const spoken = (text || '').trim();
        if (spoken) {
          setTaskName(mergeTranscriptIntoNotes(preDictateNameRef.current, spoken));
        }
      },
    });
    SecurityLockHelper.markPickingAttachment(true);
    const started = await session.start();
    SecurityLockHelper.markPickingAttachment(false);
    if (started) {
      dictationSessionRef.current = session;
      setIsDictating(true);
      HapticHelper.trigger('light');
    }
    return started;
  };

  const handleToggleInlineDictation = async () => {
    if (isDictating || dictationSessionRef.current) {
      await stopInlineDictation();
      HapticHelper.trigger('light');
      return;
    }
    await startInlineDictation();
  };

  const handleToggleInlineDictationLang = async () => {
    if (!hasSecondaryDictationLang) return;
    const nextMode = dictationLangMode === 'primary' ? 'secondary' : 'primary';
    const nextCode = nextMode === 'secondary' ? secondaryDictationLangCode : primaryDictationLangCode;
    setDictationLangMode(nextMode);
    if (isDictating && dictationSessionRef.current) {
      await stopInlineDictation();
      await startInlineDictation(nextCode);
    }
  };

  useEffect(() => {
    if (!isEditing && (isDictating || dictationSessionRef.current)) {
      stopInlineDictation();
    }
  }, [isEditing]);

  useEffect(() => {
    return () => {
      if (dictationSessionRef.current) {
        try { dictationSessionRef.current.stop(); } catch (e) {}
        dictationSessionRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (defaultBoardId) setSelectedBoardId(defaultBoardId);
    else setSelectedBoardId(activeBoardId);
  }, [defaultBoardId, activeBoardId]);

  const cardBg = colors.cardBg || (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)');
  const cardBorder = colors.cardBorder || colors.borderColor;
  const chipBg = colors.surfaceContainerHigh || (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)');

  const getCompletionDate = (id) => {
    const FILTERS = getFilters();
    switch (id) {
      case 'today': return dayjs().format('YYYY-MM-DD');
      case 'tomorrow': return dayjs(FILTERS.tomorrow).format('YYYY-MM-DD');
      case 'on-this-week': return dayjs(FILTERS['on-this-week']).format('YYYY-MM-DD');
      case 'on-next-week': return dayjs(FILTERS['on-next-week']).format('YYYY-MM-DD');
      case 'later': return dayjs(FILTERS['on-next-week']).add(1, 'week').format('YYYY-MM-DD');
      case 'missed': return dayjs().subtract(1, 'day').format('YYYY-MM-DD');
      default: 
        if (dayjs(id).isValid()) return dayjs(id).format('YYYY-MM-DD');
        return dayjs().format('YYYY-MM-DD');
    }
  };

  const [selectedDate, setSelectedDate] = useState(() => getCompletionDate(sectionId));
  const hasManuallyPickedDateRef = useRef(false);

  useEffect(() => {
    hasManuallyPickedDateRef.current = false;
    setSelectedDate(getCompletionDate(sectionId));
  }, [sectionId]);

  // Refresh default date whenever the inline add form opens so overnight sessions
  // (e.g. mounted on Dec 8, used on Dec 9) never create tasks with yesterday's date.
  useEffect(() => {
    if (isEditing) {
      hasManuallyPickedDateRef.current = false;
      setSelectedDate(getCompletionDate(sectionId));
    }
  }, [isEditing, sectionId]);

  const getCalendarMarkedDates = () => {
    const todayStr = dayjs().format('YYYY-MM-DD');
    const marks = {};

    if (selectedDate) {
      const isToday = selectedDate === todayStr;
      marks[selectedDate] = {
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

  const handleAdd = () => {
    if (!taskName.trim()) return;

    const targetBoardId = selectedBoardId || activeBoardId || 'main';
    const activeBoard = boards.find(b => b.id === targetBoardId);
    const boardType = activeBoard?.type || 'standard';
    const isEventsBoard = boardType === 'birthdays' || boardType === 'events' || (activeBoard?.name && activeBoard.name.toLowerCase() === 'events');
    const isExpensesBoard = boardType === 'expenses';
    const isPriceBoard = isPriceBoardType(boardType);

    const expenseSettings = isExpensesBoard ? (boardExpensesSettings[targetBoardId] || {}) : {};
    let customRepeat = activeBoard?.repeatConfig;
    if (isExpensesBoard && expenseSettings.repeatPreset !== undefined) {
      customRepeat = expenseSettings.repeatPreset === 'None' ? null : { preset: expenseSettings.repeatPreset };
    }
    const boardRepeatConfig = customRepeat || (isEventsBoard ? { preset: 'every_year' } : (isExpensesBoard ? { preset: 'every_month' } : null));
    const hasDefaultRepeat = Boolean(boardRepeatConfig && boardRepeatConfig.preset && boardRepeatConfig.preset !== 'None');

    const effectiveDate = hasManuallyPickedDateRef.current ? selectedDate : getCompletionDate(sectionId);
    const startDateStr = dayjs(effectiveDate).format('YYYY-MM-DD');
    let endDateStr = startDateStr;
    if (hasDefaultRepeat) {
      let dur = activeBoard?.repeatDuration;
      if (isExpensesBoard && expenseSettings.repeatDurationCount) {
        dur = { count: expenseSettings.repeatDurationCount, unit: expenseSettings.repeatDurationUnit || 'month' };
      }
      dur = dur || (isExpensesBoard ? { count: 12, unit: 'month' } : { count: 10, unit: 'year' });
      const count = parseInt(dur.count, 10) || (boardRepeatConfig.preset === 'every_year' ? 10 : 12);
      const unit = dur.unit || (boardRepeatConfig.preset === 'every_year' ? 'year' : 'month');
      endDateStr = dayjs(effectiveDate).add(count, unit).format('YYYY-MM-DD');
    }

    // InlineAddTask creates tasks without a specific time (--:--), so only day-based default reminders
    // (like "1 day before" or "Day of") should auto-apply; time-relative defaults wait until a time is chosen.
    const defaultReminderVal = resolveEffectiveDefaultReminder(themeState, targetBoardId, { hasTime: false });

    const seriesId = hasDefaultRepeat ? ('series_' + Date.now().toString() + Math.random().toString(36).substr(2, 9)) : undefined;

    let finalTaskName = taskName.trim();
    let itemPrice = undefined;
    let itemCurrency = undefined;
    let itemQuantity = (boardType === 'grocery' || boardType === 'shopping') ? 1 : undefined;
    let itemCategory = undefined;

    if (explicitPriceText.trim()) {
      const parsedExplicit = extractTaskAmountAndCurrency(explicitPriceText.trim(), { boardType });
      if (parsedExplicit.amount > 0) {
        itemPrice = parsedExplicit.amount;
        if (parsedExplicit.currency) {
          itemCurrency = parsedExplicit.currency;
        }
      } else {
        const parsedNum = parseLocalizedNumber(explicitPriceText.trim());
        if (!isNaN(parsedNum)) {
          itemPrice = parsedNum;
        }
      }
    }

    if (explicitCurrency) {
      itemCurrency = explicitCurrency;
    }

    if (itemPrice === undefined && isPriceBoard) {
      const parsedFromTitle = extractTaskAmountAndCurrency(finalTaskName, {
        allowBareTrailing: isPriceBoard,
        boardType,
      });
      if (parsedFromTitle.amount > 0) {
        itemPrice = parsedFromTitle.amount;
        if (parsedFromTitle.currency && !itemCurrency) {
          itemCurrency = parsedFromTitle.currency;
        }
        // On Grocery / Shopping boards, strip the extracted trailing price from the display title
        // (e.g. "Soap 12" -> "Soap" with $12.00 badge) so the price isn't duplicated in the row.
        if (boardType === 'grocery' || boardType === 'shopping') {
          let stripped = finalTaskName
            .replace(/(?:^|\s)[$€£¥₽₹₩]\s*\d+(?:[.,]\d{1,2})?\s*$/i, '')
            .replace(/(?:^|\s)\d+(?:[.,]\d{1,2})?\s*[$€£¥₽₹₩]\s*$/i, '')
            .trim();
          const bareMatch = stripped.match(/^(.*\S)\s+(\d+(?:[.,]\d{1,2})?)\s*$/);
          if (bareMatch && parseFloat(bareMatch[2].replace(',', '.')) === itemPrice) {
            stripped = bareMatch[1].trim();
          }
          if (/[A-Za-zА-Яа-яЁёÀ-ÖØ-öø-ÿ\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF\u0900-\u097F]/.test(stripped)) {
            finalTaskName = stripped;
          }
        }
      }
    }

    if (boardType === 'grocery' || boardType === 'shopping') {
      const parsedQty = extractGroceryQuantity(finalTaskName);
      if (parsedQty !== null) {
        itemQuantity = parsedQty;
      }
    }

    if (boardType === 'packing') {
      itemCategory = selectedPackingCategory || 'Carry-On';
    } else if (boardType === 'habits') {
      itemCategory = 'Anytime';
    } else if (boardType === 'media') {
      itemCategory = selectedMediaCategory || 'Books';
    }

    const todayStr = dayjs().format('YYYY-MM-DD');
    const normalizedHabitSchedule = boardType === 'habits' ? normalizeHabitSchedule({ preset: habitPreset }) : undefined;

    const newTask = {
      id: new Date().getTime().toString(),
      boardId: targetBoardId,
      taskname: finalTaskName,
      creationDate: new Date().toISOString(),
      lastUpdatedDate: null,
      completionDate: dayjs(`${startDateStr}T12:00:00`).toISOString(),
      dateString: startDateStr,
      priority: 'none',
      completed: false,
      reminder: defaultReminderVal,
      description: { text: '', img: '', url: '' },
      ...(itemPrice !== undefined ? { itemPrice } : {}),
      ...(itemCurrency !== undefined ? { itemCurrency } : {}),
      ...(itemQuantity !== undefined ? { itemQuantity } : {}),
      ...(itemCategory !== undefined ? { itemCategory } : {}),
      ...(boardType === 'habits' ? {
        habitStreak: 0,
        habitBestStreak: 0,
        habitCompletedDates: [],
        habitSchedule: normalizedHabitSchedule,
        habitCreatedAt: todayStr,
        habitLastRolloverDate: todayStr,
      } : {}),
      ...(hasDefaultRepeat ? {
        repeat: boardRepeatConfig.preset === 'every_year' ? 'yearly' : boardRepeatConfig.preset,
        repeatFrequency: boardRepeatConfig.preset,
        repeatConfig: boardRepeatConfig,
        repeatStartDate: startDateStr,
        repeatEndDate: endDateStr,
        recurringSeriesId: seriesId,
        isRecurring: true
      } : {})
    };

    dispatch(addTask({ task: newTask }));
    if (onAddTask) onAddTask(newTask);

    if (hasDefaultRepeat) {
      generateRepeatingTasks(
        newTask,
        {
          name: taskName,
          priority: 'none',
          time: null,
          reminder: defaultReminderVal,
          isAlarm: false,
          description: { text: '', img: '', url: '' },
          subtasks: [],
          itemPrice: newTask.itemPrice,
          itemCurrency: newTask.itemCurrency,
          itemQuantity: newTask.itemQuantity,
          itemCategory: newTask.itemCategory
        },
        {
          ...boardRepeatConfig,
          startDate: startDateStr,
          endDate: endDateStr
        }
      );
    }

    setTaskName('');
    if (dictationSessionRef.current) {
      try { dictationSessionRef.current.stop(); } catch (e) {}
      dictationSessionRef.current = null;
      setIsDictating(false);
    }
    setExplicitPriceText('');
    setExplicitCurrency(null);
    setShowPriceInput(false);
    setHabitPreset('daily');
    setSelectedPackingCategory('Carry-On');
    setSelectedMediaCategory('Books');
    hasManuallyPickedDateRef.current = false;
    setSelectedDate(getCompletionDate(sectionId));
    setIsEditing(false);
    Keyboard.dismiss();
    return newTask;
  };

  const handleAddWithDetails = () => {
    const newTask = handleAdd();
    if (newTask && onAddDetails) {
      onAddDetails(newTask);
    }
  };

  if (!isEditing) {
    return (
      <TouchableOpacity 
        testID={`inline_add_btn_${sectionId}`}
        accessible={true} accessibilityRole="button" accessibilityLabel={`Create new task for ${sectionId}`}
        style={[styles.addBtn, { borderBottomColor: colors.borderColor }, hideUnderline && { borderBottomWidth: 0 }]} 
        onPress={() => setIsEditing(true)}
      >
        <View style={styles.iconWrapper}>
          <IconPlus color={colors.textSecondary} />
        </View>
        <View style={styles.textWrapper}>
          <Text style={[styles.addText, { color: colors.textSecondary }]}>{t('Add task')}</Text>
        </View>
      </TouchableOpacity>
    );
  }

  const effectiveInlineBoardId = selectedBoardId || activeBoardId || 'main';
  const effectiveInlineBoard = boards.find(b => b.id === effectiveInlineBoardId);
  const inlineBoardType = effectiveInlineBoard?.type || 'standard';
  const inlineShowPriceChip = isPriceBoardType(inlineBoardType);
  const inlineCurrencyCode = resolveCurrencyCode({
    boardCurrencyCode: boardCurrencies?.[effectiveInlineBoardId],
    settingCode: currencySetting,
    langCode: i18n?.language,
  });
  const activePriceCurrencyCode = explicitCurrency || inlineCurrencyCode;
  const activePriceCurrencyMeta = getCurrencyMeta(activePriceCurrencyCode);
  const inlineCurrencySymbol = activePriceCurrencyMeta.symbol;

  return (
    <React.Fragment>
    <Modal 
      visible={true} 
      transparent={true} 
      animationType="fade" 
      onRequestClose={() => setIsEditing(false)}
      onShow={() => {
        setTimeout(() => {
          inputRef.current?.focus();
        }, 300);
      }}
    >
      <KeyboardAvoidingView 
        style={styles.modalOverlayInline} 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable accessibilityRole="button" style={{ flex: 1 }} onPress={() => setIsEditing(false)} />
        <View style={[styles.editContainer, { backgroundColor: colors.bgCard, borderTopColor: colors.borderColor }]}>
          <View style={styles.handleBar} />
          
          <View style={styles.inputRow}>
            <TextInput
              ref={inputRef}
              testID="inline_task_input"
              accessible={true} accessibilityLabel="New task name"
              style={[styles.input, { flex: 1, marginBottom: 0, color: colors.textPrimary, borderColor: isDictating ? '#EF4444' : cardBorder, backgroundColor: cardBg, height: Math.max(50, inputHeight), maxHeight: 150 }]}
              placeholder={t("What would you like to do?")}
              placeholderTextColor={colors.textSecondary}
              value={taskName}
              onChangeText={setTaskName}
              onContentSizeChange={(e) => setInputHeight(e.nativeEvent.contentSize.height)}
              multiline={true}
              scrollEnabled={true}
              blurOnSubmit={true}
              onSubmitEditing={handleAdd}
            />
            <TouchableOpacity
              testID="inline_dictate_btn"
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel={isDictating ? (t('Stop') || 'Stop') : (t('Dictate task') || 'Dictate task')}
              onPress={handleToggleInlineDictation}
              style={[
                styles.inlineDictateBtn,
                {
                  backgroundColor: isDictating ? '#EF4444' : chipBg,
                  borderColor: isDictating ? '#EF4444' : cardBorder,
                },
              ]}
            >
              {isDictating ? (
                <IconStopMic color="#FFFFFF" size={16} />
              ) : (
                <IconMic color={colors.primary} size={19} />
              )}
            </TouchableOpacity>
          </View>

          {isDictating && (
            <View style={styles.dictatingBar}>
              <Text style={{ color: '#EF4444', fontSize: 12, fontWeight: '600', flex: 1 }}>
                ● {t('Listening...') || 'Listening...'} ({effectiveDictationLangCode.toUpperCase()})
              </Text>
              {hasSecondaryDictationLang && (
                <TouchableOpacity
                  testID="inline_dictate_lang_toggle"
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel="Switch dictation language"
                  onPress={handleToggleInlineDictationLang}
                  style={[styles.dictateLangChip, { backgroundColor: chipBg, borderColor: cardBorder }]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 11, fontWeight: '700' }}>
                    {primaryDictationLangCode.toUpperCase()} ⇄ {secondaryDictationLangCode.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Row 1: Attribute Selector Chips & Cancel */}
          <View style={styles.chipsRow}>
            <ScrollView 
              horizontal 
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={styles.chipsScrollView}
              contentContainerStyle={styles.chipsContainer}
            >
              <TouchableOpacity 
                accessible={true} accessibilityRole="button" accessibilityLabel={`Select date, currently ${dayjs(selectedDate).format('MM/DD/YYYY')}`}
                style={[styles.chipBtn, { backgroundColor: chipBg, borderColor: cardBorder }]} 
                onPress={() => setShowDatePicker(true)}
              >
                <IconCalendar color={colors.primary} />
                <Text style={[styles.chipText, { color: colors.textPrimary }]}>
                  {dayjs(selectedDate).isSame(dayjs(), 'day') ? t('Today') : dayjs(selectedDate).format('MMM D')}
                </Text>
              </TouchableOpacity>

              {boards.length > 1 && (
                <TouchableOpacity 
                  accessible={true} accessibilityRole="button" accessibilityLabel="Select board"
                  style={[styles.chipBtn, { backgroundColor: `${getBoardColor(selectedBoardId, boards)}1F`, borderColor: `${getBoardColor(selectedBoardId, boards)}60` }]} 
                  onPress={() => setShowBoardPicker(true)}
                >
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: getBoardColor(selectedBoardId, boards) }} />
                  <Text style={[styles.chipText, { color: colors.textPrimary }]}>
                    {boards.find(b => b.id === selectedBoardId)?.name === 'Main' ? t('Main') : (boards.find(b => b.id === selectedBoardId)?.name || t('Main'))}
                  </Text>
                  <Text style={{ fontSize: 10, color: colors.textSecondary }}>▼</Text>
                </TouchableOpacity>
              )}

              {inlineShowPriceChip && (
                showPriceInput ? (
                  <View style={[styles.chipBtn, { backgroundColor: '#10B9811A', borderColor: '#10B98160', paddingVertical: 2, paddingHorizontal: 6, gap: 4 }]}>
                    <TouchableOpacity
                      onPress={() => setShowCurrencyModal(true)}
                      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      style={{
                        backgroundColor: isDark ? 'rgba(16, 185, 129, 0.25)' : 'rgba(16, 185, 129, 0.15)',
                        paddingHorizontal: 6,
                        paddingVertical: 2,
                        borderRadius: 6,
                      }}
                      accessible={true}
                      accessibilityRole="button"
                      accessibilityLabel={`Change currency, current ${activePriceCurrencyCode}`}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '700', color: '#10B981' }}>
                        {inlineCurrencySymbol}
                      </Text>
                    </TouchableOpacity>
                    <TextInput accessibilityLabel={t('Price') || 'Price'}
                      style={{ minWidth: 52, maxWidth: 85, fontSize: 13, fontWeight: '600', color: colors.textPrimary, paddingVertical: 2, paddingHorizontal: 2 }}
                      value={explicitPriceText}
                      onChangeText={(txt) => {
                        setExplicitPriceText(txt);
                        const detected = extractTaskAmountAndCurrency(txt);
                        if (detected.currency) {
                          setExplicitCurrency(detected.currency);
                        }
                      }}
                      placeholder={t('Price') || 'Price'}
                      placeholderTextColor={colors.textSecondary}
                      keyboardType="default"
                      autoFocus={true}
                    />
                  </View>
                ) : (
                  <View style={[styles.chipBtn, { backgroundColor: chipBg, borderColor: cardBorder, paddingVertical: 4, paddingHorizontal: 6, gap: 4 }]}>
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        setShowCurrencyModal(true);
                      }}
                      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      style={{
                        backgroundColor: isDark ? 'rgba(16, 185, 129, 0.25)' : 'rgba(16, 185, 129, 0.15)',
                        paddingHorizontal: 6,
                        paddingVertical: 2,
                        borderRadius: 6,
                      }}
                      accessible={true}
                      accessibilityRole="button"
                      accessibilityLabel={`Change currency, current ${activePriceCurrencyCode}`}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '700', color: '#10B981' }}>
                        {inlineCurrencySymbol}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessible={true}
                      accessibilityRole="button"
                      accessibilityLabel={t('Price') || 'Price'}
                      onPress={() => setShowPriceInput(true)}
                      style={{ paddingVertical: 2 }}
                    >
                      <Text style={[styles.chipText, { color: colors.textPrimary }]}>
                        {explicitPriceText ? explicitPriceText : (t('Price') || 'Price')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )
              )}

              {inlineBoardType === 'habits' && (
                <TouchableOpacity
                  accessible={true} accessibilityRole="button" accessibilityLabel={t('Habit Schedule') || 'Habit Schedule'}
                  style={[styles.chipBtn, { backgroundColor: '#F59E0B1A', borderColor: '#F59E0B60' }]}
                  onPress={() => {
                    const order = ['daily', 'weekdays', 'weekends'];
                    const next = order[(order.indexOf(habitPreset) + 1) % order.length];
                    setHabitPreset(next);
                  }}
                >
                  <Text style={[styles.chipText, { color: '#D97706' }]}>
                    🔁 {habitPreset === 'weekdays' ? (t('Weekdays') || 'Weekdays') : habitPreset === 'weekends' ? (t('Weekends') || 'Weekends') : (t('Daily') || 'Daily')}
                  </Text>
                </TouchableOpacity>
              )}

              {inlineBoardType === 'packing' && (
                <TouchableOpacity
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('Luggage Type') || 'Luggage Type'}: ${t(selectedPackingCategory) || selectedPackingCategory}`}
                  style={[styles.chipBtn, { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#3B82F61A', borderColor: '#3B82F660' }]}
                  onPress={() => {
                    const packingOrder = ['Carry-On', 'Checked Bag', 'Backpack', 'Essentials'];
                    const next = packingOrder[(packingOrder.indexOf(selectedPackingCategory) + 1) % packingOrder.length];
                    setSelectedPackingCategory(next);
                  }}
                >
                  <IconLuggageMini color="#2563EB" size={13} />
                  <Text style={[styles.chipText, { color: '#2563EB', fontWeight: '600' }]}>
                    {t(selectedPackingCategory) || selectedPackingCategory}
                  </Text>
                </TouchableOpacity>
              )}

              {inlineBoardType === 'media' && (
                <TouchableOpacity
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('Category') || 'Category'}: ${t(selectedMediaCategory) || selectedMediaCategory}`}
                  style={[styles.chipBtn, { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#8B5CF61A', borderColor: '#8B5CF660' }]}
                  onPress={() => {
                    const mediaOrder = ['Books', 'Movies/TV', 'Courses'];
                    const next = mediaOrder[(mediaOrder.indexOf(selectedMediaCategory) + 1) % mediaOrder.length];
                    setSelectedMediaCategory(next);
                  }}
                >
                  <IconMediaMini color="#7C3AED" size={13} />
                  <Text style={[styles.chipText, { color: '#7C3AED', fontWeight: '600' }]}>
                    {t(selectedMediaCategory) || selectedMediaCategory}
                  </Text>
                </TouchableOpacity>
              )}
            </ScrollView>

            <TouchableOpacity 
              accessible={true} accessibilityRole="button" accessibilityLabel="Cancel"
              style={[styles.cancelChipBtn, { backgroundColor: chipBg, borderColor: cardBorder }]} 
              onPress={() => setIsEditing(false)}
            >
              <Text style={[styles.chipText, { color: colors.textSecondary }]}>
                {t('Cancel')}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.borderColor }]} />

          {/* Row 2: Bottom Primary Actions */}
          <View style={styles.footerRow}>
            <TouchableOpacity 
              accessible={true} accessibilityRole="button" accessibilityLabel="Add details"
              style={styles.addDetailsFooterBtn} 
              onPress={handleAddWithDetails}
            >
              <IconDetails color={colors.primary} />
              <Text style={[styles.addDetailsFooterText, { color: colors.primary }]}>
                {t('Add details')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity 
              testID="inline_submit_btn" 
              accessible={true} accessibilityRole="button" accessibilityLabel="Submit task"
              onPress={handleAdd}
              disabled={!taskName.trim()}
              style={[styles.submitBtn, { backgroundColor: colors.primary, opacity: taskName.trim() ? 1 : 0.4 }]}
            >
              <Text style={[styles.submitText, { color: colors.textInverse || '#ffffff' }]}>{t('Add Task')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>

      <Modal visible={showDatePicker} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.calendarContainer, { backgroundColor: colors.bgCard }]}>
            <Calendar
              key={`${selectedDate}-${i18n.language}`}
              markingType={'custom'}
              firstDay={getFirstDayOfWeek(i18n.language)}
              current={selectedDate}
              onDayPress={(day) => {
                hasManuallyPickedDateRef.current = true;
                setSelectedDate(day.dateString);
                setShowDatePicker(false);
              }}
              markedDates={getCalendarMarkedDates()}
              enableSwipeMonths={true}
              renderHeader={(date) => {
                const dateObj = parseCalendarHeaderDate(date, selectedDate);
                const monthStr = dateObj.format('MMMM YYYY');
                return (
                  <TouchableOpacity
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={`Select year`}
                    style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8, backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }}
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
                arrowColor: colors.primary,
                monthTextColor: colors.textPrimary,
                indicatorColor: colors.primary,
                textDayFontWeight: '600',
                todayButtonFontWeight: 'bold',
                textMonthFontWeight: 'bold',
                textDayHeaderFontWeight: '600',
              }}
            />
            <TouchableOpacity 
              accessible={true} accessibilityRole="button" accessibilityLabel="Close calendar"
              style={[styles.closeCalBtn, { backgroundColor: colors.surfaceContainerHigh }]} 
              onPress={() => setShowDatePicker(false)}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: 'bold' }}>{t('Close')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={showBoardPicker} transparent animationType="fade" onRequestClose={() => setShowBoardPicker(false)}>
        <TouchableOpacity accessibilityRole="button" style={styles.modalOverlay} activeOpacity={1} onPress={() => setShowBoardPicker(false)}>
          <View style={[styles.calendarContainer, { backgroundColor: colors.bgCard, padding: 16, width: '85%', alignSelf: 'center' }]}>
            <Text style={{ fontSize: 16, fontWeight: 'bold', color: colors.textPrimary, marginBottom: 16 }}>
              {t('Select Board')}
            </Text>
            {boards.map(b => (
              <TouchableOpacity accessibilityRole="button"
                key={b.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 12,
                  paddingHorizontal: 16,
                  borderRadius: 8,
                  backgroundColor: selectedBoardId === b.id ? `${getBoardColor(b, boards)}20` : 'transparent',
                  marginBottom: 6,
                }}
                onPress={() => {
                  setSelectedBoardId(b.id);
                  setShowBoardPicker(false);
                }}
              >
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: getBoardColor(b, boards), marginRight: 12 }} />
                <Text style={{ fontSize: 15, fontWeight: selectedBoardId === b.id ? 'bold' : 'normal', color: colors.textPrimary, flex: 1 }}>
                  {b.name === 'Main' ? t('Main') : b.name}
                </Text>
                {selectedBoardId === b.id && (
                  <Text style={{ color: getBoardColor(b, boards), fontWeight: 'bold' }}>✓</Text>
                )}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      <YearPickerModal
        isVisible={isYearPickerVisible}
        onClose={() => setYearPickerVisible(false)}
        currentYear={dayjs(selectedDate).year()}
        currentMonth={dayjs(selectedDate).month()}
        onSelectYear={(year) => {
          const newDate = dayjs(selectedDate).year(year).format('YYYY-MM-DD');
          hasManuallyPickedDateRef.current = true;
          setSelectedDate(newDate);
        }}
        onSelectMonthYear={(year, month) => {
          const newDate = dayjs(selectedDate).year(year).month(month).format('YYYY-MM-DD');
          hasManuallyPickedDateRef.current = true;
          setSelectedDate(newDate);
        }}
        colors={colors}
      />

      {/* Quick Currency Selector Modal */}
      <Modal
        visible={showCurrencyModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowCurrencyModal(false)}
      >
        <TouchableOpacity accessibilityRole="button"
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setShowCurrencyModal(false)}
        >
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
                  setExplicitCurrency(matched);
                  setShowCurrencyModal(false);
                }
              }}
            />

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {['USD', 'EUR', 'RUB', 'UAH', 'GBP', 'KZT', 'TRY', 'CNY', 'JPY', 'INR', 'KRW'].map((code) => {
                const isSel = (explicitCurrency || inlineCurrencyCode) === code;
                const meta = getCurrencyMeta(code);
                return (
                  <TouchableOpacity accessibilityRole="button"
                    key={code}
                    onPress={() => {
                      setExplicitCurrency(code);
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
        </TouchableOpacity>
      </Modal>
    </React.Fragment>
  );
});

export default InlineAddTask;

const styles = StyleSheet.create({
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    width: '95%',
    alignSelf: 'center',
  },
  iconWrapper: {
    width: 24,
    height: 24,
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginRight: 10,
  },
  textWrapper: {
    flex: 1,
    paddingHorizontal: 8,
  },
  addText: {
    fontSize: 15,
  },
  handleBar: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(128,128,128,0.3)',
    alignSelf: 'center',
    marginBottom: 10,
  },
  editContainer: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 36 : 28,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    minHeight: 220,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  input: {
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderRadius: 12,
    textAlignVertical: 'top',
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  chipsScrollView: {
    flex: 1,
  },
  chipsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingRight: 14,
  },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    minHeight: 36,
    gap: 6,
  },
  cancelChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    minHeight: 36,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    marginVertical: 12,
    opacity: 0.5,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
  },
  addDetailsFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    minHeight: 44,
  },
  addDetailsFooterText: {
    fontSize: 14,
    fontWeight: '600',
  },
  submitBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
  },
  submitText: {
    fontWeight: '700',
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalOverlayInline: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  calendarContainer: {
    borderRadius: 12,
    padding: 10,
    overflow: 'hidden',
  },
  closeCalBtn: {
    marginTop: 10,
    padding: 12,
    alignItems: 'center',
    borderRadius: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 10,
  },
  inlineDictateBtn: {
    width: 46,
    height: 50,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dictatingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: -4,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  dictateLangChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
});
