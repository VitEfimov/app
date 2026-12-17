package expo.modules.taskalarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

class AlarmActionReceiver : BroadcastReceiver() {

    companion object {
        fun postSilentPersistentReminder(
            context: Context,
            notificationId: Int,
            taskName: String,
            taskId: String,
            boardName: String? = null
        ) {
            val lang = TaskTranslations.getSavedLanguage(context)
            val channelId = "task_persistent_silent_channel_v2"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? android.app.NotificationManager
                if (nm != null && nm.getNotificationChannel(channelId) == null) {
                    val channel = android.app.NotificationChannel(
                        channelId,
                        TaskTranslations.t(context, "channel_persistent", lang),
                        android.app.NotificationManager.IMPORTANCE_DEFAULT
                    ).apply {
                        description = TaskTranslations.t(context, "channel_persistent_desc", lang)
                        setSound(null, null)
                        enableVibration(false)
                        lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                    }
                    nm.createNotificationChannel(channel)
                }
            }

            var iconResId = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
            if (iconResId == 0) {
                iconResId = context.resources.getIdentifier("ic_launcher", "mipmap", context.packageName)
            }

            val launchIntent = if (taskId.isNotEmpty()) {
                val safeTaskId = Uri.encode(taskId)
                Intent(Intent.ACTION_VIEW, Uri.parse("taskcalendar://board?editTaskId=$safeTaskId")).apply {
                    setPackage(context.packageName)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                }
            } else {
                context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                }
            }

            val persistentTag = if (taskId.isNotEmpty()) "task_persist_$taskId" else null
            val persistentId = if (taskId.isNotEmpty()) ("persist_$taskId").hashCode() else notificationId

            val contentPendingIntent = PendingIntent.getActivity(
                context,
                persistentId + 5000,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val dismissIntent = Intent(context, AlarmActionReceiver::class.java).apply {
                action = "DISMISS_PERSISTENT"
                putExtra("requestCode", persistentId)
                if (persistentTag != null) {
                    putExtra("persistentTag", persistentTag)
                }
            }
            val dismissPendingIntent = PendingIntent.getBroadcast(
                context,
                persistentId + 6000,
                dismissIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val title = boardName?.trim()?.takeIf { it.isNotEmpty() }
                ?: TaskTranslations.t(context, "task_reminder", lang)

            val dismissAction = NotificationCompat.Action.Builder(
                0,
                TaskTranslations.t(context, "dismiss", lang),
                dismissPendingIntent
            )
                .setAuthenticationRequired(false)
                .setShowsUserInterface(false)
                .build()

            val notification = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(iconResId)
                .setContentTitle(title)
                .setContentText(taskName)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setContentIntent(contentPendingIntent)
                .setOngoing(true)
                .setAutoCancel(false)
                .setSound(null)
                .setVibrate(null)
                .addAction(dismissAction)
                .build()

            notification.flags = notification.flags or
                android.app.Notification.FLAG_ONGOING_EVENT or
                android.app.Notification.FLAG_NO_CLEAR

            try {
                if (persistentTag != null) {
                    NotificationManagerCompat.from(context).notify(persistentTag, persistentId, notification)
                } else {
                    NotificationManagerCompat.from(context).notify(persistentId, notification)
                }
            } catch (e: SecurityException) {
                e.printStackTrace()
            }
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        val notificationId = intent.getIntExtra("requestCode", 0)
        val keepAllDay = intent.getBooleanExtra("keepNotificationAllDay", false)
        val taskId = intent.getStringExtra("taskId") ?: ""
        val taskName = intent.getStringExtra("taskName") ?: "Task"
        val boardName = intent.getStringExtra("boardName")?.trim().orEmpty()
        val channelId = intent.getStringExtra("channelId") ?: "task_alarm_channel"
        val presentationStyle = intent.getStringExtra("presentationStyle") ?: "fullscreen"
        val soundName = intent.getStringExtra("soundName")

        // Stop continuous alarm sound playback, release focus, and close lockscreen AlarmActivity if visible
        AlarmAudioManager.stopAlarmSound(context)
        if (action == "STOP_ALARM" || action == "SNOOZE_ALARM") {
            AlarmActivity.finishIfActive(notificationId)
        }

        if (action == "STOP_ALARM") {
            // Cancel the ringing alarm notification first so it transitions cleanly
            NotificationManagerCompat.from(context).cancel(notificationId)
            if (keepAllDay) {
                // Keep notification all day: pin a silent ongoing notification in the shade until completed/dismissed
                postSilentPersistentReminder(context, notificationId, taskName, taskId, boardName)
            }
            return
        }

        if (action == "DISMISS_PERSISTENT") {
            val persistentTag = intent.getStringExtra("persistentTag")
            if (!persistentTag.isNullOrEmpty()) {
                NotificationManagerCompat.from(context).cancel(persistentTag, notificationId)
            } else {
                NotificationManagerCompat.from(context).cancel(notificationId)
            }
            return
        }

        // Snooze always dismisses current notification and schedules 5-min snooze
        NotificationManagerCompat.from(context).cancel(notificationId)

        if (action == "SNOOZE_ALARM") {
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val snoozeIntent = Intent(context, TaskAlarmReceiver::class.java).apply {
                putExtra("taskId", taskId)
                putExtra("taskName", taskName)
                putExtra("boardName", boardName)
                putExtra("channelId", channelId)
                putExtra("requestCode", notificationId)
                putExtra("presentationStyle", presentationStyle)
                putExtra("keepNotificationAllDay", keepAllDay)
                putExtra("soundName", soundName)
            }
            
            val pendingIntent = PendingIntent.getBroadcast(
                context,
                notificationId,
                snoozeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            
            val triggerTime = System.currentTimeMillis() + 5 * 60 * 1000 // 5 minutes
            
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    if (alarmManager.canScheduleExactAlarms()) {
                        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
                    } else {
                        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
                    }
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
                } else {
                    alarmManager.setExact(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
                }
            } catch (e: Exception) {
                try {
                    alarmManager.set(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
                } catch (e2: Exception) {
                    e2.printStackTrace()
                }
            }
        }
    }
}
