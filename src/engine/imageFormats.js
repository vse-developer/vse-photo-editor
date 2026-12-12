/**
 * VSE Photo Editor — Multi-Format Image Codec, Lazy Loader & EXIF Module
 *
 * Responsibilities:
 * 1. Detect image format from file magic bytes (JPEG, PNG, WebP, AVIF, HEIC/HEIF, TIFF),
 *    falling back to MIME type or file extension only when headers are ambiguous.
 * 2. Decode JPEG, PNG, WebP, and AVIF via the browser's native decoder with EXIF
 *    orientation respected.
 * 3. Lazy-load `vendor/libheif-bundle.js` (WebAssembly) on demand when decoding HEIC/HEIF
 *    files that the browser cannot decode natively.
 * 4. Lazy-load `vendor/utif.js` on demand when importing 8-bit or 16-bit TIFF files
 *    (applying TIFF Orientation tag 274) or exporting uncompressed 8-bit RGB TIFFs.
 * 5. Lazy-load `vendor/ag-psd.js` on demand when importing or exporting 8-bit RGB
 *    Adobe Photoshop (.psd) files (rejecting unsupported 16-bit/CMYK/Lab modes).
 * 6. Lazy-load `vendor/libraw/worker.js` + `libraw.wasm` on demand in a Web Worker
 *    for camera RAW/DNG formats (.dng, .cr2, .cr3, .nef, .arw, .raf, .orf, .rw2)
 *    with fast embedded JPEG preview extraction and Service Worker offline caching.
 * 7. Preserve JPEG EXIF metadata (camera, date, settings) with Orientation normalized
 *    to 1 so exported photos stay upright, unless "Remove metadata" is enabled.
 */

'use strict';

(function attachVseImageFormats(global) {
  const SUPPORTED_ORIGINAL_FORMATS = new Set(['jpeg', 'png', 'webp', 'psd']);
  const RAW_FORMATS = new Set(['dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf', 'rw2']);
  const TIFF_BASED_RAW_FORMATS = new Set(['dng', 'cr2', 'nef', 'arw', 'orf', 'rw2']);

  const FORMAT_MIME_MAP = {
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    avif: 'image/avif',
    heic: 'image/heic',
    tiff: 'image/tiff',
    psd: 'image/vnd.adobe.photoshop',
    dng: 'image/x-adobe-dng',
    cr2: 'image/x-canon-cr2',
    cr3: 'image/x-canon-cr3',
    nef: 'image/x-nikon-nef',
    arw: 'image/x-sony-arw',
    raf: 'image/x-fuji-raf',
    orf: 'image/x-olympus-orf',
    rw2: 'image/x-panasonic-rw2'
  };

  const FORMAT_EXTENSION_MAP = {
    jpeg: 'jpg',
    png: 'png',
    webp: 'webp',
    gif: 'gif',
    bmp: 'bmp',
    avif: 'avif',
    heic: 'heic',
    tiff: 'tif',
    psd: 'psd',
    dng: 'dng',
    cr2: 'cr2',
    cr3: 'cr3',
    nef: 'nef',
    arw: 'arw',
    raf: 'raf',
    orf: 'orf',
    rw2: 'rw2'
  };

  const FORMAT_LABELS = {
    original: 'Original',
    jpeg: 'JPEG',
    png: 'PNG',
    webp: 'WebP',
    gif: 'GIF',
    bmp: 'BMP',
    avif: 'AVIF',
    heic: 'HEIC',
    tiff: 'TIFF',
    psd: 'PSD',
    dng: 'DNG',
    cr2: 'CR2',
    cr3: 'CR3',
    nef: 'NEF',
    arw: 'ARW',
    raf: 'RAF',
    orf: 'ORF',
    rw2: 'RW2'
  };

  let utifLoadPromise = null;
  let libheifLoadPromise = null;
  let agPsdLoadPromise = null;
  let librawAssetsCached = false;
  const encodeSupportCache = new Map();

  // --------------------------------------------------------------------------
  // 1. Format Normalization & Magic-Byte Content Detection
  // --------------------------------------------------------------------------

  function isRawFormat(format) {
    return RAW_FORMATS.has(normalizeFormatName(format));
  }

  function normalizeFormatName(rawFormat) {
    const f = String(rawFormat || '').trim().toLowerCase();
    if (f === 'jpg' || f === 'jpeg' || f === 'image/jpeg') return 'jpeg';
    if (f === 'png' || f === 'image/png') return 'png';
    if (f === 'webp' || f === 'image/webp') return 'webp';
    if (f === 'gif' || f === 'image/gif') return 'gif';
    if (f === 'bmp' || f === 'image/bmp' || f === 'image/x-ms-bmp') return 'bmp';
    if (f === 'avif' || f === 'image/avif') return 'avif';
    if (f === 'heic' || f === 'heif' || f === 'image/heic' || f === 'image/heif') return 'heic';
    if (f === 'tif' || f === 'tiff' || f === 'image/tiff') return 'tiff';
    if (
      f === 'psd' ||
      f === 'image/vnd.adobe.photoshop' ||
      f === 'application/x-photoshop' ||
      f === 'application/photoshop' ||
      f === 'image/x-photoshop'
    ) {
      return 'psd';
    }
    if (f === 'dng' || f === 'image/x-adobe-dng' || f === 'image/dng') return 'dng';
    if (f === 'cr2' || f === 'image/x-canon-cr2') return 'cr2';
    if (f === 'cr3' || f === 'image/x-canon-cr3') return 'cr3';
    if (f === 'nef' || f === 'nrw' || f === 'image/x-nikon-nef') return 'nef';
    if (f === 'arw' || f === 'srf' || f === 'sr2' || f === 'image/x-sony-arw') return 'arw';
    if (f === 'raf' || f === 'image/x-fuji-raf') return 'raf';
    if (f === 'orf' || f === 'image/x-olympus-orf') return 'orf';
    if (f === 'rw2' || f === 'image/x-panasonic-rw2') return 'rw2';
    if (f === 'original') return 'original';
    return '';
  }

  function readAscii(bytes, start, length) {
    let out = '';
    const end = Math.min(bytes.length, start + length);
    for (let i = start; i < end; i += 1) {
      const ch = bytes[i];
      if (ch === 0) break;
      out += String.fromCharCode(ch);
    }
    return out;
  }

  /**
   * Scans TIFF IFD0 tags (within the header slice) for DNGVersion (0xC612),
   * CFA sensor tags (32803 / 0x828E / SubIFDs), Camera Make, and EXIF Orientation.
   */
  function scanTiffHeaderInfo(bytes) {
    const info = { isDng: false, hasCfa: false, makeKind: '', orientation: 1 };
    if (!bytes || bytes.length < 16) return info;

    let littleEndian;
    if (bytes[0] === 0x49 && bytes[1] === 0x49) {
      littleEndian = true;
    } else if (bytes[0] === 0x4d && bytes[1] === 0x4d) {
      littleEndian = false;
    } else {
      return info;
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const ifd0Offset = view.getUint32(4, littleEndian);
    if (ifd0Offset < 8 || ifd0Offset + 2 > bytes.length) return info;

    const entryCount = view.getUint16(ifd0Offset, littleEndian);
    const safeCount = Math.min(entryCount, 200);
    for (let i = 0; i < safeCount; i += 1) {
      const off = ifd0Offset + 2 + i * 12;
      if (off + 12 > bytes.length) break;
      const tag = view.getUint16(off, littleEndian);
      const type = view.getUint16(off + 2, littleEndian);
      const count = view.getUint32(off + 4, littleEndian);
      const valOrOff = type === 3 && count === 1
        ? view.getUint16(off + 8, littleEndian)
        : view.getUint32(off + 8, littleEndian);

      if (tag === 0xc612) {
        info.isDng = true;
      } else if (tag === 0x828e || tag === 0x014a) {
        info.hasCfa = true;
      } else if (tag === 0x0106 && (valOrOff === 32803 || valOrOff === 34892)) {
        info.hasCfa = true;
      } else if (tag === 0x0112 && valOrOff >= 1 && valOrOff <= 8) {
        info.orientation = valOrOff;
      } else if (tag === 0x010f && type === 2 && count > 0) {
        const strOff = count <= 4 ? off + 8 : valOrOff;
        if (strOff >= 0 && strOff < bytes.length) {
          const makeStr = readAscii(bytes, strOff, Math.min(32, count)).toUpperCase();
          if (makeStr.includes('NIKON')) info.makeKind = 'nef';
          else if (makeStr.includes('SONY')) info.makeKind = 'arw';
          else if (makeStr.includes('OLYMPUS') || makeStr.includes('OM DIGITAL')) info.makeKind = 'orf';
          else if (makeStr.includes('PANASONIC') || makeStr.includes('LUMIX')) info.makeKind = 'rw2';
          else if (makeStr.includes('CANON')) info.makeKind = 'cr2';
        }
      }
    }
    return info;
  }

  /**
   * Detects the image format strictly from binary file magic bytes first,
   * using MIME type and filename extension only when container headers overlap
   * (e.g. TIFF-EP vs DNG/NEF/ARW).
   *
   * @param {Uint8Array} bytes
   * @param {string} [mimeType]
   * @param {string} [fileName]
   * @returns {string}
   */
  function detectFormatFromBytes(bytes, mimeType, fileName) {
    const extFmt =
      typeof fileName === 'string' && fileName.includes('.')
        ? normalizeFormatName(fileName.slice(fileName.lastIndexOf('.') + 1))
        : '';

    if (bytes && bytes.length >= 4) {
      // JPEG: FF D8 FF
      if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return 'jpeg';
      }

      // PNG: 89 50 4E 47 0D 0A 1A 0A
      if (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
      ) {
        return 'png';
      }

      // WebP: "RIFF" .... "WEBP"
      if (
        bytes.length >= 12 &&
        readAscii(bytes, 0, 4) === 'RIFF' &&
        readAscii(bytes, 8, 4) === 'WEBP'
      ) {
        return 'webp';
      }

      // GIF: "GIF8"
      if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
        return 'gif';
      }

      // BMP: "BM"
      if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
        return 'bmp';
      }

      // Fujifilm RAF: "FUJIFILMCCD-RAW"
      if (bytes.length >= 15 && readAscii(bytes, 0, 15) === 'FUJIFILMCCD-RAW') {
        return 'raf';
      }

      // Olympus ORF: "IIRO" (49 49 52 4F), "IIRS" (49 49 52 53), or "MMOR" (4D 4D 4F 52)
      const sig4 = readAscii(bytes, 0, 4);
      if (sig4 === 'IIRO' || sig4 === 'IIRS' || sig4 === 'MMOR') {
        return 'orf';
      }

      // Panasonic RW2: "IIU\0" (49 49 55 00)
      if (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x55 && bytes[3] === 0x00) {
        return 'rw2';
      }

      // TIFF-based formats (TIFF, DNG, CR2, NEF, ARW)
      if (
        (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
        (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
      ) {
        // Canon CR2 carries "CR\x02" at offset 8
        if (bytes.length >= 11 && bytes[8] === 0x43 && bytes[9] === 0x52 && bytes[10] === 0x02) {
          return 'cr2';
        }
        const tiffInfo = scanTiffHeaderInfo(bytes);
        if (tiffInfo.isDng) {
          return 'dng';
        }
        if (TIFF_BASED_RAW_FORMATS.has(extFmt)) {
          return extFmt;
        }
        if (tiffInfo.hasCfa && tiffInfo.makeKind) {
          return tiffInfo.makeKind;
        }
        return 'tiff';
      }

      // PSD: "8BPS" (38 42 50 53)
      if (
        bytes[0] === 0x38 &&
        bytes[1] === 0x42 &&
        bytes[2] === 0x50 &&
        bytes[3] === 0x53
      ) {
        return 'psd';
      }

      // ISO Base Media File Format ("ftyp" box at offset 4) -> CR3, AVIF, or HEIC/HEIF
      if (bytes.length >= 12 && readAscii(bytes, 4, 4) === 'ftyp') {
        const majorBrand = readAscii(bytes, 8, 4).toLowerCase();
        const brands = [majorBrand];
        const scanEnd = Math.min(bytes.length, 64);
        for (let offset = 16; offset + 4 <= scanEnd; offset += 4) {
          brands.push(readAscii(bytes, offset, 4).toLowerCase());
        }
        if (brands.some((b) => b === 'crx ' || b === 'cr3 ')) {
          return 'cr3';
        }
        // Check AVIF brands before generic mif1 because AVIF often includes mif1
        if (brands.some((b) => b === 'avif' || b === 'avis')) {
          return 'avif';
        }
        if (
          brands.some((b) =>
            ['heic', 'heix', 'hevc', 'hevx', 'heif', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'].includes(b)
          )
        ) {
          return 'heic';
        }
      }
    }

    // Fallback to MIME type or extension when header did not match
    const byMime = normalizeFormatName(mimeType);
    if (byMime) return byMime;

    if (extFmt) return extFmt;
    return '';
  }

  async function detectFormatFromBlob(blob, fileName) {
    if (!blob) return '';
    try {
      // Read up to 64 KB so TIFF IFD0 tags (DNGVersion / Make / CFA) can be inspected
      const headerSlice = blob.slice(0, Math.min(blob.size || 65536, 65536));
      const buf = await headerSlice.arrayBuffer();
      return detectFormatFromBytes(new Uint8Array(buf), blob.type, fileName);
    } catch (_) {
      return normalizeFormatName(blob.type) ||
        (fileName && fileName.includes('.')
          ? normalizeFormatName(fileName.slice(fileName.lastIndexOf('.') + 1))
          : '');
    }
  }

  // --------------------------------------------------------------------------
  // 2. Lazy Script Loaders for Optional Heavy Codecs (UTIF & libheif-wasm)
  // --------------------------------------------------------------------------

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-vse-lazy="${src}"]`);
      if (existing && existing.dataset.loaded === '1') {
        resolve();
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.dataset.vseLazy = src;
      script.onload = () => {
        script.dataset.loaded = '1';
        resolve();
      };
      script.onerror = () => {
        script.remove();
        reject(new Error(`Could not load required codec (${src}). Connect once online if offline.`));
      };
      document.head.appendChild(script);
    });
  }

  async function loadUtif() {
    if (global.UTIF && typeof global.UTIF.decode === 'function') {
      return global.UTIF;
    }
    if (!utifLoadPromise) {
      utifLoadPromise = loadScriptOnce('./vendor/utif.js')
        .then(() => {
          if (!global.UTIF || typeof global.UTIF.decode !== 'function') {
            throw new Error('TIFF codec failed to initialize.');
          }
          return global.UTIF;
        })
        .catch((err) => {
          utifLoadPromise = null;
          throw err;
        });
    }
    return utifLoadPromise;
  }

  async function loadLibheif() {
    if (!libheifLoadPromise) {
      libheifLoadPromise = (async () => {
        if (typeof global.libheif !== 'function' && !(global.libheif && global.libheif.HeifDecoder)) {
          await loadScriptOnce('./vendor/libheif-bundle.js');
        }
        if (global.libheif && typeof global.libheif.HeifDecoder === 'function') {
          return global.libheif;
        }
        if (typeof global.libheif === 'function') {
          const mod = await global.libheif();
          if (mod && typeof mod.HeifDecoder === 'function') {
            return mod;
          }
        }
        throw new Error('HEIC WebAssembly decoder failed to initialize.');
      })().catch((err) => {
        libheifLoadPromise = null;
        throw err;
      });
    }
    return libheifLoadPromise;
  }

  /**
   * Lazy-loads `vendor/ag-psd.js` strictly on demand when importing or exporting a PSD.
   */
  async function loadAgPsd() {
    if (global.agPsd && typeof global.agPsd.readPsd === 'function') {
      return global.agPsd;
    }
    if (!agPsdLoadPromise) {
      agPsdLoadPromise = loadScriptOnce('./vendor/ag-psd.js')
        .then(() => {
          if (!global.agPsd || typeof global.agPsd.readPsd !== 'function') {
            throw new Error('PSD codec failed to initialize.');
          }
          return global.agPsd;
        })
        .catch((err) => {
          agPsdLoadPromise = null;
          throw err;
        });
    }
    return agPsdLoadPromise;
  }

  // --------------------------------------------------------------------------
  // 3. Native Decoding, EXIF Orientation, HEIC (libheif), and TIFF (UTIF)
  // --------------------------------------------------------------------------

  /**
   * Returns pixel dimensions for HTMLImageElement, ImageBitmap, or HTMLCanvasElement.
   */
  function getImageDimensions(src) {
    if (!src) return { width: 0, height: 0 };
    const w = src.naturalWidth || src.width || 0;
    const h = src.naturalHeight || src.height || 0;
    return { width: w, height: h };
  }

  /**
   * Normalizes any raw 8-bit, 16-bit, grayscale, RGB, RGBA, planar, or padded-stride
   * buffer into a tightly packed 8-bit RGBA Uint8ClampedArray (width * height * 4).
   * Delegates to AdjustmentEngine.normalizeToRgba8 when available.
   */
  function normalizeToRgba8Buffer(src, width, height, options) {
    if (
      global.VseAdjustmentEngine &&
      typeof global.VseAdjustmentEngine.normalizeToRgba8 === 'function'
    ) {
      return global.VseAdjustmentEngine.normalizeToRgba8(src, width, height, options);
    }
    const opts = options || {};
    const w = Math.max(1, Math.round(Number(width) || 0));
    const h = Math.max(1, Math.round(Number(height) || 0));
    const pixelCount = w * h;
    const out = new Uint8ClampedArray(pixelCount * 4);
    const channels = Math.max(1, Math.min(4, Number(opts.channels) || 4));
    const planar = Boolean(opts.planar);
    const invertGray = Boolean(opts.invertGray);
    const ctorName = src && src.constructor ? src.constructor.name : '';
    const is16Bit = src instanceof Uint16Array || ctorName === 'Uint16Array' || Boolean(opts.is16Bit);
    const isFloat = src instanceof Float32Array || src instanceof Float64Array || ctorName === 'Float32Array' || ctorName === 'Float64Array';
    const rowStride = Math.max(w * channels, Number(opts.rowStride) || 0);

    const toByte = (v) => {
      if (isFloat) return Math.max(0, Math.min(255, Math.round((v <= 1 ? v * 255 : v))));
      if (is16Bit) return Math.max(0, Math.min(255, Math.round(v / 257)));
      return v < 0 ? 0 : v > 255 ? 255 : v;
    };

    if (!src || typeof src.length !== 'number') {
      throw new Error('Invalid pixel buffer for image conversion.');
    }

    if (planar) {
      const planeStride = Math.max(w, Number(opts.rowStride) || w);
      const planeSize = planeStride * h;
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const pOff = y * planeStride + x;
          const di = (y * w + x) * 4;
          const r = toByte(src[pOff] || 0);
          const g = channels >= 3 ? toByte(src[planeSize + pOff] || 0) : r;
          const b = channels >= 3 ? toByte(src[planeSize * 2 + pOff] || 0) : r;
          const a = channels === 4 ? toByte(src[planeSize * 3 + pOff] || 255) : (channels === 2 ? toByte(src[planeSize + pOff] || 255) : 255);
          out[di] = invertGray && channels < 3 ? 255 - r : r;
          out[di + 1] = invertGray && channels < 3 ? 255 - g : g;
          out[di + 2] = invertGray && channels < 3 ? 255 - b : b;
          out[di + 3] = a;
        }
      }
      return out;
    }

    for (let y = 0; y < h; y += 1) {
      const rowBase = y * rowStride;
      for (let x = 0; x < w; x += 1) {
        const si = rowBase + x * channels;
        const di = (y * w + x) * 4;
        if (si >= src.length) continue;
        if (channels === 1) {
          const g = toByte(src[si] || 0);
          const val = invertGray ? 255 - g : g;
          out[di] = val;
          out[di + 1] = val;
          out[di + 2] = val;
          out[di + 3] = 255;
        } else if (channels === 2) {
          const g = toByte(src[si] || 0);
          const val = invertGray ? 255 - g : g;
          out[di] = val;
          out[di + 1] = val;
          out[di + 2] = val;
          out[di + 3] = si + 1 < src.length ? toByte(src[si + 1]) : 255;
        } else if (channels === 3) {
          out[di] = toByte(src[si] || 0);
          out[di + 1] = si + 1 < src.length ? toByte(src[si + 1]) : 0;
          out[di + 2] = si + 2 < src.length ? toByte(src[si + 2]) : 0;
          out[di + 3] = 255;
        } else {
          out[di] = toByte(src[si] || 0);
          out[di + 1] = si + 1 < src.length ? toByte(src[si + 1]) : 0;
          out[di + 2] = si + 2 < src.length ? toByte(src[si + 2]) : 0;
          out[di + 3] = si + 3 < src.length ? toByte(src[si + 3]) : 255;
        }
      }
    }
    return out;
  }

  /**
   * Exposes naturalWidth/naturalHeight getters on ImageBitmap instances so existing
   * dimension readers work identically for HTMLImageElement and ImageBitmap.
   */
  function ensureBitmapDimensionsApi(bitmap) {
    if (!bitmap) return bitmap;
    if (typeof bitmap.naturalWidth !== 'number') {
      try {
        Object.defineProperties(bitmap, {
          naturalWidth: { configurable: true, get: () => bitmap.width },
          naturalHeight: { configurable: true, get: () => bitmap.height }
        });
      } catch (_) {
        // Fallback: callers also use getImageDimensions / getSourceWidth helpers
      }
    }
    return bitmap;
  }

  /**
   * Decodes standard browser-supported image files (JPEG, PNG, WebP, AVIF, GIF) directly
   * with `createImageBitmap(blob, { imageOrientation: 'from-image' })`, falling back
   * cleanly to HTMLImageElement if createImageBitmap options are unsupported.
   */
  async function decodeNativeBlobToImage(blob) {
    const objectUrl = URL.createObjectURL(blob);

    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
        if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
          ensureBitmapDimensionsApi(bitmap);
          return { img: bitmap, bitmap, objectUrl, isImageBitmap: true };
        }
        if (bitmap && typeof bitmap.close === 'function') {
          bitmap.close();
        }
      } catch (_) {
        // Fall back to HTMLImageElement below
      }
    }

    const img = new Image();
    img.style.imageOrientation = 'from-image';
    try {
      await new Promise((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Native image decoder could not read this file.'));
        img.src = objectUrl;
      });
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch (_) {
          // onload already succeeded with decoded bitmap
        }
      }
      if (!img.naturalWidth || !img.naturalHeight) {
        throw new Error('Loaded image has invalid dimensions.');
      }
      return { img, objectUrl, isImageBitmap: false };
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      throw err;
    }
  }

  /**
   * Draws an RGBA ImageData buffer onto a Canvas applying EXIF orientation (1..8)
   * so TIFF images with an Orientation tag (274) always open upright.
   * Ensures tight 8-bit RGBA layout and high-quality 2D canvas smoothing.
   */
  function drawRgbaWithOrientationToCanvas(rgbaBytes, width, height, orientation, normOptions) {
    const w = Math.max(1, Math.round(Number(width) || 0));
    const h = Math.max(1, Math.round(Number(height) || 0));
    const expectedLen = w * h * 4;
    const normalizedRgba =
      rgbaBytes instanceof Uint8ClampedArray &&
      rgbaBytes.length === expectedLen &&
      !normOptions
        ? rgbaBytes
        : normalizeToRgba8Buffer(rgbaBytes, w, h, normOptions || { channels: 4 });

    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = w;
    srcCanvas.height = h;
    const srcCtx = srcCanvas.getContext('2d');
    if (!srcCtx) {
      throw new Error('2D canvas unavailable for image decoding.');
    }
    srcCtx.imageSmoothingEnabled = true;
    srcCtx.imageSmoothingQuality = 'high';
    const imgData = new ImageData(normalizedRgba, w, h);
    srcCtx.putImageData(imgData, 0, 0);

    const ori = Number(orientation) || 1;
    if (ori === 1 || ori < 1 || ori > 8) {
      return srcCanvas;
    }

    const swapDims = ori >= 5 && ori <= 8;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = swapDims ? h : w;
    outCanvas.height = swapDims ? w : h;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      srcCanvas.width = 0;
      srcCanvas.height = 0;
      return srcCanvas;
    }
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';

    switch (ori) {
      case 2: // Flip horizontal
        outCtx.translate(w, 0);
        outCtx.scale(-1, 1);
        break;
      case 3: // Rotate 180
        outCtx.translate(w, h);
        outCtx.rotate(Math.PI);
        break;
      case 4: // Flip vertical
        outCtx.translate(0, h);
        outCtx.scale(1, -1);
        break;
      case 5: // Transpose (rotate 90 CW + flip X)
        outCtx.rotate(0.5 * Math.PI);
        outCtx.scale(1, -1);
        break;
      case 6: // Rotate 90 CW
        outCtx.rotate(0.5 * Math.PI);
        outCtx.translate(0, -h);
        break;
      case 7: // Transverse (rotate 270 CW + flip X)
        outCtx.rotate(-0.5 * Math.PI);
        outCtx.translate(-w, h);
        outCtx.scale(1, -1);
        break;
      case 8: // Rotate 270 CW (90 CCW)
        outCtx.rotate(-0.5 * Math.PI);
        outCtx.translate(-w, 0);
        break;
      default:
        break;
    }

    outCtx.drawImage(srcCanvas, 0, 0);
    srcCanvas.width = 0;
    srcCanvas.height = 0;
    return outCanvas;
  }

  async function canvasToRuntimeImage(canvas) {
    const pngBlob = await new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/png');
    });
    canvas.width = 0;
    canvas.height = 0;
    if (!pngBlob) {
      throw new Error('Could not convert decoded image into editor bitmap.');
    }
    return decodeNativeBlobToImage(pngBlob);
  }

  /**
   * Converts a UTIF decoded IFD to tight 8-bit RGBA, with accurate 16-bit -> 8-bit scaling,
   * planar-to-interleaved conversion, grayscale polarity, and strict stride/bounds validation.
   */
  function tiffIfdToRgba8(UTIF, page, isBigEndian) {
    const w = page.width;
    const h = page.height;
    const area = w * h;
    const intp = page.t262 ? page.t262[0] : 2;
    const bpsArr = page.t258 || [8];
    const bps = bpsArr[0] || 8;
    const samples = bpsArr.length;
    const planarConfig = page.t284 ? page.t284[0] : 1; // 1 = chunky, 2 = planar
    const data = page.data;

    if (bps === 16 && data && (intp === 0 || intp === 1 || intp === 2)) {
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
      const count16 = Math.floor(data.byteLength / 2);
      const u16 = new Uint16Array(count16);
      const le = !isBigEndian;
      for (let i = 0; i < count16; i += 1) {
        u16[i] = view.getUint16(i * 2, le);
      }
      return normalizeToRgba8Buffer(u16, w, h, {
        channels: intp === 0 || intp === 1 ? (samples >= 2 ? 2 : 1) : Math.max(3, Math.min(4, samples)),
        planar: planarConfig === 2,
        invertGray: intp === 0
      });
    }

    if (bps === 8 && data && (intp === 0 || intp === 1 || intp === 2) && (planarConfig === 2 || samples < 4)) {
      const ch = intp === 0 || intp === 1 ? (samples >= 2 ? 2 : 1) : Math.max(3, Math.min(4, samples));
      if (data.length >= area * ch) {
        return normalizeToRgba8Buffer(data, w, h, {
          channels: ch,
          planar: planarConfig === 2,
          invertGray: intp === 0
        });
      }
    }

    const utifRgba = UTIF.toRGBA8(page);
    return normalizeToRgba8Buffer(utifRgba, w, h, { channels: 4 });
  }

  async function decodeTiffBlobToImage(blob) {
    const UTIF = await loadUtif();
    const buffer = await blob.arrayBuffer();
    const headerBytes = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
    const isBigEndian = headerBytes[0] === 0x4d && headerBytes[1] === 0x4d;

    const ifds = UTIF.decode(buffer);
    if (!ifds || ifds.length === 0) {
      throw new Error('No readable image directory found in TIFF file.');
    }

    let candidates = ifds.slice();
    if (ifds[0] && Array.isArray(ifds[0].subIFD)) {
      candidates = candidates.concat(ifds[0].subIFD);
    }

    let page = candidates[0];
    let maxArea = 0;
    for (let i = 0; i < candidates.length; i += 1) {
      const candidate = candidates[i];
      if (!candidate || !candidate.t256 || !candidate.t257) continue;
      const w = candidate.t256[0] || 0;
      const h = candidate.t257[0] || 0;
      const area = w * h;
      if (area > maxArea) {
        maxArea = area;
        page = candidate;
      }
    }

    UTIF.decodeImage(buffer, page, ifds);
    if (!page.width || !page.height || !page.data) {
      throw new Error('Could not decompress TIFF pixel data.');
    }

    const rgba = tiffIfdToRgba8(UTIF, page, isBigEndian);
    const orientation = page.t274 && page.t274.length > 0 ? page.t274[0] : 1;
    const uprightCanvas = drawRgbaWithOrientationToCanvas(rgba, page.width, page.height, orientation);
    return canvasToRuntimeImage(uprightCanvas);
  }

  async function decodeHeicBlobToImage(blob) {
    // Try browser-native HEIC decoding first (fast path where supported)
    try {
      return await decodeNativeBlobToImage(blob);
    } catch (_) {
      // Fall back to lazy-loaded libheif WebAssembly decoder
    }

    const heifMod = await loadLibheif();
    const buffer = await blob.arrayBuffer();
    const decoder = new heifMod.HeifDecoder();
    const images = decoder.decode(new Uint8Array(buffer));
    if (!images || images.length === 0) {
      throw new Error('No image frames found inside HEIC/HEIF file.');
    }

    const primaryImage = images[0];
    const width = primaryImage.get_width();
    const height = primaryImage.get_height();
    if (!width || !height) {
      throw new Error('HEIC/HEIF image has invalid dimensions.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas unavailable for HEIC decoding.');
    }

    try {
      const imageData = ctx.createImageData(width, height);
      await new Promise((resolve, reject) => {
        primaryImage.display(imageData, (displayData) => {
          if (!displayData) {
            reject(new Error('HEIC WebAssembly decoding failed.'));
            return;
          }
          resolve(displayData);
        });
      });
      ctx.putImageData(imageData, 0, 0);
      return await canvasToRuntimeImage(canvas);
    } finally {
      for (let i = 0; i < images.length; i += 1) {
        try {
          if (images[i] && typeof images[i].free === 'function') {
            images[i].free();
          }
        } catch (_) {
          // ignore cleanup failure
        }
      }
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  // --------------------------------------------------------------------------
  // 3B. Adobe Photoshop (.psd) Import via Lazy-Loaded ag-psd
  // --------------------------------------------------------------------------

  const PSD_COLOR_MODE_NAMES = {
    0: 'Bitmap',
    1: 'Grayscale',
    2: 'Indexed',
    3: 'RGB',
    4: 'CMYK',
    7: 'Multichannel',
    8: 'Duotone',
    9: 'Lab'
  };

  const PSD_BLEND_MODE_MAP = {
    normal: 'source-over',
    multiply: 'multiply',
    screen: 'screen',
    overlay: 'overlay',
    darken: 'darken',
    lighten: 'lighten',
    'color dodge': 'color-dodge',
    'color burn': 'color-burn',
    'hard light': 'hard-light',
    'soft light': 'soft-light',
    difference: 'difference',
    exclusion: 'exclusion',
    hue: 'hue',
    saturation: 'saturation',
    color: 'color',
    luminosity: 'luminosity'
  };

  /**
   * Parses the 26-byte PSD header before pixel allocation so unsupported
   * 16-bit/32-bit or CMYK/Lab/Grayscale files fail fast with a clear message.
   */
  function parsePsdHeader(buffer) {
    if (!buffer || buffer.byteLength < 26) {
      throw new Error('PSD file is incomplete or corrupted.');
    }
    const view = new DataView(buffer);
    const magic =
      view.getUint8(0) === 0x38 &&
      view.getUint8(1) === 0x42 &&
      view.getUint8(2) === 0x50 &&
      view.getUint8(3) === 0x53;
    if (!magic) {
      throw new Error('File does not have a valid PSD header.');
    }
    const version = view.getUint16(4, false);
    if (version !== 1) {
      throw new Error('PSB large document format is not supported yet. Please save as a standard 8-bit RGB PSD.');
    }
    const channels = view.getUint16(12, false);
    const height = view.getUint32(14, false);
    const width = view.getUint32(18, false);
    const bitsPerChannel = view.getUint16(22, false);
    const colorMode = view.getUint16(24, false);
    return { version, channels, width, height, bitsPerChannel, colorMode };
  }

  function validatePsdColorAndDepth(bitsPerChannel, colorMode) {
    if (colorMode !== 3) {
      const modeName = PSD_COLOR_MODE_NAMES[colorMode] || `Color mode ${colorMode}`;
      throw new Error(`${modeName} PSD color mode is not supported yet. Please convert to 8-bit RGB PSD.`);
    }
    if (bitsPerChannel !== 8) {
      throw new Error(`${bitsPerChannel}-bit PSD files are not supported yet. Please convert to 8-bit RGB PSD.`);
    }
  }

  /**
   * Releases every temporary HTMLCanvasElement attached by `ag-psd` across the
   * root composite and recursive layer tree so phone memory is freed promptly.
   */
  function releasePsdCanvases(psd) {
    if (!psd) return;
    if (psd.canvas) {
      try {
        psd.canvas.width = 0;
        psd.canvas.height = 0;
      } catch (_) {
        // ignore
      }
      psd.canvas = null;
    }
    psd.imageData = null;

    const stack = Array.isArray(psd.children) ? psd.children.slice() : [];
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node) continue;
      if (node.canvas) {
        try {
          node.canvas.width = 0;
          node.canvas.height = 0;
        } catch (_) {
          // ignore
        }
        node.canvas = null;
      }
      if (node.mask && node.mask.canvas) {
        try {
          node.mask.canvas.width = 0;
          node.mask.canvas.height = 0;
        } catch (_) {
          // ignore
        }
        node.mask.canvas = null;
      }
      node.imageData = null;
      if (Array.isArray(node.children)) {
        for (let i = 0; i < node.children.length; i += 1) {
          stack.push(node.children[i]);
        }
      }
    }
  }

  /**
   * Renders visible PSD layers bottom-to-top onto a target canvas when a PSD
   * file was saved without a flattened composite image.
   */
  function renderPsdVisibleLayersToCanvas(psd) {
    const w = psd && psd.width;
    const h = psd && psd.height;
    if (!w || !h) {
      throw new Error('PSD document has invalid dimensions.');
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = h;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      throw new Error('2D canvas unavailable for PSD layer compositing.');
    }

    let drewVisibleLayer = false;

    function drawLayerList(layers, targetCtx) {
      if (!Array.isArray(layers)) return;
      for (let i = 0; i < layers.length; i += 1) {
        const layer = layers[i];
        if (!layer || layer.hidden) continue;

        const opacity = typeof layer.opacity === 'number'
          ? Math.max(0, Math.min(1, layer.opacity))
          : 1;
        if (opacity <= 0) continue;

        const compositeOp = PSD_BLEND_MODE_MAP[String(layer.blendMode || 'normal').toLowerCase()] || 'source-over';

        if (Array.isArray(layer.children) && layer.children.length > 0) {
          // Render nested group layers offscreen if group opacity/blend differs from pass-through
          if (opacity < 1 || compositeOp !== 'source-over') {
            const grpCanvas = document.createElement('canvas');
            grpCanvas.width = w;
            grpCanvas.height = h;
            const grpCtx = grpCanvas.getContext('2d');
            if (grpCtx) {
              drawLayerList(layer.children, grpCtx);
              targetCtx.save();
              targetCtx.globalAlpha = opacity;
              targetCtx.globalCompositeOperation = compositeOp;
              targetCtx.drawImage(grpCanvas, 0, 0);
              targetCtx.restore();
            }
            grpCanvas.width = 0;
            grpCanvas.height = 0;
          } else {
            drawLayerList(layer.children, targetCtx);
          }
          continue;
        }

        if (layer.canvas && layer.canvas.width > 0 && layer.canvas.height > 0) {
          targetCtx.save();
          targetCtx.globalAlpha = opacity;
          targetCtx.globalCompositeOperation = compositeOp;
          targetCtx.drawImage(layer.canvas, layer.left || 0, layer.top || 0);
          targetCtx.restore();
          drewVisibleLayer = true;

          // Release each layer canvas right after compositing to minimize peak memory
          layer.canvas.width = 0;
          layer.canvas.height = 0;
          layer.canvas = null;
        }
      }
    }

    drawLayerList(psd.children, outCtx);

    if (!drewVisibleLayer) {
      outCanvas.width = 0;
      outCanvas.height = 0;
      throw new Error('PSD file contains no flattened composite or visible image layers.');
    }
    return outCanvas;
  }

  /**
   * Decodes an 8-bit RGB PSD Blob into an HTMLImageElement + ObjectURL using
   * the flattened composite first, or visible layers if no composite exists.
   */
  async function decodePsdBlobToImage(blob) {
    const agPsd = await loadAgPsd();
    const buffer = await blob.arrayBuffer();
    const header = parsePsdHeader(buffer);
    validatePsdColorAndDepth(header.bitsPerChannel, header.colorMode);

    let psdCompositeAttempt = null;
    let psdLayersAttempt = null;
    let outputCanvas = null;

    try {
      // Fast path: read only composite image first to skip allocating individual layer canvases
      let hasUsableComposite = false;
      try {
        psdCompositeAttempt = agPsd.readPsd(buffer, {
          skipLayerImageData: true,
          skipThumbnail: true
        });
        validatePsdColorAndDepth(psdCompositeAttempt.bitsPerChannel, psdCompositeAttempt.colorMode);

        const versionInfo = psdCompositeAttempt.imageResources && psdCompositeAttempt.imageResources.versionInfo;
        const hasRealMerged = !versionInfo || versionInfo.hasRealMergedData !== false;
        const hasLayers = Array.isArray(psdCompositeAttempt.children) && psdCompositeAttempt.children.length > 0;

        if (
          psdCompositeAttempt.canvas &&
          psdCompositeAttempt.canvas.width > 0 &&
          psdCompositeAttempt.canvas.height > 0 &&
          (hasRealMerged || !hasLayers)
        ) {
          outputCanvas = psdCompositeAttempt.canvas;
          psdCompositeAttempt.canvas = null;
          hasUsableComposite = true;
        }
      } catch (compositeErr) {
        // Re-throw unsupported color mode / bit depth errors immediately; otherwise fall back to layers
        if (compositeErr && /not supported yet/i.test(compositeErr.message || '')) {
          throw compositeErr;
        }
      }

      if (!hasUsableComposite) {
        releasePsdCanvases(psdCompositeAttempt);
        psdCompositeAttempt = null;

        // No flattened composite (or Maximize Compatibility disabled): composite visible layers bottom-to-top
        psdLayersAttempt = agPsd.readPsd(buffer, {
          skipCompositeImageData: true,
          skipThumbnail: true
        });
        validatePsdColorAndDepth(psdLayersAttempt.bitsPerChannel, psdLayersAttempt.colorMode);
        outputCanvas = renderPsdVisibleLayersToCanvas(psdLayersAttempt);
      }

      return await canvasToRuntimeImage(outputCanvas);
    } finally {
      if (outputCanvas) {
        outputCanvas.width = 0;
        outputCanvas.height = 0;
      }
      releasePsdCanvases(psdCompositeAttempt);
      releasePsdCanvases(psdLayersAttempt);
    }
  }

  // --------------------------------------------------------------------------
  // 3C. Camera RAW & DNG: Fast Embedded Preview + Lazy LibRaw WASM Worker
  // --------------------------------------------------------------------------

  /**
   * Notifies the Service Worker to cache LibRaw's Worker & WASM files right after
   * the first RAW file is opened so future RAW imports also work completely offline.
   */
  function cacheRawCodecAssetsInSw() {
    if (librawAssetsCached) return;
    librawAssetsCached = true;
    const urls = ['./vendor/libraw/worker.js', './vendor/libraw/libraw.wasm'];

    try {
      if (navigator.serviceWorker) {
        if (navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({
            type: 'CACHE_RAW_CODEC_ASSETS',
            urls
          });
        } else if (navigator.serviceWorker.ready) {
          navigator.serviceWorker.ready
            .then((reg) => {
              if (reg && reg.active) {
                reg.active.postMessage({ type: 'CACHE_RAW_CODEC_ASSETS', urls });
              }
            })
            .catch(() => {});
        }
      }
    } catch (_) {
      // Ignore if Service Worker messaging is unavailable
    }
  }

  /**
   * Estimates whether decoding the raw sensor data via WASM may exceed mobile memory
   * based on `navigator.deviceMemory` and the RAW file size in bytes.
   */
  function shouldWarnBeforeRawDecode(blob) {
    const byteLength = (blob && blob.size) || 0;
    const fileSizeMb = byteLength / (1024 * 1024);
    const deviceMemGb =
      typeof navigator !== 'undefined' && typeof navigator.deviceMemory === 'number'
        ? navigator.deviceMemory
        : 4;
    const limitMb = deviceMemGb <= 2 ? 45 : deviceMemGb <= 4 ? 75 : 110;
    return {
      shouldWarn: fileSizeMb > limitMb,
      fileSizeMb,
      limitMb
    };
  }

  function applyExifOrientationToImageElement(img, objectUrl, orientation) {
    const ori = Number(orientation) || 1;
    if (ori <= 1 || ori > 8) {
      return Promise.resolve({ img, objectUrl });
    }
    const dims = getImageDimensions(img);
    const w = dims.width;
    const h = dims.height;
    const swapDims = ori >= 5 && ori <= 8;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = swapDims ? h : w;
    outCanvas.height = swapDims ? w : h;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) {
      outCanvas.width = 0;
      outCanvas.height = 0;
      return Promise.resolve({ img, objectUrl });
    }
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';

    switch (ori) {
      case 2:
        outCtx.translate(w, 0);
        outCtx.scale(-1, 1);
        break;
      case 3:
        outCtx.translate(w, h);
        outCtx.rotate(Math.PI);
        break;
      case 4:
        outCtx.translate(0, h);
        outCtx.scale(1, -1);
        break;
      case 5:
        outCtx.rotate(0.5 * Math.PI);
        outCtx.scale(1, -1);
        break;
      case 6:
        outCtx.rotate(0.5 * Math.PI);
        outCtx.translate(0, -h);
        break;
      case 7:
        outCtx.rotate(-0.5 * Math.PI);
        outCtx.translate(-w, h);
        outCtx.scale(1, -1);
        break;
      case 8:
        outCtx.rotate(-0.5 * Math.PI);
        outCtx.translate(-w, 0);
        break;
      default:
        break;
    }

    outCtx.drawImage(img, 0, 0);
    URL.revokeObjectURL(objectUrl);
    try {
      img.src = '';
    } catch (_) {
      // ignore
    }
    return canvasToRuntimeImage(outCanvas);
  }

  /**
   * Reads the EXIF Orientation tag (0x0112) from a raw JPEG byte buffer if present.
   */
  function readJpegOwnOrientation(bytes) {
    if (!bytes || bytes.length < 18 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      return 0;
    }
    let pos = 2;
    while (pos + 4 <= bytes.length) {
      if (bytes[pos] !== 0xff) break;
      const marker = bytes[pos + 1];
      if (marker === 0xff) {
        pos += 1;
        continue;
      }
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        pos += 2;
        continue;
      }
      const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
      if (segLen < 2 || pos + 2 + segLen > bytes.length) break;
      if (
        marker === 0xe1 &&
        segLen >= 18 &&
        bytes[pos + 4] === 0x45 &&
        bytes[pos + 5] === 0x78 &&
        bytes[pos + 6] === 0x69 &&
        bytes[pos + 7] === 0x66
      ) {
        const tiffSlice = bytes.subarray(pos + 10, pos + 2 + segLen);
        return scanTiffHeaderInfo(tiffSlice).orientation;
      }
      pos += 2 + segLen;
    }
    return 0;
  }

  /**
   * Quickly scans a RAW file buffer for the largest embedded JPEG preview (`FF D8 FF ... FF D9`)
   * without waiting for WebAssembly initialization so users see the photo within a second.
   */
  function findEmbeddedJpegRanges(bytes, format) {
    const candidates = [];
    if (!bytes || bytes.length < 256) return candidates;

    // 1. Fujifilm RAF stores the embedded JPEG offset + length directly at bytes 84..91
    if (format === 'raf' && readAscii(bytes, 0, 15) === 'FUJIFILMCCD-RAW' && bytes.length >= 96) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const offset = view.getUint32(84, false);
      const length = view.getUint32(88, false);
      if (
        offset > 0 &&
        length >= 4096 &&
        offset + length <= bytes.length &&
        bytes[offset] === 0xff &&
        bytes[offset + 1] === 0xd8
      ) {
        candidates.push({ start: offset, end: offset + length });
        return candidates;
      }
    }

    // 2. General embedded JPEG SOI/EOI scanner (handles CR2, CR3, NEF, ARW, DNG, ORF, RW2)
    let i = 0;
    const len = bytes.length;
    while (i < len - 12) {
      if (
        bytes[i] === 0xff &&
        bytes[i + 1] === 0xd8 &&
        bytes[i + 2] === 0xff &&
        (bytes[i + 3] === 0xe0 ||
          bytes[i + 3] === 0xe1 ||
          bytes[i + 3] === 0xdb ||
          bytes[i + 3] === 0xc0 ||
          bytes[i + 3] === 0xc4)
      ) {
        const start = i;
        // Walk JPEG segment headers up to SOS (FF DA), then locate matching EOI (FF D9)
        let pos = start + 2;
        let sawSos = false;
        let validHeader = true;
        let stepLimit = 0;

        while (pos + 4 <= len && stepLimit < 256) {
          stepLimit += 1;
          if (bytes[pos] !== 0xff) {
            validHeader = false;
            break;
          }
          const marker = bytes[pos + 1];
          if (marker === 0xff) {
            pos += 1;
            continue;
          }
          if (marker === 0xda) {
            sawSos = true;
            const sosLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
            pos += 2 + sosLen;
            break;
          }
          if (marker === 0xd9) {
            validHeader = false;
            break;
          }
          if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
            pos += 2;
            continue;
          }
          const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
          if (segLen < 2 || pos + 2 + segLen > len) {
            validHeader = false;
            break;
          }
          pos += 2 + segLen;
        }

        if (validHeader && sawSos && pos < len) {
          // Scan entropy-coded stream for EOI (FF D9), skipping stuffed FF 00 and RSTn
          let end = -1;
          for (let j = pos; j < len - 1; j += 1) {
            if (bytes[j] === 0xff) {
              const next = bytes[j + 1];
              if (next === 0xd9) {
                end = j + 2;
                break;
              }
              if (next === 0x00 || (next >= 0xd0 && next <= 0xd7) || next === 0xff) {
                j += 1;
              }
            }
          }
          if (end > start + 4096) {
            candidates.push({ start, end });
            i = end;
            continue;
          }
        }
      }
      i += 1;
    }

    candidates.sort((a, b) => (b.end - b.start) - (a.end - a.start));
    return candidates;
  }

  /**
   * Step 1 of RAW import: extracts the largest embedded JPEG preview from a RAW/DNG
   * file so the photo appears in the editor within ~1 second.
   */
  async function extractEmbeddedRawPreview(blob, hint) {
    if (!blob || !blob.size) return null;
    const format = normalizeFormatName(hint && hint.format);
    const maxScanBytes = Math.min(blob.size, 24 * 1024 * 1024);
    let scanBytes = new Uint8Array(await blob.slice(0, maxScanBytes).arrayBuffer());
    const tiffInfo = scanTiffHeaderInfo(scanBytes);
    const rawOrientation = tiffInfo.orientation || 1;
    const candidates = findEmbeddedJpegRanges(scanBytes, format);

    try {
      for (let i = 0; i < Math.min(candidates.length, 4); i += 1) {
        const range = candidates[i];
        const jpegSlice = scanBytes.subarray(range.start, range.end);
        const ownOri = readJpegOwnOrientation(jpegSlice);
        const jpegBlob = new Blob([jpegSlice], { type: 'image/jpeg' });
        try {
          const decoded = await decodeNativeBlobToImage(jpegBlob);
          const decDims = getImageDimensions(decoded.img);
          if (decDims.width < 120 || decDims.height < 120) {
            URL.revokeObjectURL(decoded.objectUrl);
            try {
              if (typeof decoded.img.close === 'function') decoded.img.close();
              else decoded.img.src = '';
            } catch (_) {}
            continue;
          }
          // Apply RAW container orientation when the embedded JPEG omitted EXIF Orientation
          if (!ownOri && rawOrientation > 1) {
            const oriented = await applyExifOrientationToImageElement(
              decoded.img,
              decoded.objectUrl,
              rawOrientation
            );
            return { ...oriented, orientation: rawOrientation };
          }
          return { ...decoded, orientation: ownOri || rawOrientation };
        } catch (_) {
          // Try next embedded JPEG candidate
        }
      }
    } finally {
      scanBytes = null;
    }
    return null;
  }

  /**
   * Runs one LibRaw WASM decode inside a dedicated Web Worker (`vendor/libraw/worker.js`)
   * using as-shot camera white balance, camera matrix color profile, sRGB output, and
   * standard BT.709 gamma, then terminates the Worker immediately to free all WASM memory.
   */
  async function runLibRawWorkerDecode(blob, options) {
    const opts = options || {};
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
    const signal = opts.signal || null;

    if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') {
      throw new Error('RAW decoding requires WebAssembly and Web Workers.');
    }
    if (signal && signal.aborted) {
      throw new Error('RAW decode cancelled.');
    }

    cacheRawCodecAssetsInSw();
    onProgress(10, 'Loading RAW engine…');

    const worker = new Worker('./vendor/libraw/worker.js', { type: 'module' });
    let nextMsgId = 1;
    const pending = new Map();
    let progressTimer = null;
    let settledAbort = false;

    const cleanupWorker = () => {
      if (progressTimer) {
        clearInterval(progressTimer);
        progressTimer = null;
      }
      pending.forEach((entry) => entry.reject(new Error('RAW decoder stopped.')));
      pending.clear();
      try {
        worker.terminate();
      } catch (_) {
        // ignore
      }
    };

    const onAbort = () => {
      settledAbort = true;
      cleanupWorker();
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    worker.onmessage = (event) => {
      const data = event.data;
      if (!data || typeof data.id === 'undefined') return;
      const entry = pending.get(data.id);
      if (!entry) return;
      pending.delete(data.id);
      if (data.error) {
        entry.reject(new Error(data.error));
      } else {
        entry.resolve(data.out);
      }
    };

    worker.onerror = (err) => {
      const msg = (err && err.message) || 'RAW decoder worker failed to start.';
      pending.forEach((entry) => entry.reject(new Error(msg)));
      pending.clear();
    };

    function callWorker(fn, ...args) {
      return new Promise((resolve, reject) => {
        if (settledAbort || (signal && signal.aborted)) {
          reject(new Error('RAW decode cancelled.'));
          return;
        }
        const id = nextMsgId++;
        pending.set(id, { resolve, reject });
        const transferables = args
          .map((arg) => (ArrayBuffer.isView(arg) ? arg.buffer : null))
          .filter(Boolean);
        worker.postMessage({ id, fn, args }, transferables);
      });
    }

    try {
      onProgress(22, 'Reading RAW data…');
      let bytes = new Uint8Array(await blob.arrayBuffer());
      if (signal && signal.aborted) {
        throw new Error('RAW decode cancelled.');
      }

      const librawSettings = {
        halfSize: Boolean(opts.halfSize),
        useCameraWb: true,      // Camera as-shot white balance (-w)
        useAutoWb: false,
        useCameraMatrix: 1,     // Use embedded camera color profile (+M)
        outputColor: 1,         // Standard sRGB colorspace (-o 1)
        outputBps: 8,           // 8-bit RGB output
        gamm: [0.45, 4.5],      // Standard BT.709 / sRGB gamma
        noAutoBright: false,
        autoBrightThr: 0.01,
        highlight: 0,
        userFlip: -1            // Respect orientation stored in RAW file
      };

      onProgress(36, opts.halfSize ? 'Developing RAW (half-res)…' : 'Developing full-resolution RAW…');
      // Zero-copy transfer of the RAW ArrayBuffer to the background Worker
      await callWorker('open', bytes, librawSettings);
      bytes = null;

      if (opts.thumbnailOnly) {
        const thumb = await callWorker('thumbnailData');
        if (!thumb || !thumb.data || !thumb.data.length) {
          throw new Error('No embedded preview found in RAW file.');
        }
        const u8Thumb = thumb.data instanceof Uint8Array
          ? thumb.data
          : new Uint8Array(thumb.data.buffer || thumb.data);
        const looksLikeJpeg = u8Thumb.length >= 3 && u8Thumb[0] === 0xff && u8Thumb[1] === 0xd8 && u8Thumb[2] === 0xff;
        if (!looksLikeJpeg && thumb.width > 0 && thumb.height > 0) {
          const thumbRgba = normalizeToRgba8Buffer(thumb.data, thumb.width, thumb.height, {
            channels: thumb.colors || 3
          });
          thumb.data = null;
          const thumbCanvas = drawRgbaWithOrientationToCanvas(thumbRgba, thumb.width, thumb.height, 1);
          return await canvasToRuntimeImage(thumbCanvas);
        }
        const thumbBlob = new Blob([u8Thumb], { type: 'image/jpeg' });
        thumb.data = null;
        return await decodeNativeBlobToImage(thumbBlob);
      }

      const meta = await callWorker('metadata', true);
      const colorData = (meta && meta.color_data) || {};
      const cameraWhiteBalance = {
        camMul: Array.isArray(colorData.cam_mul) ? colorData.cam_mul.slice(0, 4) : null,
        preMul: Array.isArray(colorData.pre_mul) ? colorData.pre_mul.slice(0, 4) : null,
        cameraMake: (meta && meta.camera_make) || '',
        cameraModel: (meta && meta.camera_model) || '',
        colors: (meta && meta.colors) || 3,
        flip: meta && typeof meta.flip === 'number' ? meta.flip : null
      };
      const fullWidth = (meta && meta.width) || 0;
      const fullHeight = (meta && meta.height) || 0;

      // Smooth progress updates while C++ LibRaw performs demosaicing inside the Worker
      let pct = 44;
      progressTimer = setInterval(() => {
        pct = Math.min(88, pct + (opts.halfSize ? 6 : 3));
        onProgress(pct, opts.halfSize ? 'Developing RAW (half-res)…' : 'Decoding full-resolution RAW…');
      }, 180);

      const rawImage = await callWorker('imageData');
      clearInterval(progressTimer);
      progressTimer = null;

      if (!rawImage || !rawImage.width || !rawImage.height || !rawImage.data) {
        throw new Error('RAW sensor demosaic returned empty image data.');
      }

      onProgress(92, 'Converting color pixels…');
      const w = rawImage.width;
      const h = rawImage.height;
      const colors = rawImage.colors || 3;
      // Validate dimensions, channel count, bit depth, and stride via unified RGBA8 normalizer
      let rgba = normalizeToRgba8Buffer(rawImage.data, w, h, {
        channels: colors,
        rowStride: rawImage.rowStride || 0,
        planar: Boolean(rawImage.planar)
      });
      rawImage.data = null;

      const outCanvas = document.createElement('canvas');
      outCanvas.width = w;
      outCanvas.height = h;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) {
        outCanvas.width = 0;
        outCanvas.height = 0;
        throw new Error('2D canvas unavailable for RAW rendering.');
      }
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.putImageData(new ImageData(rgba, w, h), 0, 0);
      rgba = null;

      if (opts.returnCanvas) {
        onProgress(100, 'Done');
        return {
          canvas: outCanvas,
          width: w,
          height: h,
          cameraWhiteBalance,
          fullWidth: fullWidth || w,
          fullHeight: fullHeight || h
        };
      }

      const decodedImg = await canvasToRuntimeImage(outCanvas);
      onProgress(100, 'Done');
      return {
        ...decodedImg,
        cameraWhiteBalance,
        fullWidth: fullWidth || w * (opts.halfSize ? 2 : 1),
        fullHeight: fullHeight || h * (opts.halfSize ? 2 : 1)
      };
    } finally {
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
      cleanupWorker();
    }
  }

  /**
   * Step 2: Decodes the real RAW data at half resolution in a Web Worker.
   */
  async function decodeRawHalfResolution(blob, options) {
    const opts = options || {};
    const decoded = await runLibRawWorkerDecode(blob, {
      ...opts,
      halfSize: true,
      returnCanvas: false
    });
    return {
      ...decoded,
      format: normalizeFormatName(opts.format) || 'dng'
    };
  }

  /**
   * Step 3: Decodes the real RAW data at full resolution in a Web Worker for Export.
   */
  async function decodeRawFullResolution(blob, options) {
    const opts = options || {};
    const decoded = await runLibRawWorkerDecode(blob, {
      ...opts,
      halfSize: false,
      returnCanvas: false
    });
    return {
      ...decoded,
      format: normalizeFormatName(opts.format) || 'dng'
    };
  }

  /**
   * Fallback embedded preview extractor using LibRaw's thumbnail unpacker when
   * direct byte scanning does not find a standalone JPEG stream inside a RAW file.
   */
  async function extractLibRawThumbnailFallback(blob, options) {
    const opts = options || {};
    const decoded = await runLibRawWorkerDecode(blob, {
      ...opts,
      thumbnailOnly: true
    });
    return {
      ...decoded,
      format: normalizeFormatName(opts.format) || 'dng'
    };
  }

  /**
   * Decodes any supported photo Blob into an upright HTMLImageElement + ObjectURL.
   * Automatically routes RAW/DNG to LibRaw WASM, PSD to ag-psd, TIFF to UTIF.js,
   * HEIC/HEIF to native or libheif-wasm, and JPEG/PNG/WebP/AVIF to native decoder.
   *
   * @param {Blob} blob
   * @param {{ format?: string, fileName?: string, halfSize?: boolean, onProgress?: Function, signal?: AbortSignal }} [hint]
   * @returns {Promise<{ img: HTMLImageElement, objectUrl: string, format: string, previewOnly?: boolean, cameraWhiteBalance?: object, fullWidth?: number, fullHeight?: number }>}
   */
  async function decodeImageBlob(blob, hint) {
    if (!blob || (typeof blob.size === 'number' && blob.size === 0)) {
      throw new Error('Selected photo is empty.');
    }

    const detected = normalizeFormatName(hint && hint.format) ||
      (await detectFormatFromBlob(blob, hint && hint.fileName));

    const NATIVE_BROWSER_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'gif', 'bmp']);

    // Normal browser formats (JPEG, PNG, WebP, AVIF, GIF) ALWAYS decode natively via
    // createImageBitmap(..., { imageOrientation: 'from-image' }) — never via custom decoders.
    if (NATIVE_BROWSER_FORMATS.has(detected)) {
      try {
        const decoded = await decodeNativeBlobToImage(blob);
        return { ...decoded, format: detected };
      } catch (nativeErr) {
        if (detected === 'avif') {
          throw new Error('AVIF decoding is not supported by this browser.');
        }
        throw nativeErr;
      }
    }

    if (isRawFormat(detected)) {
      // Used by Library thumbnails, Backup Restore thumbnail refresh, or single-call fallbacks
      try {
        return await decodeRawHalfResolution(blob, {
          format: detected,
          fileName: hint && hint.fileName,
          onProgress: hint && hint.onProgress,
          signal: hint && hint.signal
        });
      } catch (rawErr) {
        const embedded = await extractEmbeddedRawPreview(blob, {
          format: detected,
          fileName: hint && hint.fileName
        });
        if (embedded) {
          return {
            ...embedded,
            format: detected,
            previewOnly: true,
            fallbackNotice: 'Opened embedded RAW preview (full RAW decoder unavailable).'
          };
        }
        throw rawErr;
      }
    }

    if (detected === 'psd') {
      try {
        const decoded = await decodePsdBlobToImage(blob);
        return { ...decoded, format: 'psd' };
      } catch (psdErr) {
        const embedded = await extractEmbeddedRawPreview(blob, {
          format: 'psd',
          fileName: hint && hint.fileName
        }).catch(() => null);
        if (embedded) {
          return {
            ...embedded,
            format: 'psd',
            previewOnly: true,
            fallbackNotice: 'Opened embedded PSD preview (full PSD layers could not be decoded).'
          };
        }
        throw psdErr;
      }
    }

    if (detected === 'tiff') {
      try {
        const decoded = await decodeTiffBlobToImage(blob);
        return { ...decoded, format: 'tiff' };
      } catch (tiffErr) {
        try {
          const nativeFallback = await decodeNativeBlobToImage(blob);
          return {
            ...nativeFallback,
            format: 'tiff',
            previewOnly: true,
            fallbackNotice: 'Opened TIFF with browser fallback decoder.'
          };
        } catch (_) {
          const embedded = await extractEmbeddedRawPreview(blob, {
            format: 'tiff',
            fileName: hint && hint.fileName
          }).catch(() => null);
          if (embedded) {
            return {
              ...embedded,
              format: 'tiff',
              previewOnly: true,
              fallbackNotice: 'Opened embedded preview for TIFF file.'
            };
          }
          throw tiffErr;
        }
      }
    }

    if (detected === 'heic') {
      try {
        const decoded = await decodeHeicBlobToImage(blob);
        return { ...decoded, format: 'heic' };
      } catch (heicErr) {
        const embedded = await extractEmbeddedRawPreview(blob, {
          format: 'heic',
          fileName: hint && hint.fileName
        }).catch(() => null);
        if (embedded) {
          return {
            ...embedded,
            format: 'heic',
            previewOnly: true,
            fallbackNotice: 'Opened embedded preview for HEIC file.'
          };
        }
        throw heicErr;
      }
    }

    // Unknown container format: try native browser decoding first, then custom decoders
    try {
      const decoded = await decodeNativeBlobToImage(blob);
      return { ...decoded, format: detected || normalizeFormatName(blob.type) || 'jpeg' };
    } catch (nativeErr) {
      if (!detected) {
        try {
          const psdAttempt = await decodePsdBlobToImage(blob);
          return { ...psdAttempt, format: 'psd', fallbackNotice: 'Opened file using PSD decoder fallback.' };
        } catch (_) {
          // ignore
        }
        try {
          const tiffAttempt = await decodeTiffBlobToImage(blob);
          return { ...tiffAttempt, format: 'tiff', fallbackNotice: 'Opened file using TIFF decoder fallback.' };
        } catch (_) {
          // ignore
        }
        try {
          const heicAttempt = await decodeHeicBlobToImage(blob);
          return { ...heicAttempt, format: 'heic', fallbackNotice: 'Opened file using HEIC decoder fallback.' };
        } catch (_) {
          // ignore
        }
      }
      throw nativeErr;
    }
  }

  // --------------------------------------------------------------------------
  // 4. JPEG EXIF Preservation (Camera, Date) & Metadata Stripping
  // --------------------------------------------------------------------------

  /**
   * Normalizes EXIF Orientation tag (0x0112) inside a copied APP1 segment to 1
   * so exported upright pixels are never rotated a second time by gallery apps.
   */
  function normalizeExifOrientationInApp1(app1Segment) {
    if (!app1Segment || app1Segment.length < 18) return app1Segment;
    // Expect: FF E1 [lenHi] [lenLo] "Exif\0\0" [TIFF...]
    const tiffStart = 10;
    const view = new DataView(app1Segment.buffer, app1Segment.byteOffset, app1Segment.byteLength);
    const endian0 = app1Segment[tiffStart];
    const endian1 = app1Segment[tiffStart + 1];
    let littleEndian;
    if (endian0 === 0x49 && endian1 === 0x49) {
      littleEndian = true;
    } else if (endian0 === 0x4d && endian1 === 0x4d) {
      littleEndian = false;
    } else {
      return app1Segment;
    }

    if (view.getUint16(tiffStart + 2, littleEndian) !== 0x002a) {
      return app1Segment;
    }

    const ifd0RelOffset = view.getUint32(tiffStart + 4, littleEndian);
    const ifd0Offset = tiffStart + ifd0RelOffset;
    if (ifd0Offset + 2 > app1Segment.length) return app1Segment;

    const entryCount = view.getUint16(ifd0Offset, littleEndian);
    for (let i = 0; i < entryCount; i += 1) {
      const entryOffset = ifd0Offset + 2 + i * 12;
      if (entryOffset + 12 > app1Segment.length) break;
      const tag = view.getUint16(entryOffset, littleEndian);
      if (tag === 0x0112) {
        const type = view.getUint16(entryOffset + 2, littleEndian);
        const count = view.getUint32(entryOffset + 4, littleEndian);
        if (type === 3 && count === 1) {
          view.setUint16(entryOffset + 8, 1, littleEndian);
        }
        break;
      }
    }
    return app1Segment;
  }

  /**
   * Extracts the raw JPEG APP1 ("Exif\0\0") segment from an original JPEG Blob.
   * Returns null if the source is not JPEG or contains no EXIF APP1 block.
   */
  async function extractJpegExifApp1(sourceBlob) {
    if (!sourceBlob) return null;
    try {
      // Read the first 256 KB where JPEG APP markers live
      const headSlice = sourceBlob.slice(0, Math.min(sourceBlob.size || 262144, 262144));
      const bytes = new Uint8Array(await headSlice.arrayBuffer());
      if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
        return null;
      }

      let pos = 2;
      while (pos + 4 <= bytes.length) {
        if (bytes[pos] !== 0xff) break;
        const marker = bytes[pos + 1];
        if (marker === 0xff) {
          pos += 1;
          continue;
        }
        // SOS (FF DA) or EOI (FF D9) marks end of metadata headers
        if (marker === 0xda || marker === 0xd9) break;
        // Standalone markers with no length field
        if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          pos += 2;
          continue;
        }
        const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
        if (segLen < 2 || pos + 2 + segLen > bytes.length) break;

        if (
          marker === 0xe1 &&
          segLen >= 8 &&
          bytes[pos + 4] === 0x45 && // E
          bytes[pos + 5] === 0x78 && // x
          bytes[pos + 6] === 0x69 && // i
          bytes[pos + 7] === 0x66 && // f
          bytes[pos + 8] === 0x00 &&
          bytes[pos + 9] === 0x00
        ) {
          const copy = bytes.slice(pos, pos + 2 + segLen);
          return normalizeExifOrientationInApp1(copy);
        }

        pos += 2 + segLen;
      }
    } catch (_) {
      // Ignore EXIF read failures gracefully
    }
    return null;
  }

  /**
   * Injects an EXIF APP1 segment into a freshly encoded JPEG Blob right after SOI/APP0.
   */
  async function injectExifApp1IntoJpegBlob(jpegBlob, app1Segment) {
    if (!jpegBlob || !app1Segment || !app1Segment.length) return jpegBlob;
    try {
      const dstBytes = new Uint8Array(await jpegBlob.arrayBuffer());
      if (dstBytes.length < 4 || dstBytes[0] !== 0xff || dstBytes[1] !== 0xd8) {
        return jpegBlob;
      }

      // Preserve leading JFIF APP0 (FF E0) if canvas wrote one, and skip any empty APP1
      let insertPos = 2;
      if (dstBytes.length >= 6 && dstBytes[2] === 0xff && dstBytes[3] === 0xe0) {
        const app0Len = (dstBytes[4] << 8) | dstBytes[5];
        if (app0Len >= 2 && 4 + app0Len <= dstBytes.length) {
          insertPos = 4 + app0Len;
        }
      }

      const merged = new Uint8Array(insertPos + app1Segment.length + (dstBytes.length - insertPos));
      merged.set(dstBytes.subarray(0, insertPos), 0);
      merged.set(app1Segment, insertPos);
      merged.set(dstBytes.subarray(insertPos), insertPos + app1Segment.length);
      return new Blob([merged], { type: 'image/jpeg' });
    } catch (_) {
      return jpegBlob;
    }
  }

  function parseExifDateString(str) {
    if (typeof str !== 'string') return 0;
    const match = /^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(str.trim());
    if (!match) return 0;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const min = Number(match[5]);
    const sec = Number(match[6]);
    if (year < 1970 || month < 1 || month > 12 || day < 1 || day > 31) return 0;
    const ms = new Date(year, month - 1, day, hour, min, sec).getTime();
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }

  function extractExifDateFromTiffSlice(bytes, tiffBaseOffset) {
    if (!bytes || tiffBaseOffset + 8 > bytes.length) return 0;
    const e0 = bytes[tiffBaseOffset];
    const e1 = bytes[tiffBaseOffset + 1];
    let littleEndian;
    if (e0 === 0x49 && e1 === 0x49) littleEndian = true;
    else if (e0 === 0x4d && e1 === 0x4d) littleEndian = false;
    else return 0;

    const view = new DataView(bytes.buffer, bytes.byteOffset + tiffBaseOffset, bytes.byteLength - tiffBaseOffset);
    if (view.byteLength < 8) return 0;
    const magic = view.getUint16(2, littleEndian);
    if (magic !== 0x002a && magic !== 0x004f) return 0;
    const ifd0Offset = view.getUint32(4, littleEndian);

    const readIfdForDate = (ifdOffset) => {
      if (ifdOffset < 8 || ifdOffset + 2 > view.byteLength) return { date: 0, exifPtr: 0 };
      const count = Math.min(view.getUint16(ifdOffset, littleEndian), 200);
      let dateOriginal = 0;
      let dateDigitized = 0;
      let dateModified = 0;
      let exifPtr = 0;

      for (let i = 0; i < count; i += 1) {
        const entryOff = ifdOffset + 2 + i * 12;
        if (entryOff + 12 > view.byteLength) break;
        const tag = view.getUint16(entryOff, littleEndian);
        const type = view.getUint16(entryOff + 2, littleEndian);
        const valCount = view.getUint32(entryOff + 4, littleEndian);
        const valOrOff = view.getUint32(entryOff + 8, littleEndian);

        if (tag === 0x8769) {
          exifPtr = valOrOff;
        } else if ((tag === 0x9003 || tag === 0x9004 || tag === 0x0132) && type === 2 && valCount >= 10 && valCount <= 64) {
          const strOff = valCount <= 4 ? entryOff + 8 : valOrOff;
          if (strOff >= 0 && tiffBaseOffset + strOff + valCount <= bytes.length) {
            const parsed = parseExifDateString(readAscii(bytes, tiffBaseOffset + strOff, valCount));
            if (parsed > 0) {
              if (tag === 0x9003) dateOriginal = parsed;
              else if (tag === 0x9004) dateDigitized = parsed;
              else if (tag === 0x0132) dateModified = parsed;
            }
          }
        }
      }
      return { date: dateOriginal || dateDigitized || dateModified, exifPtr };
    };

    const ifd0 = readIfdForDate(ifd0Offset);
    if (ifd0.exifPtr > 0) {
      const exifRes = readIfdForDate(ifd0.exifPtr);
      if (exifRes.date > 0) return exifRes.date;
    }
    return ifd0.date || 0;
  }

  function extractExifDateFromJpegBytes(bytes) {
    if (!bytes || bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 0;
    let pos = 2;
    while (pos + 4 <= bytes.length) {
      if (bytes[pos] !== 0xff) break;
      const marker = bytes[pos + 1];
      if (marker === 0xff) {
        pos += 1;
        continue;
      }
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        pos += 2;
        continue;
      }
      const segLen = (bytes[pos + 2] << 8) | bytes[pos + 3];
      if (segLen < 2 || pos + 2 + segLen > bytes.length) break;

      if (
        marker === 0xe1 &&
        segLen >= 16 &&
        bytes[pos + 4] === 0x45 &&
        bytes[pos + 5] === 0x78 &&
        bytes[pos + 6] === 0x69 &&
        bytes[pos + 7] === 0x66 &&
        bytes[pos + 8] === 0x00 &&
        bytes[pos + 9] === 0x00
      ) {
        const dt = extractExifDateFromTiffSlice(bytes, pos + 10);
        if (dt > 0) return dt;
      }
      pos += 2 + segLen;
    }
    return 0;
  }

  /**
   * Reads EXIF DateTimeOriginal / CreateDate / DateTime from JPEG, TIFF, or RAW
   * blobs so Library sorting by "Date taken" works quickly without decoding full images.
   * Returns timestamp in ms, or 0 if no EXIF date is found.
   */
  async function extractExifDateTaken(blob) {
    if (!blob || typeof blob.slice !== 'function') return 0;
    try {
      const scanBytes = new Uint8Array(
        await blob.slice(0, Math.min(blob.size || 262144, 524288)).arrayBuffer()
      );
      if (scanBytes.length < 12) return 0;

      // 1. Direct JPEG EXIF APP1
      if (scanBytes[0] === 0xff && scanBytes[1] === 0xd8) {
        const jpegDate = extractExifDateFromJpegBytes(scanBytes);
        if (jpegDate > 0) return jpegDate;
      }

      // 2. Direct TIFF / TIFF-based RAW (DNG, CR2, NEF, ARW, ORF, RW2)
      const tiffDate = extractExifDateFromTiffSlice(scanBytes, 0);
      if (tiffDate > 0) return tiffDate;

      // 3. Fallback: scan embedded JPEG preview inside RAW/ISOBMFF containers
      for (let i = 0; i < scanBytes.length - 16; i += 1) {
        if (scanBytes[i] === 0xff && scanBytes[i + 1] === 0xd8 && scanBytes[i + 2] === 0xff) {
          const dt = extractExifDateFromJpegBytes(scanBytes.subarray(i));
          if (dt > 0) return dt;
        }
      }
    } catch (_) {
      // Ignore EXIF read failures gracefully
    }
    return 0;
  }

  // --------------------------------------------------------------------------
  // 5. Export Format Resolution, Capability Check & Multi-Format Encoding
  // --------------------------------------------------------------------------

  function resolveExportFormat(requestedFormat, originalFormat) {
    const req = normalizeFormatName(requestedFormat) || 'jpeg';
    if (req === 'original') {
      const orig = normalizeFormatName(originalFormat);
      return SUPPORTED_ORIGINAL_FORMATS.has(orig) ? orig : 'jpeg';
    }
    if (req === 'jpeg' || req === 'png' || req === 'webp' || req === 'tiff' || req === 'psd') {
      return req;
    }
    return 'jpeg';
  }

  async function canEncodeCanvasFormat(format) {
    const norm = normalizeFormatName(format);
    if (norm === 'tiff') {
      try {
        const UTIF = await loadUtif();
        return Boolean(UTIF && typeof UTIF.encode === 'function');
      } catch (_) {
        return false;
      }
    }
    if (norm === 'psd') {
      try {
        const agPsd = await loadAgPsd();
        return Boolean(agPsd && typeof agPsd.writePsdUint8Array === 'function');
      } catch (_) {
        return false;
      }
    }

    const mime = FORMAT_MIME_MAP[norm];
    if (!mime) return false;
    if (encodeSupportCache.has(mime)) {
      return encodeSupportCache.get(mime);
    }

    try {
      const probe = document.createElement('canvas');
      probe.width = 2;
      probe.height = 2;
      const ctx = probe.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, 2, 2);
      }
      const blob = await new Promise((resolve) => {
        probe.toBlob((b) => resolve(b), mime, 0.9);
      });
      probe.width = 0;
      probe.height = 0;
      const supported = Boolean(blob && blob.type === mime);
      encodeSupportCache.set(mime, supported);
      return supported;
    } catch (_) {
      encodeSupportCache.set(mime, false);
      return false;
    }
  }

  /**
   * Encodes an HTMLCanvasElement as an uncompressed 8-bit 3-channel RGB TIFF via UTIF.js.
   */
  async function encodeCanvasToUncompressedRgbTiff(canvas) {
    const UTIF = await loadUtif();
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d');
    if (!ctx || !w || !h) {
      throw new Error('Canvas unavailable for TIFF encoding.');
    }

    const rgba = ctx.getImageData(0, 0, w, h).data;
    const pixelCount = w * h;
    const rgb = new Uint8Array(pixelCount * 3);
    for (let i = 0; i < pixelCount; i += 1) {
      const si = i * 4;
      const di = i * 3;
      rgb[di] = rgba[si];
      rgb[di + 1] = rgba[si + 1];
      rgb[di + 2] = rgba[si + 2];
    }

    const stripOffset = 1000;
    const ifd = {
      t256: [w],                     // ImageWidth
      t257: [h],                     // ImageLength
      t258: [8, 8, 8],               // BitsPerSample: 8-bit RGB
      t259: [1],                     // Compression: Uncompressed
      t262: [2],                     // PhotometricInterpretation: RGB
      t273: [stripOffset],           // StripOffsets
      t277: [3],                     // SamplesPerPixel: 3
      t278: [h],                     // RowsPerStrip
      t279: [rgb.length],            // StripByteCounts
      t282: [72],                    // XResolution
      t283: [72],                    // YResolution
      t284: [1],                     // PlanarConfiguration: Chunky
      t296: [2],                     // ResolutionUnit: Inch
      t305: ['VSE Photo Editor']     // Software
    };

    const headerBytes = new Uint8Array(UTIF.encode([ifd]));
    if (headerBytes.length > stripOffset) {
      throw new Error('TIFF metadata header exceeded strip offset.');
    }

    const tiffBuffer = new Uint8Array(stripOffset + rgb.length);
    tiffBuffer.set(headerBytes, 0);
    tiffBuffer.set(rgb, stripOffset);
    return new Blob([tiffBuffer], { type: 'image/tiff' });
  }

  /**
   * Encodes an HTMLCanvasElement into an 8-bit RGB Adobe Photoshop (.psd) file
   * containing one layer named "VSE Photo Editor" plus a flattened composite.
   */
  async function encodeCanvasToRgbPsd(canvas) {
    const agPsd = await loadAgPsd();
    const w = canvas.width;
    const h = canvas.height;
    if (!w || !h) {
      throw new Error('Canvas unavailable for PSD encoding.');
    }

    const psdDocument = {
      width: w,
      height: h,
      channels: 3,
      bitsPerChannel: 8,
      colorMode: agPsd.ColorMode.RGB,
      canvas,
      children: [
        {
          name: 'VSE Photo Editor',
          left: 0,
          top: 0,
          right: w,
          bottom: h,
          canvas,
          opacity: 1,
          hidden: false
        }
      ]
    };

    let psdBytes = agPsd.writePsdUint8Array(psdDocument, { generateThumbnail: false });
    const blob = new Blob([psdBytes], { type: 'image/vnd.adobe.photoshop' });
    psdBytes = null;
    return blob;
  }

  /**
   * Encodes an output canvas into the requested format (with browser capability
   * verification, JPEG fallback if unsupported, and optional EXIF preservation).
   *
   * @param {HTMLCanvasElement} canvas
   * @param {{
   *   format: string,
   *   originalFormat?: string,
   *   quality?: number,
   *   sourceBlob?: Blob | null,
   *   removeMetadata?: boolean
   * }} options
   * @returns {Promise<{ blob: Blob, actualFormat: string, fellBackFrom?: string }>}
   */
  async function encodeCanvasForExport(canvas, options) {
    const opts = options || {};
    let targetFormat = resolveExportFormat(opts.format, opts.originalFormat);
    let fellBackFrom = '';

    const supported = await canEncodeCanvasFormat(targetFormat);
    if (!supported && targetFormat !== 'jpeg') {
      fellBackFrom = targetFormat;
      targetFormat = 'jpeg';
    }

    let blob;
    if (targetFormat === 'psd') {
      try {
        blob = await encodeCanvasToRgbPsd(canvas);
      } catch (psdErr) {
        console.warn('PSD encoding failed, falling back to JPEG:', psdErr);
        fellBackFrom = 'psd';
        targetFormat = 'jpeg';
      }
    }

    if (targetFormat === 'tiff') {
      try {
        blob = await encodeCanvasToUncompressedRgbTiff(canvas);
      } catch (tiffErr) {
        console.warn('TIFF encoding failed, falling back to JPEG:', tiffErr);
        fellBackFrom = 'tiff';
        targetFormat = 'jpeg';
      }
    }

    if (targetFormat !== 'tiff' && targetFormat !== 'psd') {
      const mimeType = FORMAT_MIME_MAP[targetFormat] || 'image/jpeg';
      const usesQuality = targetFormat === 'jpeg' || targetFormat === 'webp';
      const qVal = Math.max(50, Math.min(100, Number(opts.quality) || 92)) / 100;
      blob = await new Promise((resolve) => {
        canvas.toBlob((b) => resolve(b), mimeType, usesQuality ? qVal : undefined);
      });

      if (!blob || blob.type !== mimeType) {
        if (targetFormat !== 'jpeg') {
          fellBackFrom = fellBackFrom || targetFormat;
          targetFormat = 'jpeg';
          blob = await new Promise((resolve) => {
            canvas.toBlob((b) => resolve(b), 'image/jpeg', qVal);
          });
        }
      }
    }

    if (!blob) {
      throw new Error(`Could not encode ${FORMAT_LABELS[targetFormat] || targetFormat} image.`);
    }

    // Preserve EXIF camera/date metadata on JPEG exports unless "Remove metadata" is checked
    if (targetFormat === 'jpeg' && !opts.removeMetadata && opts.sourceBlob) {
      const exifApp1 = await extractJpegExifApp1(opts.sourceBlob);
      if (exifApp1) {
        blob = await injectExifApp1IntoJpegBlob(blob, exifApp1);
      }
    }

    return {
      blob,
      actualFormat: targetFormat,
      fellBackFrom
    };
  }

  function getFileExtensionForFormat(format) {
    return FORMAT_EXTENSION_MAP[normalizeFormatName(format)] || 'jpg';
  }

  function getFormatLabel(format) {
    return FORMAT_LABELS[normalizeFormatName(format)] || String(format || 'JPEG').toUpperCase();
  }

  global.VseImageFormats = {
    isRawFormat,
    normalizeFormatName,
    detectFormatFromBytes,
    detectFormatFromBlob,
    shouldWarnBeforeRawDecode,
    extractEmbeddedRawPreview,
    extractLibRawThumbnailFallback,
    decodeRawHalfResolution,
    decodeRawFullResolution,
    decodeImageBlob,
    resolveExportFormat,
    canEncodeCanvasFormat,
    encodeCanvasForExport,
    extractJpegExifApp1,
    injectExifApp1IntoJpegBlob,
    extractExifDateTaken,
    getFileExtensionForFormat,
    getFormatLabel
  };
})(window);
