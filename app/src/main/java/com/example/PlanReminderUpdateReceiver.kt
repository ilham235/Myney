package com.example

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.capacitorjs.plugins.localnotifications.LocalNotificationRestoreReceiver

class PlanReminderUpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            LocalNotificationRestoreReceiver().onReceive(context, intent)
        }
    }
}
