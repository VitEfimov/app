# Features & User Documentation Guide

*Last Updated: December 15, 2026*

## 1. Overview of Feature Modules

TaskFlow Redux provides an end-to-end, offline-first task management environment across Android, iOS, and Web, featuring specialized interactive boards, home screen widgets, on-device AI voice creation, exact alarms, automated overdue management, and full 10-language localization.

> **Voice Command Patterns Reference:** For the complete, separated **English (EN)** and **Russian (RU)** voice command pattern reference (dates, times, priorities, alarms, grocery/quick lists, and natural phrases), see [VOICE_PATTERNS_GUIDE.md](./VOICE_PATTERNS_GUIDE.md).

---

## 2. Core Feature Breakdown

### A. Task Management & Editing (`TaskRow.js` & `TaskDetailsModal.js`)
- **Task Creation**: Quick inline task addition (`InlineAddTask`), full task details modal, OS share-sheet import, Home Screen Widget Quick Add, and On-Device Voice Creation (`VoiceCreateModal`).
- **Task Details Modal (Full Task Name Representation)**: Multi-line task title editing without single-line clipping or empty vertical layout voids, alongside due date, execution time, priority (`High`, `Medium`, `Low`, `None`), reminder alarms, repeat schedules, subtasks, voice notes with playback & live speech-to-text transcription, notes (`autoCorrect` enabled), and photo/document/audio attachments.
- **Subtask Management**: Add subtasks with progress tracking (`X/Y completed`) and interactive checkbox toggling.
- **Undo Completion Banner**: Completing or deleting a task displays an elevated high-z-index Toast Undo banner while keeping the task visually clear during the undo grace window.
- **Notification Focus Highlight**: Tapping a task notification highlights the target task row and automatically clears the highlight after **2.5 seconds**.

### B. Boards, Specialized Lists & Organization (`BoardScreen.js`)
- **Categorized View Buckets**: Tasks automatically group into **Overdue**, **Today**, **Tomorrow**, **Upcoming**, **Someday**, and collapsible **Completed** sections.
- **Board Header Reordering**: Reorder board tabs directly on the horizontal board header strip.
- **Specialized Interactive Board Types**:
  - **Standard Task Board**: Full scheduling, reminders, priorities, and subtasks.
  - **Grocery / Shopping List**: Quantity steppers, spoken/bare-number price extraction (e.g., `"milk 15"`, `"water 2 packs by 4 dollars"`), in-cart spent vs. remaining balance totals, and one-tap uncheck all.
  - **Quick List / Notes List**: Fast checklist items without forced dates or reminders, with instant add/complete/delete sync between app and widgets.
  - **Expenses & Bills Tracker**: Automatic currency extraction, recurring bill totals (*This Month* vs. *All Scheduled*), and due-date tracking.
  - **Travel & Packing Checklist**: Luggage category filtering and *Reset for Next Trip*.
  - **Daily Habit Tracker**: Consecutive-day streak tracking, best streak counter, and morning/afternoon/evening filters.
  - **Reading & Watchlist**: 5-star ratings and average rating summaries.

### C. On-Device Voice Task & List Creation (`VoiceCreateModal.js` & Widget `🎤`)
- **Two-Stage 100% On-Device Pipeline (Zero Cloud Cost, 0 MB Idle RAM)**:
  1. **On-Device Whisper (`whisper.rn`) + OS Speech Recognizer**: Captures speech offline with automatic multi-language detection across all 10 supported languages (`ggml-base-q5_1.bin` / `ggml-tiny-q5_1.bin`), unloading the model immediately after transcription so idle RAM stays at `0 MB`.
  2. **On-Device Gemini Nano (Google AICore) + Multilingual Rule Parser**: Understands messy, natural free-form dictation via Gemini Nano when available on device, with instant (`< 1 ms`) automatic fallback to the deterministic multilingual rule parser.
- **In-App Voice Button**: Tap the `🎤` microphone button in the `BoardScreen` header to dictate single tasks, scheduled reminders/alarms, or entire multi-item Grocery / Quick / Packing lists.
- **Secondary Dictation Language**: Configure a secondary dictation language in **Settings**; Android 14+ automatically switches between primary and secondary languages during live dictation, and starting dictation automatically stops any active voice note playback.
- **Full Pattern Reference**: See [VOICE_PATTERNS_GUIDE.md](./VOICE_PATTERNS_GUIDE.md) for separate **English** and **Russian** pattern lists (including `"at the noon"`, `"at 3:45 pm"`, `"15:45"`, `"запись к доктору на 12:30 на завтра"`, etc.).

### D. Android Home Screen Widgets (`Board/Schedule`, `Compact`, `Month Calendar`)
- **Board / Schedule Widget**:
  - **Card Styling**: Colored board badge pill + priority-colored left stripe, completion circle, and subtle tinted card background (neutral styling when priority is `None`).
  - **Per-Widget Board / List Picker**: Tap the board selector pill on any widget instance to pin it to *All Boards* or any specific board/list (e.g. `Grocery`, `Quick List`, `Payments`).
  - **Interactive Quick Lists & Grocery Lists**: Add items (including bare trailing prices like `"milk 15"`), toggle completion, and delete items directly from the home screen with bi-directional app sync.
  - **One-Tap Widget Voice Dictation (`🎤`) Across All Widgets**: Tap the `44dp` microphone button on the **Board/Schedule**, **Compact**, or **Month Calendar** widget (or inside Quick Add) to speak tasks or list items directly from the home screen, parsed by `WidgetVoiceCommandParser` (Gemini Nano + multilingual rules).
- **Month Calendar Widget**:
  - **Locked Drawer Height**: Tapping dates with `0`, `1`, or `2+` tasks keeps the calendar grid stable without layout jumping.
  - **Half-Screen Usability**: Enforces useful minimum resize dimensions and stays full-width and legible at half-screen height.
  - **Unified Styling**: Displays board badges alongside priority stripe, circle, and light tinting.

### E. Alarms, Notifications & Auto-Manage Automation
- **Google-Alarm-Style Snooze**: Tapping **Snooze** replaces the active reminder with a clean snoozed notification for the chosen interval.
- **Play as Alarm + Keep Notification All Day**: Alarm audio loops until dismissed; tapping **Stop** silences the alarm while keeping the notification pinned all day.
- **Board Name in Notifications**: Notifications show the task's **Board Name** in the header rather than a generic `"Task Reminder"` label.
- **No Fabricated Reminders**: Tasks created without a due time do not inherit time-relative defaults or fire fabricated 9:00 AM reminders.
- **Auto-Manage Overdue Transfer**: Automatically rolls overdue TaskFlow tasks (including TaskFlow tasks exported to Google Calendar) to today while protecting external Google Calendar imports and Birthdays. Auto-Manage summary notifications provide **View** (opens Board) and **Cancel** actions.
- **Minimal-RAM Background Health Checker**: Silently verifies critical background subsystems (reminders, auto-manage, widget sync, storage) with throttling and self-healing.

### F. Gestures & Swipe Actions (`TaskRow.js`)
- **Swipe Left**: Instantly mark task as complete.
- **Swipe Right**: Quick actions for **Snooze**, **Delete** (with Undo), and **More**.

### G. Calendar, Pomodoro, Share Intent & Multilingual CSV Export
- **Calendar Screen (`CalendarScreen.js`)**: Interactive month grid, dual Month/Year hot-tap selector (`YearPickerModal`), and single-day task focus.
- **Focus Pomodoro Timer (`PomodoroScreen.js`)**: Configurable work/break sessions, auto-start breaks, and alarm chimes.
- **Immediate OS Share-Sheet Import**: Share images, links, PDFs, audio, video, or text from any Android/iOS app directly into TaskFlow — opens **Edit Task** immediately with attachments pre-loaded.
- **Multilingual CSV Export**: Exports tasks as strict UTF-8 with BOM (`EF BB BF`) via raw Base64 encoding so Cyrillic, CJK, Hindi, and European characters open cleanly in Excel and Google Sheets without mojibake.

### H. Appearance, Themes & 10-Language Localization
- **Light, Dark & High-Contrast Modes**: Instant synchronous theme hydration on startup (no light-flash on dark theme).
- **12 Curated Accent Colors + Pure Monochrome**: Includes **Brown** and **Golden** (replacing Amber & Rose) plus a pure **Monochrome** mode that bypasses Material You tinting.
- **10 Supported Languages (1,150 keys each)**: English (`en`), Russian (`ru`), Spanish (`es`), German (`de`), French (`fr`), Italian (`it`), Chinese (`zh`), Japanese (`ja`), Korean (`ko`), and Hindi (`hi`).
- **Section 508 Accessibility**: 44dp minimum touch targets, unified TalkBack/VoiceOver labels, and proper modal focus containment.

---

## 3. User Workflows & How-to Guides

### How to Create a Task or List by Voice
1. **In-App**: Tap the `🎤` button in the top header of the **Board** screen, speak naturally (e.g., *"Call dentist tomorrow at 3:45 pm high priority"* or *"Запись к доктору на 12:30 на завтра"*), review the parsed preview card(s), and tap **Add**.
2. **From the Android Home Screen Widget**: Tap the `🎤` button in the Board Widget header (or tap `+` and then the inline `🎤` icon), speak your task or grocery/quick list items, and confirm.

### How to Pin a Specific Board or Quick List to a Widget
1. Add the **Schedule & Tasks** widget to your Android home screen.
2. Tap the board filter pill (default `All ▾`) in the top-right corner of the widget.
3. Choose any board or interactive list (e.g., `Grocery` or `Quick List`). Each widget instance remembers its own pinned board independently.

### How to Edit a Task & Change Due Date
1. Tap any task row or due date pill to open the **Edit Task** modal (`TaskDetailsModal`).
2. Edit title, due date, time, priority, reminder/alarm options, subtasks, voice notes, or attachments.
3. Tap **Save Changes** (or close to cancel).

### How to Create & Reorder Boards
1. Tap the Board selector or `+` control in the **Board** header to create a new Standard, Grocery, Quick List, Expenses, Packing, Habit, or Watchlist board.
2. Use the board header reorder controls to arrange your horizontal board tabs in your preferred order.
