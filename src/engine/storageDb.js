/**
 * VSE Photo Editor — IndexedDB Persistence Module
 *
 * Stores imported photos (keeping original image blobs untouched alongside
 * compact ~300px thumbnails, organization metadata, and non-destructive editState JSON),
 * albums, and user-created presets so everything persists across app restarts.
 *
 * Public API (exposed as `window.VseStorageDb`):
 * - savePhoto(photo)
 * - updatePhotoMeta(id, patch)
 * - getPhoto(id)
 * - listPhotos()
 * - queryPhotos(options)
 * - deletePhoto(id)
 * - createAlbum(name, idOverride)
 * - renameAlbum(id, name)
 * - deleteAlbum(id)
 * - listAlbums()
 * - addPhotosToAlbums(photoIds, albumIds)
 * - removePhotosFromAlbum(photoIds, albumId)
 * - savePreset(preset)
 * - listPresets()
 * - deletePreset(id)
 * - clearAllData()
 */

'use strict';

(function attachStorageDb(global) {
  const DB_NAME = 'vse_photo_editor_db';
  const DB_VERSION = 2;
  const STORE_PHOTOS = 'photos';
  const STORE_ORIGINALS = 'photo_originals';
  const STORE_PRESETS = 'presets';
  const STORE_ALBUMS = 'albums';

  const VALID_FLAGS = new Set(['none', 'picked', 'rejected']);

  /** @type {Promise<IDBDatabase> | null} */
  let dbPromise = null;

  function normalizeRatingValue(val) {
    const num = Math.round(Number(val) || 0);
    return Math.max(0, Math.min(5, num));
  }

  function normalizeFlagValue(val) {
    const str = String(val || 'none').toLowerCase();
    return VALID_FLAGS.has(str) ? str : 'none';
  }

  function normalizeAlbumIds(ids) {
    if (!Array.isArray(ids)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < ids.length; i += 1) {
      const id = typeof ids[i] === 'string' ? ids[i].trim() : '';
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function normalizeSnapshots(snapshots) {
    if (!Array.isArray(snapshots)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < snapshots.length; i += 1) {
      const item = snapshots[i];
      if (!item || typeof item !== 'object') continue;
      const rawId = typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `snap_${i}_${Date.now()}`;
      if (seen.has(rawId)) continue;
      seen.add(rawId);
      const createdAt = typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
        ? item.createdAt
        : Date.now();
      const rawName = typeof item.name === 'string' ? item.name.trim() : '';
      out.push({
        id: rawId,
        name: rawName || 'Snapshot',
        createdAt,
        editState: item.editState && typeof item.editState === 'object' ? item.editState : {}
      });
    }
    return out;
  }

  function normalizePhotoTags(tags) {
    if (!Array.isArray(tags)) return [];
    const byName = new Map();
    for (let i = 0; i < tags.length; i += 1) {
      const item = tags[i];
      let rawTag = '';
      let rawConf = 0.85;
      let rawSource = 'auto';
      if (typeof item === 'string') {
        rawTag = item;
        rawConf = 1;
        rawSource = 'custom';
      } else if (item && typeof item === 'object') {
        rawTag = typeof item.tag === 'string' ? item.tag : '';
        rawConf = typeof item.confidence === 'number' && Number.isFinite(item.confidence)
          ? item.confidence
          : 0.8;
        rawSource = item.source === 'custom' ? 'custom' : 'auto';
      }
      const cleanTag = rawTag.trim().toLowerCase().slice(0, 40);
      if (!cleanTag) continue;
      const conf = Math.max(0, Math.min(1, Math.round(rawConf * 100) / 100));
      const existing = byName.get(cleanTag);
      if (!existing) {
        byName.set(cleanTag, { tag: cleanTag, confidence: conf, source: rawSource });
      } else {
        byName.set(cleanTag, {
          tag: cleanTag,
          confidence: Math.max(existing.confidence, conf),
          source: existing.source === 'custom' || rawSource === 'custom' ? 'custom' : 'auto'
        });
      }
    }
    return Array.from(byName.values());
  }

  function formatDbError(err, fallbackMessage) {
    if (!err) return fallbackMessage;
    const name = typeof err.name === 'string' && err.name && err.name !== 'Error' ? err.name : '';
    const msg = typeof err.message === 'string' ? err.message.trim() : String(err || '').trim();
    if (name && msg) {
      return msg.toLowerCase().includes(name.toLowerCase()) ? msg : `${name}: ${msg}`;
    }
    return msg || name || fallbackMessage;
  }

  /**
   * Reconstructs a `Blob` when a record was stored using the raw `ArrayBuffer`
   * fallback (for browsers such as Android Chrome where writing a `Blob` fails
   * with `InvalidBlob`).
   */
  function materializeStoredBlob(blobField, bufferField, mimeType) {
    try {
      if (
        blobField &&
        typeof Blob !== 'undefined' &&
        blobField instanceof Blob &&
        typeof blobField.size === 'number'
      ) {
        return blobField;
      }
    } catch (_) {
      // Fall through to ArrayBuffer reconstruction if legacy Blob handle throws
    }
    try {
      if (
        bufferField &&
        (bufferField instanceof ArrayBuffer || ArrayBuffer.isView(bufferField)) &&
        typeof Blob !== 'undefined'
      ) {
        return new Blob([bufferField], { type: String(mimeType || '') });
      }
    } catch (_) {
      // Ignore malformed stored buffer
    }
    return null;
  }

  /**
   * Copies any Blob, ArrayBuffer, or typed array into a fresh in-memory
   * `ArrayBuffer` BEFORE opening an IndexedDB transaction so no async non-IDB
   * work happens while a transaction is active.
   */
  async function copyPayloadToArrayBuffer(payload) {
    if (!payload) return null;
    if (payload instanceof ArrayBuffer) {
      return payload.slice(0);
    }
    if (ArrayBuffer.isView(payload)) {
      return payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength);
    }
    if (typeof payload.arrayBuffer === 'function') {
      return await payload.arrayBuffer();
    }
    if (typeof Blob !== 'undefined' && payload instanceof Blob) {
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error('Failed to copy blob into memory.'));
        reader.readAsArrayBuffer(payload);
      });
    }
    return null;
  }

  function normalizePhotoRecordFields(record) {
    if (!record || typeof record !== 'object') return record;
    const createdAt = typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
      ? record.createdAt
      : Date.now();
    const dateTaken = typeof record.dateTaken === 'number' && Number.isFinite(record.dateTaken) && record.dateTaken > 0
      ? record.dateTaken
      : 0;
    const name = typeof record.name === 'string' && record.name.trim() ? record.name : 'Untitled Photo';
    const mimeType = String(record.mimeType || '').trim();
    const thumbnailMimeType = String(record.thumbnailMimeType || 'image/jpeg').trim();
    const thumbnailBlob = materializeStoredBlob(
      record.thumbnailBlob,
      record.thumbnailBuffer,
      thumbnailMimeType
    );
    const originalSize = typeof record.originalSize === 'number' && Number.isFinite(record.originalSize)
      ? Math.max(0, record.originalSize)
      : 0;
    const width = typeof record.width === 'number' && Number.isFinite(record.width)
      ? Math.max(0, record.width)
      : 0;
    const height = typeof record.height === 'number' && Number.isFinite(record.height)
      ? Math.max(0, record.height)
      : 0;
    const rawFullWidth = typeof record.rawFullWidth === 'number' && Number.isFinite(record.rawFullWidth)
      ? Math.max(0, record.rawFullWidth)
      : 0;
    const rawFullHeight = typeof record.rawFullHeight === 'number' && Number.isFinite(record.rawFullHeight)
      ? Math.max(0, record.rawFullHeight)
      : 0;
    const safeEditState = record.editState && typeof record.editState === 'object' ? record.editState : {};

    return {
      ...record,
      id: typeof record.id === 'string' && record.id ? record.id : String(record.id || `photo_${createdAt}`),
      name,
      nameLower: String(name).trim().toLowerCase(),
      mimeType,
      originalSize,
      width,
      height,
      rawFullWidth,
      rawFullHeight,
      rawPreviewOnly: Boolean(record.rawPreviewOnly),
      cameraWhiteBalance: record.cameraWhiteBalance !== undefined ? record.cameraWhiteBalance : null,
      editState: safeEditState,
      thumbnailBlob,
      thumbnailMimeType,
      rating: normalizeRatingValue(record.rating),
      flag: normalizeFlagValue(record.flag),
      albumIds: normalizeAlbumIds(record.albumIds),
      snapshots: normalizeSnapshots(record.snapshots),
      tags: normalizePhotoTags(record.tags),
      tagsScannedAt: typeof record.tagsScannedAt === 'number' && Number.isFinite(record.tagsScannedAt) && record.tagsScannedAt > 0
        ? record.tagsScannedAt
        : 0,
      dateTaken,
      sortDateTaken: dateTaken > 0 ? dateTaken : createdAt,
      hasEdits: Boolean(record.hasEdits),
      cloudOnly: Boolean(record.cloudOnly),
      originalFormat: String(record.originalFormat || '').toLowerCase(),
      createdAt,
      updatedAt: typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
        ? record.updatedAt
        : createdAt
    };
  }

  /**
   * Opens (and upgrades if needed) the IndexedDB database once and caches the
   * connection promise for subsequent calls.
   * @returns {Promise<IDBDatabase>}
   */
  function openDatabase() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        dbPromise = null;
        reject(new Error('IndexedDB is unavailable in this browser or private mode.'));
        return;
      }

      let request;
      try {
        request = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (err) {
        dbPromise = null;
        reject(new Error(formatDbError(err, 'Could not open local storage database.')));
        return;
      }

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        const tx = event.target.transaction;

        // 1. Photo metadata, 300px thumbnail blob, organization fields & editState JSON
        let photoStore;
        if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
          photoStore = db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
        } else {
          photoStore = tx.objectStore(STORE_PHOTOS);
        }

        const photoIndexes = [
          ['updatedAt', 'updatedAt', { unique: false }],
          ['createdAt', 'createdAt', { unique: false }],
          ['sortDateTaken', 'sortDateTaken', { unique: false }],
          ['rating', 'rating', { unique: false }],
          ['flag', 'flag', { unique: false }],
          ['hasEdits', 'hasEdits', { unique: false }],
          ['originalFormat', 'originalFormat', { unique: false }],
          ['nameLower', 'nameLower', { unique: false }],
          ['albumIds', 'albumIds', { unique: false, multiEntry: true }]
        ];
        photoIndexes.forEach(([idxName, keyPath, opts]) => {
          try {
            if (!photoStore.indexNames.contains(idxName)) {
              photoStore.createIndex(idxName, keyPath, opts);
            }
          } catch (idxErr) {
            console.warn(`Could not create index ${idxName}:`, idxErr);
          }
        });

        // Backfill organization defaults on legacy v1 photo records defensively so an
        // older or malformed record never aborts the schema upgrade transaction.
        if (event.oldVersion > 0 && event.oldVersion < 2) {
          try {
            const backfillCursor = photoStore.openCursor();
            backfillCursor.onsuccess = (cursorEvt) => {
              const cursor = cursorEvt.target.result;
              if (!cursor) return;
              try {
                const normalized = normalizePhotoRecordFields(cursor.value);
                cursor.update(normalized);
              } catch (recordErr) {
                console.warn('Skipping malformed legacy photo record during upgrade:', recordErr);
              }
              try {
                cursor.continue();
              } catch (_) {
                // ignore cursor advance error
              }
            };
            backfillCursor.onerror = (cursorErrEvt) => {
              if (cursorErrEvt && typeof cursorErrEvt.preventDefault === 'function') {
                cursorErrEvt.preventDefault();
              }
              console.warn('Legacy photo backfill cursor warning:', backfillCursor.error);
            };
          } catch (upgradeErr) {
            console.warn('Legacy photo backfill skipped:', upgradeErr);
          }
        }

        // 2. Separate store for large original image blobs so Library queries stay fast
        if (!db.objectStoreNames.contains(STORE_ORIGINALS)) {
          db.createObjectStore(STORE_ORIGINALS, { keyPath: 'id' });
        }

        // 3. User-saved adjustment presets
        if (!db.objectStoreNames.contains(STORE_PRESETS)) {
          const presetStore = db.createObjectStore(STORE_PRESETS, { keyPath: 'id' });
          presetStore.createIndex('createdAt', 'createdAt', { unique: false });
        }

        // 4. User-created albums
        if (!db.objectStoreNames.contains(STORE_ALBUMS)) {
          const albumStore = db.createObjectStore(STORE_ALBUMS, { keyPath: 'id' });
          albumStore.createIndex('createdAt', 'createdAt', { unique: false });
          albumStore.createIndex('nameLower', 'nameLower', { unique: false });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => {
          dbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        reject(new Error(formatDbError(request.error, 'Failed to open local photo storage.')));
      };
      request.onblocked = () => {
        dbPromise = null;
        reject(
          new Error(
            'IndexedDB blocked: Photo storage is busy in another tab. Please close other tabs and try again.'
          )
        );
      };
    });

    return dbPromise;
  }

  function requestToPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error(formatDbError(request.error, 'Database read failed.')));
    });
  }

  function transactionDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error(formatDbError(tx.error, 'Local storage transaction failed.')));
      tx.onabort = () => reject(new Error(formatDbError(tx.error, 'Local storage transaction was aborted.')));
    });
  }

  /**
   * Saves or updates ONE photo per IndexedDB transaction.
   *
   * Slow work (copying blobs into in-memory `ArrayBuffer`s) always happens BEFORE
   * opening the transaction, and no non-IDB promises are awaited inside a
   * transaction. Always waits for `transaction.oncomplete` before resolving.
   * If writing a `Blob` fails (e.g., Android Chrome `InvalidBlob`), automatically
   * retries once by storing the raw `ArrayBuffer` together with `mimeType` and
   * `name`, converting it back to a `Blob` on read.
   *
   * @param {object} photo
   * @returns {Promise<object>} Saved metadata record
   */
  async function savePhoto(photo) {
    try {
      const db = await openDatabase();

      // 1. Copy binary payloads into memory BEFORE opening any IndexedDB transaction
      const hasOriginalPayload = Boolean(photo.originalBuffer || photo.originalBlob);
      const origMimeType = String(
        photo.mimeType ||
          (photo.originalBlob && photo.originalBlob.type) ||
          ''
      ).trim();

      let origBuffer = null;
      let origBlobForDb = null;
      if (hasOriginalPayload) {
        origBuffer = photo.originalBuffer
          ? await copyPayloadToArrayBuffer(photo.originalBuffer)
          : await copyPayloadToArrayBuffer(photo.originalBlob);
        if (!origBuffer) {
          throw new Error('Original photo bytes could not be copied into memory.');
        }
        origBlobForDb = new Blob([origBuffer], { type: origMimeType });
      }

      const thumbMimeType = String(
        photo.thumbnailMimeType ||
          (photo.thumbnailBlob && photo.thumbnailBlob.type) ||
          'image/jpeg'
      ).trim();
      let thumbBuffer = null;
      let thumbBlobForDb = null;
      if (photo.thumbnailBuffer || photo.thumbnailBlob) {
        thumbBuffer = photo.thumbnailBuffer
          ? await copyPayloadToArrayBuffer(photo.thumbnailBuffer)
          : await copyPayloadToArrayBuffer(photo.thumbnailBlob);
        if (thumbBuffer) {
          thumbBlobForDb = new Blob([thumbBuffer], { type: thumbMimeType });
        }
      }

      // 2. Load existing metadata in a short readonly transaction when updating edits/thumbs
      let existing = null;
      if (!hasOriginalPayload) {
        const readTx = db.transaction(STORE_PHOTOS, 'readonly');
        existing = await requestToPromise(readTx.objectStore(STORE_PHOTOS).get(photo.id));
        await transactionDone(readTx);
      }

      const now = Date.now();
      const createdAt = photo.createdAt || (existing && existing.createdAt) || now;
      const dateTaken = typeof photo.dateTaken === 'number' && photo.dateTaken > 0
        ? photo.dateTaken
        : ((existing && existing.dateTaken) || 0);
      const name = photo.name || (existing && existing.name) || 'Untitled Photo';
      const resolvedMime = origMimeType || (existing && existing.mimeType) || '';
      const resolvedOriginalSize = hasOriginalPayload
        ? origBuffer.byteLength
        : (typeof photo.originalSize === 'number' && photo.originalSize > 0
          ? photo.originalSize
          : ((existing && existing.originalSize) || 0));
      const rating = photo.rating !== undefined
        ? normalizeRatingValue(photo.rating)
        : normalizeRatingValue(existing && existing.rating);
      const flag = photo.flag !== undefined
        ? normalizeFlagValue(photo.flag)
        : normalizeFlagValue(existing && existing.flag);
      const albumIds = photo.albumIds !== undefined
        ? normalizeAlbumIds(photo.albumIds)
        : normalizeAlbumIds(existing && existing.albumIds);
      const snapshots = photo.snapshots !== undefined
        ? normalizeSnapshots(photo.snapshots)
        : normalizeSnapshots(existing && existing.snapshots);
      const tags = photo.tags !== undefined
        ? normalizePhotoTags(photo.tags)
        : normalizePhotoTags(existing && existing.tags);
      const tagsScannedAt = typeof photo.tagsScannedAt === 'number' && Number.isFinite(photo.tagsScannedAt) && photo.tagsScannedAt >= 0
        ? photo.tagsScannedAt
        : ((existing && typeof existing.tagsScannedAt === 'number' ? existing.tagsScannedAt : 0) || 0);

      const baseMetadataRecord = {
        id: photo.id,
        name,
        nameLower: String(name).trim().toLowerCase(),
        originalFormat: String(photo.originalFormat || (existing && existing.originalFormat) || '').toLowerCase(),
        mimeType: resolvedMime,
        originalSize: resolvedOriginalSize,
        thumbnailMimeType: thumbBuffer
          ? thumbMimeType
          : ((existing && existing.thumbnailMimeType) || 'image/jpeg'),
        width: photo.width || (existing && existing.width) || 0,
        height: photo.height || (existing && existing.height) || 0,
        cameraWhiteBalance: photo.cameraWhiteBalance !== undefined
          ? photo.cameraWhiteBalance
          : (existing ? existing.cameraWhiteBalance : null),
        rawFullWidth: photo.rawFullWidth || (existing && existing.rawFullWidth) || 0,
        rawFullHeight: photo.rawFullHeight || (existing && existing.rawFullHeight) || 0,
        rawPreviewOnly: photo.rawPreviewOnly !== undefined
          ? Boolean(photo.rawPreviewOnly)
          : Boolean(existing && existing.rawPreviewOnly),
        editState: photo.editState !== undefined ? photo.editState : (existing && existing.editState),
        hasEdits: Boolean(photo.hasEdits),
        cloudOnly: photo.cloudOnly !== undefined
          ? Boolean(photo.cloudOnly)
          : (hasOriginalPayload ? false : Boolean(existing && existing.cloudOnly)),
        rating,
        flag,
        albumIds,
        snapshots,
        tags,
        tagsScannedAt,
        dateTaken,
        sortDateTaken: dateTaken > 0 ? dateTaken : createdAt,
        createdAt,
        updatedAt: photo.updatedAt || now
      };

      const writeSingleTransaction = async (useRawBuffers) => {
        const stores = hasOriginalPayload ? [STORE_PHOTOS, STORE_ORIGINALS] : [STORE_PHOTOS];
        const tx = db.transaction(stores, 'readwrite');
        const photoStore = tx.objectStore(STORE_PHOTOS);

        const metadataRecord = { ...baseMetadataRecord };
        if (thumbBuffer) {
          if (useRawBuffers) {
            metadataRecord.thumbnailBlob = null;
            metadataRecord.thumbnailBuffer = thumbBuffer;
          } else {
            metadataRecord.thumbnailBlob = thumbBlobForDb;
            metadataRecord.thumbnailBuffer = null;
          }
        } else if (photo.thumbnailBlob !== undefined) {
          metadataRecord.thumbnailBlob = null;
          metadataRecord.thumbnailBuffer = null;
        } else if (existing) {
          if (useRawBuffers && existing.thumbnailBlob) {
            metadataRecord.thumbnailBlob = null;
            metadataRecord.thumbnailBuffer = existing.thumbnailBuffer || null;
          } else {
            metadataRecord.thumbnailBlob = existing.thumbnailBlob || null;
            metadataRecord.thumbnailBuffer = existing.thumbnailBuffer || null;
          }
        } else {
          metadataRecord.thumbnailBlob = null;
          metadataRecord.thumbnailBuffer = null;
        }

        // Only synchronous IDB put() requests happen inside the transaction
        photoStore.put(metadataRecord);

        if (hasOriginalPayload) {
          const originalRecord = useRawBuffers
            ? {
                id: photo.id,
                name,
                mimeType: resolvedMime,
                originalSize: resolvedOriginalSize,
                originalBlob: null,
                originalBuffer: origBuffer
              }
            : {
                id: photo.id,
                name,
                mimeType: resolvedMime,
                originalSize: resolvedOriginalSize,
                originalBlob: origBlobForDb
              };
          tx.objectStore(STORE_ORIGINALS).put(originalRecord);
        }

        await transactionDone(tx);
        return normalizePhotoRecordFields(metadataRecord);
      };

      // 3. Save with fresh Blob first; on failure (e.g. InvalidBlob), retry once with raw ArrayBuffer
      try {
        return await writeSingleTransaction(false);
      } catch (blobWriteErr) {
        if (!origBuffer && !thumbBuffer) {
          throw blobWriteErr;
        }
        console.warn('IndexedDB Blob write failed, retrying once with raw ArrayBuffer:', blobWriteErr);
        try {
          return await writeSingleTransaction(true);
        } catch (bufferRetryErr) {
          throw new Error(
            formatDbError(
              bufferRetryErr,
              formatDbError(blobWriteErr, 'Could not save photo to device storage.')
            )
          );
        }
      }
    } catch (err) {
      throw new Error(formatDbError(err, 'Could not save photo to device storage.'));
    }
  }

  /**
   * Updates only organization metadata (rating, flag, albumIds, dateTaken) for
   * an existing photo without modifying `editState`, `updatedAt`, or `hasEdits`.
   *
   * @param {string} id
   * @param {{ rating?: number, flag?: string, albumIds?: string[], dateTaken?: number }} patch
   * @returns {Promise<object | null>}
   */
  async function updatePhotoMeta(id, patch) {
    if (!id || !patch || typeof patch !== 'object') return null;
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_PHOTOS, 'readwrite');
      const store = tx.objectStore(STORE_PHOTOS);
      const existing = await requestToPromise(store.get(id));
      if (!existing) {
        await transactionDone(tx);
        return null;
      }

      const normalized = normalizePhotoRecordFields(existing);
      if (patch.rating !== undefined) {
        normalized.rating = normalizeRatingValue(patch.rating);
      }
      if (patch.flag !== undefined) {
        normalized.flag = normalizeFlagValue(patch.flag);
      }
      if (patch.albumIds !== undefined) {
        normalized.albumIds = normalizeAlbumIds(patch.albumIds);
      }
      if (patch.snapshots !== undefined) {
        normalized.snapshots = normalizeSnapshots(patch.snapshots);
      }
      if (patch.tags !== undefined) {
        normalized.tags = normalizePhotoTags(patch.tags);
      }
      if (typeof patch.tagsScannedAt === 'number' && Number.isFinite(patch.tagsScannedAt) && patch.tagsScannedAt >= 0) {
        normalized.tagsScannedAt = patch.tagsScannedAt;
      }
      if (typeof patch.dateTaken === 'number' && Number.isFinite(patch.dateTaken) && patch.dateTaken >= 0) {
        normalized.dateTaken = patch.dateTaken;
        normalized.sortDateTaken = patch.dateTaken > 0 ? patch.dateTaken : normalized.createdAt;
      }
      if (patch.cloudOnly !== undefined) {
        normalized.cloudOnly = Boolean(patch.cloudOnly);
      }
      if (typeof patch.updatedAt === 'number' && Number.isFinite(patch.updatedAt) && patch.updatedAt > 0) {
        normalized.updatedAt = patch.updatedAt;
      }

      store.put(normalized);
      await transactionDone(tx);
      return normalized;
    } catch (err) {
      throw new Error((err && err.message) || 'Could not update photo details.');
    }
  }

  /**
   * Loads a single photo including its untouched `originalBlob` and `editState`.
   * Converts stored `ArrayBuffer` fallback records back into a `Blob`.
   * @param {string} id
   * @returns {Promise<object | null>}
   */
  async function getPhoto(id) {
    try {
      const db = await openDatabase();
      const tx = db.transaction([STORE_PHOTOS, STORE_ORIGINALS], 'readonly');

      const [meta, originalRecord] = await Promise.all([
        requestToPromise(tx.objectStore(STORE_PHOTOS).get(id)),
        requestToPromise(tx.objectStore(STORE_ORIGINALS).get(id))
      ]);

      if (!meta || !originalRecord) {
        return null;
      }

      const resolvedMime = originalRecord.mimeType || meta.mimeType || '';
      const originalBlob = materializeStoredBlob(
        originalRecord.originalBlob,
        originalRecord.originalBuffer,
        resolvedMime
      );
      if (!originalBlob) {
        return null;
      }

      const normalizedMeta = normalizePhotoRecordFields(meta);
      const originalSize = originalRecord.originalSize || normalizedMeta.originalSize || originalBlob.size || 0;

      return {
        ...normalizedMeta,
        mimeType: resolvedMime || normalizedMeta.mimeType,
        originalSize,
        originalBlob
      };
    } catch (err) {
      throw new Error((err && err.message) || 'Could not read photo from device storage.');
    }
  }

  /**
   * Returns the original byte size of a stored photo (checking the originals
   * store when legacy metadata records did not persist `originalSize`).
   * @param {string} id
   * @returns {Promise<number>}
   */
  async function getPhotoOriginalSize(id) {
    if (!id) return 0;
    try {
      const db = await openDatabase();
      const tx = db.transaction([STORE_PHOTOS, STORE_ORIGINALS], 'readonly');
      const [meta, originalRecord] = await Promise.all([
        requestToPromise(tx.objectStore(STORE_PHOTOS).get(id)),
        requestToPromise(tx.objectStore(STORE_ORIGINALS).get(id))
      ]);
      if (meta && typeof meta.originalSize === 'number' && meta.originalSize > 0) {
        return meta.originalSize;
      }
      if (!originalRecord) return 0;
      if (typeof originalRecord.originalSize === 'number' && originalRecord.originalSize > 0) {
        return originalRecord.originalSize;
      }
      if (originalRecord.originalBlob && typeof originalRecord.originalBlob.size === 'number') {
        return originalRecord.originalBlob.size;
      }
      if (originalRecord.originalBuffer && typeof originalRecord.originalBuffer.byteLength === 'number') {
        return originalRecord.originalBuffer.byteLength;
      }
      return 0;
    } catch (_) {
      return 0;
    }
  }

  /**
   * Returns a Set of all photo IDs that currently have an original binary stored
   * locally in `STORE_ORIGINALS`. Used to distinguish local vs "In cloud" photos.
   * @returns {Promise<Set<string>>}
   */
  async function listOriginalIds() {
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_ORIGINALS, 'readonly');
      const keys = await requestToPromise(tx.objectStore(STORE_ORIGINALS).getAllKeys());
      return new Set((keys || []).map((k) => String(k)));
    } catch (_) {
      return new Set();
    }
  }

  const RAW_FORMATS = new Set(['dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf', 'rw2']);

  function matchesFileTypeFilter(recordFormat, filterType) {
    if (!filterType || filterType === 'all') return true;
    const fmt = String(recordFormat || '').toLowerCase();
    if (filterType === 'raw') return RAW_FORMATS.has(fmt);
    if (filterType === 'heic') return fmt === 'heic' || fmt === 'heif' || fmt === 'avif';
    return fmt === filterType;
  }

  /**
   * Queries photos using IndexedDB indexes for fast sorting & filtering even
   * with 1000+ stored photos.
   *
   * @param {{
   *   albumId?: string | null,
   *   search?: string,
   *   sortBy?: 'date_imported_desc' | 'date_imported_asc' | 'date_taken_desc' | 'date_taken_asc' | 'name_asc' | 'rating_desc',
   *   minRating?: number,
   *   flag?: 'all' | 'picked' | 'rejected' | 'none',
   *   editedOnly?: boolean,
   *   fileType?: string
   * }} [options]
   * @returns {Promise<{ photos: Array<object>, totalCount: number }>}
   */
  async function queryPhotos(options = {}) {
    const opts = options || {};
    const albumId = typeof opts.albumId === 'string' && opts.albumId ? opts.albumId : null;
    const searchNeedle = typeof opts.search === 'string' ? opts.search.trim().toLowerCase() : '';
    const minRating = normalizeRatingValue(opts.minRating || 0);
    const flagFilter = opts.flag && opts.flag !== 'all' ? normalizeFlagValue(opts.flag) : 'all';
    const editedOnly = Boolean(opts.editedOnly);
    const fileType = typeof opts.fileType === 'string' ? opts.fileType.toLowerCase() : 'all';
    const tagFilter = typeof opts.tag === 'string' && opts.tag.trim() ? opts.tag.trim().toLowerCase() : '';
    const sortBy = opts.sortBy || 'date_imported_desc';

    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_PHOTOS, 'readonly');
      const store = tx.objectStore(STORE_PHOTOS);

      const totalCount = await requestToPromise(store.count());

      // Choose the most selective IndexedDB index cursor to avoid loading unrelated records
      let cursorSource = store;
      let keyRange = null;
      let direction = 'next';
      let cursorMatchesSort = false;

      if (albumId && store.indexNames.contains('albumIds')) {
        cursorSource = store.index('albumIds');
        keyRange = IDBKeyRange.only(albumId);
      } else if (flagFilter !== 'all' && store.indexNames.contains('flag')) {
        cursorSource = store.index('flag');
        keyRange = IDBKeyRange.only(flagFilter);
      } else if (minRating > 0 && store.indexNames.contains('rating')) {
        cursorSource = store.index('rating');
        keyRange = IDBKeyRange.lowerBound(minRating, false);
        if (sortBy === 'rating_desc') {
          direction = 'prev';
          cursorMatchesSort = true;
        }
      } else if (fileType !== 'all' && fileType !== 'raw' && fileType !== 'heic' && store.indexNames.contains('originalFormat')) {
        cursorSource = store.index('originalFormat');
        keyRange = IDBKeyRange.only(fileType);
      } else {
        // Drive traversal directly via the active sort index
        if (sortBy === 'date_imported_desc' && store.indexNames.contains('createdAt')) {
          cursorSource = store.index('createdAt');
          direction = 'prev';
          cursorMatchesSort = true;
        } else if (sortBy === 'date_imported_asc' && store.indexNames.contains('createdAt')) {
          cursorSource = store.index('createdAt');
          direction = 'next';
          cursorMatchesSort = true;
        } else if (sortBy === 'date_taken_desc' && store.indexNames.contains('sortDateTaken')) {
          cursorSource = store.index('sortDateTaken');
          direction = 'prev';
          cursorMatchesSort = true;
        } else if (sortBy === 'date_taken_asc' && store.indexNames.contains('sortDateTaken')) {
          cursorSource = store.index('sortDateTaken');
          direction = 'next';
          cursorMatchesSort = true;
        } else if (sortBy === 'name_asc' && store.indexNames.contains('nameLower')) {
          cursorSource = store.index('nameLower');
          direction = 'next';
          cursorMatchesSort = true;
        } else if (sortBy === 'rating_desc' && store.indexNames.contains('rating')) {
          cursorSource = store.index('rating');
          direction = 'prev';
          cursorMatchesSort = true;
        }
      }

      const matched = [];
      await new Promise((resolve, reject) => {
        const req = cursorSource.openCursor(keyRange, direction);
        req.onsuccess = (evt) => {
          const cursor = evt.target.result;
          if (!cursor) {
            resolve();
            return;
          }
          try {
            const rec = normalizePhotoRecordFields(cursor.value);
            let keep = true;
            if (albumId && !rec.albumIds.includes(albumId)) keep = false;
            if (keep && minRating > 0 && rec.rating < minRating) keep = false;
            if (keep && flagFilter !== 'all' && rec.flag !== flagFilter) keep = false;
            if (keep && editedOnly && !rec.hasEdits) keep = false;
            if (keep && fileType !== 'all' && !matchesFileTypeFilter(rec.originalFormat, fileType)) keep = false;
            if (keep && tagFilter && !rec.tags.some((t) => t.tag === tagFilter)) keep = false;
            if (keep && searchNeedle) {
              const nameMatch = rec.nameLower.includes(searchNeedle);
              const tagMatch = rec.tags.some((t) => t.tag.includes(searchNeedle));
              if (!nameMatch && !tagMatch) keep = false;
            }

            if (keep) {
              matched.push(rec);
            }
          } catch (recErr) {
            console.warn('Skipping unreadable photo record in queryPhotos:', recErr);
          }
          cursor.continue();
        };
        req.onerror = () => reject(new Error(formatDbError(req.error, 'Indexed photo query failed.')));
      });

      if (!cursorMatchesSort) {
        matched.sort((a, b) => {
          if (sortBy === 'date_imported_asc') {
            return (a.createdAt || 0) - (b.createdAt || 0);
          }
          if (sortBy === 'date_taken_desc') {
            return (b.sortDateTaken || 0) - (a.sortDateTaken || 0);
          }
          if (sortBy === 'date_taken_asc') {
            return (a.sortDateTaken || 0) - (b.sortDateTaken || 0);
          }
          if (sortBy === 'name_asc') {
            return a.nameLower.localeCompare(b.nameLower);
          }
          if (sortBy === 'rating_desc') {
            if (b.rating !== a.rating) return b.rating - a.rating;
            return (b.createdAt || 0) - (a.createdAt || 0);
          }
          // Default: date_imported_desc
          return (b.createdAt || 0) - (a.createdAt || 0);
        });
      }

      return { photos: matched, totalCount };
    } catch (err) {
      throw new Error(formatDbError(err, 'Could not query saved photos.'));
    }
  }

  /**
   * Lists all library photo summaries sorted newest first.
   * @returns {Promise<Array<object>>}
   */
  async function listPhotos() {
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_PHOTOS, 'readonly');
      const items = await requestToPromise(tx.objectStore(STORE_PHOTOS).getAll());
      const out = [];
      for (let i = 0; i < (items || []).length; i += 1) {
        try {
          out.push(normalizePhotoRecordFields(items[i]));
        } catch (recErr) {
          console.warn('Skipping unreadable legacy photo record in listPhotos:', recErr);
        }
      }
      return out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } catch (err) {
      throw new Error(formatDbError(err, 'Could not load saved photos.'));
    }
  }

  /**
   * Permanently deletes a photo and its original blob from IndexedDB.
   * @param {string} id
   * @returns {Promise<void>}
   */
  async function deletePhoto(id) {
    try {
      const db = await openDatabase();
      const tx = db.transaction([STORE_PHOTOS, STORE_ORIGINALS], 'readwrite');
      tx.objectStore(STORE_PHOTOS).delete(id);
      tx.objectStore(STORE_ORIGINALS).delete(id);
      await transactionDone(tx);
    } catch (err) {
      throw new Error((err && err.message) || 'Could not delete photo.');
    }
  }

  // --------------------------------------------------------------------------
  // Album CRUD & Membership Operations
  // --------------------------------------------------------------------------

  function generateAlbumId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return `album_${global.crypto.randomUUID()}`;
    }
    return `album_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  }

  /**
   * Creates a new album record in `STORE_ALBUMS`.
   * @param {string} name
   * @param {string} [idOverride]
   * @param {number} [createdAtOverride]
   * @returns {Promise<object>}
   */
  async function createAlbum(name, idOverride, createdAtOverride) {
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      throw new Error('Please enter an album name.');
    }
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_ALBUMS, 'readwrite');
      const now = Date.now();
      const albumRecord = {
        id: typeof idOverride === 'string' && idOverride.trim() ? idOverride.trim() : generateAlbumId(),
        name: cleanName,
        nameLower: cleanName.toLowerCase(),
        createdAt: typeof createdAtOverride === 'number' ? createdAtOverride : now,
        updatedAt: now
      };
      tx.objectStore(STORE_ALBUMS).put(albumRecord);
      await transactionDone(tx);
      return albumRecord;
    } catch (err) {
      throw new Error((err && err.message) || 'Could not create album.');
    }
  }

  /**
   * Renames an existing album without affecting member photos.
   * @param {string} id
   * @param {string} newName
   * @returns {Promise<object | null>}
   */
  async function renameAlbum(id, newName) {
    const cleanName = String(newName || '').trim();
    if (!cleanName) {
      throw new Error('Please enter an album name.');
    }
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_ALBUMS, 'readwrite');
      const store = tx.objectStore(STORE_ALBUMS);
      const existing = await requestToPromise(store.get(id));
      if (!existing) {
        await transactionDone(tx);
        return null;
      }
      const updated = {
        ...existing,
        name: cleanName,
        nameLower: cleanName.toLowerCase(),
        updatedAt: Date.now()
      };
      store.put(updated);
      await transactionDone(tx);
      return updated;
    } catch (err) {
      throw new Error((err && err.message) || 'Could not rename album.');
    }
  }

  /**
   * Deletes an album and strips its ID from member photos (`albumIds`).
   * Never deletes any photo records or originals.
   * @param {string} albumId
   * @returns {Promise<void>}
   */
  async function deleteAlbum(albumId) {
    if (!albumId) return;
    try {
      const db = await openDatabase();
      const tx = db.transaction([STORE_ALBUMS, STORE_PHOTOS], 'readwrite');
      tx.objectStore(STORE_ALBUMS).delete(albumId);

      const photoStore = tx.objectStore(STORE_PHOTOS);
      if (photoStore.indexNames.contains('albumIds')) {
        const idx = photoStore.index('albumIds');
        await new Promise((resolve, reject) => {
          const req = idx.openCursor(IDBKeyRange.only(albumId));
          req.onsuccess = (evt) => {
            const cursor = evt.target.result;
            if (!cursor) {
              resolve();
              return;
            }
            const rec = normalizePhotoRecordFields(cursor.value);
            rec.albumIds = rec.albumIds.filter((id) => id !== albumId);
            rec.updatedAt = Date.now();
            cursor.update(rec);
            cursor.continue();
          };
          req.onerror = () => reject(req.error || new Error('Could not unlink album from photos.'));
        });
      }

      await transactionDone(tx);
    } catch (err) {
      throw new Error((err && err.message) || 'Could not delete album.');
    }
  }

  /**
   * Lists all albums sorted by creation date (oldest first).
   * @returns {Promise<Array<object>>}
   */
  async function listAlbums() {
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_ALBUMS, 'readonly');
      const items = await requestToPromise(tx.objectStore(STORE_ALBUMS).getAll());
      return (items || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    } catch (err) {
      throw new Error((err && err.message) || 'Could not load albums.');
    }
  }

  /**
   * Adds one or more photos to one or more albums in a single transaction.
   * @param {string[]} photoIds
   * @param {string[]} albumIdsToAdd
   * @returns {Promise<number>} Number of photos updated
   */
  async function addPhotosToAlbums(photoIds, albumIdsToAdd) {
    const cleanPhotos = normalizeAlbumIds(photoIds);
    const cleanAlbums = normalizeAlbumIds(albumIdsToAdd);
    if (cleanPhotos.length === 0 || cleanAlbums.length === 0) return 0;

    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_PHOTOS, 'readwrite');
      const store = tx.objectStore(STORE_PHOTOS);
      let updatedCount = 0;

      for (let i = 0; i < cleanPhotos.length; i += 1) {
        const rec = await requestToPromise(store.get(cleanPhotos[i]));
        if (!rec) continue;
        const normalized = normalizePhotoRecordFields(rec);
        const merged = new Set(normalized.albumIds);
        cleanAlbums.forEach((aid) => merged.add(aid));
        normalized.albumIds = Array.from(merged);
        normalized.updatedAt = Date.now();
        store.put(normalized);
        updatedCount += 1;
      }

      await transactionDone(tx);
      return updatedCount;
    } catch (err) {
      throw new Error((err && err.message) || 'Could not add photos to album.');
    }
  }

  /**
   * Removes selected photos from a specific album (without deleting the photos).
   * @param {string[]} photoIds
   * @param {string} albumId
   * @returns {Promise<number>}
   */
  async function removePhotosFromAlbum(photoIds, albumId) {
    const cleanPhotos = normalizeAlbumIds(photoIds);
    if (cleanPhotos.length === 0 || !albumId) return 0;

    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_PHOTOS, 'readwrite');
      const store = tx.objectStore(STORE_PHOTOS);
      let updatedCount = 0;

      for (let i = 0; i < cleanPhotos.length; i += 1) {
        const rec = await requestToPromise(store.get(cleanPhotos[i]));
        if (!rec) continue;
        const normalized = normalizePhotoRecordFields(rec);
        if (normalized.albumIds.includes(albumId)) {
          normalized.albumIds = normalized.albumIds.filter((id) => id !== albumId);
          normalized.updatedAt = Date.now();
          store.put(normalized);
          updatedCount += 1;
        }
      }

      await transactionDone(tx);
      return updatedCount;
    } catch (err) {
      throw new Error((err && err.message) || 'Could not remove photos from album.');
    }
  }

  /**
   * Saves a custom user preset (`{ id, name, values, createdAt }`) in IndexedDB.
   * @param {object} preset
   * @returns {Promise<object>}
   */
  async function savePreset(preset) {
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_PRESETS, 'readwrite');
      const record = {
        id: preset.id,
        name: preset.name,
        values: preset.values,
        createdAt: preset.createdAt || Date.now()
      };
      tx.objectStore(STORE_PRESETS).put(record);
      await transactionDone(tx);
      return record;
    } catch (err) {
      throw new Error((err && err.message) || 'Could not save preset.');
    }
  }

  /**
   * Lists all user-saved presets ordered by creation time.
   * @returns {Promise<Array<object>>}
   */
  async function listPresets() {
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_PRESETS, 'readonly');
      const items = await requestToPromise(tx.objectStore(STORE_PRESETS).getAll());
      return (items || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    } catch (err) {
      throw new Error((err && err.message) || 'Could not load presets.');
    }
  }

  /**
   * Deletes a user-saved preset by ID.
   * @param {string} id
   * @returns {Promise<void>}
   */
  async function deletePreset(id) {
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_PRESETS, 'readwrite');
      tx.objectStore(STORE_PRESETS).delete(id);
      await transactionDone(tx);
    } catch (err) {
      throw new Error((err && err.message) || 'Could not delete preset.');
    }
  }

  async function clearAllAutoTags() {
    try {
      const db = await openDatabase();
      const tx = db.transaction(STORE_PHOTOS, 'readwrite');
      const store = tx.objectStore(STORE_PHOTOS);
      let clearedCount = 0;
      const now = Date.now();
      await new Promise((resolve, reject) => {
        const req = store.openCursor();
        req.onsuccess = (evt) => {
          const cursor = evt.target.result;
          if (!cursor) {
            resolve();
            return;
          }
          const rec = normalizePhotoRecordFields(cursor.value);
          const customOnly = rec.tags.filter((t) => t.source === 'custom');
          if (customOnly.length !== rec.tags.length || rec.tagsScannedAt > 0) {
            rec.tags = customOnly;
            rec.tagsScannedAt = 0;
            rec.updatedAt = now;
            cursor.update(rec);
            clearedCount += 1;
          }
          cursor.continue();
        };
        req.onerror = () => reject(req.error || new Error('Could not clear auto tags.'));
      });
      await transactionDone(tx);
      return clearedCount;
    } catch (err) {
      throw new Error((err && err.message) || 'Could not clear auto tags.');
    }
  }

  /**
   * Clears all stored photos, untouched originals, albums, and presets from IndexedDB.
   * Used by the Settings "Clear all data" action.
   * @returns {Promise<void>}
   */
  async function clearAllData() {
    try {
      const db = await openDatabase();
      const tx = db.transaction([STORE_PHOTOS, STORE_ORIGINALS, STORE_PRESETS, STORE_ALBUMS], 'readwrite');
      tx.objectStore(STORE_PHOTOS).clear();
      tx.objectStore(STORE_ORIGINALS).clear();
      tx.objectStore(STORE_PRESETS).clear();
      tx.objectStore(STORE_ALBUMS).clear();
      await transactionDone(tx);
    } catch (err) {
      throw new Error((err && err.message) || 'Could not clear saved data.');
    }
  }

  global.VseStorageDb = {
    savePhoto,
    updatePhotoMeta,
    getPhoto,
    getPhotoOriginalSize,
    listOriginalIds,
    listPhotos,
    queryPhotos,
    deletePhoto,
    clearAllAutoTags,
    createAlbum,
    renameAlbum,
    deleteAlbum,
    listAlbums,
    addPhotosToAlbums,
    removePhotosFromAlbum,
    savePreset,
    listPresets,
    deletePreset,
    clearAllData
  };
})(window);
