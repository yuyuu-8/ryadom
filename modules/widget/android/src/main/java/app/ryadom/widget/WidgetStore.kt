package app.ryadom.widget

import android.content.Context

/**
 * What the widget shows. Null text fields fall back to the built-in empty
 * state. `imageKey` names the downloaded picture (the post id); when it is
 * set and the file is there, the widget shows the picture instead of text.
 * `imageKind` is "photo" (fills the widget) or "drawing" (shown whole).
 */
data class WidgetContent(
  val title: String?,
  val body: String?,
  val footer: String?,
  val imageKey: String? = null,
  val imageKind: String? = null,
  /** The id of the post on show; lets a "deleted" push message take it down. */
  val postKey: String? = null,
)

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
      .putString("imageKey", content.imageKey)
      .putString("imageKind", content.imageKind)
      .putString("postKey", content.postKey)
    if (now) editor.commit() else editor.apply()
  }

  fun load(context: Context): WidgetContent {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    return WidgetContent(
      prefs.getString("title", null),
      prefs.getString("body", null),
      prefs.getString("footer", null),
      prefs.getString("imageKey", null),
      prefs.getString("imageKind", null),
      prefs.getString("postKey", null),
    )
  }

  /** Forgets everything, the partner's picture included. */
  fun clear(context: Context) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().commit()
    WidgetImage.delete(context)
  }
}
