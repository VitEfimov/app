package expo.modules.taskalarm

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import android.app.PendingIntent
import android.app.AlarmManager
import androidx.core.app.NotificationManagerCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import android.content.Intent
import android.net.Uri
import java.lang.ref.WeakReference

class AlarmActivity : Activity() {

    private var activeRequestCode: Int = 0

    companion object {
        @Volatile
        private var currentInstance: WeakReference<AlarmActivity>? = null

        fun finishIfActive(requestCode: Int = -1) {
            val inst = currentInstance?.get() ?: return
            if (requestCode == -1 || inst.activeRequestCode == requestCode) {
                inst.runOnUiThread {
                    if (!inst.isFinishing && !inst.isDestroyed) {
                        inst.finish()
                    }
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Wake screen and display directly OVER the lock screen WITHOUT requesting keyguard unlock
        // (matching Google Clock / native Android alarm behavior so Stop & Snooze work with zero unlock).
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }
        @Suppress("DEPRECATION")
        window.addFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        )

        val layoutId = resources.getIdentifier("activity_alarm", "layout", packageName)
        setContentView(layoutId)
        window?.decorView?.filterTouchesWhenObscured = true

        val lang = TaskTranslations.getSavedLanguage(this)
        val locale = TaskTranslations.getLocale(lang)
        val rawTaskName = intent.getStringExtra("taskName") ?: TaskTranslations.t(this, "untitled_task", lang)
        val taskName = rawTaskName.replace("\u0000", "").take(500)
        val boardName = (intent.getStringExtra("boardName") ?: "").replace("\u0000", "").trim().take(120)
        val channelId = intent.getStringExtra("channelId") ?: "task_alarm_channel"
        val requestCode = intent.getIntExtra("requestCode", 0)
        activeRequestCode = requestCode
        currentInstance = WeakReference(this)
        val rawTaskId = intent.getStringExtra("taskId") ?: ""
        val taskId = rawTaskId.replace(Regex("[^A-Za-z0-9_\\-]"), "").take(128)
        val keepAllDay = intent.getBooleanExtra("keepNotificationAllDay", false)
        val isCar = intent.getBooleanExtra("isCar", false)
        val soundName = intent.getStringExtra("soundName")

        // Ensure audio focus (AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK) is held while AlarmActivity is displayed;
        // audio itself is played by the v17 notification channel (or AlarmAudioManager fallback) to avoid double-sounding.
        if (!isCar) {
            AlarmAudioManager.requestAlarmFocus(this)
        }

        val titleId = resources.getIdentifier("alarm_title", "id", packageName)
        val nameId = resources.getIdentifier("alarm_task_name", "id", packageName)
        val dismissBtnId = resources.getIdentifier("alarm_dismiss_button", "id", packageName)
        val snoozeBtnId = resources.getIdentifier("alarm_snooze_button", "id", packageName)

        val titleView = findViewById<TextView>(titleId)
        titleView?.text = taskName
        
        val openTaskAction = {
            AlarmAudioManager.stopAlarmSound(this)
            NotificationManagerCompat.from(this).cancel(requestCode)
            if (keepAllDay) {
                AlarmActionReceiver.postSilentPersistentReminder(this, requestCode, taskName, taskId, boardName)
            }

            // Only ask to unlock when the user explicitly taps the task title to open the full app
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
                if (km?.isKeyguardLocked == true) {
                    km.requestDismissKeyguard(this, null)
                }
            }
            
            try {
                if (taskId.isNotEmpty()) {
                    val safeTaskId = Uri.encode(taskId)
                    val launchIntent = Intent(Intent.ACTION_VIEW, Uri.parse("taskcalendar://board?editTaskId=$safeTaskId")).apply {
                        setPackage(packageName)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                    }
                    startActivity(launchIntent)
                } else {
                    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                    }
                    if (launchIntent != null) {
                        startActivity(launchIntent)
                    }
                }
            } catch (e: Exception) {
                e.printStackTrace()
            }
            finish()
        }

        titleView?.setOnClickListener { openTaskAction() }
        
        val nameView = findViewById<TextView>(nameId)
        val dateFormat = SimpleDateFormat("EEE, MMM d • hh:mm a", locale)
        val currentDateTime = dateFormat.format(Date())
        nameView?.text = if (boardName.isNotEmpty()) "$boardName • $currentDateTime" else currentDateTime
        nameView?.setOnClickListener { openTaskAction() }

        findViewById<android.view.View>(android.R.id.content)?.setOnClickListener { openTaskAction() }

        val dismissBtn = findViewById<Button>(dismissBtnId)
        dismissBtn?.text = TaskTranslations.t(this, "stop", lang)
        dismissBtn?.setOnClickListener {
            AlarmAudioManager.stopAlarmSound(this)
            NotificationManagerCompat.from(this).cancel(requestCode)
            if (keepAllDay) {
                AlarmActionReceiver.postSilentPersistentReminder(this, requestCode, taskName, taskId, boardName)
            }

            // Only ask to unlock when the user explicitly taps the task title to open the full app
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
                if (km?.isKeyguardLocked == true) {
                    km.requestDismissKeyguard(this, null)
                }
            }
            finish()
        }

        val snoozeBtn = findViewById<Button>(snoozeBtnId)
        snoozeBtn?.text = TaskTranslations.t(this, "snooze", lang)
        snoozeBtn?.setOnClickListener {
            AlarmAudioManager.stopAlarmSound(this)
            NotificationManagerCompat.from(this).cancel(requestCode)
            
            val alarmManager = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val snoozeIntent = Intent(this, TaskAlarmReceiver::class.java).apply {
                putExtra("taskId", taskId)
                putExtra("taskName", taskName)
                putExtra("boardName", boardName)
                putExtra("channelId", channelId)
                putExtra("requestCode", requestCode)
                putExtra("presentationStyle", intent.getStringExtra("presentationStyle") ?: "fullscreen")
                putExtra("keepNotificationAllDay", keepAllDay)
                putExtra("soundName", soundName)
            }
            val pendingIntent = PendingIntent.getBroadcast(
                this,
                requestCode,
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
            
            finish()
        }
    }

    override fun onDestroy() {
        if (currentInstance?.get() === this) {
            currentInstance = null
        }
        if (isFinishing) {
            AlarmAudioManager.stopAlarmSound(this)
        }
        super.onDestroy()
    }
}
