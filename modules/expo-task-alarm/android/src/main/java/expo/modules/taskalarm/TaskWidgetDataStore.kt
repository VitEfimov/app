package expo.modules.taskalarm

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

data class WidgetTaskItem(
    val id: String,
    val title: String,
    val dateKey: String,          // YYYY-MM-DD
    val timeLabel: String,        // e.g. "11:30 AM" or ""
    val sortTimeMinutes: Int,     // 0..1439, or 9999 if no time
    val completed: Boolean,
    val priority: String,         // "high", "medium", "low", "none"
    val boardId: String,
    val boardName: String,
    val boardType: String,        // "standard", "grocery", "shopping", "expenses", "packing", "habits", "media", "simple_list", "birthdays"
    val isAlarm: Boolean,
    val isRecurring: Boolean,
    val subtaskSummary: String,   // e.g. "2/4" or ""
    val badgeText: String,        // e.g. "$9.00", "🔥 5d", "2/4", "HIGH", "11:30 AM"
    val metaText: String,         // e.g. "11:30 AM • Work" or "×2 • $4.50 ea • Grocery"
    val priceTotal: Double,
    val streakDays: Int,
    val accentHex: String
)

data class WidgetThemePalette(
    val themeMode: String,
    val surfaceBg: Int,
    val cardBg: Int,
    val headerBg: Int,
    val textPrimary: Int,
    val textSecondary: Int,
    val textMuted: Int,
    val accentColor: Int,
    val pillBg: Int,
    val dangerColor: Int,
    val warningColor: Int,
    val successColor: Int,
    val infoColor: Int
)

data class WidgetBoardInfo(
    val id: String,
    val name: String,
    val type: String,
    val accentHex: String
)

data class WidgetSnapshot(
    val todayKey: String,
    val themeMode: String,
    val accentHex: String,
    val weekStartDay: Int,        // 0 = Sunday, 1 = Monday
    val currencySymbol: String,
    val activeBoardName: String,
    val bestHabitStreak: Int,
    val dueTodayCount: Int,
    val completedTodayCount: Int,
    val overdueCount: Int,
    val tasks: List<WidgetTaskItem>,
    val language: String = "en",
    val boards: List<WidgetBoardInfo> = emptyList()
)

sealed class WidgetListRow {
    data class SectionHeader(
        val title: String,
        val rightSummary: String,
        val dotColor: Int,
        val textColor: Int
    ) : WidgetListRow()

    data class TaskCard(
        val task: WidgetTaskItem
    ) : WidgetListRow()
}

data class MonthGridRenderResult(
    val bitmap: Bitmap,
    val cellDateKeys: List<String>,
    val monthTitle: String,
    val monthTaskCount: Int
)

object TaskWidgetDataStore {
    const val PREFS_NAME = "taskflow_widgets"
    const val KEY_SNAPSHOT_JSON = "widget_snapshot_json"
    const val KEY_FILTER_MODE = "widget_schedule_filter"
    const val KEY_MONTH_OFFSET = "widget_month_offset"
    const val KEY_SELECTED_DATE = "widget_selected_date"
    const val KEY_PENDING_ACTIONS = "pending_widget_actions"
    const val KEY_PENDING_LAUNCH = "pending_widget_launch_action"
    const val BOARD_FILTER_PREFIX = "BOARD:"

    val FILTER_MODES = listOf("ALL", "TODAY", "LISTS", "HABITS")

    fun isQuickListType(boardType: String?): Boolean {
        val clean = boardType?.trim()?.lowercase(Locale.US) ?: ""
        return clean == "simple_list" || clean == "quick_list"
    }

    fun isInteractiveListType(boardType: String?): Boolean {
        val clean = boardType?.trim()?.lowercase(Locale.US) ?: ""
        return isQuickListType(clean) || clean == "grocery" || clean == "shopping" || clean == "packing" || clean == "media"
    }

    fun isPriceBoardType(boardType: String?): Boolean {
        val clean = boardType?.trim()?.lowercase(Locale.US) ?: ""
        return clean == "grocery" || clean == "shopping" || clean == "expenses"
    }

    /**
     * Parses a localized numeric price from a task title, matching src/utils/currencyHelper.js:
     * - Prefix currency symbols ($15, €12.50, ₽120, £9, ¥1200, ₹250, ₩5000, etc.)
     * - Suffix currency symbols/codes (15$, 120₽, 120 руб, 15 USD, 1200円)
     * - Prefix ISO currency codes (USD 15, EUR 12.50, RUB 120)
     * - Hash-prefixed decimals (#15.99)
     * - On price boards (grocery, shopping, expenses): #15 or safe bare trailing number ("milk 15", "2x Apples 3.50")
     *   while ignoring multipliers ("Eggs x 2"), IDs ("Item #12"), attached numbers ("Vitamin B12"), and units ("500g", "2%").
     */
    fun extractWidgetTaskPrice(title: String, boardType: String?): Double {
        val trimmed = title.trim()
        if (trimmed.isEmpty()) return 0.0
        val isPriceBoard = isPriceBoardType(boardType)

        fun parseNum(raw: String): Double {
            val normalized = raw.replace(",", ".").trim()
            return normalized.toDoubleOrNull()?.takeIf { it > 0.0 } ?: 0.0
        }

        // 1. Prefix currency symbol
        Regex("""(?:^|[\s(])[$€£¥₽₹₩₴₺₪฿₫₱]\s*(\d+(?:[.,]\d{1,2})?)(?=$|[\s),;!?])""")
            .find(trimmed)?.let { m ->
                val v = parseNum(m.groupValues[1])
                if (v > 0.0) return v
            }

        // 2. Suffix currency symbol / word / ISO code
        Regex("""(?:^|[\s(])(\d+(?:[.,]\d{1,2})?)\s*(?:[$€£¥₽₹₩₴₺₪฿₫₱]|руб\.?|р\.|грн\.?|円|元|块|원|USD|EUR|GBP|RUB|JPY|CNY|KRW|INR|CAD|AUD|CHF|UAH|PLN|TRY|BRL|MXN)(?=$|[\s),;!?])""", RegexOption.IGNORE_CASE)
            .find(trimmed)?.let { m ->
                val v = parseNum(m.groupValues[1])
                if (v > 0.0) return v
            }

        // 3. Prefix ISO code
        Regex("""(?:^|[\s(])(?:USD|EUR|GBP|RUB|JPY|CNY|KRW|INR|CAD|AUD|CHF|UAH|PLN|TRY|BRL|MXN)\s+(\d+(?:[.,]\d{1,2})?)(?=$|[\s),;!?])""", RegexOption.IGNORE_CASE)
            .find(trimmed)?.let { m ->
                val v = parseNum(m.groupValues[1])
                if (v > 0.0) return v
            }

        // 4. Hash decimal (#15.99)
        Regex("""(?:^|[\s(])#\s*(\d+[.,]\d{1,2})(?=$|[\s),;!?])""")
            .find(trimmed)?.let { m ->
                val v = parseNum(m.groupValues[1])
                if (v > 0.0) return v
            }

        // 5. Price-board heuristics (#15 or safe bare trailing number like "milk 15")
        if (isPriceBoard) {
            Regex("""(?:^|[\s(])#\s*(\d+(?:[.,]\d{1,2})?)(?=$|[\s),;!?])""")
                .find(trimmed)?.let { m ->
                    val v = parseNum(m.groupValues[1])
                    if (v > 0.0) return v
                }

            val trailingMatch = Regex("""^(.*\S)\s+(\d+(?:[.,]\d{1,2})?)\s*$""").find(trimmed)
            if (trailingMatch != null) {
                val preceding = trailingMatch.groupValues[1].trim()
                val rawNum = trailingMatch.groupValues[2]
                val lastToken = preceding.split(Regex("""\s+""")).lastOrNull() ?: ""
                val lastChar = preceding.lastOrNull() ?: ' '
                val ignorePrefixWords = Regex("""^(?:x|х|×|\*|no\.?|nr\.?|№|#|ep\.?|ch\.?|vol\.?|part|pt\.?|ver\.?|v\.?|level|lvl|step|room|apt|suite|page|pg\.?|p\.?)$""", RegexOption.IGNORE_CASE)
                if (lastChar !in charArrayOf('×', '*', '#', '№', '/', '-', '+') && !ignorePrefixWords.matches(lastToken)) {
                    val v = parseNum(rawNum)
                    if (v > 0.0) return v
                }
            }
        }

        return 0.0
    }

    fun extractWidgetGroceryQuantity(title: String): Int {
        val m1 = Regex("""(?:^|\s)(\d+)\s*(?:x|х|×|pcs|pk|packs?|items?|шт\.?|уп\.?|個|个|개|kg|lbs?)(?=$|\s|[.,!?)])""", RegexOption.IGNORE_CASE).find(title)
        if (m1 != null) {
            val q = m1.groupValues[1].toIntOrNull()
            if (q != null && q in 1..9999) return q
        }
        val m2 = Regex("""(?:^|\s)(?:x|х|×|\*)\s*(\d+)(?=$|\s|[.,!?)])""", RegexOption.IGNORE_CASE).find(title)
        if (m2 != null) {
            val q = m2.groupValues[1].toIntOrNull()
            if (q != null && q in 1..9999) return q
        }
        return 1
    }

    @Volatile
    var widgetActionBridgeListener: ((Map<String, Any?>) -> Unit)? = null

    fun parseColorSafe(hex: String?, fallback: Int): Int {
        if (hex.isNullOrBlank()) return fallback
        return try {
            val clean = if (hex.startsWith("#")) hex else "#$hex"
            Color.parseColor(clean)
        } catch (_: Exception) {
            fallback
        }
    }

    fun blendAlpha(color: Int, alphaFraction: Float): Int {
        val a = (255 * alphaFraction.coerceIn(0f, 1f)).toInt()
        return Color.argb(a, Color.red(color), Color.green(color), Color.blue(color))
    }

    fun blendColors(baseColor: Int, overlayColor: Int, ratio: Float): Int {
        val t = ratio.coerceIn(0f, 1f)
        val inv = 1f - t
        val r = (Color.red(baseColor) * inv + Color.red(overlayColor) * t).toInt().coerceIn(0, 255)
        val g = (Color.green(baseColor) * inv + Color.green(overlayColor) * t).toInt().coerceIn(0, 255)
        val b = (Color.blue(baseColor) * inv + Color.blue(overlayColor) * t).toInt().coerceIn(0, 255)
        return Color.argb(255, r, g, b)
    }

    fun getTodayDateKey(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        return sdf.format(Date())
    }

    fun getTomorrowDateKey(): String {
        val cal = Calendar.getInstance()
        cal.add(Calendar.DAY_OF_YEAR, 1)
        val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        return sdf.format(cal.time)
    }

    fun formatShortHeaderDate(dateKey: String, langCode: String = "en"): String {
        return try {
            val parser = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            val parsed = parser.parse(dateKey) ?: Date()
            val locale = TaskTranslations.getLocale(langCode)
            val fmt = SimpleDateFormat("EEE, MMM d", locale)
            fmt.format(parsed).uppercase(locale)
        } catch (_: Exception) {
            dateKey
        }
    }

    fun getScheduleFilter(context: Context): String {
        return getScheduleFilter(context, AppWidgetManager.INVALID_APPWIDGET_ID)
    }

    fun getScheduleFilter(context: Context, appWidgetId: Int): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val perWidgetKey = if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            "${KEY_FILTER_MODE}_$appWidgetId"
        } else {
            null
        }
        val raw = (if (perWidgetKey != null) prefs.getString(perWidgetKey, null) else null)
            ?: prefs.getString(KEY_FILTER_MODE, "ALL")
            ?: "ALL"
        return when {
            FILTER_MODES.contains(raw) -> raw
            raw.startsWith(BOARD_FILTER_PREFIX) && raw.length > BOARD_FILTER_PREFIX.length -> raw
            else -> "ALL"
        }
    }

    fun setScheduleFilter(context: Context, appWidgetId: Int, filterValue: String) {
        val clean = filterValue.trim()
        val isValid = FILTER_MODES.contains(clean) ||
            (clean.startsWith(BOARD_FILTER_PREFIX) && clean.length > BOARD_FILTER_PREFIX.length)
        if (!isValid) return
        val editor = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
        if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            editor.putString("${KEY_FILTER_MODE}_$appWidgetId", clean)
        } else {
            editor.putString(KEY_FILTER_MODE, clean)
        }
        editor.apply()
    }

    fun resolveSelectedBoard(snapshot: WidgetSnapshot, filter: String): WidgetBoardInfo? {
        if (!filter.startsWith(BOARD_FILTER_PREFIX)) return null
        val targetId = filter.removePrefix(BOARD_FILTER_PREFIX)
        if (targetId.isBlank()) return null
        snapshot.boards.firstOrNull { it.id == targetId }?.let { return it }
        val matchingTask = snapshot.tasks.firstOrNull { it.boardId == targetId } ?: return null
        return WidgetBoardInfo(
            id = matchingTask.boardId,
            name = matchingTask.boardName,
            type = matchingTask.boardType,
            accentHex = matchingTask.accentHex
        )
    }

    fun cycleScheduleFilter(context: Context): String {
        val current = getScheduleFilter(context)
        val idx = FILTER_MODES.indexOf(current).let { if (it < 0) 0 else it }
        val next = FILTER_MODES[(idx + 1) % FILTER_MODES.size]
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_FILTER_MODE, next)
            .apply()
        return next
    }

    fun getMonthOffset(context: Context): Int {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getInt(KEY_MONTH_OFFSET, 0).coerceIn(-36, 36)
    }

    fun shiftMonthOffset(context: Context, delta: Int): Int {
        val next = if (delta == 0) 0 else (getMonthOffset(context) + delta).coerceIn(-36, 36)
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val editor = prefs.edit().putInt(KEY_MONTH_OFFSET, next)
        if (delta == 0) {
            editor.putString(KEY_SELECTED_DATE, getTodayDateKey())
        }
        editor.apply()
        return next
    }

    fun getSelectedDateKey(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getString(KEY_SELECTED_DATE, null)
        return if (!saved.isNullOrBlank() && saved.matches(Regex("""^\d{4}-\d{2}-\d{2}$"""))) {
            saved
        } else {
            getTodayDateKey()
        }
    }

    fun setSelectedDateKey(context: Context, dateKey: String) {
        if (!dateKey.matches(Regex("""^\d{4}-\d{2}-\d{2}$"""))) return
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SELECTED_DATE, dateKey)
            .apply()
    }

    fun resolvePalette(context: Context, snapshot: WidgetSnapshot): WidgetThemePalette {
        val themePrefs = context.getSharedPreferences("taskflow_theme", Context.MODE_PRIVATE)
        val effectiveMode = (snapshot.themeMode.takeIf { it.isNotBlank() }
            ?: themePrefs.getString("themeMode", "dark")
            ?: "dark").lowercase(Locale.US)

        val accent = parseColorSafe(snapshot.accentHex, Color.parseColor("#6C5CE7"))
        val danger = Color.parseColor("#EF4444")
        val warning = Color.parseColor("#F59E0B")
        val success = Color.parseColor("#10B981")
        val info = Color.parseColor("#3B82F6")

        return when (effectiveMode) {
            "light" -> WidgetThemePalette(
                themeMode = "light",
                surfaceBg = Color.parseColor("#FAF9F6"),
                cardBg = Color.parseColor("#FFFFFF"),
                headerBg = Color.parseColor("#F1EFEA"),
                textPrimary = Color.parseColor("#18181F"),
                textSecondary = Color.parseColor("#5A5A6E"),
                textMuted = Color.parseColor("#5C5C70"),
                accentColor = accent,
                pillBg = Color.parseColor("#E6E3DC"),
                dangerColor = danger,
                warningColor = warning,
                successColor = success,
                infoColor = info
            )
            "contrast" -> WidgetThemePalette(
                themeMode = "contrast",
                surfaceBg = Color.parseColor("#000000"),
                cardBg = Color.parseColor("#111116"),
                headerBg = Color.parseColor("#16161F"),
                textPrimary = Color.parseColor("#FFFFFF"),
                textSecondary = Color.parseColor("#D4D4E4"),
                textMuted = Color.parseColor("#9A9AB0"),
                accentColor = accent,
                pillBg = Color.parseColor("#252533"),
                dangerColor = danger,
                warningColor = warning,
                successColor = success,
                infoColor = info
            )
            else -> WidgetThemePalette(
                themeMode = "dark",
                surfaceBg = Color.parseColor("#141419"),
                cardBg = Color.parseColor("#1E1E26"),
                headerBg = Color.parseColor("#22222C"),
                textPrimary = Color.parseColor("#F5F5FA"),
                textSecondary = Color.parseColor("#A5A5B8"),
                textMuted = Color.parseColor("#9494AA"),
                accentColor = accent,
                pillBg = Color.parseColor("#2E2E3C"),
                dangerColor = danger,
                warningColor = warning,
                successColor = success,
                infoColor = info
            )
        }
    }

    fun loadSnapshot(context: Context): WidgetSnapshot {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SNAPSHOT_JSON, null)
        val todayKey = getTodayDateKey()
        val themePrefs = context.getSharedPreferences("taskflow_theme", Context.MODE_PRIVATE)
        val fallbackThemeMode = themePrefs.getString("themeMode", "dark") ?: "dark"
        val savedLang = TaskTranslations.getSavedLanguage(context)

        if (raw.isNullOrBlank()) {
            val bMain = TaskTranslations.t(context, "board_main", savedLang)
            val exMeta1 = TaskTranslations.t(context, "example_meta_1", savedLang)
            val exMeta2 = TaskTranslations.t(context, "example_meta_2", savedLang)
            val exampleTasks = listOf(
                WidgetTaskItem(
                    id = "widget_example_1",
                    title = TaskTranslations.t(context, "example_task_1", savedLang),
                    dateKey = todayKey,
                    timeLabel = "09:00 AM",
                    sortTimeMinutes = 540,
                    completed = false,
                    priority = "high",
                    boardId = "main",
                    boardName = bMain,
                    boardType = "standard",
                    isAlarm = false,
                    isRecurring = false,
                    subtaskSummary = "",
                    badgeText = "09:00 AM",
                    metaText = "09:00 AM • $exMeta1 • $bMain",
                    priceTotal = 0.0,
                    streakDays = 0,
                    accentHex = "#6C5CE7"
                ),
                WidgetTaskItem(
                    id = "widget_example_2",
                    title = TaskTranslations.t(context, "example_task_2", savedLang),
                    dateKey = todayKey,
                    timeLabel = "11:30 AM",
                    sortTimeMinutes = 690,
                    completed = false,
                    priority = "medium",
                    boardId = "main",
                    boardName = bMain,
                    boardType = "standard",
                    isAlarm = false,
                    isRecurring = false,
                    subtaskSummary = "",
                    badgeText = "11:30 AM",
                    metaText = "11:30 AM • $exMeta2 • $bMain",
                    priceTotal = 0.0,
                    streakDays = 0,
                    accentHex = "#6C5CE7"
                )
            )
            return WidgetSnapshot(
                todayKey = todayKey,
                themeMode = fallbackThemeMode,
                accentHex = "#6C5CE7",
                weekStartDay = TaskTranslations.getDefaultWeekStartDay(savedLang),
                currencySymbol = "$",
                activeBoardName = TaskTranslations.t(context, "all_tasks", savedLang),
                bestHabitStreak = 0,
                dueTodayCount = 2,
                completedTodayCount = 0,
                overdueCount = 0,
                tasks = exampleTasks,
                language = savedLang
            )
        }

        return try {
            val root = JSONObject(raw)
            val jsonLang = root.optString("language", "").takeIf { it.isNotBlank() }
            val lang = TaskTranslations.normalizeLangCode(savedLang.ifBlank { jsonLang ?: "en" })
            val defaultWeekStart = TaskTranslations.getDefaultWeekStartDay(lang)
            val themeMode = root.optString("themeMode", fallbackThemeMode)
            val accentHex = root.optString("accentHex", "#6C5CE7")
            val weekStartDay = if (jsonLang != null && TaskTranslations.normalizeLangCode(jsonLang) == lang && root.has("weekStartDay")) {
                root.optInt("weekStartDay", defaultWeekStart)
            } else {
                defaultWeekStart
            }
            val currencySymbol = root.optString("currencySymbol", "$")
            val activeBoardName = root.optString("activeBoardName", TaskTranslations.t(context, "all_tasks", lang))
            val bestHabitStreak = root.optInt("bestHabitStreak", 0)

            val arr = root.optJSONArray("tasks") ?: JSONArray()
            val items = ArrayList<WidgetTaskItem>(arr.length())
            var dueToday = 0
            var completedToday = 0
            var overdue = 0

            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "").takeIf { it.isNotEmpty() } ?: continue
                val title = obj.optString("title", TaskTranslations.t(context, "untitled_task", lang))
                val dateKey = obj.optString("dateKey", todayKey)
                val completed = obj.optBoolean("completed", false)
                val boardType = obj.optString("boardType", "standard")

                if (dateKey == todayKey) {
                    if (completed) completedToday++ else dueToday++
                } else if (!completed && dateKey.isNotEmpty() && dateKey < todayKey && boardType != "grocery" && boardType != "shopping" && boardType != "packing" && boardType != "media" && boardType != "simple_list") {
                    overdue++
                }

                items.add(
                    WidgetTaskItem(
                        id = id,
                        title = title,
                        dateKey = dateKey,
                        timeLabel = obj.optString("timeLabel", ""),
                        sortTimeMinutes = obj.optInt("sortTimeMinutes", 9999),
                        completed = completed,
                        priority = obj.optString("priority", "none"),
                        boardId = obj.optString("boardId", "main"),
                        boardName = obj.optString("boardName", TaskTranslations.t(context, "tasks_default", lang)),
                        boardType = boardType,
                        isAlarm = obj.optBoolean("isAlarm", false),
                        isRecurring = obj.optBoolean("isRecurring", false),
                        subtaskSummary = obj.optString("subtaskSummary", ""),
                        badgeText = obj.optString("badgeText", ""),
                        metaText = obj.optString("metaText", ""),
                        priceTotal = obj.optDouble("priceTotal", 0.0),
                        streakDays = obj.optInt("streakDays", 0),
                        accentHex = obj.optString("accentHex", accentHex)
                    )
                )
            }

            val boardsList = ArrayList<WidgetBoardInfo>()
            val seenBoardIds = HashSet<String>()
            val boardsArr = root.optJSONArray("boards")
            if (boardsArr != null) {
                for (i in 0 until boardsArr.length()) {
                    val bObj = boardsArr.optJSONObject(i) ?: continue
                    val bId = bObj.optString("id", "").trim()
                    if (bId.isEmpty() || !seenBoardIds.add(bId)) continue
                    val bName = bObj.optString("name", "").trim().ifBlank {
                        if (bId == "main") TaskTranslations.t(context, "board_main", lang)
                        else TaskTranslations.t(context, "tasks_default", lang)
                    }
                    boardsList.add(
                        WidgetBoardInfo(
                            id = bId,
                            name = bName,
                            type = bObj.optString("type", "standard").lowercase(Locale.US),
                            accentHex = bObj.optString("accentHex", accentHex)
                        )
                    )
                }
            }
            for (item in items) {
                if (item.boardId.isNotBlank() && seenBoardIds.add(item.boardId)) {
                    boardsList.add(
                        WidgetBoardInfo(
                            id = item.boardId,
                            name = item.boardName.ifBlank { TaskTranslations.t(context, "tasks_default", lang) },
                            type = item.boardType.lowercase(Locale.US),
                            accentHex = item.accentHex
                        )
                    )
                }
            }

            WidgetSnapshot(
                todayKey = todayKey,
                themeMode = themeMode,
                accentHex = accentHex,
                weekStartDay = weekStartDay,
                currencySymbol = currencySymbol,
                activeBoardName = activeBoardName,
                bestHabitStreak = bestHabitStreak,
                dueTodayCount = dueToday,
                completedTodayCount = completedToday,
                overdueCount = overdue,
                tasks = items,
                language = lang,
                boards = boardsList
            )
        } catch (_: Exception) {
            WidgetSnapshot(
                todayKey = todayKey,
                themeMode = fallbackThemeMode,
                accentHex = "#6C5CE7",
                weekStartDay = TaskTranslations.getDefaultWeekStartDay(savedLang),
                currencySymbol = "$",
                activeBoardName = TaskTranslations.t(context, "all_tasks", savedLang),
                bestHabitStreak = 0,
                dueTodayCount = 0,
                completedTodayCount = 0,
                overdueCount = 0,
                tasks = emptyList(),
                language = savedLang
            )
        }
    }

    fun hasTaskPriority(task: WidgetTaskItem): Boolean {
        return when (task.priority.lowercase(Locale.US)) {
            "high", "urgent", "medium", "low" -> true
            else -> false
        }
    }

    fun resolveTaskPriorityColor(task: WidgetTaskItem, palette: WidgetThemePalette): Int {
        if (task.completed) return palette.successColor
        return when (task.priority.lowercase(Locale.US)) {
            "high", "urgent" -> palette.dangerColor
            "medium" -> palette.warningColor
            "low" -> palette.successColor
            else -> blendAlpha(palette.textMuted, 0.55f)
        }
    }

    fun resolveTaskBoardColor(task: WidgetTaskItem, palette: WidgetThemePalette): Int {
        if (task.completed) return palette.successColor
        return parseColorSafe(task.accentHex, palette.accentColor)
    }

    fun resolvePriorityTintedCardBg(task: WidgetTaskItem, palette: WidgetThemePalette): Int {
        if (task.completed || !hasTaskPriority(task)) return palette.cardBg
        val priorityColor = resolveTaskPriorityColor(task, palette)
        val ratio = if (palette.themeMode == "light") 0.10f else 0.14f
        return blendColors(palette.cardBg, priorityColor, ratio)
    }

    fun resolveBoardBadgeBgColor(boardColor: Int, palette: WidgetThemePalette): Int {
        val ratio = if (palette.themeMode == "light") 0.16f else 0.28f
        return blendColors(palette.cardBg, boardColor, ratio)
    }

    fun resolveBoardBadgeTextColor(boardColor: Int, palette: WidgetThemePalette): Int {
        return if (palette.themeMode == "light") {
            blendColors(boardColor, Color.BLACK, 0.18f)
        } else {
            blendColors(boardColor, Color.WHITE, 0.34f)
        }
    }

    fun resolveTaskAccentColor(task: WidgetTaskItem, palette: WidgetThemePalette, todayKey: String): Int {
        if (task.completed) return palette.successColor
        return when (task.priority.lowercase(Locale.US)) {
            "high", "urgent" -> palette.dangerColor
            "medium" -> palette.warningColor
            "low" -> palette.successColor
            else -> palette.textSecondary
        }
    }

    fun buildScheduleRows(
        context: Context,
        snapshot: WidgetSnapshot,
        palette: WidgetThemePalette,
        appWidgetId: Int = AppWidgetManager.INVALID_APPWIDGET_ID
    ): List<WidgetListRow> {
        val filter = getScheduleFilter(context, appWidgetId)
        val lang = snapshot.language
        val locale = TaskTranslations.getLocale(lang)
        val todayKey = snapshot.todayKey
        val tomorrowKey = getTomorrowDateKey()
        val rows = ArrayList<WidgetListRow>()

        val comparator = Comparator<WidgetTaskItem> { a, b ->
            if (a.completed != b.completed) {
                if (a.completed) 1 else -1
            } else if (a.dateKey != b.dateKey) {
                a.dateKey.compareTo(b.dateKey)
            } else if (a.sortTimeMinutes != b.sortTimeMinutes) {
                a.sortTimeMinutes.compareTo(b.sortTimeMinutes)
            } else {
                val pRank = mapOf("high" to 0, "urgent" to 0, "medium" to 1, "low" to 2, "none" to 3)
                val pa = pRank[a.priority.lowercase(Locale.US)] ?: 3
                val pb = pRank[b.priority.lowercase(Locale.US)] ?: 3
                pa.compareTo(pb)
            }
        }

        val selectedBoard = resolveSelectedBoard(snapshot, filter)
        if (selectedBoard != null) {
            val targetBoardId = selectedBoard.id
            val bType = selectedBoard.type.lowercase(Locale.US)
            val boardTasks = snapshot.tasks.filter { it.boardId == targetBoardId }

            if (isInteractiveListType(bType)) {
                val activeItems = boardTasks.filter { !it.completed }
                val completedItems = boardTasks.filter { it.completed }
                activeItems.forEach { rows.add(WidgetListRow.TaskCard(it)) }
                if (completedItems.isNotEmpty()) {
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = TaskTranslations.t(context, "completed_upper", lang),
                            rightSummary = TaskTranslations.formatCount(context, completedItems.size, "done", lang),
                            dotColor = palette.successColor,
                            textColor = palette.textMuted
                        )
                    )
                    completedItems.forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }
                return rows
            } else if (bType == "habits") {
                val habits = boardTasks.sortedWith(comparator)
                if (habits.isNotEmpty()) {
                    val doneCount = habits.count { it.completed }
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = TaskTranslations.t(context, "daily_habits_upper", lang),
                            rightSummary = "$doneCount/${habits.size} ${TaskTranslations.t(context, "today_lower", lang)}",
                            dotColor = Color.parseColor("#FF7043"),
                            textColor = palette.textSecondary
                        )
                    )
                    habits.forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }
                return rows
            } else {
                // Specific standard / expenses / birthdays board: Overdue -> Today -> Tomorrow -> Upcoming -> Completed Today
                val overdueList = boardTasks.filter {
                    !it.completed && it.dateKey.isNotEmpty() && it.dateKey < todayKey
                }.sortedWith(comparator)
                if (overdueList.isNotEmpty()) {
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = TaskTranslations.t(context, "overdue_upper", lang),
                            rightSummary = TaskTranslations.formatCount(context, overdueList.size, "overdue", lang),
                            dotColor = palette.dangerColor,
                            textColor = palette.dangerColor
                        )
                    )
                    overdueList.take(15).forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }

                val todayBoard = boardTasks.filter { !it.completed && it.dateKey == todayKey }.sortedWith(comparator)
                if (todayBoard.isNotEmpty()) {
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = "${TaskTranslations.t(context, "today_upper", lang)} • ${formatShortHeaderDate(todayKey, lang)}",
                            rightSummary = TaskTranslations.formatCount(context, todayBoard.size, "due", lang),
                            dotColor = palette.accentColor,
                            textColor = palette.textSecondary
                        )
                    )
                    todayBoard.take(20).forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }

                val tomorrowBoard = boardTasks.filter { !it.completed && it.dateKey == tomorrowKey }.sortedWith(comparator)
                if (tomorrowBoard.isNotEmpty()) {
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = "${TaskTranslations.t(context, "tomorrow_upper", lang)} • ${formatShortHeaderDate(tomorrowKey, lang)}",
                            rightSummary = TaskTranslations.formatCount(context, tomorrowBoard.size, "scheduled", lang),
                            dotColor = palette.infoColor,
                            textColor = palette.textSecondary
                        )
                    )
                    tomorrowBoard.take(15).forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }

                val upcomingByDate = boardTasks
                    .filter { !it.completed && it.dateKey > tomorrowKey }
                    .sortedWith(comparator)
                    .groupBy { it.dateKey }
                var upcomingCount = 0
                for ((dKey, dateItems) in upcomingByDate) {
                    if (upcomingCount >= 20) break
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = formatShortHeaderDate(dKey, lang),
                            rightSummary = "${dateItems.size}",
                            dotColor = palette.textMuted,
                            textColor = palette.textSecondary
                        )
                    )
                    for (item in dateItems) {
                        if (upcomingCount >= 20) break
                        rows.add(WidgetListRow.TaskCard(item))
                        upcomingCount++
                    }
                }

                val doneBoard = boardTasks.filter { it.completed }.sortedWith(comparator)
                if (doneBoard.isNotEmpty()) {
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = TaskTranslations.t(context, "completed_upper", lang),
                            rightSummary = TaskTranslations.formatCount(context, doneBoard.size, "done", lang),
                            dotColor = palette.successColor,
                            textColor = palette.textMuted
                        )
                    )
                    doneBoard.take(10).forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }
                return rows
            }
        }

        when (filter) {
            "TODAY" -> {
                val overdueList = snapshot.tasks.filter {
                    !it.completed && it.dateKey.isNotEmpty() && it.dateKey < todayKey &&
                        it.boardType != "grocery" && it.boardType != "shopping" && it.boardType != "packing"
                }.sortedWith(comparator)

                if (overdueList.isNotEmpty()) {
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = TaskTranslations.t(context, "overdue_upper", lang),
                            rightSummary = TaskTranslations.formatCount(context, overdueList.size, "overdue", lang),
                            dotColor = palette.dangerColor,
                            textColor = palette.dangerColor
                        )
                    )
                    overdueList.forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }

                val todayActive = snapshot.tasks.filter { !it.completed && it.dateKey == todayKey }.sortedWith(comparator)
                if (todayActive.isNotEmpty()) {
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = "${TaskTranslations.t(context, "today_upper", lang)} • ${formatShortHeaderDate(todayKey, lang)}",
                            rightSummary = TaskTranslations.formatCount(context, todayActive.size, "due", lang),
                            dotColor = palette.accentColor,
                            textColor = palette.textSecondary
                        )
                    )
                    todayActive.forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }

                val todayDone = snapshot.tasks.filter { it.completed && it.dateKey == todayKey }.sortedWith(comparator)
                if (todayDone.isNotEmpty()) {
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = TaskTranslations.t(context, "completed_today_upper", lang),
                            rightSummary = TaskTranslations.formatCount(context, todayDone.size, "done", lang),
                            dotColor = palette.successColor,
                            textColor = palette.textMuted
                        )
                    )
                    todayDone.take(5).forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }
            }

            "LISTS" -> {
                val listTypes = setOf("grocery", "shopping", "expenses", "packing", "media", "simple_list", "quick_list", "birthdays")
                val listTasks = snapshot.tasks.filter { listTypes.contains(it.boardType) }
                val grouped = listTasks.groupBy { "${it.boardType}::${it.boardName}" }

                for ((key, groupItems) in grouped) {
                    val bType = key.substringBefore("::")
                    val bName = key.substringAfter("::").ifBlank { TaskTranslations.t(context, "list_default", lang) }
                    val sorted = groupItems.sortedWith(comparator)
                    val activeCount = sorted.count { !it.completed }
                    val leftFormatted = TaskTranslations.formatCount(context, activeCount, "left", lang)

                    val rightSummary = when (bType) {
                        "grocery", "shopping", "expenses" -> {
                            val sum = sorted.filter { !it.completed }.sumOf { it.priceTotal }
                            if (sum > 0.0) {
                                String.format(Locale.US, "%s%.2f • %s", snapshot.currencySymbol, sum, leftFormatted)
                            } else {
                                leftFormatted
                            }
                        }
                        "packing" -> "${sorted.count { it.completed }}/${sorted.size} ${TaskTranslations.t(context, "packed", lang)}"
                        else -> TaskTranslations.formatItemsCount(context, activeCount, lang)
                    }

                    val dotColor = when (bType) {
                        "grocery", "shopping" -> palette.successColor
                        "expenses" -> palette.warningColor
                        "packing" -> palette.infoColor
                        else -> palette.accentColor
                    }

                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = bName.uppercase(locale),
                            rightSummary = rightSummary,
                            dotColor = dotColor,
                            textColor = palette.textSecondary
                        )
                    )
                    sorted.take(12).forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }
            }

            "HABITS" -> {
                val habits = snapshot.tasks.filter { it.boardType == "habits" || it.streakDays > 0 }.sortedWith(comparator)
                if (habits.isNotEmpty()) {
                    val doneCount = habits.count { it.completed }
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = TaskTranslations.t(context, "daily_habits_upper", lang),
                            rightSummary = "$doneCount/${habits.size} ${TaskTranslations.t(context, "today_lower", lang)}",
                            dotColor = Color.parseColor("#FF7043"),
                            textColor = palette.textSecondary
                        )
                    )
                    habits.forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }
            }

            else -> {
                // "ALL" — Google Calendar Schedule View (Overdue -> Today -> Tomorrow -> Upcoming -> Lists)
                val overdueList = snapshot.tasks.filter {
                    !it.completed && it.dateKey.isNotEmpty() && it.dateKey < todayKey &&
                        it.boardType != "grocery" && it.boardType != "shopping" && it.boardType != "packing"
                }.sortedWith(comparator)

                if (overdueList.isNotEmpty()) {
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = TaskTranslations.t(context, "overdue_upper", lang),
                            rightSummary = TaskTranslations.formatCount(context, overdueList.size, "overdue", lang),
                            dotColor = palette.dangerColor,
                            textColor = palette.dangerColor
                        )
                    )
                    overdueList.take(8).forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }

                val todayTasks = snapshot.tasks.filter { it.dateKey == todayKey }.sortedWith(comparator)
                if (todayTasks.isNotEmpty()) {
                    val activeToday = todayTasks.count { !it.completed }
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = "${TaskTranslations.t(context, "today_upper", lang)} • ${formatShortHeaderDate(todayKey, lang)}",
                            rightSummary = if (activeToday > 0) TaskTranslations.formatCount(context, activeToday, "due", lang) else TaskTranslations.t(context, "all_done", lang),
                            dotColor = palette.accentColor,
                            textColor = palette.textSecondary
                        )
                    )
                    todayTasks.take(12).forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }

                val tomorrowTasks = snapshot.tasks.filter { it.dateKey == tomorrowKey }.sortedWith(comparator)
                if (tomorrowTasks.isNotEmpty()) {
                    val activeTomorrow = tomorrowTasks.count { !it.completed }
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = "${TaskTranslations.t(context, "tomorrow_upper", lang)} • ${formatShortHeaderDate(tomorrowKey, lang)}",
                            rightSummary = if (activeTomorrow > 0) TaskTranslations.formatCount(context, activeTomorrow, "scheduled", lang) else TaskTranslations.t(context, "all_done", lang),
                            dotColor = palette.infoColor,
                            textColor = palette.textSecondary
                        )
                    )
                    tomorrowTasks.take(10).forEach { rows.add(WidgetListRow.TaskCard(it)) }
                }

                val upcomingByDate = snapshot.tasks
                    .filter { it.dateKey > tomorrowKey }
                    .sortedWith(comparator)
                    .groupBy { it.dateKey }

                var upcomingCount = 0
                for ((dKey, dateItems) in upcomingByDate) {
                    if (upcomingCount >= 12) break
                    rows.add(
                        WidgetListRow.SectionHeader(
                            title = formatShortHeaderDate(dKey, lang),
                            rightSummary = "${dateItems.size}",
                            dotColor = palette.textMuted,
                            textColor = palette.textSecondary
                        )
                    )
                    for (item in dateItems) {
                        if (upcomingCount >= 12) break
                        rows.add(WidgetListRow.TaskCard(item))
                        upcomingCount++
                    }
                }
            }
        }

        return rows
    }

    /**
     * Toggles a task's completed state directly inside the widget snapshot in SharedPreferences
     * for instant <16ms Home Screen feedback, and queues the action for Redux synchronization.
     */
    fun toggleTaskFromWidget(context: Context, taskId: String): Boolean {
        if (taskId.isBlank()) return false
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SNAPSHOT_JSON, null)

        return try {
            val root = if (!raw.isNullOrBlank()) {
                JSONObject(raw)
            } else {
                val snap = loadSnapshot(context)
                val tasksJson = JSONArray()
                for (t in snap.tasks) {
                    tasksJson.put(JSONObject().apply {
                        put("id", t.id)
                        put("title", t.title)
                        put("dateKey", t.dateKey)
                        put("timeLabel", t.timeLabel)
                        put("sortTimeMinutes", t.sortTimeMinutes)
                        put("completed", t.completed)
                        put("priority", t.priority)
                        put("boardId", t.boardId)
                        put("boardName", t.boardName)
                        put("boardType", t.boardType)
                        put("badgeText", t.badgeText)
                        put("metaText", t.metaText)
                        put("priceTotal", t.priceTotal)
                        put("streakDays", t.streakDays)
                        put("accentHex", t.accentHex)
                    })
                }
                JSONObject().apply {
                    put("themeMode", snap.themeMode)
                    put("accentHex", snap.accentHex)
                    put("weekStartDay", snap.weekStartDay)
                    put("currencySymbol", snap.currencySymbol)
                    put("tasks", tasksJson)
                }
            }

            val arr = root.optJSONArray("tasks") ?: return false
            var newCompletedState: Boolean? = null

            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                if (obj.optString("id") == taskId) {
                    val toggled = !obj.optBoolean("completed", false)
                    obj.put("completed", toggled)
                    newCompletedState = toggled
                    break
                }
            }

            val finalState = newCompletedState ?: return false

            if (!taskId.startsWith("widget_example_")) {
                val pendingRaw = prefs.getString(KEY_PENDING_ACTIONS, "[]") ?: "[]"
                val pendingArr = try { JSONArray(pendingRaw) } catch (_: Exception) { JSONArray() }
                val actionObj = JSONObject().apply {
                    put("type", "TOGGLE_TASK")
                    put("taskId", taskId)
                    put("completed", finalState)
                    put("timestamp", System.currentTimeMillis())
                }
                pendingArr.put(actionObj)
                prefs.edit()
                    .putString(KEY_SNAPSHOT_JSON, root.toString())
                    .putString(KEY_PENDING_ACTIONS, pendingArr.toString())
                    .apply()

                try {
                    widgetActionBridgeListener?.invoke(
                        mapOf(
                            "type" to "TOGGLE_TASK",
                            "taskId" to taskId,
                            "completed" to finalState
                        )
                    )
                } catch (_: Exception) {}
            } else {
                prefs.edit().putString(KEY_SNAPSHOT_JSON, root.toString()).apply()
            }

            refreshAllWidgets(context)
            true
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Deletes a task directly from the Home Screen widget snapshot in SharedPreferences
     * for instant <16ms removal, and queues DELETE_TASK for Redux synchronization.
     */
    fun deleteTaskFromWidget(context: Context, taskId: String): Boolean {
        if (taskId.isBlank()) return false
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SNAPSHOT_JSON, null) ?: return false

        return try {
            val root = JSONObject(raw)
            val arr = root.optJSONArray("tasks") ?: return false
            val filtered = JSONArray()
            var removed = false

            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                if (obj.optString("id") == taskId) {
                    removed = true
                } else {
                    filtered.put(obj)
                }
            }
            if (!removed) return false
            root.put("tasks", filtered)

            if (!taskId.startsWith("widget_example_")) {
                val pendingRaw = prefs.getString(KEY_PENDING_ACTIONS, "[]") ?: "[]"
                val pendingArr = try { JSONArray(pendingRaw) } catch (_: Exception) { JSONArray() }
                val nextPending = JSONArray()
                var hadPendingCreate = false

                for (i in 0 until pendingArr.length()) {
                    val act = pendingArr.optJSONObject(i) ?: continue
                    if (act.optString("taskId") == taskId) {
                        if (act.optString("type") == "CREATE_TASK") {
                            hadPendingCreate = true
                        }
                    } else {
                        nextPending.put(act)
                    }
                }
                if (!hadPendingCreate) {
                    nextPending.put(JSONObject().apply {
                        put("type", "DELETE_TASK")
                        put("taskId", taskId)
                        put("timestamp", System.currentTimeMillis())
                    })
                }

                prefs.edit()
                    .putString(KEY_SNAPSHOT_JSON, root.toString())
                    .putString(KEY_PENDING_ACTIONS, nextPending.toString())
                    .apply()

                if (!hadPendingCreate) {
                    try {
                        widgetActionBridgeListener?.invoke(
                            mapOf(
                                "type" to "DELETE_TASK",
                                "taskId" to taskId
                            )
                        )
                    } catch (_: Exception) {}
                }
            } else {
                prefs.edit().putString(KEY_SNAPSHOT_JSON, root.toString()).apply()
            }

            refreshAllWidgets(context)
            true
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Creates a brand-new task directly from the Home Screen WidgetQuickAddActivity
     * without opening the main React Native app, updates all widgets immediately,
     * and queues CREATE_TASK for Redux persistence.
     */
    fun addTaskFromWidget(
        context: Context,
        rawTitle: String,
        dateKey: String,
        time24: String,
        timeLabel: String,
        priority: String,
        boardId: String,
        boardName: String,
        boardType: String
    ): Boolean {
        val cleanTitle = rawTitle.trim()
        if (cleanTitle.isEmpty()) return false

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val snap = loadSnapshot(context)
        val existingRaw = prefs.getString(KEY_SNAPSHOT_JSON, null)
        val root = try {
            if (!existingRaw.isNullOrBlank()) JSONObject(existingRaw) else JSONObject()
        } catch (_: Exception) {
            JSONObject()
        }

        val tasksArr = root.optJSONArray("tasks") ?: JSONArray()
        val newId = "wtask_${System.currentTimeMillis()}"
        val resolvedBoard = snap.boards.firstOrNull { it.id == boardId }
        val effectiveBoardType = (resolvedBoard?.type?.takeIf { it.isNotBlank() } ?: boardType).lowercase(Locale.US)
        val effectiveBoardName = resolvedBoard?.name?.takeIf { it.isNotBlank() }
            ?: boardName.ifBlank { TaskTranslations.t(context, "board_main", snap.language) }
        val isQuickList = isQuickListType(effectiveBoardType)
        val isGrocery = effectiveBoardType == "grocery" || effectiveBoardType == "shopping"
        val effectiveDateKey = if (isQuickList) "" else dateKey.ifBlank { getTodayDateKey() }
        val effectivePriority = if (isQuickList) "none" else priority
        val effectiveTime24 = if (isQuickList) "" else time24
        val effectiveTimeLabel = if (isQuickList) "" else timeLabel
        val boardAccentHex = resolvedBoard?.accentHex ?: snap.accentHex

        // Smart parse quantity (e.g. "2x Milk 15" or "Milk ×2 $4.50") and price (e.g. "milk 15", "$4.50", "120₽")
        val qty = if (isGrocery) extractWidgetGroceryQuantity(cleanTitle) else 1
        val unitPrice = if (!isQuickList) extractWidgetTaskPrice(cleanTitle, effectiveBoardType) else 0.0
        val priceTotal = if (isGrocery) unitPrice * qty else unitPrice

        val sortTimeMinutes = if (effectiveTime24.contains(":")) {
            val parts = effectiveTime24.split(":")
            val h = parts.getOrNull(0)?.toIntOrNull() ?: 0
            val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
            h * 60 + m
        } else {
            9999
        }

        val displayTitle = if (isGrocery && qty > 1 && !Regex("""×\d+|\bx\d+\b""", RegexOption.IGNORE_CASE).containsMatchIn(cleanTitle)) {
            "$cleanTitle ×$qty"
        } else {
            cleanTitle
        }

        val badgeText = when {
            isQuickList -> ""
            priceTotal > 0.0 -> String.format(Locale.US, "%s%.2f", snap.currencySymbol, priceTotal)
            isGrocery && qty > 1 -> "×$qty"
            effectiveTimeLabel.isNotBlank() -> effectiveTimeLabel
            effectivePriority == "high" -> TaskTranslations.t(context, "priority_high_upper", snap.language)
            else -> ""
        }

        val metaParts = ArrayList<String>()
        if (isGrocery && qty > 1 && unitPrice > 0.0) {
            metaParts.add(String.format(Locale.US, "%s%.2f", snap.currencySymbol, unitPrice))
        }
        if (effectiveTimeLabel.isNotBlank()) metaParts.add(effectiveTimeLabel)
        metaParts.add(effectiveBoardName)
        val metaText = metaParts.joinToString(" • ")

        val newTaskJson = JSONObject().apply {
            put("id", newId)
            put("title", displayTitle)
            put("dateKey", effectiveDateKey)
            put("timeLabel", effectiveTimeLabel)
            put("sortTimeMinutes", sortTimeMinutes)
            put("completed", false)
            put("priority", effectivePriority)
            put("boardId", boardId)
            put("boardName", effectiveBoardName)
            put("boardType", effectiveBoardType)
            put("isQuickListItem", isQuickList)
            put("isAlarm", false)
            put("isRecurring", false)
            put("subtaskSummary", "")
            put("badgeText", badgeText)
            put("metaText", metaText)
            put("priceTotal", priceTotal)
            put("streakDays", 0)
            put("accentHex", boardAccentHex)
        }
        tasksArr.put(newTaskJson)
        root.put("tasks", tasksArr)

        val pendingRaw = prefs.getString(KEY_PENDING_ACTIONS, "[]") ?: "[]"
        val pendingArr = try { JSONArray(pendingRaw) } catch (_: Exception) { JSONArray() }
        val createAction = JSONObject().apply {
            put("type", "CREATE_TASK")
            put("taskId", newId)
            put("title", cleanTitle)
            put("dateKey", effectiveDateKey)
            put("time", effectiveTime24.ifBlank { null })
            put("priority", effectivePriority)
            put("boardId", boardId)
            put("boardName", effectiveBoardName)
            put("boardType", effectiveBoardType)
            put("isQuickListItem", isQuickList)
            put("itemQuantity", qty)
            put("itemPrice", unitPrice)
            put("timestamp", System.currentTimeMillis())
        }
        pendingArr.put(createAction)

        val editor = prefs.edit()
            .putString(KEY_SNAPSHOT_JSON, root.toString())
            .putString(KEY_PENDING_ACTIONS, pendingArr.toString())
        if (!isQuickList && effectiveDateKey.isNotBlank()) {
            editor.putString(KEY_SELECTED_DATE, effectiveDateKey)
        }
        editor.apply()

        try {
            widgetActionBridgeListener?.invoke(
                mapOf(
                    "type" to "CREATE_TASK",
                    "taskId" to newId
                )
            )
        } catch (_: Exception) {}

        refreshAllWidgets(context)
        return true
    }

    fun recordLaunchAction(context: Context, actionType: String, taskId: String? = null, boardId: String? = null, dateKey: String? = null) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val obj = JSONObject().apply {
            put("actionType", actionType)
            if (!taskId.isNullOrBlank()) put("taskId", taskId)
            if (!boardId.isNullOrBlank()) put("boardId", boardId)
            if (!dateKey.isNullOrBlank()) put("dateKey", dateKey)
            put("timestamp", System.currentTimeMillis())
        }
        prefs.edit().putString(KEY_PENDING_LAUNCH, obj.toString()).apply()

        try {
            widgetActionBridgeListener?.invoke(
                mapOf(
                    "type" to "LAUNCH_ACTION",
                    "actionType" to actionType,
                    "taskId" to taskId,
                    "boardId" to boardId,
                    "dateKey" to dateKey
                )
            )
        } catch (_: Exception) {}
    }

    /**
     * Saves a snapshot received from JS while preserving any unconsumed pending widget actions
     * (CREATE_TASK or TOGGLE_TASK) so an asynchronous JS store sync can never overwrite
     * a task created or toggled on the widget before Redux has ingested it.
     */
    fun saveSnapshotFromJs(context: Context, jsonPayload: String) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        try {
            val incomingLang = JSONObject(jsonPayload).optString("language", "")
            if (incomingLang.isNotBlank()) {
                TaskTranslations.setSavedLanguage(context, incomingLang)
            }
        } catch (_: Exception) {}

        val pendingRaw = prefs.getString(KEY_PENDING_ACTIONS, "[]") ?: "[]"
        val pendingArr = try { JSONArray(pendingRaw) } catch (_: Exception) { JSONArray() }

        if (pendingArr.length() == 0) {
            prefs.edit().putString(KEY_SNAPSHOT_JSON, jsonPayload).apply()
            return
        }

        try {
            val root = JSONObject(jsonPayload)
            val tasksArr = root.optJSONArray("tasks") ?: JSONArray()
            val existingById = HashMap<String, JSONObject>()
            for (i in 0 until tasksArr.length()) {
                val obj = tasksArr.optJSONObject(i) ?: continue
                val id = obj.optString("id", "")
                if (id.isNotEmpty()) existingById[id] = obj
            }

            // Also inspect current local snapshot for full widget task fields of any pending CREATE_TASK
            val localRaw = prefs.getString(KEY_SNAPSHOT_JSON, null)
            val localById = HashMap<String, JSONObject>()
            if (!localRaw.isNullOrBlank()) {
                try {
                    val localRoot = JSONObject(localRaw)
                    val localArr = localRoot.optJSONArray("tasks") ?: JSONArray()
                    for (i in 0 until localArr.length()) {
                        val obj = localArr.optJSONObject(i) ?: continue
                        val id = obj.optString("id", "")
                        if (id.isNotEmpty()) localById[id] = obj
                    }
                } catch (_: Exception) {}
            }

            val pendingDeletedIds = HashSet<String>()
            for (i in 0 until pendingArr.length()) {
                val act = pendingArr.optJSONObject(i) ?: continue
                val type = act.optString("type", "")
                val tId = act.optString("taskId", "")
                if (tId.isEmpty()) continue

                if (type == "CREATE_TASK") {
                    if (!existingById.containsKey(tId)) {
                        val localTaskObj = localById[tId] ?: JSONObject().apply {
                            put("id", tId)
                            put("title", act.optString("title", "New Task"))
                            put("dateKey", act.optString("dateKey", getTodayDateKey()))
                            put("timeLabel", "")
                            put("sortTimeMinutes", 9999)
                            put("completed", false)
                            put("priority", act.optString("priority", "none"))
                            put("boardId", act.optString("boardId", "main"))
                            put("boardName", act.optString("boardName", "Main"))
                            put("boardType", act.optString("boardType", "standard"))
                            put("isQuickListItem", act.optBoolean("isQuickListItem", false))
                            put("badgeText", "")
                            put("metaText", act.optString("boardName", "Main"))
                            put("priceTotal", act.optDouble("itemPrice", 0.0))
                            put("streakDays", 0)
                            put("accentHex", root.optString("accentHex", "#6C5CE7"))
                        }
                        tasksArr.put(localTaskObj)
                        existingById[tId] = localTaskObj
                    }
                } else if (type == "TOGGLE_TASK") {
                    existingById[tId]?.put("completed", act.optBoolean("completed", false))
                } else if (type == "DELETE_TASK") {
                    pendingDeletedIds.add(tId)
                }
            }

            val finalTasksArr = if (pendingDeletedIds.isNotEmpty()) {
                val kept = JSONArray()
                for (i in 0 until tasksArr.length()) {
                    val obj = tasksArr.optJSONObject(i) ?: continue
                    if (!pendingDeletedIds.contains(obj.optString("id", ""))) {
                        kept.put(obj)
                    }
                }
                kept
            } else {
                tasksArr
            }

            // Remove CREATE_TASK / TOGGLE_TASK / DELETE_TASK from pendingArr ONLY once the incoming JS payload
            // has confirmed the task exists, matches the toggled state, or has been removed in Redux!
            val remainingPending = JSONArray()
            for (i in 0 until pendingArr.length()) {
                val act = pendingArr.optJSONObject(i) ?: continue
                val type = act.optString("type", "")
                val tId = act.optString("taskId", "")
                if (type == "CREATE_TASK") {
                    // Check if the raw incoming jsonPayload from Redux already had this task
                    val incomingHadTask = try {
                        val rawTasks = JSONObject(jsonPayload).optJSONArray("tasks") ?: JSONArray()
                        var found = false
                        for (j in 0 until rawTasks.length()) {
                            if (rawTasks.optJSONObject(j)?.optString("id") == tId) {
                                found = true
                                break
                            }
                        }
                        found
                    } catch (_: Exception) { false }
                    if (!incomingHadTask) {
                        remainingPending.put(act)
                    }
                } else if (type == "TOGGLE_TASK") {
                    val expectedCompleted = act.optBoolean("completed", false)
                    val incomingMatched = try {
                        val rawTasks = JSONObject(jsonPayload).optJSONArray("tasks") ?: JSONArray()
                        var matched = false
                        for (j in 0 until rawTasks.length()) {
                            val obj = rawTasks.optJSONObject(j)
                            if (obj?.optString("id") == tId && obj.optBoolean("completed") == expectedCompleted) {
                                matched = true
                                break
                            }
                        }
                        matched
                    } catch (_: Exception) { false }
                    if (!incomingMatched) {
                        remainingPending.put(act)
                    }
                } else if (type == "DELETE_TASK") {
                    val incomingStillHasTask = try {
                        val rawTasks = JSONObject(jsonPayload).optJSONArray("tasks") ?: JSONArray()
                        var stillPresent = false
                        for (j in 0 until rawTasks.length()) {
                            if (rawTasks.optJSONObject(j)?.optString("id") == tId) {
                                stillPresent = true
                                break
                            }
                        }
                        stillPresent
                    } catch (_: Exception) { false }
                    if (incomingStillHasTask) {
                        remainingPending.put(act)
                    }
                }
            }

            root.put("tasks", finalTasksArr)
            prefs.edit()
                .putString(KEY_SNAPSHOT_JSON, root.toString())
                .putString(KEY_PENDING_ACTIONS, remainingPending.toString())
                .apply()
        } catch (_: Exception) {
            prefs.edit().putString(KEY_SNAPSHOT_JSON, jsonPayload).apply()
        }
    }

    /**
     * Non-destructively reads pending widget actions so they are never lost if JS timers pause
     * or if a background sync races with app hydration. Actions are automatically pruned by
     * saveSnapshotFromJs once Redux confirms the created/toggled task in syncWidgetData,
     * or explicitly via clearPendingWidgetActions().
     */
    fun getAndClearPendingWidgetActions(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(KEY_PENDING_ACTIONS, "[]") ?: "[]"
    }

    fun clearPendingWidgetActions(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().remove(KEY_PENDING_ACTIONS).apply()
    }

    fun getAndClearPendingLaunchAction(context: Context): String? {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_PENDING_LAUNCH, null)
        if (raw != null) {
            prefs.edit().remove(KEY_PENDING_LAUNCH).apply()
        }
        return raw
    }

    /**
     * Renders a high-DPI anti-aliased Google Calendar-style Month Grid bitmap
     * with weekday headers, Today accent circle, Selected day outline ring,
     * and multi-color priority/habit indicator dots under each date.
     */
    fun renderMonthCalendarBitmap(
        context: Context,
        snapshot: WidgetSnapshot,
        palette: WidgetThemePalette,
        canvasWidth: Int = 700,
        canvasHeight: Int = 610
    ): MonthGridRenderResult {
        val monthOffset = getMonthOffset(context)
        val selectedDateKey = getSelectedDateKey(context)
        val todayKey = snapshot.todayKey

        val cal = Calendar.getInstance()
        cal.set(Calendar.DAY_OF_MONTH, 1)
        cal.add(Calendar.MONTH, monthOffset)

        val displayYear = cal.get(Calendar.YEAR)
        val displayMonth = cal.get(Calendar.MONTH) // 0..11
        val monthTitle = TaskTranslations.formatMonthYear(displayYear, displayMonth, snapshot.language)
        val monthPrefix = SimpleDateFormat("yyyy-MM", Locale.US).format(cal.time)

        val weekStart = if (snapshot.weekStartDay == 1) Calendar.MONDAY else Calendar.SUNDAY
        val firstDayOfWeek = cal.get(Calendar.DAY_OF_WEEK)
        val leadingOffset = ((firstDayOfWeek - weekStart) + 7) % 7

        val gridCal = cal.clone() as Calendar
        gridCal.add(Calendar.DAY_OF_MONTH, -leadingOffset)

        val dateFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        val cellDates = ArrayList<String>(42)
        val cellDays = IntArray(42)
        val cellInMonth = BooleanArray(42)

        for (i in 0 until 42) {
            cellDates.add(dateFmt.format(gridCal.time))
            cellDays[i] = gridCal.get(Calendar.DAY_OF_MONTH)
            cellInMonth[i] = (gridCal.get(Calendar.MONTH) == displayMonth && gridCal.get(Calendar.YEAR) == displayYear)
            gridCal.add(Calendar.DAY_OF_MONTH, 1)
        }

        // Exclude undated Quick List (simple_list / quick_list) items from Calendar dots & counts, matching CalendarScreen.js
        val calendarTasks = snapshot.tasks.filter {
            it.dateKey.isNotEmpty() && it.boardType != "simple_list" && it.boardType != "quick_list"
        }
        val tasksByDate = calendarTasks.groupBy { it.dateKey }
        val monthTaskCount = calendarTasks.count { !it.completed && it.dateKey.startsWith(monthPrefix) }

        val width = canvasWidth.coerceIn(480, 1200)
        val height = canvasHeight.coerceIn(320, 1200)
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)

        val headerHeight = height * 0.13f
        val gridHeight = height - headerHeight
        val colWidth = width / 7f
        val rowHeight = gridHeight / 6f
        val cellMinSide = minOf(colWidth, rowHeight)
        val circleRadius = minOf(colWidth * 0.30f, rowHeight * 0.34f).coerceIn(15f, 30f)

        val dowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = palette.textMuted
            textSize = minOf(colWidth * 0.22f, headerHeight * 0.56f).coerceIn(15f, 22f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }

        val dowLabels = TaskTranslations.getWeekdayLabels(snapshot.language, snapshot.weekStartDay)

        for (c in 0 until 7) {
            val cx = c * colWidth + colWidth / 2f
            val cy = headerHeight * 0.68f
            canvas.drawText(dowLabels[c], cx, cy, dowPaint)
        }

        val dayTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = minOf(colWidth * 0.29f, rowHeight * 0.40f).coerceIn(19f, 29f)
            textAlign = Paint.Align.CENTER
        }
        val circlePaint = Paint(Paint.ANTI_ALIAS_FLAG)
        val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 3.2f
        }
        val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
        }

        for (i in 0 until 42) {
            val r = i / 7
            val c = i % 7
            val cx = c * colWidth + colWidth / 2f
            val cy = headerHeight + r * rowHeight + rowHeight * 0.42f
            val dKey = cellDates[i]
            val isToday = (dKey == todayKey)
            val isSelected = (dKey == selectedDateKey)
            val inMonth = cellInMonth[i]

            if (isToday) {
                circlePaint.color = palette.accentColor
                canvas.drawCircle(cx, cy, circleRadius, circlePaint)
            } else if (isSelected) {
                circlePaint.color = blendAlpha(palette.accentColor, 0.18f)
                canvas.drawCircle(cx, cy, circleRadius, circlePaint)
                ringPaint.color = palette.accentColor
                canvas.drawCircle(cx, cy, circleRadius, ringPaint)
            }

            if (isToday && isSelected) {
                ringPaint.color = palette.textPrimary
                canvas.drawCircle(cx, cy, circleRadius + 3.5f, ringPaint)
            }

            dayTextPaint.typeface = if (isToday || isSelected) {
                Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            } else {
                Typeface.create(Typeface.DEFAULT, Typeface.NORMAL)
            }
            dayTextPaint.color = when {
                isToday -> Color.WHITE
                isSelected -> palette.textPrimary
                inMonth -> palette.textPrimary
                else -> blendAlpha(palette.textMuted, 0.45f)
            }

            val textOffsetY = (dayTextPaint.descent() + dayTextPaint.ascent()) / 2f
            canvas.drawText(cellDays[i].toString(), cx, cy - textOffsetY, dayTextPaint)

            // Draw up to 4 colored task priority/board dots under the day number
            val dayTasks = tasksByDate[dKey]
            if (!dayTasks.isNullOrEmpty()) {
                val sortedDayTasks = dayTasks.sortedBy { it.completed }
                val dotsToShow = sortedDayTasks.take(4)
                val dotRadius = (cellMinSide * 0.052f).coerceIn(3.2f, 5.0f)
                val dotSpacing = dotRadius * 2.7f
                val totalDotsWidth = (dotsToShow.size - 1) * dotSpacing
                val startX = cx - totalDotsWidth / 2f
                val rowBottomY = headerHeight + (r + 1) * rowHeight
                val dotY = minOf(cy + circleRadius + dotRadius + 3.5f, rowBottomY - dotRadius - 2f)

                for ((dIdx, tItem) in dotsToShow.withIndex()) {
                    dotPaint.color = when {
                        tItem.completed -> palette.successColor
                        hasTaskPriority(tItem) -> resolveTaskPriorityColor(tItem, palette)
                        else -> resolveTaskBoardColor(tItem, palette)
                    }
                    canvas.drawCircle(startX + dIdx * dotSpacing, dotY, dotRadius, dotPaint)
                }
            }
        }

        return MonthGridRenderResult(
            bitmap = bmp,
            cellDateKeys = cellDates,
            monthTitle = monthTitle,
            monthTaskCount = monthTaskCount
        )
    }

    fun refreshAllWidgets(context: Context) {
        try {
            val mgr = AppWidgetManager.getInstance(context)

            val scheduleComp = ComponentName(context, TaskScheduleWidgetProvider::class.java)
            val scheduleIds = mgr.getAppWidgetIds(scheduleComp)
            if (scheduleIds != null && scheduleIds.isNotEmpty()) {
                mgr.notifyAppWidgetViewDataChanged(scheduleIds, R.id.widget_schedule_list)
                for (id in scheduleIds) {
                    TaskScheduleWidgetProvider.updateScheduleWidget(context, mgr, id)
                }
            }

            val monthComp = ComponentName(context, TaskMonthWidgetProvider::class.java)
            val monthIds = mgr.getAppWidgetIds(monthComp)
            if (monthIds != null && monthIds.isNotEmpty()) {
                for (id in monthIds) {
                    TaskMonthWidgetProvider.updateMonthWidget(context, mgr, id)
                }
            }

            val compactComp = ComponentName(context, TaskCompactWidgetProvider::class.java)
            val compactIds = mgr.getAppWidgetIds(compactComp)
            if (compactIds != null && compactIds.isNotEmpty()) {
                for (id in compactIds) {
                    TaskCompactWidgetProvider.updateCompactWidget(context, mgr, id)
                }
            }
        } catch (_: Exception) {}
    }
}
