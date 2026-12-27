package app.ryadom.widget

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.graphics.Bitmap
import android.os.Build

/**
 * The notification with sound that tells about a new post from the partner.
 * The widget is silent; this is what makes the phone ring.
 */
object Notifier {
  private const val CHANNEL = "partner_posts"

  // Kept apart from the widget's own storage, which is wiped when a couple ends.
  private const val PREFS = "ryadom_settings"
  private const val KEY_ENABLED = "notifications"

  /** The switch in the app's settings; on until the person turns it off. */
  fun isEnabled(context: Context) =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ENABLED, true)

  fun setEnabled(context: Context, enabled: Boolean) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_ENABLED, enabled).commit()
    if (!enabled) cancelAll(context)
  }

  /** Whether the system lets the app show notifications at all. */
  fun isAllowed(context: Context) = manager(context).areNotificationsEnabled()

  private fun manager(context: Context) =
    context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  /**
   * The channel is what the person sees in the system settings, where the
   * sound can be changed or turned off. Creating it again changes nothing.
   */
  fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val channel = NotificationChannel(
      CHANNEL,
      context.getString(R.string.ryadom_channel_name),
      // High: default sound, and the notification slides in at the top.
      NotificationManager.IMPORTANCE_HIGH,
    )
    channel.description = context.getString(R.string.ryadom_channel_description)
    channel.enableVibration(true)
    manager(context).createNotificationChannel(channel)
  }

  /** With the app on screen the post appears in the feed; no need to ring. */
  private fun appIsOnScreen(): Boolean {
    val state = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(state)
    return state.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
  }

  // One notification per post, so deleting a post can take its own one away.
  private fun idOf(postId: String) = postId.hashCode()

  fun show(context: Context, postId: String, title: String, body: String, picture: Bitmap?) {
    if (!isEnabled(context) || appIsOnScreen()) return
    ensureChannel(context)

    val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val tap = open?.let {
      PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    @Suppress("DEPRECATION")
    val builder =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, CHANNEL)
      else Notification.Builder(context).setDefaults(Notification.DEFAULT_ALL).setPriority(Notification.PRIORITY_HIGH)

    builder
      .setSmallIcon(R.drawable.ryadom_notification_icon)
      .setColor(context.getColor(R.color.ryadom_widget_accent))
      .setContentTitle(title)
      .setContentText(body)
      .setCategory(Notification.CATEGORY_MESSAGE)
      .setAutoCancel(true)
      .setContentIntent(tap)

    if (picture != null) {
      builder.setLargeIcon(picture)
      builder.setStyle(Notification.BigPictureStyle().bigPicture(picture).bigLargeIcon(null as Bitmap?))
    } else {
      builder.setStyle(Notification.BigTextStyle().bigText(body))
    }

    try {
      manager(context).notify(idOf(postId), builder.build())
    } catch (error: SecurityException) {
      // Notifications are not allowed for the app; the widget still updates.
    }
  }

  fun cancel(context: Context, postId: String) = manager(context).cancel(idOf(postId))

  fun cancelAll(context: Context) = manager(context).cancelAll()
}
