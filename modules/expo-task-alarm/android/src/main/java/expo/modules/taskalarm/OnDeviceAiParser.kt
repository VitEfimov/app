package expo.modules.taskalarm

import android.os.Build
import android.util.Log
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import java.util.concurrent.atomic.AtomicBoolean

/**
 * On-device Gemini Nano bridge powered by Android AICore + ML Kit GenAI Prompt API ($0, 0 MB APK model).
 * Safely guards Android < 8.0 (API 26), concurrent requests, timeouts, OOM/resource limits, and download errors.
 */
object OnDeviceAiParser {
  private const val TAG = "OnDeviceAiParser"
  private val isGenerating = AtomicBoolean(false)

  fun getStatus(): Map<String, Any?> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return mapOf(
        "status" to "unavailable",
        "reason" to "Requires Android 8.0+ (API 26+)"
      )
    }
    return try {
      runBlocking {
        withContext(Dispatchers.IO) {
          val model = Generation.getClient()
          try {
            val statusCode = withTimeout(3000L) { model.checkStatus() }
            val mapped = when (statusCode) {
              FeatureStatus.AVAILABLE -> "available"
              FeatureStatus.DOWNLOADABLE -> "downloadable"
              FeatureStatus.DOWNLOADING -> "downloading"
              else -> "unavailable"
            }
            mapOf("status" to mapped, "reason" to "")
          } finally {
            try { model.close() } catch (_: Exception) {}
          }
        }
      }
    } catch (e: Throwable) {
      Log.w(TAG, "Gemini Nano status check unavailable: ${e.message}")
      mapOf(
        "status" to "unavailable",
        "reason" to (e.message ?: "AICore unavailable on this device")
      )
    }
  }

  fun downloadModel(): Map<String, Any?> {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return mapOf(
        "ok" to false,
        "status" to "unavailable",
        "reason" to "Requires Android 8.0+ (API 26+)"
      )
    }
    return try {
      runBlocking {
        withContext(Dispatchers.IO) {
          val model = Generation.getClient()
          try {
            val cur = model.checkStatus()
            if (cur == FeatureStatus.AVAILABLE) {
              return@withContext mapOf("ok" to true, "status" to "available", "reason" to "")
            }
            if (cur == FeatureStatus.UNAVAILABLE) {
              return@withContext mapOf("ok" to false, "status" to "unavailable", "reason" to "Device does not support Gemini Nano")
            }
            var completed = false
            var failedMsg = ""
            withTimeout(120_000L) {
              model.download().collect { dl ->
                when (dl) {
                  DownloadStatus.DownloadCompleted -> completed = true
                  is DownloadStatus.DownloadFailed -> failedMsg = dl.e.message ?: "Download failed"
                  else -> {}
                }
              }
            }
            if (completed) {
              mapOf("ok" to true, "status" to "available", "reason" to "")
            } else {
              mapOf("ok" to false, "status" to "downloadable", "reason" to failedMsg.ifBlank { "Download did not complete" })
            }
          } finally {
            try { model.close() } catch (_: Exception) {}
          }
        }
      }
    } catch (e: Throwable) {
      Log.w(TAG, "Gemini Nano download failed: ${e.message}")
      mapOf(
        "ok" to false,
        "status" to "unavailable",
        "reason" to (e.message ?: "Download failed")
      )
    }
  }

  fun generateText(prompt: String, timeoutMs: Long = 5000L): Map<String, Any?> {
    val startedAt = System.currentTimeMillis()
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return mapOf(
        "ok" to false,
        "text" to "",
        "elapsedMs" to 0L,
        "status" to "unavailable",
        "reason" to "Requires Android 8.0+ (API 26+)"
      )
    }
    if (prompt.isBlank()) {
      return mapOf(
        "ok" to false,
        "text" to "",
        "elapsedMs" to 0L,
        "status" to "available",
        "reason" to "Empty prompt"
      )
    }
    if (!isGenerating.compareAndSet(false, true)) {
      return mapOf(
        "ok" to false,
        "text" to "",
        "elapsedMs" to 0L,
        "status" to "busy",
        "errorCode" to "busy",
        "reason" to "Another on-device AI request is already running"
      )
    }
    val safeTimeout = timeoutMs.coerceIn(1500L, 15000L)
    return try {
      runBlocking {
        withContext(Dispatchers.IO) {
          val model = Generation.getClient()
          try {
            val statusCode = withTimeout(2500L) { model.checkStatus() }
            if (statusCode != FeatureStatus.AVAILABLE) {
              val mapped = when (statusCode) {
                FeatureStatus.DOWNLOADABLE -> "downloadable"
                FeatureStatus.DOWNLOADING -> "downloading"
                else -> "unavailable"
              }
              return@withContext mapOf(
                "ok" to false,
                "text" to "",
                "elapsedMs" to (System.currentTimeMillis() - startedAt),
                "status" to mapped,
                "errorCode" to mapped,
                "reason" to "Gemini Nano status is $mapped"
              )
            }

            val req = generateContentRequest(TextPart(prompt)) {
              temperature = 0.1f
              topK = 10
              candidateCount = 1
            }
            val resp = withTimeout(safeTimeout) { model.generateContent(req) }
            val outText = resp.candidates.firstOrNull()?.text?.trim() ?: ""
            val elapsed = (System.currentTimeMillis() - startedAt).coerceAtLeast(1L)
            mapOf(
              "ok" to outText.isNotEmpty(),
              "text" to outText,
              "elapsedMs" to elapsed,
              "status" to "available",
              "errorCode" to if (outText.isEmpty()) "empty_response" else "",
              "reason" to if (outText.isEmpty()) "Empty model response" else ""
            )
          } finally {
            try { model.close() } catch (_: Exception) {}
          }
        }
      }
    } catch (e: TimeoutCancellationException) {
      Log.w(TAG, "Gemini Nano timed out after ${safeTimeout}ms")
      mapOf(
        "ok" to false,
        "text" to "",
        "elapsedMs" to (System.currentTimeMillis() - startedAt),
        "status" to "timeout",
        "errorCode" to "timeout",
        "reason" to "On-device AI timed out after ${safeTimeout}ms"
      )
    } catch (e: OutOfMemoryError) {
      Log.w(TAG, "Gemini Nano OOM / resource limit: ${e.message}")
      mapOf(
        "ok" to false,
        "text" to "",
        "elapsedMs" to (System.currentTimeMillis() - startedAt),
        "status" to "low_memory",
        "errorCode" to "low_memory",
        "reason" to "Insufficient device memory for Gemini Nano"
      )
    } catch (e: Throwable) {
      Log.w(TAG, "Gemini Nano generateText error: ${e.message}")
      mapOf(
        "ok" to false,
        "text" to "",
        "elapsedMs" to (System.currentTimeMillis() - startedAt),
        "status" to "unavailable",
        "errorCode" to "generation_error",
        "reason" to (e.message ?: "Generation failed")
      )
    } finally {
      isGenerating.set(false)
    }
  }
}
