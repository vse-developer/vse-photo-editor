package com.example

import android.Manifest
import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Base64
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.ui.theme.DarkroomBackground
import com.example.ui.theme.VsePhotoEditorTheme
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {

  private val viewModel: EditorViewModel by viewModels()
  private lateinit var assetServer: PwaAssetServer
  private lateinit var storageManager: PhotoStorageManager

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(AndroidColor.TRANSPARENT),
    )

    assetServer = PwaAssetServer(applicationContext).apply { installServiceWorkerHandler() }
    storageManager = PhotoStorageManager(applicationContext)

    setContent {
      VsePhotoEditorTheme {
        VsePhotoEditorScreen(
          viewModel = viewModel,
          assetServer = assetServer,
          storageManager = storageManager,
        )
      }
    }
  }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VsePhotoEditorScreen(
  viewModel: EditorViewModel,
  assetServer: PwaAssetServer,
  storageManager: PhotoStorageManager,
) {
  val context = LocalContext.current
  val uiState by viewModel.uiState.collectAsStateWithLifecycle()
  val coroutineScope = rememberCoroutineScope()
  val snackbarHostState = remember { SnackbarHostState() }

  var webViewRef by remember { mutableStateOf<WebView?>(null) }
  var canWebViewGoBack by remember { mutableStateOf(false) }
  var pendingCameraUri by remember { mutableStateOf<Uri?>(null) }
  var pendingFileChooserCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
  var activeShareCallbackId by remember { mutableStateOf<String?>(null) }
  val shareTargetChosen = remember { AtomicBoolean(false) }

  // Resolves the original display name (including .psd/.tif/.heic extension) for a picked URI
  val resolveUriDisplayName: (Uri) -> String = { uri ->
    runCatching {
      context.contentResolver.query(
        uri,
        arrayOf(OpenableColumns.DISPLAY_NAME),
        null,
        null,
        null,
      )?.use { cursor ->
        val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        if (nameIdx >= 0 && cursor.moveToFirst()) {
          cursor.getString(nameIdx)?.takeIf { it.isNotBlank() }
        } else {
          null
        }
      }
    }.getOrNull() ?: uri.lastPathSegment?.substringAfterLast('/') ?: "Photo"
  }

  // Helper to send a chosen/captured photo URI and filename into the PWA Canvas engine
  val deliverPhotoToPwa: (Uri) -> Unit = { uri ->
    val assetUrl = assetServer.registerPickedPhoto(uri)
    val displayName = resolveUriDisplayName(uri)
    val escapedUrl = assetUrl.replace("\\", "\\\\").replace("'", "\\'")
    val escapedName = displayName.replace("\\", "\\\\").replace("'", "\\'")
    webViewRef?.post {
      webViewRef?.evaluateJavascript(
        "window.onNativePhotoSelected('$escapedUrl', '$escapedName');",
        null,
      )
    }
  }

  // Zero-permission Android Photo Picker for gallery images
  val galleryPickerLauncher =
    rememberLauncherForActivityResult(contract = ActivityResultContracts.PickVisualMedia()) { uri ->
      val chooserCallback = pendingFileChooserCallback
      if (chooserCallback != null) {
        pendingFileChooserCallback = null
        chooserCallback.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        return@rememberLauncherForActivityResult
      }
      if (uri != null) {
        deliverPhotoToPwa(uri)
      }
    }

  // Zero-permission system document picker for single JSON backup or PSD/TIFF/HEIC files
  val documentPickerLauncher =
    rememberLauncherForActivityResult(contract = ActivityResultContracts.OpenDocument()) { uri ->
      val chooserCallback = pendingFileChooserCallback
      if (chooserCallback != null) {
        pendingFileChooserCallback = null
        chooserCallback.onReceiveValue(if (uri != null) arrayOf(uri) else null)
        return@rememberLauncherForActivityResult
      }
      if (uri != null) {
        deliverPhotoToPwa(uri)
      }
    }

  // Zero-permission system document picker for multi-file Library imports (.psd, .tif, .heic, etc.)
  val multiDocumentPickerLauncher =
    rememberLauncherForActivityResult(contract = ActivityResultContracts.OpenMultipleDocuments()) { uris ->
      val chooserCallback = pendingFileChooserCallback
      if (chooserCallback != null) {
        pendingFileChooserCallback = null
        chooserCallback.onReceiveValue(if (uris.isNotEmpty()) uris.toTypedArray() else null)
      }
    }

  // Camera capture launcher writing to a FileProvider URI
  val cameraCaptureLauncher =
    rememberLauncherForActivityResult(contract = ActivityResultContracts.TakePicture()) { success ->
      val capturedUri = pendingCameraUri
      pendingCameraUri = null
      if (success && capturedUri != null) {
        deliverPhotoToPwa(capturedUri)
      }
    }

  // Native Share sheet launcher for backup files; checks whether user selected a target or cancelled
  val backupShareLauncher =
    rememberLauncherForActivityResult(contract = ActivityResultContracts.StartActivityForResult()) {
      val cbId = activeShareCallbackId ?: return@rememberLauncherForActivityResult
      coroutineScope.launch {
        // Give the system chooser chosen-component broadcast a short window to arrive
        if (!shareTargetChosen.get()) {
          delay(250)
        }
        val outcome = if (shareTargetChosen.get()) "shared" else "cancelled"
        activeShareCallbackId = null
        val escapedId = cbId.replace("\\", "\\\\").replace("'", "\\'")
        webViewRef?.post {
          webViewRef?.evaluateJavascript(
            "if (typeof window.__onNativeBackupShareResult === 'function') { window.__onNativeBackupShareResult('$escapedId', '$outcome'); }",
            null,
          )
        }
      }
    }

  val launchCameraCapture: () -> Unit = {
    runCatching {
      val captureUri = storageManager.createCameraCaptureUri()
      pendingCameraUri = captureUri
      cameraCaptureLauncher.launch(captureUri)
    }.onFailure {
      pendingCameraUri = null
      viewModel.showSnackbar(context.getString(R.string.camera_unavailable_message))
    }
  }

  // Runtime CAMERA permission request launcher
  val cameraPermissionLauncher =
    rememberLauncherForActivityResult(contract = ActivityResultContracts.RequestPermission()) { granted
      ->
      if (granted) {
        launchCameraCapture()
      } else {
        viewModel.showCameraPermissionRationale()
      }
    }

  val onSelectCamera: () -> Unit = {
    viewModel.dismissPhotoSourceSheet()
    val hasPermission =
      ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
        PackageManager.PERMISSION_GRANTED
    if (hasPermission) {
      launchCameraCapture()
    } else {
      cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
    }
  }

  val onSelectGallery: () -> Unit = {
    viewModel.dismissPhotoSourceSheet()
    galleryPickerLauncher.launch(
      PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
    )
  }

  val onSelectFiles: () -> Unit = {
    viewModel.dismissPhotoSourceSheet()
    // Allow PSD, TIFF, HEIC, and standard images regardless of document provider MIME quirks
    documentPickerLauncher.launch(arrayOf("*/*"))
  }

  // Handle back button when bottom sheet is open or WebView can navigate back to Library
  BackHandler(enabled = uiState.showPhotoSourceSheet || canWebViewGoBack) {
    if (uiState.showPhotoSourceSheet) {
      viewModel.dismissPhotoSourceSheet()
    } else if (webViewRef?.canGoBack() == true) {
      webViewRef?.goBack()
    } else {
      canWebViewGoBack = false
    }
  }

  // Show export/status Snackbars with an optional "Share" action
  LaunchedEffect(uiState.snackbarEvent?.id) {
    val event = uiState.snackbarEvent ?: return@LaunchedEffect
    val result =
      snackbarHostState.showSnackbar(
        message = event.message,
        actionLabel =
          if (event.exportedUri != null) context.getString(R.string.action_share) else null,
        duration = SnackbarDuration.Long,
      )
    if (result == SnackbarResult.ActionPerformed && event.exportedUri != null) {
      val shareIntent =
        Intent(Intent.ACTION_SEND).apply {
          type = event.exportedMimeType
          putExtra(Intent.EXTRA_STREAM, event.exportedUri)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
      context.startActivity(
        Intent.createChooser(shareIntent, context.getString(R.string.action_share))
      )
    }
    viewModel.clearSnackbar()
  }

  val resolveExportMimeType: (String) -> String = { filename ->
    val lowerName = filename.lowercase()
    when {
      lowerName.endsWith(".zip") -> "application/zip"
      lowerName.endsWith(".json") -> "application/json"
      lowerName.endsWith(".png") -> "image/png"
      lowerName.endsWith(".webp") -> "image/webp"
      lowerName.endsWith(".tif") || lowerName.endsWith(".tiff") -> "image/tiff"
      lowerName.endsWith(".psd") -> "image/vnd.adobe.photoshop"
      else -> "image/jpeg"
    }
  }

  val showSavedExportResult: (String, Result<Uri>) -> Unit = { mimeType, saveResult ->
    saveResult
      .onSuccess { uri ->
        val msg =
          when (mimeType) {
            "application/zip" -> context.getString(R.string.export_zip_success_downloads)
            "application/json" -> context.getString(R.string.export_json_success_downloads)
            "image/png" -> context.getString(R.string.export_png_success_gallery)
            "image/webp" -> context.getString(R.string.export_webp_success_gallery)
            "image/tiff" -> context.getString(R.string.export_tiff_success_gallery)
            "image/vnd.adobe.photoshop" -> context.getString(R.string.export_psd_success_downloads)
            else -> context.getString(R.string.export_success_gallery)
          }
        viewModel.showSnackbar(
          message = msg,
          exportedUri = uri,
          exportedMimeType = mimeType,
        )
      }
      .onFailure {
        viewModel.showSnackbar(message = context.getString(R.string.export_error_message))
      }
  }

  val jsBridge = remember {
    AndroidPhotoBridge(
      onRequestPhotoChooser = { viewModel.openPhotoSourceSheet() },
      createTempExportFile = { storageManager.createTempExportFile("vse_backup") },
      onExportCompleted = { filename, base64Payload ->
        coroutineScope.launch {
          val mimeType = resolveExportMimeType(filename)
          val saveResult =
            withContext(Dispatchers.IO) {
              val bytes = Base64.decode(base64Payload, Base64.DEFAULT)
              storageManager.saveExportedFile(bytes, filename, mimeType)
            }
          showSavedExportResult(mimeType, saveResult)
        }
      },
      onStreamedExportCompleted = { filename, tempFile ->
        coroutineScope.launch {
          val mimeType = resolveExportMimeType(filename)
          val saveResult =
            withContext(Dispatchers.IO) {
              try {
                storageManager.saveExportedFileFromFile(tempFile, filename, mimeType)
              } finally {
                tempFile.delete()
              }
            }
          showSavedExportResult(mimeType, saveResult)
        }
      },
      onShareStreamedExport = { callbackId, filename, mimeType, tempFile ->
        coroutineScope.launch {
          val resolvedMime = mimeType.ifBlank { resolveExportMimeType(filename) }
          val shareResult =
            withContext(Dispatchers.IO) {
              runCatching {
                val exportDir = File(context.cacheDir, "exports").apply { mkdirs() }
                // Clean up stale shared backup files older than 24 hours
                val cutoff = System.currentTimeMillis() - 24L * 60L * 60L * 1000L
                exportDir.listFiles()?.forEach { old ->
                  if (old.isFile && old.lastModified() < cutoff && old.absolutePath != tempFile.absolutePath) {
                    old.delete()
                  }
                }
                val safeName = filename.replace(Regex("[\\\\/:*?\"<>|\\u0000-\\u001f]+"), "_").ifBlank { "VSE-Photo-Editor-backup" }
                val targetFile = File(exportDir, safeName)
                if (tempFile.absolutePath != targetFile.absolutePath) {
                  tempFile.copyTo(targetFile, overwrite = true)
                  tempFile.delete()
                }
                val authority = "${context.packageName}.fileprovider"
                FileProvider.getUriForFile(context, authority, targetFile)
              }
            }
          shareResult
            .onSuccess { shareUri ->
              shareTargetChosen.set(false)
              activeShareCallbackId = callbackId
              val sendIntent =
                Intent(Intent.ACTION_SEND).apply {
                  type = resolvedMime
                  putExtra(Intent.EXTRA_STREAM, shareUri)
                  putExtra(Intent.EXTRA_SUBJECT, filename)
                  clipData = ClipData.newRawUri(filename, shareUri)
                  addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
              val chosenAction = "${context.packageName}.ACTION_BACKUP_SHARE_CHOSEN"
              val chosenIntent = Intent(chosenAction).setPackage(context.packageName)
              val chosenPendingIntent =
                android.app.PendingIntent.getBroadcast(
                  context,
                  1001,
                  chosenIntent,
                  android.app.PendingIntent.FLAG_UPDATE_CURRENT or
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) android.app.PendingIntent.FLAG_MUTABLE else 0,
                )
              val chooser =
                Intent.createChooser(sendIntent, filename, chosenPendingIntent.intentSender)
              runCatching { backupShareLauncher.launch(chooser) }
                .onFailure {
                  activeShareCallbackId = null
                  val escapedId = callbackId.replace("\\", "\\\\").replace("'", "\\'")
                  webViewRef?.post {
                    webViewRef?.evaluateJavascript(
                      "if (typeof window.__onNativeBackupShareResult === 'function') { window.__onNativeBackupShareResult('$escapedId', 'error'); }",
                      null,
                    )
                  }
                }
            }
            .onFailure {
              tempFile.delete()
              val escapedId = callbackId.replace("\\", "\\\\").replace("'", "\\'")
              webViewRef?.post {
                webViewRef?.evaluateJavascript(
                  "if (typeof window.__onNativeBackupShareResult === 'function') { window.__onNativeBackupShareResult('$escapedId', 'error'); }",
                  null,
                )
              }
            }
        }
      },
    )
  }

  DisposableEffect(context) {
    val chosenAction = "${context.packageName}.ACTION_BACKUP_SHARE_CHOSEN"
    val receiver =
      object : BroadcastReceiver() {
        override fun onReceive(ctx: Context?, intent: Intent?) {
          shareTargetChosen.set(true)
        }
      }
    ContextCompat.registerReceiver(
      context,
      receiver,
      IntentFilter(chosenAction),
      ContextCompat.RECEIVER_NOT_EXPORTED,
    )
    onDispose {
      runCatching { context.unregisterReceiver(receiver) }
      pendingFileChooserCallback?.onReceiveValue(null)
      pendingFileChooserCallback = null
      webViewRef?.destroy()
      webViewRef = null
    }
  }

  Scaffold(
    modifier = Modifier.fillMaxSize().background(DarkroomBackground),
    containerColor = DarkroomBackground,
    contentWindowInsets = WindowInsets.safeDrawing,
    snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
  ) { innerPadding ->
    Box(
      modifier =
        Modifier.fillMaxSize().padding(innerPadding).background(DarkroomBackground)
    ) {
      PwaWebViewHost(
        assetServer = assetServer,
        jsBridge = jsBridge,
        onWebViewCreated = { webViewRef = it },
        onCanGoBackChanged = { canWebViewGoBack = it },
        onFileChooserRequested = { callback, acceptTypes, allowMultiple ->
          pendingFileChooserCallback?.onReceiveValue(null)
          pendingFileChooserCallback = callback
          val forceAllowAny = jsBridge.consumeNextFileChooserAllowAny()
          // When no strict accept filter is provided (e.g., Restore backup), open the system
          // document picker for "*/*" rather than ImageOnly so ZIP/JSON backups are always selectable.
          val wantsBackupOrAny =
            forceAllowAny ||
              acceptTypes.isEmpty() ||
              acceptTypes.all { it.isBlank() } ||
              acceptTypes.any {
                it.contains("*/*", ignoreCase = true) ||
                  it.contains("json", ignoreCase = true) ||
                  it.contains("zip", ignoreCase = true)
              }
          val wantsCustomFormats =
            acceptTypes.any {
              it.contains("psd", ignoreCase = true) ||
                it.contains("photoshop", ignoreCase = true) ||
                it.contains("tif", ignoreCase = true) ||
                it.contains("heic", ignoreCase = true) ||
                it.contains("heif", ignoreCase = true) ||
                it.contains("dng", ignoreCase = true) ||
                it.contains("cr2", ignoreCase = true) ||
                it.contains("cr3", ignoreCase = true) ||
                it.contains("nef", ignoreCase = true) ||
                it.contains("arw", ignoreCase = true) ||
                it.contains("raf", ignoreCase = true) ||
                it.contains("orf", ignoreCase = true) ||
                it.contains("rw2", ignoreCase = true) ||
                it.contains("raw", ignoreCase = true)
            }
          when {
            wantsBackupOrAny -> documentPickerLauncher.launch(arrayOf("*/*"))
            allowMultiple -> multiDocumentPickerLauncher.launch(arrayOf("*/*"))
            wantsCustomFormats -> documentPickerLauncher.launch(arrayOf("*/*"))
            else ->
              galleryPickerLauncher.launch(
                PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
              )
          }
        },
      )
    }
  }

  // Native Material 3 Photo Source Chooser (Gallery via Photo Picker or Camera)
  if (uiState.showPhotoSourceSheet) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
      onDismissRequest = { viewModel.dismissPhotoSourceSheet() },
      sheetState = sheetState,
      containerColor = MaterialTheme.colorScheme.surface,
      contentColor = MaterialTheme.colorScheme.onSurface,
    ) {
      Column(
        modifier =
          Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
      ) {
        Text(
          text = stringResource(R.string.sheet_title_open_photo),
          style = MaterialTheme.typography.titleLarge,
          fontWeight = FontWeight.Bold,
        )
        Text(
          text = stringResource(R.string.sheet_subtitle_open_photo),
          style = MaterialTheme.typography.bodyMedium,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        Spacer(modifier = Modifier.height(4.dp))

        PhotoSourceOptionCard(
          icon = Icons.Rounded.PhotoLibrary,
          title = stringResource(R.string.option_gallery_title),
          subtitle = stringResource(R.string.option_gallery_subtitle),
          testTag = "open_gallery_button",
          onClick = onSelectGallery,
        )

        PhotoSourceOptionCard(
          icon = Icons.Rounded.CameraAlt,
          title = stringResource(R.string.option_camera_title),
          subtitle = stringResource(R.string.option_camera_subtitle),
          testTag = "open_camera_button",
          onClick = onSelectCamera,
        )

        PhotoSourceOptionCard(
          icon = Icons.Rounded.FolderOpen,
          title = stringResource(R.string.option_files_title),
          subtitle = stringResource(R.string.option_files_subtitle),
          testTag = "open_files_button",
          onClick = onSelectFiles,
        )

        Spacer(modifier = Modifier.height(12.dp))
      }
    }
  }

  // Graceful Camera Permission Rationale Dialog
  if (uiState.showCameraPermissionRationale) {
    AlertDialog(
      onDismissRequest = { viewModel.dismissCameraPermissionRationale() },
      title = { Text(text = stringResource(R.string.camera_permission_title)) },
      text = { Text(text = stringResource(R.string.camera_permission_message)) },
      confirmButton = {
        TextButton(
          modifier = Modifier.testTag("camera_settings_button"),
          onClick = {
            viewModel.dismissCameraPermissionRationale()
            val settingsIntent =
              Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", context.packageName, null),
              )
            context.startActivity(settingsIntent)
          },
        ) {
          Text(text = stringResource(R.string.camera_permission_settings))
        }
      },
      dismissButton = {
        TextButton(
          modifier = Modifier.testTag("camera_cancel_button"),
          onClick = { viewModel.dismissCameraPermissionRationale() },
        ) {
          Text(text = stringResource(R.string.camera_permission_cancel))
        }
      },
    )
  }
}

@Composable
private fun PhotoSourceOptionCard(
  icon: ImageVector,
  title: String,
  subtitle: String,
  testTag: String,
  onClick: () -> Unit,
) {
  Surface(
    modifier =
      Modifier.fillMaxWidth()
        .minimumInteractiveComponentSize()
        .clip(RoundedCornerShape(16.dp))
        .clickable(onClick = onClick)
        .testTag(testTag),
    shape = RoundedCornerShape(16.dp),
    color = MaterialTheme.colorScheme.surfaceVariant,
    tonalElevation = 2.dp,
  ) {
    Row(
      modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 16.dp),
      verticalAlignment = Alignment.CenterVertically,
    ) {
      Box(
        modifier =
          Modifier.size(48.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)),
        contentAlignment = Alignment.Center,
      ) {
        Icon(
          imageVector = icon,
          contentDescription = title,
          tint = MaterialTheme.colorScheme.primary,
          modifier = Modifier.size(24.dp),
        )
      }
      Spacer(modifier = Modifier.width(16.dp))
      Column(modifier = Modifier.weight(1f)) {
        Text(
          text = title,
          style = MaterialTheme.typography.titleMedium,
          fontWeight = FontWeight.SemiBold,
          color = MaterialTheme.colorScheme.onSurface,
        )
        Text(
          text = subtitle,
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
      }
    }
  }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun PwaWebViewHost(
  assetServer: PwaAssetServer,
  jsBridge: AndroidPhotoBridge,
  onWebViewCreated: (WebView) -> Unit,
  onCanGoBackChanged: (Boolean) -> Unit,
  onFileChooserRequested: (ValueCallback<Array<Uri>>, Array<String>, Boolean) -> Unit,
) {
  AndroidView(
    modifier = Modifier.fillMaxSize().testTag("pwa_webview"),
    factory = { ctx ->
      WebView(ctx).apply {
        layoutParams =
          ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
          )
        setBackgroundColor(AndroidColor.parseColor("#0D0F12"))
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false
        overScrollMode = WebView.OVER_SCROLL_NEVER

        settings.apply {
          javaScriptEnabled = true
          domStorageEnabled = true
          databaseEnabled = true
          allowFileAccess = false
          allowContentAccess = false
          mediaPlaybackRequiresUserGesture = true
          cacheMode = WebSettings.LOAD_DEFAULT
          useWideViewPort = true
          loadWithOverviewMode = true
        }

        addJavascriptInterface(jsBridge, "AndroidPhotoBridge")

        webViewClient =
          object : WebViewClient() {
            override fun shouldInterceptRequest(
              view: WebView?,
              request: WebResourceRequest,
            ): WebResourceResponse? {
              return assetServer.handleRequest(request.url)
            }

            override fun doUpdateVisitedHistory(
              view: WebView?,
              url: String?,
              isReload: Boolean,
            ) {
              super.doUpdateVisitedHistory(view, url, isReload)
              onCanGoBackChanged(view?.canGoBack() == true)
            }
          }

        webChromeClient =
          object : WebChromeClient() {
            override fun onShowFileChooser(
              webView: WebView?,
              filePathCallback: ValueCallback<Array<Uri>>,
              fileChooserParams: FileChooserParams?,
            ): Boolean {
              val acceptTypes = fileChooserParams?.acceptTypes ?: emptyArray()
              val allowMultiple = fileChooserParams?.mode == FileChooserParams.MODE_OPEN_MULTIPLE
              onFileChooserRequested(filePathCallback, acceptTypes, allowMultiple)
              return true
            }
          }

        loadUrl(PwaAssetServer.ENTRY_URL)
        onWebViewCreated(this)
      }
    },
  )
}

/**
 * Bridge exposed to JavaScript as `window.AndroidPhotoBridge` to integrate
 * native Gallery/Camera selection and chunked full-resolution JPG export.
 */
class AndroidPhotoBridge(
  private val onRequestPhotoChooser: () -> Unit,
  private val createTempExportFile: () -> File,
  private val onExportCompleted: (filename: String, base64Payload: String) -> Unit,
  private val onStreamedExportCompleted: (filename: String, tempFile: File) -> Unit,
  private val onShareStreamedExport: (callbackId: String, filename: String, mimeType: String, tempFile: File) -> Unit,
) {
  private var exportFilename: String = "VSE_Edit.jpg"
  private val exportBuffer = StringBuilder()

  private var streamedFilename: String = "VSE_Backup.zip"
  private var streamedMimeType: String = "application/zip"
  private var streamedShareCallbackId: String? = null
  private var streamedFile: File? = null
  private var streamedOut: BufferedOutputStream? = null
  private val nextFileChooserAllowAny = AtomicBoolean(false)

  /** Reports whether this Android WebView host supports the native system Share sheet. */
  @JavascriptInterface
  fun supportsNativeShare(): Boolean = true

  @JavascriptInterface
  fun openPhotoChooser() {
    onRequestPhotoChooser()
  }

  /** Called by JS right before opening the Restore file input so any file type is selectable. */
  @JavascriptInterface
  fun setNextFileChooserAllowAny(allowAny: Boolean) {
    nextFileChooserAllowAny.set(allowAny)
  }

  fun consumeNextFileChooserAllowAny(): Boolean {
    return nextFileChooserAllowAny.getAndSet(false)
  }

  @JavascriptInterface
  fun beginExport(filename: String) {
    exportFilename = filename.ifBlank { "VSE_Edit.jpg" }
    exportBuffer.setLength(0)
  }

  @JavascriptInterface
  fun appendExportChunk(chunk: String) {
    exportBuffer.append(chunk)
  }

  @JavascriptInterface
  fun finishExport() {
    val payload = exportBuffer.toString()
    exportBuffer.setLength(0)
    onExportCompleted(exportFilename, payload)
  }

  // Disk-streamed chunk export for large ZIP photo backups (avoids keeping entire file in memory)
  @JavascriptInterface
  fun beginStreamedExport(filename: String) {
    runCatching { streamedOut?.close() }
    streamedFile?.delete()
    streamedShareCallbackId = null
    streamedFilename = filename.ifBlank { "VSE_Backup.zip" }
    val target = createTempExportFile()
    streamedFile = target
    streamedOut = BufferedOutputStream(FileOutputStream(target), 65536)
  }

  // Disk-streamed backup preparation for opening the native Android system Share sheet
  @JavascriptInterface
  fun beginStreamedShare(callbackId: String, filename: String, mimeType: String) {
    runCatching { streamedOut?.close() }
    streamedFile?.delete()
    streamedShareCallbackId = callbackId
    streamedFilename = filename.ifBlank { "VSE-Photo-Editor-backup.zip" }
    streamedMimeType = mimeType
    val target = createTempExportFile()
    streamedFile = target
    streamedOut = BufferedOutputStream(FileOutputStream(target), 65536)
  }

  @JavascriptInterface
  fun appendStreamedExportChunk(base64Chunk: String) {
    val out = streamedOut ?: return
    if (base64Chunk.isEmpty()) return
    val decoded = Base64.decode(base64Chunk, Base64.DEFAULT)
    out.write(decoded)
  }

  @JavascriptInterface
  fun finishStreamedExport() {
    val out = streamedOut
    val file = streamedFile
    streamedOut = null
    streamedFile = null
    streamedShareCallbackId = null
    runCatching {
      out?.flush()
      out?.close()
    }
    if (file != null && file.exists()) {
      onStreamedExportCompleted(streamedFilename, file)
    }
  }

  @JavascriptInterface
  fun finishStreamedShare() {
    val out = streamedOut
    val file = streamedFile
    val cbId = streamedShareCallbackId
    streamedOut = null
    streamedFile = null
    streamedShareCallbackId = null
    runCatching {
      out?.flush()
      out?.close()
    }
    if (file != null && file.exists() && !cbId.isNullOrBlank()) {
      onShareStreamedExport(cbId, streamedFilename, streamedMimeType, file)
    } else {
      file?.delete()
    }
  }
}
