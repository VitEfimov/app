package expo.modules.taskalarm

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.os.Build
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

class TaskAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val lang = TaskTranslations.getSavedLanguage(context)
        val taskName = intent.getStringExtra("taskName") ?: TaskTranslations.t(context, "task_alarm", lang)
        val boardName = intent.getStringExtra("boardName")?.trim().orEmpty()
        val channelId = intent.getStringExtra("channelId") ?: "task_alarm_channel"
        val requestCode = intent.getIntExtra("requestCode", 0)
        val taskId = intent.getStringExtra("taskId") ?: ""
        val presentationStyle = intent.getStringExtra("presentationStyle") ?: "fullscreen"
        val keepNotificationAllDay = intent.getBooleanExtra("keepNotificationAllDay", false)
        val soundName = intent.getStringExtra("soundName")

        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val wakeLock = powerManager?.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
            "expo:taskalarm:receiver"
        )
        try {
            wakeLock?.acquire(10000)
        } catch (e: Exception) {}

        val keyguardManager = context.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
        val isInteractive = powerManager?.isInteractive ?: false
        val isLocked = keyguardManager?.isKeyguardLocked ?: false

        // Locked screen (or screen off) -> full screen; active/unlocked phone -> popup banner
        val isFullScreenMode = !isInteractive || isLocked
        val isCar = CarUtils.shouldMuteForCar(context)
        val isVibeOff = channelId.contains("_vib0_")
        // Dedicated high-importance ringing channel with null channel sound so AlarmAudioManager MediaPlayer
        // plays continuous looping alarm audio (never cut off after 1 play on Android 14+) with zero double-sound.
        val activeChannelId = when {
            isCar -> "task_car_silent_channel_v1"
            isVibeOff -> "task_alarm_ringing_vib0_v19"
            else -> "task_alarm_ringing_v19"
        }

        // Wake intent
        val alarmIntent = Intent(context, AlarmActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("taskId", taskId)
            putExtra("taskName", taskName)
            putExtra("boardName", boardName)
            putExtra("channelId", channelId)
            putExtra("requestCode", requestCode)
            putExtra("isCar", isCar)
            putExtra("presentationStyle", presentationStyle)
            putExtra("keepNotificationAllDay", keepNotificationAllDay)
            putExtra("soundName", soundName)
        }

        val fullScreenPendingIntent = PendingIntent.getActivity(
            context,
            requestCode,
            alarmIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // Find the generic notification icon or fallback to default
        var iconResId = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
        if (iconResId == 0) {
            iconResId = context.resources.getIdentifier("ic_launcher", "mipmap", context.packageName)
        }

        val stopIntent = Intent(context, AlarmActionReceiver::class.java).apply {
            action = "STOP_ALARM"
            putExtra("requestCode", requestCode)
            putExtra("taskId", taskId)
            putExtra("taskName", taskName)
            putExtra("boardName", boardName)
            putExtra("channelId", channelId)
            putExtra("keepNotificationAllDay", keepNotificationAllDay)
        }
        val stopPendingIntent = PendingIntent.getBroadcast(context, requestCode + 1000, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

        val snoozeIntent = Intent(context, AlarmActionReceiver::class.java).apply {
            action = "SNOOZE_ALARM"
            putExtra("requestCode", requestCode)
            putExtra("taskId", taskId)
            putExtra("taskName", taskName)
            putExtra("boardName", boardName)
            putExtra("channelId", channelId)
            putExtra("presentationStyle", presentationStyle)
            putExtra("keepNotificationAllDay", keepNotificationAllDay)
            putExtra("soundName", soundName)
        }
        val snoozePendingIntent = PendingIntent.getBroadcast(context, requestCode + 2000, snoozeIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            val existingChannel = nm?.getNotificationChannel(activeChannelId)
            if (nm != null && existingChannel == null) {
                val ringingChannel = NotificationChannel(
                    activeChannelId,
                    if (isCar) TaskTranslations.t(context, "channel_car_silent", lang) else TaskTranslations.t(context, "channel_task_alarms", lang),
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = if (isCar) TaskTranslations.t(context, "channel_car_silent_desc", lang) else TaskTranslations.t(context, "channel_task_alarms_desc", lang)
                    setSound(null, null)
                    if (isCar) {
                        enableVibration(false)
                    } else {
                        enableVibration(!isVibeOff)
                        setBypassDnd(true)
                    }
                    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                }
                nm.createNotificationChannel(ringingChannel)
            }
        }

        val snoozeAction = NotificationCompat.Action.Builder(
            0,
            TaskTranslations.t(context, "snooze", lang),
            snoozePendingIntent
        )
            .setAuthenticationRequired(false)
            .setShowsUserInterface(false)
            .build()

        val stopAction = NotificationCompat.Action.Builder(
            0,
            TaskTranslations.t(context, "stop", lang),
            stopPendingIntent
        )
            .setAuthenticationRequired(false)
            .setShowsUserInterface(false)
            .build()

        val notificationTitle = boardName.ifBlank { TaskTranslations.t(context, "task_alarm", lang) }
        val notificationBuilder = NotificationCompat.Builder(context, activeChannelId)
            .setSmallIcon(iconResId)
            .setContentTitle(notificationTitle)
            .setContentText(taskName)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(fullScreenPendingIntent)
            .setDeleteIntent(stopPendingIntent)
            .setOngoing(true)
            .setAutoCancel(false)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setSound(null)
            .addAction(snoozeAction)
            .addAction(stopAction)

        if (isCar || isVibeOff) {
            notificationBuilder.setVibrate(null)
        } else {
            notificationBuilder.setDefaults(Notification.DEFAULT_VIBRATE or Notification.DEFAULT_LIGHTS)
        }

        if (isFullScreenMode) {
            notificationBuilder.setFullScreenIntent(fullScreenPendingIntent, true)
        }

        val notification = notificationBuilder.build()

        if (!isCar) {
            // Single-stream continuous looping alarm audio on USAGE_ALARM with AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
            // so Amazon Music / YouTube duck and alarm loops reliably until Stop/Snooze even when keepNotificationAllDay is on.
            AlarmAudioManager.startAlarmSound(context, soundName)
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                val beforeSuffixRegex = TaskTranslations.BEFORE_SUFFIX_REGEX
                if (nm != null) {
                    for (sbn in nm.activeNotifications) {
                        val activeTag = sbn.tag ?: ""
                        // Temporarily replace any existing persistent notification for THIS same task while alarm rings;
                        // AlarmActionReceiver will re-post it cleanly as soon as Stop is pressed.
                        if (activeTag.startsWith("task_persist_")) {
                            if (taskId.isNotEmpty() && activeTag == "task_persist_$taskId") {
                                NotificationManagerCompat.from(context).cancel(sbn.tag, sbn.id)
                            }
                            continue
                        }
                        val activeText = NotificationCompat.getContentText(sbn.notification)?.toString()?.trim() ?: ""
                        val activeBaseText = activeText.replace(beforeSuffixRegex, "").trim()
                        val matchesTaskId = taskId.isNotEmpty() && (activeTag == "task_exact_$taskId" || (activeTag.startsWith("task_offset_") && activeTag.endsWith("_$taskId")) || (activeTag.startsWith("task_esc_") && activeTag.endsWith("_$taskId")))
                        val matchesTaskName = taskName.isNotEmpty() && activeBaseText.equals(taskName.trim(), ignoreCase = true) && beforeSuffixRegex.containsMatchIn(activeText)
                        if (matchesTaskId || matchesTaskName) {
                            NotificationManagerCompat.from(context).cancel(sbn.tag, sbn.id)
                        }
                    }
                }
            }
            NotificationManagerCompat.from(context).notify(requestCode, notification)
        } catch (e: SecurityException) {
            e.printStackTrace()
        }

        if (isFullScreenMode) {
            try {
                alarmIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                context.startActivity(alarmIntent)
            } catch (e: Exception) {
                try {
                    fullScreenPendingIntent.send()
                } catch (e2: Exception) {
                    e2.printStackTrace()
                }
            }
        }
    }
}
