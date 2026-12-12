import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  VseAdjustmentEngine,
  curveUtils,
  imageFormats,
  maskUtils,
  spotUtils,
  storageDb,
  zipBuilder,
} from './engine';
import type { VseAdjustmentEngineInstance } from './engine/shaderEngine.d';
import type { OpenedZipArchive } from './engine/zipBuilder.d';
import {
  BUILTIN_PRESETS,
  applyPresetToEditState,
  loadFavoritePresetIdsFromLocalStorage,
  loadUserPresetsFromLocalStorage,
  resetPresetAdjustmentsOnEditState,
  saveFavoritePresetIdsToLocalStorage,
  saveUserPresetsToLocalStorage,
} from './engine/presets';
import {
  ASPECT_RATIOS,
  COPY_EDIT_GROUPS,
  CROP_FLIP_PAIRS,
  DEFAULT_APP_SETTINGS,
  DEFAULT_PREVIEW_REFERENCE_EDGE,
  DETAIL_ALL_KEYS,
  EFFECTS_ALL_KEYS,
  LIBRARY_THUMB_SIZE,
  MAX_HISTORY_STEPS,
  MAX_PSD_PREVIEW_THRESHOLD,
  MIN_CROP_SIZE,
  PRESET_THUMB_SIZE,
  PSD_SAFE_MAX_EDGE,
  TEXT_LIMITS,
  WB_LIGHTING_OFFSETS,
  ZOOM_DETAIL_MAX_DIM,
  ZOOM_INPUT_MAX_PCT,
  ZOOM_INPUT_MIN_PCT,
  applyCopiedEditsToState,
  areCropsEqual,
  areEditStatesEqual,
  areLensBlurStatesEqual,
  areMasksEqual,
  arePerspectivesEqual,
  areRetouchStatesEqual,
  areSpotsEqual,
  areTextLayersEqual,
  buildCopyEditsPayload,
  clampDetailValue,
  clampEffectsValue,
  cloneEditState,
  cloneGradingState,
  cloneHslState,
  cloneLensBlurState,
  cloneMasksList,
  clonePerspectiveState,
  cloneRetouchState,
  cloneSpotsList,
  cloneTextLayer,
  cloneTextLayers,
  createDefaultCrop,
  createDefaultEditState,
  createDefaultLensBlurState,
  createDefaultPerspective,
  createDefaultRetouchState,
  createDefaultTextLayer,
  deriveHistoryStepLabel,
  doesEditStateHaveEdits,
  extractAdjustmentValues,
  generateId,
  generatePhotoGrainSeed,
  getAdjustmentDefaultValue,
  isLensBlurActive,
  isPendingToolKey,
  isPerspectiveIdentity,
  isRetouchActive,
  mergeWithDefaultEditState,
  sanitizeCrop,
  sanitizePerspective,
} from './engine/editState';
import {
  analyzeAutoUprightFromCanvas,
  hasPerspectiveWarpNeeded,
  solvePerspectiveFromGuideLines,
} from './engine/perspective';
import {
  DEFAULT_QUICK_INTENSITY,
  blendQuickActionState,
  computeQuickActionTargetState,
  getQuickActionDef,
  type QuickActionId,
} from './engine/quickActions';
import {
  computeAutoToneFromSample,
  computeAutoWhiteBalanceFromSample,
  computeRawDaylightOffset,
  solveTemperatureTintForNeutralRgb,
} from './engine/autoTone';
import type { HistogramBinsData } from './engine/histogram';
import {
  type DecodedImageSource,
  computeDetailRadiusScale,
  copyPhotoSourceToMemory,
  createThumbnailBlob,
  decodeForImport,
  disposeDecodedSource,
  drawResampledStepwise,
  getOrientedDimensions,
  getSourceHeight,
  getSourceWidth,
  getTargetPreviewDimension,
  renderTransformedFrame,
  resolvePhotoMimeType,
  computeStraightenScale,
} from './engine/imagePipeline';
import {
  buildBatchExportFilename,
  buildExportFilename,
  checkLargePsdWarning,
  renderRecordToExportBlob,
  triggerBrowserDownload,
  yieldToUiFrame,
} from './engine/exportService';
import {
  APP_VERSION,
  LAST_BACKUP_STORAGE_KEY,
  ONBOARDING_STORAGE_KEY,
  buildBackupFilename,
  buildExportedPhotoEntry,
  buildExportedPresetsPayload,
  buildExportedSettingsPayload,
  buildRecoveredPhotosFromDamagedZip,
  describeUnknownBackupFile,
  deserializeEditStateFromBackup,
  deliverBackupBlob,
  detectBackupFileType,
  downloadBackupNormally,
  ensureFirstActivityTimestamp,
  importNewPhotoFromBackupBlob,
  loadAppSettings,
  loadLastBackupInfo,
  mergeRestoredSnapshots,
  mergeRestoredUserPresets,
  normalizePhotoFlag,
  normalizePhotoRating,
  persistAppSettings,
  restoreAlbumsMap,
  sanitizeZipLeafFilename,
  saveBackupWithFilePicker,
  saveLastBackupInfo,
  shareBackupWithSystemSheet,
  shouldShowBackupReminder,
} from './engine/backupService';
import {
  type BrushStrokeState,
  type DisplayedCanvasRect,
  type MaskTransformContext,
  GUIDE_HANDLE_HIT_RADIUS,
  MASK_HANDLE_HIT_RADIUS,
  SPOT_TOUCH_HIT_RADIUS,
  buildMaskTransformContext,
  distPointToSegment,
  drawLensBlurOverlayCanvas,
  drawMaskOverlayCanvas,
  drawPerspectiveOverlayCanvas,
  drawRetouchOverlayCanvas,
  drawSpotOverlayCanvas,
  findBestSpotSourceUv,
  fitCenteredCropForRatio,
  getLensBlurLinearHandlesUv,
  getLensBlurRadialHandlesUv,
  getRadialRimPointsUv,
  orientedUvToOverlayPx,
  overlayPxToOrientedUv,
  overlayPxToSourceUv,
  resizeCropRect,
  resolveCropTargetRatio,
  sourceUvToOverlayPx,
  stampBrushSegment,
} from './engine/overlays';
import {
  type LensBlurBrushStrokeState,
  ensureLensBlurBrushAllocated,
  getLensBlurBrushOverlayRadiusPx,
  processLensBlurIfEnabled,
  stampLensBlurBrushSegment,
} from './engine/lensBlur';
import {
  type EphemeralDetectedFace,
  type RetouchBrushStrokeState,
  type RetouchModelProgress,
  clearEphemeralFacesCache,
  detectFacesOnSource,
  ensureRetouchManualBrushAllocated,
  findAutoBlemishesInSkin,
  getEphemeralFacesForKey,
  getRetouchBrushOverlayRadiusPx,
  processRetouchIfEnabled,
  stampRetouchBrushSegment,
} from './engine/retouch';
import type {
  AiMask,
  AiMaskType,
  AlbumRecord,
  AppSettings,
  BackupSavePromptState,
  BatchExportOptions,
  BatchFailureItem,
  BrushMask,
  CopiedEditsPayload,
  CopyGroupKey,
  CropAspectKey,
  CropState,
  CurveChannelKey,
  CurvePoint,
  EditState,
  EditorTabKey,
  ExportFormat,
  GradingZoneKey,
  HistoryEntry,
  HslColorKey,
  HslPropKey,
  LastBackupInfo,
  LensBlurBokehShape,
  LensBlurFocusType,
  LensBlurState,
  LensBlurStyle,
  LibraryFilters,
  LibrarySortBy,
  LinearMask,
  MaskCombineOp,
  MaskItem,
  MaskType,
  PendingToolKey,
  PerspectiveGuideLine,
  PerspectiveState,
  PerspectiveUprightMode,
  PhotoFlag,
  PhotoRecord,
  PhoneSheetState,
  PresetRecord,
  RadialMask,
  RetouchState,
  SnapshotRecord,
  SpotItem,
  SpotMode,
  TextLayer,
  ViewportTier,
} from './types/editor';
import {
  AI_MASK_LABELS,
  type AiModelProgress,
  applyAiMaskRefinement,
  combineMasksToGrid,
  extractPersonBaseData,
  generateAiMaskForPhoto,
  isAiMask,
  isAiMaskType,
} from './engine/aiMasking';

import { SplashScreen } from './components/SplashScreen';
import { Toast } from './components/Toast';
import { LibraryView, type ImportNoticeItem } from './components/library/LibraryView';
import { EditorView } from './components/editor/EditorView';
import { type RightToolSectionKey } from './components/editor/DesktopRightPanel';
import { QuickPanel } from './components/panels/QuickPanel';
import { LightPanel } from './components/panels/LightPanel';
import { ColorPanel } from './components/panels/ColorPanel';
import { DetailPanel } from './components/panels/DetailPanel';
import { EffectsPanel } from './components/panels/EffectsPanel';
import { GradingPanel } from './components/panels/GradingPanel';
import { HslPanel } from './components/panels/HslPanel';
import { CurvePanel } from './components/panels/CurvePanel';
import { MasksPanel } from './components/panels/MasksPanel';
import { SpotPanel } from './components/panels/SpotPanel';
import { LensBlurPanel } from './components/panels/LensBlurPanel';
import { RetouchPanel, type RetouchNumericSliderKey } from './components/panels/RetouchPanel';
import { CropPanel } from './components/panels/CropPanel';
import { GeometryPanel } from './components/panels/GeometryPanel';
import { TextPanel } from './components/panels/TextPanel';
import { PresetsPanel } from './components/panels/PresetsPanel';
import { SnapshotsPanel } from './components/panels/SnapshotsPanel';
import { HistoryPanel } from './components/panels/HistoryPanel';
import { SavePresetModal } from './components/modals/SavePresetModal';
import { ConfirmModal } from './components/modals/ConfirmModal';
import { BatchExportModal, type BatchExportStep } from './components/modals/BatchExportModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { PhotoInfoModal } from './components/modals/PhotoInfoModal';
import { PsdWarningModal } from './components/modals/PsdWarningModal';
import { RawWarningModal } from './components/modals/RawWarningModal';
import { OnboardingModal } from './components/modals/OnboardingModal';
import { AlbumNameModal } from './components/modals/AlbumNameModal';
import { AddToAlbumModal } from './components/modals/AddToAlbumModal';
import { CopyEditsModal } from './components/modals/CopyEditsModal';
import { SnapshotNameModal } from './components/modals/SnapshotNameModal';
import { BatchEditsModal } from './components/modals/BatchEditsModal';
import { BackupProgressModal } from './components/modals/BackupProgressModal';
import { BackupSavePromptModal } from './components/modals/BackupSavePromptModal';
import { TextEditModal } from './components/modals/TextEditModal';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import type { LibraryScanStateUi } from './components/library/LibraryOrgToolbar';
import type { ContentTagModelProgress, LibraryTagCount } from './engine/contentTagging';
import {
  analyzePhotoForAdaptivePresets,
  rankAdaptivePresets,
} from './engine/adaptivePresets';
import type { TutorialStepDef } from './engine/tutorialData';
import type { CloudDeletedPhotoEntry, DriveFileMeta } from './engine/driveSync';
import type {
  CloudAuthStatus,
  CloudStorageUsage,
  CloudSyncPhase,
  CloudTransferProgress,
  GoogleUserProfile,
  PhotoTagItem,
} from './types/editor';

// Lazy-loaded optional modules so failures or startup overhead in Tutorial, Google Sign-In/Drive,
// custom Text fonts, Histogram, or AI auto-tagging never block core photo import or editing.
const LazyTutorialOverlay = lazy(() =>
  import('./components/modals/TutorialOverlay').then((m) => ({ default: m.TutorialOverlay }))
);

const HISTOGRAM_DRAG_THROTTLE_MS = 95;
const FALLBACK_MAX_TEXT_LAYERS = 20;
const TUTORIAL_DONE_STORAGE_KEY = 'vse_tutorial_done';
const GOOGLE_ACCOUNT_STORAGE_KEY = 'vse_google_account_v1';

type GoogleAuthModule = typeof import('./engine/googleAuth');
type DriveSyncModule = typeof import('./engine/driveSync');
type HistogramModule = typeof import('./engine/histogram');
type ContentTaggingModule = typeof import('./engine/contentTagging');
type TextFontsModule = typeof import('./engine/textFonts');
type TextRendererModule = typeof import('./engine/textRenderer');

let cachedGoogleAuthPromise: Promise<GoogleAuthModule> | null = null;
let cachedDriveSyncPromise: Promise<DriveSyncModule> | null = null;
let cachedHistogramPromise: Promise<HistogramModule> | null = null;
let cachedContentTaggingPromise: Promise<ContentTaggingModule> | null = null;
let cachedTutorialStepsPromise: Promise<TutorialStepDef[]> | null = null;
let cachedTextModulesPromise: Promise<{ fonts: TextFontsModule; renderer: TextRendererModule }> | null =
  null;

function loadGoogleAuthModule(): Promise<GoogleAuthModule> {
  if (!cachedGoogleAuthPromise) {
    cachedGoogleAuthPromise = import('./engine/googleAuth').catch((err) => {
      cachedGoogleAuthPromise = null;
      throw err;
    });
  }
  return cachedGoogleAuthPromise;
}

function loadDriveSyncModule(): Promise<DriveSyncModule> {
  if (!cachedDriveSyncPromise) {
    cachedDriveSyncPromise = import('./engine/driveSync').catch((err) => {
      cachedDriveSyncPromise = null;
      throw err;
    });
  }
  return cachedDriveSyncPromise;
}

function loadHistogramModule(): Promise<HistogramModule> {
  if (!cachedHistogramPromise) {
    cachedHistogramPromise = import('./engine/histogram').catch((err) => {
      cachedHistogramPromise = null;
      throw err;
    });
  }
  return cachedHistogramPromise;
}

function loadContentTaggingModule(): Promise<ContentTaggingModule> {
  if (!cachedContentTaggingPromise) {
    cachedContentTaggingPromise = import('./engine/contentTagging').catch((err) => {
      cachedContentTaggingPromise = null;
      throw err;
    });
  }
  return cachedContentTaggingPromise;
}

function loadTutorialSteps(): Promise<TutorialStepDef[]> {
  if (!cachedTutorialStepsPromise) {
    cachedTutorialStepsPromise = import('./engine/tutorialData')
      .then((m) => m.TUTORIAL_STEPS)
      .catch((err) => {
        cachedTutorialStepsPromise = null;
        throw err;
      });
  }
  return cachedTutorialStepsPromise;
}

function loadTextModules(): Promise<{ fonts: TextFontsModule; renderer: TextRendererModule }> {
  if (!cachedTextModulesPromise) {
    cachedTextModulesPromise = Promise.all([
      import('./engine/textFonts'),
      import('./engine/textRenderer'),
    ])
      .then(([fonts, renderer]) => ({ fonts, renderer }))
      .catch((err) => {
        cachedTextModulesPromise = null;
        throw err;
      });
  }
  return cachedTextModulesPromise;
}

function readPersistedCloudAccountSafe(): {
  connected: boolean;
  profile: GoogleUserProfile | null;
} {
  try {
    const raw = localStorage.getItem(GOOGLE_ACCOUNT_STORAGE_KEY);
    if (!raw) return { connected: false, profile: null };
    const parsed = JSON.parse(raw) as {
      connected?: boolean;
      profile?: { name?: string; email?: string; picture?: string };
    };
    if (!parsed || !parsed.connected) return { connected: false, profile: null };
    const profile = parsed.profile
      ? {
          name: String(parsed.profile.name || ''),
          email: String(parsed.profile.email || ''),
          picture: String(parsed.profile.picture || ''),
        }
      : null;
    return { connected: true, profile };
  } catch {
    return { connected: false, profile: null };
  }
}

function formatBytesLabel(bytes: number): string {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDetailedError(err: unknown, fallback = 'Unknown error'): string {
  if (err && typeof err === 'object') {
    const rec = err as { name?: unknown; message?: unknown };
    const name = typeof rec.name === 'string' && rec.name ? rec.name : '';
    const msg = typeof rec.message === 'string' && rec.message ? rec.message : '';
    if (name && msg && name !== 'Error' && !msg.startsWith(name)) {
      return `${name}: ${msg}`;
    }
    if (msg) return msg;
    if (name) return name;
  }
  if (typeof err === 'string' && err.trim()) return err.trim();
  return fallback;
}

// Delay revoking replaced blob: URLs briefly so in-flight <img>/thumbnail paints finish first.
function revokeObjectUrlDeferred(url: string | null | undefined): void {
  if (!url || !url.startsWith('blob:')) return;
  try {
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }, 1500);
  } catch {
    // ignore
  }
}

function normalizePhotoTagsSafe(tags: unknown): PhotoTagItem[] {
  if (!Array.isArray(tags)) return [];
  const out: PhotoTagItem[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < tags.length; i += 1) {
    const item = tags[i];
    const tag =
      typeof item === 'string'
        ? item.trim().toLowerCase()
        : item && typeof item === 'object' && typeof (item as { tag?: unknown }).tag === 'string'
          ? String((item as { tag: string }).tag)
              .trim()
              .toLowerCase()
          : '';
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    const rawConf =
      item && typeof item === 'object' && typeof (item as { confidence?: unknown }).confidence === 'number'
        ? (item as { confidence: number }).confidence
        : 0.9;
    const source =
      item && typeof item === 'object' && (item as { source?: unknown }).source === 'custom'
        ? 'custom'
        : 'auto';
    out.push({ tag, confidence: rawConf, source });
  }
  return out;
}

function collectTopLibraryTagsSafe(photos: PhotoRecord[], limit = 14): LibraryTagCount[] {
  const counts = new Map<string, number>();
  for (let i = 0; i < photos.length; i += 1) {
    const tags = normalizePhotoTagsSafe(photos[i]?.tags);
    const seenInPhoto = new Set<string>();
    for (let j = 0; j < tags.length; j += 1) {
      const t = tags[j].tag;
      if (!t || seenInPhoto.has(t)) continue;
      seenInPhoto.add(t);
      counts.set(t, (counts.get(t) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([tag, count]) => ({ tag, count }));
}

function mergeSessionPhotosWithList(
  dbPhotos: PhotoRecord[],
  sessionEntries: Map<string, { record: PhotoRecord; originalBlob: Blob; thumbnailBlob: Blob | null }>
): PhotoRecord[] {
  if (sessionEntries.size === 0) return dbPhotos;
  const byId = new Map<string, PhotoRecord>();
  dbPhotos.forEach((p) => byId.set(p.id, p));
  sessionEntries.forEach(({ record }) => {
    if (!byId.has(record.id)) {
      byId.set(record.id, record);
    }
  });
  return Array.from(byId.values());
}

function filterAndSortPhotosInMemory(
  photos: PhotoRecord[],
  queryOpts: {
    albumId?: string | null;
    search?: string;
    sortBy?: LibrarySortBy;
    minRating?: number;
    flag?: PhotoFlag | 'all';
    editedOnly?: boolean;
    fileType?: LibraryFilters['fileType'];
    tag?: string | null;
  }
): PhotoRecord[] {
  const rawSet = new Set(['dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf', 'rw2']);
  const q = String(queryOpts.search || '').trim().toLowerCase();
  const minRating = Number(queryOpts.minRating) || 0;
  const flag = queryOpts.flag || 'all';
  const editedOnly = Boolean(queryOpts.editedOnly);
  const fileType = queryOpts.fileType || 'all';
  const tagFilter = queryOpts.tag ? String(queryOpts.tag).trim().toLowerCase() : '';
  const albumId = queryOpts.albumId || null;

  const filtered = photos.filter((p) => {
    if (albumId && (!Array.isArray(p.albumIds) || !p.albumIds.includes(albumId))) return false;
    if (minRating > 0 && (Number(p.rating) || 0) < minRating) return false;
    if (flag !== 'all' && (p.flag || 'none') !== flag) return false;
    if (editedOnly && !p.hasEdits) return false;
    if (fileType !== 'all') {
      const fmt = String(p.originalFormat || '').toLowerCase();
      if (fileType === 'raw') {
        if (!rawSet.has(fmt)) return false;
      } else if (fileType === 'heic') {
        if (fmt !== 'heic' && fmt !== 'heif' && fmt !== 'avif') return false;
      } else if (fileType === 'tiff') {
        if (fmt !== 'tiff' && fmt !== 'tif') return false;
      } else if (fmt !== fileType) {
        return false;
      }
    }
    if (tagFilter) {
      const tags = normalizePhotoTagsSafe(p.tags);
      if (!tags.some((t) => t.tag === tagFilter)) return false;
    }
    if (q) {
      const nameMatch = String(p.name || '').toLowerCase().includes(q);
      const tagMatch = normalizePhotoTagsSafe(p.tags).some((t) => t.tag.includes(q));
      if (!nameMatch && !tagMatch) return false;
    }
    return true;
  });

  const sortBy = queryOpts.sortBy || 'date_imported_desc';
  filtered.sort((a, b) => {
    switch (sortBy) {
      case 'date_taken_desc':
        return (b.dateTaken || b.createdAt || 0) - (a.dateTaken || a.createdAt || 0);
      case 'date_taken_asc':
        return (a.dateTaken || a.createdAt || 0) - (b.dateTaken || b.createdAt || 0);
      case 'rating_desc':
        return (b.rating || 0) - (a.rating || 0) || (b.createdAt || 0) - (a.createdAt || 0);
      case 'name_asc':
        return String(a.name || '').localeCompare(String(b.name || ''));
      case 'date_imported_asc':
        return (a.createdAt || 0) - (b.createdAt || 0);
      case 'date_imported_desc':
      default:
        return (b.createdAt || 0) - (a.createdAt || 0);
    }
  });
  return filtered;
}

const CLOUD_LAST_SYNCED_KEY = 'vse_cloud_last_synced_v1';
const CLOUD_DELETED_LOG_KEY = 'vse_cloud_deleted_v1';
const HISTOGRAM_COLLAPSED_STORAGE_KEY = 'vse_histogram_collapsed_v1';
const LEFT_PANEL_OPEN_STORAGE_KEY = 'vse_left_panel_open_v1';
const RIGHT_PANEL_OPEN_STORAGE_KEY = 'vse_right_panel_open_v1';
const LEFT_PANEL_WIDTH_STORAGE_KEY = 'vse_left_panel_width_v1';
const RIGHT_PANEL_WIDTH_STORAGE_KEY = 'vse_right_panel_width_v1';
const PHONE_SHEET_SNAP_STORAGE_KEY = 'vse_phone_sheet_height_v1';
const FLOATING_MINI_BAR_OPEN_STORAGE_KEY = 'vse_floating_mini_bar_open_v1';
const DESKTOP_OPEN_SECTIONS_STORAGE_KEY = 'vse_desktop_open_sections_v1';
const LAST_USED_TOOL_STORAGE_KEY = 'vse_last_used_tool_v1';

const DEFAULT_DESKTOP_OPEN_SECTIONS: Record<RightToolSectionKey, boolean> = {
  quick: false,
  light: true,
  color: true,
  hsl: false,
  curve: false,
  detail: false,
  effects: false,
  grading: false,
  geometry: false,
  crop: false,
  masks: false,
  spot: false,
  lensBlur: false,
  retouch: false,
  text: false,
};

const VALID_TAB_KEYS = new Set<EditorTabKey>([
  'quick',
  'light',
  'color',
  'hsl',
  'curve',
  'detail',
  'effects',
  'grading',
  'geometry',
  'crop',
  'masks',
  'spot',
  'lensBlur',
  'retouch',
  'text',
  'presets',
  'snapshots',
  'history',
]);

function readStoredLastUsedTool(): EditorTabKey {
  try {
    const raw = localStorage.getItem(LAST_USED_TOOL_STORAGE_KEY);
    if (raw && VALID_TAB_KEYS.has(raw as EditorTabKey)) {
      return raw as EditorTabKey;
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function writeStoredLastUsedTool(tab: EditorTabKey): void {
  try {
    localStorage.setItem(LAST_USED_TOOL_STORAGE_KEY, tab);
  } catch {
    // ignore storage errors
  }
}

function readStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function writeStoredBoolean(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

function readStoredNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n)) {
        return Math.max(min, Math.min(max, Math.round(n)));
      }
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function writeStoredNumber(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(Math.round(value)));
  } catch {
    // ignore storage errors
  }
}

function readStoredPhoneSnap(): Exclude<PhoneSheetState, 'collapsed'> {
  try {
    const raw = localStorage.getItem(PHONE_SHEET_SNAP_STORAGE_KEY);
    if (raw === 'peek' || raw === 'half' || raw === 'full') return raw;
  } catch {
    // ignore
  }
  return 'half';
}

function readStoredDesktopOpenSections(): Record<RightToolSectionKey, boolean> {
  try {
    const raw = localStorage.getItem(DESKTOP_OPEN_SECTIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<RightToolSectionKey, boolean>>;
      const merged = { ...DEFAULT_DESKTOP_OPEN_SECTIONS };
      (Object.keys(DEFAULT_DESKTOP_OPEN_SECTIONS) as RightToolSectionKey[]).forEach((k) => {
        if (typeof parsed[k] === 'boolean') merged[k] = parsed[k] as boolean;
      });
      return merged;
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_DESKTOP_OPEN_SECTIONS };
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = Boolean(
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  );
  const maxPts = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  return coarse || maxPts > 0;
}

function getViewportTier(width: number): ViewportTier {
  if (width >= 1024) return 'desktop';
  if (width >= 768) return 'tablet';
  return 'phone';
}

function detectPhoneLandscape(width: number, height: number, isTouch: boolean): boolean {
  if (width <= height) return false;
  if (width < 768) return true;
  // Wide phone landscape (e.g. 844x390) should keep slim landscape drawer rather than cramped 3 columns
  return isTouch && height <= 500 && width < 960;
}

function loadCloudLastSyncedAt(): number | null {
  try {
    const raw = localStorage.getItem(CLOUD_LAST_SYNCED_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function saveCloudLastSyncedAt(ts: number | null): void {
  try {
    if (!ts) {
      localStorage.removeItem(CLOUD_LAST_SYNCED_KEY);
    } else {
      localStorage.setItem(CLOUD_LAST_SYNCED_KEY, String(ts));
    }
  } catch {
    // ignore storage failures
  }
}

function loadCloudDeletedLog(): CloudDeletedPhotoEntry[] {
  try {
    const raw = localStorage.getItem(CLOUD_DELETED_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CloudDeletedPhotoEntry[]) : [];
  } catch {
    return [];
  }
}

function appendCloudDeletedEntry(photoId: string): void {
  if (!photoId) return;
  try {
    const list = loadCloudDeletedLog().filter((e) => e.photo_id !== photoId);
    list.push({ photo_id: photoId, deleted_at: Date.now() });
    // Keep tombstone history bounded cleanly
    localStorage.setItem(CLOUD_DELETED_LOG_KEY, JSON.stringify(list.slice(-500)));
  } catch {
    // ignore
  }
}

const DEFAULT_FILTERS: LibraryFilters = {
  minRating: 0,
  flag: 'all',
  editedOnly: false,
  fileType: 'all',
  tag: null,
};

// Broad accept list so Android gallery pickers show photos without hiding images
const FILE_IMPORT_ACCEPT =
  'image/*,.heic,.heif,.avif,.webp,.tif,.tiff,.psd,.dng,.cr2,.cr3,.nef,.arw,.raf,.orf,.rw2';

type PendingToolBaselines = {
  crop: CropState;
  geometry: { rotation: number; straighten: number; perspective: PerspectiveState };
  masks: MaskItem[];
  spot: SpotItem[];
  lensBlur: LensBlurState;
  retouch: RetouchState;
  text: TextLayer[];
};

type LensBlurDragState =
  | {
      kind: 'radial_center';
      startUv: { u: number; v: number };
      origCx: number;
      origCy: number;
    }
  | { kind: 'radial_rim'; handle: 'left' | 'right' | 'top' | 'bottom' }
  | {
      kind: 'radial_rotate';
      centerPx: { x: number; y: number };
      startAngleRad: number;
      origAngle: number;
    }
  | {
      kind: 'radial_pinch';
      startDist: number;
      startAngleRad: number;
      startMidPx: { x: number; y: number };
      origRx: number;
      origRy: number;
      origAngle: number;
      origCx: number;
      origCy: number;
      tx: MaskTransformContext;
    }
  | { kind: 'linear_p1' }
  | { kind: 'linear_p2' }
  | {
      kind: 'linear_move';
      startUv: { u: number; v: number };
      origX1: number;
      origY1: number;
      origX2: number;
      origY2: number;
    }
  | {
      kind: 'linear_rotate';
      centerPx: { x: number; y: number };
      startAngleRad: number;
      origX1: number;
      origY1: number;
      origX2: number;
      origY2: number;
      aspect: number;
    }
  | { kind: 'brush'; stroke: LensBlurBrushStrokeState };

type PerspectiveDragState =
  | { kind: 'new'; guideId: string; startUx: number; startUy: number }
  | { kind: 'p1' | 'p2'; index: number }
  | {
      kind: 'move';
      index: number;
      startUx: number;
      startUy: number;
      origX1: number;
      origY1: number;
      origX2: number;
      origY2: number;
    };

const PENDING_TOOL_APPLY_TOASTS: Record<PendingToolKey, string> = {
  crop: 'Crop applied',
  geometry: 'Geometry applied',
  masks: 'Mask applied',
  spot: 'Spots applied',
  lensBlur: 'Lens Blur applied',
  retouch: 'Retouch applied',
  text: 'Text applied',
};

const PENDING_TOOL_STEP_LABELS: Record<PendingToolKey, string> = {
  crop: 'Crop',
  geometry: 'Geometry',
  masks: 'Masks',
  spot: 'Spot Removal',
  lensBlur: 'Lens Blur',
  retouch: 'Retouch',
  text: 'Text',
};

type MaskDragState =
  | { kind: 'brush'; stroke: BrushStrokeState }
  | { kind: 'ai_tap_pending'; startPx: { x: number; y: number }; uv: { u: number; v: number } }
  | { kind: 'linear_start' | 'linear_end' | 'linear_move'; startUv: { u: number; v: number }; origX1: number; origY1: number; origX2: number; origY2: number }
  | { kind: 'radial_center'; startUv: { u: number; v: number }; origCx: number; origCy: number }
  | { kind: 'radial_rim'; handle: 'left' | 'right' | 'top' | 'bottom' };

type SpotDragState = {
  index: number;
  part: 'target' | 'source';
  offsetU: number;
  offsetV: number;
};

type CropDragState = {
  mode: string;
  startX: number;
  startY: number;
  rectW: number;
  rectH: number;
  startCrop: CropState;
};

type TextGestureState =
  | {
      kind: 'move';
      layerId: string;
      wasAlreadySelected: boolean;
      startPx: { x: number; y: number };
      startUv: { u: number; v: number };
      origX: number;
      origY: number;
      moved: boolean;
    }
  | {
      kind: 'corner';
      layerId: string;
      centerPx: { x: number; y: number };
      startDist: number;
      startAngleRad: number;
      origFontSize: number;
      origRotation: number;
      moved: boolean;
    }
  | {
      kind: 'pinch';
      layerId: string;
      startDist: number;
      startAngleRad: number;
      startMidPx: { x: number; y: number };
      origFontSize: number;
      origRotation: number;
      origX: number;
      origY: number;
      tx: MaskTransformContext;
      moved: boolean;
    };

function createEmptyHistogramBins(): HistogramBinsData {
  return {
    rBins: new Uint32Array(256),
    gBins: new Uint32Array(256),
    bBins: new Uint32Array(256),
    lBins: new Uint32Array(256),
    hasShadowClipping: false,
    hasHighlightClipping: false,
  };
}

function capturePendingToolBaselines(state: EditState): PendingToolBaselines {
  return {
    crop: { ...state.crop },
    geometry: {
      rotation: state.rotation,
      straighten: state.straighten,
      perspective: clonePerspectiveState(state.perspective),
    },
    masks: cloneMasksList(state.masks),
    spot: cloneSpotsList(state.spots),
    lensBlur: cloneLensBlurState(state.lensBlur),
    retouch: cloneRetouchState(state.retouch),
    text: cloneTextLayers(state.textLayers),
  };
}

function hasPendingChangesForTool(
  tool: EditorTabKey | null | undefined,
  baselines: PendingToolBaselines | null,
  state: EditState
): boolean {
  if (!tool || !baselines || !isPendingToolKey(tool)) return false;
  switch (tool) {
    case 'crop':
      return !areCropsEqual(baselines.crop, state.crop);
    case 'geometry':
      return (
        baselines.geometry.rotation !== state.rotation ||
        Math.abs(baselines.geometry.straighten - state.straighten) > 0.05 ||
        !arePerspectivesEqual(baselines.geometry.perspective, state.perspective)
      );
    case 'masks':
      return !areMasksEqual(baselines.masks, state.masks);
    case 'spot':
      return !areSpotsEqual(baselines.spot, state.spots);
    case 'lensBlur':
      return !areLensBlurStatesEqual(baselines.lensBlur, state.lensBlur);
    case 'retouch':
      return (
        !areRetouchStatesEqual(baselines.retouch, state.retouch) ||
        !areSpotsEqual(baselines.spot, state.spots)
      );
    case 'text':
      return !areTextLayersEqual(baselines.text, state.textLayers);
    default:
      return false;
  }
}

export const App: React.FC = () => {
  // ---- Top-level navigation & lifecycle UI ----
  const [splashVisible, setSplashVisible] = useState(true);
  const [splashHiding, setSplashHiding] = useState(false);
  const [activeView, setActiveView] = useState<'library' | 'editor'>('library');
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  // ---- Interactive First-Run & Replayable Tutorial State ----
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialStepIndex, setTutorialStepIndex] = useState(0);
  const [tutorialLeftSection, setTutorialLeftSection] = useState<
    'library' | 'presets' | 'snapshots' | 'history' | null
  >(null);
  const [tutorialRightSection, setTutorialRightSection] = useState<RightToolSectionKey | null>(null);
  const tutorialSnapshotRef = useRef<{
    activeView: 'library' | 'editor';
    activeTab: EditorTabKey;
    phoneSheetState: PhoneSheetState;
    phonePanelHidden: boolean;
    isMaximized: boolean;
    leftPanelOpen: boolean;
    rightPanelOpen: boolean;
    desktopOpenSections: Record<RightToolSectionKey, boolean>;
    focusedDesktopTool: RightToolSectionKey;
  } | null>(null);
  const startInteractiveTutorialRef = useRef<(() => void) | null>(null);

  const [toast, setToast] = useState<{
    message: string;
    visible: boolean;
    variant: 'default' | 'error';
  }>({ message: '', visible: false, variant: 'default' });
  const toastTimerRef = useRef<number | null>(null);

  // ---- Library & Organization state ----
  const [allPhotos, setAllPhotos] = useState<PhotoRecord[]>([]);
  const [filteredPhotos, setFilteredPhotos] = useState<PhotoRecord[]>([]);
  const [totalPhotoCount, setTotalPhotoCount] = useState(0);
  const [albums, setAlbums] = useState<AlbumRecord[]>([]);
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<LibrarySortBy>('date_imported_desc');
  const [filters, setFilters] = useState<LibraryFilters>(DEFAULT_FILTERS);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set());
  const [thumbUrls, setThumbUrls] = useState<Map<string, string>>(new Map());
  const thumbUrlsRef = useRef<Map<string, string>>(new Map());
  // In-memory session fallback when IndexedDB fails (QuotaExceededError, private browsing, etc.)
  const sessionPhotosRef = useRef<
    Map<string, { record: PhotoRecord; originalBlob: Blob; thumbnailBlob: Blob | null }>
  >(new Map());
  const [importNotices, setImportNotices] = useState<ImportNoticeItem[]>([]);
  const histogramModRef = useRef<HistogramModule | null>(null);
  const textModsRef = useRef<{ fonts: TextFontsModule; renderer: TextRendererModule } | null>(null);
  const tutorialStepsRef = useRef<TutorialStepDef[] | null>(null);

  // ---- Content Tagging (Search by Content), Photo Info & Adaptive Presets state ----
  const [libraryScanState, setLibraryScanState] = useState<LibraryScanStateUi>({
    active: false,
    paused: false,
    scanned: 0,
    total: 0,
    currentName: '',
  });
  const scanPausedRef = useRef(false);
  const scanCancelledRef = useRef(false);
  const [tagModelProgress, setTagModelProgress] = useState<ContentTagModelProgress | null>(null);
  const [tagModelError, setTagModelError] = useState<string | null>(null);
  const [photoInfoState, setPhotoInfoState] = useState<{
    open: boolean;
    photoId: string | null;
    scanning: boolean;
    modelProgress: ContentTagModelProgress | null;
    error: string | null;
  }>({
    open: false,
    photoId: null,
    scanning: false,
    modelProgress: null,
    error: null,
  });
  const [adaptiveRefreshTick, setAdaptiveRefreshTick] = useState(0);

  // ---- Settings & Backup state ----
  const [settings, setSettings] = useState<AppSettings>(() => loadAppSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [lastBackupInfo, setLastBackupInfo] = useState<LastBackupInfo | null>(() =>
    loadLastBackupInfo()
  );
  const [backupReminderDismissed, setBackupReminderDismissed] = useState(false);

  // ---- Optional Google Drive Cloud Backup state (tokens stay strictly in memory) ----
  const initialCloudAccount = useMemo(() => readPersistedCloudAccountSafe(), []);
  const [cloudConnected, setCloudConnected] = useState<boolean>(initialCloudAccount.connected);
  const [cloudAuthStatus, setCloudAuthStatus] = useState<CloudAuthStatus>(
    initialCloudAccount.connected ? 'connected' : 'signed_out'
  );
  const [cloudProfile, setCloudProfile] = useState<GoogleUserProfile | null>(
    initialCloudAccount.profile
  );
  const [cloudSyncPhase, setCloudSyncPhase] = useState<CloudSyncPhase>('idle');
  const [cloudTransferProgress, setCloudTransferProgress] =
    useState<CloudTransferProgress | null>(null);
  const [cloudUsage, setCloudUsage] = useState<CloudStorageUsage | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudLastSyncedAt, setCloudLastSyncedAt] = useState<number | null>(() =>
    loadCloudLastSyncedAt()
  );
  const [cloudRestoringAll, setCloudRestoringAll] = useState(false);

  // ---- Presets & Copied Edits ----
  const [userPresets, setUserPresets] = useState<PresetRecord[]>(() =>
    loadUserPresetsFromLocalStorage()
  );
  const [favoritePresetIds, setFavoritePresetIds] = useState<string[]>(() =>
    loadFavoritePresetIdsFromLocalStorage()
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const activePresetIdRef = useRef<string | null>(null);
  const [presetAmount, setPresetAmount] = useState<number>(100);
  const presetAmountRef = useRef<number>(100);
  const presetBaseStateRef = useRef<EditState | null>(null);
  const isPresetCommitRef = useRef(false);
  const allPresets = useMemo(() => [...userPresets, ...BUILTIN_PRESETS], [userPresets]);
  const [copiedEdits, setCopiedEdits] = useState<CopiedEditsPayload | null>(null);

  // ---- Active Editor photo & state ----
  const [activePhotoMeta, setActivePhotoMeta] = useState<PhotoRecord | null>(null);
  const activePhotoMetaRef = useRef<PhotoRecord | null>(null);
  const [editState, setEditState] = useState<EditState>(() => createDefaultEditState());
  const editStateRef = useRef<EditState>(editState);

  const [historyStack, setHistoryStack] = useState<HistoryEntry[]>([]);
  const historyStackRef = useRef<HistoryEntry[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const historyIndexRef = useRef(-1);

  const initialRememberedTool = useMemo(() => readStoredLastUsedTool(), []);
  const [activeTab, setActiveTab] = useState<EditorTabKey>(initialRememberedTool);
  const activeTabRef = useRef<EditorTabKey>(initialRememberedTool);
  const [lastUsedTool, setLastUsedTool] = useState<EditorTabKey>(initialRememberedTool);
  const lastUsedToolRef = useRef<EditorTabKey>(initialRememberedTool);
  const [activeOverlayTool, setActiveOverlayTool] = useState<PendingToolKey | null>(null);
  const activeOverlayToolRef = useRef<PendingToolKey | null>(null);

  const [selectedHslColor, setSelectedHslColor] = useState<HslColorKey>('red');
  const [activeCurveChannel, setActiveCurveChannel] = useState<CurveChannelKey>('rgb');
  const [selectedMaskId, setSelectedMaskId] = useState<string | null>(null);
  const selectedMaskIdRef = useRef<string | null>(null);
  const [showMaskOverlay, setShowMaskOverlay] = useState(false);
  const showMaskOverlayRef = useRef(false);
  const [brushEraseMode, setBrushEraseMode] = useState(false);
  const brushEraseModeRef = useRef(false);
  const [aiMaskProgress, setAiMaskProgress] = useState<AiModelProgress | null>(null);
  const [aiMaskError, setAiMaskError] = useState<string | null>(null);
  const [aiMaskWarning, setAiMaskWarning] = useState<string | null>(null);
  const [aiTapModeActive, setAiTapModeActive] = useState(false);
  const aiTapModeActiveRef = useRef(false);
  const aiTapTargetMaskIdRef = useRef<string | null>(null);
  const aiBusyRef = useRef(false);

  const [selectedSpotIndex, setSelectedSpotIndex] = useState(-1);
  const selectedSpotIndexRef = useRef(-1);
  const [spotDefaultMode, setSpotDefaultMode] = useState<SpotMode>('heal');
  const [spotDefaultSize, setSpotDefaultSize] = useState(spotUtils.DEFAULT_SPOT_SIZE);
  const [spotDefaultOpacity, setSpotDefaultOpacity] = useState(100);
  const [showSpotsOverlay, setShowSpotsOverlay] = useState(false);
  const showSpotsOverlayRef = useRef(false);

  const [showLensBlurOverlay, setShowLensBlurOverlay] = useState(true);
  const showLensBlurOverlayRef = useRef(true);
  const [lensBlurBrushEraseMode, setLensBlurBrushEraseMode] = useState(false);
  const lensBlurBrushEraseModeRef = useRef(false);

  // ---- Portrait Retouch ephemeral UI state (zero biometric persistence) ----
  const [retouchFaces, setRetouchFaces] = useState<EphemeralDetectedFace[]>([]);
  const retouchFacesRef = useRef<EphemeralDetectedFace[]>([]);
  const [retouchDetecting, setRetouchDetecting] = useState(false);
  const [retouchProgress, setRetouchProgress] = useState<RetouchModelProgress | null>(null);
  const [retouchModelError, setRetouchModelError] = useState<string | null>(null);
  const [retouchHasAttemptedDetect, setRetouchHasAttemptedDetect] = useState(false);
  const [retouchHoldingBefore, setRetouchHoldingBefore] = useState(false);
  const retouchHoldingBeforeRef = useRef(false);
  const [retouchTapBlemishMode, setRetouchTapBlemishMode] = useState(false);
  const retouchTapBlemishModeRef = useRef(false);
  const [retouchAutoBlemishRunning, setRetouchAutoBlemishRunning] = useState(false);
  const [retouchShowManualOverlay, setRetouchShowManualOverlay] = useState(true);
  const retouchShowManualOverlayRef = useRef(true);
  const [retouchBrushEraseMode, setRetouchBrushEraseMode] = useState(false);
  const retouchBrushEraseModeRef = useRef(false);
  const retouchDetectGenRef = useRef(0);

  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const selectedTextIdRef = useRef<string | null>(null);
  const [showText, setShowText] = useState(true);
  const showTextRef = useRef(true);
  const [textEditModal, setTextEditModal] = useState<{
    open: boolean;
    layerId: string | null;
    initialText: string;
    fontId: string;
  }>({ open: false, layerId: null, initialText: '', fontId: 'inter' });

  const [pendingBaselines, setPendingBaselines] = useState<PendingToolBaselines | null>(null);
  const pendingBaselinesRef = useRef<PendingToolBaselines | null>(null);

  // ---- Perspective Fix & Quick Actions state ----
  const [showPerspectiveGrid, setShowPerspectiveGrid] = useState(false);
  const showPerspectiveGridRef = useRef(false);
  const [guidedUprightActive, setGuidedUprightActive] = useState(false);
  const guidedUprightActiveRef = useRef(false);
  const [guidedActiveLineIndex, setGuidedActiveLineIndex] = useState(-1);
  const guidedActiveLineIndexRef = useRef(-1);

  const [quickIntensity, setQuickIntensity] = useState(DEFAULT_QUICK_INTENSITY);
  const quickIntensityRef = useRef(DEFAULT_QUICK_INTENSITY);
  const [activeQuickActionId, setActiveQuickActionId] = useState<QuickActionId | null>(null);
  const activeQuickActionIdRef = useRef<QuickActionId | null>(null);
  const quickBaseStateRef = useRef<EditState | null>(null);
  const quickTargetStateRef = useRef<EditState | null>(null);
  const isQuickCommitRef = useRef(false);

  const [editorMenuOpen, setEditorMenuOpen] = useState(false);
  const [isComparingOriginal, setIsComparingOriginal] = useState(false);
  const isComparingOriginalRef = useRef(false);
  const [isShowingOriginalImg, setIsShowingOriginalImg] = useState(false);
  const isShowingOriginalImgRef = useRef(false);
  const [originalFileUrl, setOriginalFileUrl] = useState<string | null>(null);
  const originalFileUrlRef = useRef<string | null>(null);

  const [rawProgress, setRawProgress] = useState({ visible: false, text: '', pct: 0 });
  const [isWbEyedropperActive, setIsWbEyedropperActive] = useState(false);
  const isWbEyedropperActiveRef = useRef(false);
  const [dimensionsLabel, setDimensionsLabel] = useState('No photo loaded');
  const [autosaveVisible, setAutosaveVisible] = useState(false);
  const autosaveTimerRef = useRef<number | null>(null);

  // ---- Responsive Layout, Panels & Histogram Collapse ----
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectTouchDevice());
  const [isPhoneLandscape, setIsPhoneLandscape] = useState<boolean>(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 390;
    const h = typeof window !== 'undefined' ? window.innerHeight : 844;
    return detectPhoneLandscape(w, h, detectTouchDevice());
  });
  const [viewportTier, setViewportTier] = useState<ViewportTier>(() =>
    getViewportTier(typeof window !== 'undefined' ? window.innerWidth : 390)
  );
  const viewportTierRef = useRef<ViewportTier>(viewportTier);
  const [isMaximized, setIsMaximized] = useState(false);
  const isMaximizedRef = useRef(false);
  const [leftPanelOpen, setLeftPanelOpen] = useState<boolean>(() =>
    readStoredBoolean(
      LEFT_PANEL_OPEN_STORAGE_KEY,
      typeof window !== 'undefined' ? window.innerWidth >= 900 : true
    )
  );
  const [rightPanelOpen, setRightPanelOpen] = useState<boolean>(() =>
    readStoredBoolean(RIGHT_PANEL_OPEN_STORAGE_KEY, true)
  );
  const [leftPanelWidth, setLeftPanelWidth] = useState<number>(() =>
    readStoredNumber(
      LEFT_PANEL_WIDTH_STORAGE_KEY,
      typeof window !== 'undefined' && window.innerWidth < 1024 ? 228 : 264,
      210,
      420
    )
  );
  const [rightPanelWidth, setRightPanelWidth] = useState<number>(() =>
    readStoredNumber(
      RIGHT_PANEL_WIDTH_STORAGE_KEY,
      typeof window !== 'undefined' && window.innerWidth < 1024 ? 268 : 304,
      256,
      480
    )
  );
  // Desktop / Tablet collapsible right sections state & focused tool for Enter/rail sync
  const [focusedDesktopTool, setFocusedDesktopTool] = useState<RightToolSectionKey>('light');
  const focusedDesktopToolRef = useRef<RightToolSectionKey>('light');
  const [desktopOpenSections, setDesktopOpenSections] = useState<Record<RightToolSectionKey, boolean>>(
    () => readStoredDesktopOpenSections()
  );
  const desktopOpenSectionsRef = useRef(desktopOpenSections);
  // Phones open at collapsed sheet height by default so the photo stays large; remember last expanded snap
  const [phoneSheetState, setPhoneSheetState] = useState<PhoneSheetState>('collapsed');
  const phoneSheetStateRef = useRef<PhoneSheetState>('collapsed');
  const [preferredOpenSheetState, setPreferredOpenSheetState] = useState<
    Exclude<PhoneSheetState, 'collapsed'>
  >(() => readStoredPhoneSnap());
  const [phonePanelHidden, setPhonePanelHidden] = useState(false);
  const phonePanelHiddenRef = useRef(false);
  const [floatingMiniBarOpen, setFloatingMiniBarOpen] = useState<boolean>(() =>
    readStoredBoolean(FLOATING_MINI_BAR_OPEN_STORAGE_KEY, true)
  );
  const handleExportSinglePhotoRef = useRef<(() => Promise<void>) | null>(null);

  // ---- Histogram & Clipping ----
  // Remember user's last histogram state; default to collapsed unless Setting overrides
  const [histogramCollapsed, setHistogramCollapsed] = useState<boolean>(() =>
    readStoredBoolean(HISTOGRAM_COLLAPSED_STORAGE_KEY, !loadAppSettings().showHistogram)
  );
  const [hasShadowClipping, setHasShadowClipping] = useState(false);
  const [hasHighlightClipping, setHasHighlightClipping] = useState(false);
  const [showShadowClipping, setShowShadowClipping] = useState(false);
  const showShadowClippingRef = useRef(false);
  const [showHighlightClipping, setShowHighlightClipping] = useState(false);
  const showHighlightClippingRef = useRef(false);

  // ---- Zoom state ----
  const [zoomMode, setZoomMode] = useState<'fit' | 'fill' | 'custom'>('fit');
  const zoomModeRef = useRef<'fit' | 'fill' | 'custom'>('fit');
  const [zoomScale, setZoomScale] = useState(1);
  const zoomScaleRef = useRef(1);
  const zoomPanRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoomPct, setZoomPct] = useState(100);
  const [zoomIndicatorLabel, setZoomIndicatorLabel] = useState('Fit');
  const [zoomPopoverOpen, setZoomPopoverOpen] = useState(false);

  // ---- Presets live thumbnail version ----
  const [presetThumbVersion, setPresetThumbVersion] = useState(0);
  const [previewRefEdge, setPreviewRefEdge] = useState(DEFAULT_PREVIEW_REFERENCE_EDGE);

  // ---- Modals state ----
  const [savePresetOpen, setSavePresetOpen] = useState(false);
  const [copyEditsOpen, setCopyEditsOpen] = useState(false);
  const [addToAlbumOpen, setAddToAlbumOpen] = useState(false);
  const [albumNameModal, setAlbumNameModal] = useState<{
    open: boolean;
    mode: 'create' | 'rename';
    album: AlbumRecord | null;
    fromAddToAlbum: boolean;
  }>({ open: false, mode: 'create', album: null, fromAddToAlbum: false });
  const [snapshotNameModal, setSnapshotNameModal] = useState<{
    open: boolean;
    mode: 'create' | 'rename';
    snapshot: SnapshotRecord | null;
  }>({ open: false, mode: 'create', snapshot: null });
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmText: string;
    isDanger: boolean;
    onConfirm: (() => void | Promise<void>) | null;
  }>({
    open: false,
    title: '',
    message: '',
    confirmText: 'Delete',
    isDanger: true,
    onConfirm: null,
  });

  const [psdWarning, setPsdWarning] = useState<{
    open: boolean;
    message: string;
    resolve: ((choice: 'smaller' | 'jpeg' | 'full' | 'cancel') => void) | null;
  }>({ open: false, message: '', resolve: null });

  const [rawWarning, setRawWarning] = useState<{
    open: boolean;
    message: string;
    resolve: ((choice: 'preview' | 'full' | 'cancel') => void) | null;
  }>({ open: false, message: '', resolve: null });

  const [batchExportOptions, setBatchExportOptions] = useState<BatchExportOptions>(() => ({
    format: settings.exportFormat,
    quality: settings.exportQuality,
    size: 'original',
    removeMetadata: settings.removeMetadata,
  }));
  const [batchExportModal, setBatchExportModal] = useState<{
    open: boolean;
    step: BatchExportStep;
    progressCurrent: number;
    progressTotal: number;
    progressName: string;
    summaryTitle: string;
    summarySubtitle: string;
    failedItems: BatchFailureItem[];
  }>({
    open: false,
    step: 'options',
    progressCurrent: 0,
    progressTotal: 0,
    progressName: '',
    summaryTitle: '',
    summarySubtitle: '',
    failedItems: [],
  });
  const batchCancelledRef = useRef(false);

  const [batchEditsModal, setBatchEditsModal] = useState<{
    open: boolean;
    step: 'progress' | 'summary';
    progressTitle: string;
    progressCurrent: number;
    progressTotal: number;
    progressName: string;
    summaryTitle: string;
    summarySubtitle: string;
    failedItems: BatchFailureItem[];
  }>({
    open: false,
    step: 'progress',
    progressTitle: '',
    progressCurrent: 0,
    progressTotal: 0,
    progressName: '',
    summaryTitle: '',
    summarySubtitle: '',
    failedItems: [],
  });

  const [backupProgressModal, setBackupProgressModal] = useState<{
    open: boolean;
    step: 'progress' | 'summary';
    progressTitle: string;
    progressText: string;
    progressName: string;
    progressPct: number;
    summaryTitle: string;
    summarySubtitle: string;
    summaryExtra: string;
    skippedItems: BatchFailureItem[];
  }>({
    open: false,
    step: 'progress',
    progressTitle: '',
    progressText: '',
    progressName: '',
    progressPct: 0,
    summaryTitle: '',
    summarySubtitle: '',
    summaryExtra: '',
    skippedItems: [],
  });
  const backupCancelledRef = useRef(false);
  const backupRunningRef = useRef(false);
  const [backupSavePrompt, setBackupSavePrompt] = useState<BackupSavePromptState | null>(null);

  // ---- Canvas / DOM / Engine Refs ----
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const editorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const zoomDetailCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const originalCompareImgRef = useRef<HTMLImageElement | null>(null);
  const cropOverlayRef = useRef<HTMLDivElement | null>(null);
  const cropShadeBoxRef = useRef<HTMLDivElement | null>(null);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const geometryOverlayRef = useRef<HTMLDivElement | null>(null);
  const clippingOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const perspectiveOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const maskOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const spotOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const lensBlurOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const retouchOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const textOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const wbPickerOverlayRef = useRef<HTMLDivElement | null>(null);
  const wbLoupeRef = useRef<HTMLCanvasElement | null>(null);
  const histogramCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const engineRef = useRef<VseAdjustmentEngineInstance | null>(null);
  const originalImageRef = useRef<DecodedImageSource | null>(null);
  const originalObjectUrlRef = useRef<string | null>(null);
  const previewSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const presetThumbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wbSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const zoomDetailSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const histogramSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const clipWorkCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const histogramBinsRef = useRef<HistogramBinsData>(createEmptyHistogramBins());
  const histogramSmoothBufRef = useRef<Float32Array>(new Float32Array(256));
  const lastHistogramUpdateRef = useRef<number>(0);

  const renderRafRef = useRef<number | null>(null);
  const renderFastRef = useRef<boolean>(false);
  const zoomDetailTimerRef = useRef<number | null>(null);
  const zoomDetailMetaRef = useRef<{
    visLeft: number;
    visTop: number;
    visW: number;
    visH: number;
    frameW: number;
    frameH: number;
  } | null>(null);
  const rawUpgradeAbortRef = useRef<AbortController | null>(null);
  const autoSaveChainRef = useRef<Promise<void>>(Promise.resolve());

  // ---- Pointer gesture refs ----
  const cropDragRef = useRef<CropDragState | null>(null);
  const maskDragRef = useRef<MaskDragState | null>(null);
  const brushCursorRef = useRef<{ x: number; y: number } | null>(null);
  const lensBlurDragRef = useRef<LensBlurDragState | null>(null);
  const lensBlurPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const lensBlurBrushCursorRef = useRef<{ x: number; y: number } | null>(null);
  const retouchBrushDragRef = useRef<RetouchBrushStrokeState | null>(null);
  const retouchBrushCursorRef = useRef<{ x: number; y: number } | null>(null);
  const spotDragRef = useRef<SpotDragState | null>(null);
  const spotLongPressTimerRef = useRef<number | null>(null);
  const textPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const textGestureRef = useRef<TextGestureState | null>(null);
  const lastTextTapRef = useRef<{ time: number; layerId: string | null }>({
    time: 0,
    layerId: null,
  });
  const perspectiveDragRef = useRef<PerspectiveDragState | null>(null);
  const wbPointerIdRef = useRef<number | null>(null);

  const stagePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const pinchGestureRef = useRef<{
    startDist: number;
    startScale: number;
    startMidX: number;
    startMidY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const lastStageTapRef = useRef<{ time: number; x: number; y: number }>({
    time: 0,
    x: 0,
    y: 0,
  });
  const stageTapTimerRef = useRef<number | null>(null);
  const stageTapDownRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    time: number;
    eligible: boolean;
  } | null>(null);
  const resizeRafRef = useRef<number | null>(null);
  const resizeRenderTimerRef = useRef<number | null>(null);

  // Ensure offscreen utility canvases exist lazily
  const getOffscreenCanvases = useCallback(() => {
    if (!previewSourceCanvasRef.current) previewSourceCanvasRef.current = document.createElement('canvas');
    if (!presetThumbCanvasRef.current) presetThumbCanvasRef.current = document.createElement('canvas');
    if (!wbSampleCanvasRef.current) wbSampleCanvasRef.current = document.createElement('canvas');
    if (!zoomDetailSourceCanvasRef.current)
      zoomDetailSourceCanvasRef.current = document.createElement('canvas');
    if (!histogramSampleCanvasRef.current)
      histogramSampleCanvasRef.current = document.createElement('canvas');
    if (!clipWorkCanvasRef.current) clipWorkCanvasRef.current = document.createElement('canvas');
    return {
      previewSourceCanvas: previewSourceCanvasRef.current,
      presetThumbCanvas: presetThumbCanvasRef.current,
      wbSampleCanvas: wbSampleCanvasRef.current,
      zoomDetailSourceCanvas: zoomDetailSourceCanvasRef.current,
      histogramSampleCanvas: histogramSampleCanvasRef.current,
      clipWorkCanvas: clipWorkCanvasRef.current,
    };
  }, []);

  const getEngine = useCallback((): VseAdjustmentEngineInstance => {
    if (!engineRef.current) {
      engineRef.current = new VseAdjustmentEngine();
    }
    return engineRef.current;
  }, []);

  // Keep refs synced with state when updated via setters
  useEffect(() => {
    editStateRef.current = editState;
  }, [editState]);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  useEffect(() => {
    selectedMaskIdRef.current = selectedMaskId;
  }, [selectedMaskId]);
  useEffect(() => {
    showMaskOverlayRef.current = showMaskOverlay;
  }, [showMaskOverlay]);
  useEffect(() => {
    brushEraseModeRef.current = brushEraseMode;
  }, [brushEraseMode]);
  useEffect(() => {
    selectedSpotIndexRef.current = selectedSpotIndex;
  }, [selectedSpotIndex]);
  useEffect(() => {
    showSpotsOverlayRef.current = showSpotsOverlay;
  }, [showSpotsOverlay]);
  useEffect(() => {
    selectedTextIdRef.current = selectedTextId;
  }, [selectedTextId]);
  useEffect(() => {
    showTextRef.current = showText;
  }, [showText]);
  useEffect(() => {
    isComparingOriginalRef.current = isComparingOriginal;
  }, [isComparingOriginal]);
  useEffect(() => {
    isShowingOriginalImgRef.current = isShowingOriginalImg;
  }, [isShowingOriginalImg]);
  useEffect(() => {
    isWbEyedropperActiveRef.current = isWbEyedropperActive;
  }, [isWbEyedropperActive]);
  useEffect(() => {
    showShadowClippingRef.current = showShadowClipping;
  }, [showShadowClipping]);
  useEffect(() => {
    showHighlightClippingRef.current = showHighlightClipping;
  }, [showHighlightClipping]);
  useEffect(() => {
    activePhotoMetaRef.current = activePhotoMeta;
  }, [activePhotoMeta]);
  useEffect(() => {
    viewportTierRef.current = viewportTier;
  }, [viewportTier]);
  useEffect(() => {
    isMaximizedRef.current = isMaximized;
  }, [isMaximized]);
  useEffect(() => {
    phonePanelHiddenRef.current = phonePanelHidden;
  }, [phonePanelHidden]);

  // ---- Toast helper ----
  const showToast = useCallback((message: string, duration = 2600, variant: 'default' | 'error' = 'default') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast({ message, visible: true, variant });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
      toastTimerRef.current = null;
    }, duration);
  }, []);

  const showErrorToast = useCallback(
    (prefix: string, err?: unknown) => {
      const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
      const full = msg ? `${prefix}: ${msg}` : prefix;
      showToast(full, 4200, 'error');
    },
    [showToast]
  );

  // ---- Library loading & thumb ObjectURL management ----
  const refreshLibrary = useCallback(
    async (overrides?: {
      albumId?: string | null;
      search?: string;
      sortBy?: LibrarySortBy;
      filters?: LibraryFilters;
    }) => {
      const targetAlbum = overrides?.albumId !== undefined ? overrides.albumId : activeAlbumId;
      const targetSearch = overrides?.search !== undefined ? overrides.search : searchQuery;
      const targetSort = overrides?.sortBy !== undefined ? overrides.sortBy : sortBy;
      const targetFilters = overrides?.filters !== undefined ? overrides.filters : filters;

      const syncThumbUrls = (records: PhotoRecord[]) => {
        const prevMap = thumbUrlsRef.current;
        const nextMap = new Map<string, string>();
        const activeIds = new Set(records.map((p) => p.id));

        prevMap.forEach((url, id) => {
          if (!activeIds.has(id)) {
            revokeObjectUrlDeferred(url);
          }
        });

        records.forEach((p) => {
          const existing = prevMap.get(p.id);
          if (p.thumbnailBlob) {
            if (existing) {
              nextMap.set(p.id, existing);
            } else {
              nextMap.set(p.id, URL.createObjectURL(p.thumbnailBlob));
            }
          } else if (existing) {
            revokeObjectUrlDeferred(existing);
          }
        });
        thumbUrlsRef.current = nextMap;
        setThumbUrls(nextMap);
      };

      try {
        const [allListRaw, queryRes, albumList] = await Promise.all([
          storageDb.listPhotos(),
          storageDb.queryPhotos({
            albumId: targetAlbum,
            search: targetSearch,
            sortBy: targetSort,
            minRating: targetFilters.minRating,
            flag: targetFilters.flag,
            editedOnly: targetFilters.editedOnly,
            fileType: targetFilters.fileType,
            tag: targetFilters.tag,
          }),
          storageDb.listAlbums(),
        ]);

        const mergedAll = mergeSessionPhotosWithList(allListRaw, sessionPhotosRef.current);
        let mergedFiltered = queryRes.photos;
        let mergedTotal = queryRes.totalCount;
        if (sessionPhotosRef.current.size > 0) {
          mergedFiltered = filterAndSortPhotosInMemory(mergedAll, {
            albumId: targetAlbum,
            search: targetSearch,
            sortBy: targetSort,
            minRating: targetFilters.minRating,
            flag: targetFilters.flag,
            editedOnly: targetFilters.editedOnly,
            fileType: targetFilters.fileType,
            tag: targetFilters.tag,
          });
          mergedTotal = mergedAll.length;
        }

        setAllPhotos(mergedAll);
        setFilteredPhotos(mergedFiltered);
        setTotalPhotoCount(mergedTotal);
        setAlbums(albumList);
        syncThumbUrls(mergedAll);
      } catch (err) {
        console.warn('Could not refresh library from IndexedDB, using session fallback:', err);
        const sessionAll = Array.from(sessionPhotosRef.current.values()).map((e) => e.record);
        const sessionFiltered = filterAndSortPhotosInMemory(sessionAll, {
          albumId: targetAlbum,
          search: targetSearch,
          sortBy: targetSort,
          minRating: targetFilters.minRating,
          flag: targetFilters.flag,
          editedOnly: targetFilters.editedOnly,
          fileType: targetFilters.fileType,
          tag: targetFilters.tag,
        });
        setAllPhotos(sessionAll);
        setFilteredPhotos(sessionFiltered);
        setTotalPhotoCount(sessionAll.length);
        syncThumbUrls(sessionAll);
      }
    },
    [activeAlbumId, searchQuery, sortBy, filters]
  );

  const rebuildPhotoThumbUrl = useCallback((photoId: string, blob: Blob | null) => {
    const nextMap = new Map(thumbUrlsRef.current);
    const oldUrl = nextMap.get(photoId);
    if (oldUrl) {
      revokeObjectUrlDeferred(oldUrl);
      nextMap.delete(photoId);
    }
    if (blob) {
      nextMap.set(photoId, URL.createObjectURL(blob));
    }
    thumbUrlsRef.current = nextMap;
    setThumbUrls(nextMap);
  }, []);

  // ---- Google Drive Cloud Sync Refs & Lifecycle ----
  const cloudConnectedRef = useRef(cloudConnected);
  const cloudProfileRef = useRef(cloudProfile);
  const settingsRef = useRef(settings);
  const userPresetsRef = useRef(userPresets);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const cloudExpiryTimerRef = useRef<number | null>(null);
  const cloudSyncInFlightRef = useRef(false);
  const cloudSyncQueuedRef = useRef(false);
  const cloudAbortControllerRef = useRef<AbortController | null>(null);
  const cloudDriveFilesRef = useRef<DriveFileMeta[]>([]);

  useEffect(() => {
    cloudConnectedRef.current = cloudConnected;
  }, [cloudConnected]);
  useEffect(() => {
    cloudProfileRef.current = cloudProfile;
  }, [cloudProfile]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    userPresetsRef.current = userPresets;
  }, [userPresets]);

  const clearCloudTimers = useCallback(() => {
    if (cloudSyncTimerRef.current !== null) {
      window.clearTimeout(cloudSyncTimerRef.current);
      cloudSyncTimerRef.current = null;
    }
    if (cloudExpiryTimerRef.current !== null) {
      window.clearTimeout(cloudExpiryTimerRef.current);
      cloudExpiryTimerRef.current = null;
    }
  }, []);

  const scheduleTokenRefreshRef = useRef<() => void>(() => undefined);

  /**
   * Obtains a valid in-memory Google access token without opening pop-ups:
   * 1. Returns cached in-memory token if unexpired.
   * 2. Otherwise attempts quiet GIS refresh (`prompt: ''`).
   * 3. If interaction is needed, marks `needs_reconnect` so the user's direct
   *    click on Reconnect runs interactively without being blocked by browsers.
   */
  const ensureValidCloudToken = useCallback(async (): Promise<string | null> => {
    if (!cloudConnectedRef.current) return null;

    let googleAuth: GoogleAuthModule;
    try {
      googleAuth = await loadGoogleAuthModule();
    } catch {
      return null;
    }

    const existing = googleAuth.getValidMemoryAccessToken();
    if (existing) {
      return existing;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setCloudSyncPhase('offline');
      setCloudError(
        'No network connection — your edits are saved locally and will sync when back online.'
      );
      return null;
    }

    const quietRes = await googleAuth.requestGoogleAccessToken({
      interactive: false,
      loginHint: cloudProfileRef.current?.email || undefined,
    });

    if (quietRes.ok && quietRes.accessToken) {
      setCloudAuthStatus('connected');
      if (quietRes.profile) setCloudProfile(quietRes.profile);
      setCloudError(null);
      scheduleTokenRefreshRef.current();
      return quietRes.accessToken;
    }

    if (quietRes.reason === 'offline') {
      setCloudSyncPhase('offline');
      setCloudError(
        quietRes.message ||
          'No network connection — your edits are saved locally and will sync when back online.'
      );
      return null;
    }

    setCloudAuthStatus('needs_reconnect');
    setCloudSyncPhase('error');
    setCloudError(
      quietRes.message || 'Session expired — tap Reconnect to resume Google Drive sync.'
    );
    return null;
  }, []);

  // Schedule quiet refresh ~2 minutes before Google's ~1 hour token expiration
  useEffect(() => {
    scheduleTokenRefreshRef.current = () => {
      if (cloudExpiryTimerRef.current !== null) {
        window.clearTimeout(cloudExpiryTimerRef.current);
        cloudExpiryTimerRef.current = null;
      }
      if (!cloudConnectedRef.current) return;
      void loadGoogleAuthModule()
        .then((googleAuth) => {
          const expiresAt = googleAuth.getMemoryTokenExpiresAt();
          if (!expiresAt || !cloudConnectedRef.current) return;
          const delayMs = Math.max(15_000, expiresAt - Date.now() - 120_000);
          cloudExpiryTimerRef.current = window.setTimeout(() => {
            cloudExpiryTimerRef.current = null;
            if (cloudConnectedRef.current && navigator.onLine !== false) {
              void ensureValidCloudToken();
            }
          }, delayMs);
        })
        .catch(() => undefined);
    };
  }, [ensureValidCloudToken]);

  const runCloudSync = useCallback(
    async (opts: { manual?: boolean; retryAttempt?: number } = {}) => {
      if (!cloudConnectedRef.current) return;
      if (cloudSyncInFlightRef.current) {
        cloudSyncQueuedRef.current = true;
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setCloudSyncPhase('offline');
        setCloudError('No network connection — your edits are saved locally and will sync when back online.');
        return;
      }

      cloudSyncInFlightRef.current = true;
      setCloudError(null);
      setCloudSyncPhase('syncing_library');

      let terminalPhase: CloudSyncPhase = 'idle';
      let driveMod: DriveSyncModule | null = null;
      let authMod: GoogleAuthModule | null = null;

      try {
        [driveMod, authMod] = await Promise.all([loadDriveSyncModule(), loadGoogleAuthModule()]);
        await autoSaveChainRef.current.catch(() => undefined);

        const accessToken = await ensureValidCloudToken();
        if (!accessToken) {
          terminalPhase =
            typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error';
          return;
        }

        const driveFiles = await driveMod.listAppDataFiles(accessToken);
        const syncResult = await driveMod.syncLibraryMetadataWithDrive({
          accessToken,
          localSettings: settingsRef.current,
          localPresets: userPresetsRef.current,
          deletedPhotoLog: loadCloudDeletedLog(),
          adjustmentEngine: getEngine(),
          libraryThumbSize: LIBRARY_THUMB_SIZE,
          fallbackPreviewDim: previewRefEdge,
          appFiles: driveFiles,
          onApplySettings: (mergedSettings) => {
            settingsRef.current = mergedSettings;
            setSettings(mergedSettings);
            persistAppSettings(mergedSettings);
          },
          onApplyPresets: (mergedPresets) => {
            userPresetsRef.current = mergedPresets;
            setUserPresets(mergedPresets);
            saveUserPresetsToLocalStorage(mergedPresets);
          },
        });

        let latestFiles = syncResult.files;
        cloudDriveFilesRef.current = latestFiles;

        if (syncResult.changedLocal) {
          await refreshLibrary();
          const openMeta = activePhotoMetaRef.current;
          if (openMeta) {
            const refreshed = await storageDb.getPhoto(openMeta.id);
            if (refreshed) {
              activePhotoMetaRef.current = refreshed;
              setActivePhotoMeta(refreshed);
            }
          }
        }

        const nowTs = Date.now();
        setCloudLastSyncedAt(nowTs);
        saveCloudLastSyncedAt(nowTs);

        const initialUsage = await driveMod.fetchCloudStorageUsage(accessToken, latestFiles);
        setCloudUsage(initialUsage);

        if (settingsRef.current.cloudBackupOriginals) {
          if (!driveMod.isWifiReadyForUpload(settingsRef.current.cloudWifiOnly)) {
            terminalPhase = 'waiting_wifi';
          } else {
            const [photosList, localOriginalIds] = await Promise.all([
              storageDb.listPhotos(),
              storageDb.listOriginalIds(),
            ]);

            const remoteByName = new Map<string, DriveFileMeta>();
            latestFiles.forEach((f) => remoteByName.set(f.name, f));

            const uploadQueue = photosList.filter((p) => {
              if (p.cloudOnly || !localOriginalIds.has(p.id)) return false;
              const existing = remoteByName.get(p.id);
              const expectedSize = Number(p.originalSize) || 0;
              if (existing && expectedSize > 0 && Number(existing.size) === expectedSize) {
                return false;
              }
              return true;
            });

            if (uploadQueue.length > 0) {
              setCloudSyncPhase('uploading');
              const controller = new AbortController();
              cloudAbortControllerRef.current = controller;

              for (let i = 0; i < uploadQueue.length; i += 1) {
                if (controller.signal.aborted) break;
                if (!driveMod.isWifiReadyForUpload(settingsRef.current.cloudWifiOnly)) {
                  terminalPhase = 'waiting_wifi';
                  break;
                }

                const summary = uploadQueue[i];
                const fullPhoto = await storageDb.getPhoto(summary.id);
                if (!fullPhoto || !fullPhoto.originalBlob) continue;

                const existingRemote = remoteByName.get(fullPhoto.id) || null;
                if (
                  existingRemote &&
                  fullPhoto.originalBlob.size > 0 &&
                  existingRemote.size === fullPhoto.originalBlob.size
                ) {
                  continue;
                }

                setCloudTransferProgress({
                  currentIndex: i + 1,
                  totalCount: uploadQueue.length,
                  currentName: fullPhoto.name || fullPhoto.id,
                  bytesDone: 0,
                  bytesTotal: fullPhoto.originalBlob.size || 0,
                  pct: Math.round((i / uploadQueue.length) * 100),
                });

                const uploadedMeta = await driveMod.uploadOriginalPhotoResumable({
                  accessToken,
                  photo: fullPhoto,
                  existingFile: existingRemote,
                  signal: controller.signal,
                  onProgress: (bytesDone, bytesTotal) => {
                    const overallPct =
                      ((i + bytesDone / Math.max(1, bytesTotal)) / uploadQueue.length) * 100;
                    setCloudTransferProgress({
                      currentIndex: i + 1,
                      totalCount: uploadQueue.length,
                      currentName: fullPhoto.name || fullPhoto.id,
                      bytesDone,
                      bytesTotal,
                      pct: Math.round(overallPct),
                    });
                  },
                });

                latestFiles = [
                  ...latestFiles.filter((f) => f.name !== uploadedMeta.name),
                  uploadedMeta,
                ];
                cloudDriveFilesRef.current = latestFiles;
                remoteByName.set(uploadedMeta.name, uploadedMeta);

                const updatedUsage = await driveMod.fetchCloudStorageUsage(accessToken, latestFiles);
                setCloudUsage(updatedUsage);
              }
            }
          }
        }
      } catch (err) {
        if (driveMod && err instanceof driveMod.DriveApiError) {
          if (err.code === 'token_expired') {
            authMod?.clearMemoryAccessToken();
            if ((opts.retryAttempt || 0) === 0) {
              cloudSyncInFlightRef.current = false;
              cloudAbortControllerRef.current = null;
              setCloudTransferProgress(null);
              const refreshed = await ensureValidCloudToken();
              if (refreshed) {
                await runCloudSync({ ...opts, retryAttempt: 1 });
                return;
              }
            }
            setCloudAuthStatus('needs_reconnect');
            setCloudError(err.message);
            terminalPhase = 'error';
          } else if (err.code === 'permission_denied') {
            setCloudAuthStatus('needs_reconnect');
            setCloudError(err.message);
            terminalPhase = 'error';
          } else if (err.code === 'offline') {
            setCloudError(err.message);
            terminalPhase = 'offline';
          } else if (err.code === 'cancelled') {
            terminalPhase = 'idle';
          } else {
            setCloudError(err.message);
            terminalPhase = 'error';
          }
        } else {
          setCloudError(
            err instanceof Error ? err.message : 'Google Drive sync failed. Local edits are safe.'
          );
          terminalPhase = 'error';
        }
      } finally {
        cloudAbortControllerRef.current = null;
        cloudSyncInFlightRef.current = false;
        setCloudTransferProgress(null);
        setCloudSyncPhase(terminalPhase);
        if (cloudSyncQueuedRef.current) {
          cloudSyncQueuedRef.current = false;
          window.setTimeout(() => {
            void runCloudSync();
          }, 400);
        }
      }
    },
    [ensureValidCloudToken, getEngine, previewRefEdge, refreshLibrary]
  );

  const scheduleCloudSync = useCallback(
    (delayMs = 3000) => {
      if (!cloudConnectedRef.current) return;
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
      }
      cloudSyncTimerRef.current = window.setTimeout(() => {
        cloudSyncTimerRef.current = null;
        void runCloudSync();
      }, delayMs);
    },
    [runCloudSync]
  );

  const handleGoogleSignIn = useCallback(async () => {
    setCloudAuthStatus('signing_in');
    setCloudError(null);
    try {
      const googleAuth = await loadGoogleAuthModule();
      const res = await googleAuth.requestGoogleAccessToken({ interactive: true });
      if (!res.ok) {
        setCloudAuthStatus('signed_out');
        if (res.reason !== 'cancelled') {
          const msg = res.message || 'Could not sign in with Google.';
          setCloudError(msg);
          showErrorToast(msg);
        }
        return;
      }

      setCloudConnected(true);
      cloudConnectedRef.current = true;
      setCloudAuthStatus('connected');
      if (res.profile) setCloudProfile(res.profile);
      scheduleTokenRefreshRef.current();
      showToast('Signed in with Google');
      void runCloudSync({ manual: true });
    } catch (err) {
      setCloudAuthStatus('signed_out');
      const msg = formatDetailedError(err, 'Could not load Google Sign-In.');
      setCloudError(msg);
      showErrorToast(msg);
    }
  }, [runCloudSync, showErrorToast, showToast]);

  const handleGoogleReconnect = useCallback(async () => {
    setCloudAuthStatus('signing_in');
    setCloudError(null);
    try {
      const googleAuth = await loadGoogleAuthModule();
      const res = await googleAuth.requestGoogleAccessToken({
        interactive: true,
        loginHint: cloudProfileRef.current?.email || undefined,
      });
      if (!res.ok) {
        setCloudAuthStatus('needs_reconnect');
        if (res.reason !== 'cancelled') {
          const msg = res.message || 'Could not reconnect to Google Drive.';
          setCloudError(msg);
          showErrorToast(msg);
        }
        return;
      }

      setCloudConnected(true);
      cloudConnectedRef.current = true;
      setCloudAuthStatus('connected');
      if (res.profile) setCloudProfile(res.profile);
      scheduleTokenRefreshRef.current();
      showToast('Reconnected Google Drive');
      void runCloudSync({ manual: true });
    } catch (err) {
      setCloudAuthStatus('needs_reconnect');
      const msg = formatDetailedError(err, 'Could not reconnect Google Drive.');
      setCloudError(msg);
      showErrorToast(msg);
    }
  }, [runCloudSync, showErrorToast, showToast]);

  const handleGoogleSignOut = useCallback(async () => {
    cloudAbortControllerRef.current?.abort();
    clearCloudTimers();
    try {
      const googleAuth = await loadGoogleAuthModule();
      await googleAuth.signOutAndRevokeGoogleToken();
    } catch {
      // ignore if GIS unavailable offline
    }
    cloudConnectedRef.current = false;
    cloudDriveFilesRef.current = [];
    setCloudConnected(false);
    setCloudAuthStatus('signed_out');
    setCloudProfile(null);
    setCloudSyncPhase('idle');
    setCloudTransferProgress(null);
    setCloudUsage(null);
    setCloudError(null);
    setCloudLastSyncedAt(null);
    saveCloudLastSyncedAt(null);
    showToast('Signed out — local photos remain on your device');
  }, [clearCloudTimers, showToast]);

  const handleCloudCancelTransfer = useCallback(() => {
    cloudAbortControllerRef.current?.abort();
    setCloudTransferProgress(null);
    setCloudRestoringAll(false);
    showToast('Cloud transfer cancelled');
  }, [showToast]);

  const handleRestoreAllFromCloud = useCallback(async () => {
    if (cloudSyncInFlightRef.current || cloudRestoringAll) return;

    const allList = await storageDb.listPhotos();
    const missingOriginals = allList.filter((p) => p.cloudOnly);
    if (missingOriginals.length === 0) {
      showToast('All photos are already saved on this device');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const msg = 'No network connection — connect to download cloud photos.';
      setCloudSyncPhase('offline');
      setCloudError(msg);
      showErrorToast(msg);
      return;
    }

    const token = await ensureValidCloudToken();
    if (!token) {
      showErrorToast('Session expired — tap Reconnect in Library or Settings first.');
      return;
    }

    setCloudRestoringAll(true);
    setCloudSyncPhase('restoring');
    setCloudError(null);
    const controller = new AbortController();
    cloudAbortControllerRef.current = controller;

    let restoredCount = 0;
    let skippedMissingCount = 0;
    let driveMod: DriveSyncModule | null = null;

    try {
      driveMod = await loadDriveSyncModule();
      const driveFiles = await driveMod.listAppDataFiles(token);
      cloudDriveFilesRef.current = driveFiles;
      const engine = getEngine();

      for (let i = 0; i < missingOriginals.length; i += 1) {
        if (controller.signal.aborted) break;
        const photo = missingOriginals[i];
        setCloudTransferProgress({
          currentIndex: i + 1,
          totalCount: missingOriginals.length,
          currentName: photo.name || photo.id,
          bytesDone: i,
          bytesTotal: missingOriginals.length,
          pct: Math.round(((i + 0.5) / missingOriginals.length) * 100),
        });

        try {
          await driveMod.downloadCloudOriginalToLocal({
            accessToken: token,
            photo,
            driveFiles,
            adjustmentEngine: engine,
            libraryThumbSize: LIBRARY_THUMB_SIZE,
            fallbackPreviewDim: previewRefEdge,
            signal: controller.signal,
          });
          restoredCount += 1;
        } catch (err) {
          if (err instanceof driveMod.DriveApiError && err.code === 'not_found') {
            skippedMissingCount += 1;
          } else {
            throw err;
          }
        }
      }

      await refreshLibrary();
      if (controller.signal.aborted) {
        showToast(`Restored ${restoredCount} photo${restoredCount === 1 ? '' : 's'} before cancel`);
      } else if (skippedMissingCount > 0 && restoredCount === 0) {
        showToast('No original files backed up in Drive (only edits were synced)', 3500);
      } else if (skippedMissingCount > 0) {
        showToast(
          `Restored ${restoredCount} photo${restoredCount === 1 ? '' : 's'} (${skippedMissingCount} had edits only)`,
          3500
        );
      } else {
        showToast(`Restored all ${restoredCount} photo${restoredCount === 1 ? '' : 's'} from Drive`);
      }
    } catch (err) {
      if (driveMod && err instanceof driveMod.DriveApiError) {
        if (err.code === 'token_expired' || err.code === 'permission_denied') {
          setCloudAuthStatus('needs_reconnect');
        }
        if (err.code !== 'cancelled') {
          setCloudError(err.message);
          setCloudSyncPhase(err.code === 'offline' ? 'offline' : 'error');
          showErrorToast(err.message);
        }
      } else {
        const msg = err instanceof Error ? err.message : 'Restore from Drive failed.';
        setCloudError(msg);
        setCloudSyncPhase('error');
        showErrorToast(msg);
      }
    } finally {
      cloudAbortControllerRef.current = null;
      setCloudTransferProgress(null);
      setCloudRestoringAll(false);
      setCloudSyncPhase((prev) => (prev === 'restoring' ? 'idle' : prev));
    }
  }, [cloudRestoringAll, ensureValidCloudToken, getEngine, previewRefEdge, refreshLibrary, showErrorToast, showToast]);

  const handleDeleteCloudData = useCallback(() => {
    setConfirmModal({
      open: true,
      title: 'Delete My Cloud Data',
      message:
        'Permanently delete your cloud library backup and all backed-up original photos from your Google Drive app folder? Photos on this device will not be deleted.',
      confirmText: 'Delete Cloud Data',
      isDanger: true,
      onConfirm: async () => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          showErrorToast('No network connection — connect to delete cloud data.');
          return;
        }
        const token = await ensureValidCloudToken();
        if (!token) {
          showErrorToast('Session expired — tap Reconnect first, then delete cloud data.');
          return;
        }
        cloudAbortControllerRef.current?.abort();
        clearCloudTimers();
        setCloudSyncPhase('deleting');
        setCloudError(null);
        let driveMod: DriveSyncModule | null = null;
        try {
          driveMod = await loadDriveSyncModule();
          await driveMod.deleteAllAppDataFiles(token);
          cloudDriveFilesRef.current = [];
          try {
            localStorage.removeItem(CLOUD_DELETED_LOG_KEY);
          } catch {
            // ignore
          }
          setCloudLastSyncedAt(null);
          saveCloudLastSyncedAt(null);
          const refreshedUsage = await driveMod.fetchCloudStorageUsage(token, []);
          setCloudUsage(refreshedUsage);
          setCloudSyncPhase('idle');
          showToast('Deleted all app data from Google Drive');
        } catch (err) {
          const msg =
            driveMod && err instanceof driveMod.DriveApiError
              ? err.message
              : 'Could not delete cloud data from Google Drive.';
          setCloudError(msg);
          setCloudSyncPhase('error');
          showErrorToast(msg);
        }
      },
    });
  }, [clearCloudTimers, ensureValidCloudToken, showErrorToast, showToast]);

  // ---- On-device Content Tagging (Lazy & non-blocking so import is never stalled) ----
  const runBackgroundAutoTagForPhoto = useCallback(
    async (photoId: string, blobToScan: Blob) => {
      try {
        const taggingMod = await loadContentTaggingModule();
        const scanRes = await taggingMod.scanPhotoBlobForContentTags(blobToScan, {
          useAiModel: true,
          onModelProgress: (mp) => {
            setTagModelProgress(mp.pct >= 100 ? null : mp);
          },
        });
        setTagModelProgress(null);
        if (!scanRes.tags || scanRes.tags.length === 0) return;
        const scannedAt = scanRes.modelUsed ? Date.now() : 0;
        const sessionEntry = sessionPhotosRef.current.get(photoId);
        if (sessionEntry) {
          sessionEntry.record = {
            ...sessionEntry.record,
            tags: taggingMod.mergeAutoAndCustomTags(sessionEntry.record.tags, scanRes.tags),
            tagsScannedAt: scannedAt,
            updatedAt: Date.now(),
          };
        }
        const updated = await storageDb
          .updatePhotoMeta(photoId, {
            tags: scanRes.tags,
            tagsScannedAt: scannedAt,
            updatedAt: Date.now(),
          })
          .catch(() => null);
        if (updated && activePhotoMetaRef.current?.id === photoId) {
          activePhotoMetaRef.current = updated;
          setActivePhotoMeta(updated);
        }
        void refreshLibrary();
      } catch (err) {
        setTagModelProgress(null);
        console.warn('Background auto-tagging skipped:', err);
      }
    },
    [refreshLibrary]
  );

  const handleStartLibraryScan = useCallback(async () => {
    if (libraryScanState.active) return;
    let taggingMod: ContentTaggingModule;
    try {
      taggingMod = await loadContentTaggingModule();
    } catch (err) {
      showErrorToast('Content tagging module unavailable', err);
      return;
    }
    const photos = await storageDb.listPhotos().catch(() => []);
    const unscanned = photos.filter(
      (p) => !p.cloudOnly && (!p.tagsScannedAt || p.tagsScannedAt <= 0)
    );
    if (unscanned.length === 0) {
      showToast('All local photos are already scanned for content search');
      return;
    }

    scanPausedRef.current = false;
    scanCancelledRef.current = false;
    setTagModelError(null);
    setLibraryScanState({
      active: true,
      paused: false,
      scanned: 0,
      total: unscanned.length,
      currentName: unscanned[0].name || '',
    });

    try {
      const result = await taggingMod.runBackgroundLibraryTagScan(photos, {
        shouldSkipPhoto: (p) => Boolean(p.cloudOnly),
        loadPhotoBlob: async (p) => {
          if (p.thumbnailBlob) return p.thumbnailBlob;
          const full = await storageDb.getPhoto(p.id);
          return full?.thumbnailBlob || full?.originalBlob || null;
        },
        savePhotoTags: async (photoId, tags, scannedAt) => {
          const updated = await storageDb.updatePhotoMeta(photoId, {
            tags,
            tagsScannedAt: scannedAt,
            updatedAt: Date.now(),
          });
          if (updated && activePhotoMetaRef.current?.id === photoId) {
            activePhotoMetaRef.current = updated;
            setActivePhotoMeta(updated);
          }
        },
        onProgress: (p) => {
          setLibraryScanState({
            active: true,
            paused: p.paused,
            scanned: p.scanned,
            total: p.total,
            currentName: p.currentPhotoName,
          });
        },
        onModelProgress: (mp) => {
          setTagModelProgress(mp);
        },
        onModelError: (msg) => {
          setTagModelError(msg);
        },
        onBatchCommitted: () => {
          void refreshLibrary();
        },
        isPaused: () => scanPausedRef.current,
        isCancelled: () => scanCancelledRef.current,
      });

      await refreshLibrary();
      scheduleCloudSync(3000);
      if (result.cancelled) {
        showToast(`Scan stopped after ${result.scannedCount} photos`);
      } else if (result.hadModelError) {
        showToast('Saved offline color tags. AI model unavailable offline.', 3200);
      } else {
        showToast(`Scanned ${result.scannedCount} photo${result.scannedCount === 1 ? '' : 's'} for content search`);
      }
    } finally {
      setTagModelProgress(null);
      setLibraryScanState({
        active: false,
        paused: false,
        scanned: 0,
        total: 0,
        currentName: '',
      });
    }
  }, [libraryScanState.active, refreshLibrary, scheduleCloudSync, showErrorToast, showToast]);

  const handlePauseResumeLibraryScan = useCallback(() => {
    const nextPaused = !scanPausedRef.current;
    scanPausedRef.current = nextPaused;
    setLibraryScanState((prev) => ({ ...prev, paused: nextPaused }));
  }, []);

  const handleCancelLibraryScan = useCallback(() => {
    scanCancelledRef.current = true;
    scanPausedRef.current = false;
  }, []);

  const handleOpenPhotoInfo = useCallback((photo: PhotoRecord) => {
    setPhotoInfoState({
      open: true,
      photoId: photo.id,
      scanning: false,
      modelProgress: null,
      error: null,
    });
  }, []);

  const handleAddCustomTag = useCallback(
    async (photo: PhotoRecord, rawTag: string) => {
      try {
        const taggingMod = await loadContentTaggingModule();
        const nextTags = taggingMod.addCustomPhotoTag(photo.tags, rawTag);
        const sessionEntry = sessionPhotosRef.current.get(photo.id);
        if (sessionEntry) {
          sessionEntry.record = { ...sessionEntry.record, tags: nextTags, updatedAt: Date.now() };
        }
        const updated = await storageDb
          .updatePhotoMeta(photo.id, {
            tags: nextTags,
            updatedAt: Date.now(),
          })
          .catch(() => null);
        const resolved = updated || sessionEntry?.record || null;
        if (resolved && activePhotoMetaRef.current?.id === photo.id) {
          activePhotoMetaRef.current = resolved;
          setActivePhotoMeta(resolved);
        }
        await refreshLibrary();
        scheduleCloudSync(3000);
      } catch (err) {
        showErrorToast('Could not update tag', err);
      }
    },
    [refreshLibrary, scheduleCloudSync, showErrorToast]
  );

  const handleRemovePhotoTag = useCallback(
    async (photo: PhotoRecord, tagToRemove: string) => {
      try {
        const taggingMod = await loadContentTaggingModule();
        const nextTags = taggingMod.removePhotoTag(photo.tags, tagToRemove);
        const sessionEntry = sessionPhotosRef.current.get(photo.id);
        if (sessionEntry) {
          sessionEntry.record = { ...sessionEntry.record, tags: nextTags, updatedAt: Date.now() };
        }
        const updated = await storageDb
          .updatePhotoMeta(photo.id, {
            tags: nextTags,
            updatedAt: Date.now(),
          })
          .catch(() => null);
        const resolved = updated || sessionEntry?.record || null;
        if (resolved && activePhotoMetaRef.current?.id === photo.id) {
          activePhotoMetaRef.current = resolved;
          setActivePhotoMeta(resolved);
        }
        await refreshLibrary();
        scheduleCloudSync(3000);
      } catch (err) {
        showErrorToast('Could not remove tag', err);
      }
    },
    [refreshLibrary, scheduleCloudSync, showErrorToast]
  );

  const handleScanSinglePhotoTags = useCallback(
    async (photo: PhotoRecord) => {
      if (photo.cloudOnly) return;
      setPhotoInfoState((prev) => ({ ...prev, scanning: true, error: null, modelProgress: null }));
      try {
        const taggingMod = await loadContentTaggingModule();
        let blob: Blob | null =
          photo.thumbnailBlob || sessionPhotosRef.current.get(photo.id)?.thumbnailBlob || null;
        if (!blob) {
          const full =
            sessionPhotosRef.current.get(photo.id)?.record ||
            (await storageDb.getPhoto(photo.id).catch(() => null));
          blob = full?.thumbnailBlob || full?.originalBlob || null;
        }
        if (!blob) {
          throw new Error('Photo data unavailable locally for scanning.');
        }

        const res = await taggingMod.scanPhotoBlobForContentTags(blob, {
          useAiModel: true,
          onModelProgress: (mp) => {
            setPhotoInfoState((prev) => ({
              ...prev,
              modelProgress: mp.pct >= 100 ? null : mp,
            }));
          },
        });

        const merged = taggingMod.mergeAutoAndCustomTags(photo.tags, res.tags);
        const scannedAt = res.modelUsed ? Date.now() : photo.tagsScannedAt || 0;
        const sessionEntry = sessionPhotosRef.current.get(photo.id);
        if (sessionEntry) {
          sessionEntry.record = {
            ...sessionEntry.record,
            tags: merged,
            tagsScannedAt: scannedAt,
            updatedAt: Date.now(),
          };
        }
        const updated = await storageDb
          .updatePhotoMeta(photo.id, {
            tags: merged,
            tagsScannedAt: scannedAt,
            updatedAt: Date.now(),
          })
          .catch(() => null);
        const resolved = updated || sessionEntry?.record || null;
        if (resolved && activePhotoMetaRef.current?.id === photo.id) {
          activePhotoMetaRef.current = resolved;
          setActivePhotoMeta(resolved);
        }
        await refreshLibrary();
        scheduleCloudSync(3000);
        setPhotoInfoState((prev) => ({
          ...prev,
          scanning: false,
          modelProgress: null,
          error: res.modelError || null,
        }));
      } catch (err) {
        setPhotoInfoState((prev) => ({
          ...prev,
          scanning: false,
          modelProgress: null,
          error: err instanceof Error ? err.message : 'Could not scan photo tags.',
        }));
      }
    },
    [refreshLibrary, scheduleCloudSync]
  );

  const handleClearAllAutoTags = useCallback(() => {
    setConfirmModal({
      open: true,
      title: 'Delete All Auto Tags',
      message:
        'Remove all automatically generated content tags from your library? Custom tags you added manually will be kept.',
      confirmText: 'Delete Auto Tags',
      isDanger: true,
      onConfirm: async () => {
        const modifiedCount = await storageDb.clearAllAutoTags().catch(() => 0);
        if (activePhotoMetaRef.current) {
          const refreshed = await storageDb.getPhoto(activePhotoMetaRef.current.id).catch(() => null);
          if (refreshed) {
            activePhotoMetaRef.current = refreshed;
            setActivePhotoMeta(refreshed);
          }
        }
        setFilters((prev) => (prev.tag ? { ...prev, tag: null } : prev));
        await refreshLibrary({ filters: { ...filters, tag: null } });
        scheduleCloudSync(3000);
        showToast(
          modifiedCount > 0
            ? `Removed auto tags from ${modifiedCount} photo${modifiedCount === 1 ? '' : 's'}`
            : 'No auto tags to remove'
        );
      },
    });
  }, [filters, refreshLibrary, scheduleCloudSync, showToast]);

  // Initial mount: load library with timeout safety so splash always dismisses cleanly
  // and never leaves an overlay blocking the Import Photo button.
  useEffect(() => {
    let alive = true;
    (async () => {
      ensureFirstActivityTimestamp();
      try {
        await Promise.race([
          refreshLibrary(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 900)),
        ]);
      } catch {
        // ignore startup DB failures
      }
      if (!alive) return;
      setSplashHiding(true);
      window.setTimeout(() => {
        if (!alive) return;
        setSplashVisible(false);
      }, 280);

      // Only load Google Identity Services automatically on startup if user had connected
      if (cloudConnectedRef.current && navigator.onLine !== false) {
        void runCloudSync();
      } else if (cloudConnectedRef.current && navigator.onLine === false) {
        setCloudSyncPhase('offline');
      }
    })();

    const onOnline = () => {
      if (!cloudConnectedRef.current) return;
      setCloudError(null);
      setCloudSyncPhase('idle');
      void runCloudSync();
    };
    const onOffline = () => {
      if (!cloudConnectedRef.current) return;
      setCloudSyncPhase('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      alive = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      clearCloudTimers();
      cloudAbortControllerRef.current?.abort();
      thumbUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      thumbUrlsRef.current.clear();
      if (originalFileUrlRef.current) URL.revokeObjectURL(originalFileUrlRef.current);
      if (originalObjectUrlRef.current) URL.revokeObjectURL(originalObjectUrlRef.current);
      if (originalImageRef.current) disposeDecodedSource(originalImageRef.current);
      if (engineRef.current) engineRef.current.releaseMemory();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-query whenever library org filters change
  useEffect(() => {
    void refreshLibrary();
  }, [activeAlbumId, searchQuery, sortBy, filters]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close dropdown menu / zoom popover on outside click
  useEffect(() => {
    const onDocClick = () => {
      setEditorMenuOpen(false);
      setZoomPopoverOpen(false);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  // ---- Geometry & Zoom math ----
  const getFramedFullDimensions = useCallback(
    (stateOverride?: EditState, comparing?: boolean) => {
      const img = originalImageRef.current;
      if (!img) return { width: 1, height: 1, uncroppedWidth: 1, uncroppedHeight: 1 };
      const st = stateOverride || editStateRef.current;
      const comp = comparing !== undefined ? comparing : isComparingOriginalRef.current;
      const origW = getSourceWidth(img);
      const origH = getSourceHeight(img);
      const rot = comp ? 0 : st.rotation || 0;
      const oriented = getOrientedDimensions(origW, origH, rot);
      const cropActive = activeOverlayToolRef.current !== 'crop' && !comp;
      const c = cropActive ? st.crop : { x: 0, y: 0, width: 1, height: 1 };
      return {
        width: Math.max(1, Math.round((c.width || 1) * oriented.width)),
        height: Math.max(1, Math.round((c.height || 1) * oriented.height)),
        uncroppedWidth: Math.max(1, oriented.width),
        uncroppedHeight: Math.max(1, oriented.height),
      };
    },
    []
  );

  const getZoomFitAndFillScales = useCallback(() => {
    const full = getFramedFullDimensions();
    const wrapW = Math.max(
      1,
      canvasWrapperRef.current?.clientWidth || editorCanvasRef.current?.clientWidth || 320
    );
    const wrapH = Math.max(
      1,
      canvasWrapperRef.current?.clientHeight || editorCanvasRef.current?.clientHeight || 320
    );
    const fitScale = Math.max(0.01, Math.min(wrapW / full.width, wrapH / full.height));
    const fillScale = Math.max(0.01, Math.max(wrapW / full.width, wrapH / full.height));
    return { fitScale, fillScale, wrapW, wrapH, fullW: full.width, fullH: full.height };
  }, [getFramedFullDimensions]);

  const getEffectiveZoomScale = useCallback(() => {
    const { fitScale, fillScale } = getZoomFitAndFillScales();
    if (zoomModeRef.current === 'fit') return fitScale;
    if (zoomModeRef.current === 'fill') return fillScale;
    return zoomScaleRef.current;
  }, [getZoomFitAndFillScales]);

  const clampZoomPan = useCallback(
    (nextPanX: number, nextPanY: number, scale?: number) => {
      const { fullW, fullH, wrapW, wrapH } = getZoomFitAndFillScales();
      const activeScale = typeof scale === 'number' && scale > 0 ? scale : getEffectiveZoomScale();
      const dispW = fullW * activeScale;
      const dispH = fullH * activeScale;
      const maxPanX = Math.max(0, (dispW - wrapW) * 0.5);
      const maxPanY = Math.max(0, (dispH - wrapH) * 0.5);
      return {
        panX: maxPanX <= 0.5 ? 0 : Math.max(-maxPanX, Math.min(maxPanX, nextPanX)),
        panY: maxPanY <= 0.5 ? 0 : Math.max(-maxPanY, Math.min(maxPanY, nextPanY)),
        dispW,
        dispH,
        wrapW,
        wrapH,
      };
    },
    [getEffectiveZoomScale, getZoomFitAndFillScales]
  );

  const getDisplayedCanvasRect = useCallback((): DisplayedCanvasRect => {
    const wrapW = Math.max(1, canvasWrapperRef.current?.clientWidth || 320);
    const wrapH = Math.max(1, canvasWrapperRef.current?.clientHeight || 320);
    const ec = editorCanvasRef.current;
    if (!originalImageRef.current || !ec || !ec.width || !ec.height) {
      return { left: 0, top: 0, width: wrapW, height: wrapH, wrapW, wrapH, scale: 1 };
    }
    const scale = getEffectiveZoomScale();
    if (zoomModeRef.current === 'fit') {
      const full = getFramedFullDimensions();
      const dispW = ec.clientWidth || Math.max(1, full.width * scale);
      const dispH = ec.clientHeight || Math.max(1, full.height * scale);
      return {
        left: ec.offsetLeft,
        top: ec.offsetTop,
        width: dispW,
        height: dispH,
        wrapW,
        wrapH,
        scale,
      };
    }
    const full = getFramedFullDimensions();
    const dispW = Math.max(1, full.width * scale);
    const dispH = Math.max(1, full.height * scale);
    return {
      left: (wrapW - dispW) * 0.5 + zoomPanRef.current.x,
      top: (wrapH - dispH) * 0.5 + zoomPanRef.current.y,
      width: dispW,
      height: dispH,
      wrapW,
      wrapH,
      scale,
    };
  }, [getEffectiveZoomScale, getFramedFullDimensions]);

  const syncZoomIndicatorState = useCallback(() => {
    const hasImg = Boolean(originalImageRef.current);
    const s = hasImg ? getEffectiveZoomScale() : 1;
    const pct = Math.max(1, Math.round(s * 100));
    setZoomPct(pct);
    setZoomMode(zoomModeRef.current);
    setZoomIndicatorLabel(zoomModeRef.current === 'fit' ? 'Fit' : `${pct}%`);
  }, [getEffectiveZoomScale]);

  const clearZoomDetailTile = useCallback(() => {
    if (zoomDetailTimerRef.current !== null) {
      window.clearTimeout(zoomDetailTimerRef.current);
      zoomDetailTimerRef.current = null;
    }
    zoomDetailMetaRef.current = null;
    const zdc = zoomDetailCanvasRef.current;
    if (zdc) {
      zdc.classList.add('is-hidden');
      zdc.width = 1;
      zdc.height = 1;
      zdc.style.width = '';
      zdc.style.height = '';
      zdc.style.transform = '';
    }
  }, []);

  const positionZoomDetailCanvas = useCallback(() => {
    const zdc = zoomDetailCanvasRef.current;
    const meta = zoomDetailMetaRef.current;
    if (!zdc || !meta || !originalImageRef.current) return;
    const full = getFramedFullDimensions();
    if (meta.frameW !== full.width || meta.frameH !== full.height) {
      zdc.classList.add('is-hidden');
      return;
    }
    const rect = getDisplayedCanvasRect();
    const scaleX = rect.width / Math.max(1, full.width);
    const scaleY = rect.height / Math.max(1, full.height);
    const tileCssW = Math.max(1, meta.visW * scaleX);
    const tileCssH = Math.max(1, meta.visH * scaleY);
    const tileLeft = rect.left + meta.visLeft * scaleX;
    const tileTop = rect.top + meta.visTop * scaleY;

    zdc.style.left = '0px';
    zdc.style.top = '0px';
    zdc.style.transformOrigin = '0 0';
    zdc.style.width = `${tileCssW}px`;
    zdc.style.height = `${tileCssH}px`;
    zdc.style.transform = `translate3d(${tileLeft.toFixed(2)}px, ${tileTop.toFixed(2)}px, 0)`;
    zdc.classList.remove('is-hidden');
  }, [getDisplayedCanvasRect, getFramedFullDimensions]);

  const isHighDetailTileNeeded = useCallback(() => {
    const img = originalImageRef.current;
    const preview = previewSourceCanvasRef.current;
    if (!img || !preview || !preview.width || isShowingOriginalImgRef.current) return false;
    if (!isComparingOriginalRef.current && hasPerspectiveWarpNeeded(editStateRef.current)) {
      return false;
    }
    if (!isComparingOriginalRef.current && isLensBlurActive(editStateRef.current.lensBlur)) {
      return false;
    }
    if (
      !isComparingOriginalRef.current &&
      !retouchHoldingBeforeRef.current &&
      isRetouchActive(editStateRef.current.retouch) &&
      ((editStateRef.current.retouch.global.faceSlim || 0) > 0 ||
        editStateRef.current.retouch.perFace.some((f) => (f?.faceSlim || 0) > 0))
    ) {
      return false;
    }
    const origW = getSourceWidth(img);
    const origH = getSourceHeight(img);
    if (Math.max(origW, origH) <= Math.max(preview.width, preview.height) + 16) {
      return false;
    }
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
    const previewRatio = preview.width / Math.max(1, origW);
    const effectiveRatio = Math.min(1.0, getEffectiveZoomScale() * dpr);
    return effectiveRatio > previewRatio * 1.08;
  }, [getEffectiveZoomScale]);

  const alignClippingOverlay = useCallback(() => {
    const clipEl = clippingOverlayRef.current;
    if (!clipEl) return;
    const ec = editorCanvasRef.current;
    if (!ec || !originalImageRef.current || isShowingOriginalImgRef.current) {
      clipEl.classList.add('is-hidden');
      return;
    }
    const showAny =
      (showShadowClippingRef.current && histogramBinsRef.current.hasShadowClipping) ||
      (showHighlightClippingRef.current && histogramBinsRef.current.hasHighlightClipping);
    if (!showAny || isComparingOriginalRef.current) {
      clipEl.classList.add('is-hidden');
      return;
    }
    const rect = getDisplayedCanvasRect();
    clipEl.style.left = '0px';
    clipEl.style.top = '0px';
    clipEl.style.width = `${rect.width}px`;
    clipEl.style.height = `${rect.height}px`;
    clipEl.style.transformOrigin = '0 0';
    clipEl.style.transform = `translate3d(${rect.left.toFixed(2)}px, ${rect.top.toFixed(2)}px, 0)`;
    clipEl.classList.remove('is-hidden');
  }, [getDisplayedCanvasRect]);

  const updateCropOverlayLayout = useCallback(() => {
    const overlay = cropOverlayRef.current;
    const shade = cropShadeBoxRef.current;
    const box = cropBoxRef.current;
    if (!overlay || !shade || !box) return;
    const visible =
      Boolean(originalImageRef.current) &&
      activeOverlayToolRef.current === 'crop' &&
      !isComparingOriginalRef.current &&
      !isShowingOriginalImgRef.current;
    if (!visible) {
      overlay.classList.add('is-hidden');
      return;
    }
    const rect = getDisplayedCanvasRect();
    if (rect.width < 4 || rect.height < 4) return;
    overlay.classList.remove('is-hidden');
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;

    const c = editStateRef.current.crop;
    const left = c.x * rect.width;
    const top = c.y * rect.height;
    const w = c.width * rect.width;
    const h = c.height * rect.height;
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
    box.style.width = `${w}px`;
    box.style.height = `${h}px`;
    shade.style.left = `${left}px`;
    shade.style.top = `${top}px`;
    shade.style.width = `${w}px`;
    shade.style.height = `${h}px`;
  }, [getDisplayedCanvasRect]);

  const updateGeometryOverlayLayout = useCallback(() => {
    const overlay = geometryOverlayRef.current;
    if (!overlay) return;
    const perspHandlesGrid = showPerspectiveGridRef.current || guidedUprightActiveRef.current;
    const visible =
      Boolean(originalImageRef.current) &&
      activeOverlayToolRef.current === 'geometry' &&
      !perspHandlesGrid &&
      !isComparingOriginalRef.current &&
      !isShowingOriginalImgRef.current;
    if (!visible) {
      overlay.classList.add('is-hidden');
      return;
    }
    const rect = getDisplayedCanvasRect();
    if (rect.width < 4 || rect.height < 4) return;
    overlay.classList.remove('is-hidden');
    overlay.style.left = `${rect.left}px`;
    overlay.style.top = `${rect.top}px`;
    overlay.style.width = `${rect.width}px`;
    overlay.style.height = `${rect.height}px`;
  }, [getDisplayedCanvasRect]);

  const updatePerspectiveOverlayLayout = useCallback(() => {
    const canvas = perspectiveOverlayRef.current;
    if (!canvas) return;
    const img = originalImageRef.current;
    const guidedLines = editStateRef.current.perspective?.guidedLines || [];
    const visible =
      Boolean(img) &&
      activeOverlayToolRef.current === 'geometry' &&
      (showPerspectiveGridRef.current || guidedUprightActiveRef.current) &&
      !isComparingOriginalRef.current &&
      !isShowingOriginalImgRef.current;

    if (!visible || !img) {
      canvas.classList.add('is-hidden');
      canvas.classList.remove('is-interactive');
      return;
    }

    const rect = getDisplayedCanvasRect();
    const tx = buildMaskTransformContext(
      getSourceWidth(img),
      getSourceHeight(img),
      rect,
      editStateRef.current,
      false
    );
    if (!tx) {
      canvas.classList.add('is-hidden');
      canvas.classList.remove('is-interactive');
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.max(1, Math.round(rect.wrapW * dpr));
    const pxH = Math.max(1, Math.round(rect.wrapH * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    canvas.style.left = '0px';
    canvas.style.top = '0px';
    canvas.style.width = `${rect.wrapW}px`;
    canvas.style.height = `${rect.wrapH}px`;
    canvas.classList.remove('is-hidden');
    if (guidedUprightActiveRef.current) {
      canvas.classList.add('is-interactive');
    } else {
      canvas.classList.remove('is-interactive');
    }

    drawPerspectiveOverlayCanvas({
      canvas,
      tx,
      showGrid: showPerspectiveGridRef.current,
      guidedMode: guidedUprightActiveRef.current,
      guidedLines,
      activeGuideIndex: guidedActiveLineIndexRef.current,
      dispRect: rect,
    });
  }, [getDisplayedCanvasRect]);

  const updateMaskOverlayLayout = useCallback(() => {
    const canvas = maskOverlayRef.current;
    if (!canvas) return;
    const img = originalImageRef.current;
    const visible =
      Boolean(img) &&
      activeOverlayToolRef.current === 'masks' &&
      !isComparingOriginalRef.current &&
      !isShowingOriginalImgRef.current;
    if (!visible || !img) {
      canvas.classList.add('is-hidden');
      return;
    }
    const rect = getDisplayedCanvasRect();
    const tx = buildMaskTransformContext(
      getSourceWidth(img),
      getSourceHeight(img),
      rect,
      editStateRef.current,
      true
    );
    if (!tx) {
      canvas.classList.add('is-hidden');
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.max(1, Math.round(rect.wrapW * dpr));
    const pxH = Math.max(1, Math.round(rect.wrapH * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    canvas.style.left = '0px';
    canvas.style.top = '0px';
    canvas.style.width = `${rect.wrapW}px`;
    canvas.style.height = `${rect.wrapH}px`;
    canvas.classList.remove('is-hidden');
    if (aiTapModeActiveRef.current) {
      canvas.classList.add('is-ai-tap');
    } else {
      canvas.classList.remove('is-ai-tap');
    }

    drawMaskOverlayCanvas({
      canvas,
      tx,
      masks: editStateRef.current.masks,
      selectedMaskId: selectedMaskIdRef.current,
      brushCursorPos: brushCursorRef.current,
      brushEraseMode: brushEraseModeRef.current,
    });
  }, [getDisplayedCanvasRect]);

  const updateSpotOverlayLayout = useCallback(() => {
    const canvas = spotOverlayRef.current;
    if (!canvas) return;
    const img = originalImageRef.current;
    const visible =
      Boolean(img) &&
      activeOverlayToolRef.current === 'spot' &&
      !isComparingOriginalRef.current &&
      !isShowingOriginalImgRef.current;
    if (!visible || !img) {
      canvas.classList.add('is-hidden');
      return;
    }
    const rect = getDisplayedCanvasRect();
    const tx = buildMaskTransformContext(
      getSourceWidth(img),
      getSourceHeight(img),
      rect,
      editStateRef.current,
      true
    );
    if (!tx) {
      canvas.classList.add('is-hidden');
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.max(1, Math.round(rect.wrapW * dpr));
    const pxH = Math.max(1, Math.round(rect.wrapH * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    canvas.style.left = '0px';
    canvas.style.top = '0px';
    canvas.style.width = `${rect.wrapW}px`;
    canvas.style.height = `${rect.wrapH}px`;
    canvas.classList.remove('is-hidden');

    drawSpotOverlayCanvas({
      canvas,
      tx,
      spots: editStateRef.current.spots,
      selectedSpotIndex: selectedSpotIndexRef.current,
      showSpotsOverlay: showSpotsOverlayRef.current,
    });
  }, [getDisplayedCanvasRect]);

  const updateLensBlurOverlayLayout = useCallback(() => {
    const canvas = lensBlurOverlayRef.current;
    if (!canvas) return;
    const img = originalImageRef.current;
    const visible =
      Boolean(img) &&
      activeOverlayToolRef.current === 'lensBlur' &&
      !isComparingOriginalRef.current &&
      !isShowingOriginalImgRef.current;
    if (!visible || !img) {
      canvas.classList.add('is-hidden');
      return;
    }
    const rect = getDisplayedCanvasRect();
    const tx = buildMaskTransformContext(
      getSourceWidth(img),
      getSourceHeight(img),
      rect,
      editStateRef.current,
      true
    );
    if (!tx) {
      canvas.classList.add('is-hidden');
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.max(1, Math.round(rect.wrapW * dpr));
    const pxH = Math.max(1, Math.round(rect.wrapH * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    canvas.style.left = '0px';
    canvas.style.top = '0px';
    canvas.style.width = `${rect.wrapW}px`;
    canvas.style.height = `${rect.wrapH}px`;
    canvas.classList.remove('is-hidden');

    drawLensBlurOverlayCanvas({
      canvas,
      tx,
      lensBlur: editStateRef.current.lensBlur,
      showFocusOverlay: showLensBlurOverlayRef.current,
      brushCursorPos: lensBlurBrushCursorRef.current,
      brushEraseMode: lensBlurBrushEraseModeRef.current,
    });
  }, [getDisplayedCanvasRect]);

  const updateRetouchOverlayLayout = useCallback(() => {
    const canvas = retouchOverlayRef.current;
    if (!canvas) return;
    const img = originalImageRef.current;
    const visible =
      Boolean(img) &&
      activeOverlayToolRef.current === 'retouch' &&
      !isComparingOriginalRef.current &&
      !isShowingOriginalImgRef.current;
    if (!visible || !img) {
      canvas.classList.add('is-hidden');
      canvas.classList.remove('is-tap-blemish');
      return;
    }
    const rect = getDisplayedCanvasRect();
    const tx = buildMaskTransformContext(
      getSourceWidth(img),
      getSourceHeight(img),
      rect,
      editStateRef.current,
      true
    );
    if (!tx) {
      canvas.classList.add('is-hidden');
      canvas.classList.remove('is-tap-blemish');
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.max(1, Math.round(rect.wrapW * dpr));
    const pxH = Math.max(1, Math.round(rect.wrapH * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    canvas.style.left = '0px';
    canvas.style.top = '0px';
    canvas.style.width = `${rect.wrapW}px`;
    canvas.style.height = `${rect.wrapH}px`;
    canvas.classList.remove('is-hidden');
    if (retouchTapBlemishModeRef.current && !editStateRef.current.retouch.manualMode) {
      canvas.classList.add('is-tap-blemish');
    } else {
      canvas.classList.remove('is-tap-blemish');
    }

    drawRetouchOverlayCanvas({
      canvas,
      tx,
      retouch: editStateRef.current.retouch,
      faces: retouchFacesRef.current,
      spots: editStateRef.current.spots,
      showFaceOutlines: true,
      tapBlemishMode: retouchTapBlemishModeRef.current && !editStateRef.current.retouch.manualMode,
      showManualOverlay: retouchShowManualOverlayRef.current,
      brushCursorPos: retouchBrushCursorRef.current,
      brushEraseMode: retouchBrushEraseModeRef.current,
    });
  }, [getDisplayedCanvasRect]);

  const updateTextOverlayLayout = useCallback(() => {
    const canvas = textOverlayRef.current;
    if (!canvas) return;
    const img = originalImageRef.current;
    const layers = editStateRef.current.textLayers || [];
    const isTextTab = activeOverlayToolRef.current === 'text';
    const visible =
      Boolean(img) &&
      layers.length > 0 &&
      showTextRef.current &&
      !isComparingOriginalRef.current &&
      !isShowingOriginalImgRef.current;

    if (!visible || !img) {
      canvas.classList.add('is-hidden');
      canvas.classList.remove('is-interactive');
      return;
    }

    const textMods = textModsRef.current;
    if (!textMods) {
      void loadTextModules()
        .then((mods) => {
          textModsRef.current = mods;
          updateTextOverlayLayout();
        })
        .catch(() => undefined);
      return;
    }

    const rect = getDisplayedCanvasRect();
    const applyCrop = activeOverlayToolRef.current !== 'crop' && !isComparingOriginalRef.current;
    const tx = buildMaskTransformContext(
      getSourceWidth(img),
      getSourceHeight(img),
      rect,
      editStateRef.current,
      applyCrop
    );
    if (!tx) {
      canvas.classList.add('is-hidden');
      canvas.classList.remove('is-interactive');
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.max(1, Math.round(rect.wrapW * dpr));
    const pxH = Math.max(1, Math.round(rect.wrapH * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    canvas.style.left = '0px';
    canvas.style.top = '0px';
    canvas.style.width = `${rect.wrapW}px`;
    canvas.style.height = `${rect.wrapH}px`;
    canvas.classList.remove('is-hidden');
    if (isTextTab) {
      canvas.classList.add('is-interactive');
    } else {
      canvas.classList.remove('is-interactive');
    }

    try {
      textMods.renderer.drawTextOverlayCanvas({
        canvas,
        tx,
        layers,
        selectedTextId: selectedTextIdRef.current,
        showSelectionBox: isTextTab,
        showText: showTextRef.current,
      });
    } catch (err) {
      console.warn('Text overlay render skipped:', err);
    }
  }, [getDisplayedCanvasRect]);

  const applyZoomTransform = useCallback(
    (opts: { skipOverlays?: boolean } = {}) => {
      const wrap = canvasWrapperRef.current;
      const ec = editorCanvasRef.current;
      const compImg = originalCompareImgRef.current;
      if (!wrap || !ec) return;

      if (!originalImageRef.current || !ec.width || !ec.height || zoomModeRef.current === 'fit') {
        zoomScaleRef.current = originalImageRef.current ? getZoomFitAndFillScales().fitScale : 1;
        zoomPanRef.current = { x: 0, y: 0 };
        wrap.classList.remove('is-zoomed', 'is-panning');
        ec.style.width = '';
        ec.style.height = '';
        ec.style.transform = '';
        if (compImg) {
          compImg.style.width = '';
          compImg.style.height = '';
          compImg.style.transform = '';
        }
        if (!isHighDetailTileNeeded() || isShowingOriginalImgRef.current) {
          clearZoomDetailTile();
        } else if (zoomDetailMetaRef.current) {
          positionZoomDetailCanvas();
        }
        if (!isShowingOriginalImgRef.current) {
          alignClippingOverlay();
          if (!opts.skipOverlays) {
            if (activeOverlayToolRef.current === 'crop') updateCropOverlayLayout();
            else cropOverlayRef.current?.classList.add('is-hidden');
            if (activeOverlayToolRef.current === 'geometry') {
              updateGeometryOverlayLayout();
              updatePerspectiveOverlayLayout();
            } else {
              geometryOverlayRef.current?.classList.add('is-hidden');
              perspectiveOverlayRef.current?.classList.add('is-hidden');
            }
            if (activeOverlayToolRef.current === 'masks') updateMaskOverlayLayout();
            else maskOverlayRef.current?.classList.add('is-hidden');
            if (activeOverlayToolRef.current === 'spot') updateSpotOverlayLayout();
            else spotOverlayRef.current?.classList.add('is-hidden');
            if (activeOverlayToolRef.current === 'lensBlur') updateLensBlurOverlayLayout();
            else lensBlurOverlayRef.current?.classList.add('is-hidden');
            if (activeOverlayToolRef.current === 'retouch') updateRetouchOverlayLayout();
            else retouchOverlayRef.current?.classList.add('is-hidden');
            updateTextOverlayLayout();
          }
        }
        return;
      }

      const activeScale = getEffectiveZoomScale();
      zoomScaleRef.current = activeScale;
      const clamped = clampZoomPan(zoomPanRef.current.x, zoomPanRef.current.y, activeScale);
      zoomPanRef.current = { x: clamped.panX, y: clamped.panY };

      wrap.classList.add('is-zoomed');
      ec.style.width = `${clamped.dispW}px`;
      ec.style.height = `${clamped.dispH}px`;
      ec.style.transform = `translate3d(${clamped.panX.toFixed(2)}px, ${clamped.panY.toFixed(2)}px, 0)`;
      if (compImg) {
        compImg.style.width = `${clamped.dispW}px`;
        compImg.style.height = `${clamped.dispH}px`;
        compImg.style.transform = `translate3d(${clamped.panX.toFixed(2)}px, ${clamped.panY.toFixed(2)}px, 0)`;
      }

      if (zoomDetailMetaRef.current && !isShowingOriginalImgRef.current) {
        positionZoomDetailCanvas();
      }
      if (!isShowingOriginalImgRef.current) {
        alignClippingOverlay();
        if (!opts.skipOverlays) {
          if (activeOverlayToolRef.current === 'crop') updateCropOverlayLayout();
          else cropOverlayRef.current?.classList.add('is-hidden');
          if (activeOverlayToolRef.current === 'geometry') {
            updateGeometryOverlayLayout();
            updatePerspectiveOverlayLayout();
          } else {
            geometryOverlayRef.current?.classList.add('is-hidden');
            perspectiveOverlayRef.current?.classList.add('is-hidden');
          }
          if (activeOverlayToolRef.current === 'masks') updateMaskOverlayLayout();
          else maskOverlayRef.current?.classList.add('is-hidden');
          if (activeOverlayToolRef.current === 'spot') updateSpotOverlayLayout();
          else spotOverlayRef.current?.classList.add('is-hidden');
          if (activeOverlayToolRef.current === 'lensBlur') updateLensBlurOverlayLayout();
          else lensBlurOverlayRef.current?.classList.add('is-hidden');
          if (activeOverlayToolRef.current === 'retouch') updateRetouchOverlayLayout();
          else retouchOverlayRef.current?.classList.add('is-hidden');
          updateTextOverlayLayout();
        }
      }
    },
    [
      alignClippingOverlay,
      clampZoomPan,
      clearZoomDetailTile,
      getEffectiveZoomScale,
      getZoomFitAndFillScales,
      isHighDetailTileNeeded,
      positionZoomDetailCanvas,
      updateCropOverlayLayout,
      updateGeometryOverlayLayout,
      updateLensBlurOverlayLayout,
      updateMaskOverlayLayout,
      updatePerspectiveOverlayLayout,
      updateRetouchOverlayLayout,
      updateSpotOverlayLayout,
      updateTextOverlayLayout,
    ]
  );

  // ---- Histogram & Clipping Updater (lazy-loaded & isolated) ----
  const refreshHistogramAndClipping = useCallback(
    (force = false) => {
      const ec = editorCanvasRef.current;
      const hc = histogramCanvasRef.current;
      const { histogramSampleCanvas, clipWorkCanvas } = getOffscreenCanvases();
      const clipCanvas = clippingOverlayRef.current;
      if (!ec || !ec.width || !ec.height || !originalImageRef.current) return;

      const histMod = histogramModRef.current;
      if (!histMod) {
        void loadHistogramModule()
          .then((mod) => {
            histogramModRef.current = mod;
            refreshHistogramAndClipping(true);
          })
          .catch(() => undefined);
        return;
      }

      const now = performance.now();
      if (!force && now - lastHistogramUpdateRef.current < HISTOGRAM_DRAG_THROTTLE_MS) {
        return;
      }
      lastHistogramUpdateRef.current = now;

      try {
        const sCtx = histogramSampleCanvas.getContext('2d', { willReadFrequently: true });
        if (sCtx) {
          const ok = histMod.computeHistogramFromCanvas(
            ec,
            histogramSampleCanvas,
            sCtx,
            activeOverlayToolRef.current === 'crop' ? 'crop' : activeTabRef.current,
            isComparingOriginalRef.current,
            editStateRef.current,
            histogramBinsRef.current
          );
          if (ok) {
            setHasShadowClipping(histogramBinsRef.current.hasShadowClipping);
            setHasHighlightClipping(histogramBinsRef.current.hasHighlightClipping);
            if (hc && !histogramCollapsed) {
              const hCtx = hc.getContext('2d');
              if (hCtx) {
                histMod.drawHistogramGraph(
                  hc,
                  hCtx,
                  histogramBinsRef.current,
                  histogramSmoothBufRef.current
                );
              }
            }
          }
        }

        if (clipCanvas) {
          const cCtx = clipCanvas.getContext('2d');
          const cwCtx = clipWorkCanvas.getContext('2d', { willReadFrequently: true });
          if (
            cCtx &&
            cwCtx &&
            !isComparingOriginalRef.current &&
            !isShowingOriginalImgRef.current &&
            (showShadowClippingRef.current || showHighlightClippingRef.current)
          ) {
            const rendered = histMod.renderClippingOverlay(
              ec,
              clipWorkCanvas,
              cwCtx,
              clipCanvas,
              cCtx,
              showShadowClippingRef.current,
              showHighlightClippingRef.current
            );
            if (rendered) {
              alignClippingOverlay();
            } else {
              clipCanvas.classList.add('is-hidden');
            }
          } else {
            clipCanvas.classList.add('is-hidden');
          }
        }
      } catch (err) {
        console.warn('Histogram update skipped:', err);
      }
    },
    [alignClippingOverlay, getOffscreenCanvases, histogramCollapsed]
  );

  // ---- High-res zoom detail tile renderer ----
  const renderZoomDetailTile = useCallback(
    (opts: { fastPreview?: boolean } = {}) => {
      const zdc = zoomDetailCanvasRef.current;
      const img = originalImageRef.current;
      const { previewSourceCanvas, zoomDetailSourceCanvas } = getOffscreenCanvases();
      if (!zdc || !img || !isHighDetailTileNeeded()) {
        clearZoomDetailTile();
        return;
      }
      if (cropDragRef.current || maskDragRef.current || spotDragRef.current) return;

      const zdcCtx = zdc.getContext('2d');
      const srcCtx = zoomDetailSourceCanvas.getContext('2d');
      if (!zdcCtx || !srcCtx) return;

      const origW = getSourceWidth(img);
      const origH = getSourceHeight(img);
      const full = getFramedFullDimensions();
      const rect = getDisplayedCanvasRect();
      const scale = rect.scale;
      if (!scale || rect.width < 2 || rect.height < 2) return;

      const marginScreenPx = Math.round(Math.max(rect.wrapW, rect.wrapH) * 0.16);
      const visLeft = Math.max(0, Math.floor((-marginScreenPx - rect.left) / scale));
      const visTop = Math.max(0, Math.floor((-marginScreenPx - rect.top) / scale));
      const visRight = Math.min(full.width, Math.ceil((rect.wrapW + marginScreenPx - rect.left) / scale));
      const visBottom = Math.min(full.height, Math.ceil((rect.wrapH + marginScreenPx - rect.top) / scale));
      const visW = Math.max(1, visRight - visLeft);
      const visH = Math.max(1, visBottom - visTop);

      const st = editStateRef.current;
      const comparing = isComparingOriginalRef.current;
      const orientedFull = getOrientedDimensions(origW, origH, comparing ? 0 : st.rotation);
      const activeCrop =
        activeOverlayToolRef.current !== 'crop' && !comparing
          ? st.crop
          : { x: 0, y: 0, width: 1, height: 1 };
      const totalAngleDeg = comparing ? 0 : st.rotation + st.straighten;
      const totalAngleRad = (totalAngleDeg * Math.PI) / 180;
      const cosA = Math.cos(totalAngleRad);
      const sinA = Math.sin(totalAngleRad);
      const fillScale = comparing
        ? 1
        : computeStraightenScale(orientedFull.width, orientedFull.height, st.straighten);

      const corners: [number, number][] = [
        [visLeft, visTop],
        [visRight, visTop],
        [visLeft, visBottom],
        [visRight, visBottom],
      ];
      let minSx = Infinity;
      let minSy = Infinity;
      let maxSx = -Infinity;
      let maxSy = -Infinity;
      corners.forEach(([fx, fy]) => {
        const rx = fx - orientedFull.width * 0.5 + activeCrop.x * orientedFull.width;
        const ry = fy - orientedFull.height * 0.5 + activeCrop.y * orientedFull.height;
        const sx = (rx * cosA + ry * sinA) / fillScale + origW * 0.5;
        const sy = (-rx * sinA + ry * cosA) / fillScale + origH * 0.5;
        if (sx < minSx) minSx = sx;
        if (sy < minSy) minSy = sy;
        if (sx > maxSx) maxSx = sx;
        if (sy > maxSy) maxSy = sy;
      });

      const padPx = 10;
      const srcCropX = Math.max(0, Math.floor(minSx - padPx));
      const srcCropY = Math.max(0, Math.floor(minSy - padPx));
      const srcCropRight = Math.min(origW, Math.ceil(maxSx + padPx));
      const srcCropBottom = Math.min(origH, Math.ceil(maxSy + padPx));
      const srcCropW = Math.max(1, srcCropRight - srcCropX);
      const srcCropH = Math.max(1, srcCropBottom - srcCropY);

      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
      const engine = getEngine();
      const maxTex = engine.maxTextureSize || 4096;
      const physicalEdge = Math.ceil(Math.max(rect.wrapW, rect.wrapH) * dpr * 1.25);
      const maxDetailDim = Math.max(1280, Math.min(maxTex, ZOOM_DETAIL_MAX_DIM, Math.max(2048, physicalEdge)));

      const desiredOutW = Math.max(1, Math.round(visW * scale * dpr));
      const desiredOutH = Math.max(1, Math.round(visH * scale * dpr));
      const outCapFactor = Math.min(1, maxDetailDim / Math.max(desiredOutW, desiredOutH));
      const outCanvasW = Math.max(1, Math.round(desiredOutW * outCapFactor));
      const outCanvasH = Math.max(1, Math.round(desiredOutH * outCapFactor));

      const srcCapScale = Math.min(
        1.0,
        Math.max(scale * dpr, (previewSourceCanvas.width / Math.max(1, origW)) * 1.1),
        maxDetailDim / Math.max(srcCropW, srcCropH)
      );
      const tileW = Math.max(1, Math.round(srcCropW * srcCapScale));
      const tileH = Math.max(1, Math.round(srcCropH * srcCapScale));

      drawResampledStepwise(
        img,
        srcCropX,
        srcCropY,
        srcCropW,
        srcCropH,
        tileW,
        tileH,
        zoomDetailSourceCanvas,
        srcCtx
      );

      let renderSource: CanvasImageSource = zoomDetailSourceCanvas;
      if (!comparing) {
        const tileRect: [number, number, number, number] = [
          srcCropX / origW,
          srcCropY / origH,
          srcCropW / origW,
          srcCropH / origH,
        ];
        const previewPxPerOrig = previewSourceCanvas.width / Math.max(1, origW);
        const tilePxPerOrig = tileW / Math.max(1, srcCropW);
        const detailRadiusScale = tilePxPerOrig / Math.max(1e-5, previewPxPerOrig);
        const showMaskIdx =
          activeOverlayToolRef.current === 'masks' && showMaskOverlayRef.current && selectedMaskIdRef.current
            ? st.masks.findIndex((m) => m.id === selectedMaskIdRef.current)
            : -1;
        const showMaskItem = showMaskIdx >= 0 ? st.masks[showMaskIdx] : null;
        const showMaskColor: [number, number, number] = isAiMask(showMaskItem)
          ? [0.18, 0.769, 0.714]
          : [0.95, 0.14, 0.14];

        renderSource = engine.process(zoomDetailSourceCanvas, tileW, tileH, st, {
          showMaskIndex: showMaskIdx,
          showMaskColor,
          detailRadiusScale,
          tileRect,
          fullWidth: origW,
          fullHeight: origH,
          overviewSource: previewSourceCanvas,
          sourceDirty: true,
          fastPreview: Boolean(opts.fastPreview),
        });
        if (!retouchHoldingBeforeRef.current) {
          renderSource = processRetouchIfEnabled(renderSource, tileW, tileH, st.retouch, {
            cacheKey: activePhotoMetaRef.current?.id,
            detailRadiusScale,
            tileRect,
            fullWidth: origW,
            fullHeight: origH,
            fastPreview: Boolean(opts.fastPreview),
          });
        }
      }

      if (zdc.width !== outCanvasW || zdc.height !== outCanvasH) {
        zdc.width = outCanvasW;
        zdc.height = outCanvasH;
      }
      const outScaleX = outCanvasW / visW;
      const outScaleY = outCanvasH / visH;

      zdcCtx.save();
      zdcCtx.imageSmoothingEnabled = true;
      zdcCtx.imageSmoothingQuality = 'high';
      zdcCtx.setTransform(1, 0, 0, 1, 0, 0);
      zdcCtx.clearRect(0, 0, outCanvasW, outCanvasH);
      zdcCtx.scale(outScaleX, outScaleY);
      zdcCtx.translate(-visLeft, -visTop);
      zdcCtx.translate(
        -activeCrop.x * orientedFull.width + orientedFull.width * 0.5,
        -activeCrop.y * orientedFull.height + orientedFull.height * 0.5
      );
      zdcCtx.rotate(totalAngleRad);
      zdcCtx.scale(fillScale, fillScale);
      zdcCtx.drawImage(renderSource, -origW * 0.5 + srcCropX, -origH * 0.5 + srcCropY, srcCropW, srcCropH);
      zdcCtx.restore();

      zoomDetailMetaRef.current = {
        visLeft,
        visTop,
        visW,
        visH,
        frameW: full.width,
        frameH: full.height,
      };
      positionZoomDetailCanvas();
    },
    [
      clearZoomDetailTile,
      getDisplayedCanvasRect,
      getEngine,
      getFramedFullDimensions,
      getOffscreenCanvases,
      isHighDetailTileNeeded,
      positionZoomDetailCanvas,
    ]
  );

  const scheduleZoomDetailRender = useCallback(
    (opts: { delayMs?: number; fastPreview?: boolean } = {}) => {
      if (zoomDetailTimerRef.current !== null) {
        window.clearTimeout(zoomDetailTimerRef.current);
        zoomDetailTimerRef.current = null;
      }
      if (
        !isHighDetailTileNeeded() ||
        cropDragRef.current ||
        maskDragRef.current ||
        spotDragRef.current ||
        lensBlurDragRef.current ||
        retouchBrushDragRef.current
      ) {
        if (!isHighDetailTileNeeded()) {
          clearZoomDetailTile();
        }
        return;
      }
      const delayMs = typeof opts.delayMs === 'number' ? opts.delayMs : 70;
      zoomDetailTimerRef.current = window.setTimeout(() => {
        zoomDetailTimerRef.current = null;
        renderZoomDetailTile({ fastPreview: Boolean(opts.fastPreview) });
      }, delayMs);
    },
    [clearZoomDetailTile, isHighDetailTileNeeded, renderZoomDetailTile]
  );

  // ---- Main Preview Render Function ----
  const renderPreviewNow = useCallback(
    (fast = false) => {
      const img = originalImageRef.current;
      const ec = editorCanvasRef.current;
      const { previewSourceCanvas } = getOffscreenCanvases();
      if (!img || !ec || !previewSourceCanvas.width || !previewSourceCanvas.height) return;

      const ctx = ec.getContext('2d');
      if (!ctx) return;

      const st = editStateRef.current;
      const comparing = isComparingOriginalRef.current;
      const applyCrop = activeOverlayToolRef.current !== 'crop' && !comparing;
      const engine = getEngine();

      let renderSource: CanvasImageSource = previewSourceCanvas;
      if (!comparing) {
        const showMaskIndex =
          activeOverlayToolRef.current === 'masks' &&
          showMaskOverlayRef.current &&
          selectedMaskIdRef.current
            ? st.masks.findIndex((m) => m.id === selectedMaskIdRef.current)
            : -1;
        const showMaskItem = showMaskIndex >= 0 ? st.masks[showMaskIndex] : null;
        const showMaskColor: [number, number, number] = isAiMask(showMaskItem)
          ? [0.18, 0.769, 0.714]
          : [0.95, 0.14, 0.14];

        renderSource = engine.process(
          previewSourceCanvas,
          previewSourceCanvas.width,
          previewSourceCanvas.height,
          st,
          {
            showMaskIndex,
            showMaskColor,
            detailRadiusScale: 1,
            fastPreview: fast,
          }
        );
        if (!retouchHoldingBeforeRef.current) {
          renderSource = processRetouchIfEnabled(
            renderSource,
            previewSourceCanvas.width,
            previewSourceCanvas.height,
            st.retouch,
            {
              cacheKey: activePhotoMetaRef.current?.id,
              detailRadiusScale: 1,
              fastPreview: fast,
            }
          );
        }
        renderSource = processLensBlurIfEnabled(
          renderSource,
          previewSourceCanvas.width,
          previewSourceCanvas.height,
          st.lensBlur,
          {
            detailRadiusScale: 1,
            fastPreview: fast,
          }
        );
      }

      const displayState = comparing
        ? { ...createDefaultEditState(), rotation: 0, straighten: 0 }
        : st;

      // Size preview canvas to match container CSS box * devicePixelRatio for crispness
      let targetOutW: number | undefined;
      let targetOutH: number | undefined;
      const maxTex = engine.maxTextureSize || 4096;
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
      const full = getFramedFullDimensions(displayState, comparing);

      if (zoomModeRef.current !== 'fit') {
        const oriented = getOrientedDimensions(
          previewSourceCanvas.width,
          previewSourceCanvas.height,
          displayState.rotation
        );
        const crop = applyCrop ? displayState.crop : { x: 0, y: 0, width: 1, height: 1 };
        const baseOutW = Math.max(1, Math.round(crop.width * oriented.width));
        const baseOutH = Math.max(1, Math.round(crop.height * oriented.height));
        const scale = getEffectiveZoomScale();
        const desiredW = Math.min(maxTex, Math.round(full.width * scale * dpr));
        const desiredH = Math.min(maxTex, Math.round(full.height * scale * dpr));
        if (desiredW > baseOutW || desiredH > baseOutH) {
          targetOutW = Math.max(baseOutW, Math.min(maxTex, desiredW));
          targetOutH = Math.max(baseOutH, Math.min(maxTex, desiredH));
        }
      } else {
        const wrapW = Math.max(
          0,
          canvasWrapperRef.current?.clientWidth || stageRef.current?.clientWidth || 0
        );
        const wrapH = Math.max(
          0,
          canvasWrapperRef.current?.clientHeight || stageRef.current?.clientHeight || 0
        );
        if (wrapW >= 32 && wrapH >= 32) {
          const fitCssScale = Math.max(0.01, Math.min(wrapW / full.width, wrapH / full.height));
          const desiredFitW = Math.max(1, Math.min(maxTex, Math.round(full.width * fitCssScale * dpr)));
          const desiredFitH = Math.max(1, Math.min(maxTex, Math.round(full.height * fitCssScale * dpr)));
          targetOutW = desiredFitW;
          targetOutH = desiredFitH;
        }
      }

      renderTransformedFrame(
        renderSource,
        previewSourceCanvas.width,
        previewSourceCanvas.height,
        ec,
        ctx,
        applyCrop,
        displayState,
        { targetOutW, targetOutH }
      );

      applyZoomTransform({ skipOverlays: true });
      updateCropOverlayLayout();
      updateGeometryOverlayLayout();
      updatePerspectiveOverlayLayout();
      updateMaskOverlayLayout();
      updateSpotOverlayLayout();
      updateLensBlurOverlayLayout();
      updateRetouchOverlayLayout();
      updateTextOverlayLayout();
      refreshHistogramAndClipping(!fast);

      if (isHighDetailTileNeeded()) {
        scheduleZoomDetailRender({ delayMs: fast ? 140 : 40, fastPreview: fast });
      } else {
        clearZoomDetailTile();
      }
    },
    [
      applyZoomTransform,
      clearZoomDetailTile,
      getEffectiveZoomScale,
      getEngine,
      getFramedFullDimensions,
      getOffscreenCanvases,
      isHighDetailTileNeeded,
      refreshHistogramAndClipping,
      scheduleZoomDetailRender,
      updateCropOverlayLayout,
      updateGeometryOverlayLayout,
      updateLensBlurOverlayLayout,
      updateMaskOverlayLayout,
      updatePerspectiveOverlayLayout,
      updateRetouchOverlayLayout,
      updateSpotOverlayLayout,
      updateTextOverlayLayout,
    ]
  );

  const schedulePreviewRender = useCallback(
    (fast = false) => {
      if (fast) renderFastRef.current = true;
      if (renderRafRef.current !== null) return;
      renderRafRef.current = requestAnimationFrame(() => {
        const useFast = renderFastRef.current;
        renderFastRef.current = false;
        renderRafRef.current = null;
        renderPreviewNow(useFast);
      });
    },
    [renderPreviewNow]
  );

  const preparePreviewFromOriginal = useCallback(
    (img: DecodedImageSource) => {
      const { previewSourceCanvas, presetThumbCanvas, wbSampleCanvas } = getOffscreenCanvases();
      const origW = getSourceWidth(img);
      const origH = getSourceHeight(img);
      if (!origW || !origH) return;

      const engine = getEngine();
      const targetDim = getTargetPreviewDimension(
        canvasWrapperRef.current,
        stageRef.current,
        engine
      );
      const longest = Math.max(origW, origH);
      const pScale = longest > targetDim ? targetDim / longest : 1;
      const pw = Math.max(1, Math.round(origW * pScale));
      const ph = Math.max(1, Math.round(origH * pScale));
      const pCtx = previewSourceCanvas.getContext('2d');
      if (pCtx) {
        drawResampledStepwise(img, 0, 0, origW, origH, pw, ph, previewSourceCanvas, pCtx);
      }
      engine.resetSourceCache();
      setPreviewRefEdge(Math.max(pw, ph));

      // Preset thumb source canvas (120px long edge)
      const ptScale = longest > PRESET_THUMB_SIZE ? PRESET_THUMB_SIZE / longest : 1;
      const ptw = Math.max(1, Math.round(origW * ptScale));
      const pth = Math.max(1, Math.round(origH * ptScale));
      const ptCtx = presetThumbCanvas.getContext('2d');
      if (ptCtx) {
        drawResampledStepwise(img, 0, 0, origW, origH, ptw, pth, presetThumbCanvas, ptCtx);
      }
      setPresetThumbVersion((v) => v + 1);

      // WB/AutoTone analysis sample canvas (160px long edge)
      const wbScale = longest > 160 ? 160 / longest : 1;
      const wbw = Math.max(1, Math.round(origW * wbScale));
      const wbh = Math.max(1, Math.round(origH * wbScale));
      const wbCtx = wbSampleCanvas.getContext('2d', { willReadFrequently: true });
      if (wbCtx) {
        drawResampledStepwise(img, 0, 0, origW, origH, wbw, wbh, wbSampleCanvas, wbCtx);
      }

      const meta = activePhotoMetaRef.current;
      if (meta && meta.rawFullWidth && meta.rawFullHeight && !meta.rawPreviewOnly) {
        setDimensionsLabel(`${meta.rawFullWidth} × ${meta.rawFullHeight} px (RAW)`);
      } else {
        setDimensionsLabel(`${origW} × ${origH} px`);
      }
    },
    [getEngine, getOffscreenCanvases]
  );

  // Observe preview container & viewport size so overlays align in rAF during ~200 ms panel slides
  // while heavy container * DPR full-shader renders debounce smoothly until the resize settles.
  useEffect(() => {
    const syncLayoutOnResize = () => {
      const touchNow = detectTouchDevice();
      setIsTouchDevice((prev) => (prev === touchNow ? prev : touchNow));
      const phoneLandNow = detectPhoneLandscape(window.innerWidth, window.innerHeight, touchNow);
      setIsPhoneLandscape((prev) => (prev === phoneLandNow ? prev : phoneLandNow));
      const nextTier =
        phoneLandNow && window.innerWidth < 960
          ? 'phone'
          : getViewportTier(window.innerWidth);
      setViewportTier((prev) => (prev === nextTier ? prev : nextTier));

      if (activeView !== 'editor' || !originalImageRef.current) return;

      if (resizeRafRef.current === null) {
        resizeRafRef.current = requestAnimationFrame(() => {
          resizeRafRef.current = null;
          if (!originalImageRef.current) return;
          // Instant 60fps overlay & zoom alignment using current displayed canvas CSS rect
          applyZoomTransform();
          syncZoomIndicatorState();
        });
      }

      if (resizeRenderTimerRef.current !== null) {
        window.clearTimeout(resizeRenderTimerRef.current);
      }
      resizeRenderTimerRef.current = window.setTimeout(() => {
        resizeRenderTimerRef.current = null;
        const img = originalImageRef.current;
        if (!img) return;
        const { previewSourceCanvas } = getOffscreenCanvases();
        const engine = getEngine();
        const neededDim = getTargetPreviewDimension(
          canvasWrapperRef.current,
          stageRef.current,
          engine
        );
        const curEdge = Math.max(previewSourceCanvas.width, previewSourceCanvas.height);
        const origLong = Math.max(getSourceWidth(img), getSourceHeight(img));
        if (neededDim > curEdge * 1.15 && origLong > curEdge) {
          preparePreviewFromOriginal(img);
        }
        renderPreviewNow(false);
        syncZoomIndicatorState();
        if (isHighDetailTileNeeded()) {
          scheduleZoomDetailRender({ delayMs: 40 });
        }
      }, 150);
    };

    const stageEl = stageRef.current;
    let observer: ResizeObserver | null = null;
    if (stageEl && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncLayoutOnResize);
      observer.observe(stageEl);
    }
    window.addEventListener('resize', syncLayoutOnResize);
    window.addEventListener('orientationchange', syncLayoutOnResize);

    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', syncLayoutOnResize);
      window.removeEventListener('orientationchange', syncLayoutOnResize);
      if (resizeRafRef.current !== null) {
        cancelAnimationFrame(resizeRafRef.current);
        resizeRafRef.current = null;
      }
      if (resizeRenderTimerRef.current !== null) {
        window.clearTimeout(resizeRenderTimerRef.current);
        resizeRenderTimerRef.current = null;
      }
    };
  }, [
    activeView,
    applyZoomTransform,
    getEngine,
    getOffscreenCanvases,
    isHighDetailTileNeeded,
    preparePreviewFromOriginal,
    renderPreviewNow,
    scheduleZoomDetailRender,
    syncZoomIndicatorState,
  ]);

  // ---- Auto-save & History management ----
  const autoSaveActivePhoto = useCallback(
    (stateToSave?: EditState) => {
      const meta = activePhotoMetaRef.current;
      const img = originalImageRef.current;
      const { previewSourceCanvas } = getOffscreenCanvases();
      if (!meta || !img || !previewSourceCanvas.width) return;

      const snapshotState = cloneEditState(stateToSave || editStateRef.current);
      const task = autoSaveChainRef.current.then(async () => {
        try {
          const engine = getEngine();
          const adjustedColor = engine.process(
            previewSourceCanvas,
            previewSourceCanvas.width,
            previewSourceCanvas.height,
            snapshotState,
            { detailRadiusScale: 1 }
          );
          const adjustedRetouch = processRetouchIfEnabled(
            adjustedColor,
            previewSourceCanvas.width,
            previewSourceCanvas.height,
            snapshotState.retouch,
            {
              cacheKey: meta.id,
              detailRadiusScale: 1,
              fastPreview: false,
            }
          );
          const adjusted = processLensBlurIfEnabled(
            adjustedRetouch,
            previewSourceCanvas.width,
            previewSourceCanvas.height,
            snapshotState.lensBlur,
            { detailRadiusScale: 1, fastPreview: false }
          );
          const tempCanvas = document.createElement('canvas');
          const tempCtx = tempCanvas.getContext('2d');
          let newThumbBlob: Blob | null = null;
          if (tempCtx) {
            renderTransformedFrame(
              adjusted,
              previewSourceCanvas.width,
              previewSourceCanvas.height,
              tempCanvas,
              tempCtx,
              true,
              snapshotState
            );
            if (Array.isArray(snapshotState.textLayers) && snapshotState.textLayers.length > 0) {
              try {
                const mods = textModsRef.current || (await loadTextModules());
                textModsRef.current = mods;
                await mods.fonts.ensureBundledFontsLoaded(snapshotState.textLayers);
                mods.renderer.drawTextLayersOnFramedCanvas(
                  tempCanvas,
                  tempCtx,
                  previewSourceCanvas.width,
                  previewSourceCanvas.height,
                  snapshotState,
                  true
                );
              } catch (textErr) {
                console.warn('Skipped optional text overlay in thumbnail:', textErr);
              }
            }
            newThumbBlob = await createThumbnailBlob(tempCanvas, LIBRARY_THUMB_SIZE);
            tempCanvas.width = 0;
            tempCanvas.height = 0;
          }
          const nextRecord: PhotoRecord = {
            ...meta,
            thumbnailBlob: newThumbBlob ?? meta.thumbnailBlob,
            editState: snapshotState,
            hasEdits: doesEditStateHaveEdits(snapshotState),
            updatedAt: Date.now(),
          };
          const sessionEntry = sessionPhotosRef.current.get(meta.id);
          if (sessionEntry) {
            sessionEntry.record = nextRecord;
            if (newThumbBlob) sessionEntry.thumbnailBlob = newThumbBlob;
          }
          let updated: PhotoRecord = nextRecord;
          try {
            updated = await storageDb.savePhoto(nextRecord);
          } catch (dbErr) {
            // Keep edits intact in memory for this session even if IndexedDB save fails
            sessionPhotosRef.current.set(meta.id, {
              record: nextRecord,
              originalBlob: nextRecord.originalBlob || sessionEntry?.originalBlob || new Blob(),
              thumbnailBlob: newThumbBlob ?? meta.thumbnailBlob ?? null,
            });
            console.warn('Auto-save fell back to session memory:', dbErr);
          }
          if (activePhotoMetaRef.current?.id === updated.id) {
            activePhotoMetaRef.current = updated;
            setActivePhotoMeta(updated);
          }
          if (newThumbBlob) {
            rebuildPhotoThumbUrl(updated.id, newThumbBlob);
          }
          setAllPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          setFilteredPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));

          setAutosaveVisible(true);
          if (autosaveTimerRef.current !== null) {
            window.clearTimeout(autosaveTimerRef.current);
          }
          autosaveTimerRef.current = window.setTimeout(() => {
            setAutosaveVisible(false);
            autosaveTimerRef.current = null;
          }, 1500);

          scheduleCloudSync(3000);
        } catch (err) {
          console.warn('Auto-save skipped:', err);
        }
      });
      autoSaveChainRef.current = task.catch(() => undefined);
    },
    [getEngine, getOffscreenCanvases, rebuildPhotoThumbUrl, scheduleCloudSync]
  );

  const commitHistoryStep = useCallback(
    (explicitLabel?: string, nextStateOverride?: EditState) => {
      const isPresetCommit = isPresetCommitRef.current;
      isPresetCommitRef.current = false;
      const isQuickCommit = isQuickCommitRef.current;
      isQuickCommitRef.current = false;

      const next = cloneEditState(nextStateOverride || editStateRef.current);
      const stack = historyStackRef.current;
      const idx = historyIndexRef.current;
      const currentEntry = idx >= 0 && idx < stack.length ? stack[idx] : null;
      if (currentEntry && areEditStatesEqual(currentEntry.state, next)) {
        return;
      }

      if (!isPresetCommit && (activePresetIdRef.current !== null || presetBaseStateRef.current !== null)) {
        activePresetIdRef.current = null;
        setActivePresetId(null);
        presetAmountRef.current = 100;
        setPresetAmount(100);
        presetBaseStateRef.current = null;
      }

      if (!isQuickCommit && (activeQuickActionIdRef.current !== null || quickBaseStateRef.current !== null)) {
        activeQuickActionIdRef.current = null;
        setActiveQuickActionId(null);
        quickIntensityRef.current = DEFAULT_QUICK_INTENSITY;
        setQuickIntensity(DEFAULT_QUICK_INTENSITY);
        quickBaseStateRef.current = null;
        quickTargetStateRef.current = null;
      }

      const prevState = currentEntry ? currentEntry.state : null;
      const label = explicitLabel || deriveHistoryStepLabel(prevState, next);
      let trimmed = idx >= 0 ? stack.slice(0, idx + 1) : [];
      trimmed.push({
        label,
        timestamp: Date.now(),
        state: next,
      });
      if (trimmed.length > MAX_HISTORY_STEPS) {
        trimmed = trimmed.slice(trimmed.length - MAX_HISTORY_STEPS);
      }
      const nextIdx = trimmed.length - 1;
      historyStackRef.current = trimmed;
      historyIndexRef.current = nextIdx;
      setHistoryStack(trimmed);
      setHistoryIndex(nextIdx);
      autoSaveActivePhoto(next);
    },
    [autoSaveActivePhoto]
  );

  const resetHistoryForLoadedPhoto = useCallback((initialState: EditState) => {
    activePresetIdRef.current = null;
    setActivePresetId(null);
    presetAmountRef.current = 100;
    setPresetAmount(100);
    presetBaseStateRef.current = null;
    activeQuickActionIdRef.current = null;
    setActiveQuickActionId(null);
    quickIntensityRef.current = DEFAULT_QUICK_INTENSITY;
    setQuickIntensity(DEFAULT_QUICK_INTENSITY);
    quickBaseStateRef.current = null;
    quickTargetStateRef.current = null;

    const entry: HistoryEntry = {
      label: doesEditStateHaveEdits(initialState) ? 'Loaded edits' : 'Original',
      timestamp: Date.now(),
      state: cloneEditState(initialState),
    };
    historyStackRef.current = [entry];
    historyIndexRef.current = 0;
    setHistoryStack([entry]);
    setHistoryIndex(0);
  }, []);

  const syncPendingBaselinesFromState = useCallback((state: EditState) => {
    const next = capturePendingToolBaselines(state);
    pendingBaselinesRef.current = next;
    setPendingBaselines(next);
  }, []);

  const applyEditStateFromHistory = useCallback(
    (nextState: EditState) => {
      const cloned = cloneEditState(nextState);
      editStateRef.current = cloned;
      setEditState(cloned);
      syncPendingBaselinesFromState(cloned);
      const maskExists = selectedMaskIdRef.current && cloned.masks.some((m) => m.id === selectedMaskIdRef.current);
      if (!maskExists) {
        const firstMaskId = cloned.masks[0]?.id || null;
        selectedMaskIdRef.current = firstMaskId;
        setSelectedMaskId(firstMaskId);
      }
      if (selectedSpotIndexRef.current >= cloned.spots.length) {
        const nextIdx = cloned.spots.length - 1;
        selectedSpotIndexRef.current = nextIdx;
        setSelectedSpotIndex(nextIdx);
      }
      const textExists =
        selectedTextIdRef.current &&
        cloned.textLayers.some((t) => t.id === selectedTextIdRef.current);
      if (!textExists) {
        const lastTextId = cloned.textLayers[cloned.textLayers.length - 1]?.id || null;
        selectedTextIdRef.current = lastTextId;
        setSelectedTextId(lastTextId);
      }
      schedulePreviewRender(false);
      autoSaveActivePhoto(cloned);
    },
    [autoSaveActivePhoto, schedulePreviewRender, syncPendingBaselinesFromState]
  );

  const handleJumpHistory = useCallback(
    (idx: number) => {
      const stack = historyStackRef.current;
      if (idx < 0 || idx >= stack.length) return;
      activePresetIdRef.current = null;
      setActivePresetId(null);
      presetAmountRef.current = 100;
      setPresetAmount(100);
      presetBaseStateRef.current = null;
      activeQuickActionIdRef.current = null;
      setActiveQuickActionId(null);
      quickIntensityRef.current = DEFAULT_QUICK_INTENSITY;
      setQuickIntensity(DEFAULT_QUICK_INTENSITY);
      quickBaseStateRef.current = null;
      quickTargetStateRef.current = null;
      historyIndexRef.current = idx;
      setHistoryIndex(idx);
      applyEditStateFromHistory(stack[idx].state);
    },
    [applyEditStateFromHistory]
  );

  const handleUndo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    handleJumpHistory(historyIndexRef.current - 1);
  }, [handleJumpHistory]);

  const handleRedo = useCallback(() => {
    if (historyIndexRef.current >= historyStackRef.current.length - 1) return;
    handleJumpHistory(historyIndexRef.current + 1);
  }, [handleJumpHistory]);

  // ---- Pending Tool Session Helpers (Crop, Geometry, Masks, Spots, Text) ----
  const hasPendingForTab = useCallback(
    (tab: EditorTabKey) => hasPendingChangesForTool(tab, pendingBaselines, editState),
    [editState, pendingBaselines]
  );

  const commitPendingToolIfChanged = useCallback(
    (tool: PendingToolKey, opts: { silent?: boolean } = {}) => {
      const st = editStateRef.current;
      const base = pendingBaselinesRef.current;
      const changed = hasPendingChangesForTool(tool, base, st);
      if (changed) {
        syncPendingBaselinesFromState(st);
        commitHistoryStep(PENDING_TOOL_STEP_LABELS[tool], st);
        if (!opts.silent) {
          showToast(PENDING_TOOL_APPLY_TOASTS[tool], 1500);
        }
      }
      return changed;
    },
    [commitHistoryStep, showToast, syncPendingBaselinesFromState]
  );

  const commitAllDirtyPendingTools = useCallback(
    (opts: { silent?: boolean; clearOverlay?: boolean } = {}) => {
      const tools: PendingToolKey[] = [
        'crop',
        'geometry',
        'masks',
        'spot',
        'lensBlur',
        'retouch',
        'text',
      ];
      tools.forEach((t) => {
        commitPendingToolIfChanged(t, { silent: opts.silent });
      });
      if (opts.clearOverlay && activeOverlayToolRef.current !== null) {
        activeOverlayToolRef.current = null;
        setActiveOverlayTool(null);
      }
    },
    [commitPendingToolIfChanged]
  );

  const handleApplyToolSession = useCallback(
    (
      tab: EditorTabKey,
      opts: { silent?: boolean; minimizePhone?: boolean; collapseDesktopSection?: boolean } = {}
    ) => {
      const minimizePhone = opts.minimizePhone !== undefined ? opts.minimizePhone : true;
      const collapseDesktop =
        opts.collapseDesktopSection !== undefined ? opts.collapseDesktopSection : true;

      if (isPendingToolKey(tab)) {
        commitPendingToolIfChanged(tab, { silent: opts.silent });
        if (activeOverlayToolRef.current === tab) {
          activeOverlayToolRef.current = null;
          setActiveOverlayTool(null);
        }
      }

      if (viewportTierRef.current === 'phone') {
        if (minimizePhone) {
          phoneSheetStateRef.current = 'collapsed';
          setPhoneSheetState('collapsed');
        }
      } else if (collapseDesktop && tab !== 'presets' && tab !== 'snapshots' && tab !== 'history') {
        const key = tab as RightToolSectionKey;
        const next = { ...desktopOpenSectionsRef.current, [key]: false };
        desktopOpenSectionsRef.current = next;
        setDesktopOpenSections(next);
      }

      requestAnimationFrame(() => renderPreviewNow(false));
    },
    [commitPendingToolIfChanged, renderPreviewNow]
  );

  const handleCancelPendingToolSession = useCallback(
    (
      tool: PendingToolKey,
      opts: { minimizePhone?: boolean; collapseDesktopSection?: boolean } = {}
    ) => {
      const minimizePhone = opts.minimizePhone !== undefined ? opts.minimizePhone : true;
      const collapseDesktop =
        opts.collapseDesktopSection !== undefined ? opts.collapseDesktopSection : true;
      const baseline = pendingBaselinesRef.current;

      if (baseline && hasPendingChangesForTool(tool, baseline, editStateRef.current)) {
        let restored: EditState = editStateRef.current;
        if (tool === 'crop') {
          restored = { ...editStateRef.current, crop: { ...baseline.crop } };
        } else if (tool === 'geometry') {
          restored = {
            ...editStateRef.current,
            rotation: baseline.geometry.rotation,
            straighten: baseline.geometry.straighten,
            perspective: clonePerspectiveState(baseline.geometry.perspective),
          };
          guidedUprightActiveRef.current = false;
          setGuidedUprightActive(false);
          guidedActiveLineIndexRef.current = -1;
          setGuidedActiveLineIndex(-1);
        } else if (tool === 'masks') {
          const restoredMasks = cloneMasksList(baseline.masks);
          restored = { ...editStateRef.current, masks: restoredMasks };
          if (!restoredMasks.some((m) => m.id === selectedMaskIdRef.current)) {
            const nextId = restoredMasks[0]?.id || null;
            selectedMaskIdRef.current = nextId;
            setSelectedMaskId(nextId);
          }
        } else if (tool === 'spot') {
          const restoredSpots = cloneSpotsList(baseline.spot);
          restored = { ...editStateRef.current, spots: restoredSpots };
          if (selectedSpotIndexRef.current >= restoredSpots.length) {
            const nextIdx = restoredSpots.length - 1;
            selectedSpotIndexRef.current = nextIdx;
            setSelectedSpotIndex(nextIdx);
          }
        } else if (tool === 'lensBlur') {
          restored = {
            ...editStateRef.current,
            lensBlur: cloneLensBlurState(baseline.lensBlur),
          };
          lensBlurDragRef.current = null;
          lensBlurPointersRef.current.clear();
          lensBlurBrushCursorRef.current = null;
        } else if (tool === 'retouch') {
          const restoredSpots = cloneSpotsList(baseline.spot);
          restored = {
            ...editStateRef.current,
            retouch: cloneRetouchState(baseline.retouch),
            spots: restoredSpots,
          };
          if (selectedSpotIndexRef.current >= restoredSpots.length) {
            const nextIdx = restoredSpots.length - 1;
            selectedSpotIndexRef.current = nextIdx;
            setSelectedSpotIndex(nextIdx);
          }
          retouchBrushDragRef.current = null;
          retouchBrushCursorRef.current = null;
          retouchTapBlemishModeRef.current = false;
          setRetouchTapBlemishMode(false);
          retouchHoldingBeforeRef.current = false;
          setRetouchHoldingBefore(false);
        } else if (tool === 'text') {
          const restoredText = cloneTextLayers(baseline.text);
          restored = { ...editStateRef.current, textLayers: restoredText };
          if (!restoredText.some((t) => t.id === selectedTextIdRef.current)) {
            const nextTextId = restoredText[restoredText.length - 1]?.id || null;
            selectedTextIdRef.current = nextTextId;
            setSelectedTextId(nextTextId);
          }
        }
        editStateRef.current = restored;
        setEditState(restored);
        syncPendingBaselinesFromState(restored);
      }

      if (tool === 'lensBlur') {
        lensBlurDragRef.current = null;
        lensBlurPointersRef.current.clear();
        lensBlurBrushCursorRef.current = null;
      }

      if (tool === 'retouch') {
        retouchBrushDragRef.current = null;
        retouchBrushCursorRef.current = null;
        retouchTapBlemishModeRef.current = false;
        setRetouchTapBlemishMode(false);
        retouchHoldingBeforeRef.current = false;
        setRetouchHoldingBefore(false);
      }

      if (tool === 'geometry') {
        guidedUprightActiveRef.current = false;
        setGuidedUprightActive(false);
        guidedActiveLineIndexRef.current = -1;
        setGuidedActiveLineIndex(-1);
      }

      if (tool === 'masks') {
        aiTapModeActiveRef.current = false;
        setAiTapModeActive(false);
        aiTapTargetMaskIdRef.current = null;
        setAiMaskError(null);
        setAiMaskWarning(null);
      }

      if (activeOverlayToolRef.current === tool) {
        activeOverlayToolRef.current = null;
        setActiveOverlayTool(null);
      }

      if (viewportTierRef.current === 'phone') {
        if (minimizePhone) {
          phoneSheetStateRef.current = 'collapsed';
          setPhoneSheetState('collapsed');
        }
      } else if (collapseDesktop) {
        const key = tool as RightToolSectionKey;
        const next = { ...desktopOpenSectionsRef.current, [key]: false };
        desktopOpenSectionsRef.current = next;
        setDesktopOpenSections(next);
      }

      requestAnimationFrame(() => renderPreviewNow(false));
    },
    [renderPreviewNow, syncPendingBaselinesFromState]
  );

  // ---- Interactive Tutorial Lifecycle & Auto-Navigation (lazy-loaded) ----
  const syncUiForTutorialStep = useCallback(
    async (index: number) => {
      const steps = tutorialStepsRef.current || (await loadTutorialSteps());
      tutorialStepsRef.current = steps;
      const step = steps[index];
      if (!step) return;

      const openEditorTool = (key: RightToolSectionKey, extraDesktopKeys: RightToolSectionKey[] = []) => {
        setSettingsOpen(false);
        setActiveView('editor');
        setIsMaximized(false);
        isMaximizedRef.current = false;
        setPhonePanelHidden(false);
        phonePanelHiddenRef.current = false;

        if (viewportTierRef.current === 'phone') {
          activeTabRef.current = key;
          setActiveTab(key);
          phoneSheetStateRef.current = 'half';
          setPhoneSheetState('half');
        } else {
          setRightPanelOpen(true);
          const nextMap = { ...desktopOpenSectionsRef.current, [key]: true };
          extraDesktopKeys.forEach((k) => {
            nextMap[k] = true;
          });
          desktopOpenSectionsRef.current = nextMap;
          setDesktopOpenSections(nextMap);
          focusedDesktopToolRef.current = key;
          setFocusedDesktopTool(key);
          setTutorialRightSection(key);
        }
      };

      switch (step.id) {
        case 'welcome':
          setSettingsOpen(false);
          setTutorialRightSection(null);
          setTutorialLeftSection(null);
          break;
        case 'import':
        case 'library':
        case 'search-by-content':
          setSettingsOpen(false);
          setActiveView('library');
          break;
        case 'preview':
          setSettingsOpen(false);
          setActiveView('editor');
          setIsMaximized(false);
          isMaximizedRef.current = false;
          setPhonePanelHidden(false);
          phonePanelHiddenRef.current = false;
          if (viewportTierRef.current === 'phone') {
            phoneSheetStateRef.current = 'collapsed';
            setPhoneSheetState('collapsed');
          }
          break;
        case 'light':
          openEditorTool('light');
          break;
        case 'color':
          openEditorTool('color');
          break;
        case 'crop-geometry':
          openEditorTool('crop');
          break;
        case 'perspective-fix':
          openEditorTool('geometry');
          break;
        case 'presets':
        case 'suggested-presets':
          setSettingsOpen(false);
          setActiveView('editor');
          setIsMaximized(false);
          isMaximizedRef.current = false;
          setPhonePanelHidden(false);
          phonePanelHiddenRef.current = false;
          if (viewportTierRef.current === 'phone') {
            activeTabRef.current = 'presets';
            setActiveTab('presets');
            phoneSheetStateRef.current = 'half';
            setPhoneSheetState('half');
          } else {
            setLeftPanelOpen(true);
            setTutorialLeftSection('presets');
          }
          break;
        case 'hsl-curve':
          openEditorTool('hsl', ['curve']);
          break;
        case 'masks-spots':
          openEditorTool('masks');
          break;
        case 'ai-masking':
          openEditorTool('masks');
          window.setTimeout(() => {
            document.getElementById('ai-masking-section')?.scrollIntoView({
              behavior: 'auto',
              block: 'nearest',
            });
          }, 60);
          break;
        case 'lens-blur':
          openEditorTool('lensBlur');
          break;
        case 'retouch':
          openEditorTool('retouch');
          break;
        case 'detail-effects-grading':
          openEditorTool('detail');
          break;
        case 'undo-history-apply':
          setSettingsOpen(false);
          setActiveView('editor');
          setIsMaximized(false);
          isMaximizedRef.current = false;
          setPhonePanelHidden(false);
          phonePanelHiddenRef.current = false;
          break;
        case 'text':
          openEditorTool('text');
          break;
        case 'export':
          setSettingsOpen(false);
          setActiveView('editor');
          setIsMaximized(false);
          isMaximizedRef.current = false;
          break;
        case 'quick-actions':
          openEditorTool('quick');
          break;
        case 'backup-finish':
          setSettingsOpen(true);
          window.setTimeout(() => {
            document.getElementById('settings-account-section')?.scrollIntoView({
              behavior: 'auto',
              block: 'center',
            });
          }, 50);
          window.setTimeout(() => {
            document.getElementById('settings-account-section')?.scrollIntoView({
              behavior: 'auto',
              block: 'center',
            });
          }, 160);
          break;
        default:
          break;
      }

      requestAnimationFrame(() => renderPreviewNow(false));
    },
    [renderPreviewNow]
  );

  const startInteractiveTutorial = useCallback(() => {
    setEditorMenuOpen(false);
    setZoomPopoverOpen(false);
    setSettingsOpen(false);

    tutorialSnapshotRef.current = {
      activeView,
      activeTab: activeTabRef.current,
      phoneSheetState: phoneSheetStateRef.current,
      phonePanelHidden: phonePanelHiddenRef.current,
      isMaximized: isMaximizedRef.current,
      leftPanelOpen,
      rightPanelOpen,
      desktopOpenSections: { ...desktopOpenSectionsRef.current },
      focusedDesktopTool: focusedDesktopToolRef.current,
    };

    setTutorialLeftSection(null);
    setTutorialRightSection(null);
    setTutorialStepIndex(0);
    setTutorialOpen(true);
    void loadTutorialSteps()
      .then((steps) => {
        tutorialStepsRef.current = steps;
      })
      .catch(() => undefined);
  }, [activeView, leftPanelOpen, rightPanelOpen]);
  startInteractiveTutorialRef.current = startInteractiveTutorial;

  const closeInteractiveTutorial = useCallback(() => {
    try {
      localStorage.setItem(TUTORIAL_DONE_STORAGE_KEY, '1');
    } catch {
      // ignore
    }

    setTutorialOpen(false);
    setSettingsOpen(false);
    setTutorialLeftSection(null);
    setTutorialRightSection(null);

    const snap = tutorialSnapshotRef.current;
    tutorialSnapshotRef.current = null;
    if (snap) {
      setActiveView(snap.activeView);
      activeTabRef.current = snap.activeTab;
      setActiveTab(snap.activeTab);
      phoneSheetStateRef.current = snap.phoneSheetState;
      setPhoneSheetState(snap.phoneSheetState);
      phonePanelHiddenRef.current = snap.phonePanelHidden;
      setPhonePanelHidden(snap.phonePanelHidden);
      isMaximizedRef.current = snap.isMaximized;
      setIsMaximized(snap.isMaximized);
      setLeftPanelOpen(snap.leftPanelOpen);
      setRightPanelOpen(snap.rightPanelOpen);
      desktopOpenSectionsRef.current = snap.desktopOpenSections;
      setDesktopOpenSections(snap.desktopOpenSections);
      focusedDesktopToolRef.current = snap.focusedDesktopTool;
      setFocusedDesktopTool(snap.focusedDesktopTool);
    }

    requestAnimationFrame(() => renderPreviewNow(false));
  }, [renderPreviewNow]);

  const goToTutorialStep = useCallback(
    (nextIdx: number) => {
      void loadTutorialSteps()
        .then((steps) => {
          tutorialStepsRef.current = steps;
          const clamped = Math.max(0, Math.min(steps.length - 1, nextIdx));
          setTutorialStepIndex(clamped);
          void syncUiForTutorialStep(clamped);
        })
        .catch(() => undefined);
    },
    [syncUiForTutorialStep]
  );

  // ---- Load Photo into Editor ----
  const openRawWarningDialog = useCallback((message: string) => {
    return new Promise<'preview' | 'full' | 'cancel'>((resolve) => {
      setRawWarning({ open: true, message, resolve });
    });
  }, []);

  const openPsdWarningDialog = useCallback((message: string) => {
    return new Promise<'smaller' | 'jpeg' | 'full' | 'cancel'>((resolve) => {
      setPsdWarning({ open: true, message, resolve });
    });
  }, []);

  // ---- Portrait Retouch on-device face detection ----
  const triggerRetouchFaceDetect = useCallback(
    async (forceRedetect = false) => {
      const meta = activePhotoMetaRef.current;
      const { previewSourceCanvas } = getOffscreenCanvases();
      if (!meta || !previewSourceCanvas.width || !previewSourceCanvas.height) return;

      if (!forceRedetect) {
        const cached = getEphemeralFacesForKey(meta.id);
        if (cached) {
          retouchFacesRef.current = cached;
          setRetouchFaces(cached);
          setRetouchHasAttemptedDetect(true);
          updateRetouchOverlayLayout();
          return;
        }
      }

      const gen = ++retouchDetectGenRef.current;
      setRetouchDetecting(true);
      setRetouchModelError(null);
      setRetouchProgress({
        phase: 'checking',
        label: 'Checking Face Retouch model…',
        pct: 10,
        firstTimeDownload: false,
      });

      const res = await detectFacesOnSource({
        source: previewSourceCanvas,
        width: previewSourceCanvas.width,
        height: previewSourceCanvas.height,
        cacheKey: meta.id,
        forceRedetect,
        onProgress: (p) => {
          if (retouchDetectGenRef.current === gen) {
            setRetouchProgress(p);
          }
        },
      });

      if (retouchDetectGenRef.current !== gen || activePhotoMetaRef.current?.id !== meta.id) {
        return;
      }

      setRetouchDetecting(false);
      setRetouchProgress(null);
      setRetouchHasAttemptedDetect(true);

      if (res.modelFailed) {
        setRetouchModelError(res.modelFailed);
        retouchFacesRef.current = [];
        setRetouchFaces([]);
      } else {
        setRetouchModelError(null);
        retouchFacesRef.current = res.faces;
        setRetouchFaces(res.faces);
        if (
          editStateRef.current.retouch.selectedFaceIndex >= 0 &&
          editStateRef.current.retouch.selectedFaceIndex >= res.faces.length
        ) {
          const nextRt: RetouchState = {
            ...editStateRef.current.retouch,
            selectedFaceIndex: -1,
          };
          const nextEdit = { ...editStateRef.current, retouch: nextRt };
          editStateRef.current = nextEdit;
          setEditState(nextEdit);
        }
      }

      renderPreviewNow(false);
      updateRetouchOverlayLayout();
    },
    [getOffscreenCanvases, renderPreviewNow, updateRetouchOverlayLayout]
  );

  const openPhotoInEditor = useCallback(
    async (summaryOrRecord: PhotoRecord) => {
      if (rawUpgradeAbortRef.current) {
        rawUpgradeAbortRef.current.abort();
        rawUpgradeAbortRef.current = null;
      }
      setRawProgress({ visible: false, text: '', pct: 0 });
      setEditorMenuOpen(false);
      setZoomPopoverOpen(false);
      setIsComparingOriginal(false);
      isComparingOriginalRef.current = false;
      setIsShowingOriginalImg(false);
      isShowingOriginalImgRef.current = false;
      setIsWbEyedropperActive(false);
      isWbEyedropperActiveRef.current = false;

      let record = summaryOrRecord;
      if (!record.originalBlob) {
        const sessionFallback = sessionPhotosRef.current.get(record.id)?.record;
        if (sessionFallback?.originalBlob) {
          record = sessionFallback;
        } else {
          const fetched = await storageDb.getPhoto(record.id).catch(() => null);
          if (!fetched) {
            showErrorToast('Could not open photo from device storage');
            return;
          }
          record = fetched;
        }
      }

      // On-demand single-photo download when restored metadata is marked "In cloud"
      if (!record.originalBlob && record.cloudOnly) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          showErrorToast('You are offline — connect to download this photo from Google Drive.');
          return;
        }
        if (!cloudConnectedRef.current) {
          showErrorToast('Sign in with Google to download this photo from Drive.');
          return;
        }
        const token = await ensureValidCloudToken();
        if (!token) {
          showErrorToast('Session expired — tap Reconnect in Library or Settings to download this photo.');
          return;
        }
        let driveMod: DriveSyncModule | null = null;
        try {
          driveMod = await loadDriveSyncModule();
          showToast(`Downloading "${record.name}" from Google Drive…`, 4000);
          const driveFiles = await driveMod.listAppDataFiles(token);
          cloudDriveFilesRef.current = driveFiles;
          record = await driveMod.downloadCloudOriginalToLocal({
            accessToken: token,
            photo: record,
            driveFiles,
            adjustmentEngine: getEngine(),
            libraryThumbSize: LIBRARY_THUMB_SIZE,
            fallbackPreviewDim: previewRefEdge,
          });
          await refreshLibrary();
        } catch (err) {
          const msg =
            driveMod && err instanceof driveMod.DriveApiError
              ? err.message
              : `Could not download "${record.name}" from Google Drive.`;
          if (
            driveMod &&
            err instanceof driveMod.DriveApiError &&
            (err.code === 'token_expired' || err.code === 'permission_denied')
          ) {
            setCloudAuthStatus('needs_reconnect');
          }
          setCloudError(msg);
          showErrorToast(msg);
          return;
        }
      }

      const blob = record.originalBlob;
      if (!blob) {
        showErrorToast('Original photo bytes missing');
        return;
      }

      const isRaw = Boolean(imageFormats && imageFormats.isRawFormat(record.originalFormat));
      let rawChoice: 'preview' | 'full' = 'full';
      if (isRaw && imageFormats) {
        const warn = imageFormats.shouldWarnBeforeRawDecode(blob);
        if (warn.shouldWarn) {
          const choice = await openRawWarningDialog(
            `This ${record.originalFormat.toUpperCase()} file is ${warn.fileSizeMb.toFixed(
              1
            )} MB. Decoding full RAW sensor data takes extra memory and a few seconds.`
          );
          if (choice === 'cancel') return;
          rawChoice = choice;
        }
      }

      // Hold previous resource handles so they are released AFTER the new photo paints cleanly
      const prevFileUrl = originalFileUrlRef.current;
      const prevObjUrl = originalObjectUrlRef.current;
      const prevDecodedImg = originalImageRef.current;
      originalFileUrlRef.current = null;
      originalObjectUrlRef.current = null;
      originalImageRef.current = null;
      setOriginalFileUrl(null);
      clearZoomDetailTile();

      let img: DecodedImageSource | null = null;
      let objectUrl: string | null = null;
      let camWb = record.cameraWhiteBalance || null;
      let rawFullWidth = record.rawFullWidth || 0;
      let rawFullHeight = record.rawFullHeight || 0;
      let rawPreviewOnly = Boolean(record.rawPreviewOnly);

      try {
        if (isRaw && imageFormats) {
          let embedded = null;
          try {
            embedded = await imageFormats.extractEmbeddedRawPreview(blob, {
              format: record.originalFormat,
              fileName: record.name,
            });
          } catch {
            embedded = null;
          }
          if (embedded && embedded.img) {
            img = embedded.img;
            objectUrl = embedded.objectUrl;
          }
          if (rawChoice === 'preview') {
            if (!img) {
              const fb = await imageFormats.extractLibRawThumbnailFallback(blob, {
                format: record.originalFormat,
                fileName: record.name,
              });
              img = fb.img;
              objectUrl = fb.objectUrl;
            }
            rawPreviewOnly = true;
          } else if (!img) {
            setRawProgress({ visible: true, text: 'Decoding RAW...', pct: 25 });
            const half = await imageFormats.decodeRawHalfResolution(blob, {
              format: record.originalFormat,
              fileName: record.name,
              onProgress: (pct, text) => setRawProgress({ visible: true, text, pct }),
            });
            img = half.img;
            objectUrl = half.objectUrl;
            camWb = half.cameraWhiteBalance || camWb;
            rawFullWidth = half.fullWidth || rawFullWidth;
            rawFullHeight = half.fullHeight || rawFullHeight;
            rawPreviewOnly = false;
            setRawProgress({ visible: false, text: '', pct: 0 });
          }
        } else {
          const decoded = await decodeForImport(blob, {
            format: record.originalFormat,
            mimeType: record.mimeType,
            fileName: record.name,
          });
          img = decoded.img;
          objectUrl = decoded.objectUrl;
        }
      } catch (err) {
        setRawProgress({ visible: false, text: '', pct: 0 });
        if (prevDecodedImg) disposeDecodedSource(prevDecodedImg);
        revokeObjectUrlDeferred(prevFileUrl);
        revokeObjectUrlDeferred(prevObjUrl);
        showErrorToast('Could not decode photo', err);
        return;
      }

      if (!img) {
        if (prevDecodedImg) disposeDecodedSource(prevDecodedImg);
        revokeObjectUrlDeferred(prevFileUrl);
        revokeObjectUrlDeferred(prevObjUrl);
        return;
      }
      originalImageRef.current = img;
      originalObjectUrlRef.current = objectUrl;

      // URL for Show Original <img>
      if (isRaw && objectUrl) {
        // Browsers cannot display RAW files natively in <img>, so reuse decoded preview url if available
        const copyUrl = URL.createObjectURL(blob);
        originalFileUrlRef.current = copyUrl;
        setOriginalFileUrl(copyUrl);
      } else {
        const fileUrl = URL.createObjectURL(blob);
        originalFileUrlRef.current = fileUrl;
        setOriginalFileUrl(fileUrl);
      }

      const updatedMeta: PhotoRecord = {
        ...record,
        cameraWhiteBalance: camWb,
        rawFullWidth,
        rawFullHeight,
        rawPreviewOnly,
      };
      activePhotoMetaRef.current = updatedMeta;
      setActivePhotoMeta(updatedMeta);

      const loadedState = mergeWithDefaultEditState(record.editState);
      if (!loadedState.grainSeed) loadedState.grainSeed = generatePhotoGrainSeed();
      editStateRef.current = loadedState;
      setEditState(loadedState);
      syncPendingBaselinesFromState(loadedState);
      activeOverlayToolRef.current = null;
      setActiveOverlayTool(null);
      guidedUprightActiveRef.current = false;
      setGuidedUprightActive(false);
      guidedActiveLineIndexRef.current = -1;
      setGuidedActiveLineIndex(-1);
      const firstMask = loadedState.masks[0]?.id || null;
      selectedMaskIdRef.current = firstMask;
      setSelectedMaskId(firstMask);
      aiTapModeActiveRef.current = false;
      setAiTapModeActive(false);
      aiTapTargetMaskIdRef.current = null;
      setAiMaskError(null);
      setAiMaskWarning(null);
      const lastSpotIdx = loadedState.spots.length - 1;
      selectedSpotIndexRef.current = lastSpotIdx;
      setSelectedSpotIndex(lastSpotIdx);
      const lastTextId = loadedState.textLayers[loadedState.textLayers.length - 1]?.id || null;
      selectedTextIdRef.current = lastTextId;
      setSelectedTextId(lastTextId);
      showTextRef.current = true;
      setShowText(true);
      lensBlurDragRef.current = null;
      lensBlurPointersRef.current.clear();
      lensBlurBrushCursorRef.current = null;
      retouchDetectGenRef.current += 1;
      retouchBrushDragRef.current = null;
      retouchBrushCursorRef.current = null;
      retouchTapBlemishModeRef.current = false;
      setRetouchTapBlemishMode(false);
      retouchHoldingBeforeRef.current = false;
      setRetouchHoldingBefore(false);
      setRetouchModelError(null);
      setRetouchProgress(null);
      setRetouchDetecting(false);
      const cachedFaces = getEphemeralFacesForKey(updatedMeta.id) || [];
      retouchFacesRef.current = cachedFaces;
      setRetouchFaces(cachedFaces);
      setRetouchHasAttemptedDetect(Boolean(getEphemeralFacesForKey(updatedMeta.id)));
      setAdaptiveRefreshTick(0);
      resetHistoryForLoadedPhoto(loadedState);

      zoomModeRef.current = 'fit';
      zoomPanRef.current = { x: 0, y: 0 };
      setZoomMode('fit');
      setZoomIndicatorLabel('Fit');
      // Restore remembered last-used tool, starting minimized on phones so the photo stays large
      const remembered = readStoredLastUsedTool();
      activeTabRef.current = remembered;
      setActiveTab(remembered);
      lastUsedToolRef.current = remembered;
      setLastUsedTool(remembered);
      phoneSheetStateRef.current = 'collapsed';
      setPhoneSheetState('collapsed');
      setPhonePanelHidden(false);

      setActiveView('editor');

      // Wait a frame for EditorView to become visible & measure stage width accurately
      requestAnimationFrame(() => {
        preparePreviewFromOriginal(img!);
        renderPreviewNow(false);
        syncZoomIndicatorState();
        // Release previous image handles only after the replacement frame has rendered
        if (prevDecodedImg) disposeDecodedSource(prevDecodedImg);
        revokeObjectUrlDeferred(prevFileUrl);
        revokeObjectUrlDeferred(prevObjUrl);
        if (loadedState.textLayers.length > 0) {
          void loadTextModules()
            .then(async (mods) => {
              textModsRef.current = mods;
              await mods.fonts.ensureBundledFontsLoaded(loadedState.textLayers);
              updateTextOverlayLayout();
            })
            .catch(() => undefined);
        }
        if (isRetouchActive(loadedState.retouch) && !loadedState.retouch.manualMode) {
          void triggerRetouchFaceDetect(false);
        }
      });

      // Step 2: Background RAW upgrade from embedded JPEG to LibRaw half-resolution linear decode
      if (isRaw && rawChoice === 'full' && imageFormats) {
        const controller = new AbortController();
        rawUpgradeAbortRef.current = controller;
        setRawProgress({ visible: true, text: 'Developing RAW...', pct: 12 });
        try {
          const half = await imageFormats.decodeRawHalfResolution(blob, {
            format: record.originalFormat,
            fileName: record.name,
            signal: controller.signal,
            onProgress: (pct, text) => {
              if (!controller.signal.aborted) {
                setRawProgress({ visible: true, text, pct });
              }
            },
          });
          if (!controller.signal.aborted && activePhotoMetaRef.current?.id === updatedMeta.id) {
            const oldImg = originalImageRef.current;
            const oldUrl = originalObjectUrlRef.current;
            originalImageRef.current = half.img;
            originalObjectUrlRef.current = half.objectUrl;
            if (oldImg) disposeDecodedSource(oldImg);

            const upgradedMeta: PhotoRecord = {
              ...updatedMeta,
              cameraWhiteBalance: half.cameraWhiteBalance || updatedMeta.cameraWhiteBalance,
              rawFullWidth: half.fullWidth || updatedMeta.rawFullWidth,
              rawFullHeight: half.fullHeight || updatedMeta.rawFullHeight,
              rawPreviewOnly: false,
            };
            activePhotoMetaRef.current = upgradedMeta;
            setActivePhotoMeta(upgradedMeta);
            preparePreviewFromOriginal(half.img);
            renderPreviewNow(false);
            syncZoomIndicatorState();
            revokeObjectUrlDeferred(oldUrl);
            void storageDb.savePhoto({
              ...upgradedMeta,
              editState: editStateRef.current,
              hasEdits: doesEditStateHaveEdits(editStateRef.current),
            });
          } else {
            disposeDecodedSource(half.img);
            revokeObjectUrlDeferred(half.objectUrl);
          }
        } catch {
          // Aborted or failed gracefully; keep embedded preview
        } finally {
          if (rawUpgradeAbortRef.current === controller) {
            rawUpgradeAbortRef.current = null;
            setRawProgress({ visible: false, text: '', pct: 0 });
          }
        }
      }
    },
    [
      clearZoomDetailTile,
      ensureValidCloudToken,
      getEngine,
      openRawWarningDialog,
      preparePreviewFromOriginal,
      previewRefEdge,
      refreshLibrary,
      renderPreviewNow,
      resetHistoryForLoadedPhoto,
      showErrorToast,
      showToast,
      syncPendingBaselinesFromState,
      syncZoomIndicatorState,
      triggerRetouchFaceDetect,
      updateTextOverlayLayout,
    ]
  );

  // ---- Browser Multi-File Import ----
  // Snapshot files eagerly, copy bytes into fresh memory Blobs, detect format via magic bytes,
  // isolate each file inside try/catch, and keep opened photos in session memory if IndexedDB fails.
  const handleFilesSelected = useCallback(
    async (fileInput: File[] | FileList | null) => {
      const files = Array.isArray(fileInput) ? fileInput : fileInput ? Array.from(fileInput) : [];
      if (files.length === 0) return;

      // Clear previous import alert items when starting a new selection
      setImportNotices([]);
      showToast(
        files.length === 1 ? `Importing ${files[0].name}...` : `Importing ${files.length} photos...`,
        3000
      );

      let firstImported: PhotoRecord | null = null;
      let importedCount = 0;
      const newNotices: ImportNoticeItem[] = [];
      const bgAutoTagQueue: Array<{ id: string; blob: Blob }> = [];

      for (const file of files) {
        const sizeLabel = formatBytesLabel(file.size);
        try {
          // 1. Copy the picked File into an owned ArrayBuffer + fresh Blob so temporary Android/iOS
          //    picker permissions or invalid File references never trigger InvalidBlob in IndexedDB.
          const copied = await copyPhotoSourceToMemory(file, {
            mimeType: file.type,
            fileName: file.name,
          });

          // 2. Detect the real container format from magic bytes rather than trusting extension/MIME.
          const detectedFmt = imageFormats
            ? await imageFormats.detectFormatFromBlob(copied.blob, file.name)
            : '';
          const isRaw = Boolean(imageFormats && imageFormats.isRawFormat(detectedFmt));
          const resolvedMime = resolvePhotoMimeType(
            copied.mimeType,
            detectedFmt,
            file.name,
            copied.buffer
          );
          const finalBlob = new Blob([copied.buffer], {
            type: resolvedMime || 'image/jpeg',
          });

          let decodedImg: DecodedImageSource | null = null;
          let tempUrl: string | null = null;
          let camWb: PhotoRecord['cameraWhiteBalance'] = null;
          let rawW = 0;
          let rawH = 0;
          let rawPreviewOnly = false;

          try {
            // 3. Decode pixels (RAW / optional codecs / standard JPEG, PNG, WebP, GIF, BMP, AVIF)
            if (isRaw && imageFormats) {
              let embedded = null;
              try {
                embedded = await imageFormats.extractEmbeddedRawPreview(finalBlob, {
                  format: detectedFmt,
                  fileName: file.name,
                });
              } catch {
                embedded = null;
              }
              if (embedded && embedded.img) {
                decodedImg = embedded.img;
                tempUrl = embedded.objectUrl;
              } else {
                try {
                  const half = await imageFormats.decodeRawHalfResolution(finalBlob, {
                    format: detectedFmt,
                    fileName: file.name,
                  });
                  decodedImg = half.img;
                  tempUrl = half.objectUrl;
                  camWb = half.cameraWhiteBalance || null;
                  rawW = half.fullWidth || 0;
                  rawH = half.fullHeight || 0;
                } catch {
                  const fb = await imageFormats.extractLibRawThumbnailFallback(finalBlob, {
                    format: detectedFmt,
                    fileName: file.name,
                  });
                  decodedImg = fb.img;
                  tempUrl = fb.objectUrl;
                  rawPreviewOnly = true;
                }
              }
            } else {
              const dec = await decodeForImport(finalBlob, {
                format: detectedFmt,
                mimeType: resolvedMime,
                fileName: file.name,
              });
              decodedImg = dec.img;
              tempUrl = dec.objectUrl;
            }

            const w = getSourceWidth(decodedImg);
            const h = getSourceHeight(decodedImg);
            if (!w || !h) {
              throw new Error('Decoded image has invalid dimensions (0×0).');
            }

            // 4. Generate library thumbnail as a fresh Blob (failure should not abort import)
            const scale = Math.min(1, LIBRARY_THUMB_SIZE / Math.max(1, w, h));
            const tw = Math.max(1, Math.round(w * scale));
            const th = Math.max(1, Math.round(h * scale));
            const tCanvas = document.createElement('canvas');
            const tCtx = tCanvas.getContext('2d');
            let thumbBlob: Blob | null = null;
            if (tCtx) {
              try {
                drawResampledStepwise(decodedImg, 0, 0, w, h, tw, th, tCanvas, tCtx);
                thumbBlob = await createThumbnailBlob(tCanvas, LIBRARY_THUMB_SIZE);
              } catch (thumbErr) {
                console.warn('Thumbnail creation skipped for', file.name, thumbErr);
              }
            }
            tCanvas.width = 0;
            tCanvas.height = 0;

            let dateTaken = file.lastModified || Date.now();
            if (imageFormats && typeof imageFormats.extractExifDateTaken === 'function') {
              try {
                const exifDate = await imageFormats.extractExifDateTaken(finalBlob);
                if (exifDate > 0) dateTaken = exifDate;
              } catch {
                // fallback to lastModified
              }
            }

            const initialEdit = createDefaultEditState();
            const record: PhotoRecord = {
              id: generateId('photo'),
              name: file.name || 'Imported Photo',
              originalFormat: detectedFmt || 'jpeg',
              mimeType: resolvedMime || 'image/jpeg',
              originalSize: copied.size,
              originalBlob: finalBlob,
              originalBuffer: copied.buffer,
              thumbnailBlob: thumbBlob || finalBlob,
              width: w,
              height: h,
              cameraWhiteBalance: camWb,
              rawFullWidth: rawW,
              rawFullHeight: rawH,
              rawPreviewOnly,
              rating: 0,
              flag: 'none',
              albumIds: activeAlbumId ? [activeAlbumId] : [],
              snapshots: [],
              tags: [],
              tagsScannedAt: 0,
              dateTaken,
              editState: initialEdit,
              hasEdits: false,
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };

            // 5. Persist to IndexedDB, falling back cleanly to in-memory session storage on DB error
            let persistedToDb = false;
            try {
              const saved = await storageDb.savePhoto(record);
              persistedToDb = true;
              if (!firstImported) firstImported = saved;
            } catch (dbErr) {
              const dbReason = formatDetailedError(dbErr, 'IndexedDB save failed.');
              console.error('IndexedDB save failed during import for', file.name, dbErr);
              sessionPhotosRef.current.set(record.id, {
                record,
                originalBlob: finalBlob,
                thumbnailBlob: thumbBlob || finalBlob,
              });
              if (!firstImported) firstImported = record;
              const noticeMsg = `${dbReason} Photo is open in memory for this session (not saved permanently).`;
              newNotices.push({
                id: `${record.id}_db`,
                fileName: file.name || 'Imported Photo',
                fileSizeLabel: sizeLabel,
                reason: noticeMsg,
                variant: 'warning',
              });
              showErrorToast(`Storage warning for "${file.name}" (${sizeLabel})`, dbReason);
            }

            importedCount += 1;
            if (persistedToDb && settingsRef.current.autoTagPhotos) {
              bgAutoTagQueue.push({
                id: record.id,
                blob: thumbBlob || finalBlob,
              });
            }
          } finally {
            if (decodedImg) disposeDecodedSource(decodedImg);
            if (tempUrl) revokeObjectUrlDeferred(tempUrl);
          }
        } catch (err) {
          const reason = formatDetailedError(err, 'Could not read or decode photo file.');
          console.error('Import failed for', file.name, err);
          newNotices.push({
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            fileName: file.name || 'Unnamed file',
            fileSizeLabel: sizeLabel,
            reason,
            variant: 'error',
          });
          showErrorToast(`Could not import "${file.name}" (${sizeLabel})`, reason);
        }
      }

      if (newNotices.length > 0) {
        setImportNotices(newNotices);
      }

      if (importedCount > 0) {
        await refreshLibrary();
        scheduleCloudSync(3000);
        if (files.length === 1 && firstImported) {
          await openPhotoInEditor(firstImported);
        } else {
          showToast(`Imported ${importedCount} photo${importedCount === 1 ? '' : 's'}`);
        }
        // Run optional on-device content tagging strictly in the background after import finishes
        if (bgAutoTagQueue.length > 0) {
          window.setTimeout(() => {
            bgAutoTagQueue.forEach((item) => {
              void runBackgroundAutoTagForPhoto(item.id, item.blob);
            });
          }, 150);
        }
      }
    },
    [
      activeAlbumId,
      openPhotoInEditor,
      refreshLibrary,
      runBackgroundAutoTagForPhoto,
      scheduleCloudSync,
      showErrorToast,
      showToast,
    ]
  );

  // Trigger native file picker synchronously inside user tap/click handler (no await before .click())
  const triggerImportPicker = useCallback(() => {
    const input = fileInputRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  }, []);

  // ---- Navigation between Library & Editor ----
  const handleBackToLibrary = useCallback(async () => {
    commitAllDirtyPendingTools({ silent: true, clearOverlay: true });
    if (isWbEyedropperActiveRef.current) {
      setIsWbEyedropperActive(false);
    }
    setEditorMenuOpen(false);
    setZoomPopoverOpen(false);
    try {
      await autoSaveChainRef.current;
    } catch {
      // ignore
    }
    setActiveView('library');
    void refreshLibrary();
  }, [commitAllDirtyPendingTools, refreshLibrary]);

  const handleOpenEditor = useCallback(() => {
    if (!originalImageRef.current && !activePhotoMetaRef.current) return;
    setActiveView('editor');
    requestAnimationFrame(() => {
      renderPreviewNow(false);
      syncZoomIndicatorState();
    });
  }, [renderPreviewNow, syncZoomIndicatorState]);

  const handleSelectTab = useCallback(
    (tab: EditorTabKey) => {
      const prevOverlay = activeOverlayToolRef.current;
      if (prevOverlay && prevOverlay !== tab) {
        commitPendingToolIfChanged(prevOverlay, { silent: true });
      }
      if (isWbEyedropperActiveRef.current && tab !== 'color') {
        setIsWbEyedropperActive(false);
      }

      activeTabRef.current = tab;
      setActiveTab(tab);
      lastUsedToolRef.current = tab;
      setLastUsedTool(tab);
      writeStoredLastUsedTool(tab);

      if (isPendingToolKey(tab)) {
        if (prevOverlay !== tab) {
          syncPendingBaselinesFromState(editStateRef.current);
        }
        activeOverlayToolRef.current = tab;
        setActiveOverlayTool(tab);
        if (tab === 'retouch') {
          void triggerRetouchFaceDetect(false);
        }
      } else if (prevOverlay !== null) {
        activeOverlayToolRef.current = null;
        setActiveOverlayTool(null);
      }

      requestAnimationFrame(() => renderPreviewNow(false));
    },
    [commitPendingToolIfChanged, renderPreviewNow, syncPendingBaselinesFromState, triggerRetouchFaceDetect]
  );

  // Desktop / Tablet section accordion & rail actions
  const handleToggleDesktopSection = useCallback(
    (key: RightToolSectionKey) => {
      const nextOpen = !desktopOpenSectionsRef.current[key];
      const nextMap = { ...desktopOpenSectionsRef.current, [key]: nextOpen };
      desktopOpenSectionsRef.current = nextMap;
      setDesktopOpenSections(nextMap);
      try {
        localStorage.setItem(DESKTOP_OPEN_SECTIONS_STORAGE_KEY, JSON.stringify(nextMap));
      } catch {
        // ignore
      }

      focusedDesktopToolRef.current = key;
      setFocusedDesktopTool(key);

      if (nextOpen) {
        if (isPendingToolKey(key)) {
          if (activeOverlayToolRef.current && activeOverlayToolRef.current !== key) {
            commitPendingToolIfChanged(activeOverlayToolRef.current, { silent: true });
          }
          if (activeOverlayToolRef.current !== key) {
            syncPendingBaselinesFromState(editStateRef.current);
          }
          activeOverlayToolRef.current = key;
          setActiveOverlayTool(key);
          if (key === 'retouch') {
            void triggerRetouchFaceDetect(false);
          }
        } else if (activeOverlayToolRef.current !== null) {
          commitPendingToolIfChanged(activeOverlayToolRef.current, { silent: true });
          activeOverlayToolRef.current = null;
          setActiveOverlayTool(null);
        }
      } else if (activeOverlayToolRef.current === key) {
        commitPendingToolIfChanged(key, { silent: true });
        activeOverlayToolRef.current = null;
        setActiveOverlayTool(null);
      }

      requestAnimationFrame(() => renderPreviewNow(false));
    },
    [commitPendingToolIfChanged, renderPreviewNow, syncPendingBaselinesFromState, triggerRetouchFaceDetect]
  );

  const handleFocusDesktopSection = useCallback(
    (key: RightToolSectionKey) => {
      const nextMap = { ...desktopOpenSectionsRef.current, [key]: true };
      desktopOpenSectionsRef.current = nextMap;
      setDesktopOpenSections(nextMap);
      try {
        localStorage.setItem(DESKTOP_OPEN_SECTIONS_STORAGE_KEY, JSON.stringify(nextMap));
      } catch {
        // ignore
      }
      focusedDesktopToolRef.current = key;
      setFocusedDesktopTool(key);

      if (isPendingToolKey(key)) {
        if (activeOverlayToolRef.current && activeOverlayToolRef.current !== key) {
          commitPendingToolIfChanged(activeOverlayToolRef.current, { silent: true });
        }
        if (activeOverlayToolRef.current !== key) {
          syncPendingBaselinesFromState(editStateRef.current);
        }
        activeOverlayToolRef.current = key;
        setActiveOverlayTool(key);
        if (key === 'retouch') {
          void triggerRetouchFaceDetect(false);
        }
      } else if (activeOverlayToolRef.current !== null) {
        commitPendingToolIfChanged(activeOverlayToolRef.current, { silent: true });
        activeOverlayToolRef.current = null;
        setActiveOverlayTool(null);
      }

      requestAnimationFrame(() => renderPreviewNow(false));
    },
    [commitPendingToolIfChanged, renderPreviewNow, syncPendingBaselinesFromState, triggerRetouchFaceDetect]
  );

  const handleInteractDesktopSection = useCallback(
    (key: RightToolSectionKey) => {
      focusedDesktopToolRef.current = key;
      setFocusedDesktopTool(key);
      if (isPendingToolKey(key)) {
        if (activeOverlayToolRef.current !== key) {
          if (activeOverlayToolRef.current) {
            commitPendingToolIfChanged(activeOverlayToolRef.current, { silent: true });
          }
          syncPendingBaselinesFromState(editStateRef.current);
          activeOverlayToolRef.current = key;
          setActiveOverlayTool(key);
          if (key === 'retouch') {
            void triggerRetouchFaceDetect(false);
          }
          requestAnimationFrame(() => renderPreviewNow(false));
        }
      } else if (activeOverlayToolRef.current !== null) {
        commitPendingToolIfChanged(activeOverlayToolRef.current, { silent: true });
        activeOverlayToolRef.current = null;
        setActiveOverlayTool(null);
        requestAnimationFrame(() => renderPreviewNow(false));
      }
    },
    [commitPendingToolIfChanged, renderPreviewNow, syncPendingBaselinesFromState, triggerRetouchFaceDetect]
  );

  // Star rating in editor (persists directly in metadata; creates NO Undo/Redo step)
  const handleSetActivePhotoRating = useCallback(
    async (starValue: number, opts: { directSet?: boolean } = {}) => {
      const meta = activePhotoMetaRef.current;
      if (!meta) return;
      const clamped = Math.max(0, Math.min(5, Math.round(starValue)));
      const nextRating = !opts.directSet && meta.rating === clamped ? 0 : clamped;
      const now = Date.now();
      const optimistic: PhotoRecord = { ...meta, rating: nextRating, updatedAt: now };
      activePhotoMetaRef.current = optimistic;
      setActivePhotoMeta(optimistic);
      const sessionEntry = sessionPhotosRef.current.get(meta.id);
      if (sessionEntry) {
        sessionEntry.record = optimistic;
      }
      const updated = await storageDb
        .updatePhotoMeta(meta.id, {
          rating: nextRating,
          updatedAt: now,
        })
        .catch(() => null);
      if (updated) {
        activePhotoMetaRef.current = updated;
        setActivePhotoMeta(updated);
      }
      void refreshLibrary();
      scheduleCloudSync(3000);
    },
    [refreshLibrary, scheduleCloudSync]
  );

  const handleToggleHistogramCollapse = useCallback(() => {
    setHistogramCollapsed((prev) => {
      const next = !prev;
      writeStoredBoolean(HISTOGRAM_COLLAPSED_STORAGE_KEY, next);
      if (!next) {
        requestAnimationFrame(() => refreshHistogramAndClipping(true));
      }
      return next;
    });
  }, [refreshHistogramAndClipping]);

  const handleToggleLeftPanel = useCallback(() => {
    setLeftPanelOpen((prev) => {
      const next = !prev;
      writeStoredBoolean(LEFT_PANEL_OPEN_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const handleToggleRightPanel = useCallback(() => {
    setRightPanelOpen((prev) => {
      const next = !prev;
      writeStoredBoolean(RIGHT_PANEL_OPEN_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const handleToggleMaximize = useCallback(() => {
    setZoomPopoverOpen(false);
    setEditorMenuOpen(false);
    setIsMaximized((prev) => !prev);
  }, []);

  // ---- Generic Slider Handlers (Light, Color, Detail, Effects) ----
  const handleScalarInput = useCallback(
    (key: keyof EditState, value: number) => {
      let cleanVal = value;
      if ((DETAIL_ALL_KEYS as readonly string[]).includes(key as string)) {
        cleanVal = clampDetailValue(key as string, value);
      } else if ((EFFECTS_ALL_KEYS as readonly string[]).includes(key as string)) {
        cleanVal = clampEffectsValue(key as string, value);
      }
      const next: EditState = { ...editStateRef.current, [key]: cleanVal };
      if (key === 'temperature' || key === 'tint') {
        next.whiteBalancePreset = 'custom';
      }
      editStateRef.current = next;
      setEditState(next);
      schedulePreviewRender(true);
    },
    [schedulePreviewRender]
  );

  const handleScalarCommit = useCallback(
    (key: keyof EditState) => {
      schedulePreviewRender(false);
      commitHistoryStep(undefined, editStateRef.current);
    },
    [commitHistoryStep, schedulePreviewRender]
  );

  const handleScalarReset = useCallback(
    (key: keyof EditState) => {
      const def = getAdjustmentDefaultValue(key as string);
      const next: EditState = { ...editStateRef.current, [key]: def };
      if (key === 'temperature' || key === 'tint') {
        next.whiteBalancePreset =
          next.temperature === 0 && next.tint === 0 ? 'as_shot' : 'custom';
      }
      editStateRef.current = next;
      setEditState(next);
      schedulePreviewRender(false);
      commitHistoryStep(undefined, next);
    },
    [commitHistoryStep, schedulePreviewRender]
  );

  // ---- Light Auto Tone ----
  const handleAutoTone = useCallback(() => {
    const img = originalImageRef.current;
    const { wbSampleCanvas } = getOffscreenCanvases();
    if (!img || !wbSampleCanvas.width) return;
    const ctx = wbSampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const imgData = ctx.getImageData(0, 0, wbSampleCanvas.width, wbSampleCanvas.height);
    const tone = computeAutoToneFromSample(imgData);
    if (!tone) return;
    const next: EditState = {
      ...editStateRef.current,
      ...tone,
    };
    editStateRef.current = next;
    setEditState(next);
    renderPreviewNow(false);
    commitHistoryStep('Auto Tone', next);
    showToast('Auto tone applied', 1500);
  }, [commitHistoryStep, getOffscreenCanvases, renderPreviewNow, showToast]);

  // ---- White Balance Presets & Eyedropper ----
  const handleSelectWbPreset = useCallback(
    (preset: EditState['whiteBalancePreset']) => {
      let temperature = editStateRef.current.temperature;
      let tint = editStateRef.current.tint;
      const isRaw = Boolean(
        activePhotoMetaRef.current &&
          imageFormats &&
          imageFormats.isRawFormat(activePhotoMetaRef.current.originalFormat)
      );

      if (preset === 'as_shot') {
        temperature = 0;
        tint = 0;
      } else if (preset === 'auto') {
        const { wbSampleCanvas } = getOffscreenCanvases();
        const ctx = wbSampleCanvas.getContext('2d', { willReadFrequently: true });
        if (ctx && wbSampleCanvas.width) {
          const sample = ctx.getImageData(0, 0, wbSampleCanvas.width, wbSampleCanvas.height);
          const autoWb = computeAutoWhiteBalanceFromSample(sample);
          temperature = autoWb.temperature;
          tint = autoWb.tint;
        }
      } else if (preset in WB_LIGHTING_OFFSETS) {
        const offset = WB_LIGHTING_OFFSETS[preset as keyof typeof WB_LIGHTING_OFFSETS];
        const rawDelta = isRaw
          ? computeRawDaylightOffset(activePhotoMetaRef.current?.cameraWhiteBalance)
          : null;
        temperature = Math.max(-100, Math.min(100, offset.temperature + (rawDelta?.temperature || 0)));
        tint = Math.max(-100, Math.min(100, offset.tint + (rawDelta?.tint || 0)));
      }

      const next: EditState = {
        ...editStateRef.current,
        whiteBalancePreset: preset,
        temperature,
        tint,
      };
      editStateRef.current = next;
      setEditState(next);
      renderPreviewNow(false);
      commitHistoryStep(`WB ${preset}`, next);
    },
    [commitHistoryStep, getOffscreenCanvases, renderPreviewNow]
  );

  const sampleWbNeutralAtClient = useCallback(
    (clientX: number, clientY: number, commit: boolean) => {
      const ec = editorCanvasRef.current;
      const loupe = wbLoupeRef.current;
      const { previewSourceCanvas } = getOffscreenCanvases();
      if (!ec || !previewSourceCanvas.width) return;

      const ecRect = ec.getBoundingClientRect();
      if (!ecRect.width || !ecRect.height) return;
      const nx = Math.max(0, Math.min(1, (clientX - ecRect.left) / ecRect.width));
      const ny = Math.max(0, Math.min(1, (clientY - ecRect.top) / ecRect.height));

      // Draw loupe preview
      if (loupe) {
        loupe.classList.remove('is-hidden');
        loupe.style.left = `${Math.round(clientX - 48)}px`;
        loupe.style.top = `${Math.max(8, Math.round(clientY - 120))}px`;
        const lCtx = loupe.getContext('2d');
        if (lCtx) {
          const sx = Math.max(0, Math.min(ec.width - 1, Math.round(nx * ec.width)));
          const sy = Math.max(0, Math.min(ec.height - 1, Math.round(ny * ec.height)));
          const patch = 14;
          lCtx.clearRect(0, 0, 96, 96);
          lCtx.imageSmoothingEnabled = false;
          lCtx.drawImage(ec, sx - patch, sy - patch, patch * 2, patch * 2, 0, 0, 96, 96);
          lCtx.strokeStyle = 'rgba(255,255,255,0.9)';
          lCtx.lineWidth = 1.5;
          lCtx.strokeRect(43, 43, 10, 10);
        }
      }

      if (!commit) return;
      if (loupe) loupe.classList.add('is-hidden');

      // Sample untouched preview canvas pixels accounting for crop/straighten
      const img = originalImageRef.current;
      if (!img) return;
      const dispRect = getDisplayedCanvasRect();
      const wrapRect = canvasWrapperRef.current?.getBoundingClientRect();
      if (!wrapRect) return;
      const tx = buildMaskTransformContext(
        previewSourceCanvas.width,
        previewSourceCanvas.height,
        dispRect,
        editStateRef.current,
        true
      );
      if (!tx) return;
      const uv = overlayPxToSourceUv(clientX - wrapRect.left, clientY - wrapRect.top, tx);
      const px = Math.max(1, Math.min(previewSourceCanvas.width - 2, Math.round(uv.u * previewSourceCanvas.width)));
      const py = Math.max(1, Math.min(previewSourceCanvas.height - 2, Math.round(uv.v * previewSourceCanvas.height)));
      const pCtx = previewSourceCanvas.getContext('2d', { willReadFrequently: true });
      if (!pCtx) return;
      const data = pCtx.getImageData(px - 1, py - 1, 3, 3).data;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let i = 0; i < data.length; i += 4) {
        r += data[i] / 255;
        g += data[i + 1] / 255;
        b += data[i + 2] / 255;
      }
      const solved = solveTemperatureTintForNeutralRgb(r / 9, g / 9, b / 9);
      const next: EditState = {
        ...editStateRef.current,
        whiteBalancePreset: 'custom',
        temperature: solved.temperature,
        tint: solved.tint,
      };
      editStateRef.current = next;
      setEditState(next);
      setIsWbEyedropperActive(false);
      renderPreviewNow(false);
      commitHistoryStep('WB Eyedropper', next);
      showToast('White balance sampled', 1400);
    },
    [commitHistoryStep, getDisplayedCanvasRect, getOffscreenCanvases, renderPreviewNow, showToast]
  );

  // ---- Grading handlers ----
  const handleGradingWheelChange = useCallback(
    (zone: GradingZoneKey, hue: number, sat: number) => {
      const cur = editStateRef.current.grading;
      const next: EditState = {
        ...editStateRef.current,
        grading: {
          ...cur,
          [zone]: { ...cur[zone], hue, sat },
        },
      };
      editStateRef.current = next;
      setEditState(next);
      schedulePreviewRender(true);
    },
    [schedulePreviewRender]
  );

  const handleGradingLumInput = useCallback(
    (zone: GradingZoneKey, lum: number) => {
      const cur = editStateRef.current.grading;
      const next: EditState = {
        ...editStateRef.current,
        grading: {
          ...cur,
          [zone]: { ...cur[zone], lum },
        },
      };
      editStateRef.current = next;
      setEditState(next);
      schedulePreviewRender(true);
    },
    [schedulePreviewRender]
  );

  const handleGradingResetWheel = useCallback(
    (zone: GradingZoneKey) => {
      const cur = editStateRef.current.grading;
      const next: EditState = {
        ...editStateRef.current,
        grading: {
          ...cur,
          [zone]: { hue: 0, sat: 0, lum: 0 },
        },
      };
      editStateRef.current = next;
      setEditState(next);
      renderPreviewNow(false);
      commitHistoryStep(`Reset Grading ${zone}`, next);
    },
    [commitHistoryStep, renderPreviewNow]
  );

  // ---- HSL handlers ----
  const handleHslInput = useCallback(
    (prop: HslPropKey, val: number) => {
      const cur = editStateRef.current.hsl;
      const next: EditState = {
        ...editStateRef.current,
        hsl: {
          ...cur,
          [selectedHslColor]: { ...cur[selectedHslColor], [prop]: val },
        },
      };
      editStateRef.current = next;
      setEditState(next);
      schedulePreviewRender(true);
    },
    [schedulePreviewRender, selectedHslColor]
  );

  const handleHslReset = useCallback(
    (prop: HslPropKey) => {
      const cur = editStateRef.current.hsl;
      const next: EditState = {
        ...editStateRef.current,
        hsl: {
          ...cur,
          [selectedHslColor]: { ...cur[selectedHslColor], [prop]: 0 },
        },
      };
      editStateRef.current = next;
      setEditState(next);
      renderPreviewNow(false);
      commitHistoryStep(undefined, next);
    },
    [commitHistoryStep, renderPreviewNow, selectedHslColor]
  );

  // ---- Curve handlers ----
  const handleCurveChange = useCallback(
    (channel: CurveChannelKey, points: CurvePoint[], commit: boolean) => {
      const next: EditState = {
        ...editStateRef.current,
        curve: {
          ...editStateRef.current.curve,
          [channel]: points,
        },
      };
      editStateRef.current = next;
      setEditState(next);
      if (commit) {
        renderPreviewNow(false);
        commitHistoryStep(undefined, next);
      } else {
        schedulePreviewRender(true);
      }
    },
    [commitHistoryStep, renderPreviewNow, schedulePreviewRender]
  );

  const handleResetCurveChannel = useCallback(() => {
    handleCurveChange(activeCurveChannel, curveUtils.createDefaultChannelCurve(), true);
  }, [activeCurveChannel, handleCurveChange]);

  // ---- Masks handlers & overlay pointer interactions (committed as 1 Undo step via Apply) ----
  const handleAddMask = useCallback(
    (type: MaskType) => {
      if (editStateRef.current.masks.length >= maskUtils.MAX_MASKS) {
        showToast(`Maximum ${maskUtils.MAX_MASKS} masks allowed`, 2000);
        return;
      }
      aiTapModeActiveRef.current = false;
      setAiTapModeActive(false);
      aiTapTargetMaskIdRef.current = null;
      const img = originalImageRef.current;
      const srcW = img ? getSourceWidth(img) : 1000;
      const srcH = img ? getSourceHeight(img) : 1000;
      const mask = maskUtils.createDefaultMask(type, generateId('mask'), {
        imageWidth: srcW,
        imageHeight: srcH,
      });
      const nextMasks = [...editStateRef.current.masks, mask];
      const next: EditState = { ...editStateRef.current, masks: nextMasks };
      editStateRef.current = next;
      setEditState(next);
      selectedMaskIdRef.current = mask.id;
      setSelectedMaskId(mask.id);
      if (type === 'brush') {
        brushEraseModeRef.current = false;
        setBrushEraseMode(false);
      }
      if (activeOverlayToolRef.current !== 'masks') {
        activeOverlayToolRef.current = 'masks';
        setActiveOverlayTool('masks');
      }
      renderPreviewNow(false);
    },
    [renderPreviewNow, showToast]
  );

  const runAiSegmentation = useCallback(
    async (
      type: AiMaskType,
      opts: { tapPoint?: { x: number; y: number }; replaceMaskId?: string | null } = {}
    ) => {
      if (aiBusyRef.current) return;
      const img = originalImageRef.current;
      if (!img) {
        showToast('Open a photo first to run AI Masking', 2000);
        return;
      }
      const existingMasks = editStateRef.current.masks;
      const replaceTarget = opts.replaceMaskId
        ? existingMasks.find((m) => m.id === opts.replaceMaskId && m.type === type)
        : null;
      if (!replaceTarget && existingMasks.length >= maskUtils.MAX_MASKS) {
        showToast(`Maximum ${maskUtils.MAX_MASKS} masks allowed`, 2200);
        return;
      }

      aiBusyRef.current = true;
      setAiMaskError(null);
      setAiMaskWarning(null);
      setAiMaskProgress({
        phase: 'checking',
        label: 'Checking on-device AI model...',
        pct: 4,
        firstTimeDownload: false,
      });

      try {
        const srcW = getSourceWidth(img);
        const srcH = getSourceHeight(img);
        const res = await generateAiMaskForPhoto({
          source: img,
          sourceWidth: srcW,
          sourceHeight: srcH,
          type,
          tapPoint: opts.tapPoint,
          onProgress: (p) => {
            setAiMaskProgress({ ...p });
          },
        });

        let targetId: string;
        let nextMasks: MaskItem[];

        if (replaceTarget && isAiMask(replaceTarget)) {
          const refined = applyAiMaskRefinement(
            res.baseData,
            res.maskWidth,
            res.maskHeight,
            replaceTarget.feather,
            replaceTarget.smoothEdges,
            replaceTarget.invert
          );
          const updated: AiMask & { maskVersion?: number } = {
            ...replaceTarget,
            maskWidth: res.maskWidth,
            maskHeight: res.maskHeight,
            baseData: res.baseData,
            maskData: refined,
            tapPoints: opts.tapPoint ? [opts.tapPoint] : [],
            maskVersion: ((replaceTarget as AiMask & { maskVersion?: number }).maskVersion || 1) + 1,
          };
          targetId = updated.id;
          nextMasks = editStateRef.current.masks.map((m) => (m.id === targetId ? updated : m));
        } else {
          const sameTypeCount = editStateRef.current.masks.filter((m) => m.type === type).length;
          const baseName = AI_MASK_LABELS[type];
          const label = sameTypeCount > 0 ? `${baseName} ${sameTypeCount + 1}` : baseName;
          const baseMask = maskUtils.createDefaultMask(type, generateId('mask'), {
            imageWidth: res.maskWidth,
            imageHeight: res.maskHeight,
            name: label,
            visible: true,
          }) as AiMask & { maskVersion?: number };
          const populated: AiMask & { maskVersion?: number } = {
            ...baseMask,
            maskWidth: res.maskWidth,
            maskHeight: res.maskHeight,
            baseData: res.baseData,
            maskData: res.maskData,
            personLabels: res.personLabels,
            personCount: res.personCount,
            personIndex: 0,
            tapPoints: opts.tapPoint ? [opts.tapPoint] : [],
            maskVersion: (baseMask.maskVersion || 1) + 1,
          };
          targetId = populated.id;
          nextMasks = [...editStateRef.current.masks, populated];
        }

        const next: EditState = { ...editStateRef.current, masks: nextMasks };
        editStateRef.current = next;
        setEditState(next);
        selectedMaskIdRef.current = targetId;
        setSelectedMaskId(targetId);

        if (type === 'ai_tap') {
          aiTapTargetMaskIdRef.current = targetId;
        } else {
          aiTapModeActiveRef.current = false;
          setAiTapModeActive(false);
          aiTapTargetMaskIdRef.current = null;
        }

        brushEraseModeRef.current = false;
        setBrushEraseMode(false);
        showMaskOverlayRef.current = true;
        setShowMaskOverlay(true);

        if (activeOverlayToolRef.current !== 'masks') {
          activeOverlayToolRef.current = 'masks';
          setActiveOverlayTool('masks');
        }
        if (res.warning) {
          setAiMaskWarning(res.warning);
        }
        renderPreviewNow(false);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to run AI masking on this device.';
        setAiMaskError(msg);
      } finally {
        aiBusyRef.current = false;
        setAiMaskProgress(null);
      }
    },
    [renderPreviewNow, showToast]
  );

  const handleCreateAiMask = useCallback(
    (type: AiMaskType) => {
      if (activeOverlayToolRef.current !== 'masks') {
        activeOverlayToolRef.current = 'masks';
        setActiveOverlayTool('masks');
      }
      if (type === 'ai_tap') {
        if (aiTapModeActiveRef.current && aiTapTargetMaskIdRef.current === null) {
          aiTapModeActiveRef.current = false;
          setAiTapModeActive(false);
          updateMaskOverlayLayout();
          return;
        }
        if (editStateRef.current.masks.length >= maskUtils.MAX_MASKS) {
          showToast(`Maximum ${maskUtils.MAX_MASKS} masks allowed`, 2000);
          return;
        }
        setAiMaskError(null);
        setAiMaskWarning(null);
        aiTapTargetMaskIdRef.current = null;
        aiTapModeActiveRef.current = true;
        setAiTapModeActive(true);
        showMaskOverlayRef.current = true;
        setShowMaskOverlay(true);
        updateMaskOverlayLayout();
        return;
      }
      void runAiSegmentation(type);
    },
    [runAiSegmentation, showToast, updateMaskOverlayLayout]
  );

  const handleToggleAiTapMode = useCallback(
    (explicit?: boolean) => {
      const next = explicit !== undefined ? explicit : !aiTapModeActiveRef.current;
      aiTapModeActiveRef.current = next;
      setAiTapModeActive(next);
      if (next) {
        const sel = editStateRef.current.masks.find((m) => m.id === selectedMaskIdRef.current);
        aiTapTargetMaskIdRef.current = sel && sel.type === 'ai_tap' ? sel.id : null;
        if (activeOverlayToolRef.current !== 'masks') {
          activeOverlayToolRef.current = 'masks';
          setActiveOverlayTool('masks');
        }
        showMaskOverlayRef.current = true;
        setShowMaskOverlay(true);
      }
      updateMaskOverlayLayout();
    },
    [updateMaskOverlayLayout]
  );

  const handleSelectAiPerson = useCallback(
    (personIndex: number) => {
      const id = selectedMaskIdRef.current;
      if (!id) return;
      const nextMasks = editStateRef.current.masks.map((m) => {
        if (m.id !== id || !isAiMask(m)) return m;
        const effectiveBase = extractPersonBaseData(m.baseData, m.personLabels, personIndex);
        const nextData = applyAiMaskRefinement(
          effectiveBase,
          m.maskWidth,
          m.maskHeight,
          m.feather,
          m.smoothEdges,
          m.invert
        );
        return {
          ...m,
          personIndex,
          maskData: nextData,
          maskVersion: ((m as AiMask & { maskVersion?: number }).maskVersion || 1) + 1,
        };
      });
      const next: EditState = { ...editStateRef.current, masks: nextMasks };
      editStateRef.current = next;
      setEditState(next);
      renderPreviewNow(false);
    },
    [renderPreviewNow]
  );

  const handleToggleMaskVisible = useCallback(
    (id: string) => {
      const nextMasks = editStateRef.current.masks.map((m) =>
        m.id === id ? { ...m, visible: m.visible === false } : m
      );
      const next: EditState = { ...editStateRef.current, masks: nextMasks };
      editStateRef.current = next;
      setEditState(next);
      renderPreviewNow(false);
    },
    [renderPreviewNow]
  );

  const handleRenameMask = useCallback((id: string, name: string) => {
    const clean = name.trim().slice(0, 32);
    if (!clean) return;
    const nextMasks = editStateRef.current.masks.map((m) =>
      m.id === id ? { ...m, name: clean } : m
    );
    const next: EditState = { ...editStateRef.current, masks: nextMasks };
    editStateRef.current = next;
    setEditState(next);
  }, []);

  const handleDuplicateMask = useCallback(
    (id: string) => {
      const masks = editStateRef.current.masks;
      if (masks.length >= maskUtils.MAX_MASKS) {
        showToast(`Maximum ${maskUtils.MAX_MASKS} masks allowed`, 2000);
        return;
      }
      const idx = masks.findIndex((m) => m.id === id);
      if (idx < 0) return;
      const cloned = maskUtils.cloneMasks([masks[idx]])[0];
      if (!cloned) return;
      cloned.id = generateId('mask');
      const fallbackBase = isAiMaskType(masks[idx].type)
        ? AI_MASK_LABELS[masks[idx].type]
        : masks[idx].type === 'radial'
          ? 'Radial'
          : masks[idx].type === 'brush'
            ? 'Brush'
            : 'Linear';
      const origName = masks[idx].name?.trim() || `${fallbackBase} ${idx + 1}`;
      cloned.name = `${origName} Copy`.slice(0, 32);

      const nextMasks = [...masks.slice(0, idx + 1), cloned, ...masks.slice(idx + 1)];
      const next: EditState = { ...editStateRef.current, masks: nextMasks };
      editStateRef.current = next;
      setEditState(next);
      selectedMaskIdRef.current = cloned.id;
      setSelectedMaskId(cloned.id);
      renderPreviewNow(false);
    },
    [renderPreviewNow, showToast]
  );

  const handleCombineMasks = useCallback(
    (otherId: string, op: MaskCombineOp) => {
      const masks = editStateRef.current.masks;
      const active = masks.find((m) => m.id === selectedMaskIdRef.current) || masks[0];
      const other = masks.find((m) => m.id === otherId);
      if (!active || !other || active.id === other.id) return;

      const img = originalImageRef.current;
      const aspect = img ? getSourceWidth(img) / Math.max(1, getSourceHeight(img)) : 1;
      const combined = combineMasksToGrid(active, other, op, aspect);

      const nextMasks = masks.map((m) => {
        if (m.id !== active.id) return m;
        if (isAiMask(m)) {
          return {
            ...m,
            maskWidth: combined.maskWidth,
            maskHeight: combined.maskHeight,
            baseData: combined.baseData,
            maskData: combined.maskData,
            feather: 0,
            smoothEdges: 0,
            invert: false,
            personLabels: undefined,
            personCount: undefined,
            personIndex: 0,
            maskVersion: ((m as AiMask & { maskVersion?: number }).maskVersion || 1) + 1,
          };
        }
        if (m.type === 'brush') {
          return {
            ...m,
            maskWidth: combined.maskWidth,
            maskHeight: combined.maskHeight,
            maskData: combined.maskData,
            maskVersion: ((m as BrushMask & { maskVersion?: number }).maskVersion || 1) + 1,
          };
        }
        const aiReplacement: AiMask & { maskVersion?: number } = {
          id: m.id,
          type: 'ai_subject',
          name: m.name || 'Combined Mask',
          visible: m.visible !== false,
          exposure: m.exposure,
          contrast: m.contrast,
          highlights: m.highlights,
          shadows: m.shadows,
          temperature: m.temperature,
          tint: m.tint ?? 0,
          saturation: m.saturation,
          clarity: m.clarity ?? 0,
          dehaze: m.dehaze ?? 0,
          sharpen: m.sharpen ?? 0,
          noise: m.noise ?? 0,
          brushSize: 32,
          feather: 0,
          smoothEdges: 0,
          invert: false,
          maskWidth: combined.maskWidth,
          maskHeight: combined.maskHeight,
          baseData: combined.baseData,
          maskData: combined.maskData,
          maskVersion: 2,
        };
        return aiReplacement;
      });

      const next: EditState = { ...editStateRef.current, masks: nextMasks };
      editStateRef.current = next;
      setEditState(next);
      showMaskOverlayRef.current = true;
      setShowMaskOverlay(true);
      renderPreviewNow(false);
    },
    [renderPreviewNow]
  );

  const handleDeleteMask = useCallback(
    (id: string) => {
      const nextMasks = editStateRef.current.masks.filter((m) => m.id !== id);
      const next: EditState = { ...editStateRef.current, masks: nextMasks };
      editStateRef.current = next;
      setEditState(next);
      const nextSel = nextMasks[0]?.id || null;
      selectedMaskIdRef.current = nextSel;
      setSelectedMaskId(nextSel);
      if (aiTapTargetMaskIdRef.current === id) {
        aiTapTargetMaskIdRef.current = null;
      }
      renderPreviewNow(false);
    },
    [renderPreviewNow]
  );

  // ---- Lens Blur interactive overlay handlers ----
  const onLensBlurPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const img = originalImageRef.current;
      const canvas = lensBlurOverlayRef.current;
      if (
        !img ||
        !canvas ||
        activeOverlayToolRef.current !== 'lensBlur' ||
        isComparingOriginalRef.current ||
        isShowingOriginalImgRef.current
      ) {
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dispRect = getDisplayedCanvasRect();
      const tx = buildMaskTransformContext(
        getSourceWidth(img),
        getSourceHeight(img),
        dispRect,
        editStateRef.current,
        true
      );
      if (!tx) return;

      const lb = editStateRef.current.lensBlur;
      const uv = overlayPxToSourceUv(px, py, tx);

      // Two-finger pinch/rotate for Radial ellipse
      if (lb.focusType === 'radial' && lensBlurPointersRef.current.size === 1 && lensBlurDragRef.current) {
        lensBlurPointersRef.current.set(e.pointerId, { x: px, y: py });
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        const pts = Array.from(lensBlurPointersRef.current.values());
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        lensBlurDragRef.current = {
          kind: 'radial_pinch',
          startDist: Math.max(12, Math.hypot(dx, dy)),
          startAngleRad: Math.atan2(dy, dx),
          startMidPx: { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 },
          origRx: lb.radialRx,
          origRy: lb.radialRy,
          origAngle: lb.radialAngle,
          origCx: lb.radialCx,
          origCy: lb.radialCy,
          tx,
        };
        return;
      }

      if (lb.focusType === 'brush') {
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        lensBlurPointersRef.current.clear();
        lensBlurPointersRef.current.set(e.pointerId, { x: px, y: py });
        lensBlurBrushCursorRef.current = { x: px, y: py };

        const allocatedLb = ensureLensBlurBrushAllocated(lb);
        const clonedLb: LensBlurState = {
          ...allocatedLb,
          enabled: true,
          brushData: new Uint8Array(allocatedLb.brushData),
        };
        const stroke: LensBlurBrushStrokeState = {
          baseData: new Uint8Array(clonedLb.brushData),
          strokeAlpha: new Float32Array(clonedLb.brushData.length),
          erase: lensBlurBrushEraseModeRef.current,
          lastUv: uv,
          painted: false,
        };
        const rPx = getLensBlurBrushOverlayRadiusPx(clonedLb.brushSize, tx.rectW, tx.rectH);
        const pxPerUvX = Math.max(4, tx.rectW);
        const pxPerUvY = Math.max(4, tx.rectH);
        stampLensBlurBrushSegment(clonedLb, stroke, uv, uv, pxPerUvX, pxPerUvY, rPx);

        const next: EditState = { ...editStateRef.current, lensBlur: clonedLb };
        editStateRef.current = next;
        setEditState(next);
        lensBlurDragRef.current = { kind: 'brush', stroke };
        updateLensBlurOverlayLayout();
        schedulePreviewRender(true);
        return;
      }

      if (lb.focusType === 'radial') {
        const handles = getLensBlurRadialHandlesUv(lb, tx.aspect);
        const pCenter = sourceUvToOverlayPx(handles.center.u, handles.center.v, tx);
        const pRotate = sourceUvToOverlayPx(handles.rotate.u, handles.rotate.v, tx);

        const captureRadialDrag = (drag: LensBlurDragState) => {
          e.stopPropagation();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          lensBlurPointersRef.current.clear();
          lensBlurPointersRef.current.set(e.pointerId, { x: px, y: py });
          lensBlurDragRef.current = drag;
        };

        if (Math.hypot(px - pRotate.x, py - pRotate.y) <= MASK_HANDLE_HIT_RADIUS + 4) {
          captureRadialDrag({
            kind: 'radial_rotate',
            centerPx: pCenter,
            startAngleRad: Math.atan2(py - pCenter.y, px - pCenter.x),
            origAngle: lb.radialAngle || 0,
          });
          return;
        }
        for (const handle of ['left', 'right', 'top', 'bottom'] as const) {
          const pt = sourceUvToOverlayPx(handles[handle].u, handles[handle].v, tx);
          if (Math.hypot(px - pt.x, py - pt.y) <= MASK_HANDLE_HIT_RADIUS + 3) {
            captureRadialDrag({ kind: 'radial_rim', handle });
            return;
          }
        }
        const dx = (uv.u - lb.radialCx) * tx.aspect;
        const dy = uv.v - lb.radialCy;
        const cosA = Math.cos(lb.radialAngle || 0);
        const sinA = Math.sin(lb.radialAngle || 0);
        const lx = dx * cosA + dy * sinA;
        const ly = -dx * sinA + dy * cosA;
        const normR = Math.hypot(lx / Math.max(0.03, lb.radialRx), ly / Math.max(0.03, lb.radialRy));
        if (Math.hypot(px - pCenter.x, py - pCenter.y) <= MASK_HANDLE_HIT_RADIUS + 6 || normR <= 1.08) {
          captureRadialDrag({
            kind: 'radial_center',
            startUv: uv,
            origCx: lb.radialCx,
            origCy: lb.radialCy,
          });
          return;
        }
        return;
      }

      if (lb.focusType === 'linear') {
        const handles = getLensBlurLinearHandlesUv(lb, tx.aspect);
        const p1 = sourceUvToOverlayPx(handles.p1.u, handles.p1.v, tx);
        const p2 = sourceUvToOverlayPx(handles.p2.u, handles.p2.v, tx);
        const pMid = sourceUvToOverlayPx(handles.mid.u, handles.mid.v, tx);
        const pRot1 = sourceUvToOverlayPx(handles.rot1.u, handles.rot1.v, tx);
        const pRot2 = sourceUvToOverlayPx(handles.rot2.u, handles.rot2.v, tx);

        const captureLinearDrag = (drag: LensBlurDragState) => {
          e.stopPropagation();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          lensBlurPointersRef.current.clear();
          lensBlurPointersRef.current.set(e.pointerId, { x: px, y: py });
          lensBlurDragRef.current = drag;
        };

        if (
          Math.hypot(px - pRot1.x, py - pRot1.y) <= MASK_HANDLE_HIT_RADIUS + 3 ||
          Math.hypot(px - pRot2.x, py - pRot2.y) <= MASK_HANDLE_HIT_RADIUS + 3
        ) {
          captureLinearDrag({
            kind: 'linear_rotate',
            centerPx: pMid,
            startAngleRad: Math.atan2(py - pMid.y, px - pMid.x),
            origX1: lb.linearX1,
            origY1: lb.linearY1,
            origX2: lb.linearX2,
            origY2: lb.linearY2,
            aspect: tx.aspect,
          });
          return;
        }
        if (Math.hypot(px - p1.x, py - p1.y) <= MASK_HANDLE_HIT_RADIUS + 4) {
          captureLinearDrag({ kind: 'linear_p1' });
          return;
        }
        if (Math.hypot(px - p2.x, py - p2.y) <= MASK_HANDLE_HIT_RADIUS + 4) {
          captureLinearDrag({ kind: 'linear_p2' });
          return;
        }
        const relX = (uv.u - handles.geom.midX) * tx.aspect;
        const relY = uv.v - handles.geom.midY;
        const signedProj = relX * handles.geom.nx + relY * handles.geom.ny;
        const pxPerUv = Math.max(40, (tx.rectW + tx.rectH) * 0.5);
        const distLine1Px = Math.abs(signedProj + handles.geom.halfBand) * pxPerUv;
        const distLine2Px = Math.abs(signedProj - handles.geom.halfBand) * pxPerUv;

        if (distLine1Px <= 16) {
          captureLinearDrag({ kind: 'linear_p1' });
          return;
        }
        if (distLine2Px <= 16) {
          captureLinearDrag({ kind: 'linear_p2' });
          return;
        }
        if (
          Math.hypot(px - pMid.x, py - pMid.y) <= MASK_HANDLE_HIT_RADIUS + 6 ||
          Math.abs(signedProj) <= handles.geom.halfBand
        ) {
          captureLinearDrag({
            kind: 'linear_move',
            startUv: uv,
            origX1: lb.linearX1,
            origY1: lb.linearY1,
            origX2: lb.linearX2,
            origY2: lb.linearY2,
          });
        }
      }
    },
    [getDisplayedCanvasRect, schedulePreviewRender, updateLensBlurOverlayLayout]
  );

  const onLensBlurPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const img = originalImageRef.current;
      const canvas = lensBlurOverlayRef.current;
      if (!img || !canvas || activeOverlayToolRef.current !== 'lensBlur') return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dispRect = getDisplayedCanvasRect();
      const tx = buildMaskTransformContext(
        getSourceWidth(img),
        getSourceHeight(img),
        dispRect,
        editStateRef.current,
        true
      );
      if (!tx) return;

      lensBlurBrushCursorRef.current = { x: px, y: py };
      if (lensBlurPointersRef.current.has(e.pointerId)) {
        lensBlurPointersRef.current.set(e.pointerId, { x: px, y: py });
      }

      const drag = lensBlurDragRef.current;
      if (!drag) {
        if (editStateRef.current.lensBlur.focusType === 'brush') {
          updateLensBlurOverlayLayout();
        }
        return;
      }

      const lb = editStateRef.current.lensBlur;
      const uv = overlayPxToSourceUv(px, py, tx);

      const applyLensBlurUpdate = (nextLb: LensBlurState, fastPreview: boolean) => {
        const next: EditState = { ...editStateRef.current, lensBlur: nextLb };
        editStateRef.current = next;
        setEditState(next);
        updateLensBlurOverlayLayout();
        if (nextLb.enabled && nextLb.blurAmount > 0) {
          schedulePreviewRender(fastPreview);
        }
      };

      if (drag.kind === 'brush') {
        const clonedLb: LensBlurState = {
          ...lb,
          brushData: new Uint8Array(lb.brushData),
        };
        const rPx = getLensBlurBrushOverlayRadiusPx(clonedLb.brushSize, tx.rectW, tx.rectH);
        const pxPerUvX = Math.max(4, tx.rectW);
        const pxPerUvY = Math.max(4, tx.rectH);
        stampLensBlurBrushSegment(
          clonedLb,
          drag.stroke,
          drag.stroke.lastUv,
          uv,
          pxPerUvX,
          pxPerUvY,
          rPx
        );
        drag.stroke.lastUv = uv;
        applyLensBlurUpdate(clonedLb, true);
        return;
      }

      if (drag.kind === 'radial_pinch') {
        const pts = Array.from(lensBlurPointersRef.current.values());
        if (pts.length < 2) return;
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const dist = Math.max(12, Math.hypot(dx, dy));
        const angle = Math.atan2(dy, dx);
        const ratio = dist / Math.max(12, drag.startDist);
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const startMidUv = overlayPxToSourceUv(drag.startMidPx.x, drag.startMidPx.y, drag.tx);
        const curMidUv = overlayPxToSourceUv(midX, midY, drag.tx);
        const nextRx = Math.max(0.03, Math.min(1.5, drag.origRx * ratio));
        const nextRy = Math.max(0.03, Math.min(1.5, drag.origRy * ratio));
        const nextAngle = drag.origAngle + (angle - drag.startAngleRad);
        applyLensBlurUpdate(
          {
            ...lb,
            radialRx: nextRx,
            radialRy: nextRy,
            radialAngle: nextAngle,
            radialCx: Math.max(-0.5, Math.min(1.5, drag.origCx + (curMidUv.u - startMidUv.u))),
            radialCy: Math.max(-0.5, Math.min(1.5, drag.origCy + (curMidUv.v - startMidUv.v))),
          },
          true
        );
        return;
      }

      if (drag.kind === 'radial_rotate') {
        const curAngle = Math.atan2(py - drag.centerPx.y, px - drag.centerPx.x);
        const delta = curAngle - drag.startAngleRad;
        applyLensBlurUpdate({ ...lb, radialAngle: drag.origAngle + delta }, true);
        return;
      }

      if (drag.kind === 'radial_center') {
        const du = uv.u - drag.startUv.u;
        const dv = uv.v - drag.startUv.v;
        applyLensBlurUpdate(
          {
            ...lb,
            radialCx: Math.max(-0.5, Math.min(1.5, drag.origCx + du)),
            radialCy: Math.max(-0.5, Math.min(1.5, drag.origCy + dv)),
          },
          true
        );
        return;
      }

      if (drag.kind === 'radial_rim') {
        const dx = (uv.u - lb.radialCx) * tx.aspect;
        const dy = uv.v - lb.radialCy;
        const cosM = Math.cos(lb.radialAngle || 0);
        const sinM = Math.sin(lb.radialAngle || 0);
        const localX = dx * cosM + dy * sinM;
        const localY = -dx * sinM + dy * cosM;
        if (drag.handle === 'left' || drag.handle === 'right') {
          applyLensBlurUpdate(
            { ...lb, radialRx: Math.max(0.03, Math.min(1.5, Math.abs(localX))) },
            true
          );
        } else {
          applyLensBlurUpdate(
            { ...lb, radialRy: Math.max(0.03, Math.min(1.5, Math.abs(localY))) },
            true
          );
        }
        return;
      }

      if (drag.kind === 'linear_rotate') {
        const curAngle = Math.atan2(py - drag.centerPx.y, px - drag.centerPx.x);
        const delta = curAngle - drag.startAngleRad;
        const midX = (drag.origX1 + drag.origX2) * 0.5;
        const midY = (drag.origY1 + drag.origY2) * 0.5;
        const cosD = Math.cos(delta);
        const sinD = Math.sin(delta);
        const rotPoint = (x: number, y: number) => {
          const ax = (x - midX) * drag.aspect;
          const ay = y - midY;
          return {
            u: midX + (ax * cosD - ay * sinD) / drag.aspect,
            v: midY + (ax * sinD + ay * cosD),
          };
        };
        const np1 = rotPoint(drag.origX1, drag.origY1);
        const np2 = rotPoint(drag.origX2, drag.origY2);
        applyLensBlurUpdate(
          {
            ...lb,
            linearX1: np1.u,
            linearY1: np1.v,
            linearX2: np2.u,
            linearY2: np2.v,
          },
          true
        );
        return;
      }

      if (drag.kind === 'linear_p1') {
        const dist = Math.hypot((lb.linearX2 - uv.u) * tx.aspect, lb.linearY2 - uv.v);
        if (dist < 0.025) return;
        applyLensBlurUpdate({ ...lb, linearX1: uv.u, linearY1: uv.v }, true);
        return;
      }

      if (drag.kind === 'linear_p2') {
        const dist = Math.hypot((uv.u - lb.linearX1) * tx.aspect, uv.v - lb.linearY1);
        if (dist < 0.025) return;
        applyLensBlurUpdate({ ...lb, linearX2: uv.u, linearY2: uv.v }, true);
        return;
      }

      if (drag.kind === 'linear_move') {
        const du = uv.u - drag.startUv.u;
        const dv = uv.v - drag.startUv.v;
        applyLensBlurUpdate(
          {
            ...lb,
            linearX1: drag.origX1 + du,
            linearY1: drag.origY1 + dv,
            linearX2: drag.origX2 + du,
            linearY2: drag.origY2 + dv,
          },
          true
        );
      }
    },
    [getDisplayedCanvasRect, schedulePreviewRender, updateLensBlurOverlayLayout]
  );

  const onLensBlurPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      lensBlurPointersRef.current.delete(e.pointerId);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (!lensBlurDragRef.current) return;
      if (lensBlurPointersRef.current.size === 0) {
        lensBlurDragRef.current = null;
        if (isLensBlurActive(editStateRef.current.lensBlur)) {
          renderPreviewNow(false);
        } else {
          updateLensBlurOverlayLayout();
        }
      }
    },
    [renderPreviewNow, updateLensBlurOverlayLayout]
  );

  // ---- Portrait Retouch interactive canvas handlers ----
  const onRetouchPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const img = originalImageRef.current;
      const canvas = retouchOverlayRef.current;
      if (
        !img ||
        !canvas ||
        activeOverlayToolRef.current !== 'retouch' ||
        isComparingOriginalRef.current ||
        isShowingOriginalImgRef.current
      ) {
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dispRect = getDisplayedCanvasRect();
      const tx = buildMaskTransformContext(
        getSourceWidth(img),
        getSourceHeight(img),
        dispRect,
        editStateRef.current,
        true
      );
      if (!tx) return;

      const uv = overlayPxToSourceUv(px, py, tx);
      if (uv.u < 0 || uv.u > 1 || uv.v < 0 || uv.v > 1) return;

      const rt = editStateRef.current.retouch;

      // 1) Manual Skin Smoothing Brush painting
      if (rt.manualMode) {
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        let allocated = ensureRetouchManualBrushAllocated(rt);
        if (allocated.manualSmoothing <= 0) {
          allocated = { ...allocated, manualSmoothing: 40 };
        }
        allocated = { ...allocated, enabled: true };
        const stroke: RetouchBrushStrokeState = {
          baseData: new Uint8Array(allocated.manualBrushData),
          strokeAlpha: new Float32Array(allocated.manualBrushWidth * allocated.manualBrushHeight),
          erase: retouchBrushEraseModeRef.current,
          lastUv: uv,
          painted: false,
        };
        const rPx = getRetouchBrushOverlayRadiusPx(allocated.manualBrushSize, tx.rectW, tx.rectH);
        const overlayPxPerUvX = tx.fillScale * tx.srcW * (tx.rectW / tx.outW);
        const overlayPxPerUvY = tx.fillScale * tx.srcH * (tx.rectH / tx.outH);
        stampRetouchBrushSegment(allocated, stroke, uv, uv, overlayPxPerUvX, overlayPxPerUvY, rPx);

        const nextEdit: EditState = { ...editStateRef.current, retouch: allocated };
        editStateRef.current = nextEdit;
        setEditState(nextEdit);
        retouchBrushDragRef.current = stroke;
        retouchBrushCursorRef.current = { x: px, y: py };
        updateRetouchOverlayLayout();
        schedulePreviewRender(true);
        return;
      }

      // 2) Tap Blemish spot healing inside Retouch
      if (retouchTapBlemishModeRef.current) {
        e.stopPropagation();
        const curSpots = editStateRef.current.spots || [];
        if (curSpots.length >= spotUtils.MAX_SPOTS) {
          showToast(`Maximum ${spotUtils.MAX_SPOTS} spots reached`, 1800);
          return;
        }
        const radius = spotUtils.spotSizeToRadius(22);
        const { previewSourceCanvas } = getOffscreenCanvases();
        const pCtx = previewSourceCanvas.getContext('2d', { willReadFrequently: true });
        const sampleBuf =
          pCtx && previewSourceCanvas.width > 0 && previewSourceCanvas.height > 0
            ? pCtx.getImageData(0, 0, previewSourceCanvas.width, previewSourceCanvas.height)
            : null;
        const donor = findBestSpotSourceUv(
          sampleBuf,
          getSourceWidth(img),
          getSourceHeight(img),
          uv.u,
          uv.v,
          radius,
          curSpots
        );
        const newSpot = spotUtils.createDefaultSpot(uv.u, uv.v, {
          mode: 'heal',
          size: 22,
          opacity: 100,
          sourceX: donor.sourceX,
          sourceY: donor.sourceY,
        });
        const nextSpots = [...curSpots, newSpot];
        selectedSpotIndexRef.current = nextSpots.length - 1;
        setSelectedSpotIndex(nextSpots.length - 1);
        const nextEdit: EditState = {
          ...editStateRef.current,
          spots: nextSpots,
          retouch: { ...rt, enabled: true },
        };
        editStateRef.current = nextEdit;
        setEditState(nextEdit);
        renderPreviewNow(false);
        return;
      }

      // 3) Tap directly on another face box on photo to pick that face
      if (retouchFacesRef.current.length > 1) {
        const hit = retouchFacesRef.current.find(
          (f) =>
            uv.u >= f.box.x &&
            uv.u <= f.box.x + f.box.width &&
            uv.v >= f.box.y &&
            uv.v <= f.box.y + f.box.height
        );
        if (hit && hit.index !== rt.selectedFaceIndex) {
          e.stopPropagation();
          const nextEdit: EditState = {
            ...editStateRef.current,
            retouch: { ...rt, selectedFaceIndex: hit.index },
          };
          editStateRef.current = nextEdit;
          setEditState(nextEdit);
          updateRetouchOverlayLayout();
          showToast(`Selected Face ${hit.index + 1}`, 1100);
        }
      }
    },
    [
      getDisplayedCanvasRect,
      getOffscreenCanvases,
      renderPreviewNow,
      schedulePreviewRender,
      showToast,
      updateRetouchOverlayLayout,
    ]
  );

  const onRetouchPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const img = originalImageRef.current;
      const canvas = retouchOverlayRef.current;
      if (!img || !canvas || activeOverlayToolRef.current !== 'retouch') return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const rt = editStateRef.current.retouch;

      if (rt.manualMode) {
        retouchBrushCursorRef.current = { x: px, y: py };
        const stroke = retouchBrushDragRef.current;
        if (stroke) {
          const dispRect = getDisplayedCanvasRect();
          const tx = buildMaskTransformContext(
            getSourceWidth(img),
            getSourceHeight(img),
            dispRect,
            editStateRef.current,
            true
          );
          if (tx) {
            const uv = overlayPxToSourceUv(px, py, tx);
            const updatedRt: RetouchState = {
              ...rt,
              manualBrushData: rt.manualBrushData,
            };
            const rPx = getRetouchBrushOverlayRadiusPx(updatedRt.manualBrushSize, tx.rectW, tx.rectH);
            const overlayPxPerUvX = tx.fillScale * tx.srcW * (tx.rectW / tx.outW);
            const overlayPxPerUvY = tx.fillScale * tx.srcH * (tx.rectH / tx.outH);
            stampRetouchBrushSegment(
              updatedRt,
              stroke,
              stroke.lastUv,
              uv,
              overlayPxPerUvX,
              overlayPxPerUvY,
              rPx
            );
            stroke.lastUv = uv;
            const nextEdit: EditState = { ...editStateRef.current, retouch: updatedRt };
            editStateRef.current = nextEdit;
            setEditState(nextEdit);
            schedulePreviewRender(true);
          }
        }
        updateRetouchOverlayLayout();
      }
    },
    [getDisplayedCanvasRect, schedulePreviewRender, updateRetouchOverlayLayout]
  );

  const onRetouchPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (!retouchBrushDragRef.current) return;
      retouchBrushDragRef.current = null;
      renderPreviewNow(false);
    },
    [renderPreviewNow]
  );

  const updateSelectedMask = useCallback(
    (updater: (m: MaskItem) => MaskItem, flushRender = false) => {
      const id = selectedMaskIdRef.current || editStateRef.current.masks[0]?.id;
      if (!id) return;
      const nextMasks = editStateRef.current.masks.map((m) => (m.id === id ? updater(m) : m));
      const next: EditState = { ...editStateRef.current, masks: nextMasks };
      editStateRef.current = next;
      setEditState(next);
      if (flushRender) {
        renderPreviewNow(false);
      } else {
        schedulePreviewRender(true);
      }
    },
    [renderPreviewNow, schedulePreviewRender]
  );

  const onMaskPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const img = originalImageRef.current;
      const canvas = maskOverlayRef.current;
      if (!img || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dispRect = getDisplayedCanvasRect();
      const tx = buildMaskTransformContext(
        getSourceWidth(img),
        getSourceHeight(img),
        dispRect,
        editStateRef.current,
        true
      );
      if (!tx) return;

      const uv = overlayPxToSourceUv(px, py, tx);

      if (aiTapModeActiveRef.current) {
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        maskDragRef.current = {
          kind: 'ai_tap_pending',
          startPx: { x: px, y: py },
          uv,
        };
        return;
      }

      const masks = editStateRef.current.masks;
      const activeMask = masks.find((m) => m.id === selectedMaskIdRef.current) || masks[0];
      if (!activeMask) return;

      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (activeMask.type === 'brush' || isAiMaskType(activeMask.type)) {
        const bm = activeMask as BrushMask | AiMask;
        brushCursorRef.current = { x: px, y: py };
        const stroke: BrushStrokeState = {
          baseData: new Uint8Array(bm.maskData),
          strokeAlpha: new Float32Array(bm.maskData.length),
          erase: brushEraseModeRef.current,
          lastUv: uv,
          painted: false,
        };
        stampBrushSegment(bm, stroke, tx, uv, uv);
        maskDragRef.current = { kind: 'brush', stroke };
        schedulePreviewRender(true);
        return;
      }

      if (activeMask.type === 'linear') {
        const lm = activeMask as LinearMask;
        const p1 = sourceUvToOverlayPx(lm.x1, lm.y1, tx);
        const p2 = sourceUvToOverlayPx(lm.x2, lm.y2, tx);
        const pMid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
        if (Math.hypot(px - p1.x, py - p1.y) <= MASK_HANDLE_HIT_RADIUS) {
          maskDragRef.current = {
            kind: 'linear_start',
            startUv: uv,
            origX1: lm.x1,
            origY1: lm.y1,
            origX2: lm.x2,
            origY2: lm.y2,
          };
          return;
        }
        if (Math.hypot(px - p2.x, py - p2.y) <= MASK_HANDLE_HIT_RADIUS) {
          maskDragRef.current = {
            kind: 'linear_end',
            startUv: uv,
            origX1: lm.x1,
            origY1: lm.y1,
            origX2: lm.x2,
            origY2: lm.y2,
          };
          return;
        }
        if (Math.hypot(px - pMid.x, py - pMid.y) <= MASK_HANDLE_HIT_RADIUS) {
          maskDragRef.current = {
            kind: 'linear_move',
            startUv: uv,
            origX1: lm.x1,
            origY1: lm.y1,
            origX2: lm.x2,
            origY2: lm.y2,
          };
          return;
        }
      } else if (activeMask.type === 'radial') {
        const rm = activeMask as RadialMask;
        const rim = getRadialRimPointsUv(rm, tx.aspect);
        const pCenter = sourceUvToOverlayPx(rim.center.u, rim.center.v, tx);
        if (Math.hypot(px - pCenter.x, py - pCenter.y) <= MASK_HANDLE_HIT_RADIUS) {
          maskDragRef.current = {
            kind: 'radial_center',
            startUv: uv,
            origCx: rm.cx,
            origCy: rm.cy,
          };
          return;
        }
        for (const handle of ['left', 'right', 'top', 'bottom'] as const) {
          const pt = sourceUvToOverlayPx(rim[handle].u, rim[handle].v, tx);
          if (Math.hypot(px - pt.x, py - pt.y) <= MASK_HANDLE_HIT_RADIUS) {
            maskDragRef.current = { kind: 'radial_rim', handle };
            return;
          }
        }
      }

      // Check selecting another mask dot
      for (const m of masks) {
        if (m.id === activeMask.id || (m.type !== 'radial' && m.type !== 'linear')) continue;
        const p =
          m.type === 'radial'
            ? sourceUvToOverlayPx(m.cx, m.cy, tx)
            : sourceUvToOverlayPx((m.x1 + m.x2) * 0.5, (m.y1 + m.y2) * 0.5, tx);
        if (Math.hypot(px - p.x, py - p.y) <= MASK_HANDLE_HIT_RADIUS) {
          selectedMaskIdRef.current = m.id;
          setSelectedMaskId(m.id);
          updateMaskOverlayLayout();
          return;
        }
      }
    },
    [getDisplayedCanvasRect, schedulePreviewRender, updateMaskOverlayLayout]
  );

  const onMaskPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const img = originalImageRef.current;
      const canvas = maskOverlayRef.current;
      if (!img || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dispRect = getDisplayedCanvasRect();
      const tx = buildMaskTransformContext(
        getSourceWidth(img),
        getSourceHeight(img),
        dispRect,
        editStateRef.current,
        true
      );
      if (!tx) return;

      brushCursorRef.current = aiTapModeActiveRef.current ? null : { x: px, y: py };
      const drag = maskDragRef.current;
      if (!drag) {
        updateMaskOverlayLayout();
        return;
      }
      if (drag.kind === 'ai_tap_pending') return;
      const uv = overlayPxToSourceUv(px, py, tx);

      if (drag.kind === 'brush') {
        const bm = editStateRef.current.masks.find((m) => m.id === selectedMaskIdRef.current) as
          | BrushMask
          | AiMask
          | undefined;
        if (bm && (bm.type === 'brush' || isAiMaskType(bm.type))) {
          stampBrushSegment(bm, drag.stroke, tx, drag.stroke.lastUv, uv);
          drag.stroke.lastUv = uv;
          schedulePreviewRender(true);
        }
        return;
      }

      if (drag.kind === 'linear_start') {
        updateSelectedMask((m) =>
          m.type === 'linear' ? { ...m, x1: uv.u, y1: uv.v } : m
        );
      } else if (drag.kind === 'linear_end') {
        updateSelectedMask((m) =>
          m.type === 'linear' ? { ...m, x2: uv.u, y2: uv.v } : m
        );
      } else if (drag.kind === 'linear_move') {
        const du = uv.u - drag.startUv.u;
        const dv = uv.v - drag.startUv.v;
        updateSelectedMask((m) =>
          m.type === 'linear'
            ? {
                ...m,
                x1: drag.origX1 + du,
                y1: drag.origY1 + dv,
                x2: drag.origX2 + du,
                y2: drag.origY2 + dv,
              }
            : m
        );
      } else if (drag.kind === 'radial_center') {
        const du = uv.u - drag.startUv.u;
        const dv = uv.v - drag.startUv.v;
        updateSelectedMask((m) =>
          m.type === 'radial' ? { ...m, cx: drag.origCx + du, cy: drag.origCy + dv } : m
        );
      } else if (drag.kind === 'radial_rim') {
        updateSelectedMask((m) => {
          if (m.type !== 'radial') return m;
          const dx = (uv.u - m.cx) * tx.aspect;
          const dy = uv.v - m.cy;
          const cosM = Math.cos(m.angle || 0);
          const sinM = Math.sin(m.angle || 0);
          const localX = dx * cosM + dy * sinM;
          const localY = -dx * sinM + dy * cosM;
          if (drag.handle === 'left' || drag.handle === 'right') {
            return { ...m, rx: Math.max(0.03, Math.min(1.5, Math.abs(localX))) };
          }
          return { ...m, ry: Math.max(0.03, Math.min(1.5, Math.abs(localY))) };
        });
      }
    },
    [getDisplayedCanvasRect, schedulePreviewRender, updateMaskOverlayLayout, updateSelectedMask]
  );

  const onMaskPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = maskDragRef.current;
      if (!drag) return;
      maskDragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (drag.kind === 'ai_tap_pending') {
        const canvas = maskOverlayRef.current;
        if (canvas) {
          const rect = canvas.getBoundingClientRect();
          const px = e.clientX - rect.left;
          const py = e.clientY - rect.top;
          if (Math.hypot(px - drag.startPx.x, py - drag.startPx.y) <= 14) {
            void runAiSegmentation('ai_tap', {
              tapPoint: { x: drag.uv.u, y: drag.uv.v },
              replaceMaskId: aiTapTargetMaskIdRef.current,
            });
          }
        }
        return;
      }
      if (drag.kind === 'brush' && drag.stroke.painted) {
        const next: EditState = { ...editStateRef.current, masks: [...editStateRef.current.masks] };
        editStateRef.current = next;
        setEditState(next);
      }
      renderPreviewNow(false);
    },
    [renderPreviewNow, runAiSegmentation]
  );

  // ---- Spot removal handlers ----
  const handleAddOrDragSpot = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const img = originalImageRef.current;
      const canvas = spotOverlayRef.current;
      if (!img || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dispRect = getDisplayedCanvasRect();
      const tx = buildMaskTransformContext(
        getSourceWidth(img),
        getSourceHeight(img),
        dispRect,
        editStateRef.current,
        true
      );
      if (!tx) return;

      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const uv = overlayPxToSourceUv(px, py, tx);
      const spots = editStateRef.current.spots;
      const curSel = selectedSpotIndexRef.current;

      // Check handle hit on selected spot's source first
      if (curSel >= 0 && curSel < spots.length) {
        const s = spots[curSel];
        const pSrc = sourceUvToOverlayPx(s.sourceX, s.sourceY, tx);
        if (Math.hypot(px - pSrc.x, py - pSrc.y) <= SPOT_TOUCH_HIT_RADIUS) {
          spotDragRef.current = {
            index: curSel,
            part: 'source',
            offsetU: s.sourceX - uv.u,
            offsetV: s.sourceY - uv.v,
          };
          return;
        }
      }

      // Check hitting any existing spot target circle
      for (let i = spots.length - 1; i >= 0; i -= 1) {
        const s = spots[i];
        const pTgt = sourceUvToOverlayPx(s.x, s.y, tx);
        if (Math.hypot(px - pTgt.x, py - pTgt.y) <= SPOT_TOUCH_HIT_RADIUS) {
          selectedSpotIndexRef.current = i;
          setSelectedSpotIndex(i);
          spotDragRef.current = {
            index: i,
            part: 'target',
            offsetU: s.x - uv.u,
            offsetV: s.y - uv.v,
          };
          updateSpotOverlayLayout();
          return;
        }
      }

      // Check hitting any line or source circle when Show Spots is on
      if (showSpotsOverlayRef.current) {
        for (let i = spots.length - 1; i >= 0; i -= 1) {
          const s = spots[i];
          const pTgt = sourceUvToOverlayPx(s.x, s.y, tx);
          const pSrc = sourceUvToOverlayPx(s.sourceX, s.sourceY, tx);
          if (distPointToSegment(px, py, pTgt.x, pTgt.y, pSrc.x, pSrc.y) < 16) {
            selectedSpotIndexRef.current = i;
            setSelectedSpotIndex(i);
            updateSpotOverlayLayout();
            return;
          }
        }
      }

      // Otherwise add a new spot if inside image bounds
      if (uv.u < 0 || uv.u > 1 || uv.v < 0 || uv.v > 1) return;
      if (spots.length >= spotUtils.MAX_SPOTS) {
        showToast(`Maximum ${spotUtils.MAX_SPOTS} spots reached`, 2000);
        return;
      }

      const radius = spotUtils.spotSizeToRadius(spotDefaultSize);
      const { wbSampleCanvas } = getOffscreenCanvases();
      const wbCtx = wbSampleCanvas.getContext('2d', { willReadFrequently: true });
      const sample =
        wbCtx && wbSampleCanvas.width
          ? wbCtx.getImageData(0, 0, wbSampleCanvas.width, wbSampleCanvas.height)
          : null;
      const bestSrc = findBestSpotSourceUv(
        sample,
        getSourceWidth(img),
        getSourceHeight(img),
        uv.u,
        uv.v,
        radius,
        spots
      );
      const newSpot = spotUtils.createDefaultSpot(uv.u, uv.v, {
        mode: spotDefaultMode,
        size: spotDefaultSize,
        opacity: spotDefaultOpacity,
        sourceX: bestSrc.sourceX,
        sourceY: bestSrc.sourceY,
      });

      const nextSpots = [...spots, newSpot];
      const next: EditState = { ...editStateRef.current, spots: nextSpots };
      editStateRef.current = next;
      setEditState(next);
      const newIndex = nextSpots.length - 1;
      selectedSpotIndexRef.current = newIndex;
      setSelectedSpotIndex(newIndex);
      renderPreviewNow(false);
    },
    [
      getDisplayedCanvasRect,
      getOffscreenCanvases,
      renderPreviewNow,
      showToast,
      spotDefaultMode,
      spotDefaultOpacity,
      spotDefaultSize,
      updateSpotOverlayLayout,
    ]
  );

  const onSpotPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = spotDragRef.current;
      const img = originalImageRef.current;
      const canvas = spotOverlayRef.current;
      if (!drag || !img || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dispRect = getDisplayedCanvasRect();
      const tx = buildMaskTransformContext(
        getSourceWidth(img),
        getSourceHeight(img),
        dispRect,
        editStateRef.current,
        true
      );
      if (!tx) return;
      const uv = overlayPxToSourceUv(px, py, tx);
      const nextSpots = editStateRef.current.spots.map((s, idx) => {
        if (idx !== drag.index) return s;
        if (drag.part === 'source') {
          return {
            ...s,
            sourceX: Math.max(0, Math.min(1, uv.u + drag.offsetU)),
            sourceY: Math.max(0, Math.min(1, uv.v + drag.offsetV)),
          };
        }
        return {
          ...s,
          x: Math.max(0, Math.min(1, uv.u + drag.offsetU)),
          y: Math.max(0, Math.min(1, uv.v + drag.offsetV)),
        };
      });
      const next: EditState = { ...editStateRef.current, spots: nextSpots };
      editStateRef.current = next;
      setEditState(next);
      schedulePreviewRender(true);
    },
    [getDisplayedCanvasRect, schedulePreviewRender]
  );

  const onSpotPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!spotDragRef.current) return;
      spotDragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      renderPreviewNow(false);
    },
    [renderPreviewNow]
  );

  // ---- Text Tool Actions & Interactive Canvas Gestures ----
  const handleAddTextLayer = useCallback(() => {
    const img = originalImageRef.current;
    if (!img) return;
    const currentLayers = editStateRef.current.textLayers || [];
    const maxLayers = textModsRef.current?.fonts.MAX_TEXT_LAYERS || FALLBACK_MAX_TEXT_LAYERS;
    if (currentLayers.length >= maxLayers) {
      showToast(`Maximum ${maxLayers} text layers reached`, 2000);
      return;
    }

    const dispRect = getDisplayedCanvasRect();
    const tx = buildMaskTransformContext(
      getSourceWidth(img),
      getSourceHeight(img),
      dispRect,
      editStateRef.current,
      true
    );
    const centerUv = tx
      ? overlayPxToSourceUv(
          dispRect.left + dispRect.width * 0.5,
          dispRect.top + dispRect.height * 0.5,
          tx
        )
      : { u: 0.5, v: 0.5 };

    // Offset slightly if placing multiple layers consecutively so they remain easy to grab
    const stagger = (currentLayers.length % 5) * 0.02;
    const uprightRotation = -((editStateRef.current.rotation + editStateRef.current.straighten) % 360);
    const newLayer = createDefaultTextLayer({
      text: 'Tap to edit',
      x: Math.max(0.05, Math.min(0.95, centerUv.u + stagger)),
      y: Math.max(0.05, Math.min(0.95, centerUv.v + stagger)),
      rotation: uprightRotation,
    });

    const nextLayers = [...currentLayers, newLayer];
    const next: EditState = { ...editStateRef.current, textLayers: nextLayers };
    editStateRef.current = next;
    setEditState(next);
    selectedTextIdRef.current = newLayer.id;
    setSelectedTextId(newLayer.id);
    if (!showTextRef.current) {
      showTextRef.current = true;
      setShowText(true);
    }
    if (activeOverlayToolRef.current !== 'text') {
      activeOverlayToolRef.current = 'text';
      setActiveOverlayTool('text');
    }
    void loadTextModules()
      .then(async (mods) => {
        textModsRef.current = mods;
        await mods.fonts.ensureBundledFontsLoaded([newLayer]);
        updateTextOverlayLayout();
      })
      .catch(() => undefined);
    updateTextOverlayLayout();
  }, [getDisplayedCanvasRect, showToast, updateTextOverlayLayout]);

  const openTextEditorForLayer = useCallback((layerId: string) => {
    const layer = (editStateRef.current.textLayers || []).find((l) => l.id === layerId);
    if (!layer) return;
    selectedTextIdRef.current = layer.id;
    setSelectedTextId(layer.id);
    updateTextOverlayLayout();
    setTextEditModal({
      open: true,
      layerId: layer.id,
      initialText: layer.text,
      fontId: layer.fontId,
    });
  }, [updateTextOverlayLayout]);

  const patchTextLayer = useCallback(
    (layerId: string, patch: Partial<TextLayer>, _commit: boolean, _explicitLabel?: string) => {
      const currentLayers = editStateRef.current.textLayers || [];
      let changed = false;
      const nextLayers = currentLayers.map((l) => {
        if (l.id !== layerId) return l;
        changed = true;
        return cloneTextLayer({ ...l, ...patch });
      });
      if (!changed) return;
      const next: EditState = { ...editStateRef.current, textLayers: nextLayers };
      editStateRef.current = next;
      setEditState(next);
      if (patch.fontId) {
        const targetLayer = nextLayers.find((l) => l.id === layerId);
        if (targetLayer) {
          void loadTextModules()
            .then(async (mods) => {
              textModsRef.current = mods;
              await mods.fonts.ensureBundledFontsLoaded([targetLayer]);
              updateTextOverlayLayout();
            })
            .catch(() => undefined);
        }
      }
      updateTextOverlayLayout();
    },
    [updateTextOverlayLayout]
  );

  const handleToggleLayerVisible = useCallback(
    (layerId: string) => {
      const target = (editStateRef.current.textLayers || []).find((l) => l.id === layerId);
      if (!target) return;
      patchTextLayer(layerId, { visible: !target.visible }, false);
    },
    [patchTextLayer]
  );

  const handleDuplicateTextLayer = useCallback(
    (layerId: string) => {
      const currentLayers = editStateRef.current.textLayers || [];
      const maxLayers = textModsRef.current?.fonts.MAX_TEXT_LAYERS || FALLBACK_MAX_TEXT_LAYERS;
      if (currentLayers.length >= maxLayers) {
        showToast(`Maximum ${maxLayers} text layers reached`, 2000);
        return;
      }
      const source = currentLayers.find((l) => l.id === layerId);
      if (!source) return;
      const duplicate = createDefaultTextLayer({
        ...source,
        id: generateId('txt'),
        x: Math.min(0.95, source.x + 0.04),
        y: Math.min(0.95, source.y + 0.04),
      });
      const idx = currentLayers.findIndex((l) => l.id === layerId);
      const nextLayers = [...currentLayers];
      nextLayers.splice(idx + 1, 0, duplicate);
      const next: EditState = { ...editStateRef.current, textLayers: nextLayers };
      editStateRef.current = next;
      setEditState(next);
      selectedTextIdRef.current = duplicate.id;
      setSelectedTextId(duplicate.id);
      updateTextOverlayLayout();
    },
    [showToast, updateTextOverlayLayout]
  );

  const handleReorderTextLayer = useCallback(
    (layerId: string, direction: 'forward' | 'backward') => {
      const currentLayers = editStateRef.current.textLayers || [];
      const idx = currentLayers.findIndex((l) => l.id === layerId);
      if (idx < 0) return;
      const targetIdx = direction === 'forward' ? idx + 1 : idx - 1;
      if (targetIdx < 0 || targetIdx >= currentLayers.length) return;
      const nextLayers = [...currentLayers];
      const [item] = nextLayers.splice(idx, 1);
      nextLayers.splice(targetIdx, 0, item);
      const next: EditState = { ...editStateRef.current, textLayers: nextLayers };
      editStateRef.current = next;
      setEditState(next);
      updateTextOverlayLayout();
    },
    [updateTextOverlayLayout]
  );

  const handleDeleteTextLayer = useCallback(
    (layerId: string) => {
      const currentLayers = editStateRef.current.textLayers || [];
      const idx = currentLayers.findIndex((l) => l.id === layerId);
      if (idx < 0) return;
      const nextLayers = currentLayers.filter((l) => l.id !== layerId);
      const next: EditState = { ...editStateRef.current, textLayers: nextLayers };
      editStateRef.current = next;
      setEditState(next);
      if (selectedTextIdRef.current === layerId) {
        const nextSelected =
          nextLayers[Math.min(idx, nextLayers.length - 1)]?.id || null;
        selectedTextIdRef.current = nextSelected;
        setSelectedTextId(nextSelected);
      }
      updateTextOverlayLayout();
    },
    [updateTextOverlayLayout]
  );

  const onTextPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const img = originalImageRef.current;
      const canvas = textOverlayRef.current;
      if (
        !img ||
        !canvas ||
        activeOverlayToolRef.current !== 'text' ||
        !showTextRef.current ||
        isComparingOriginalRef.current ||
        isShowingOriginalImgRef.current
      ) {
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dispRect = getDisplayedCanvasRect();
      const tx = buildMaskTransformContext(
        getSourceWidth(img),
        getSourceHeight(img),
        dispRect,
        editStateRef.current,
        true
      );
      if (!tx) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const layers = editStateRef.current.textLayers || [];

      // Upgrade to 2-finger pinch & rotate if a second finger arrives while interacting
      if (textPointersRef.current.size === 1 && textGestureRef.current) {
        textPointersRef.current.set(e.pointerId, { x: px, y: py });
        const targetLayer = layers.find((l) => l.id === textGestureRef.current!.layerId);
        if (targetLayer) {
          e.stopPropagation();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          const pts = Array.from(textPointersRef.current.values());
          const dx = pts[1].x - pts[0].x;
          const dy = pts[1].y - pts[0].y;
          textGestureRef.current = {
            kind: 'pinch',
            layerId: targetLayer.id,
            startDist: Math.max(12, Math.hypot(dx, dy)),
            startAngleRad: Math.atan2(dy, dx),
            startMidPx: {
              x: (pts[0].x + pts[1].x) * 0.5,
              y: (pts[0].y + pts[1].y) * 0.5,
            },
            origFontSize: targetLayer.fontSize,
            origRotation: targetLayer.rotation,
            origX: targetLayer.x,
            origY: targetLayer.y,
            tx,
            moved: true,
          };
          return;
        }
      }

      const textMods = textModsRef.current;
      if (!textMods) {
        void loadTextModules()
          .then((mods) => {
            textModsRef.current = mods;
          })
          .catch(() => undefined);
        return;
      }

      const curSelected = selectedTextIdRef.current
        ? layers.find((l) => l.id === selectedTextIdRef.current) || null
        : null;

      // 1. Check selected layer's corner resize/rotate handle first
      if (curSelected && textMods.renderer.hitTestTextCornerHandle(ctx, px, py, curSelected, tx)) {
        const handleInfo = textMods.renderer.getTextCornerHandlePosition(ctx, curSelected, tx);
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        textPointersRef.current.clear();
        textPointersRef.current.set(e.pointerId, { x: px, y: py });
        textGestureRef.current = {
          kind: 'corner',
          layerId: curSelected.id,
          centerPx: { x: handleInfo.centerX, y: handleInfo.centerY },
          startDist: Math.max(12, Math.hypot(px - handleInfo.centerX, py - handleInfo.centerY)),
          startAngleRad: Math.atan2(py - handleInfo.centerY, px - handleInfo.centerX),
          origFontSize: curSelected.fontSize,
          origRotation: curSelected.rotation,
          moved: false,
        };
        return;
      }

      // 2. Check hitting any visible text layer body (topmost down)
      const hitLayer = textMods.renderer.hitTestTextLayerBody(ctx, px, py, layers, tx);
      if (hitLayer) {
        e.stopPropagation();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        const wasAlreadySelected = selectedTextIdRef.current === hitLayer.id;
        selectedTextIdRef.current = hitLayer.id;
        setSelectedTextId(hitLayer.id);
        updateTextOverlayLayout();

        textPointersRef.current.clear();
        textPointersRef.current.set(e.pointerId, { x: px, y: py });
        textGestureRef.current = {
          kind: 'move',
          layerId: hitLayer.id,
          wasAlreadySelected,
          startPx: { x: px, y: py },
          startUv: overlayPxToSourceUv(px, py, tx),
          origX: hitLayer.x,
          origY: hitLayer.y,
          moved: false,
        };
      }
      // 3. Empty background tap/drag: allow stage pan/zoom handlers to run untouched
    },
    [getDisplayedCanvasRect, updateTextOverlayLayout]
  );

  const onTextPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const gesture = textGestureRef.current;
      const img = originalImageRef.current;
      const canvas = textOverlayRef.current;
      if (!gesture || !img || !canvas) return;

      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      if (textPointersRef.current.has(e.pointerId)) {
        textPointersRef.current.set(e.pointerId, { x: px, y: py });
      }

      const unwrapDeltaDeg = (deltaRad: number) => {
        let deg = (deltaRad * 180) / Math.PI;
        while (deg > 180) deg -= 360;
        while (deg < -180) deg += 360;
        return deg;
      };

      if (gesture.kind === 'pinch') {
        const pts = Array.from(textPointersRef.current.values());
        if (pts.length < 2) return;
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const curDist = Math.max(12, Math.hypot(dx, dy));
        const curAngle = Math.atan2(dy, dx);
        const curMid = {
          x: (pts[0].x + pts[1].x) * 0.5,
          y: (pts[0].y + pts[1].y) * 0.5,
        };
        const scaleRatio = curDist / gesture.startDist;
        const nextFontSize = Math.max(
          TEXT_LIMITS.minFontSize,
          Math.min(TEXT_LIMITS.maxFontSize, gesture.origFontSize * scaleRatio)
        );
        const nextRotation = gesture.origRotation + unwrapDeltaDeg(curAngle - gesture.startAngleRad);
        const uv0 = overlayPxToSourceUv(gesture.startMidPx.x, gesture.startMidPx.y, gesture.tx);
        const uv1 = overlayPxToSourceUv(curMid.x, curMid.y, gesture.tx);
        const nextX = Math.max(-0.25, Math.min(1.25, gesture.origX + (uv1.u - uv0.u)));
        const nextY = Math.max(-0.25, Math.min(1.25, gesture.origY + (uv1.v - uv0.v)));

        patchTextLayer(
          gesture.layerId,
          { fontSize: nextFontSize, rotation: nextRotation, x: nextX, y: nextY },
          false
        );
        return;
      }

      if (gesture.kind === 'corner') {
        const curDist = Math.max(
          12,
          Math.hypot(px - gesture.centerPx.x, py - gesture.centerPx.y)
        );
        const curAngle = Math.atan2(py - gesture.centerPx.y, px - gesture.centerPx.x);
        if (Math.abs(curDist - gesture.startDist) > 2 || Math.abs(curAngle - gesture.startAngleRad) > 0.015) {
          gesture.moved = true;
        }
        const scaleRatio = curDist / gesture.startDist;
        const nextFontSize = Math.max(
          TEXT_LIMITS.minFontSize,
          Math.min(TEXT_LIMITS.maxFontSize, gesture.origFontSize * scaleRatio)
        );
        const nextRotation = gesture.origRotation + unwrapDeltaDeg(curAngle - gesture.startAngleRad);
        patchTextLayer(
          gesture.layerId,
          { fontSize: nextFontSize, rotation: nextRotation },
          false
        );
        return;
      }

      if (gesture.kind === 'move') {
        if (Math.hypot(px - gesture.startPx.x, py - gesture.startPx.y) > 4) {
          gesture.moved = true;
        }
        if (!gesture.moved) return;
        const dispRect = getDisplayedCanvasRect();
        const tx = buildMaskTransformContext(
          getSourceWidth(img),
          getSourceHeight(img),
          dispRect,
          editStateRef.current,
          true
        );
        if (!tx) return;
        const curUv = overlayPxToSourceUv(px, py, tx);
        const nextX = Math.max(-0.25, Math.min(1.25, gesture.origX + (curUv.u - gesture.startUv.u)));
        const nextY = Math.max(-0.25, Math.min(1.25, gesture.origY + (curUv.v - gesture.startUv.v)));
        patchTextLayer(gesture.layerId, { x: nextX, y: nextY }, false);
      }
    },
    [getDisplayedCanvasRect, patchTextLayer]
  );

  const onTextPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      textPointersRef.current.delete(e.pointerId);
      const gesture = textGestureRef.current;
      if (!gesture) return;

      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (gesture.kind === 'pinch') {
        if (textPointersRef.current.size === 0) {
          textGestureRef.current = null;
        }
        return;
      }

      textGestureRef.current = null;

      if (gesture.moved) {
        return;
      }

      // Clean tap (no drag): open keyboard editor on tapping selected text, placeholder, or double-tapping
      if (gesture.kind === 'move') {
        const now = Date.now();
        const isDoubleTap =
          lastTextTapRef.current.layerId === gesture.layerId &&
          now - lastTextTapRef.current.time < 340;
        lastTextTapRef.current = { time: now, layerId: gesture.layerId };
        const tappedLayer = (editStateRef.current.textLayers || []).find(
          (l) => l.id === gesture.layerId
        );
        if (
          tappedLayer &&
          (gesture.wasAlreadySelected || isDoubleTap || tappedLayer.text === 'Tap to edit')
        ) {
          openTextEditorForLayer(tappedLayer.id);
        }
      }
    },
    [openTextEditorForLayer]
  );

  // ---- Perspective Fix & Guided Upright handlers (committed as 1 Undo step via Geometry Apply) ----
  const handleRunAutoUpright = useCallback(
    (mode: PerspectiveUprightMode) => {
      const { previewSourceCanvas } = getOffscreenCanvases();
      const curPersp = editStateRef.current.perspective || createDefaultPerspective();

      if (mode === 'off') {
        guidedUprightActiveRef.current = false;
        setGuidedUprightActive(false);
        guidedActiveLineIndexRef.current = -1;
        setGuidedActiveLineIndex(-1);
        const resetPersp = {
          ...createDefaultPerspective(),
          constrainCrop: curPersp.constrainCrop,
          uprightMode: 'off' as PerspectiveUprightMode,
        };
        const next: EditState = { ...editStateRef.current, perspective: resetPersp };
        editStateRef.current = next;
        setEditState(next);
        renderPreviewNow(false);
        showToast('Perspective reset', 1400);
        return;
      }

      if (!previewSourceCanvas || !previewSourceCanvas.width || !previewSourceCanvas.height) return;
      const requestedAnalysisMode: 'auto' | 'level' | 'vertical' | 'full' =
        mode === 'level' || mode === 'vertical' || mode === 'full' ? mode : 'auto';
      const analysis = analyzeAutoUprightFromCanvas(
        previewSourceCanvas,
        editStateRef.current.rotation,
        requestedAnalysisMode
      );

      const nextVertical = analysis.vertical;
      const nextHorizontal = analysis.horizontal;
      const nextRotate = analysis.rotate;
      let resolvedToast = 'Auto Upright applied';

      if (mode === 'level') {
        resolvedToast =
          Math.abs(nextRotate) >= 0.2 ? 'Horizon leveled' : 'Horizon already level';
      } else if (mode === 'vertical') {
        resolvedToast =
          Math.abs(nextVertical) >= 1 ? 'Vertical lines aligned' : 'No converging verticals found';
      } else if (mode === 'full') {
        resolvedToast = 'Full upright correction applied';
      } else {
        if (Math.abs(nextVertical) < 1 && Math.abs(nextHorizontal) < 1 && Math.abs(nextRotate) < 0.2) {
          resolvedToast = 'Photo lines already balanced';
        } else if (Math.abs(nextVertical) < 1 && Math.abs(nextHorizontal) < 1) {
          resolvedToast = 'Auto Upright leveled horizon';
        } else if (Math.abs(nextHorizontal) < 1) {
          resolvedToast = 'Auto Upright fixed verticals';
        } else {
          resolvedToast = 'Auto Upright applied';
        }
      }

      guidedUprightActiveRef.current = false;
      setGuidedUprightActive(false);

      const nextPersp = sanitizePerspective({
        ...curPersp,
        uprightMode: mode,
        vertical: nextVertical,
        horizontal: nextHorizontal,
        rotate: nextRotate,
      });
      const next: EditState = { ...editStateRef.current, perspective: nextPersp };
      editStateRef.current = next;
      setEditState(next);
      renderPreviewNow(false);
      showToast(resolvedToast, 1600);
    },
    [getOffscreenCanvases, renderPreviewNow, showToast]
  );

  const onPerspectivePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!guidedUprightActiveRef.current) return;
      const img = originalImageRef.current;
      const canvas = perspectiveOverlayRef.current;
      if (!img || !canvas) return;

      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dispRect = getDisplayedCanvasRect();
      const tx = buildMaskTransformContext(
        getSourceWidth(img),
        getSourceHeight(img),
        dispRect,
        editStateRef.current,
        false
      );
      if (!tx) return;

      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const curPersp = editStateRef.current.perspective || createDefaultPerspective();
      const lines = curPersp.guidedLines || [];

      // 1. Check endpoint handle hits first
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const g = lines[i];
        const p1 = orientedUvToOverlayPx(g.x1, g.y1, tx);
        const p2 = orientedUvToOverlayPx(g.x2, g.y2, tx);
        if (Math.hypot(px - p1.x, py - p1.y) <= GUIDE_HANDLE_HIT_RADIUS) {
          guidedActiveLineIndexRef.current = i;
          setGuidedActiveLineIndex(i);
          perspectiveDragRef.current = { kind: 'p1', index: i };
          updatePerspectiveOverlayLayout();
          return;
        }
        if (Math.hypot(px - p2.x, py - p2.y) <= GUIDE_HANDLE_HIT_RADIUS) {
          guidedActiveLineIndexRef.current = i;
          setGuidedActiveLineIndex(i);
          perspectiveDragRef.current = { kind: 'p2', index: i };
          updatePerspectiveOverlayLayout();
          return;
        }
      }

      const uv = overlayPxToOrientedUv(px, py, tx);

      // 2. Check dragging an existing line segment body
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const g = lines[i];
        const p1 = orientedUvToOverlayPx(g.x1, g.y1, tx);
        const p2 = orientedUvToOverlayPx(g.x2, g.y2, tx);
        if (distPointToSegment(px, py, p1.x, p1.y, p2.x, p2.y) <= 16) {
          guidedActiveLineIndexRef.current = i;
          setGuidedActiveLineIndex(i);
          perspectiveDragRef.current = {
            kind: 'move',
            index: i,
            startUx: uv.ou,
            startUy: uv.ov,
            origX1: g.x1,
            origY1: g.y1,
            origX2: g.x2,
            origY2: g.y2,
          };
          updatePerspectiveOverlayLayout();
          return;
        }
      }

      // 3. Otherwise draw a new guide line (up to 4)
      if (lines.length >= 4) {
        showToast('Maximum 4 guide lines reached — drag endpoints or tap Clear', 1900);
        return;
      }

      const newGuide: PerspectiveGuideLine = {
        id: generateId('guide'),
        x1: uv.ou,
        y1: uv.ov,
        x2: uv.ou,
        y2: uv.ov,
      };
      const nextLines = [...lines, newGuide];
      const nextIndex = nextLines.length - 1;
      guidedActiveLineIndexRef.current = nextIndex;
      setGuidedActiveLineIndex(nextIndex);
      perspectiveDragRef.current = {
        kind: 'new',
        guideId: newGuide.id,
        startUx: uv.ou,
        startUy: uv.ov,
      };
      const nextPersp: PerspectiveState = {
        ...curPersp,
        guidedLines: nextLines,
      };
      const next: EditState = { ...editStateRef.current, perspective: nextPersp };
      editStateRef.current = next;
      setEditState(next);
      updatePerspectiveOverlayLayout();
    },
    [getDisplayedCanvasRect, showToast, updatePerspectiveOverlayLayout]
  );

  const onPerspectivePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = perspectiveDragRef.current;
      if (!drag) return;
      const img = originalImageRef.current;
      const canvas = perspectiveOverlayRef.current;
      if (!img || !canvas) return;

      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const dispRect = getDisplayedCanvasRect();
      const tx = buildMaskTransformContext(
        getSourceWidth(img),
        getSourceHeight(img),
        dispRect,
        editStateRef.current,
        false
      );
      if (!tx) return;

      const uv = overlayPxToOrientedUv(px, py, tx);
      const curPersp = editStateRef.current.perspective || createDefaultPerspective();
      const lines = [...(curPersp.guidedLines || [])];

      if (drag.kind === 'new') {
        const idx = lines.findIndex((g) => g.id === drag.guideId);
        if (idx >= 0) {
          lines[idx] = { ...lines[idx], x2: uv.ou, y2: uv.ov };
        }
      } else if (drag.kind === 'p1' && lines[drag.index]) {
        lines[drag.index] = { ...lines[drag.index], x1: uv.ou, y1: uv.ov };
      } else if (drag.kind === 'p2' && lines[drag.index]) {
        lines[drag.index] = { ...lines[drag.index], x2: uv.ou, y2: uv.ov };
      } else if (drag.kind === 'move' && lines[drag.index]) {
        const dux = uv.ou - drag.startUx;
        const duy = uv.ov - drag.startUy;
        lines[drag.index] = {
          ...lines[drag.index],
          x1: Math.max(0, Math.min(1, drag.origX1 + dux)),
          y1: Math.max(0, Math.min(1, drag.origY1 + duy)),
          x2: Math.max(0, Math.min(1, drag.origX2 + dux)),
          y2: Math.max(0, Math.min(1, drag.origY2 + duy)),
        };
      }

      const oriented = getOrientedDimensions(
        getSourceWidth(img),
        getSourceHeight(img),
        editStateRef.current.rotation
      );
      const updatedBase: PerspectiveState = {
        ...curPersp,
        guidedLines: lines,
      };
      let nextPersp: PerspectiveState = updatedBase;
      if (lines.length >= 2) {
        const solved = solvePerspectiveFromGuideLines(oriented.width, oriented.height, lines);
        nextPersp = sanitizePerspective({
          ...updatedBase,
          uprightMode: 'guided',
          vertical: solved.vertical,
          horizontal: solved.horizontal,
          rotate: solved.rotate,
        });
      }

      const next: EditState = { ...editStateRef.current, perspective: nextPersp };
      editStateRef.current = next;
      setEditState(next);
      if (lines.length >= 2) {
        schedulePreviewRender(true);
      } else {
        updatePerspectiveOverlayLayout();
      }
    },
    [getDisplayedCanvasRect, schedulePreviewRender, updatePerspectiveOverlayLayout]
  );

  const onPerspectivePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = perspectiveDragRef.current;
      if (!drag) return;
      perspectiveDragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const img = originalImageRef.current;
      const curPersp = editStateRef.current.perspective || createDefaultPerspective();
      let lines = [...(curPersp.guidedLines || [])];

      if (drag.kind === 'new') {
        const idx = lines.findIndex((g) => g.id === drag.guideId);
        if (idx >= 0) {
          const g = lines[idx];
          if (Math.hypot(g.x2 - g.x1, g.y2 - g.y1) < 0.025) {
            lines = lines.filter((_, i) => i !== idx);
            guidedActiveLineIndexRef.current = lines.length - 1;
            setGuidedActiveLineIndex(lines.length - 1);
          }
        }
      }

      if (img && lines.length >= 2) {
        const oriented = getOrientedDimensions(
          getSourceWidth(img),
          getSourceHeight(img),
          editStateRef.current.rotation
        );
        const solved = solvePerspectiveFromGuideLines(oriented.width, oriented.height, lines);
        const nextPersp = sanitizePerspective({
          ...curPersp,
          uprightMode: 'guided',
          guidedLines: lines,
          vertical: solved.vertical,
          horizontal: solved.horizontal,
          rotate: solved.rotate,
        });
        const next: EditState = { ...editStateRef.current, perspective: nextPersp };
        editStateRef.current = next;
        setEditState(next);
        renderPreviewNow(false);
      } else {
        const nextPersp: PerspectiveState = { ...curPersp, guidedLines: lines };
        const next: EditState = { ...editStateRef.current, perspective: nextPersp };
        editStateRef.current = next;
        setEditState(next);
        updatePerspectiveOverlayLayout();
      }
    },
    [renderPreviewNow, updatePerspectiveOverlayLayout]
  );

  // ---- Quick Actions & Top Bar Auto Enhance (1 Undo step each) ----
  const getQuickSampleBuffer = useCallback(() => {
    const { wbSampleCanvas } = getOffscreenCanvases();
    if (!wbSampleCanvas.width || !wbSampleCanvas.height) return null;
    try {
      const ctx = wbSampleCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      const imgData = ctx.getImageData(0, 0, wbSampleCanvas.width, wbSampleCanvas.height);
      return {
        width: wbSampleCanvas.width,
        height: wbSampleCanvas.height,
        data: imgData.data,
      };
    } catch {
      return null;
    }
  }, [getOffscreenCanvases]);

  const handleApplyQuickAction = useCallback(
    (actionId: QuickActionId) => {
      if (!originalImageRef.current) return;
      commitAllDirtyPendingTools({ silent: true, clearOverlay: false });

      const baseState =
        activeQuickActionIdRef.current && quickBaseStateRef.current
          ? quickBaseStateRef.current
          : cloneEditState(editStateRef.current);
      const sample = actionId === 'auto_enhance' ? getQuickSampleBuffer() : null;
      const targetState = computeQuickActionTargetState(baseState, actionId, sample);

      quickBaseStateRef.current = baseState;
      quickTargetStateRef.current = targetState;
      activeQuickActionIdRef.current = actionId;
      setActiveQuickActionId(actionId);

      const next = blendQuickActionState(
        baseState,
        targetState,
        quickIntensityRef.current,
        actionId
      );
      editStateRef.current = next;
      setEditState(next);
      syncPendingBaselinesFromState(next);
      renderPreviewNow(false);

      const def = getQuickActionDef(actionId);
      isQuickCommitRef.current = true;
      commitHistoryStep(`Quick: ${def.name}`, next);
      showToast(`${def.name} applied`, 1500);
    },
    [
      commitAllDirtyPendingTools,
      commitHistoryStep,
      getQuickSampleBuffer,
      renderPreviewNow,
      showToast,
      syncPendingBaselinesFromState,
    ]
  );

  const handleQuickIntensityInput = useCallback(
    (val: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(val)));
      quickIntensityRef.current = clamped;
      setQuickIntensity(clamped);

      const actionId = activeQuickActionIdRef.current;
      const baseState = quickBaseStateRef.current;
      const targetState = quickTargetStateRef.current;
      if (!actionId || !baseState || !targetState) return;

      const next = blendQuickActionState(baseState, targetState, clamped, actionId);
      editStateRef.current = next;
      setEditState(next);
      syncPendingBaselinesFromState(next);
      schedulePreviewRender(true);
    },
    [schedulePreviewRender, syncPendingBaselinesFromState]
  );

  const handleQuickIntensityCommit = useCallback(() => {
    const actionId = activeQuickActionIdRef.current;
    if (!actionId) return;
    renderPreviewNow(false);
    const def = getQuickActionDef(actionId);
    isQuickCommitRef.current = true;
    commitHistoryStep(
      `Quick: ${def.name} (${quickIntensityRef.current}%)`,
      editStateRef.current
    );
  }, [commitHistoryStep, renderPreviewNow]);

  const handleQuickRevert = useCallback(() => {
    if (!originalImageRef.current || !quickBaseStateRef.current) return;
    commitAllDirtyPendingTools({ silent: true, clearOverlay: false });
    const next = cloneEditState(quickBaseStateRef.current);

    activeQuickActionIdRef.current = null;
    setActiveQuickActionId(null);
    quickIntensityRef.current = DEFAULT_QUICK_INTENSITY;
    setQuickIntensity(DEFAULT_QUICK_INTENSITY);
    quickBaseStateRef.current = null;
    quickTargetStateRef.current = null;

    editStateRef.current = next;
    setEditState(next);
    syncPendingBaselinesFromState(next);
    renderPreviewNow(false);
    commitHistoryStep('Revert Quick Action', next);
    showToast('Quick action reverted', 1500);
  }, [
    commitAllDirtyPendingTools,
    commitHistoryStep,
    renderPreviewNow,
    showToast,
    syncPendingBaselinesFromState,
  ]);

  // ---- Crop pointer drag handling ----
  const onCropPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const target = (e.target as HTMLElement).closest('[data-drag-mode]') as HTMLElement | null;
      const mode = target?.dataset.dragMode;
      if (!mode) return;
      const rect = getDisplayedCanvasRect();
      if (rect.width < 10 || rect.height < 10) return;

      e.stopPropagation();
      e.preventDefault();
      try {
        cropOverlayRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      cropDragRef.current = {
        mode,
        startX: e.clientX,
        startY: e.clientY,
        rectW: rect.width,
        rectH: rect.height,
        startCrop: { ...editStateRef.current.crop },
      };

      const onMove = (ev: PointerEvent) => {
        const drag = cropDragRef.current;
        const img = originalImageRef.current;
        if (!drag || !img) return;
        const dx = (ev.clientX - drag.startX) / drag.rectW;
        const dy = (ev.clientY - drag.startY) / drag.rectH;
        const origW = getSourceWidth(img);
        const origH = getSourceHeight(img);
        let nextCrop: CropState;
        if (drag.mode === 'move') {
          nextCrop = {
            ...drag.startCrop,
            x: Math.max(0, Math.min(1 - drag.startCrop.width, drag.startCrop.x + dx)),
            y: Math.max(0, Math.min(1 - drag.startCrop.height, drag.startCrop.y + dy)),
          };
        } else {
          nextCrop = resizeCropRect(
            drag.mode,
            drag.startCrop,
            dx,
            dy,
            origW,
            origH,
            editStateRef.current.rotation
          );
        }
        const next: EditState = { ...editStateRef.current, crop: nextCrop };
        editStateRef.current = next;
        setEditState(next);
        updateCropOverlayLayout();
        refreshHistogramAndClipping(false);
      };

      const onUp = () => {
        cropDragRef.current = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        refreshHistogramAndClipping(true);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [getDisplayedCanvasRect, refreshHistogramAndClipping, updateCropOverlayLayout]
  );

  // ---- Stage Pan / Pinch / Wheel / Double-tap Zoom ----
  const resetZoomToFit = useCallback(() => {
    zoomModeRef.current = 'fit';
    zoomScaleRef.current = originalImageRef.current ? getZoomFitAndFillScales().fitScale : 1;
    zoomPanRef.current = { x: 0, y: 0 };
    clearZoomDetailTile();
    applyZoomTransform();
    syncZoomIndicatorState();
  }, [applyZoomTransform, clearZoomDetailTile, getZoomFitAndFillScales, syncZoomIndicatorState]);

  const setZoomCustomScale = useCallback(
    (nextScale: number, opts: { focalX?: number; focalY?: number; fromSlider?: boolean } = {}) => {
      if (!originalImageRef.current) return;
      const minA = ZOOM_INPUT_MIN_PCT / 100;
      const maxA = ZOOM_INPUT_MAX_PCT / 100;
      const clampedScale = Math.max(minA, Math.min(maxA, nextScale));
      const prevScale = getEffectiveZoomScale();
      const ratio = clampedScale / Math.max(1e-5, prevScale);

      zoomModeRef.current = 'custom';
      if (typeof opts.focalX === 'number' && typeof opts.focalY === 'number') {
        zoomPanRef.current = {
          x: opts.focalX - (opts.focalX - zoomPanRef.current.x) * ratio,
          y: opts.focalY - (opts.focalY - zoomPanRef.current.y) * ratio,
        };
      } else {
        zoomPanRef.current = {
          x: zoomPanRef.current.x * ratio,
          y: zoomPanRef.current.y * ratio,
        };
      }
      zoomScaleRef.current = clampedScale;
      applyZoomTransform();
      syncZoomIndicatorState();
      scheduleZoomDetailRender({ delayMs: opts.fromSlider ? 90 : 45 });
    },
    [applyZoomTransform, getEffectiveZoomScale, scheduleZoomDetailRender, syncZoomIndicatorState]
  );

  const onStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!originalImageRef.current || isWbEyedropperActiveRef.current) return;
      if (cropDragRef.current || maskDragRef.current || spotDragRef.current) return;
      stagePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (stagePointersRef.current.size === 2) {
        panGestureRef.current = null;
        const pts = Array.from(stagePointersRef.current.values());
        const dist = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        pinchGestureRef.current = {
          startDist: dist,
          startScale: getEffectiveZoomScale(),
          startMidX: midX,
          startMidY: midY,
          startPanX: zoomPanRef.current.x,
          startPanY: zoomPanRef.current.y,
        };
        return;
      }

      if (stagePointersRef.current.size === 1) {
        const now = Date.now();
        const last = lastStageTapRef.current;
        if (
          now - last.time < 320 &&
          Math.hypot(e.clientX - last.x, e.clientY - last.y) < 32
        ) {
          if (stageTapTimerRef.current !== null) {
            window.clearTimeout(stageTapTimerRef.current);
            stageTapTimerRef.current = null;
          }
          stageTapDownRef.current = null;
          lastStageTapRef.current = { time: 0, x: 0, y: 0 };
          const { fitScale, wrapW, wrapH } = getZoomFitAndFillScales();
          const curScale = getEffectiveZoomScale();
          if (zoomModeRef.current === 'fit' || Math.abs(curScale - fitScale) < 0.008) {
            const wrapRect = canvasWrapperRef.current?.getBoundingClientRect();
            const focalX = wrapRect ? e.clientX - wrapRect.left - wrapW * 0.5 : 0;
            const focalY = wrapRect ? e.clientY - wrapRect.top - wrapH * 0.5 : 0;
            setZoomCustomScale(1.0, { focalX, focalY });
          } else {
            resetZoomToFit();
          }
          return;
        }
        lastStageTapRef.current = { time: now, x: e.clientX, y: e.clientY };

        const targetEl = e.target as HTMLElement | null;
        const isCanvasSurfaceTap =
          targetEl === stageRef.current ||
          targetEl === canvasWrapperRef.current ||
          targetEl === editorCanvasRef.current ||
          targetEl === originalCompareImgRef.current;
        stageTapDownRef.current = {
          pointerId: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          time: now,
          eligible: isCanvasSurfaceTap,
        };

        if (zoomModeRef.current !== 'fit') {
          panGestureRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            startPanX: zoomPanRef.current.x,
            startPanY: zoomPanRef.current.y,
          };
          canvasWrapperRef.current?.classList.add('is-panning');
        }
      } else {
        stageTapDownRef.current = null;
      }
    },
    [getEffectiveZoomScale, getZoomFitAndFillScales, resetZoomToFit, setZoomCustomScale]
  );

  const onStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!stagePointersRef.current.has(e.pointerId)) return;
      stagePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (
        stageTapDownRef.current &&
        stageTapDownRef.current.pointerId === e.pointerId &&
        Math.hypot(e.clientX - stageTapDownRef.current.x, e.clientY - stageTapDownRef.current.y) > 8
      ) {
        stageTapDownRef.current.eligible = false;
      }

      if (stagePointersRef.current.size === 2 && pinchGestureRef.current) {
        const pts = Array.from(stagePointersRef.current.values());
        const dist = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const pinch = pinchGestureRef.current;
        const nextScale = pinch.startScale * (dist / pinch.startDist);
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        const wrapRect = canvasWrapperRef.current?.getBoundingClientRect();
        const wrapW = canvasWrapperRef.current?.clientWidth || 320;
        const wrapH = canvasWrapperRef.current?.clientHeight || 320;
        const focalX = wrapRect ? midX - wrapRect.left - wrapW * 0.5 : 0;
        const focalY = wrapRect ? midY - wrapRect.top - wrapH * 0.5 : 0;
        setZoomCustomScale(nextScale, { focalX, focalY, fromSlider: true });
        return;
      }

      const pan = panGestureRef.current;
      if (pan && pan.pointerId === e.pointerId && zoomModeRef.current !== 'fit') {
        zoomPanRef.current = {
          x: pan.startPanX + (e.clientX - pan.startX),
          y: pan.startPanY + (e.clientY - pan.startY),
        };
        applyZoomTransform();
        scheduleZoomDetailRender({ delayMs: 80, fastPreview: true });
      }
    },
    [applyZoomTransform, scheduleZoomDetailRender, setZoomCustomScale]
  );

  const onStagePointerUp = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      stagePointersRef.current.delete(e.pointerId);
      if (stagePointersRef.current.size < 2) {
        pinchGestureRef.current = null;
      }
      if (panGestureRef.current?.pointerId === e.pointerId) {
        panGestureRef.current = null;
        canvasWrapperRef.current?.classList.remove('is-panning');
        if (isHighDetailTileNeeded()) {
          scheduleZoomDetailRender({ delayMs: 40 });
        }
      }

      // Clean single tap in Focus Mode exits Focus Mode; on phones normal view it toggles panel visibility
      const tap = stageTapDownRef.current;
      if (
        tap &&
        tap.pointerId === e.pointerId &&
        tap.eligible &&
        (isMaximizedRef.current || viewportTierRef.current === 'phone') &&
        Date.now() - tap.time < 280 &&
        Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8
      ) {
        stageTapDownRef.current = null;
        if (stageTapTimerRef.current !== null) {
          window.clearTimeout(stageTapTimerRef.current);
        }
        const wasMaximized = isMaximizedRef.current;
        stageTapTimerRef.current = window.setTimeout(() => {
          stageTapTimerRef.current = null;
          if (wasMaximized) {
            setIsMaximized(false);
          } else {
            setPhonePanelHidden((prev) => !prev);
          }
        }, 230);
      } else if (tap && tap.pointerId === e.pointerId) {
        stageTapDownRef.current = null;
      }
    },
    [isHighDetailTileNeeded, scheduleZoomDetailRender]
  );

  const onStageWheel = useCallback(
    (e: React.WheelEvent<HTMLElement>) => {
      if (!originalImageRef.current || isWbEyedropperActiveRef.current) return;
      const curScale = getEffectiveZoomScale();
      const factor = Math.exp(-e.deltaY * 0.0025);
      const nextScale = curScale * factor;
      const wrapRect = canvasWrapperRef.current?.getBoundingClientRect();
      const wrapW = canvasWrapperRef.current?.clientWidth || 320;
      const wrapH = canvasWrapperRef.current?.clientHeight || 320;
      const focalX = wrapRect ? e.clientX - wrapRect.left - wrapW * 0.5 : 0;
      const focalY = wrapRect ? e.clientY - wrapRect.top - wrapH * 0.5 : 0;
      setZoomCustomScale(nextScale, { focalX, focalY });
    },
    [getEffectiveZoomScale, setZoomCustomScale]
  );

  // ---- Copy & Paste Edits ----
  const handleConfirmCopyEdits = useCallback(
    (groups: CopyGroupKey[]) => {
      commitAllDirtyPendingTools({ silent: true, clearOverlay: false });
      const payload = buildCopyEditsPayload(editStateRef.current, groups);
      setCopiedEdits(payload);
      setCopyEditsOpen(false);
      showToast(`Copied ${groups.length} edit group${groups.length === 1 ? '' : 's'}`, 1800);
    },
    [commitAllDirtyPendingTools, showToast]
  );

  const handlePasteEditsInEditor = useCallback(() => {
    if (!copiedEdits || !originalImageRef.current) return;
    commitAllDirtyPendingTools({ silent: true, clearOverlay: false });
    const next = applyCopiedEditsToState(editStateRef.current, copiedEdits);
    editStateRef.current = next;
    setEditState(next);
    syncPendingBaselinesFromState(next);
    setEditorMenuOpen(false);
    renderPreviewNow(false);
    commitHistoryStep('Paste edits', next);
    if (isRetouchActive(next.retouch) && !next.retouch.manualMode) {
      void triggerRetouchFaceDetect(false);
    }
    showToast('Edits pasted', 1600);
  }, [
    commitAllDirtyPendingTools,
    commitHistoryStep,
    copiedEdits,
    renderPreviewNow,
    showToast,
    syncPendingBaselinesFromState,
    triggerRetouchFaceDetect,
  ]);

  // ---- Reset All Adjustments ----
  const handleResetAll = useCallback(() => {
    if (!originalImageRef.current) return;
    const next = createDefaultEditState();
    next.grainSeed = editStateRef.current.grainSeed || generatePhotoGrainSeed();
    editStateRef.current = next;
    setEditState(next);
    selectedMaskIdRef.current = null;
    setSelectedMaskId(null);
    aiTapModeActiveRef.current = false;
    setAiTapModeActive(false);
    aiTapTargetMaskIdRef.current = null;
    setAiMaskError(null);
    setAiMaskWarning(null);
    selectedSpotIndexRef.current = -1;
    setSelectedSpotIndex(-1);
    selectedTextIdRef.current = null;
    setSelectedTextId(null);
    showTextRef.current = true;
    setShowText(true);
    lensBlurDragRef.current = null;
    lensBlurPointersRef.current.clear();
    lensBlurBrushCursorRef.current = null;
    retouchBrushDragRef.current = null;
    retouchBrushCursorRef.current = null;
    retouchTapBlemishModeRef.current = false;
    setRetouchTapBlemishMode(false);
    retouchHoldingBeforeRef.current = false;
    setRetouchHoldingBefore(false);
    activeOverlayToolRef.current = null;
    setActiveOverlayTool(null);
    guidedUprightActiveRef.current = false;
    setGuidedUprightActive(false);
    guidedActiveLineIndexRef.current = -1;
    setGuidedActiveLineIndex(-1);
    activeQuickActionIdRef.current = null;
    setActiveQuickActionId(null);
    quickIntensityRef.current = DEFAULT_QUICK_INTENSITY;
    setQuickIntensity(DEFAULT_QUICK_INTENSITY);
    quickBaseStateRef.current = null;
    quickTargetStateRef.current = null;
    syncPendingBaselinesFromState(next);
    renderPreviewNow(false);
    commitHistoryStep('Reset all edits', next);
    showToast('All edits reset', 1500);
  }, [commitHistoryStep, renderPreviewNow, showToast, syncPendingBaselinesFromState]);

  // Desktop keyboard shortcuts (Undo, Redo, Hold '\' for Before/After, Tab hide/show panels, 0-5 star rating)
  useEffect(() => {
    const isAnyModalOpen =
      settingsOpen ||
      copyEditsOpen ||
      savePresetOpen ||
      confirmModal.open ||
      textEditModal.open ||
      albumNameModal.open ||
      snapshotNameModal.open ||
      addToAlbumOpen ||
      batchExportModal.open ||
      batchEditsModal.open ||
      backupProgressModal.open ||
      Boolean(backupSavePrompt) ||
      psdWarning.open ||
      rawWarning.open ||
      onboardingOpen;

    const isTextEntryFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        return true;
      }
      if (target instanceof HTMLInputElement) {
        return !['range', 'button', 'checkbox', 'radio', 'color', 'submit'].includes(target.type);
      }
      return target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (shortcutsOpen && e.key === 'Escape') {
        e.preventDefault();
        setShortcutsOpen(false);
        return;
      }
      if (activeView !== 'editor' || isAnyModalOpen || shortcutsOpen || isTextEntryFocused(e.target)) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const keyLower = e.key.toLowerCase();

      if (mod && !e.altKey && keyLower === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && keyLower === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && keyLower === 'e') {
        e.preventDefault();
        if (activePhotoMetaRef.current && handleExportSinglePhotoRef.current) {
          void handleExportSinglePhotoRef.current();
        }
        return;
      }

      if (mod || e.altKey) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
        return;
      }

      if (e.shiftKey && (e.key === ')' || e.key === '0')) {
        e.preventDefault();
        void handleSetActivePhotoRating(0, { directSet: true });
        return;
      }

      if (e.key === '\\') {
        e.preventDefault();
        if (!e.repeat && originalImageRef.current && !isComparingOriginalRef.current) {
          isComparingOriginalRef.current = true;
          setIsComparingOriginal(true);
          renderPreviewNow(false);
        }
        return;
      }

      if ((e.key === 'Tab' || keyLower === 'f') && !e.shiftKey) {
        e.preventDefault();
        handleToggleMaximize();
        return;
      }

      if (e.key === 'Enter' && !e.shiftKey) {
        if (
          e.target instanceof HTMLButtonElement ||
          e.target instanceof HTMLAnchorElement
        ) {
          return;
        }
        e.preventDefault();
        if (activeOverlayToolRef.current) {
          handleApplyToolSession(activeOverlayToolRef.current);
        } else if (viewportTierRef.current === 'phone') {
          if (phoneSheetStateRef.current !== 'collapsed') {
            handleApplyToolSession(activeTabRef.current);
          }
        } else {
          const focused = focusedDesktopToolRef.current;
          if (desktopOpenSectionsRef.current[focused]) {
            handleApplyToolSession(focused);
          }
        }
        return;
      }

      if (e.key === 'Escape') {
        if (isMaximizedRef.current) {
          e.preventDefault();
          setIsMaximized(false);
          return;
        }
        if (isWbEyedropperActiveRef.current) {
          e.preventDefault();
          setIsWbEyedropperActive(false);
          if (wbLoupeRef.current) wbLoupeRef.current.classList.add('is-hidden');
          return;
        }
        if (activeOverlayToolRef.current) {
          e.preventDefault();
          handleCancelPendingToolSession(activeOverlayToolRef.current);
          return;
        }
        if (viewportTierRef.current === 'phone' && phoneSheetStateRef.current !== 'collapsed') {
          e.preventDefault();
          phoneSheetStateRef.current = 'collapsed';
          setPhoneSheetState('collapsed');
          return;
        }
        const focused = focusedDesktopToolRef.current;
        if (viewportTierRef.current !== 'phone' && desktopOpenSectionsRef.current[focused]) {
          e.preventDefault();
          const next = { ...desktopOpenSectionsRef.current, [focused]: false };
          desktopOpenSectionsRef.current = next;
          setDesktopOpenSections(next);
          return;
        }
        return;
      }

      if (!e.shiftKey && e.key === '0') {
        e.preventDefault();
        resetZoomToFit();
        return;
      }

      if (!e.shiftKey && e.key >= '1' && e.key <= '5') {
        e.preventDefault();
        void handleSetActivePhotoRating(Number(e.key), { directSet: true });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === '\\' && isComparingOriginalRef.current) {
        isComparingOriginalRef.current = false;
        setIsComparingOriginal(false);
        renderPreviewNow(false);
      }
    };

    const onBlur = () => {
      if (isComparingOriginalRef.current) {
        isComparingOriginalRef.current = false;
        setIsComparingOriginal(false);
        renderPreviewNow(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    activeView,
    addToAlbumOpen,
    albumNameModal.open,
    backupProgressModal.open,
    backupSavePrompt,
    batchEditsModal.open,
    batchExportModal.open,
    confirmModal.open,
    copyEditsOpen,
    handleApplyToolSession,
    handleCancelPendingToolSession,
    handleRedo,
    handleSetActivePhotoRating,
    handleToggleMaximize,
    handleUndo,
    onboardingOpen,
    psdWarning.open,
    rawWarning.open,
    renderPreviewNow,
    resetZoomToFit,
    savePresetOpen,
    settingsOpen,
    shortcutsOpen,
    snapshotNameModal.open,
    textEditModal.open,
  ]);

  // ---- Single Photo Export ----
  const handleExportSinglePhoto = useCallback(async () => {
    setEditorMenuOpen(false);
    const meta = activePhotoMetaRef.current;
    const img = originalImageRef.current;
    const { previewSourceCanvas } = getOffscreenCanvases();
    if (!meta || !img) return;

    if (isWbEyedropperActiveRef.current) {
      setIsWbEyedropperActive(false);
    }
    commitAllDirtyPendingTools({ silent: true, clearOverlay: false });

    let requestedFormat: ExportFormat = settings.exportFormat || 'jpeg';
    let forcePsdSafeScale = false;
    const isRaw = Boolean(imageFormats && imageFormats.isRawFormat(meta.originalFormat));
    const origW = getSourceWidth(img);
    const origH = getSourceHeight(img);
    const estFullW = isRaw && !meta.rawPreviewOnly ? meta.rawFullWidth || origW * 2 : origW;
    const estFullH = isRaw && !meta.rawPreviewOnly ? meta.rawFullHeight || origH * 2 : origH;
    const oriented = getOrientedDimensions(estFullW, estFullH, editStateRef.current.rotation);
    const cropOutW = Math.max(1, Math.round(editStateRef.current.crop.width * oriented.width));
    const cropOutH = Math.max(1, Math.round(editStateRef.current.crop.height * oriented.height));
    const resolvedFmt = imageFormats
      ? imageFormats.resolveExportFormat(requestedFormat, meta.originalFormat)
      : requestedFormat;

    const psdCheck = await checkLargePsdWarning(cropOutW, cropOutH, resolvedFmt);
    if (psdCheck.needsWarning) {
      const choice = await openPsdWarningDialog(
        `${cropOutW} × ${cropOutH} px (${psdCheck.megapixels} MP) exceeds 50 MP. Exporting a full-size PSD may take extra memory.`
      );
      if (choice === 'cancel') return;
      if (choice === 'smaller') {
        requestedFormat = 'psd';
        forcePsdSafeScale = true;
      } else if (choice === 'jpeg') {
        requestedFormat = 'jpeg';
      }
    }

    const label = imageFormats
      ? imageFormats.getFormatLabel(imageFormats.resolveExportFormat(requestedFormat, meta.originalFormat))
      : 'JPEG';
    showToast(isRaw && !meta.rawPreviewOnly ? `Decoding full-res RAW for ${label}…` : `Exporting ${label}…`, 4000);
    await yieldToUiFrame();

    try {
      const fullRecord = meta.originalBlob ? meta : (await storageDb.getPhoto(meta.id)) || meta;
      const result = await renderRecordToExportBlob({
        record: fullRecord,
        editState: editStateRef.current,
        adjustmentEngine: getEngine(),
        previewSourceCanvas,
        fallbackPreviewDim: previewRefEdge,
        selectedFormat: requestedFormat,
        quality: settings.exportQuality,
        removeMetadata: settings.removeMetadata,
        forcePsdSafeScale,
        activeOriginalImage: img,
        activeCameraWhiteBalance: meta.cameraWhiteBalance,
      });
      const filename = buildExportFilename(result.actualFormat);
      triggerBrowserDownload(result.blob, filename);
      showToast(`Exported ${result.finalW} × ${result.finalH} ${result.actualFormat.toUpperCase()}`, 2600);
    } catch (err) {
      showErrorToast('Export failed', err);
    }
  }, [
    commitAllDirtyPendingTools,
    getEngine,
    getOffscreenCanvases,
    openPsdWarningDialog,
    previewRefEdge,
    settings.exportFormat,
    settings.exportQuality,
    settings.removeMetadata,
    showErrorToast,
    showToast,
  ]);

  // ---- Batch Actions (Paste, Reset, Export) ----
  const runBatchPhotoUpdate = useCallback(
    async (mode: 'paste' | 'reset', photosToProcess: PhotoRecord[]) => {
      batchCancelledRef.current = false;
      setBatchEditsModal({
        open: true,
        step: 'progress',
        progressTitle: mode === 'paste' ? 'Pasting Edits' : 'Resetting Edits',
        progressCurrent: 0,
        progressTotal: photosToProcess.length,
        progressName: '',
        summaryTitle: '',
        summarySubtitle: '',
        failedItems: [],
      });

      const failed: BatchFailureItem[] = [];
      let updatedCount = 0;
      const engine = getEngine();
      const previewRef = getTargetPreviewDimension(canvasWrapperRef.current, stageRef.current, engine);

      for (let i = 0; i < photosToProcess.length; i += 1) {
        if (batchCancelledRef.current) break;
        const summary = photosToProcess[i];
        setBatchEditsModal((prev) => ({
          ...prev,
          progressCurrent: i + 1,
          progressName: summary.name || `Photo ${i + 1}`,
        }));
        await yieldToUiFrame();

        try {
          const fullRecord = await storageDb.getPhoto(summary.id);
          if (!fullRecord || !fullRecord.originalBlob) {
            throw new Error(
              fullRecord?.cloudOnly
                ? 'In cloud — open or restore original first'
                : 'Original photo missing'
            );
          }
          const nextState =
            mode === 'paste' && copiedEdits
              ? applyCopiedEditsToState(fullRecord.editState, copiedEdits)
              : {
                  ...createDefaultEditState(),
                  grainSeed:
                    (fullRecord.editState as Partial<EditState>)?.grainSeed ||
                    generatePhotoGrainSeed(),
                };

          let thumbBlob = fullRecord.thumbnailBlob || null;
          let img: DecodedImageSource | null = null;
          let tempUrl: string | null = null;
          try {
            const dec = await decodeForImport(fullRecord.originalBlob, {
              format: fullRecord.originalFormat,
              mimeType: fullRecord.mimeType,
              fileName: fullRecord.name,
            });
            img = dec.img;
            tempUrl = dec.objectUrl;
            const sw = getSourceWidth(img);
            const sh = getSourceHeight(img);
            const scale = Math.min(1, LIBRARY_THUMB_SIZE / Math.max(1, sw, sh));
            const tw = Math.max(1, Math.round(sw * scale));
            const th = Math.max(1, Math.round(sh * scale));
            const baseC = document.createElement('canvas');
            const outC = document.createElement('canvas');
            const baseCtx = baseC.getContext('2d');
            const outCtx = outC.getContext('2d');
            if (baseCtx && outCtx) {
              drawResampledStepwise(img, 0, 0, sw, sh, tw, th, baseC, baseCtx);
              const adjColor = engine.process(baseC, tw, th, nextState, {
                detailRadiusScale: Math.max(0.08, Math.max(tw, th) / Math.max(1, previewRef)),
              });
              const adjRetouch = processRetouchIfEnabled(adjColor, tw, th, nextState.retouch, {
                cacheKey: fullRecord.id,
                detailRadiusScale: Math.max(0.08, Math.max(tw, th) / Math.max(1, previewRef)),
                fastPreview: false,
              });
              const adj = processLensBlurIfEnabled(adjRetouch, tw, th, nextState.lensBlur, {
                detailRadiusScale: Math.max(0.08, Math.max(tw, th) / Math.max(1, previewRef)),
                fastPreview: false,
              });
              renderTransformedFrame(adj, tw, th, outC, outCtx, true, nextState);
              if (Array.isArray(nextState.textLayers) && nextState.textLayers.length > 0) {
                try {
                  const mods = textModsRef.current || (await loadTextModules());
                  textModsRef.current = mods;
                  await mods.fonts.ensureBundledFontsLoaded(nextState.textLayers);
                  mods.renderer.drawTextLayersOnFramedCanvas(outC, outCtx, tw, th, nextState, true);
                } catch (textErr) {
                  console.warn('Skipped optional text overlay in batch thumb:', textErr);
                }
              }
              thumbBlob = await createThumbnailBlob(outC, LIBRARY_THUMB_SIZE);
            }
            baseC.width = 0;
            baseC.height = 0;
            outC.width = 0;
            outC.height = 0;
          } finally {
            if (img) disposeDecodedSource(img);
            if (tempUrl) URL.revokeObjectURL(tempUrl);
          }

          await storageDb.savePhoto({
            ...fullRecord,
            thumbnailBlob: thumbBlob,
            editState: nextState,
            hasEdits: doesEditStateHaveEdits(nextState),
            updatedAt: Date.now(),
          });
          if (thumbBlob) rebuildPhotoThumbUrl(fullRecord.id, thumbBlob);
          updatedCount += 1;
        } catch (err) {
          failed.push({
            name: summary.name || `Photo ${i + 1}`,
            reason: err instanceof Error ? err.message : 'Update failed',
          });
        }
      }

      await refreshLibrary();
      if (updatedCount > 0) scheduleCloudSync(3000);
      setBatchEditsModal((prev) => ({
        ...prev,
        step: 'summary',
        summaryTitle: batchCancelledRef.current
          ? 'Cancelled'
          : mode === 'paste'
            ? 'Paste Complete'
            : 'Reset Complete',
        summarySubtitle: `Updated ${updatedCount} of ${photosToProcess.length} photos`,
        failedItems: failed,
      }));
    },
    [copiedEdits, getEngine, rebuildPhotoThumbUrl, refreshLibrary, scheduleCloudSync]
  );

  const handleStartBatchExport = useCallback(async () => {
    const selectedList = allPhotos.filter((p) => selectedPhotoIds.has(p.id));
    if (selectedList.length === 0) return;

    batchCancelledRef.current = false;
    setBatchExportModal((prev) => ({
      ...prev,
      step: 'progress',
      progressCurrent: 0,
      progressTotal: selectedList.length,
      progressName: '',
      failedItems: [],
    }));

    const maxEdgeNum =
      batchExportOptions.size === 'original' ? null : Number(batchExportOptions.size);
    const engine = getEngine();
    const { previewSourceCanvas } = getOffscreenCanvases();
    const writer =
      selectedList.length > 1 && zipBuilder ? zipBuilder.createIncrementalZipWriter() : null;
    let exportedCount = 0;
    const failed: BatchFailureItem[] = [];
    let singleBlobResult: { blob: Blob; filename: string } | null = null;

    for (let i = 0; i < selectedList.length; i += 1) {
      if (batchCancelledRef.current) break;
      const summary = selectedList[i];
      setBatchExportModal((prev) => ({
        ...prev,
        progressCurrent: i + 1,
        progressName: summary.name || `Photo ${i + 1}`,
      }));
      await yieldToUiFrame();

      try {
        const fullRecord = await storageDb.getPhoto(summary.id);
        if (!fullRecord || !fullRecord.originalBlob) {
          throw new Error(
            fullRecord?.cloudOnly
              ? 'In cloud — restore original first'
              : 'Original photo file missing'
          );
        }
        const st = mergeWithDefaultEditState(fullRecord.editState);
        const res = await renderRecordToExportBlob({
          record: fullRecord,
          editState: st,
          adjustmentEngine: engine,
          previewSourceCanvas,
          fallbackPreviewDim: previewRefEdge,
          selectedFormat: batchExportOptions.format,
          quality: batchExportOptions.quality,
          removeMetadata: batchExportOptions.removeMetadata,
          maxEdge: maxEdgeNum,
          forcePsdSafeScale: batchExportOptions.format === 'psd',
        });
        const outFilename = buildBatchExportFilename(
          fullRecord.name || `Photo_${i + 1}`,
          i,
          res.actualFormat
        );
        if (writer) {
          await writer.addEntry(outFilename, res.blob);
        } else {
          singleBlobResult = { blob: res.blob, filename: outFilename };
        }
        exportedCount += 1;
      } catch (err) {
        failed.push({
          name: summary.name || `Photo ${i + 1}`,
          reason: err instanceof Error ? err.message : 'Export error',
        });
      }
    }

    if (batchCancelledRef.current) {
      setBatchExportModal((prev) => ({ ...prev, open: false }));
      showToast('Batch export cancelled');
      return;
    }

    if (writer && exportedCount > 0) {
      const zipBlob = writer.finalize();
      triggerBrowserDownload(zipBlob, buildExportFilename('zip', 'VSE_Batch').replace(/\.[^.]+$/, '.zip'));
    } else if (singleBlobResult) {
      triggerBrowserDownload(singleBlobResult.blob, singleBlobResult.filename);
    }

    setBatchExportModal((prev) => ({
      ...prev,
      step: 'summary',
      summaryTitle: exportedCount > 0 ? 'Batch Export Complete' : 'Export Failed',
      summarySubtitle: `Exported ${exportedCount} of ${selectedList.length} photo${
        selectedList.length === 1 ? '' : 's'
      }`,
      failedItems: failed,
    }));
  }, [
    allPhotos,
    batchExportOptions,
    getEngine,
    getOffscreenCanvases,
    previewRefEdge,
    selectedPhotoIds,
    showToast,
  ]);

  // ---- Backup & Restore Actions ----
  const handleDeliverBackup = useCallback(
    async (blob: Blob, filename: string, mimeType: string, mode: 'json' | 'zip') => {
      const res = await deliverBackupBlob(blob, filename, mimeType, settings.backupSaveMethod);
      if (res.status === 'needs_prompt' && res.promptState) {
        setBackupSavePrompt(res.promptState);
        return false;
      }
      if (res.status === 'cancelled') return false;
      const savedInfo = saveLastBackupInfo(mode);
      setLastBackupInfo(savedInfo);
      return true;
    },
    [settings.backupSaveMethod]
  );

  const handleBackupEditsJson = useCallback(async () => {
    if (backupRunningRef.current) return;
    backupRunningRef.current = true;
    try {
      await autoSaveChainRef.current;
      const [photos, albumList] = await Promise.all([
        storageDb.listPhotos(),
        storageDb.listAlbums(),
      ]);
      const exportedPhotos = photos.map((p) => buildExportedPhotoEntry(p));
      const exportedAlbums = albumList.map((a) => ({
        id: a.id,
        name: a.name,
        createdAt: a.createdAt || Date.now(),
      }));
      const exportedPresets = buildExportedPresetsPayload();
      const payload = {
        app: 'VSE Photo Editor',
        version: 2,
        appVersion: APP_VERSION,
        backupType: 'metadata',
        exportedAt: new Date().toISOString(),
        photos: exportedPhotos,
        albums: exportedAlbums,
        presets: exportedPresets,
        settings: buildExportedSettingsPayload(settings),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const filename = buildBackupFilename('json');
      const ok = await handleDeliverBackup(blob, filename, 'application/json', 'json');
      if (ok) {
        showToast(
          `Backup saved (${exportedPhotos.length} photos, ${exportedPresets.length} presets)`
        );
      }
    } catch (err) {
      showErrorToast('Could not create backup', err);
    } finally {
      backupRunningRef.current = false;
    }
  }, [handleDeliverBackup, settings, showErrorToast, showToast]);

  const handleBackupWithPhotosZip = useCallback(async () => {
    if (backupRunningRef.current) return;
    if (!zipBuilder || typeof zipBuilder.createIncrementalZipWriter !== 'function') {
      showErrorToast('ZIP backup is not supported in this browser.');
      return;
    }
    backupRunningRef.current = true;
    backupCancelledRef.current = false;
    try {
      await autoSaveChainRef.current;
      const [photoSummaries, albumList] = await Promise.all([
        storageDb.listPhotos(),
        storageDb.listAlbums(),
      ]);
      if (photoSummaries.length === 0) {
        showToast('No photos in Library — use Backup for presets & settings');
        backupRunningRef.current = false;
        return;
      }

      setBackupProgressModal({
        open: true,
        step: 'progress',
        progressTitle: 'Backing Up Photos',
        progressText: `Packing 0 of ${photoSummaries.length}`,
        progressName: '',
        progressPct: 0,
        summaryTitle: '',
        summarySubtitle: '',
        summaryExtra: '',
        skippedItems: [],
      });

      const writer = zipBuilder.createIncrementalZipWriter();
      const exportedPhotos: Record<string, unknown>[] = [];
      const skipped: BatchFailureItem[] = [];

      for (let i = 0; i < photoSummaries.length; i += 1) {
        if (backupCancelledRef.current) break;
        const summary = photoSummaries[i];
        const displayName = summary.name || `Photo ${i + 1}`;
        setBackupProgressModal((prev) => ({
          ...prev,
          progressText: `Packing photo ${i + 1} of ${photoSummaries.length}`,
          progressName: displayName,
          progressPct: Math.round((i / photoSummaries.length) * 100),
        }));
        await yieldToUiFrame();

        try {
          const fullRecord = await storageDb.getPhoto(summary.id);
          if (!fullRecord || !fullRecord.originalBlob) {
            throw new Error(
              fullRecord?.cloudOnly
                ? 'Stored in cloud — restore original first'
                : 'Original photo file is missing'
            );
          }
          const safeLeaf = sanitizeZipLeafFilename(fullRecord.name || displayName, i + 1);
          const rawEntryPath = `photos/${String(i + 1).padStart(4, '0')}_${safeLeaf}`;
          const storedPath = await writer.addEntry(rawEntryPath, fullRecord.originalBlob);
          exportedPhotos.push(
            buildExportedPhotoEntry(fullRecord, {
              zipEntry: storedPath,
              fileSize: fullRecord.originalBlob.size || fullRecord.originalSize || 0,
              originalFormat: fullRecord.originalFormat || '',
              mimeType: fullRecord.mimeType || fullRecord.originalBlob.type || '',
              cameraWhiteBalance: fullRecord.cameraWhiteBalance || null,
              rawFullWidth: fullRecord.rawFullWidth || 0,
              rawFullHeight: fullRecord.rawFullHeight || 0,
              rawPreviewOnly: Boolean(fullRecord.rawPreviewOnly),
              createdAt: fullRecord.createdAt || Date.now(),
            })
          );
        } catch (err) {
          skipped.push({
            name: displayName,
            reason: err instanceof Error ? err.message : 'Read error',
          });
        }
      }

      if (backupCancelledRef.current) {
        setBackupProgressModal((prev) => ({ ...prev, open: false }));
        showToast('Backup cancelled');
        return;
      }

      const exportedPresets = buildExportedPresetsPayload();
      const manifestPayload = {
        app: 'VSE Photo Editor',
        version: 2,
        appVersion: APP_VERSION,
        backupType: 'full',
        exportedAt: new Date().toISOString(),
        photos: exportedPhotos,
        albums: albumList.map((a) => ({ id: a.id, name: a.name, createdAt: a.createdAt || Date.now() })),
        presets: exportedPresets,
        settings: buildExportedSettingsPayload(settings),
      };

      await writer.addEntry('backup.json', JSON.stringify(manifestPayload, null, 2));
      const zipBlob = writer.finalize();
      const zipFilename = buildBackupFilename('zip');

      const delivered = await handleDeliverBackup(zipBlob, zipFilename, 'application/zip', 'zip');
      if (!delivered) {
        setBackupProgressModal((prev) => ({ ...prev, open: false }));
        return;
      }

      setBackupProgressModal((prev) => ({
        ...prev,
        step: 'summary',
        progressPct: 100,
        summaryTitle: 'Backup Complete',
        summarySubtitle: `${exportedPhotos.length} photo${exportedPhotos.length === 1 ? '' : 's'} backed up (${zipFilename})`,
        summaryExtra: `${exportedPresets.length} presets and settings included.`,
        skippedItems: skipped,
      }));
    } catch (err) {
      setBackupProgressModal((prev) => ({ ...prev, open: false }));
      showErrorToast('Could not create photo backup', err);
    } finally {
      backupRunningRef.current = false;
      backupCancelledRef.current = false;
    }
  }, [handleDeliverBackup, settings, showErrorToast, showToast]);

  const handleRestoreBackupFile = useCallback(
    async (file: File) => {
      if (backupRunningRef.current) return;
      backupRunningRef.current = true;
      backupCancelledRef.current = false;

      try {
        const detection = await detectBackupFileType(file);
        if (detection.kind === 'unknown') {
          const desc = describeUnknownBackupFile(file, detection.headerBytes);
          showErrorToast(`${desc.headline} ${desc.detailsText}`);
          return;
        }

        let zipReader: OpenedZipArchive | null = null;
        let parsed: Record<string, unknown> = {};
        let recoveredWithoutManifest = false;

        if (detection.kind === 'zip') {
          if (!zipBuilder || typeof zipBuilder.openZipFile !== 'function') {
            showErrorToast('ZIP restore is not supported in this browser.');
            return;
          }
          zipReader = await zipBuilder.openZipFile(file, { tolerant: true });
          const manifestEntry = zipReader.entries.find(
            (e) => e.name.toLowerCase() === 'backup.json' || e.name.toLowerCase().endsWith('/backup.json')
          );
          if (manifestEntry) {
            try {
              const txt = await zipReader.getEntryText(manifestEntry);
              parsed = JSON.parse(txt) as Record<string, unknown>;
            } catch {
              recoveredWithoutManifest = true;
              parsed = { photos: buildRecoveredPhotosFromDamagedZip(zipReader.entries) };
            }
          } else {
            recoveredWithoutManifest = true;
            parsed = { photos: buildRecoveredPhotosFromDamagedZip(zipReader.entries) };
          }
        } else {
          const text = await file.text();
          parsed = JSON.parse(text.replace(/^\uFEFF/, '')) as Record<string, unknown>;
        }

        const backupPhotos = Array.isArray(parsed.photos)
          ? (parsed.photos as Record<string, unknown>[])
          : [];
        const backupAlbums = Array.isArray(parsed.albums) ? parsed.albums : [];
        const backupPresets = Array.isArray(parsed.presets) ? parsed.presets : [];

        setBackupProgressModal({
          open: true,
          step: 'progress',
          progressTitle: 'Restoring Backup',
          progressText: `Restoring 0 of ${backupPhotos.length}`,
          progressName: '',
          progressPct: 0,
          summaryTitle: '',
          summarySubtitle: '',
          summaryExtra: '',
          skippedItems: [],
        });

        // 1. Settings
        if (parsed.settings && typeof parsed.settings === 'object') {
          const rawS = parsed.settings as Partial<AppSettings>;
          const mergedSettings: AppSettings = {
            ...settings,
            ...rawS,
          };
          setSettings(mergedSettings);
          persistAppSettings(mergedSettings);
        }

        // 2. Presets
        if (backupPresets.length > 0) {
          const { nextPresets } = mergeRestoredUserPresets(userPresets, backupPresets);
          setUserPresets(nextPresets);
          saveUserPresetsToLocalStorage(nextPresets);
        }

        // 3. Albums
        const existingAlbums = await storageDb.listAlbums();
        const albumIdMap = await restoreAlbumsMap(backupAlbums, existingAlbums);

        // 4. Photos
        const existingPhotos = await storageDb.listPhotos();
        const byNameLower = new Map<string, PhotoRecord[]>();
        existingPhotos.forEach((p) => {
          const key = (p.name || '').trim().toLowerCase();
          if (!byNameLower.has(key)) byNameLower.set(key, []);
          byNameLower.get(key)!.push(p);
        });

        const engine = getEngine();
        const zipEntryByPath = new Map<string, OpenedZipArchive['entries'][number]>();
        const zipEntryByNameLower = new Map<string, OpenedZipArchive['entries'][number]>();
        if (zipReader) {
          zipReader.entries.forEach((ze) => {
            zipEntryByPath.set(ze.name, ze);
            zipEntryByPath.set(ze.name.replace(/^\/+/, '').toLowerCase(), ze);
            const leaf = (ze.name.split('/').pop() || '').toLowerCase();
            if (leaf && !zipEntryByNameLower.has(leaf)) zipEntryByNameLower.set(leaf, ze);
          });
        }

        let restoredCount = 0;
        const skipped: BatchFailureItem[] = [];

        for (let i = 0; i < backupPhotos.length; i += 1) {
          if (backupCancelledRef.current) break;
          const entry = backupPhotos[i];
          const entryName = String(entry?.name || '').trim();
          const displayName = entryName || `Photo ${i + 1}`;
          setBackupProgressModal((prev) => ({
            ...prev,
            progressText: `Restoring ${i + 1} of ${backupPhotos.length}`,
            progressName: displayName,
            progressPct: Math.round(((i + 1) / Math.max(1, backupPhotos.length)) * 100),
          }));
          await yieldToUiFrame();

          if (!entryName) {
            skipped.push({ name: displayName, reason: 'Missing file name' });
            continue;
          }

          const mappedAlbumIds = Array.isArray(entry.albumIds)
            ? entry.albumIds
                .map((id) => albumIdMap.get(String(id)) || String(id))
                .filter(Boolean)
            : [];
          const restoredState =
            !recoveredWithoutManifest && entry.editState
              ? deserializeEditStateFromBackup(entry.editState)
              : createDefaultEditState();
          const entrySnaps = Array.isArray(entry.snapshots) ? entry.snapshots : [];

          if (zipReader) {
            const rawZipEntry = typeof entry.zipEntry === 'string' ? entry.zipEntry : '';
            const ze =
              (rawZipEntry &&
                (zipEntryByPath.get(rawZipEntry) ||
                  zipEntryByPath.get(rawZipEntry.replace(/^\/+/, '').toLowerCase()))) ||
              zipEntryByNameLower.get(entryName.toLowerCase());
            if (!ze) {
              skipped.push({ name: displayName, reason: 'File missing in ZIP' });
              continue;
            }
            const candidates = byNameLower.get(entryName.toLowerCase()) || [];
            const alreadySame = candidates.some(
              (c) => (c.originalSize || 0) > 0 && c.originalSize === ze.uncompressedSize
            );
            if (alreadySame) {
              skipped.push({ name: displayName, reason: 'skipped: already exists' });
              continue;
            }
            try {
              const buf = await zipReader.getEntryArrayBuffer(ze);
              const mimeType = resolvePhotoMimeType(
                String(entry.mimeType || ''),
                String(entry.originalFormat || ''),
                entryName,
                buf
              );
              const saved = await importNewPhotoFromBackupBlob({
                photoInput: {
                  buffer: buf,
                  blob: new Blob([buf], { type: mimeType }),
                  mimeType,
                  size: buf.byteLength,
                },
                entry,
                mappedAlbumIds,
                restoredState,
                mergedSnapshots: mergeRestoredSnapshots([], entrySnaps),
                adjustmentEngine: engine,
                libraryThumbSize: LIBRARY_THUMB_SIZE,
                fallbackPreviewDim: previewRefEdge,
              });
              if (!byNameLower.has(entryName.toLowerCase())) {
                byNameLower.set(entryName.toLowerCase(), []);
              }
              byNameLower.get(entryName.toLowerCase())!.push(saved);
              restoredCount += 1;
            } catch (err) {
              skipped.push({
                name: displayName,
                reason: err instanceof Error ? err.message : 'Restore failed',
              });
            }
          } else {
            const matches = byNameLower.get(entryName.toLowerCase()) || [];
            if (matches.length === 0) {
              skipped.push({ name: displayName, reason: 'Not in Library' });
              continue;
            }
            for (const match of matches) {
              const full = await storageDb.getPhoto(match.id);
              if (!full) continue;
              const nextSnaps = mergeRestoredSnapshots(full.snapshots, entrySnaps);
              const restoredTags = normalizePhotoTagsSafe(entry.tags);
              let nextTags = full.tags || [];
              if (restoredTags.length > 0) {
                try {
                  const taggingMod = await loadContentTaggingModule();
                  nextTags = taggingMod.mergeAutoAndCustomTags(full.tags, restoredTags);
                } catch {
                  nextTags = restoredTags;
                }
              }
              const nextTagsScannedAt =
                typeof entry.tagsScannedAt === 'number' && entry.tagsScannedAt > 0
                  ? entry.tagsScannedAt
                  : full.tagsScannedAt || 0;
              await storageDb.savePhoto({
                ...full,
                rating: normalizePhotoRating(entry.rating ?? full.rating),
                flag: normalizePhotoFlag(entry.flag ?? full.flag),
                albumIds: Array.from(new Set([...(full.albumIds || []), ...mappedAlbumIds])),
                snapshots: nextSnaps,
                tags: nextTags,
                tagsScannedAt: nextTagsScannedAt,
                editState: restoredState,
                hasEdits: doesEditStateHaveEdits(restoredState),
                updatedAt: Date.now(),
              });
            }
            restoredCount += 1;
          }
        }

        const savedInfo = saveLastBackupInfo('restore');
        setLastBackupInfo(savedInfo);
        await refreshLibrary();
        scheduleCloudSync(3000);

        setBackupProgressModal((prev) => ({
          ...prev,
          step: 'summary',
          progressPct: 100,
          summaryTitle: 'Restore Complete',
          summarySubtitle: `${restoredCount} photo${restoredCount === 1 ? '' : 's'} restored${
            skipped.length > 0 ? `, ${skipped.length} skipped` : ''
          }`,
          summaryExtra: recoveredWithoutManifest
            ? 'Recovered original photos from ZIP without manifest.'
            : '',
          skippedItems: skipped,
        }));
      } catch (err) {
        setBackupProgressModal((prev) => ({ ...prev, open: false }));
        showErrorToast('Restore failed', err);
      } finally {
        backupRunningRef.current = false;
        backupCancelledRef.current = false;
      }
    },
    [getEngine, previewRefEdge, refreshLibrary, scheduleCloudSync, settings, showErrorToast, userPresets]
  );

  const backupReminder = useMemo(
    () => shouldShowBackupReminder(totalPhotoCount, lastBackupInfo, backupReminderDismissed),
    [totalPhotoCount, lastBackupInfo, backupReminderDismissed]
  );

  // ---- Derived UI state ----
  const hasPhoto = Boolean(activePhotoMeta);
  const hasEdits = useMemo(() => doesEditStateHaveEdits(editState), [editState]);
  const selectedPhotosList = useMemo(
    () => allPhotos.filter((p) => selectedPhotoIds.has(p.id)),
    [allPhotos, selectedPhotoIds]
  );
  const cloudOnlyCount = useMemo(
    () => allPhotos.reduce((acc, p) => (p.cloudOnly ? acc + 1 : acc), 0),
    [allPhotos]
  );
  const topLibraryTags = useMemo(() => collectTopLibraryTagsSafe(allPhotos, 14), [allPhotos]);
  const unscannedTagCount = useMemo(
    () =>
      allPhotos.reduce(
        (acc, p) => (!p.cloudOnly && (!p.tagsScannedAt || p.tagsScannedAt <= 0) ? acc + 1 : acc),
        0
      ),
    [allPhotos]
  );
  const activePhotoInfoRecord = useMemo(() => {
    if (!photoInfoState.photoId) return null;
    return (
      allPhotos.find((p) => p.id === photoInfoState.photoId) ||
      (activePhotoMeta?.id === photoInfoState.photoId ? activePhotoMeta : null)
    );
  }, [activePhotoMeta, allPhotos, photoInfoState.photoId]);
  const suggestedPresets = useMemo(() => {
    if (!hasPhoto) return [];
    const sourceCanvas =
      adaptiveRefreshTick > 0 &&
      editorCanvasRef.current &&
      editorCanvasRef.current.width > 1 &&
      editorCanvasRef.current.height > 1
        ? editorCanvasRef.current
        : presetThumbCanvasRef.current;
    const analysis = analyzePhotoForAdaptivePresets(sourceCanvas, activePhotoMeta?.tags);
    return rankAdaptivePresets(BUILTIN_PRESETS, analysis, 6);
  }, [hasPhoto, presetThumbVersion, activePhotoMeta?.tags, adaptiveRefreshTick]);

  return (
    <>
      <SplashScreen visible={splashVisible} hiding={splashHiding} />

      <input
        ref={fileInputRef}
        type="file"
        id="photo-file-input"
        accept={FILE_IMPORT_ACCEPT}
        multiple
        className="file-input-visually-hidden"
        tabIndex={-1}
        onChange={(e) => {
          // Copy the FileList and reset input.value immediately so selecting the same file again
          // still fires a fresh change event.
          const picked = Array.from(e.currentTarget.files || []);
          e.currentTarget.value = '';
          void handleFilesSelected(picked);
        }}
      />

      <LibraryView
        visible={activeView === 'library'}
        photos={filteredPhotos}
        allPhotos={allPhotos}
        totalPhotoCount={totalPhotoCount}
        albums={albums}
        activeAlbumId={activeAlbumId}
        hasActiveEditorPhoto={hasPhoto}
        isSelectMode={isSelectMode}
        selectedPhotoIds={selectedPhotoIds}
        thumbUrls={thumbUrls}
        searchQuery={searchQuery}
        sortBy={sortBy}
        filters={filters}
        filterPanelOpen={filterPanelOpen}
        hasCopiedEdits={Boolean(copiedEdits)}
        backupReminderVisible={backupReminder.show}
        backupReminderText={backupReminder.text}
        cloudConnected={cloudConnected}
        cloudAuthStatus={cloudAuthStatus}
        cloudOnlyCount={cloudOnlyCount}
        cloudTransferProgress={cloudTransferProgress}
        cloudRestoringAll={cloudRestoringAll}
        onCloudReconnect={() => void handleGoogleReconnect()}
        onRestoreAllFromCloud={() => void handleRestoreAllFromCloud()}
        onOpenEditor={handleOpenEditor}
        onToggleSelectMode={(enabled) => {
          setIsSelectMode(enabled);
          if (!enabled) setSelectedPhotoIds(new Set());
        }}
        onToggleSelectAll={() => {
          if (selectedPhotoIds.size === filteredPhotos.length) {
            setSelectedPhotoIds(new Set());
          } else {
            setSelectedPhotoIds(new Set(filteredPhotos.map((p) => p.id)));
          }
        }}
        onImportClick={triggerImportPicker}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenTutorial={startInteractiveTutorial}
        onDismissBackupReminder={() => setBackupReminderDismissed(true)}
        onSelectAlbum={(albumId) => {
          setActiveAlbumId(albumId);
          setSelectedPhotoIds(new Set());
        }}
        onNewAlbum={() =>
          setAlbumNameModal({ open: true, mode: 'create', album: null, fromAddToAlbum: false })
        }
        onRenameAlbum={(album) =>
          setAlbumNameModal({ open: true, mode: 'rename', album, fromAddToAlbum: false })
        }
        onDeleteAlbum={(album) => {
          setConfirmModal({
            open: true,
            title: 'Delete Album',
            message: `Delete "${album.name}"? Photos inside remain in All Photos.`,
            confirmText: 'Delete',
            isDanger: true,
            onConfirm: async () => {
              await storageDb.deleteAlbum(album.id);
              if (activeAlbumId === album.id) setActiveAlbumId(null);
              await refreshLibrary();
              scheduleCloudSync(3000);
              showToast(`Deleted album "${album.name}"`);
            },
          });
        }}
        onSearchChange={setSearchQuery}
        onClearSearch={() => setSearchQuery('')}
        onSortChange={setSortBy}
        onToggleFilterPanel={() => setFilterPanelOpen((o) => !o)}
        onFiltersChange={setFilters}
        onClearAllFiltersAndSearch={() => {
          setSearchQuery('');
          setFilters(DEFAULT_FILTERS);
        }}
        onCardClick={(photo) => {
          if (isSelectMode) {
            setSelectedPhotoIds((prev) => {
              const next = new Set(prev);
              if (next.has(photo.id)) next.delete(photo.id);
              else next.add(photo.id);
              return next;
            });
          } else {
            void openPhotoInEditor(photo);
          }
        }}
        onShowPhotoInfo={handleOpenPhotoInfo}
        topTags={topLibraryTags}
        unscannedTagCount={unscannedTagCount}
        scanState={libraryScanState}
        tagModelProgress={tagModelProgress}
        tagModelError={tagModelError}
        onScanLibrary={() => void handleStartLibraryScan()}
        onPauseResumeScan={handlePauseResumeLibraryScan}
        onCancelScan={handleCancelLibraryScan}
        onDismissTagError={() => setTagModelError(null)}
        importNotices={importNotices}
        onDismissImportNotice={(id) =>
          setImportNotices((prev) => prev.filter((item) => item.id !== id))
        }
        onDismissAllImportNotices={() => setImportNotices([])}
        onDeletePhoto={(photo) => {
          setConfirmModal({
            open: true,
            title: 'Delete Photo',
            message: `Remove "${photo.name}" from your library? This cannot be undone.`,
            confirmText: 'Delete',
            isDanger: true,
            onConfirm: async () => {
              sessionPhotosRef.current.delete(photo.id);
              await storageDb.deletePhoto(photo.id).catch(() => undefined);
              appendCloudDeletedEntry(photo.id);
              if (activePhotoMetaRef.current?.id === photo.id) {
                activePhotoMetaRef.current = null;
                setActivePhotoMeta(null);
                if (originalImageRef.current) {
                  disposeDecodedSource(originalImageRef.current);
                  originalImageRef.current = null;
                }
              }
              await refreshLibrary();
              scheduleCloudSync(3000);
              showToast('Photo removed');
            },
          });
        }}
        onBatchPaste={() => {
          if (!copiedEdits || selectedPhotosList.length === 0) return;
          void runBatchPhotoUpdate('paste', selectedPhotosList);
        }}
        onBatchReset={() => {
          if (selectedPhotosList.length === 0) return;
          setConfirmModal({
            open: true,
            title: 'Reset Selected Photos',
            message: `Reset all edits on ${selectedPhotosList.length} selected photo${
              selectedPhotosList.length === 1 ? '' : 's'
            }?`,
            confirmText: 'Reset',
            isDanger: true,
            onConfirm: () => {
              void runBatchPhotoUpdate('reset', selectedPhotosList);
            },
          });
        }}
        onAddToAlbum={() => {
          if (selectedPhotosList.length > 0) setAddToAlbumOpen(true);
        }}
        onRemoveFromAlbum={async () => {
          if (!activeAlbumId || selectedPhotosList.length === 0) return;
          await storageDb.removePhotosFromAlbum(
            selectedPhotosList.map((p) => p.id),
            activeAlbumId
          );
          setSelectedPhotoIds(new Set());
          await refreshLibrary();
          scheduleCloudSync(3000);
          showToast('Removed from album');
        }}
        onBatchExport={() => {
          if (selectedPhotosList.length === 0) return;
          setBatchExportModal({
            open: true,
            step: 'options',
            progressCurrent: 0,
            progressTotal: selectedPhotosList.length,
            progressName: '',
            summaryTitle: '',
            summarySubtitle: '',
            failedItems: [],
          });
        }}
      />

      {(() => {
        const isPhoneTier = viewportTier === 'phone';
        const showDesktopOrTablet = !isPhoneTier;

        const sharedLightNode = (
          <LightPanel
            active={showDesktopOrTablet || activeTab === 'light'}
            disabled={!hasPhoto}
            editState={editState}
            onAutoTone={handleAutoTone}
            onSliderInput={handleScalarInput}
            onSliderCommit={handleScalarCommit}
            onSliderReset={handleScalarReset}
          />
        );

        const sharedColorNode = (
          <ColorPanel
            active={showDesktopOrTablet || activeTab === 'color'}
            disabled={!hasPhoto}
            editState={editState}
            isWbEyedropperActive={isWbEyedropperActive}
            onSelectWbPreset={handleSelectWbPreset}
            onToggleWbEyedropper={() => {
              setIsWbEyedropperActive((prev) => {
                const next = !prev;
                if (!next && wbLoupeRef.current) wbLoupeRef.current.classList.add('is-hidden');
                return next;
              });
            }}
            onSliderInput={handleScalarInput}
            onSliderCommit={handleScalarCommit}
            onSliderReset={handleScalarReset}
          />
        );

        const sharedDetailNode = (
          <DetailPanel
            active={showDesktopOrTablet || activeTab === 'detail'}
            disabled={!hasPhoto}
            editState={editState}
            onSliderInput={handleScalarInput}
            onSliderCommit={handleScalarCommit}
            onSliderReset={handleScalarReset}
          />
        );

        const sharedEffectsNode = (
          <EffectsPanel
            active={showDesktopOrTablet || activeTab === 'effects'}
            disabled={!hasPhoto}
            editState={editState}
            onSliderInput={handleScalarInput}
            onSliderCommit={handleScalarCommit}
            onSliderReset={handleScalarReset}
          />
        );

        const sharedGradingNode = (
          <GradingPanel
            active={showDesktopOrTablet || activeTab === 'grading'}
            disabled={!hasPhoto}
            grading={editState.grading}
            onWheelChange={handleGradingWheelChange}
            onWheelCommit={(zone) => {
              renderPreviewNow(false);
              commitHistoryStep(`Grading ${zone}`, editStateRef.current);
            }}
            onResetWheel={handleGradingResetWheel}
            onLumInput={handleGradingLumInput}
            onLumCommit={(zone) => {
              renderPreviewNow(false);
              commitHistoryStep(`Grading ${zone}`, editStateRef.current);
            }}
            onLumReset={(zone) => {
              const cur = editStateRef.current.grading;
              const next: EditState = {
                ...editStateRef.current,
                grading: { ...cur, [zone]: { ...cur[zone], lum: 0 } },
              };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
              commitHistoryStep(`Reset Grading ${zone}`, next);
            }}
            onGlobalInput={(prop, val) => {
              const next: EditState = {
                ...editStateRef.current,
                grading: { ...editStateRef.current.grading, [prop]: val },
              };
              editStateRef.current = next;
              setEditState(next);
              schedulePreviewRender(true);
            }}
            onGlobalCommit={(prop) => {
              renderPreviewNow(false);
              commitHistoryStep(`Grading ${prop}`, editStateRef.current);
            }}
            onGlobalReset={(prop) => {
              const def = prop === 'blending' ? 50 : 0;
              const next: EditState = {
                ...editStateRef.current,
                grading: { ...editStateRef.current.grading, [prop]: def },
              };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
              commitHistoryStep(`Reset Grading ${prop}`, next);
            }}
          />
        );

        const sharedHslNode = (
          <HslPanel
            active={showDesktopOrTablet || activeTab === 'hsl'}
            disabled={!hasPhoto}
            hsl={editState.hsl}
            selectedColor={selectedHslColor}
            onSelectColor={setSelectedHslColor}
            onSliderInput={handleHslInput}
            onSliderCommit={() => {
              renderPreviewNow(false);
              commitHistoryStep(undefined, editStateRef.current);
            }}
            onSliderReset={handleHslReset}
          />
        );

        const sharedCurveNode = (
          <CurvePanel
            active={showDesktopOrTablet || activeTab === 'curve'}
            disabled={!hasPhoto}
            curve={editState.curve}
            activeChannel={activeCurveChannel}
            onSelectChannel={setActiveCurveChannel}
            onResetChannel={handleResetCurveChannel}
            onCurveChange={handleCurveChange}
          />
        );

        const sharedMasksNode = (
          <MasksPanel
            active={showDesktopOrTablet || activeTab === 'masks'}
            disabled={!hasPhoto}
            masks={editState.masks}
            selectedMaskId={selectedMaskId}
            showMaskOverlay={showMaskOverlay}
            brushEraseMode={brushEraseMode}
            aiProgress={aiMaskProgress}
            aiError={aiMaskError}
            aiWarning={aiMaskWarning}
            aiTapModeActive={aiTapModeActive}
            onDismissAiBanner={() => {
              setAiMaskError(null);
              setAiMaskWarning(null);
            }}
            onAddMask={handleAddMask}
            onCreateAiMask={handleCreateAiMask}
            onToggleAiTapMode={handleToggleAiTapMode}
            onSelectAiPerson={handleSelectAiPerson}
            onSelectMask={(id) => {
              selectedMaskIdRef.current = id;
              setSelectedMaskId(id);
              const nextMask = editStateRef.current.masks.find((m) => m.id === id);
              if (!nextMask || nextMask.type !== 'ai_tap') {
                aiTapModeActiveRef.current = false;
                setAiTapModeActive(false);
              }
              updateMaskOverlayLayout();
              if (showMaskOverlayRef.current) {
                renderPreviewNow(false);
              }
            }}
            onToggleMaskVisible={handleToggleMaskVisible}
            onRenameMask={handleRenameMask}
            onDuplicateMask={handleDuplicateMask}
            onDeleteMask={handleDeleteMask}
            onCombineMasks={handleCombineMasks}
            onToggleShowMask={() => {
              const next = !showMaskOverlayRef.current;
              showMaskOverlayRef.current = next;
              setShowMaskOverlay(next);
              renderPreviewNow(false);
            }}
            onToggleInvertRadial={() =>
              updateSelectedMask(
                (m) => (m.type === 'radial' ? { ...m, invert: !m.invert } : m),
                true
              )
            }
            onToggleBrushErase={(explicit) => {
              const next = explicit !== undefined ? explicit : !brushEraseModeRef.current;
              brushEraseModeRef.current = next;
              setBrushEraseMode(next);
              updateMaskOverlayLayout();
            }}
            onBrushPropInput={(prop, value) =>
              updateSelectedMask((m) => (m.type === 'brush' ? { ...m, [prop]: value } : m), false)
            }
            onBrushPropCommit={() => {
              renderPreviewNow(false);
            }}
            onBrushPropReset={(prop) => {
              const def = prop === 'brushSize' ? 35 : prop === 'feather' ? 50 : 80;
              updateSelectedMask((m) => (m.type === 'brush' ? { ...m, [prop]: def } : m), true);
            }}
            onAiRefineInput={(prop, value) => {
              if (prop === 'brushSize') {
                updateSelectedMask(
                  (m) => (isAiMask(m) ? { ...m, brushSize: value } : m),
                  false
                );
                updateMaskOverlayLayout();
              } else {
                updateSelectedMask((m) => {
                  if (!isAiMask(m)) return m;
                  const nextFeather = prop === 'feather' ? value : m.feather;
                  const nextSmooth = prop === 'smoothEdges' ? value : m.smoothEdges;
                  const effectiveBase =
                    m.type === 'ai_people' && m.personLabels && (m.personIndex ?? 0) > 0
                      ? extractPersonBaseData(m.baseData, m.personLabels, m.personIndex ?? 0)
                      : m.baseData;
                  const nextData = applyAiMaskRefinement(
                    effectiveBase,
                    m.maskWidth,
                    m.maskHeight,
                    nextFeather,
                    nextSmooth,
                    m.invert
                  );
                  return {
                    ...m,
                    feather: nextFeather,
                    smoothEdges: nextSmooth,
                    maskData: nextData,
                    maskVersion: ((m as AiMask & { maskVersion?: number }).maskVersion || 1) + 1,
                  };
                }, false);
              }
            }}
            onAiRefineCommit={() => {
              renderPreviewNow(false);
            }}
            onAiRefineReset={(prop) => {
              const def = prop === 'brushSize' ? 32 : prop === 'feather' ? 10 : 12;
              if (prop === 'brushSize') {
                updateSelectedMask(
                  (m) => (isAiMask(m) ? { ...m, brushSize: def } : m),
                  true
                );
                updateMaskOverlayLayout();
              } else {
                updateSelectedMask((m) => {
                  if (!isAiMask(m)) return m;
                  const nextFeather = prop === 'feather' ? def : m.feather;
                  const nextSmooth = prop === 'smoothEdges' ? def : m.smoothEdges;
                  const effectiveBase =
                    m.type === 'ai_people' && m.personLabels && (m.personIndex ?? 0) > 0
                      ? extractPersonBaseData(m.baseData, m.personLabels, m.personIndex ?? 0)
                      : m.baseData;
                  const nextData = applyAiMaskRefinement(
                    effectiveBase,
                    m.maskWidth,
                    m.maskHeight,
                    nextFeather,
                    nextSmooth,
                    m.invert
                  );
                  return {
                    ...m,
                    feather: nextFeather,
                    smoothEdges: nextSmooth,
                    maskData: nextData,
                    maskVersion: ((m as AiMask & { maskVersion?: number }).maskVersion || 1) + 1,
                  };
                }, true);
              }
            }}
            onToggleInvertAiMask={() =>
              updateSelectedMask((m) => {
                if (!isAiMask(m)) return m;
                const nextInvert = !m.invert;
                const effectiveBase =
                  m.type === 'ai_people' && m.personLabels && (m.personIndex ?? 0) > 0
                    ? extractPersonBaseData(m.baseData, m.personLabels, m.personIndex ?? 0)
                    : m.baseData;
                const nextData = applyAiMaskRefinement(
                  effectiveBase,
                  m.maskWidth,
                  m.maskHeight,
                  m.feather,
                  m.smoothEdges,
                  nextInvert
                );
                return {
                  ...m,
                  invert: nextInvert,
                  maskData: nextData,
                  maskVersion: ((m as AiMask & { maskVersion?: number }).maskVersion || 1) + 1,
                };
              }, true)
            }
            onMaskPropInput={(prop, value) =>
              updateSelectedMask((m) => ({ ...m, [prop]: value } as MaskItem), false)
            }
            onMaskPropCommit={() => {
              renderPreviewNow(false);
            }}
            onMaskPropReset={(prop) => {
              const def = prop === 'feather' ? 50 : 0;
              updateSelectedMask((m) => ({ ...m, [prop]: def } as MaskItem), true);
            }}
          />
        );

        const sharedSpotNode = (
          <SpotPanel
            active={showDesktopOrTablet || activeTab === 'spot'}
            disabled={!hasPhoto}
            spots={editState.spots}
            selectedSpotIndex={selectedSpotIndex}
            spotDefaultMode={spotDefaultMode}
            spotDefaultSize={spotDefaultSize}
            spotDefaultOpacity={spotDefaultOpacity}
            showSpotsOverlay={showSpotsOverlay}
            onSetMode={(mode) => {
              setSpotDefaultMode(mode);
              const idx = selectedSpotIndexRef.current;
              if (idx >= 0 && idx < editStateRef.current.spots.length) {
                const nextSpots = editStateRef.current.spots.map((s, i) =>
                  i === idx ? { ...s, mode } : s
                );
                const next = { ...editStateRef.current, spots: nextSpots };
                editStateRef.current = next;
                setEditState(next);
                renderPreviewNow(false);
              }
            }}
            onToggleShowSpots={() => {
              const next = !showSpotsOverlayRef.current;
              showSpotsOverlayRef.current = next;
              setShowSpotsOverlay(next);
              updateSpotOverlayLayout();
            }}
            onDeleteSpot={() => {
              const idx = selectedSpotIndexRef.current;
              if (idx < 0 || idx >= editStateRef.current.spots.length) return;
              const nextSpots = editStateRef.current.spots.filter((_, i) => i !== idx);
              const next = { ...editStateRef.current, spots: nextSpots };
              editStateRef.current = next;
              setEditState(next);
              const nextIdx = Math.min(idx, nextSpots.length - 1);
              selectedSpotIndexRef.current = nextIdx;
              setSelectedSpotIndex(nextIdx);
              renderPreviewNow(false);
            }}
            onSpotPropInput={(prop, val) => {
              if (prop === 'size') setSpotDefaultSize(val);
              else setSpotDefaultOpacity(val);
              const idx = selectedSpotIndexRef.current;
              if (idx >= 0 && idx < editStateRef.current.spots.length) {
                const nextSpots = editStateRef.current.spots.map((s, i) => {
                  if (i !== idx) return s;
                  return prop === 'size'
                    ? { ...s, radius: spotUtils.spotSizeToRadius(val) }
                    : { ...s, opacity: val };
                });
                const next = { ...editStateRef.current, spots: nextSpots };
                editStateRef.current = next;
                setEditState(next);
                schedulePreviewRender(true);
              }
            }}
            onSpotPropCommit={() => {
              renderPreviewNow(false);
            }}
            onSpotPropReset={(prop) => {
              const def = prop === 'size' ? spotUtils.DEFAULT_SPOT_SIZE : 100;
              if (prop === 'size') setSpotDefaultSize(def);
              else setSpotDefaultOpacity(def);
              const idx = selectedSpotIndexRef.current;
              if (idx >= 0 && idx < editStateRef.current.spots.length) {
                const nextSpots = editStateRef.current.spots.map((s, i) => {
                  if (i !== idx) return s;
                  return prop === 'size'
                    ? { ...s, radius: spotUtils.spotSizeToRadius(def) }
                    : { ...s, opacity: def };
                });
                const next = { ...editStateRef.current, spots: nextSpots };
                editStateRef.current = next;
                setEditState(next);
                renderPreviewNow(false);
              }
            }}
          />
        );

        const sharedLensBlurNode = (
          <LensBlurPanel
            active={showDesktopOrTablet || activeTab === 'lensBlur'}
            disabled={!hasPhoto}
            lensBlur={editState.lensBlur}
            showFocusOverlay={showLensBlurOverlay}
            brushEraseMode={lensBlurBrushEraseMode}
            onToggleEnabled={() => {
              const nextLb: LensBlurState = {
                ...editStateRef.current.lensBlur,
                enabled: !editStateRef.current.lensBlur.enabled,
              };
              const next: EditState = { ...editStateRef.current, lensBlur: nextLb };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
            onToggleShowOverlay={() => {
              const nextVal = !showLensBlurOverlayRef.current;
              showLensBlurOverlayRef.current = nextVal;
              setShowLensBlurOverlay(nextVal);
              updateLensBlurOverlayLayout();
            }}
            onToggleInvert={() => {
              const cur = editStateRef.current.lensBlur;
              const nextLb: LensBlurState = {
                ...cur,
                invert: !cur.invert,
              };
              const next: EditState = { ...editStateRef.current, lensBlur: nextLb };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
            onReset={() => {
              const defLb = createDefaultLensBlurState();
              const next: EditState = { ...editStateRef.current, lensBlur: defLb };
              editStateRef.current = next;
              setEditState(next);
              lensBlurDragRef.current = null;
              lensBlurPointersRef.current.clear();
              lensBlurBrushCursorRef.current = null;
              renderPreviewNow(false);
              showToast('Lens Blur reset', 1400);
            }}
            onSetFocusType={(focusType) => {
              const cur = editStateRef.current.lensBlur;
              const nextLb =
                focusType === 'brush'
                  ? ensureLensBlurBrushAllocated({ ...cur, focusType })
                  : { ...cur, focusType };
              const next: EditState = { ...editStateRef.current, lensBlur: nextLb };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
            onSetStyle={(style) => {
              const cur = editStateRef.current.lensBlur;
              const nextLb: LensBlurState = {
                ...cur,
                style,
                enabled: true,
              };
              const next: EditState = { ...editStateRef.current, lensBlur: nextLb };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
            onSetBokehShape={(bokehShape) => {
              const cur = editStateRef.current.lensBlur;
              const nextLb: LensBlurState = {
                ...cur,
                bokehShape,
                enabled: true,
              };
              const next: EditState = { ...editStateRef.current, lensBlur: nextLb };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
            onToggleBrushErase={() => {
              const nextVal = !lensBlurBrushEraseModeRef.current;
              lensBlurBrushEraseModeRef.current = nextVal;
              setLensBlurBrushEraseMode(nextVal);
              updateLensBlurOverlayLayout();
            }}
            onClearBrush={() => {
              const cur = editStateRef.current.lensBlur;
              const nextLb: LensBlurState = {
                ...cur,
                brushData: new Uint8Array(0),
                brushVersion: (cur.brushVersion || 0) + 1,
              };
              const next: EditState = { ...editStateRef.current, lensBlur: nextLb };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
              showToast('Focus brush cleared', 1400);
            }}
            onPropInput={(prop, value) => {
              const cur = editStateRef.current.lensBlur;
              const autoEnable =
                prop === 'blurAmount' ||
                prop === 'highlightBoost' ||
                prop === 'bokehBrightness' ||
                prop === 'bokehSize' ||
                prop === 'depthHint';
              const nextLb: LensBlurState = {
                ...cur,
                [prop]: value,
                enabled: autoEnable ? true : cur.enabled,
              };
              const next: EditState = { ...editStateRef.current, lensBlur: nextLb };
              editStateRef.current = next;
              setEditState(next);
              updateLensBlurOverlayLayout();
              if (nextLb.enabled && nextLb.blurAmount > 0) {
                schedulePreviewRender(true);
              }
            }}
            onPropCommit={() => {
              if (isLensBlurActive(editStateRef.current.lensBlur)) {
                renderPreviewNow(false);
              } else {
                updateLensBlurOverlayLayout();
              }
            }}
            onPropReset={(prop) => {
              const defLb = createDefaultLensBlurState();
              const nextLb: LensBlurState = {
                ...editStateRef.current.lensBlur,
                [prop]: defLb[prop],
              };
              const next: EditState = { ...editStateRef.current, lensBlur: nextLb };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
          />
        );

        const updateRetouchNumericSlider = (
          key: RetouchNumericSliderKey,
          value: number,
          flush: boolean
        ) => {
          const cur = editStateRef.current.retouch;
          const clamped = Math.max(0, Math.min(100, Math.round(value)));
          let nextRt: RetouchState;
          if (cur.selectedFaceIndex >= 0) {
            const idx = cur.selectedFaceIndex;
            const nextPer = [...cur.perFace];
            while (nextPer.length <= idx) {
              nextPer.push({ ...cur.global });
            }
            nextPer[idx] = { ...nextPer[idx], [key]: clamped };
            nextRt = { ...cur, perFace: nextPer, enabled: clamped > 0 ? true : cur.enabled };
          } else {
            nextRt = {
              ...cur,
              global: { ...cur.global, [key]: clamped },
              perFace: [],
              enabled: clamped > 0 ? true : cur.enabled,
            };
          }
          const next: EditState = { ...editStateRef.current, retouch: nextRt };
          editStateRef.current = next;
          setEditState(next);
          if (flush) renderPreviewNow(false);
          else schedulePreviewRender(true);
        };

        const sharedRetouchNode = (
          <RetouchPanel
            active={showDesktopOrTablet || activeTab === 'retouch'}
            disabled={!hasPhoto}
            retouch={editState.retouch}
            faces={retouchFaces}
            spots={editState.spots}
            detecting={retouchDetecting}
            progress={retouchProgress}
            modelError={retouchModelError}
            hasAttemptedDetect={retouchHasAttemptedDetect}
            isHoldingBefore={retouchHoldingBefore}
            tapBlemishMode={retouchTapBlemishMode}
            autoBlemishRunning={retouchAutoBlemishRunning}
            showManualOverlay={retouchShowManualOverlay}
            brushEraseMode={retouchBrushEraseMode}
            onToggleEnabled={() => {
              const cur = editStateRef.current.retouch;
              const nextRt: RetouchState = { ...cur, enabled: !cur.enabled };
              const next: EditState = { ...editStateRef.current, retouch: nextRt };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
            onBeforeHoldStart={() => {
              retouchHoldingBeforeRef.current = true;
              setRetouchHoldingBefore(true);
              renderPreviewNow(false);
            }}
            onBeforeHoldEnd={() => {
              if (!retouchHoldingBeforeRef.current) return;
              retouchHoldingBeforeRef.current = false;
              setRetouchHoldingBefore(false);
              renderPreviewNow(false);
            }}
            onReset={() => {
              const defRt = createDefaultRetouchState();
              const next: EditState = { ...editStateRef.current, retouch: defRt };
              editStateRef.current = next;
              setEditState(next);
              retouchBrushDragRef.current = null;
              retouchBrushCursorRef.current = null;
              retouchTapBlemishModeRef.current = false;
              setRetouchTapBlemishMode(false);
              renderPreviewNow(false);
              showToast('Retouch reset', 1400);
            }}
            onSelectFace={(faceIndex) => {
              const cur = editStateRef.current.retouch;
              const nextPer = [...cur.perFace];
              if (faceIndex >= 0) {
                while (nextPer.length <= faceIndex) {
                  nextPer.push({ ...cur.global });
                }
              }
              const nextRt: RetouchState = {
                ...cur,
                selectedFaceIndex: faceIndex,
                perFace: nextPer,
              };
              const next: EditState = { ...editStateRef.current, retouch: nextRt };
              editStateRef.current = next;
              setEditState(next);
              updateRetouchOverlayLayout();
            }}
            onRedetectFaces={() => {
              void triggerRetouchFaceDetect(true);
            }}
            onDismissError={() => setRetouchModelError(null)}
            onSliderInput={(key, val) => updateRetouchNumericSlider(key, val, false)}
            onSliderCommit={() => renderPreviewNow(false)}
            onSliderReset={(key) => updateRetouchNumericSlider(key, 0, true)}
            onLipColorChange={(hex, commit) => {
              const cur = editStateRef.current.retouch;
              let nextRt: RetouchState;
              if (cur.selectedFaceIndex >= 0) {
                const idx = cur.selectedFaceIndex;
                const nextPer = [...cur.perFace];
                while (nextPer.length <= idx) {
                  nextPer.push({ ...cur.global });
                }
                nextPer[idx] = { ...nextPer[idx], lipColorHex: hex };
                nextRt = { ...cur, perFace: nextPer };
              } else {
                nextRt = {
                  ...cur,
                  global: { ...cur.global, lipColorHex: hex },
                  perFace: cur.perFace.map((f) => ({ ...f, lipColorHex: hex })),
                };
              }
              const next: EditState = { ...editStateRef.current, retouch: nextRt };
              editStateRef.current = next;
              setEditState(next);
              if (commit) renderPreviewNow(false);
              else schedulePreviewRender(true);
            }}
            onToggleTapBlemishMode={() => {
              const nextVal = !retouchTapBlemishModeRef.current;
              retouchTapBlemishModeRef.current = nextVal;
              setRetouchTapBlemishMode(nextVal);
              updateRetouchOverlayLayout();
            }}
            onAutoBlemish={() => {
              const { previewSourceCanvas } = getOffscreenCanvases();
              if (!previewSourceCanvas.width || retouchFacesRef.current.length === 0) return;
              setRetouchAutoBlemishRunning(true);
              requestAnimationFrame(() => {
                try {
                  const found = findAutoBlemishesInSkin({
                    source: previewSourceCanvas,
                    width: previewSourceCanvas.width,
                    height: previewSourceCanvas.height,
                    faces: retouchFacesRef.current,
                    selectedFaceIndex: editStateRef.current.retouch.selectedFaceIndex,
                    existingSpots: editStateRef.current.spots,
                  });
                  if (found.length === 0) {
                    showToast('No prominent skin blemishes found', 1600);
                  } else {
                    const room = Math.max(0, spotUtils.MAX_SPOTS - editStateRef.current.spots.length);
                    const toAdd = found.slice(0, room);
                    const nextSpots = [...editStateRef.current.spots, ...toAdd];
                    selectedSpotIndexRef.current = nextSpots.length - 1;
                    setSelectedSpotIndex(nextSpots.length - 1);
                    const nextEdit: EditState = {
                      ...editStateRef.current,
                      spots: nextSpots,
                      retouch: { ...editStateRef.current.retouch, enabled: true },
                    };
                    editStateRef.current = nextEdit;
                    setEditState(nextEdit);
                    renderPreviewNow(false);
                    showToast(
                      `Removed ${toAdd.length} skin blemish${toAdd.length === 1 ? '' : 'es'}`,
                      1600
                    );
                  }
                } finally {
                  setRetouchAutoBlemishRunning(false);
                }
              });
            }}
            onRemoveLastSpot={() => {
              const cur = editStateRef.current.spots;
              if (cur.length === 0) return;
              const nextSpots = cur.slice(0, cur.length - 1);
              selectedSpotIndexRef.current = nextSpots.length - 1;
              setSelectedSpotIndex(nextSpots.length - 1);
              const nextEdit: EditState = { ...editStateRef.current, spots: nextSpots };
              editStateRef.current = nextEdit;
              setEditState(nextEdit);
              renderPreviewNow(false);
            }}
            onSetManualMode={(manual) => {
              const cur = editStateRef.current.retouch;
              const updated = manual
                ? ensureRetouchManualBrushAllocated({ ...cur, manualMode: true })
                : { ...cur, manualMode: false };
              const next: EditState = { ...editStateRef.current, retouch: updated };
              editStateRef.current = next;
              setEditState(next);
              if (manual) {
                retouchTapBlemishModeRef.current = false;
                setRetouchTapBlemishMode(false);
              }
              renderPreviewNow(false);
            }}
            onToggleShowManualOverlay={() => {
              const nextVal = !retouchShowManualOverlayRef.current;
              retouchShowManualOverlayRef.current = nextVal;
              setRetouchShowManualOverlay(nextVal);
              updateRetouchOverlayLayout();
            }}
            onToggleBrushErase={() => {
              const nextVal = !retouchBrushEraseModeRef.current;
              retouchBrushEraseModeRef.current = nextVal;
              setRetouchBrushEraseMode(nextVal);
              updateRetouchOverlayLayout();
            }}
            onClearManualBrush={() => {
              const cur = editStateRef.current.retouch;
              const nextRt: RetouchState = {
                ...cur,
                manualBrushData: new Uint8Array(cur.manualBrushWidth * cur.manualBrushHeight),
                manualBrushVersion: (cur.manualBrushVersion || 0) + 1,
              };
              const next: EditState = { ...editStateRef.current, retouch: nextRt };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
              showToast('Manual brush mask cleared', 1400);
            }}
            onManualPropInput={(prop, value) => {
              const cur = editStateRef.current.retouch;
              const nextRt: RetouchState = {
                ...cur,
                [prop]: value,
                enabled: prop === 'manualSmoothing' && value > 0 ? true : cur.enabled,
              };
              const next: EditState = { ...editStateRef.current, retouch: nextRt };
              editStateRef.current = next;
              setEditState(next);
              updateRetouchOverlayLayout();
              if (prop === 'manualSmoothing') {
                schedulePreviewRender(true);
              }
            }}
            onManualPropCommit={() => renderPreviewNow(false)}
            onManualPropReset={(prop) => {
              const defRt = createDefaultRetouchState();
              const nextRt: RetouchState = {
                ...editStateRef.current.retouch,
                [prop]: defRt[prop],
              };
              const next: EditState = { ...editStateRef.current, retouch: nextRt };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
          />
        );

        const cropActions = {
          onSelectAspect: (aspect: CropAspectKey) => {
            const img = originalImageRef.current;
            const origW = img ? getSourceWidth(img) : 100;
            const origH = img ? getSourceHeight(img) : 100;
            const nextCrop: CropState = { ...editStateRef.current.crop, aspect };
            const ratio = resolveCropTargetRatio(
              nextCrop,
              origW,
              origH,
              editStateRef.current.rotation
            );
            const fitted = fitCenteredCropForRatio(
              nextCrop,
              ratio,
              origW,
              origH,
              editStateRef.current.rotation
            );
            const next = { ...editStateRef.current, crop: fitted };
            editStateRef.current = next;
            setEditState(next);
            updateCropOverlayLayout();
          },
          onCustomRatioChange: (customW: number, customH: number) => {
            const img = originalImageRef.current;
            const origW = img ? getSourceWidth(img) : 100;
            const origH = img ? getSourceHeight(img) : 100;
            const nextCrop: CropState = {
              ...editStateRef.current.crop,
              aspect: 'custom',
              customW,
              customH,
            };
            const ratio = resolveCropTargetRatio(
              nextCrop,
              origW,
              origH,
              editStateRef.current.rotation
            );
            const fitted = fitCenteredCropForRatio(
              nextCrop,
              ratio,
              origW,
              origH,
              editStateRef.current.rotation
            );
            const next = { ...editStateRef.current, crop: fitted };
            editStateRef.current = next;
            setEditState(next);
            updateCropOverlayLayout();
          },
          onFlip: () => {
            const img = originalImageRef.current;
            const origW = img ? getSourceWidth(img) : 100;
            const origH = img ? getSourceHeight(img) : 100;
            const curCrop = editStateRef.current.crop;
            let nextCrop: CropState = { ...curCrop };
            if (curCrop.aspect === 'custom') {
              nextCrop = { ...curCrop, customW: curCrop.customH, customH: curCrop.customW };
            } else if (CROP_FLIP_PAIRS[curCrop.aspect]) {
              nextCrop = { ...curCrop, aspect: CROP_FLIP_PAIRS[curCrop.aspect]! };
            } else {
              nextCrop = {
                ...curCrop,
                width: Math.max(MIN_CROP_SIZE, curCrop.height),
                height: Math.max(MIN_CROP_SIZE, curCrop.width),
              };
            }
            const ratio = resolveCropTargetRatio(
              nextCrop,
              origW,
              origH,
              editStateRef.current.rotation
            );
            const fitted = ratio
              ? fitCenteredCropForRatio(
                  nextCrop,
                  ratio,
                  origW,
                  origH,
                  editStateRef.current.rotation
                )
              : nextCrop;
            const next = { ...editStateRef.current, crop: fitted };
            editStateRef.current = next;
            setEditState(next);
            updateCropOverlayLayout();
          },
          onRotate90: () => {
            const nextRot = (editStateRef.current.rotation + 90) % 360;
            const next = { ...editStateRef.current, rotation: nextRot };
            editStateRef.current = next;
            setEditState(next);
            renderPreviewNow(false);
          },
          onCancel: () => handleCancelPendingToolSession('crop'),
          onApply: () => handleApplyToolSession('crop'),
          onStraightenInput: (val: number) => {
            const next = { ...editStateRef.current, straighten: val };
            editStateRef.current = next;
            setEditState(next);
            schedulePreviewRender(true);
          },
          onStraightenCommit: () => {
            renderPreviewNow(false);
          },
          onStraightenReset: () => {
            const next = { ...editStateRef.current, straighten: 0 };
            editStateRef.current = next;
            setEditState(next);
            renderPreviewNow(false);
          },
        };

        const sharedCropNode = (
          <CropPanel
            active={showDesktopOrTablet || activeTab === 'crop'}
            disabled={!hasPhoto}
            crop={editState.crop}
            rotation={editState.rotation}
            straighten={editState.straighten}
            hasPendingChanges={hasPendingForTab('crop')}
            hideGeometry={true}
            hideApplyCancel={true}
            {...cropActions}
          />
        );

        const sharedQuickNode = (
          <QuickPanel
            active={showDesktopOrTablet || activeTab === 'quick'}
            disabled={!hasPhoto}
            activeActionId={activeQuickActionId}
            intensity={quickIntensity}
            canRevert={activeQuickActionId !== null && quickBaseStateRef.current !== null}
            grainSeed={editState.grainSeed}
            thumbSourceCanvas={presetThumbCanvasRef.current}
            thumbVersion={presetThumbVersion}
            previewRefEdge={previewRefEdge}
            onApplyAction={handleApplyQuickAction}
            onIntensityInput={handleQuickIntensityInput}
            onIntensityCommit={handleQuickIntensityCommit}
            onRevert={handleQuickRevert}
          />
        );

        const sharedGeometryNode = (
          <GeometryPanel
            active={showDesktopOrTablet || activeTab === 'geometry'}
            disabled={!hasPhoto}
            rotation={editState.rotation}
            straighten={editState.straighten}
            perspective={editState.perspective || createDefaultPerspective()}
            showPerspectiveGrid={showPerspectiveGrid}
            guidedUprightActive={guidedUprightActive}
            onRotate90={cropActions.onRotate90}
            onStraightenInput={cropActions.onStraightenInput}
            onStraightenCommit={cropActions.onStraightenCommit}
            onStraightenReset={cropActions.onStraightenReset}
            onResetGeometry={() => {
              guidedUprightActiveRef.current = false;
              setGuidedUprightActive(false);
              guidedActiveLineIndexRef.current = -1;
              setGuidedActiveLineIndex(-1);
              const next: EditState = {
                ...editStateRef.current,
                rotation: 0,
                straighten: 0,
                perspective: createDefaultPerspective(),
              };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
            onRunAutoUpright={handleRunAutoUpright}
            onToggleGuidedUpright={() => {
              const nextGuided = !guidedUprightActiveRef.current;
              guidedUprightActiveRef.current = nextGuided;
              setGuidedUprightActive(nextGuided);
              if (nextGuided && activeOverlayToolRef.current !== 'geometry') {
                syncPendingBaselinesFromState(editStateRef.current);
                activeOverlayToolRef.current = 'geometry';
                setActiveOverlayTool('geometry');
              }
              requestAnimationFrame(() => renderPreviewNow(false));
            }}
            onClearGuideLines={() => {
              const curPersp = editStateRef.current.perspective || createDefaultPerspective();
              guidedActiveLineIndexRef.current = -1;
              setGuidedActiveLineIndex(-1);
              const nextPersp: PerspectiveState = {
                ...curPersp,
                guidedLines: [],
                uprightMode: curPersp.uprightMode === 'guided' ? 'off' : curPersp.uprightMode,
                vertical: curPersp.uprightMode === 'guided' ? 0 : curPersp.vertical,
                horizontal: curPersp.uprightMode === 'guided' ? 0 : curPersp.horizontal,
                rotate: curPersp.uprightMode === 'guided' ? 0 : curPersp.rotate,
              };
              const next: EditState = { ...editStateRef.current, perspective: nextPersp };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
            onTogglePerspectiveGrid={() => {
              const nextGrid = !showPerspectiveGridRef.current;
              showPerspectiveGridRef.current = nextGrid;
              setShowPerspectiveGrid(nextGrid);
              requestAnimationFrame(() => renderPreviewNow(false));
            }}
            onToggleConstrainCrop={() => {
              const curPersp = editStateRef.current.perspective || createDefaultPerspective();
              const next: EditState = {
                ...editStateRef.current,
                perspective: {
                  ...curPersp,
                  constrainCrop: !curPersp.constrainCrop,
                },
              };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
            onPerspectiveInput={(prop, val) => {
              const curPersp = editStateRef.current.perspective || createDefaultPerspective();
              const nextPersp = sanitizePerspective({
                ...curPersp,
                [prop]: val,
                uprightMode: 'off',
              });
              const next: EditState = { ...editStateRef.current, perspective: nextPersp };
              editStateRef.current = next;
              setEditState(next);
              schedulePreviewRender(true);
            }}
            onPerspectiveCommit={() => {
              renderPreviewNow(false);
            }}
            onPerspectiveResetProp={(prop) => {
              const def = prop === 'scale' ? 100 : 0;
              const curPersp = editStateRef.current.perspective || createDefaultPerspective();
              const nextPersp = sanitizePerspective({
                ...curPersp,
                [prop]: def,
              });
              const next: EditState = { ...editStateRef.current, perspective: nextPersp };
              editStateRef.current = next;
              setEditState(next);
              renderPreviewNow(false);
            }}
          />
        );

        const sharedTextNode = (
          <TextPanel
            active={showDesktopOrTablet || activeTab === 'text'}
            disabled={!hasPhoto}
            layers={editState.textLayers || []}
            selectedTextId={selectedTextId}
            showText={showText}
            onAddText={handleAddTextLayer}
            onToggleShowText={() => {
              const next = !showTextRef.current;
              showTextRef.current = next;
              setShowText(next);
              updateTextOverlayLayout();
            }}
            onSelectLayer={(id) => {
              selectedTextIdRef.current = id;
              setSelectedTextId(id);
              updateTextOverlayLayout();
            }}
            onEditLayerText={openTextEditorForLayer}
            onToggleLayerVisible={handleToggleLayerVisible}
            onDuplicateLayer={handleDuplicateTextLayer}
            onReorderLayer={handleReorderTextLayer}
            onDeleteLayer={handleDeleteTextLayer}
            onPatchLayerLive={(id, patch) => patchTextLayer(id, patch, false)}
            onPatchLayerCommit={(id, patch) => patchTextLayer(id, patch, false)}
            onCommitSliderStep={() => {
              updateTextOverlayLayout();
            }}
          />
        );

        const canResetPreset =
          activePresetId !== null ||
          !areEditStatesEqual(editState, resetPresetAdjustmentsOnEditState(editState));

        const sharedPresetsNode = (
          <PresetsPanel
            active={showDesktopOrTablet || activeTab === 'presets'}
            disabled={!hasPhoto}
            builtinPresets={BUILTIN_PRESETS}
            userPresets={userPresets}
            favoriteIds={favoritePresetIds}
            activePresetId={activePresetId}
            presetAmount={presetAmount}
            canResetPreset={canResetPreset}
            editState={editState}
            presetThumbSourceCanvas={presetThumbCanvasRef.current}
            presetThumbVersion={presetThumbVersion}
            previewRefEdge={previewRefEdge}
            suggestedPresets={suggestedPresets}
            onRefreshSuggestions={() => setAdaptiveRefreshTick((t) => t + 1)}
            onSavePresetClick={() => setSavePresetOpen(true)}
            onApplyPreset={(preset) => {
              commitAllDirtyPendingTools({ silent: true, clearOverlay: false });
              const baseState =
                activePresetIdRef.current && presetBaseStateRef.current
                  ? presetBaseStateRef.current
                  : cloneEditState(editStateRef.current);
              presetBaseStateRef.current = baseState;
              activePresetIdRef.current = preset.id;
              setActivePresetId(preset.id);
              presetAmountRef.current = 100;
              setPresetAmount(100);

              const next = applyPresetToEditState(baseState, preset, 100);
              editStateRef.current = next;
              setEditState(next);
              syncPendingBaselinesFromState(next);
              renderPreviewNow(false);
              isPresetCommitRef.current = true;
              commitHistoryStep(`Preset: ${preset.name}`, next);
            }}
            onPresetAmountInput={(amount) => {
              const targetId = activePresetIdRef.current;
              const baseState = presetBaseStateRef.current;
              if (!targetId || !baseState) return;
              const preset = allPresets.find((p) => p.id === targetId);
              if (!preset) return;
              const clamped = Math.max(0, Math.min(100, Math.round(amount)));
              presetAmountRef.current = clamped;
              setPresetAmount(clamped);
              const next = applyPresetToEditState(baseState, preset, clamped);
              editStateRef.current = next;
              setEditState(next);
              syncPendingBaselinesFromState(next);
              schedulePreviewRender(true);
            }}
            onPresetAmountCommit={() => {
              const targetId = activePresetIdRef.current;
              const preset = targetId ? allPresets.find((p) => p.id === targetId) : null;
              schedulePreviewRender(false);
              if (preset) {
                isPresetCommitRef.current = true;
                commitHistoryStep(
                  `Preset: ${preset.name} (${presetAmountRef.current}%)`,
                  editStateRef.current
                );
              }
            }}
            onResetPreset={() => {
              commitAllDirtyPendingTools({ silent: true, clearOverlay: false });
              const next = presetBaseStateRef.current
                ? cloneEditState(presetBaseStateRef.current)
                : resetPresetAdjustmentsOnEditState(editStateRef.current);
              activePresetIdRef.current = null;
              setActivePresetId(null);
              presetAmountRef.current = 100;
              setPresetAmount(100);
              presetBaseStateRef.current = null;
              editStateRef.current = next;
              setEditState(next);
              syncPendingBaselinesFromState(next);
              renderPreviewNow(false);
              commitHistoryStep('Reset Preset', next);
              showToast('Preset effect removed', 1500);
            }}
            onToggleFavorite={(presetId) => {
              setFavoritePresetIds((prev) => {
                const exists = prev.includes(presetId);
                const next = exists
                  ? prev.filter((id) => id !== presetId)
                  : [presetId, ...prev];
                saveFavoritePresetIdsToLocalStorage(next);
                return next;
              });
            }}
            onDeleteCustomPreset={(preset) => {
              setConfirmModal({
                open: true,
                title: 'Delete Preset',
                message: `Delete custom preset "${preset.name}"?`,
                confirmText: 'Delete',
                isDanger: true,
                onConfirm: () => {
                  const next = userPresets.filter((p) => p.id !== preset.id);
                  setUserPresets(next);
                  saveUserPresetsToLocalStorage(next);
                  setFavoritePresetIds((prev) => {
                    if (!prev.includes(preset.id)) return prev;
                    const cleaned = prev.filter((id) => id !== preset.id);
                    saveFavoritePresetIdsToLocalStorage(cleaned);
                    return cleaned;
                  });
                  if (activePresetIdRef.current === preset.id) {
                    activePresetIdRef.current = null;
                    setActivePresetId(null);
                    presetAmountRef.current = 100;
                    setPresetAmount(100);
                    presetBaseStateRef.current = null;
                  }
                  scheduleCloudSync(3000);
                  showToast(`Deleted "${preset.name}"`);
                },
              });
            }}
          />
        );

        const sharedSnapshotsNode = (
          <SnapshotsPanel
            active={showDesktopOrTablet || activeTab === 'snapshots'}
            hasPhoto={hasPhoto}
            snapshots={activePhotoMeta?.snapshots || []}
            onSaveSnapshot={() => {
              commitAllDirtyPendingTools({ silent: true, clearOverlay: false });
              setSnapshotNameModal({ open: true, mode: 'create', snapshot: null });
            }}
            onRestoreSnapshot={(snap) => {
              commitAllDirtyPendingTools({ silent: true, clearOverlay: false });
              const next = mergeWithDefaultEditState(snap.editState);
              next.grainSeed = editStateRef.current.grainSeed || generatePhotoGrainSeed();
              editStateRef.current = next;
              setEditState(next);
              syncPendingBaselinesFromState(next);
              renderPreviewNow(false);
              commitHistoryStep(`Snapshot: ${snap.name}`, next);
              showToast(`Restored "${snap.name}"`);
            }}
            onRenameSnapshot={(snap) =>
              setSnapshotNameModal({ open: true, mode: 'rename', snapshot: snap })
            }
            onDeleteSnapshot={async (snap) => {
              const meta = activePhotoMetaRef.current;
              if (!meta) return;
              const nextSnaps = (meta.snapshots || []).filter((s) => s.id !== snap.id);
              const updated = await storageDb.updatePhotoMeta(meta.id, {
                snapshots: nextSnaps,
                updatedAt: Date.now(),
              });
              if (updated) {
                activePhotoMetaRef.current = updated;
                setActivePhotoMeta(updated);
                scheduleCloudSync(3000);
              }
              showToast(`Deleted snapshot "${snap.name}"`);
            }}
          />
        );

        const sharedHistoryNode = (
          <HistoryPanel
            active={showDesktopOrTablet || activeTab === 'history'}
            historyStack={historyStack}
            historyIndex={historyIndex}
            onJumpToIndex={handleJumpHistory}
          />
        );

        handleExportSinglePhotoRef.current = handleExportSinglePhoto;

        const syncStatusLabel = !hasPhoto
          ? ''
          : cloudSyncPhase === 'syncing_library' ||
              cloudSyncPhase === 'uploading' ||
              cloudSyncPhase === 'restoring'
            ? 'Syncing…'
            : cloudSyncPhase === 'waiting_wifi'
              ? 'Waiting Wi-Fi'
              : cloudSyncPhase === 'error'
                ? 'Sync error'
                : autosaveVisible
                  ? 'Saved'
                  : cloudConnected && cloudLastSyncedAt
                    ? 'Synced'
                    : 'Saved';

        const desktopToolSections = [
          { key: 'quick' as const, label: 'Quick', content: sharedQuickNode },
          { key: 'light' as const, label: 'Light', content: sharedLightNode },
          { key: 'color' as const, label: 'Color', content: sharedColorNode },
          { key: 'hsl' as const, label: 'HSL', content: sharedHslNode },
          { key: 'curve' as const, label: 'Curve', content: sharedCurveNode },
          { key: 'detail' as const, label: 'Detail', content: sharedDetailNode },
          { key: 'effects' as const, label: 'Effects', content: sharedEffectsNode },
          { key: 'grading' as const, label: 'Grading', content: sharedGradingNode },
          { key: 'geometry' as const, label: 'Geometry', content: sharedGeometryNode },
          { key: 'crop' as const, label: 'Crop', content: sharedCropNode },
          { key: 'lensBlur' as const, label: 'Lens Blur', content: sharedLensBlurNode },
          { key: 'masks' as const, label: 'Masks', content: sharedMasksNode },
          { key: 'retouch' as const, label: 'Retouch', content: sharedRetouchNode },
          { key: 'spot' as const, label: 'Heal', content: sharedSpotNode },
          { key: 'text' as const, label: 'Text', content: sharedTextNode },
        ];

        return (
          <EditorView
            visible={activeView === 'editor'}
            viewportTier={viewportTier}
            isTouchDevice={isTouchDevice}
            isPhoneLandscape={isPhoneLandscape}
            hasPhoto={hasPhoto}
            hasEdits={hasEdits}
            photoName={activePhotoMeta?.name || ''}
            syncStatusLabel={syncStatusLabel}
            canUndo={historyIndex > 0}
            canRedo={historyIndex >= 0 && historyIndex < historyStack.length - 1}
            hasCopiedEdits={Boolean(copiedEdits)}
            menuOpen={editorMenuOpen}
            isMaximized={isMaximized}
            leftPanelOpen={leftPanelOpen}
            rightPanelOpen={rightPanelOpen}
            leftPanelWidth={leftPanelWidth}
            rightPanelWidth={rightPanelWidth}
            phoneSheetState={phoneSheetState}
            preferredOpenSheetState={preferredOpenSheetState}
            phonePanelHidden={phonePanelHidden}
            floatingMiniBarOpen={floatingMiniBarOpen}
            language={settings.language}
            cloudConnected={cloudConnected}
            isComparingOriginal={isComparingOriginal}
            isShowingOriginalImg={isShowingOriginalImg}
            isHoldingBeforeRetouch={retouchHoldingBefore}
            originalFileUrl={originalFileUrl}
            rawPreviewOnly={Boolean(activePhotoMeta?.rawPreviewOnly)}
            rawProgressVisible={rawProgress.visible}
            rawProgressText={rawProgress.text}
            rawProgressPct={rawProgress.pct}
            isWbEyedropperActive={isWbEyedropperActive}
            dimensionsLabel={dimensionsLabel}
            autosaveVisible={autosaveVisible}
            activeTab={activeTab}
            lastUsedTool={lastUsedTool}
            activeOverlayTool={activeOverlayTool}
            geometryAngleDeg={editState.straighten + (editState.perspective?.rotate || 0)}
            focusedDesktopTool={focusedDesktopTool}
            desktopOpenSections={desktopOpenSections}
            hasPendingForTab={hasPendingForTab}
            tutorialLeftSection={tutorialLeftSection}
            tutorialRightSection={tutorialRightSection}
            activePhotoRating={activePhotoMeta?.rating || 0}
            activePhotoId={activePhotoMeta?.id || null}
            albums={albums}
            allPhotos={allPhotos}
            filteredPhotos={filteredPhotos}
            activeAlbumId={activeAlbumId}
            thumbUrls={thumbUrls}
            histogramCollapsed={histogramCollapsed}
            hasShadowClipping={hasShadowClipping}
            hasHighlightClipping={hasHighlightClipping}
            showShadowClipping={showShadowClipping}
            showHighlightClipping={showHighlightClipping}
            zoomControlVisible={hasPhoto && !isWbEyedropperActive}
            zoomMode={zoomMode}
            zoomPct={zoomPct}
            zoomIndicatorLabel={zoomIndicatorLabel}
            zoomPopoverOpen={zoomPopoverOpen}
            stageRef={stageRef}
            canvasWrapperRef={canvasWrapperRef}
            editorCanvasRef={editorCanvasRef}
            zoomDetailCanvasRef={zoomDetailCanvasRef}
            originalCompareImgRef={originalCompareImgRef}
            cropOverlayRef={cropOverlayRef}
            cropShadeBoxRef={cropShadeBoxRef}
            cropBoxRef={cropBoxRef}
            geometryOverlayRef={geometryOverlayRef}
            clippingOverlayRef={clippingOverlayRef}
            perspectiveOverlayRef={perspectiveOverlayRef}
            maskOverlayRef={maskOverlayRef}
            spotOverlayRef={spotOverlayRef}
            lensBlurOverlayRef={lensBlurOverlayRef}
            retouchOverlayRef={retouchOverlayRef}
            textOverlayRef={textOverlayRef}
            wbPickerOverlayRef={wbPickerOverlayRef}
            wbLoupeRef={wbLoupeRef}
            histogramCanvasRef={histogramCanvasRef}
            onBackToLibrary={() => void handleBackToLibrary()}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onToggleMaximize={handleToggleMaximize}
            onToggleLeftPanel={handleToggleLeftPanel}
            onToggleRightPanel={handleToggleRightPanel}
            onResizeLeftPanelWidth={(nextW) => {
              setLeftPanelWidth(nextW);
              writeStoredNumber(LEFT_PANEL_WIDTH_STORAGE_KEY, nextW);
            }}
            onResizeRightPanelWidth={(nextW) => {
              setRightPanelWidth(nextW);
              writeStoredNumber(RIGHT_PANEL_WIDTH_STORAGE_KEY, nextW);
            }}
            onChangePhoneSheetState={(next) => {
              setPhonePanelHidden(false);
              phoneSheetStateRef.current = next;
              setPhoneSheetState(next);
              if (next !== 'collapsed') {
                setPreferredOpenSheetState(next);
                try {
                  localStorage.setItem(PHONE_SHEET_SNAP_STORAGE_KEY, next);
                } catch {
                  // ignore
                }
              }
              if (next !== 'collapsed' && isPendingToolKey(activeTabRef.current)) {
                if (activeOverlayToolRef.current !== activeTabRef.current) {
                  syncPendingBaselinesFromState(editStateRef.current);
                  activeOverlayToolRef.current = activeTabRef.current;
                  setActiveOverlayTool(activeTabRef.current);
                  if (activeTabRef.current === 'retouch') {
                    void triggerRetouchFaceDetect(false);
                  }
                  requestAnimationFrame(() => renderPreviewNow(false));
                }
              }
            }}
            onToggleFloatingMiniBar={() => {
              setZoomPopoverOpen(false);
              setFloatingMiniBarOpen((prev) => {
                const next = !prev;
                writeStoredBoolean(FLOATING_MINI_BAR_OPEN_STORAGE_KEY, next);
                return next;
              });
            }}
            onRatePhoto={(star) => void handleSetActivePhotoRating(star)}
            onSelectAlbum={(albumId) => {
              setActiveAlbumId(albumId);
            }}
            onSelectPhotoFromLeftPanel={(photo) => {
              commitAllDirtyPendingTools({ silent: true, clearOverlay: true });
              void openPhotoInEditor(photo);
            }}
            onToggleMenu={() => {
              setZoomPopoverOpen(false);
              setEditorMenuOpen((o) => !o);
            }}
            onCopyEdits={() => {
              setEditorMenuOpen(false);
              setCopyEditsOpen(true);
            }}
            onPasteEdits={handlePasteEditsInEditor}
            onImportNewPhoto={() => {
              // Call picker synchronously inside user gesture before closing menu
              triggerImportPicker();
              setEditorMenuOpen(false);
            }}
            onOpenSettings={() => {
              setEditorMenuOpen(false);
              setSettingsOpen(true);
            }}
            onOpenLanguage={() => {
              setEditorMenuOpen(false);
              setSettingsOpen(true);
              window.setTimeout(() => {
                document.getElementById('settings-language-section')?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'start',
                });
              }, 80);
            }}
            onOpenBackupRestore={() => {
              setEditorMenuOpen(false);
              setSettingsOpen(true);
              window.setTimeout(() => {
                document.getElementById('settings-backup-section')?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'center',
                });
              }, 80);
            }}
            onOpenGoogleAccount={() => {
              setEditorMenuOpen(false);
              setSettingsOpen(true);
              window.setTimeout(() => {
                document.getElementById('settings-account-section')?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'center',
                });
              }, 80);
            }}
            onBatchExport={() => {
              setEditorMenuOpen(false);
              commitAllDirtyPendingTools({ silent: true, clearOverlay: true });
              setIsSelectMode(true);
              setActiveView('library');
              showToast('Select photos to batch export', 2200);
            }}
            onOpenPhotoInfo={() => {
              setEditorMenuOpen(false);
              if (activePhotoMetaRef.current) {
                handleOpenPhotoInfo(activePhotoMetaRef.current);
              }
            }}
            onOpenTutorial={startInteractiveTutorial}
            onOpenShortcuts={() => {
              setEditorMenuOpen(false);
              setShortcutsOpen(true);
            }}
            onAutoEnhance={() => {
              setEditorMenuOpen(false);
              handleApplyQuickAction('auto_enhance');
            }}
            onExport={() => void handleExportSinglePhoto()}
            onCancelWbEyedropper={() => {
              setIsWbEyedropperActive(false);
              if (wbLoupeRef.current) wbLoupeRef.current.classList.add('is-hidden');
            }}
            onToggleZoomPopover={() => {
              setEditorMenuOpen(false);
              setZoomPopoverOpen((o) => !o);
            }}
            onZoomSliderChange={(pct) => setZoomCustomScale(pct / 100, { fromSlider: true })}
            onApplyCustomZoomPct={(pct) => setZoomCustomScale(pct / 100)}
            onSelectZoomPreset={(preset) => {
              if (preset === 'fit') resetZoomToFit();
              else if (preset === 'fill') {
                if (!originalImageRef.current) return;
                const { fillScale } = getZoomFitAndFillScales();
                zoomModeRef.current = 'fill';
                zoomScaleRef.current = fillScale;
                zoomPanRef.current = { x: 0, y: 0 };
                applyZoomTransform();
                syncZoomIndicatorState();
                scheduleZoomDetailRender({ delayMs: 40 });
              } else if (preset === '100') {
                setZoomCustomScale(1.0);
              } else {
                setZoomCustomScale(2.0);
              }
            }}
            onStagePointerDown={onStagePointerDown}
            onStagePointerMove={onStagePointerMove}
            onStagePointerUp={onStagePointerUp}
            onStageWheel={onStageWheel}
            onCropPointerDown={onCropPointerDown}
            onMaskPointerDown={onMaskPointerDown}
            onMaskPointerMove={onMaskPointerMove}
            onMaskPointerUp={onMaskPointerUp}
            onMaskPointerLeave={() => {
              brushCursorRef.current = null;
              updateMaskOverlayLayout();
            }}
            onSpotPointerDown={handleAddOrDragSpot}
            onSpotPointerMove={onSpotPointerMove}
            onSpotPointerUp={onSpotPointerUp}
            onLensBlurPointerDown={onLensBlurPointerDown}
            onLensBlurPointerMove={onLensBlurPointerMove}
            onLensBlurPointerUp={onLensBlurPointerUp}
            onLensBlurPointerLeave={() => {
              lensBlurBrushCursorRef.current = null;
              updateLensBlurOverlayLayout();
            }}
            onRetouchPointerDown={onRetouchPointerDown}
            onRetouchPointerMove={onRetouchPointerMove}
            onRetouchPointerUp={onRetouchPointerUp}
            onRetouchPointerLeave={() => {
              retouchBrushCursorRef.current = null;
              updateRetouchOverlayLayout();
            }}
            onTextPointerDown={onTextPointerDown}
            onTextPointerMove={onTextPointerMove}
            onTextPointerUp={onTextPointerUp}
            onPerspectivePointerDown={onPerspectivePointerDown}
            onPerspectivePointerMove={onPerspectivePointerMove}
            onPerspectivePointerUp={onPerspectivePointerUp}
            onWbPointerDown={(e) => {
              e.stopPropagation();
              wbPointerIdRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              sampleWbNeutralAtClient(e.clientX, e.clientY, false);
            }}
            onWbPointerMove={(e) => {
              if (wbPointerIdRef.current !== e.pointerId) return;
              sampleWbNeutralAtClient(e.clientX, e.clientY, false);
            }}
            onWbPointerUp={(e) => {
              if (wbPointerIdRef.current !== e.pointerId) return;
              wbPointerIdRef.current = null;
              sampleWbNeutralAtClient(e.clientX, e.clientY, true);
            }}
            onWbPointerCancel={() => {
              wbPointerIdRef.current = null;
              if (wbLoupeRef.current) wbLoupeRef.current.classList.add('is-hidden');
            }}
            onCompareStart={() => {
              if (!hasPhoto) return;
              isComparingOriginalRef.current = true;
              setIsComparingOriginal(true);
              renderPreviewNow(false);
            }}
            onCompareEnd={() => {
              if (!isComparingOriginalRef.current) return;
              isComparingOriginalRef.current = false;
              setIsComparingOriginal(false);
              renderPreviewNow(false);
            }}
            onToggleCompare={() => {
              if (!hasPhoto) return;
              setEditorMenuOpen(false);
              const next = !isComparingOriginalRef.current;
              isComparingOriginalRef.current = next;
              setIsComparingOriginal(next);
              renderPreviewNow(false);
            }}
            onToggleShowOriginal={() => {
              if (!hasPhoto) return;
              setEditorMenuOpen(false);
              const next = !isShowingOriginalImgRef.current;
              isShowingOriginalImgRef.current = next;
              setIsShowingOriginalImg(next);
              if (next) {
                clearZoomDetailTile();
                if (cropOverlayRef.current) cropOverlayRef.current.classList.add('is-hidden');
                if (geometryOverlayRef.current) geometryOverlayRef.current.classList.add('is-hidden');
                if (perspectiveOverlayRef.current) perspectiveOverlayRef.current.classList.add('is-hidden');
                if (clippingOverlayRef.current) clippingOverlayRef.current.classList.add('is-hidden');
                if (maskOverlayRef.current) maskOverlayRef.current.classList.add('is-hidden');
                if (spotOverlayRef.current) spotOverlayRef.current.classList.add('is-hidden');
                if (lensBlurOverlayRef.current) lensBlurOverlayRef.current.classList.add('is-hidden');
                if (retouchOverlayRef.current) retouchOverlayRef.current.classList.add('is-hidden');
                if (textOverlayRef.current) textOverlayRef.current.classList.add('is-hidden');
              } else {
                requestAnimationFrame(() => renderPreviewNow(false));
              }
            }}
            onResetAll={() => {
              setEditorMenuOpen(false);
              handleResetAll();
            }}
            onToggleHistogramCollapse={handleToggleHistogramCollapse}
            onToggleShadowClipping={() => {
              const next = !showShadowClippingRef.current;
              showShadowClippingRef.current = next;
              setShowShadowClipping(next);
              refreshHistogramAndClipping(true);
            }}
            onToggleHighlightClipping={() => {
              const next = !showHighlightClippingRef.current;
              showHighlightClippingRef.current = next;
              setShowHighlightClipping(next);
              refreshHistogramAndClipping(true);
            }}
            onSelectTab={handleSelectTab}
            onApplyTool={(tab) => handleApplyToolSession(tab)}
            onCancelPendingTool={(tool) => handleCancelPendingToolSession(tool)}
            onToggleDesktopSection={handleToggleDesktopSection}
            onFocusDesktopSection={handleFocusDesktopSection}
            onInteractDesktopSection={handleInteractDesktopSection}
            onApplyDesktopSection={(key) => handleApplyToolSession(key)}
            onCancelDesktopSection={(key) => handleCancelPendingToolSession(key)}
            desktopToolSections={desktopToolSections}
            presetsPanelNode={sharedPresetsNode}
            snapshotsPanelNode={sharedSnapshotsNode}
            historyPanelNode={sharedHistoryNode}
          >
            {sharedQuickNode}
            {sharedLightNode}
            {sharedColorNode}
            {sharedHslNode}
            {sharedCurveNode}
            {sharedDetailNode}
            {sharedEffectsNode}
            {sharedGradingNode}
            {sharedGeometryNode}
            {sharedCropNode}
            {sharedMasksNode}
            {sharedSpotNode}
            {sharedLensBlurNode}
            {sharedRetouchNode}
            {sharedTextNode}
            {sharedPresetsNode}
            {sharedSnapshotsNode}
            {sharedHistoryNode}
          </EditorView>
        );
      })()}

      {/* Modals */}
      <SavePresetModal
        open={savePresetOpen}
        onCancel={() => setSavePresetOpen(false)}
        onSave={(name, includeGrain) => {
          const newPreset: PresetRecord = {
            id: generateId('preset'),
            name,
            builtIn: false,
            createdAt: Date.now(),
            values: extractAdjustmentValues(editStateRef.current, { includeGrain }),
          };
          const next = [newPreset, ...userPresets];
          setUserPresets(next);
          saveUserPresetsToLocalStorage(next);
          setSavePresetOpen(false);
          scheduleCloudSync(3000);
          showToast(`Saved preset "${name}"`);
        }}
      />

      <ConfirmModal
        open={confirmModal.open}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmText={confirmModal.confirmText}
        isDanger={confirmModal.isDanger}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, open: false }))}
        onConfirm={() => {
          const fn = confirmModal.onConfirm;
          setConfirmModal((prev) => ({ ...prev, open: false }));
          if (fn) void fn();
        }}
      />

      <BatchExportModal
        open={batchExportModal.open}
        step={batchExportModal.step}
        selectedCount={selectedPhotosList.length}
        options={batchExportOptions}
        progressCurrent={batchExportModal.progressCurrent}
        progressTotal={batchExportModal.progressTotal}
        progressName={batchExportModal.progressName}
        summaryTitle={batchExportModal.summaryTitle}
        summarySubtitle={batchExportModal.summarySubtitle}
        failedItems={batchExportModal.failedItems}
        onChangeOptions={setBatchExportOptions}
        onCancelOptions={() => setBatchExportModal((prev) => ({ ...prev, open: false }))}
        onStartExport={() => void handleStartBatchExport()}
        onCancelProgress={() => {
          batchCancelledRef.current = true;
        }}
        onCloseSummary={() => {
          setBatchExportModal((prev) => ({ ...prev, open: false }));
          setIsSelectMode(false);
          setSelectedPhotoIds(new Set());
        }}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        lastBackupInfo={lastBackupInfo}
        backupReminderVisible={backupReminder.show}
        backupReminderText={backupReminder.text}
        cloudConnected={cloudConnected}
        cloudAuthStatus={cloudAuthStatus}
        cloudProfile={cloudProfile}
        cloudSyncPhase={cloudSyncPhase}
        cloudTransferProgress={cloudTransferProgress}
        cloudUsage={cloudUsage}
        cloudError={cloudError}
        cloudLastSyncedAt={cloudLastSyncedAt}
        cloudOnlyCount={cloudOnlyCount}
        onGoogleSignIn={() => void handleGoogleSignIn()}
        onGoogleReconnect={() => void handleGoogleReconnect()}
        onGoogleSignOut={() => void handleGoogleSignOut()}
        onCloudSyncNow={() => void runCloudSync({ manual: true })}
        onCloudRetryUpload={() => void runCloudSync({ manual: true })}
        onCloudCancelTransfer={handleCloudCancelTransfer}
        onCloudRestoreAll={() => {
          setSettingsOpen(false);
          void handleRestoreAllFromCloud();
        }}
        onDeleteCloudData={handleDeleteCloudData}
        onClose={() => setSettingsOpen(false)}
        onOpenTutorial={startInteractiveTutorial}
        onUpdateSettings={(next) => {
          const prevOriginals = settingsRef.current.cloudBackupOriginals;
          const prevWifi = settingsRef.current.cloudWifiOnly;
          const prevShowHistogram = settingsRef.current.showHistogram;
          settingsRef.current = next;
          setSettings(next);
          persistAppSettings(next);
          if (next.showHistogram !== prevShowHistogram) {
            const collapsedNext = !next.showHistogram;
            setHistogramCollapsed(collapsedNext);
            writeStoredBoolean(HISTOGRAM_COLLAPSED_STORAGE_KEY, collapsedNext);
            if (!collapsedNext) {
              requestAnimationFrame(() => refreshHistogramAndClipping(true));
            }
          }
          setBatchExportOptions((prev) => ({
            ...prev,
            format: next.exportFormat,
            quality: next.exportQuality,
            removeMetadata: next.removeMetadata,
          }));
          if (
            (!prevOriginals && next.cloudBackupOriginals) ||
            (prevWifi && !next.cloudWifiOnly)
          ) {
            scheduleCloudSync(250);
          } else {
            scheduleCloudSync(3000);
          }
        }}
        onBackupEditsJson={() => void handleBackupEditsJson()}
        onBackupWithPhotosZip={() => void handleBackupWithPhotosZip()}
        onRestoreBackupFile={(file) => void handleRestoreBackupFile(file)}
        onClearAllAutoTags={handleClearAllAutoTags}
        onClearAllData={() => {
          setConfirmModal({
            open: true,
            title: 'Clear All Data',
            message:
              'Remove all saved photos, albums, custom presets, and preferences from this device?',
            confirmText: 'Clear All',
            isDanger: true,
            onConfirm: async () => {
              clearEphemeralFacesCache();
              await storageDb.clearAllData();
              try {
                localStorage.removeItem(LAST_BACKUP_STORAGE_KEY);
                localStorage.removeItem(HISTOGRAM_COLLAPSED_STORAGE_KEY);
                localStorage.removeItem(LEFT_PANEL_OPEN_STORAGE_KEY);
                localStorage.removeItem(RIGHT_PANEL_OPEN_STORAGE_KEY);
              } catch {
                // ignore
              }
              saveUserPresetsToLocalStorage([]);
              setUserPresets([]);
              setLastBackupInfo(null);
              const defSettings = { ...DEFAULT_APP_SETTINGS };
              setSettings(defSettings);
              persistAppSettings(defSettings);
              setHistogramCollapsed(!defSettings.showHistogram);
              setLeftPanelOpen(true);
              setRightPanelOpen(true);
              activePhotoMetaRef.current = null;
              setActivePhotoMeta(null);
              setActiveAlbumId(null);
              setSettingsOpen(false);
              setActiveView('library');
              await refreshLibrary();
              showToast('All local data cleared');
            },
          });
        }}
      />

      <PhotoInfoModal
        open={photoInfoState.open}
        photo={activePhotoInfoRecord}
        albums={albums}
        thumbUrl={activePhotoInfoRecord ? thumbUrls.get(activePhotoInfoRecord.id) || null : null}
        scanningSingle={photoInfoState.scanning}
        modelProgress={photoInfoState.modelProgress}
        scanError={photoInfoState.error}
        onClose={() =>
          setPhotoInfoState({
            open: false,
            photoId: null,
            scanning: false,
            modelProgress: null,
            error: null,
          })
        }
        onRemoveTag={(photo, tag) => void handleRemovePhotoTag(photo, tag)}
        onAddCustomTag={(photo, tag) => void handleAddCustomTag(photo, tag)}
        onScanPhotoTags={(photo) => void handleScanSinglePhotoTags(photo)}
      />

      <PsdWarningModal
        open={psdWarning.open}
        message={psdWarning.message}
        onSelect={(choice) => {
          const resolve = psdWarning.resolve;
          setPsdWarning({ open: false, message: '', resolve: null });
          if (resolve) resolve(choice);
        }}
      />

      <RawWarningModal
        open={rawWarning.open}
        message={rawWarning.message}
        onSelect={(choice) => {
          const resolve = rawWarning.resolve;
          setRawWarning({ open: false, message: '', resolve: null });
          if (resolve) resolve(choice);
        }}
      />

      <OnboardingModal
        open={onboardingOpen}
        onDismiss={() => {
          setOnboardingOpen(false);
          try {
            localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
          } catch {
            // ignore
          }
        }}
      />

      <AlbumNameModal
        open={albumNameModal.open}
        mode={albumNameModal.mode}
        initialName={albumNameModal.album?.name || ''}
        onCancel={() =>
          setAlbumNameModal({ open: false, mode: 'create', album: null, fromAddToAlbum: false })
        }
        onSave={async (name) => {
          if (albumNameModal.mode === 'rename' && albumNameModal.album) {
            await storageDb.renameAlbum(albumNameModal.album.id, name);
            showToast(`Renamed album to "${name}"`);
          } else {
            const created = await storageDb.createAlbum(name);
            if (albumNameModal.fromAddToAlbum && selectedPhotosList.length > 0) {
              await storageDb.addPhotosToAlbums(
                selectedPhotosList.map((p) => p.id),
                [created.id]
              );
              setAddToAlbumOpen(false);
              setSelectedPhotoIds(new Set());
              setIsSelectMode(false);
              showToast(`Added to "${name}"`);
            } else {
              showToast(`Created album "${name}"`);
            }
          }
          setAlbumNameModal({ open: false, mode: 'create', album: null, fromAddToAlbum: false });
          await refreshLibrary();
          scheduleCloudSync(3000);
        }}
      />

      <AddToAlbumModal
        open={addToAlbumOpen}
        albums={albums}
        selectedPhotos={selectedPhotosList}
        onNewAlbumClick={() =>
          setAlbumNameModal({ open: true, mode: 'create', album: null, fromAddToAlbum: true })
        }
        onCancel={() => setAddToAlbumOpen(false)}
        onConfirm={async (albumIds) => {
          await storageDb.addPhotosToAlbums(
            selectedPhotosList.map((p) => p.id),
            albumIds
          );
          setAddToAlbumOpen(false);
          setSelectedPhotoIds(new Set());
          setIsSelectMode(false);
          await refreshLibrary();
          scheduleCloudSync(3000);
          showToast('Added to selected albums');
        }}
      />

      <CopyEditsModal
        open={copyEditsOpen}
        onCancel={() => setCopyEditsOpen(false)}
        onConfirm={handleConfirmCopyEdits}
      />

      <SnapshotNameModal
        open={snapshotNameModal.open}
        mode={snapshotNameModal.mode}
        initialName={
          snapshotNameModal.mode === 'rename'
            ? snapshotNameModal.snapshot?.name || ''
            : `Snapshot ${(activePhotoMeta?.snapshots?.length || 0) + 1}`
        }
        onCancel={() => setSnapshotNameModal({ open: false, mode: 'create', snapshot: null })}
        onSave={async (name) => {
          const meta = activePhotoMetaRef.current;
          if (!meta) return;
          let nextSnaps = Array.isArray(meta.snapshots) ? [...meta.snapshots] : [];
          if (snapshotNameModal.mode === 'rename' && snapshotNameModal.snapshot) {
            nextSnaps = nextSnaps.map((s) =>
              s.id === snapshotNameModal.snapshot!.id ? { ...s, name } : s
            );
          } else {
            nextSnaps.unshift({
              id: generateId('snap'),
              name,
              createdAt: Date.now(),
              editState: {
                ...extractAdjustmentValues(editStateRef.current, { includeGrain: true }),
                textLayers: cloneTextLayers(editStateRef.current.textLayers),
              },
            });
          }
          const updated = await storageDb.updatePhotoMeta(meta.id, {
            snapshots: nextSnaps,
            updatedAt: Date.now(),
          });
          if (updated) {
            activePhotoMetaRef.current = updated;
            setActivePhotoMeta(updated);
            scheduleCloudSync(3000);
          }
          setSnapshotNameModal({ open: false, mode: 'create', snapshot: null });
          showToast(
            snapshotNameModal.mode === 'rename'
              ? `Renamed snapshot to "${name}"`
              : `Saved snapshot "${name}"`
          );
        }}
      />

      <TextEditModal
        open={textEditModal.open}
        initialText={textEditModal.initialText}
        fontId={textEditModal.fontId}
        onLiveChange={(draftText) => {
          if (textEditModal.layerId) {
            patchTextLayer(textEditModal.layerId, { text: draftText }, false);
          }
        }}
        onCancel={() => {
          if (textEditModal.layerId) {
            patchTextLayer(
              textEditModal.layerId,
              { text: textEditModal.initialText },
              false
            );
          }
          setTextEditModal((prev) => ({ ...prev, open: false, layerId: null }));
        }}
        onDone={(finalText) => {
          const targetId = textEditModal.layerId;
          setTextEditModal((prev) => ({ ...prev, open: false, layerId: null }));
          if (!targetId) return;
          const sanitized = finalText.length > 0 ? finalText : 'Tap to edit';
          patchTextLayer(targetId, { text: sanitized }, false);
        }}
      />

      <BatchEditsModal
        open={batchEditsModal.open}
        step={batchEditsModal.step}
        progressTitle={batchEditsModal.progressTitle}
        progressCurrent={batchEditsModal.progressCurrent}
        progressTotal={batchEditsModal.progressTotal}
        progressName={batchEditsModal.progressName}
        summaryTitle={batchEditsModal.summaryTitle}
        summarySubtitle={batchEditsModal.summarySubtitle}
        failedItems={batchEditsModal.failedItems}
        onCancelProgress={() => {
          batchCancelledRef.current = true;
        }}
        onCloseSummary={() => {
          setBatchEditsModal((prev) => ({ ...prev, open: false }));
          setIsSelectMode(false);
          setSelectedPhotoIds(new Set());
        }}
      />

      <BackupProgressModal
        open={backupProgressModal.open}
        step={backupProgressModal.step}
        progressTitle={backupProgressModal.progressTitle}
        progressText={backupProgressModal.progressText}
        progressName={backupProgressModal.progressName}
        progressPct={backupProgressModal.progressPct}
        summaryTitle={backupProgressModal.summaryTitle}
        summarySubtitle={backupProgressModal.summarySubtitle}
        summaryExtra={backupProgressModal.summaryExtra}
        skippedItems={backupProgressModal.skippedItems}
        onCancelProgress={() => {
          backupCancelledRef.current = true;
        }}
        onCloseSummary={() => setBackupProgressModal((prev) => ({ ...prev, open: false }))}
      />

      <BackupSavePromptModal
        promptState={backupSavePrompt}
        onPicker={async () => {
          const p = backupSavePrompt;
          if (!p) return;
          setBackupSavePrompt(null);
          try {
            const res = await saveBackupWithFilePicker(p.blob, p.filename, p.mimeType);
            if (res.status !== 'cancelled') {
              const mode = p.filename.endsWith('.zip') ? 'zip' : 'json';
              setLastBackupInfo(saveLastBackupInfo(mode));
              showToast('Backup saved');
            }
          } catch (err) {
            showErrorToast('Could not save backup', err);
          }
        }}
        onShare={async () => {
          const p = backupSavePrompt;
          if (!p) return;
          setBackupSavePrompt(null);
          try {
            const res = await shareBackupWithSystemSheet(p.blob, p.filename, p.mimeType);
            if (res.status !== 'cancelled') {
              const mode = p.filename.endsWith('.zip') ? 'zip' : 'json';
              setLastBackupInfo(saveLastBackupInfo(mode));
              showToast('Backup shared');
            }
          } catch (err) {
            showErrorToast('Could not share backup', err);
          }
        }}
        onDownload={() => {
          const p = backupSavePrompt;
          if (!p) return;
          setBackupSavePrompt(null);
          downloadBackupNormally(p.blob, p.filename);
          const mode = p.filename.endsWith('.zip') ? 'zip' : 'json';
          setLastBackupInfo(saveLastBackupInfo(mode));
          showToast('Backup downloaded');
        }}
        onCancel={() => setBackupSavePrompt(null)}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {activeView === 'editor' && importNotices.length > 0 && (
        <div
          id="editor-import-status-banner"
          className={
            importNotices.some((n) => n.variant === 'error')
              ? 'import-status-banner import-status-banner-floating'
              : 'import-status-banner import-status-banner-floating is-warning'
          }
          role="alert"
          aria-live="assertive"
        >
          <div className="import-status-banner-head">
            <span className="import-status-banner-title">
              {importNotices.some((n) => n.variant === 'error')
                ? 'Photo Import Problem'
                : 'Storage Notice (Kept Open in Session)'}
            </span>
            <button
              type="button"
              className="import-status-dismiss-all"
              onClick={() => setImportNotices([])}
            >
              Dismiss
            </button>
          </div>
          <ul className="import-status-list">
            {importNotices.map((notice) => (
              <li key={notice.id} className="import-status-item">
                <div className="import-status-item-copy">
                  <span className="import-status-file">
                    {notice.fileName}
                    {notice.fileSizeLabel && (
                      <span className="import-status-size">({notice.fileSizeLabel})</span>
                    )}
                  </span>
                  <span className="import-status-reason">{notice.reason}</span>
                </div>
                <button
                  type="button"
                  className="import-status-item-close"
                  aria-label={`Dismiss notice for ${notice.fileName}`}
                  onClick={() =>
                    setImportNotices((prev) => prev.filter((item) => item.id !== notice.id))
                  }
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tutorialOpen && (
        <Suspense fallback={null}>
          <LazyTutorialOverlay
            open={tutorialOpen}
            stepIndex={tutorialStepIndex}
            onBack={() => goToTutorialStep(tutorialStepIndex - 1)}
            onNext={() => goToTutorialStep(tutorialStepIndex + 1)}
            onSkip={closeInteractiveTutorial}
            onFinish={closeInteractiveTutorial}
          />
        </Suspense>
      )}

      <Toast message={toast.message} visible={toast.visible} variant={toast.variant} />
    </>
  );
};
