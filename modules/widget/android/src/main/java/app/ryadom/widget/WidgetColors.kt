package app.ryadom.widget

import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Color
import android.os.Build
import android.widget.RemoteViews

/**
 * The couple's colour on the widgets. The app stores the colour's key; the
 * tones are the same as in the app (src/lib/palette.ts, checked by a test).
 * Light or dark follows the phone, as widgets always do.
 */
object WidgetColors {
  private val baseTones = mapOf(
    "rose" to "#E8456B",
    "coral" to "#DC4F2E",
    "amber" to "#B36E00",
    "green" to "#2B9A66",
    "teal" to "#0F8F9E",
    "blue" to "#3878DE",
    "violet" to "#7A58E0",
    "plum" to "#B845B0",
  )

  private fun isNight(context: Context) =
    (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

  /** `amount` of `other` mixed into `color`: 0 keeps the colour, 1 replaces it. */
  private fun mix(color: Int, other: Int, amount: Float): Int {
    fun part(a: Int, b: Int) = Math.round(a + (b - a) * amount)
    return Color.rgb(
      part(Color.red(color), Color.red(other)),
      part(Color.green(color), Color.green(other)),
      part(Color.blue(color), Color.blue(other)),
    )
  }

  private fun base(context: Context): Int? =
    baseTones[CoupleStore.load(context).color]?.let { Color.parseColor(it) }

  /** Names, the day count, the notification's mark. Pink until the couple picks a colour. */
  fun accent(context: Context): Int {
    val tone = base(context) ?: return context.getColor(R.color.ryadom_widget_accent)
    // On a dark background the base tone is too heavy: lightened, as in the app.
    return if (isNight(context)) mix(tone, Color.WHITE, 0.28f) else tone
  }

  /** The widget's own background: white or near black, with a breath of the couple's colour. */
  private fun surface(context: Context): Int {
    val plain = context.getColor(R.color.ryadom_widget_surface)
    val tone = base(context) ?: return plain
    return mix(plain, tone, if (isNight(context)) 0.10f else 0.07f)
  }

  /**
   * Colours one widget. The background can be tinted from Android 12 on;
   * older phones keep the plain background and get the coloured text only.
   */
  fun apply(context: Context, views: RemoteViews, root: Int, vararg accented: Int) {
    val accent = accent(context)
    for (id in accented) views.setTextColor(id, accent)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      views.setColorStateList(root, "setBackgroundTintList", ColorStateList.valueOf(surface(context)))
    }
  }
}
