package app.ryadom.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews

class RyadomWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
    render(context, manager, widgetIds)
  }

  companion object {
    private fun component(context: Context) = ComponentName(context, RyadomWidgetProvider::class.java)

    fun widgetIds(context: Context): IntArray =
      AppWidgetManager.getInstance(context).getAppWidgetIds(component(context))

    /** Redraws every placed widget from the stored content. */
    fun renderAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      render(context, manager, manager.getAppWidgetIds(component(context)))
    }

    private fun render(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
      if (widgetIds.isEmpty()) return
      val content = WidgetStore.load(context)
      val views = RemoteViews(context.packageName, R.layout.ryadom_widget)

      views.setTextViewText(
        R.id.ryadom_widget_title,
        content.title ?: context.getString(R.string.ryadom_widget_empty_title),
      )
      views.setTextViewText(
        R.id.ryadom_widget_body,
        content.body ?: context.getString(R.string.ryadom_widget_empty_body),
      )
      views.setTextViewText(R.id.ryadom_widget_footer, content.footer ?: "")

      // Tapping the widget opens the app.
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { launch ->
        val pending = PendingIntent.getActivity(
          context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        views.setOnClickPendingIntent(R.id.ryadom_widget_root, pending)
      }

      manager.updateAppWidget(widgetIds, views)
    }
  }
}
