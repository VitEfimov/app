import { requireNativeModule, requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

const ExpoTaskAlarm = (() => {
  if (Platform.OS === 'web') return null;
  try {
    if (typeof requireOptionalNativeModule === 'function') {
      return requireOptionalNativeModule('ExpoTaskAlarm');
    }
    return requireNativeModule('ExpoTaskAlarm');
  } catch (e) {
    console.warn('ExpoTaskAlarm native module unavailable:', e);
    return null;
  }
})();

export async function scheduleExactAlarm(
  taskId: string,
  taskName: string,
  triggerTimeMillis: number,
  soundName: string,
  presentationStyle?: string,
  keepNotificationAllDay?: boolean,
  channelId?: string,
  boardName?: string
): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.scheduleExactAlarm !== 'function') return false;
  try {
    return await ExpoTaskAlarm.scheduleExactAlarm(
      taskId,
      taskName,
      triggerTimeMillis,
      soundName,
      presentationStyle || 'adaptive',
      !!keepNotificationAllDay,
      channelId || '',
      boardName || ''
    );
  } catch (e) {
    try {
      return await ExpoTaskAlarm.scheduleExactAlarm(
        taskId,
        taskName,
        triggerTimeMillis,
        soundName,
        presentationStyle || 'adaptive',
        !!keepNotificationAllDay,
        channelId || ''
      );
    } catch (fallbackErr) {
      console.warn('scheduleExactAlarm failed:', fallbackErr);
      return false;
    }
  }
}

export function getSavedThemeMode(): string | null {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.getSavedThemeMode !== 'function') return null;
  try {
    return ExpoTaskAlarm.getSavedThemeMode();
  } catch (e) {
    return null;
  }
}

export function setSavedThemeMode(mode: string): boolean {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.setSavedThemeMode !== 'function') return false;
  try {
    return ExpoTaskAlarm.setSavedThemeMode(mode);
  } catch (e) {
    return false;
  }
}

export function getSavedAppLanguage(): string {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.getSavedAppLanguage !== 'function') return 'en';
  try {
    return ExpoTaskAlarm.getSavedAppLanguage() || 'en';
  } catch (e) {
    return 'en';
  }
}

export function setSavedAppLanguage(langCode: string): boolean {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.setSavedAppLanguage !== 'function') return false;
  try {
    return Boolean(ExpoTaskAlarm.setSavedAppLanguage(langCode));
  } catch (e) {
    return false;
  }
}

export function setSavedAndroidAutoMute(enabled: boolean): boolean {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.setSavedAndroidAutoMute !== 'function') return false;
  try {
    return ExpoTaskAlarm.setSavedAndroidAutoMute(!!enabled);
  } catch (e) {
    return false;
  }
}

export function duckAudioForNotification(soundName?: string): boolean {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.duckAudioForNotification !== 'function') return false;
  try {
    return ExpoTaskAlarm.duckAudioForNotification(soundName || '');
  } catch (e) {
    try {
      return ExpoTaskAlarm.duckAudioForNotification();
    } catch (fallbackErr) {
      return false;
    }
  }
}

export function getSystemMemoryMetrics(): Record<string, any> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.getSystemMemoryMetrics !== 'function') return {};
  try {
    return ExpoTaskAlarm.getSystemMemoryMetrics() || {};
  } catch (e) {
    return {};
  }
}

export function getNativeCrashLogs(): any[] {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.getNativeCrashLogs !== 'function') return [];
  try {
    const raw = ExpoTaskAlarm.getNativeCrashLogs();
    if (typeof raw === 'string') return JSON.parse(raw);
    if (Array.isArray(raw)) return raw;
    return [];
  } catch (e) {
    return [];
  }
}

export function clearNativeCrashLogs(): boolean {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.clearNativeCrashLogs !== 'function') return false;
  try {
    return ExpoTaskAlarm.clearNativeCrashLogs();
  } catch (e) {
    return false;
  }
}

export function initNativeCrashHandler(): boolean {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.initNativeCrashHandler !== 'function') return false;
  try {
    return ExpoTaskAlarm.initNativeCrashHandler();
  } catch (e) {
    return false;
  }
}

export async function isCarConnected(): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.isCarConnected !== 'function') return false;
  try {
    return await ExpoTaskAlarm.isCarConnected();
  } catch (e) {
    return false;
  }
}

export async function getAlarmSystemDiagnostics(): Promise<Record<string, any>> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.getAlarmSystemDiagnostics !== 'function') return {};
  try {
    return await ExpoTaskAlarm.getAlarmSystemDiagnostics();
  } catch (e) {
    console.warn('getAlarmSystemDiagnostics failed:', e);
    return {};
  }
}

export async function openExactAlarmSettings(): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.openExactAlarmSettings !== 'function') return false;
  try {
    return await ExpoTaskAlarm.openExactAlarmSettings();
  } catch (e) {
    return false;
  }
}

export async function openBatteryOptimizationSettings(): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.openBatteryOptimizationSettings !== 'function') return false;
  try {
    return await ExpoTaskAlarm.openBatteryOptimizationSettings();
  } catch (e) {
    return false;
  }
}

export async function openOverlaySettings(): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.openOverlaySettings !== 'function') return false;
  try {
    return await ExpoTaskAlarm.openOverlaySettings();
  } catch (e) {
    return false;
  }
}

export async function cancelAlarm(taskId: string): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.cancelAlarm !== 'function') return false;
  try {
    return await ExpoTaskAlarm.cancelAlarm(taskId);
  } catch (e) {
    console.warn('cancelAlarm failed:', e);
    return false;
  }
}

export async function schedulePomodoroAlarm(
  id: string,
  title: string,
  body: string,
  triggerTimeMillis: number,
  channelId: string
): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.schedulePomodoroAlarm !== 'function') return false;
  try {
    return await ExpoTaskAlarm.schedulePomodoroAlarm(id, title, body, triggerTimeMillis, channelId);
  } catch (e) {
    console.warn('schedulePomodoroAlarm failed:', e);
    return false;
  }
}

export async function cancelPomodoroAlarm(id: string): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.cancelPomodoroAlarm !== 'function') return false;
  try {
    return await ExpoTaskAlarm.cancelPomodoroAlarm(id);
  } catch (e) {
    console.warn('cancelPomodoroAlarm failed:', e);
    return false;
  }
}

export async function takePhotoAsync(): Promise<string | null> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.takePhotoAsync !== 'function') return null;
  try {
    return await ExpoTaskAlarm.takePhotoAsync();
  } catch (e) {
    console.warn('takePhotoAsync failed:', e);
    return null;
  }
}

export async function shareTaskAsync(text: string, uris: string[]): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.shareTaskAsync !== 'function') return false;
  try {
    return await ExpoTaskAlarm.shareTaskAsync(text, uris);
  } catch (e) {
    console.warn('shareTaskAsync failed:', e);
    return false;
  }
}

export async function openDocumentAsync(uri: string, mimeType: string | null = null): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.openDocumentAsync !== 'function') return false;
  try {
    return await ExpoTaskAlarm.openDocumentAsync(uri, mimeType);
  } catch (e) {
    console.warn('openDocumentAsync failed:', e);
    return false;
  }
}

export async function setScreenSecurityAsync(enabled: boolean): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.setScreenSecurityAsync !== 'function') return false;
  try {
    return await ExpoTaskAlarm.setScreenSecurityAsync(enabled);
  } catch (e) {
    console.warn('setScreenSecurityAsync failed:', e);
    return false;
  }
}

export async function isScreenSecurityEnabled(): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.isScreenSecurityEnabled !== 'function') return false;
  try {
    return await ExpoTaskAlarm.isScreenSecurityEnabled();
  } catch (e) {
    return false;
  }
}

export function hasNativeVoiceNoteCapture(): boolean {
  return Boolean(ExpoTaskAlarm && typeof ExpoTaskAlarm.startVoiceNoteCapture === 'function');
}

export async function startVoiceNoteCapture(languageTag?: string, sampleRate?: number): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.startVoiceNoteCapture !== 'function') return false;
  try {
    return await ExpoTaskAlarm.startVoiceNoteCapture(languageTag || null, sampleRate || null);
  } catch (e) {
    console.warn('startVoiceNoteCapture failed:', e);
    return false;
  }
}

export async function getOnDeviceAiStatusAsync(): Promise<{ status: string; reason?: string }> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.getOnDeviceAiStatus !== 'function') {
    return { status: 'unavailable', reason: 'Native module not linked' };
  }
  try {
    const res = await ExpoTaskAlarm.getOnDeviceAiStatus();
    return res && typeof res === 'object' ? res : { status: 'unavailable' };
  } catch (e: any) {
    return { status: 'unavailable', reason: e?.message || 'Status check failed' };
  }
}

export async function downloadOnDeviceAiModelAsync(): Promise<{ ok: boolean; status: string; reason?: string }> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.downloadOnDeviceAiModel !== 'function') {
    return { ok: false, status: 'unavailable', reason: 'Native module not linked' };
  }
  try {
    const res = await ExpoTaskAlarm.downloadOnDeviceAiModel();
    return res && typeof res === 'object' ? res : { ok: false, status: 'unavailable' };
  } catch (e: any) {
    return { ok: false, status: 'unavailable', reason: e?.message || 'Download failed' };
  }
}

export async function generateOnDeviceAiTextAsync(
  prompt: string,
  timeoutMs = 5000
): Promise<{ ok: boolean; text: string; elapsedMs: number; status: string; reason?: string }> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.generateOnDeviceAiText !== 'function') {
    return { ok: false, text: '', elapsedMs: 0, status: 'unavailable', reason: 'Native module not linked' };
  }
  try {
    const res = await ExpoTaskAlarm.generateOnDeviceAiText(prompt, timeoutMs);
    return res && typeof res === 'object'
      ? res
      : { ok: false, text: '', elapsedMs: 0, status: 'unavailable' };
  } catch (e: any) {
    return { ok: false, text: '', elapsedMs: 0, status: 'unavailable', reason: e?.message || 'Generation failed' };
  }
}

export async function pauseVoiceNoteCapture(): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.pauseVoiceNoteCapture !== 'function') return false;
  try {
    return await ExpoTaskAlarm.pauseVoiceNoteCapture();
  } catch (e) {
    return false;
  }
}

export async function resumeVoiceNoteCapture(): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.resumeVoiceNoteCapture !== 'function') return false;
  try {
    return await ExpoTaskAlarm.resumeVoiceNoteCapture();
  } catch (e) {
    return false;
  }
}

export async function stopVoiceNoteCapture(): Promise<Record<string, any> | null> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.stopVoiceNoteCapture !== 'function') return null;
  try {
    return await ExpoTaskAlarm.stopVoiceNoteCapture();
  } catch (e) {
    console.warn('stopVoiceNoteCapture failed:', e);
    return null;
  }
}

export async function cancelVoiceNoteCapture(): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.cancelVoiceNoteCapture !== 'function') return false;
  try {
    return await ExpoTaskAlarm.cancelVoiceNoteCapture();
  } catch (e) {
    return false;
  }
}

export async function isOnDeviceSpeechAvailableAsync(): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.isOnDeviceSpeechAvailable !== 'function') return false;
  try {
    return Boolean(await ExpoTaskAlarm.isOnDeviceSpeechAvailable());
  } catch (_) {
    return false;
  }
}

export async function startSpeechRecognition(
  languageTag?: string,
  secondaryLanguageTag?: string,
  offlineOnly: boolean = false
): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.startSpeechRecognition !== 'function') return false;
  try {
    return await ExpoTaskAlarm.startSpeechRecognition(languageTag || null, secondaryLanguageTag || null, offlineOnly);
  } catch (e) {
    try {
      return await ExpoTaskAlarm.startSpeechRecognition(languageTag || null, secondaryLanguageTag || null);
    } catch (_) {
      try {
        return await ExpoTaskAlarm.startSpeechRecognition(languageTag || null);
      } catch (__) {
        return false;
      }
    }
  }
}

export async function stopSpeechRecognition(): Promise<string> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.stopSpeechRecognition !== 'function') return '';
  try {
    return (await ExpoTaskAlarm.stopSpeechRecognition()) || '';
  } catch (e) {
    return '';
  }
}

export function addVoiceNoteListener(listener: (event: Record<string, any>) => void): { remove: () => void } {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.addListener !== 'function') {
    return { remove: () => {} };
  }
  try {
    return ExpoTaskAlarm.addListener('onVoiceNoteEvent', listener);
  } catch (e) {
    return { remove: () => {} };
  }
}

export function syncWidgetData(jsonPayload: string): boolean {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.syncWidgetData !== 'function') return false;
  try {
    return Boolean(ExpoTaskAlarm.syncWidgetData(jsonPayload));
  } catch (e) {
    return false;
  }
}

export function getPendingWidgetActions(): any[] {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.getPendingWidgetActions !== 'function') return [];
  try {
    const raw = ExpoTaskAlarm.getPendingWidgetActions();
    if (typeof raw === 'string') return JSON.parse(raw);
    if (Array.isArray(raw)) return raw;
    return [];
  } catch (e) {
    return [];
  }
}

export function clearPendingWidgetActions(): boolean {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.clearPendingWidgetActions !== 'function') return false;
  try {
    return Boolean(ExpoTaskAlarm.clearPendingWidgetActions());
  } catch (e) {
    return false;
  }
}

export function getPendingWidgetLaunchAction(): Record<string, any> | null {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.getPendingWidgetLaunchAction !== 'function') return null;
  try {
    const raw = ExpoTaskAlarm.getPendingWidgetLaunchAction();
    if (!raw) return null;
    if (typeof raw === 'string') return JSON.parse(raw);
    if (typeof raw === 'object') return raw;
    return null;
  } catch (e) {
    return null;
  }
}

export function getActiveWidgetCounts(): Record<string, number> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.getActiveWidgetCounts !== 'function') {
    return { schedule: 0, month: 0, compact: 0, total: 0 };
  }
  try {
    return ExpoTaskAlarm.getActiveWidgetCounts() || { schedule: 0, month: 0, compact: 0, total: 0 };
  } catch (e) {
    return { schedule: 0, month: 0, compact: 0, total: 0 };
  }
}

export async function requestPinWidget(widgetType: 'schedule' | 'month' | 'compact' = 'schedule'): Promise<boolean> {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.requestPinWidget !== 'function') return false;
  try {
    return Boolean(await ExpoTaskAlarm.requestPinWidget(widgetType));
  } catch (e) {
    return false;
  }
}

export function addWidgetActionListener(listener: (event: Record<string, any>) => void): { remove: () => void } {
  if (!ExpoTaskAlarm || typeof ExpoTaskAlarm.addListener !== 'function') {
    return { remove: () => {} };
  }
  try {
    return ExpoTaskAlarm.addListener('onWidgetAction', listener);
  } catch (e) {
    return { remove: () => {} };
  }
}


