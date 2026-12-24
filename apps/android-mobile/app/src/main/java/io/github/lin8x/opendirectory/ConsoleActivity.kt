package io.github.lin8x.opendirectory

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import dev.opendirectory.shared.AboutView
import dev.opendirectory.shared.AdaptiveFrame
import dev.opendirectory.shared.Section
import dev.opendirectory.shared.UpdateJob
import org.json.JSONArray
import org.json.JSONObject
import java.text.DateFormat
import java.time.Instant
import java.util.Date

/**
 * OpenDirectory for Android: a read-only view of a Management Server.
 *
 * Screens: Overview (counts and recent activity), Users, Endpoints, Audit
 * log and About and updates. Nothing here changes the directory; use the
 * Admin Center or the web console for that. Built from plain platform
 * views so the APK stays tiny and starts instantly.
 */
class ConsoleActivity : Activity() {
    private lateinit var root: LinearLayout
    private val ui = Handler(Looper.getMainLooper())
    private val prefs by lazy { getSharedPreferences("session", Context.MODE_PRIVATE) }
    private var api: Api? = null
    private var tab = "overview"
    private var data: Any? = null
    private var filter = ""
    private var pendingConnect: Pair<String, String>? = null
    private lateinit var frame: AdaptiveFrame
    private var searchBox: EditText? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // The layout follows this window's size, not the device type (AdaptiveFrame, apps/window-shapes.json).
        frame = AdaptiveFrame(this)
        root = frame.content
        setContentView(frame.root)
        val url = prefs.getString("url", null)
        val fp = prefs.getString("fingerprint", null)
        val token = prefs.getString("token", null)
        if (url != null && fp != null && token != null) api = Api(url, fp, token)
        UpdateJob.schedule(applicationContext)
        handle(intent)
        render()
    }

    /** Resizing, rotating, folding or split screen: move the navigation, keep the page and what's typed. */
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        frame.onResize()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
        render()
    }

    /** opendirectory://connect?url=…&fingerprint=… links prefill the sign-in screen. */
    private fun handle(i: Intent?) {
        if (i?.getStringExtra("screen") == "about") tab = "about"
        val u: Uri = i?.data ?: return
        if (u.scheme == "opendirectory" && u.host == "connect") {
            val url = u.getQueryParameter("url") ?: return
            pendingConnect = url to (u.getQueryParameter("fingerprint") ?: "")
        }
    }

    // ------------------------------------------------------------ look

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private val dark get() = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    private val accent get() = if (dark) 0xFF0A84FF.toInt() else 0xFF007AFF.toInt()
    private val green get() = if (dark) 0xFF30D158.toInt() else 0xFF248A3D.toInt()
    private val red get() = if (dark) 0xFFFF453A.toInt() else 0xFFFF3B30.toInt()
    private val card get() = if (dark) 0xFF1C1C1E.toInt() else Color.WHITE
    private val fill get() = if (dark) 0x3D767680 else 0x1F767680
    private val label get() = if (dark) Color.WHITE else Color.BLACK
    private val secondary get() = if (dark) 0x99EBEBF5.toInt() else 0x993C3C43.toInt()

    private fun rounded(color: Int, radius: Int) = GradientDrawable().apply { setColor(color); cornerRadius = dp(radius).toFloat() }

    private fun text(s: CharSequence, size: Float = 17f, bold: Boolean = false, color: Int = label, into: LinearLayout = root) = TextView(this).apply {
        text = s
        textSize = size
        setTextColor(color)
        if (bold) typeface = Typeface.create("sans-serif", Typeface.BOLD)
        setPadding(0, dp(3), 0, dp(3))
        setTextIsSelectable(true)
        into.addView(this)
    }

    private fun button(t: String, primary: Boolean = true, onClick: () -> Unit) = Button(this).apply {
        text = t
        isAllCaps = false
        textSize = 17f
        stateListAnimator = null
        background = rounded(if (primary) accent else fill, 12)
        setTextColor(if (primary) Color.WHITE else accent)
        setOnClickListener { onClick() }
        root.addView(this, LinearLayout.LayoutParams(MATCH_PARENT, dp(50)).apply { topMargin = dp(10) })
    }

    private fun input(hint: String, value: String = "", type: Int = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS) = EditText(this).apply {
        this.hint = hint
        setText(value)
        inputType = type
        textSize = 17f
        setTextColor(label)
        setHintTextColor(secondary)
        background = rounded(card, 10)
        setPadding(dp(14), dp(12), dp(14), dp(12))
        root.addView(this, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(8) })
    }

    /** A grouped row: an optional picture (section tile or avatar), title, subtitle and an optional status dot. */
    private fun row(title: String, subtitle: String, dot: Int? = null, picture: View? = null) {
        val r = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            background = rounded(card, 12)
            setPadding(dp(14), dp(10), dp(14), dp(10))
        }
        if (picture != null) r.addView(picture, LinearLayout.LayoutParams(dp(32), dp(32)).apply { rightMargin = dp(12) })
        if (dot != null && picture == null) r.addView(View(this).apply { background = rounded(dot, 5) }, LinearLayout.LayoutParams(dp(10), dp(10)).apply { rightMargin = dp(12) })
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        text(title, 16f, into = col)
        if (subtitle.isNotEmpty()) text(subtitle, 13f, color = secondary, into = col)
        r.addView(col, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
        if (dot != null && picture != null) r.addView(View(this).apply { background = rounded(dot, 5) }, LinearLayout.LayoutParams(dp(10), dp(10)).apply { leftMargin = dp(12) })
        root.addView(r, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(6) })
    }

    private fun tile(icon: Int, section: Section, size: Int = 32) = ImageView(this).apply { setImageDrawable(section.tile(context, icon, size)); importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO }

    private fun avatar(name: String) = TextView(this).apply {
        text = Section.initials(name)
        textSize = 13f
        typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        setTextColor(Color.WHITE)
        gravity = Gravity.CENTER
        includeFontPadding = false
        background = Section.avatar(name)
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    /** Nothing to show: a large tile in the section's color, a title and what to do next. */
    private fun empty(icon: Int, section: Section, title: String, body: String) {
        gap(28)
        root.addView(tile(icon, section, 56), LinearLayout.LayoutParams(dp(56), dp(56)).apply { gravity = Gravity.CENTER_HORIZONTAL; bottomMargin = dp(10) })
        text(title, 17f, bold = true).gravity = Gravity.CENTER
        text(body, 14f, color = secondary).gravity = Gravity.CENTER
        gap(16)
    }

    private fun gap(h: Int = 12) = root.addView(View(this), LinearLayout.LayoutParams(MATCH_PARENT, dp(h)))

    private fun alert(msg: String) = AlertDialog.Builder(this).setMessage(msg).setPositiveButton("OK", null).show()

    private fun <T> background(work: () -> T, done: (Result<T>) -> Unit) {
        Thread {
            val r = runCatching(work)
            ui.post { if (!isDestroyed) done(r) }
        }.start()
    }

    private fun ago(iso: String?): String {
        if (iso.isNullOrEmpty() || iso == "null") return "never"
        return runCatching {
            val t = Instant.parse(iso).toEpochMilli()
            val s = (System.currentTimeMillis() - t) / 1000
            when {
                s < 60 -> "just now"
                s < 3600 -> "${s / 60} min ago"
                s < 86400 -> "${s / 3600} h ago"
                s < 30 * 86400 -> "${s / 86400} d ago"
                else -> DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(t))
            }
        }.getOrDefault(iso)
    }

    // ------------------------------------------------------------ screens

    private fun render() {
        root.removeAllViews()
        searchBox = null
        if (api == null) { frame.setNav(emptyList(), null) {}; return signIn() }
        nav()
        when (tab) {
            "about" -> AboutView(this, "OpenDirectory.apk").render(LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; root.addView(this) }).also { appIcons(); signOutButton() }
            else -> {
                val d = data
                if (d == null) {
                    text("Loading…", color = secondary)
                    load()
                    return
                }
                when (tab) {
                    "overview" -> overview(d as JSONObject)
                    "users" -> users(d as JSONArray)
                    "endpoints" -> endpoints(d as JSONArray)
                    "audit" -> audit(d as JSONArray)
                }
                button("Refresh", primary = false) { data = null; render() }
            }
        }
    }

    private val destinations = listOf(
        AdaptiveFrame.Destination("overview", "Overview", icon = R.drawable.ic_section_overview),
        AdaptiveFrame.Destination("users", "Users", icon = R.drawable.ic_section_users, section = Section.DIRECTORY),
        AdaptiveFrame.Destination("endpoints", "Devices", icon = R.drawable.ic_section_devices, section = Section.ENDPOINTS),
        AdaptiveFrame.Destination("audit", "Audit log", "Audit", R.drawable.ic_section_audit, Section.MONITORING),
        AdaptiveFrame.Destination("about", "About and updates", "About", R.drawable.ic_section_about, Section.ADMINISTRATION),
    )

    private fun nav() = frame.setNav(destinations, tab) { id -> tab = id; data = null; filter = ""; render() }

    private fun load() {
        val a = api ?: return
        val which = tab
        background({
            when (which) {
                "overview" -> a.overview()
                "users" -> a.users()
                "endpoints" -> a.endpoints()
                else -> a.audit()
            }
        }) { r ->
            r.onSuccess { if (tab == which) { data = it; render() } }
                .onFailure { e ->
                    if (e is Api.Failure && e.status == 401) { signOut(); alert("Your session ended. Sign in again."); return@onFailure }
                    root.removeAllViews()
                    text(e.message ?: e.toString(), color = red)
                    button("Try again") { render() }
                    signOutButton()
                }
        }
    }

    private fun overview(o: JSONObject) {
        text(o.optString("organization", "Directory"), 28f, bold = true)
        text(o.optString("domain"), 15f, color = secondary)
        gap()
        val c = o.optJSONObject("counts") ?: JSONObject()
        val online = c.optInt("endpoints_online")
        val total = c.optInt("endpoints")
        row("Endpoints", "$online of $total online", if (total == 0 || online == total) green else accent, tile(R.drawable.ic_section_devices, Section.ENDPOINTS))
        row("Not compliant", "${c.optInt("endpoints_noncompliant")} endpoints", if (c.optInt("endpoints_noncompliant") > 0) red else green, tile(R.drawable.ic_section_compliance, Section.ENDPOINTS))
        row("Not seen for 14 days", "${c.optInt("endpoints_stale")} endpoints", picture = tile(R.drawable.ic_section_stale, Section.ENDPOINTS))
        row("Users", "${c.optInt("users_enabled")} enabled of ${c.optInt("users")}, ${c.optInt("admins")} admins", picture = tile(R.drawable.ic_section_users, Section.DIRECTORY))
        row("Security groups", "${c.optInt("groups")}", picture = tile(R.drawable.ic_section_groups, Section.DIRECTORY))
        row("Organizational units", "${c.optInt("ous")}", picture = tile(R.drawable.ic_section_ous, Section.DIRECTORY))
        row("Group Policy Objects", "${c.optInt("policies")}", picture = tile(R.drawable.ic_section_policy, Section.POLICY))
        row("Jobs running", "${c.optInt("jobs_running")}", picture = tile(R.drawable.ic_section_jobs, Section.ENDPOINTS))
        gap()
        text("Recent activity", 20f, bold = true)
        val recent = o.optJSONArray("recent_activity") ?: JSONArray()
        for (i in 0 until recent.length()) {
            val e = recent.getJSONObject(i)
            row("${e.optString("action")} · ${e.optString("target")}", "${e.optString("actor")}, ${ago(e.optString("at"))}")
        }
    }

    private fun search(hint: String) {
        val box = input(hint, filter)
        searchBox = box
        box.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
            override fun afterTextChanged(s: Editable?) {
                filter = s?.toString() ?: ""
                ui.removeCallbacksAndMessages("search")
                ui.postAtTime({ render(); searchBox?.apply { requestFocus(); setSelection(text.length) } }, "search", android.os.SystemClock.uptimeMillis() + 400)
            }
        })
    }

    private fun matches(vararg fields: String) = filter.isBlank() || fields.any { it.contains(filter.trim(), ignoreCase = true) }

    private fun users(a: JSONArray) {
        search("Search users")
        var shown = 0
        for (i in 0 until a.length()) {
            val u = a.getJSONObject(i)
            val name = u.optString("display_name").ifEmpty { u.optString("username") }
            if (!matches(name, u.optString("username"), u.optString("email"), u.optString("department"))) continue
            val bits = listOf(u.optString("username"), u.optString("title"), u.optString("department")).filter { it.isNotEmpty() }
            val state = if (!u.optBoolean("enabled", true)) " · disabled" else if (u.optString("role") == "admin") " · admin" else ""
            row(name, bits.joinToString(" · ") + state + " · last sign-in ${ago(u.optString("last_login_at"))}", if (u.optBoolean("enabled", true)) green else secondary, avatar(name))
            shown++
        }
        if (shown == 0) empty(R.drawable.ic_section_users, Section.DIRECTORY, if (a.length() == 0) "No users yet" else "No users match", if (a.length() == 0) "Create users in the Admin Center to see them here." else "Try another search.")
    }

    private fun endpoints(a: JSONArray) {
        search("Search devices")
        var shown = 0
        for (i in 0 until a.length()) {
            val e = a.getJSONObject(i)
            val inv = e.optJSONObject("inventory") ?: JSONObject()
            val os = inv.optString("os_name").ifEmpty { e.optString("os") }
            if (!matches(e.optString("hostname"), os, e.optString("public_ip"))) continue
            val bad = (e.optJSONArray("compliance") ?: JSONArray()).let { c -> (0 until c.length()).count { c.getJSONObject(it).optString("state") in setOf("non_compliant", "failed") } }
            val online = e.optBoolean("online")
            row(
                e.optString("hostname"),
                "$os · agent ${e.optString("agent_version")} · " + (if (online) "online" else "last seen ${ago(e.optString("last_seen_at"))}") + if (bad > 0) " · $bad not compliant" else "",
                if (online) green else secondary,
            )
            shown++
        }
        if (shown == 0) empty(R.drawable.ic_section_devices, Section.ENDPOINTS, if (a.length() == 0) "No devices yet" else "No devices match", if (a.length() == 0) "Enroll a computer in the Admin Center to see it here." else "Try another search.")
    }

    private fun audit(a: JSONArray) {
        search("Search the audit log")
        var shown = 0
        for (i in 0 until a.length()) {
            val e = a.getJSONObject(i)
            if (!matches(e.optString("action"), e.optString("target"), e.optString("actor"), e.optString("details"))) continue
            row("${e.optString("action")} · ${e.optString("target")}", listOf(e.optString("actor"), ago(e.optString("at")), e.optString("details")).filter { it.isNotEmpty() }.joinToString(" · "))
            shown++
        }
        if (shown == 0) empty(R.drawable.ic_section_audit, Section.MONITORING, if (a.length() == 0) "No entries yet" else "No entries match", if (a.length() == 0) "Changes to the directory show up here." else "Try another search.")
    }

    /** The App icon picker: four to a row, the current one marked. */
    private fun appIcons() {
        gap(20)
        text("App icon", 20f, bold = true)
        val current = AppIcon.current(this)
        AppIcon.entries.chunked(4).forEach { icons ->
            val line = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            icons.forEach { icon ->
                val cell = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    gravity = Gravity.CENTER_HORIZONTAL
                    background = rounded(if (icon == current) fill else Color.TRANSPARENT, 14)
                    if (icon == current) (background as GradientDrawable).setStroke(dp(2), accent)
                    setPadding(dp(4), dp(10), dp(4), dp(8))
                    contentDescription = icon.label
                    isSelected = icon == current
                    setOnClickListener { if (icon != AppIcon.current(context)) { icon.choose(context); render() } }
                }
                cell.addView(ImageView(this).apply { setImageResource(icon.picture) }, LinearLayout.LayoutParams(dp(52), dp(52)))
                cell.addView(TextView(this).apply { text = icon.label; textSize = 13f; setTextColor(label); gravity = Gravity.CENTER; setPadding(0, dp(6), 0, 0) })
                line.addView(cell, LinearLayout.LayoutParams(0, WRAP_CONTENT, 1f))
            }
            root.addView(line, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT).apply { topMargin = dp(6) })
        }
        text("Changes the icon on the home screen and in the app list. Android may close the app while it switches. Some launchers remove the home screen shortcut when the icon changes. Add it again from the app list.", 13f, color = secondary)
    }

    private fun signOutButton() = button("Sign out", primary = false) {
        val a = api
        background({ a?.logout() }) { signOut() }
    }

    private fun signOut() {
        api = null
        data = null
        prefs.edit().remove("token").apply()
        render()
    }

    private fun signIn() {
        text("OpenDirectory", 30f, bold = true)
        text("Sign in to your Management Server to see your directory, devices and audit log. This app is read-only.", 15f, color = secondary)
        gap()
        val pc = pendingConnect
        val url = input("Server address, for example https://od.example.com:8443", pc?.first ?: prefs.getString("url", "") ?: "", InputType.TYPE_TEXT_VARIATION_URI)
        val fp = input("TLS fingerprint (optional: Settings in the Admin Center)", pc?.second ?: prefs.getString("fingerprint", "") ?: "")
        fp.typeface = Typeface.MONOSPACE
        val user = input("Username", prefs.getString("username", "") ?: "")
        val pass = input("Password", type = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD)
        val otp = input("Authenticator code (if your account uses one)", type = InputType.TYPE_CLASS_NUMBER)
        button("Sign in") {
            val u = url.text.toString().trim().let { if (it.startsWith("https://")) it else "https://$it" }.trimEnd('/')
            val given = Api.normalize(fp.text.toString())
            background({
                val seen = Api.probe(u)
                if (given.isNotEmpty() && given != seen) throw Api.Failure("The server's certificate fingerprint is sha256:$seen, which doesn't match the one you entered. Don't continue unless you expected this.")
                seen
            }) { r ->
                r.onFailure { alert(it.message ?: it.toString()) }.onSuccess { seen ->
                    val go = {
                        val a = Api(u, seen)
                        background({ a.login(user.text.toString().trim(), pass.text.toString(), otp.text.toString()) }) { lr ->
                            lr.onFailure { alert(it.message ?: it.toString()) }.onSuccess {
                                prefs.edit().putString("url", u).putString("fingerprint", seen).putString("token", a.token)
                                    .putString("username", user.text.toString().trim()).apply()
                                api = a
                                pendingConnect = null
                                tab = "overview"
                                render()
                            }
                        }
                    }
                    if (given.isEmpty()) {
                        // Trust on first use: show the fingerprint so it can be compared with the Admin Center.
                        AlertDialog.Builder(this)
                            .setTitle("Trust this server?")
                            .setMessage("Its certificate fingerprint is\n\nsha256:$seen\n\nCompare it with Settings → Server & connection in the Admin Center. This app will only talk to this certificate from now on.")
                            .setPositiveButton("Trust") { _, _ -> go() }
                            .setNegativeButton("Cancel", null)
                            .show()
                    } else go()
                }
            }
        }
        gap(24)
        text("About and updates", 15f, color = accent).apply { setTextIsSelectable(false) /* or the first tap only focuses it */ }.setOnClickListener { tab = "about"; root.removeAllViews(); AboutView(this, "OpenDirectory.apk").render(LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; root.addView(this) }); appIcons() }
    }
}
