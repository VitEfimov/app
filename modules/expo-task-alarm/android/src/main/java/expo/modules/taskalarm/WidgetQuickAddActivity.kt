package expo.modules.taskalarm

import android.Manifest
import android.app.Activity
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * Floating native Home-Screen Quick Add Dialog Activity.
 * Launches directly over the Android Home Screen launcher (taskAffinity="", excludeFromRecents=true)
 * so the user can create tasks with Date, Time, Priority, and Board/List without opening the full app.
 */
class WidgetQuickAddActivity : Activity() {

    private var selectedDateKey: String = TaskWidgetDataStore.getTodayDateKey()
    private var selectedTime24: String = ""
    private var selectedTimeLabel: String = ""
    private var selectedPriority: String = "none"
    private var selectedBoardId: String = "main"
    private var selectedBoardName: String = "Main"
    private var selectedBoardType: String = "standard"

    private var speechRecognizer: SpeechRecognizer? = null
    private var isVoiceListening: Boolean = false
    private var pendingVoiceBatchTasks: List<WidgetParsedVoiceTask> = emptyList()
    private var startVoiceCallback: (() -> Unit)? = null
    private var applyVoiceTranscriptCallback: ((String) -> Unit)? = null
    private val voiceHandler = Handler(Looper.getMainLooper())
    private val finalizedVoiceSegments = ArrayList<String>()
    private var latestPartialVoice: String = ""
    private var silentRetryCount: Int = 0
    private var usedSystemDialogFallback: Boolean = false

    companion object {
        private const val REQ_RECORD_AUDIO = 9411
        private const val REQ_VOICE_FALLBACK = 9412
    }

    override fun onDestroy() {
        isVoiceListening = false
        voiceHandler.removeCallbacksAndMessages(null)
        try { speechRecognizer?.cancel() } catch (_: Exception) {}
        try { speechRecognizer?.destroy() } catch (_: Exception) {}
        speechRecognizer = null
        super.onDestroy()
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_VOICE_FALLBACK && resultCode == RESULT_OK) {
            val spoken = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim() ?: ""
            if (spoken.isNotEmpty()) {
                applyVoiceTranscriptCallback?.invoke(spoken)
            }
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_RECORD_AUDIO && grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            startVoiceCallback?.invoke()
        }
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }

    private fun roundedBg(fillColor: Int, radiusDp: Int, strokeColor: Int = 0, strokeWidthDp: Int = 0): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = dp(radiusDp).toFloat()
            setColor(fillColor)
            if (strokeWidthDp > 0) {
                setStroke(dp(strokeWidthDp), strokeColor)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestWindowFeature(Window.FEATURE_NO_TITLE)

        val snapshot = TaskWidgetDataStore.loadSnapshot(this)
        val palette = TaskWidgetDataStore.resolvePalette(this, snapshot)
        val lang = snapshot.language

        val incomingDate = intent?.getStringExtra(TaskWidgetActionReceiver.EXTRA_DATE_KEY)
        if (!incomingDate.isNullOrBlank() && incomingDate.matches(Regex("""^\d{4}-\d{2}-\d{2}$"""))) {
            selectedDateKey = incomingDate
        }

        val mainLabel = TaskTranslations.t(this, "board_main", lang)
        selectedBoardName = mainLabel

        // Discover available boards from current snapshot (preserving user's exact board order, including empty lists!)
        val boardOptions = LinkedHashMap<String, Triple<String, String, String>>()
        for (b in snapshot.boards) {
            if (b.id.isNotBlank() && !boardOptions.containsKey(b.id)) {
                boardOptions[b.id] = Triple(
                    b.id,
                    b.name.ifBlank { TaskTranslations.t(this, "tasks_default", lang) },
                    b.type.ifBlank { "standard" }
                )
            }
        }
        if (!boardOptions.containsKey("main")) {
            boardOptions["main"] = Triple("main", mainLabel, "standard")
        }
        for (t in snapshot.tasks) {
            if (t.boardId.isNotBlank() && !boardOptions.containsKey(t.boardId)) {
                boardOptions[t.boardId] = Triple(
                    t.boardId,
                    t.boardName.ifBlank { TaskTranslations.t(this, "tasks_default", lang) },
                    t.boardType.ifBlank { "standard" }
                )
            }
        }
        // Only add synthetic fallbacks when the user has not synced any real boards yet
        if (snapshot.boards.isEmpty()) {
            if (!boardOptions.values.any { it.third == "grocery" }) {
                boardOptions["grocery_default"] = Triple("main", TaskTranslations.t(this, "board_groceries", lang), "grocery")
            }
            if (!boardOptions.values.any { it.third == "habits" }) {
                boardOptions["habits_default"] = Triple("main", TaskTranslations.t(this, "board_habits", lang), "habits")
            }
        }

        // Pre-select board if launched from a Board Widget pinned to a specific list/board
        val incomingBoardId = intent?.getStringExtra(TaskWidgetActionReceiver.EXTRA_BOARD_ID)
        val incomingBoardName = intent?.getStringExtra(TaskWidgetActionReceiver.EXTRA_BOARD_NAME)
        val incomingBoardType = intent?.getStringExtra(TaskWidgetActionReceiver.EXTRA_BOARD_TYPE)
        if (!incomingBoardId.isNullOrBlank()) {
            val matched = boardOptions[incomingBoardId]
            if (matched != null) {
                selectedBoardId = matched.first
                selectedBoardName = matched.second
                selectedBoardType = matched.third
            } else {
                selectedBoardId = incomingBoardId
                selectedBoardName = incomingBoardName?.takeIf { it.isNotBlank() } ?: mainLabel
                selectedBoardType = incomingBoardType?.takeIf { it.isNotBlank() } ?: "standard"
                boardOptions[selectedBoardId] = Triple(selectedBoardId, selectedBoardName, selectedBoardType)
            }
        }

        val rootCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            filterTouchesWhenObscured = true
            setPadding(dp(18), dp(16), dp(18), dp(16))
            background = roundedBg(
                fillColor = palette.surfaceBg,
                radiusDp = 22,
                strokeColor = TaskWidgetDataStore.blendAlpha(palette.accentColor, 0.45f),
                strokeWidthDp = 1
            )
        }

        // 1. Header Row
        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val headerTitle = TextView(this).apply {
            text = TaskTranslations.t(this@WidgetQuickAddActivity, "quick_add_header", lang)
            setTextColor(palette.textPrimary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val closeBtn = TextView(this).apply {
            text = "✕"
            contentDescription = TaskTranslations.t(this@WidgetQuickAddActivity, "cancel", lang)
            setTextColor(palette.textSecondary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            gravity = Gravity.CENTER
            setPadding(dp(8), dp(4), dp(8), dp(4))
            setOnClickListener { finish() }
        }
        headerRow.addView(headerTitle)
        headerRow.addView(closeBtn)
        rootCard.addView(headerRow)

        // 2. Task Title Input + Inline Voice Dictation Mic Button
        val inputRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = dp(12)
            layoutParams = lp
        }

        val inputBox = EditText(this).apply {
            hint = TaskTranslations.t(this@WidgetQuickAddActivity, "quick_add_hint", lang)
            contentDescription = TaskTranslations.t(this@WidgetQuickAddActivity, "quick_add_hint", lang)
            setHintTextColor(palette.textMuted)
            setTextColor(palette.textPrimary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
            imeOptions = EditorInfo.IME_ACTION_DONE
            setSingleLine(true)
            setPadding(dp(14), dp(12), dp(14), dp(12))
            background = roundedBg(
                fillColor = palette.cardBg,
                radiusDp = 14,
                strokeColor = palette.pillBg,
                strokeWidthDp = 1
            )
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }

        val voiceMicBtn = TextView(this).apply {
            text = "🎤"
            contentDescription = "Voice input"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            gravity = Gravity.CENTER
            background = roundedBg(palette.pillBg, 999)
            val lp = LinearLayout.LayoutParams(dp(44), dp(44))
            lp.leftMargin = dp(8)
            layoutParams = lp
        }

        inputRow.addView(inputBox)
        inputRow.addView(voiceMicBtn)
        rootCard.addView(inputRow)

        val voiceStatusTv = TextView(this).apply {
            text = ""
            setTextColor(palette.accentColor)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            visibility = View.GONE
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = dp(6)
            lp.leftMargin = dp(4)
            layoutParams = lp
        }
        rootCard.addView(voiceStatusTv)

        // 3. Date & Time Selector Row
        val dateTimeRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = dp(10)
            layoutParams = lp
        }

        val dateChip = TextView(this).apply {
            text = "📅 ${TaskWidgetDataStore.formatShortHeaderDate(selectedDateKey, lang)}"
            setTextColor(palette.textPrimary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            setPadding(dp(12), dp(7), dp(12), dp(7))
            background = roundedBg(palette.pillBg, 999)
            setOnClickListener {
                val cal = Calendar.getInstance()
                try {
                    val parsed = SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(selectedDateKey)
                    if (parsed != null) cal.time = parsed
                } catch (_: Exception) {}
                DatePickerDialog(
                    this@WidgetQuickAddActivity,
                    { _, y, m, d ->
                        selectedDateKey = String.format(Locale.US, "%04d-%02d-%02d", y, m + 1, d)
                        text = "📅 ${TaskWidgetDataStore.formatShortHeaderDate(selectedDateKey, lang)}"
                    },
                    cal.get(Calendar.YEAR),
                    cal.get(Calendar.MONTH),
                    cal.get(Calendar.DAY_OF_MONTH)
                ).show()
            }
        }

        val timeChip = TextView(this).apply {
            text = "🕒 ${TaskTranslations.t(this@WidgetQuickAddActivity, "add_time_chip", lang)}"
            setTextColor(palette.textSecondary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            setPadding(dp(12), dp(7), dp(12), dp(7))
            background = roundedBg(palette.pillBg, 999)
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.leftMargin = dp(8)
            layoutParams = lp
            setOnClickListener {
                val cal = Calendar.getInstance()
                TimePickerDialog(
                    this@WidgetQuickAddActivity,
                    { _, hourOfDay, minute ->
                        selectedTime24 = String.format(Locale.US, "%02d:%02d", hourOfDay, minute)
                        val period = if (hourOfDay >= 12) "PM" else "AM"
                        val h12 = if (hourOfDay % 12 == 0) 12 else hourOfDay % 12
                        selectedTimeLabel = String.format(Locale.US, "%d:%02d %s", h12, minute, period)
                        text = "🕒 $selectedTimeLabel"
                        setTextColor(palette.accentColor)
                    },
                    cal.get(Calendar.HOUR_OF_DAY),
                    cal.get(Calendar.MINUTE),
                    false
                ).show()
            }
        }

        dateTimeRow.addView(dateChip)
        dateTimeRow.addView(timeChip)
        rootCard.addView(dateTimeRow)

        // 4. Priority Chips Row
        val priorityRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = dp(10)
            layoutParams = lp
        }

        val priorities = listOf(
            Triple("none", TaskTranslations.t(this, "priority_normal", lang), palette.accentColor),
            Triple("low", TaskTranslations.t(this, "priority_low", lang), palette.infoColor),
            Triple("medium", TaskTranslations.t(this, "priority_medium", lang), palette.warningColor),
            Triple("high", TaskTranslations.t(this, "priority_high", lang), palette.dangerColor)
        )
        val priorityViews = ArrayList<Pair<String, TextView>>()

        fun refreshPriorityChips() {
            for ((pKey, tv) in priorityViews) {
                val pColor = priorities.first { it.first == pKey }.third
                val isSel = (selectedPriority == pKey)
                tv.background = roundedBg(
                    fillColor = if (isSel) TaskWidgetDataStore.blendAlpha(pColor, 0.25f) else palette.cardBg,
                    radiusDp = 999,
                    strokeColor = if (isSel) pColor else palette.pillBg,
                    strokeWidthDp = 1
                )
                tv.setTextColor(if (isSel) pColor else palette.textSecondary)
            }
        }

        for ((idx, pInfo) in priorities.withIndex()) {
            val (pKey, pLabel, _) = pInfo
            val chip = TextView(this).apply {
                text = pLabel
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                setPadding(dp(10), dp(5), dp(10), dp(5))
                val lp = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                )
                if (idx > 0) lp.leftMargin = dp(6)
                layoutParams = lp
                setOnClickListener {
                    selectedPriority = pKey
                    refreshPriorityChips()
                }
            }
            priorityViews.add(pKey to chip)
            priorityRow.addView(chip)
        }
        refreshPriorityChips()
        rootCard.addView(priorityRow)

        // 5. Board / List Selector Chips
        val boardScroll = HorizontalScrollView(this).apply {
            isHorizontalScrollBarEnabled = false
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = dp(10)
            layoutParams = lp
        }
        val boardRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
        }
        val boardChipViews = ArrayList<Pair<String, TextView>>()

        var addAnotherBtnRef: TextView? = null
        var saveBtnRef: TextView? = null

        fun refreshBoardModeUi() {
            val isQuickList = TaskWidgetDataStore.isQuickListType(selectedBoardType)
            val isListLike = TaskWidgetDataStore.isInteractiveListType(selectedBoardType)
            dateTimeRow.visibility = if (isQuickList) View.GONE else View.VISIBLE
            priorityRow.visibility = if (isQuickList) View.GONE else View.VISIBLE
            headerTitle.text = if (isListLike) {
                selectedBoardName
            } else {
                TaskTranslations.t(this@WidgetQuickAddActivity, "quick_add_header", lang)
            }
            inputBox.hint = if (isQuickList) {
                TaskTranslations.t(this@WidgetQuickAddActivity, "quick_list_hint", lang)
            } else {
                TaskTranslations.t(this@WidgetQuickAddActivity, "quick_add_hint", lang)
            }
            addAnotherBtnRef?.visibility = if (isListLike) View.VISIBLE else View.GONE
            saveBtnRef?.text = if (isQuickList) {
                TaskTranslations.t(this@WidgetQuickAddActivity, "add_item_btn", lang)
            } else {
                TaskTranslations.t(this@WidgetQuickAddActivity, "add_task_btn", lang)
            }
        }

        fun refreshBoardChips() {
            for ((bKey, tv) in boardChipViews) {
                val info = boardOptions[bKey] ?: continue
                val isSel = (selectedBoardId == info.first && selectedBoardName == info.second && selectedBoardType == info.third)
                tv.background = roundedBg(
                    fillColor = if (isSel) TaskWidgetDataStore.blendAlpha(palette.accentColor, 0.24f) else palette.cardBg,
                    radiusDp = 999,
                    strokeColor = if (isSel) palette.accentColor else palette.pillBg,
                    strokeWidthDp = 1
                )
                tv.setTextColor(if (isSel) palette.textPrimary else palette.textSecondary)
            }
            refreshBoardModeUi()
        }

        for ((idx, entry) in boardOptions.entries.withIndex()) {
            val bKey = entry.key
            val (bId, bName, bType) = entry.value
            val chip = TextView(this).apply {
                text = bName
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                setPadding(dp(11), dp(5), dp(11), dp(5))
                val lp = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                )
                if (idx > 0) lp.leftMargin = dp(6)
                layoutParams = lp
                setOnClickListener {
                    selectedBoardId = bId
                    selectedBoardName = bName
                    selectedBoardType = bType
                    refreshBoardChips()
                }
            }
            boardChipViews.add(bKey to chip)
            boardRow.addView(chip)
        }
        refreshBoardChips()
        boardScroll.addView(boardRow)
        rootCard.addView(boardScroll)

        // 6. Action Buttons Row (Cancel / Add Task)
        val actionsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END or Gravity.CENTER_VERTICAL
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.topMargin = dp(14)
            layoutParams = lp
        }

        val cancelBtn = TextView(this).apply {
            text = TaskTranslations.t(this@WidgetQuickAddActivity, "cancel", lang)
            setTextColor(palette.textSecondary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            setPadding(dp(14), dp(9), dp(14), dp(9))
            setOnClickListener { finish() }
        }

        fun commitQuickAdd(keepOpenForNext: Boolean = false) {
            // If voice dictation produced a multi-item list (e.g. Grocery list), save all items at once!
            if (pendingVoiceBatchTasks.size > 1) {
                for (vt in pendingVoiceBatchTasks) {
                    TaskWidgetDataStore.addTaskFromWidget(
                        context = this@WidgetQuickAddActivity,
                        rawTitle = vt.title,
                        dateKey = vt.dateKey,
                        time24 = vt.time24,
                        timeLabel = vt.timeLabel,
                        priority = vt.priority,
                        boardId = vt.boardId,
                        boardName = vt.boardName,
                        boardType = vt.boardType
                    )
                }
                pendingVoiceBatchTasks = emptyList()
                finish()
                return
            }

            val rawTitle = inputBox.text?.toString()?.trim() ?: ""
            if (rawTitle.isEmpty()) {
                inputBox.error = TaskTranslations.t(this@WidgetQuickAddActivity, "enter_task_name_error", lang)
                return
            }
            // If user typed a natural phrase directly without picking date/time manually, apply smart time/date extraction too
            val finalTitle: String
            val finalDate: String
            val finalTime24: String
            val finalTimeLabel: String
            val finalPrio: String
            val finalBoardId: String
            val finalBoardName: String
            val finalBoardType: String

            if (selectedTime24.isEmpty() && !TaskWidgetDataStore.isQuickListType(selectedBoardType)) {
                val quickParsed = WidgetVoiceCommandParser.parseWithRules(
                    rawTitle,
                    snapshot,
                    selectedBoardId,
                    selectedBoardName,
                    selectedBoardType,
                    selectedDateKey
                )
                if (quickParsed.tasks.size > 1) {
                    for (vt in quickParsed.tasks) {
                        TaskWidgetDataStore.addTaskFromWidget(
                            context = this@WidgetQuickAddActivity,
                            rawTitle = vt.title,
                            dateKey = vt.dateKey,
                            time24 = vt.time24,
                            timeLabel = vt.timeLabel,
                            priority = vt.priority,
                            boardId = vt.boardId,
                            boardName = vt.boardName,
                            boardType = vt.boardType
                        )
                    }
                    finish()
                    return
                }
                val first = quickParsed.tasks.firstOrNull()
                finalTitle = first?.title ?: rawTitle
                finalDate = first?.dateKey?.ifBlank { selectedDateKey } ?: selectedDateKey
                finalTime24 = first?.time24 ?: selectedTime24
                finalTimeLabel = first?.timeLabel ?: selectedTimeLabel
                finalPrio = if (selectedPriority != "none") selectedPriority else (first?.priority ?: "none")
                finalBoardId = first?.boardId ?: selectedBoardId
                finalBoardName = first?.boardName ?: selectedBoardName
                finalBoardType = first?.boardType ?: selectedBoardType
            } else {
                finalTitle = rawTitle
                finalDate = selectedDateKey
                finalTime24 = selectedTime24
                finalTimeLabel = selectedTimeLabel
                finalPrio = selectedPriority
                finalBoardId = selectedBoardId
                finalBoardName = selectedBoardName
                finalBoardType = selectedBoardType
            }

            TaskWidgetDataStore.addTaskFromWidget(
                context = this@WidgetQuickAddActivity,
                rawTitle = finalTitle,
                dateKey = finalDate,
                time24 = finalTime24,
                timeLabel = finalTimeLabel,
                priority = finalPrio,
                boardId = finalBoardId,
                boardName = finalBoardName,
                boardType = finalBoardType
            )
            if (keepOpenForNext) {
                inputBox.setText("")
                inputBox.error = null
                pendingVoiceBatchTasks = emptyList()
                voiceStatusTv.visibility = View.GONE
                inputBox.requestFocus()
            } else {
                finish()
            }
        }

        fun resolveBcp47(code: String?): String {
            return when (TaskTranslations.normalizeLangCode(code)) {
                "ru" -> "ru-RU"
                "es" -> "es-ES"
                "de" -> "de-DE"
                "fr" -> "fr-FR"
                "it" -> "it-IT"
                "zh" -> "zh-CN"
                "ja" -> "ja-JP"
                "ko" -> "ko-KR"
                "hi" -> "hi-IN"
                else -> "en-US"
            }
        }

        fun buildCombinedVoiceTranscript(): String {
            val base = finalizedVoiceSegments.filter { it.isNotBlank() }.joinToString(" ").trim()
            val partial = latestPartialVoice.trim()
            return when {
                base.isEmpty() -> partial
                partial.isEmpty() -> base
                else -> "$base $partial"
            }
        }

        fun destroyVoiceRecognizerOnly() {
            voiceHandler.removeCallbacksAndMessages(null)
            try { speechRecognizer?.stopListening() } catch (_: Exception) {}
            try { speechRecognizer?.cancel() } catch (_: Exception) {}
            try { speechRecognizer?.destroy() } catch (_: Exception) {}
            speechRecognizer = null
        }

        fun resetVoiceButtonUi() {
            isVoiceListening = false
            voiceMicBtn.text = "🎤"
            voiceMicBtn.background = roundedBg(palette.pillBg, 999)
        }

        fun applyParsedVoiceResult(spoken: String) {
            voiceStatusTv.text = "✦ Parsing..."
            voiceStatusTv.visibility = View.VISIBLE
            Thread {
                val parsed = WidgetVoiceCommandParser.parse(
                    context = this@WidgetQuickAddActivity,
                    rawText = spoken,
                    snapshot = snapshot,
                    defaultBoardId = selectedBoardId,
                    defaultBoardName = selectedBoardName,
                    defaultBoardType = selectedBoardType,
                    defaultDateKey = selectedDateKey
                )
                runOnUiThread {
                    if (isFinishing || isDestroyed) return@runOnUiThread
                    if (parsed.tasks.size > 1) {
                        pendingVoiceBatchTasks = parsed.tasks
                        selectedBoardId = parsed.targetBoardId
                        selectedBoardName = parsed.targetBoardName
                        selectedBoardType = parsed.targetBoardType
                        refreshBoardChips()
                        inputBox.setText(parsed.tasks.joinToString(", ") { it.title })
                        val engineTag = if (parsed.usedAi) "Gemini Nano" else "Smart"
                        voiceStatusTv.text = "✦ $engineTag • ${parsed.tasks.size} items → ${parsed.targetBoardName}"
                        voiceStatusTv.visibility = View.VISIBLE
                    } else if (parsed.tasks.size == 1) {
                        pendingVoiceBatchTasks = emptyList()
                        val item = parsed.tasks[0]
                        inputBox.setText(item.title)
                        inputBox.setSelection(item.title.length)
                        if (item.dateKey.isNotBlank()) {
                            selectedDateKey = item.dateKey
                            dateChip.text = "📅 ${TaskWidgetDataStore.formatShortHeaderDate(selectedDateKey, lang)}"
                        }
                        if (item.time24.isNotBlank()) {
                            selectedTime24 = item.time24
                            selectedTimeLabel = item.timeLabel
                            timeChip.text = "🕒 $selectedTimeLabel"
                            timeChip.setTextColor(palette.accentColor)
                        }
                        if (item.priority != "none") {
                            selectedPriority = item.priority
                            refreshPriorityChips()
                        }
                        if (item.boardId.isNotBlank() && item.boardId != selectedBoardId) {
                            selectedBoardId = item.boardId
                            selectedBoardName = item.boardName
                            selectedBoardType = item.boardType
                            refreshBoardChips()
                        }
                        val engineTag = if (parsed.usedAi) "Gemini Nano" else "Smart"
                        val parts = ArrayList<String>()
                        parts.add("✦ $engineTag")
                        if (item.dateKey.isNotBlank()) parts.add(TaskWidgetDataStore.formatShortHeaderDate(item.dateKey, lang))
                        if (item.timeLabel.isNotBlank()) parts.add(item.timeLabel)
                        voiceStatusTv.text = parts.joinToString(" • ")
                        voiceStatusTv.visibility = View.VISIBLE
                    } else {
                        voiceStatusTv.visibility = View.GONE
                    }
                }
            }.start()
        }

        applyVoiceTranscriptCallback = { spoken ->
            inputBox.setText(spoken)
            inputBox.setSelection(spoken.length)
            applyParsedVoiceResult(spoken)
        }

        fun buildRecognizerIntent(): Intent {
            val primaryBcp = resolveBcp47(lang)
            val themePrefs = getSharedPreferences("taskflow_theme", MODE_PRIVATE)
            val secCode = themePrefs.getString("secondaryDictationLanguage", "") ?: ""
            val secondaryBcp = if (secCode.isNotBlank()) resolveBcp47(secCode) else ""

            return Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, primaryBcp)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, primaryBcp)
                // Extended silence windows so widget dictation does not cut off after 2-3 seconds
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 5000L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 3500L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 6000L)
                if (secondaryBcp.isNotBlank() && secondaryBcp != primaryBcp && Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    val allowed = arrayListOf(primaryBcp, secondaryBcp)
                    putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_SWITCH, RecognizerIntent.LANGUAGE_SWITCH_BALANCED)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES, allowed)
                    putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, true)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES, allowed)
                }
            }
        }

        fun launchSystemVoiceDialogFallback() {
            if (usedSystemDialogFallback) return
            usedSystemDialogFallback = true
            try {
                val dlgIntent = buildRecognizerIntent().apply {
                    putExtra(RecognizerIntent.EXTRA_PROMPT, TaskTranslations.t(this@WidgetQuickAddActivity, "quick_add_hint", lang))
                }
                @Suppress("DEPRECATION")
                startActivityForResult(dlgIntent, REQ_VOICE_FALLBACK)
            } catch (_: Exception) {
                voiceStatusTv.text = "Speech recognition unavailable"
                voiceStatusTv.visibility = View.VISIBLE
            }
        }

        fun finishVoiceAndParse() {
            val captured = buildCombinedVoiceTranscript()
            resetVoiceButtonUi()
            destroyVoiceRecognizerOnly()
            if (captured.isNotBlank()) {
                inputBox.setText(captured)
                inputBox.setSelection(captured.length)
                applyParsedVoiceResult(captured)
            }
        }

        fun startRecognizerSegment() {
            if (!isVoiceListening || isFinishing || isDestroyed) return
            destroyVoiceRecognizerOnly()
            try {
                val useOnDevice = VoiceNoteManager.isOnDeviceSpeechAvailable(this@WidgetQuickAddActivity)
                val recognizer = if (useOnDevice && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    SpeechRecognizer.createOnDeviceSpeechRecognizer(this@WidgetQuickAddActivity)
                } else {
                    SpeechRecognizer.createSpeechRecognizer(this@WidgetQuickAddActivity)
                }
                speechRecognizer = recognizer
                val recIntent = buildRecognizerIntent().apply {
                    if (useOnDevice) {
                        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                    }
                }

                recognizer.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {
                        if (!isVoiceListening) return
                        voiceStatusTv.text = "🎤 Listening... tap ■ when done"
                        voiceStatusTv.visibility = View.VISIBLE
                    }
                    override fun onBeginningOfSpeech() {
                        silentRetryCount = 0
                    }
                    override fun onRmsChanged(rmsdB: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEndOfSpeech() {
                        // Do NOT call stopListening() here — wait cleanly for onResults()!
                        if (isVoiceListening) {
                            voiceStatusTv.text = "🎤 Processing..."
                        }
                    }
                    override fun onError(error: Int) {
                        if (!isVoiceListening) return
                        val captured = buildCombinedVoiceTranscript()
                        when (error) {
                            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> {
                                resetVoiceButtonUi()
                                destroyVoiceRecognizerOnly()
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                                    requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_RECORD_AUDIO)
                                }
                            }
                            SpeechRecognizer.ERROR_NO_MATCH,
                            SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> {
                                if (captured.isNotBlank()) {
                                    // User spoke and then paused cleanly -> finish and parse immediately
                                    finishVoiceAndParse()
                                } else if (silentRetryCount < 3) {
                                    // Keep listening across short initial pauses instead of cutting off at 2-3s
                                    silentRetryCount += 1
                                    voiceStatusTv.text = "🎤 Listening... speak now"
                                    voiceStatusTv.visibility = View.VISIBLE
                                    voiceHandler.postDelayed({ startRecognizerSegment() }, 200L)
                                } else {
                                    resetVoiceButtonUi()
                                    destroyVoiceRecognizerOnly()
                                    voiceStatusTv.text = "No speech detected — tap 🎤 to retry"
                                    voiceStatusTv.visibility = View.VISIBLE
                                }
                            }
                            else -> {
                                resetVoiceButtonUi()
                                destroyVoiceRecognizerOnly()
                                if (captured.isNotBlank()) {
                                    inputBox.setText(captured)
                                    inputBox.setSelection(captured.length)
                                    applyParsedVoiceResult(captured)
                                } else {
                                    // Automatic fallback to Android system speech dialog when background SpeechRecognizer fails
                                    launchSystemVoiceDialogFallback()
                                }
                            }
                        }
                    }
                    override fun onPartialResults(partialResults: Bundle?) {
                        if (!isVoiceListening) return
                        val txt = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim() ?: ""
                        if (txt.isNotEmpty()) {
                            silentRetryCount = 0
                            latestPartialVoice = txt
                            val combined = buildCombinedVoiceTranscript()
                            inputBox.setText(combined)
                            inputBox.setSelection(combined.length)
                        }
                    }
                    override fun onResults(results: Bundle?) {
                        if (!isVoiceListening) return
                        val spoken = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim() ?: ""
                        if (spoken.isNotEmpty()) {
                            finalizedVoiceSegments.add(spoken)
                            latestPartialVoice = ""
                        }
                        val combined = buildCombinedVoiceTranscript()
                        if (combined.isNotEmpty()) {
                            inputBox.setText(combined)
                            inputBox.setSelection(combined.length)
                        }
                        // Continue listening for multi-item lists / pauses until user taps Stop (■) or pauses silently
                        voiceHandler.postDelayed({
                            if (isVoiceListening) {
                                startRecognizerSegment()
                            }
                        }, 160L)
                    }
                    override fun onEvent(eventType: Int, params: Bundle?) {}
                })

                recognizer.startListening(recIntent)
            } catch (_: Exception) {
                resetVoiceButtonUi()
                destroyVoiceRecognizerOnly()
                launchSystemVoiceDialogFallback()
            }
        }

        fun startVoiceDictation() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
                checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
            ) {
                requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_RECORD_AUDIO)
                return
            }
            usedSystemDialogFallback = false
            finalizedVoiceSegments.clear()
            latestPartialVoice = ""
            silentRetryCount = 0

            if (!SpeechRecognizer.isRecognitionAvailable(this@WidgetQuickAddActivity)) {
                launchSystemVoiceDialogFallback()
                return
            }

            isVoiceListening = true
            voiceMicBtn.text = "■"
            voiceMicBtn.background = roundedBg(palette.dangerColor, 999)
            voiceStatusTv.text = "🎤 Listening... tap ■ when done"
            voiceStatusTv.visibility = View.VISIBLE
            startRecognizerSegment()
        }

        startVoiceCallback = { startVoiceDictation() }

        voiceMicBtn.setOnClickListener {
            if (isVoiceListening) {
                finishVoiceAndParse()
            } else {
                startVoiceDictation()
            }
        }

        val startVoiceImmediately = intent?.getBooleanExtra(TaskWidgetActionReceiver.EXTRA_START_VOICE, false) == true
        if (startVoiceImmediately) {
            rootCard.postDelayed({ startVoiceDictation() }, 220L)
        }

        val addAnotherBtn = TextView(this).apply {
            text = TaskTranslations.t(this@WidgetQuickAddActivity, "add_another_btn", lang)
            contentDescription = TaskTranslations.t(this@WidgetQuickAddActivity, "add_another_btn", lang)
            setTextColor(palette.accentColor)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            setPadding(dp(14), dp(9), dp(14), dp(9))
            background = roundedBg(
                fillColor = TaskWidgetDataStore.blendAlpha(palette.accentColor, 0.16f),
                radiusDp = 999,
                strokeColor = palette.accentColor,
                strokeWidthDp = 1
            )
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.leftMargin = dp(6)
            layoutParams = lp
            setOnClickListener { commitQuickAdd(keepOpenForNext = true) }
        }
        addAnotherBtnRef = addAnotherBtn

        val saveBtn = TextView(this).apply {
            text = TaskTranslations.t(this@WidgetQuickAddActivity, "add_task_btn", lang)
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            setPadding(dp(18), dp(9), dp(18), dp(9))
            background = roundedBg(palette.accentColor, 999)
            val lp = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
            lp.leftMargin = dp(8)
            layoutParams = lp
            setOnClickListener { commitQuickAdd(keepOpenForNext = false) }
        }
        saveBtnRef = saveBtn
        refreshBoardModeUi()

        inputBox.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_DONE) {
                commitQuickAdd(keepOpenForNext = false)
                true
            } else {
                false
            }
        }

        actionsRow.addView(cancelBtn)
        actionsRow.addView(addAnotherBtn)
        actionsRow.addView(saveBtn)
        rootCard.addView(actionsRow)

        setContentView(rootCard)

        val screenWidth = resources.displayMetrics.widthPixels
        window?.setLayout((screenWidth * 0.92f).toInt(), WindowManager.LayoutParams.WRAP_CONTENT)
        window?.setBackgroundDrawableResource(android.R.color.transparent)
        if (startVoiceImmediately) {
            window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN)
        } else {
            window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE)
            inputBox.requestFocus()
        }
    }
}
