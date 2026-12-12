import { imageFormats } from './index';
import {
  DEFAULT_PREVIEW_REFERENCE_EDGE,
  MAX_PREVIEW_DIMENSION,
} from './editState';
import {
  buildPerspectiveTransform,
  hasPerspectiveWarpNeeded,
  warpFrameWithHomography,
} from './perspective';
import type { EditState } from '../types/editor';
import type { VseAdjustmentEngineInstance } from './shaderEngine.d';

export type DecodedImageSource = HTMLImageElement | ImageBitmap | HTMLCanvasElement;

export function getSourceWidth(src: DecodedImageSource | null | undefined): number {
  if (!src) return 0;
  if ('naturalWidth' in src && src.naturalWidth) return src.naturalWidth;
  return src.width || 0;
}

export function getSourceHeight(src: DecodedImageSource | null | undefined): number {
  if (!src) return 0;
  if ('naturalHeight' in src && src.naturalHeight) return src.naturalHeight;
  return src.height || 0;
}

export function disposeDecodedSource(src: DecodedImageSource | null | undefined): void {
  if (!src) return;
  try {
    if ('close' in src && typeof src.close === 'function') {
      src.close();
      return;
    }
    if ('onload' in src) {
      src.onload = null;
      src.onerror = null;
    }
    if ('src' in src) {
      src.src = '';
    }
  } catch {
    // ignore cleanup error
  }
}

export function drawResampledStepwise(
  source: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dstW: number,
  dstH: number,
  outCanvas: HTMLCanvasElement,
  outCtx: CanvasRenderingContext2D
): void {
  const targetW = Math.max(1, Math.round(dstW));
  const targetH = Math.max(1, Math.round(dstH));
  if (outCanvas.width !== targetW || outCanvas.height !== targetH) {
    outCanvas.width = targetW;
    outCanvas.height = targetH;
  }
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.clearRect(0, 0, targetW, targetH);

  if (sw <= targetW * 2 && sh <= targetH * 2) {
    outCtx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);
    return;
  }

  let curW = Math.max(1, Math.round(sw));
  let curH = Math.max(1, Math.round(sh));
  const workCanvasA = document.createElement('canvas');
  const workCanvasB = document.createElement('canvas');
  let curSource: CanvasImageSource = source;
  let curSx = sx;
  let curSy = sy;
  let curSw = sw;
  let curSh = sh;
  let useA = true;

  try {
    while (curW * 0.5 > targetW || curH * 0.5 > targetH) {
      const nextW = Math.max(targetW, Math.round(curW * 0.5));
      const nextH = Math.max(targetH, Math.round(curH * 0.5));
      if (nextW === curW && nextH === curH) break;

      const stepCanvas = useA ? workCanvasA : workCanvasB;
      stepCanvas.width = nextW;
      stepCanvas.height = nextH;
      const stepCtx = stepCanvas.getContext('2d');
      if (!stepCtx) break;
      stepCtx.imageSmoothingEnabled = true;
      stepCtx.imageSmoothingQuality = 'high';
      stepCtx.clearRect(0, 0, nextW, nextH);
      stepCtx.drawImage(curSource, curSx, curSy, curSw, curSh, 0, 0, nextW, nextH);

      curSource = stepCanvas;
      curSx = 0;
      curSy = 0;
      curSw = nextW;
      curSh = nextH;
      curW = nextW;
      curH = nextH;
      useA = !useA;
    }
    outCtx.drawImage(curSource, curSx, curSy, curSw, curSh, 0, 0, targetW, targetH);
  } finally {
    workCanvasA.width = 0;
    workCanvasA.height = 0;
    workCanvasB.width = 0;
    workCanvasB.height = 0;
  }
}

export function getTargetPreviewDimension(
  canvasWrapperEl?: HTMLElement | null,
  stageEl?: HTMLElement | null,
  adjustmentEngine?: VseAdjustmentEngineInstance | null
): number {
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 4));
  const stageCssW = Math.max(
    canvasWrapperEl?.clientWidth || 0,
    stageEl?.clientWidth || 0,
    Math.max(320, (window.innerWidth || 360) - 24)
  );
  const physicalStageWidth = Math.ceil(stageCssW * dpr);
  const engineMaxTex = adjustmentEngine?.maxTextureSize || 4096;
  return Math.max(
    1,
    Math.min(
      engineMaxTex,
      MAX_PREVIEW_DIMENSION,
      Math.max(DEFAULT_PREVIEW_REFERENCE_EDGE, physicalStageWidth)
    )
  );
}

export function computeDetailRadiusScale(
  srcW: number,
  srcH: number,
  previewSourceCanvas: HTMLCanvasElement,
  fallbackTargetDim: number
): number {
  const srcLongEdge = Math.max(srcW || 1, srcH || 1);
  const activePreviewLong =
    previewSourceCanvas.width && previewSourceCanvas.height
      ? Math.max(previewSourceCanvas.width, previewSourceCanvas.height)
      : fallbackTargetDim;
  const previewRefEdge = Math.min(srcLongEdge, Math.max(1, activePreviewLong));
  return srcLongEdge / Math.max(1, previewRefEdge);
}

export function computeStraightenScale(
  frameW: number,
  frameH: number,
  straightenDeg: number
): number {
  const rad = (Math.abs(straightenDeg) * Math.PI) / 180;
  if (rad < 1e-4) return 1;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const aspect = frameW / Math.max(1, frameH);
  return Math.max(cos + (sin * 1) / aspect, cos + sin * aspect);
}

export function getOrientedDimensions(
  srcW: number,
  srcH: number,
  rotation: number
): { width: number; height: number } {
  const isQuarter = (rotation / 90) % 2 !== 0;
  return {
    width: isQuarter ? srcH : srcW,
    height: isQuarter ? srcW : srcH,
  };
}

export function renderTransformedFrame(
  adjustedSource: CanvasImageSource,
  srcW: number,
  srcH: number,
  targetCanvas: HTMLCanvasElement,
  targetCtx: CanvasRenderingContext2D,
  applyCropBounds: boolean,
  stateOverride: EditState,
  renderOptions: { targetOutW?: number; targetOutH?: number } = {}
): void {
  const oriented = getOrientedDimensions(srcW, srcH, stateOverride.rotation);
  const crop = applyCropBounds
    ? stateOverride.crop
    : { x: 0, y: 0, width: 1, height: 1 };

  const croppedSrcW = Math.max(1, crop.width * oriented.width);
  const croppedSrcH = Math.max(1, crop.height * oriented.height);
  const outW = Math.max(1, Math.round(renderOptions.targetOutW || croppedSrcW));
  const outH = Math.max(1, Math.round(renderOptions.targetOutH || croppedSrcH));

  if (targetCanvas.width !== outW || targetCanvas.height !== outH) {
    targetCanvas.width = outW;
    targetCanvas.height = outH;
  }

  if (hasPerspectiveWarpNeeded(stateOverride)) {
    const spec = buildPerspectiveTransform(srcW, srcH, stateOverride, applyCropBounds, {
      outW,
      outH,
    });
    warpFrameWithHomography(
      adjustedSource,
      srcW,
      srcH,
      targetCanvas,
      targetCtx,
      spec.outPxToUv,
      spec.outW,
      spec.outH
    );
    return;
  }

  const totalAngleRad = ((stateOverride.rotation + stateOverride.straighten) * Math.PI) / 180;
  const fillScale = computeStraightenScale(
    oriented.width,
    oriented.height,
    stateOverride.straighten
  );
  const scaleX = outW / croppedSrcW;
  const scaleY = outH / croppedSrcH;

  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  targetCtx.clearRect(0, 0, outW, outH);
  targetCtx.scale(scaleX, scaleY);
  targetCtx.translate(
    -crop.x * oriented.width + oriented.width / 2,
    -crop.y * oriented.height + oriented.height / 2
  );
  targetCtx.rotate(totalAngleRad);
  targetCtx.scale(fillScale, fillScale);
  targetCtx.drawImage(adjustedSource, -srcW / 2, -srcH / 2, srcW, srcH);
  targetCtx.restore();
}

export function resolvePhotoMimeType(
  mimeTypeHint: string,
  detectedFormat: string,
  fileName: string,
  bytesOrBuffer: Uint8Array | ArrayBuffer | ArrayBufferView | null = null
): string {
  const fmt = String(detectedFormat || '').trim().toLowerCase();
  const mimeMap: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    bmp: 'image/bmp',
    tif: 'image/tiff',
    tiff: 'image/tiff',
    heic: 'image/heic',
    heif: 'image/heif',
    avif: 'image/avif',
    psd: 'image/vnd.adobe.photoshop',
    dng: 'image/x-adobe-dng',
    cr2: 'image/x-canon-cr2',
    cr3: 'image/x-canon-cr3',
    nef: 'image/x-nikon-nef',
    arw: 'image/x-sony-arw',
    raf: 'image/x-fuji-raf',
    orf: 'image/x-olympus-orf',
    rw2: 'image/x-panasonic-rw2',
  };

  // Detect real format from magic bytes BEFORE trusting browser/OS MIME hints or filename extensions,
  // because Android gallery pickers sometimes supply generic or inaccurate file.type values.
  if (bytesOrBuffer) {
    const u8 =
      bytesOrBuffer instanceof Uint8Array
        ? bytesOrBuffer
        : bytesOrBuffer instanceof ArrayBuffer
          ? new Uint8Array(bytesOrBuffer)
          : new Uint8Array(
              bytesOrBuffer.buffer,
              bytesOrBuffer.byteOffset,
              bytesOrBuffer.byteLength
            );

    if (u8.length >= 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      u8.length >= 8 &&
      u8[0] === 0x89 &&
      u8[1] === 0x50 &&
      u8[2] === 0x4e &&
      u8[3] === 0x47 &&
      u8[4] === 0x0d &&
      u8[5] === 0x0a &&
      u8[6] === 0x1a &&
      u8[7] === 0x0a
    ) {
      return 'image/png';
    }
    if (
      u8.length >= 12 &&
      u8[0] === 0x52 &&
      u8[1] === 0x49 &&
      u8[2] === 0x46 &&
      u8[3] === 0x46 &&
      u8[8] === 0x57 &&
      u8[9] === 0x45 &&
      u8[10] === 0x42 &&
      u8[11] === 0x50
    ) {
      return 'image/webp';
    }
    if (u8.length >= 4 && u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38) {
      return 'image/gif';
    }
    if (u8.length >= 2 && u8[0] === 0x42 && u8[1] === 0x4d) {
      return 'image/bmp';
    }
    if (u8.length >= 4 && u8[0] === 0x38 && u8[1] === 0x42 && u8[2] === 0x50 && u8[3] === 0x53) {
      return 'image/vnd.adobe.photoshop';
    }
    if (u8.length >= 12 && u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70) {
      const scanEnd = Math.min(u8.length, 64);
      const readBox = (off: number) =>
        String.fromCharCode(u8[off], u8[off + 1], u8[off + 2], u8[off + 3]).toLowerCase();
      const brands: string[] = [readBox(8)];
      for (let off = 16; off + 4 <= scanEnd; off += 4) {
        brands.push(readBox(off));
      }
      if (brands.some((b) => b === 'crx ' || b === 'cr3 ')) return 'image/x-canon-cr3';
      if (brands.some((b) => b === 'avif' || b === 'avis')) return 'image/avif';
      if (
        brands.some((b) =>
          ['heic', 'heix', 'hevc', 'hevx', 'heif', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'].includes(
            b
          )
        )
      ) {
        return 'image/heic';
      }
    }
    if (
      u8.length >= 4 &&
      ((u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 0x2a && u8[3] === 0x00) ||
        (u8[0] === 0x4d && u8[1] === 0x4d && u8[2] === 0x00 && u8[3] === 0x2a))
    ) {
      // TIFF-container RAW formats (DNG, CR2, NEF, ARW, ORF, RW2) share TIFF headers
      if (fmt && mimeMap[fmt]) {
        return mimeMap[fmt];
      }
      return 'image/tiff';
    }
  }

  if (fmt && mimeMap[fmt]) {
    return mimeMap[fmt];
  }

  const cleanHint = String(mimeTypeHint || '').trim();
  const hintLower = cleanHint.toLowerCase();
  if (cleanHint && hintLower !== 'application/octet-stream' && hintLower !== 'image/*') {
    return cleanHint;
  }

  const extMatch = String(fileName || '').trim().toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = fmt || (extMatch ? extMatch[1] : '');
  if (mimeMap[ext]) return mimeMap[ext];
  if (ext) return `image/${ext}`;
  return 'image/jpeg';
}

export async function copyPhotoSourceToMemory(
  sourceBlob: Blob | ArrayBuffer | ArrayBufferView,
  options: {
    mimeType?: string;
    format?: string;
    fileName?: string;
    preCopiedBuffer?: ArrayBuffer | ArrayBufferView | null;
  } = {}
): Promise<{ buffer: ArrayBuffer; blob: Blob; mimeType: string; size: number }> {
  const fileName =
    options.fileName || (sourceBlob instanceof File ? sourceBlob.name : '') || '';
  const detectedFormat = options.format || '';
  let buffer: ArrayBuffer | null = null;

  // Read binary data into an isolated in-memory ArrayBuffer immediately so temporary
  // Android/mobile file-picker permissions expiring cannot cause NotReadableError/InvalidBlob.
  if (options.preCopiedBuffer instanceof ArrayBuffer) {
    buffer = options.preCopiedBuffer.slice(0);
  } else if (options.preCopiedBuffer && ArrayBuffer.isView(options.preCopiedBuffer)) {
    buffer = options.preCopiedBuffer.buffer.slice(
      options.preCopiedBuffer.byteOffset,
      options.preCopiedBuffer.byteOffset + options.preCopiedBuffer.byteLength
    ) as ArrayBuffer;
  } else if (sourceBlob instanceof ArrayBuffer) {
    buffer = sourceBlob.slice(0);
  } else if (ArrayBuffer.isView(sourceBlob)) {
    buffer = sourceBlob.buffer.slice(
      sourceBlob.byteOffset,
      sourceBlob.byteOffset + sourceBlob.byteLength
    ) as ArrayBuffer;
  } else if (sourceBlob && typeof sourceBlob.arrayBuffer === 'function') {
    buffer = await sourceBlob.arrayBuffer();
  } else if (sourceBlob && typeof Blob !== 'undefined' && sourceBlob instanceof Blob) {
    buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () =>
        reject(reader.error || new Error('Could not read photo bytes into memory.'));
      reader.readAsArrayBuffer(sourceBlob);
    });
  }

  if (!buffer) {
    throw new Error('Photo data could not be read into memory.');
  }

  const blobTypeHint = sourceBlob instanceof Blob ? sourceBlob.type : '';
  const mimeType = resolvePhotoMimeType(
    options.mimeType || blobTypeHint || '',
    detectedFormat,
    fileName,
    buffer
  );
  // Always construct a fresh Blob backed by the copied in-memory ArrayBuffer
  const blob = new Blob([buffer], { type: mimeType });
  return {
    buffer,
    blob,
    mimeType,
    size: buffer.byteLength,
  };
}

export async function createThumbnailBlob(
  sourceCanvas: HTMLCanvasElement,
  maxSize: number
): Promise<Blob | null> {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  if (!srcW || !srcH) return null;

  const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const thumbCanvas = document.createElement('canvas');
  const thumbCtx = thumbCanvas.getContext('2d');
  if (!thumbCtx) return null;

  drawResampledStepwise(sourceCanvas, 0, 0, srcW, srcH, w, h, thumbCanvas, thumbCtx);

  return await new Promise<Blob | null>((resolve) => {
    thumbCanvas.toBlob((blob) => {
      thumbCanvas.width = 0;
      thumbCanvas.height = 0;
      resolve(blob);
    }, 'image/jpeg', 0.82);
  });
}

export function loadImageFromBlob(
  blob: Blob
): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unsupported or corrupted photo file.'));
    };
    img.src = objectUrl;
  });
}

export async function decodeForImport(
  blob: Blob,
  hint: { format?: string; mimeType?: string; fileName?: string } = {}
): Promise<{ img: DecodedImageSource; objectUrl: string | null }> {
  if (imageFormats) {
    try {
      const decoded = await imageFormats.decodeImageBlob(blob, hint);
      return {
        img: decoded.img,
        objectUrl: decoded.objectUrl || null,
      };
    } catch (err) {
      if (hint.format && !['jpeg', 'png', 'webp'].includes(hint.format)) {
        throw err;
      }
    }
  }
  return await loadImageFromBlob(blob);
}
