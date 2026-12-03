package com.example

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ExampleUnitTest {
  @Test
  fun editorViewModel_updatesSheetAndSnackbarState() {
    val vm = EditorViewModel()
    assertFalse(vm.uiState.value.showPhotoSourceSheet)

    vm.openPhotoSourceSheet()
    assertTrue(vm.uiState.value.showPhotoSourceSheet)

    vm.dismissPhotoSourceSheet()
    assertFalse(vm.uiState.value.showPhotoSourceSheet)

    vm.showCameraPermissionRationale()
    assertTrue(vm.uiState.value.showCameraPermissionRationale)

    vm.dismissCameraPermissionRationale()
    assertFalse(vm.uiState.value.showCameraPermissionRationale)

    vm.showSnackbar("Saved")
    assertEquals("Saved", vm.uiState.value.snackbarEvent?.message)
    vm.clearSnackbar()
    assertNull(vm.uiState.value.snackbarEvent)
  }
}
