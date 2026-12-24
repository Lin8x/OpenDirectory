package dev.opendirectory.shared

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * Adaptive layout: the app picks its layout from the space its window
 * actually has (width and height in dp), never from the device type. A
 * phone, a tablet in split screen, a folded foldable and a resizable
 * desktop window all get the same rules.
 *
 * The numbers mirror apps/window-shapes.json, the one place they are named
 * for every OpenDirectory app; ./scripts/test.sh checks they still match.
 */
enum class WindowShape(val id: String) {
    NARROW("narrow"), MEDIUM("medium"), WIDE("wide"), VERY_WIDE("very-wide"), SHORT_WIDE("short-wide"), VERY_SHORT("very-short");

    /** Where the navigation goes for this shape. */
    val nav: Nav get() = when (this) {
        NARROW -> Nav.BOTTOM
        WIDE, VERY_WIDE -> Nav.SIDEBAR
        else -> Nav.RAIL
    }

    val short: Boolean get() = this == SHORT_WIDE || this == VERY_SHORT

    enum class Nav { BOTTOM, RAIL, SIDEBAR }

    companion object {
        // apps/window-shapes.json: width
        const val WIDTH_COMPACT = 600
        const val WIDTH_EXPANDED = 840
        const val WIDTH_LARGE = 1200
        const val WIDTH_EXTRA_LARGE = 1600
        // apps/window-shapes.json: height
        const val HEIGHT_VERY_SHORT = 360
        const val HEIGHT_SHORT = 480
        // apps/window-shapes.json: tall
        const val TALL_MAX_ASPECT = 0.62
        const val TALL_MAX_WIDTH = 840
        // apps/window-shapes.json: readableWidth
        const val READABLE_WIDTH = 1280
        const val READABLE_WIDTH_VERY_WIDE = 1560

        fun of(widthDp: Int, heightDp: Int): WindowShape = when {
            heightDp < HEIGHT_VERY_SHORT -> VERY_SHORT
            heightDp < HEIGHT_SHORT -> SHORT_WIDE
            widthDp < WIDTH_COMPACT || (widthDp.toDouble() / heightDp <= TALL_MAX_ASPECT && widthDp < TALL_MAX_WIDTH) -> NARROW
            widthDp < WIDTH_EXPANDED -> MEDIUM
            widthDp < WIDTH_EXTRA_LARGE -> WIDE
            else -> VERY_WIDE
        }

        /** The activity window's current shape (in multi-window and freeform windows this is the window, not the screen). */
        fun of(a: Activity): WindowShape = of(a.resources.configuration.screenWidthDp, a.resources.configuration.screenHeightDp)
    }
}

/**
 * The frame both Android apps draw into: the page ([content], inside a
 * scroll view) plus navigation that moves with the window's shape. Bottom
 * navigation in the phone layout, a rail on medium and short windows, a
 * sidebar on wide ones. Changing shape only moves the navigation: the page
 * views, what's typed in them, focus and the scroll position are kept.
 *
 * Declare `android:configChanges="screenSize|smallestScreenSize|screenLayout|orientation"`
 * on the activity and call [onResize] from onConfigurationChanged.
 */
class AdaptiveFrame(private val a: Activity) {
    /** [icon] and [section] draw a colored tile in the rail and the sidebar. Bottom tabs stay plain. */
    data class Destination(val id: String, val label: String, val short: String = label, val icon: Int = 0, val section: Section = Section.OVERVIEW)

    val content = LinearLayout(a).apply { orientation = LinearLayout.VERTICAL }
    val scroll = ScrollView(a).apply { isFillViewport = true; addView(content) }
    val root = LinearLayout(a).apply { fitsSystemWindows = true }

    var shape = WindowShape.of(a)
        private set
    private var destinations: List<Destination> = emptyList()
    private var selected: String? = null
    private var onSelect: (String) -> Unit = {}
    private var navView: View? = null
    private var keyboard = false

    init {
        root.setOnApplyWindowInsetsListener { v, insets ->
            // The on-screen keyboard hides the bottom bar so the field being typed in keeps the room.
            val ime = Build.VERSION.SDK_INT >= 30 && insets.isVisible(WindowInsets.Type.ime())
            if (ime != keyboard) { keyboard = ime; navView?.takeIf { shape.nav == WindowShape.Nav.BOTTOM }?.visibility = if (ime) View.GONE else View.VISIBLE }
            v.onApplyWindowInsets(insets)
        }
        arrange()
    }

    fun dp(v: Int) = (v * a.resources.displayMetrics.density).toInt()
    private val dark get() = (a.resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) == android.content.res.Configuration.UI_MODE_NIGHT_YES
    private val label get() = if (dark) Color.WHITE else Color.BLACK
    private val secondary get() = if (dark) 0x99EBEBF5.toInt() else 0x993C3C43.toInt()
    private val accent get() = if (dark) 0xFF0A84FF.toInt() else 0xFF007AFF.toInt()
    private val bar get() = if (dark) 0xFF1C1C1E.toInt() else 0xFFF9F9F9.toInt()
    private val selection get() = if (dark) 0x3D767680 else 0x1F767680

    /** Sets the destinations shown in the navigation; an empty list hides it (sign-in screens). */
    fun setNav(items: List<Destination>, current: String?, select: (String) -> Unit) {
        onSelect = select
        if (items == destinations && current == selected) return
        destinations = items
        selected = current
        arrange(keepScroll = false)
    }

    /** Call from onConfigurationChanged. Re-arranges only if the shape changed. */
    fun onResize() {
        val next = WindowShape.of(a)
        if (next != shape) { shape = next; arrange() } else padContent()
    }

    private fun arrange(keepScroll: Boolean = true) {
        val focused = a.currentFocus
        val y = if (keepScroll) scroll.scrollY else 0
        root.removeAllViews()
        (scroll.parent as? ViewGroup)?.removeView(scroll)
        val nav = if (destinations.isEmpty()) null else when (shape.nav) {
            WindowShape.Nav.BOTTOM -> bottomBar()
            WindowShape.Nav.RAIL -> rail()
            WindowShape.Nav.SIDEBAR -> sidebar()
        }
        navView = nav
        if (shape.nav == WindowShape.Nav.BOTTOM) {
            root.orientation = LinearLayout.VERTICAL
            root.addView(scroll, LinearLayout.LayoutParams(MATCH_PARENT, 0, 1f))
            nav?.let { root.addView(it, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT)); if (keyboard) it.visibility = View.GONE }
        } else {
            root.orientation = LinearLayout.HORIZONTAL
            nav?.let { root.addView(it, LinearLayout.LayoutParams(if (shape.nav == WindowShape.Nav.RAIL) dp(if (shape.short) 72 else 84) else dp(220), MATCH_PARENT)) }
            root.addView(scroll, LinearLayout.LayoutParams(0, MATCH_PARENT, 1f))
        }
        padContent()
        scroll.post { scroll.scrollTo(0, y); focused?.takeIf { it.isAttachedToWindow }?.requestFocus() }
    }

    /** Page margins by shape; on wide windows the page keeps a readable width instead of stretching. */
    private fun padContent() {
        val cfg = a.resources.configuration
        val navWidth = when {
            destinations.isEmpty() -> 0
            shape.nav == WindowShape.Nav.SIDEBAR -> 220
            shape.nav == WindowShape.Nav.RAIL -> if (shape.short) 72 else 84
            else -> 0
        }
        val readable = if (shape == WindowShape.VERY_WIDE) WindowShape.READABLE_WIDTH_VERY_WIDE else if (destinations.isEmpty()) 520 else WindowShape.READABLE_WIDTH
        val avail = cfg.screenWidthDp - navWidth
        val side = maxOf(if (shape == WindowShape.NARROW) 20 else 24, (avail - readable) / 2)
        val (top, bottom) = when (shape) {
            WindowShape.VERY_SHORT -> 4 to 8
            WindowShape.SHORT_WIDE -> 8 to 12
            else -> 24 to 24
        }
        content.setPadding(dp(side), dp(top), dp(side), dp(bottom))
    }

    private fun item(d: Destination, vertical: Boolean, big: Boolean): Button = Button(a).apply {
        val on = d.id == selected
        text = if (vertical) d.short else d.label
        isAllCaps = false
        stateListAnimator = null
        minHeight = 0
        minimumHeight = 0
        textSize = if (vertical) 12f else 15f
        setTextColor(if (on) accent else if (vertical) secondary else label)
        typeface = Typeface.create("sans-serif-medium", if (on) Typeface.BOLD else Typeface.NORMAL)
        gravity = if (vertical) Gravity.CENTER else Gravity.CENTER_VERTICAL or Gravity.START
        setPadding(dp(if (vertical) 2 else 12), 0, dp(if (vertical) 2 else 12), 0)
        background = if (on && !big) GradientDrawable().apply { setColor(selection); cornerRadius = dp(10).toFloat() } else null
        if (d.icon != 0 && !big && !(vertical && shape.short)) {
            val tile = d.section.tile(a, d.icon, if (vertical) 26 else 24)
            if (vertical) {
                setCompoundDrawables(null, tile, null, null)
                compoundDrawablePadding = dp(2)
                setPadding(dp(2), dp(4), dp(2), dp(2))
            } else {
                setCompoundDrawablesRelative(tile, null, null, null)
                compoundDrawablePadding = dp(10)
            }
        }
        contentDescription = d.label
        setOnClickListener { if (d.id != selected) onSelect(d.id) }
    }

    /** Phone layout: equal tabs along the bottom, 56dp tall (comfortably above the 48dp touch-target minimum). */
    private fun bottomBar() = LinearLayout(a).apply {
        orientation = LinearLayout.HORIZONTAL
        setBackgroundColor(bar)
        for (d in destinations) addView(item(d, vertical = true, big = true), LinearLayout.LayoutParams(0, dp(56), 1f))
    }

    /** Medium and short windows: a navigation rail down the side. */
    private fun rail() = ScrollView(a).apply {
        setBackgroundColor(bar)
        addView(LinearLayout(a).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(6), dp(if (shape.short) 4 else 12), dp(6), dp(8))
            for (d in destinations) addView(item(d, vertical = true, big = false), LinearLayout.LayoutParams(MATCH_PARENT, dp(if (shape.short) 44 else 52)).apply { bottomMargin = dp(4) })
        })
    }

    /** Wide windows: a sidebar with full labels. */
    private fun sidebar() = ScrollView(a).apply {
        setBackgroundColor(bar)
        addView(LinearLayout(a).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(10), dp(20), dp(10), dp(12))
            addView(TextView(a).apply {
                text = "OpenDirectory"
                textSize = 13f
                setTextColor(secondary)
                setPadding(dp(12), 0, 0, dp(10))
            })
            for (d in destinations) addView(item(d, vertical = false, big = false), LinearLayout.LayoutParams(MATCH_PARENT, dp(40)).apply { bottomMargin = dp(2) })
        })
    }
}
