# Manual Test Scenarios & End-to-End (E2E) Test Plan

**Last Updated:** December 19, 2026  
**Scope:** Full manual regression & E2E verification across TaskCalendar (`BoardScreen`, `QuickListBoard`, `TaskDetailsModal`, `InlineAddTask`, `VoiceCreateModal`, `SnoozeModal`, `CalendarScreen`, `SettingsScreen`, `ReanimatedSwipeRow`, `autoManageEngine`, `backgroundHealthChecker`, `gdprHelper`, `shareIntentHandler`, `notifications`, `whisperEngine`, `onDeviceAiParser`, `voiceCommandParser`, `widgetSync`, and Android native modules: `AlarmActivity`, `VoiceNoteManager`, `OnDeviceAiParser`, `WidgetQuickAddActivity`, `WidgetVoiceCommandParser`, and Home Screen Widgets).  
**Target Devices:** Android (physical device or emulator with Google Calendar, Google Sheets/Excel, microphone access, and Home Screen Widgets) and Web/iOS where applicable.  
**Pre-check:** Open **Settings -> Debugger & System Logs** (clear logs before starting a test run if you want clean log inspection).

---

## Part 1: Manual Test Scenarios (Core & Recent Changes)

### MT-01: Task Completion & Uncompletion Under Undo Never Leaves Blank Space
- **Change Covered:** Native UI-thread opacity/transform flush & 140ms safety restore in `ReanimatedSwipeRow.js`.
- **Preconditions:** `Main` board has at least 6 uncompleted tasks and 4 completed tasks (with **Completed** section expanded).
- **Steps:** 
  1. Tap the checkbox (or swipe right) to complete a task in the middle of **Missed tasks** or **Today**.
  2. Observe the list immediately while the `"Task Completed   UNDO"` toast is visible at the bottom.
  3. Tap **UNDO** before the toast disappears.
  4. Scroll to the **Completed** section, uncomplete a task in the middle of the Completed list, and observe while `"Task Uncompleted   UNDO"` is shown.
  5. Tap **UNDO** again.
- **Expected Result:**
  - Remaining rows slide cleanly together with **no invisible blank gap** between rows.
  - After tapping **UNDO**, the restored task is immediately visible at full opacity (never an empty hole).

---

### MT-02: Edit Task (`TaskDetailsModal`) Full Title Rendering, Non-Empty Body & Smooth Close
- **Change Covered:** Native `minHeight` (no fixed `height` clipping) on `task_details_name_input`, `styles.body: { flex: 1 }`, `width: '100%'`, native-driver modal close without competing `sheetTranslateY`.
- **Preconditions:** Have one short-title task (1 line, e.g. `День Свадьбы 21.10.2017`) and one long-title task (3+ wrapped lines, e.g. `Give opportunity keep notification about the task for whole day with no close opportunity...`).
- **Steps:**
  1. Open the 1-line task in **Edit task**, verify it renders cleanly, then close it.
  2. Immediately open the 3+ line task in **Edit task** (first open).
  3. Verify the very first top line of **Task name** is completely visible (not cut off at the top).
  4. Close **Edit task** by swiping down on the header/drag handle, and also test closing via the **Back** arrow and **Cancel**.
  5. Rapidly open and close 5 different tasks (including ones with notes, voice notes, and attachments).
- **Expected Result:**
  - The full task name renders cleanly on the **very first open** (no need to close and reopen).
  - All sections below **Task name** (Category, Date/Time, Priority/Reminder/Repeat, Notes & attachments, Subtasks, Save changes, Delete task) always render—never a blank body below the title.
  - Closing tall tasks slides down smoothly with no mid-screen stutter or double-drop jump.

---

### MT-03: Auto-Transfer Overdue TaskFlow Tasks (Including Calendar-Exported & 11:59 PM Cutoff) While Protecting Birthdays, Recurring Tasks & External Google Calendar Events
- **Change Covered:** Shared `autoManageEngine.js` (foreground + headless background), lowercase `'none'` repeat handling, Google Calendar push after transfer, and protection of `Birthdays`, recurring series, and `syncedFromCalendar` / `cal_*` events.
- **Preconditions:**
  - In **Settings -> Auto-Manage Tasks**: set **When overdue = Today**, **Auto-reschedule time = 11:59 PM**, **Reschedule Reminders & Alarms = ON**.
  - Enable **Google Calendar Sync**.
  - Have:
    1. A normal TaskFlow task on `Main` due yesterday (exported to Google Calendar).
    2. A yearly anniversary on `Birthdays` due in the past (e.g. `День Свадьбы 21.10.2017`, `every_year`).
    3. An event created externally in Google Calendar for yesterday (synced into TaskCalendar).
- **Steps:**
  1. Background and re-open the app (or trigger sync / wait for the next day).
  2. Check `Main` and `Birthdays` boards, then trigger a Google Calendar sync.
  3. *(Optional cutoff test)* Temporarily set **Auto-reschedule time** to 1 minute in the past (e.g. `10:30 AM` when it is `10:31 AM`), re-open the app, and check an uncompleted task due **Today**.
- **Expected Result:**
  - The overdue TaskFlow task moves to **Today** and **stays** on Today even after Google Calendar sync runs (its Google Calendar event updates to Today too).
  - `День Свадьбы 21.10.2017` remains on `Oct 21` (does **not** jump to Today or fire a 9:00 AM alert today).
  - The externally created Google Calendar event remains on its original date in **Missed tasks** (does **not** jump to Today and then snap back).
  - After the auto-reschedule cutoff time passes, uncompleted eligible tasks due Today advance to the next day.

---

### MT-04: Midnight Rollover — Today Bucketing, Inline Add Task & Calendar Screen Always Use Current Local Day
- **Change Covered:** Local timezone parsing in `getTaskDateStr`, `todayDateKey` refresh on `BoardScreen`, `InlineAddTask` date refresh on open/submit, and `CalendarScreen` dynamic `todayStr`.
- **Preconditions:** Keep the app open/backgrounded in memory across midnight (or advance the device date by +1 day while the app is backgrounded—e.g. Dec 8 -> Dec 9).
- **Steps:**
  1. Resume the app on the new day (Dec 9).
  2. Verify tasks dated yesterday (Dec 8) are NOT shown inside the **Today** section (they should appear in **Missed tasks** or auto-transfer to Dec 9 if Auto-Transfer is ON).
  3. Tap **+ Add task** under **Today**, type `"Created on Dec 9"`, and save without opening the date picker.
  4. Open the newly created task in **Edit task** and inspect the Due Date.
  5. Switch to the **Calendar** tab and verify the highlighted Today date and default selected date are Dec 9.
- **Expected Result:**
  - `"Created on Dec 9"` has Due Date **Dec 9** (never Dec 8).
  - No task displaying yesterday's date (e.g. `Dec 8`) appears inside the **Today** section.
  - **Calendar** tab automatically advances Today and selected date to Dec 9.

---

### MT-05: Editing Notes/Subtasks in Edit Task Does Not Revert Date or Trigger Extra Reminder Schedules
- **Change Covered:** `TaskDetailsModal` normalized `dateChanged` comparison (`getTaskDateStr`) and sending `completionDate`/`time`/`name` only when actually modified.
- **Preconditions:** Clear **Debugger & System Logs**. Have a task due Today with a reminder/time (e.g. `9:00 AM`).
- **Steps:**
  1. Open the task in **Edit task**.
  2. Add or edit text in **Notes & attachments** (do **not** change Date, Time, Name, or Reminder).
  3. Tap **Save changes**.
  4. Open **Settings -> Debugger & System Logs**.
- **Expected Result:**
  - The task's Due Date remains unchanged.
  - **Zero** new `scheduleTaskReminder` / `scheduleExactTaskReminder` entries are logged for saving notes only.

---

### MT-06: Minimal-RAM Background Health Checker & Accurate Reminder Diagnostics
- **Change Covered:** `backgroundHealthChecker.js` (O(N)/O(1)-RAM scan, 7-day upcoming reminder horizon excluding past-today & no-time time-relative tasks, auto-heal for dropped background fetch / OS notifications, compact `< 1.5 KB` snapshot).
- **Preconditions:** Have a mix of tasks: active upcoming reminders within 7 days, a past-time task from earlier today (e.g. `8:05 AM`), a no-time task, and far-future recurring tasks (2027+).
- **Steps:**
  1. Cold-launch the app (or let `BACKGROUND_NOTIFICATION_TASK` run in background).
  2. Open **Settings -> Debugger & System Logs** and filter by **WARNING** and **ALL**.
  3. Inspect any `[HealthCheck:foreground]` or `[HealthCheck:background]` entries.
- **Expected Result:**
  - HealthCheck does **not** report false-positive `missing notificationId` warnings for 2027+ recurring tasks, already-passed tasks from earlier today, or no-time tasks.
  - `storage.ok` is `true`, `autoManage.stuckOverdueCount` is `0`, `backgroundFetch.status` is `"registered"` (or `"re-registered"` if auto-healed).
  - No repeated/spammy HealthCheck entries appear within the 30-minute foreground throttle window.

---

### MT-07: Multilingual CSV Export & Round-Trip Import (UTF-8 BOM, Clean Dates & Notes)
- **Change Covered:** `buildTasksCsvContent` (UTF-8 BOM `\uFEFF`, `\r\n`, normalized `YYYY-MM-DD` dates, plain-text `description.text`) and BOM-stripping in `parseCsv`.
- **Preconditions:** Have tasks in multiple languages—e.g. Russian (`План на музыку для ТМ`, `День Свадьбы 21.10.2017`), Chinese/Japanese/Spanish/accents, and at least one task with notes text + ISO due date.
- **Steps:**
  1. Go to **Settings -> Export Data -> Export Tasks as CSV** (or Share CSV).
  2. Open the exported `.csv` file in **Google Sheets** and/or **Microsoft Excel** on Android/desktop.
  3. Inspect **Column B (Task Name)**, **Column E (Due Date)**, and **Column K (Notes)**.
  4. *(Round-trip check)* Import the same exported `.csv` back into TaskCalendar via **Settings -> Import CSV**.
- **Expected Result:**
  - All Cyrillic, CJK, Hindi, and accented characters render cleanly (zero `Ð¡Ð²Ðµ...` mojibake).
  - **Column E (Due Date)** shows clean `YYYY-MM-DD` values (no `T04:00:00.000Z` suffixes).
  - **Column K (Notes)** shows actual note text (never `[object Object]`).
  - Re-importing the CSV parses the header cleanly (`Task ID`, no stray BOM character) and restores tasks accurately.

---

### MT-08: Notification Tap Focus Highlight Disappears Automatically After 2.5 Seconds
- **Change Covered:** Ref-backed `highlightTimerRef` (`2500ms`) & `focusModalTimerRef` in `BoardScreen.js` (no longer cancelled by `navigation.setParams`).
- **Preconditions:** Schedule a task reminder 1 minute from now on a board (e.g. `Payments` or `Main`).
- **Steps:**
  1. Wait for the push notification to arrive in the Android notification shade.
  2. Tap the notification.
  3. If Edit Task opens, close it (or observe the highlighted task row on the board).
  4. Count 2.5–3 seconds without tapping anything else.
- **Expected Result:**
  - The app switches to the task's board, expands the section if collapsed, and highlights the task row with the focus border.
  - The focus highlight border disappears automatically after **2.5 seconds** (does not stay permanently stuck).

---

### MT-09: Sharing All Object Types Into TaskCalendar (Images, Links, PDFs, Audio, Video, Text)
- **Change Covered:** `SAFE_SHARE_STAGING_CACHE_PATTERN` + `webUrl`/`metaTitle` extraction in `securitySanitizer.js`, unified `shareIntentHandler.js` with permanent file copy to `documentDirectory`, and `{ resetOnBackground: false }` + `MainTabs -> Board` navigation in `App.js`.
- **Preconditions:** Install the updated build on Android. Prepare: a photo in Gallery, a webpage in Chrome, a PDF in Files, an audio file, and a text snippet in Notes/WhatsApp.
- **Steps:**
  1. **Image:** From Android Gallery/Photos, tap **Share -> TaskCalendar**. Verify task opens with image attached. Close and reopen the app, then tap the image to open fullscreen preview.
  2. **Multiple Images:** Select 2–3 photos in Gallery -> **Share -> TaskCalendar**. Verify all images are attached.
  3. **Web Link:** From Chrome/YouTube, tap **Share -> TaskCalendar**. Verify task is created with page title (or domain) and the full clickable URL in notes/url.
  4. **PDF / Document / Audio / Video:** From Files app, share a `.pdf` (including one with Cyrillic filename like `Отчет.pdf`), an `.mp3`/`.m4a`, and an `.mp4` to **TaskCalendar**.
  5. **App Closed (Cold Share):** Force-stop TaskCalendar, then share an image or link into it from another app.
- **Expected Result:**
  - Every single shared object creates a task on the board and opens **Edit task**—shared data is never lost.
  - Images render thumbnails and open fullscreen even after clearing Android cache or restarting the app (persisted in `documentDirectory`).
  - Links preserve `title` + `url`; PDFs, audio, and video appear as attachments and can be opened/played.
  - Cold-launch shares survive boot and PIN unlock without being wiped.

---

### MT-10: No Unexpected 9:00 AM Reminders on No-Time Tasks + Fast Cold-Start Loading (< 1–2s) & No Duplicate Startup Logs
- **Change Covered:** `isDayBasedReminder` / `{ hasTime: false }` in `themeSlice.js` & `InlineAddTask.js`, no synthetic 9:00 AM alert for time-relative reminders in `notifications.js`, non-blocking `runPostStartupSyncAsync` in `App.js`, synchronous concurrency locks in `taskSlice.js` & `backgroundTasks.js`, and 5s dedup map in `notifications.js`.
- **Preconditions:** Set Global or `Main` board Default Reminder to **`At time of task`** (or **`15 min before`**). Clear **Debugger & System Logs**.
- **Steps:**
  1. Force-close TaskCalendar completely and tap the app icon to cold-start. Measure time until the board is interactive.
  2. Open **Debugger & System Logs** and verify whether `scheduleExactTaskReminder` or `[HealthCheck]` fired multiple identical copies in the same second.
  3. At e.g. `8:40 AM` (before 9:00 AM), quick-add a task `"Test no-time task"` under **Today** via **+ Add task** without picking a time (`--:--`).
  4. Open `"Test no-time task"` in **Edit task** and inspect **Priority, Reminder, Repeat** and **Debugger & System Logs**.
  5. Now pick a due time (e.g. `11:00 AM`) in **Edit task** and verify the reminder field.
  6. Repeat quick-add on a **Birthdays** board configured with default reminder **`1 day before`**.
- **Expected Result:**
  - Cold-start loading screen dismisses in **~0.5–1.5 seconds** (no 15–20s freeze while waiting on network/calendar sync).
  - Logs show **no** 4x duplicate `scheduleExactTaskReminder` bursts or duplicate `[HealthCheck:background]` runs at the same second.
  - `"Test no-time task"` (`--:--`) has **no** time-relative reminder applied (`None`) and logs **zero** synthetic `09:00 AM` notification schedules.
  - Once you pick `11:00 AM` in **Edit task**, default reminder (`At time of task` / `15 min before`) auto-applies as expected.
  - On **Birthdays**, day-based default **`1 day before`** still auto-applies even without a time.

---

### MT-11: Immediate Share-Into-App Opening (No Minimize/Reopen Needed)
- **Change Covered:** Immediate foreground share-intent consumption in `App.js` / `shareIntentHandler.js` without requiring app background/resume.
- **Preconditions:** App is already open in background (or closed). Prepare a single photo in Gallery and a web link in Chrome.
- **Steps:**
  1. Share a single photo from Android Gallery -> **TaskCalendar**.
  2. Observe immediately without minimizing/reopening the app.
  3. Repeat by sharing a webpage link from Chrome -> **TaskCalendar**.
- **Expected Result:**
  - **Edit task** opens **immediately** with the shared photo thumbnail or web link already attached—no minimize/reopen workaround required.

---

### MT-12: Voice Note Playback, Audio Focus Coordination & Secondary Dictation Language
- **Change Covered:** Fixed saved voice note audio playback, automatic playback pause when dictation starts, and **Secondary Dictation Language** (`SettingsScreen`, `TaskDetailsModal`, `VoiceNoteManager.kt`).
- **Preconditions:** Open **Settings** and configure a **Secondary Dictation Language** (e.g., Primary = English, Secondary = Russian).
- **Steps:**
  1. Open any task in **Edit task**, record a 5-second voice note, and save/attach it.
  2. Tap **Play** on the saved voice note and confirm audible playback + moving progress bar.
  3. While the voice note is still playing, tap the **Dictate** microphone button.
  4. Tap the language switcher chip (`EN ⇄ RU`) while dictating and speak a Russian phrase into Notes/Name.
- **Expected Result:**
  - The saved voice note plays audibly (does not just toggle Play -> Pause silently).
  - Starting dictation immediately pauses/stops active voice-note playback cleanly.
  - Dictation switches smoothly between Primary (`EN`) and Secondary (`RU`) languages without bogus red spellcheck underlines cluttering mixed-language notes.

---

### MT-13: Lock-Screen Alarm Stop & Snooze Without Unlock, Alarm + Keep All Day, Board Name in Notifications & Board Reordering
- **Change Covered:** `AlarmActivity.kt` (removed forced keyguard dismiss), `TaskAlarmReceiver.kt` / `AlarmActionReceiver.kt` (`setAuthenticationRequired(false)`), looping Alarm + Keep All Day behavior, board name in notification headers, higher toast `zIndex`, and board header pill reordering.
- **Preconditions:** Device has a lock screen (PIN/pattern/biometric). Create a board named `Payments` (or use an existing non-Main board).
- **Steps:**
  1. Create a task on `Payments` scheduled **1 minute from now** with **Play as Alarm = ON** and **Keep notification all day = ON**.
  2. Lock the phone screen and wait for the alarm to ring.
  3. While the screen is still **locked**, tap **Snooze** (verify it snoozes without prompting for device unlock), or let it ring again and tap **Stop**.
  4. Check the notification shade after tapping **Stop**.
  5. Complete a task on `BoardScreen` and verify the Undo toast banner is never hidden behind bottom controls.
  6. Long-press a board pill in the `BoardScreen` header and test moving its position left/right.
- **Expected Result:**
  - Alarm rings continuously over the lock screen; **Snooze** and **Stop** work directly **without unlocking the device**.
  - With **Keep all day = ON**, tapping **Stop** silences the alarm while keeping the pinned notification visible in the shade.
  - Notification header displays the **board name** (`Payments`) instead of generic `"Task Reminder"`.
  - Complete/Undo banner renders above all overlays cleanly, and board pills reorder and persist across restarts.

---

### MT-14: All Pro Features Unlocked (Escalating Reminder, Nag Mode & Board Automations)
- **Change Covered:** `entitlementSlice.js` (`isPremium: true`), `TaskDetailsModal.js`, and `SnoozeModal.js` paywall removal.
- **Preconditions:** Fresh or existing app install (no active store purchase required).
- **Steps:**
  1. Open any timed task in **Edit task** -> expand **Priority, Reminder, Repeat** -> open the **Reminder** dropdown.
  2. Verify **Escalating Reminder** and **Nag Mode (Every 10 min)** are listed and selectable without triggering a paywall modal.
  3. Tap **Snooze** on a task row and toggle **Escalating Reminder** (`snooze_escalating_btn`) and **Nag Mode** (`snooze_nag_btn`).
  4. Open **Settings -> Auto-Manage Tasks** and board-level automations.
- **Expected Result:**
  - All Pro reminder modes (`Escalating Reminder`, `Nag Mode (Every 10 min)`) and board automation rules are fully unlocked and save cleanly with zero paywall interruptions.

---

### MT-15: Multiple Reminders per Task & Live Dictation in Add Task / Edit Task Name
- **Change Covered:** `additionalReminders` array & unique notification/alarm slot IDs (`notifications.js`, `taskSlice.js`, `TaskDetailsModal.js`, `useTaskRepeat.js`) + live dictation in `InlineAddTask.js` (also verifying zero render crash on `BoardScreen`) and `TaskDetailsModal.js`.
- **Preconditions:** Open `BoardScreen` (verify zero `"undefined is not a function"` crash on load or Reload Screen).
- **Steps:**
  1. Tap **+ Add task** under **Today** -> verify the **Add Task** modal opens cleanly.
  2. Tap the **Mic** button (`inline_dictate_btn`) next to the task name field, dictate `"Dentist appointment"`, and verify text populates live (test `EN ⇄ RU` toggle if secondary language is set).
  3. Tap **Add details** to open **Edit task** -> verify the **Task name** field also has a dictation mic button (`dictate_task_name_btn`).
  4. Set due date to **2 days from now** and due time to **2:00 PM**.
  5. Set primary **Reminder** to **`1 day before`**, then tap **`+ Add another reminder`** and add **`1 hr before`** (and optionally **`At time of task`**).
  6. Tap **Save changes** and inspect **Settings -> Debugger & System Logs**.
  7. Re-open the task, remove one extra reminder chip (`×`), and save again.
- **Expected Result:**
  - `BoardScreen` and **+ Add task** render cleanly with zero crashes.
  - Dictation populates both **Add Task** and **Edit Task Name** cleanly.
  - Logs confirm distinct deterministic reminders scheduled for **both** `1 day before` and `1 hr before` (and removing a chip updates the scheduled slots cleanly).
  - For a task **without** a due time (`--:--`), day-based reminders (`1 day before`) schedule normally while hour-based reminders (`1 hr before`) are skipped without fabricating a 9:00 AM alert.

---

### MT-16: Quick List Long-Tap Multi-Select & Sharing
- **Change Covered:** Long-tap multi-select, checkbox highlights, 1-tap Share header icon, and clean checklist formatting in `QuickListBoard.js`, `BoardScreen.js`, and `shareFormatter.js`.
- **Preconditions:** Create or open a **Quick List** board (e.g., `Packing Notes`) with at least 4 items (mix of checked `✓` and unchecked `○`).
- **Steps:**
  1. Single-tap an item's text -> verify it opens inline editing immediately, type an edit, and tap Done.
  2. **Long-press** any Quick List item (text or checkbox).
  3. Verify selection checkboxes and highlighted rows appear along with the bottom selection bar (**All**, **Move**, **Share**, **Complete**, **Delete**, **Cancel**).
  4. Tap a second item to select it, then tap **Share** on the bottom action bar -> inspect the shared preview text in Messages/WhatsApp/Clipboard.
  5. Re-enter selection mode, tap **All** -> verify all non-empty items are selected (and press Android hardware **Back** or switch boards to confirm selection mode exits cleanly).
  6. Exit selection mode and tap the compact **Share** icon (`quick_list_share_btn`) in the Quick List summary header.
- **Expected Result:**
  - Long-tap reliably enters selection mode without triggering Android text-selection copy/paste handles.
  - Tapping **Share** (selected or 1-tap Share All) outputs clean checklist lines in creation order with the board header (`• Packing Notes:\n✓ Item 1\n○ Item 2`) and **no** spurious dates or blank draft lines.
  - **All**, **Move**, **Complete**, **Delete** (+ Undo), and **Cancel** all work seamlessly on Quick List items.

---

### MT-17: Board & Month Calendar Home Screen Widgets — Styling, Sizing & Per-Widget Quick List Sync
- **Change Covered:** Board badge + priority left stripe/circle/light tint styling on both Board & Month widgets, fixed Month widget drawer height & half-screen readability, per-widget board/list picker, and bi-directional Quick List add/complete/delete sync.
- **Preconditions:** Add both the **Schedule & Tasks (Board)** widget and the **Month Calendar** widget to the Android home screen. Have tasks with High/Medium/Low/None priorities and a **Quick List** board.
- **Steps:**
  1. Inspect task cards on both widgets: confirm board badge is shown, priority items have colored stripe + circle + light tinted background, and no-priority items remain neutral.
  2. Resize the **Month Calendar** widget to half-screen width/height. Tap a date with **0 tasks**, then a date with **1 task**, then a date with **2+ tasks**.
  3. On the **Board** widget, tap the board selector pill and pick a specific **Quick List** board.
  4. Add an item, check off an item, and delete an item directly from the Quick List widget, then open the app.
- **Expected Result:**
  - Month Calendar widget keeps a locked, steady drawer height across 0/1/2 tasks (calendar grid never shrinks/jumps when tapping an empty date) and remains readable at minimum/half-screen size.
  - Board widget persists its per-widget selected board/list, and Quick List add/complete/delete actions sync bi-directionally with the app.

---

### MT-18: Grocery Bare Trailing Price Cleanup (`"Soap 12"`, `"milk 15"`) & Widget Auto-Manage Reschedule
- **Change Covered:** Bare trailing price extraction + display-title cleanup in `InlineAddTask.js`, `widgetSync.js`, and `TaskWidgetDataStore.kt`, plus fresh date stamping so widget items roll over next day.
- **Preconditions:** Have a **Grocery** board (`Gr` / `Groceries`) with **Auto-Manage -> When overdue = Today**.
- **Steps:**
  1. On the Grocery board inside the app, tap **+ Add task**, type `Soap 12`, and submit.
  2. From the Android Home Screen **Board** widget (filtered to Groceries), tap **+**, type `milk 15`, and save.
  3. Open the app and inspect both items on the Grocery board.
  4. *(Next-day test)* Advance the device date by +1 day and re-open the app.
- **Expected Result:**
  - `Soap 12` displays as **`Soap`** with a **`$12.00`** price pill (no duplicated `12` in the title).
  - `milk 15` displays as **`milk`** with a **`$15.00`** price pill and is stamped with today's actual date (never a stale cached date).
  - On the next day, uncompleted widget-created grocery items reschedule automatically via Auto-Manage.

---

### MT-19: Voice Control Modal — On-Device Whisper (`Base`/`Small`/`Tiny`), Gemini Nano & Natural Multilingual Patterns
- **Change Covered:** `VoiceCreateModal.js`, `whisperEngine.js` (`beamSize: 3`, `bestOf: 2`, grocery prompt biasing, `Small` model option), `onDeviceAiParser.js`, `OnDeviceAiParser.kt`, and `voiceCommandParser.js` (`VOICE_PATTERNS_GUIDE.md`).
- **Preconditions:** Open `BoardScreen` and tap the **Mic** icon in the top header to open **Voice Create**.
- **Steps:**
  1. Check the status pills (`Whisper Offline` / `OS Voice`, `Gemini Nano Ready` / `Smart Parser`). If Whisper is not downloaded, cycle the model size chip (`~60 MB` Base -> `~190 MB` Small -> `~32 MB` Tiny) and download **Base** (or **Small** for maximum accuracy).
  2. Test English natural patterns (by voice or typing in the transcript box):
     - `"Call client at the noon tomorrow"` -> verify **12:00 PM** tomorrow.
     - `"Dentist at 3:45 pm"` and `"Team sync 15:45"` -> verify **3:45 PM**.
     - `"Pay rent Friday high priority alarm"` -> verify High priority + Alarm ON.
  3. Cycle language pill to `AUTO` or `RU` and speak/type:
     - `"запись к доктору на 12:30 на завтра"` -> verify Title = **`Запись к доктору`**, Date = **tomorrow**, Time = **12:30**.
  4. Tap **Add Task** and verify the created task on the board.
- **Expected Result:**
  - Whisper transcribes offline cleanly and releases memory right after transcription.
  - Gemini Nano (on supported AICore devices) or Smart Parser fallback accurately extracts title, date, time, priority, alarm, and target board across EN/RU and all 10 supported languages.

---

### MT-20: Voice Control Grocery Messy Speech, Approximate Prices & Self-Corrections
- **Change Covered:** Approximate price connectors (`around`, `round`, `about`, `roughly`, `около`, `примерно`), leading verb stripping (`add`, `buy`, `добавь`, `купи`), decimal-safe period splitting (`30. Artichokes`), verbal self-correction collapse, and grocery Whisper prompt biasing (`voiceCommandParser.js`, `onDeviceAiParser.js`, `whisperEngine.js`, `WidgetVoiceCommandParser.kt`).
- **Preconditions:** Switch active board to **Groceries** (`Gr`) and open **Voice Create**.
- **Steps:**
  1. Speak (or enter) a messy grocery command with self-correction and approximate prices:
     - `"Soap 12, Add milk, organic milk $15, toys. Round $30. Artichokes $10"`
  2. Verify the parsed preview cards before tapping **Add Items**.
  3. Test conversational filler & paused prices:
     - `"At this grocery list, Mandarin, $7, what else? Water, $8, wine, $15, meat, $100 separately"`
  4. Test edge-case preservation:
     - `"Milk $4, organic milk $15"` (both have prices).
     - `"Round bread $4, toys around $30"`.
- **Expected Result:**
  - Case 1 creates **exactly 4 clean items**: **`Soap` (\$12.00)**, **`Organic milk` (\$15.00)**, **`Toys` (\$30.00)**, **`Artichokes` (\$10.00)** — zero `"Add milk"` duplicate, zero bogus `"Round"` item, zero `"Soap 12"` duplicate number.
  - Case 3 creates **4 clean items**: `Mandarin` (\$7), `Water` (\$8), `Wine` (\$15), `Meat` (\$100) — zero filler rows.
  - Case 4 keeps **both** `Milk` (\$4) and `Organic milk` (\$15), and preserves **`Round bread` (\$4)** alongside **`Toys` (\$30)**.

---

### MT-21: Android Home Screen Widgets Voice Dictation Button (All 3 Widgets)
- **Change Covered:** Unified `44dp × 44dp` mic icon (`ic_widget_mic.xml`) on Schedule, Compact, and Month Calendar widgets + continuous multi-segment speech capture & system-dialog fallback in `WidgetQuickAddActivity.kt` + `WidgetVoiceCommandParser.kt`.
- **Preconditions:** Place Schedule, Compact, and Month Calendar widgets on the Android Home Screen. Grant Microphone permission to TaskCalendar.
- **Steps:**
  1. Tap the **Mic** icon on the **Schedule** widget.
  2. Speak a 6–8 second multi-item or natural command (with brief 1–2s pauses between phrases), e.g., `"Milk 15, bread 4 dollars, apples 6 dollars"` or `"Call doctor tomorrow at 12:30"`.
  3. Confirm creation and verify the item(s) appear on the widget immediately.
  4. Repeat on the **Compact** widget and **Month Calendar** widget.
  5. Open the app and confirm all widget-created items synced cleanly into Redux with parsed prices/dates/times.
- **Expected Result:**
  - Widget voice capture stays active smoothly past 2–3 seconds (does not cut off prematurely when pausing mid-sentence) and falls back gracefully to Android's speech dialog if inline recognition hits an error.
  - All 3 widgets parse and add tasks/groceries immediately and sync cleanly when the app opens.

---

### MT-22: HealthCheck & Debugger Logs Hygiene (Zero False Degraded Warnings for Past Triggers)
- **Change Covered:** Accurate trigger-timestamp evaluation in `backgroundHealthChecker.js` and quiet past-trigger skipping in `notifications.js` (`scheduleExactTaskReminder` & `rescheduleAllActiveTasks`).
- **Preconditions:** Clear **Debugger & System Logs**. Have:
  - A task due **Today** whose time has already passed (e.g., `Wakeup` at `8:05 AM` when current time is `8:46 AM`, reminder `15 min before`).
  - A task due **Today** with no time (`--:--`) and reminder **`1 day before`** (whose trigger was yesterday).
  - A task due **Today** later tonight (e.g., `7:00 PM`, reminder `At time of task`).
- **Steps:**
  1. Background and resume the app (or trigger a notification reschedule in Settings).
  2. Open **Settings -> Debugger & System Logs** and filter by **WARNING**.
- **Expected Result:**
  - **WARNING** tab is **not** flooded with `"Cannot schedule notification in the past"` entries for earlier-today or overdue tasks (logged cleanly as `INFO` skips instead).
  - `[HealthCheck:foreground]` reports **`healthy`** (not `Degraded` / `missing notificationId`) for tasks whose reminder triggers have already passed.

---

## Part 2: End-to-End (E2E) Scenarios

### E2E-01: Full Overnight Lifecycle — Create -> Midnight Rollover -> Auto-Transfer -> Notes Edit -> Calendar Sync -> HealthCheck
**Goal:** Verify date consistency across all layers (UI, Redux, local storage, Auto-Manage, Google Calendar, HealthCheck) across multiple calendar days.
1. **Day 1 (e.g. Dec 11 morning):**
   - Ensure **Auto-Manage -> When overdue = Today (11:59 PM)** and **Google Calendar Sync = ON**.
   - Quick-add Task A (`"E2E Overdue Task"`, no time) on `Main` via **+ Add task** -> verify Due Date is **Dec 11** and Reminder is **None** (no 9:00 AM notification scheduled).
   - Add Task B (`"E2E Timed Alarm"`, `2:00 PM`, Alarm ON) -> verify notification schedules once.
   - Verify an existing **Birthdays** task (`every_year`, past date) and an external Google Calendar event (`syncedFromCalendar`) are present.
2. **Simulate Day 2 (advance device clock to Dec 12, 09:00 AM, keeping app backgrounded):**
   - Resume the app.
   - Verify the board loads smoothly and refreshes **Today** to **Dec 12**.
   - Verify Task A and Task B automatically move to **Dec 12 (Today)**, while the Birthday task and external Google Calendar event stay on their original dates.
   - Trigger manual/foreground Google Calendar sync -> verify Task A and Task B **stay on Dec 12** (not reverted to Dec 11).
3. **Edit & Create on Day 2:**
   - Open Task A, add a multi-line note (do not touch Date), tap **Save changes**. Verify Date stays **Dec 12** and no extra `scheduleTaskReminder` log fires.
   - Quick-add Task C under **Today** -> verify Task C is created with Due Date **Dec 12** (not Dec 11).
   - Check **Calendar** tab -> verify Today and selected date are **Dec 12**.
4. **Verify Diagnostics:**
   - Open **Debugger & System Logs** -> verify `HealthCheck` reports `storage.ok: true`, `autoManage.stuckOverdueCount: 0`, `backgroundFetch.status: "registered"`, and zero false-positive reminder warnings.

---

### E2E-02: External Multi-Object Share -> Edit & Reminder -> Notification Focus -> Complete/Undo -> Multilingual CSV Export & Re-Import
**Goal:** Verify end-to-end data flow from external OS share sheet through task editing, notification interaction, list animations, and cross-language data portability.
1. **Share into App (Cold Start):**
   - Force-close TaskCalendar.
   - Share a **photo** from Android Gallery to **TaskCalendar** -> app opens quickly, creates the task on the active board, and opens **Edit task** with the image thumbnail visible.
   - Rename the task to a long Cyrillic + English title (3+ lines, e.g. `План презентации 2026 — проверить графики и отправить команде до вечера`), add a note, pick a time **2 minutes from now** (verifying default reminder auto-applies), and tap **Save changes**.
   - Share a **web link** from Chrome and a **PDF** from Files into **TaskCalendar** -> verify both create tasks with preserved URL/title and clickable PDF attachment.
2. **Verify Edit Task Rendering & Notification Focus:**
   - Re-open the 3-line Cyrillic task -> verify the top line is **not clipped**, all form sections render, and tapping the image opens fullscreen preview without error. Close via swipe-down (smooth single slide).
   - Wait for the scheduled notification to fire -> tap it -> verify the task row highlights and the focus border disappears automatically after **2.5 seconds**.
3. **Complete & Undo Animation:**
   - Complete the task via checkbox -> verify no invisible blank space appears during the Undo toast -> tap **UNDO** -> verify the task reappears cleanly at full opacity.
4. **Multilingual CSV Export & Import:**
   - Export tasks via **Settings -> Export Tasks as CSV**.
   - Open in Google Sheets / Excel -> confirm Cyrillic title, plain-text notes, and `YYYY-MM-DD` due date render accurately with zero mojibake.
   - Re-import the CSV -> verify clean round-trip without BOM header errors.

---

### E2E-03: Cold-Start Performance, Concurrency Resilience & Low-RAM Background Recovery
**Goal:** Verify startup speed, zero duplicate scheduling bursts, and clean background recovery under real-world OS pressure.
1. **Baseline & Clear Logs:**
   - Clear **Debugger & System Logs**.
   - Confirm 200+ tasks exist across `Main`, `Birthdays`, and `Payments`, with Google Calendar sync and Auto-Manage enabled.
2. **Cold Start Benchmark:**
   - Force-stop TaskCalendar from Android App Info (or swipe away from recents).
   - Launch TaskCalendar and time until the board is visible and scrollable.
   - **Pass Criteria:** Board appears and responds to scrolling/taps in **< 2 seconds** (target ~0.5–1.5s), while remote sync & auto-manage finish quietly in the background.
3. **Duplicate Action & Concurrency Audit:**
   - Rapidly switch between **Tasks**, **Calendar**, and **Settings**, and background/foreground the app twice within 30 seconds.
   - Open **Debugger & System Logs**.
   - **Pass Criteria:**
     - Zero burst duplicates (no 3x–4x identical `scheduleExactTaskReminder` entries at the exact same timestamp).
     - At most 1 `processAutoManageTasks` execution within the 60s throttle window.
     - At most 1 `[HealthCheck:foreground]` within the 30-minute throttle window.
4. **Background Fetch & Notification Integrity:**
   - Leave the app in the background for 20+ minutes (or trigger WorkManager job via `adb shell cmd jobscheduler run -f com.vitvalef.taskcalendar <jobId>`).
   - Re-open **Debugger & System Logs** -> confirm `BACKGROUND_NOTIFICATION_TASK` executed once cleanly, did not duplicate `[HealthCheck:background]`, and left `backgroundFetch.status: "registered"` with healthy memory usage.

---

### E2E-04: Voice Control & Dictation Full Flow (Whisper / Gemini Nano -> Grocery Batch -> Add/Edit Dictation -> Widget Voice -> Sync)
**Goal:** Verify the entire voice stack end-to-end across in-app Voice Control, field dictation, and Android Home Screen Widgets.
1. **In-App Voice Control (Groceries + Natural Time/Date):**
   - Switch to the **Groceries** board (`Gr`) and tap the header **Mic** button to open **Voice Create**.
   - Ensure **Whisper** (`Base` or `Small`) is downloaded (or test OS Voice fallback) and **Gemini Nano** (or Smart Parser) is active.
   - Dictate `"Soap 12, Add milk, organic milk $15, toys around $30, artichokes $10"` -> confirm preview shows **4 clean items** (`Soap $12`, `Organic milk $15`, `Toys $30`, `Artichokes $10`) with accurate Grand Total (`$67.00`), then tap **Add Items**.
   - Switch to `Main`, open **Voice Create**, switch to `AUTO`/`RU`, and dictate `"запись к доктору на 12:30 на завтра"` -> confirm **`Запись к доктору`** is created on **tomorrow** at **12:30**.
2. **Live Field Dictation (Add Task & Edit Task):**
   - Tap **+ Add task** on `BoardScreen` -> tap the inline mic button (`inline_dictate_btn`), dictate a title, switch `EN ⇄ RU` if secondary language is configured, and save.
   - Open the task in **Edit task** -> record a 5-second voice note, play it back, then tap **Dictate** on Notes/Name -> confirm playback pauses automatically and dictated text appends cleanly.
3. **Android Home Widget Voice Add & Sync:**
   - Return to the Android Home Screen, tap the **Mic** icon on the **Schedule** widget, dictate `"Bread 5 dollars, eggs 6 dollars"` on Groceries (pausing briefly between items), and confirm.
   - Open TaskCalendar -> confirm both items appear on the Grocery board with clean titles (`Bread`, `Eggs`), extracted prices (`$5.00`, `$6.00`), and accurate Grand Total.

---

### E2E-05: Multi-Reminder + Pro Escalating/Nag + Lock-Screen Alarm Control (No Unlock Required)
**Goal:** Verify multiple reminders per task, unlocked Pro reminder modes, lock-screen alarm controls, and clean Diagnostics logs.
1. **Create Multi-Reminder Alarm Task:**
   - On a named board (e.g., `Payments`), create a task scheduled **2 minutes from now** with **Play as Alarm = ON** and **Keep notification all day = ON**.
   - Set primary Reminder to **`1 min before`** (or `At time of task`), tap **`+ Add another reminder`**, and add **`Escalating Reminder`** (confirm zero paywall prompt). Save changes.
2. **Lock-Screen Alarm Interaction:**
   - Lock the device immediately.
   - When the alarm triggers over the lock screen, verify the notification/alarm header shows **`Payments`** (the board name).
   - Tap **Snooze** directly on the lock screen -> confirm it snoozes **without asking for PIN/biometric unlock**.
   - On the next trigger (or a second test task), tap **Stop** directly on the lock screen -> confirm alarm audio stops without unlock while the **Keep all day** notification stays pinned in the shade.
3. **Verify Diagnostics Hygiene:**
   - Unlock and open **Settings -> Debugger & System Logs** -> filter by **WARNING**.
   - Confirm zero false-positive `Degraded / missing notificationId` warnings for passed triggers and zero `"Cannot schedule notification in the past"` warning spam.

---

### E2E-06: Quick List Long-Tap Multi-Select, Share & Home Widget Bi-Directional Sync
**Goal:** Verify Quick List management end-to-end across the Board screen, long-tap selection bar, OS Share sheet, and Android Home Screen Widgets.
1. **Quick List Creation & Editing:**
   - Open a **Quick List** board (`Packing Notes`) and add 4 items (`Passport`, `Chargers`, `Adapter`, `Jacket`). Check off `Passport`.
   - Tap `Chargers` once to confirm inline text editing still works on single tap.
2. **Long-Tap Multi-Select & Share:**
   - **Long-press** `Passport` -> confirm selection mode activates cleanly (keyboard dismissed, checkboxes shown, bottom action bar visible).
   - Select `Chargers`, tap **Share** -> verify formatted text (`• Packing Notes:\n✓ Passport\n○ Chargers`) with no dates.
   - Re-enter selection mode, tap **All** -> verify all 4 items select -> press Android **Back** to exit selection mode cleanly.
   - Tap the summary header **Share** icon (`quick_list_share_btn`) -> confirm all 4 items export in creation order.
3. **Home Widget Integration:**
   - On the Android Home Screen **Board** widget, switch the widget's board selector to `Packing Notes`.
   - Add `Sunglasses` from the widget, check off `Adapter`, and delete `Jacket`.
   - Check the **Month Calendar** widget alongside it (confirm half-screen readability, locked drawer height across 0/1/2 tasks, and priority stripe/circle/tint styling).
   - Re-open TaskCalendar -> confirm `Packing Notes` reflects `Sunglasses` added, `Adapter` checked, and `Jacket` deleted.
