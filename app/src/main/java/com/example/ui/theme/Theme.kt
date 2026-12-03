package com.example.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable

private val DarkroomColorScheme =
  darkColorScheme(
    primary = CyanAccent,
    onPrimary = DarkroomBackground,
    primaryContainer = CyanAccentDeep,
    onPrimaryContainer = TextPrimary,
    secondary = CyanAccent,
    onSecondary = DarkroomBackground,
    background = DarkroomBackground,
    onBackground = TextPrimary,
    surface = DarkroomSurface,
    onSurface = TextPrimary,
    surfaceVariant = DarkroomSurfaceVariant,
    onSurfaceVariant = TextSecondary,
    outline = DarkroomOutline,
    error = ErrorRed,
    onError = DarkroomBackground,
  )

@Composable
fun VsePhotoEditorTheme(content: @Composable () -> Unit) {
  MaterialTheme(
    colorScheme = DarkroomColorScheme,
    typography = Typography,
    content = content,
  )
}
