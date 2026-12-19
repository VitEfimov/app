import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';

export const WHISPER_MODELS = {
  base: {
    key: 'base',
    fileName: 'ggml-base-q5_1.bin',
    label: 'Whisper Base (Multilingual)',
    sizeLabel: '~60 MB',
    minValidBytes: 25 * 1024 * 1024,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin',
  },
  small: {
    key: 'small',
    fileName: 'ggml-small-q5_1.bin',
    label: 'Whisper Small (Best Accuracy)',
    sizeLabel: '~190 MB',
    minValidBytes: 90 * 1024 * 1024,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin',
  },
  tiny: {
    key: 'tiny',
    fileName: 'ggml-tiny-q5_1.bin',
    label: 'Whisper Tiny (Fastest)',
    sizeLabel: '~32 MB',
    minValidBytes: 15 * 1024 * 1024,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin',
  },
};

export const SUPPORTED_VOICE_LANGUAGES = [
  { code: 'auto', bcp47: '', short: 'AUTO', label: 'Auto (All 10)' },
  { code: 'en', bcp47: 'en-US', short: 'EN', label: 'English' },
  { code: 'ru', bcp47: 'ru-RU', short: 'RU', label: 'Русский' },
  { code: 'es', bcp47: 'es-ES', short: 'ES', label: 'Español' },
  { code: 'de', bcp47: 'de-DE', short: 'DE', label: 'Deutsch' },
  { code: 'fr', bcp47: 'fr-FR', short: 'FR', label: 'Français' },
  { code: 'it', bcp47: 'it-IT', short: 'IT', label: 'Italiano' },
  { code: 'zh', bcp47: 'zh-CN', short: 'ZH', label: '中文' },
  { code: 'ja', bcp47: 'ja-JP', short: 'JA', label: '日本語' },
  { code: 'ko', bcp47: 'ko-KR', short: 'KO', label: '한국어' },
  { code: 'hi', bcp47: 'hi-IN', short: 'HI', label: 'हिन्दी' },
];

const WHISPER_PROMPT_HINTS = {
  en: 'Task, date, time, priority, alarm, grocery list, milk, water, packs, dollars.',
  ru: 'Задача, дата, время, приоритет, будильник, список покупок, молоко, вода, пачки, доллара.',
  es: 'Tarea, fecha, hora, prioridad, alarma, lista de compras, leche, agua, paquetes, dólares.',
  de: 'Aufgabe, Datum, Uhrzeit, Priorität, Wecker, Einkaufsliste, Milch, Wasser, Packungen, Euro.',
  fr: 'Tâche, date, heure, priorité, alarme, liste de courses, lait, eau, paquets, euros.',
  it: 'Attività, data, ora, priorità, sveglia, lista della spesa, latte, acqua, confezioni, euro.',
  zh: '任务，日期，时间，优先级，闹钟，购物清单，牛奶，水，包，元。',
  ja: 'タスク、日付、時間、優先度、アラーム、買い物リスト、牛乳、水、パック、円。',
  ko: '할 일, 날짜, 시간, 우선순위, 알람, 장보기 목록, 우유, 물, 팩, 원.',
  hi: 'कार्य, तारीख, समय, प्राथमिकता, अलार्म, किराना सूची, दूध, पानी, पैक, रुपये।',
};

const WHISPER_GROCERY_HINTS = {
  en: 'Grocery shopping list items with prices: organic milk $15, soap $12, toys around $30, artichokes $10, avocados, bread, eggs, cheese, apples, chicken, vegetables, fruit, water, coffee, wine, meat.',
  ru: 'Список покупок с ценами: молоко 15, органическое молоко, мыло 12, игрушки около 30, артишоки 10, авокадо, хлеб, яйца, сыр, яблоки, курица, овощи, фрукты, вода, кофе, вино, мясо.',
};

export function normalizeBaseLang(langCode) {
  const base = String(langCode || 'en').trim().toLowerCase().split(/[-_]/)[0];
  return WHISPER_PROMPT_HINTS[base] ? base : 'en';
}

export function resolveBcp47ForLang(langCode) {
  const base = normalizeBaseLang(langCode);
  const found = SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === base);
  return found?.bcp47 || 'en-US';
}

export function buildWhisperInitialPrompt(primaryLanguage = 'en', secondaryLanguage = '', boardType = '') {
  const p = normalizeBaseLang(primaryLanguage);
  const s = secondaryLanguage ? normalizeBaseLang(secondaryLanguage) : '';
  const parts = [WHISPER_PROMPT_HINTS[p]];
  if (s && s !== p) {
    parts.push(WHISPER_PROMPT_HINTS[s]);
  }
  const normalizedType = String(boardType || '').toLowerCase();
  if (normalizedType === 'grocery' || normalizedType === 'shopping') {
    if (WHISPER_GROCERY_HINTS[p]) parts.push(WHISPER_GROCERY_HINTS[p]);
    if (s && s !== p && WHISPER_GROCERY_HINTS[s]) parts.push(WHISPER_GROCERY_HINTS[s]);
  }
  return parts.join(' ');
}

export function getWhisperModelDir() {
  const base = FileSystem?.documentDirectory || '';
  return `${base}whisper_models/`;
}

export function getWhisperModelPath(modelKey = 'base') {
  const meta = WHISPER_MODELS[modelKey] || WHISPER_MODELS.base;
  return `${getWhisperModelDir()}${meta.fileName}`;
}

function getWhisperRnModule() {
  if (Platform.OS === 'web') return null;
  try {
    const mod = require('whisper.rn');
    if (mod && typeof mod.initWhisper === 'function') {
      return mod;
    }
  } catch (_) {}
  return null;
}

export function isWhisperNativeAvailable() {
  return Boolean(getWhisperRnModule());
}

export async function getWhisperModelStatusAsync(modelKey = 'base') {
  const meta = WHISPER_MODELS[modelKey] || WHISPER_MODELS.base;
  if (Platform.OS === 'web') {
    return {
      modelKey: meta.key,
      nativeAvailable: false,
      downloaded: false,
      sizeBytes: 0,
      path: '',
      meta,
    };
  }
  const path = getWhisperModelPath(meta.key);
  try {
    const info = await FileSystem.getInfoAsync(path);
    const sizeBytes = info?.exists ? Number(info.size) || 0 : 0;
    const downloaded = Boolean(info?.exists && sizeBytes >= meta.minValidBytes);
    return {
      modelKey: meta.key,
      nativeAvailable: isWhisperNativeAvailable(),
      downloaded,
      sizeBytes,
      path,
      meta,
    };
  } catch (_) {
    return {
      modelKey: meta.key,
      nativeAvailable: isWhisperNativeAvailable(),
      downloaded: false,
      sizeBytes: 0,
      path,
      meta,
    };
  }
}

export async function downloadWhisperModelAsync(modelKey = 'base', onProgress = null) {
  const meta = WHISPER_MODELS[modelKey] || WHISPER_MODELS.base;
  if (Platform.OS === 'web') {
    return { ok: false, error: 'Whisper on-device models are supported on mobile builds only.' };
  }

  const dir = getWhisperModelDir();
  const finalPath = getWhisperModelPath(meta.key);
  const partPath = `${finalPath}.part`;

  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    await FileSystem.deleteAsync(partPath, { idempotent: true });

    const downloadResumable = FileSystem.createDownloadResumable(
      meta.url,
      partPath,
      {},
      (dp) => {
        if (typeof onProgress === 'function' && dp && dp.totalBytesExpectedToWrite > 0) {
          const pct = Math.max(
            0,
            Math.min(100, Math.round((dp.totalBytesWritten / dp.totalBytesExpectedToWrite) * 100))
          );
          onProgress(pct, dp.totalBytesWritten, dp.totalBytesExpectedToWrite);
        }
      }
    );

    const res = await downloadResumable.downloadAsync();
    if (!res || !res.uri) {
      await FileSystem.deleteAsync(partPath, { idempotent: true });
      return { ok: false, error: 'Download interrupted.' };
    }

    const info = await FileSystem.getInfoAsync(partPath);
    if (!info?.exists || (Number(info.size) || 0) < meta.minValidBytes) {
      await FileSystem.deleteAsync(partPath, { idempotent: true });
      return { ok: false, error: 'Downloaded model file was incomplete.' };
    }

    await FileSystem.deleteAsync(finalPath, { idempotent: true });
    await FileSystem.moveAsync({ from: partPath, to: finalPath });
    return { ok: true, path: finalPath, sizeBytes: Number(info.size) || 0 };
  } catch (err) {
    try {
      await FileSystem.deleteAsync(partPath, { idempotent: true });
    } catch (_) {}
    return { ok: false, error: err?.message || 'Failed to download Whisper model.' };
  }
}

export async function deleteWhisperModelAsync(modelKey = 'base') {
  if (Platform.OS === 'web') return true;
  const finalPath = getWhisperModelPath(modelKey);
  try {
    await FileSystem.deleteAsync(finalPath, { idempotent: true });
    await FileSystem.deleteAsync(`${finalPath}.part`, { idempotent: true });
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Lazily initializes Whisper, transcribes a 16 kHz mono WAV clip across all 10 supported languages
 * (with automatic language detection when language === 'auto'), and IMMEDIATELY releases the native
 * Whisper context so idle RAM returns to 0 MB.
 */
export async function transcribeAudioWithWhisperAsync(
  audioUri,
  {
    modelKey = 'base',
    language = 'auto',
    primaryLanguage = 'en',
    secondaryLanguage = '',
    boardType = '',
    initialPrompt = null,
  } = {}
) {
  const startedAt = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const whisperMod = getWhisperRnModule();
  if (!whisperMod) {
    return {
      ok: false,
      text: '',
      elapsedMs: 0,
      error: 'WHISPER_NATIVE_NOT_LINKED',
    };
  }

  const status = await getWhisperModelStatusAsync(modelKey);
  if (!status.downloaded) {
    return {
      ok: false,
      text: '',
      elapsedMs: 0,
      error: 'WHISPER_MODEL_NOT_DOWNLOADED',
    };
  }

  const cleanAudioPath = String(audioUri || '').replace(/^file:\/\//, '');
  const cleanModelPath = String(status.path || '').replace(/^file:\/\//, '');
  if (!cleanAudioPath) {
    return { ok: false, text: '', elapsedMs: 0, error: 'INVALID_AUDIO_URI' };
  }

  const effectivePrompt =
    initialPrompt || buildWhisperInitialPrompt(primaryLanguage, secondaryLanguage, boardType);

  let ctx = null;
  try {
    ctx = await whisperMod.initWhisper({
      filePath: cleanModelPath,
    });
    const { promise } = ctx.transcribe(cleanAudioPath, {
      language: language || 'auto',
      prompt: effectivePrompt,
      maxThreads: 4,
      beamSize: 3,
      bestOf: 2,
      temperature: 0.0,
    });
    const res = await promise;
    const rawText = String(res?.result || '').replace(/\[[^\]]*\]/g, ' ').replace(/\s{2,}/g, ' ').trim();
    const elapsedMs = Math.round(
      (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - startedAt
    );
    return {
      ok: true,
      text: rawText,
      elapsedMs,
      detectedLanguage: res?.language || language || 'auto',
    };
  } catch (err) {
    const elapsedMs = Math.round(
      (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - startedAt
    );
    return {
      ok: false,
      text: '',
      elapsedMs,
      error: err?.message || 'WHISPER_TRANSCRIBE_FAILED',
    };
  } finally {
    if (ctx && typeof ctx.release === 'function') {
      try {
        await ctx.release();
      } catch (_) {}
    }
  }
}
