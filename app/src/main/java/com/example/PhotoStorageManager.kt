package com.example

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File
import java.io.IOException

/**
 * Handles temporary FileProvider URIs for camera capture and saves exported
 * full-resolution JPG photos using scoped storage (`MediaStore` on Android 10+
 * and app-private Pictures + FileProvider on older releases) with zero broad
 * storage permissions.
 */
class PhotoStorageManager(private val context: Context) {

  /**
   * Creates a temporary content URI backed by [FileProvider] for camera capture.
   */
  fun createCameraCaptureUri(): Uri {
    val cameraDir = File(context.cacheDir, "camera").apply { mkdirs() }
    val photoFile = File(cameraDir, "capture_${System.currentTimeMillis()}.jpg")
    val authority = "${context.packageName}.fileprovider"
    return FileProvider.getUriForFile(context, authority, photoFile)
  }

  /**
   * Writes full-resolution [jpegBytes] to the device's Pictures collection (on
   * Android 10+) or app-scoped external Pictures folder (on Android 7–9).
   */
  fun saveExportedJpg(jpegBytes: ByteArray, filename: String): Result<Uri> {
    return saveExportedFile(jpegBytes, filename, "image/jpeg")
  }

  /**
   * Writes an exported photo (`image/jpeg`, `image/png`, `image/webp`, `image/tiff`)
   * to Pictures, or a PSD (`image/vnd.adobe.photoshop`), batch ZIP archive
   * (`application/zip`), or JSON backup (`application/json`) to Downloads using scoped storage.
   */
  fun saveExportedFile(bytes: ByteArray, filename: String, mimeType: String): Result<Uri> {
    return runCatching {
      val isDownloadFile =
        mimeType == "application/zip" ||
          mimeType == "application/json" ||
          mimeType == "image/vnd.adobe.photoshop"
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        saveViaMediaStore(bytes, filename, mimeType, isDownloadFile)
      } else {
        saveViaAppDirectory(bytes, filename, isDownloadFile)
      }
    }
  }

  /**
   * Creates a temporary file in app cache for chunked streaming exports (e.g., large ZIP backups).
   */
  fun createTempExportFile(prefix: String = "vse_export"): File {
    val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
    return File(exportDir, "${prefix}_${System.currentTimeMillis()}.tmp")
  }

  /**
   * Streams an already-written temporary file into scoped MediaStore Downloads/Pictures
   * without loading the entire file into Kotlin heap memory.
   */
  fun saveExportedFileFromFile(sourceFile: File, filename: String, mimeType: String): Result<Uri> {
    return runCatching {
      val isDownloadFile =
        mimeType == "application/zip" ||
          mimeType == "application/json" ||
          mimeType == "image/vnd.adobe.photoshop"
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        val collectionUri =
          if (isDownloadFile) {
            MediaStore.Downloads.EXTERNAL_CONTENT_URI
          } else {
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI
          }
        val relativeDir =
          if (isDownloadFile) {
            "${Environment.DIRECTORY_DOWNLOADS}/VSE Photo Editor"
          } else {
            "${Environment.DIRECTORY_PICTURES}/VSE Photo Editor"
          }
        val values =
          ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, filename)
            put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
            put(MediaStore.MediaColumns.RELATIVE_PATH, relativeDir)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
          }
        val resolver = context.contentResolver
        val uri =
          resolver.insert(collectionUri, values)
            ?: throw IOException("Failed to create MediaStore entry.")
        try {
          resolver.openOutputStream(uri)?.use { out ->
            sourceFile.inputStream().use { input -> input.copyTo(out, bufferSize = 65536) }
            out.flush()
          } ?: throw IOException("Failed to open output stream for exported file.")

          val publishValues = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
          resolver.update(uri, publishValues, null, null)
          uri
        } catch (error: Exception) {
          resolver.delete(uri, null, null)
          throw error
        }
      } else {
        val rootDir =
          if (isDownloadFile) {
            context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
          } else {
            context.getExternalFilesDir(Environment.DIRECTORY_PICTURES) ?: context.filesDir
          }
        val outDir = File(rootDir, "VSE Photo Editor").apply { mkdirs() }
        val outFile = File(outDir, filename)
        sourceFile.inputStream().use { input ->
          outFile.outputStream().use { output -> input.copyTo(output, bufferSize = 65536) }
        }
        val authority = "${context.packageName}.fileprovider"
        FileProvider.getUriForFile(context, authority, outFile)
      }
    }
  }

  private fun saveViaMediaStore(
    bytes: ByteArray,
    filename: String,
    mimeType: String,
    isDownloadFile: Boolean,
  ): Uri {
    val collectionUri =
      if (isDownloadFile && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        MediaStore.Downloads.EXTERNAL_CONTENT_URI
      } else {
        MediaStore.Images.Media.EXTERNAL_CONTENT_URI
      }
    val relativeDir =
      if (isDownloadFile) {
        "${Environment.DIRECTORY_DOWNLOADS}/VSE Photo Editor"
      } else {
        "${Environment.DIRECTORY_PICTURES}/VSE Photo Editor"
      }

    val values =
      ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, filename)
        put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
        put(MediaStore.MediaColumns.RELATIVE_PATH, relativeDir)
        put(MediaStore.MediaColumns.IS_PENDING, 1)
      }

    val resolver = context.contentResolver
    val uri =
      resolver.insert(collectionUri, values)
        ?: throw IOException("Failed to create MediaStore entry.")

    try {
      resolver.openOutputStream(uri)?.use { out ->
        out.write(bytes)
        out.flush()
      } ?: throw IOException("Failed to open output stream for exported file.")

      val publishValues = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
      resolver.update(uri, publishValues, null, null)
      return uri
    } catch (error: Exception) {
      resolver.delete(uri, null, null)
      throw error
    }
  }

  private fun saveViaAppDirectory(bytes: ByteArray, filename: String, isZip: Boolean): Uri {
    val rootDir =
      if (isZip) {
        context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
      } else {
        context.getExternalFilesDir(Environment.DIRECTORY_PICTURES) ?: context.filesDir
      }
    val outDir = File(rootDir, "VSE Photo Editor").apply { mkdirs() }
    val outFile = File(outDir, filename)
    outFile.writeBytes(bytes)
    val authority = "${context.packageName}.fileprovider"
    return FileProvider.getUriForFile(context, authority, outFile)
  }
}
