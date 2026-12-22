package com.example

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        enableEdgeToEdge()
        registerPlugin(BackupPlugin::class.java)
        registerPlugin(HapticPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
