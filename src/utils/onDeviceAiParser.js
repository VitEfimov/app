import dayjs from 'dayjs';
import {
  getOnDeviceAiStatusAsync,
  downloadOnDeviceAiModelAsync,
  generateOnDeviceAiTextAsync,
} from '../../modules/expo-task-alarm';
import { parseVoiceCommand, detectSpokenLanguage, cleanAndMergeBatchItems } from './voiceCommandParser';

export { getOnDeviceAiStatusAsync, downloadOnDeviceAiModelAsync };

export function buildGeminiNanoTaskPrompt(
  transcript,
  { boards = [], activeBoardId = 'main', now = new Date(), language = 'en', currencyCode = 'USD' } = {}
) {
  const nowDayjs = dayjs(now);
  const todayKey = nowDayjs.format('YYYY-MM-DD');
  const weekday = nowDayjs.format('dddd');
  const boardSummary = (Array.isArray(boards) ? boards : [])
    .filter((b) => b && (b.id || b._id))
    .slice(0, 12)
    .map((b) => `${String(b.id || b._id)}(${String(b.name || 'Board')},${String(b.type || 'standard')})`)
    .join(', ');

  return [
    'Extract tasks from this voice command in ANY language (English, Russian, Spanish, German, French, Italian, Chinese, Japanese, Korean, Hindi). Reply ONLY with valid JSON (no markdown, no explanation).',
    `Today: ${todayKey} (${weekday}). App language: ${language}. Default currency: ${currencyCode}. Active board: ${activeBoardId || 'main'}.`,
    `Boards: ${boardSummary || 'main(Main,standard)'}.`,
    'JSON schema:',
    '{"mode":"single_task"|"batch_list","targetBoardId":"string","tasks":[{"title":"string","boardId":"string","dateKey":"YYYY-MM-DD"|null,"time":"HH:mm"|null,"priority":"none"|"low"|"medium"|"high","isAlarm":false,"keepNotificationAllDay":false,"reminder":null|"At time of task"|"15 min before"|"1 hour before","repeatPreset":null|"every_day"|"every_week"|"every_month"|"every_year","itemQuantity":1,"itemPrice":null,"itemCurrency":null}]}',
    'Rules:',
    '- Preserve the original spoken language in each title, stripped of date/time/priority/price/board keywords and leading verbs ("add", "buy", "get", "добавь", "купи").',
    '- ALWAYS route to the best matching boardId from Boards! Recognize explicit board phrases ("to my Payments board" -> expenses/Payments board, "on my Work board" -> Work board) AND implicit shopping commands ("Buy milk, bread, eggs, two packs of coffee, and soap" -> grocery/shopping board with mode="batch_list").',
    '- For grocery/shopping/packing/quick_list commands or lists of items, set mode="batch_list" and split each item into its own object with numeric itemQuantity and unit itemPrice. Strip bare trailing price numbers from grocery titles (e.g. "Soap 12" -> {"title":"Soap","itemPrice":12}) and "of" after quantities ("two packs of coffee" -> {"title":"Coffee","itemQuantity":2}).',
    '- If a follow-up sentence states the price of an item already listed (e.g. "...and soap. Soap should be around twelve dollars."), attach itemPrice=12 to that existing Soap object — NEVER create a second Soap item.',
    '- NEVER create an item whose title is only a price ("$7", "$15"), an approximate price connector ("Round", "Around", "About", "Roughly", "Около", "Примерно"), or conversational filler ("at this grocery list", "what else?", "separately"). Always attach a following price/quantity to its preceding item (e.g. "Toys. Round $30." -> [{"title":"Toys","itemQuantity":1,"itemPrice":30,"itemCurrency":"USD"}]).',
    '- If the speaker starts an item without a price and immediately refines or corrects it (e.g. "Add milk, organic milk $15"), keep ONLY the refined item ([{"title":"Organic milk","itemQuantity":1,"itemPrice":15,"itemCurrency":"USD"}]).',
    '- For simple_list/quick_list boards, set dateKey to null.',
    '- If multiple unrelated tasks are spoken in one sentence, include all of them in tasks with each task assigned to its best matching boardId.',
    `Command: ${JSON.stringify(String(transcript || '').trim())}`,
  ].join('\n');
}

export function extractJsonFromAiResponse(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  let clean = rawText.trim();
  clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const firstBrace = clean.indexOf('{');
  const lastBrace = clean.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;
  const candidate = clean.slice(firstBrace, lastBrace + 1);
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

export function normalizeAiParsedResult(
  jsonObj,
  rawText,
  { boards = [], activeBoardId = 'main', now = new Date(), elapsedMs = 0 } = {}
) {
  if (!jsonObj || !Array.isArray(jsonObj.tasks) || jsonObj.tasks.length === 0) {
    return null;
  }

  const todayKey = dayjs(now).format('YYYY-MM-DD');
  const boardList = Array.isArray(boards) ? boards : [];
  const findBoard = (id) =>
    boardList.find((b) => b && (String(b.id) === String(id) || String(b._id) === String(id))) ||
    boardList.find((b) => b && (String(b.id) === String(activeBoardId) || String(b._id) === String(activeBoardId))) ||
    boardList[0] ||
    { id: 'main', name: 'Main', type: 'standard' };

  const defaultBoard = findBoard(jsonObj.targetBoardId || activeBoardId);
  const validPriorities = new Set(['none', 'low', 'medium', 'high']);
  const validRepeats = new Set(['every_day', 'every_week', 'every_month', 'every_year']);

  const normalizedTasks = [];
  for (let i = 0; i < jsonObj.tasks.length; i++) {
    const raw = jsonObj.tasks[i];
    if (!raw || typeof raw !== 'object') continue;
    const title = String(raw.title || raw.taskname || '').trim();
    if (!title) continue;

    const taskBoard = findBoard(raw.boardId || jsonObj.targetBoardId || activeBoardId);
    const bId = String(taskBoard.id || taskBoard._id || 'main');
    const bName = String(taskBoard.name || 'Main');
    const bType = String(taskBoard.type || 'standard').toLowerCase();
    const isQuickList = bType === 'simple_list' || bType === 'quick_list';
    const isGrocery = bType === 'grocery' || bType === 'shopping';

    const rawDate = raw.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(String(raw.dateKey).trim())
      ? String(raw.dateKey).trim()
      : null;
    const rawTime = raw.time && /^\d{2}:\d{2}$/.test(String(raw.time).trim())
      ? String(raw.time).trim()
      : null;
    const rawPrio = String(raw.priority || 'none').toLowerCase();
    const priority = validPriorities.has(rawPrio) ? rawPrio : 'none';
    const rawRep = raw.repeatPreset ? String(raw.repeatPreset).toLowerCase() : null;
    const repeatPreset = rawRep && validRepeats.has(rawRep) ? rawRep : null;

    const numPrice = Number(raw.itemPrice);
    const itemPrice = Number.isFinite(numPrice) && numPrice > 0 ? numPrice : undefined;
    const itemCurrency = raw.itemCurrency ? String(raw.itemCurrency).toUpperCase().slice(0, 4) : undefined;
    const numQty = Number(raw.itemQuantity);
    const itemQuantity = isGrocery
      ? (Number.isFinite(numQty) && numQty >= 1 ? Math.round(numQty) : 1)
      : undefined;

    normalizedTasks.push({
      tempId: `ai_task_${i}_${Date.now()}`,
      title,
      dateKey: isQuickList ? null : (rawDate || todayKey),
      time: isQuickList ? null : rawTime,
      priority: isQuickList ? 'none' : priority,
      isAlarm: Boolean(!isQuickList && raw.isAlarm),
      keepNotificationAllDay: Boolean(!isQuickList && raw.keepNotificationAllDay),
      reminder: isQuickList ? 'None' : (raw.reminder ? String(raw.reminder) : null),
      repeatPreset: isQuickList ? null : repeatPreset,
      itemQuantity,
      itemPrice,
      itemCurrency,
      boardId: bId,
      boardName: bName,
      boardType: bType,
      isQuickListItem: isQuickList,
    });
  }

  if (normalizedTasks.length === 0) return null;

  const isBatchOrPrice =
    jsonObj.mode === 'batch_list' ||
    normalizedTasks.length > 1 ||
    normalizedTasks.some((t) => t.boardType === 'grocery' || t.boardType === 'shopping');
  const finalTasks = isBatchOrPrice
    ? cleanAndMergeBatchItems(normalizedTasks, defaultBoard.type)
    : normalizedTasks;

  if (finalTasks.length === 0) return null;

  const finalMode =
    jsonObj.mode === 'batch_list' || finalTasks.length > 1 ? 'batch_list' : 'single_task';
  const primaryBoard = findBoard(jsonObj.targetBoardId || finalTasks[0].boardId);

  return {
    engine: 'gemini_nano',
    parseMs: Math.max(1, Math.round(Number(elapsedMs) || 1)),
    detectedLang: detectSpokenLanguage(rawText),
    mode: finalMode,
    targetBoardId: String(primaryBoard.id || primaryBoard._id || 'main'),
    targetBoardName: String(primaryBoard.name || 'Main'),
    targetBoardType: String(primaryBoard.type || 'standard').toLowerCase(),
    tasks: finalTasks,
    rawText: String(rawText || '').trim(),
    fallbackReason: '',
  };
}

/**
 * Parses a voice command with On-Device Gemini Nano (Android AICore / ML Kit GenAI Prompt API).
 * Automatically falls back to the instant EN/RU Rule-Based Parser if Gemini Nano is unavailable,
 * times out, or produces invalid JSON.
 */
export async function parseVoiceWithOnDeviceAiAsync(rawText, options = {}) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return parseVoiceCommand('', options);
  }

  const prompt = buildGeminiNanoTaskPrompt(trimmed, options);
  const aiRes = await generateOnDeviceAiTextAsync(prompt, options.timeoutMs || 6000);

  if (aiRes && aiRes.ok && aiRes.text) {
    const jsonObj = extractJsonFromAiResponse(aiRes.text);
    const normalized = normalizeAiParsedResult(jsonObj, trimmed, {
      ...options,
      elapsedMs: aiRes.elapsedMs,
    });
    if (normalized) {
      return normalized;
    }
  }

  const fallback = parseVoiceCommand(trimmed, options);
  return {
    ...fallback,
    engine: 'rules_fallback',
    fallbackReason: aiRes?.reason || 'Gemini Nano unavailable on this device',
  };
}
