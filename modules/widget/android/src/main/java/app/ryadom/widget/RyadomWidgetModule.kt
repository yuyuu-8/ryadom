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

/** JavaScript bridge to the home screen widget. */
class RyadomWidgetModule : Module() {
  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RyadomWidget")

    // Stores what the widget should show and redraws it. Null values mean
    // "show the built-in empty state" for that line.
    Function("setContent") { title: String?, body: String?, footer: String? ->
      WidgetStore.save(context, WidgetContent(title, body, footer))
      RyadomWidgetProvider.renderAll(context)
    }

    Function("clear") {
      WidgetStore.clear(context)
      RyadomWidgetProvider.renderAll(context)
    }

    // How many copies of the widget are on the home screen.
    Function("placedCount") {
      RyadomWidgetProvider.widgetIds(context).size
    }

    // Asks the launcher to show its "add widget" dialog. Returns false when
    // the launcher does not support it (then the person adds it by hand).
    Function("requestPin") {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@Function false
      val manager = AppWidgetManager.getInstance(context)
      if (!manager.isRequestPinAppWidgetSupported) return@Function false
      manager.requestPinAppWidget(ComponentName(context, RyadomWidgetProvider::class.java), null, null)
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
