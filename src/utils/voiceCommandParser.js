import dayjs from 'dayjs';
import {
  EN_MONTHS,
  RU_MONTHS,
  ES_MONTHS,
  DE_MONTHS,
  FR_MONTHS,
  IT_MONTHS,
  HI_MONTHS,
} from './taskShareParser';
import {
  extractTaskAmountAndCurrency,
  extractGroceryQuantity,
  isPriceBoardType,
} from './currencyHelper';

const EN_ONES = {
  zero: 0, one: 1, a: 1, an: 1, two: 2, couple: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const EN_TENS = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const RU_ONES = {
  ноль: 0, один: 1, одна: 1, одно: 1, одну: 1, два: 2, две: 2, пару: 2, пара: 2,
  три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10,
  одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15,
  шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19,
};
const RU_TENS = {
  двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60,
  семьдесят: 70, восемьдесят: 80, девяносто: 90,
};

const EN_WEEKDAYS = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
};

const RU_WEEKDAYS = {
  воскресенье: 0, воскресение: 0, вс: 0,
  понедельник: 1, пн: 1,
  вторник: 2, вт: 2,
  среда: 3, среду: 3, ср: 3,
  четверг: 4, чт: 4,
  пятница: 5, пятницу: 5, пт: 5,
  суббота: 6, субботу: 6, сб: 6,
};

export function detectSpokenLanguage(text) {
  const s = String(text || '');
  if (/[\u0900-\u097F]/.test(s)) return 'hi';
  if (/[\uAC00-\uD7AF]/.test(s)) return 'ko';
  if (/[\u3040-\u30FF]/.test(s)) return 'ja';
  if (/[\u4E00-\u9FFF]/.test(s)) return 'zh';
  const cyrCount = (s.match(/[А-Яа-яЁё]/g) || []).length;
  const latCount = (s.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
  if (cyrCount > 0 && latCount > 0) {
    if (cyrCount >= latCount * 1.8) return 'ru';
    if (latCount >= cyrCount * 1.8) return 'en';
    return 'mixed';
  }
  if (cyrCount > 0) return 'ru';
  if (/\b(?:mañana|hoy|tarea|compras|prioridad|alarma)\b|[ñ¿¡]/i.test(s)) return 'es';
  if (/\b(?:morgen|heute|aufgabe|einkaufsliste|priorität|wecker)\b|[äöüß]/i.test(s)) return 'de';
  if (/\b(?:demain|aujourd'hui|tâche|courses|priorité|alarme)\b/i.test(s)) return 'fr';
  if (/\b(?:domani|oggi|attività|spesa|priorità|sveglia)\b/i.test(s)) return 'it';
  return 'en';
}

/**
 * Converts common spoken EN & RU number words into digits (e.g. "two packs" -> "2 packs",
 * "двадцать пять" -> "25", "four dollars" -> "4 dollars") while avoiding articles like "a"/"an"
 * unless directly followed by a unit or currency.
 */
export function normalizeSpokenNumbers(text) {
  if (!text || typeof text !== 'string') return '';
  let out = text;

  // Compound EN tens + ones: "twenty five" -> "25"
  const enTensKeys = Object.keys(EN_TENS).join('|');
  const enUnitKeys = Object.keys(EN_ONES).filter((k) => k !== 'a' && k !== 'an' && k !== 'couple' && k !== 'dozen').join('|');
  out = out.replace(
    new RegExp(`\\b(${enTensKeys})[\\s-]+(${enUnitKeys})\\b`, 'gi'),
    (_, t, u) => String(EN_TENS[t.toLowerCase()] + EN_ONES[u.toLowerCase()])
  );
  // Single EN tens
  out = out.replace(
    new RegExp(`\\b(${enTensKeys})\\b`, 'gi'),
    (_, t) => String(EN_TENS[t.toLowerCase()])
  );
  // Single EN ones (excluding "a"/"an" so we don't turn "buy a car" into "buy 1 car")
  const enSafeOnes = Object.keys(EN_ONES).filter((k) => k !== 'a' && k !== 'an').join('|');
  out = out.replace(
    new RegExp(`\\b(${enSafeOnes})\\b`, 'gi'),
    (_, u) => String(EN_ONES[u.toLowerCase()])
  );

  // Compound RU tens + ones: "двадцать пять" -> "25"
  const ruTensKeys = Object.keys(RU_TENS).join('|');
  const ruUnitKeys = Object.keys(RU_ONES).filter((k) => k !== 'пару' && k !== 'пара').join('|');
  out = out.replace(
    new RegExp(`(?<![А-Яа-яЁё])(${ruTensKeys})\\s+(${ruUnitKeys})(?![А-Яа-яЁё])`, 'gi'),
    (_, t, u) => String(RU_TENS[t.toLowerCase()] + RU_ONES[u.toLowerCase()])
  );
  out = out.replace(
    new RegExp(`(?<![А-Яа-яЁё])(${ruTensKeys})(?![А-Яа-яЁё])`, 'gi'),
    (_, t) => String(RU_TENS[t.toLowerCase()])
  );
  const ruAllOnes = Object.keys(RU_ONES).join('|');
  out = out.replace(
    new RegExp(`(?<![А-Яа-яЁё])(${ruAllOnes})(?![А-Яа-яЁё])`, 'gi'),
    (_, u) => String(RU_ONES[u.toLowerCase()])
  );

  // RU "сто" -> 100 when before currency or standalone
  out = out.replace(/(?<![А-Яа-яЁё])сто(?=\s+(?:руб|долл|евро|€|\$|₽|$))/gi, '100');

  return out;
}

function capitalizeFirst(str) {
  const s = String(str || '').trim();
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function cleanResidualPunctuation(str) {
  return String(str || '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,+/g, ',')
    .replace(/^[\s,;:.–—-]+/g, '')
    .replace(/[\s,;:.–—-]+$/g, '')
    .trim();
}

function normalizeYear(rawYear, nowDayjs) {
  if (!rawYear) return nowDayjs.year();
  const num = parseInt(rawYear, 10);
  if (isNaN(num)) return nowDayjs.year();
  return num < 100 ? 2000 + num : num;
}

function findBoardByType(boards, types) {
  if (!Array.isArray(boards)) return null;
  for (const t of types) {
    const found = boards.find((b) => b && String(b.type || '').toLowerCase() === t);
    if (found) return found;
  }
  return null;
}

function findBoardByNameFuzzy(boards, rawQuery) {
  if (!Array.isArray(boards) || !rawQuery) return null;
  const q = String(rawQuery).trim().toLowerCase();
  if (!q) return null;
  // Exact match first
  let hit = boards.find((b) => b && String(b.name || '').trim().toLowerCase() === q);
  if (hit) return hit;
  // Alias for Main / Основная
  if (q === 'main' || q === 'основная' || q === 'главная' || q === 'основной') {
    hit = boards.find((b) => b && (String(b.id) === 'main' || String(b.name || '').toLowerCase() === 'main'));
    if (hit) return hit;
  }
  // StartsWith / contains match
  hit = boards.find((b) => {
    const nm = String(b?.name || '').trim().toLowerCase();
    return nm && (nm.startsWith(q) || q.startsWith(nm));
  });
  return hit || null;
}

/**
 * Normalizes spoken currency phrases (e.g. "by 4 dollars", "for 4 bucks", "по 4 доллара", "по 120 рублей")
 * into currency-tagged tokens so extractTaskAmountAndCurrency parses them accurately.
 */
function parseSpokenPriceAndQty(itemText, boardType) {
  let working = normalizeSpokenNumbers(itemText.trim());
  const isGrocery = boardType === 'grocery' || boardType === 'shopping';
  const isPriceBoard = isPriceBoardType(boardType);

  let quantity = isGrocery ? 1 : undefined;
  let price = undefined;
  let currency = undefined;

  // 1. Spoken quantity with units: "2 packs", "2 bottles", "2 pcs", "x 2", "2 пачки", "2 штуки", "2 шт", "2 бутылки", "2 упаковки"
  if (isGrocery) {
    const qtyUnitRe = /(?:^|\s)(\d+)\s*(?:packs?|pk|bottles?|cans?|boxes?|bags?|jars?|pcs?|pieces?|items?|units?|kg|lbs?|пач(?:ки|ек|ка|ку)?|упаков(?:ки|ок|ка|ку)?|бут(?:ылки|ылок|ылка|ылку)?|штук[иау]?|шт\.?|банок|банки|банка|кг)(?=$|\s|[,;.)])/i;
    const qtyMatch = working.match(qtyUnitRe);
    if (qtyMatch) {
      const q = parseInt(qtyMatch[1], 10);
      if (q >= 1 && q <= 9999) {
        quantity = q;
        working = working.replace(qtyMatch[0], ' ').replace(/\s{2,}/g, ' ').trim();
      }
    } else {
      const parsedQty = extractGroceryQuantity(working);
      if (parsedQty !== null) {
        quantity = parsedQty;
        working = working
          .replace(/(?:^|\s)(?:x|х|×|\*)\s*\d+(?=$|\s|[.,!?)])/i, ' ')
          .replace(/(?:^|\s)\d+\s*(?:x|х|×)(?=$|\s|[.,!?)])/i, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim();
      }
    }
  }

  // 2. Spoken price connectors: "by 4 dollars", "for 4 dollars", "at $4", "4 bucks", "по 4 доллара", "за 120 рублей", "по 5 евро"
  const spokenPricePatterns = [
    // EN: "by/for/at/$ 4.50 dollars/bucks/euros/rubles/pounds"
    {
      re: /(?:^|\s)(?:by|for|at|each|price:?|cost:?)\s*([$€£¥₽₹₩])?\s*(\d+(?:[.,]\d{1,2})?)\s*(dollars?|dollards?|bucks?|usd|euros?|eur|rubles?|rub|pounds?|gbp)?(?:\s+each)?(?=$|\s|[,;.)])/i,
      symIdx: 1, numIdx: 2, wordIdx: 3,
    },
    // EN: "4 dollars", "4.50 bucks", "4 euros" (without preposition)
    {
      re: /(?:^|\s)(\d+(?:[.,]\d{1,2})?)\s*(dollars?|dollards?|bucks?|usd|euros?|eur|rubles?|rub|pounds?|gbp)(?:\s+each)?(?=$|\s|[,;.)])/i,
      symIdx: -1, numIdx: 1, wordIdx: 2,
    },
    // RU: "по/за/цена 4 доллара / 120 рублей / 5 евро"
    {
      re: /(?:^|\s)(?:по|за|цена:?)\s*([$€£¥₽])?\s*(\d+(?:[.,]\d{1,2})?)\s*(доллар(?:а|ов|ами)?|бакс(?:а|ов)?|рубл(?:ей|я|ь)?|руб\.?|р\.?|евро|usd|eur|rub)?(?=$|\s|[,;.)])/i,
      symIdx: 1, numIdx: 2, wordIdx: 3,
    },
    // RU: "120 рублей", "4 доллара", "5 евро" (without preposition)
    {
      re: /(?:^|\s)(\d+(?:[.,]\d{1,2})?)\s*(доллар(?:а|ов)?|бакс(?:а|ов)?|рубл(?:ей|я|ь)?|руб\.?|евро)(?=$|\s|[,;.)])/i,
      symIdx: -1, numIdx: 1, wordIdx: 2,
    },
  ];

  const mapWordToCurrency = (sym, word) => {
    if (sym === '$') return 'USD';
    if (sym === '€') return 'EUR';
    if (sym === '£') return 'GBP';
    if (sym === '₽') return 'RUB';
    const w = String(word || '').toLowerCase();
    if (!w) return undefined;
    if (/^doll|^buck|^usd|^доллар|^бакс/.test(w)) return 'USD';
    if (/^eur|^евро/.test(w)) return 'EUR';
    if (/^rub|^рубл|^руб|^р\.?$/.test(w)) return 'RUB';
    if (/^pound|^gbp/.test(w)) return 'GBP';
    return undefined;
  };

  for (const pat of spokenPricePatterns) {
    const m = working.match(pat.re);
    if (m) {
      const numVal = parseFloat(String(m[pat.numIdx]).replace(',', '.'));
      if (Number.isFinite(numVal) && numVal > 0) {
        price = numVal;
        const sym = pat.symIdx > 0 ? m[pat.symIdx] : '';
        const word = pat.wordIdx > 0 ? m[pat.wordIdx] : '';
        currency = mapWordToCurrency(sym, word);
        working = working.replace(m[0], ' ').replace(/\s{2,}/g, ' ').trim();
        break;
      }
    }
  }

  // 3. Fallback to standard currencyHelper parser (e.g. "$4.50", "milk 15", "молоко 15")
  if (price === undefined) {
    const parsed = extractTaskAmountAndCurrency(working, {
      allowBareTrailing: isPriceBoard,
      boardType,
    });
    if (parsed.amount > 0) {
      price = parsed.amount;
      if (parsed.currency && !currency) currency = parsed.currency;
      // Strip explicit currency or bare trailing number from grocery display title if it was purely trailing
      working = working
        .replace(/(?:^|\s)[$€£¥₽]\s*\d+(?:[.,]\d{1,2})?\s*$/i, '')
        .replace(/(?:^|\s)\d+(?:[.,]\d{1,2})?\s*[$€£¥₽]\s*$/i, '')
        .trim();
      if (isPriceBoard) {
        const trailingBare = working.match(/^(.*\S)\s+(\d+(?:[.,]\d{1,2})?)\s*$/);
        if (trailingBare && parseFloat(trailingBare[2].replace(',', '.')) === price) {
          working = trailingBare[1].trim();
        }
      }
    }
  }

  const cleanTitle = capitalizeFirst(cleanResidualPunctuation(working));
  return {
    title: cleanTitle || capitalizeFirst(cleanResidualPunctuation(itemText)),
    itemQuantity: quantity,
    itemPrice: price,
    itemCurrency: currency,
  };
}

/**
 * Splits a dictated list body into individual list item chunks.
 * Splits on commas, semicolons, newlines, and standalone EN/RU item connectors ("and", "next", "also", "plus", "и", "далее", "ещё", "плюс").
 */
export function splitVoiceListItems(listBody) {
  if (!listBody || typeof listBody !== 'string') return [];
  // Protect "4 dollars and 50 cents" style decimals before splitting on "and"
  let safe = listBody.trim();
  safe = safe.replace(/(\d+)\s+(?:dollars?|bucks?)\s+and\s+(\d+)\s+cents?/gi, '$1.$2 dollars');
  safe = safe.replace(/(\d+)\s+рубл(?:ей|я|ь)\s+и\s+(\d+)\s+копе(?:ек|йки|йка)/gi, '$1.$2 рублей');

  const rawChunks = safe
    .split(/\s*(?:[,;、，；\n]+|\b(?:and|next|also|plus|y|und|et|e|poi|auch)\b|(?<![А-Яа-яЁё])(?:и|далее|ещ[её]|плюс|потом)(?![А-Яа-яЁё])|(?:和|还有|以及|そして|また|그리고|और))\s*/i)
    .map((c) => cleanResidualPunctuation(c))
    .filter((c) => c.length > 0);

  return rawChunks;
}

function extractTimeSlot(text, nowDayjs) {
  let working = text;
  let time = null;
  let dateAdjustDays = 0;

  // 1. Relative time: "in 30 minutes", "in 2 hours", "через 30 минут", "через 2 часа"
  const relEn = working.match(/(?:^|[\s,])in\s+(\d+)\s+(minutes?|mins?|hours?|hrs?)(?=$|[\s,.;!?])/i);
  const relRu = !relEn
    ? working.match(/(?:^|[\s,])через\s+(\d+)\s+(минут[уы]?|мин\.?|час(?:а|ов)?)(?=$|[\s,.;!?])/i)
    : null;
  const relMatch = relEn || relRu;
  if (relMatch) {
    const qty = parseInt(relMatch[1], 10);
    const unit = relMatch[2].toLowerCase();
    const isHours = unit.startsWith('h') || unit.startsWith('час');
    const target = nowDayjs.add(qty, isHours ? 'hour' : 'minute');
    time = target.format('HH:mm');
    dateAdjustDays = target.startOf('day').diff(nowDayjs.startOf('day'), 'day');
    working = working.replace(relMatch[0], ' ');
    return { text: working, time, dateAdjustDays };
  }

  // 2. Spoken fractional hours: "half past 3 pm", "quarter past 3", "quarter to 4"
  const halfPast = working.match(/(?:^|[\s,])(?:(?:at|around|by|for)\s+)?(?:the\s+)?half\s+past\s+(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)?(?=$|[\s,.;!?])/i);
  if (halfPast) {
    let h = parseInt(halfPast[1], 10);
    const mer = (halfPast[2] || '').toLowerCase().replace(/\./g, '');
    if (h >= 0 && h <= 23) {
      if (mer === 'pm' && h < 12) h += 12;
      if (mer === 'am' && h === 12) h = 0;
      time = `${String(h).padStart(2, '0')}:30`;
      working = working.replace(halfPast[0], ' ');
      return { text: working, time, dateAdjustDays };
    }
  }
  const quarterMatch = working.match(/(?:^|[\s,])(?:(?:at|around|by|for)\s+)?(?:a\s+)?quarter\s+(past|after|to|of|before)\s+(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)?(?=$|[\s,.;!?])/i);
  if (quarterMatch) {
    const dir = quarterMatch[1].toLowerCase();
    let h = parseInt(quarterMatch[2], 10);
    const mer = (quarterMatch[3] || '').toLowerCase().replace(/\./g, '');
    if (h >= 0 && h <= 23) {
      if (mer === 'pm' && h < 12) h += 12;
      if (mer === 'am' && h === 12) h = 0;
      const isBefore = dir === 'to' || dir === 'of' || dir === 'before';
      if (isBefore) {
        h = (h + 23) % 24;
        time = `${String(h).padStart(2, '0')}:45`;
      } else {
        time = `${String(h).padStart(2, '0')}:15`;
      }
      working = working.replace(quarterMatch[0], ' ');
      return { text: working, time, dateAdjustDays };
    }
  }

  // 3. Spoken RU hours + minutes: "в 12 часов 30 минут", "на 3 часа 45 минут"
  const ruHoursMin = working.match(/(?:^|[\s,])(?:(?:в|во|на|к|ко|около|до)\s+)?(\d{1,2})\s+час(?:а|ов)?\s+(\d{1,2})\s+минут[уы]?(?:\s*(утра|вечера|дня|ночи))?(?=$|[\s,.;!?])/i);
  if (ruHoursMin) {
    let h = parseInt(ruHoursMin[1], 10);
    const min = parseInt(ruHoursMin[2], 10);
    const mer = (ruHoursMin[3] || '').toLowerCase();
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      if ((mer === 'вечера' || mer === 'дня') && h < 12) h += 12;
      if (mer === 'ночи' && h === 12) h = 0;
      time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      working = working.replace(ruHoursMin[0], ' ');
      return { text: working, time, dateAdjustDays };
    }
  }

  // 4. Explicit EN/RU/multilingual time with prepositions or AM/PM:
  //    Ordered most-specific first so "at 3 45 pm" isn't partially consumed as "at 3".
  const explicitPatterns = [
    // With preposition & required colon/h minutes: "at 3:45 pm", "на 12:30", "к 15:45", "by 15:45", "around 3:45 pm", "à 15h45", "a las 15:45"
    /(?:^|[\s,])(?:time\s*:?\s*|at\s+(?:the\s+)?|around\s+|by\s+|for\s+|until\s+|before\s+|время\s*:?\s*|в\s+|во\s+|на\s+|к\s+|ко\s+|около\s+|до\s+|a\s+las\s+|um\s+|à\s+|alle\s+)(\d{1,2})[:h](\d{2})\s*(a\.?m\.?|p\.?m\.?|утра|вечера|дня|ночи|часов|часа|час|uhr)?(?=$|[\s,.;!?)])/i,
    // Spoken space-separated minutes when STT drops colon: "at 3 45 pm", "на 12 30"
    /(?:^|[\s,])(?:time\s*:?\s*|at\s+(?:the\s+)?|around\s+|by\s+|время\s*:?\s*|в\s+|во\s+|на\s+|к\s+|ко\s+|около\s+)(\d{1,2})\s+([0-5]\d)\s*(a\.?m\.?|p\.?m\.?|утра|вечера|дня|ночи)?(?=$|[\s,.;!?)])/i,
    // With preposition & bare hour (no minutes): "at 9 am", "в 9 утра", "at 15", "на 12 часов"
    /(?:^|[\s,])(?:time\s*:?\s*|at\s+(?:the\s+)?|around\s+|by\s+|for\s+|until\s+|before\s+|время\s*:?\s*|в\s+|во\s+|на\s+|к\s+|ко\s+|около\s+|до\s+|a\s+las\s+|um\s+|à\s+|alle\s+)(\d{1,2})()\s*(a\.?m\.?|p\.?m\.?|утра|вечера|дня|ночи|часов|часа|час|uhr)?(?=$|[\s,.;!?)])/i,
    // Standalone with AM/PM: "3:45 pm", "12:50 am", "9 pm"
    /(?:^|[\s,])(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?=$|[\s,.;!?)])/i,
    // Standalone HH:MM (24h): "15:45", "12:30"
    /(?:^|[\s,])(\d{1,2}):(\d{2})(?=$|[\s,.;!?)])/,
  ];

  for (const re of explicitPatterns) {
    const m = working.match(re);
    if (!m) continue;
    let h = parseInt(m[1], 10);
    const hasMinutes = m[2] !== undefined && m[2] !== '';
    const min = hasMinutes ? parseInt(m[2], 10) : 0;
    const meridiem = (m[3] || '').toLowerCase().replace(/\./g, '');
    if (isNaN(h) || h < 0 || h > 23 || isNaN(min) || min < 0 || min > 59) continue;

    // Avoid matching standalone bare numbers like "at 4 dollars", "на 2 дня", "на 15 мая", "for 3 packs"
    const afterIdx = (m.index || 0) + m[0].length;
    const trailingSlice = working.slice(afterIdx, afterIdx + 20).trim().toLowerCase();
    if (
      !hasMinutes &&
      !meridiem &&
      /^(?:dollars?|bucks?|euros?|rubles?|packs?|pcs?|days?|weeks?|months?|years?|доллар|рубл|евро|пач|дн|недел|месяц|год|янв|фев|мар|апр|ма[йя]|июн|июл|авг|сен|окт|ноя|дек|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/.test(trailingSlice)
    ) {
      continue;
    }

    if (meridiem === 'pm' || meridiem === 'вечера' || meridiem === 'дня') {
      if (h < 12) h += 12;
    } else if (meridiem === 'am' || meridiem === 'ночи') {
      if (h === 12) h = 0;
    }

    time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    working = working.replace(m[0], ' ');
    return { text: working, time, dateAdjustDays };
  }

  // 5. Named time of day across languages: "at the noon", "at noon", "around noon", "midday", "at midnight", "tonight", "в полдень", "на полдень", "в полночь", "утром", "днём", "вечером", etc.
  const namedTimes = [
    { re: /(?:^|[\s,])(?:(?:at|around|by|for)\s+)?(?:the\s+)?(?:noon|midday)(?=$|[\s,.;!?])/i, val: '12:00' },
    { re: /(?:^|[\s,])(?:(?:at|around|by)\s+)?(?:the\s+)?midnight(?=$|[\s,.;!?])/i, val: '00:00' },
    { re: /(?:^|[\s,])(?:in\s+the\s+|this\s+)?morning(?=$|[\s,.;!?])/i, val: '09:00' },
    { re: /(?:^|[\s,])(?:in\s+the\s+|this\s+)?afternoon(?=$|[\s,.;!?])/i, val: '14:00' },
    { re: /(?:^|[\s,])(?:in\s+the\s+|this\s+)?evening(?=$|[\s,.;!?])/i, val: '18:00' },
    { re: /(?:^|[\s,])tonight(?=$|[\s,.;!?])/i, val: '20:00' },
    { re: /(?:^|[\s,])(?:(?:в|во|на|к|ко|около)\s+)?полд(?:ень|ня|ню)(?=$|[\s,.;!?])/i, val: '12:00' },
    { re: /(?:^|[\s,])(?:(?:в|во|на|к|ко|около)\s+)?полноч[ьи](?=$|[\s,.;!?])/i, val: '00:00' },
    { re: /(?:^|[\s,])(?:на\s+)?утром?(?=$|[\s,.;!?])/i, val: '09:00' },
    { re: /(?:^|[\s,])(?:на\s+)?дн[её]м(?=$|[\s,.;!?])/i, val: '13:00' },
    { re: /(?:^|[\s,])(?:на\s+)?вечером?(?=$|[\s,.;!?])/i, val: '18:00' },
    { re: /(?:^|[\s,])(?:al\s+mediodía|mittags|um\s+mittag|à\s+midi|a\s+mezzogiorno)(?=$|[\s,.;!?])/i, val: '12:00' },
    { re: /(?:中午|正午|정오|दोपहर)/, val: '12:00' },
  ];
  for (const nt of namedTimes) {
    const m = working.match(nt.re);
    if (m) {
      time = nt.val;
      working = working.replace(m[0], ' ');
      break;
    }
  }

  return { text: working, time, dateAdjustDays };
}

function extractDateSlot(text, nowDayjs) {
  let working = text;
  let dateKey = null;

  // 1. Explicit slash/dot/ISO dates: "date: 12/25/26", "12/25/2026", "25.12.26", "2026-12-25", "date 12 25 26"
  const isoMatch = working.match(/(?:^|[\s,])(?:date\s*:?\s*|дата\s*:?\s*|on\s+)?(\d{4})-(\d{1,2})-(\d{1,2})(?=$|[\s,.;!?])/i);
  if (isoMatch) {
    const d = dayjs(`${isoMatch[1]}-${String(isoMatch[2]).padStart(2, '0')}-${String(isoMatch[3]).padStart(2, '0')}`);
    if (d.isValid()) {
      dateKey = d.format('YYYY-MM-DD');
      working = working.replace(isoMatch[0], ' ');
      return { text: working, dateKey };
    }
  }

  // US MM/DD(/YY) or spoken "date 12 25 26"
  const slashMatch = working.match(/(?:^|[\s,])(?:date\s*:?\s*|on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=$|[\s,.;!?])/i);
  if (slashMatch) {
    const m = parseInt(slashMatch[1], 10);
    const day = parseInt(slashMatch[2], 10);
    const year = normalizeYear(slashMatch[3], nowDayjs);
    if (m >= 1 && m <= 12 && day >= 1 && day <= 31) {
      const d = dayjs(`${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
      if (d.isValid()) {
        dateKey = d.format('YYYY-MM-DD');
        working = working.replace(slashMatch[0], ' ');
        return { text: working, dateKey };
      }
    }
  }

  // EU/RU DD.MM(.YY)
  const dotMatch = working.match(/(?:^|[\s,])(?:date\s*:?\s*|дата\s*:?\s*|на\s+)?(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?=$|[\s,.;!?])/i);
  if (dotMatch) {
    const day = parseInt(dotMatch[1], 10);
    const m = parseInt(dotMatch[2], 10);
    const year = normalizeYear(dotMatch[3], nowDayjs);
    if (m >= 1 && m <= 12 && day >= 1 && day <= 31) {
      const d = dayjs(`${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
      if (d.isValid()) {
        dateKey = d.format('YYYY-MM-DD');
        working = working.replace(dotMatch[0], ' ');
        return { text: working, dateKey };
      }
    }
  }

  // Spoken numeric date with explicit "date" / "дата" keyword: "date 12 25 26"
  const spacedDateMatch = working.match(/(?:^|[\s,])(date|дата)\s*:?\s*(\d{1,2})\s+(\d{1,2})(?:\s+(\d{2,4}))?(?=$|[\s,.;!?])/i);
  if (spacedDateMatch) {
    const isRu = spacedDateMatch[1].toLowerCase() === 'дата';
    const first = parseInt(spacedDateMatch[2], 10);
    const second = parseInt(spacedDateMatch[3], 10);
    const m = isRu ? second : first;
    const day = isRu ? first : second;
    const year = normalizeYear(spacedDateMatch[4], nowDayjs);
    if (m >= 1 && m <= 12 && day >= 1 && day <= 31) {
      const d = dayjs(`${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
      if (d.isValid()) {
        dateKey = d.format('YYYY-MM-DD');
        working = working.replace(spacedDateMatch[0], ' ');
        return { text: working, dateKey };
      }
    }
  }

  // 2. Named EN months: "December 25", "December 25 2026", "25 December"
  const enMonthKeys = Object.keys(EN_MONTHS).sort((a, b) => b.length - a.length).join('|');
  const enNamed1 = working.match(
    new RegExp(`(?:^|[\\s,])(?:date\\s*:?\\s*|on\\s+)?(${enMonthKeys})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{2,4}))?(?=$|[\\s,.;!?])`, 'i')
  );
  if (enNamed1) {
    const m = EN_MONTHS[enNamed1[1].toLowerCase()];
    const day = parseInt(enNamed1[2], 10);
    let year = normalizeYear(enNamed1[3], nowDayjs);
    let d = dayjs(`${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
    if (!enNamed1[3] && d.isValid() && d.isBefore(nowDayjs.startOf('day'))) {
      d = d.add(1, 'year');
    }
    if (d.isValid()) {
      dateKey = d.format('YYYY-MM-DD');
      working = working.replace(enNamed1[0], ' ');
      return { text: working, dateKey };
    }
  }

  // 3. Named RU months: "25 декабря", "дата 25 декабря 2026"
  const ruMonthKeys = Object.keys(RU_MONTHS).sort((a, b) => b.length - a.length).map((k) => k.replace('.', '\\.')).join('|');
  const ruNamed = working.match(
    new RegExp(`(?:^|[\\s,])(?:дата\\s*:?\\s*|на\\s+)?(\\d{1,2})\\s+(${ruMonthKeys})(?:\\s+(\\d{2,4}))?(?=$|[\\s,.;!?])`, 'i')
  );
  if (ruNamed) {
    const day = parseInt(ruNamed[1], 10);
    const m = RU_MONTHS[ruNamed[2].toLowerCase()];
    let year = normalizeYear(ruNamed[3], nowDayjs);
    let d = dayjs(`${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
    if (!ruNamed[3] && d.isValid() && d.isBefore(nowDayjs.startOf('day'))) {
      d = d.add(1, 'year');
    }
    if (d.isValid()) {
      dateKey = d.format('YYYY-MM-DD');
      working = working.replace(ruNamed[0], ' ');
      return { text: working, dateKey };
    }
  }

  // 4. Relative days across all 10 languages
  const relDayRules = [
    { re: /(?:^|[\s,])(?:(?:date\s*:?\s*|for\s+|by\s+|on\s+))?day\s+after\s+tomorrow(?=$|[\s,.;!?])/i, addDays: 2 },
    { re: /(?:^|[\s,])(?:(?:date\s*:?\s*|for\s+|by\s+|on\s+))?tomorrow(?=$|[\s,.;!?])/i, addDays: 1 },
    { re: /(?:^|[\s,])(?:(?:date\s*:?\s*|for\s+|by\s+|on\s+))?today(?=$|[\s,.;!?])/i, addDays: 0 },
    { re: /(?:^|[\s,])(?:(?:дата\s*:?\s*|на\s+|к\s+|до\s+))?послезавтра(?=$|[\s,.;!?])/i, addDays: 2 },
    { re: /(?:^|[\s,])(?:(?:дата\s*:?\s*|на\s+|к\s+|до\s+))?завтра(?=$|[\s,.;!?])/i, addDays: 1 },
    { re: /(?:^|[\s,])(?:(?:дата\s*:?\s*|на\s+|к\s+|до\s+))?сегодня(?=$|[\s,.;!?])/i, addDays: 0 },
    // ES / DE / FR / IT
    { re: /(?:^|[\s,])(?:(?:para\s+|für\s+|pour\s+|per\s+))?(?:pasado\s+mañana|übermorgen|après-demain|dopodomani)(?=$|[\s,.;!?])/i, addDays: 2 },
    { re: /(?:^|[\s,])(?:(?:para\s+|für\s+|pour\s+|per\s+))?(?:mañana|morgen|demain|domani)(?=$|[\s,.;!?])/i, addDays: 1 },
    { re: /(?:^|[\s,])(?:(?:para\s+|für\s+|pour\s+|per\s+))?(?:hoy|heute|aujourd'hui|oggi)(?=$|[\s,.;!?])/i, addDays: 0 },
    // ZH / JA / KO / HI
    { re: /(?:后天|明後日|모레|परसों)/, addDays: 2 },
    { re: /(?:明天|明日|내일|कल)/, addDays: 1 },
    { re: /(?:今天|今日|오늘|आज)/, addDays: 0 },
  ];
  // Also support ES/DE/FR/IT/HI named months like "25 diciembre", "25 Dezember", "25 décembre", "25 dicembre"
  const extraLatinMonths = { ...ES_MONTHS, ...DE_MONTHS, ...FR_MONTHS, ...IT_MONTHS, ...HI_MONTHS };
  const extraMonthKeys = Object.keys(extraLatinMonths).sort((a, b) => b.length - a.length).map((k) => k.replace('.', '\\.')).join('|');
  const extraNamed = working.match(
    new RegExp(`(?:^|[\\s,])(?:fecha|datum|date|data|तारीख)?\\s*:?\\s*(\\d{1,2})\\s+(?:de\\s+)?(${extraMonthKeys})(?:\\s+(\\d{2,4}))?(?=$|[\\s,.;!?])`, 'i')
  );
  if (extraNamed) {
    const day = parseInt(extraNamed[1], 10);
    const m = extraLatinMonths[extraNamed[2].toLowerCase()];
    const year = normalizeYear(extraNamed[3], nowDayjs);
    if (m && day >= 1 && day <= 31) {
      let d = dayjs(`${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
      if (!extraNamed[3] && d.isValid() && d.isBefore(nowDayjs.startOf('day'))) d = d.add(1, 'year');
      if (d.isValid()) {
        dateKey = d.format('YYYY-MM-DD');
        working = working.replace(extraNamed[0], ' ');
        return { text: working, dateKey };
      }
    }
  }
  for (const rule of relDayRules) {
    const m = working.match(rule.re);
    if (m) {
      dateKey = nowDayjs.startOf('day').add(rule.addDays, 'day').format('YYYY-MM-DD');
      working = working.replace(m[0], ' ');
      return { text: working, dateKey };
    }
  }

  const inDaysMatch =
    working.match(/(?:^|[\s,])(?:date\s*:?\s*)?in\s+(\d+)\s+days?(?=$|[\s,.;!?])/i) ||
    working.match(/(?:^|[\s,])(?:дата\s*:?\s*)?через\s+(\d+)\s+(?:дней|дня|день)(?=$|[\s,.;!?])/i);
  if (inDaysMatch) {
    const delta = parseInt(inDaysMatch[1], 10);
    if (delta >= 0 && delta <= 3650) {
      dateKey = nowDayjs.startOf('day').add(delta, 'day').format('YYYY-MM-DD');
      working = working.replace(inDaysMatch[0], ' ');
      return { text: working, dateKey };
    }
  }

  // 5. Weekdays EN & RU: "(next|this|on) Friday", "в следующую пятницу"
  const enDowKeys = Object.keys(EN_WEEKDAYS).join('|');
  const enDow = working.match(
    new RegExp(`(?:^|[\\s,])(?:date\\s*:?\\s*|on\\s+)?(next\\s+|this\\s+)?(${enDowKeys})(?=$|[\\s,.;!?])`, 'i')
  );
  if (enDow) {
    const targetDow = EN_WEEKDAYS[enDow[2].toLowerCase()];
    const curDow = nowDayjs.day();
    let delta = (targetDow - curDow + 7) % 7;
    if (delta === 0) delta = 7;
    if (enDow[1] && enDow[1].trim().toLowerCase() === 'next' && delta < 7) {
      // "next Friday" when today is Tuesday -> upcoming Friday (+3) or next week if today is Friday (+7)
    }
    dateKey = nowDayjs.startOf('day').add(delta, 'day').format('YYYY-MM-DD');
    working = working.replace(enDow[0], ' ');
    return { text: working, dateKey };
  }

  const ruDowKeys = Object.keys(RU_WEEKDAYS).sort((a, b) => b.length - a.length).join('|');
  const ruDow = working.match(
    new RegExp(`(?:^|[\\s,])(?:дата\\s*:?\\s*)?(?:(?:в|во|на)\\s+)?(?:(?:следующ(?:ий|ую|ее)|эт(?:от|у|о))\\s+)?(${ruDowKeys})(?=$|[\\s,.;!?])`, 'i')
  );
  if (ruDow) {
    const targetDow = RU_WEEKDAYS[ruDow[1].toLowerCase()];
    const curDow = nowDayjs.day();
    let delta = (targetDow - curDow + 7) % 7;
    if (delta === 0) delta = 7;
    dateKey = nowDayjs.startOf('day').add(delta, 'day').format('YYYY-MM-DD');
    working = working.replace(ruDow[0], ' ');
    return { text: working, dateKey };
  }

  return { text: working, dateKey };
}

/**
 * Main zero-AI EN/RU Voice Command Parser.
 * Supports:
 * - Structured commands ("Task: ..., date: 12/25/26, time: 12:50 am, priority: high")
 * - Natural shorthand ("Call dentist tomorrow at 2:30 PM high priority")
 * - Batch Grocery / Quick List / Packing creation ("Create grocery list: milk, honey, water 2 packs by 4 dollars")
 * - Full English & Russian pattern parity
 */
export function parseVoiceCommand(rawText, options = {}) {
  const startedAt = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const {
    boards = [],
    activeBoardId = 'main',
    now = new Date(),
  } = options;

  const nowDayjs = dayjs(now);
  const todayKey = nowDayjs.format('YYYY-MM-DD');
  const trimmedRaw = String(rawText || '').trim();
  const detectedLang = detectSpokenLanguage(trimmedRaw);

  const activeBoard =
    (Array.isArray(boards) && boards.find((b) => b && String(b.id || b._id) === String(activeBoardId))) ||
    (Array.isArray(boards) && boards[0]) ||
    { id: 'main', name: 'Main', type: 'standard' };

  let targetBoard = activeBoard;
  let mode = 'single_task';
  let body = trimmedRaw;

  if (!trimmedRaw) {
    return {
      engine: 'rules',
      parseMs: 0,
      detectedLang,
      mode: 'single_task',
      targetBoardId: String(targetBoard.id || targetBoard._id || 'main'),
      targetBoardName: targetBoard.name || 'Main',
      targetBoardType: String(targetBoard.type || 'standard').toLowerCase(),
      tasks: [],
      rawText: trimmedRaw,
    };
  }

  // 1. Check explicit Batch List triggers across all 10 languages
  const listTriggers = [
    {
      re: /^(?:create\s+|make\s+|add\s+to\s+|new\s+)?(?:grocery|shopping)\s*(?:list)?\s*[:,-]?\s*(.+)$/i,
      types: ['grocery', 'shopping'],
    },
    {
      re: /^(?:создать\s+|сделать\s+|добавить\s+в\s+|новый\s+)?(?:список\s+покупок|покупки|продукты)\s*[:,-]?\s*(.+)$/i,
      types: ['grocery', 'shopping'],
    },
    {
      re: /^(?:(?:crear\s+|añadir\s+a\s+)?(?:lista\s+de\s+compras|compras)|(?:neue\s+)?einkaufsliste|(?:créer\s+)?liste\s+de\s+courses|(?:crea\s+)?lista\s+della\s+spesa|购物清单|買い物リスト|장보기\s*목록|किराना\s*सूची)\s*[:：,-]?\s*(.+)$/i,
      types: ['grocery', 'shopping'],
    },
    {
      re: /^(?:create\s+|make\s+|add\s+to\s+|new\s+)?(?:quick\s*list|notes?\s*list)\s*[:,-]?\s*(.+)$/i,
      types: ['simple_list', 'quick_list'],
    },
    {
      re: /^(?:создать\s+|добавить\s+в\s+)?(?:быстрый\s+список|заметки)\s*[:,-]?\s*(.+)$/i,
      types: ['simple_list', 'quick_list'],
    },
    {
      re: /^(?:lista\s+rápida|schnellliste|liste\s+rapide|lista\s+rapida|快速清单|クイックリスト|빠른\s*목록|त्वरित\s*सूची)\s*[:：,-]?\s*(.+)$/i,
      types: ['simple_list', 'quick_list'],
    },
    {
      re: /^(?:create\s+|make\s+|add\s+to\s+)?(?:packing|travel)\s*(?:list)?\s*[:,-]?\s*(.+)$/i,
      types: ['packing'],
    },
    {
      re: /^(?:создать\s+|добавить\s+в\s+)?(?:список\s+вещей|в\s+дорогу)\s*[:,-]?\s*(.+)$/i,
      types: ['packing'],
    },
  ];

  let explicitListTriggered = false;
  for (const trig of listTriggers) {
    const m = body.match(trig.re);
    if (m && m[1] && m[1].trim().length > 0) {
      explicitListTriggered = true;
      mode = 'batch_list';
      body = m[1].trim();
      const matchedBoard = findBoardByType(boards, trig.types);
      if (matchedBoard) {
        targetBoard = matchedBoard;
      } else {
        targetBoard = {
          id: String(activeBoard.id || activeBoard._id || 'main'),
          name: activeBoard.name || 'Main',
          type: trig.types[0],
        };
      }
      break;
    }
  }

  // 2. If not explicitly triggered, check if user is already on a Grocery / Quick List / Packing board
  const activeType = String(activeBoard.type || 'standard').toLowerCase();
  const isActiveBatchBoard = ['grocery', 'shopping', 'simple_list', 'quick_list', 'packing'].includes(activeType);
  if (!explicitListTriggered && isActiveBatchBoard && !/^(?:task|create task|задача|создать задачу)\b/i.test(body)) {
    mode = 'batch_list';
    targetBoard = activeBoard;
  }

  const targetBoardId = String(targetBoard.id || targetBoard._id || 'main');
  const targetBoardName = targetBoard.name || 'Main';
  const targetBoardType = String(targetBoard.type || 'standard').toLowerCase();
  const isQuickList = targetBoardType === 'simple_list' || targetBoardType === 'quick_list';

  // 3. Batch List Mode
  if (mode === 'batch_list') {
    const chunks = splitVoiceListItems(body);
    const items = chunks.map((chunk, idx) => {
      const parsedItem = parseSpokenPriceAndQty(chunk, targetBoardType);
      return {
        tempId: `vitem_${idx}_${Date.now()}`,
        title: parsedItem.title,
        dateKey: isQuickList ? null : todayKey,
        time: null,
        priority: 'none',
        isAlarm: false,
        keepNotificationAllDay: false,
        reminder: isQuickList ? 'None' : null,
        repeatPreset: null,
        itemQuantity: parsedItem.itemQuantity,
        itemPrice: parsedItem.itemPrice,
        itemCurrency: parsedItem.itemCurrency,
        boardId: targetBoardId,
        boardName: targetBoardName,
        boardType: targetBoardType,
        isQuickListItem: isQuickList,
      };
    });

    const elapsed = (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - startedAt;
    return {
      engine: 'rules',
      parseMs: Number(Math.max(0.1, elapsed).toFixed(2)),
      detectedLang,
      mode: 'batch_list',
      targetBoardId,
      targetBoardName,
      targetBoardType,
      tasks: items,
      rawText: trimmedRaw,
    };
  }

  // 4. Single Task Mode — normalize spoken numbers & extract structured + natural slots
  let working = normalizeSpokenNumbers(body);

  // Strip leading task prefixes across all 10 languages
  working = working
    .replace(/^(?:(?:create|add|new)\s+)?task\s*[:,-]?\s*/i, '')
    .replace(/^remind\s+me\s+(?:to\s+)?/i, '')
    .replace(/^(?:(?:создать|добавить|новая)\s+)?задач[ау]\s*[:,-]?\s*/i, '')
    .replace(/^напомни(?:ть)?\s*(?:мне\s+)?/i, '')
    .replace(/^(?:tarea|aufgabe|tâche|attività|任务|タスク|할\s*일|कार्य)\s*[:：,-]?\s*/i, '')
    .trim();

  // Extract explicit board override: "board Payments", "доска Платежи"
  let resolvedBoard = targetBoard;
  const boardMatch = working.match(
    /(?:^|[\s,])(?:board\s*:?\s*|on\s+board\s+|доск[ауе]\s*:?\s*|на\s+доск[уе]\s+)([A-Za-zА-Яа-яЁё0-9 _-]{2,24})(?=$|[\s,.;!?])/i
  );
  if (boardMatch) {
    const candidate = findBoardByNameFuzzy(boards, boardMatch[1]);
    if (candidate) {
      resolvedBoard = candidate;
      working = working.replace(boardMatch[0], ' ');
    }
  }

  // Extract Priority across all 10 languages
  let priority = 'none';
  const prioRules = [
    { re: /(?:^|[\s,])(?:priority\s*:?\s*(?:high|urgent)|(?:high|urgent|super\s+urgent)\s+priority|super\s+urgent|urgent)(?=$|[\s,.;!?])/i, val: 'high' },
    { re: /(?:^|[\s,])(?:priority\s*:?\s*(?:medium|normal)|medium\s+priority)(?=$|[\s,.;!?])/i, val: 'medium' },
    { re: /(?:^|[\s,])(?:priority\s*:?\s*low|low\s+priority)(?=$|[\s,.;!?])/i, val: 'low' },
    { re: /(?:^|[\s,])(?:приоритет\s*:?\s*(?:высокий|срочный|важный)|высокий\s+приоритет|срочно|очень\s+важно)(?=$|[\s,.;!?])/i, val: 'high' },
    { re: /(?:^|[\s,])(?:приоритет\s*:?\s*(?:средний|обычный)|средний\s+приоритет)(?=$|[\s,.;!?])/i, val: 'medium' },
    { re: /(?:^|[\s,])(?:приоритет\s*:?\s*низкий|низкий\s+приоритет)(?=$|[\s,.;!?])/i, val: 'low' },
    { re: /(?:^|[\s,])(?:prioridad\s+alta|urgente|hohe\s+priorität|dringend|priorité\s+haute|priorità\s+alta)(?=$|[\s,.;!?])/i, val: 'high' },
    { re: /(?:高优先级|紧急|優先度高|긴급|높음|उच्च\s*प्राथमिकता)/, val: 'high' },
    { re: /(?:^|[\s,])(?:prioridad\s+media|mittlere\s+priorität|priorité\s+moyenne|priorità\s+media)(?=$|[\s,.;!?])/i, val: 'medium' },
    { re: /(?:^|[\s,])(?:prioridad\s+baja|niedrige\s+priorität|priorité\s+basse|priorità\s+bassa)(?=$|[\s,.;!?])/i, val: 'low' },
  ];
  for (const pr of prioRules) {
    const m = working.match(pr.re);
    if (m) {
      priority = pr.val;
      working = working.replace(m[0], ' ');
      break;
    }
  }

  // Extract Alarm / Keep All Day / Reminder
  let isAlarm = false;
  let keepNotificationAllDay = false;
  let reminder = null;

  const alarmMatch =
    working.match(/(?:^|[\s,])(?:play\s+as\s+alarm|as\s+an?\s+alarm|with\s+alarm|alarm)(?=$|[\s,.;!?])/i) ||
    working.match(/(?:^|[\s,])(?:как\s+будильник|с\s+будильником|будильник)(?=$|[\s,.;!?])/i);
  if (alarmMatch) {
    isAlarm = true;
    working = working.replace(alarmMatch[0], ' ');
  }

  const allDayMatch =
    working.match(/(?:^|[\s,])(?:keep\s+(?:notification\s+)?all\s+day|all\s+day\s+notification)(?=$|[\s,.;!?])/i) ||
    working.match(/(?:^|[\s,])(?:весь\s+день|на\s+весь\s+день)(?=$|[\s,.;!?])/i);
  if (allDayMatch) {
    keepNotificationAllDay = true;
    working = working.replace(allDayMatch[0], ' ');
  }

  const remMatch =
    working.match(/(?:^|[\s,])remind(?:\s+me)?\s+(\d+)\s+(minutes?|mins?|hours?|hrs?|days?)\s+before(?=$|[\s,.;!?])/i) ||
    working.match(/(?:^|[\s,])напомни(?:ть)?\s+за\s+(\d+)\s+(минут[уы]?|мин\.?|час(?:а|ов)?|дней|дня|день)(?=$|[\s,.;!?])/i);
  if (remMatch) {
    const n = parseInt(remMatch[1], 10);
    const u = remMatch[2].toLowerCase();
    if (u.startsWith('m') || u.startsWith('мин')) reminder = `${n} min before`;
    else if (u.startsWith('h') || u.startsWith('час')) reminder = `${n} hour${n > 1 ? 's' : ''} before`;
    else reminder = `${n} day${n > 1 ? 's' : ''} before`;
    working = working.replace(remMatch[0], ' ');
  }

  // Extract Repeat (EN & RU)
  let repeatPreset = null;
  const repeatRules = [
    { re: /(?:^|[\s,])(?:every\s+day|daily|каждый\s+день|ежедневно)(?=$|[\s,.;!?])/i, val: 'every_day' },
    { re: /(?:^|[\s,])(?:every\s+week|weekly|каждую\s+неделю|еженедельно)(?=$|[\s,.;!?])/i, val: 'every_week' },
    { re: /(?:^|[\s,])(?:every\s+month|monthly|каждый\s+месяц|ежемесячно)(?=$|[\s,.;!?])/i, val: 'every_month' },
    { re: /(?:^|[\s,])(?:every\s+year|yearly|annually|каждый\s+год|ежегодно)(?=$|[\s,.;!?])/i, val: 'every_year' },
  ];
  for (const rr of repeatRules) {
    const m = working.match(rr.re);
    if (m) {
      repeatPreset = rr.val;
      working = working.replace(m[0], ' ');
      break;
    }
  }

  // Extract Time first (so "date 12/25/26 time 12:50 am" doesn't collide), then Date
  const timeRes = extractTimeSlot(working, nowDayjs);
  working = timeRes.text;
  const dateRes = extractDateSlot(working, nowDayjs);
  working = dateRes.text;

  const finalBoardId = String(resolvedBoard.id || resolvedBoard._id || 'main');
  const finalBoardName = resolvedBoard.name || 'Main';
  const finalBoardType = String(resolvedBoard.type || 'standard').toLowerCase();
  const finalIsQuickList = finalBoardType === 'simple_list' || finalBoardType === 'quick_list';

  let finalDateKey = dateRes.dateKey;
  if (!finalDateKey && !finalIsQuickList) {
    finalDateKey = timeRes.dateAdjustDays > 0
      ? nowDayjs.startOf('day').add(timeRes.dateAdjustDays, 'day').format('YYYY-MM-DD')
      : todayKey;
  }

  // Optional price extraction if target board is Expenses/Payments/Grocery
  let itemPrice = undefined;
  let itemCurrency = undefined;
  let itemQuantity = undefined;
  if (isPriceBoardType(finalBoardType)) {
    const priceRes = parseSpokenPriceAndQty(working, finalBoardType);
    itemPrice = priceRes.itemPrice;
    itemCurrency = priceRes.itemCurrency;
    itemQuantity = priceRes.itemQuantity;
  }

  const finalTitle = capitalizeFirst(cleanResidualPunctuation(working)) || capitalizeFirst(trimmedRaw);
  const elapsed = (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) - startedAt;

  return {
    engine: 'rules',
    parseMs: Number(Math.max(0.1, elapsed).toFixed(2)),
    detectedLang,
    mode: 'single_task',
    targetBoardId: finalBoardId,
    targetBoardName: finalBoardName,
    targetBoardType: finalBoardType,
    tasks: [
      {
        tempId: `vtask_0_${Date.now()}`,
        title: finalTitle,
        dateKey: finalIsQuickList ? null : finalDateKey,
        time: finalIsQuickList ? null : timeRes.time,
        priority: finalIsQuickList ? 'none' : priority,
        isAlarm: finalIsQuickList ? false : isAlarm,
        keepNotificationAllDay: finalIsQuickList ? false : keepNotificationAllDay,
        reminder: finalIsQuickList ? 'None' : (reminder || (timeRes.time && isAlarm ? 'At time of task' : null)),
        repeatPreset: finalIsQuickList ? null : repeatPreset,
        itemQuantity,
        itemPrice,
        itemCurrency,
        boardId: finalBoardId,
        boardName: finalBoardName,
        boardType: finalBoardType,
        isQuickListItem: finalIsQuickList,
      },
    ],
    rawText: trimmedRaw,
  };
}
