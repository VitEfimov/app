package expo.modules.taskalarm

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.graphics.Paint
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService

class TaskWidgetRemoteViewsService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory {
        val appWidgetId = intent.getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID
        )
        return TaskScheduleRemoteViewsFactory(applicationContext, appWidgetId)
    }
}

class TaskScheduleRemoteViewsFactory(
    private val context: Context,
    private val appWidgetId: Int = AppWidgetManager.INVALID_APPWIDGET_ID
) : RemoteViewsService.RemoteViewsFactory {

    private var rows: List<WidgetListRow> = emptyList()
    private var snapshot: WidgetSnapshot = TaskWidgetDataStore.loadSnapshot(context)
    private var palette: WidgetThemePalette = TaskWidgetDataStore.resolvePalette(context, snapshot)
    private var currentFilter: String = "ALL"
    private var selectedBoard: WidgetBoardInfo? = null

    override fun onCreate() {
        reloadRows()
    }

    override fun onDataSetChanged() {
        reloadRows()
    }

    private fun reloadRows() {
        snapshot = TaskWidgetDataStore.loadSnapshot(context)
        palette = TaskWidgetDataStore.resolvePalette(context, snapshot)
        currentFilter = TaskWidgetDataStore.getScheduleFilter(context, appWidgetId)
        selectedBoard = TaskWidgetDataStore.resolveSelectedBoard(snapshot, currentFilter)
        rows = TaskWidgetDataStore.buildScheduleRows(context, snapshot, palette, appWidgetId)
    }

    override fun onDestroy() {
        rows = emptyList()
    }

    override fun getCount(): Int = rows.size

    override fun getViewTypeCount(): Int = 2

    override fun getItemId(position: Int): Long = position.toLong()

    override fun hasStableIds(): Boolean = false

    override fun getLoadingView(): RemoteViews? = null

    override fun getViewAt(position: Int): RemoteViews? {
        if (position < 0 || position >= rows.size) return null
        val row = rows[position]
        val isSpecificBoard = selectedBoard != null

        return when (row) {
            is WidgetListRow.SectionHeader -> {
                val rv = RemoteViews(context.packageName, R.layout.widget_schedule_section_item)
                rv.setInt(R.id.widget_section_dot, "setColorFilter", row.dotColor)
                rv.setTextViewText(R.id.widget_section_title, row.title)
                rv.setTextColor(R.id.widget_section_title, row.textColor)
                rv.setTextViewText(R.id.widget_section_right, row.rightSummary)
                rv.setTextColor(R.id.widget_section_right, palette.textMuted)

                val openBoardFillIn = Intent().apply {
                    data = android.net.Uri.parse("taskcalendar://widget/open_board_section/$position")
                    putExtra(TaskWidgetActionReceiver.EXTRA_WIDGET_ACTION, TaskWidgetActionReceiver.ACTION_WIDGET_LAUNCH_APP)
                    putExtra(TaskWidgetActionReceiver.EXTRA_LAUNCH_TYPE, "open_board")
                    putExtra(TaskWidgetActionReceiver.EXTRA_DATE_KEY, snapshot.todayKey)
                    if (selectedBoard != null) {
                        putExtra(TaskWidgetActionReceiver.EXTRA_BOARD_ID, selectedBoard!!.id)
                    }
                }
                rv.setOnClickFillInIntent(R.id.widget_section_root, openBoardFillIn)
                rv.setOnClickFillInIntent(R.id.widget_section_title, openBoardFillIn)
                rv.setOnClickFillInIntent(R.id.widget_section_right, openBoardFillIn)
                rv
            }

            is WidgetListRow.TaskCard -> {
                val task = row.task
                val rv = RemoteViews(context.packageName, R.layout.widget_schedule_task_item)
                val isQuickListItem = TaskWidgetDataStore.isQuickListType(task.boardType)
                val isInteractiveList = TaskWidgetDataStore.isInteractiveListType(task.boardType)
                val hasPriority = TaskWidgetDataStore.hasTaskPriority(task)
                val priorityColor = TaskWidgetDataStore.resolveTaskPriorityColor(task, palette)
                val boardColor = TaskWidgetDataStore.resolveTaskBoardColor(task, palette)
                // Light priority-colored card background when priority is set, neutral cardBg otherwise
                val cardBgColor = TaskWidgetDataStore.resolvePriorityTintedCardBg(task, palette)

                rv.setInt(R.id.widget_task_card_bg, "setColorFilter", cardBgColor)
                // Left vertical stripe reflects priority color (neutral gray when no priority)
                rv.setInt(R.id.widget_task_accent_bar, "setColorFilter", priorityColor)

                // Checkbox circle uses priority color when priority is set, neutral gray otherwise (green check when completed)
                if (task.completed) {
                    rv.setViewVisibility(R.id.widget_task_check_ring, View.GONE)
                    rv.setViewVisibility(R.id.widget_task_check_fill, View.VISIBLE)
                    rv.setViewVisibility(R.id.widget_task_check_mark, View.VISIBLE)
                    rv.setInt(R.id.widget_task_check_fill, "setColorFilter", palette.successColor)
                } else {
                    rv.setViewVisibility(R.id.widget_task_check_ring, View.VISIBLE)
                    rv.setViewVisibility(R.id.widget_task_check_fill, View.GONE)
                    rv.setViewVisibility(R.id.widget_task_check_mark, View.GONE)
                    val circleColor = if (hasPriority) {
                        priorityColor
                    } else {
                        TaskWidgetDataStore.blendAlpha(palette.textSecondary, 0.72f)
                    }
                    rv.setInt(R.id.widget_task_check_ring, "setColorFilter", circleColor)
                }

                // Task title with strikethrough when completed
                rv.setTextViewText(R.id.widget_task_title, task.title)
                if (task.completed) {
                    rv.setTextColor(R.id.widget_task_title, palette.textMuted)
                    rv.setInt(
                        R.id.widget_task_title,
                        "setPaintFlags",
                        Paint.STRIKE_THRU_TEXT_FLAG or Paint.ANTI_ALIAS_FLAG
                    )
                } else {
                    rv.setTextColor(R.id.widget_task_title, palette.textPrimary)
                    rv.setInt(R.id.widget_task_title, "setPaintFlags", Paint.ANTI_ALIAS_FLAG)
                }

                // Right pill badge (Time, Price, Habit Streak): clean neutral pill
                val badge = task.badgeText.ifBlank { task.timeLabel }
                if (badge.isNotBlank()) {
                    rv.setViewVisibility(R.id.widget_task_badge_wrap, View.VISIBLE)
                    rv.setTextViewText(R.id.widget_task_badge_text, badge)
                    rv.setInt(R.id.widget_task_badge_bg, "setColorFilter", palette.pillBg)
                    rv.setTextColor(
                        R.id.widget_task_badge_text,
                        if (task.completed) palette.textMuted else palette.textPrimary
                    )
                } else {
                    rv.setViewVisibility(R.id.widget_task_badge_wrap, View.GONE)
                }

                // Subtitle metadata + Board-colored Badge Pill
                val fullMeta = task.metaText.ifBlank { task.boardName }
                val boardLabel = task.boardName.trim()
                val suffixDot = " • $boardLabel"
                val prefixMeta = when {
                    boardLabel.isNotEmpty() && fullMeta.endsWith(suffixDot) -> fullMeta.removeSuffix(suffixDot).trim()
                    boardLabel.isNotEmpty() && fullMeta.equals(boardLabel, ignoreCase = true) -> ""
                    else -> fullMeta
                }

                if (isSpecificBoard) {
                    // When pinned to a specific board/list, omit redundant board badge pill;
                    // hide entire sub-row if there's no extra metadata (clean compact rows for Quick Lists!)
                    rv.setViewVisibility(R.id.widget_task_board_badge_wrap, View.GONE)
                    if (!isQuickListItem && prefixMeta.isNotEmpty()) {
                        rv.setViewVisibility(R.id.widget_task_sub_row, View.VISIBLE)
                        rv.setViewVisibility(R.id.widget_task_meta, View.VISIBLE)
                        rv.setTextViewText(R.id.widget_task_meta, prefixMeta)
                        rv.setTextColor(R.id.widget_task_meta, palette.textSecondary)
                    } else {
                        rv.setViewVisibility(R.id.widget_task_sub_row, View.GONE)
                    }
                } else {
                    rv.setViewVisibility(R.id.widget_task_sub_row, View.VISIBLE)
                    if (boardLabel.isNotEmpty()) {
                        if (prefixMeta.isNotEmpty()) {
                            rv.setViewVisibility(R.id.widget_task_meta, View.VISIBLE)
                            rv.setTextViewText(R.id.widget_task_meta, prefixMeta)
                            rv.setTextColor(R.id.widget_task_meta, palette.textSecondary)
                        } else {
                            rv.setViewVisibility(R.id.widget_task_meta, View.GONE)
                        }
                        rv.setViewVisibility(R.id.widget_task_board_badge_wrap, View.VISIBLE)
                        rv.setTextViewText(R.id.widget_task_board_badge_text, boardLabel)
                        rv.setInt(
                            R.id.widget_task_board_badge_bg,
                            "setColorFilter",
                            TaskWidgetDataStore.resolveBoardBadgeBgColor(boardColor, palette)
                        )
                        rv.setTextColor(
                            R.id.widget_task_board_badge_text,
                            TaskWidgetDataStore.resolveBoardBadgeTextColor(boardColor, palette)
                        )
                    } else {
                        rv.setViewVisibility(R.id.widget_task_board_badge_wrap, View.GONE)
                        rv.setViewVisibility(R.id.widget_task_meta, View.VISIBLE)
                        rv.setTextViewText(R.id.widget_task_meta, fullMeta)
                        rv.setTextColor(R.id.widget_task_meta, palette.textSecondary)
                    }
                }

                // Inline Delete button (✕): enabled for Quick List items and when viewing any specific interactive list board!
                val showDeleteButton = isQuickListItem || (isSpecificBoard && isInteractiveList)
                if (showDeleteButton) {
                    rv.setViewVisibility(R.id.widget_task_delete_btn, View.VISIBLE)
                    rv.setTextColor(R.id.widget_task_delete_icon, palette.textMuted)
                    rv.setContentDescription(
                        R.id.widget_task_delete_btn,
                        TaskTranslations.t(context, "delete_item_desc", snapshot.language)
                    )
                    val deleteFillIn = Intent().apply {
                        data = android.net.Uri.parse("taskcalendar://widget/delete/${task.id}")
                        putExtra(TaskWidgetActionReceiver.EXTRA_WIDGET_ACTION, TaskWidgetActionReceiver.ACTION_WIDGET_DELETE_TASK)
                        putExtra(TaskWidgetActionReceiver.EXTRA_TASK_ID, task.id)
                    }
                    rv.setOnClickFillInIntent(R.id.widget_task_delete_btn, deleteFillIn)
                } else {
                    rv.setViewVisibility(R.id.widget_task_delete_btn, View.GONE)
                }

                // Fill-in intent 1: Tapping the checkbox toggles completion directly on the widget without opening the app!
                val toggleFillIn = Intent().apply {
                    data = android.net.Uri.parse("taskcalendar://widget/toggle/${task.id}")
                    putExtra(TaskWidgetActionReceiver.EXTRA_WIDGET_ACTION, TaskWidgetActionReceiver.ACTION_WIDGET_TOGGLE_TASK)
                    putExtra(TaskWidgetActionReceiver.EXTRA_TASK_ID, task.id)
                }
                rv.setOnClickFillInIntent(R.id.widget_task_check_btn, toggleFillIn)

                // Fill-in intent 2: Tapping the task title/body or right badge opens the task (or Quick List board) in the app!
                val openFillIn = Intent().apply {
                    data = android.net.Uri.parse("taskcalendar://widget/open/${task.id}")
                    putExtra(TaskWidgetActionReceiver.EXTRA_WIDGET_ACTION, TaskWidgetActionReceiver.ACTION_WIDGET_LAUNCH_APP)
                    putExtra(
                        TaskWidgetActionReceiver.EXTRA_LAUNCH_TYPE,
                        if (isQuickListItem) "open_board" else "open_task"
                    )
                    putExtra(TaskWidgetActionReceiver.EXTRA_TASK_ID, task.id)
                    putExtra(TaskWidgetActionReceiver.EXTRA_BOARD_ID, task.boardId)
                    putExtra(TaskWidgetActionReceiver.EXTRA_DATE_KEY, task.dateKey)
                }
                rv.setOnClickFillInIntent(R.id.widget_task_body, openFillIn)
                rv.setOnClickFillInIntent(R.id.widget_task_badge_wrap, openFillIn)

                rv
            }
        }
    }
}
