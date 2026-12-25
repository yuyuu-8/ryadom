package app.ryadom.widget

import android.content.Context
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Started by the system when a push message arrives, whether or not the app
 * is running. The messages carry data only, so nothing is shown by the system
 * itself: this service redraws the widget.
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
  /** Returns true when the widget was changed. */
  fun handle(context: Context, data: Map<String, String>): Boolean {
    if (data["type"] != "post") return false

    // No stored title means this phone is not in a couple (it left, or the
    // app data was cleared). A late message from a former partner must not
    // bring their words back.
    val current = WidgetStore.load(context)
    if (current.title == null) return false

    val body = when (data["kind"]) {
      "hug" -> context.getString(R.string.ryadom_widget_hug)
      "kiss" -> context.getString(R.string.ryadom_widget_kiss)
      "note" -> data["body"]?.trim()?.takeIf { it.isNotEmpty() } ?: return false
      else -> return false // photos and drawings: not shown on the widget yet
    }
    val title = data["author"]?.trim()?.takeIf { it.isNotEmpty() } ?: current.title

    WidgetStore.save(context, current.copy(title = title, body = body), now = true)
    RyadomWidgetProvider.renderAll(context)
    return true
  }
}
