package dev.opendirectory.shared

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.Drawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.view.Gravity

/**
 * One color per section, for the icon tiles. The numbers mirror
 * design/icons/sections.json; ./scripts/lint.sh checks they still match.
 */
enum class Section(private val rgb: Int) {
    OVERVIEW(0x0A84FF),
    DIRECTORY(0x2F7BF6),
    ENDPOINTS(0x5E5CE6),
    POLICY(0x24A148),
    MONITORING(0xA550DC),
    ADMINISTRATION(0x76767E);

    /** A white glyph on a small tile in this section's color, [size] dp square. */
    fun tile(c: Context, icon: Int, size: Int): Drawable {
        val px = (size * c.resources.displayMetrics.density).toInt()
        val glyph = px * 58 / 100
        val bg = gradient(rgb or 0xFF000000.toInt(), 0.32f).apply { cornerRadius = px * 0.28f }
        return LayerDrawable(arrayOf(bg, c.getDrawable(icon)!!)).apply {
            setLayerSize(0, px, px)
            setLayerSize(1, glyph, glyph)
            setLayerGravity(1, Gravity.CENTER)
            setBounds(0, 0, px, px)
        }
    }

    companion object {
        /** The round background behind a person's initials, in a color taken from their name. */
        fun avatar(name: String): Drawable =
            gradient(Color.HSVToColor(floatArrayOf((name.sumOf { it.code } % 360).toFloat(), 0.68f, 0.74f)), 0.32f).apply { shape = GradientDrawable.OVAL }

        fun initials(name: String) = name.split(Regex("\\s+")).filter { it.isNotEmpty() }.take(2).joinToString("") { it.take(1).uppercase() }.ifEmpty { "?" }

        /** Lighter at the top, like light falling on it from above. */
        private fun gradient(color: Int, light: Float) = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, intArrayOf(lighter(color, light), color, color))

        private fun lighter(c: Int, by: Float): Int {
            fun up(v: Int) = (v + (255 - v) * by).toInt()
            return Color.rgb(up(Color.red(c)), up(Color.green(c)), up(Color.blue(c)))
        }
    }
}
