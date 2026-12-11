# Manual Test Scenarios & End-to-End (E2E) Test Plan

**Scope:** Last 10 fixes & improvements across TaskCalendar (`BoardScreen`, `TaskDetailsModal`, `InlineAddTask`, `CalendarScreen`, `ReanimatedSwipeRow`, `autoManageEngine`, `backgroundHealthChecker`, `gdprHelper`, `shareIntentHandler`, `notifications`, `App.js`).  
**Target Devices:** Android (physical device or emulator with Google Calendar & Google Sheets/Excel installed) and Web/iOS where applicable.  
**Pre-check:** Open **Settings -> Debugger & System Logs** (clear logs before starting a test run if you want clean log inspection).

---

## Part 1: Manual Test Scenarios (Last 10 Changes)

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
