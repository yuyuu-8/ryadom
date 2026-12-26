package app.ryadom.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * The one picture the widget shows, kept as a small file in the app's private
 * storage so it survives a restart of the phone.
 */
object WidgetImage {
  private const val FILE = "ryadom_widget_image.jpg"

  /**
   * The longer side of the stored picture. A widget picture travels to the
   * launcher inside a message with a size limit (about one and a half
   * screens of pixels), so it has to be small: 640 px is under 2 MB in memory.
   */
  private const val MAX_SIDE = 640
  private const val MAX_DOWNLOAD_BYTES = 4 * 1024 * 1024
  private const val TIMEOUT_MS = 10_000

  private fun file(context: Context) = File(context.filesDir, FILE)

  fun exists(context: Context) = file(context).isFile

  fun load(context: Context): Bitmap? =
    try {
      file(context).takeIf { it.isFile }?.let { BitmapFactory.decodeFile(it.path) }
    } catch (error: Throwable) {
      null
    }

  fun delete(context: Context) {
    file(context).delete()
  }

  /**
   * Downloads the picture and stores a reduced copy. Blocks: call it off the
   * main thread. Returns false when anything goes wrong; the file that was
   * there before is then left alone.
   */
  fun download(context: Context, url: String): Boolean {
    if (!url.startsWith("https://")) return false
    var connection: HttpURLConnection? = null
    return try {
      connection = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = TIMEOUT_MS
        readTimeout = TIMEOUT_MS
        instanceFollowRedirects = false
      }
      if (connection.responseCode != 200) return false
      val bytes = connection.inputStream.use { input ->
        val buffer = java.io.ByteArrayOutputStream()
        val chunk = ByteArray(16 * 1024)
        while (true) {
          val read = input.read(chunk)
          if (read < 0) break
          buffer.write(chunk, 0, read)
          if (buffer.size() > MAX_DOWNLOAD_BYTES) return false
        }
        buffer.toByteArray()
      }
      val bitmap = decodeSmall(bytes) ?: return false

      // Written next to the final file and renamed, so a half-written
      // picture is never shown.
      val target = file(context)
      val temporary = File(context.filesDir, "$FILE.tmp")
      temporary.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, 88, it) }
      bitmap.recycle()
      temporary.renameTo(target)
    } catch (error: Throwable) {
      false
    } finally {
      connection?.disconnect()
    }
  }

  private fun decodeSmall(bytes: ByteArray): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

    // Powers of two first (cheap), then an exact scale down to the limit.
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_SIDE) sample *= 2
    val decoded = BitmapFactory.decodeByteArray(
      bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample },
    ) ?: return null

    val longer = maxOf(decoded.width, decoded.height)
    if (longer <= MAX_SIDE) return decoded
    val scale = MAX_SIDE.toFloat() / longer
    val scaled = Bitmap.createScaledBitmap(
      decoded, (decoded.width * scale).toInt().coerceAtLeast(1), (decoded.height * scale).toInt().coerceAtLeast(1), true,
    )
    if (scaled !== decoded) decoded.recycle()
    return scaled
  }
}

/** Puts new content on the widget, downloading its picture first when it has one. */
object WidgetUpdater {
  /**
   * Blocks while the picture downloads. If the picture cannot be loaded the
   * widget shows the text of `content` instead.
   */
  fun apply(context: Context, content: WidgetContent, imageUrl: String?, now: Boolean = false) {
    val key = content.imageKey
    val hasImage = when {
      key == null || imageUrl == null -> false
      // Already downloaded (by a push message, or the last time the app was open).
      key == WidgetStore.load(context).imageKey && WidgetImage.exists(context) -> true
      else -> WidgetImage.download(context, imageUrl)
    }
    val shown = if (hasImage) content else content.copy(imageKey = null, imageKind = null)
    WidgetStore.save(context, shown, now)
    if (!hasImage) WidgetImage.delete(context)
    RyadomWidgetProvider.renderAll(context)
  }
}
