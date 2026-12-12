/**
 * VSE Photo Editor — Google Drive appDataFolder Cloud Sync Engine
 *
 * Uses the Google Drive REST API v3 directly with native `fetch` and Bearer
 * OAuth tokens (no client secret, no backend server, no Supabase).
 *
 * Storage layout inside Drive's hidden `appDataFolder` (`spaces=appDataFolder`):
 * - `library.json`: photo metadata (photo_id, name, size, edit_values, rating,
 *   flag, albums, snapshots, updated_at), albums, user presets, and settings.
 * - One file per backed-up original photo whose Drive `name` equals `photo_id`.
 *
 * Key guarantees:
 * - Conflict resolution merges per photo where the newest `updated_at` wins.
 * - Resumable uploads send one photo at a time in 2 MB chunks with progress
 *   updates and retries, building a fresh `Blob` from an `ArrayBuffer` first
 *   to avoid browser `InvalidBlob` failures.
 * - Already-uploaded photos matching both `photo_id` (`name`) and `size` are
 *   skipped automatically.
 */

import {
  buildExportedPresetsPayload,
  buildExportedSettingsPayload,
  deserializeEditStateFromBackup,
  normalizeBackupPhotoTags,
  normalizePhotoFlag,
  normalizePhotoRating,
  serializeEditStateForBackup,
} from './backupService';
import { doesEditStateHaveEdits, generateId } from './editState';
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
import { imageFormats, storageDb } from './index';
import { processLensBlurIfEnabled } from './lensBlur';
import { ensureRetouchReadyForExport, processRetouchIfEnabled } from './retouch';
import type { VseAdjustmentEngineInstance } from './shaderEngine.d';
import type {
  AlbumRecord,
  AppSettings,
  CloudStorageUsage,
  EditState,
  PhotoFlag,
  PhotoRecord,
  PhotoTagItem,
  PresetRecord,
  SnapshotRecord,
} from '../types/editor';

const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_ABOUT_URL = 'https://www.googleapis.com/drive/v3/about';
const LIBRARY_FILE_NAME = 'library.json';

/** 2 MiB chunk size (strict multiple of 256 KiB required by Google Drive resumable upload API). */
const RESUMABLE_CHUNK_BYTES = 2 * 1024 * 1024;
const MAX_UPLOAD_CHUNK_RETRIES = 3;

export type DriveErrorCode =
  | 'offline'
  | 'token_expired'
  | 'drive_full'
  | 'permission_denied'
  | 'not_found'
  | 'server_error'
  | 'cancelled'
  | 'unknown';

export class DriveApiError extends Error {
  code: DriveErrorCode;
  status: number;

  constructor(code: DriveErrorCode, message: string, status = 0) {
    super(message);
    this.name = 'DriveApiError';
    this.code = code;
    this.status = status;
  }
}

export interface DriveFileMeta {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  modifiedTime?: string;
}

export interface CloudPhotoEntry {
  photo_id: string;
  name: string;
  size: number;
  mimeType: string;
  originalFormat: string;
  width: number;
  height: number;
  dateTaken: number;
  createdAt: number;
  edit_values: Record<string, unknown>;
  hasEdits: boolean;
  rating: number;
  flag: PhotoFlag;
  albums: string[];
  snapshots: SnapshotRecord[];
  tags?: PhotoTagItem[];
  tagsScannedAt?: number;
  updated_at: number;
  cameraWhiteBalance?: PhotoRecord['cameraWhiteBalance'];
  rawFullWidth?: number;
  rawFullHeight?: number;
  rawPreviewOnly?: boolean;
}

export interface CloudDeletedPhotoEntry {
  photo_id: string;
  deleted_at: number;
}

export interface CloudAlbumEntry {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface CloudLibraryDocument {
  schemaVersion: number;
  updated_at: number;
  photos: CloudPhotoEntry[];
  deletedPhotos?: CloudDeletedPhotoEntry[];
  albums: CloudAlbumEntry[];
  presets: PresetRecord[];
  settings?: AppSettings;
}

export function formatCloudBytes(bytes: number): string {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Checks whether automatic photo uploads should proceed given the "Wi-Fi only" preference.
 * Browsers that do not expose `navigator.connection.type` (e.g. desktop Chrome/Safari)
 * default to allowed, while explicit `cellular` or `saveData` pauses auto-uploads.
 */
export function isWifiReadyForUpload(wifiOnlyEnabled: boolean): boolean {
  if (typeof navigator === 'undefined') return true;
  if (navigator.onLine === false) return false;
  if (!wifiOnlyEnabled) return true;

  const nav = navigator as Navigator & {
    connection?: { type?: string; saveData?: boolean };
  };
  const conn = nav.connection;
  if (!conn) return true;
  if (conn.saveData) return false;
  if (conn.type && (conn.type === 'cellular' || conn.type === 'none' || conn.type === 'bluetooth')) {
    return false;
  }
  return true;
}

async function parseDriveErrorResponse(res: Response): Promise<DriveApiError> {
  const status = res.status;
  let reason = '';
  let apiMessage = '';

  try {
    const json = (await res.json()) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    };
    apiMessage = json?.error?.message || '';
    reason = json?.error?.errors?.[0]?.reason || '';
  } catch {
    // Non-JSON response body
  }

  const lowerReason = reason.toLowerCase();
  const lowerMsg = apiMessage.toLowerCase();

  if (status === 401) {
    return new DriveApiError(
      'token_expired',
      'Google session expired — tap Reconnect to resume cloud sync. Local editing still works.',
      status
    );
  }

  if (
    status === 507 ||
    lowerReason.includes('storagequotaexceeded') ||
    lowerReason.includes('quotaexceeded') ||
    lowerMsg.includes('storage quota')
  ) {
    return new DriveApiError(
      'drive_full',
      'Your Google Drive storage is full. Free up space or turn off "Back up original photos".',
      status
    );
  }

  if (status === 403) {
    if (
      lowerReason.includes('insufficientpermissions') ||
      lowerReason.includes('accessdenied') ||
      lowerReason.includes('forbidden') ||
      lowerMsg.includes('insufficient')
    ) {
      return new DriveApiError(
        'permission_denied',
        'Google Drive permission denied. Reconnect to grant app folder access.',
        status
      );
    }
    return new DriveApiError(
      'permission_denied',
      apiMessage || 'Google Drive denied access to this request.',
      status
    );
  }

  if (status === 404) {
    return new DriveApiError('not_found', 'Requested cloud file was not found.', status);
  }

  if (status >= 500) {
    return new DriveApiError(
      'server_error',
      'Google Drive is temporarily unavailable. Will retry automatically.',
      status
    );
  }

  return new DriveApiError(
    'unknown',
    apiMessage || `Google Drive request failed (${status}).`,
    status
  );
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new DriveApiError(
      'offline',
      'No network connection — your edits are saved locally and will sync when back online.'
    );
  }

  let res: Response;
  try {
    const headers = new Headers(init.headers);
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }
    res = await fetch(url, { ...init, headers });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new DriveApiError('cancelled', 'Cloud transfer cancelled.');
    }
    throw new DriveApiError(
      'offline',
      'No network connection — your edits are saved locally and will sync when back online.'
    );
  }

  return res;
}

/**
 * Lists all files stored inside the user's hidden `appDataFolder`.
 */
export async function listAppDataFiles(accessToken: string): Promise<DriveFileMeta[]> {
  const files: DriveFileMeta[] = [];
  let pageToken = '';

  do {
    const params = new URLSearchParams({
      spaces: 'appDataFolder',
      fields: 'nextPageToken,files(id,name,size,mimeType,modifiedTime)',
      pageSize: '1000',
    });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    const res = await driveFetch(`${DRIVE_FILES_URL}?${params.toString()}`, accessToken);
    if (!res.ok) {
      throw await parseDriveErrorResponse(res);
    }

    const data = (await res.json()) as {
      nextPageToken?: string;
      files?: Array<{
        id?: string;
        name?: string;
        size?: string | number;
        mimeType?: string;
        modifiedTime?: string;
      }>;
    };

    (data.files || []).forEach((f) => {
      if (!f.id || !f.name) return;
      files.push({
        id: f.id,
        name: f.name,
        size: Number(f.size) || 0,
        mimeType: f.mimeType || '',
        modifiedTime: f.modifiedTime,
      });
    });

    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return files;
}

/**
 * Queries appDataFolder byte usage and, when Drive permits, the user's free Drive space.
 */
export async function fetchCloudStorageUsage(
  accessToken: string,
  prelistedFiles?: DriveFileMeta[]
): Promise<CloudStorageUsage> {
  const files = prelistedFiles ?? (await listAppDataFiles(accessToken));
  const appBytes = files.reduce((sum, f) => sum + (Number(f.size) || 0), 0);

  let driveFreeBytes: number | null = null;
  let driveTotalBytes: number | null = null;

  try {
    const aboutRes = await driveFetch(
      `${DRIVE_ABOUT_URL}?fields=storageQuota(limit,usage)`,
      accessToken
    );
    if (aboutRes.ok) {
      const aboutData = (await aboutRes.json()) as {
        storageQuota?: { limit?: string; usage?: string };
      };
      const limit = Number(aboutData.storageQuota?.limit);
      const usage = Number(aboutData.storageQuota?.usage);
      if (Number.isFinite(limit) && limit > 0 && Number.isFinite(usage) && usage >= 0) {
        driveTotalBytes = limit;
        driveFreeBytes = Math.max(0, limit - usage);
      }
    }
  } catch {
    // `about` endpoint may be disallowed under strict `drive.appdata`; safely omit free space
  }

  return {
    appBytes,
    appFileCount: files.length,
    driveFreeBytes,
    driveTotalBytes,
    checkedAt: Date.now(),
  };
}

/**
 * Reads `library.json` from Drive `appDataFolder`, or returns `null` if none exists yet.
 */
export async function downloadCloudLibraryJson(
  accessToken: string,
  appFiles?: DriveFileMeta[]
): Promise<{ fileId: string | null; library: CloudLibraryDocument | null }> {
  const files = appFiles ?? (await listAppDataFiles(accessToken));
  const libFile = files.find((f) => f.name === LIBRARY_FILE_NAME);
  if (!libFile) {
    return { fileId: null, library: null };
  }

  const res = await driveFetch(`${DRIVE_FILES_URL}/${encodeURIComponent(libFile.id)}?alt=media`, accessToken);
  if (!res.ok) {
    if (res.status === 404) return { fileId: null, library: null };
    throw await parseDriveErrorResponse(res);
  }

  try {
    const parsed = (await res.json()) as CloudLibraryDocument;
    if (!parsed || typeof parsed !== 'object') {
      return { fileId: libFile.id, library: null };
    }
    return { fileId: libFile.id, library: parsed };
  } catch {
    return { fileId: libFile.id, library: null };
  }
}

/**
 * Uploads or updates `library.json` inside `appDataFolder` via multipart upload.
 */
export async function uploadCloudLibraryJson(
  accessToken: string,
  doc: CloudLibraryDocument,
  existingFileId?: string | null
): Promise<string> {
  const boundary = `vse_lib_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const metadata = existingFileId
    ? { name: LIBRARY_FILE_NAME, mimeType: 'application/json' }
    : { name: LIBRARY_FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' };

  const jsonBody = JSON.stringify(doc);
  const multipartBody = [
    `--${boundary}\r\n`,
    'Content-Type: application/json; charset=UTF-8\r\n\r\n',
    `${JSON.stringify(metadata)}\r\n`,
    `--${boundary}\r\n`,
    'Content-Type: application/json; charset=UTF-8\r\n\r\n',
    `${jsonBody}\r\n`,
    `--${boundary}--`,
  ].join('');

  const url = existingFileId
    ? `${DRIVE_UPLOAD_URL}/${encodeURIComponent(existingFileId)}?uploadType=multipart`
    : `${DRIVE_UPLOAD_URL}?uploadType=multipart`;

  const res = await driveFetch(url, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  if (!res.ok) {
    throw await parseDriveErrorResponse(res);
  }

  const created = (await res.json()) as { id?: string };
  return created.id || existingFileId || '';
}

/**
 * Serializes a local `PhotoRecord` into the cloud `library.json` schema.
 */
export function buildCloudPhotoEntry(photo: PhotoRecord): CloudPhotoEntry {
  return {
    photo_id: photo.id,
    name: photo.name || 'Untitled Photo',
    size: Number(photo.originalSize) || 0,
    mimeType: photo.mimeType || '',
    originalFormat: photo.originalFormat || '',
    width: photo.width || 0,
    height: photo.height || 0,
    dateTaken: photo.dateTaken || 0,
    createdAt: photo.createdAt || Date.now(),
    edit_values: serializeEditStateForBackup(photo.editState),
    hasEdits: Boolean(photo.hasEdits),
    rating: normalizePhotoRating(photo.rating),
    flag: normalizePhotoFlag(photo.flag),
    albums: Array.isArray(photo.albumIds) ? [...photo.albumIds] : [],
    snapshots: (Array.isArray(photo.snapshots) ? photo.snapshots : []).map((s) => ({
      id: s.id || generateId('snap'),
      name: s.name || 'Snapshot',
      createdAt: s.createdAt || Date.now(),
      editState: serializeEditStateForBackup(s.editState),
    })),
    tags: normalizeBackupPhotoTags(photo.tags),
    tagsScannedAt:
      typeof photo.tagsScannedAt === 'number' && Number.isFinite(photo.tagsScannedAt)
        ? photo.tagsScannedAt
        : 0,
    updated_at: photo.updatedAt || photo.createdAt || Date.now(),
    cameraWhiteBalance: photo.cameraWhiteBalance || null,
    rawFullWidth: photo.rawFullWidth || 0,
    rawFullHeight: photo.rawFullHeight || 0,
    rawPreviewOnly: Boolean(photo.rawPreviewOnly),
  };
}

/**
 * Merges local library state and remote `library.json` using per-photo conflict
 * resolution where the newest `updated_at` wins.
 */
export async function syncLibraryMetadataWithDrive(options: {
  accessToken: string;
  localSettings: AppSettings;
  localPresets: PresetRecord[];
  deletedPhotoLog: CloudDeletedPhotoEntry[];
  adjustmentEngine: VseAdjustmentEngineInstance;
  libraryThumbSize: number;
  fallbackPreviewDim: number;
  appFiles?: DriveFileMeta[];
  onApplySettings: (next: AppSettings) => void;
  onApplyPresets: (next: PresetRecord[]) => void;
}): Promise<{
  files: DriveFileMeta[];
  mergedDoc: CloudLibraryDocument;
  changedLocal: boolean;
  cloudOnlyCount: number;
}> {
  const {
    accessToken,
    localSettings,
    localPresets,
    deletedPhotoLog,
    adjustmentEngine,
    libraryThumbSize,
    fallbackPreviewDim,
    onApplySettings,
    onApplyPresets,
  } = options;

  const files = options.appFiles ?? (await listAppDataFiles(accessToken));
  const { fileId, library: remote } = await downloadCloudLibraryJson(accessToken, files);

  const [localPhotos, localAlbums, localOriginalIds] = await Promise.all([
    storageDb.listPhotos(),
    storageDb.listAlbums(),
    storageDb.listOriginalIds(),
  ]);

  let changedLocal = false;
  let needsRemoteWrite = !remote;

  // 1. Merge deleted photo tombstones (newest timestamp wins vs photo updates)
  const deletedMap = new Map<string, number>();
  deletedPhotoLog.forEach((d) => {
    if (d.photo_id) deletedMap.set(d.photo_id, Math.max(deletedMap.get(d.photo_id) || 0, d.deleted_at || 0));
  });
  (remote?.deletedPhotos || []).forEach((d) => {
    if (d && d.photo_id) {
      deletedMap.set(d.photo_id, Math.max(deletedMap.get(d.photo_id) || 0, d.deleted_at || 0));
    }
  });

  // 2. Merge albums (preserve IDs so photo `albums` references align across devices)
  const albumById = new Map<string, CloudAlbumEntry>();
  localAlbums.forEach((a) => {
    albumById.set(a.id, {
      id: a.id,
      name: a.name,
      createdAt: a.createdAt || Date.now(),
      updatedAt: a.updatedAt || a.createdAt || Date.now(),
    });
  });

  if (remote && Array.isArray(remote.albums)) {
    for (const rAlbum of remote.albums) {
      if (!rAlbum || !rAlbum.id || !rAlbum.name) continue;
      const lAlbum = albumById.get(rAlbum.id);
      if (!lAlbum) {
        await storageDb.createAlbum(rAlbum.name, rAlbum.id, rAlbum.createdAt);
        albumById.set(rAlbum.id, {
          id: rAlbum.id,
          name: rAlbum.name,
          createdAt: rAlbum.createdAt || Date.now(),
          updatedAt: rAlbum.updatedAt || rAlbum.createdAt || Date.now(),
        });
        changedLocal = true;
      } else if ((rAlbum.updatedAt || 0) > (lAlbum.updatedAt || 0)) {
        if (rAlbum.name !== lAlbum.name) {
          await storageDb.renameAlbum(lAlbum.id, rAlbum.name);
          changedLocal = true;
        }
        albumById.set(rAlbum.id, { ...rAlbum });
      } else if ((lAlbum.updatedAt || 0) > (rAlbum.updatedAt || 0)) {
        needsRemoteWrite = true;
      }
    }
  }
  const mergedAlbums = Array.from(albumById.values());
  if (localAlbums.length > (remote?.albums?.length || 0)) {
    needsRemoteWrite = true;
  }

  // 3. Merge user presets
  const presetById = new Map<string, PresetRecord>();
  localPresets.forEach((p) => presetById.set(p.id, p));
  let presetsChanged = false;
  if (remote && Array.isArray(remote.presets)) {
    for (const rp of remote.presets) {
      if (!rp || !rp.id || !rp.name || rp.builtIn) continue;
      const lp = presetById.get(rp.id);
      if (!lp) {
        presetById.set(rp.id, rp);
        presetsChanged = true;
      } else if ((rp.createdAt || 0) > (lp.createdAt || 0)) {
        presetById.set(rp.id, rp);
        presetsChanged = true;
      }
    }
  }
  if (presetsChanged) {
    onApplyPresets(Array.from(presetById.values()));
    changedLocal = true;
  }
  if (localPresets.some((p) => !remote?.presets?.some((rp) => rp.id === p.id))) {
    needsRemoteWrite = true;
  }

  // 4. Merge settings if remote settings have a newer updatedAt
  let mergedSettings = buildExportedSettingsPayload(localSettings);
  if (remote?.settings && typeof remote.settings === 'object') {
    const remoteTs = Number(remote.settings.updatedAt) || 0;
    const localTs = Number(localSettings.updatedAt) || 0;
    if (remoteTs > localTs) {
      mergedSettings = {
        ...localSettings,
        ...remote.settings,
        updatedAt: remoteTs,
      };
      onApplySettings(mergedSettings);
      changedLocal = true;
    } else if (localTs > remoteTs) {
      needsRemoteWrite = true;
    }
  } else {
    needsRemoteWrite = true;
  }

  // 5. Merge photos per photo_id: newest updated_at wins
  const localPhotoMap = new Map<string, PhotoRecord>();
  localPhotos.forEach((p) => localPhotoMap.set(p.id, p));

  const remotePhotoMap = new Map<string, CloudPhotoEntry>();
  if (remote && Array.isArray(remote.photos)) {
    remote.photos.forEach((rp) => {
      if (rp && rp.photo_id) remotePhotoMap.set(rp.photo_id, rp);
    });
  }

  const allPhotoIds = new Set<string>([
    ...localPhotoMap.keys(),
    ...remotePhotoMap.keys(),
  ]);

  const mergedCloudPhotos: CloudPhotoEntry[] = [];
  let cloudOnlyCount = 0;

  for (const pid of allPhotoIds) {
    const local = localPhotoMap.get(pid);
    const remoteEntry = remotePhotoMap.get(pid);
    const deletedAt = deletedMap.get(pid) || 0;

    // Respect deletion tombstone if deletion happened strictly after newest photo update
    const localTs = local ? local.updatedAt || local.createdAt || 0 : 0;
    const remoteTs = remoteEntry ? remoteEntry.updated_at || 0 : 0;
    const newestEditTs = Math.max(localTs, remoteTs);

    if (deletedAt > newestEditTs) {
      if (local) {
        await storageDb.deletePhoto(local.id);
        changedLocal = true;
      }
      if (remoteEntry) {
        needsRemoteWrite = true;
      }
      continue;
    }

    if (local && !remoteEntry) {
      mergedCloudPhotos.push(buildCloudPhotoEntry(local));
      if (!localOriginalIds.has(local.id) && local.cloudOnly) {
        cloudOnlyCount += 1;
      }
      needsRemoteWrite = true;
      continue;
    }

    if (!local && remoteEntry) {
      // Photo exists in cloud only (new device restore): save metadata locally as "In cloud"
      const restoredEditState = deserializeEditStateFromBackup(remoteEntry.edit_values);
      const restoredSnaps: SnapshotRecord[] = (Array.isArray(remoteEntry.snapshots)
        ? remoteEntry.snapshots
        : []
      ).map((s) => ({
        id: s.id || generateId('snap'),
        name: s.name || 'Snapshot',
        createdAt: s.createdAt || Date.now(),
        editState: deserializeEditStateFromBackup(s.editState),
      }));

      await storageDb.savePhoto({
        id: remoteEntry.photo_id,
        name: remoteEntry.name || 'Cloud Photo',
        originalFormat: remoteEntry.originalFormat || '',
        mimeType: remoteEntry.mimeType || '',
        originalSize: Number(remoteEntry.size) || 0,
        width: Number(remoteEntry.width) || 0,
        height: Number(remoteEntry.height) || 0,
        dateTaken: Number(remoteEntry.dateTaken) || 0,
        createdAt: Number(remoteEntry.createdAt) || remoteEntry.updated_at || Date.now(),
        updatedAt: remoteEntry.updated_at || Date.now(),
        rating: normalizePhotoRating(remoteEntry.rating),
        flag: normalizePhotoFlag(remoteEntry.flag),
        albumIds: Array.isArray(remoteEntry.albums) ? remoteEntry.albums : [],
        snapshots: restoredSnaps,
        tags: normalizeBackupPhotoTags(remoteEntry.tags),
        tagsScannedAt:
          typeof remoteEntry.tagsScannedAt === 'number' && Number.isFinite(remoteEntry.tagsScannedAt)
            ? remoteEntry.tagsScannedAt
            : 0,
        editState: restoredEditState,
        hasEdits: doesEditStateHaveEdits(restoredEditState),
        cloudOnly: true,
        cameraWhiteBalance: remoteEntry.cameraWhiteBalance || null,
        rawFullWidth: remoteEntry.rawFullWidth || 0,
        rawFullHeight: remoteEntry.rawFullHeight || 0,
        rawPreviewOnly: Boolean(remoteEntry.rawPreviewOnly),
      });

      mergedCloudPhotos.push(remoteEntry);
      cloudOnlyCount += 1;
      changedLocal = true;
      continue;
    }

    if (local && remoteEntry) {
      if (remoteTs > localTs) {
        // Remote edits/meta win — preserve local original binary if we have it
        const restoredEditState = deserializeEditStateFromBackup(remoteEntry.edit_values);
        const restoredSnaps: SnapshotRecord[] = (Array.isArray(remoteEntry.snapshots)
          ? remoteEntry.snapshots
          : []
        ).map((s) => ({
          id: s.id || generateId('snap'),
          name: s.name || 'Snapshot',
          createdAt: s.createdAt || Date.now(),
          editState: deserializeEditStateFromBackup(s.editState),
        }));

        let nextThumbBlob = local.thumbnailBlob || null;
        if (localOriginalIds.has(local.id)) {
          try {
            const full = await storageDb.getPhoto(local.id);
            if (full?.originalBlob) {
              nextThumbBlob = await regenerateThumbForPhoto(
                full.originalBlob,
                full.originalFormat,
                full.mimeType,
                full.name,
                restoredEditState,
                adjustmentEngine,
                libraryThumbSize,
                fallbackPreviewDim
              );
            }
          } catch {
            // Keep existing thumbnail if regeneration fails
          }
        }

        await storageDb.savePhoto({
          ...local,
          name: remoteEntry.name || local.name,
          rating: normalizePhotoRating(remoteEntry.rating),
          flag: normalizePhotoFlag(remoteEntry.flag),
          albumIds: Array.isArray(remoteEntry.albums) ? remoteEntry.albums : [],
          snapshots: restoredSnaps,
          tags:
            remoteEntry.tags !== undefined
              ? normalizeBackupPhotoTags(remoteEntry.tags)
              : normalizeBackupPhotoTags(local.tags),
          tagsScannedAt:
            typeof remoteEntry.tagsScannedAt === 'number'
              ? remoteEntry.tagsScannedAt
              : local.tagsScannedAt || 0,
          editState: restoredEditState,
          hasEdits: doesEditStateHaveEdits(restoredEditState),
          thumbnailBlob: nextThumbBlob ?? undefined,
          cloudOnly: !localOriginalIds.has(local.id),
          updatedAt: remoteTs,
        });

        mergedCloudPhotos.push(remoteEntry);
        if (!localOriginalIds.has(local.id)) cloudOnlyCount += 1;
        changedLocal = true;
      } else {
        if (localTs > remoteTs) {
          needsRemoteWrite = true;
        }
        mergedCloudPhotos.push(buildCloudPhotoEntry(local));
        if (!localOriginalIds.has(local.id)) cloudOnlyCount += 1;
      }
    }
  }

  // Prune tombstones older than 90 days so library.json stays compact
  const ninetyDaysAgo = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const prunedDeleted: CloudDeletedPhotoEntry[] = [];
  deletedMap.forEach((ts, pid) => {
    if (ts >= ninetyDaysAgo) {
      prunedDeleted.push({ photo_id: pid, deleted_at: ts });
    }
  });

  const mergedDoc: CloudLibraryDocument = {
    schemaVersion: 1,
    updated_at: Date.now(),
    photos: mergedCloudPhotos,
    deletedPhotos: prunedDeleted,
    albums: mergedAlbums,
    presets: buildExportedPresetsPayload() as unknown as PresetRecord[],
    settings: mergedSettings,
  };

  if (needsRemoteWrite) {
    const savedId = await uploadCloudLibraryJson(accessToken, mergedDoc, fileId);
    const updatedFiles = fileId
      ? files
      : [
          ...files,
          {
            id: savedId,
            name: LIBRARY_FILE_NAME,
            size: JSON.stringify(mergedDoc).length,
            mimeType: 'application/json',
          },
        ];
    return {
      files: updatedFiles,
      mergedDoc,
      changedLocal,
      cloudOnlyCount,
    };
  }

  return {
    files,
    mergedDoc,
    changedLocal,
    cloudOnlyCount,
  };
}

/**
 * Generates an updated Library thumbnail reflecting restored cloud edits.
 */
async function regenerateThumbForPhoto(
  blob: Blob,
  format: string,
  mimeType: string,
  fileName: string,
  editState: EditState,
  adjustmentEngine: VseAdjustmentEngineInstance,
  libraryThumbSize: number,
  fallbackPreviewDim: number
): Promise<Blob | null> {
  let img: HTMLImageElement | ImageBitmap | null = null;
  let tempUrl: string | null = null;
  const baseCanvas = document.createElement('canvas');
  const outCanvas = document.createElement('canvas');

  try {
    const decoded = await decodeForImport(blob, { format, mimeType, fileName });
    img = decoded.img as HTMLImageElement | ImageBitmap;
    tempUrl = decoded.objectUrl || null;
    const sw = getSourceWidth(img);
    const sh = getSourceHeight(img);
    if (!sw || !sh) return null;

    const longest = Math.max(sw, sh) || 1;
    const scale = longest > libraryThumbSize ? libraryThumbSize / longest : 1;
    const tw = Math.max(1, Math.round(sw * scale));
    const th = Math.max(1, Math.round(sh * scale));

    const baseCtx = baseCanvas.getContext('2d');
    const outCtx = outCanvas.getContext('2d');
    if (!baseCtx || !outCtx) return null;

    drawResampledStepwise(img, 0, 0, sw, sh, tw, th, baseCanvas, baseCtx);
    const radiusScale = Math.max(0.08, Math.max(tw, th) / Math.max(1, fallbackPreviewDim || 1280));
    const adjusted = adjustmentEngine.process(baseCanvas, tw, th, editState, {
      detailRadiusScale: radiusScale,
    });
    const thumbCacheKey = `drive_thumb_${fileName}_${tw}x${th}`;
    await ensureRetouchReadyForExport(adjusted, tw, th, editState.retouch, thumbCacheKey);
    const retouched = processRetouchIfEnabled(adjusted, tw, th, editState.retouch, {
      cacheKey: thumbCacheKey,
      detailRadiusScale: radiusScale,
      fastPreview: false,
    });
    const blurred = processLensBlurIfEnabled(retouched, tw, th, editState.lensBlur, {
      detailRadiusScale: radiusScale,
      fastPreview: false,
    });
    renderTransformedFrame(blurred, tw, th, outCanvas, outCtx, true, editState);
    if (Array.isArray(editState.textLayers) && editState.textLayers.length > 0) {
      try {
        const [{ ensureBundledFontsLoaded }, { drawTextLayersOnFramedCanvas }] =
          await Promise.all([import('./textFonts'), import('./textRenderer')]);
        await ensureBundledFontsLoaded(editState.textLayers);
        drawTextLayersOnFramedCanvas(outCanvas, outCtx, tw, th, editState, true);
      } catch (textErr) {
        console.warn('Skipped optional text overlay during Drive thumbnail render:', textErr);
      }
    }
    return await createThumbnailBlob(outCanvas, libraryThumbSize);
  } finally {
    baseCanvas.width = 0;
    baseCanvas.height = 0;
    outCanvas.width = 0;
    outCanvas.height = 0;
    if (img) disposeDecodedSource(img);
    if (tempUrl) URL.revokeObjectURL(tempUrl);
  }
}

/**
 * Uploads one original photo to Google Drive `appDataFolder` using a resumable
 * upload session (`uploadType=resumable`).
 *
 * - Reads the photo into a fresh `ArrayBuffer` and builds a brand-new `Blob`
 *   before uploading to prevent `InvalidBlob` errors.
 * - Sends chunks sequentially with `fetch` and automatic per-chunk retries.
 */
export async function uploadOriginalPhotoResumable(options: {
  accessToken: string;
  photo: PhotoRecord;
  existingFile?: DriveFileMeta | null;
  signal?: AbortSignal;
  onProgress?: (bytesDone: number, bytesTotal: number) => void;
}): Promise<DriveFileMeta> {
  const { accessToken, photo, existingFile, signal, onProgress } = options;
  if (!photo.originalBlob) {
    throw new DriveApiError('unknown', `Missing local original bytes for ${photo.name}.`);
  }

  // Copy file into an ArrayBuffer and wrap in a fresh Blob to prevent InvalidBlob issues
  const arrayBuffer = await photo.originalBlob.arrayBuffer();
  const mimeType =
    resolvePhotoMimeType(
      photo.mimeType || photo.originalBlob.type || '',
      photo.originalFormat || '',
      photo.name || photo.id,
      arrayBuffer
    ) || 'application/octet-stream';
  const freshBlob = new Blob([arrayBuffer], { type: mimeType });
  const totalBytes = freshBlob.size;

  if (onProgress) onProgress(0, totalBytes);

  // Step 1: Initiate resumable upload session
  const sessionUrl = existingFile
    ? `${DRIVE_UPLOAD_URL}/${encodeURIComponent(existingFile.id)}?uploadType=resumable`
    : `${DRIVE_UPLOAD_URL}?uploadType=resumable`;

  const metadata = existingFile
    ? { name: photo.id, mimeType }
    : { name: photo.id, parents: ['appDataFolder'], mimeType };

  const initRes = await driveFetch(sessionUrl, accessToken, {
    method: existingFile ? 'PATCH' : 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mimeType,
      'X-Upload-Content-Length': String(totalBytes),
    },
    body: JSON.stringify(metadata),
  });

  if (!initRes.ok) {
    throw await parseDriveErrorResponse(initRes);
  }

  const uploadLocation = initRes.headers.get('Location');
  if (!uploadLocation) {
    throw new DriveApiError('unknown', 'Google Drive did not return a resumable upload URL.');
  }

  // Step 2: Upload in sequential chunks (or a single chunk for <= 2 MB)
  let offset = 0;
  let uploadedResult: DriveFileMeta | null = null;

  if (totalBytes === 0) {
    const emptyRes = await driveFetch(uploadLocation, accessToken, {
      method: 'PUT',
      signal,
      headers: {
        'Content-Type': mimeType,
        'Content-Length': '0',
      },
      body: freshBlob,
    });
    if (!emptyRes.ok) {
      throw await parseDriveErrorResponse(emptyRes);
    }
    const created = (await emptyRes.json()) as { id?: string; name?: string; size?: string };
    return {
      id: created.id || existingFile?.id || '',
      name: created.name || photo.id,
      size: Number(created.size) || 0,
      mimeType,
    };
  }

  while (offset < totalBytes) {
    if (signal?.aborted) {
      throw new DriveApiError('cancelled', 'Upload cancelled.');
    }

    const end = Math.min(totalBytes, offset + RESUMABLE_CHUNK_BYTES);
    const chunk = freshBlob.slice(offset, end);
    const contentRange = `bytes ${offset}-${end - 1}/${totalBytes}`;

    let chunkResponse: Response | null = null;
    let lastErr: unknown = null;

    for (let attempt = 0; attempt < MAX_UPLOAD_CHUNK_RETRIES; attempt += 1) {
      try {
        // Resumable upload session URLs carry authorization inside upload_id,
        // and omit Authorization header when querying CORS session URI or include Bearer cleanly.
        const res = await fetch(uploadLocation, {
          method: 'PUT',
          signal,
          headers: {
            'Content-Type': mimeType,
            'Content-Range': contentRange,
          },
          body: chunk,
        });

        if (res.status === 308 || res.ok) {
          chunkResponse = res;
          break;
        }
        if (res.status >= 500 || res.status === 429) {
          lastErr = await parseDriveErrorResponse(res);
          await new Promise((r) => window.setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        throw await parseDriveErrorResponse(res);
      } catch (err) {
        if (err instanceof DriveApiError) {
          if (
            err.code === 'drive_full' ||
            err.code === 'token_expired' ||
            err.code === 'permission_denied' ||
            err.code === 'cancelled'
          ) {
            throw err;
          }
          lastErr = err;
        } else if (err instanceof DOMException && err.name === 'AbortError') {
          throw new DriveApiError('cancelled', 'Upload cancelled.');
        } else {
          lastErr = new DriveApiError(
            'offline',
            'Network connection lost during upload. You can retry when back online.'
          );
        }
        if (attempt < MAX_UPLOAD_CHUNK_RETRIES - 1) {
          await new Promise((r) => window.setTimeout(r, 600 * (attempt + 1)));
        }
      }
    }

    if (!chunkResponse) {
      throw lastErr instanceof DriveApiError
        ? lastErr
        : new DriveApiError('offline', 'Upload interrupted. Check your connection and retry.');
    }

    if (chunkResponse.status === 308) {
      const rangeHeader = chunkResponse.headers.get('Range');
      const match = rangeHeader ? rangeHeader.match(/bytes=\d+-(\d+)/) : null;
      offset = match ? Number(match[1]) + 1 : end;
      if (onProgress) onProgress(offset, totalBytes);
    } else {
      const doneMeta = (await chunkResponse.json()) as {
        id?: string;
        name?: string;
        size?: string | number;
      };
      if (onProgress) onProgress(totalBytes, totalBytes);
      uploadedResult = {
        id: doneMeta.id || existingFile?.id || '',
        name: doneMeta.name || photo.id,
        size: Number(doneMeta.size) || totalBytes,
        mimeType,
      };
      break;
    }
  }

  return (
    uploadedResult || {
      id: existingFile?.id || '',
      name: photo.id,
      size: totalBytes,
      mimeType,
    }
  );
}

/**
 * Downloads one original photo from `appDataFolder` by its `photo_id`, saves it into
 * local IndexedDB alongside a freshly rendered edited thumbnail, and returns the hydrated PhotoRecord.
 */
export async function downloadCloudOriginalToLocal(options: {
  accessToken: string;
  photo: PhotoRecord;
  driveFiles: DriveFileMeta[];
  adjustmentEngine: VseAdjustmentEngineInstance;
  libraryThumbSize: number;
  fallbackPreviewDim: number;
  signal?: AbortSignal;
}): Promise<PhotoRecord> {
  const {
    accessToken,
    photo,
    driveFiles,
    adjustmentEngine,
    libraryThumbSize,
    fallbackPreviewDim,
    signal,
  } = options;

  const cloudFile = driveFiles.find((f) => f.name === photo.id);
  if (!cloudFile) {
    throw new DriveApiError(
      'not_found',
      `Original file for "${photo.name}" is not backed up to Google Drive (only its edits were synced).`
    );
  }

  const res = await driveFetch(
    `${DRIVE_FILES_URL}/${encodeURIComponent(cloudFile.id)}?alt=media`,
    accessToken,
    { signal }
  );

  if (!res.ok) {
    throw await parseDriveErrorResponse(res);
  }

  const rawBuffer = await res.arrayBuffer();
  const mimeType = resolvePhotoMimeType(
    photo.mimeType || cloudFile.mimeType || '',
    photo.originalFormat || '',
    photo.name || photo.id,
    rawBuffer
  );
  const rawBlob = new Blob([rawBuffer], { type: mimeType });

  const copied = await copyPhotoSourceToMemory(rawBlob, {
    mimeType,
    format: photo.originalFormat,
    fileName: photo.name,
  });

  const detectedFmt = imageFormats
    ? await imageFormats.detectFormatFromBlob(copied.blob, photo.name)
    : photo.originalFormat;
  const resolvedFmt = String(photo.originalFormat || detectedFmt || '').toLowerCase();
  const finalMime = resolvePhotoMimeType(copied.mimeType || mimeType, resolvedFmt, photo.name, copied.buffer);
  const freshOriginalBlob = new Blob([copied.buffer], { type: finalMime });

  const editState = deserializeEditStateFromBackup(photo.editState);
  let thumbBlob: Blob | null = null;
  try {
    thumbBlob = await regenerateThumbForPhoto(
      freshOriginalBlob,
      resolvedFmt,
      finalMime,
      photo.name,
      editState,
      adjustmentEngine,
      libraryThumbSize,
      fallbackPreviewDim
    );
  } catch {
    thumbBlob = null;
  }

  const saved = await storageDb.savePhoto({
    ...photo,
    originalFormat: resolvedFmt,
    mimeType: finalMime,
    originalSize: copied.size,
    originalBlob: freshOriginalBlob,
    originalBuffer: copied.buffer,
    thumbnailBlob: thumbBlob ?? undefined,
    cloudOnly: false,
    updatedAt: photo.updatedAt,
  });

  return {
    ...saved,
    originalBlob: freshOriginalBlob,
  };
}

/**
 * Deletes every file created by this app inside the user's hidden `appDataFolder`.
 * Only called after explicit user confirmation in UI.
 */
export async function deleteAllAppDataFiles(
  accessToken: string,
  onProgress?: (deleted: number, total: number) => void
): Promise<number> {
  const files = await listAppDataFiles(accessToken);
  let deleted = 0;

  for (const file of files) {
    const res = await driveFetch(`${DRIVE_FILES_URL}/${encodeURIComponent(file.id)}`, accessToken, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 404) {
      throw await parseDriveErrorResponse(res);
    }
    deleted += 1;
    if (onProgress) onProgress(deleted, files.length);
  }

  return deleted;
}
