package app.ryadom.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Build
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors

/** JavaScript bridge to the home screen widget. */
class RyadomWidgetModule : Module() {
  private val worker = Executors.newSingleThreadExecutor()

  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RyadomWidget")

    // Stores what the widget should show and redraws it. Null values mean
    // "show the built-in empty state" for that line.
    // With an image link the picture is downloaded first, so the work goes to
    // a background thread. One thread for all changes keeps them in order.
    Function("setContent") { title: String?, body: String?, footer: String?, imageUrl: String?, imageKey: String?, imageKind: String?, postKey: String? ->
      val app = context.applicationContext
      val content = WidgetContent(title, body, footer, imageKey, imageKind, postKey)
      worker.execute { WidgetUpdater.apply(app, content, imageUrl) }
    }

    // The day the couple got together and the partner's animal and mood, for
    // the two small widgets. Keys of the app's lists; null for "not set".
    // `color` is the key of the couple's colour; every widget is tinted with it.
    Function("setCouple") { since: String?, partnerAnimal: String?, mood: String?, status: String?, moodAt: Double, color: String? ->
      val app = context.applicationContext
      val info = CoupleInfo(since, partnerAnimal, mood, status, moodAt.toLong(), color)
      worker.execute {
        CoupleStore.save(app, info)
        RyadomWidgetProvider.renderAll(app)
      }
    }

    // Whether this phone can save pictures to its gallery (Android 10 and later).
    Function("canSaveToGallery") {
      Gallery.canSave()
    }

    AsyncFunction("saveToGallery") { url: String, promise: Promise ->
      val app = context.applicationContext
      worker.execute { promise.resolve(Gallery.save(app, url)) }
    }

    Function("clear") {
      val app = context.applicationContext
      worker.execute {
        WidgetStore.clear(app)
        RyadomWidgetProvider.renderAll(app)
      }
    }

    // How many copies of the widget are on the home screen.
    Function("placedCount") {
      RyadomWidgetProvider.widgetIds(context).size
    }

    // Asks the launcher to show its "add widget" dialog. Returns false when
    // the launcher does not support it (then the person adds it by hand).
    // `kind` is "note" (the latest post), "days" or "status".
    Function("requestPin") { kind: String? ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@Function false
      val manager = AppWidgetManager.getInstance(context)
      if (!manager.isRequestPinAppWidgetSupported) return@Function false
      val provider = when (kind) {
        "days" -> RyadomDaysWidgetProvider::class.java
        "status" -> RyadomStatusWidgetProvider::class.java
        else -> RyadomWidgetProvider::class.java
      }
      manager.requestPinAppWidget(ComponentName(context, provider), null, null)
    }

    // Prepares the notification settings entry, so it is there before the
    // first message arrives.
    Function("prepareNotifications") {
      Notifier.ensureChannel(context)
    }

    // The switch in the app's settings. Stored natively because it is read
    // when a message arrives and the app itself is not running.
    Function("setNotificationsEnabled") { enabled: Boolean ->
      Notifier.setEnabled(context, enabled)
    }

    Function("notificationsEnabled") {
      Notifier.isEnabled(context)
    }

    // False when notifications are turned off for the app in the phone's settings.
    Function("notificationsAllowed") {
      Notifier.isAllowed(context)
    }

    // The app is on screen: what the notifications told about is now visible.
    Function("clearNotifications") {
      Notifier.cancelAll(context)
    }

    // The address of this phone for push messages, or null when push is not
    // available (the build has no Firebase configuration, no Google services).
    AsyncFunction("pushToken") { promise: Promise ->
      try {
        if (FirebaseApp.getApps(context).isEmpty()) {
          promise.resolve(null)
        } else {
          FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            promise.resolve(if (task.isSuccessful) task.result else null)
          }
        }
      } catch (error: Throwable) {
        promise.resolve(null)
      }
    }
  }
}
