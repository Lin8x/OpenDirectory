package dev.opendirectory.shared

import android.app.Activity
import android.app.AlertDialog
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.text.DateFormat
import java.util.Date

/**
 * Settings → About and updates, shared by both Android apps: version, how
 * it was installed, whether this copy is signed with the official
 * certificate, automatic-check settings and "Check for updates" /
 * "Update now".
 *
 * [asset] is the APK's name in GitHub Releases.
 */
class AboutView(private val a: Activity, private val asset: String) {
    private val ui = Handler(Looper.getMainLooper())
    private val prefs = UpdatePrefs(a)
    private var found: Updater.Release? = null
    private var status = ""
    private lateinit var root: LinearLayout

    private fun dp(v: Int) = (v * a.resources.displayMetrics.density).toInt()
    private val dark get() = (a.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    private val accent get() = if (dark) 0xFF0A84FF.toInt() else 0xFF007AFF.toInt()
    private val green get() = if (dark) 0xFF30D158.toInt() else 0xFF248A3D.toInt()
    private val orange get() = if (dark) 0xFFFF9F0A.toInt() else 0xFFC93400.toInt()
    private val label get() = if (dark) Color.WHITE else Color.BLACK
    private val secondary get() = if (dark) 0x99EBEBF5.toInt() else 0x993C3C43.toInt()
    private val fill get() = if (dark) 0x3D767680 else 0x1F767680

    private fun text(s: CharSequence, size: Float = 15f, color: Int = label, bold: Boolean = false) = TextView(a).apply {
        text = s; textSize = size; setTextColor(color); setTextIsSelectable(true); setPadding(0, dp(3), 0, dp(3))
        if (bold) typeface = Typeface.create("sans-serif", Typeface.BOLD)
        root.addView(this)
    }

    private fun button(t: String, primary: Boolean = true, onClick: () -> Unit) = Button(a).apply {
        text = t; isAllCaps = false; textSize = 16f; stateListAnimator = null
        background = GradientDrawable().apply { setColor(if (primary) accent else fill); cornerRadius = dp(12).toFloat() }
        setTextColor(if (primary) Color.WHITE else accent)
        setOnClickListener { onClick() }
        root.addView(this, LinearLayout.LayoutParams(MATCH_PARENT, dp(48)).apply { topMargin = dp(8) })
    }

    private fun choice(title: String, options: List<Pair<String, String>>, current: String, set: (String) -> Unit) =
        button("$title: ${options.first { it.first == current }.second}", primary = false) {
            AlertDialog.Builder(a).setTitle(title)
                .setSingleChoiceItems(options.map { it.second }.toTypedArray(), options.indexOfFirst { it.first == current }) { d, i ->
                    set(options[i].first); d.dismiss(); render(root)
                }.show()
        }

    fun render(into: LinearLayout) {
        root = into
        root.removeAllViews()
        val version = a.packageManager.getPackageInfo(a.packageName, 0).versionName ?: "?"
        text("About and updates", 22f, bold = true)
        text("Version $version", 17f)
        val source = Updater.installSource(a)
        text("Installed from: " + when (source) { "fdroid" -> "F-Droid"; "obtainium" -> "Obtainium"; "play" -> "Google Play"; else -> "GitHub Releases (APK)" }, color = secondary)
        val cert = Updater.certOf(a)
        if (cert == Updater.OFFICIAL_CERT_SHA256) text("✓ Matches the official OpenDirectory key", color = green)
        else text("⚠ This copy isn't signed with the official OpenDirectory key. It may be a test build or modified. Get the app from github.com/${Updater.REPO}.", color = orange)
        text("Signing certificate SHA-256: ${cert ?: "unknown"}", 12f, secondary)
        val last = prefs.lastChecked
        text("Last checked: " + if (last == 0L) "never" else DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(last)), color = secondary)
        if (status.isNotEmpty()) text(status, color = secondary)
        prefs.lastError?.let { text("Last update error: $it", 13f, orange) }

        choice("Check automatically", listOf("daily" to "Every day", "weekly" to "Every week", "manual" to "Never"), prefs.interval) {
            prefs.interval = it; UpdateJob.schedule(a)
        }
        choice("Channel", listOf("stable" to "Stable", "beta" to "Beta"), prefs.channel) { prefs.channel = it }

        val r = found
        if (r == null) {
            button("Check for updates") { check(version) }
        } else {
            text("Version ${r.version} is available.", 17f, accent, bold = true)
            r.notes?.let { text(it, 13f, secondary) }
            button("Update now") { update(r) }
        }
        text("Updates come from signed GitHub releases. The app checks the download against the release checksums and the official signing certificate, then Android asks you to confirm.", 12f, secondary)
    }

    private fun check(current: String) {
        status = "Checking…"; render(root)
        Thread {
            val res = runCatching { Updater.check(current, prefs.channel) }
            prefs.lastChecked = System.currentTimeMillis()
            ui.post {
                found = res.getOrNull()
                status = res.exceptionOrNull()?.let { "Couldn't check for updates: ${it.message}" }
                    ?: if (found == null) "You're up to date." else ""
                if (!a.isDestroyed) render(root)
            }
        }.start()
    }

    private fun update(r: Updater.Release) {
        val source = Updater.installSource(a)
        if (source != null && Updater.openSource(a, source)) { status = "Opened the app store that installed this app."; render(root); return }
        if (!Updater.ensureInstallPermission(a)) { status = "Allow \"Install unknown apps\" for this app, then tap Update now again."; render(root); return }
        status = "Downloading…"; render(root)
        Thread {
            val res = runCatching { Updater.download(a, r.version, asset) { s -> ui.post { status = s; if (!a.isDestroyed) render(root) } } }
            ui.post {
                res.onSuccess { Updater.install(a, it); status = "Confirm the update on the next screen." }
                    .onFailure { status = it.message ?: it.toString() }
                if (!a.isDestroyed) render(root)
            }
        }.start()
    }
}

