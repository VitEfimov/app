package expo.modules.taskalarm

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Floating native Home-Screen Board & View Picker Dialog Activity.
 * Lets users switch any Board Widget instance between Smart Views (All, Today, Lists, Habits)
 * and any specific Board or List (Main, Quick List, Groceries, Payments, etc.) without opening the main app.
 */
class WidgetBoardPickerActivity : Activity() {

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

    private fun circleBg(fillColor: Int): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(fillColor)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestWindowFeature(Window.FEATURE_NO_TITLE)

        val appWidgetId = intent?.getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID
        ) ?: AppWidgetManager.INVALID_APPWIDGET_ID

        val snapshot = TaskWidgetDataStore.loadSnapshot(this)
        val palette = TaskWidgetDataStore.resolvePalette(this, snapshot)
        val lang = snapshot.language
        val currentFilter = TaskWidgetDataStore.getScheduleFilter(this, appWidgetId)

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

        // Header
        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val titleView = TextView(this).apply {
            text = TaskTranslations.t(this@WidgetBoardPickerActivity, "choose_board_view", lang)
            setTextColor(palette.textPrimary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        val closeBtn = TextView(this).apply {
            text = "✕"
            contentDescription = TaskTranslations.t(this@WidgetBoardPickerActivity, "cancel", lang)
            setTextColor(palette.textSecondary)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            gravity = Gravity.CENTER
            setPadding(dp(10), dp(6), dp(10), dp(6))
            setOnClickListener { finish() }
        }
        headerRow.addView(titleView)
        headerRow.addView(closeBtn)
        rootCard.addView(headerRow)

        val scrollView = ScrollView(this).apply {
            isVerticalScrollBarEnabled = false
            val maxH = (resources.displayMetrics.heightPixels * 0.62f).toInt()
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(10)
            }
            addOnLayoutChangeListener { v, _, top, _, bottom, _, _, _, _ ->
                if (bottom - top > maxH) {
                    val lp = v.layoutParams
                    lp.height = maxH
                    v.layoutParams = lp
                }
            }
        }

        val listContainer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        fun selectFilter(value: String) {
            TaskWidgetDataStore.setScheduleFilter(this@WidgetBoardPickerActivity, appWidgetId, value)
            TaskWidgetDataStore.refreshAllWidgets(this@WidgetBoardPickerActivity)
            finish()
        }

        fun addSectionLabel(textStr: String, topMarginDp: Int) {
            val tv = TextView(this).apply {
                text = textStr
                setTextColor(palette.textMuted)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                letterSpacing = 0.08f
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply {
                    topMargin = dp(topMarginDp)
                    bottomMargin = dp(6)
                    leftMargin = dp(4)
                }
            }
            listContainer.addView(tv)
        }

        fun addOptionRow(
            label: String,
            subtitleCount: String,
            dotColor: Int,
            isSelected: Boolean,
            filterValue: String
        ) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                contentDescription = "$label $subtitleCount"
                setPadding(dp(12), dp(11), dp(12), dp(11))
                background = roundedBg(
                    fillColor = if (isSelected) TaskWidgetDataStore.blendAlpha(dotColor, 0.22f) else palette.cardBg,
                    radiusDp = 14,
                    strokeColor = if (isSelected) dotColor else palette.pillBg,
                    strokeWidthDp = 1
                )
                layoutParams = LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                ).apply {
                    bottomMargin = dp(6)
                }
                setOnClickListener { selectFilter(filterValue) }
            }

            val dot = View(this).apply {
                background = circleBg(dotColor)
                layoutParams = LinearLayout.LayoutParams(dp(10), dp(10)).apply {
                    rightMargin = dp(10)
                }
            }
            val labelTv = TextView(this).apply {
                text = label
                setTextColor(palette.textPrimary)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                typeface = Typeface.create(Typeface.DEFAULT, if (isSelected) Typeface.BOLD else Typeface.NORMAL)
                setSingleLine(true)
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }
            val countTv = TextView(this).apply {
                text = subtitleCount
                setTextColor(if (isSelected) dotColor else palette.textSecondary)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
                typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                setPadding(dp(8), 0, if (isSelected) dp(8) else 0, 0)
            }
            row.addView(dot)
            row.addView(labelTv)
            if (subtitleCount.isNotBlank()) {
                row.addView(countTv)
            }
            if (isSelected) {
                val checkTv = TextView(this).apply {
                    text = "✓"
                    setTextColor(dotColor)
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
                    typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
                }
                row.addView(checkTv)
            }
            listContainer.addView(row)
        }

        // 1. Smart Views
        addSectionLabel(TaskTranslations.t(this, "smart_views_upper", lang), 2)
        val smartViews = listOf(
            Triple("ALL", TaskTranslations.t(this, "schedule_and_tasks", lang), palette.accentColor),
            Triple("TODAY", TaskTranslations.t(this, "todays_focus", lang), palette.infoColor),
            Triple("LISTS", TaskTranslations.t(this, "specialized_lists", lang), palette.successColor),
            Triple("HABITS", TaskTranslations.t(this, "daily_habits", lang), Color.parseColor("#FF7043"))
        )
        for ((key, label, dotCol) in smartViews) {
            val countStr = when (key) {
                "TODAY" -> if (snapshot.dueTodayCount > 0) "${snapshot.dueTodayCount}" else ""
                else -> ""
            }
            addOptionRow(label, countStr, dotCol, currentFilter == key, key)
        }

        // 2. Specific Boards & Lists
        if (snapshot.boards.isNotEmpty()) {
            addSectionLabel(TaskTranslations.t(this, "boards_and_lists_upper", lang), 8)
            for (board in snapshot.boards) {
                val filterKey = "${TaskWidgetDataStore.BOARD_FILTER_PREFIX}${board.id}"
                val activeCount = snapshot.tasks.count { it.boardId == board.id && !it.completed }
                val boardDot = TaskWidgetDataStore.parseColorSafe(board.accentHex, palette.accentColor)
                addOptionRow(
                    label = board.name,
                    subtitleCount = activeCount.toString(),
                    dotColor = boardDot,
                    isSelected = currentFilter == filterKey,
                    filterValue = filterKey
                )
            }
        }

        scrollView.addView(listContainer)
        rootCard.addView(scrollView)
        setContentView(rootCard)

        val screenWidth = resources.displayMetrics.widthPixels
        window?.setLayout((screenWidth * 0.88f).toInt(), WindowManager.LayoutParams.WRAP_CONTENT)
        window?.setBackgroundDrawableResource(android.R.color.transparent)
    }
}
