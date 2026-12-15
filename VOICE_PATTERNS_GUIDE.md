# Voice Command Patterns Guide (EN & RU)
# Руководство по паттернам голосовых команд (EN и RU)

*Last Updated: December 15, 2026*

This guide lists all supported voice command patterns for **In-App Voice Creation (`BoardScreen` `🎤` / `VoiceCreateModal`)** and **Android Home Screen Widget Voice Dictation (`Board Widget` `🎤` / `WidgetQuickAddActivity`)**.

> **How it works:**
> 1. **On-Device AI (Gemini Nano via Google AICore)** understands messy, free-form sentences naturally when available on the device.
> 2. **Deterministic Multilingual Rules (`voiceCommandParser.js` & `WidgetVoiceCommandParser.kt`)** run instantaneously (`< 1 ms`, 100% offline) as an automatic fallback and guarantee exact parsing for every pattern listed below.
> 3. **On-Device Whisper (`whisper.rn`)** & Android 14+ Speech Recognizer automatically detect the spoken language across all 10 supported languages without manually toggling language buttons.

---

# Part 1: English Voice Command Patterns (EN)

## 1.1 Single Task Triggers (Optional Prefixes)
You can start directly with the task title, or use an explicit prefix (automatically stripped from the title):
- `Task: <title>` / `Create task: <title>` / `Add task: <title>` / `New task: <title>`
- `Remind me to <title>` / `Remind me <title>`

**Example:**
- `"Task: Pay electric bill, date: 12/25/26, time: 12:50 am, priority: high"`
  → **Title:** `Pay electric bill` · **Date:** `2026-12-25` · **Time:** `00:50` · **Priority:** `High`

---

## 1.2 Time Patterns (EN)

| Category | Supported Patterns | Parsed Time |
| :--- | :--- | :--- |
| **12-hour (AM/PM)** | `at 3:45 pm`, `time: 12:50 am`, `by 9 am`, `around 7:30 pm`, `3:45 pm`, `9 pm` | `15:45`, `00:50`, `09:00`, `19:30`, `15:45`, `21:00` |
| **24-hour** | `at 15:45`, `by 15:45`, `around 12:30`, `until 18:00`, `before 14:15`, `15:45` | `15:45`, `15:45`, `12:30`, `18:00`, `14:15`, `15:45` |
| **STT Colon-Less Time** | `at 3 45 pm`, `around 12 30`, `at 15 45` *(when speech-to-text drops `:`)* | `15:45`, `12:30`, `15:45` |
| **Noon & Midnight** | `at the noon`, `at noon`, `around noon`, `by noon`, `for noon`, `midday`, `at midnight`, `midnight` | `12:00` / `00:00` |
| **Spoken Fractions** | `half past 3 pm`, `at half past 7`, `quarter past 3 pm`, `quarter after 9`, `quarter to 4 pm`, `quarter before 10` | `15:30`, `07:30`, `15:15`, `09:15`, `15:45`, `09:45` |
| **Named Parts of Day** | `(in the / this) morning`, `(in the / this) afternoon`, `(in the / this) evening`, `tonight` | `09:00`, `14:00`, `18:00`, `20:00` |
| **Relative Time** | `in 15 minutes`, `in 30 mins`, `in 2 hours`, `in 1 hr` *(auto-rolls date if crossing midnight)* | `Now + offset` |

**Examples:**
- `"Team sync at the noon"` → **Title:** `Team sync` · **Time:** `12:00`
- `"Call dentist at 3:45 pm"` / `"Call dentist at 15:45"` / `"Call dentist at 3 45 pm"` → **Title:** `Call dentist` · **Time:** `15:45`
- `"Submit report by 15:45"` → **Title:** `Submit report` · **Time:** `15:45`
- `"Take medicine in 30 minutes"` → **Title:** `Take medicine` · **Time:** `Now + 30 min`

---

## 1.3 Date Patterns (EN)

| Category | Supported Patterns | Example Result *(if today is Dec 15, 2026)* |
| :--- | :--- | :--- |
| **Relative Days** | `(date: / for / by / on) today`, `tomorrow`, `day after tomorrow` | `2026-12-15`, `2026-12-16`, `2026-12-17` |
| **In N Days** | `(date:) in 3 days`, `in 10 days` | `2026-12-18`, `2026-12-25` |
| **Weekdays** | `(on / this / next) Monday` … `Sunday` (short forms `Mon`–`Sun` also work) | Next matching weekday |
| **US Slash Date** | `(date: / on) 12/25/26`, `12/25/2026`, `12/25` | `2026-12-25` |
| **ISO Date** | `(date: / on) 2026-12-25` | `2026-12-25` |
| **Spoken Spaced Date** | `date 12 25 26`, `date: 12 25` | `2026-12-25` |
| **Named Month** | `(date: / on) December 25`, `Dec 25th`, `December 25, 2026` *(auto-advances to next year if already passed)* | `2026-12-25` |

---

## 1.4 Priority, Board, Alarm, Reminder & Repeat Patterns (EN)

| Field | Supported Patterns | Parsed Value |
| :--- | :--- | :--- |
| **High Priority** | `priority: high`, `high priority`, `priority: urgent`, `urgent priority`, `super urgent`, `urgent` | `high` |
| **Medium Priority** | `priority: medium`, `priority: normal`, `medium priority` | `medium` |
| **Low Priority** | `priority: low`, `low priority` | `low` |
| **Target Board** | `board <BoardName>`, `board: <BoardName>`, `on board <BoardName>` *(fuzzy-matched to your boards)* | Matched board |
| **Play as Alarm** | `play as alarm`, `as an alarm`, `as alarm`, `with alarm`, `alarm` | `isAlarm: true` |
| **Keep All Day** | `keep notification all day`, `keep all day`, `all day notification` | `keepNotificationAllDay: true` |
| **Advance Reminder** | `remind me 15 minutes before`, `remind 2 hours before`, `remind 1 day before` | `15 min before` / `2 hours before` / `1 day before` |
| **Repeat Schedule** | `every day` / `daily`, `every week` / `weekly`, `every month` / `monthly`, `every year` / `yearly` / `annually` | `every_day` / `every_week` / `every_month` / `every_year` |

**Example:**
- `"Wake up tomorrow at 7:00 am play as alarm keep all day every day board Main"`
  → **Title:** `Wake up` · **Date:** Tomorrow · **Time:** `07:00` · **Alarm:** ON · **Keep All Day:** ON · **Repeat:** Daily · **Board:** `Main`

---

## 1.5 Batch List Creation: Grocery, Quick List & Packing (EN)

### List Triggers
- **Grocery / Shopping List:** `(create / make / add to / new) grocery list: ...`, `shopping list: ...`, `grocery: ...`, `shopping: ...`
- **Quick List / Notes:** `(create / make / add to / new) quick list: ...`, `notes list: ...`
- **Travel / Packing List:** `(create / make / add to) packing list: ...`, `travel list: ...`
- *(Tip: If you are already on a Grocery, Quick List, or Packing board, you can dictate comma- or `"and"`-separated items directly without saying the trigger!)*

### Item Separators
- Commas `,`, semicolons `;`, newlines, or spoken connectors: `and`, `next`, `also`, `plus`
- *(Decimals like `"4 dollars and 50 cents"` are automatically protected as `$4.50` before splitting on `"and"`.)*

### Quantities, Spoken Numbers & Prices (EN)
- **Spoken Numbers:** `one`–`nineteen`, `twenty`–`ninety`, compound (`twenty five` → `25`), `couple` → `2`, `dozen` → `12`
- **Quantities:** `2 packs`, `3 bottles`, `4 cans`, `2 boxes`, `2 bags`, `2 jars`, `5 pcs`, `2 pieces`, `3 items`, `2 kg`, `2 lbs`, `x 2`, `2x`
- **Prices & Currencies:**
  - `by 4 dollars`, `for 4.50 dollars`, `at $4`, `4 bucks`, `price 4 dollars`, `each 3 euros`, `$4.50`, `€5`, `£3`
  - Bare trailing price on Grocery/Expenses boards: `milk 15` → **Title:** `Milk` · **Price:** `15`

**Example:**
- `"Create grocery list: milk, honey, water 2 packs by 4 dollars"`
  → Creates 3 items on Grocery board:
  1. `Milk` (Qty `1`)
  2. `Honey` (Qty `1`)
  3. `Water` (Qty `2`, Price `$4.00 USD`)

---
---

# Часть 2: Паттерны голосовых команд на русском языке (RU)

## 2.1 Префиксы для одиночной задачи (необязательны)
Можно начинать фразу сразу с названия задачи или использовать префикс (он автоматически убирается из заголовка):
- `Задача: <название>` / `Создать задачу: <название>` / `Добавить задачу: <название>` / `Новая задача: <название>`
- `Напомни <название>` / `Напомни мне <название>` / `Напомнить мне <название>`

**Пример:**
- `«Задача: Позвонить клиенту, дата: 25.12.26, время: 14:30, приоритет: высокий»`
  → **Название:** `Позвонить клиенту` · **Дата:** `2026-12-25` · **Время:** `14:30` · **Приоритет:** `Высокий`

---

## 2.2 Паттерны времени (RU)

| Категория | Поддерживаемые фразы | Результат |
| :--- | :--- | :--- |
| **С предлогом и двоеточием** | `в 14:30`, `на 12:30`, `к 15:45`, `ко 15:45`, `около 18:00`, `до 17:30`, `время: 09:15`, `во 2:30` | `14:30`, `12:30`, `15:45`, `15:45`, `18:00`, `17:30`, `09:15`, `02:30` |
| **Разговорное «часов ... минут»** | `в 12 часов 30 минут`, `на 3 часа 45 минут дня`, `в 8 часов 15 минут вечера` | `12:30`, `15:45`, `20:15` |
| **Без двоеточия (если диктовка убрала `:`)** | `на 12 30`, `в 15 45`, `к 9 30 утра`, `на 3 45 дня` | `12:30`, `15:45`, `09:30`, `15:45` |
| **Уточнение времени суток** | `в 9 утра`, `в 3 дня`, `в 7 вечера`, `в 12 ночи`, `на 10 часов` | `09:00`, `15:00`, `19:00`, `00:00`, `10:00` |
| **24-часовой формат отдельно** | `12:30`, `15:45`, `08:05` | `12:30`, `15:45`, `08:05` |
| **Полдень и полночь** | `в полдень`, `на полдень`, `к полдню`, `около полдня`, `полдень`, `в полночь`, `к полночи`, `полночь` | `12:00` / `00:00` |
| **Часть дня словами** | `(на) утром` / `утро`, `(на) днём`, `(на) вечером` / `вечер` | `09:00`, `13:00`, `18:00` |
| **Относительное время** | `через 15 минут`, `через 30 мин`, `через 2 часа`, `через 1 час` *(переносит дату при переходе за полночь)* | `Сейчас + смещение` |

**Примеры:**
- `«Запись к доктору на 12:30 на завтра»`
  → **Название:** `Запись к доктору` · **Дата:** `16.12.2026` *(завтра)* · **Время:** `12:30`
- `«Созвон в полдень»` / `«Созвон на полдень»`
  → **Название:** `Созвон` · **Время:** `12:00`
- `«Забрать посылку к 15:45»`
  → **Название:** `Забрать посылку` · **Время:** `15:45`
- `«Выпить таблетку через 30 минут»`
  → **Название:** `Выпить таблетку` · **Время:** `Сейчас + 30 мин`

---

## 2.3 Паттерны дат (RU)

| Категория | Поддерживаемые фразы | Пример *(если сегодня 15.12.2026)* |
| :--- | :--- | :--- |
| **Относительные дни** | `(дата: / на / к / до) сегодня`, `завтра`, `послезавтра` | `15.12.2026`, `16.12.2026`, `17.12.2026` |
| **Через N дней** | `(дата:) через 3 дня`, `через 5 дней`, `через 1 день` | `18.12.2026`, `20.12.2026`, `16.12.2026` |
| **Дни недели** | `(в / во / на) (следующий / эту) понедельник`, `вторник`, `среду`, `четверг`, `пятницу`, `субботу`, `воскресенье` *(также `пн`–`вс`)* | Ближайший указанный день недели |
| **Дата через точку (ДД.ММ.ГГ)** | `(дата: / на) 25.12.26`, `25.12.2026`, `25.12` | `25.12.2026` |
| **ISO-формат** | `(дата:) 2026-12-25` | `25.12.2026` |
| **Дата через пробел** | `дата 25 12 26`, `дата: 25 12` | `25.12.2026` |
| **Название месяца** | `(дата: / на) 25 декабря`, `25 декабря 2026`, `5 января` *(если дата уже прошла — переносится на следующий год)* | `25.12.2026` |

---

## 2.4 Приоритет, доска, будильник, напоминание и повтор (RU)

| Поле | Поддерживаемые фразы | Результат |
| :--- | :--- | :--- |
| **Высокий приоритет** | `приоритет: высокий`, `приоритет: срочный`, `приоритет: важный`, `высокий приоритет`, `срочно`, `очень важно` | `high` |
| **Средний приоритет** | `приоритет: средний`, `приоритет: обычный`, `средний приоритет` | `medium` |
| **Низкий приоритет** | `приоритет: низкий`, `низкий приоритет` | `low` |
| **Выбор доски** | `доска <Имя>`, `доска: <Имя>`, `на доску <Имя>`, `на доске <Имя>` *(также `основная` / `главная` → `Main`)* | Найденная доска |
| **Будильник** | `как будильник`, `с будильником`, `будильник` | `isAlarm: true` |
| **Закрепить на весь день** | `весь день`, `на весь день` | `keepNotificationAllDay: true` |
| **Напомнить заранее** | `напомни за 15 минут`, `напомнить за 2 часа`, `напомни за 1 день` | `15 min before` / `2 hours before` / `1 day before` |
| **Повторение** | `каждый день` / `ежедневно`, `каждую неделю` / `еженедельно`, `каждый месяц` / `ежемесячно`, `каждый год` / `ежегодно` | `every_day` / `every_week` / `every_month` / `every_year` |

**Пример:**
- `«Подъём завтра в 7:30 как будильник на весь день каждый день»`
  → **Название:** `Подъём` · **Дата:** Завтра · **Время:** `07:30` · **Будильник:** ВКЛ · **Весь день:** ВКЛ · **Повтор:** Ежедневно

---

## 2.5 Создание списков: покупки, быстрый список, вещи в дорогу (RU)

### Триггеры списков
- **Список покупок / Продукты:** `(создать / сделать / добавить в / новый) список покупок: ...`, `покупки: ...`, `продукты: ...`
- **Быстрый список / Заметки:** `(создать / добавить в) быстрый список: ...`, `заметки: ...`
- **Список вещей / В дорогу:** `(создать / добавить в) список вещей: ...`, `в дорогу: ...`
- *(Подсказка: если вы уже открыли доску «Покупки», «Быстрый список» или «В дорогу», можно сразу диктовать пункты через запятую или «и» без триггера.)*

### Разделители пунктов
- Запятые `,`, точка с запятой `;`, перенос строки, а также слова: `и`, `далее`, `ещё`, `еще`, `плюс`, `потом`
- *(Суммы вида `«4 рубля и 50 копеек»` автоматически склеиваются в `4.50 рублей` перед разбиением по `«и»`.)*

### Количество, числа прописью и цены (RU)
- **Числа прописью:** `ноль`–`девятнадцать`, `двадцать`–`девяносто`, составные (`двадцать пять` → `25`), `пару` / `пара` → `2`, `сто` → `100`
- **Количество:** `2 пачки`, `3 упаковки`, `2 бутылки`, `4 штуки`, `5 шт`, `2 банки`, `2 кг`, `х 2`, `2х`
- **Цены и валюты:**
  - `по 4 доллара`, `за 120 рублей`, `цена 500 руб`, `по 5 евро`, `120 рублей`, `4 бакса`, `$4`, `150₽`, `5€`
  - Число в конце строки на доске покупок/расходов: `молоко 15` → **Название:** `Молоко` · **Цена:** `15`

**Пример:**
- `«Создать список покупок: молоко, мёд, вода 2 пачки по 4 доллара»`
  → Создаст 3 пункта в списке покупок:
  1. `Молоко` (Кол-во `1`)
  2. `Мёд` (Кол-во `1`)
  3. `Вода` (Кол-во `2`, Цена `$4.00 USD`)

---
---

# Part 3: Additional Supported Languages & Free-Form AI Dictation

In addition to full **English (EN)** and **Russian (RU)** pattern coverage above, the voice pipeline supports **8 more languages** (`es`, `de`, `fr`, `it`, `zh`, `ja`, `ko`, `hi`) across both On-Device Whisper, Gemini Nano, and the rule-based fallback:

- **Relative Days:**
  - **ES:** `hoy`, `mañana`, `pasado mañana` · **DE:** `heute`, `morgen`, `übermorgen`
  - **FR:** `aujourd'hui`, `demain`, `après-demain` · **IT:** `oggi`, `domani`, `dopodomani`
  - **ZH:** `今天`, `明天`, `后天` · **JA:** `今日`, `明日`, `明後日` · **KO:** `오늘`, `내일`, `모레` · **HI:** `आज`, `कल`, `परसों`
- **Time Prepositions & Noon:** `a las 15:45` / `al mediodía` (ES), `um 15:45` / `mittags` (DE), `à 15h45` / `à midi` (FR), `alle 15:45` / `a mezzogiorno` (IT), `中午` (ZH), `正午` (JA), `정오` (KO), `दोपहर` (HI).
- **Batch List Triggers:** `lista de compras` / `lista rápida` (ES), `Einkaufsliste` / `Schnellliste` (DE), `liste de courses` / `liste rapide` (FR), `lista della spesa` / `lista rapida` (IT), `购物清单` / `快速清单` (ZH), `買い物リスト` / `クイックリスト` (JA), `장보기 목록` / `빠른 목록` (KO), `किराना सूची` / `त्वरित सूची` (HI).
- **Free-Form / Messy Speech (Gemini Nano):** When Google AICore / Gemini Nano is available on the Android device, unstructured natural phrasing (e.g., *"uh remind me sometime tomorrow around lunch to call mom about the birthday gift, super urgent"*) is parsed directly into structured JSON fields with zero cloud API calls and `$0` cost.
