package dev.opendirectory.agent

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import org.json.JSONArray
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date

/** Notifications: the managed-device notice, messages from IT and help desk replies. */
object Notices {
    private const val CHANNEL = "it"
    private const val NOTICE_ID = 1
    private const val MESSAGE_ID = 2
    private const val REPLY_ID = 3
    private const val BACKUP_ID = 4

    fun revision(s: JSONObject): String = Tls.sha256Hex("${s.optString("title")}\n${s.optString("text")}".toByteArray()).take(16)

    private fun channel(ctx: Context): NotificationManager {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "Messages from IT", NotificationManager.IMPORTANCE_DEFAULT))
        }
        return nm
    }

    private fun post(ctx: Context, id: Int, title: String, text: String, screen: String) {
        val open = PendingIntent.getActivity(
            ctx, id, Intent(ctx, MainActivity::class.java).putExtra("screen", screen).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val n = Notification.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat)
            .setColor(0xFF007AFF.toInt())
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        // Without the notification permission this does nothing; the notice
        // is still shown the next time the app is opened.
        runCatching { channel(ctx).notify(id, n) }
    }

    /** Show the managed-device notice once per revision until acknowledged. */
    fun maintain(ctx: Context, store: Store) {
        val s = Agent(ctx).setting("consent_notice") ?: return
        val rev = revision(s)
        if (store.noticeAckRevision == rev || store.noticeShownRevision == rev) return
        store.noticeShownRevision = rev
        post(ctx, NOTICE_ID, s.optString("title"), s.optString("text"), "notice")
    }

    /** Ask once for the permissions a new backup job needs. */
    fun backups(ctx: Context, store: Store) {
        val missing = Backup.missing(ctx, store).toSet()
        if (missing.isEmpty()) runCatching { channel(ctx).cancel(BACKUP_ID) }
        if (store.backupAsked == missing) return
        val new = missing - store.backupAsked
        store.backupAsked = missing
        if (new.isEmpty()) return
        post(ctx, BACKUP_ID, "Your organization wants to back up this phone", "Nothing is copied until you allow it. Tap to see what is backed up and choose.", "status")
    }

    fun compliance(store: Store, s: JSONObject): Pair<String, String>? {
        val rev = revision(s)
        val require = s.optBoolean("require_acknowledgement")
        val at = DateFormat.getDateTimeInstance().format(Date(store.noticeAckAt))
        return when {
            store.noticeAckRevision == rev -> "compliant" to "Acknowledged by the device user ($at)"
            !require && store.noticeShownRevision == rev -> "compliant" to "Shown to the device user"
            store.noticeShownRevision == rev -> "non_compliant" to "Waiting for the device user to acknowledge the notice"
            else -> "applied" to "Shown at the next check-in"
        }
    }

    fun acknowledge(ctx: Context, store: Store, s: JSONObject) {
        store.noticeAckRevision = revision(s)
        store.noticeAckAt = System.currentTimeMillis()
        runCatching { channel(ctx).cancel(NOTICE_ID) }
    }

    /**
     * Endpoint notification text the admins changed (Settings › Endpoint
     * notifications), from the latest check-in. Android has no in-app list,
     * so every type is shown as an Android notification whatever its delivery.
     */
    @Volatile var templates: JSONArray = JSONArray()

    private val varPattern = Regex("""\{\{\s*([a-z_.]+)\s*\}\}""")

    /** Fill in the admin's template for [kind], or the default text. */
    fun render(kind: String, defTitle: String, defBody: String, vars: Map<String, String>): Pair<String, String> {
        val t = (0 until templates.length()).map { templates.getJSONObject(it) }.firstOrNull { it.optString("kind") == kind }
        val all = vars + mapOf("device.name" to android.os.Build.MODEL, "user.name" to "")
        fun fill(s: String) = varPattern.replace(s) { all[it.groupValues[1]] ?: "" }
        fun pick(field: String, def: String) = if (t != null && t.has(field)) t.optString(field) else def
        val title = fill(pick("title", defTitle)).ifBlank { fill(defTitle) }
        val body = fill(pick("body", defBody))
        return title to body
    }

    fun message(ctx: Context, title: String, text: String) {
        val (t, b) = render("it_message", "{{message.title}}", "{{message.body}}", mapOf("message.title" to title, "message.body" to text))
        post(ctx, MESSAGE_ID, t.ifBlank { title }, b, "status")
    }

    fun reply(ctx: Context, author: String, text: String) {
        val (t, b) = render(
            "helpdesk_reply", "{{technician.name}} from IT{{more}}", "{{message.body}}",
            mapOf("technician.name" to author, "message.body" to text, "more" to ""),
        )
        post(ctx, REPLY_ID, t, b, "helpdesk")
    }
}
