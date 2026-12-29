package dev.opendirectory.agent

import android.content.Context
import android.util.Log
import dev.opendirectory.shared.Updater
import org.json.JSONObject
import java.io.File

/**
 * Automatic updates on fully managed phones. The Management Server offers its
 * bundled agent at check-in, following the rollout ring in Settings >
 * Endpoint Agent updates, as it does for computers. Android lets only a
 * Device Owner install without asking, so other phones ignore the offer and
 * keep the "Update available" notification (see UpdateJob).
 *
 * The APK comes over the pinned connection. It's checked against the offered
 * SHA-256, and must be a newer build of this app signed with the same
 * certificate as the installed one. Android can't go back to an older
 * version, so unlike on computers there's no rollback.
 */
object SelfUpdate {
    private const val MAX_SIZE = 200 * 1024 * 1024
    private const val RETRY_AFTER = 24 * 3600 * 1000L

    fun apply(ctx: Context, store: Store, api: Api, offer: JSONObject) {
        val version = offer.optString("version")
        if (!Protection.isDeviceOwner(ctx) || !Updater.newer(version, BuildConfig.VERSION_NAME)) return
        if (store.updateTried == version && System.currentTimeMillis() - store.updateTriedAt < RETRY_AFTER) return
        // A failed update must not fail the check-in that offered it.
        runCatching {
            val apk = api.getBytes("/agent/update/android", MAX_SIZE)
            // From here on a problem is with this build, not the network.
            store.updateTried = version
            store.updateTriedAt = System.currentTimeMillis()
            if (!Updater.sha256(apk).equals(offer.optString("sha256"), ignoreCase = true)) {
                throw SecurityException("the download doesn't match the server's checksum")
            }
            val file = File(ctx.cacheDir, "update.apk")
            file.writeBytes(apk)
            verify(ctx, file)
            Updater.install(ctx, file)
        }.onFailure { Log.w("SelfUpdate", "Couldn't update to $version: ${it.message}") }
    }

    @Suppress("DEPRECATION")
    private fun verify(ctx: Context, apk: File) {
        val info = ctx.packageManager.getPackageArchiveInfo(apk.path, 0)
        val problem = when {
            info == null || info.packageName != ctx.packageName -> "it isn't this app"
            info.versionCode <= BuildConfig.VERSION_CODE -> "it isn't newer than the installed version"
            Updater.certOf(ctx, apk).let { it == null || it != Updater.certOf(ctx) } -> "it's signed with a different certificate"
            else -> return
        }
        apk.delete()
        throw SecurityException(problem)
    }
}
