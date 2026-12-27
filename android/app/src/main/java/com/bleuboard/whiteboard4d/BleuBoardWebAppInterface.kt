package com.bleuboard.whiteboard4d

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Base64
import android.util.Log
import android.webkit.JavascriptInterface
import android.widget.Toast
import java.lang.ref.WeakReference

class BleuBoardWebAppInterface(activity: MainActivity) {

    private val activityRef = WeakReference(activity)

    private val vibrator: Vibrator? by lazy {
        val act = activityRef.get() ?: return@lazy null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vibratorManager = act.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            vibratorManager?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            act.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }

    @JavascriptInterface
    fun showToast(message: String) {
        val act = activityRef.get() ?: return
        act.runOnUiThread {
            Toast.makeText(act, message, Toast.LENGTH_SHORT).show()
        }
    }

    @JavascriptInterface
    fun hapticFeedback(style: String) {
        val duration = when (style.lowercase()) {
            "light" -> 15L
            "medium" -> 35L
            "heavy" -> 60L
            else -> 25L
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator?.vibrate(VibrationEffect.createOneShot(duration, VibrationEffect.DEFAULT_AMPLITUDE))
        } else {
            @Suppress("DEPRECATION")
            vibrator?.vibrate(duration)
        }
    }

    @JavascriptInterface
    fun boardReady() {
        val act = activityRef.get() ?: return
        act.runOnUiThread { act.hideLoading() }
    }

    @JavascriptInterface
    fun saveFile(name: String, mimeType: String, base64: String) {
        val bytes = Base64.decode(base64, Base64.DEFAULT)
        val act = activityRef.get() ?: return
        act.runOnUiThread { act.askWhereToSave(name, mimeType.substringBefore(';'), bytes) }
    }

    @JavascriptInterface
    fun shareScene(jsonPayload: String, title: String = "BLEUUBOARD 4D Scene") {
        val act = activityRef.get() ?: return
        act.runOnUiThread {
            try {
                // Safeguard against Android IPC Binder TransactionTooLargeException (>500KB)
                val safePayload = if (jsonPayload.length > 500_000) {
                    Log.w("BleuBoardBridge", "Payload size (${jsonPayload.length} chars) exceeds 500KB IPC limit; truncating text preview.")
                    jsonPayload.take(500_000)
                } else {
                    jsonPayload
                }

                val sendIntent = Intent().apply {
                    action = Intent.ACTION_SEND
                    putExtra(Intent.EXTRA_TEXT, safePayload)
                    putExtra(Intent.EXTRA_TITLE, title)
                    type = "text/plain"
                }
                val shareIntent = Intent.createChooser(sendIntent, title)
                act.startActivity(shareIntent)
            } catch (e: Exception) {
                Log.e("BleuBoardBridge", "Failed to start share intent", e)
            }
        }
    }

    @JavascriptInterface
    fun getPlatformInfo(): String {
        return """
            {
                "platform": "Android",
                "sdkVersion": ${Build.VERSION.SDK_INT},
                "device": "${Build.MODEL}",
                "manufacturer": "${Build.MANUFACTURER}"
            }
        """.trimIndent()
    }

    @JavascriptInterface
    fun logTelemetry(tag: String, message: String) {
        Log.i("BleuBoardTelemetry/$tag", message)
    }

    @JavascriptInterface
    fun requestExit() {
        val act = activityRef.get() ?: return
        act.runOnUiThread {
            act.finish()
        }
    }
}
