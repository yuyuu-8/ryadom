package app.ryadom.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.view.View
import android.widget.RemoteViews

class RyadomWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
    render(context, manager, widgetIds)
  }

  companion object {
    private fun component(context: Context) = ComponentName(context, RyadomWidgetProvider::class.java)

    fun widgetIds(context: Context): IntArray =
      AppWidgetManager.getInstance(context).getAppWidgetIds(component(context))

    /** Redraws every placed widget of every kind from what is stored. */
    fun renderAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      render(context, manager, manager.getAppWidgetIds(component(context)))
      RyadomDaysWidgetProvider.renderAll(context)
      RyadomStatusWidgetProvider.renderAll(context)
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

      // A picture covers the text; the partner's name stays as a caption.
      // Without the file (or if it cannot be read) the text shows through.
      val picture = if (content.imageKey != null) WidgetImage.load(context) else null
      val drawing = content.imageKind == "drawing"
      views.setViewVisibility(R.id.ryadom_widget_photo, if (picture != null && !drawing) View.VISIBLE else View.GONE)
      views.setViewVisibility(R.id.ryadom_widget_drawing, if (picture != null && drawing) View.VISIBLE else View.GONE)
      views.setViewVisibility(R.id.ryadom_widget_caption, if (picture != null) View.VISIBLE else View.GONE)
      views.setViewVisibility(R.id.ryadom_widget_text, if (picture != null) View.INVISIBLE else View.VISIBLE)
      if (picture != null) {
        views.setImageViewBitmap(if (drawing) R.id.ryadom_widget_drawing else R.id.ryadom_widget_photo, picture)
        views.setTextViewText(R.id.ryadom_widget_caption, content.title ?: "")
        views.setContentDescription(
          R.id.ryadom_widget_root,
          listOfNotNull(content.title, content.body).joinToString(": "),
        )
      }

      WidgetColors.apply(context, views, R.id.ryadom_widget_root, R.id.ryadom_widget_title)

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
