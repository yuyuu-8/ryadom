package app.ryadom.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.view.View
import android.widget.RemoteViews
import java.util.Calendar
import java.util.GregorianCalendar
import java.util.TimeZone

/**
 * What the two small widgets show: the day the couple got together, and the
 * partner's animal and mood. Kept next to the main widget's content, so one
 * wipe (a breakup, a deleted account) clears everything of the partner.
 */
data class CoupleInfo(
  /** "YYYY-MM-DD", or null while the couple has not set it. */
  val since: String?,
  val partnerAnimal: String?,
  val mood: String?,
  val status: String?,
  /** When the mood was set, in milliseconds; 0 for none. */
  val moodAt: Long,
  /** The key of the couple's colour ("teal"), or null for the default pink. */
  val color: String? = null,
)

object CoupleStore {
  private const val PREFS = "ryadom_widget"

  fun save(context: Context, info: CoupleInfo, now: Boolean = false) {
    val editor = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putString("since", info.since)
      .putString("partnerAnimal", info.partnerAnimal)
      .putString("mood", info.mood)
      .putString("moodStatus", info.status)
      .putLong("moodAt", info.moodAt)
      .putString("color", info.color)
    if (now) editor.commit() else editor.apply()
  }

  fun load(context: Context): CoupleInfo {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    return CoupleInfo(
      prefs.getString("since", null),
      prefs.getString("partnerAnimal", null),
      prefs.getString("mood", null),
      prefs.getString("moodStatus", null),
      prefs.getLong("moodAt", 0),
      prefs.getString("color", null),
    )
  }
}

/** The same lists as in the app (src/lib/personal.ts): the server stores keys, the pictures live here. */
object Pictures {
  private val animals = mapOf(
    "cat" to "🐱", "dog" to "🐶", "fox" to "🦊", "bear" to "🐻", "bunny" to "🐰", "panda" to "🐼",
    "koala" to "🐨", "tiger" to "🐯", "lion" to "🦁", "wolf" to "🐺", "hedgehog" to "🦔", "owl" to "🦉",
    "penguin" to "🐧", "frog" to "🐸", "otter" to "🦦", "raccoon" to "🦝", "mouse" to "🐭", "hamster" to "🐹",
    "deer" to "🦌", "unicorn" to "🦄", "dragon" to "🐲", "whale" to "🐳", "bee" to "🐝", "sloth" to "🦥",
  )
  private val moods = mapOf(
    "happy" to "😊", "inlove" to "🥰", "miss" to "🥺", "sleepy" to "😴", "busy" to "💼", "sad" to "😔",
    "sick" to "🤒", "angry" to "😤", "calm" to "😌", "party" to "🥳", "hungry" to "🍕", "study" to "📚",
  )

  fun animal(key: String?) = animals[key] ?: ""
  fun mood(key: String?) = moods[key] ?: ""

  /** The mood's name in the phone's language; empty for a mood this version does not know. */
  fun moodLabel(context: Context, key: String?): String {
    if (key == null || !moods.containsKey(key)) return ""
    val id = context.resources.getIdentifier("ryadom_mood_$key", "string", context.packageName)
    return if (id != 0) context.getString(id) else ""
  }
}

private fun openApp(context: Context, views: RemoteViews, root: Int) {
  context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { launch ->
    val pending = PendingIntent.getActivity(
      context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    views.setOnClickPendingIntent(root, pending)
  }
}

/**
 * "214 days together". The count is worked out here from the stored date, so
 * it turns over by itself: the system redraws the widget every half hour.
 */
class RyadomDaysWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
    render(context, manager, widgetIds)
  }

  companion object {
    private fun component(context: Context) = ComponentName(context, RyadomDaysWidgetProvider::class.java)

    fun renderAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      render(context, manager, manager.getAppWidgetIds(component(context)))
    }

    /** Whole days from `since` to today, the first day counting as day 1; null for no or a future date. */
    fun daysTogether(since: String?, today: Calendar = Calendar.getInstance()): Int? {
      val match = Regex("^(\\d{4})-(\\d{2})-(\\d{2})$").find(since ?: return null) ?: return null
      val (year, month, day) = match.destructured
      val utc = TimeZone.getTimeZone("UTC")
      // Calendar dates compared as UTC midnights: no daylight-saving surprises.
      val start = GregorianCalendar(utc).apply { clear(); set(year.toInt(), month.toInt() - 1, day.toInt()) }
      val now = GregorianCalendar(utc).apply {
        clear()
        set(today.get(Calendar.YEAR), today.get(Calendar.MONTH), today.get(Calendar.DAY_OF_MONTH))
      }
      val days = ((now.timeInMillis - start.timeInMillis) / 86_400_000L).toInt()
      return if (days < 0) null else days + 1
    }

    private fun render(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
      if (widgetIds.isEmpty()) return
      val partner = WidgetStore.load(context).title
      val info = CoupleStore.load(context)
      val days = if (partner != null) daysTogether(info.since) else null
      val views = RemoteViews(context.packageName, R.layout.ryadom_widget_days)

      views.setTextViewText(R.id.ryadom_days_number, days?.toString() ?: "♡")
      views.setTextViewText(
        R.id.ryadom_days_label,
        when {
          partner == null -> context.getString(R.string.ryadom_widget_empty_body)
          days == null -> context.getString(R.string.ryadom_days_unset)
          else -> context.resources.getQuantityString(R.plurals.ryadom_days_together, days)
        },
      )
      val name = listOf(Pictures.animal(info.partnerAnimal), partner ?: "").filter { it.isNotEmpty() }.joinToString(" ")
      views.setTextViewText(R.id.ryadom_days_partner, name)
      views.setViewVisibility(R.id.ryadom_days_partner, if (name.isEmpty()) View.GONE else View.VISIBLE)
      WidgetColors.apply(context, views, R.id.ryadom_days_root, R.id.ryadom_days_number)
      openApp(context, views, R.id.ryadom_days_root)
      manager.updateAppWidget(widgetIds, views)
    }
  }
}

/** The partner's animal and mood. A mood older than a day is no longer shown, as in the app. */
class RyadomStatusWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
    render(context, manager, widgetIds)
  }

  companion object {
    private const val MOOD_LIFETIME_MS = 24 * 3_600_000L

    private fun component(context: Context) = ComponentName(context, RyadomStatusWidgetProvider::class.java)

    fun renderAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      render(context, manager, manager.getAppWidgetIds(component(context)))
    }

    private fun render(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
      if (widgetIds.isEmpty()) return
      val partner = WidgetStore.load(context).title
      val info = CoupleStore.load(context)
      val fresh = partner != null && info.moodAt > 0 && System.currentTimeMillis() - info.moodAt < MOOD_LIFETIME_MS
      val moodPicture = if (fresh) Pictures.mood(info.mood) else ""
      val views = RemoteViews(context.packageName, R.layout.ryadom_widget_status)

      val picture = moodPicture.ifEmpty { if (partner != null) Pictures.animal(info.partnerAnimal) else "" }.ifEmpty { "♡" }
      views.setTextViewText(R.id.ryadom_status_picture, picture)
      views.setTextViewText(
        R.id.ryadom_status_name,
        if (partner == null) context.getString(R.string.ryadom_widget_empty_title)
        else listOf(if (moodPicture.isEmpty()) "" else Pictures.animal(info.partnerAnimal), partner)
          .filter { it.isNotEmpty() }.joinToString(" "),
      )
      val line = when {
        partner == null -> context.getString(R.string.ryadom_widget_empty_body)
        !fresh -> context.getString(R.string.ryadom_status_none)
        else -> listOf(Pictures.moodLabel(context, info.mood), info.status?.trim().orEmpty())
          .filter { it.isNotEmpty() }.joinToString(" · ").ifEmpty { context.getString(R.string.ryadom_status_none) }
      }
      views.setTextViewText(R.id.ryadom_status_line, line)
      WidgetColors.apply(context, views, R.id.ryadom_status_root, R.id.ryadom_status_picture, R.id.ryadom_status_name)
      openApp(context, views, R.id.ryadom_status_root)
      manager.updateAppWidget(widgetIds, views)
    }
  }
}
