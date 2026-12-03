package com.example

import android.content.Context
import android.net.Uri
import android.webkit.MimeTypeMap
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Serves the bundled plain-HTML/CSS/JS Progressive Web App from `assets/pwa/`
 * over a secure HTTPS origin (`https://appassets.androidplatform.net`), enabling
 * Service Worker registration, Cache API offline support, and untainted HTML
 * Canvas pixel reads (`getImageData` / `toBlob`).
 *
 * Also streams picked gallery or camera photos at full native resolution via
 * `/picked-photo/<token>` without passing large images through JS strings.
 */
class PwaAssetServer(private val context: Context) {

  companion object {
    const val HOST = "appassets.androidplatform.net"
    const val BASE_URL = "https://$HOST"
    const val ENTRY_URL = "$BASE_URL/index.html"
    private const val PICKED_PHOTO_PREFIX = "picked-photo/"
  }

  private val pickedPhotos = ConcurrentHashMap<String, Uri>()

  /**
   * Registers a [ServiceWorkerClient] so the PWA's `sw.js` can fetch and cache
   * all static app shell assets from `assets/pwa/` cleanly.
   */
  fun installServiceWorkerHandler() {
    runCatching {
      ServiceWorkerController.getInstance().setServiceWorkerClient(
        object : ServiceWorkerClient() {
          override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? {
            return handleRequest(request.url)
          }
        }
      )
    }
  }

  /**
   * Registers a user-selected [Uri] and returns an HTTPS asset URL that the
   * WebView Canvas can decode at full original resolution.
   */
  fun registerPickedPhoto(uri: Uri): String {
    val token = UUID.randomUUID().toString()
    pickedPhotos[token] = uri
    return "$BASE_URL/$PICKED_PHOTO_PREFIX$token"
  }

  /**
   * Intercepts HTTPS requests targeting [HOST] and resolves either a bundled
   * PWA asset or a registered user photo stream.
   */
  fun handleRequest(url: Uri): WebResourceResponse? {
    if (url.scheme != "https" || url.host != HOST) {
      return null
    }

    val rawPath = (url.path ?: "").trimStart('/')

    if (rawPath.startsWith(PICKED_PHOTO_PREFIX)) {
      val token = rawPath.removePrefix(PICKED_PHOTO_PREFIX)
      val photoUri = pickedPhotos[token] ?: return notFoundResponse()
      return openPhotoStreamResponse(photoUri)
    }

    val normalizedPath = if (rawPath.isEmpty()) "index.html" else rawPath
    if (normalizedPath.contains("..")) {
      return notFoundResponse()
    }

    return openAssetResponse("pwa/$normalizedPath")
  }

  private fun openPhotoStreamResponse(uri: Uri): WebResourceResponse {
    return try {
      val mimeType = context.contentResolver.getType(uri) ?: "image/jpeg"
      val stream = context.contentResolver.openInputStream(uri) ?: return notFoundResponse()
      WebResourceResponse(
        mimeType,
        null,
        200,
        "OK",
        mapOf(
          "Access-Control-Allow-Origin" to BASE_URL,
          "Cache-Control" to "no-store",
        ),
        stream,
      )
    } catch (_: Exception) {
      notFoundResponse()
    }
  }

  private fun openAssetResponse(assetPath: String): WebResourceResponse {
    return try {
      val inputStream = context.assets.open(assetPath)
      val mimeType = guessMimeType(assetPath)
      WebResourceResponse(
        mimeType,
        "UTF-8",
        200,
        "OK",
        mapOf(
          "Access-Control-Allow-Origin" to BASE_URL,
          "Cache-Control" to "no-cache",
        ),
        inputStream,
      )
    } catch (_: IOException) {
      notFoundResponse()
    }
  }

  private fun notFoundResponse(): WebResourceResponse {
    return WebResourceResponse(
      "text/plain",
      "UTF-8",
      404,
      "Not Found",
      emptyMap(),
      ByteArrayInputStream(ByteArray(0)),
    )
  }

  private fun guessMimeType(path: String): String {
    val extension = path.substringAfterLast('.', "").lowercase()
    return when (extension) {
      "html", "htm" -> "text/html"
      "css" -> "text/css"
      "js", "mjs" -> "application/javascript"
      "json", "webmanifest" -> "application/manifest+json"
      "png" -> "image/png"
      "jpg", "jpeg" -> "image/jpeg"
      "webp" -> "image/webp"
      "svg" -> "image/svg+xml"
      "wasm" -> "application/wasm"
      else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)
        ?: "application/octet-stream"
    }
  }
}
