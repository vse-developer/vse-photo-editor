import { imageFormats, storageDb, zipBuilder } from './index';
import {
  DEFAULT_APP_SETTINGS,
  doesEditStateHaveEdits,
  extractAdjustmentValues,
  generateId,
  generatePhotoGrainSeed,
  mergeWithDefaultEditState,
  serializeLensBlurForJson,
  serializeRetouchForJson,
} from './editState';
import {
  copyPhotoSourceToMemory,
  createThumbnailBlob,
  decodeForImport,
  disposeDecodedSource,
  drawResampledStepwise,
  getSourceHeight,
  getSourceWidth,
  getTargetPreviewDimension,
  renderTransformedFrame,
  resolvePhotoMimeType,
} from './imagePipeline';
import { loadUserPresetsFromLocalStorage, sanitizeUserPreset } from './presets';
import { decodeMaskBytesCompact, encodeMaskBytesCompact, isAiMask, isAiMaskType } from './aiMasking';
import type {
  AlbumRecord,
  AppLanguage,
  AppSettings,
  BackupSaveMethod,
  BackupSavePromptState,
  EditState,
  ExportFormat,
  LastBackupInfo,
  PhotoFlag,
  PhotoRecord,
  PhotoTagItem,
  PresetRecord,
  SnapshotRecord,
} from '../types/editor';
import type { VseAdjustmentEngineInstance } from './shaderEngine.d';
import type { ZipArchiveEntry } from './zipBuilder.d';

export const APP_VERSION = '1.0';
export const SETTINGS_STORAGE_KEY = 'vse_settings_v1';
export const LAST_BACKUP_STORAGE_KEY = 'vse_last_backup_v1';
export const FIRST_ACTIVITY_STORAGE_KEY = 'vse_first_activity_v1';
export const ONBOARDING_STORAGE_KEY = 'vse_onboarding_dismissed_v1';
export const BACKUP_REMINDER_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;

export const VALID_EXPORT_SETTINGS_FORMATS = new Set<ExportFormat>([
  'original',
  'jpeg',
  'png',
  'webp',
  'tiff',
  'psd',
]);
export const VALID_BACKUP_SAVE_METHODS = new Set<BackupSaveMethod>([
  'ask',
  'share',
  'download',
]);
export const VALID_APP_LANGUAGES = new Set<AppLanguage>([
  'en',
  'es',
  'fr',
  'de',
  'pt',
  'ja',
]);

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const normalized = imageFormats
      ? imageFormats.normalizeFormatName(parsed.exportFormat)
      : parsed.exportFormat === 'png'
        ? 'png'
        : 'jpeg';
    const exportFormat: ExportFormat = VALID_EXPORT_SETTINGS_FORMATS.has(
      normalized as ExportFormat
    )
      ? (normalized as ExportFormat)
      : DEFAULT_APP_SETTINGS.exportFormat;
    const rawQuality = Number(parsed.exportQuality);
    const exportQuality = Number.isFinite(rawQuality)
      ? Math.max(50, Math.min(100, Math.round(rawQuality)))
      : DEFAULT_APP_SETTINGS.exportQuality;
    const backupSaveMethod: BackupSaveMethod = VALID_BACKUP_SAVE_METHODS.has(
      parsed.backupSaveMethod as BackupSaveMethod
    )
      ? (parsed.backupSaveMethod as BackupSaveMethod)
      : DEFAULT_APP_SETTINGS.backupSaveMethod;
    return {
      exportFormat,
      exportQuality,
      removeMetadata: Boolean(parsed.removeMetadata),
      showHistogram:
        typeof parsed.showHistogram === 'boolean'
          ? parsed.showHistogram
          : DEFAULT_APP_SETTINGS.showHistogram,
      backupSaveMethod,
      cloudBackupOriginals: Boolean(parsed.cloudBackupOriginals),
      cloudWifiOnly:
        typeof parsed.cloudWifiOnly === 'boolean'
          ? parsed.cloudWifiOnly
          : DEFAULT_APP_SETTINGS.cloudWifiOnly,
      autoTagPhotos:
        typeof parsed.autoTagPhotos === 'boolean'
          ? parsed.autoTagPhotos
          : DEFAULT_APP_SETTINGS.autoTagPhotos,
      language: VALID_APP_LANGUAGES.has(parsed.language as AppLanguage)
        ? (parsed.language as AppLanguage)
        : DEFAULT_APP_SETTINGS.language,
      updatedAt:
        typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : undefined,
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export function persistAppSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function loadLastBackupInfo(): LastBackupInfo | null {
  try {
    const raw = localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastBackupInfo>;
    const ts = Number(parsed.timestamp);
    if (!Number.isFinite(ts) || ts <= 0) return null;
    const mode =
      parsed.mode === 'zip' || parsed.mode === 'restore' ? parsed.mode : 'json';
    return { timestamp: ts, mode };
  } catch {
    return null;
  }
}

export function saveLastBackupInfo(mode: 'json' | 'zip' | 'restore'): LastBackupInfo {
  const info: LastBackupInfo = { timestamp: Date.now(), mode };
  try {
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, JSON.stringify(info));
  } catch {
    // ignore
  }
  return info;
}

export function ensureFirstActivityTimestamp(): number {
  try {
    const existing = Number(localStorage.getItem(FIRST_ACTIVITY_STORAGE_KEY));
    if (Number.isFinite(existing) && existing > 0) return existing;
    const now = Date.now();
    localStorage.setItem(FIRST_ACTIVITY_STORAGE_KEY, String(now));
    return now;
  } catch {
    return Date.now();
  }
}

export function formatBackupAgeText(lastInfo: LastBackupInfo | null): string {
  if (!lastInfo || !lastInfo.timestamp) return 'Last backup: Never';
  const diffMs = Math.max(0, Date.now() - lastInfo.timestamp);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Last backup: Just now';
  if (mins < 60) return `Last backup: ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Last backup: ${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `Last backup: ${days}d ago`;
  return `Last backup: ${new Date(lastInfo.timestamp).toLocaleDateString()}`;
}

export function shouldShowBackupReminder(
  totalPhotoCount: number,
  lastInfo: LastBackupInfo | null,
  dismissed: boolean
): { show: boolean; text: string } {
  if (dismissed || totalPhotoCount <= 0) {
    return { show: false, text: '' };
  }
  const now = Date.now();
  if (lastInfo && lastInfo.timestamp) {
    const elapsed = now - lastInfo.timestamp;
    if (elapsed >= BACKUP_REMINDER_INTERVAL_MS) {
      const days = Math.floor(elapsed / (24 * 60 * 60 * 1000));
      return {
        show: true,
        text: `It has been ${days} days since your last backup.`,
      };
    }
    return { show: false, text: '' };
  }
  const firstActivity = ensureFirstActivityTimestamp();
  if (now - firstActivity >= BACKUP_REMINDER_INTERVAL_MS) {
    return {
      show: true,
      text: 'You have saved photos for over 30 days without a backup.',
    };
  }
  return { show: false, text: '' };
}

export interface BackupSaveCapabilities {
  hasSavePicker: boolean;
  hasShareSheet: boolean;
}

export function getBackupSaveCapabilities(): BackupSaveCapabilities {
  const win = window as unknown as {
    showSaveFilePicker?: (opts?: unknown) => Promise<unknown>;
  };
  const hasSavePicker = typeof win.showSaveFilePicker === 'function';
  let hasShareSheet = false;
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      if (typeof navigator.canShare === 'function') {
        const probeFile = new File(['{}'], 'vse_probe.json', {
          type: 'application/json',
        });
        hasShareSheet = Boolean(navigator.canShare({ files: [probeFile] }));
      } else {
        hasShareSheet = true;
      }
    } catch {
      hasShareSheet = false;
    }
  }
  return { hasSavePicker, hasShareSheet };
}

export function resolveEffectiveBackupSaveMethod(
  preferred: BackupSaveMethod,
  caps: BackupSaveCapabilities
): BackupSaveMethod {
  if (preferred === 'share' && caps.hasShareSheet) return 'share';
  if (preferred === 'download') return 'download';
  if (preferred === 'share' && !caps.hasShareSheet) return 'ask';
  return 'ask';
}

export interface BackupDeliveryResult {
  status: 'saved' | 'shared' | 'downloaded' | 'cancelled' | 'needs_prompt';
  method: string;
  promptState?: BackupSavePromptState;
}

export async function saveBackupWithFilePicker(
  blob: Blob,
  filename: string,
  mimeType: string
): Promise<BackupDeliveryResult> {
  const win = window as unknown as {
    showSaveFilePicker?: (opts: unknown) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };
  if (typeof win.showSaveFilePicker !== 'function') {
    return { status: 'cancelled', method: 'unsupported' };
  }
  const isZip = filename.toLowerCase().endsWith('.zip');
  try {
    const handle = await win.showSaveFilePicker({
      suggestedName: filename,
      types: [
        {
          description: isZip ? 'VSE Full Backup Archive' : 'VSE JSON Backup',
          accept: {
            [mimeType]: [isZip ? '.zip' : '.json'],
          },
        },
      ],
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { status: 'saved', method: 'picker' };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'cancelled', method: 'picker' };
    }
    throw err;
  }
}

export async function shareBackupWithSystemSheet(
  blob: Blob,
  filename: string,
  mimeType: string
): Promise<BackupDeliveryResult> {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return { status: 'cancelled', method: 'unsupported' };
  }
  const file = new File([blob], filename, { type: mimeType });
  if (typeof navigator.canShare === 'function' && !navigator.canShare({ files: [file] })) {
    return { status: 'cancelled', method: 'unsupported' };
  }
  try {
    await navigator.share({
      files: [file],
      title: filename,
    });
    return { status: 'shared', method: 'share' };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'cancelled', method: 'share' };
    }
    throw err;
  }
}

export function downloadBackupNormally(
  blob: Blob,
  filename: string
): BackupDeliveryResult {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { status: 'downloaded', method: 'download' };
}

export async function deliverBackupBlob(
  blob: Blob,
  filename: string,
  mimeType: string,
  preferredMethod: BackupSaveMethod
): Promise<BackupDeliveryResult> {
  const cleanMime =
    mimeType || (filename.toLowerCase().endsWith('.zip') ? 'application/zip' : 'application/json');
  const caps = getBackupSaveCapabilities();
  const effectiveMethod = resolveEffectiveBackupSaveMethod(preferredMethod, caps);

  if (effectiveMethod === 'download') {
    return downloadBackupNormally(blob, filename);
  }

  if (effectiveMethod === 'share') {
    try {
      const shareRes = await shareBackupWithSystemSheet(blob, filename, cleanMime);
      if (shareRes.status === 'shared' || shareRes.status === 'cancelled') {
        return shareRes;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return {
          status: 'needs_prompt',
          method: 'prompt',
          promptState: {
            blob,
            filename,
            mimeType: cleanMime,
            subtitle: 'Tap below to open the Share sheet or download your backup.',
          },
        };
      }
      if (!(err instanceof DOMException) || err.name !== 'SecurityError') {
        throw err;
      }
    }
    return downloadBackupNormally(blob, filename);
  }

  if (caps.hasSavePicker) {
    try {
      const pickerRes = await saveBackupWithFilePicker(blob, filename, cleanMime);
      if (pickerRes.status === 'saved' || pickerRes.status === 'cancelled') {
        return pickerRes;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return {
          status: 'needs_prompt',
          method: 'prompt',
          promptState: {
            blob,
            filename,
            mimeType: cleanMime,
            subtitle: 'Tap below to choose where to save your backup file.',
          },
        };
      }
      if (
        !(err instanceof DOMException) ||
        (err.name !== 'SecurityError' && err.name !== 'TypeError')
      ) {
        throw err;
      }
    }
  }

  if (caps.hasShareSheet) {
    try {
      const shareRes = await shareBackupWithSystemSheet(blob, filename, cleanMime);
      if (shareRes.status === 'shared' || shareRes.status === 'cancelled') {
        return shareRes;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return {
          status: 'needs_prompt',
          method: 'prompt',
          promptState: {
            blob,
            filename,
            mimeType: cleanMime,
            subtitle: 'Tap below to open the Share sheet or download your backup.',
          },
        };
      }
      if (!(err instanceof DOMException) || err.name !== 'SecurityError') {
        throw err;
      }
    }
  }

  return downloadBackupNormally(blob, filename);
}

export function buildBackupFilename(ext: 'json' | 'zip'): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `VSE_Backup_${stamp}.${ext}`;
}

export function sanitizeZipLeafFilename(name: string, index: number): string {
  const clean = String(name || `photo_${index}`)
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .trim();
  return clean || `photo_${index}`;
}

export function serializeEditStateForBackup(state: Partial<EditState>): Record<string, unknown> {
  const merged = mergeWithDefaultEditState(state);
  const serializedMasks = (merged.masks || []).map((m) => {
    if (m.type === 'brush' && m.maskData instanceof Uint8Array) {
      return {
        ...m,
        maskData: encodeMaskBytesCompact(m.maskData),
      };
    }
    if (isAiMask(m)) {
      return {
        ...m,
        maskData: m.maskData instanceof Uint8Array ? encodeMaskBytesCompact(m.maskData) : [],
        baseData: m.baseData instanceof Uint8Array ? encodeMaskBytesCompact(m.baseData) : [],
        personLabels:
          m.personLabels instanceof Uint8Array
            ? encodeMaskBytesCompact(m.personLabels)
            : undefined,
      };
    }
    return m;
  });
  const lb = merged.lensBlur;
  const serializedLensBlur = serializeLensBlurForJson(lb);
  const rt = merged.retouch;
  const hasManualBrush =
    rt.manualBrushData instanceof Uint8Array && rt.manualBrushData.some((v) => v > 0);
  const serializedRetouch = {
    ...rt,
    manualBrushData: hasManualBrush ? encodeMaskBytesCompact(rt.manualBrushData) : [],
  };
  return {
    ...merged,
    masks: serializedMasks,
    lensBlur: serializedLensBlur,
    retouch: serializedRetouch,
  };
}

export function deserializeEditStateFromBackup(raw: unknown): EditState {
  if (!raw || typeof raw !== 'object') {
    return mergeWithDefaultEditState(null);
  }
  const obj = raw as Record<string, unknown>;
  const restoredMasks = Array.isArray(obj.masks)
    ? obj.masks.map((m) => {
        if (!m || typeof m !== 'object') return m;
        const bm = m as Record<string, unknown>;
        const mw = Math.max(16, Math.min(1024, Math.round(Number(bm.maskWidth) || 256)));
        const mh = Math.max(16, Math.min(1024, Math.round(Number(bm.maskHeight) || 256)));
        const expectedLen = mw * mh;
        if (bm.type === 'brush') {
          return {
            ...bm,
            maskData: decodeMaskBytesCompact(bm.maskData, expectedLen) || new Uint8Array(0),
          };
        }
        if (isAiMaskType(bm.type)) {
          const restoredMaskData =
            decodeMaskBytesCompact(bm.maskData, expectedLen) || new Uint8Array(expectedLen);
          const restoredBaseData =
            decodeMaskBytesCompact(bm.baseData, expectedLen) || new Uint8Array(restoredMaskData);
          const restoredLabels = bm.personLabels
            ? decodeMaskBytesCompact(bm.personLabels, expectedLen) || undefined
            : undefined;
          return {
            ...bm,
            maskData: restoredMaskData,
            baseData: restoredBaseData,
            personLabels: restoredLabels,
          };
        }
        return m;
      })
    : [];
  let restoredLensBlur = obj.lensBlur;
  if (restoredLensBlur && typeof restoredLensBlur === 'object') {
    const lbObj = restoredLensBlur as Record<string, unknown>;
    restoredLensBlur = {
      ...lbObj,
      brushData:
        lbObj.brushData instanceof Uint8Array
          ? lbObj.brushData
          : Array.isArray(lbObj.brushData)
            ? new Uint8Array(lbObj.brushData as number[])
            : new Uint8Array(0),
    };
  }
  let restoredRetouch = obj.retouch;
  if (restoredRetouch && typeof restoredRetouch === 'object') {
    const rtObj = restoredRetouch as Record<string, unknown>;
    const rw = Math.max(16, Math.min(1024, Math.round(Number(rtObj.manualBrushWidth) || 256)));
    const rh = Math.max(16, Math.min(1024, Math.round(Number(rtObj.manualBrushHeight) || 256)));
    const expectedRetouchLen = rw * rh;
    restoredRetouch = {
      ...rtObj,
      manualBrushData: rtObj.manualBrushData
        ? decodeMaskBytesCompact(rtObj.manualBrushData, expectedRetouchLen) || new Uint8Array(0)
        : new Uint8Array(0),
    };
  }
  return mergeWithDefaultEditState({
    ...(obj as Partial<EditState>),
    masks: restoredMasks as EditState['masks'],
    lensBlur: restoredLensBlur as EditState['lensBlur'],
    retouch: restoredRetouch as EditState['retouch'],
  });
}

export function normalizePhotoRating(rating: unknown): number {
  const n = Number(rating);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(5, Math.round(n)));
}

export function normalizePhotoFlag(flag: unknown): PhotoFlag {
  if (flag === 'picked' || flag === 'rejected') return flag;
  return 'none';
}

export function normalizeBackupPhotoTags(rawTags: unknown): PhotoTagItem[] {
  if (!Array.isArray(rawTags)) return [];
  const byTag = new Map<string, PhotoTagItem>();
  for (const raw of rawTags) {
    let tagStr = '';
    let conf = 0.85;
    let source: 'auto' | 'custom' = 'auto';
    if (typeof raw === 'string') {
      tagStr = raw;
      conf = 1;
      source = 'custom';
    } else if (raw && typeof raw === 'object') {
      const obj = raw as Record<string, unknown>;
      tagStr = typeof obj.tag === 'string' ? obj.tag : '';
      conf =
        typeof obj.confidence === 'number' && Number.isFinite(obj.confidence)
          ? obj.confidence
          : 0.8;
      source = obj.source === 'custom' ? 'custom' : 'auto';
    }
    const cleanTag = tagStr.trim().toLowerCase().slice(0, 40);
    if (!cleanTag) continue;
    const clampedConf = Math.max(0, Math.min(1, Math.round(conf * 100) / 100));
    const existing = byTag.get(cleanTag);
    if (!existing) {
      byTag.set(cleanTag, { tag: cleanTag, confidence: clampedConf, source });
    } else {
      byTag.set(cleanTag, {
        tag: cleanTag,
        confidence: Math.max(existing.confidence, clampedConf),
        source: existing.source === 'custom' || source === 'custom' ? 'custom' : 'auto',
      });
    }
  }
  return Array.from(byTag.values());
}

export function buildExportedPhotoEntry(
  photo: PhotoRecord,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    name: photo.name || '',
    width: photo.width || 0,
    height: photo.height || 0,
    rating: normalizePhotoRating(photo.rating),
    flag: normalizePhotoFlag(photo.flag),
    albumIds: Array.isArray(photo.albumIds) ? [...photo.albumIds] : [],
    dateTaken: photo.dateTaken || 0,
    tags: normalizeBackupPhotoTags(photo.tags),
    tagsScannedAt:
      typeof photo.tagsScannedAt === 'number' && Number.isFinite(photo.tagsScannedAt)
        ? photo.tagsScannedAt
        : 0,
    editState: serializeEditStateForBackup(photo.editState),
    snapshots: (Array.isArray(photo.snapshots) ? photo.snapshots : []).map((snap) => ({
      id: snap.id || generateId('snap'),
      name: snap.name || 'Snapshot',
      createdAt: snap.createdAt || Date.now(),
      editState: serializeEditStateForBackup(snap.editState),
    })),
    updatedAt: photo.updatedAt || Date.now(),
    ...extra,
  };
}

export function buildExportedSettingsPayload(settings: AppSettings): AppSettings {
  return {
    exportFormat: settings.exportFormat,
    exportQuality: settings.exportQuality,
    removeMetadata: Boolean(settings.removeMetadata),
    showHistogram: Boolean(settings.showHistogram),
    backupSaveMethod: settings.backupSaveMethod,
    cloudBackupOriginals: Boolean(settings.cloudBackupOriginals),
    cloudWifiOnly: Boolean(settings.cloudWifiOnly),
    autoTagPhotos:
      typeof settings.autoTagPhotos === 'boolean' ? settings.autoTagPhotos : true,
    updatedAt: settings.updatedAt,
  };
}

export function buildExportedPresetsPayload(): Record<string, unknown>[] {
  return loadUserPresetsFromLocalStorage().map((p) => {
    const vals = extractAdjustmentValues(p.values || {}, { includeGrain: true }) as Record<
      string,
      unknown
    >;
    if (vals.lensBlur && typeof vals.lensBlur === 'object') {
      vals.lensBlur = serializeLensBlurForJson(vals.lensBlur as EditState['lensBlur']);
    }
    if (vals.retouch && typeof vals.retouch === 'object') {
      vals.retouch = serializeRetouchForJson(vals.retouch as EditState['retouch']);
    }
    return {
      id: p.id,
      name: p.name,
      createdAt: p.createdAt || Date.now(),
      values: vals,
    };
  });
}

async function readFileSliceUint8Array(file: Blob, start: number, end: number): Promise<Uint8Array> {
  const safeStart = Math.max(0, start);
  const safeEnd = Math.min(file.size, Math.max(safeStart, end));
  const slice = file.slice(safeStart, safeEnd);
  const buf =
    typeof slice.arrayBuffer === 'function'
      ? await slice.arrayBuffer()
      : await new Promise<ArrayBuffer>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as ArrayBuffer);
          reader.onerror = () => reject(reader.error || new Error('Could not read file bytes.'));
          reader.readAsArrayBuffer(slice);
        });
  return new Uint8Array(buf);
}

function detectBomAndEncoding(bytes: Uint8Array): { bomLength: number; encoding: string } {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { bomLength: 3, encoding: 'utf-8' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { bomLength: 2, encoding: 'utf-16le' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { bomLength: 2, encoding: 'utf-16be' };
  }
  return { bomLength: 0, encoding: 'utf-8' };
}

export function decodeBytesWithEncoding(bytes: Uint8Array, encoding = 'utf-8'): string {
  if (typeof TextDecoder === 'function') {
    try {
      return new TextDecoder(encoding, { fatal: false }).decode(bytes);
    } catch {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

export async function detectBackupFileType(
  file: Blob
): Promise<{ kind: 'zip' | 'json' | 'unknown'; encoding: string; headerBytes: Uint8Array }> {
  if (!file || typeof file.slice !== 'function') {
    return { kind: 'unknown', encoding: 'utf-8', headerBytes: new Uint8Array(0) };
  }

  const initialChunkSize = Math.min(file.size, 4096);
  const headerBytes = await readFileSliceUint8Array(file, 0, initialChunkSize);

  if (
    headerBytes.length >= 4 &&
    headerBytes[0] === 0x50 &&
    headerBytes[1] === 0x4b &&
    headerBytes[2] === 0x03 &&
    headerBytes[3] === 0x04
  ) {
    return { kind: 'zip', encoding: 'utf-8', headerBytes };
  }

  const { bomLength, encoding } = detectBomAndEncoding(headerBytes);
  const maxInspectBytes = Math.min(file.size, 65536);
  let inspectBytes = headerBytes;
  if (file.size > initialChunkSize) {
    const initialDecoded = decodeBytesWithEncoding(headerBytes.subarray(bomLength), encoding)
      .replace(/^\uFEFF/, '')
      .trimStart();
    if (initialDecoded.length === 0) {
      inspectBytes = await readFileSliceUint8Array(file, 0, maxInspectBytes);
    }
  }

  const decodedText = decodeBytesWithEncoding(inspectBytes.subarray(bomLength), encoding)
    .replace(/^\uFEFF/, '')
    .trimStart();

  if (decodedText.startsWith('{')) {
    return { kind: 'json', encoding, headerBytes };
  }

  return { kind: 'unknown', encoding, headerBytes };
}

function formatBackupByteSize(byteCount: number): string {
  const n = Math.max(0, Number(byteCount) || 0);
  if (n < 1024) return `${n} ${n === 1 ? 'byte' : 'bytes'}`;
  const exact = `${n.toLocaleString()} bytes`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB (${exact})`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB (${exact})`;
}

function formatHexPreview(bytes: Uint8Array, maxBytes = 12): string {
  const count = Math.min(bytes.length, maxBytes);
  if (count === 0) return 'none';
  const parts: string[] = [];
  for (let i = 0; i < count; i += 1) {
    parts.push(bytes[i].toString(16).toUpperCase().padStart(2, '0'));
  }
  return bytes.length > maxBytes ? `${parts.join(' ')} …` : parts.join(' ');
}

export function describeUnknownBackupFile(
  file: File | Blob | null,
  headerBytes: Uint8Array
): { headline: string; detailsText: string; expectedHint: string } {
  const bytes = headerBytes instanceof Uint8Array ? headerBytes : new Uint8Array(0);
  const fileName = file && 'name' in file && file.name ? file.name : 'Unnamed file';
  const sizeLabel = formatBackupByteSize(file ? file.size : 0);
  const hexPreview = formatHexPreview(bytes, 12);

  let detectedDesc = 'unrecognized binary data';
  if (!file || file.size === 0 || bytes.length === 0) {
    detectedDesc = 'empty file (0 bytes)';
  } else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    detectedDesc = 'PNG image';
  } else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detectedDesc = 'JPEG image';
  } else if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    detectedDesc = 'GIF image';
  } else if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x05 && bytes[3] === 0x06) {
    detectedDesc = 'empty ZIP archive (no files stored inside)';
  } else {
    const { bomLength, encoding } = detectBomAndEncoding(bytes);
    const sampleBytes = bytes.subarray(bomLength, Math.min(bytes.length, 256));
    let printableCount = 0;
    for (let i = 0; i < sampleBytes.length; i += 1) {
      const b = sampleBytes[i];
      if (b === 0x09 || b === 0x0a || b === 0x0d || (b >= 0x20 && b <= 0x7e) || b >= 0x80) {
        printableCount += 1;
      }
    }
    if (sampleBytes.length > 0 && printableCount / sampleBytes.length >= 0.85) {
      const snippet = decodeBytesWithEncoding(sampleBytes, encoding)
        .replace(/^\uFEFF/, '')
        .trimStart()
        .replace(/\s+/g, ' ')
        .slice(0, 36);
      if (snippet.startsWith('[')) {
        detectedDesc = 'JSON array (VSE backups are JSON objects starting with "{")';
      } else if (snippet.length > 0) {
        detectedDesc = `plain text starting with "${snippet}"`;
      }
    }
  }

  return {
    headline: `"${fileName}" is not a VSE ZIP or JSON backup.`,
    detailsText: `Size: ${sizeLabel} • Detected: ${detectedDesc} • First bytes: ${hexPreview}.`,
    expectedHint:
      'Expected a ZIP backup starting with 50 4B 03 04 ("PK") or a JSON backup starting with "{".',
  };
}

export function buildRecoveredPhotosFromDamagedZip(
  entries: ZipArchiveEntry[]
): Record<string, unknown>[] {
  const recovered: Record<string, unknown>[] = [];
  entries.forEach((entry) => {
    if (!entry || !entry.name || entry.name.endsWith('/')) return;
    if (entry.name.toLowerCase().endsWith('backup.json')) return;
    const leaf = entry.name.split('/').pop() || entry.name;
    const stripped = leaf.replace(/^\d{4}_/, '');
    const extMatch = stripped.toLowerCase().match(/\.([a-z0-9]+)$/);
    recovered.push({
      name: stripped || leaf,
      zipEntry: entry.name,
      fileSize: entry.uncompressedSize || 0,
      originalFormat: extMatch ? extMatch[1] : '',
      editState: {},
      snapshots: [],
      albumIds: [],
      rating: 0,
      flag: 'none',
    });
  });
  return recovered;
}

export async function importNewPhotoFromBackupBlob(options: {
  photoInput: { buffer: ArrayBuffer; blob: Blob; mimeType: string; size: number } | Blob;
  entry: Record<string, unknown>;
  mappedAlbumIds: string[];
  restoredState: EditState;
  mergedSnapshots: SnapshotRecord[];
  adjustmentEngine: VseAdjustmentEngineInstance;
  libraryThumbSize: number;
  fallbackPreviewDim: number;
}): Promise<PhotoRecord> {
  const {
    photoInput,
    entry,
    mappedAlbumIds,
    restoredState,
    mergedSnapshots,
    adjustmentEngine,
    libraryThumbSize,
    fallbackPreviewDim,
  } = options;

  const fileName = String(entry.name || 'Restored Photo').trim() || 'Restored Photo';
  const copied =
    'buffer' in photoInput && photoInput.buffer instanceof ArrayBuffer
      ? photoInput
      : await copyPhotoSourceToMemory(photoInput as Blob, {
          mimeType: String(entry.mimeType || ''),
          format: String(entry.originalFormat || ''),
          fileName,
        });

  const memoryBlob = copied.blob;
  const detectedFormat = imageFormats
    ? await imageFormats.detectFormatFromBlob(memoryBlob, fileName)
    : String(entry.originalFormat || '').toLowerCase();
  const resolvedFormat = String(entry.originalFormat || detectedFormat || '').toLowerCase();
  const resolvedMimeType = resolvePhotoMimeType(
    copied.mimeType || String(entry.mimeType || ''),
    resolvedFormat,
    fileName,
    copied.buffer
  );
  const finalOriginalBlob =
    resolvedMimeType === memoryBlob.type
      ? memoryBlob
      : new Blob([copied.buffer], { type: resolvedMimeType });

  let img: HTMLImageElement | ImageBitmap | null = null;
  let decodedTempUrl: string | null = null;
  let cameraWhiteBalance = (entry.cameraWhiteBalance as PhotoRecord['cameraWhiteBalance']) || null;
  let rawFullWidth = Number(entry.rawFullWidth) || 0;
  let rawFullHeight = Number(entry.rawFullHeight) || 0;
  let rawPreviewOnly = Boolean(entry.rawPreviewOnly);

  try {
    if (imageFormats && imageFormats.isRawFormat(resolvedFormat)) {
      let embedded = null;
      try {
        embedded = await imageFormats.extractEmbeddedRawPreview(finalOriginalBlob, {
          format: resolvedFormat,
          fileName,
        });
      } catch {
        embedded = null;
      }
      if (embedded && embedded.img) {
        img = embedded.img;
        decodedTempUrl = embedded.objectUrl;
      } else {
        try {
          const halfDecoded = await imageFormats.decodeRawHalfResolution(finalOriginalBlob, {
            format: resolvedFormat,
            fileName,
          });
          img = halfDecoded.img;
          decodedTempUrl = halfDecoded.objectUrl;
          cameraWhiteBalance = halfDecoded.cameraWhiteBalance || cameraWhiteBalance;
          rawFullWidth = halfDecoded.fullWidth || rawFullWidth;
          rawFullHeight = halfDecoded.fullHeight || rawFullHeight;
        } catch {
          const thumbFallback = await imageFormats.extractLibRawThumbnailFallback(
            finalOriginalBlob,
            {
              format: resolvedFormat,
              fileName,
            }
          );
          img = thumbFallback.img;
          decodedTempUrl = thumbFallback.objectUrl;
          rawPreviewOnly = true;
        }
      }
    } else {
      const decoded = await decodeForImport(finalOriginalBlob, {
        format: resolvedFormat,
        fileName,
      });
      img = decoded.img as HTMLImageElement | ImageBitmap;
      decodedTempUrl = decoded.objectUrl || null;
    }

    const baseCanvas = document.createElement('canvas');
    const outCanvas = document.createElement('canvas');
    let thumbnailBlob: Blob | null = null;
    const srcW = getSourceWidth(img) || Number(entry.width) || 1;
    const srcH = getSourceHeight(img) || Number(entry.height) || 1;

    try {
      const longest = Math.max(srcW, srcH) || 1;
      const scale = longest > libraryThumbSize ? libraryThumbSize / longest : 1;
      const tw = Math.max(1, Math.round(srcW * scale));
      const th = Math.max(1, Math.round(srcH * scale));
      const baseCtx = baseCanvas.getContext('2d');
      if (baseCtx && img) {
        drawResampledStepwise(img, 0, 0, srcW, srcH, tw, th, baseCanvas, baseCtx);
        const previewRef = fallbackPreviewDim || getTargetPreviewDimension(null, null, adjustmentEngine);
        const thumbRadiusScale = Math.max(0.08, Math.max(tw, th) / Math.max(1, previewRef));
        const adjusted = adjustmentEngine.process(baseCanvas, tw, th, restoredState, {
          detailRadiusScale: thumbRadiusScale,
        });
        const outCtx = outCanvas.getContext('2d');
        if (outCtx) {
          renderTransformedFrame(adjusted, tw, th, outCanvas, outCtx, true, restoredState);
          if (Array.isArray(restoredState.textLayers) && restoredState.textLayers.length > 0) {
            try {
              const [{ ensureBundledFontsLoaded }, { drawTextLayersOnFramedCanvas }] =
                await Promise.all([import('./textFonts'), import('./textRenderer')]);
              await ensureBundledFontsLoaded(restoredState.textLayers);
              drawTextLayersOnFramedCanvas(outCanvas, outCtx, tw, th, restoredState, true);
            } catch (textErr) {
              console.warn('Skipped optional text overlay during backup restore:', textErr);
            }
          }
          thumbnailBlob = await createThumbnailBlob(outCanvas, libraryThumbSize);
        }
      }
    } finally {
      baseCanvas.width = 0;
      baseCanvas.height = 0;
      outCanvas.width = 0;
      outCanvas.height = 0;
    }

    let dateTaken =
      typeof entry.dateTaken === 'number' && entry.dateTaken > 0 ? entry.dateTaken : 0;
    if (!dateTaken && imageFormats && typeof imageFormats.extractExifDateTaken === 'function') {
      try {
        dateTaken = await imageFormats.extractExifDateTaken(finalOriginalBlob);
      } catch {
        dateTaken = 0;
      }
    }

    const now = Date.now();
    const record: PhotoRecord = {
      id: generateId('photo'),
      name: fileName,
      originalFormat: resolvedFormat,
      mimeType: resolvedMimeType,
      originalSize: copied.size,
      originalBlob: finalOriginalBlob,
      originalBuffer: copied.buffer,
      thumbnailBlob,
      width: srcW,
      height: srcH,
      cameraWhiteBalance,
      rawFullWidth,
      rawFullHeight,
      rawPreviewOnly,
      rating: normalizePhotoRating(entry.rating),
      flag: normalizePhotoFlag(entry.flag),
      albumIds: mappedAlbumIds,
      snapshots: mergedSnapshots,
      tags: normalizeBackupPhotoTags(entry.tags),
      tagsScannedAt:
        typeof entry.tagsScannedAt === 'number' && Number.isFinite(entry.tagsScannedAt)
          ? entry.tagsScannedAt
          : 0,
      dateTaken,
      editState: restoredState,
      hasEdits: doesEditStateHaveEdits(restoredState),
      createdAt:
        typeof entry.createdAt === 'number' && entry.createdAt > 0 ? entry.createdAt : now,
      updatedAt:
        typeof entry.updatedAt === 'number' && entry.updatedAt > 0 ? entry.updatedAt : now,
    };

    await storageDb.savePhoto(record);
    return record;
  } finally {
    if (img) {
      disposeDecodedSource(img);
    }
    if (decodedTempUrl) {
      URL.revokeObjectURL(decodedTempUrl);
    }
  }
}

export function mergeRestoredSnapshots(
  existingSnapshots: SnapshotRecord[],
  incomingRaw: unknown[]
): SnapshotRecord[] {
  const result = Array.isArray(existingSnapshots) ? [...existingSnapshots] : [];
  const seenNames = new Set(result.map((s) => `${s.name}::${s.createdAt}`));
  incomingRaw.forEach((rawSnap) => {
    if (!rawSnap || typeof rawSnap !== 'object') return;
    const obj = rawSnap as Record<string, unknown>;
    const name = String(obj.name || 'Snapshot').trim() || 'Snapshot';
    const createdAt =
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now();
    const sig = `${name}::${createdAt}`;
    if (seenNames.has(sig)) return;
    seenNames.add(sig);
    result.push({
      id: typeof obj.id === 'string' && obj.id ? obj.id : generateId('snap'),
      name: name.slice(0, 48),
      createdAt,
      editState: deserializeEditStateFromBackup(obj.editState),
    });
  });
  return result;
}

export function mergeRestoredUserPresets(
  currentPresets: PresetRecord[],
  rawIncomingPresets: unknown[]
): { nextPresets: PresetRecord[]; addedCount: number } {
  const next = [...currentPresets];
  const existingNames = new Set(next.map((p) => p.name.trim().toLowerCase()));
  let addedCount = 0;

  rawIncomingPresets.forEach((raw) => {
    const clean = sanitizeUserPreset(raw);
    if (!clean) return;
    const lower = clean.name.trim().toLowerCase();
    if (existingNames.has(lower)) return;
    existingNames.add(lower);
    next.unshift({
      ...clean,
      id: generateId('preset'),
    });
    addedCount += 1;
  });

  return { nextPresets: next, addedCount };
}

export async function restoreAlbumsMap(
  rawAlbums: unknown[],
  existingAlbums: AlbumRecord[]
): Promise<Map<string, string>> {
  const albumIdMap = new Map<string, string>();
  const byNameLower = new Map<string, AlbumRecord>();
  existingAlbums.forEach((a) => {
    byNameLower.set((a.nameLower || a.name || '').trim().toLowerCase(), a);
  });

  for (const raw of rawAlbums) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const oldId = typeof obj.id === 'string' ? obj.id : '';
    const name = String(obj.name || '').trim();
    if (!name) continue;
    const lower = name.toLowerCase();
    const existing = byNameLower.get(lower);
    if (existing) {
      if (oldId) albumIdMap.set(oldId, existing.id);
    } else {
      const created = await storageDb.createAlbum(
        name,
        undefined,
        typeof obj.createdAt === 'number' ? obj.createdAt : undefined
      );
      byNameLower.set(lower, created);
      if (oldId) albumIdMap.set(oldId, created.id);
    }
  }

  return albumIdMap;
}

export { zipBuilder, generatePhotoGrainSeed };
