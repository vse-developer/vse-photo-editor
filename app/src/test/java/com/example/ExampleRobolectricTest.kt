package com.example

import android.content.Context
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ExampleRobolectricTest {

  @Test
  fun `read app name from context`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val appName = context.getString(R.string.app_name)
    assertEquals("VSE Photo Editor", appName)
  }

  @Test
  fun `pwa asset server serves shell files and blocks traversal`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val server = PwaAssetServer(context)

    val indexResponse = server.handleRequest(Uri.parse(PwaAssetServer.ENTRY_URL))
    assertNotNull(indexResponse)
    assertEquals(200, indexResponse!!.statusCode)
    assertEquals("text/html", indexResponse.mimeType)

    val manifestResponse =
      server.handleRequest(Uri.parse("${PwaAssetServer.BASE_URL}/manifest.json"))
    assertNotNull(manifestResponse)
    assertEquals(200, manifestResponse!!.statusCode)
    assertEquals("application/manifest+json", manifestResponse.mimeType)

    val swResponse = server.handleRequest(Uri.parse("${PwaAssetServer.BASE_URL}/sw.js"))
    assertNotNull(swResponse)
    assertEquals(200, swResponse!!.statusCode)
    assertEquals("application/javascript", swResponse.mimeType)

    val traversalResponse =
      server.handleRequest(Uri.parse("${PwaAssetServer.BASE_URL}/../secret.txt"))
    assertNotNull(traversalResponse)
    assertEquals(404, traversalResponse!!.statusCode)
  }

  @Test
  fun `editor view model updates sheet and snackbar state`() {
    val vm = EditorViewModel()
    assertFalse(vm.uiState.value.showPhotoSourceSheet)

    vm.openPhotoSourceSheet()
    assertTrue(vm.uiState.value.showPhotoSourceSheet)

    vm.dismissPhotoSourceSheet()
    assertFalse(vm.uiState.value.showPhotoSourceSheet)

    vm.showSnackbar("Saved")
    assertEquals("Saved", vm.uiState.value.snackbarEvent?.message)
    vm.clearSnackbar()
    assertEquals(null, vm.uiState.value.snackbarEvent)
  }
}
