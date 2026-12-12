import type {
  AiMask,
  AiMaskType,
  MaskCombineOp,
  MaskItem,
} from '../types/editor';
import { runSyncWithQuietTfliteLogs, runWithQuietTfliteLogs } from './mediapipeQuiet';

export interface AiModelProgress {
  phase: 'checking' | 'downloading' | 'initializing' | 'segmenting';
  label: string;
  pct: number;
  firstTimeDownload: boolean;
}

export type AiModelKey = 'deeplab_v3' | 'selfie' | 'selfie_multiclass' | 'magic_touch';

interface ModelSpec {
  key: AiModelKey;
  url: string;
  approxBytes: number;
  label: string;
}

export const AI_MODEL_CACHE_NAME = 'vse-ai-models-v1';
const MEDIAPIPE_WASM_BASE = './vendor/mediapipe/wasm';
const MAX_INFERENCE_EDGE = 1024;
const MAX_MASK_GRID_EDGE = 384;

export const AI_MODEL_SPECS: Record<AiModelKey, ModelSpec> = {
  deeplab_v3: {
    key: 'deeplab_v3',
    url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/deeplab_v3/float32/latest/deeplab_v3.tflite',
    approxBytes: 2780176,
    label: 'Scene & Subject Model (~2.8 MB)',
  },
  selfie: {
    key: 'selfie',
    url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
    approxBytes: 249537,
    label: 'Portrait Segmentation Model (~0.3 MB)',
  },
  selfie_multiclass: {
    key: 'selfie_multiclass',
    url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite',
    approxBytes: 16371837,
    label: 'Skin & Body Model (~16 MB)',
  },
  magic_touch: {
    key: 'magic_touch',
    url: 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/latest/magic_touch.tflite',
    approxBytes: 6227884,
    label: 'Object Tap Selection Model (~6.2 MB)',
  },
};

export const AI_MASK_LABELS: Record<AiMaskType, string> = {
  ai_subject: 'Subject',
  ai_background: 'Background',
  ai_sky: 'Sky',
  ai_people: 'People',
  ai_skin: 'Skin',
  ai_tap: 'Tap to Select',
};

export function isAiMaskType(type: unknown): type is AiMaskType {
  return (
    type === 'ai_subject' ||
    type === 'ai_background' ||
    type === 'ai_sky' ||
    type === 'ai_people' ||
    type === 'ai_skin' ||
    type === 'ai_tap'
  );
}

export function isAiMask(mask: MaskItem | null | undefined): mask is AiMask {
  return Boolean(mask && isAiMaskType(mask.type));
}

export function getRequiredModelsForAiType(type: AiMaskType): AiModelKey[] {
  switch (type) {
    case 'ai_subject':
    case 'ai_background':
      return ['selfie', 'deeplab_v3'];
    case 'ai_people':
      return ['selfie', 'deeplab_v3'];
    case 'ai_sky':
      return ['deeplab_v3', 'selfie'];
    case 'ai_skin':
      return ['selfie_multiclass'];
    case 'ai_tap':
      return ['magic_touch'];
    default:
      return ['deeplab_v3'];
  }
}

export function computeAiMaskGridSize(width: number, height: number): {
  maskWidth: number;
  maskHeight: number;
} {
  const safeW = Math.max(1, Math.round(width || 1));
  const safeH = Math.max(1, Math.round(height || 1));
  const scale = Math.min(1, MAX_MASK_GRID_EDGE / Math.max(safeW, safeH));
  return {
    maskWidth: Math.max(64, Math.min(MAX_MASK_GRID_EDGE, Math.round(safeW * scale))),
    maskHeight: Math.max(64, Math.min(MAX_MASK_GRID_EDGE, Math.round(safeH * scale))),
  };
}

// =========================================================================
// LAZY MEDIAPIPE LOADER + CACHE STORAGE STREAMING DOWNLOADER
// =========================================================================

type VisionModule = typeof import('@mediapipe/tasks-vision');

let visionModulePromise: Promise<VisionModule> | null = null;
let visionWasmFilesetPromise: Promise<unknown> | null = null;
const imageSegmenterPromises = new Map<
  AiModelKey,
  Promise<import('@mediapipe/tasks-vision').ImageSegmenter>
>();
let magicTouchPromise: Promise<import('@mediapipe/tasks-vision').InteractiveSegmenterLegacy> | null =
  null;

async function getVisionModule(): Promise<VisionModule> {
  if (!visionModulePromise) {
    visionModulePromise = import('@mediapipe/tasks-vision').catch((err) => {
      visionModulePromise = null;
      throw err;
    });
  }
  return visionModulePromise;
}

async function getWasmFileset(): Promise<unknown> {
  if (!visionWasmFilesetPromise) {
    visionWasmFilesetPromise = (async () => {
      const vision = await getVisionModule();
      return runWithQuietTfliteLogs(() =>
        vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_BASE)
      );
    })().catch((err) => {
      visionWasmFilesetPromise = null;
      throw err;
    });
  }
  return visionWasmFilesetPromise;
}

async function isModelInCache(modelKey: AiModelKey): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(AI_MODEL_CACHE_NAME);
    const match = await cache.match(AI_MODEL_SPECS[modelKey].url);
    return Boolean(match && match.ok);
  } catch {
    return false;
  }
}

export async function areAiModelsCached(type: AiMaskType): Promise<boolean> {
  const keys = getRequiredModelsForAiType(type);
  for (const key of keys) {
    if (!(await isModelInCache(key))) return false;
  }
  return true;
}

async function fetchModelBufferWithProgress(
  modelKey: AiModelKey,
  onDownloadProgress?: (loadedBytes: number, totalBytes: number, fromCache: boolean) => void
): Promise<Uint8Array> {
  const spec = AI_MODEL_SPECS[modelKey];
  const cache = typeof caches !== 'undefined' ? await caches.open(AI_MODEL_CACHE_NAME).catch(() => null) : null;

  if (cache) {
    const cached = await cache.match(spec.url).catch(() => null);
    if (cached && cached.ok) {
      const buf = await cached.arrayBuffer();
      onDownloadProgress?.(buf.byteLength, buf.byteLength || spec.approxBytes, true);
      return new Uint8Array(buf);
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'You are offline. Connect to the internet once to download the on-device AI model — after that AI Masking works offline.'
    );
  }

  let response: Response;
  try {
    response = await fetch(spec.url, { mode: 'cors', cache: 'default' });
  } catch {
    throw new Error(
      'Unable to download the AI model. Check your internet connection and try again.'
    );
  }

  if (!response.ok) {
    throw new Error(`AI model download failed (${response.status}). Please try again.`);
  }

  const contentLength = Number(response.headers.get('content-length') || 0) || spec.approxBytes;
  const body = response.body;
  let bytes: Uint8Array;

  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        received += value.byteLength;
        onDownloadProgress?.(received, Math.max(contentLength, received), false);
      }
    }
    bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } else {
    const buf = await response.arrayBuffer();
    bytes = new Uint8Array(buf);
    onDownloadProgress?.(bytes.byteLength, bytes.byteLength, false);
  }

  if (cache) {
    try {
      const storeBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const cacheRes = new Response(storeBuffer as ArrayBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(bytes.byteLength),
        },
      });
      await cache.put(spec.url, cacheRes);
    } catch {
      // Cache quota or private browsing; model buffer still works for this session.
    }
  }

  return bytes;
}

async function getImageSegmenter(
  modelKey: Exclude<AiModelKey, 'magic_touch'>,
  onByteProgress?: (loaded: number, total: number, fromCache: boolean) => void
): Promise<import('@mediapipe/tasks-vision').ImageSegmenter> {
  const existing = imageSegmenterPromises.get(modelKey);
  if (existing) {
    onByteProgress?.(
      AI_MODEL_SPECS[modelKey].approxBytes,
      AI_MODEL_SPECS[modelKey].approxBytes,
      true
    );
    return existing;
  }

  const pending = (async () => {
    const [vision, fileset, modelBuffer] = await Promise.all([
      getVisionModule(),
      getWasmFileset(),
      fetchModelBufferWithProgress(modelKey, onByteProgress),
    ]);

    const createWithDelegate = async (delegate: 'GPU' | 'CPU') =>
      runWithQuietTfliteLogs(() =>
        vision.ImageSegmenter.createFromOptions(fileset as Parameters<typeof vision.ImageSegmenter.createFromOptions>[0], {
          baseOptions: {
            modelAssetBuffer: new Uint8Array(modelBuffer),
            delegate,
          },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        })
      );

    try {
      return await createWithDelegate('GPU');
    } catch {
      return await createWithDelegate('CPU');
    }
  })().catch((err) => {
    imageSegmenterPromises.delete(modelKey);
    throw err;
  });

  imageSegmenterPromises.set(modelKey, pending);
  return pending;
}

async function getMagicTouchSegmenter(
  onByteProgress?: (loaded: number, total: number, fromCache: boolean) => void
): Promise<import('@mediapipe/tasks-vision').InteractiveSegmenterLegacy> {
  if (magicTouchPromise) {
    onByteProgress?.(
      AI_MODEL_SPECS.magic_touch.approxBytes,
      AI_MODEL_SPECS.magic_touch.approxBytes,
      true
    );
    return magicTouchPromise;
  }

  magicTouchPromise = (async () => {
    const [vision, fileset, modelBuffer] = await Promise.all([
      getVisionModule(),
      getWasmFileset(),
      fetchModelBufferWithProgress('magic_touch', onByteProgress),
    ]);

    const createWithDelegate = async (delegate: 'GPU' | 'CPU') =>
      runWithQuietTfliteLogs(() =>
        vision.InteractiveSegmenterLegacy.createFromOptions(
          fileset as Parameters<typeof vision.InteractiveSegmenterLegacy.createFromOptions>[0],
          {
            baseOptions: {
              modelAssetBuffer: new Uint8Array(modelBuffer),
              delegate,
            },
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          }
        )
      );

    try {
      return await createWithDelegate('GPU');
    } catch {
      return await createWithDelegate('CPU');
    }
  })().catch((err) => {
    magicTouchPromise = null;
    throw err;
  });

  return magicTouchPromise;
}

export function releaseAiMaskModels(): void {
  imageSegmenterPromises.forEach((p) => {
    p.then((seg) => {
      try {
        seg.close();
      } catch {
        // ignore close failure
      }
    }).catch(() => {});
  });
  imageSegmenterPromises.clear();
  if (magicTouchPromise) {
    magicTouchPromise
      .then((seg) => {
        try {
          seg.close();
        } catch {
          // ignore close failure
        }
      })
      .catch(() => {});
    magicTouchPromise = null;
  }
}

// =========================================================================
// IMAGE DOWNSCALING & MASK RESAMPLING / EDGE-AWARE REFINEMENT
// =========================================================================

function prepareInferenceCanvas(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number
): { canvas: HTMLCanvasElement; width: number; height: number } {
  const safeW = Math.max(1, Math.round(sourceWidth));
  const safeH = Math.max(1, Math.round(sourceHeight));
  const scale = Math.min(1, MAX_INFERENCE_EDGE / Math.max(safeW, safeH));
  const w = Math.max(64, Math.round(safeW * scale));
  const h = Math.max(64, Math.round(safeH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not initialize canvas for AI segmentation.');
  ctx.drawImage(source, 0, 0, w, h);
  return { canvas, width: w, height: h };
}

function getGuideImageData(
  sourceCanvas: HTMLCanvasElement,
  gridW: number,
  gridH: number
): Uint8ClampedArray {
  const guideCanvas = document.createElement('canvas');
  guideCanvas.width = gridW;
  guideCanvas.height = gridH;
  const ctx = guideCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return new Uint8ClampedArray(gridW * gridH * 4);
  }
  ctx.drawImage(sourceCanvas, 0, 0, gridW, gridH);
  return ctx.getImageData(0, 0, gridW, gridH).data;
}

function resampleFloatMaskToGrid(
  src: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Float32Array {
  const out = new Float32Array(dstW * dstH);
  if (srcW <= 0 || srcH <= 0 || src.length === 0) return out;
  for (let y = 0; y < dstH; y++) {
    const sy = ((y + 0.5) / dstH) * srcH - 0.5;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, sy - y0));
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const outRow = y * dstW;
    for (let x = 0; x < dstW; x++) {
      const sx = ((x + 0.5) / dstW) * srcW - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, sx - x0));
      const v00 = src[row0 + x0];
      const v10 = src[row0 + x1];
      const v01 = src[row1 + x0];
      const v11 = src[row1 + x1];
      const top = v00 + (v10 - v00) * fx;
      const bot = v01 + (v11 - v01) * fx;
      out[outRow + x] = Math.max(0, Math.min(1, top + (bot - top) * fy));
    }
  }
  return out;
}

/**
 * Edge-aware joint-bilateral refinement against the downscaled photo RGB guide
 * so segmentation boundaries snap cleanly to subject/sky silhouettes without halos.
 */
export function guidedRefineMask(
  prob: Float32Array,
  guideRgba: Uint8ClampedArray,
  width: number,
  height: number,
  radius = 3,
  rangeSigma = 22
): Uint8Array {
  const total = width * height;
  const out = new Uint8Array(total);
  if (total === 0) return out;

  const invTwoSigmaR2 = 1 / (2 * rangeSigma * rangeSigma);
  const invTwoSigmaS2 = 1 / (2 * Math.max(1, radius * 0.85) * Math.max(1, radius * 0.85));

  for (let y = 0; y < height; y++) {
    const yMin = Math.max(0, y - radius);
    const yMax = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const p = prob[idx];
      // Interior flat zones stay untouched for speed and zero haloing.
      if (p <= 0.004) {
        out[idx] = 0;
        continue;
      }
      if (p >= 0.996) {
        let nearEdge = false;
        if (x > 0 && prob[idx - 1] < 0.98) nearEdge = true;
        else if (x + 1 < width && prob[idx + 1] < 0.98) nearEdge = true;
        else if (y > 0 && prob[idx - width] < 0.98) nearEdge = true;
        else if (y + 1 < height && prob[idx + width] < 0.98) nearEdge = true;
        if (!nearEdge) {
          out[idx] = 255;
          continue;
        }
      }

      const gi = idx * 4;
      const r0 = guideRgba[gi];
      const g0 = guideRgba[gi + 1];
      const b0 = guideRgba[gi + 2];

      let sumW = 0;
      let sumVal = 0;
      const xMin = Math.max(0, x - radius);
      const xMax = Math.min(width - 1, x + radius);

      for (let ny = yMin; ny <= yMax; ny++) {
        const dy = ny - y;
        const nRow = ny * width;
        for (let nx = xMin; nx <= xMax; nx++) {
          const dx = nx - x;
          const nIdx = nRow + nx;
          const ngi = nIdx * 4;
          const dr = guideRgba[ngi] - r0;
          const dg = guideRgba[ngi + 1] - g0;
          const db = guideRgba[ngi + 2] - b0;
          const colorDist2 = dr * dr + dg * dg + db * db;
          const spaceDist2 = dx * dx + dy * dy;
          const w = Math.exp(-colorDist2 * invTwoSigmaR2 - spaceDist2 * invTwoSigmaS2);
          sumW += w;
          sumVal += w * prob[nIdx];
        }
      }

      const refined = sumW > 0 ? sumVal / sumW : p;
      // Mild edge S-contrast to remove soft matte fringes while keeping natural hair anti-aliasing
      const sharpened = Math.max(0, Math.min(1, (refined - 0.5) * 1.18 + 0.5));
      out[idx] = Math.round(sharpened * 255);
    }
  }
  return out;
}

// Separable multi-pass box blur (approximates Gaussian cleanly in O(W*H))
function separableBoxBlurFloat(
  src: Float32Array,
  width: number,
  height: number,
  radius: number,
  passes = 2
): Float32Array {
  const r = Math.max(0, Math.round(radius));
  if (r <= 0) return new Float32Array(src);
  const curr = new Float32Array(src);
  const temp = new Float32Array(width * height);
  const win = r * 2 + 1;

  for (let p = 0; p < passes; p++) {
    // Horizontal
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let acc = 0;
      for (let k = -r; k <= r; k++) {
        const cx = Math.max(0, Math.min(width - 1, k));
        acc += curr[row + cx];
      }
      temp[row] = acc / win;
      for (let x = 1; x < width; x++) {
        const addX = Math.min(width - 1, x + r);
        const remX = Math.max(0, x - r - 1);
        acc += curr[row + addX] - curr[row + remX];
        temp[row + x] = acc / win;
      }
    }
    // Vertical
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) {
        const cy = Math.max(0, Math.min(height - 1, k));
        acc += temp[cy * width + x];
      }
      curr[x] = acc / win;
      for (let y = 1; y < height; y++) {
        const addY = Math.min(height - 1, y + r);
        const remY = Math.max(0, y - r - 1);
        acc += temp[addY * width + x] - temp[remY * width + x];
        curr[y * width + x] = acc / win;
      }
    }
  }
  return curr;
}

/**
 * Recompute display `maskData` from `baseData` applying Smooth Edges, Feather, and Invert.
 */
export function applyAiMaskRefinement(
  baseData: Uint8Array,
  width: number,
  height: number,
  feather: number,
  smoothEdges: number,
  invert: boolean
): Uint8Array {
  const total = width * height;
  if (total === 0 || baseData.length === 0) return new Uint8Array(0);

  let work: Float32Array = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    work[i] = (baseData[i] ?? 0) / 255;
  }

  const smoothVal = Math.max(0, Math.min(100, Number(smoothEdges) || 0));
  if (smoothVal > 0) {
    const smoothRadius = Math.max(1, Math.round((smoothVal / 100) * 6));
    const smoothed = separableBoxBlurFloat(work, width, height, smoothRadius, 2);
    // Re-tighten threshold slightly so edges round smoothly without washing out opacity
    const gain = 1 + (smoothVal / 100) * 1.4;
    for (let i = 0; i < total; i++) {
      const s = Math.max(0, Math.min(1, (smoothed[i] - 0.5) * gain + 0.5));
      work[i] = s;
    }
  }

  const featherVal = Math.max(0, Math.min(100, Number(feather) || 0));
  if (featherVal > 0) {
    const featherRadius = Math.max(1, Math.round((featherVal / 100) * 14));
    work = separableBoxBlurFloat(work, width, height, featherRadius, 2);
  }

  const out = new Uint8Array(total);
  if (invert) {
    for (let i = 0; i < total; i++) {
      out[i] = Math.round((1 - Math.max(0, Math.min(1, work[i]))) * 255);
    }
  } else {
    for (let i = 0; i < total; i++) {
      out[i] = Math.round(Math.max(0, Math.min(1, work[i])) * 255);
    }
  }
  return out;
}

// =========================================================================
// CONNECTED COMPONENT PERSON SPLITTING (FOR MULTI-PERSON AI MASK)
// =========================================================================

export function splitPeopleComponents(
  baseData: Uint8Array,
  width: number,
  height: number
): { personLabels: Uint8Array; personCount: number } {
  const total = width * height;
  const labels = new Uint8Array(total);
  if (total === 0) return { personLabels: labels, personCount: 0 };

  // Build coarse dilated binary occupancy so slightly separated head/arms belonging
  // to the same person merge into one person cluster.
  const binary = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    binary[i] = baseData[i] >= 90 ? 1 : 0;
  }

  const closed = new Uint8Array(total);
  const closeR = Math.max(2, Math.round(Math.max(width, height) * 0.012));
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - closeR);
    const y1 = Math.min(height - 1, y + closeR);
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (binary[idx]) {
        closed[idx] = 1;
        continue;
      }
      const x0 = Math.max(0, x - closeR);
      const x1 = Math.min(width - 1, x + closeR);
      let found = 0;
      for (let ny = y0; ny <= y1 && !found; ny += 2) {
        const row = ny * width;
        for (let nx = x0; nx <= x1; nx += 2) {
          if (binary[row + nx]) {
            found = 1;
            break;
          }
        }
      }
      closed[idx] = found;
    }
  }

  const rawComp = new Int32Array(total);
  const queue = new Int32Array(total);
  interface CompStats {
    id: number;
    area: number;
    sumX: number;
  }
  const comps: CompStats[] = [];
  let nextComp = 1;

  for (let start = 0; start < total; start++) {
    if (!closed[start] || rawComp[start] !== 0) continue;
    const compId = nextComp++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    rawComp[start] = compId;
    let area = 0;
    let sumX = 0;

    while (head < tail) {
      const idx = queue[head++];
      if (binary[idx]) {
        area++;
        sumX += idx % width;
      }
      const x = idx % width;
      const y = (idx / width) | 0;
      if (x > 0) {
        const n = idx - 1;
        if (closed[n] && rawComp[n] === 0) {
          rawComp[n] = compId;
          queue[tail++] = n;
        }
      }
      if (x + 1 < width) {
        const n = idx + 1;
        if (closed[n] && rawComp[n] === 0) {
          rawComp[n] = compId;
          queue[tail++] = n;
        }
      }
      if (y > 0) {
        const n = idx - width;
        if (closed[n] && rawComp[n] === 0) {
          rawComp[n] = compId;
          queue[tail++] = n;
        }
      }
      if (y + 1 < height) {
        const n = idx + width;
        if (closed[n] && rawComp[n] === 0) {
          rawComp[n] = compId;
          queue[tail++] = n;
        }
      }
    }

    if (area >= Math.max(16, Math.round(total * 0.005))) {
      comps.push({ id: compId, area, sumX });
    }
  }

  if (comps.length === 0) {
    return { personLabels: labels, personCount: 0 };
  }

  // Sort left-to-right by horizontal centroid so "Person 1" is leftmost, etc.
  comps.sort((a, b) => a.sumX / Math.max(1, a.area) - b.sumX / Math.max(1, b.area));
  const maxPeople = Math.min(12, comps.length);
  const remap = new Map<number, number>();
  for (let i = 0; i < maxPeople; i++) {
    remap.set(comps[i].id, i + 1);
  }

  for (let i = 0; i < total; i++) {
    if (baseData[i] < 18) continue;
    const mapped = remap.get(rawComp[i]);
    if (mapped) {
      labels[i] = mapped;
    }
  }

  return { personLabels: labels, personCount: maxPeople };
}

export function extractPersonBaseData(
  fullPeopleMask: Uint8Array,
  personLabels: Uint8Array | undefined,
  personIndex: number
): Uint8Array {
  if (!personLabels || personIndex <= 0) {
    return new Uint8Array(fullPeopleMask);
  }
  const out = new Uint8Array(fullPeopleMask.length);
  for (let i = 0; i < out.length; i++) {
    out[i] = personLabels[i] === personIndex ? fullPeopleMask[i] : 0;
  }
  return out;
}

// =========================================================================
// SKY GEODESIC SEGMENTATION (COMBINED WITH SUBJECT/OBJECT FOREGROUND EXCLUSION)
// =========================================================================

function computeSkyProbability(
  guideRgba: Uint8ClampedArray,
  foregroundProb: Float32Array,
  width: number,
  height: number
): Float32Array {
  const total = width * height;
  const prob = new Float32Array(total);
  if (total === 0) return prob;

  // Estimate per-pixel sky prior (brightness + smooth local gradient + sky chromaticity + upper bias)
  const prior = new Float32Array(total);
  const edgeStrength = new Float32Array(total);

  for (let y = 0; y < height; y++) {
    const ny = y / Math.max(1, height - 1);
    const heightPrior = ny < 0.68 ? 1.0 - ny * 0.45 : Math.max(0.05, 1.0 - (ny - 0.68) * 2.5);
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const fg = foregroundProb[idx];
      if (fg > 0.55) {
        prior[idx] = 0;
        edgeStrength[idx] = 1;
        continue;
      }
      const gi = idx * 4;
      const r = guideRgba[gi];
      const g = guideRgba[gi + 1];
      const b = guideRgba[gi + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

      // Local gradient magnitude
      let grad = 0;
      if (x + 1 < width) {
        const n = gi + 4;
        grad = Math.max(
          grad,
          Math.abs(guideRgba[n] - r) +
            Math.abs(guideRgba[n + 1] - g) +
            Math.abs(guideRgba[n + 2] - b)
        );
      }
      if (y + 1 < height) {
        const n = gi + width * 4;
        grad = Math.max(
          grad,
          Math.abs(guideRgba[n] - r) +
            Math.abs(guideRgba[n + 1] - g) +
            Math.abs(guideRgba[n + 2] - b)
        );
      }
      const normGrad = grad / 765;
      edgeStrength[idx] = normGrad;

      // Sky color affinity: clear blue, bright overcast cloud, or warm sunset gradient
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chroma = (maxC - minC) / 255;
      const isBlueSky = b >= r - 6 && b >= g - 16 && lum > 0.22;
      const isOvercastCloud = chroma < 0.22 && lum > 0.48;
      const isSunset = r > b + 12 && lum > 0.34 && ny < 0.6;
      const smoothBonus = Math.max(0, 1 - normGrad * 9);

      let colorScore = 0;
      if (isBlueSky) {
        colorScore = 0.68 + Math.min(0.32, Math.max(0, (b - r) / 140));
      } else if (isOvercastCloud) {
        colorScore = 0.55 + Math.min(0.35, (lum - 0.45) * 0.9);
      } else if (isSunset) {
        colorScore = 0.62;
      }

      const rawScore = colorScore * (0.45 + 0.55 * smoothBonus) * heightPrior * (1 - fg);
      prior[idx] = Math.max(0, Math.min(1, rawScore));
    }
  }

  // BFS region grow from strong top-band sky seeds along smooth luminance/color edges
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const seedRows = Math.max(2, Math.floor(height * 0.22));
  for (let y = 0; y < seedRows; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const threshold = y < 4 ? 0.38 : 0.54;
      if (prior[idx] >= threshold && foregroundProb[idx] < 0.35) {
        visited[idx] = 1;
        prob[idx] = Math.min(1, prior[idx] + 0.28);
        queue[tail++] = idx;
      }
    }
  }

  if (tail === 0) {
    return prob;
  }

  const dirs = [-1, 1, -width, width];
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx / width) | 0;
    const gi = idx * 4;
    const r0 = guideRgba[gi];
    const g0 = guideRgba[gi + 1];
    const b0 = guideRgba[gi + 2];

    for (let d = 0; d < 4; d++) {
      if (d === 0 && x === 0) continue;
      if (d === 1 && x + 1 >= width) continue;
      if (d === 2 && y === 0) continue;
      if (d === 3 && y + 1 >= height) continue;

      const nIdx = idx + dirs[d];
      if (visited[nIdx]) continue;
      if (foregroundProb[nIdx] > 0.5) continue;

      const ngi = nIdx * 4;
      const dr = Math.abs(guideRgba[ngi] - r0);
      const dg = Math.abs(guideRgba[ngi + 1] - g0);
      const db = Math.abs(guideRgba[ngi + 2] - b0);
      const stepDiff = (dr + dg + db) / 765;

      if (stepDiff < 0.085 && (prior[nIdx] > 0.22 || stepDiff < 0.032)) {
        visited[nIdx] = 1;
        const pVal = Math.max(0.45, Math.min(1, prior[nIdx] * 1.15 + (0.04 - stepDiff) * 3));
        prob[nIdx] = pVal;
        queue[tail++] = nIdx;
      }
    }
  }

  return prob;
}

// =========================================================================
// MAIN SEGMENTATION ENTRYPOINTS
// =========================================================================

function extractSegmenterConfidenceByLabels(
  segmenter: import('@mediapipe/tasks-vision').ImageSegmenter,
  result: import('@mediapipe/tasks-vision').ImageSegmenterResult,
  targetLabels: string[],
  invertBackgroundFallback = false
): { data: Float32Array; width: number; height: number } | null {
  const masks = result.confidenceMasks;
  if (!masks || masks.length === 0) return null;

  const labels = typeof segmenter.getLabels === 'function' ? segmenter.getLabels() : [];
  const lowerLabels = labels.map((l) => String(l || '').toLowerCase().trim());

  const firstMask = masks[0];
  const mw = firstMask.width;
  const mh = firstMask.height;
  if (mw <= 0 || mh <= 0) return null;

  const combined = new Float32Array(mw * mh);
  let matchedAny = false;

  for (let i = 0; i < masks.length; i++) {
    const lbl = lowerLabels[i] || '';
    if (targetLabels.includes(lbl)) {
      const arr = masks[i].getAsFloat32Array();
      for (let p = 0; p < combined.length; p++) {
        combined[p] = Math.min(1, combined[p] + arr[p]);
      }
      matchedAny = true;
    }
  }

  if (!matchedAny) {
    if (invertBackgroundFallback && masks.length >= 1) {
      // Class 0 is background in DeepLabV3 / Selfie Multiclass; compute 1 - background
      const bgIndex = lowerLabels.indexOf('background');
      const useIdx = bgIndex >= 0 ? bgIndex : 0;
      const arr = masks[useIdx].getAsFloat32Array();
      for (let p = 0; p < combined.length; p++) {
        combined[p] = Math.max(0, Math.min(1, 1 - arr[p]));
      }
      matchedAny = true;
    } else if (masks.length === 1) {
      combined.set(masks[0].getAsFloat32Array());
      matchedAny = true;
    } else if (masks.length >= 2) {
      combined.set(masks[1].getAsFloat32Array());
      matchedAny = true;
    }
  }

  return matchedAny ? { data: combined, width: mw, height: mh } : null;
}

export interface GeneratedAiMaskResult {
  baseData: Uint8Array;
  maskData: Uint8Array;
  maskWidth: number;
  maskHeight: number;
  personLabels?: Uint8Array;
  personCount?: number;
  warning?: string;
}

export async function generateAiMaskForPhoto(options: {
  source: CanvasImageSource;
  sourceWidth: number;
  sourceHeight: number;
  type: AiMaskType;
  tapPoint?: { x: number; y: number };
  onProgress?: (progress: AiModelProgress) => void;
}): Promise<GeneratedAiMaskResult> {
  const { source, sourceWidth, sourceHeight, type, tapPoint, onProgress } = options;

  const { maskWidth, maskHeight } = computeAiMaskGridSize(sourceWidth, sourceHeight);
  const { canvas } = prepareInferenceCanvas(source, sourceWidth, sourceHeight);
  const guideRgba = getGuideImageData(canvas, maskWidth, maskHeight);

  const requiredKeys = getRequiredModelsForAiType(type);
  const cachedAll = await areAiModelsCached(type);
  const totalApprox = requiredKeys.reduce((acc, k) => acc + AI_MODEL_SPECS[k].approxBytes, 0);
  const loadedByKey = new Map<AiModelKey, number>();

  onProgress?.({
    phase: cachedAll ? 'initializing' : 'downloading',
    label: cachedAll
      ? 'Preparing on-device AI model…'
      : 'Downloading AI model, first time only',
    pct: cachedAll ? 60 : 2,
    firstTimeDownload: !cachedAll,
  });

  const makeByteReporter = (key: AiModelKey) => (loaded: number, _total: number, fromCache: boolean) => {
    if (fromCache) {
      loadedByKey.set(key, AI_MODEL_SPECS[key].approxBytes);
    } else {
      loadedByKey.set(key, loaded);
    }
    let sum = 0;
    loadedByKey.forEach((v) => {
      sum += v;
    });
    const pct = Math.max(3, Math.min(92, Math.round((sum / Math.max(1, totalApprox)) * 90)));
    onProgress?.({
      phase: cachedAll ? 'initializing' : 'downloading',
      label: cachedAll
        ? 'Preparing on-device AI model…'
        : 'Downloading AI model, first time only',
      pct,
      firstTimeDownload: !cachedAll,
    });
  };

  let rawProb: Float32Array = new Float32Array(maskWidth * maskHeight);
  let warning: string | undefined;
  let personLabels: Uint8Array | undefined;
  let personCount: number | undefined;

  if (type === 'ai_tap') {
    const seg = await getMagicTouchSegmenter(makeByteReporter('magic_touch'));
    onProgress?.({
      phase: 'segmenting',
      label: 'Selecting object on device…',
      pct: 95,
      firstTimeDownload: !cachedAll,
    });
    const pt = {
      x: Math.max(0.005, Math.min(0.995, tapPoint?.x ?? 0.5)),
      y: Math.max(0.005, Math.min(0.995, tapPoint?.y ?? 0.5)),
    };
    const res = runSyncWithQuietTfliteLogs(() => seg.segment(canvas, { keypoint: pt }));
    try {
      const masks = res.confidenceMasks || [];
      if (masks.length > 0) {
        const chosen = masks.length >= 2 ? masks[1] : masks[0];
        rawProb = resampleFloatMaskToGrid(
          chosen.getAsFloat32Array(),
          chosen.width,
          chosen.height,
          maskWidth,
          maskHeight
        );
      }
    } finally {
      res.close();
    }
  } else if (type === 'ai_skin') {
    const seg = await getImageSegmenter('selfie_multiclass', makeByteReporter('selfie_multiclass'));
    onProgress?.({
      phase: 'segmenting',
      label: 'Detecting skin on device…',
      pct: 95,
      firstTimeDownload: !cachedAll,
    });
    const res = runSyncWithQuietTfliteLogs(() => seg.segment(canvas));
    try {
      const extracted = extractSegmenterConfidenceByLabels(
        seg,
        res,
        ['body-skin', 'face-skin', 'body_skin', 'face_skin'],
        false
      );
      if (extracted) {
        rawProb = resampleFloatMaskToGrid(
          extracted.data,
          extracted.width,
          extracted.height,
          maskWidth,
          maskHeight
        );
      } else if (res.confidenceMasks && res.confidenceMasks.length >= 4) {
        // Fallback standard selfie_multiclass indices 2 = body-skin, 3 = face-skin
        const body = res.confidenceMasks[2];
        const face = res.confidenceMasks[3];
        const bArr = body.getAsFloat32Array();
        const fArr = face.getAsFloat32Array();
        const comb = new Float32Array(bArr.length);
        for (let i = 0; i < comb.length; i++) {
          comb[i] = Math.min(1, bArr[i] + fArr[i]);
        }
        rawProb = resampleFloatMaskToGrid(comb, body.width, body.height, maskWidth, maskHeight);
      }
    } finally {
      res.close();
    }
  } else {
    // Load selfie + deeplab_v3 for Subject / Background / People / Sky
    const [selfieSeg, deeplabSeg] = await Promise.all([
      getImageSegmenter('selfie', makeByteReporter('selfie')),
      getImageSegmenter('deeplab_v3', makeByteReporter('deeplab_v3')),
    ]);

    onProgress?.({
      phase: 'segmenting',
      label: `Analyzing ${AI_MASK_LABELS[type].toLowerCase()} on device…`,
      pct: 95,
      firstTimeDownload: !cachedAll,
    });

    let selfieProb: Float32Array = new Float32Array(maskWidth * maskHeight);
    let deeplabFgProb: Float32Array = new Float32Array(maskWidth * maskHeight);
    let deeplabPersonProb: Float32Array = new Float32Array(maskWidth * maskHeight);

    const selfieRes = runSyncWithQuietTfliteLogs(() => selfieSeg.segment(canvas));
    try {
      const ex = extractSegmenterConfidenceByLabels(
        selfieSeg,
        selfieRes,
        ['person', 'selfie', 'foreground'],
        false
      );
      if (ex) {
        selfieProb = resampleFloatMaskToGrid(
          ex.data,
          ex.width,
          ex.height,
          maskWidth,
          maskHeight
        );
      }
    } finally {
      selfieRes.close();
    }

    const deeplabRes = runSyncWithQuietTfliteLogs(() => deeplabSeg.segment(canvas));
    try {
      const fgEx = extractSegmenterConfidenceByLabels(deeplabSeg, deeplabRes, ['__all_fg__'], true);
      if (fgEx) {
        deeplabFgProb = resampleFloatMaskToGrid(
          fgEx.data,
          fgEx.width,
          fgEx.height,
          maskWidth,
          maskHeight
        );
      }
      const pEx = extractSegmenterConfidenceByLabels(deeplabSeg, deeplabRes, ['person'], false);
      if (pEx) {
        deeplabPersonProb = resampleFloatMaskToGrid(
          pEx.data,
          pEx.width,
          pEx.height,
          maskWidth,
          maskHeight
        );
      }
    } finally {
      deeplabRes.close();
    }

    if (type === 'ai_people') {
      let personArea = 0;
      for (let i = 0; i < rawProb.length; i++) {
        // Combine Selfie foreground with DeepLab person confidence when person is detected
        const dlP = deeplabPersonProb[i];
        const sfP = selfieProb[i];
        const fused = dlP > 0.2 ? Math.max(sfP * 0.85, dlP) : sfP * 0.72 + dlP * 0.28;
        rawProb[i] = fused;
        if (fused > 0.5) personArea++;
      }
      if (personArea < rawProb.length * 0.004) {
        warning = 'No people detected cleanly in this photo. Try Add brush or Tap to Select.';
      }
    } else if (type === 'ai_sky') {
      const combinedFg = new Float32Array(maskWidth * maskHeight);
      for (let i = 0; i < combinedFg.length; i++) {
        combinedFg[i] = Math.max(selfieProb[i], deeplabFgProb[i]);
      }
      rawProb = computeSkyProbability(guideRgba, combinedFg, maskWidth, maskHeight);
      let skyCount = 0;
      for (let i = 0; i < rawProb.length; i++) {
        if (rawProb[i] > 0.45) skyCount++;
      }
      if (skyCount < rawProb.length * 0.008) {
        warning = 'No clear sky region was detected. Try Add brush to refine manually.';
      }
    } else {
      // Subject or Background
      let fgArea = 0;
      for (let i = 0; i < rawProb.length; i++) {
        const v = Math.max(selfieProb[i] * 0.92, deeplabFgProb[i]);
        rawProb[i] = v;
        if (v > 0.45) fgArea++;
      }
      // If neither person nor COCO object class triggered, auto-select center object with magic_touch fallback
      if (fgArea < rawProb.length * 0.015) {
        try {
          const mtSeg = await getMagicTouchSegmenter();
          const mtRes = runSyncWithQuietTfliteLogs(() =>
            mtSeg.segment(canvas, { keypoint: { x: 0.5, y: 0.5 } })
          );
          try {
            const mtMasks = mtRes.confidenceMasks || [];
            if (mtMasks.length > 0) {
              const chosen = mtMasks.length >= 2 ? mtMasks[1] : mtMasks[0];
              rawProb = resampleFloatMaskToGrid(
                chosen.getAsFloat32Array(),
                chosen.width,
                chosen.height,
                maskWidth,
                maskHeight
              );
            }
          } finally {
            mtRes.close();
          }
        } catch {
          // Keep original rawProb if fallback unavailable offline
        }
      }
      if (type === 'ai_background') {
        for (let i = 0; i < rawProb.length; i++) {
          rawProb[i] = 1 - rawProb[i];
        }
      }
    }
  }

  let baseData = guidedRefineMask(rawProb, guideRgba, maskWidth, maskHeight, 3, 22);

  if (type === 'ai_skin') {
    let skinCount = 0;
    for (let i = 0; i < baseData.length; i++) {
      if (baseData[i] > 110) skinCount++;
    }
    if (skinCount < baseData.length * 0.002) {
      warning = 'No skin region detected cleanly in this photo.';
    }
  }

  if (type === 'ai_people') {
    const split = splitPeopleComponents(baseData, maskWidth, maskHeight);
    personLabels = split.personLabels;
    personCount = split.personCount;
  }

  const maskData = applyAiMaskRefinement(baseData, maskWidth, maskHeight, 10, 12, false);

  onProgress?.({
    phase: 'segmenting',
    label: 'Selection ready',
    pct: 100,
    firstTimeDownload: !cachedAll,
  });

  return {
    baseData,
    maskData,
    maskWidth,
    maskHeight,
    personLabels,
    personCount,
    warning,
  };
}

// =========================================================================
// RASTER MASK COMBINING (ADD / SUBTRACT / INTERSECT WITH ANY MASK)
// =========================================================================

export function combineMasksToGrid(
  target: MaskItem,
  other: MaskItem,
  op: MaskCombineOp,
  aspect: number
): {
  maskWidth: number;
  maskHeight: number;
  baseData: Uint8Array;
  maskData: Uint8Array;
} {
  const maskUtils = window.VseMaskUtils;
  const targetW =
    'maskWidth' in target && target.maskWidth > 0 ? target.maskWidth : MAX_MASK_GRID_EDGE;
  const targetH =
    'maskHeight' in target && target.maskHeight > 0
      ? target.maskHeight
      : Math.max(64, Math.round(MAX_MASK_GRID_EDGE / Math.max(0.25, aspect || 1)));

  const outBase = new Uint8Array(targetW * targetH);
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : targetW / Math.max(1, targetH);

  for (let y = 0; y < targetH; y++) {
    const v = (y + 0.5) / targetH;
    const row = y * targetW;
    for (let x = 0; x < targetW; x++) {
      const u = (x + 0.5) / targetW;
      const a = Math.max(0, Math.min(1, maskUtils.computeMaskWeightJs(u, v, safeAspect, target)));
      const b = Math.max(0, Math.min(1, maskUtils.computeMaskWeightJs(u, v, safeAspect, other)));
      let combined = a;
      if (op === 'add') {
        combined = Math.max(a, b);
      } else if (op === 'subtract') {
        combined = Math.max(0, a * (1 - b));
      } else if (op === 'intersect') {
        combined = Math.min(a, b);
      }
      outBase[row + x] = Math.round(Math.max(0, Math.min(1, combined)) * 255);
    }
  }

  return {
    maskWidth: targetW,
    maskHeight: targetH,
    baseData: outBase,
    maskData: new Uint8Array(outBase),
  };
}

// =========================================================================
// COMPACT PACKBITS-STYLE RLE BASE64 ENCODING FOR BACKUP / DRIVE SYNC
// =========================================================================

export function encodeMaskBytesCompact(bytes: Uint8Array): string {
  // PackBits RLE encoding -> Uint8Array -> base64 string with "rle:" prefix
  const out: number[] = [];
  let i = 0;
  const n = bytes.length;
  while (i < n) {
    // Check for run of >= 3 identical bytes
    let runLen = 1;
    while (i + runLen < n && runLen < 128 && bytes[i + runLen] === bytes[i]) {
      runLen++;
    }
    if (runLen >= 3) {
      out.push(257 - runLen); // 129..255 represents count = 257 - header (2..128)
      out.push(bytes[i]);
      i += runLen;
    } else {
      const litStart = i;
      let litLen = 0;
      while (i < n && litLen < 128) {
        if (i + 2 < n && bytes[i] === bytes[i + 1] && bytes[i] === bytes[i + 2]) {
          break;
        }
        i++;
        litLen++;
      }
      out.push(litLen - 1); // 0..127 represents literal count = header + 1 (1..128)
      for (let j = 0; j < litLen; j++) {
        out.push(bytes[litStart + j]);
      }
    }
  }

  const packed = new Uint8Array(out);
  let binary = '';
  const chunk = 0x8000;
  for (let p = 0; p < packed.length; p += chunk) {
    binary += String.fromCharCode(...packed.subarray(p, p + chunk));
  }
  return `rle:${btoa(binary)}`;
}

export function decodeMaskBytesCompact(raw: unknown, expectedLength: number): Uint8Array | null {
  if (raw instanceof Uint8Array) {
    if (expectedLength <= 0 || raw.length === expectedLength) return new Uint8Array(raw);
    const out = new Uint8Array(expectedLength);
    out.set(raw.subarray(0, expectedLength));
    return out;
  }
  if (Array.isArray(raw)) {
    const len = expectedLength > 0 ? expectedLength : raw.length;
    const out = new Uint8Array(len);
    for (let i = 0; i < Math.min(len, raw.length); i++) {
      out[i] = Math.max(0, Math.min(255, Number(raw[i]) || 0));
    }
    return out;
  }
  if (typeof raw === 'string' && raw.startsWith('rle:')) {
    try {
      const bin = atob(raw.slice(4));
      const packed = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        packed[i] = bin.charCodeAt(i);
      }
      const out: number[] = [];
      let p = 0;
      while (p < packed.length) {
        const hdr = packed[p++];
        if (hdr <= 127) {
          const count = hdr + 1;
          for (let j = 0; j < count && p < packed.length; j++) {
            out.push(packed[p++]);
          }
        } else {
          const count = 257 - hdr;
          const val = p < packed.length ? packed[p++] : 0;
          for (let j = 0; j < count; j++) {
            out.push(val);
          }
        }
      }
      const targetLen = expectedLength > 0 ? expectedLength : out.length;
      const result = new Uint8Array(targetLen);
      for (let i = 0; i < Math.min(targetLen, out.length); i++) {
        result[i] = out[i];
      }
      return result;
    } catch {
      return null;
    }
  }
  return null;
}
