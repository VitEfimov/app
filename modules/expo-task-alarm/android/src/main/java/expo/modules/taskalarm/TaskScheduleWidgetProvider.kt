package expo.modules.taskalarm

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.RemoteViews
import java.util.Locale

class TaskScheduleWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateScheduleWidget(context, appWidgetManager, appWidgetId)
        }
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        val editor = context.getSharedPreferences(TaskWidgetDataStore.PREFS_NAME, Context.MODE_PRIVATE).edit()
        for (appWidgetId in appWidgetIds) {
            editor.remove("${TaskWidgetDataStore.KEY_FILTER_MODE}_$appWidgetId")
        }
        editor.apply()
    }

    companion object {
        private fun immutableFlags(): Int {
            var flags = PendingIntent.FLAG_UPDATE_CURRENT
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags = flags or PendingIntent.FLAG_IMMUTABLE
            }
            return flags
        }

        private fun mutableTemplateFlags(): Int {
            var flags = PendingIntent.FLAG_UPDATE_CURRENT
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                flags = flags or PendingIntent.FLAG_MUTABLE
            }
            return flags
        }

        fun updateScheduleWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val snapshot = TaskWidgetDataStore.loadSnapshot(context)
            val palette = TaskWidgetDataStore.resolvePalette(context, snapshot)
            val filter = TaskWidgetDataStore.getScheduleFilter(context, appWidgetId)
            val selectedBoard = TaskWidgetDataStore.resolveSelectedBoard(snapshot, filter)
            val effectiveAccent = if (selectedBoard != null) {
                TaskWidgetDataStore.parseColorSafe(selectedBoard.accentHex, palette.accentColor)
            } else {
                palette.accentColor
            }

            val views = RemoteViews(context.packageName, R.layout.widget_schedule)

            // Apply dynamic app theme colors while preserving 24dp/16dp rounded corners
            views.setInt(R.id.widget_schedule_bg, "setColorFilter", palette.surfaceBg)
            views.setInt(R.id.widget_schedule_header_bg, "setColorFilter", palette.headerBg)
            views.setInt(R.id.widget_schedule_filter_bg, "setColorFilter", palette.pillBg)
            views.setInt(R.id.widget_schedule_voice_bg, "setColorFilter", palette.pillBg)
            views.setInt(R.id.widget_schedule_voice_icon, "setColorFilter", palette.textPrimary)
            views.setInt(R.id.widget_schedule_add_bg, "setColorFilter", effectiveAccent)
            views.setInt(
                R.id.widget_schedule_empty_badge_bg,
                "setColorFilter",
                TaskWidgetDataStore.blendAlpha(palette.successColor, 0.18f)
            )

            // Header typography & summary
            val lang = snapshot.language
            val dayHeader = if (selectedBoard != null && TaskWidgetDataStore.isQuickListType(selectedBoard.type)) {
                TaskTranslations.t(context, "quick_list_upper", lang)
            } else {
                TaskWidgetDataStore.formatShortHeaderDate(snapshot.todayKey, lang)
            }
            views.setTextViewText(R.id.widget_schedule_day_label, dayHeader)
            views.setTextColor(R.id.widget_schedule_day_label, effectiveAccent)

            val headerTitle = when {
                selectedBoard != null -> selectedBoard.name
                filter == "TODAY" -> TaskTranslations.t(context, "todays_focus", lang)
                filter == "LISTS" -> TaskTranslations.t(context, "specialized_lists", lang)
                filter == "HABITS" -> TaskTranslations.t(context, "daily_habits", lang)
                else -> TaskTranslations.t(context, "schedule_and_tasks", lang)
            }
            views.setTextViewText(R.id.widget_schedule_title, headerTitle)
            views.setTextColor(R.id.widget_schedule_title, palette.textPrimary)

            val summaryParts = ArrayList<String>()
            if (selectedBoard != null) {
                val bTasks = snapshot.tasks.filter { it.boardId == selectedBoard.id }
                val activeCount = bTasks.count { !it.completed }
                val doneCount = bTasks.count { it.completed }
                when (selectedBoard.type.lowercase(Locale.US)) {
                    "simple_list", "quick_list" -> {
                        if (activeCount > 0) {
                            summaryParts.add(TaskTranslations.formatCount(context, activeCount, "left", lang))
                        } else if (bTasks.isEmpty()) {
                            summaryParts.add(TaskTranslations.formatItemsCount(context, 0, lang))
                        } else {
                            summaryParts.add(TaskTranslations.t(context, "all_done", lang))
                        }
                        if (doneCount > 0) {
                            summaryParts.add(TaskTranslations.formatCount(context, doneCount, "done", lang))
                        }
                    }
                    "grocery", "shopping", "expenses" -> {
                        val remainingSum = bTasks.filter { !it.completed }.sumOf { it.priceTotal }
                        if (remainingSum > 0.0) {
                            summaryParts.add(String.format(Locale.US, "%s%.2f", snapshot.currencySymbol, remainingSum))
                        }
                        summaryParts.add(TaskTranslations.formatCount(context, activeCount, "left", lang))
                    }
                    "packing" -> {
                        summaryParts.add("$doneCount/${bTasks.size} ${TaskTranslations.t(context, "packed", lang)}")
                    }
                    "habits" -> {
                        summaryParts.add("$doneCount/${bTasks.size} ${TaskTranslations.t(context, "today_lower", lang)}")
                        if (snapshot.bestHabitStreak > 0) {
                            summaryParts.add("🔥 ${snapshot.bestHabitStreak}${TaskTranslations.t(context, "day_short", lang)}")
                        }
                    }
                    else -> {
                        val bDueToday = bTasks.count { !it.completed && it.dateKey == snapshot.todayKey }
                        val bOverdue = bTasks.count { !it.completed && it.dateKey.isNotEmpty() && it.dateKey < snapshot.todayKey }
                        if (bDueToday > 0 || bOverdue == 0) {
                            summaryParts.add(TaskTranslations.formatCount(context, bDueToday, "due_today", lang))
                        }
                        if (bOverdue > 0) {
                            summaryParts.add(TaskTranslations.formatCount(context, bOverdue, "overdue", lang))
                        } else if (activeCount > bDueToday) {
                            summaryParts.add(TaskTranslations.formatItemsCount(context, activeCount, lang))
                        }
                    }
                }
            } else {
                summaryParts.add(TaskTranslations.formatCount(context, snapshot.dueTodayCount, "due_today", lang))
                if (snapshot.overdueCount > 0) {
                    summaryParts.add(TaskTranslations.formatCount(context, snapshot.overdueCount, "overdue", lang))
                } else if (snapshot.completedTodayCount > 0) {
                    summaryParts.add(TaskTranslations.formatCount(context, snapshot.completedTodayCount, "done", lang))
                }
                if (snapshot.bestHabitStreak > 0) {
                    summaryParts.add("🔥 ${snapshot.bestHabitStreak}${TaskTranslations.t(context, "day_short", lang)}")
                }
            }
            views.setTextViewText(R.id.widget_schedule_subtitle, summaryParts.joinToString(" • "))
            views.setTextColor(R.id.widget_schedule_subtitle, palette.textSecondary)

            val filterDisplay = when {
                selectedBoard != null -> {
                    val shortName = if (selectedBoard.name.length > 10) {
                        selectedBoard.name.take(9) + "…"
                    } else {
                        selectedBoard.name
                    }
                    "$shortName ▾"
                }
                filter == "TODAY" -> TaskTranslations.t(context, "filter_today", lang)
                filter == "LISTS" -> TaskTranslations.t(context, "filter_lists", lang)
                filter == "HABITS" -> TaskTranslations.t(context, "filter_habits", lang)
                else -> TaskTranslations.t(context, "filter_all", lang)
            }
            views.setTextViewText(R.id.widget_schedule_filter_text, filterDisplay)
            views.setTextColor(R.id.widget_schedule_filter_text, palette.textPrimary)
            views.setContentDescription(R.id.widget_schedule_filter_btn, filterDisplay)
            views.setContentDescription(R.id.widget_schedule_voice_btn, TaskTranslations.t(context, "voice_add_btn", lang))
            views.setContentDescription(R.id.widget_schedule_add_btn, TaskTranslations.t(context, "add_task_btn", lang))

            views.setTextViewText(R.id.widget_schedule_empty_title, TaskTranslations.t(context, "all_caught_up", lang))
            views.setTextViewText(R.id.widget_schedule_empty_subtitle, TaskTranslations.t(context, "empty_schedule_sub", lang))
            views.setTextColor(R.id.widget_schedule_empty_title, palette.textPrimary)
            views.setTextColor(R.id.widget_schedule_empty_subtitle, palette.textMuted)

            // 1. Header card, labels & empty state tap -> Open Board view in app (directly on selected board if pinned)
            val openBoardIntent = Intent(context, TaskWidgetActionReceiver::class.java).apply {
                action = TaskWidgetActionReceiver.ACTION_WIDGET_LAUNCH_APP
                putExtra(TaskWidgetActionReceiver.EXTRA_LAUNCH_TYPE, "open_board")
                putExtra(TaskWidgetActionReceiver.EXTRA_DATE_KEY, snapshot.todayKey)
                if (selectedBoard != null) {
                    putExtra(TaskWidgetActionReceiver.EXTRA_BOARD_ID, selectedBoard.id)
                }
            }
            val openBoardPending = PendingIntent.getBroadcast(context, 71000 + appWidgetId, openBoardIntent, immutableFlags())
            views.setOnClickPendingIntent(R.id.widget_schedule_header_bg, openBoardPending)
            views.setOnClickPendingIntent(R.id.widget_schedule_header_left, openBoardPending)
            views.setOnClickPendingIntent(R.id.widget_schedule_day_label, openBoardPending)
            views.setOnClickPendingIntent(R.id.widget_schedule_title, openBoardPending)
            views.setOnClickPendingIntent(R.id.widget_schedule_subtitle, openBoardPending)
            views.setOnClickPendingIntent(R.id.widget_schedule_empty, openBoardPending)

            // 2. Filter pill tap -> Launch floating WidgetBoardPickerActivity to choose Smart Views or any specific Board/List!
            val pickerIntent = Intent(context, WidgetBoardPickerActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
            }
            views.setOnClickPendingIntent(
                R.id.widget_schedule_filter_btn,
                PendingIntent.getActivity(context, 72000 + appWidgetId, pickerIntent, immutableFlags())
            )

            // 3a. Voice Mic Button -> Launch WidgetQuickAddActivity with auto-listening voice dictation!
            val voiceAddIntent = Intent(context, WidgetQuickAddActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(TaskWidgetActionReceiver.EXTRA_START_VOICE, true)
                if (selectedBoard != null) {
                    putExtra(TaskWidgetActionReceiver.EXTRA_BOARD_ID, selectedBoard.id)
                    putExtra(TaskWidgetActionReceiver.EXTRA_BOARD_NAME, selectedBoard.name)
                    putExtra(TaskWidgetActionReceiver.EXTRA_BOARD_TYPE, selectedBoard.type)
                }
            }
            views.setOnClickPendingIntent(
                R.id.widget_schedule_voice_btn,
                PendingIntent.getActivity(context, 75000 + appWidgetId, voiceAddIntent, immutableFlags())
            )

            // 3b. Quick Add + FAB tap -> Launch floating WidgetQuickAddActivity pre-targeted to selected board/list!
            // Intentionally omit EXTRA_DATE_KEY so WidgetQuickAddActivity always uses live today's date even after midnight.
            val addTaskIntent = Intent(context, WidgetQuickAddActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                if (selectedBoard != null) {
                    putExtra(TaskWidgetActionReceiver.EXTRA_BOARD_ID, selectedBoard.id)
                    putExtra(TaskWidgetActionReceiver.EXTRA_BOARD_NAME, selectedBoard.name)
                    putExtra(TaskWidgetActionReceiver.EXTRA_BOARD_TYPE, selectedBoard.type)
                }
            }
            views.setOnClickPendingIntent(
                R.id.widget_schedule_add_btn,
                PendingIntent.getActivity(context, 73000 + appWidgetId, addTaskIntent, immutableFlags())
            )

            // 4. Bind Scrollable ListView Adapter & PendingIntent Template
            val serviceIntent = Intent(context, TaskWidgetRemoteViewsService::class.java).apply {
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
                data = Uri.parse(toUri(Intent.URI_INTENT_SCHEME))
            }
            views.setRemoteAdapter(R.id.widget_schedule_list, serviceIntent)
            views.setEmptyView(R.id.widget_schedule_list, R.id.widget_schedule_empty)

            val listTemplateIntent = Intent(context, TaskWidgetActionReceiver::class.java).apply {
                action = TaskWidgetActionReceiver.ACTION_WIDGET_TOGGLE_TASK
            }
            val listPendingTemplate = PendingIntent.getBroadcast(
                context,
                74000 + appWidgetId,
                listTemplateIntent,
                mutableTemplateFlags()
            )
            views.setPendingIntentTemplate(R.id.widget_schedule_list, listPendingTemplate)

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
