package com.example

import android.app.Activity
import android.content.Intent
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.ByteArrayOutputStream
import java.nio.charset.StandardCharsets

@CapacitorPlugin(name = "BackupPlugin")
class BackupPlugin : Plugin() {

    private var pendingSaveContent: String? = null

    @PluginMethod
    fun saveJsonFile(call: PluginCall) {
        val filename = call.getString("filename") ?: "myney-cadangan.json"
        val content = call.getString("content")
        if (content == null) {
            call.reject("Konten cadangan kosong")
            return
        }
        pendingSaveContent = content

        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "application/json"
            putExtra(Intent.EXTRA_TITLE, filename)
        }
        startActivityForResult(call, intent, "handleSaveFileResult")
    }

    @ActivityCallback
    private fun handleSaveFileResult(call: PluginCall?, result: ActivityResult) {
        val content = pendingSaveContent
        pendingSaveContent = null
        if (call == null) return

        if (result.resultCode != Activity.RESULT_OK || result.data?.data == null) {
            val ret = JSObject()
            ret.put("saved", false)
            ret.put("cancelled", true)
            call.resolve(ret)
            return
        }

        val uri = result.data!!.data!!
        try {
            context.contentResolver.openOutputStream(uri, "wt")?.use { out ->
                out.write((content ?: "").toByteArray(StandardCharsets.UTF_8))
                out.flush()
            } ?: throw IllegalStateException("Tidak dapat membuka file tujuan")

            val ret = JSObject()
            ret.put("saved", true)
            ret.put("uri", uri.toString())
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Gagal menyimpan file cadangan: ${e.message}", e)
        }
    }

    @PluginMethod
    fun pickJsonFile(call: PluginCall) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(
                Intent.EXTRA_MIME_TYPES,
                arrayOf("application/json", "text/plain", "application/octet-stream")
            )
        }
        startActivityForResult(call, intent, "handlePickFileResult")
    }

    @ActivityCallback
    private fun handlePickFileResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK || result.data?.data == null) {
            val ret = JSObject()
            ret.put("picked", false)
            ret.put("cancelled", true)
            call.resolve(ret)
            return
        }

        val uri = result.data!!.data!!
        try {
            val maxBytes = 50 * 1024 * 1024 // 50 MB guard
            val bytes = context.contentResolver.openInputStream(uri)?.use { input ->
                val buffer = ByteArrayOutputStream()
                val chunk = ByteArray(16384)
                var total = 0
                while (true) {
                    val read = input.read(chunk)
                    if (read <= 0) break
                    total += read
                    if (total > maxBytes) {
                        throw IllegalArgumentException("Ukuran file cadangan terlalu besar (maks 50 MB)")
                    }
                    buffer.write(chunk, 0, read)
                }
                buffer.toByteArray()
            } ?: throw IllegalStateException("Tidak dapat membaca file yang dipilih")

            val ret = JSObject()
            ret.put("picked", true)
            ret.put("content", String(bytes, StandardCharsets.UTF_8))
            call.resolve(ret)
        } catch (e: Exception) {
            call.reject("Gagal membaca file cadangan: ${e.message}", e)
        }
    }
}
