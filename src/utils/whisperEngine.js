import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';

export const WHISPER_MODELS = {
  base: {
    key: 'base',
    fileName: 'ggml-base-q5_1.bin',
    label: 'Whisper Base (EN + RU)',
    sizeLabel: '~60 MB',
    minValidBytes: 25 * 1024 * 1024,
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin',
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
 * Lazily initializes Whisper, transcribes a 16 kHz mono WAV clip with automatic EN/RU detection,
 * and IMMEDIATELY releases the native Whisper context so idle RAM returns to 0 MB.
 */
export async function transcribeAudioWithWhisperAsync(
  audioUri,
  {
    modelKey = 'base',
    language = 'auto',
    initialPrompt = 'Task, date, time, priority, grocery list, milk, water, packs, dollars. Задача, дата, время, приоритет, список покупок, молоко, вода, пачки, доллара.',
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

  let ctx = null;
  try {
    ctx = await whisperMod.initWhisper({
      filePath: cleanModelPath,
    });
    const { promise } = ctx.transcribe(cleanAudioPath, {
      language: language || 'auto',
      prompt: initialPrompt,
      maxThreads: 4,
      beamSize: 1,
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
