package app.ryadom.widget

import android.content.Context
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Started by the system when a push message arrives, whether or not the app
 * is running. The messages carry data only, so nothing is shown by the system
 * itself: this service redraws the widget and shows a notification with
 * sound. A photo or drawing arrives as a short-lived link, and the picture is
 * downloaded here.
 */
class RyadomMessagingService : FirebaseMessagingService() {
  override fun onMessageReceived(message: RemoteMessage) {
    PushHandler.handle(applicationContext, message.data)
  }

  // Nothing to do here: the app reads the current token each time it opens
  // and registers it with the server.
  override fun onNewToken(token: String) = Unit
}

object PushHandler {
  /**
   * The partner deleted a post. If it is the one on the widget, it comes
   * down at once; what was before it shows up when the app is next opened.
   */
  private fun remove(context: Context, postId: String?): Boolean {
    if (postId != null) Notifier.cancel(context, postId)
    val current = WidgetStore.load(context)
    if (postId == null || current.title == null || current.postKey != postId) return false
    WidgetUpdater.apply(
      context,
      current.copy(
        body = context.getString(R.string.ryadom_widget_waiting),
        imageKey = null,
        imageKind = null,
        postKey = null,
      ),
      imageUrl = null,
      now = true,
    )
    return true
  }

  /**
   * The partner deleted their account, so the couple is over. Nothing of
   * theirs stays on this phone: the widget goes back to its neutral state
   * and their notifications are taken away.
   */
  private fun end(context: Context): Boolean {
    Notifier.cancelAll(context)
    if (WidgetStore.load(context).title == null) return false
    WidgetStore.clear(context)
    RyadomWidgetProvider.renderAll(context)
    return true
  }

  /**
   * The partner changed their mood or animal, or the couple's colour: the
   * widgets follow while the app is closed. Silent: a mood is not worth a sound.
   */
  private fun mood(context: Context, data: Map<String, String>): Boolean {
    if (WidgetStore.load(context).title == null) return false
    val known = CoupleStore.load(context)
    CoupleStore.save(
      context,
      known.copy(
        partnerAnimal = data["animal"]?.takeIf { it.isNotEmpty() },
        mood = data["mood"]?.takeIf { it.isNotEmpty() },
        status = data["status"]?.takeIf { it.isNotEmpty() },
        moodAt = data["at"]?.toLongOrNull() ?: 0,
        // Absent: the server could not read it, keep what is known. Empty: no colour chosen.
        color = if (data.containsKey("color")) data["color"]?.takeIf { it.isNotEmpty() } else known.color,
      ),
      now = true,
    )
    RyadomWidgetProvider.renderAll(context)
    return true
  }

  /** Returns true when the widget was changed. */
  fun handle(context: Context, data: Map<String, String>): Boolean {
    if (data["type"] == "removed") return remove(context, data["post"])
    if (data["type"] == "ended") return end(context)
    if (data["type"] == "mood") return mood(context, data)
    if (data["type"] != "post") return false

    // No stored title means this phone is not in a couple (it left, or the
    // app data was cleared). A late message from a former partner must not
    // bring their words back.
    val current = WidgetStore.load(context)
    if (current.title == null) return false

    val kind = data["kind"]
    val body = when (kind) {
      "hug" -> context.getString(R.string.ryadom_widget_hug)
      "kiss" -> context.getString(R.string.ryadom_widget_kiss)
      "note" -> data["body"]?.trim()?.takeIf { it.isNotEmpty() } ?: return false
      // Shown as text only if the picture cannot be downloaded.
      "photo" -> context.getString(R.string.ryadom_widget_photo)
      "drawing" -> context.getString(R.string.ryadom_widget_drawing)
      "voice" -> context.getString(R.string.ryadom_widget_voice)
      else -> return false
    }
    val title = data["author"]?.trim()?.takeIf { it.isNotEmpty() } ?: current.title
    val isImage = kind == "photo" || kind == "drawing"

    // This runs on a background thread the system keeps alive for a short
    // while, long enough to download one small picture.
    WidgetUpdater.apply(
      context,
      current.copy(
        title = title,
        body = body,
        imageKey = if (isImage) data["post"] else null,
        imageKind = if (isImage) kind else null,
        postKey = data["post"],
      ),
      imageUrl = if (isImage) data["image"] else null,
      now = true,
    )
    // After the widget, so a downloaded picture can be shown here too.
    data["post"]?.let { postId ->
      val picture = if (isImage && WidgetStore.load(context).imageKey == postId) WidgetImage.load(context) else null
      Notifier.show(context, postId, title, body, picture)
    }
    return true
  }
}
