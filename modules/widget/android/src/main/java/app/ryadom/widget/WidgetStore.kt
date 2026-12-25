package app.ryadom.widget

import android.content.Context

/** What the widget shows. Null fields fall back to the built-in empty state. */
data class WidgetContent(val title: String?, val body: String?, val footer: String?)

/**
 * Widget content lives in SharedPreferences so the widget can be redrawn when
 * the app process is not running (after a reboot, or when the launcher asks).
 */
object WidgetStore {
  private const val PREFS = "ryadom_widget"

  /**
   * `now` writes to disk before returning. Used when a push arrives with the
   * app closed: the process may be stopped right after, and a background
   * write could be lost.
   */
  fun save(context: Context, content: WidgetContent, now: Boolean = false) {
    val editor = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putString("title", content.title)
      .putString("body", content.body)
      .putString("footer", content.footer)
    if (now) editor.commit() else editor.apply()
  }

  fun load(context: Context): WidgetContent {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    return WidgetContent(
      prefs.getString("title", null),
      prefs.getString("body", null),
      prefs.getString("footer", null),
    )
  }

  fun clear(context: Context) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
  }
}
