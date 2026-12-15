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
import { useTheme } from '../styles/ThemeContext';
import {
  createStandaloneDictationSession,
  requestMicrophonePermissionAsync,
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

const VOICE_EXAMPLES = [
  {
    label: 'EN Task',
    text: 'Task: Buy birthday gift, date 12/25/26, time 12:50 am, priority high, alarm',
  },
  {
    label: 'EN Grocery',
    text: 'Create grocery list: milk, honey, water 2 packs by 4 dollars',
  },
  {
    label: 'RU Задача',
    text: 'Задача: позвонить врачу, дата завтра, время 14:30, приоритет высокий, будильник',
  },
  {
    label: 'RU Покупки',
    text: 'Список покупок: молоко 15, мёд, вода 2 пачки по 4 доллара',
  },
  {
    label: 'Messy (AI)',
    text: 'Uh remind me Thursday evening to pay rent super urgent and also grab bread and 2 packs of water for 4 bucks',
  },
];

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
  secondaryLanguage = 'ru',
}) {
  const { colors, isDark } = useTheme();
  const [speechEngine, setSpeechEngine] = useState('os_auto'); // 'os_auto' | 'os_single' | 'whisper'
  const [parserEngine, setParserEngine] = useState('rules'); // 'rules' | 'gemini_nano'
  const [manualLang, setManualLang] = useState(
    String(primaryLanguage || 'en').toLowerCase().startsWith('ru') ? 'ru-RU' : 'en-US'
  );
  const [whisperModelKey, setWhisperModelKey] = useState('base'); // 'base' | 'tiny'
  const [whisperLangMode, setWhisperLangMode] = useState('auto'); // 'auto' | 'en' | 'ru'
  const [whisperStatus, setWhisperStatus] = useState({ downloaded: false, nativeAvailable: false, sizeBytes: 0 });
  const [whisperDownloadPct, setWhisperDownloadPct] = useState(null);
  const [isWhisperTranscribing, setIsWhisperTranscribing] = useState(false);

  const [geminiStatus, setGeminiStatus] = useState({ status: 'checking', reason: '' });
  const [isGeminiDownloading, setIsGeminiDownloading] = useState(false);
  const [isAiParsing, setIsAiParsing] = useState(false);
  const [aiParsedResult, setAiParsedResult] = useState(null);

  const [transcript, setTranscript] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [meterLevel, setMeterLevel] = useState(0.15);
  const [sttElapsedMs, setSttElapsedMs] = useState(0);
  const [osDetectedLang, setOsDetectedLang] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [showExamples, setShowExamples] = useState(false);
  const [removedTempIds, setRemovedTempIds] = useState({});

  const sessionRef = useRef(null);
  const whisperMeterSubRef = useRef(null);
  const isWhisperRecordingRef = useRef(false);
  const baseTextBeforeMicRef = useRef('');
  const aiDebounceRef = useRef(null);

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
    } else {
      if (aiDebounceRef.current) clearTimeout(aiDebounceRef.current);
      stopDictation({ cancelWhisper: true });
      setTranscript('');
      setAiParsedResult(null);
      setRemovedTempIds({});
      setStatusMessage('');
      setSttElapsedMs(0);
      setOsDetectedLang('');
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

  const rulesParsedResult = useMemo(() => {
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
        timeoutMs: 6500,
      });
      setAiParsedResult(res);
      if (res.engine === 'rules_fallback' && res.fallbackReason) {
        setStatusMessage(`Gemini Nano fallback → Rules (${res.fallbackReason})`);
      } else {
        setStatusMessage('');
      }
    } finally {
      setIsAiParsing(false);
    }
  }, [boards, activeBoardId, currencyCode]);

  // Auto-run Gemini Nano after dictation finishes or user pauses typing in Gemini Nano mode
  useEffect(() => {
    if (aiDebounceRef.current) clearTimeout(aiDebounceRef.current);
    if (parserEngine !== 'gemini_nano') {
      setAiParsedResult(null);
      return;
    }
    if (!transcript.trim() || isListening || isWhisperTranscribing) return;
    aiDebounceRef.current = setTimeout(() => {
      runGeminiNanoParse(transcript);
    }, 550);
    return () => {
      if (aiDebounceRef.current) clearTimeout(aiDebounceRef.current);
    };
  }, [parserEngine, transcript, isListening, isWhisperTranscribing, runGeminiNanoParse]);

  const parsedResult = parserEngine === 'gemini_nano' && aiParsedResult ? aiParsedResult : rulesParsedResult;

  const activeDraftTasks = useMemo(() => {
    return (parsedResult?.tasks || []).filter((item) => !removedTempIds[item.tempId]);
  }, [parsedResult, removedTempIds]);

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
      setStatusMessage(`Whisper ${whisperModelKey} model ready for offline EN/RU dictation!`);
    } else {
      setStatusMessage(res.error || 'Failed to download Whisper model.');
    }
  }, [whisperModelKey, refreshWhisperStatus]);

  const handleDeleteWhisper = useCallback(async () => {
    await deleteWhisperModelAsync(whisperModelKey);
    await refreshWhisperStatus(whisperModelKey);
    setStatusMessage('Whisper model deleted.');
  }, [whisperModelKey, refreshWhisperStatus]);

  const handleDownloadGeminiNano = useCallback(async () => {
    setIsGeminiDownloading(true);
    setStatusMessage('Requesting Gemini Nano download via Android AICore...');
    const res = await downloadOnDeviceAiModelAsync();
    setIsGeminiDownloading(false);
    await refreshGeminiStatus();
    if (res.ok) {
      setStatusMessage('Gemini Nano is ready on device!');
    } else {
      setStatusMessage(res.reason || 'Gemini Nano download unavailable on this device.');
    }
  }, [refreshGeminiStatus]);

  const handleToggleMic = useCallback(async () => {
    // 1. Stopping active Whisper 16 kHz WAV capture -> transcribe locally
    if (isListening && speechEngine === 'whisper' && isWhisperRecordingRef.current) {
      isWhisperRecordingRef.current = false;
      if (whisperMeterSubRef.current) {
        whisperMeterSubRef.current.remove();
        whisperMeterSubRef.current = null;
      }
      setIsListening(false);
      setMeterLevel(0.15);
      setIsWhisperTranscribing(true);
      setStatusMessage('Transcribing offline with Whisper...');
      let capturedUri = null;
      try {
        const wavInfo = await stopVoiceNoteCapture();
        capturedUri = wavInfo?.uri || null;
        if (!capturedUri) {
          setStatusMessage('No audio recorded. Tap mic and speak clearly.');
          return;
        }
        const res = await transcribeAudioWithWhisperAsync(capturedUri, {
          modelKey: whisperModelKey,
          language: whisperLangMode,
        });
        if (res.ok && res.text) {
          const base = baseTextBeforeMicRef.current;
          setTranscript(base ? `${base} ${res.text}` : res.text);
          setSttElapsedMs(res.elapsedMs || 0);
          setOsDetectedLang(res.detectedLanguage || whisperLangMode);
          setStatusMessage('');
        } else {
          setStatusMessage(
            res.error === 'WHISPER_NATIVE_NOT_LINKED'
              ? 'Rebuild Android app once to link whisper.rn native bindings.'
              : (res.error || 'Whisper could not transcribe audio.')
          );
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

    // 2. Starting Whisper 16 kHz WAV capture
    if (speechEngine === 'whisper') {
      const st = await refreshWhisperStatus(whisperModelKey);
      if (!st.nativeAvailable) {
        setStatusMessage('Rebuild Android app once to link whisper.rn native bindings.');
        return;
      }
      if (!st.downloaded) {
        setStatusMessage(`Download the Whisper ${whisperModelKey} model below first (${WHISPER_MODELS[whisperModelKey]?.sizeLabel}).`);
        return;
      }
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
        setStatusMessage('Could not start 16 kHz audio capture for Whisper.');
      }
      return;
    }

    // 3. Starting OS SpeechRecognizer (OS Auto EN+RU or OS Manual)
    const primaryLocale = manualLang;
    const secondaryLocale =
      speechEngine === 'os_auto'
        ? (primaryLocale.startsWith('ru') ? 'en-US' : 'ru-RU')
        : '';

    const session = createStandaloneDictationSession({
      language: primaryLocale,
      secondaryLanguage: secondaryLocale,
      onTranscript: (evt) => {
        if (!evt) return;
        const spoken = String(evt.text || '').trim();
        if (spoken) {
          const base = baseTextBeforeMicRef.current;
          setTranscript(base ? `${base} ${spoken}` : spoken);
        }
        if (evt.detectedLanguage) setOsDetectedLang(evt.detectedLanguage);
        if (evt.elapsedMs) setSttElapsedMs(evt.elapsedMs);
      },
      onMetering: (level) => {
        setMeterLevel(Math.max(0.15, Math.min(1, Number(level) || 0.2)));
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
        setStatusMessage('Microphone permission denied. Please allow microphone access in Settings.');
      } else {
        setStatusMessage('Could not start speech recognition.');
      }
    }
  }, [
    isListening,
    speechEngine,
    stopDictation,
    transcript,
    manualLang,
    whisperModelKey,
    whisperLangMode,
    refreshWhisperStatus,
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

  const targetBoardObj = useMemo(() => {
    return boards.find((b) => b && String(b.id || b._id) === String(parsedResult?.targetBoardId));
  }, [boards, parsedResult]);

  const boardColor = getBoardColor(targetBoardObj || parsedResult?.targetBoardId || 'main', boards);
  const surfaceBg = colors.bgCard || (isDark ? '#1A1A22' : '#FFFFFF');
  const subtleBg = colors.surfaceContainerHigh || (isDark ? '#252532' : '#F3F2EE');
  const borderCol = colors.cardBorder || colors.borderColor || (isDark ? '#343446' : '#E2E0DA');

  const engineDiagLabel =
    parsedResult.engine === 'gemini_nano'
      ? 'Gemini Nano'
      : parsedResult.engine === 'rules_fallback'
      ? 'Rules (Fallback)'
      : 'Rules';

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
            <Text style={[styles.title, { color: colors.textPrimary }]}>Voice Create (EN / RU Lab)</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {parsedResult.mode === 'batch_list'
                ? `List Mode • ${parsedResult.targetBoardName}`
                : `Task Mode • ${parsedResult.targetBoardName}`}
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

        {/* Engine Switcher Lab (Speech × Parser) */}
        <View style={[styles.labBox, { backgroundColor: subtleBg, borderColor: borderCol }]}>
          <View style={styles.labRow}>
            <Text style={[styles.labLabel, { color: colors.textSecondary }]}>Speech:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
              {[
                { id: 'os_auto', label: 'OS Auto (EN+RU)' },
                { id: 'os_single', label: 'OS Manual' },
                { id: 'whisper', label: 'Whisper Local' },
              ].map((opt) => {
                const active = speechEngine === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    testID={`voice_speech_engine_${opt.id}`}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={`Select speech engine ${opt.label}`}
                    onPress={() => {
                      stopDictation({ cancelWhisper: true });
                      setSpeechEngine(opt.id);
                      setStatusMessage('');
                      if (opt.id === 'whisper') refreshWhisperStatus(whisperModelKey);
                    }}
                    style={[
                      styles.enginePill,
                      {
                        backgroundColor: active ? colors.primary : surfaceBg,
                        borderColor: active ? colors.primary : borderCol,
                      },
                    ]}
                  >
                    <Text style={[styles.enginePillText, { color: active ? '#FFFFFF' : colors.textPrimary }]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <View style={[styles.labRow, { marginTop: 6 }]}>
            <Text style={[styles.labLabel, { color: colors.textSecondary }]}>Parser:</Text>
            <View style={styles.pillRow}>
              {[
                { id: 'rules', label: 'Rules EN/RU' },
                { id: 'gemini_nano', label: 'Gemini Nano' },
              ].map((opt) => {
                const active = parserEngine === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    testID={`voice_parser_engine_${opt.id}`}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={`Select parser engine ${opt.label}`}
                    onPress={() => {
                      setParserEngine(opt.id);
                      setStatusMessage('');
                      if (opt.id === 'gemini_nano') refreshGeminiStatus();
                    }}
                    style={[
                      styles.enginePill,
                      {
                        backgroundColor: active ? colors.primary : surfaceBg,
                        borderColor: active ? colors.primary : borderCol,
                      },
                    ]}
                  >
                    <Text style={[styles.enginePillText, { color: active ? '#FFFFFF' : colors.textPrimary }]}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Part 3: On-Device Whisper Model Controls */}
          {speechEngine === 'whisper' && (
            <View style={[styles.subPanel, { borderTopColor: borderCol }]}>
              <View style={styles.subPanelRow}>
                <View style={styles.pillRow}>
                  {['base', 'tiny'].map((mk) => {
                    const sel = whisperModelKey === mk;
                    return (
                      <TouchableOpacity
                        key={mk}
                        testID={`whisper_model_select_${mk}`}
                        accessible={true}
                        accessibilityRole="button"
                        accessibilityLabel={`Select Whisper ${mk} model`}
                        onPress={() => {
                          setWhisperModelKey(mk);
                          refreshWhisperStatus(mk);
                        }}
                        style={[
                          styles.miniPill,
                          {
                            backgroundColor: sel ? `${colors.primary}25` : surfaceBg,
                            borderColor: sel ? colors.primary : borderCol,
                          },
                        ]}
                      >
                        <Text style={[styles.miniPillText, { color: sel ? colors.primary : colors.textSecondary }]}>
                          {mk === 'base' ? 'Base ~60MB' : 'Tiny ~32MB'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    testID="whisper_lang_cycle_btn"
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Cycle Whisper language mode"
                    onPress={() => {
                      setWhisperLangMode((prev) => (prev === 'auto' ? 'en' : prev === 'en' ? 'ru' : 'auto'));
                    }}
                    style={[styles.miniPill, { backgroundColor: surfaceBg, borderColor: borderCol }]}
                  >
                    <Text style={[styles.miniPillText, { color: colors.textPrimary }]}>
                      Lang: {whisperLangMode.toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                </View>

                {whisperDownloadPct !== null ? (
                  <Text style={[styles.miniPillText, { color: colors.primary }]}>
                    Downloading {whisperDownloadPct}%
                  </Text>
                ) : whisperStatus.downloaded ? (
                  <TouchableOpacity
                    testID="whisper_delete_model_btn"
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Delete downloaded Whisper model"
                    onPress={handleDeleteWhisper}
                    style={[styles.miniPill, { backgroundColor: '#EF444420', borderColor: '#EF4444' }]}
                  >
                    <Text style={[styles.miniPillText, { color: '#EF4444' }]}>Ready • Delete</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    testID="whisper_download_model_btn"
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Download Whisper model"
                    onPress={handleDownloadWhisper}
                    style={[styles.miniPill, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                  >
                    <Text style={[styles.miniPillText, { color: '#FFFFFF' }]}>Download</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}

          {/* Part 4: On-Device Gemini Nano (AICore) Controls */}
          {parserEngine === 'gemini_nano' && (
            <View style={[styles.subPanel, { borderTopColor: borderCol }]}>
              <View style={styles.subPanelRow}>
                <Text style={[styles.miniPillText, { color: geminiStatus.status === 'available' ? '#10B981' : colors.textSecondary, flex: 1 }]}>
                  {geminiStatus.status === 'available'
                    ? '● Gemini Nano Ready ($0 on-device)'
                    : geminiStatus.status === 'downloadable'
                    ? '● Gemini Nano available for AICore download'
                    : geminiStatus.status === 'downloading'
                    ? '● Gemini Nano downloading via Android AICore...'
                    : '● Device lacks AICore — auto-fallback to Rules EN/RU'}
                </Text>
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
                      {isGeminiDownloading ? 'Downloading...' : 'Download'}
                    </Text>
                  </TouchableOpacity>
                )}
                {geminiStatus.status === 'available' && Boolean(transcript.trim()) && (
                  <TouchableOpacity
                    testID="gemini_nano_reparse_btn"
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel="Re-parse transcript with Gemini Nano"
                    disabled={isAiParsing}
                    onPress={() => runGeminiNanoParse(transcript)}
                    style={[styles.miniPill, { backgroundColor: `${colors.primary}22`, borderColor: colors.primary }]}
                  >
                    <Text style={[styles.miniPillText, { color: colors.primary }]}>
                      {isAiParsing ? 'Parsing...' : 'Re-Parse'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}
        </View>

        {/* Mic + Language Controls + Editable Transcript */}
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
              <Text style={[styles.micHint, { color: isListening ? '#EF4444' : colors.textSecondary }]}>
                {isWhisperTranscribing
                  ? 'Whisper transcribing offline...'
                  : isListening
                  ? (speechEngine === 'whisper'
                    ? 'Recording 16kHz (Tap Stop to transcribe)...'
                    : speechEngine === 'os_auto'
                    ? 'Listening (Auto EN + RU)...'
                    : `Listening (${manualLang})...`)
                  : 'Tap mic or type/edit phrase'}
              </Text>
              {speechEngine !== 'whisper' && (
                <TouchableOpacity
                  testID="voice_create_lang_toggle"
                  accessible={true}
                  accessibilityRole="button"
                  accessibilityLabel="Switch primary dictation language between English and Russian"
                  onPress={() => {
                    setManualLang((prev) => (prev.startsWith('ru') ? 'en-US' : 'ru-RU'));
                  }}
                  style={[styles.langPill, { backgroundColor: subtleBg, borderColor: borderCol }]}
                >
                  <Text style={[styles.langPillText, { color: colors.textPrimary }]}>
                    {manualLang.startsWith('ru') ? 'RU ⇄ EN' : 'EN ⇄ RU'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <TextInput
              testID="voice_create_transcript_input"
              accessibilityLabel="Voice command transcript"
              value={transcript}
              onChangeText={(txt) => {
                setTranscript(txt);
                setRemovedTempIds({});
              }}
              placeholder="e.g. Task: buy milk, date 12/25/26, time 12:50 am, priority high"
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

        {/* Collapsible EN/RU Examples */}
        <View style={styles.examplesHeader}>
          <TouchableOpacity
            testID="voice_toggle_examples_btn"
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel="Toggle English and Russian voice examples"
            onPress={() => setShowExamples((v) => !v)}
          >
            <Text style={[styles.examplesToggleText, { color: colors.primary }]}>
              {showExamples ? 'Hide EN / RU examples ▴' : 'Try EN / RU pattern examples ▾'}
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
              <Text style={[styles.examplesToggleText, { color: colors.textSecondary }]}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>

        {showExamples && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.examplesRow}>
            {VOICE_EXAMPLES.map((ex, idx) => (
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
                Parsing with On-Device Gemini Nano...
              </Text>
            </View>
          ) : activeDraftTasks.length === 0 ? (
            <View style={[styles.emptyPreview, { backgroundColor: subtleBg, borderColor: borderCol }]}>
              <Text style={[styles.emptyPreviewText, { color: colors.textSecondary }]}>
                Speak a task or grocery list in English or Russian to see the live parsed preview here.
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
                              ? `${formatCurrency(unitPrice, itemCur)} ea • ${formatCurrency(lineTotal, itemCur)}`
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
                  <View style={[styles.metaChip, { backgroundColor: `${boardColor}22`, borderColor: boardColor }]}>
                    <View style={[styles.boardDot, { backgroundColor: boardColor }]} />
                    <Text style={[styles.metaChipText, { color: colors.textPrimary }]}>{item.boardName}</Text>
                  </View>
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
                  {item.priority && item.priority !== 'none' && (
                    <View
                      style={[
                        styles.metaChip,
                        {
                          backgroundColor: `${PRIORITY_COLORS[item.priority]}22`,
                          borderColor: PRIORITY_COLORS[item.priority],
                        },
                      ]}
                    >
                      <Text style={[styles.metaChipText, { color: PRIORITY_COLORS[item.priority] }]}>
                        ● {item.priority.toUpperCase()}
                      </Text>
                    </View>
                  )}
                  {item.isAlarm && (
                    <View style={[styles.metaChip, { backgroundColor: '#EF444422', borderColor: '#EF4444' }]}>
                      <Text style={[styles.metaChipText, { color: '#EF4444' }]}>⏰ Alarm</Text>
                    </View>
                  )}
                  {item.keepNotificationAllDay && (
                    <View style={[styles.metaChip, { backgroundColor: surfaceBg, borderColor: borderCol }]}>
                      <Text style={[styles.metaChipText, { color: colors.textPrimary }]}>📌 All Day</Text>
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

        {/* Diagnostics + Confirm Action */}
        <View style={styles.footerRow}>
          <Text style={[styles.diagText, { color: colors.textSecondary }]} numberOfLines={1}>
            {`${engineDiagLabel} • ${parsedResult.parseMs}ms • ${(osDetectedLang || parsedResult.detectedLang).toUpperCase()}${sttElapsedMs > 0 ? ` • STT ${(sttElapsedMs / 1000).toFixed(1)}s` : ''}`}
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
                ? `Create ${activeDraftTasks.length} items`
                : 'Create Task'}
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
  labBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  labRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  labLabel: {
    fontSize: 11,
    fontWeight: '700',
    width: 52,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  enginePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  enginePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  subPanel: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  subPanelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  miniPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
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
    width: 190,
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
    maxHeight: 200,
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
