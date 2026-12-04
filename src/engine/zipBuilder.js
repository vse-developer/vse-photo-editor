/**
 * VSE Photo Editor — In-Browser ZIP Builder (Zero Dependencies)
 *
 * Creates standard uncompressed (STORE, method 0) ZIP archives completely in the
 * browser so exported JPG/PNG photos can be saved as a single `.zip` download
 * with no external server and minimal CPU/memory overhead on mobile devices.
 *
 * Public API (`window.VseZipBuilder`):
 * - isSupported() -> boolean
 * - createZipBlob(entries) -> Promise<Blob>  where entry = { name, data (Blob|Uint8Array|ArrayBuffer) }
 */

'use strict';

(function attachZipBuilder(global) {
  // Precompute IEEE 802.3 CRC-32 lookup table once
  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[n] = c >>> 0;
  }

  function updateCrc32(crc, bytes) {
    let c = crc >>> 0;
    for (let i = 0; i < bytes.length; i += 1) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return c >>> 0;
  }

  function computeCrc32(bytes) {
    return (updateCrc32(0xffffffff, bytes) ^ 0xffffffff) >>> 0;
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder === 'function') {
      return new TextEncoder().encode(str);
    }
    const encoded = unescape(encodeURIComponent(str));
    const out = new Uint8Array(encoded.length);
    for (let i = 0; i < encoded.length; i += 1) {
      out[i] = encoded.charCodeAt(i);
    }
    return out;
  }

  function decodeUtf8(bytes) {
    if (typeof TextDecoder === 'function') {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
    let out = '';
    for (let i = 0; i < bytes.length; i += 1) {
      out += String.fromCharCode(bytes[i]);
    }
    try {
      return decodeURIComponent(escape(out));
    } catch (_) {
      return out;
    }
  }

  function toDosDateTime(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    const year = Math.max(1980, d.getFullYear());
    const dosTime =
      ((d.getHours() & 0x1f) << 11) |
      ((d.getMinutes() & 0x3f) << 5) |
      ((d.getSeconds() >> 1) & 0x1f);
    const dosDate =
      (((year - 1980) & 0x7f) << 9) |
      (((d.getMonth() + 1) & 0x0f) << 5) |
      (d.getDate() & 0x1f);
    return { dosTime, dosDate };
  }

  async function readBlobChunkArrayBuffer(blobSlice) {
    if (blobSlice && typeof blobSlice.arrayBuffer === 'function') {
      return await blobSlice.arrayBuffer();
    }
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('Failed to read Blob bytes.'));
      reader.readAsArrayBuffer(blobSlice);
    });
  }

  async function toUint8Array(data) {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    if (typeof data === 'string') {
      return encodeUtf8(data);
    }
    if (data && typeof Blob !== 'undefined' && data instanceof Blob) {
      const buf = await readBlobChunkArrayBuffer(data);
      return new Uint8Array(buf);
    }
    throw new Error('Unsupported ZIP entry data type.');
  }

  /**
   * Computes CRC-32 for a Blob in 1 MB chunks so large photos never need to be
   * materialized into a single contiguous Uint8Array in JavaScript RAM.
   *
   * @param {Blob} blob
   * @returns {Promise<{ crc: number, size: number }>}
   */
  async function computeBlobCrc32Chunked(blob) {
    const CHUNK_SIZE = 1024 * 1024;
    const size = blob.size >>> 0;
    let crc = 0xffffffff;
    for (let offset = 0; offset < blob.size; offset += CHUNK_SIZE) {
      const end = Math.min(blob.size, offset + CHUNK_SIZE);
      const buf = await readBlobChunkArrayBuffer(blob.slice(offset, end));
      crc = updateCrc32(crc, new Uint8Array(buf));
    }
    return { crc: (crc ^ 0xffffffff) >>> 0, size };
  }

  function isSupported() {
    return Boolean(
      typeof Blob === 'function' &&
      typeof Uint8Array === 'function' &&
      typeof ArrayBuffer === 'function' &&
      typeof DataView === 'function' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    );
  }

  /**
   * Creates an incremental STORE (method 0) ZIP writer so callers can process
   * one photo at a time without retaining all decoded byte arrays in RAM.
   */
  function createIncrementalZipWriter() {
    if (!isSupported()) {
      throw new Error('Browser does not support in-memory ZIP creation.');
    }

    const { dosTime, dosDate } = toDosDateTime(new Date());
    const blobParts = [];
    const centralDirRecords = [];
    const usedNames = new Set();
    let localOffset = 0;
    let finalized = false;

    function deduplicateName(rawName, fallbackIndex) {
      let fileName = String(rawName || `file_${fallbackIndex}.bin`).replace(/^\/+/, '');
      if (usedNames.has(fileName.toLowerCase())) {
        const slashIdx = fileName.lastIndexOf('/');
        const dir = slashIdx >= 0 ? fileName.slice(0, slashIdx + 1) : '';
        const leaf = slashIdx >= 0 ? fileName.slice(slashIdx + 1) : fileName;
        const dotIdx = leaf.lastIndexOf('.');
        const base = dotIdx > 0 ? leaf.slice(0, dotIdx) : leaf;
        const ext = dotIdx > 0 ? leaf.slice(dotIdx) : '';
        let suffix = 2;
        while (usedNames.has(`${dir}${base}_${suffix}${ext}`.toLowerCase())) {
          suffix += 1;
        }
        fileName = `${dir}${base}_${suffix}${ext}`;
      }
      usedNames.add(fileName.toLowerCase());
      return fileName;
    }

    /**
     * Appends one entry to the ZIP archive. When `data` is a Blob (such as an
     * IndexedDB photo blob), hashes it in 1 MB slices and references the Blob
     * directly in `blobParts` to avoid duplicating photo memory.
     *
     * @param {string} name
     * @param {Blob | Uint8Array | ArrayBuffer | string} data
     * @returns {Promise<string>} Final entry path stored inside the ZIP
     */
    async function addEntry(name, data) {
      if (finalized) {
        throw new Error('ZIP archive has already been finalized.');
      }
      if (!data) {
        throw new Error('Missing ZIP entry payload.');
      }

      const fileName = deduplicateName(name, centralDirRecords.length + 1);
      const nameBytes = encodeUtf8(fileName);

      let crc = 0;
      let size = 0;
      let payloadPart = null;

      if (typeof Blob !== 'undefined' && data instanceof Blob) {
        const stats = await computeBlobCrc32Chunked(data);
        crc = stats.crc;
        size = stats.size;
        payloadPart = data;
      } else {
        const bytes = await toUint8Array(data);
        crc = computeCrc32(bytes);
        size = bytes.length >>> 0;
        payloadPart = bytes;
      }

      // Guard against standard 32-bit ZIP > 4 GiB overflow
      if (localOffset + 30 + nameBytes.length + size > 0xffffffff) {
        throw new Error('Backup exceeds 4 GB standard ZIP size limit.');
      }

      // Local File Header (30 bytes + filename length)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lhView = new DataView(localHeader.buffer);
      lhView.setUint32(0, 0x04034b50, true);
      lhView.setUint16(4, 20, true);
      lhView.setUint16(6, 0x0800, true);
      lhView.setUint16(8, 0, true); // STORE
      lhView.setUint16(10, dosTime, true);
      lhView.setUint16(12, dosDate, true);
      lhView.setUint32(14, crc, true);
      lhView.setUint32(18, size, true);
      lhView.setUint32(22, size, true);
      lhView.setUint16(26, nameBytes.length, true);
      lhView.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      blobParts.push(localHeader, payloadPart);

      // Central Directory Header (46 bytes + filename length)
      const cdHeader = new Uint8Array(46 + nameBytes.length);
      const cdView = new DataView(cdHeader.buffer);
      cdView.setUint32(0, 0x02014b50, true);
      cdView.setUint16(4, 20, true);
      cdView.setUint16(6, 20, true);
      cdView.setUint16(8, 0x0800, true);
      cdView.setUint16(10, 0, true); // STORE
      cdView.setUint16(12, dosTime, true);
      cdView.setUint16(14, dosDate, true);
      cdView.setUint32(16, crc, true);
      cdView.setUint32(20, size, true);
      cdView.setUint32(24, size, true);
      cdView.setUint16(28, nameBytes.length, true);
      cdView.setUint16(30, 0, true);
      cdView.setUint16(32, 0, true);
      cdView.setUint16(34, 0, true);
      cdView.setUint16(36, 0, true);
      cdView.setUint32(38, 0, true);
      cdView.setUint32(42, localOffset, true);
      cdHeader.set(nameBytes, 46);

      centralDirRecords.push(cdHeader);
      localOffset += localHeader.length + size;
      return fileName;
    }

    function finalize() {
      if (finalized) {
        throw new Error('ZIP archive has already been finalized.');
      }
      if (centralDirRecords.length === 0) {
        throw new Error('No valid entries to add to ZIP archive.');
      }
      finalized = true;

      let centralDirSize = 0;
      for (let i = 0; i < centralDirRecords.length; i += 1) {
        blobParts.push(centralDirRecords[i]);
        centralDirSize += centralDirRecords[i].length;
      }

      const eocd = new Uint8Array(22);
      const eocdView = new DataView(eocd.buffer);
      eocdView.setUint32(0, 0x06054b50, true);
      eocdView.setUint16(4, 0, true);
      eocdView.setUint16(6, 0, true);
      eocdView.setUint16(8, centralDirRecords.length, true);
      eocdView.setUint16(10, centralDirRecords.length, true);
      eocdView.setUint32(12, centralDirSize, true);
      eocdView.setUint32(16, localOffset, true);
      eocdView.setUint16(20, 0, true);
      blobParts.push(eocd);

      const resultBlob = new Blob(blobParts, { type: 'application/zip' });
      blobParts.length = 0;
      centralDirRecords.length = 0;
      usedNames.clear();
      return resultBlob;
    }

    return {
      addEntry,
      finalize
    };
  }

  /**
   * Builds a valid ZIP `Blob` from an array of `{ name, data }` entries.
   *
   * @param {Array<{ name: string, data: Blob | Uint8Array | ArrayBuffer | string }>} entries
   * @returns {Promise<Blob>}
   */
  async function createZipBlob(entries) {
    if (!Array.isArray(entries) || entries.length === 0) {
      throw new Error('No files available to package into ZIP.');
    }
    const writer = createIncrementalZipWriter();
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (!entry || !entry.data) continue;
      await writer.addEntry(entry.name || `photo_${i + 1}.jpg`, entry.data);
    }
    return writer.finalize();
  }

  /**
   * Scans a ZIP Blob sequentially from byte 0 for Local File Headers (`PK\x03\x04`)
   * so intact entries can still be recovered when the Central Directory or EOCD at
   * the end of a damaged/truncated ZIP is missing or corrupted.
   *
   * @param {Blob} zipBlob
   * @returns {Promise<{ entries: Array<object>, damagedEntries: Array<object>, warnings: Array<string> }>}
   */
  async function scanLocalFileHeadersFallback(zipBlob) {
    const CHUNK_SIZE = 1024 * 1024;
    const recoveredEntries = [];
    const damagedEntries = [];
    const warnings = [];
    let cursor = 0;

    while (cursor + 30 <= zipBlob.size) {
      const readEnd = Math.min(zipBlob.size, cursor + CHUNK_SIZE);
      const chunkBytes = new Uint8Array(
        await readBlobChunkArrayBuffer(zipBlob.slice(cursor, readEnd))
      );

      let matchedOffset = -1;
      for (let i = 0; i + 4 <= chunkBytes.length; i += 1) {
        if (
          chunkBytes[i] === 0x50 &&
          chunkBytes[i + 1] === 0x4b &&
          chunkBytes[i + 2] === 0x03 &&
          chunkBytes[i + 3] === 0x04
        ) {
          matchedOffset = cursor + i;
          break;
        }
      }

      if (matchedOffset < 0) {
        // Keep a 3-byte overlap so a 4-byte `PK\x03\x04` signature spanning a chunk boundary is found.
        if (readEnd >= zipBlob.size) break;
        cursor = Math.max(cursor + 1, readEnd - 3);
        continue;
      }

      if (matchedOffset + 30 > zipBlob.size) {
        warnings.push('Archive ended inside an incomplete ZIP entry header.');
        break;
      }

      const lhBytes = new Uint8Array(
        await readBlobChunkArrayBuffer(zipBlob.slice(matchedOffset, matchedOffset + 30))
      );
      const lhView = new DataView(lhBytes.buffer, lhBytes.byteOffset, lhBytes.byteLength);
      const versionNeeded = lhView.getUint16(4, true);
      const flags = lhView.getUint16(6, true);
      const method = lhView.getUint16(8, true);
      const crc32 = lhView.getUint32(14, true);
      const compressedSize = lhView.getUint32(18, true);
      const uncompressedSize = lhView.getUint32(22, true);
      const nameLen = lhView.getUint16(26, true);
      const extraLen = lhView.getUint16(28, true);

      // Reject accidental `PK\x03\x04` byte sequences that do not form a plausible ZIP header.
      const plausibleHeader =
        versionNeeded <= 100 &&
        (method === 0 || method === 8) &&
        nameLen >= 1 &&
        nameLen <= 4096 &&
        extraLen <= 8192 &&
        (method !== 0 || (flags & 0x08) !== 0 || compressedSize === uncompressedSize);

      if (!plausibleHeader) {
        cursor = matchedOffset + 4;
        continue;
      }

      const dataStart = matchedOffset + 30 + nameLen + extraLen;
      if (dataStart > zipBlob.size) {
        warnings.push('Archive ended inside a ZIP entry filename/header.');
        break;
      }

      const nameBytes = new Uint8Array(
        await readBlobChunkArrayBuffer(zipBlob.slice(matchedOffset + 30, matchedOffset + 30 + nameLen))
      );
      const name = decodeUtf8(nameBytes);
      // Filenames should not contain NUL or ASCII control characters.
      if (!name || /[\u0000-\u001f]/.test(name)) {
        cursor = matchedOffset + 4;
        continue;
      }

      const usesDataDescriptorZeroSize = (flags & 0x08) !== 0 && compressedSize === 0;
      const dataEnd = dataStart + compressedSize;

      if (usesDataDescriptorZeroSize) {
        // Cannot know payload length without Central Directory when sizes are deferred to a descriptor.
        damagedEntries.push({
          name,
          flags,
          method,
          crc32,
          compressedSize,
          uncompressedSize,
          localHeaderOffset: matchedOffset,
          damaged: true,
          damageReason: 'Missing size information in damaged ZIP'
        });
        warnings.push(`Entry "${name}" requires a missing ZIP directory to determine its size.`);
        cursor = dataStart;
        continue;
      }

      if (dataEnd > zipBlob.size) {
        damagedEntries.push({
          name,
          flags,
          method,
          crc32,
          compressedSize,
          uncompressedSize,
          localHeaderOffset: matchedOffset,
          damaged: true,
          truncated: true,
          damageReason: 'File data was cut off before the end of the ZIP archive'
        });
        warnings.push(`Entry "${name}" is incomplete (archive truncated before end of file).`);
        break;
      }

      if (!name.endsWith('/')) {
        recoveredEntries.push({
          name,
          flags,
          method,
          crc32,
          compressedSize,
          uncompressedSize,
          localHeaderOffset: matchedOffset
        });
      }

      // Jump past the entry payload so raw image bytes cannot trigger false header matches.
      cursor = dataEnd;
    }

    return {
      entries: recoveredEntries,
      damagedEntries,
      warnings
    };
  }

  /**
   * Opens a `.zip` File or Blob by parsing its End of Central Directory and
   * Central Directory via `Blob.slice()`. When `options.tolerant` is true and the
   * archive is damaged or truncated, falls back to scanning Local File Headers
   * so readable entries can still be recovered.
   *
   * @param {Blob} zipBlob
   * @param {{ tolerant?: boolean }} [options]
   * @returns {Promise<{ entries: Array<object>, damagedEntries: Array<object>, isDamaged: boolean, warnings: Array<string>, getEntryBlob: Function, getEntryText: Function }>}
   */
  async function openZipFile(zipBlob, options = {}) {
    const tolerant = Boolean(options && options.tolerant);
    if (!zipBlob || typeof zipBlob.slice !== 'function' || zipBlob.size < 4) {
      throw new Error('Selected file is not a valid ZIP archive.');
    }

    if (!tolerant && zipBlob.size < 22) {
      throw new Error('Selected file is not a valid ZIP archive.');
    }

    const warnings = [];
    let isDamaged = false;
    let cdEntries = [];
    const damagedEntries = [];

    if (zipBlob.size < 22) {
      isDamaged = true;
      warnings.push(`ZIP file is truncated (${zipBlob.size} bytes).`);
    } else {
      const tailSize = Math.min(zipBlob.size, 65557);
      const tailOffset = zipBlob.size - tailSize;
      const tailBytes = new Uint8Array(
        await readBlobChunkArrayBuffer(zipBlob.slice(tailOffset, zipBlob.size))
      );
      const tailView = new DataView(tailBytes.buffer, tailBytes.byteOffset, tailBytes.byteLength);

      let eocdPos = -1;
      for (let i = tailBytes.length - 22; i >= 0; i -= 1) {
        if (tailView.getUint32(i, true) === 0x06054b50) {
          const commentLen = tailView.getUint16(i + 20, true);
          if (i + 22 + commentLen === tailBytes.length) {
            eocdPos = i;
            break;
          }
        }
      }

      if (eocdPos < 0) {
        if (!tolerant) {
          throw new Error('Could not read ZIP directory in backup file.');
        }
        isDamaged = true;
        warnings.push('ZIP directory footer (EOCD) is missing or corrupted.');
      } else {
        const totalEntries = tailView.getUint16(eocdPos + 10, true);
        const cdSize = tailView.getUint32(eocdPos + 12, true);
        const cdOffset = tailView.getUint32(eocdPos + 16, true);
        const cdAbsoluteEnd = cdOffset + cdSize;
        const eocdAbsoluteOffset = tailOffset + eocdPos;

        if (cdOffset > zipBlob.size || cdAbsoluteEnd > zipBlob.size || cdAbsoluteEnd > eocdAbsoluteOffset) {
          if (!tolerant) {
            throw new Error('ZIP backup file appears truncated or corrupted.');
          }
          isDamaged = true;
          warnings.push('ZIP central directory bounds are damaged or truncated.');
        }

        if (cdOffset < zipBlob.size && cdSize > 0) {
          const safeCdEnd = Math.min(zipBlob.size, cdAbsoluteEnd);
          const cdBytes = new Uint8Array(
            await readBlobChunkArrayBuffer(zipBlob.slice(cdOffset, safeCdEnd))
          );
          const cdView = new DataView(cdBytes.buffer, cdBytes.byteOffset, cdBytes.byteLength);

          let pos = 0;
          while (pos + 46 <= cdBytes.length && cdEntries.length + damagedEntries.length < totalEntries) {
            const sig = cdView.getUint32(pos, true);
            if (sig !== 0x02014b50) {
              isDamaged = true;
              warnings.push('ZIP central directory contains unexpected or corrupted bytes.');
              break;
            }

            const flags = cdView.getUint16(pos + 8, true);
            const method = cdView.getUint16(pos + 10, true);
            const crc32 = cdView.getUint32(pos + 16, true);
            const compressedSize = cdView.getUint32(pos + 20, true);
            const uncompressedSize = cdView.getUint32(pos + 24, true);
            const nameLen = cdView.getUint16(pos + 28, true);
            const extraLen = cdView.getUint16(pos + 30, true);
            const commentLen = cdView.getUint16(pos + 32, true);
            const localHeaderOffset = cdView.getUint32(pos + 42, true);

            if (pos + 46 + nameLen > cdBytes.length) {
              isDamaged = true;
              warnings.push('ZIP central directory ended unexpectedly.');
              break;
            }

            const nameBytes = cdBytes.subarray(pos + 46, pos + 46 + nameLen);
            const name = decodeUtf8(nameBytes);
            const candidate = {
              name,
              flags,
              method,
              crc32,
              compressedSize,
              uncompressedSize,
              localHeaderOffset
            };

            if (!name.endsWith('/')) {
              if (!tolerant) {
                cdEntries.push(candidate);
              } else if (localHeaderOffset + 30 > zipBlob.size) {
                isDamaged = true;
                candidate.damaged = true;
                candidate.damageReason = 'Entry offset points past the end of the ZIP file';
                damagedEntries.push(candidate);
              } else {
                // Validate each Local File Header so truncated/shifted entries are detected up front.
                const lhCheckBytes = new Uint8Array(
                  await readBlobChunkArrayBuffer(zipBlob.slice(localHeaderOffset, localHeaderOffset + 30))
                );
                const lhCheckView = new DataView(
                  lhCheckBytes.buffer,
                  lhCheckBytes.byteOffset,
                  lhCheckBytes.byteLength
                );
                if (lhCheckView.getUint32(0, true) !== 0x04034b50) {
                  isDamaged = true;
                  candidate.damaged = true;
                  candidate.damageReason = 'Corrupted local file header in ZIP';
                  damagedEntries.push(candidate);
                } else {
                  const lhNameLen = lhCheckView.getUint16(26, true);
                  const lhExtraLen = lhCheckView.getUint16(28, true);
                  const dataEnd = localHeaderOffset + 30 + lhNameLen + lhExtraLen + compressedSize;
                  if (dataEnd > zipBlob.size) {
                    isDamaged = true;
                    candidate.damaged = true;
                    candidate.truncated = true;
                    candidate.damageReason = 'Entry data truncated before end of ZIP file';
                    damagedEntries.push(candidate);
                  } else {
                    cdEntries.push(candidate);
                  }
                }
              }
            }

            pos += 46 + nameLen + extraLen + commentLen;
          }

          if (tolerant && cdEntries.length + damagedEntries.length < totalEntries) {
            isDamaged = true;
            warnings.push(
              `ZIP directory listed ${totalEntries} items, but only ${cdEntries.length + damagedEntries.length} directory records could be read.`
            );
          }
        }
      }
    }

    // In tolerant mode, run a forward Local File Header scan whenever the directory was missing/damaged
    // or failed to list readable entries, then merge intact entries without duplicates.
    let entries = cdEntries;
    if (tolerant && (isDamaged || cdEntries.length === 0)) {
      const scanResult = await scanLocalFileHeadersFallback(zipBlob);
      if (scanResult.warnings.length > 0) {
        scanResult.warnings.forEach((w) => {
          if (!warnings.includes(w)) warnings.push(w);
        });
      }

      if (scanResult.entries.length > 0 || scanResult.damagedEntries.length > 0) {
        const mergedByOffset = new Map();
        cdEntries.forEach((e) => mergedByOffset.set(e.localHeaderOffset, e));
        scanResult.entries.forEach((e) => {
          if (!mergedByOffset.has(e.localHeaderOffset)) {
            mergedByOffset.set(e.localHeaderOffset, e);
          }
        });
        entries = Array.from(mergedByOffset.values());

        const seenDamagedOffsets = new Set(damagedEntries.map((d) => d.localHeaderOffset));
        scanResult.damagedEntries.forEach((d) => {
          if (!seenDamagedOffsets.has(d.localHeaderOffset) && !mergedByOffset.has(d.localHeaderOffset)) {
            damagedEntries.push(d);
            seenDamagedOffsets.add(d.localHeaderOffset);
          }
        });
      }
    }

    /**
     * Extracts a ZIP entry directly into a fresh in-memory `ArrayBuffer` (copying
     * out of any file-backed `Blob.slice` handle) and validates size and CRC-32.
     *
     * @param {object} entry
     * @returns {Promise<ArrayBuffer>}
     */
    async function getEntryArrayBuffer(entry) {
      if (!entry) {
        throw new Error('ZIP entry not found.');
      }
      if (entry.damaged) {
        throw new Error(entry.damageReason || `ZIP entry "${entry.name}" is damaged.`);
      }
      const lhOff = entry.localHeaderOffset;
      if (lhOff + 30 > zipBlob.size) {
        throw new Error(`Invalid ZIP offset for ${entry.name}.`);
      }
      const lhBytes = new Uint8Array(
        await readBlobChunkArrayBuffer(zipBlob.slice(lhOff, lhOff + 30))
      );
      const lhView = new DataView(lhBytes.buffer, lhBytes.byteOffset, lhBytes.byteLength);
      if (lhView.getUint32(0, true) !== 0x04034b50) {
        throw new Error(`Corrupted ZIP entry header for ${entry.name}.`);
      }
      const lhNameLen = lhView.getUint16(26, true);
      const lhExtraLen = lhView.getUint16(28, true);
      const dataStart = lhOff + 30 + lhNameLen + lhExtraLen;
      const dataEnd = dataStart + entry.compressedSize;
      if (dataEnd > zipBlob.size) {
        throw new Error(`Truncated ZIP entry data for ${entry.name}.`);
      }

      const rawSlice = zipBlob.slice(dataStart, dataEnd);
      let outBuffer;
      if (entry.method === 0) {
        outBuffer = await readBlobChunkArrayBuffer(rawSlice);
      } else if (entry.method === 8) {
        if (typeof DecompressionStream !== 'function') {
          throw new Error('Compressed ZIP backups are not supported on this browser.');
        }
        try {
          const decompressedStream = rawSlice
            .stream()
            .pipeThrough(new DecompressionStream('deflate-raw'));
          const inflatedBlob = await new Response(decompressedStream).blob();
          outBuffer = await readBlobChunkArrayBuffer(inflatedBlob);
        } catch (inflateErr) {
          throw new Error(
            `Corrupted compressed data for ${entry.name}: ${inflateErr && inflateErr.message ? inflateErr.message : 'decompression failed'}.`
          );
        }
      } else {
        throw new Error(`Unsupported ZIP compression method (${entry.method}).`);
      }

      const outBytes = new Uint8Array(outBuffer);
      const expectedSize = entry.uncompressedSize >>> 0;
      if (expectedSize > 0 && outBytes.byteLength !== expectedSize) {
        throw new Error(`Size mismatch for ${entry.name} (expected ${expectedSize} bytes, got ${outBytes.byteLength}).`);
      }
      if ((entry.flags & 0x08) === 0 && expectedSize > 0 && entry.crc32 !== 0) {
        const crc = computeCrc32(outBytes);
        if ((crc >>> 0) !== (entry.crc32 >>> 0)) {
          throw new Error(`Corrupted ZIP data for ${entry.name} (CRC-32 checksum mismatch).`);
        }
      }

      return outBuffer;
    }

    async function getEntryBytes(entry) {
      const buf = await getEntryArrayBuffer(entry);
      return new Uint8Array(buf);
    }

    async function getEntryBlob(entry, mimeType = '') {
      const buf = await getEntryArrayBuffer(entry);
      return new Blob([buf], { type: mimeType || '' });
    }

    async function getEntryText(entry) {
      const bytes = await getEntryBytes(entry);
      return decodeUtf8(bytes);
    }

    return {
      entries,
      damagedEntries,
      isDamaged,
      warnings,
      getEntryArrayBuffer,
      getEntryBytes,
      getEntryBlob,
      getEntryText
    };
  }

  global.VseZipBuilder = {
    isSupported,
    createZipBlob,
    createIncrementalZipWriter,
    openZipFile
  };
})(window);
