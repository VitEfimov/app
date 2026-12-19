import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
  ActivityIndicator,
} from 'react-native';
import Modal from 'react-native-modal';
import Svg, { Path, Rect, Line } from 'react-native-svg';
import * as FileSystem from 'expo-file-system';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../styles/ThemeContext';
import {
  createStandaloneDictationSession,
  requestMicrophonePermissionAsync,
  isOnDeviceSpeechAvailableAsync,
} from '../utils/voiceRecorderHelper';
import {
  startVoiceNoteCapture,
  stopVoiceNoteCapture,
  cancelVoiceNoteCapture,
  addVoiceNoteListener,
} from '../../modules/expo-task-alarm';
import { parseVoiceCommand } from '../utils/voiceCommandParser';
import {
  WHISPER_MODELS,
  SUPPORTED_VOICE_LANGUAGES,
  normalizeBaseLang,
  resolveBcp47ForLang,
  getWhisperModelStatusAsync,
  downloadWhisperModelAsync,
  deleteWhisperModelAsync,
  transcribeAudioWithWhisperAsync,
} from '../utils/whisperEngine';
import {
  getOnDeviceAiStatusAsync,
  downloadOnDeviceAiModelAsync,
  parseVoiceWithOnDeviceAiAsync,
} from '../utils/onDeviceAiParser';
import { formatCurrency } from '../utils/currencyHelper';
import { getBoardColor } from '../utils/boardColors';

const IconMic = ({ color = '#FFFFFF', size = 22 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <Rect x="9" y="2" width="6" height="12" rx="3" />
    <Path d="M5 10v2a7 7 0 0 0 14 0v-2" />
    <Line x1="12" y1="19" x2="12" y2="22" />
    <Line x1="8" y1="22" x2="16" y2="22" />
  </Svg>
);

const IconStop = ({ color = '#FFFFFF', size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
    <Rect x="6" y="6" width="12" height="12" rx="2.5" />
  </Svg>
);

const LOCALIZED_VOICE_EXAMPLES = {
  en: [
    { label: 'Task + Alarm', text: 'Remind me tomorrow at 9:30 AM to call dentist, high priority, alarm' },
    { label: 'Grocery List', text: 'Create grocery list: milk 15, honey, water 2 packs for 4 dollars' },
    { label: 'Multi-Task AI', text: 'Thursday evening pay rent urgent and also grab bread and 2 packs of water for 4 bucks' },
  ],
  ru: [
    { label: 'Задача', text: 'Задача: позвонить врачу завтра в 14:30, приоритет высокий, будильник' },
    { label: 'Покупки', text: 'Список покупок: молоко 15, мёд, вода 2 пачки по 4 доллара' },
    { label: 'Несколько дел', text: 'В четверг вечером оплатить интернет срочно и купить хлеб и 2 пачки воды по 4 доллара' },
  ],
  es: [
    { label: 'Tarea', text: 'Tarea: llamar al dentista mañana a las 10:00, prioridad alta, alarma' },
    { label: 'Compras', text: 'Lista de compras: leche 5, miel, agua 2 paquetes por 4 dólares' },
    { label: 'Varias', text: 'El jueves por la tarde pagar el alquiler urgente y comprar pan y leche' },
  ],
  de: [
    { label: 'Aufgabe', text: 'Aufgabe: Zahnarzt anrufen morgen um 10:00, hohe Priorität, Wecker' },
    { label: 'Einkauf', text: 'Einkaufsliste: Milch 3, Honig, Wasser 2 Packungen für 4 Euro' },
    { label: 'Mehrere', text: 'Donnerstagabend Miete zahlen dringend und Brot und Milch kaufen' },
  ],
  fr: [
    { label: 'Tâche', text: 'Tâche: appeler le dentiste demain à 10h00, priorité haute, alarme' },
    { label: 'Courses', text: 'Liste de courses: lait 3, miel, eau 2 packs pour 4 euros' },
    { label: 'Multiple', text: 'Jeudi soir payer le loyer urgent et acheter du pain et du lait' },
  ],
  it: [
    { label: 'Attività', text: 'Attività: chiamare il dentista domani alle 10:00, priorità alta, sveglia' },
    { label: 'Spesa', text: 'Lista della spesa: latte 3, miele, acqua 2 confezioni per 4 euro' },
    { label: 'Multiple', text: 'Giovedì sera pagare affitto urgente e comprare pane e latte' },
  ],
  zh: [
    { label: '任务', text: '任务：明天上午10点给牙医打电话，高优先级，闹钟' },
    { label: '购物清单', text: '购物清单：牛奶15，蜂蜜，水2包每包4元' },
    { label: '多任务', text: '周四晚上交房租紧急，顺便买面包和2包水' },
  ],
  ja: [
    { label: 'タスク', text: 'タスク：明日午前10時に歯医者へ電話、優先度高、アラーム' },
    { label: '買い物', text: '買い物リスト：牛乳200、はちみつ、水2パック400円' },
    { label: '複数', text: '木曜の夜に家賃を支払う緊急、あとパンと牛乳を買う' },
  ],
  ko: [
    { label: '할 일', text: '할 일: 내일 오전 10시 치과 예약 전화, 긴급, 알람' },
    { label: '장보기', text: '장보기 목록: 우유 3000, 꿀, 물 2팩 4000원' },
    { label: '여러 개', text: '목요일 저녁에 월세 내기 긴급 그리고 빵이랑 우유 사기' },
  ],
  hi: [
    { label: 'कार्य', text: 'कार्य: कल सुबह 10 बजे डॉक्टर को कॉल करें, उच्च प्राथमिकता, अलार्म' },
    { label: 'किराना', text: 'किराना सूची: दूध 60, शहद, पानी 2 पैक 40 रुपये' },
    { label: 'कई कार्य', text: 'गुरुवार शाम को किराया भरना ज़रूरी और ब्रेड व दूध खरीदना' },
  ],
};

const PRIORITY_COLORS = {
  high: '#EF4444',
  medium: '#F59E0B',
  low: '#10B981',
  none: '#8E8E9E',
};

const VoiceCreateModal = React.memo(function VoiceCreateModal({
  isVisible,
  onClose,
  onConfirmTasks,
  boards = [],
  activeBoardId = 'main',
  currencyCode = 'USD',
  primaryLanguage = 'en',
  secondaryLanguage = '',
}) {
  const { colors, isDark } = useTheme();
  const { t } = useTranslation();

  const normalizedPrimary = normalizeBaseLang(primaryLanguage);
  const normalizedSecondary = secondaryLanguage ? normalizeBaseLang(secondaryLanguage) : '';

  const [whisperModelKey, setWhisperModelKey] = useState('base'); // 'base' | 'tiny'
  const [voiceLangCode, setVoiceLangCode] = useState('auto'); // 'auto' | 'en' | 'ru' | ... | 'hi'
  const [whisperStatus, setWhisperStatus] = useState({ downloaded: false, nativeAvailable: false, sizeBytes: 0 });
  const [whisperDownloadPct, setWhisperDownloadPct] = useState(null);
  const [isWhisperTranscribing, setIsWhisperTranscribing] = useState(false);

  const [geminiStatus, setGeminiStatus] = useState({ status: 'checking', reason: '' });
  const [isGeminiDownloading, setIsGeminiDownloading] = useState(false);
  const [isAiParsing, setIsAiParsing] = useState(false);
  const [aiParsedResult, setAiParsedResult] = useState(null);
  const [onDeviceOsSpeechAvailable, setOnDeviceOsSpeechAvailable] = useState(false);
  const [offlineOnlyMode, setOfflineOnlyMode] = useState(false);
  const [draftOverrides, setDraftOverrides] = useState({});

  const [transcript, setTranscript] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [meterLevel, setMeterLevel] = useState(0.15);
  const [sttElapsedMs, setSttElapsedMs] = useState(0);
  const [detectedLangLabel, setDetectedLangLabel] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [showExamples, setShowExamples] = useState(false);
  const [removedTempIds, setRemovedTempIds] = useState({});

  const sessionRef = useRef(null);
  const whisperMeterSubRef = useRef(null);
  const isWhisperRecordingRef = useRef(false);
  const baseTextBeforeMicRef = useRef('');
  const aiDebounceRef = useRef(null);

  const useWhisperActive = Boolean(whisperStatus.nativeAvailable && whisperStatus.downloaded);

  const refreshWhisperStatus = useCallback(async (mKey = whisperModelKey) => {
    const st = await getWhisperModelStatusAsync(mKey);
    setWhisperStatus(st);
    return st;
  }, [whisperModelKey]);

  const refreshGeminiStatus = useCallback(async () => {
    const st = await getOnDeviceAiStatusAsync();
    setGeminiStatus(st || { status: 'unavailable', reason: '' });
    return st;
  }, []);

  const stopDictation = useCallback(async ({ cancelWhisper = true } = {}) => {
    if (sessionRef.current) {
      const s = sessionRef.current;
      sessionRef.current = null;
      try {
        await s.stop();
      } catch (_) {}
    }
    if (whisperMeterSubRef.current) {
      whisperMeterSubRef.current.remove();
      whisperMeterSubRef.current = null;
    }
    if (isWhisperRecordingRef.current && cancelWhisper) {
      isWhisperRecordingRef.current = false;
      try {
        await cancelVoiceNoteCapture();
      } catch (_) {}
    }
    setIsListening(false);
    setMeterLevel(0.15);
  }, []);

  useEffect(() => {
    if (isVisible) {
      refreshWhisperStatus(whisperModelKey);
      refreshGeminiStatus();
      isOnDeviceSpeechAvailableAsync().then((avail) => setOnDeviceOsSpeechAvailable(Boolean(avail))).catch(() => {});
    } else {
      if (aiDebounceRef.current) clearTimeout(aiDebounceRef.current);
      stopDictation({ cancelWhisper: true });
      setTranscript('');
      setAiParsedResult(null);
      setRemovedTempIds({});
      setDraftOverrides({});
      setStatusMessage('');
      setSttElapsedMs(0);
      setDetectedLangLabel('');
      setIsWhisperTranscribing(false);
      setIsAiParsing(false);
    }
  }, [isVisible, stopDictation, refreshWhisperStatus, refreshGeminiStatus, whisperModelKey]);

  useEffect(() => {
    return () => {
      if (aiDebounceRef.current) clearTimeout(aiDebounceRef.current);
      stopDictation({ cancelWhisper: true });
    };
  }, [stopDictation]);

  const fallbackParsedResult = useMemo(() => {
    return parseVoiceCommand(transcript, {
      boards,
      activeBoardId,
      currencyCode,
    });
  }, [transcript, boards, activeBoardId, currencyCode]);

  const runGeminiNanoParse = useCallback(async (textToParse) => {
    const clean = String(textToParse || '').trim();
    if (!clean) {
      setAiParsedResult(null);
      return;
    }
    setIsAiParsing(true);
    try {
      const res = await parseVoiceWithOnDeviceAiAsync(clean, {
        boards,
        activeBoardId,
        currencyCode,
        language: normalizedPrimary,
        timeoutMs: 6500,
      });
      setAiParsedResult(res);
    } finally {
      setIsAiParsing(false);
    }
  }, [boards, activeBoardId, currencyCode, normalizedPrimary]);

  // Automatically parse with On-Device Gemini Nano when available (silent fallback to Smart Parser otherwise)
  useEffect(() => {
    if (aiDebounceRef.current) clearTimeout(aiDebounceRef.current);
    if (!transcript.trim() || isListening || isWhisperTranscribing) return;
    if (geminiStatus.status !== 'available') {
      setAiParsedResult(null);
      return;
    }
    aiDebounceRef.current = setTimeout(() => {
      runGeminiNanoParse(transcript);
    }, 450);
    return () => {
      if (aiDebounceRef.current) clearTimeout(aiDebounceRef.current);
    };
  }, [geminiStatus.status, transcript, isListening, isWhisperTranscribing, runGeminiNanoParse]);

  const parsedResult = aiParsedResult || fallbackParsedResult;

  const activeDraftTasks = useMemo(() => {
    return (parsedResult?.tasks || [])
      .filter((item) => !removedTempIds[item.tempId])
      .map((item) => (draftOverrides[item.tempId] ? { ...item, ...draftOverrides[item.tempId] } : item));
  }, [parsedResult, removedTempIds, draftOverrides]);

  const handleCycleDraftBoard = useCallback((tempId, currentBoardId) => {
    if (!Array.isArray(boards) || boards.length <= 1) return;
    const idx = boards.findIndex((b) => b && String(b.id || b._id) === String(currentBoardId));
    const nextBoard = boards[(idx + 1) % boards.length];
    if (!nextBoard) return;
    const bId = String(nextBoard.id || nextBoard._id);
    const bType = String(nextBoard.type || 'standard').toLowerCase();
    setDraftOverrides((prev) => ({
      ...prev,
      [tempId]: {
        ...(prev[tempId] || {}),
        boardId: bId,
        boardName: nextBoard.name || 'Main',
        boardType: bType,
        isQuickListItem: bType === 'simple_list' || bType === 'quick_list',
      },
    }));
  }, [boards]);

  const handleCycleDraftPriority = useCallback((tempId, currentPriority) => {
    const order = ['none', 'low', 'medium', 'high'];
    const next = order[(order.indexOf(currentPriority || 'none') + 1) % order.length];
    setDraftOverrides((prev) => ({
      ...prev,
      [tempId]: { ...(prev[tempId] || {}), priority: next },
    }));
  }, []);

  const batchTotalAmount = useMemo(() => {
    return activeDraftTasks.reduce((sum, item) => {
      const qty = Math.max(1, Number(item.itemQuantity) || 1);
      const price = Number(item.itemPrice) || 0;
      return sum + qty * price;
    }, 0);
  }, [activeDraftTasks]);

  const handleDownloadWhisper = useCallback(async () => {
    setStatusMessage('');
    setWhisperDownloadPct(0);
    const res = await downloadWhisperModelAsync(whisperModelKey, (pct) => {
      setWhisperDownloadPct(pct);
    });
    setWhisperDownloadPct(null);
    if (res.ok) {
      await refreshWhisperStatus(whisperModelKey);
    } else {
      setStatusMessage(res.error || 'Failed to download Whisper model.');
    }
  }, [whisperModelKey, refreshWhisperStatus]);

  const handleDeleteWhisper = useCallback(async () => {
    await deleteWhisperModelAsync(whisperModelKey);
    await refreshWhisperStatus(whisperModelKey);
  }, [whisperModelKey, refreshWhisperStatus]);

  const handleDownloadGeminiNano = useCallback(async () => {
    setIsGeminiDownloading(true);
    const res = await downloadOnDeviceAiModelAsync();
    setIsGeminiDownloading(false);
    await refreshGeminiStatus();
    if (!res.ok && res.reason) {
      setStatusMessage(res.reason);
    }
  }, [refreshGeminiStatus]);

  const handleCycleLanguage = useCallback(() => {
    const idx = SUPPORTED_VOICE_LANGUAGES.findIndex((l) => l.code === voiceLangCode);
    const next = SUPPORTED_VOICE_LANGUAGES[(idx + 1) % SUPPORTED_VOICE_LANGUAGES.length];
    setVoiceLangCode(next.code);
  }, [voiceLangCode]);

  const activeBoardObj = useMemo(() => {
    return boards.find((b) => b && String(b.id || b._id) === String(activeBoardId)) || null;
  }, [boards, activeBoardId]);

  const handleToggleMic = useCallback(async () => {
    // 1. Stop active Whisper 16 kHz WAV capture -> transcribe offline across all 10 languages
    if (isListening && isWhisperRecordingRef.current) {
      isWhisperRecordingRef.current = false;
      if (whisperMeterSubRef.current) {
        whisperMeterSubRef.current.remove();
        whisperMeterSubRef.current = null;
      }
      setIsListening(false);
      setMeterLevel(0.15);
      setIsWhisperTranscribing(true);
      setStatusMessage('');
      let capturedUri = null;
      try {
        const wavInfo = await stopVoiceNoteCapture();
        capturedUri = wavInfo?.uri || null;
        if (!capturedUri) {
          return;
        }
        const res = await transcribeAudioWithWhisperAsync(capturedUri, {
          modelKey: whisperModelKey,
          language: voiceLangCode,
          primaryLanguage: normalizedPrimary,
          secondaryLanguage: normalizedSecondary,
          boardType: activeBoardObj?.type || '',
        });
        if (res.ok && res.text) {
          const base = baseTextBeforeMicRef.current;
          setTranscript(base ? `${base} ${res.text}` : res.text);
          setSttElapsedMs(res.elapsedMs || 0);
          setDetectedLangLabel(res.detectedLanguage || voiceLangCode);
        } else if (res.error) {
          setStatusMessage(res.error);
        }
      } finally {
        setIsWhisperTranscribing(false);
        if (capturedUri && Platform.OS !== 'web') {
          try {
            await FileSystem.deleteAsync(capturedUri, { idempotent: true });
          } catch (_) {}
        }
      }
      return;
    }

    if (isListening) {
      await stopDictation({ cancelWhisper: true });
      return;
    }

    setStatusMessage('');
    setRemovedTempIds({});
    baseTextBeforeMicRef.current = transcript.trim();

    // 2. Primary STT: On-Device Whisper (when model is downloaded)
    if (useWhisperActive) {
      const granted = await requestMicrophonePermissionAsync();
      if (!granted) {
        setStatusMessage('Microphone permission denied.');
        return;
      }
      whisperMeterSubRef.current = addVoiceNoteListener((evt) => {
        if (evt && evt.type === 'metering') {
          setMeterLevel(Math.max(0.15, Math.min(1, Number(evt.level) || 0.2)));
        }
      });
      const started = await startVoiceNoteCapture(null, 16000);
      if (started) {
        isWhisperRecordingRef.current = true;
        setIsListening(true);
      } else {
        if (whisperMeterSubRef.current) {
          whisperMeterSubRef.current.remove();
          whisperMeterSubRef.current = null;
        }
        setStatusMessage('Could not start microphone recording.');
      }
      return;
    }

    // 3. Seamless Fallback STT: OS SpeechRecognizer supporting all 10 app languages
    const primaryBcp =
      voiceLangCode === 'auto'
        ? resolveBcp47ForLang(normalizedPrimary)
        : resolveBcp47ForLang(voiceLangCode);
    const secondaryBcp =
      voiceLangCode === 'auto' && normalizedSecondary && normalizedSecondary !== normalizedPrimary
        ? resolveBcp47ForLang(normalizedSecondary)
        : '';

    const session = createStandaloneDictationSession({
      language: primaryBcp,
      secondaryLanguage: secondaryBcp,
      offlineOnly: offlineOnlyMode,
      onTranscript: (evt) => {
        if (!evt) return;
        const spoken = String(evt.text || '').trim();
        if (spoken) {
          const base = baseTextBeforeMicRef.current;
          setTranscript(base ? `${base} ${spoken}` : spoken);
        }
        if (evt.detectedLanguage) setDetectedLangLabel(evt.detectedLanguage);
        if (evt.elapsedMs) setSttElapsedMs(evt.elapsedMs);
      },
      onMetering: (level) => {
        setMeterLevel(Math.max(0.15, Math.min(1, Number(level) || 0.2)));
      },
      onError: (_code, msg) => {
        if (msg) setStatusMessage(msg);
      },
    });

    sessionRef.current = session;
    try {
      const ok = await session.start();
      if (ok) {
        setIsListening(true);
      } else {
        sessionRef.current = null;
        setStatusMessage('Speech recognition is not available on this device.');
      }
    } catch (err) {
      sessionRef.current = null;
      if (err && err.message === 'MICROPHONE_PERMISSION_DENIED') {
        setStatusMessage('Microphone permission denied.');
      } else {
        setStatusMessage('Could not start speech recognition.');
      }
    }
  }, [
    isListening,
    useWhisperActive,
    stopDictation,
    transcript,
    whisperModelKey,
    voiceLangCode,
    normalizedPrimary,
    normalizedSecondary,
    activeBoardObj?.type,
    offlineOnlyMode,
  ]);

  const handleSelectExample = useCallback((exampleText) => {
    stopDictation({ cancelWhisper: true });
    setRemovedTempIds({});
    setTranscript(exampleText);
    setStatusMessage('');
  }, [stopDictation]);

  const handleRemoveDraftItem = useCallback((tempId) => {
    setRemovedTempIds((prev) => ({ ...prev, [tempId]: true }));
  }, []);

  const handleConfirm = useCallback(async () => {
    await stopDictation({ cancelWhisper: true });
    if (activeDraftTasks.length === 0) return;
    if (typeof onConfirmTasks === 'function') {
      onConfirmTasks(activeDraftTasks, parsedResult);
    }
    if (typeof onClose === 'function') {
      onClose();
    }
  }, [stopDictation, activeDraftTasks, onConfirmTasks, parsedResult, onClose]);

  const examples = LOCALIZED_VOICE_EXAMPLES[normalizedPrimary] || LOCALIZED_VOICE_EXAMPLES.en;
  const activeLangObj = SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === voiceLangCode) || SUPPORTED_VOICE_LANGUAGES[0];

  const targetBoardObj = useMemo(() => {
    return boards.find((b) => b && String(b.id || b._id) === String(parsedResult?.targetBoardId));
  }, [boards, parsedResult]);

  const boardColor = getBoardColor(targetBoardObj || parsedResult?.targetBoardId || 'main', boards);
  const surfaceBg = colors.bgCard || (isDark ? '#1A1A22' : '#FFFFFF');
  const subtleBg = colors.surfaceContainerHigh || (isDark ? '#252532' : '#F3F2EE');
  const borderCol = colors.cardBorder || colors.borderColor || (isDark ? '#343446' : '#E2E0DA');

  const activeParserLabel =
    parsedResult.engine === 'gemini_nano'
      ? (t('Gemini Nano Ready') || 'Gemini Nano Ready')
      : (t('Smart Parser') || 'Smart Parser');

  return (
    <Modal
      isVisible={isVisible}
      onBackdropPress={() => {
        stopDictation({ cancelWhisper: true });
        if (onClose) onClose();
      }}
      onBackButtonPress={() => {
        stopDictation({ cancelWhisper: true });
        if (onClose) onClose();
      }}
      avoidKeyboard={true}
      useNativeDriverForBackdrop={true}
      style={styles.modal}
    >
      <View
        accessibilityViewIsModal={true}
        testID="voice_create_modal"
        style={[styles.sheet, { backgroundColor: surfaceBg, borderColor: borderCol }]}
      >
        <View style={[styles.dragHandle, { backgroundColor: borderCol }]} />

        {/* Header */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              {t('Voice Create') || 'Voice Create'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {parsedResult.mode === 'batch_list'
                ? `${t('List Mode') || 'List Mode'} • ${parsedResult.targetBoardName}`
                : `${t('Task Mode') || 'Task Mode'} • ${parsedResult.targetBoardName}`}
            </Text>
          </View>
          <TouchableOpacity
            testID="voice_create_close_btn"
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Close voice create modal"
            onPress={() => {
              stopDictation({ cancelWhisper: true });
              if (onClose) onClose();
            }}
            style={[styles.iconCloseBtn, { backgroundColor: subtleBg }]}
          >
            <Text style={{ color: colors.textSecondary, fontSize: 15, fontWeight: '700' }}>✕</Text>
          </TouchableOpacity>
        </View>

        {/* Compact Production AI + Whisper Status Bar */}
        <View style={[styles.statusBox, { backgroundColor: subtleBg, borderColor: borderCol }]}>
          <View style={styles.statusRow}>
            {/* STT Status (Whisper Offline primary, OS Voice fallback) */}
            <View style={styles.badgeGroup}>
              <View
                testID="voice_stt_status_badge"
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: (useWhisperActive || onDeviceOsSpeechAvailable) ? '#10B98120' : '#F59E0B1A',
                    borderColor: (useWhisperActive || onDeviceOsSpeechAvailable) ? '#10B981' : '#F59E0B',
                  },
                ]}
              >
                <Text style={[styles.statusBadgeText, { color: (useWhisperActive || onDeviceOsSpeechAvailable) ? '#10B981' : '#D97706' }]}>
                  {useWhisperActive
                    ? `● ${t('Whisper Offline') || 'Whisper Offline'}`
                    : onDeviceOsSpeechAvailable
                    ? '● OS Offline'
                    : '● OS Voice (Cloud)'}
                </Text>
              </View>

              <TouchableOpacity
                testID="voice_offline_only_btn"
                accessible={true}
                accessibilityRole="switch"
                accessibilityState={{ checked: offlineOnlyMode }}
                accessibilityLabel="Offline-only privacy mode"
                onPress={() => setOfflineOnlyMode((v) => !v)}
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: offlineOnlyMode ? '#10B98120' : surfaceBg,
                    borderColor: offlineOnlyMode ? '#10B981' : borderCol,
                  },
                ]}
              >
                <Text style={[styles.statusBadgeText, { color: offlineOnlyMode ? '#10B981' : colors.textSecondary }]}>
                  {offlineOnlyMode ? '🔒 Offline Only' : '🔓 Auto'}
                </Text>
              </TouchableOpacity>

              {/* AI Parser Status (Gemini Nano primary, Smart Parser fallback) */}
              <View
                testID="voice_ai_status_badge"
                style={[
                  styles.statusBadge,
                  {
                    backgroundColor: geminiStatus.status === 'available' ? `${colors.primary}20` : surfaceBg,
                    borderColor: geminiStatus.status === 'available' ? colors.primary : borderCol,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: geminiStatus.status === 'available' ? colors.primary : colors.textSecondary },
                  ]}
                >
                  {geminiStatus.status === 'available'
                    ? `✦ ${t('Gemini Nano Ready') || 'Gemini Nano Ready'}`
                    : `✦ ${t('Smart Parser') || 'Smart Parser'}`}
                </Text>
              </View>
            </View>

            {/* On-demand Whisper / Gemini Nano download or delete controls */}
            <View style={styles.actionChipGroup}>
              {whisperDownloadPct !== null ? (
                <Text style={[styles.miniPillText, { color: colors.primary }]}>
                  {`${t('Downloading') || 'Downloading'} ${whisperDownloadPct}%`}
                </Text>
              ) : whisperStatus.downloaded ? (
                <TouchableOpacity
                  testID="whisper_delete_model_btn"
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel="Delete downloaded Whisper model"
                  onPress={handleDeleteWhisper}
                  style={[styles.miniPill, { backgroundColor: '#EF444418', borderColor: '#EF4444' }]}
                >
                  <Text style={[styles.miniPillText, { color: '#EF4444' }]}>
                    {`Whisper • ${t('Delete') || 'Delete'}`}
                  </Text>
                </TouchableOpacity>
              ) : whisperStatus.nativeAvailable ? (
                <View style={styles.actionChipGroup}>
                  <TouchableOpacity
                    testID="whisper_model_toggle_btn"
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Switch Whisper model size"
                    onPress={() => {
                      const next = whisperModelKey === 'base' ? 'small' : whisperModelKey === 'small' ? 'tiny' : 'base';
                      setWhisperModelKey(next);
                      refreshWhisperStatus(next);
                    }}
                    style={[styles.miniPill, { backgroundColor: surfaceBg, borderColor: borderCol }]}
                  >
                    <Text style={[styles.miniPillText, { color: colors.textSecondary }]}>
                      {WHISPER_MODELS[whisperModelKey]?.sizeLabel}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="whisper_download_model_btn"
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Download Whisper offline model"
                    onPress={handleDownloadWhisper}
                    style={[styles.miniPill, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  >
                    <Text style={[styles.miniPillText, { color: '#FFFFFF' }]}>
                      {t('Download Whisper') || 'Download Whisper'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {geminiStatus.status === 'downloadable' && (
                <TouchableOpacity
                  testID="gemini_nano_download_btn"
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel="Download Gemini Nano on-device model"
                  disabled={isGeminiDownloading}
                  onPress={handleDownloadGeminiNano}
                  style={[styles.miniPill, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                >
                  <Text style={[styles.miniPillText, { color: '#FFFFFF' }]}>
                    {isGeminiDownloading ? `${t('Downloading') || 'Downloading'}...` : 'Gemini Nano'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        {/* Mic + 10-Language Selector + Editable Transcript */}
        <View style={styles.micSection}>
          <TouchableOpacity
            testID="voice_create_mic_btn"
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={isListening ? 'Stop dictation' : 'Start dictation'}
            disabled={isWhisperTranscribing}
            onPress={handleToggleMic}
            style={[
              styles.micBtn,
              {
                backgroundColor: isListening ? '#EF4444' : colors.primary,
                transform: [{ scale: isListening ? 1 + meterLevel * 0.12 : 1 }],
              },
            ]}
          >
            {isWhisperTranscribing ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : isListening ? (
              <IconStop color="#FFFFFF" size={20} />
            ) : (
              <IconMic color="#FFFFFF" size={22} />
            )}
          </TouchableOpacity>

          <View style={{ flex: 1, marginLeft: 12 }}>
            <View style={styles.langRow}>
              <Text style={[styles.micHint, { color: isListening ? '#EF4444' : colors.textSecondary }]} numberOfLines={1}>
                {isWhisperTranscribing
                  ? (t('Transcribing offline with Whisper...') || 'Transcribing offline with Whisper...')
                  : isListening
                  ? (useWhisperActive
                    ? (t('Recording... Tap Stop to transcribe') || 'Recording... Tap Stop to transcribe')
                    : (t('Listening...') || 'Listening...'))
                  : (t('Tap mic or speak naturally') || 'Tap mic or speak naturally')}
              </Text>
              <TouchableOpacity
                testID="voice_create_lang_toggle"
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel="Select voice recognition language across all 10 languages"
                onPress={handleCycleLanguage}
                style={[styles.langPill, { backgroundColor: subtleBg, borderColor: borderCol }]}
              >
                <Text style={[styles.langPillText, { color: colors.textPrimary }]}>
                  🌐 {activeLangObj.short}
                </Text>
              </TouchableOpacity>
            </View>

            <TextInput
              testID="voice_create_transcript_input"
              accessibilityLabel="Voice command transcript"
              value={transcript}
              onChangeText={(txt) => {
                setTranscript(txt);
                setRemovedTempIds({});
              }}
              placeholder={examples[0]?.text || 'Tap mic or speak naturally'}
              placeholderTextColor={colors.textSecondary}
              multiline={true}
              style={[
                styles.transcriptInput,
                {
                  color: colors.textPrimary,
                  backgroundColor: subtleBg,
                  borderColor: isListening ? '#EF4444' : borderCol,
                },
              ]}
            />
          </View>
        </View>

        {Boolean(statusMessage) && (
          <Text style={[styles.statusNote, { color: '#F59E0B' }]}>{statusMessage}</Text>
        )}

        {/* Collapsible Localized Examples */}
        <View style={styles.examplesHeader}>
          <TouchableOpacity
            testID="voice_toggle_examples_btn"
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Toggle voice examples"
            onPress={() => setShowExamples((v) => !v)}
          >
            <Text style={[styles.examplesToggleText, { color: colors.primary }]}>
              {showExamples
                ? `${t('Hide voice examples') || 'Hide voice examples'} ▴`
                : `${t('Try voice examples') || 'Try voice examples'} ▾`}
            </Text>
          </TouchableOpacity>

          {Boolean(transcript.trim()) && (
            <TouchableOpacity
              testID="voice_clear_btn"
              accessible={true}
              accessibilityRole="button"
              accessibilityLabel="Clear transcript"
              onPress={() => {
                setTranscript('');
                setAiParsedResult(null);
                setRemovedTempIds({});
              }}
            >
              <Text style={[styles.examplesToggleText, { color: colors.textSecondary }]}>
                {t('Clear') || 'Clear'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {showExamples && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.examplesRow}>
            {examples.map((ex, idx) => (
              <TouchableOpacity
                key={idx}
                testID={`voice_example_chip_${idx}`}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={`Try example ${ex.label}`}
                onPress={() => handleSelectExample(ex.text)}
                style={[styles.exampleChip, { backgroundColor: subtleBg, borderColor: borderCol }]}
              >
                <Text style={[styles.exampleChipTitle, { color: colors.primary }]}>{ex.label}</Text>
                <Text numberOfLines={2} style={[styles.exampleChipDesc, { color: colors.textSecondary }]}>
                  {ex.text}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {/* Live Parsed Preview */}
        <ScrollView style={styles.previewScroll} contentContainerStyle={{ paddingBottom: 8 }}>
          {isAiParsing ? (
            <View style={[styles.emptyPreview, { backgroundColor: subtleBg, borderColor: borderCol }]}>
              <ActivityIndicator color={colors.primary} size="small" />
              <Text style={[styles.emptyPreviewText, { color: colors.textSecondary, marginTop: 8 }]}>
                {t('Parsing with Gemini Nano...') || 'Parsing with Gemini Nano...'}
              </Text>
            </View>
          ) : activeDraftTasks.length === 0 ? (
            <View style={[styles.emptyPreview, { backgroundColor: subtleBg, borderColor: borderCol }]}>
              <Text style={[styles.emptyPreviewText, { color: colors.textSecondary }]}>
                {t('Speak a task or list in any language to see the live preview here.') ||
                  'Speak a task or list in any language to see the live preview here.'}
              </Text>
            </View>
          ) : parsedResult.mode === 'batch_list' ? (
            <View style={[styles.previewCard, { backgroundColor: subtleBg, borderColor: borderCol }]}>
              <View style={styles.previewCardHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={[styles.boardDot, { backgroundColor: boardColor }]} />
                  <Text style={[styles.previewSectionTitle, { color: colors.textPrimary }]}>
                    {parsedResult.targetBoardName} ({activeDraftTasks.length})
                  </Text>
                </View>
                {batchTotalAmount > 0 && (
                  <Text style={[styles.totalBadge, { color: '#10B981' }]}>
                    {formatCurrency(batchTotalAmount, currencyCode)}
                  </Text>
                )}
              </View>

              {activeDraftTasks.map((item) => {
                const qty = Number(item.itemQuantity) || 1;
                const unitPrice = Number(item.itemPrice) || 0;
                const lineTotal = qty * unitPrice;
                const itemCur = item.itemCurrency || currencyCode;
                return (
                  <View
                    key={item.tempId}
                    testID={`voice_preview_item_${item.tempId}`}
                    style={[styles.batchItemRow, { backgroundColor: surfaceBg, borderColor: borderCol }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.batchItemTitle, { color: colors.textPrimary }]}>
                        {item.title}
                        {qty > 1 ? ` ×${qty}` : ''}
                      </Text>
                      <View style={styles.batchSubRow}>
                        {item.boardName && item.boardName !== parsedResult.targetBoardName && (
                          <Text style={[styles.batchItemSub, { color: colors.primary, marginRight: 6 }]}>
                            {item.boardName}
                          </Text>
                        )}
                        {item.dateKey && !item.isQuickListItem && item.boardType === 'standard' && (
                          <Text style={[styles.batchItemSub, { color: colors.textSecondary, marginRight: 6 }]}>
                            📅 {dayjs(item.dateKey).format('MMM D')}{item.time ? ` ${item.time}` : ''}
                          </Text>
                        )}
                        {unitPrice > 0 && (
                          <Text style={[styles.batchItemSub, { color: '#10B981' }]}>
                            {qty > 1
                              ? `${formatCurrency(unitPrice, itemCur)} • ${formatCurrency(lineTotal, itemCur)}`
                              : formatCurrency(unitPrice, itemCur)}
                          </Text>
                        )}
                      </View>
                    </View>
                    <TouchableOpacity
                      accessible={true}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.title}`}
                      onPress={() => handleRemoveDraftItem(item.tempId)}
                      style={styles.removeItemBtn}
                    >
                      <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700' }}>✕</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          ) : (
            activeDraftTasks.map((item) => (
              <View
                key={item.tempId}
                testID="voice_preview_single_card"
                style={[styles.previewCard, { backgroundColor: subtleBg, borderColor: borderCol }]}
              >
                <Text style={[styles.singleTitle, { color: colors.textPrimary }]}>{item.title}</Text>
                <View style={styles.chipWrap}>
                  <TouchableOpacity
                    testID="voice_preview_board_chip"
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={`Target board ${item.boardName}, tap to change`}
                    onPress={() => handleCycleDraftBoard(item.tempId, item.boardId)}
                    style={[styles.metaChip, { backgroundColor: `${boardColor}22`, borderColor: boardColor }]}
                  >
                    <View style={[styles.boardDot, { backgroundColor: boardColor }]} />
                    <Text style={[styles.metaChipText, { color: colors.textPrimary }]}>{item.boardName} ▾</Text>
                  </TouchableOpacity>
                  {item.dateKey && (
                    <View style={[styles.metaChip, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
                      <Text style={[styles.metaChipText, { color: colors.textPrimary }]}>
                        📅 {dayjs(item.dateKey).format('MMM D, YYYY')}
                      </Text>
                    </View>
                  )}
                  {item.time && (
                    <View style={[styles.metaChip, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
                      <Text style={[styles.metaChipText, { color: colors.textPrimary }]}>🕒 {item.time}</Text>
                    </View>
                  )}
                  <TouchableOpacity
                    testID="voice_preview_priority_chip"
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={`Priority ${item.priority || 'none'}, tap to change`}
                    onPress={() => handleCycleDraftPriority(item.tempId, item.priority)}
                    style={[
                      styles.metaChip,
                      {
                        backgroundColor: item.priority && item.priority !== 'none'
                          ? `${PRIORITY_COLORS[item.priority]}22`
                          : surfaceBg,
                        borderColor: item.priority && item.priority !== 'none'
                          ? PRIORITY_COLORS[item.priority]
                          : borderCol,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.metaChipText,
                        {
                          color: item.priority && item.priority !== 'none'
                            ? PRIORITY_COLORS[item.priority]
                            : colors.textSecondary,
                        },
                      ]}
                    >
                      ● {(item.priority || 'none').toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                  {item.isAlarm && (
                    <View style={[styles.metaChip, { backgroundColor: '#EF444422', borderColor: '#EF4444' }]}>
                      <Text style={[styles.metaChipText, { color: '#EF4444' }]}>⏰ {t('Alarm') || 'Alarm'}</Text>
                    </View>
                  )}
                  {item.keepNotificationAllDay && (
                    <View style={[styles.metaChip, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
                      <Text style={[styles.metaChipText, { color: colors.textPrimary }]}>📌 {t('All-day') || 'All-day'}</Text>
                    </View>
                  )}
                  {item.reminder && item.reminder !== 'None' && (
                    <View style={[styles.metaChip, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
                      <Text style={[styles.metaChipText, { color: colors.textPrimary }]}>🔔 {item.reminder}</Text>
                    </View>
                  )}
                  {item.repeatPreset && (
                    <View style={[styles.metaChip, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
                      <Text style={[styles.metaChipText, { color: colors.textPrimary }]}>↻ {item.repeatPreset.replace('_', ' ')}</Text>
                    </View>
                  )}
                  {Number(item.itemPrice) > 0 && (
                    <View style={[styles.metaChip, { backgroundColor: '#10B98122', borderColor: '#10B981' }]}>
                      <Text style={[styles.metaChipText, { color: '#10B981' }]}>
                        {formatCurrency(item.itemPrice, item.itemCurrency || currencyCode)}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            ))
          )}
        </ScrollView>

        {/* Footer Info + Confirm Action */}
        <View style={styles.footerRow}>
          <Text style={[styles.diagText, { color: colors.textSecondary }]} numberOfLines={1}>
            {`${activeParserLabel} • ${(detectedLangLabel || parsedResult.detectedLang).toUpperCase()}${sttElapsedMs > 0 ? ` • ${(sttElapsedMs / 1000).toFixed(1)}s` : ''}`}
          </Text>
          <TouchableOpacity
            testID="voice_create_confirm_btn"
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Create parsed tasks"
            disabled={activeDraftTasks.length === 0 || isAiParsing || isWhisperTranscribing}
            onPress={handleConfirm}
            style={[
              styles.confirmBtn,
              {
                backgroundColor: activeDraftTasks.length > 0 ? colors.primary : borderCol,
                opacity: activeDraftTasks.length > 0 ? 1 : 0.6,
              },
            ]}
          >
            <Text style={styles.confirmBtnText}>
              {activeDraftTasks.length > 1
                ? `${t('Create items') || 'Create items'} (${activeDraftTasks.length})`
                : (t('Create Task') || 'Create Task')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'flex-end',
    margin: 0,
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 28 : 18,
    maxHeight: '90%',
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  iconCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  badgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  actionChipGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  miniPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  miniPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  micSection: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  micBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
  },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  micHint: {
    fontSize: 11,
    fontWeight: '600',
    flex: 1,
  },
  langPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    marginLeft: 6,
  },
  langPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  transcriptInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    minHeight: 54,
    maxHeight: 104,
    textAlignVertical: 'top',
  },
  statusNote: {
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 6,
  },
  examplesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  examplesToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  examplesRow: {
    gap: 8,
    paddingBottom: 8,
  },
  exampleChip: {
    width: 196,
    borderWidth: 1,
    borderRadius: 12,
    padding: 8,
  },
  exampleChipTitle: {
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },
  exampleChipDesc: {
    fontSize: 11,
  },
  previewScroll: {
    maxHeight: 210,
    marginBottom: 10,
  },
  emptyPreview: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
    alignItems: 'center',
  },
  emptyPreviewText: {
    fontSize: 13,
    textAlign: 'center',
  },
  previewCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  previewCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  previewSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  totalBadge: {
    fontSize: 13,
    fontWeight: '800',
  },
  boardDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  batchItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 6,
  },
  batchItemTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  batchSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 2,
  },
  batchItemSub: {
    fontSize: 11,
    fontWeight: '600',
  },
  removeItemBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  singleTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 10,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  metaChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  diagText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
  },
  confirmBtn: {
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});

export default VoiceCreateModal;
