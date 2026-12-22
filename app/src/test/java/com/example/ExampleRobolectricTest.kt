package com.example

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.getcapacitor.PluginManager
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ExampleRobolectricTest {

    @Test
    fun `read app name from context`() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val appName = context.getString(R.string.app_name)
        assertEquals("Myney", appName)
    }

    @Test
    fun `all plugins in capacitor plugins json exist on classpath`() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val classes = PluginManager(context.assets).loadPluginClasses()
        val classNames = classes.map { it.name }.toSet()
        assertTrue(classNames.contains("com.capacitorjs.plugins.keyboard.KeyboardPlugin"))
        assertTrue(classNames.contains("com.capacitorjs.plugins.splashscreen.SplashScreenPlugin"))
        assertTrue(classNames.contains("com.getcapacitor.community.database.sqlite.CapacitorSQLitePlugin"))
    }
}
