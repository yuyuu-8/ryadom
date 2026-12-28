package app.ryadom.widget

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL

/**
 * Saves a photo or drawing to the phone's gallery, into Pictures/Ryadom.
 * Through the system's media store, which needs no storage permission on
 * Android 10 and later; older phones are not offered the button.
 */
object Gallery {
  private const val MAX_BYTES = 8 * 1024 * 1024
  private const val TIMEOUT_MS = 15_000

  fun canSave() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q

  /** Blocks while the picture downloads: call it off the main thread. */
  fun save(context: Context, url: String): Boolean {
    if (!canSave() || !url.startsWith("https://")) return false
    val bytes = fetch(url) ?: return false
    // Only what really is a JPEG picture goes into the gallery.
    if (bytes.size < 4 || bytes[0] != 0xFF.toByte() || bytes[1] != 0xD8.toByte()) return false

    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.Images.Media.DISPLAY_NAME, "ryadom-${System.currentTimeMillis()}.jpg")
      put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
      put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Ryadom")
      // Hidden from other apps until the file is complete.
      put(MediaStore.Images.Media.IS_PENDING, 1)
    }
    val target = resolver.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), values)
      ?: return false
    return try {
      val stream = resolver.openOutputStream(target) ?: throw IllegalStateException("no stream")
      stream.use { it.write(bytes) }
      resolver.update(target, ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }, null, null)
      true
    } catch (error: Throwable) {
      resolver.delete(target, null, null)
      false
    }
  }

  private fun fetch(url: String): ByteArray? {
    var connection: HttpURLConnection? = null
    return try {
      connection = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = TIMEOUT_MS
        readTimeout = TIMEOUT_MS
        instanceFollowRedirects = false
      }
      if (connection.responseCode != 200) return null
      connection.inputStream.use { input ->
        val buffer = ByteArrayOutputStream()
        val chunk = ByteArray(16 * 1024)
        while (true) {
          val read = input.read(chunk)
          if (read < 0) break
          buffer.write(chunk, 0, read)
          if (buffer.size() > MAX_BYTES) return null
        }
        buffer.toByteArray()
      }
    } catch (error: Throwable) {
      null
    } finally {
      connection?.disconnect()
    }
  }
}
