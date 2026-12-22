package com.example

import android.view.HapticFeedbackConstants
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "HapticPlugin")
class HapticPlugin : Plugin() {
    @PluginMethod
    fun tap(call: PluginCall) {
        activity.runOnUiThread {
            val view = bridge.webView ?: activity.window?.decorView
            view?.performHapticFeedback(
                HapticFeedbackConstants.KEYBOARD_TAP,
                HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING
            )
            call.resolve()
        }
    }
}
