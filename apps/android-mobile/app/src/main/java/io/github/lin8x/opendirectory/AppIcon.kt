package io.github.lin8x.opendirectory

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager

/**
 * The launcher icon. Each version is an activity alias in the manifest with
 * its own icon; choosing one turns that alias on and the others off. The
 * icons are exported by scripts/icons.sh.
 */
enum class AppIcon(val label: String, private val alias: String, val picture: Int) {
    DEFAULT("Default", "MainActivity", R.mipmap.ic_launcher),
    DARK("Dark", "IconDark", R.mipmap.ic_launcher_dark),
    LIGHT("Light", "IconLight", R.mipmap.ic_launcher_light),
    MINIMAL("Minimal", "IconMinimal", R.mipmap.ic_launcher_minimal),
    TEAL("Teal", "IconTeal", R.mipmap.ic_launcher_teal),
    FOREST("Forest", "IconForest", R.mipmap.ic_launcher_forest),
    SUNSET("Sunset", "IconSunset", R.mipmap.ic_launcher_sunset),
    GRAPE("Grape", "IconGrape", R.mipmap.ic_launcher_grape);

    // Aliases sit next to the activity, in a package that differs from the application ID in its capitals.
    private fun component(c: Context) = ComponentName(c.packageName, "${ConsoleActivity::class.java.name.substringBeforeLast('.')}.$alias")

    private fun isOn(c: Context) = when (c.packageManager.getComponentEnabledSetting(component(c))) {
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
        PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> this == DEFAULT
        else -> false
    }

    private fun set(c: Context, on: Boolean) = c.packageManager.setComponentEnabledSetting(
        component(c),
        if (on) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
        PackageManager.DONT_KILL_APP,
    )

    /** Turns this one on before the others go off, so the app never leaves the launcher. */
    fun choose(c: Context) {
        set(c, true)
        entries.filter { it != this && it.isOn(c) }.forEach { it.set(c, false) }
    }

    companion object {
        fun current(c: Context) = entries.firstOrNull { it.isOn(c) } ?: DEFAULT
    }
}
