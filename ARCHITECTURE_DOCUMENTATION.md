# Technical Architecture & System Design Documentation

*Last Updated: December 15, 2026*

## 1. System Overview & Technology Stack

TaskFlow Redux is an offline-first, cross-platform Task and Project Management application built with React Native, Expo SDK 51, React Native Web, and native Kotlin Android modules (`expo-task-alarm`, `expo-task-utils`).

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           TaskFlow Redux App                            │
├─────────────────────────────────────────────────────────────────────────┤
│    React Native 0.74.5  │  Expo SDK 51  │  React Native Web 0.19        │
├─────────────────────────────────────────────────────────────────────────┤
│  State: Redux Toolkit   │  List: Shopify FlashList  │  I18n: i18next    │
├─────────────────────────────────────────────────────────────────────────┤
│  On-Device AI: Whisper (whisper.rn) + ML Kit Gemini Nano (AICore)       │
├─────────────────────────────────────────────────────────────────────────┤
│  Native Android: Exact Alarms, Home Widgets (Board/Compact/Month), STT  │
├─────────────────────────────────────────────────────────────────────────┤
│  Security: CryptoStorage (AES-256-CTR+HMAC), CORS/CSP/Intent Guards     │
└─────────────────────────────────────────────────────────────────────────┘
```

### Core Stack Breakdown
- **UI Framework**: React Native `0.74.5`, Expo SDK `51.0.28`, `react-native-web` `0.19.13`.
- **State Architecture**: `@reduxjs/toolkit` `2.12.0`, `react-redux` `9.3.0`.
- **High-Performance Virtualization**: `@shopify/flash-list` `1.6.4`.
- **Navigation Engine**: `@react-navigation/native` `6.1.17`, `@react-navigation/bottom-tabs`, `@react-navigation/native-stack`.
- **On-Device Speech & AI**:
  - `whisper.rn` `0.7.4` (`src/utils/whisperEngine.js`) — on-demand Whisper GGML transcription with 0 MB idle RAM.
  - `com.google.mlkit:genai-prompt:1.0.0` (`OnDeviceAiParser.kt` & `src/utils/onDeviceAiParser.js`) — on-device Gemini Nano structured JSON extraction via Google AICore.
  - Deterministic multilingual fallback parsers (`src/utils/voiceCommandParser.js` & `WidgetVoiceCommandParser.kt`).
- **Theme & Color Engine**: `@material/material-color-utilities` + 12 curated accent tokens + Pure Monochrome bypass (`src/styles/ThemeContext.js`).
- **Date & Time Operations**: `dayjs` `1.11.21` with local-noon ISO normalization to prevent UTC day-shift bugs.
- **Persistence & Offline Sync**: `CryptoStorage` (AES-256-CTR + HMAC-SHA256 over JSI MMKV / `@react-native-async-storage/async-storage`), `axios` remote sync.

---

## 2. Component & Navigation Architecture

```
                                 App.js
                                   │
                             ErrorBoundary
                                   │
                             Provider (Redux)
                                   │
                              ThemeProvider
                                   │
                              ToastProvider (elevated zIndex)
                                   │
                             RootWrapper (App)
                                   │
                            SafeAreaProvider
                                   │
                              InitApp Component (non-blocking local hydration)
                                   │
                            NavigationContainer
                                   │
                          TabNavigator (Bottom Tabs)
      ┌──────────────┬──────────────┼──────────────┬──────────────┬──────────────┐
      │              │              │              │              │              │
DashboardScreen  BoardScreen  CalendarScreen PomodoroScreen SettingsScreen DevLogsScreen
```

### Primary Screens & Modals
- **DashboardScreen** (`src/screens/DashboardScreen.js`): Productivity analytics, category breakdown, urgent tasks summary.
- **BoardScreen** (`src/screens/BoardScreen.js`): Core task & specialized interactive list workspace (`FlashList` section virtualization, horizontal board strip with reordering, `🎤` voice button opening `VoiceCreateModal`, 2.5s auto-clearing notification focus highlight).
- **CalendarScreen** (`src/screens/CalendarScreen.js`): Interactive calendar grid, dual month/year selector (`YearPickerModal`), and single-day filtering.
- **PomodoroScreen** (`src/screens/PomodoroScreen.js`): Configurable focus timer with session tracking and audio notifications.
- **SettingsScreen** (`src/screens/SettingsScreen.js`): Memoized `AutoManageSettings`, dropdown default reminders, Secondary Dictation Language selector, 12 accent colors + Pure Monochrome (`ThemeSettingsModal`), PIN lock, multilingual UTF-8+BOM CSV export (`csvHelper.js`), and backup/restore.
- **TaskDetailsModal** (`src/components/TaskDetailsModal.js`): Multi-line auto-sizing title input (without `onContentSizeChange` height-ratchet loops), attachments preview (`react-native-svg` `Line` safely imported), voice note playback & live dictation (stopping active playback before recording), and alarm/repeat controls.
- **VoiceCreateModal** (`src/components/VoiceCreateModal.js`): Production multilingual voice-to-task/list modal orchestrating Whisper / OS STT → Gemini Nano → Rules fallback with editable task preview cards.
- **DevLogsScreen** (`src/screens/DevLogsScreen.js`): Diagnostics, health checker telemetry, and notification debug console.

---

## 3. On-Device Voice Creation & AI Pipeline

```
  User Speech (BoardScreen 🎤 or Android Widget 🎤)
                        │
        ┌───────────────┴───────────────┐
        ▼                               ▼
  In-App (JS)                    Android Home Widget (Kotlin)
  • Whisper (whisper.rn)         • Android SpeechRecognizer
    or OS SpeechRecognizer         (Android 14+ dual-lang auto-switch)
  • ctx.release() -> 0 MB idle   • SpeechRecognizer.destroy() on close
        │                               │
        ▼                               ▼
  onDeviceAiParser.js            WidgetVoiceCommandParser.kt
  1) OnDeviceAiParser.kt         1) OnDeviceAiParser.generateText()
     (ML Kit Gemini Nano)           (ML Kit Gemini Nano via AICore)
  2) Instant fallback (<1ms):    2) Instant fallback (<1ms):
     voiceCommandParser.js          WidgetVoiceCommandParser.parseWithRules()
        │                               │
        └───────────────┬───────────────┘
                        ▼
        Structured Single Task or Batch List Items
     (Title, Date, Time, Priority, Alarm, Qty/Price, Board)
```

### Key Architectural Guarantees
- **0 MB Idle Memory**: Whisper loads the quantized GGML model (`ggml-base-q5_1.bin` or `ggml-tiny-q5_1.bin`) strictly during transcription and calls `ctx.release()` immediately on completion/cancel.
- **AICore Graceful Fallback**: `OnDeviceAiParser.kt` checks `GenerativeModel.checkStatus()`; on devices without Google AICore / Gemini Nano, both in-app and widget flows seamlessly use the deterministic 10-language rule parser with zero error popups.
- **Exact Pattern Parity**: Both `src/utils/voiceCommandParser.js` and `WidgetVoiceCommandParser.kt` order time regexes most-specific-first (colon/h → space-separated STT minutes → bare hour → standalone AM/PM → 24h → named times like `"at the noon"` / `"в полдень"`). See [VOICE_PATTERNS_GUIDE.md](./VOICE_PATTERNS_GUIDE.md).

---

## 4. Native Android Widgets & Bi-Directional Sync (`modules/expo-task-alarm`)

- **Widget Providers & Activities**:
  - `TaskScheduleWidgetProvider.kt` (`widget_schedule.xml`): Board/Schedule widget with per-widget board filter pill (`WidgetBoardPickerActivity.kt`), `44dp` vector mic button (`ic_widget_mic`, `EXTRA_START_VOICE`), `+` Quick Add button, and scrollable `RemoteViewsService` (`TaskWidgetRemoteViewsService.kt`).
  - `TaskCompactWidgetProvider.kt` (`widget_compact.xml`): Compact summary widget with `44dp` vector mic button (`EXTRA_START_VOICE`), `+` Quick Add, one-tap check-off, and live date resolution (no frozen cached date extras).
  - `TaskMonthWidgetProvider.kt` (`widget_month.xml`, `widget_month_info.xml`): Month Calendar widget with `44dp` vector mic button (`EXTRA_START_VOICE` targeting `selectedDateKey`), locked task-drawer height across `0 / 1 / 2+` tasks, full-width half-screen layout, minimum useful size constraints, board badge pills, and priority stripe/circle/tint styling.
  - `WidgetQuickAddActivity.kt`: Overlay-protected (`filterTouchesWhenObscured`) dialog supporting text and inline `🎤` voice input (`WidgetVoiceCommandParser.kt`), bare trailing grocery price parsing (`"milk 15"`), Quick List & batch item creation, and local-noon date formatting.
- **Data Store & Sync (`TaskWidgetDataStore.kt` ↔ `src/utils/widgetSync.js` ↔ `App.js`)**:
  - Persists widget snapshot, per-widget pinned board IDs, and pending widget mutations (task add, complete, delete, Quick List mutations) in native storage.
  - Reconciles pending widget mutations into Redux on app foreground/resume without setting `doNotOverrideDate: true`, allowing Auto-Manage to reschedule overdue widget-created tasks cleanly.

---

## 5. Alarms, Notifications & Minimal-RAM Background Health Checker

- **Native Alarm Engine (`ExpoTaskAlarmModule.kt`, `TaskAlarmReceiver.kt`, `AlarmActivity.kt`, `src/utils/notifications.js`)**:
  - Uses `USAGE_ALARM`, `IMPORTANCE_HIGH`, and `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK` for single-stream alarm playback over background media.
  - Supports **Play as Alarm + Keep Notification All Day** (loops audio until Stop, then leaves the notification pinned all day).
  - Google-Alarm-style **Snooze** replaces the fired notification with a dedicated snoozed reminder.
  - Displays the task's **Board Name** in notification headers; Auto-Manage recurring notifications expose **View** and **Cancel** actions.
- **Auto-Manage Engine (`src/utils/autoManage.js`)**:
  - Transfers overdue TaskFlow tasks (including TaskFlow-originated tasks exported to Google Calendar) across days while strictly protecting external Google Calendar imports and Birthdays.
- **Minimal-RAM Background Health Checker (`src/utils/backgroundHealthChecker.js`)**:
  - Wired into `src/utils/backgroundTasks.js` and `App.js` with strict throttling and concurrency/dedup locks to audit critical subsystems (storage integrity, reminders, auto-manage, widget sync) and auto-heal drift with negligible memory overhead.
- **Non-Blocking Cold Start**:
  - `App.js` unblocks the UI immediately after local encrypted hydration (`CryptoStorage`); remote sync, background fetch, auto-manage, and reminder scheduling execute asynchronously behind concurrency locks.

---

## 6. Redux State Management & Single-Pass Data Pipeline

State is decoupled into 6 domain-specific Redux slices (`taskReducer`, `themeReducer`, `userReducer`, `pomodoroReducer`, `statsReducer`, `entitlementReducer`):
- **Primitive Selectors & $O(1)$ Selection**: Components select primitive fields and use memoized `Set` lookups (`selectedTaskIdsSet`).
- **Single-Pass Categorization (`src/utils/filters.js`)**: Classifies tasks into Overdue, Today, Tomorrow, Upcoming, Someday, and Completed in $O(N)$ with deferred Completed-bucket sorting when collapsed.
- **FlashList Recycling**: `getItemType={(item) => item.type}` reuses cells across headers, rows, and footers.

---

## 7. Offline-First Persistence, Share Intents & Multilingual CSV

- **Encrypted Local Persistence**: All mutations write to `CryptoStorage` (AES-256-CTR + HMAC-SHA256 over native JSI MMKV / `AsyncStorage`).
- **Remote Sync**: Async Axios client syncs with the Vercel backend when online.
- **Immediate Share Intent Handling (`App.js`, `src/utils/taskShareParser.js`)**: Handles incoming images, links, PDFs, audio, video, and mixed shares immediately on warm or cold launch without requiring minimize/reopen.
- **Multilingual CSV Export (`src/utils/csvHelper.js`)**: Encodes strict UTF-8 bytes prefixed with UTF-8 BOM (`0xEF 0xBB 0xBF`) via Base64 write so non-Latin scripts export and re-import cleanly.

---

## 8. Web & Mobile Security Architecture (`src/utils/securitySanitizer.js`, `src/utils/cryptoStorage.js`, `vercel.json`)

TaskFlow Redux enforces defense-in-depth protections across both **Web browsers** and **Mobile (Android/iOS)**:

### A. SameSite Cookie Restrictions & Credential Isolation
- **`validateAndFormatSameSiteCookie`**: Enforces `SameSite=Strict` (or `SameSite=Lax`), `Path=/`, and `Secure` over HTTPS; rejects `SameSite=None` without `Secure` and blocks CRLF/semicolon smuggling.
- **`validateCorsRequestConfig` (`App.js`)**: Transmits `withCredentials: true`, `Authorization`, and `Cookie` headers only to `TRUSTED_API_ORIGINS` and strips them for any external host.

### B. CORS & CSRF Defense
- Strict origin allowlist (`TRUSTED_API_ORIGINS`), `X-Requested-With: XMLHttpRequest` header on first-party requests, and `maxRedirects: 0` to block redirect credential forwarding.

### C. Iframe Clickjacking (Web) & Overlay Tapjacking (Mobile)
- **Web (`enforceAntiFramingGuard` & `vercel.json`)**: Runtime frame-busting guard plus `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `COOP: same-origin`, `CORP: same-origin`.
- **Mobile**: `filterTouchesWhenObscured = true` on `WidgetQuickAddActivity.kt` and `AlarmActivity.kt`, plus `FLAG_SECURE` (`setScreenSecurityAsync`) on PIN Lock and private views.

### D. Redirection, Deep-Link & Share-Sheet Sandbox Validation
- **`validateSafeRedirectUrl`**: Blocks `javascript:`, `data:`, `vbscript:`, `file:`, `content:`, `intent:`, `blob:`, protocol-relative redirects (`//evil.com`), embedded credentials, and CRLF injection.
- **`validateIncomingDeepLinkOrIntent`**: Validates `taskcalendar://`, `taskmanager://`, and `exp+taskcalendar://` deep links against an explicit route allowlist, blocks Android `intent://` component hijacking, sanitizes IDs, and strips NoSQL `$` operators.
- **`sanitizeIncomingShareIntent`**: Blocks path traversal (`../`) and private sandbox paths (`/data/data/com.vitvalef.taskcalendar`, `shared_prefs`, `mmkv`, `databases`, `keystore`) to prevent local storage exfiltration.
