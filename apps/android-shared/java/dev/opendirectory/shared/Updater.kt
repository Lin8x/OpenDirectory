package dev.opendirectory.shared

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * In-app updates for the OpenDirectory Android apps, shared by the
 * read-only Admin Center Mobile app and the Endpoint Agent.
 *
 * 1. Reads `latest.json` from the newest GitHub release (or the beta
 *    channel) for the version and release notes.
 * 2. Downloads the release's `SHA256SUMS` and the APK, over HTTPS only.
 * 3. Checks the APK's SHA-256 against `SHA256SUMS` and its signing
 *    certificate against the official OpenDirectory certificate.
 * 4. Hands it to Android's package installer, which asks the user to
 *    confirm and refuses any APK signed with a different certificate.
 *
 * Installed through F-Droid or Obtainium? Then those apps own updates, and
 * "Update now" opens them instead.
 */
object Updater {
    const val REPO = "Lin8x/OpenDirectory"

    /** SHA-256 of the OpenDirectory APK signing certificate. Never changes. */
    const val OFFICIAL_CERT_SHA256 = "cd18a14a11460ee691a305c54242bb7c5cdbb3defbdadff309cde9e3d158705b"

    data class Release(val version: String, val notes: String?, val date: String?)

    fun sha256(b: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(b).joinToString("") { "%02x".format(it) }

    private fun get(url: String, limit: Int = 200 * 1024 * 1024): ByteArray {
        var u = URL(url)
        repeat(6) {
            require(u.protocol == "https") { "Updates are only downloaded over HTTPS" }
            val c = u.openConnection() as HttpURLConnection
            c.instanceFollowRedirects = false
            c.connectTimeout = 15_000
            c.readTimeout = 60_000
            c.setRequestProperty("User-Agent", "OpenDirectory-Android")
            when (c.responseCode) {
                in 300..399 -> { u = URL(u, c.getHeaderField("Location")); c.disconnect(); return@repeat }
                200 -> return c.inputStream.use { s ->
                    val out = java.io.ByteArrayOutputStream()
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = s.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        require(out.size() <= limit) { "Download is too large" }
                    }
                    out.toByteArray()
                }
                else -> throw IllegalStateException("$u answered ${c.responseCode}")
            }
        }
        throw IllegalStateException("Too many redirects")
    }

    fun manifestUrl(channel: String) =
        if (channel == "beta") "https://github.com/$REPO/releases/download/beta-channel/latest.json"
        else "https://github.com/$REPO/releases/latest/download/latest.json"

    /** The newest release on [channel], or null when [current] is up to date. */
    fun check(current: String, channel: String = "stable"): Release? {
        val j = JSONObject(String(get(manifestUrl(channel), 1024 * 1024)))
        val v = j.optString("version").removePrefix("v")
        if (v.isEmpty() || !newer(v, current)) return null
        return Release(v, j.optString("notes").ifEmpty { null }, j.optString("pub_date").ifEmpty { null })
    }

    fun newer(a: String, b: String): Boolean {
        fun parse(v: String): Pair<List<Int>, String?> {
            val s = v.trim().removePrefix("v")
            val core = s.substringBefore('-')
            val pre = if ('-' in s) s.substringAfter('-') else null
            return core.split('.').map { it.toIntOrNull() ?: 0 } to pre
        }
        val (na, pa) = parse(a)
        val (nb, pb) = parse(b)
        for (i in 0 until maxOf(na.size, nb.size)) {
            val x = na.getOrElse(i) { 0 }
            val y = nb.getOrElse(i) { 0 }
            if (x != y) return x > y
        }
        return when {
            pa == null && pb != null -> true
            pa != null && pb != null -> pa > pb
            else -> false
        }
    }

    /** The signing certificate's SHA-256 of an installed package or an APK file. */
    @Suppress("DEPRECATION")
    fun certOf(ctx: Context, apk: File? = null): String? {
        val pm = ctx.packageManager
        val info = if (Build.VERSION.SDK_INT >= 28) {
            val flags = PackageManager.GET_SIGNING_CERTIFICATES
            if (apk != null) pm.getPackageArchiveInfo(apk.path, flags) else pm.getPackageInfo(ctx.packageName, flags)
        } else {
            val flags = PackageManager.GET_SIGNATURES
            if (apk != null) pm.getPackageArchiveInfo(apk.path, flags) else pm.getPackageInfo(ctx.packageName, flags)
        } ?: return null
        val sig = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners?.firstOrNull() else info.signatures?.firstOrNull()
        return sig?.toByteArray()?.let(::sha256)
    }

    /** True when this copy is signed with the official OpenDirectory certificate. */
    fun isOfficial(ctx: Context) = certOf(ctx) == OFFICIAL_CERT_SHA256

    /** Who installed this app: "fdroid", "obtainium", "play" or null (sideloaded / this updater). */
    @Suppress("DEPRECATION")
    fun installSource(ctx: Context): String? {
        val pkg = try {
            if (Build.VERSION.SDK_INT >= 30) ctx.packageManager.getInstallSourceInfo(ctx.packageName).installingPackageName
            else ctx.packageManager.getInstallerPackageName(ctx.packageName)
        } catch (_: Exception) { null } ?: return null
        return when {
            pkg.startsWith("org.fdroid") || pkg == "com.looker.droidify" || pkg == "com.machiav3lli.fdroid" -> "fdroid"
            pkg == "dev.imranr.obtainium" || pkg.startsWith("dev.imranr.obtainium") -> "obtainium"
            pkg == "com.android.vending" -> "play"
            else -> null
        }
    }

    /** Opens the app store that installed this app, for its own update flow. */
    fun openSource(ctx: Context, source: String): Boolean {
        val pkg = when (source) {
            "fdroid" -> listOf("org.fdroid.fdroid", "com.looker.droidify", "com.machiav3lli.fdroid")
            "obtainium" -> listOf("dev.imranr.obtainium", "dev.imranr.obtainium.fdroid")
            "play" -> listOf("com.android.vending")
            else -> emptyList()
        }.firstOrNull { runCatching { ctx.packageManager.getPackageInfo(it, 0) }.isSuccess } ?: return false
        val i = ctx.packageManager.getLaunchIntentForPackage(pkg) ?: return false
        ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return true
    }

    /** Whether Android lets this app install updates; if not, opens the setting. */
    fun ensureInstallPermission(ctx: Context): Boolean {
        if (Build.VERSION.SDK_INT < 26 || ctx.packageManager.canRequestPackageInstalls()) return true
        ctx.startActivity(
            Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
        return false
    }

    /**
     * Downloads and verifies [asset] from release [version]. Throws with a
     * plain-language message when anything doesn't check out.
     */
    fun download(ctx: Context, version: String, asset: String, progress: (String) -> Unit = {}): File {
        val base = "https://github.com/$REPO/releases/download/v${version.removePrefix("v")}"
        progress("Downloading…")
        val sums = String(get("$base/SHA256SUMS", 1024 * 1024))
        val want = sums.lineSequence().mapNotNull { l ->
            val p = l.trim().split(Regex("\\s+"))
            if (p.size >= 2 && p[1].removePrefix("*") == asset) p[0].lowercase() else null
        }.firstOrNull() ?: throw IllegalStateException("$asset isn't in this release")
        val bytes = get("$base/$asset")
        progress("Checking the signature…")
        if (sha256(bytes) != want) throw SecurityException("The download doesn't match the release checksum. Nothing was installed.")
        val file = File(ctx.cacheDir, "update.apk")
        file.writeBytes(bytes)
        val cert = certOf(ctx, file)
        if (cert != OFFICIAL_CERT_SHA256) {
            file.delete()
            throw SecurityException("The update isn't signed with the official OpenDirectory certificate. Nothing was installed.")
        }
        return file
    }

    /** Hands a verified APK to Android's installer, which asks the user to confirm. */
    fun install(ctx: Context, apk: File) {
        val pi = ctx.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(ctx.packageName)
            if (Build.VERSION.SDK_INT >= 31) setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = pi.createSession(params)
        pi.openSession(id).use { s ->
            s.openWrite("base.apk", 0, apk.length()).use { out -> apk.inputStream().use { it.copyTo(out) }; s.fsync(out) }
            val intent = Intent(ctx, InstallResult::class.java)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            s.commit(PendingIntent.getBroadcast(ctx, id, intent, flags).intentSender)
        }
    }

    /** Receives the installer's answer; shows Android's confirmation screen when asked to. */
    class InstallResult : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
            when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    @Suppress("DEPRECATION")
                    val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                    else intent.getParcelableExtra(Intent.EXTRA_INTENT)
                    confirm?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)?.let(ctx::startActivity)
                }
                PackageInstaller.STATUS_SUCCESS -> File(ctx.cacheDir, "update.apk").delete()
                else -> {
                    val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "The update wasn't installed."
                    ctx.getSharedPreferences("updates", Context.MODE_PRIVATE).edit().putString("last_error", msg).apply()
                }
            }
        }
    }
}
