package dev.opendirectory.agent

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Environment
import android.provider.CallLog
import android.provider.ContactsContract
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Device backups. The engine is the one computers use (crates/od-android):
 * it encrypts on the phone, sends only what changed and queues while the
 * server is away. This class gives it what only Android can: the connection,
 * permissions, contacts and call history.
 *
 * Nothing is copied until the phone's user allows it in Android's own
 * permission screens.
 */
class Backup(private val ctx: Context, private val store: Store) {
    private val dir = File(ctx.noBackupFilesDir, "backup")
    // The engine's own folder and file names (crates/od-backup/src/device/mod.rs).
    private val notes = File(dir, "backups/backup-notes")
    private val started get() = File(dir, "backups/state.json").exists()

    /** Jobs from a check-in. Null: an older server that doesn't have backups. */
    fun setJobs(jobs: JSONArray?) {
        if (jobs == null || !available) return
        val wanted = (0 until jobs.length()).flatMap { i ->
            val c = jobs.getJSONObject(i).optJSONArray("contents") ?: JSONArray()
            (0 until c.length()).map { c.getString(it) }
        }.toSortedSet()
        store.backupContents = wanted
        Notices.backups(ctx, store)
        // Most phones have no backup jobs; don't load the engine for them.
        if (jobs.length() == 0 && !started) return
        call("set_jobs", jobs.toString())
    }

    fun pending() = available && started && call("pending") == "true"

    /** Do everything that is due. Can take hours for the first backup. */
    fun pass() { call("pass") }

    fun restore(kind: JSONObject): String = call("restore", kind.toString())

    private fun call(op: String, arg: String = ""): String {
        val start = JSONObject().put("dir", dir.path).put("endpoint_id", store.endpointId).put("name", Inventory.deviceName(ctx))
        return native(Host(), start.toString(), op, arg)
    }

    private external fun native(host: Any, start: String, op: String, arg: String): String

    /** Called from the engine, on its threads. */
    @Suppress("unused")
    private inner class Host {
        /** The HTTP status in two bytes (0: no server answered), then the body or the error message. */
        fun call(method: String, path: String, body: ByteArray?, json: Boolean): ByteArray {
            val (status, data) = try {
                200 to Api(store) { DeviceCert.identity(store) }.raw(method, path, body, json)
            } catch (e: ApiException) {
                e.status to (e.message ?: "").toByteArray()
            } catch (e: Exception) {
                0 to (e.message ?: e.toString()).toByteArray()
            }
            return byteArrayOf((status shr 8).toByte(), status.toByte()) + data
        }

        fun items(contents: String): String {
            val wanted = JSONArray(contents).let { a -> (0 until a.length()).map { a.getString(it) } }
            val out = JSONArray()
            for (c in wanted) {
                val item = JSONObject().put("content", c)
                try {
                    when (c) {
                        "phone_files" -> phoneFiles(item)
                        "contacts" -> contacts(item)
                        else -> continue
                    }
                } catch (e: Exception) {
                    item.put("problem", e.message ?: e.toString())
                }
                out.put(item)
            }
            return out.toString()
        }
    }

    private fun phoneFiles(item: JSONObject) {
        if (!filesAllowed(ctx)) throw IOException("The phone's user hasn't allowed access to files yet")
        @Suppress("DEPRECATION")
        val root = Environment.getExternalStorageDirectory()
        // Android/ belongs to other apps, and Android doesn't let anyone read it.
        val skip = listOf("${root.path}/Android", ".thumbnails", ".trashed-*", ".pending-*")
        item.put("paths", JSONArray(listOf(root.path))).put("exclude", JSONArray(skip))
    }

    private fun contacts(item: JSONObject) {
        val paths = JSONArray()
        notes.mkdirs()
        if (granted(ctx, Manifest.permission.READ_CONTACTS)) {
            paths.put(File(notes, "contacts.vcf").apply { writeBytes(vcards()) }.path)
        } else {
            item.put("problem", "The phone's user hasn't allowed access to contacts yet")
        }
        // Call history is extra: without it the backup is still complete.
        if (granted(ctx, Manifest.permission.READ_CALL_LOG)) {
            paths.put(File(notes, "call-history.csv").apply { writeText(calls()) }.path)
        }
        item.put("paths", paths)
    }

    /** Every contact in the format that all contacts apps import. */
    private fun vcards(): ByteArray {
        val keys = mutableListOf<String>()
        ctx.contentResolver.query(ContactsContract.Contacts.CONTENT_URI, arrayOf(ContactsContract.Contacts.LOOKUP_KEY), null, null, null)?.use {
            while (it.moveToNext()) it.getString(0)?.let(keys::add)
        }
        val out = java.io.ByteArrayOutputStream()
        for (k in keys) {
            val uri = android.net.Uri.withAppendedPath(ContactsContract.Contacts.CONTENT_VCARD_URI, android.net.Uri.encode(k))
            ctx.contentResolver.openAssetFileDescriptor(uri, "r")?.use { f -> f.createInputStream().use { it.copyTo(out) } }
        }
        return out.toByteArray()
    }

    private fun calls(): String {
        val cols = arrayOf(CallLog.Calls.DATE, CallLog.Calls.TYPE, CallLog.Calls.NUMBER, CallLog.Calls.CACHED_NAME, CallLog.Calls.DURATION)
        val time = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT)
        fun q(s: String?) = "\"" + s.orEmpty().replace("\"", "\"\"") + "\""
        val out = StringBuilder("time,type,number,name,seconds\r\n")
        ctx.contentResolver.query(CallLog.Calls.CONTENT_URI, cols, null, null, "${CallLog.Calls.DATE} DESC")?.use {
            while (it.moveToNext()) {
                val type = when (it.getInt(1)) {
                    CallLog.Calls.INCOMING_TYPE -> "incoming"
                    CallLog.Calls.OUTGOING_TYPE -> "outgoing"
                    CallLog.Calls.MISSED_TYPE -> "missed"
                    else -> "other"
                }
                out.append("${time.format(Date(it.getLong(0)))},$type,${q(it.getString(2))},${q(it.getString(3))},${it.getLong(4)}\r\n")
            }
        }
        return out.toString()
    }

    companion object {
        /** False on phones with a processor the engine isn't built for. */
        val available: Boolean by lazy { runCatching { System.loadLibrary("odbackup") }.isSuccess }

        private fun granted(ctx: Context, p: String) = ctx.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED

        fun filesAllowed(ctx: Context) =
            if (Build.VERSION.SDK_INT >= 30) Environment.isExternalStorageManager() else granted(ctx, Manifest.permission.WRITE_EXTERNAL_STORAGE)

        fun contactsAllowed(ctx: Context) = granted(ctx, Manifest.permission.READ_CONTACTS) && granted(ctx, Manifest.permission.READ_CALL_LOG)

        /** What the organization wants to back up and the phone's user hasn't allowed yet. */
        fun missing(ctx: Context, store: Store): List<String> = store.backupContents.filter {
            (it == "phone_files" && !filesAllowed(ctx)) || (it == "contacts" && !contactsAllowed(ctx))
        }

        /** Forget jobs, passwords and queued backups when the phone leaves management. */
        fun clear(ctx: Context) { File(ctx.noBackupFilesDir, "backup").deleteRecursively() }
    }
}
