import dayjs from 'dayjs';

export const RU_MONTHS = {
  янв: 1, январь: 1, января: 1, январе: 1, 'янв.': 1,
  фев: 2, февр: 2, февраль: 2, февраля: 2, феврале: 2, 'фев.': 2, 'февр.': 2,
  мар: 3, март: 3, марта: 3, марте: 3, 'мар.': 3,
  апр: 4, апрель: 4, апреля: 4, апреле: 4, 'апр.': 4,
  май: 5, мая: 5, мае: 5,
  июн: 6, июнь: 6, июня: 6, июне: 6, 'июн.': 6,
  июл: 7, июль: 7, июля: 7, июле: 7, 'июл.': 7,
  авг: 8, август: 8, августа: 8, августе: 8, 'авг.': 8,
  сен: 9, сент: 9, сентябрь: 9, сентября: 9, сентябре: 9, 'сен.': 9, 'сент.': 9,
  окт: 10, октябрь: 10, октября: 10, октябре: 10, 'окт.': 10,
  ноя: 11, нояб: 11, ноябрь: 11, ноября: 11, ноябре: 11, 'ноя.': 11, 'нояб.': 11,
  дек: 12, декабрь: 12, декабря: 12, декабре: 12, 'дек.': 12,
};

export const EN_MONTHS = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

export const ES_MONTHS = {
  ene: 1, enero: 1,
  feb: 2, febrero: 2,
  mar: 3, marzo: 3,
  abr: 4, abril: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6,
  jul: 7, julio: 7,
  ago: 8, agosto: 8,
  sep: 9, sept: 9, set: 9, septiembre: 9, setiembre: 9,
  oct: 10, octubre: 10,
  nov: 11, noviembre: 11,
  dic: 12, diciembre: 12,
};

export const DE_MONTHS = {
  jan: 1, januar: 1, jän: 1, jänner: 1, jaenner: 1,
  feb: 2, februar: 2,
  mär: 3, maer: 3, märz: 3, maerz: 3, mrz: 3,
  apr: 4, april: 4,
  mai: 5,
  jun: 6, juni: 6,
  jul: 7, juli: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10,
  nov: 11, november: 11,
  dez: 12, dezember: 12,
};

export const FR_MONTHS = {
  janv: 1, jan: 1, janvier: 1,
  févr: 2, fevr: 2, fév: 2, fev: 2, février: 2, fevrier: 2,
  mars: 3, mar: 3,
  avr: 4, avril: 4,
  mai: 5,
  juin: 6, jun: 6,
  juil: 7, jul: 7, juillet: 7,
  août: 8, aout: 8,
  sept: 9, sep: 9, septembre: 9,
  oct: 10, octobre: 10,
  nov: 11, novembre: 11,
  déc: 12, dec: 12, décembre: 12, decembre: 12,
};

export const IT_MONTHS = {
  gen: 1, gennaio: 1,
  feb: 2, febbraio: 2,
  mar: 3, marzo: 3,
  apr: 4, aprile: 4,
  mag: 5, maggio: 5,
  giu: 6, giugno: 6,
  lug: 7, luglio: 7,
  ago: 8, agosto: 8,
  set: 9, sett: 9, settembre: 9,
  ott: 10, ottobre: 10,
  nov: 11, novembre: 11,
  dic: 12, dicembre: 12,
};

export const HI_MONTHS = {
  'जनवरी': 1, 'जन': 1,
  'फ़रवरी': 2, 'फरवरी': 2, 'फ़र': 2, 'फर': 2,
  'मार्च': 3,
  'अप्रैल': 4, 'अप्रै': 4,
  'मई': 5,
  'जून': 6,
  'जुलाई': 7, 'जुल': 7,
  'अगस्त': 8, 'अग': 8,
  'सितंबर': 9, 'सितम्बर': 9, 'सित': 9,
  'अक्टूबर': 10, 'अक्तूबर': 10, 'अक्टू': 10,
  'नवंबर': 11, 'नवम्बर': 11, 'नव': 11,
  'दिसंबर': 12, 'दिसम्बर': 12, 'दिस': 12,
};

export const CJK_NAMED_MONTHS = {
  '一月': 1, '二月': 2, '三月': 3, '四月': 4, '五月': 5, '六月': 6,
  '七月': 7, '八月': 8, '九月': 9, '十月': 10, '十一月': 11, '十二月': 12,
};

export const ALL_MONTHS_LOOKUP = {
  ...EN_MONTHS,
  ...RU_MONTHS,
  ...ES_MONTHS,
  ...DE_MONTHS,
  ...FR_MONTHS,
  ...IT_MONTHS,
  ...HI_MONTHS,
  ...CJK_NAMED_MONTHS,
};

const MONTH_NAMES_PATTERN = Object.keys(ALL_MONTHS_LOOKUP)
  .map((k) => k.replace(/\.$/, ''))
  .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
  .sort((a, b) => b.length - a.length)
  .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');

function resolveMonthNumber(rawMonth) {
  if (!rawMonth) return null;
  const cleaned = String(rawMonth).toLowerCase().replace(/\.$/, '').trim();
  if (!cleaned) return null;
  if (ALL_MONTHS_LOOKUP[cleaned]) return ALL_MONTHS_LOOKUP[cleaned];
  if (cleaned.length >= 3) {
    const prefix4 = cleaned.slice(0, 4);
    if (ALL_MONTHS_LOOKUP[prefix4]) return ALL_MONTHS_LOOKUP[prefix4];
    const prefix3 = cleaned.slice(0, 3);
    if (ALL_MONTHS_LOOKUP[prefix3]) return ALL_MONTHS_LOOKUP[prefix3];
  }
  return null;
}

const PRIORITY_HIGH_WORDS = [
  'high',
  'высокий', 'высокая', 'высокое',
  'alto', 'alta',
  'hoch', 'hohe', 'hoher',
  'haute', 'haut', 'élevée', 'elevee', 'élevé', 'eleve',
  '高', '高い',
  '높음', '높은',
  'उच्च',
  'p1', '!!!',
];

const PRIORITY_MEDIUM_WORDS = [
  'medium',
  'средний', 'средняя', 'среднее',
  'medio', 'media',
  'mittel', 'mittlere', 'mittlerer',
  'moyenne', 'moyen',
  '中', '中程度',
  '중간', '보통',
  'मध्यम',
  'p2', '!!',
];

const PRIORITY_LOW_WORDS = [
  'low',
  'низкий', 'низкая', 'низкое',
  'bajo', 'baja',
  'niedrig', 'niedrige', 'niedriger',
  'basse', 'bas', 'faible',
  '低', '低い',
  '낮음', '낮은',
  'कम',
  'p3', '!',
];

export function normalizePriorityValue(rawPriority) {
  if (!rawPriority) return 'none';
  const val = String(rawPriority).trim().toLowerCase();
  if (!val || val === 'none') return 'none';
  if (PRIORITY_HIGH_WORDS.includes(val)) return 'high';
  if (PRIORITY_MEDIUM_WORDS.includes(val)) return 'medium';
  if (PRIORITY_LOW_WORDS.includes(val)) return 'low';
  return 'none';
}

const NOTES_HEADER_PATTERN =
  '(?:Notes|Note|Description|Примечания|Заметки|Заметка|Описание|Notas|Nota|Descripci[óo]n|Notizen|Notiz|Beschreibung|Anmerkungen|Remarques|Descrizione|Appunti|备注|笔记|说明|描述|メモ|ノート|説明|詳細|메모|노트|설명|비고|टिप्पणियाँ|नोट्स|नोट|विवरण)';

const SUBTASKS_HEADER_PATTERN =
  '(?:Subtasks|Subtask|Items|Checklist|Подзадачи|Подзадача|Пункты|Чек-лист|Subtareas|Subtarea|Elementos|Unteraufgaben|Teilaufgaben|Sous-t[âa]ches|Sous-t[âa]che|[ÉE]l[ée]ments|Sottoattivit[àa]|Elementi|子任务|清单|项目|サブタスク|項目|하위\\s*작업|체크리스트|항목|उप-कार्य|सूची)';

const TASK_HEADER_PATTERN =
  '(?:Task|Title|Задача|Название|Заголовок|Tarea|T[íi]tulo|Aufgabe|Titel|T[âa]che|Titre|Attivit[àa]|Titolo|任务|标题|タスク|タイトル|작업|할\\s*일|제목|कार्य|शीर्षक)';

const TASKS_LIST_HEADER_PATTERN =
  '(?:Tasks|List|Задачи|Список|Tareas|Lista|Aufgaben|Liste|T[âa]ches|Attivit[àa]|任务|清单|タスク|リスト|할\\s*일|작업|목록|कार्य|सूची)';

const DUE_HEADER_PATTERN =
  '(?:due\\s+date|due|date|deadline|on|срок|дата|дедлайн|к|vencimiento|vence|fecha|plazo|para\\s+el|para|f[äa]llig\\s+am|f[äa]llig|datum|frist|am|bis|[ée]ch[ée]ance|pour\\s+le|scadenza|data|entro|截止日期|截止|日期|到期|期限|期日|日付|締切|마감일|마감|날짜|기한|देय\\s*तिथि|देय|तिथि|तारीख)';

const PRIORITY_LABEL_PATTERN =
  '(?:Priority|Приоритет|Prioridad|Priorit[äa]t|Prioritaet|Priorit[ée]|Priorit[àa]|优先级|優先度|우선순위|प्राथमिकता|p)';

const REMINDER_LABEL_PATTERN =
  '(?:Reminder|Remind|Напомнить|Напоминание|Recordatorio|Recordar|Erinnerung|Erinnern|Rappel|Rappeler|Promemoria|Ricorda|提醒|リマインダー|通知|알림|리마인더|अनुस्मारक|याद\\s*दिलाएं)';

const TIME_PREFIX_PATTERN =
  '(?:due\\s+time|time|at|время|в|hora|a\\s+las|uhrzeit|zeit|um|heure|[àa]|ora|orario|alle|时间|于|在|時間|時刻|で|시간|~에|에|समय|पर)';

/**
 * Extracts date, time, priority, reminder, notes, and clean title from any task string
 * across all 10 supported app languages (en, ru, es, de, fr, it, zh, ja, ko, hi).
 */
export function extractTaskAttributes(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return {
      cleanTitle: '',
      completionDate: null,
      hasExplicitDate: false,
      taskTime: null,
      priority: 'none',
      notes: '',
      reminder: null,
    };
  }

  let text = rawText.trim();
  let hasExplicitDate = false;
  let completionDate = null;
  let taskTime = null;
  let priority = 'none';
  let reminder = null;
  let notes = '';

  // 1. Extract explicit Notes / Description in any of the 10 languages
  const notesRegex = new RegExp(`(^|[\\s,;\\(\\[])${NOTES_HEADER_PATTERN}\\s*[:：]\\s*([\\s\\S]+)`, 'i');
  const notesMatch = text.match(notesRegex);
  if (notesMatch) {
    notes = notesMatch[2].trim();
    text = text.replace(notesMatch[0], `${notesMatch[1] || ''} `).trim();
  }

  // 2. Extract Priority in any of the 10 languages:
  //    e.g. "Priority: High", "Приоритет: Высокий", "Prioridad: Alta", "Priorität: Hoch",
  //         "Priorité: Haute", "Priorità: Alta", "优先级: 高", "優先度: 高", "우선순위: 높음", "प्राथमिकता: उच्च",
  //         "[High]", "[Высокий]", "[Alta]", "[高]", "!high", "высокий приоритет", "alta prioridad", "!!!"
  const allPriorityWords = [
    ...PRIORITY_HIGH_WORDS,
    ...PRIORITY_MEDIUM_WORDS,
    ...PRIORITY_LOW_WORDS,
  ]
    .filter((w) => !['!', '!!', '!!!'].includes(w))
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  const standalonePriorityWords = [
    ...PRIORITY_HIGH_WORDS,
    ...PRIORITY_MEDIUM_WORDS,
    ...PRIORITY_LOW_WORDS,
  ]
    .filter((w) => !['!', '!!', '!!!', '高', '中', '低'].includes(w))
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  const bracketedPriorityRegex = new RegExp(
    `[\\(\\[]\\s*(?:${PRIORITY_LABEL_PATTERN}\\s*[:：]\\s*)?(${allPriorityWords})\\s*[\\)\\]]`,
    'i'
  );
  const labeledPriorityRegex = new RegExp(
    `(^|[\\s,;])(?:${PRIORITY_LABEL_PATTERN}\\s*[:：]\\s*|!)(${allPriorityWords})(?=$|[\\s,;\\)\\]\\.])`,
    'i'
  );
  const trailingLabelPriorityRegex = new RegExp(
    `(^|[\\s,;])(${allPriorityWords})\\s*${PRIORITY_LABEL_PATTERN}(?=$|[\\s,;\\)\\]\\.])`,
    'i'
  );
  const standalonePriorityRegex = new RegExp(
    `(^|[\\s,;])(${standalonePriorityWords})(?=$|[\\s,;\\.])`,
    'i'
  );
  const bangPriorityRegex = /(^|\s)(!{1,3})(?=$|\s)/;

  let priorityMatch = text.match(bracketedPriorityRegex);
  if (priorityMatch) {
    const resolved = normalizePriorityValue(priorityMatch[1]);
    if (resolved !== 'none') {
      priority = resolved;
      text = text.replace(priorityMatch[0], ' ').trim();
    }
  } else {
    priorityMatch =
      text.match(labeledPriorityRegex) ||
      text.match(trailingLabelPriorityRegex) ||
      text.match(standalonePriorityRegex) ||
      text.match(bangPriorityRegex);
    if (priorityMatch) {
      const pStr = (priorityMatch[2] || '').toLowerCase();
      const resolved = normalizePriorityValue(pStr);
      if (resolved !== 'none') {
        priority = resolved;
        text = text.replace(priorityMatch[0], `${priorityMatch[1] || ''} `).trim();
      }
    }
  }

  // 3. Extract Reminder: "Reminder: 09:00", "Напомнить в 09:00", "Recordatorio: 09:00", "提醒: 09:00", etc.
  const reminderRegex = new RegExp(
    `(^|[\\s,;\\(\\[])(?:${REMINDER_LABEL_PATTERN})\\s*(?:${TIME_PREFIX_PATTERN}|[:：])?\\s*(\\d{1,2}:\\d{2})(?=$|[\\s,;\\)\\]\\.])`,
    'i'
  );
  const reminderMatch = text.match(reminderRegex);
  if (reminderMatch) {
    const [rH, rM] = reminderMatch[2].split(':').map((n) => parseInt(n, 10));
    if (!isNaN(rH) && rH >= 0 && rH <= 23 && !isNaN(rM) && rM >= 0 && rM <= 59) {
      reminder = `${String(rH).padStart(2, '0')}:${String(rM).padStart(2, '0')}`;
      text = text.replace(reminderMatch[0], `${reminderMatch[1] || ''} `).trim();
    }
  }

  // 4. Extract Time:
  //    Supports "at 14:00", "14:00", "2:30pm", "3pm", "время: 15:30", "a las 14:30", "um 14:30 Uhr",
  //    "à 14h30", "alle 14:30", "下午 2:30", "午後 2:30", "오후 2:30", "14:30 बजे"
  const cjkAmPmTimeRegex =
    /(?:(?:时间|時間|시간|于|在|で|~에|에)\s*[:：]?\s*)?(上午|早上|清晨|午前|오전|सुबह|प्रातः|下午|晚上|傍晚|午後|오후|शाम|दोपहर)\s*(\d{1,2})(?:[:：시時](\d{1,2})分?)?/;
  const cjkTimeMatch = text.match(cjkAmPmTimeRegex);
  if (cjkTimeMatch) {
    const period = cjkTimeMatch[1];
    let h = parseInt(cjkTimeMatch[2], 10);
    let m = cjkTimeMatch[3] ? parseInt(cjkTimeMatch[3], 10) : 0;
    const isPm = ['下午', '晚上', '傍晚', '午後', '오후', 'शाम', 'दोपहर'].includes(period);
    const isAm = ['上午', '早上', '清晨', '午前', '오전', 'सुबह', 'प्रातः'].includes(period);
    if (!isNaN(h) && h >= 0 && h <= 23 && !isNaN(m) && m >= 0 && m <= 59) {
      if (isPm && h < 12) h += 12;
      if (isAm && h === 12) h = 0;
      taskTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      text = text.replace(cjkTimeMatch[0], ' ').trim();
    }
  }

  if (!taskTime) {
    const timeRegex = new RegExp(
      `(^|[\\s,;\\(\\[])(?:(?:${TIME_PREFIX_PATTERN})\\s*[:：]?\\s*)?(\\d{1,2}[:h](\\d{2})\\s*(?:am|pm|a\\.m\\.|p\\.m\\.|uhr|बजे)?|\\d{1,2}\\s*(?:am|pm|a\\.m\\.|p\\.m\\.))(?:\\s*(?:uhr|बजे))?(?=$|[\\s,;\\)\\]\\.])`,
      'i'
    );
    const timeMatch = text.match(timeRegex);
    if (timeMatch) {
      const rawTime = timeMatch[2].trim();
      let t = rawTime;
      const pm = /p\.?m\.?/i.test(t);
      const am = /a\.?m\.?/i.test(t);
      t = t.replace(/(?:a\.?m\.?|p\.?m\.?|uhr|बजे)/gi, '').trim();
      let [hStr, mStr] = t.split(/[:h]/i);
      let h = parseInt(hStr, 10);
      let m = mStr ? parseInt(mStr, 10) : 0;
      if (!isNaN(h) && h >= 0 && h <= 23 && !isNaN(m) && m >= 0 && m <= 59) {
        if (pm && h < 12) h += 12;
        if (am && h === 12) h = 0;
        taskTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        text = text.replace(timeMatch[0], `${timeMatch[1] || ''} `).trim();
      }
    }
  }

  // 5. Extract Date
  // A) Relative words across all 10 languages:
  //    Day after tomorrow (+2), Yesterday (-1), Tomorrow (+1), Today (0)
  const relativePatterns = [
    {
      offset: 2,
      regex: /(^|[\s,;\(\[])(послезавтра|pasado\s+ma[ñn]ana|[üu]bermorgen|uebermorgen|apr[èe]s-demain|dopodomani|परसों)(?=$|[\s,;\)\]\.!\?])|()(后天|明後日|あさって|모레)/i,
    },
    {
      offset: -1,
      regex: /(^|[\s,;\(\[])(yesterday|вчера|ayer|gestern|hier|ieri|बीता\s+कल)(?=$|[\s,;\)\]\.!\?])|()(昨天|昨日|きのう|어제)/i,
    },
    {
      offset: 1,
      regex: /(^|[\s,;\(\[])(tomorrow|tmrw|tmw|завтра|ma[ñn]ana|morgen|demain|domani|आने\s+वाला\s+कल|कल)(?=$|[\s,;\)\]\.!\?])|()(明天|明日|あした|あす|내일)/i,
    },
    {
      offset: 0,
      regex: /(^|[\s,;\(\[])(today|сегодня|hoy|heute|aujourd['’]?hui|aujourdhui|oggi|आज)(?=$|[\s,;\)\]\.!\?])|()(今天|今日|きょう|오늘)/i,
    },
  ];

  for (const rel of relativePatterns) {
    const m = text.match(rel.regex);
    if (m) {
      const target =
        rel.offset === 0
          ? dayjs()
          : rel.offset > 0
          ? dayjs().add(rel.offset, 'day')
          : dayjs().subtract(Math.abs(rel.offset), 'day');
      completionDate = target.format('YYYY-MM-DD');
      hasExplicitDate = true;
      const prefix = m[1] || m[3] || '';
      text = text.replace(m[0], `${prefix} `).trim();
      break;
    }
  }

  // B) CJK Dates: "2026年11月28日", "11月28日", "11月28号", "2026년 11월 28일", "11월 28일"
  if (!hasExplicitDate) {
    const cjkDateRegex = new RegExp(
      `(?:(?:${DUE_HEADER_PATTERN})\\s*[:：]?\\s*)?(?:(\\d{4})\\s*[年년]\\s*)?(\\d{1,2})\\s*[月월]\\s*(\\d{1,2})\\s*(?:[日号일]|(?=\\s|$|[)\\],;]))`,
      'i'
    );
    const cjkMatch = text.match(cjkDateRegex);
    if (cjkMatch) {
      const y = cjkMatch[1] ? parseInt(cjkMatch[1], 10) : dayjs().year();
      const m = parseInt(cjkMatch[2], 10);
      const d = parseInt(cjkMatch[3], 10);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        const dObj = dayjs(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
        if (dObj.isValid()) {
          completionDate = dObj.format('YYYY-MM-DD');
          hasExplicitDate = true;
          text = text.replace(cjkMatch[0], ' ').trim();
        }
      }
    }
  }

  // C) ISO: YYYY-MM-DD
  if (!hasExplicitDate) {
    const isoMatch = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
    if (isoMatch) {
      const y = parseInt(isoMatch[1], 10);
      const m = parseInt(isoMatch[2], 10);
      const d = parseInt(isoMatch[3], 10);
      const dObj = dayjs(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
      if (dObj.isValid()) {
        completionDate = dObj.format('YYYY-MM-DD');
        hasExplicitDate = true;
        text = text.replace(isoMatch[0], ' ').trim();
      }
    }
  }

  // D) Named months across all 10 languages:
  //    e.g. "Oct 28, 2026", "28 Oct 2026", "21 авг 1957", "21 августа 1957",
  //         "28 de octubre de 2026", "15. März 2026", "28 décembre 2026", "28 ottobre 2026",
  //         "28 नवंबर 2026"
  if (!hasExplicitDate) {
    const monthTokenPattern = `(?:${MONTH_NAMES_PATTERN})\\.?`;
    const namedMonthRegex = new RegExp(
      `(^|[\\s,;\\(\\[])(?:(?:${DUE_HEADER_PATTERN})\\s*[:：]?\\s*)?(?:(\\d{1,2})(?:st|nd|rd|th|er|º|°|\\.)?\\s+(?:de\\s+|d['’])?(${monthTokenPattern})|(${monthTokenPattern})\\s+(\\d{1,2})(?:st|nd|rd|th|er|º|°|\\.)?)(?:(?:,|\\s+de|\\s+del)?\\s+(\\d{2,4})(?:\\s*(?:г\\.?|года))?)?(?=$|[\\s,;\\)\\]\\.])`,
      'i'
    );
    const nmMatch = text.match(namedMonthRegex);
    if (nmMatch) {
      const prefix = nmMatch[1] || '';
      const dayRaw = nmMatch[2] || nmMatch[5];
      const monthRaw = nmMatch[3] || nmMatch[4] || '';
      const yearRaw = nmMatch[6];

      const mNum = resolveMonthNumber(monthRaw);
      const dNum = parseInt(dayRaw, 10);

      if (mNum && dNum >= 1 && dNum <= 31) {
        let y = dayjs().year();
        if (yearRaw) {
          let yr = parseInt(yearRaw, 10);
          if (yr < 100) yr += yr > 50 ? 1900 : 2000;
          y = yr;
        }
        const dObj = dayjs(`${y}-${String(mNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`);
        if (dObj.isValid()) {
          completionDate = dObj.format('YYYY-MM-DD');
          hasExplicitDate = true;
          text = text.replace(nmMatch[0], `${prefix} `).trim();
        }
      }
    }
  }

  // E) Numeric dates: DD.MM.YYYY, DD/MM/YYYY, DD.MM, DD/MM (with optional birth year nearby, e.g. "Мама 1957 21.08")
  if (!hasExplicitDate) {
    const numDateRegex = new RegExp(
      `(?:(?:${DUE_HEADER_PATTERN})\\s*[:：]?\\s*)?\\(?\\b(\\d{1,2})[\\.\\/-](\\d{1,2})(?:[\\.\\/-](\\d{2,4}))?\\b\\)?`,
      'i'
    );
    const ndMatch = text.match(numDateRegex);
    if (ndMatch) {
      let p1 = parseInt(ndMatch[1], 10);
      let p2 = parseInt(ndMatch[2], 10);
      let yearStr = ndMatch[3];

      let day, month;
      if (p1 > 12 && p2 <= 12) {
        day = p1;
        month = p2;
      } else if (p2 > 12 && p1 <= 12) {
        day = p2;
        month = p1;
      } else {
        day = p1;
        month = p2;
      }

      // Check if a 4-digit birth year exists in remaining text (e.g. "Мама 1957")
      if (!yearStr) {
        const nearbyYearMatch = text.match(/\b(19\d{2}|20\d{2})\b/);
        if (nearbyYearMatch) {
          yearStr = nearbyYearMatch[1];
          text = text.replace(nearbyYearMatch[0], ' ');
        }
      }

      let y = dayjs().year();
      if (yearStr) {
        let yr = parseInt(yearStr, 10);
        if (yr < 100) yr += yr > 50 ? 1900 : 2000;
        y = yr;
      }

      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        const dObj = dayjs(`${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
        if (dObj.isValid()) {
          completionDate = dObj.format('YYYY-MM-DD');
          hasExplicitDate = true;
          text = text.replace(ndMatch[0], ' ').trim();
        }
      }
    }
  }

  // Clean title: remove empty brackets, parenthesis, leading/trailing punctuation and lingering Due/Date labels
  const dueCleanupRegex = new RegExp(`(?:^|[\\s,;\\(\\[])${DUE_HEADER_PATTERN}\\s*[:：](?=\\s|$)`, 'gi');
  let cleanTitle = text
    .replace(dueCleanupRegex, ' ')
    .replace(/\b(?:due|date|deadline)\s*:?/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/^\s*[-–—:：]+\s*/, '')
    .replace(/\s*[-–—:：]+\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    cleanTitle,
    completionDate: hasExplicitDate ? completionDate : null,
    hasExplicitDate,
    taskTime,
    priority,
    reminder,
    notes,
  };
}

/**
 * Parses a single block of text into a structured task object.
 */
export function parseSingleTaskBlock(blockText, options = {}) {
  const { defaultImg = '', defaultAttachments = [], themeReducer = {}, index = 0 } = options;
  let textToParse = (blockText || '').trim();

  // 1. Explicit Task / Title header in any of the 10 languages
  let explicitTaskName = '';
  const taskHeaderRegex = new RegExp(`^${TASK_HEADER_PATTERN}\\s*[:：]\\s*([^\\n]+)`, 'i');
  const taskHeaderMatch = textToParse.match(taskHeaderRegex);
  if (taskHeaderMatch) {
    explicitTaskName = taskHeaderMatch[1].trim();
    textToParse = textToParse.replace(taskHeaderMatch[0], '').trim();
  }

  // 2. Subtasks & Notes sections in any of the 10 languages
  let notesSection = '';
  let subtasksSection = '';
  let subtasks = [];

  const subtasksSplitRegex = new RegExp(`\\n\\s*${SUBTASKS_HEADER_PATTERN}\\s*[:：]\\s*\\n?`, 'i');
  const subtasksSplit = textToParse.split(subtasksSplitRegex);
  if (subtasksSplit.length > 1) {
    textToParse = subtasksSplit[0];
    subtasksSection = subtasksSplit.slice(1).join('\n');
  }

  const notesSplitRegex = new RegExp(`\\n\\s*${NOTES_HEADER_PATTERN}\\s*[:：]\\s*\\n?`, 'i');
  const notesSplit = textToParse.split(notesSplitRegex);
  if (notesSplit.length > 1) {
    textToParse = notesSplit[0];
    notesSection = notesSplit.slice(1).join('\n');
  }

  if (subtasksSection) {
    const subLines = subtasksSection.split('\n');
    for (const sLine of subLines) {
      const sTrim = sLine.trim();
      if (!sTrim) continue;
      const m = sTrim.match(/^(?:\[([ xX✓✔])\]|[-*•○✓✔]|\d+[\.)]|☑️|🔲|☐)\s*(.+)/);
      if (m) {
        const isDone = m[1]
          ? ['x', '✓', '✔'].includes(m[1].toLowerCase())
          : sTrim.startsWith('☑️') || sTrim.startsWith('✓') || sTrim.startsWith('✔');
        subtasks.push({
          id: `${Date.now()}_${index}_${subtasks.length}`,
          text: (m[2] || sTrim).trim(),
          completed: isDone,
        });
      } else {
        subtasks.push({
          id: `${Date.now()}_${index}_${subtasks.length}`,
          text: sTrim,
          completed: false,
        });
      }
    }
  }

  // 3. Extract attributes from lines of textToParse
  const lines = textToParse.split('\n').map((l) => l.trim()).filter(Boolean);
  let taskname = explicitTaskName;
  let completionDate = dayjs().format('YYYY-MM-DD');
  let taskTime = null;
  let priority = 'none';
  let reminder = null;
  let notesList = notesSection ? [notesSection.trim()] : [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const attrs = extractTaskAttributes(line);

    if (attrs.hasExplicitDate) {
      completionDate = attrs.completionDate;
    }
    if (attrs.taskTime) {
      taskTime = attrs.taskTime;
    }
    if (attrs.priority !== 'none') {
      priority = attrs.priority;
    }
    if (attrs.reminder) {
      reminder = attrs.reminder;
    }
    if (attrs.notes) {
      notesList.push(attrs.notes);
    }

    if (!taskname) {
      if (attrs.cleanTitle) {
        taskname = attrs.cleanTitle;
      }
    } else {
      if (attrs.cleanTitle && attrs.cleanTitle !== taskname) {
        notesList.push(attrs.cleanTitle);
      }
    }
  }

  if (!taskname) {
    taskname = `Shared Task ${index + 1}`;
  }

  return {
    id: (Date.now() + index).toString(),
    taskname: taskname.slice(0, 100),
    description: { text: notesList.join('\n'), img: defaultImg, attachments: defaultAttachments, url: '' },
    subtasks,
    completed: false,
    priority,
    completionDate: dayjs(completionDate).toISOString(),
    time: taskTime,
    isShared: true,
    doNotOverrideDate: true,
    reminder: reminder || (themeReducer?.defaultReminderEnabled ? (themeReducer?.defaultReminderTime || '09:00') : null),
  };
}

/**
 * Main parser that accepts shared text from any source (single task, Task Flow transfer, JSON, checklists, multi-task blocks)
 * across all 10 supported languages (en, ru, es, de, fr, it, zh, ja, ko, hi)
 * and returns an array of valid task objects with extracted dates, times, priorities, reminders, and notes.
 */
export function parseSharedTasks(text, options = {}) {
  if (!text || typeof text !== 'string') return [];
  const trimmed = text.trim();
  if (!trimmed) return [];

  const { defaultImg = '', defaultAttachments = [], themeReducer = {} } = options;

  // 1. Check if input is JSON (e.g. exported from Task Flow or another task manager)
  if (trimmed.startsWith('[') || (trimmed.startsWith('{') && (trimmed.includes('"tasks"') || trimmed.includes('"title"') || trimmed.includes('"taskname"')))) {
    try {
      const parsed = JSON.parse(trimmed);
      const rawArray = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.tasks) ? parsed.tasks : null);
      if (Array.isArray(rawArray) && rawArray.length > 0) {
        return rawArray.map((item, idx) => {
          const rawTitle = item.taskname || item.title || item.name || item.text || `Task ${idx + 1}`;
          const attrs = extractTaskAttributes(String(rawTitle));
          const title = attrs.cleanTitle || String(rawTitle);

          let dueDate = item.completionDate || item.dueDate || item.due || item.date;
          if (!dueDate && attrs.hasExplicitDate) {
            dueDate = attrs.completionDate;
          }

          const time = item.time || item.dueTime || attrs.taskTime || null;
          const normalizedItemPriority = normalizePriorityValue(item.priority);
          const priority = normalizedItemPriority !== 'none' ? normalizedItemPriority : attrs.priority;
          const completed = !!item.completed;
          const rawNotes = typeof item.description === 'string' ? item.description : (item.description?.text || item.notes || '');
          const notes = [rawNotes, attrs.notes].filter(Boolean).join('\n');
          const subtasks = Array.isArray(item.subtasks)
            ? item.subtasks.map((s, sIdx) => ({
                id: `${Date.now()}_${idx}_${sIdx}`,
                text: typeof s === 'string' ? s : (s.text || s.title || ''),
                completed: !!s.completed,
              }))
            : [];

          return {
            id: (Date.now() + idx).toString(),
            taskname: String(title).slice(0, 100),
            description: { text: notes, img: idx === 0 ? defaultImg : '', attachments: idx === 0 ? defaultAttachments : [], url: '' },
            subtasks,
            completed,
            priority: ['low', 'medium', 'high'].includes(priority) ? priority : 'none',
            completionDate: dueDate && dayjs(dueDate).isValid() ? dayjs(dueDate).toISOString() : dayjs().toISOString(),
            time,
            isShared: true,
            doNotOverrideDate: true,
            reminder: attrs.reminder || (themeReducer?.defaultReminderEnabled ? (themeReducer?.defaultReminderTime || '09:00') : null),
          };
        });
      }
    } catch (e) {
      // Continue to text parsing
    }
  }

  // Strip optional leading "Tasks:" / "• Tasks:" / "• Задачи:" header line
  const tasksHeaderStripRegex = new RegExp(`^(?:[•*\\-]\\s*)?${TASKS_LIST_HEADER_PATTERN}\\s*[:：]\\s*\\n+`, 'i');
  let cleanText = trimmed.replace(tasksHeaderStripRegex, '');

  // 2. Multi-task blocks separated by divider line (---, ===, ___, ***)
  const dividerRegex = /\n\s*(?:-{3,}|={3,}|_{3,}|\*{3,})\s*\n/;
  if (dividerRegex.test(cleanText)) {
    const rawBlocks = cleanText.split(dividerRegex).map((b) => b.trim()).filter(Boolean);
    if (rawBlocks.length > 1) {
      return rawBlocks.map((block, idx) =>
        parseSingleTaskBlock(block, {
          defaultImg: idx === 0 ? defaultImg : '',
          defaultAttachments: idx === 0 ? defaultAttachments : [],
          themeReducer,
          index: idx,
        })
      );
    }
  }

  // 3. Repeating "Task: ..." / "Задача: ..." / "Tarea: ..." headers across all 10 languages
  const repeatingTaskHeaderRegex = new RegExp(`(?:^|\\n)\\s*${TASK_HEADER_PATTERN}\\s*[:：]\\s*`, 'gi');
  const repeatingTaskSplitRegex = new RegExp(`(?=(?:^|\\n)\\s*${TASK_HEADER_PATTERN}\\s*[:：]\\s*)`, 'i');
  const taskHeaderMatches = cleanText.match(repeatingTaskHeaderRegex);
  if (taskHeaderMatches && taskHeaderMatches.length > 1) {
    const rawBlocks = cleanText.split(repeatingTaskSplitRegex).map((b) => b.trim()).filter(Boolean);
    if (rawBlocks.length > 1) {
      return rawBlocks.map((block, idx) =>
        parseSingleTaskBlock(block, {
          defaultImg: idx === 0 ? defaultImg : '',
          defaultAttachments: idx === 0 ? defaultAttachments : [],
          themeReducer,
          index: idx,
        })
      );
    }
  }

  // 4. Multiple lines check (checklist items OR one task per line, e.g. birthdays list!)
  const textLines = cleanText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (textLines.length >= 2) {
    // Check if every line is a checklist/bullet item
    const isAllListItems = textLines.every((l) => /^(?:[-*•○✓✔]|\d+[\.)]|\[[ xX✓✔]\]|☑️|🔲|☐)/i.test(l));
    if (isAllListItems) {
      return textLines.map((line, idx) => {
        const match = line.match(/^(?:[-*•○✓✔]|\d+[\.)]|☑️|🔲|☐)?\s*(?:\[([ xX✓✔])\])?\s*(.+)/i);
        const isCompleted =
          match && match[1]
            ? ['x', '✓', '✔'].includes(match[1].toLowerCase())
            : line.startsWith('☑️') || line.startsWith('✓') || line.startsWith('✔');
        const rawContent = match && match[2] ? match[2].trim() : line;
        const attrs = extractTaskAttributes(rawContent);

        return {
          id: (Date.now() + idx).toString(),
          taskname: (attrs.cleanTitle || rawContent).slice(0, 100),
          description: { text: attrs.notes, img: idx === 0 ? defaultImg : '', attachments: idx === 0 ? defaultAttachments : [], url: '' },
          subtasks: [],
          completed: isCompleted,
          priority: attrs.priority,
          completionDate: attrs.completionDate ? dayjs(attrs.completionDate).toISOString() : dayjs().toISOString(),
          time: attrs.taskTime,
          isShared: true,
          doNotOverrideDate: true,
          reminder: attrs.reminder || (themeReducer?.defaultReminderEnabled ? (themeReducer?.defaultReminderTime || '09:00') : null),
        };
      });
    }

    // Check if multiple lines have explicit dates (like birthdays list!)
    const linesWithAttrs = textLines.map((l) => ({ line: l, attrs: extractTaskAttributes(l) }));
    const linesWithDateCount = linesWithAttrs.filter((item) => item.attrs.hasExplicitDate).length;

    // If at least 2 lines (and at least 40% of lines) have explicit dates, it is a multi-task list!
    if (linesWithDateCount >= 2 && linesWithDateCount >= textLines.length * 0.4) {
      return linesWithAttrs.map((item, idx) => {
        const { line, attrs } = item;
        return {
          id: (Date.now() + idx).toString(),
          taskname: (attrs.cleanTitle || line).slice(0, 100),
          description: { text: attrs.notes, img: idx === 0 ? defaultImg : '', attachments: idx === 0 ? defaultAttachments : [], url: '' },
          subtasks: [],
          completed: false,
          priority: attrs.priority,
          completionDate: attrs.completionDate ? dayjs(attrs.completionDate).toISOString() : dayjs().toISOString(),
          time: attrs.taskTime,
          isShared: true,
          doNotOverrideDate: true,
          reminder: attrs.reminder || (themeReducer?.defaultReminderEnabled ? (themeReducer?.defaultReminderTime || '09:00') : null),
        };
      });
    }
  }

  // 5. Fallback: Parse as a single rich task block
  return [
    parseSingleTaskBlock(cleanText, {
      defaultImg,
      defaultAttachments,
      themeReducer,
      index: 0,
    }),
  ];
}
