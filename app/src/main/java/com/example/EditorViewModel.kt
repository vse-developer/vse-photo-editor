package com.example

import android.net.Uri
import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class EditorUiState(
  val showPhotoSourceSheet: Boolean = false,
  val showCameraPermissionRationale: Boolean = false,
  val snackbarEvent: SnackbarEvent? = null,
)

data class SnackbarEvent(
  val id: Long = System.currentTimeMillis(),
  val message: String,
  val exportedUri: Uri? = null,
  val exportedMimeType: String = "image/jpeg",
)

class EditorViewModel : ViewModel() {

  private val _uiState = MutableStateFlow(EditorUiState())
  val uiState: StateFlow<EditorUiState> = _uiState.asStateFlow()

  fun openPhotoSourceSheet() {
    _uiState.update { it.copy(showPhotoSourceSheet = true) }
  }

  fun dismissPhotoSourceSheet() {
    _uiState.update { it.copy(showPhotoSourceSheet = false) }
  }

  fun showCameraPermissionRationale() {
    _uiState.update { it.copy(showCameraPermissionRationale = true) }
  }

  fun dismissCameraPermissionRationale() {
    _uiState.update { it.copy(showCameraPermissionRationale = false) }
  }

  fun showSnackbar(
    message: String,
    exportedUri: Uri? = null,
    exportedMimeType: String = "image/jpeg",
  ) {
    _uiState.update {
      it.copy(
        snackbarEvent =
          SnackbarEvent(
            id = System.nanoTime(),
            message = message,
            exportedUri = exportedUri,
            exportedMimeType = exportedMimeType,
          )
      )
    }
  }

  fun clearSnackbar() {
    _uiState.update { it.copy(snackbarEvent = null) }
  }
}
