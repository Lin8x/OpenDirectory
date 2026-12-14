package dev.opendirectory.agent

import android.app.admin.DeviceAdminReceiver
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.UserManager
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.time.Instant

/**
 * Tamper and removal protection on Android (see od_core::protection on the
 * server side).
 *
 * - Leaving management is reported to the server first, with the endpoint
 *   credential. With "Require unenroll code" on, the code IT generated is
 *   needed; it's checked by the server, or offline against the hash the
 *   server sent at check-in.
 * - Device Admin (optional): while it's active, Android won't uninstall the
 *   app. Turning it off is reported. Activate it with
 *   `adb shell dpm set-active-admin dev.opendirectory.agent/.AdminReceiver`.
 * - Device Owner (corporate-owned, fully managed phones): the app can't be
 *   uninstalled and factory reset from Settings is blocked. Set it on a phone
 *   with no accounts added:
 *   `adb shell dpm set-device-owner dev.opendirectory.agent/.AdminReceiver`.
 *   Leaving management with a valid code lifts all of it.
 */
object Protection {
    const val SERVICE_REMOVED = "service_removed"
    const val UNENROLL_BLOCKED = "unenroll_blocked"
    const val DEVICE_ADMIN_DISABLE_REQUESTED = "device_admin_disable_requested"
    const val DEVICE_ADMIN_DISABLED = "device_admin_disabled"

    fun admin(ctx: Context) = ComponentName(ctx, AdminReceiver::class.java)
    private fun dpm(ctx: Context) = ctx.getSystemService(DevicePolicyManager::class.java)

    fun isDeviceOwner(ctx: Context) = dpm(ctx).isDeviceOwnerApp(ctx.packageName)
    fun isAdminActive(ctx: Context) = dpm(ctx).isAdminActive(admin(ctx))

    /** What the check-in reports: `device_owner`, `device_admin` or `none`. */
    fun status(ctx: Context): JSONObject {
        val owner = isDeviceOwner(ctx)
        val active = isAdminActive(ctx)
        val mode = when {
            owner -> "device_owner"
            active -> "device_admin"
            else -> "none"
        }
        return JSONObject().put("mode", mode).put("uninstall_blocked", owner || active)
    }

    /** Keep Device Owner protections applied (called at every check-in). */
    fun maintain(ctx: Context) {
        if (!isDeviceOwner(ctx)) return
        val d = dpm(ctx)
        val a = admin(ctx)
        runCatching { if (!d.isUninstallBlocked(a, ctx.packageName)) d.setUninstallBlocked(a, ctx.packageName, true) }
        runCatching { d.addUserRestriction(a, UserManager.DISALLOW_FACTORY_RESET) }
    }

    /** Lift every protection, before the app leaves management. */
    fun release(ctx: Context) {
        val d = dpm(ctx)
        val a = admin(ctx)
        if (isDeviceOwner(ctx)) {
            runCatching { d.setUninstallBlocked(a, ctx.packageName, false) }
            runCatching { d.clearUserRestriction(a, UserManager.DISALLOW_FACTORY_RESET) }
            @Suppress("DEPRECATION")
            runCatching { d.clearDeviceOwnerApp(ctx.packageName) }
        }
        if (d.isAdminActive(a)) runCatching { d.removeActiveAdmin(a) }
    }

    /** Hex SHA-256 of "<endpoint id>:<normalized code>", as od_core::protection::unenroll_code_hash. */
    fun codeHash(endpointId: String, code: String): String {
        val norm = code.filter { it.isLetterOrDigit() && it.code < 128 }.uppercase()
        val d = MessageDigest.getInstance("SHA-256").digest("${endpointId.trim().lowercase()}:$norm".toByteArray())
        return d.joinToString("") { "%02x".format(it) }
    }

    fun report(kind: String, detail: String) =
        JSONObject().put("kind", kind).put("detail", detail).put("at", Instant.now().toString())

    /** Keep a report for the next check-in (the last 50). */
    fun queue(store: Store, r: JSONObject) {
        val q = JSONArray(store.tamper)
        q.put(r)
        val keep = JSONArray()
        for (i in maxOf(0, q.length() - 50) until q.length()) keep.put(q.get(i))
        store.tamper = keep.toString()
    }

    /** Send a report now, or keep it for the next check-in. Call off the main thread. */
    fun reportNow(ctx: Context, kind: String, detail: String) {
        val store = Store(ctx)
        if (!store.enrolled) return
        val r = report(kind, detail)
        try {
            Api(store) { DeviceCert.identity(store) }.post("/agent/tamper", JSONArray().put(r))
        } catch (e: Exception) {
            queue(store, r)
        }
    }
}

/** Unenroll failed: the server refused, or a required code couldn't be checked. */
class UnenrollRefused(message: String) : Exception(message)

/**
 * The agent's Device Admin. While it's active the app can't be uninstalled;
 * turning it off is reported to IT.
 */
class AdminReceiver : DeviceAdminReceiver() {
    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        // Not goAsync(): the system reads the warning text from this
        // broadcast's result, which goAsync() would take over.
        val app = context.applicationContext
        Thread {
            Protection.reportNow(app, Protection.DEVICE_ADMIN_DISABLE_REQUESTED, "Someone opened the screen to turn off the agent's Device Admin")
        }.start()
        return "Your IT team is told when this is turned off. Turning it off lets the OpenDirectory Agent be uninstalled, which takes this device out of management."
    }

    override fun onDisabled(context: Context, intent: Intent) {
        // Turned off as part of leaving management isn't tampering.
        if (Store(context).enrolled) {
            send(context, Protection.DEVICE_ADMIN_DISABLED, "The agent's Device Admin was turned off; the app can now be uninstalled")
        }
    }

    private fun send(ctx: Context, kind: String, detail: String) {
        val pending = goAsync()
        Thread {
            try {
                Protection.reportNow(ctx.applicationContext, kind, detail)
            } finally {
                pending.finish()
            }
        }.start()
    }
}
