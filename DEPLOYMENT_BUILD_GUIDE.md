# Deployment, Build & Performance Optimization Guide

*Last Updated: December 15, 2026*

## 1. Web Deployment & Production Build

TaskFlow Redux supports static web exports and live hosting on Vercel or Netlify.

### Building Web Production Assets
```bash
# Generate static web distribution in /dist
npx expo export --platform web
```

### Vercel Deployment Settings
- **Framework Preset**: Expo / Create React App / Other
- **Build Command**: `npx expo export --platform web`
- **Output Directory**: `dist`
- **Node.js Version**: `18.x` or `20.x`
- **Security Headers (`vercel.json`)**: Enforces `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, and `Cross-Origin-Resource-Policy: same-origin`.

---

## 2. Android Native Build & Release Guide

### Prerequisites
- Android Studio Jellyfish / Ladybug with Android SDK (`API 34+`)
- Java Development Kit (JDK) 17
- Expo Application Services CLI (`eas-cli`) installed globally:
  ```bash
  npm install -g eas-cli
  ```

### On-Device AI & Voice Native Dependencies
TaskFlow Redux bundles two 100% on-device voice/AI libraries configured in tracked native module files (since `android/` is gitignored and generated via `expo prebuild`):
1. **On-Device Whisper (`whisper.rn@0.7.4`)**:
   - Installed in `package.json`; downloads quantized GGML models (`ggml-base-q5_1.bin` or `ggml-tiny-q5_1.bin`) on demand on the user's device and releases context immediately after transcription (`0 MB` idle RAM).
2. **On-Device Gemini Nano (`com.google.mlkit:genai-prompt:1.0.0`)**:
   - Declared in `modules/expo-task-alarm/android/build.gradle`.
   - **MinSDK 24 Compatibility**: `modules/expo-task-alarm/app.plugin.js` injects `tools:overrideLibrary="com.google.mlkit.genai.prompt,com.google.mlkit.genai.common,com.google.mlkit.genai.internal"` into `<uses-sdk>` during prebuild so the app keeps `minSdk 24` while safely calling Gemini Nano on supported Android 14+ / AICore devices (with automatic fallback to deterministic rules on older devices).
   - **ProGuard / R8 Keep Rules**: Tracked in `modules/expo-task-alarm/android/consumer-rules.pro` and wired via `consumerProguardFiles` in `modules/expo-task-alarm/android/build.gradle` so release builds never strip ML Kit / AICore or native module classes.
3. **Android Home Screen Widgets & Manifest Entries**:
   - All widget layouts (`widget_schedule.xml`, `widget_month.xml`, `widget_month_info.xml`, `widget_schedule_task_item.xml`), providers (`TaskScheduleWidgetProvider.kt`, `TaskCompactWidgetProvider.kt`, `TaskMonthWidgetProvider.kt`), and activities (`WidgetQuickAddActivity.kt`, `WidgetBoardPickerActivity.kt`) live in `modules/expo-task-alarm/android/` and require a native rebuild whenever modified.

### Local APK Build Command
```bash
# Regenerate native android project if config plugins or native modules changed
npx expo prebuild --platform android

# Navigate to android directory
cd android

# Clean previous build artifacts
./gradlew clean

# Build Debug APK
./gradlew assembleDebug

# Build Release APK
./gradlew assembleRelease
```
Output APK location: `android/app/build/outputs/apk/debug/app-debug.apk`

### EAS Cloud Build Configuration (`eas.json`)
```json
{
  "cli": {
    "version": ">= 10.0.0"
  },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal"
    },
    "preview": {
      "distribution": "internal",
      "android": {
        "buildType": "apk"
      }
    },
    "production": {}
  }
}
```

To trigger an EAS cloud preview APK build:
```bash
eas build -p android --profile preview
```

---

## 3. Native Compatibility & Android 16KB Page Size Alignment

Modern Android versions (Android 15 / API 35+) require native `.so` dynamic libraries to be aligned to `16 KB` memory page boundaries.

### Pre-requisites & Fix Applied (`withAndroidImageCropperFix.js`)
TaskFlow Redux enforces ABI filtering and 16KB page alignment in `android/app/build.gradle`:
```groovy
android {
    defaultConfig {
        ndk {
            abiFilters "armeabi-v7a", "arm64-v8a", "x86", "x86_64"
        }
    }
}
```

---

## 4. Performance Tuning & Optimization Matrix

| Component / Layer | Optimization Technique Applied | Technical Benefit |
| :--- | :--- | :--- |
| `App.js` | Non-blocking local hydration + concurrency/dedup locks | Unblocks cold-start UI immediately instead of waiting on network/sync or duplicate background passes |
| `backgroundHealthChecker.js` | Minimal-RAM throttled subsystem audit & self-healing | Validates reminders, Auto-Manage, widget sync, and storage with negligible RAM footprint |
| `whisperEngine.js` | On-demand GGML load + immediate `ctx.release()` | Zero idle RAM (`0 MB`) when voice dictation is not actively running |
| `BoardScreen.js` | Redux Primitive Selectors | Re-renders only when target primitives change (e.g. `sourceColor`, `themeMode`) |
| `BoardScreen.js` | Memoized Set Selection (`selectedTaskIdsSet`) | Reduces selection state checks from $O(N)$ to $O(1)$ constant time |
| `BoardScreen.js` | FlashList Cell Type Recycling (`getItemType`) | Recycles views efficiently between headers, task rows, and footers |
| `TaskRow.js` | Line Height Capping (`numberOfLines={2}`) & Memoized Callbacks | Prevents layout jitter and unnecessary gesture handler re-renders |
| `TaskDetailsModal.js` | Native multi-line sizing without `onContentSizeChange` ratchet | Eliminates infinite render loops and empty vertical voids in Edit Task |
| `AutoManageSettings.js` | `React.memo` & lightweight dropdown selectors | Eliminates opening lag on the Settings screen |
| `filters.js` | Single-Pass Date Bucket Categorization | Reduces categorization pass time from $O(5N)$ to $O(N)$ |
| `csvHelper.js` | Strict UTF-8 + BOM via raw Base64 encoding | Guarantees lossless Cyrillic, CJK, and European CSV export without mojibake |
