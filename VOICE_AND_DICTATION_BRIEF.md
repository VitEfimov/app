# Voice Control & Dictation — Technical Brief

> **Product:** TaskCalendar (React Native / Expo 52 + Custom Native Android Module)  
> **Scope:** Speech-to-Text (STT), On-Device AI / Rule-Based Voice Control, Live Field Dictation, Home Screen Widget Voice Entry, and Voice Note Attachments  
> **Operating Cost:** **$0** (100% on-device / OS-native; zero cloud LLM or paid transcription APIs)  
> **Languages:** 10 supported languages (`en`, `ru`, `es`, `de`, `fr`, `it`, `zh`, `ja`, `ko`, `hi`) with automatic detection and primary/secondary quick switching

---

## 1. Executive Summary

TaskCalendar implements a **tiered, privacy-first voice architecture** across three user-facing capabilities:

1. **Voice Control (Smart Task & List Creation):** Speak naturally to create scheduled tasks (date, time, priority, alarm, repeat, target board) or multi-item lists (groceries with quantities & prices, packing lists, quick lists) from either the **in-app Voice Create modal** or directly from any of the **3 Android Home Screen Widgets**.
2. **Live Field Dictation:** Real-time speech-to-text input directly inside the **Add Task modal** (task title) and **Edit Task modal** (task name and notes), with optional **Secondary Dictation Language** switching.
3. **High-Clarity Voice Notes:** Wideband audio recording and playback attached to tasks, engineered with hardware DSP effects and a 36-bar perceptual waveform.

All parsing and offline transcription run **locally on the device** with graceful fallbacks so every feature works across flagship Android phones (with Gemini Nano / AICore), mid-range Android devices, iOS, and Web.

---

## 2. Technology Stack

| Layer | Technology / Library | Version / API | Role in App | Cost / Footprint |
|---|---|---|---|---|
| **Offline STT (Primary in Voice Create)** | `whisper.rn` (`whisper.cpp` GGML) | `^0.7.4` | Multilingual offline transcription (`auto` across 10 languages) from 16 kHz mono WAV | `$0` · On-demand model download (`~32 MB` Tiny / `~60 MB` Base / `~190 MB` Small); **0 MB idle RAM** |
| **On-Device AI Parser (Primary NLU)** | Google ML Kit GenAI Prompt API (`com.google.mlkit:genai-prompt`) + Android AICore (**Gemini Nano**) | `1.0.0` (Android API 26+) | Parses messy, conversational, multi-intent speech into structured JSON tasks & grocery batches | `$0` · **0 MB APK bloat** (OS-managed via AICore) |
| **Instant Rule-Based Parser (Fallback & <1 ms NLU)** | Custom deterministic regex/slot parser (`voiceCommandParser.js` + `WidgetVoiceCommandParser.kt`) | JS + Kotlin | Zero-AI, `<1 ms` extraction of dates, times, priorities, alarms, repeats, boards, quantities, prices, and self-corrections | `$0` · ~0 MB RAM |
| **Live Dictation & Widget STT** | Android `SpeechRecognizer` (`createOnDeviceSpeechRecognizer` on API 31+ with cloud fallback only when Offline-Only is off), Web Speech API (`SpeechRecognition`) | Android SDK 24–35 (on-device API 31+; dual-lang API 34+) | Streaming real-time dictation in Add/Edit Task modals, Widget quick-add overlay, and fallback when Whisper model is not downloaded | `$0` · Built into OS |
| **Native Audio Capture & DSP** | Android `AudioRecord` + `AutomaticGainControl`, `NoiseSuppressor`, `AcousticEchoCanceler` | Android Media API | 16 kHz PCM WAV capture for Whisper; 24 kHz wideband PCM WAV with `2.8×` soft-knee `tanh` pre-amp for Voice Notes | `$0` · Native Kotlin |
| **Audio Playback & Cross-Platform Audio** | `expo-av` + `wavefile` | `~15.0.2` / `^11.0.0` | Voice note playback, playback speed control, metering, and WAV utilities | `$0` |
| **Native Bridge** | Custom Expo Module (`modules/expo-task-alarm`) | Expo Modules Core (Kotlin + TS) | Unified JS ↔ Android bridge for `VoiceNoteManager`, `OnDeviceAiParser`, and Home Screen Widgets | Local module |

---

## 3. End-to-End Architecture

```mermaid
flowchart TD
    subgraph Entry["User Entry Points"]
        M1["BoardScreen Mic Button\n(VoiceCreateModal)"]
        M2["Add / Edit Task Modal\n(InlineAddTask / TaskDetailsModal)"]
        M3["Android Home Widgets\n(Schedule / Compact / Month)"]
    end

    subgraph STT["Speech-to-Text Layer"]
        W["Whisper On-Device\n(16 kHz WAV -> whisper.rn\nbeamSize=3, board-aware prompt)"]
        OS["OS SpeechRecognizer\n(VoiceNoteManager.kt / Web Speech\nPrimary + Secondary Language)"]
        WOS["Widget SpeechRecognizer\n(WidgetQuickAddActivity.kt\nMulti-segment + Dialog Fallback)"]
    end

    subgraph NLU["Voice Control / NLU Layer"]
        GN["Gemini Nano (Android AICore)\nML Kit GenAI Prompt API\nStrict JSON Schema (6s timeout)"]
        RE["Deterministic Multilingual Rules\nvoiceCommandParser.js / WidgetVoiceCommandParser.kt\n(<1 ms instant fallback)"]
        PP["Post-Processor\ncleanAndMergeBatchItems\n(Filler strip, approx price merge, self-correction)"]
    end

    subgraph Out["Task & Storage Output"]
        RDX["Redux Store (taskSlice)\nTasks / Groceries / Quick Lists"]
        WDB["TaskWidgetDataStore\nImmediate Widget Update + App Sync"]
    end

    M1 -->|Whisper downloaded| W
    M1 -->|Fallback| OS
    M2 --> OS
    M3 --> WOS

    W --> GN
    OS -->|VoiceCreateModal| GN
    OS -->|Direct field dictation| RDX
    WOS --> GN

    GN -->|Valid JSON| PP
    GN -->|Unavailable / Timeout| RE
    RE --> PP

    PP -->|In-app confirm| RDX
    PP -->|Widget confirm| WDB
    WDB -->|App resume sync| RDX
```

---

## 4. Core Implementations

### 4.1 On-Device Whisper (`src/utils/whisperEngine.js`)

- **Models (Downloaded On-Demand to App Documents Directory):**
  - `base` (`ggml-base-q5_1.bin`, `~60 MB`) — default balanced multilingual model
  - `small` (`ggml-small-q5_1.bin`, `~190 MB`) — highest accuracy for accents and uncommon produce/grocery vocabulary
  - `tiny` (`ggml-tiny-q5_1.bin`, `~32 MB`) — fastest on older hardware
- **Audio Capture Pipeline:** Records clean **16 kHz mono 16-bit PCM WAV** via `VoiceNoteManager.startCapture(null, 16000)` with real-time volume metering, then deletes the temporary WAV file in `finally`.
- **Decoding Accuracy Controls:**
  - Uses beam search (`beamSize: 3`, `bestOf: 2`, `temperature: 0.0`, `maxThreads: 4`) instead of greedy decoding to reduce phonetic misrecognitions (e.g., `"artichokes"`, `"around $30"`).
  - **Context-Aware `initialPrompt` Biasing:** Dynamically builds a prompt combining primary + secondary language keywords, plus localized **Grocery/Shopping vocabulary & price phrasing** whenever the active board is a Grocery/Shopping board.
- **Zero Idle RAM:** Calls `initWhisper()` lazily on stop-recording and unconditionally executes `await ctx.release()` in a `finally` block so memory returns to `0 MB` immediately after transcription.

### 4.2 Native Live Dictation (`VoiceNoteManager.kt` + `src/utils/voiceRecorderHelper.js`)

- **Offline-First Android `SpeechRecognizer`:** Checks `SpeechRecognizer.isOnDeviceRecognitionAvailable(context)` on **Android 12+ (API 31+)** and instantiates `SpeechRecognizer.createOnDeviceSpeechRecognizer(context)` with `EXTRA_PREFER_OFFLINE = true`.
- **Explicit Privacy Transparency & Offline-Only Lock:**
  - `VoiceCreateModal` explicitly labels the active STT path: **`● Whisper Offline`**, **`● OS Offline`**, or **`● OS Voice (Cloud)`** — never hiding cloud usage.
  - Enabling **`🔒 Offline Only`** blocks any silent cloud fallback when neither Whisper nor Android On-Device SpeechRecognizer is available.
- **Dual-Language Support (Android 14+ / API 34+):**
  - Configures a **Primary Language** (from app locale) and an optional **Secondary Dictation Language** (configured in Settings).
  - Strictly guards `EXTRA_ENABLE_LANGUAGE_SWITCH`, `EXTRA_ENABLE_LANGUAGE_DETECTION`, and `EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES` behind `Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE` (**API 34+**).
  - Exposes a 1-tap `EN ⇄ RU` language toggle chip directly inside the dictation bar while listening.
- **Continuous Capture & Security Coordination:**
  - Buffers finalized sentences across pauses and merges via `mergeTranscriptIntoNotes()`.
  - Pauses active voice-note playback before opening the microphone and marks `SecurityLockHelper.markPickingAttachment(true/false)` so system dialogs never trigger the PIN lock.
- **Web Support:** Automatically uses browser `window.SpeechRecognition` / `webkitSpeechRecognition` with live interim results (blocked if Offline-Only mode is enabled).

### 4.3 On-Device Gemini Nano AI Parser (`OnDeviceAiParser.kt` + `src/utils/onDeviceAiParser.js`)

- **Native Bridge & Hardened Reliability:** Uses `com.google.mlkit:genai-prompt:1.0.0` (`Generation.getClient()`) with `kotlinx-coroutines` (`Dispatchers.IO`, `withTimeout`), an `AtomicBoolean` concurrency lock (preventing overlapping AICore IPC exhaustion), `finally { model.close() }`, and explicit structured `errorCode` handling for `unavailable`, `downloadable`, `downloading`, `busy`, `timeout` (`TimeoutCancellationException`), `low_memory` (`OutOfMemoryError`), `empty_response`, and `generation_error`.
- **Structured Prompting:** Injects today's date, weekday, active board, user's board catalog (`id(name,type)`), default currency, and strict JSON schema rules covering:
  - Single task & multi-task extraction across all 10 languages
  - Automatic board recognition (`"to my Payments board"` → Payments; `"Buy milk, bread, eggs..."` → Groceries `batch_list`)
  - Stripping leading verbs (`add`, `buy`, `добавь`, `купи`), `"of"` after units (`"two packs of coffee"` → `Coffee`, qty 2), and trailing bare prices (`"Soap 12"` → `Soap`, `itemPrice: 12`)
  - Back-patching follow-up item prices (`"...and soap. Soap should be around twelve dollars."` → updates Soap to `$12` without duplicating)
  - Merging approximate prices (`"Toys. Round $30."` → `Toys`, `30`) and collapsing verbal self-corrections (`"Add milk, organic milk $15"` → `Organic milk`, `15`)
- **Post-Processing & Fallback:** Every Gemini Nano JSON response is validated, sanitized, and passed through `cleanAndMergeBatchItems()`. If AICore is unavailable, busy, low-memory, times out (`6.5s` in-app / `3.5s` widget), or emits invalid JSON, the app transparently falls back to the instant Rule-Based Parser.

### 4.4 Deterministic Multilingual Rule Engine (`src/utils/voiceCommandParser.js` + `WidgetVoiceCommandParser.kt`)

Runs in **< 1 ms** with zero network or AI dependencies, supporting both structured (`Task: ..., date: ..., time: ..., priority: high`) and conversational phrasing across 10 languages:

- **Natural Board Recognition:** Matches explicit board phrases (`"to my Payments board"`, `"on the Work board"`, `"в доску Платежи"`, `"in Birthdays"`), board aliases (`Payments`/`Bills` → `expenses`, `Groceries`/`Shopping` → `grocery`), and implicit shopping commands (`"Buy milk, bread, eggs, two packs of coffee, and soap..."` → automatically routed to the Grocery board in `batch_list` mode).
- **Spoken Number Normalization:** Converts EN/RU number words (`"two packs"`, `"twelve dollars"`, `"four dollars"`, `"двадцать пять"`, `"сто"`) to digits.
- **Time & Date Slot Extraction:** Relative (`"in 30 minutes"`), fractional (`"half past 3 pm"`), spoken RU (`"в 12 часов 30 минут"`), explicit 12h/24h (`"at 3 PM"`, `"at 3:45 pm"`, `"15:45"`, `"на 12:30"`), named times (`"at the noon"`, `"в полдень"`, `"中午"`, `"정오"`, `"दोपहर"`), and dates across all 10 languages.
- **Smart Grocery Batch Cleanup (`cleanAndMergeBatchItems`):**
  - Splits on commas, semicolons, sentence periods (protecting decimals like `$4.50` while splitting `30. Artichokes`), and multilingual connectors.
  - Strips conversational fillers, leading action verbs, `"of"` after quantity units (`"two packs of coffee"` → `Coffee` ×2), auxiliary price verbs (`"should be around"`), and trailing bare prices (`"Soap 12"` → `Soap` + `$12`).
  - Back-patches same-item follow-up sentences (`"...and soap. Soap should be around twelve dollars."` → updates `Soap` to `$12` in place), merges approximate prices (`"Toys. Round $30."`), and collapses unpriced verbal self-corrections (`"Add milk, organic milk $15"` → `Organic milk $15`).
- **Field-Level Validation & Pre-Save Correction:** `VoiceCreateModal` lets users tap the **Board** chip or **Priority** chip directly on the parsed preview card (or edit the transcript) before saving.

### 4.5 In-App Dictation & Voice UI Surfaces

| UI Component | File | Voice Capabilities |
|---|---|---|
| **Voice Create Modal** | `src/components/VoiceCreateModal.js` | Full voice control sheet launched from `BoardScreen` header mic button; live STT status (`Whisper Offline` / `OS Voice`), AI status (`Gemini Nano Ready` / `Smart Parser`), Whisper model selector (`Base` / `Small` / `Tiny`) + download/delete, 10-language cycle toggle (`AUTO`..`HI`), editable transcript, parsed draft preview cards with totals, and localized voice examples. |
| **Add Task Modal** | `src/components/InlineAddTask.js` | Inline mic button (`inline_dictate_btn`) next to task title input for live dictation, listening indicator with secondary language switch chip (`inline_dictate_lang_toggle`), automatic grocery trailing price cleanup on save. |
| **Edit Task Modal** | `src/components/TaskDetailsModal.js` | Dictate directly into **Task Name** (`dictate_task_name_btn`) or **Notes**, secondary dictation language switcher, and full **Voice Note** recording/playback UI (waveform, pause/resume, 1×/1.5×/2× speed). |
| **Settings Screen** | `src/screens/SettingsScreen.js` | Allows choosing a **Secondary Dictation Language** alongside the primary app language. |

### 4.6 Android Home Screen Widgets Voice Control

- **Entry Points:** Unified `44dp × 44dp` mic button (`ic_widget_mic.xml`) embedded in all 3 Android Home Widgets:
  - **Schedule & Tasks Widget** (`widget_schedule.xml` / `TaskScheduleWidgetProvider.kt`)
  - **Compact Tasks Widget** (`widget_compact.xml` / `TaskCompactWidgetProvider.kt`)
  - **Month Calendar Widget** (`widget_month.xml` / `TaskMonthWidgetProvider.kt`)
- **Overlay Activity (`WidgetQuickAddActivity.kt`):**
  - Launches transparently with `SOFT_INPUT_STATE_HIDDEN` so the soft keyboard doesn't steal audio focus.
  - Configures extended speech silence thresholds (`EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS`, `EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS`), continuous multi-segment capture across pauses, silent auto-retries on transient `ERROR_NO_MATCH` / `ERROR_SPEECH_TIMEOUT`, and automatic fallback to Android's built-in `ACTION_RECOGNIZE_SPEECH` dialog if inline recognition fails.
- **Native Parsing & Sync:** Parses via `WidgetVoiceCommandParser.kt` (Gemini Nano → Kotlin Rules), writes immediately to `TaskWidgetDataStore` so the widget updates in `<100 ms`, and queues pending actions that `src/utils/widgetSync.js` hydrates cleanly into Redux on app foreground/resume.

### 4.7 High-Clarity Voice Notes (`VoiceNoteManager.kt`)

- **Wideband Recording & Storage Safeguards:** 24 kHz 16-bit mono PCM written to `.wav` (dedicated mic — never runs `SpeechRecognizer` simultaneously) with a **5-minute safety duration cap** (`MAX_RECORDING_DURATION_MS`) to prevent unbounded storage growth and guarantee WAV header finalization.
- **Audio DSP Chain:** Hardware `AutomaticGainControl`, `NoiseSuppressor`, and `AcousticEchoCanceler` (when supported by device hardware) plus a software `2.8×` gain pre-amp with soft-knee `tanh` limiting so soft speech is clear without clipping.
- **Waveform Visualization:** Computes perceptual dB metering (`normalizeMeteringToLevel` with `0.58` power curve) downsampled to `36` bars for WhatsApp/Telegram-style playback waveforms.

---

## 5. Cross-Platform Capability Matrix (Android vs iOS vs Web)

| Capability | Android | iOS | Web |
|---|---|---|---|
| **Offline Whisper STT (`whisper.rn`)** | ✅ Full support (`Base` / `Small` / `Tiny`, lazy load + release) | ✅ Supported via `whisper.rn` native build | ❌ Disabled (mobile-only) |
| **On-Device OS SpeechRecognizer** | ✅ API 31+ (`createOnDeviceSpeechRecognizer`) + API 34+ dual-lang detection | ℹ️ System keyboard dictation / `expo-av` recording (no custom `SFSpeechRecognizer` bridge yet) | ❌ Cloud-only via browser Web Speech API (`SpeechRecognition`) |
| **On-Device AI Parser (Gemini Nano)** | ✅ Android AICore + ML Kit GenAI Prompt API (API 26+ guarded) | ❌ Uses `<1 ms` Multilingual Rule Engine | ❌ Uses `<1 ms` Multilingual Rule Engine |
| **Multilingual Rule Engine (10 langs)** | ✅ Identical JS + Kotlin rules | ✅ Full JS parser | ✅ Full JS parser |
| **Voice Notes Recording & Playback** | ✅ 24 kHz native WAV (`VoiceNoteManager.kt`) + `expo-av` playback | ✅ `expo-av` `.m4a` recording & playback | ✅ `expo-av` / MediaRecorder `.webm` |
| **Home Screen Widget Voice Add** | ✅ All 3 widgets (`WidgetQuickAddActivity.kt` + deduped sync) | ❌ Not implemented | ❌ N/A |

---

## 6. Performance, Privacy & Benchmark Targets

| Metric | Implementation / Target |
|---|---|
| **API / Cloud Fees** | `$0` (zero paid cloud transcription or LLM endpoints) |
| **Offline Privacy Guarantee** | Whisper + Android On-Device `SpeechRecognizer` (API 31+) + Gemini Nano run 100% locally; cloud fallback is explicitly labeled (`OS Voice (Cloud)`) and blocked when `Offline Only` is active |
| **Idle Memory (RAM)** | `0 MB` for Whisper (released in `finally`) and `0 MB` app heap for Gemini Nano (out-of-process AICore) |
| **APK Size Impact** | Whisper models download on-demand (`~32–190 MB`, deletable anytime); Gemini Nano adds `0 MB` to APK |
| **Target Latency Benchmarks** | Rule Engine: `<1 ms` · OS STT: real-time · Whisper Base (`beamSize=3`): `~1.5–3s` · Gemini Nano: `~0.8–2.5s` |
| **Widget Sync Integrity** | Concurrency-locked `consumePendingWidgetActionsAsync` with `actionId` deduplication and `lastUpdatedDate` conflict resolution |
| **Recommended QA Benchmarks** | Track WER across quiet/noisy/accented audio (EN/RU), command intent accuracy on `tests/fixtures/voice_parser_golden_cases.json` (100% pass across all 10 languages), and memory/battery profiling per release |

---

## 6. Key Files & Verification

### Source Files
- **JS Voice & AI:** `src/utils/whisperEngine.js`, `src/utils/onDeviceAiParser.js`, `src/utils/voiceCommandParser.js`, `src/utils/voiceRecorderHelper.js`, `src/utils/widgetSync.js`
- **UI Components:** `src/components/VoiceCreateModal.js`, `src/components/InlineAddTask.js`, `src/components/TaskDetailsModal.js`, `src/screens/BoardScreen.js`
- **Native Android (Kotlin):** `modules/expo-task-alarm/android/src/main/java/expo/modules/taskalarm/VoiceNoteManager.kt`, `OnDeviceAiParser.kt`, `WidgetQuickAddActivity.kt`, `WidgetVoiceCommandParser.kt`, `ExpoTaskAlarmModule.kt`
- **Pattern Reference:** `VOICE_PATTERNS_GUIDE.md` (full bilingual EN/RU command catalog)

### Automated Test Coverage
- **Unit & Regression (`npm test` — `tests/performance_usability_508.test.js`):**
  - `VOICE-DICTATION-01` (playback stop coordination, secondary dictation language)
  - `VOICE-COMMAND-PARSER-EN-RU-01` (EN/RU patterns, dual-language telemetry, modal/board wiring)
  - `VOICE-WHISPER-AND-GEMINI-NANO-01` (Whisper models/prompts, Gemini Nano prompt/normalization & Rules fallback)
  - `WIDGET-VOICE-AND-EXTRA-PATTERNS-01` (natural times/dates, widget mic buttons across all 3 widgets)
  - `MULTI-REMINDERS-AND-ADD-TASK-DICTATE-01` (Add Task & Edit Task name dictation)
  - `VOICE-GROCERY-APPROX-SELF-CORRECTION-AND-WHISPER-01` (approximate prices, self-correction collapse, trailing price cleanup, Whisper beam search & Small model)
- **E2E (`task/appium/specs/voice_and_widget.spec.js`):** Appium UI verification of Voice Create modal & Android widget flows.
