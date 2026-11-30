package dev.opendirectory.shared

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Build

/**
 * The automatic update check: once a day (or a week) through JobScheduler,
 * only with a network and when the battery isn't low. Android adds its own
 * jitter by batching jobs, so phones don't all ask at once. It only
 * notifies; installing always needs the user's tap.
 */
class UpdateJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        Thread {
            val prefs = UpdatePrefs(this)
            runCatching {
                val current = packageManager.getPackageInfo(packageName, 0).versionName ?: "0"
                val r = Updater.check(current, prefs.channel)
                prefs.lastChecked = System.currentTimeMillis()
                if (r != null && r.version != prefs.notifiedVersion) {
                    notify(this, r.version)
                    prefs.notifiedVersion = r.version
                }
            }
            jobFinished(params, false)
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters) = true

    companion object {
        private const val JOB_ID = 7301
        private const val CHANNEL = "updates"

        /** (Re)schedules the check for the chosen interval, or cancels it for "manual". */
        fun schedule(ctx: Context) {
            val js = ctx.getSystemService(JobScheduler::class.java)
            val interval = when (UpdatePrefs(ctx).interval) {
                "weekly" -> 7 * 24 * 3600_000L
                "manual" -> { js.cancel(JOB_ID); return }
                else -> 24 * 3600_000L
            }
            val job = JobInfo.Builder(JOB_ID, ComponentName(ctx, UpdateJob::class.java))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setRequiresBatteryNotLow(true)
                .setPeriodic(interval, 6 * 3600_000L)
                .setPersisted(true)
                .build()
            js.schedule(job)
        }

        fun notify(ctx: Context, version: String) {
            val nm = ctx.getSystemService(NotificationManager::class.java)
            if (Build.VERSION.SDK_INT >= 26) {
                nm.createNotificationChannel(NotificationChannel(CHANNEL, "App updates", NotificationManager.IMPORTANCE_LOW))
            }
            val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.putExtra("screen", "about")
            val pi = PendingIntent.getActivity(ctx, 1, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            @Suppress("DEPRECATION")
            val b = if (Build.VERSION.SDK_INT >= 26) android.app.Notification.Builder(ctx, CHANNEL) else android.app.Notification.Builder(ctx)
            val n = b.setSmallIcon(ctx.applicationInfo.icon)
                .setContentTitle("Update available")
                .setContentText("Version $version is ready to install.")
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build()
            runCatching { nm.notify(JOB_ID, n) }
        }
    }
}

/** Update preferences: interval ("daily", "weekly", "manual") and channel ("stable", "beta"). */
class UpdatePrefs(ctx: Context) {
    private val p = ctx.getSharedPreferences("updates", Context.MODE_PRIVATE)
    var interval: String get() = p.getString("interval", "daily")!!; set(v) = p.edit().putString("interval", v).apply()
    var channel: String get() = p.getString("channel", "stable")!!; set(v) = p.edit().putString("channel", v).apply()
    var lastChecked: Long get() = p.getLong("last_checked", 0); set(v) = p.edit().putLong("last_checked", v).apply()
    var notifiedVersion: String? get() = p.getString("notified", null); set(v) = p.edit().putString("notified", v).apply()
    val lastError: String? get() = p.getString("last_error", null)
}
