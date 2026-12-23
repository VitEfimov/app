const { withAndroidManifest, withAppBuildGradle, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const automotiveAppDescXml = `<?xml version="1.0" encoding="utf-8"?>
<automotiveApp>
    <uses name="template"/>
</automotiveApp>
`;

function createCarServiceKotlin(packageName) {
  return `package ${packageName}

import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.car.app.CarAppService
import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.Session
import androidx.car.app.SessionInfo
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.ItemList
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import androidx.car.app.validation.HostValidator
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class TaskFlowCarService : CarAppService() {
    companion object {
        private const val TAG = "TaskFlowCarService"

        @Volatile
        @JvmField
        var isCarConnected: Boolean = false

        internal fun recordCarError(context: Context?, where: String, err: Throwable) {
            try {
                Log.e(TAG, "Car error in $where", err)
                val ctx = context?.applicationContext ?: return
                val prefs = ctx.getSharedPreferences("taskflow_native_crashes", Context.MODE_PRIVATE)
                val existing = prefs.getString("logs", "[]") ?: "[]"
                val msg = ("AndroidAuto[$where]: " + (err.message ?: err.javaClass.simpleName))
                    .replace("\\\\", "\\\\\\\\")
                    .replace("\\"", "'")
                    .replace("\\n", " ")
                val stack = Log.getStackTraceString(err)
                    .take(1500)
                    .replace("\\\\", "\\\\\\\\")
                    .replace("\\"", "'")
                    .replace("\\n", "\\\\n")
                val entry = "{\\"timestamp\\":\\"" + System.currentTimeMillis() + "\\",\\"thread\\":\\"android_auto\\",\\"message\\":\\"$msg\\",\\"stack\\":\\"$stack\\"}"
                val updated = if (existing == "[]" || existing.isBlank()) "[$entry]" else existing.replace("]", ",$entry]")
                prefs.edit().putString("logs", updated).apply()
            } catch (ignored: Throwable) {}
        }
    }

    override fun createHostValidator(): HostValidator {
        return HostValidator.ALLOW_ALL_HOSTS_VALIDATOR
    }

    override fun onCreateSession(): Session {
        return createManagedSession()
    }

    override fun onCreateSession(sessionInfo: SessionInfo): Session {
        return createManagedSession()
    }

    private fun createManagedSession(): Session {
        isCarConnected = true
        val session = TaskFlowCarSession()
        try {
            session.lifecycle.addObserver(object : DefaultLifecycleObserver {
                override fun onCreate(owner: LifecycleOwner) {
                    isCarConnected = true
                }

                override fun onDestroy(owner: LifecycleOwner) {
                    isCarConnected = false
                }
            })
        } catch (err: Throwable) {
            recordCarError(applicationContext, "onCreateSession", err)
        }
        return session
    }

    override fun onDestroy() {
        isCarConnected = false
        super.onDestroy()
    }
}

class TaskFlowCarSession : Session() {
    override fun onCreateScreen(intent: Intent): Screen {
        return TaskFlowCarScreen(carContext)
    }
}

class TaskFlowCarScreen(carContext: CarContext) : Screen(carContext) {
    private fun sanitizeLine(raw: String, maxLen: Int): String {
        val cleaned = raw.replace(Regex("[\\\\r\\\\n\\\\t]+"), " ").trim()
        return if (cleaned.length > maxLen) cleaned.substring(0, maxLen - 1).trimEnd() + "…" else cleaned
    }

    private fun loadTodayAndOverdueRows(): List<Pair<String, String>> {
        val rows = mutableListOf<Pair<String, String>>()
        try {
            val prefs = carContext.getSharedPreferences("taskflow_widgets", Context.MODE_PRIVATE)
            val raw = prefs.getString("widget_snapshot_json", null) ?: return rows
            val root = JSONObject(raw)
            val todayKey = root.optString("todayKey", "").ifBlank {
                SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
            }
            val tasks = root.optJSONArray("tasks") ?: return rows

            val overdue = mutableListOf<Pair<String, String>>()
            val today = mutableListOf<Pair<String, String>>()
            val upcoming = mutableListOf<Pair<String, String>>()

            for (i in 0 until tasks.length()) {
                val t = tasks.optJSONObject(i) ?: continue
                if (t.optBoolean("completed", false)) continue
                val title = sanitizeLine(t.optString("title", ""), 80)
                if (title.isEmpty()) continue
                val dateKey = t.optString("dateKey", "")
                val timeLabel = sanitizeLine(t.optString("timeLabel", ""), 24)
                val boardName = sanitizeLine(t.optString("boardName", ""), 32)
                val metaParts = mutableListOf<String>()
                if (timeLabel.isNotEmpty()) metaParts.add(timeLabel)
                if (boardName.isNotEmpty()) metaParts.add(boardName)

                when {
                    dateKey.isNotEmpty() && dateKey < todayKey -> {
                        val sub = if (metaParts.isNotEmpty()) "Overdue · " + metaParts.joinToString(" · ") else "Overdue"
                        overdue.add(title to sanitizeLine(sub, 80))
                    }
                    dateKey == todayKey || dateKey.isEmpty() -> {
                        val sub = if (metaParts.isNotEmpty()) "Today · " + metaParts.joinToString(" · ") else "Due Today"
                        today.add(title to sanitizeLine(sub, 80))
                    }
                    else -> {
                        val sub = if (metaParts.isNotEmpty()) "$dateKey · " + metaParts.joinToString(" · ") else dateKey
                        upcoming.add(title to sanitizeLine(sub, 80))
                    }
                }
            }

            // Cap at 6 rows to comply with Android Auto driving-safe list limits (works while driving & parked)
            for (item in today) {
                if (rows.size >= 6) break
                rows.add(item)
            }
            for (item in overdue) {
                if (rows.size >= 6) break
                rows.add(item)
            }
            for (item in upcoming) {
                if (rows.size >= 6) break
                rows.add(item)
            }
        } catch (err: Throwable) {
            TaskFlowCarService.recordCarError(carContext, "loadTodayAndOverdueRows", err)
        }
        return rows
    }

    override fun onGetTemplate(): Template {
        return try {
            val listBuilder = ItemList.Builder()
            val taskRows = loadTodayAndOverdueRows()

            if (taskRows.isEmpty()) {
                listBuilder.addItem(
                    Row.Builder()
                        .setTitle("All caught up")
                        .addText("No pending tasks for today")
                        .build()
                )
            } else {
                for ((title, subtitle) in taskRows) {
                    listBuilder.addItem(
                        Row.Builder()
                            .setTitle(title)
                            .addText(subtitle)
                            .build()
                    )
                }
            }

            val builder = ListTemplate.Builder()
                .setSingleList(listBuilder.build())
                .setTitle("TaskCalendar")
                .setHeaderAction(Action.APP_ICON)

            try {
                val actionStrip = ActionStrip.Builder()
                    .addAction(
                        Action.Builder()
                            .setTitle("Refresh")
                            .setOnClickListener { invalidate() }
                            .build()
                    )
                    .build()
                builder.setActionStrip(actionStrip)
            } catch (ignored: Throwable) {}

            builder.build()
        } catch (err: Throwable) {
            TaskFlowCarService.recordCarError(carContext, "onGetTemplate", err)
            val fallbackList = ItemList.Builder()
                .addItem(
                    Row.Builder()
                        .setTitle("TaskCalendar")
                        .addText("Open TaskCalendar on your phone")
                        .build()
                )
                .build()
            ListTemplate.Builder()
                .setSingleList(fallbackList)
                .setTitle("TaskCalendar")
                .setHeaderAction(Action.APP_ICON)
                .build()
        }
    }
}
`;
}

module.exports = function withAndroidAuto(config) {
  config = withAppBuildGradle(config, (config) => {
    const contents = config.modResults.contents;
    if (!contents.includes('androidx.car.app:app:')) {
      config.modResults.contents = contents.replace(
        /implementation\(["']com\.facebook\.react:react-android["']\)/,
        `implementation("com.facebook.react:react-android")\n\n    // Android Auto Car App Library (1.7.0 fixes Android 15+ IPC/SecurityException issues)\n    implementation("androidx.car.app:app:1.7.0")\n    implementation("androidx.car.app:app-projected:1.7.0")`
      );
    } else {
      config.modResults.contents = contents
        .replace(/androidx\.car\.app:app:1\.4\.0/g, 'androidx.car.app:app:1.7.0')
        .replace(/androidx\.car\.app:app-projected:1\.4\.0/g, 'androidx.car.app:app-projected:1.7.0');
    }
    return config;
  });

  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const xmlDir = path.join(
        config.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml'
      );
      if (!fs.existsSync(xmlDir)) {
        fs.mkdirSync(xmlDir, { recursive: true });
      }
      const xmlPath = path.join(xmlDir, 'automotive_app_desc.xml');
      fs.writeFileSync(xmlPath, automotiveAppDescXml, 'utf8');

      const pkgName = config.android?.package || 'com.vitvalef.taskcalendar';
      const javaMainDir = path.join(
        config.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java'
      );

      // Detect actual namespace directory if MainActivity.kt already exists, otherwise use config.android.package
      let targetPkg = pkgName;
      let targetPkgDir = path.join(javaMainDir, ...pkgName.split('.'));
      if (fs.existsSync(javaMainDir)) {
        const legacyDir = path.join(javaMainDir, 'com', 'vitvalef', 'app');
        if (
          !fs.existsSync(path.join(targetPkgDir, 'MainActivity.kt')) &&
          fs.existsSync(path.join(legacyDir, 'MainActivity.kt'))
        ) {
          targetPkg = 'com.vitvalef.app';
          targetPkgDir = legacyDir;
        }
      }
      if (!fs.existsSync(targetPkgDir)) {
        fs.mkdirSync(targetPkgDir, { recursive: true });
      }
      const carServicePath = path.join(targetPkgDir, 'TaskFlowCarService.kt');
      fs.writeFileSync(carServicePath, createCarServiceKotlin(targetPkg), 'utf8');

      // Ensure ProGuard/R8 preserves androidx.car.app and TaskFlowCarService classes in release builds
      const proguardPath = path.join(config.modRequest.platformProjectRoot, 'app', 'proguard-rules.pro');
      if (fs.existsSync(proguardPath)) {
        let pg = fs.readFileSync(proguardPath, 'utf8');
        if (!pg.includes('androidx.car.app.**')) {
          pg += `\n# Android Auto Car App Library (prevent BundlerException in release builds)\n-keep class androidx.car.app.** { *; }\n-dontwarn androidx.car.app.**\n-keep class ${targetPkg}.TaskFlowCarService { *; }\n-keep class ${targetPkg}.TaskFlowCarSession { *; }\n-keep class ${targetPkg}.TaskFlowCarScreen { *; }\n`;
          fs.writeFileSync(proguardPath, pg, 'utf8');
        }
      }

      return config;
    },
  ]);

  return withAndroidManifest(config, async (config) => {
    const androidManifest = config.modResults;
    const application = androidManifest.manifest.application?.[0];

    if (application) {
      if (!application['meta-data']) {
        application['meta-data'] = [];
      }

      const hasAutoMetaData = application['meta-data'].some(
        (item) => item.$?.['android:name'] === 'com.google.android.gms.car.application'
      );

      if (!hasAutoMetaData) {
        application['meta-data'].push({
          $: {
            'android:name': 'com.google.android.gms.car.application',
            'android:resource': '@xml/automotive_app_desc',
          },
        });
      }

      // Required by Android Auto Car App Host to bind TaskFlowCarService (otherwise Auto falls back to blocked messaging view)
      const hasMinCarApiLevel = application['meta-data'].some(
        (item) => item.$?.['android:name'] === 'androidx.car.app.minCarApiLevel'
      );

      if (!hasMinCarApiLevel) {
        application['meta-data'].push({
          $: {
            'android:name': 'androidx.car.app.minCarApiLevel',
            'android:value': '1',
          },
        });
      }

      if (!application.service) {
        application.service = [];
      }

      const existingCarService = application.service.find(
        (s) => s.$?.['android:name'] === '.TaskFlowCarService' || s.$?.['android:name'] === 'com.vitvalef.app.TaskFlowCarService'
      );

      if (!existingCarService) {
        application.service.push({
          $: {
            'android:name': '.TaskFlowCarService',
            'android:exported': 'true',
            'android:label': '@string/app_name',
            'android:icon': '@mipmap/ic_launcher',
          },
          'intent-filter': [
            {
              action: [{ $: { 'android:name': 'androidx.car.app.CarAppService' } }],
              category: [{ $: { 'android:name': 'androidx.car.app.category.IOT' } }],
            },
          ],
        });
      } else {
        existingCarService.$['android:label'] = '@string/app_name';
        existingCarService.$['android:icon'] = '@mipmap/ic_launcher';
        const filter = existingCarService['intent-filter']?.[0];
        if (filter && Array.isArray(filter.category)) {
          filter.category.forEach((c) => {
            if (c.$?.['android:name'] === 'androidx.car.app.category.POI') {
              c.$['android:name'] = 'androidx.car.app.category.IOT';
            }
          });
        }
      }

      const mainActivity = application.activity?.find(
        (act) => act.$?.['android:name'] === '.MainActivity'
      );

      if (mainActivity) {
        if (!mainActivity['intent-filter']) {
          mainActivity['intent-filter'] = [];
        }

        // Ensure Android Auto Category PROJECTION_DEF is not on MainActivity (which causes keyboard driving lockout)
        const mainFilter = mainActivity['intent-filter'].find((filter) =>
          filter.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.MAIN')
        );

        if (mainFilter && mainFilter.category) {
          mainFilter.category = mainFilter.category.filter(
            (c) => c.$?.['android:name'] !== 'com.google.android.gms.car.category.CATEGORY_PROJECTION_DEF'
          );
        }

        // Add image/media SEND intent-filter if missing
        const hasImageSendFilter = mainActivity['intent-filter'].some(
          (filter) =>
            filter.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.SEND') &&
            filter.data?.some((d) => d.$?.['android:mimeType']?.startsWith('image/'))
        );

        if (!hasImageSendFilter) {
          mainActivity['intent-filter'].push({
            action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
            data: [
              { $: { 'android:mimeType': 'text/*' } },
              { $: { 'android:mimeType': 'image/*' } },
              { $: { 'android:mimeType': '*/*' } },
            ],
          });
        }

        // Add image/media SEND_MULTIPLE intent-filter if missing
        const hasSendMultipleFilter = mainActivity['intent-filter'].some((filter) =>
          filter.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.SEND_MULTIPLE')
        );

        if (!hasSendMultipleFilter) {
          mainActivity['intent-filter'].push({
            action: [{ $: { 'android:name': 'android.intent.action.SEND_MULTIPLE' } }],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
            data: [
              { $: { 'android:mimeType': 'image/*' } },
              { $: { 'android:mimeType': '*/*' } },
            ],
          });
        }
      }
    }

    return config;
  });
};
