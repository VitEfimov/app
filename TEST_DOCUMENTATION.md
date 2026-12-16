# Comprehensive Test Documentation & Quality Assurance Guide

*Last Updated: December 15, 2026*

## 1. Executive Summary & Testing Strategy

TaskFlow Redux utilizes a multi-tiered Quality Assurance architecture designed to ensure zero regressions across cross-platform Mobile (Android/iOS), Native Android Widgets/Modules, and Web environments.

```
                    ┌──────────────────────────────┐
                    │     Appium / WebdriverIO     │  Mobile Native E2E
                    │     (Native Android APK)     │
                    └──────────────┬───────────────┘
                                   │
                    ┌──────────────┴───────────────┐
                    │        Playwright E2E        │  Cross-Browser Web E2E
                    │      (React Native Web)      │
                    └──────────────┬───────────────┘
                                   │
                    ┌──────────────┴───────────────┐
                    │  Node.js Automated Test Suite│  241 Tests / 39 Suites
                    │  (Unit, Security, 508, Voice,│  (`npm test` — ~2.4s)
                    │   Widgets, Alarms, i18n)     │
                    └──────────────────────────────┘
```

### Core Testing Objectives
- **Zero-Regression Core & Native Logic**: Protect Redux slices, Auto-Manage date rollovers, exact alarms, home screen widgets, voice command parsers, and on-device AI fallback contracts.
- **10-Language Localization Parity**: Statically verify all 10 locale JSON files (`en`, `ru`, `es`, `de`, `fr`, `it`, `zh`, `ja`, `ko`, `hi`) maintain exact key parity (**1,150 keys each**) and every `t('...')` key in `src/` exists.
- **Web & Mobile Security Hardening**: Verify SameSite cookies, CORS origin isolation, clickjacking/tapjacking guards, deep-link allowlists, and share-sheet sandbox exfiltration protection.
- **Section 508 Accessibility Compliance**: Enforce `44dp` minimum touch targets (`USAB-03`), TalkBack/VoiceOver `contentDescription` / `accessibilityLabel` coverage (`508-03`, `SR-508-08`), zero duplicate JSX attributes, and modal focus containment.
- **CI-Safe File Path Discipline**: Because `android/` is gitignored and generated during prebuild, all native static assertions inspect tracked `modules/expo-task-alarm/android/...` and `modules/expo-task-alarm/app.plugin.js` files so GitHub Actions CI runs green without requiring a prior prebuild.

---

## 2. Automated Node.js Test Suite (`npm test` — 241 Tests / 39 Suites)

Run the full automated suite in ~2.4 seconds:
```bash
npm test
```
This executes:
```bash
node --test tests/last_changes.test.js tests/interactive_lists_and_recurring.test.js tests/performance_usability_508.test.js
```

### Automated Suite Breakdown

| Test File | Coverage Highlights |
| :--- | :--- |
| `tests/last_changes.test.js` | Core regression tests for recent UI/logic updates, theme modes, notifications, and widget sync helpers |
| `tests/interactive_lists_and_recurring.test.js` | Recurring task deduplication & ID normalization; Grocery, Expenses/Bills (*This Month* vs *All Scheduled*), Packing, Habit Tracker, Reading/Watchlist interactive lists; `InlineAddTask` smart price/qty parsing; **10-language localization parity** (1,150 keys + static `t()` scan); native single-stream alarm channels & audio focus; synchronous theme hydration; dual Month/Year `YearPickerModal` |
| `tests/performance_usability_508.test.js` | Performance & virtualization checks; **Section 508 Screen Reader & Touch Target Compliance** (`44dp` targets, TalkBack `RemoteViews` labels, modal containment); **Security Hardening** (`SEC-01`–`SEC-04`); **Appearance & Settings** (`USAB-10`, `USAB-11`, `USAB-12` zero duplicate JSX attrs & SVG `Line`); **Auto-Manage & Minimal-RAM Background Health Checker** (`BG-01`, `BG-02`); **Multilingual UTF-8+BOM CSV Export & 2.5s Focus Clear** (`USAB-13`, `CSV-UTF8-BOM-AND-EDIT-SPACE-01`); **OS Share Intents & Immediate Edit Open** (`SHARE-01`, `SHARE-IMMEDIATE-01`); **No Fabricated Reminders & Cold-Start Locks** (`NOTIF-01`, `PERF-STARTUP-01`); **Voice Playback/Dictation & Secondary Language** (`VOICE-DICTATION-01`); **Alarm+KeepAllDay, Board Reorder, Board Name in Notifications** (`ALARM-ALLDAY-BOARD-WIDGET-01`); **Month & Board Widgets, Specific List Picker, Quick List Sync, Grocery Price/Reschedule** (`MONTH-WIDGET-SIZING-AND-STYLE-01`, `BOARD-WIDGET-SPECIFIC-LIST-AND-QUICKLIST-01`, `WIDGET-CREATE-GROCERY-PRICE-AND-RESCHEDULE-01`); **On-Device Whisper, Gemini Nano & Multilingual Voice Patterns + Widget Mic** (`VOICE-COMMAND-PARSER-EN-RU-01`, `VOICE-WHISPER-AND-GEMINI-NANO-01`, `WIDGET-VOICE-AND-EXTRA-PATTERNS-01`) |

---

## 3. E2E Test Suite Catalog (Playwright & Appium)

| Test Suite File | Framework | Scope / Coverage Area | Critical Verification Points |
| :--- | :--- | :--- | :--- |
| `e2e/tasks-crud.spec.js` | Playwright (Web) | Task CRUD Lifecycle | Create task, edit name/notes, change due date, delete task, verify toast undo |
| `e2e/board-management.spec.js` | Playwright (Web) | Board & Section Workflows | Add new board, rename board, reorder board tabs, switch active board filter |
| `e2e/task-date-movement.spec.js` | Playwright (Web) | Date Bucketing & Filtering | Move task between Overdue, Today, Tomorrow, Upcoming, and Someday sections |
| `e2e/task-quick-actions.spec.js` | Playwright (Web) | Swipe & Quick Actions | Complete task checkbox toggle, snooze modal, quick menu modal trigger |
| `e2e/navigation-calendar.spec.js` | Playwright (Web) | Tab & Calendar Navigation | Navigate between Dashboard, Board, Calendar, Pomodoro, and Settings tabs |
| `e2e/theme-i18n.spec.js` | Playwright (Web) | Dynamic Theme & i18n | Toggle light/dark/contrast/monochrome mode, switch languages, verify tokens |
| `task/appium/specs/smoke_and_settings.spec.js` | WebdriverIO (Mobile) | Smoke, Navigation & Appearance | Verifies cold boot onto `Board` (`tab_board`, `voice_create_btn`, `add_board_btn`), tab navigation (`Board` → `Calendar` → `Settings` → `Board`), `settings_secondary_dictation_language_row`, and `ThemeSettingsModal` (`Brown`, `Golden`, `Monochrome`, Dark/System mode toggle) |
| `task/appium/specs/tasks_and_lists.spec.js` | WebdriverIO (Mobile) | Task CRUD, Edit Modal & Grocery Lists | Creates task via `InlineAddTask`, edits multi-line title + Priority + Keep-All-Day + Note + Subtask in `TaskDetailsModal`, completes via checkbox, deletes task, and creates a Grocery board with bare-priced `"Milk 15"` |
| `task/appium/specs/voice_and_widget.spec.js` | WebdriverIO (Mobile) | Voice Create & Native Widget Quick Add | Tests `VoiceCreateModal` with EN (`"at 3:45 pm"`), RU (`"запись к доктору на 12:30 на завтра"`), and Batch Grocery (`"milk, honey, water 2 packs by 4 dollars"`), plus launching native `WidgetQuickAddActivity` with `"Voice input"` mic button and saving `"Widget Milk 15"` |
| `task/appium/specs/calendar.spec.js` | WebdriverIO (Mobile) | Calendar Grid & Task Inspection | Selects today (`calendar_day_YYYY-MM-DD`), verifies scheduled tasks appear, opens `TaskDetailsModal` from Calendar row, and deletes cleanly |

For hands-on device validation scenarios, also see [manual_tests_scenario.md](./manual_tests_scenario.md).

---

## 4. Web E2E Testing with Playwright

```bash
# Install dependencies & browsers
npm install
npx playwright install

# Run all Playwright E2E tests headlessly
npm run test:playwright

# Run with interactive Playwright UI
npx playwright test --ui

# Run a specific spec in headed mode
npx playwright test e2e/tasks-crud.spec.js --headed
```

### Playwright Configuration (`playwright.config.js`)
- **Base URL**: `http://localhost:8081` (or live Vercel web URL)
- **Viewports**: `1280 × 720` (Desktop) and `390 × 844` (Mobile Web)
- **Artifacts**: Automatic screenshots on failure saved to `playwright-report/` and `test-results/`.

---

## 5. Native Mobile E2E Testing with Appium & WebdriverIO

### Prerequisites
- Android Studio with Android SDK & Emulator (`API 30+`)
- Appium Server v2+ with `UiAutomator2`:
  ```bash
  npm install -g appium
  appium driver install uiautomator2
  ```

### Execution
```bash
npm run test:e2e
```

---

## 6. QA Checklist Before Release

Before building production bundles or submitting APKs:
- [ ] Run `npm test` — all **241 / 241** automated tests across 39 suites must pass with 0 failures.
- [ ] Confirm all 10 locale JSON files have identical key counts and zero missing `t()` references.
- [ ] Run `npm run test:playwright` — all Web E2E scenarios must pass cleanly.
- [ ] Verify native Android widget flows (Board Widget `🎤` voice add, Board Picker pill, Quick List add/complete/delete, Month Calendar locked drawer height).
- [ ] Verify On-Device Voice Creation (`VoiceCreateModal`) with Whisper/OS STT and Gemini Nano / Rules fallback in both English and Russian.
- [ ] Verify Alarm + Keep All Day looping/Stop behavior, Google-Alarm Snooze, and Auto-Manage overdue transfer.
- [ ] Verify Multilingual CSV export opens cleanly in Excel/Google Sheets with no Cyrillic/CJK mojibake.
