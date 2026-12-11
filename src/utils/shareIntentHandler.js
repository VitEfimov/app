import dayjs from 'dayjs';
import { sanitizeIncomingShareIntent } from './securitySanitizer.js';
import { parseSharedTasks } from './taskShareParser.js';

const IMAGE_EXT_REGEX = /\.(?:jpg|jpeg|png|gif|webp|heic|heif|bmp|svg)$/i;
const AUDIO_EXT_REGEX = /\.(?:mp3|m4a|wav|ogg|aac|flac|opus|amr)$/i;
const VIDEO_EXT_REGEX = /\.(?:mp4|mov|mkv|webm|avi|3gp|m4v)$/i;

/**
 * Classifies a shared file into one of TaskDetailsModal's supported attachment types:
 * 'image' | 'audio' | 'video' | 'file'
 */
export function classifySharedAttachmentType(file = {}) {
  const mime = String(file.mimeType || file.type || '').toLowerCase();
  const nameOrPath = String(file.fileName || file.path || file.uri || '').toLowerCase();

  if (mime.startsWith('image/') || IMAGE_EXT_REGEX.test(nameOrPath)) {
    return 'image';
  }
  if (mime.startsWith('audio/') || AUDIO_EXT_REGEX.test(nameOrPath)) {
    return 'audio';
  }
  if (mime.startsWith('video/') || VIDEO_EXT_REGEX.test(nameOrPath)) {
    return 'video';
  }
  return 'file';
}

function getDefaultMimeType(attType) {
  if (attType === 'image') return 'image/jpeg';
  if (attType === 'audio') return 'audio/mpeg';
  if (attType === 'video') return 'video/mp4';
  return 'application/octet-stream';
}

function getDefaultExt(attType) {
  if (attType === 'image') return 'jpg';
  if (attType === 'audio') return 'm4a';
  if (attType === 'video') return 'mp4';
  return 'bin';
}

function buildFallbackTaskTitle({ metaTitle, cleanUrl, attachments }) {
  if (metaTitle && metaTitle.trim()) {
    return metaTitle.trim().slice(0, 500);
  }
  if (cleanUrl) {
    try {
      const parsed = new URL(cleanUrl);
      const host = parsed.hostname.replace(/^www\./i, '');
      return host ? `Link: ${host}` : cleanUrl.slice(0, 120);
    } catch (e) {
      return cleanUrl.slice(0, 120);
    }
  }
  if (attachments.length === 1) {
    const att = attachments[0];
    if (att.name && !/^shared_/i.test(att.name)) {
      return att.name.slice(0, 200);
    }
    if (att.type === 'image') return 'Shared Image';
    if (att.type === 'audio') return 'Shared Audio';
    if (att.type === 'video') return 'Shared Video';
    return 'Shared File';
  }
  if (attachments.length > 1) {
    const allImages = attachments.every(a => a.type === 'image');
    if (allImages) return `Shared Images (${attachments.length})`;
    return `Shared Files (${attachments.length})`;
  }
  return 'Shared Item';
}

/**
 * Copies a staged Android/iOS cache or content:// URI into permanent app documentDirectory
 * so the shared attachment remains readable after the OS clears cache or revokes temporary intent grants.
 */
async function persistSharedFileAsync(uri, fileName, attType, fileSystemOverride = null) {
  if (!uri) return uri;
  try {
    const fs = fileSystemOverride || require('expo-file-system');
    const docDir = fs?.documentDirectory;
    if (!docDir || typeof fs.copyAsync !== 'function') {
      return uri;
    }
    // Already persisted inside documentDirectory
    if (uri.startsWith(docDir)) {
      return uri;
    }
    const cleanName = String(fileName || '');
    const dotIdx = cleanName.lastIndexOf('.');
    const ext =
      dotIdx > 0 && dotIdx < cleanName.length - 1
        ? cleanName.slice(dotIdx + 1).replace(/[^a-zA-Z0-9]/g, '').slice(0, 10)
        : getDefaultExt(attType);
    const destUri = `${docDir}shared_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext || 'bin'}`;
    await fs.copyAsync({ from: uri, to: destUri });
    return destUri;
  } catch (e) {
    return uri;
  }
}

/**
 * Converts ANY incoming OS share-intent payload (images, links, text, PDFs, audio, video,
 * documents, or multi-item combinations) into ready-to-dispatch TaskCalendar task objects.
 *
 * Returns `{ isValid: boolean, tasks: Array<object>, blockedUris: Array<string> }`.
 */
export async function buildTasksFromShareIntentAsync(
  shareIntent,
  {
    activeBoardId = 'main',
    themeReducer = {},
    now = new Date(),
    persistFiles = true,
    fileSystemOverride = null,
  } = {}
) {
  const sanitized = sanitizeIncomingShareIntent(shareIntent);
  if (!sanitized.isValid) {
    return { isValid: false, tasks: [], blockedUris: sanitized.blockedUris };
  }

  const targetBoardId =
    activeBoardId && activeBoardId !== 'all' ? activeBoardId : 'main';
  const nowDayjs = dayjs(now);
  const todayStr = nowDayjs.format('YYYY-MM-DD');
  const defaultCompletionIso = dayjs(`${todayStr}T12:00:00`).toISOString();

  // 1. Convert ALL safe shared files (images, audio, video, PDFs, documents, other) into attachments
  let firstImgUri = '';
  const attachments = [];
  const fileNotes = [];

  for (let i = 0; i < sanitized.safeFiles.length; i++) {
    const file = sanitized.safeFiles[i];
    if (!file) continue;
    const rawUri = file.uri || file.path || file.contentUri || '';
    if (!rawUri) continue;

    const attType = classifySharedAttachmentType(file);
    const mimeType = file.mimeType || file.type || getDefaultMimeType(attType);
    const defaultPrefix =
      attType === 'image' ? 'Photo' : attType === 'audio' ? 'Audio' : attType === 'video' ? 'Video' : 'File';
    const fileName = file.fileName || `${defaultPrefix}-${Date.now()}.${getDefaultExt(attType)}`;

    const finalUri = persistFiles
      ? await persistSharedFileAsync(rawUri, fileName, attType, fileSystemOverride)
      : rawUri;

    if (attType === 'image' && !firstImgUri) {
      firstImgUri = finalUri;
    }

    attachments.push({
      id: `shared_${attType}_${Date.now()}_${i}`,
      type: attType,
      uri: finalUri,
      name: fileName,
      size: file.fileSize || file.size || 0,
      mimeType,
    });
  }

  const cleanText = (sanitized.cleanText || '').trim();
  const cleanUrl = (sanitized.cleanUrl || '').trim();
  const metaTitle = (sanitized.metaTitle || '').trim();

  // 2. If we have text (and/or link), parse into task(s) via parseSharedTasks
  let effectiveText = cleanText;
  if (!effectiveText && cleanUrl) {
    effectiveText = metaTitle ? `${metaTitle}\n${cleanUrl}` : cleanUrl;
  } else if (effectiveText && metaTitle && effectiveText === cleanUrl) {
    effectiveText = `${metaTitle}\n${cleanUrl}`;
  } else if (effectiveText && cleanUrl && !effectiveText.includes(cleanUrl)) {
    effectiveText = `${effectiveText}\n${cleanUrl}`;
  }

  let builtTasks = [];
  if (effectiveText.length > 0) {
    // If it's a pure link share (no multi-line task list), create a clean link task preserving title + URL
    const isPureSingleLink = Boolean(
      cleanUrl &&
      (!cleanText || cleanText === cleanUrl) &&
      !effectiveText.includes('\n\n')
    );

    if (isPureSingleLink) {
      const taskTitle = buildFallbackTaskTitle({ metaTitle, cleanUrl, attachments });
      const noteParts = [cleanUrl, ...fileNotes].filter(Boolean);
      builtTasks = [
        {
          id: Date.now().toString(),
          boardId: targetBoardId,
          taskname: taskTitle,
          description: {
            text: noteParts.join('\n'),
            img: firstImgUri,
            attachments,
            url: cleanUrl,
          },
          subtasks: [],
          completed: false,
          priority: 'none',
          completionDate: defaultCompletionIso,
          dateString: todayStr,
          time: null,
          isShared: true,
          doNotOverrideDate: true,
          reminder:
            themeReducer?.defaultReminderEnabled && /\b(?:day|days|week|weeks)\s+before\b|^day of$/i.test(String(themeReducer?.defaultReminderTime || '').trim())
              ? themeReducer.defaultReminderTime
              : 'None',
        },
      ];
    } else {
      const parsed = parseSharedTasks(effectiveText, {
        defaultImg: firstImgUri,
        defaultAttachments: attachments,
        themeReducer,
      });
      if (Array.isArray(parsed) && parsed.length > 0) {
        builtTasks = parsed.map((t, idx) => {
          const existingDesc =
            t.description && typeof t.description === 'object'
              ? t.description
              : { text: typeof t.description === 'string' ? t.description : '', img: '', attachments: [], url: '' };
          const dateStr = t.dateString || (t.completionDate ? dayjs(t.completionDate).format('YYYY-MM-DD') : todayStr);
          return {
            ...t,
            boardId: t.boardId || targetBoardId,
            dateString: dateStr,
            completionDate: t.completionDate || defaultCompletionIso,
            description: {
              ...existingDesc,
              img: existingDesc.img || (idx === 0 ? firstImgUri : ''),
              attachments:
                Array.isArray(existingDesc.attachments) && existingDesc.attachments.length > 0
                  ? existingDesc.attachments
                  : (idx === 0 ? attachments : []),
              url: existingDesc.url || (idx === 0 ? cleanUrl : ''),
            },
          };
        });
      }
    }
  }

  // 3. Fallback: shared image(s), video(s), audio(s), PDF(s), or other file(s) without text (or if parser returned empty)
  if (builtTasks.length === 0 && (attachments.length > 0 || cleanUrl || cleanText)) {
    const taskTitle = buildFallbackTaskTitle({ metaTitle, cleanUrl, attachments });
    const noteParts = [cleanText, cleanUrl && !cleanText.includes(cleanUrl) ? cleanUrl : '', ...fileNotes].filter(Boolean);
    builtTasks = [
      {
        id: Date.now().toString(),
        boardId: targetBoardId,
        taskname: taskTitle,
        description: {
          text: noteParts.join('\n'),
          img: firstImgUri,
          attachments,
          url: cleanUrl,
        },
        subtasks: [],
        completed: false,
        priority: 'none',
        completionDate: defaultCompletionIso,
        dateString: todayStr,
        time: null,
        isShared: true,
        doNotOverrideDate: true,
        reminder: themeReducer?.defaultReminderEnabled
          ? (themeReducer?.defaultReminderTime || 'None')
          : 'None',
      },
    ];
  }

  return {
    isValid: builtTasks.length > 0,
    tasks: builtTasks,
    blockedUris: sanitized.blockedUris,
  };
}
