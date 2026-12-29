package dev.opendirectory.agent

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.app.admin.DevicePolicyManager
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONArray
import java.text.DateFormat
import java.util.Date

/**
 * The app's only screen: enrollment, then status, the managed-device
 * notice and the help desk. Built from plain platform views to keep the app
 * small. Nothing runs while it's closed except scheduled check-ins and backups.
 */
class MainActivity : Activity() {
    private lateinit var agent: Agent
    private lateinit var root: LinearLayout
    private val ui = Handler(Looper.getMainLooper())
    private var screen = "status"
    private lateinit var frame: dev.opendirectory.shared.AdaptiveFrame
    private var draft = ""
    private var draftFocused = false
    private val poll = object : Runnable {
        override fun run() {
            if (screen == "helpdesk") refresh(quiet = true)
            ui.postDelayed(this, 10_000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        agent = Agent(applicationContext)
        // The layout follows this window's size, not the device type (AdaptiveFrame,
        // apps/window-shapes.json). The frame keeps content clear of the system bars.
        frame = dev.opendirectory.shared.AdaptiveFrame(this)
        root = frame.content
        setContentView(frame.root)
        screen = intent.getStringExtra("screen") ?: "status"
        // Force-stopping an app cancels its jobs; put the check-in back.
        if (agent.store.enrolled) CheckinJob.schedule(applicationContext)
        dev.opendirectory.shared.UpdateJob.schedule(applicationContext)
        render()
    }

    /** Resizing, rotating, folding or split screen: move the navigation, keep the page and what's typed. */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        frame.onResize()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        screen = intent.getStringExtra("screen") ?: screen
        render()
    }

    override fun onResume() {
        super.onResume()
        visible = true
        ui.post(poll)
        if (agent.store.enrolled) refresh(quiet = true)
    }

    override fun onPause() {
        super.onPause()
        visible = false
        ui.removeCallbacks(poll)
    }

    // ------------------------------------------------------------ helpers
    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    // Apple HIG palette: system blue and red, grouped backgrounds, secondary label.
    private val dark get() = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    private val accent get() = if (dark) 0xFF0A84FF.toInt() else 0xFF007AFF.toInt()
    private val red get() = if (dark) 0xFFFF453A.toInt() else 0xFFFF3B30.toInt()
    private val card get() = if (dark) 0xFF1C1C1E.toInt() else Color.WHITE
    private val fill get() = if (dark) 0x3D767680 else 0x1F767680
    private val label get() = if (dark) Color.WHITE else 0xFF000000.toInt()
    private val secondary get() = if (dark) 0x99EBEBF5.toInt() else 0x993C3C43.toInt()

    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }

    private fun text(s: CharSequence, size: Float = 17f, bold: Boolean = false, muted: Boolean = false) = TextView(this).apply {
        text = s
        textSize = size
        setTextColor(if (muted) secondary else label)
        if (bold) {
            typeface = Typeface.create("sans-serif", Typeface.BOLD)
            letterSpacing = -0.01f
        }
        setPadding(0, dp(4), 0, dp(4))
        setTextIsSelectable(true)
        root.addView(this)
    }

    /** A large rounded button: filled with the accent color, or plain red text for a destructive action. */
    private fun button(label: String, destructive: Boolean = false, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 17f
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        stateListAnimator = null
        background = rounded(if (destructive) fill else accent, 12)
        setTextColor(if (destructive) red else Color.WHITE)
        minHeight = dp(50)
        setOnClickListener { onClick() }
        root.addView(this, LinearLayout.LayoutParams(MATCH_PARENT, dp(50)).apply { topMargin = dp(10) })
    }

    private fun input(hint: String, mono: Boolean = false) = EditText(this).apply {
        this.hint = hint
        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        if (mono) typeface = Typeface.MONOSPACE
        textSize = 17f
        setTextColor(label)
        setHintTextColor(secondary)
        background = rounded(card, 10)
        setPadding(dp(14), dp(12), dp(14), dp(12))
        root.addView(this, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(8) })
    }

    private fun gap(h: Int = 16) = root.addView(View(this), LinearLayout.LayoutParams(MATCH_PARENT, dp(h)))

    private fun background(work: () -> Unit, done: (Throwable?) -> Unit) {
        Thread {
            val e = runCatching(work).exceptionOrNull()
            ui.post { if (!isDestroyed) done(e) }
        }.start()
    }

    private fun refresh(quiet: Boolean) {
        background({ agent.checkin() }) { e ->
            if (e != null && !quiet) AlertDialog.Builder(this).setMessage(e.message ?: e.toString()).setPositiveButton("OK", null).show()
            render()
        }
    }

    // ------------------------------------------------------------ screens
    private fun render() {
        root.removeAllViews()
        if (!agent.store.enrolled) { frame.setNav(emptyList(), null) {}; return enrollScreen() }
        val tabs = buildList {
            add(dev.opendirectory.shared.AdaptiveFrame.Destination("status", "Status"))
            if (agent.setting("consent_notice") != null) add(dev.opendirectory.shared.AdaptiveFrame.Destination("notice", "Notice"))
            if (agent.helpDesk() != null) add(dev.opendirectory.shared.AdaptiveFrame.Destination("helpdesk", "Help desk"))
            add(dev.opendirectory.shared.AdaptiveFrame.Destination("about", "About and updates", "About"))
        }
        frame.setNav(tabs, screen) { screen = it; render() }
        when (screen) {
            "about" -> dev.opendirectory.shared.AboutView(this, "OpenDirectory-Agent-android.apk").render(
                LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; root.addView(this) },
            )
            "notice" -> noticeScreen()
            "helpdesk" -> if (agent.helpDesk() != null) helpDeskScreen() else statusScreen()
            else -> statusScreen()
        }
    }

    private fun enrollScreen() {
        text("OpenDirectory Agent", 34f, bold = true)
        text("Connect this device to your organization's Management Server. Your IT team gives you these three values (Admin Center > Enrollment > Android).", muted = true)
        gap()
        val server = input("Server (paste every address you were given)")
        val token = input("Enrollment token, e.g. K7QM-2XPA-9DWE-HT4C")
        val fp = input("TLS fingerprint (sha256:…)", mono = true)
        gap(8)
        text("Once enrolled, IT can see this device's model, Android version, security patch level, storage, network addresses and whether a screen lock and encryption are on. IT can't see your apps' data, messages or location, and can't control this phone remotely. If your organization backs up phones, this app asks you before it copies files, photos, contacts or the call log. You can leave management from this app; your organization may require a code from IT to do that.", 13f, muted = true)
        val go = button("Enroll") {}
        go.setOnClickListener {
            go.isEnabled = false
            background({ agent.enroll(server.text.toString(), token.text.toString(), fp.text.toString()) }) { e ->
                go.isEnabled = true
                if (e != null) {
                    AlertDialog.Builder(this).setTitle("Couldn't enroll").setMessage(e.message ?: e.toString()).setPositiveButton("OK", null).show()
                } else {
                    CheckinJob.schedule(applicationContext)
                    if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
                    }
                    refresh(quiet = true)
                    render()
                }
            }
        }
    }

    private fun statusScreen() {
        val s = agent.store
        text("This device is managed", 28f, bold = true)
        text("Server: ${s.targets.getOrNull(s.lastGood)?.url ?: s.targets.firstOrNull()?.url.orEmpty()}", muted = true)
        text("Endpoint ID: ${s.endpointId}", 12f, muted = true)
        val last = if (s.lastCheckin > 0) DateFormat.getDateTimeInstance().format(Date(s.lastCheckin)) else "never"
        text("Last check-in: $last")
        if (s.lastError.isNotEmpty()) text("Last error: ${s.lastError}", 13f)
        text(if (s.deviceCertPem.isNotEmpty()) "Device certificate: yes (works outside the local network)" else "Device certificate: not yet", 13f, muted = true)
        val owner = Protection.isDeviceOwner(this)
        val adminOn = Protection.isAdminActive(this)
        text("Uninstall protection: " + when { owner -> "on (company phone)"; adminOn -> "on"; else -> "off" })
        text("Leaving management: " + if (s.requireUnenrollCode) "needs a code from IT" else "allowed")
        when {
            owner -> text("This is a company phone: the app can't be uninstalled and factory reset is turned off in Settings while it's managed.", 13f, muted = true)
            adminOn -> text("The app can't be uninstalled. Turning this off in Settings is reported to IT.", 13f, muted = true)
            else -> {
                button("Turn on uninstall protection") { askForDeviceAdmin() }
                text("Stops this app from being uninstalled, by accident or by someone else, while the phone is managed. IT may ask you to turn it on.", 13f, muted = true)
            }
        }
        gap(8)
        text("Checks in about every 15 minutes, only when there's a network and the battery isn't low." + (if (s.backupContents.isEmpty()) " Nothing runs in the background between check-ins." else " Backups run on your organization's schedule."), 13f, muted = true)
        button("Check in now") { refresh(quiet = false) }
        if (s.backupContents.isNotEmpty()) backupSection(s)
        gap()
        button("Leave management", destructive = true) {
            AlertDialog.Builder(this)
                .setTitle("Leave management?")
                .setMessage("This device stops reporting to your organization. Tell IT so they can retire it in the Admin Center.")
                .setPositiveButton("Leave") { _, _ -> leave() }
                .setNegativeButton("Cancel", null)
                .show()
        }
    }

    /** What is backed up, and the permissions for it. Only the phone's user can give them. */
    private fun backupSection(s: Store) {
        gap()
        text("Backups", 22f, bold = true)
        val files = "phone_files" in s.backupContents
        val contacts = "contacts" in s.backupContents
        val what = listOfNotNull(if (files) "photos, videos, downloads and other shared files" else null, if (contacts) "contacts and the call log" else null)
        text("Your organization backs up this phone's ${what.joinToString(", and ")}. Backups are encrypted on the phone, and IT can restore them. Other apps' data and messages are never included.", 15f)
        if (files) {
            text("Files: " + if (Backup.filesAllowed(this)) "allowed" else "not allowed, so nothing is copied")
            if (!Backup.filesAllowed(this)) button("Allow access to files") { askForFiles() }
        }
        if (contacts) {
            text("Contacts and call log: " + if (Backup.contactsAllowed(this)) "allowed" else "not allowed yet")
            if (!Backup.contactsAllowed(this)) button("Allow contacts and call log") { askForContacts() }
        }
        if (Backup.missing(this, s).size < s.backupContents.size && !getSystemService(android.os.PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)) {
            button("Let long backups finish") {
                open(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
            }
            text("Android stops background work after about ten minutes. Allow this so a large first backup can finish.", 13f, muted = true)
        }
        text("You can take these permissions back at any time in Android's Settings. IT sees that the backup is incomplete.", 13f, muted = true)
    }

    private fun open(action: String) = runCatching { startActivity(android.content.Intent(action, android.net.Uri.parse("package:$packageName"))) }.isSuccess

    private fun askForFiles() {
        if (Build.VERSION.SDK_INT < 30) return requestPermissions(arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE), REQUEST_FILES)
        // Some makers leave out the page for one app.
        if (!open(android.provider.Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION)) {
            runCatching { startActivity(android.content.Intent(android.provider.Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)) }
        }
    }

    private fun askForContacts() = requestPermissions(arrayOf(Manifest.permission.READ_CONTACTS, Manifest.permission.READ_CALL_LOG), REQUEST_CONTACTS)

    override fun onRequestPermissionsResult(code: Int, permissions: Array<String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code != REQUEST_FILES && code != REQUEST_CONTACTS) return
        // After two refusals Android stops asking; only its app settings page still can.
        val refused = permissions.indices.any { results.getOrNull(it) != PackageManager.PERMISSION_GRANTED && !shouldShowRequestPermissionRationale(permissions[it]) }
        if (refused) {
            AlertDialog.Builder(this)
                .setMessage("To allow this, open the app's settings and choose Permissions.")
                .setPositiveButton("Open settings") { _, _ -> open(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS) }
                .setNegativeButton("Not now", null)
                .show()
        }
        render()
    }

    /** Android's own screen to turn on the agent's Device Admin (uninstall protection). */
    private fun askForDeviceAdmin() {
        val i = android.content.Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
            .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, Protection.admin(this))
            .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, getString(R.string.admin_description))
        runCatching { startActivityForResult(i, REQUEST_ADMIN) }
    }

    @Deprecated("Activity result API isn't used: the app has no AndroidX")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: android.content.Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        // Report the new protection status right away.
        if (requestCode == REQUEST_ADMIN) refresh(quiet = true)
    }

    /** Report leaving to the server (it's recorded for IT), then forget the enrollment. */
    private fun leave() {
        if (agent.store.requireUnenrollCode) askForCode(null) else leaveWith(null)
    }

    private fun leaveWith(code: String?) {
        background({ agent.unenroll(code, "Leave management in the app") }) { e ->
            when {
                e == null -> render()
                // The server needs a code (or it was wrong): ask for it.
                e is UnenrollRefused && e.message.orEmpty().contains("unenroll code") ->
                    askForCode(if (code == null) null else "That code is wrong or expired. IT can generate a new one. This attempt was reported to IT.")
                else -> AlertDialog.Builder(this).setTitle("Couldn't leave management").setMessage(e.message ?: e.toString()).setPositiveButton("OK", null).show()
            }
        }
    }

    private fun askForCode(error: String?) {
        val box = EditText(this).apply {
            hint = "XXXX-XXXX-XXXX"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            typeface = Typeface.MONOSPACE
            textSize = 18f
        }
        val wrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(24), dp(8), dp(24), 0)
            addView(box)
            if (error != null) addView(TextView(this@MainActivity).apply { text = error; setTextColor(red); textSize = 13f; setPadding(0, dp(6), 0, 0) })
        }
        AlertDialog.Builder(this)
            .setTitle("Unenroll code")
            .setMessage("Your organization requires a code from IT to leave management. Ask IT for this device's code.")
            .setView(wrap)
            .setPositiveButton("Leave") { _, _ -> leaveWith(box.text.toString().trim()) }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun noticeScreen() {
        val n = agent.setting("consent_notice") ?: return statusScreen()
        text(n.optString("title"), 28f, bold = true)
        text(n.optString("text"))
        gap()
        val s = agent.store
        if (s.noticeAckRevision == Notices.revision(n)) {
            text("You acknowledged this on ${DateFormat.getDateTimeInstance().format(Date(s.noticeAckAt))}.", muted = true)
        } else {
            button("I understand") {
                Notices.acknowledge(applicationContext, s, n)
                refresh(quiet = true)
                render()
            }
        }
    }

    private fun helpDeskScreen() {
        text("Contact IT", 28f, bold = true)
        val contact = agent.helpDesk()?.optString("contact").orEmpty()
        text("Messages go to your IT team. Replies show up here and as a notification." + if (contact.isNotEmpty()) " Other ways to reach IT: $contact" else "", 13f, muted = true)
        gap(8)
        val chat = JSONArray(agent.store.chat)
        if (chat.length() == 0) text("No messages yet. Describe the problem below.", muted = true)
        for (i in 0 until chat.length()) {
            val m = chat.getJSONObject(i)
            val it = m.optBoolean("from_it")
            val who = if (it) "${m.optString("author")} (IT)" else "You"
            // Message bubbles: gray from IT on the left, accent-colored from you on the right.
            text("$who: ${m.optString("text")}", 16f).apply {
                setTextColor(if (it) label else Color.WHITE)
                background = rounded(if (it) (if (dark) 0xFF3A3A3C.toInt() else 0xFFE9E9EB.toInt()) else accent, 18)
                setPadding(dp(14), dp(8), dp(14), dp(8))
                (parent as LinearLayout).removeView(this)
                root.addView(this, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply {
                    gravity = if (it) Gravity.START else Gravity.END
                    topMargin = dp(6)
                    if (it) rightMargin = dp(48) else leftMargin = dp(48)
                })
            }
        }
        gap(8)
        // The draft and focus survive the 10-second refresh and layout changes.
        val box = input("Type a message…").apply {
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            maxLines = 5
            setText(draft)
            setSelection(draft.length)
            if (draftFocused) post { requestFocus() }
            addTextChangedListener(object : android.text.TextWatcher {
                override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
                override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
                override fun afterTextChanged(s: android.text.Editable?) { draft = s?.toString() ?: "" }
            })
            setOnFocusChangeListener { _, f -> draftFocused = f }
        }
        val send = button("Send") {}
        send.setOnClickListener {
            val t = box.text.toString().trim()
            if (t.isEmpty()) return@setOnClickListener
            send.isEnabled = false
            background({ agent.sendChat(t) }) { e ->
                send.isEnabled = true
                if (e != null) AlertDialog.Builder(this).setMessage("Couldn't send: ${e.message}").setPositiveButton("OK", null).show() else { draft = ""; render() }
            }
        }
    }

    companion object {
        private const val REQUEST_ADMIN = 7
        private const val REQUEST_FILES = 8
        private const val REQUEST_CONTACTS = 9
        @Volatile var visible = false
    }
}
