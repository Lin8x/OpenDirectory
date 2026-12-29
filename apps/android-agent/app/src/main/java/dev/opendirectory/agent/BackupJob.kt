package dev.opendirectory.agent

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Starts backups that are due. Android ends a job after about ten minutes, so
 * the work moves to [BackupService] where Android allows that (fully managed
 * phones, and phones whose user turned off battery optimization for this
 * app). Elsewhere it runs here, and a backup that is cut short starts again.
 */
class BackupJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        Thread {
            val due = runCatching { Backup(applicationContext, Store(applicationContext)).pending() }.getOrDefault(false)
            if (due && !BackupService.start(applicationContext)) BackupService.work(applicationContext)
            jobFinished(params, false)
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters) = true

    companion object {
        private const val JOB_ID = 4233

        fun runSoon(ctx: Context) {
            val js = ctx.getSystemService(JobScheduler::class.java)
            if (js.getPendingJob(JOB_ID) != null) return
            js.schedule(JobInfo.Builder(JOB_ID, ComponentName(ctx, BackupJob::class.java)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build())
        }
    }
}

/** A backup in progress, with the notification that Android requires. */
class BackupService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Backups", NotificationManager.IMPORTANCE_LOW))
        val n = Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setContentTitle("Backing up this phone")
            .setContentText("Your organization's backup is running.")
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else startForeground(ID, n)
        Thread {
            work(applicationContext)
            stopSelf(startId)
        }.start()
        return START_NOT_STICKY
    }

    /** Android 15 allows six hours a day. The backup goes on at the next try. */
    override fun onTimeout(startId: Int, fgsType: Int) = stopSelf()

    companion object {
        private const val CHANNEL = "backups"
        private const val ID = 4233
        private val running = AtomicBoolean()

        fun start(ctx: Context) = runCatching { ctx.startForegroundService(Intent(ctx, BackupService::class.java)) }.isSuccess

        fun work(ctx: Context) {
            if (!running.compareAndSet(false, true)) return
            try {
                val store = Store(ctx)
                if (store.enrolled) runCatching { Backup(ctx, store).pass() }.onFailure { android.util.Log.w("OpenDirectory", "backup", it) }
            } finally {
                running.set(false)
            }
        }
    }
}
