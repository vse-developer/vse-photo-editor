import {
  DEFAULT_LIP_COLOR_HEX,
  DEFAULT_PREVIEW_REFERENCE_EDGE,
  RETOUCH_MASK_DIM,
  isRetouchActive,
  isRetouchSlidersActive,
  sanitizeHexColor,
  sanitizeRetouchSliders,
  sanitizeRetouchState,
} from './editState';
import { AI_MODEL_CACHE_NAME } from './aiMasking';
import { runSyncWithQuietTfliteLogs, runWithQuietTfliteLogs } from './mediapipeQuiet';
import { spotUtils } from './index';
import type { RetouchSliders, RetouchState, SpotItem } from '../types/editor';

export { isRetouchActive };

const MEDIAPIPE_WASM_BASE = './vendor/mediapipe/wasm';
export const FACE_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';
export const FACE_LANDMARKER_APPROX_BYTES = 3758592;
const MAX_FACE_DETECT_EDGE = 896;

export interface RetouchModelProgress {
  phase: 'checking' | 'downloading' | 'initializing' | 'detecting';
  label: string;
  pct: number;
  firstTimeDownload: boolean;
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Strictly ephemeral per-session detected face representation held ONLY in memory.
 * Never persisted to IndexedDB, localStorage, backups, or Google Drive.
 */
export interface EphemeralDetectedFace {
  index: number;
  landmarks: Point2D[];
  box: { x: number; y: number; width: number; height: number };
  thumbnailUrl: string;
}

export interface DetectFacesResult {
  faces: EphemeralDetectedFace[];
  modelFailed?: string;
}

export interface RetouchProcessOptions {
  cacheKey?: string | null;
  detailRadiusScale?: number;
  fastPreview?: boolean;
  tileRect?: [number, number, number, number];
  fullWidth?: number;
  fullHeight?: number;
}

export interface RetouchBrushStrokeState {
  baseData: Uint8Array;
  strokeAlpha: Float32Array;
  erase: boolean;
  lastUv: { u: number; v: number };
  painted: boolean;
}

// Canonical MediaPipe 478-point Face Mesh anatomical landmark rings
export const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152,
  148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
];
export const LEFT_EYE_INDICES = [
  33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7,
];
export const RIGHT_EYE_INDICES = [
  362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382,
];
export const LEFT_EYEBROW_INDICES = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
export const RIGHT_EYEBROW_INDICES = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
export const OUTER_LIPS_INDICES = [
  61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146,
];
export const INNER_MOUTH_INDICES = [
  78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95,
];
// Under-eye tear-trough crescents bounded by lower eyelids and orbital cheek rim landmarks
export const LEFT_UNDER_EYE_INDICES = [
  33, 7, 163, 144, 145, 153, 154, 155, 133, 128, 121, 120, 119, 118, 117, 111,
];
export const RIGHT_UNDER_EYE_INDICES = [
  362, 382, 381, 380, 374, 373, 390, 249, 263, 340, 346, 347, 348, 349, 350, 357,
];
// Left & right nostril aperture exclusion rings
export const LEFT_NOSTRIL_INDICES = [79, 238, 240, 75, 60];
export const RIGHT_NOSTRIL_INDICES = [309, 458, 460, 305, 290];
// Iris center & perimeter indices in the 478-landmark mesh
export const LEFT_IRIS_CENTER = 468;
export const LEFT_IRIS_RING = [469, 470, 471, 472];
export const RIGHT_IRIS_CENTER = 473;
export const RIGHT_IRIS_RING = [474, 475, 476, 477];

// ============================================================================
// EPHEMERAL IN-MEMORY FACE CACHE (zero persistence)
// ============================================================================

const MAX_EPHEMERAL_CACHE_ENTRIES = 8;
const ephemeralFacesByKey = new Map<string, EphemeralDetectedFace[]>();
const ephemeralFacesOrder: string[] = [];

export function getEphemeralFacesForKey(cacheKey?: string | null): EphemeralDetectedFace[] | null {
  if (!cacheKey) return null;
  return ephemeralFacesByKey.get(cacheKey) || null;
}

export function setEphemeralFacesForKey(
  cacheKey: string | null | undefined,
  faces: EphemeralDetectedFace[]
): void {
  if (!cacheKey) return;
  if (!ephemeralFacesByKey.has(cacheKey)) {
    ephemeralFacesOrder.push(cacheKey);
    while (ephemeralFacesOrder.length > MAX_EPHEMERAL_CACHE_ENTRIES) {
      const oldest = ephemeralFacesOrder.shift();
      if (oldest) ephemeralFacesByKey.delete(oldest);
    }
  }
  ephemeralFacesByKey.set(cacheKey, faces);
}

export function clearEphemeralFacesCache(): void {
  ephemeralFacesByKey.clear();
  ephemeralFacesOrder.length = 0;
}

// ============================================================================
// LAZY MEDIAPIPE FACE LANDMARKER + CACHE STORAGE DOWNLOADER
// ============================================================================

type VisionModule = typeof import('@mediapipe/tasks-vision');

let visionModulePromise: Promise<VisionModule> | null = null;
let visionWasmFilesetPromise: Promise<unknown> | null = null;
let faceLandmarkerPromise: Promise<import('@mediapipe/tasks-vision').FaceLandmarker> | null =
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

export async function isFaceLandmarkerCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(AI_MODEL_CACHE_NAME);
    const match = await cache.match(FACE_LANDMARKER_MODEL_URL);
    return Boolean(match && match.ok);
  } catch {
    return false;
  }
}

async function fetchFaceLandmarkerBuffer(
  onDownloadProgress?: (loadedBytes: number, totalBytes: number, fromCache: boolean) => void
): Promise<Uint8Array> {
  const cache =
    typeof caches !== 'undefined'
      ? await caches.open(AI_MODEL_CACHE_NAME).catch(() => null)
      : null;

  if (cache) {
    const cached = await cache.match(FACE_LANDMARKER_MODEL_URL).catch(() => null);
    if (cached && cached.ok) {
      const buf = await cached.arrayBuffer();
      onDownloadProgress?.(
        buf.byteLength,
        buf.byteLength || FACE_LANDMARKER_APPROX_BYTES,
        true
      );
      return new Uint8Array(buf);
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'You are offline. Connect to the internet once to download the on-device Face Retouch model — after that it works offline.'
    );
  }

  let response: Response;
  try {
    response = await fetch(FACE_LANDMARKER_MODEL_URL, { mode: 'cors', cache: 'default' });
  } catch {
    throw new Error(
      'Unable to download the Face Retouch AI model. Check your internet connection or use Manual Skin Brush.'
    );
  }

  if (!response.ok) {
    throw new Error(
      `Face Retouch model download failed (${response.status}). You can still use Manual Skin Brush.`
    );
  }

  const contentLength =
    Number(response.headers.get('content-length') || 0) || FACE_LANDMARKER_APPROX_BYTES;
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
      await cache.put(FACE_LANDMARKER_MODEL_URL, cacheRes);
    } catch {
      // Cache quota or private browsing; model buffer still works for this session.
    }
  }

  return bytes;
}

async function getFaceLandmarker(
  onProgress?: (p: RetouchModelProgress) => void
): Promise<import('@mediapipe/tasks-vision').FaceLandmarker> {
  if (faceLandmarkerPromise) {
    onProgress?.({
      phase: 'detecting',
      label: 'Detecting faces on-device…',
      pct: 82,
      firstTimeDownload: false,
    });
    return faceLandmarkerPromise;
  }

  faceLandmarkerPromise = (async () => {
    const cachedAlready = await isFaceLandmarkerCached();
    onProgress?.({
      phase: cachedAlready ? 'checking' : 'downloading',
      label: cachedAlready
        ? 'Loading Face Retouch AI model…'
        : 'Downloading AI model, first time only',
      pct: cachedAlready ? 25 : 4,
      firstTimeDownload: !cachedAlready,
    });

    const [vision, fileset, modelBuffer] = await Promise.all([
      getVisionModule(),
      getWasmFileset(),
      fetchFaceLandmarkerBuffer((loaded, total, fromCache) => {
        if (!fromCache) {
          const frac = total > 0 ? Math.min(1, loaded / total) : 0.4;
          onProgress?.({
            phase: 'downloading',
            label: 'Downloading AI model, first time only',
            pct: Math.round(5 + frac * 65),
            firstTimeDownload: true,
          });
        }
      }),
    ]);

    onProgress?.({
      phase: 'initializing',
      label: cachedAlready
        ? 'Initializing face detector…'
        : 'Downloading AI model, first time only',
      pct: 76,
      firstTimeDownload: !cachedAlready,
    });

    const createWithDelegate = async (delegate: 'GPU' | 'CPU') =>
      runWithQuietTfliteLogs(() =>
        vision.FaceLandmarker.createFromOptions(
          fileset as Parameters<typeof vision.FaceLandmarker.createFromOptions>[0],
          {
            baseOptions: {
              modelAssetBuffer: new Uint8Array(modelBuffer),
              delegate,
            },
            runningMode: 'IMAGE',
            numFaces: 10,
            minFaceDetectionConfidence: 0.4,
            minFacePresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
            outputFaceBlendshapes: false,
            outputFacialTransformationMatrixes: false,
          }
        )
      );

    try {
      return await createWithDelegate('GPU');
    } catch {
      return await createWithDelegate('CPU');
    }
  })().catch((err) => {
    faceLandmarkerPromise = null;
    throw err;
  });

  return faceLandmarkerPromise;
}

export function releaseFaceLandmarkerModel(): void {
  if (faceLandmarkerPromise) {
    faceLandmarkerPromise
      .then((lm) => {
        try {
          lm.close();
        } catch {
          // ignore
        }
      })
      .catch(() => {});
    faceLandmarkerPromise = null;
  }
}

// ============================================================================
// ON-DEVICE FACE DETECTION
// ============================================================================

function computeFaceBoxFromLandmarks(landmarks: Point2D[]): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (let i = 0; i < landmarks.length; i += 1) {
    const p = landmarks[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const w = Math.max(0.02, maxX - minX);
  const h = Math.max(0.02, maxY - minY);
  const padX = w * 0.14;
  const padY = h * 0.14;
  const x = Math.max(0, minX - padX);
  const y = Math.max(0, minY - padY);
  const right = Math.min(1, maxX + padX);
  const bottom = Math.min(1, maxY + padY);
  return {
    x,
    y,
    width: Math.max(0.02, right - x),
    height: Math.max(0.02, bottom - y),
  };
}

function cropEphemeralFaceThumbnail(
  sourceCanvas: HTMLCanvasElement,
  box: { x: number; y: number; width: number; height: number }
): string {
  const thumbSize = 96;
  const c = document.createElement('canvas');
  c.width = thumbSize;
  c.height = thumbSize;
  const ctx = c.getContext('2d');
  if (!ctx) return '';

  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;
  const sidePx = Math.max(24, Math.max(box.width * sw, box.height * sh) * 1.18);
  const cx = (box.x + box.width * 0.5) * sw;
  const cy = (box.y + box.height * 0.5) * sh;
  const sx = Math.max(0, Math.min(sw - 1, cx - sidePx * 0.5));
  const sy = Math.max(0, Math.min(sh - 1, cy - sidePx * 0.5));
  const cropW = Math.max(8, Math.min(sw - sx, sidePx));
  const cropH = Math.max(8, Math.min(sh - sy, sidePx));

  ctx.drawImage(sourceCanvas, sx, sy, cropW, cropH, 0, 0, thumbSize, thumbSize);
  const url = c.toDataURL('image/jpeg', 0.82);
  c.width = 0;
  c.height = 0;
  return url;
}

export async function detectFacesOnSource(options: {
  source: CanvasImageSource;
  width: number;
  height: number;
  cacheKey?: string | null;
  forceRedetect?: boolean;
  onProgress?: (progress: RetouchModelProgress) => void;
}): Promise<DetectFacesResult> {
  const { source, width, height, cacheKey, forceRedetect, onProgress } = options;
  if (!forceRedetect && cacheKey) {
    const cached = getEphemeralFacesForKey(cacheKey);
    if (cached) {
      return { faces: cached };
    }
  }

  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const scale = Math.min(1, MAX_FACE_DETECT_EDGE / Math.max(safeW, safeH));
  const detW = Math.max(64, Math.round(safeW * scale));
  const detH = Math.max(64, Math.round(safeH * scale));

  const detCanvas = document.createElement('canvas');
  detCanvas.width = detW;
  detCanvas.height = detH;

  try {
    const ctx = detCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return { faces: [], modelFailed: 'Could not prepare image for face detection.' };
    }
    ctx.drawImage(source, 0, 0, detW, detH);

    let landmarker: import('@mediapipe/tasks-vision').FaceLandmarker;
    try {
      landmarker = await getFaceLandmarker(onProgress);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not load Face Retouch AI model. Use Manual Skin Brush instead.';
      return { faces: [], modelFailed: msg };
    }

    onProgress?.({
      phase: 'detecting',
      label: 'Detecting faces on-device…',
      pct: 90,
      firstTimeDownload: false,
    });

    const result = runSyncWithQuietTfliteLogs(() => landmarker.detect(detCanvas));
    const rawList = Array.isArray(result?.faceLandmarks) ? result.faceLandmarks : [];

    // Sort left-to-right deterministically so Face 1, Face 2 stay consistent in preview & export
    const unsorted = rawList
      .filter((lm) => Array.isArray(lm) && lm.length >= 468)
      .map((lm) => {
        const pts: Point2D[] = lm.map((p) => ({
          x: clamp01(Number(p.x) || 0),
          y: clamp01(Number(p.y) || 0),
        }));
        const box = computeFaceBoxFromLandmarks(pts);
        return { landmarks: pts, box };
      })
      .sort((a, b) => a.box.x + a.box.width * 0.5 - (b.box.x + b.box.width * 0.5));

    const faces: EphemeralDetectedFace[] = unsorted.map((item, idx) => ({
      index: idx,
      landmarks: item.landmarks,
      box: item.box,
      thumbnailUrl: cropEphemeralFaceThumbnail(detCanvas, item.box),
    }));

    if (cacheKey) {
      setEphemeralFacesForKey(cacheKey, faces);
    }
    return { faces };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Face detection failed on this image. You can use Manual Skin Brush instead.';
    return { faces: [], modelFailed: msg };
  } finally {
    detCanvas.width = 0;
    detCanvas.height = 0;
  }
}

export async function ensureRetouchReadyForExport(
  source: CanvasImageSource,
  width: number,
  height: number,
  retouch: RetouchState | undefined | null,
  cacheKey?: string | null
): Promise<void> {
  if (!isRetouchActive(retouch)) return;
  if (retouch?.manualMode && !isRetouchSlidersActive(retouch.global) && !retouch.perFace.some(isRetouchSlidersActive)) {
    return;
  }
  const existing = getEphemeralFacesForKey(cacheKey);
  if (existing) return;
  await detectFacesOnSource({ source, width, height, cacheKey });
}

// ============================================================================
// MANUAL SKIN SMOOTHING BRUSH HELPERS
// ============================================================================

export function ensureRetouchManualBrushAllocated(rt: RetouchState): RetouchState {
  const bw = Math.max(16, Math.min(1024, rt.manualBrushWidth || RETOUCH_MASK_DIM));
  const bh = Math.max(16, Math.min(1024, rt.manualBrushHeight || RETOUCH_MASK_DIM));
  const len = bw * bh;
  if (rt.manualBrushData instanceof Uint8Array && rt.manualBrushData.length === len) {
    return rt;
  }
  return {
    ...rt,
    manualBrushWidth: bw,
    manualBrushHeight: bh,
    manualBrushData: new Uint8Array(len),
  };
}

export function getRetouchBrushOverlayRadiusPx(
  brushSize: number,
  displayRectWidth: number,
  displayRectHeight: number
): number {
  const minDisp = Math.max(120, Math.min(displayRectWidth, displayRectHeight));
  const frac = 0.01 + Math.max(0, Math.min(1, (brushSize - 5) / 95)) * 0.085;
  return Math.max(6, Math.round(minDisp * frac));
}

export function stampRetouchBrushSegment(
  rt: RetouchState,
  stroke: RetouchBrushStrokeState,
  uv0: { u: number; v: number },
  uv1: { u: number; v: number },
  overlayPxPerUvX: number,
  overlayPxPerUvY: number,
  radiusOverlayPx: number
): boolean {
  const bw = rt.manualBrushWidth || RETOUCH_MASK_DIM;
  const bh = rt.manualBrushHeight || RETOUCH_MASK_DIM;
  if (bw <= 0 || bh <= 0 || rt.manualBrushData.length !== bw * bh) return false;

  const mx0 = uv0.u * bw - 0.5;
  const my0 = uv0.v * bh - 0.5;
  const mx1 = uv1.u * bw - 0.5;
  const my1 = uv1.v * bh - 0.5;

  const pxPerMaskX = overlayPxPerUvX / bw;
  const pxPerMaskY = overlayPxPerUvY / bh;
  const pxPerMask = Math.max(0.01, (pxPerMaskX + pxPerMaskY) * 0.5);
  const radiusMask = Math.max(1.0, radiusOverlayPx / pxPerMask);

  const featherNorm = clamp01((rt.manualBrushFeather ?? 55) / 100);
  const innerR = radiusMask * (1 - featherNorm * 0.94);
  const featherSpan = Math.max(0.5, radiusMask - innerR);

  const dx = mx1 - mx0;
  const dy = my1 - my0;
  const dist = Math.hypot(dx, dy);
  const stepSize = Math.max(0.45, radiusMask * 0.22);
  const steps = Math.max(1, Math.ceil(dist / stepSize));

  let dirtyMinX = bw;
  let dirtyMinY = bh;
  let dirtyMaxX = -1;
  let dirtyMaxY = -1;

  const rCeil = Math.ceil(radiusMask);
  for (let s = 0; s <= steps; s += 1) {
    const frac = steps === 0 ? 1 : s / steps;
    const cx = mx0 + dx * frac;
    const cy = my0 + dy * frac;

    const minX = Math.max(0, Math.floor(cx - rCeil));
    const maxX = Math.min(bw - 1, Math.ceil(cx + rCeil));
    const minY = Math.max(0, Math.floor(cy - rCeil));
    const maxY = Math.min(bh - 1, Math.ceil(cy + rCeil));
    if (minX > maxX || minY > maxY) continue;

    if (minX < dirtyMinX) dirtyMinX = minX;
    if (minY < dirtyMinY) dirtyMinY = minY;
    if (maxX > dirtyMaxX) dirtyMaxX = maxX;
    if (maxY > dirtyMaxY) dirtyMaxY = maxY;

    for (let y = minY; y <= maxY; y += 1) {
      const rowOffset = y * bw;
      const ddy = y - cy;
      for (let x = minX; x <= maxX; x += 1) {
        const ddx = x - cx;
        const d = Math.hypot(ddx, ddy);
        if (d > radiusMask) continue;
        let falloff = 1.0;
        if (d > innerR) {
          const t = (d - innerR) / featherSpan;
          falloff = 1.0 - t * t * (3 - 2 * t);
        }
        const idx = rowOffset + x;
        if (falloff > stroke.strokeAlpha[idx]) {
          stroke.strokeAlpha[idx] = falloff;
        }
      }
    }
  }

  if (dirtyMaxX >= dirtyMinX && dirtyMaxY >= dirtyMinY) {
    for (let y = dirtyMinY; y <= dirtyMaxY; y += 1) {
      const rowOffset = y * bw;
      for (let x = dirtyMinX; x <= dirtyMaxX; x += 1) {
        const idx = rowOffset + x;
        const a = stroke.strokeAlpha[idx];
        if (a <= 0) continue;
        const baseNorm = stroke.baseData[idx] / 255;
        const target = stroke.erase
          ? Math.max(0, baseNorm * (1 - a))
          : Math.min(1, baseNorm + (1 - baseNorm) * a);
        rt.manualBrushData[idx] = Math.max(0, Math.min(255, Math.round(target * 255)));
      }
    }
    stroke.painted = true;
    rt.manualBrushVersion = (rt.manualBrushVersion || 0) + 1;
    return true;
  }
  return false;
}

// ============================================================================
// PORTRAIT MATH & DSP HELPERS (PURE TYPES / WORK ON PREVIEW, ZOOM, AND EXPORT)
// ============================================================================

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function clamp255(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / span);
  return t * t * (3 - 2 * t);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = sanitizeHexColor(hex, DEFAULT_LIP_COLOR_HEX);
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return [r, g, b];
}

export function resolveEffectiveFaceSliders(
  rt: RetouchState,
  faceIndex: number
): RetouchSliders {
  if (rt.selectedFaceIndex >= 0) {
    if (rt.selectedFaceIndex === faceIndex && rt.perFace[faceIndex]) {
      return sanitizeRetouchSliders(rt.perFace[faceIndex]);
    }
    if (rt.perFace[faceIndex] && isRetouchSlidersActive(rt.perFace[faceIndex])) {
      return sanitizeRetouchSliders(rt.perFace[faceIndex]);
    }
    if (rt.selectedFaceIndex === faceIndex) {
      return sanitizeRetouchSliders(rt.global);
    }
    return sanitizeRetouchSliders(null);
  }
  if (rt.perFace[faceIndex] && isRetouchSlidersActive(rt.perFace[faceIndex])) {
    return sanitizeRetouchSliders(rt.perFace[faceIndex]);
  }
  return sanitizeRetouchSliders(rt.global);
}

export function getActiveUiSliders(rt: RetouchState): RetouchSliders {
  if (rt.selectedFaceIndex >= 0) {
    return sanitizeRetouchSliders(rt.perFace[rt.selectedFaceIndex] || rt.global);
  }
  return sanitizeRetouchSliders(rt.global);
}

/** Point-in-polygon winding/raycast test */
function pointInPolygon(px: number, py: number, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Distance from point P to segment AB */
function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-9) return Math.hypot(px - ax, py - ay);
  const t = clamp01(((px - ax) * vx + (py - ay) * vy) / lenSq);
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

/** Feathered polygon mask [0..1]: soft ramp across `featherPx` around polygon perimeter */
function rasterizeFeatheredPolygon(
  poly: Point2D[],
  roiW: number,
  roiH: number,
  featherPx: number,
  mode: 'inward' | 'centered' = 'centered'
): Float32Array {
  const mask = new Float32Array(roiW * roiH);
  if (poly.length < 3 || roiW <= 0 || roiH <= 0) return mask;

  let minX = roiW;
  let minY = roiH;
  let maxX = -1;
  let maxY = -1;
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = Math.ceil(featherPx) + 2;
  const x0 = Math.max(0, Math.floor(minX - pad));
  const y0 = Math.max(0, Math.floor(minY - pad));
  const x1 = Math.min(roiW - 1, Math.ceil(maxX + pad));
  const y1 = Math.min(roiH - 1, Math.ceil(maxY + pad));
  const safeF = Math.max(0.8, featherPx);

  for (let y = y0; y <= y1; y += 1) {
    const py = y + 0.5;
    const row = y * roiW;
    for (let x = x0; x <= x1; x += 1) {
      const px = x + 0.5;
      const inside = pointInPolygon(px, py, poly);
      let minEdge = Infinity;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const d = distToSegment(px, py, poly[j].x, poly[j].y, poly[i].x, poly[i].y);
        if (d < minEdge) minEdge = d;
      }
      if (mode === 'inward') {
        if (!inside) continue;
        mask[row + x] = minEdge >= safeF ? 1 : smoothstep(0, safeF, minEdge);
      } else {
        const signed = inside ? minEdge : -minEdge;
        mask[row + x] = smoothstep(-safeF * 0.5, safeF * 0.5, signed);
      }
    }
  }
  return mask;
}

/** Fast separable 2-pass box blur on interleaved 3-channel Float32 buffer -> Float32Array */
function boxBlurRgbChannels(
  srcData: Uint8ClampedArray,
  w: number,
  h: number,
  radius: number
): Float32Array {
  const len = w * h;
  const tmp = new Float32Array(len * 3);
  const out = new Float32Array(len * 3);
  const r = Math.max(1, Math.min(36, Math.round(radius)));
  const win = 2 * r + 1;

  // Horizontal pass
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    const firstIdx = row * 4;
    let sumR = srcData[firstIdx] * r;
    let sumG = srcData[firstIdx + 1] * r;
    let sumB = srcData[firstIdx + 2] * r;
    for (let k = 0; k <= r; k += 1) {
      const idx = (row + Math.min(w - 1, k)) * 4;
      sumR += srcData[idx];
      sumG += srcData[idx + 1];
      sumB += srcData[idx + 2];
    }
    for (let x = 0; x < w; x += 1) {
      const dst = (row + x) * 3;
      tmp[dst] = sumR / win;
      tmp[dst + 1] = sumG / win;
      tmp[dst + 2] = sumB / win;
      const outIdx = (row + Math.max(0, x - r)) * 4;
      const inIdx = (row + Math.min(w - 1, x + r + 1)) * 4;
      sumR += srcData[inIdx] - srcData[outIdx];
      sumG += srcData[inIdx + 1] - srcData[outIdx + 1];
      sumB += srcData[inIdx + 2] - srcData[outIdx + 2];
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x += 1) {
    const topIdx = x * 3;
    let sumR = tmp[topIdx] * r;
    let sumG = tmp[topIdx + 1] * r;
    let sumB = tmp[topIdx + 2] * r;
    for (let k = 0; k <= r; k += 1) {
      const idx = (Math.min(h - 1, k) * w + x) * 3;
      sumR += tmp[idx];
      sumG += tmp[idx + 1];
      sumB += tmp[idx + 2];
    }
    for (let y = 0; y < h; y += 1) {
      const dst = (y * w + x) * 3;
      out[dst] = sumR / win;
      out[dst + 1] = sumG / win;
      out[dst + 2] = sumB / win;
      const outIdx = (Math.max(0, y - r) * w + x) * 3;
      const inIdx = (Math.min(h - 1, y + r + 1) * w + x) * 3;
      sumR += tmp[inIdx] - tmp[outIdx];
      sumG += tmp[inIdx + 1] - tmp[outIdx + 1];
      sumB += tmp[inIdx + 2] - tmp[outIdx + 2];
    }
  }

  return out;
}

function mapUvToRoiPx(
  uv: Point2D,
  fullW: number,
  fullH: number,
  roiX: number,
  roiY: number,
  tileRect?: [number, number, number, number]
): Point2D {
  if (tileRect) {
    const [tu, tv, tw, th] = tileRect;
    return {
      x: ((uv.x - tu) / Math.max(1e-5, tw)) * fullW - roiX,
      y: ((uv.y - tv) / Math.max(1e-5, th)) * fullH - roiY,
    };
  }
  return {
    x: uv.x * fullW - roiX,
    y: uv.y * fullH - roiY,
  };
}

function mapIndicesToRoiPolygon(
  landmarks: Point2D[],
  indices: number[],
  fullW: number,
  fullH: number,
  roiX: number,
  roiY: number,
  tileRect?: [number, number, number, number]
): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < indices.length; i += 1) {
    const idx = indices[i];
    if (idx < landmarks.length) {
      pts.push(mapUvToRoiPx(landmarks[idx], fullW, fullH, roiX, roiY, tileRect));
    }
  }
  return pts;
}

function getIrisGeometryInRoi(
  landmarks: Point2D[],
  centerIdx: number,
  ringIndices: number[],
  fullW: number,
  fullH: number,
  roiX: number,
  roiY: number,
  fallbackRadiusPx: number,
  tileRect?: [number, number, number, number]
): { cx: number; cy: number; radius: number } | null {
  if (centerIdx >= landmarks.length) return null;
  const c = mapUvToRoiPx(landmarks[centerIdx], fullW, fullH, roiX, roiY, tileRect);
  let rSum = 0;
  let rCount = 0;
  for (let i = 0; i < ringIndices.length; i += 1) {
    const ri = ringIndices[i];
    if (ri < landmarks.length) {
      const rp = mapUvToRoiPx(landmarks[ri], fullW, fullH, roiX, roiY, tileRect);
      rSum += Math.hypot(rp.x - c.x, rp.y - c.y);
      rCount += 1;
    }
  }
  return {
    cx: c.x,
    cy: c.y,
    radius: rCount > 0 ? Math.max(2, rSum / rCount) : fallbackRadiusPx,
  };
}

/**
 * Core pure pixel Retouch processor operating directly on RGBA pixel data inside [roiW x roiH].
 * Exposed separately so automated Node DSP tests can exercise every single portrait slider deterministically.
 */
export function applyRetouchToImageData(options: {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  faces: EphemeralDetectedFace[];
  retouch: RetouchState;
  detailRadiusScale?: number;
  fastPreview?: boolean;
  tileRect?: [number, number, number, number];
}): void {
  const { pixels, width, height, faces, retouch, detailRadiusScale = 1, tileRect } = options;
  if (!isRetouchActive(retouch) || width <= 0 || height <= 0) return;

  const clean = sanitizeRetouchState(retouch);

  // Manual brush fallback smoothing (applied when manualMode is active and brush mask has strokes)
  if (
    clean.manualMode &&
    clean.manualSmoothing > 0.01 &&
    clean.manualBrushData instanceof Uint8Array &&
    clean.manualBrushData.length === clean.manualBrushWidth * clean.manualBrushHeight &&
    clean.manualBrushData.some((v) => v > 0)
  ) {
    const strength = clamp01(clean.manualSmoothing / 100);
    const rLarge = Math.max(2, Math.round(7 * detailRadiusScale));
    const rSmall = Math.max(1, Math.round(2 * detailRadiusScale));
    const lowFreq = boxBlurRgbChannels(pixels, width, height, rLarge);
    const midFreq = boxBlurRgbChannels(pixels, width, height, rSmall);
    const bw = clean.manualBrushWidth;
    const bh = clean.manualBrushHeight;
    const bData = clean.manualBrushData;

    for (let y = 0; y < height; y += 1) {
      const v = tileRect ? tileRect[1] + ((y + 0.5) / height) * tileRect[3] : (y + 0.5) / height;
      const my = Math.max(0, Math.min(bh - 1, v * (bh - 1)));
      const y0 = Math.floor(my);
      const y1 = Math.min(bh - 1, y0 + 1);
      const fy = my - y0;
      const row = y * width;
      for (let x = 0; x < width; x += 1) {
        const u = tileRect ? tileRect[0] + ((x + 0.5) / width) * tileRect[2] : (x + 0.5) / width;
        const mx = Math.max(0, Math.min(bw - 1, u * (bw - 1)));
        const x0 = Math.floor(mx);
        const x1 = Math.min(bw - 1, x0 + 1);
        const fx = mx - x0;
        const m00 = bData[y0 * bw + x0];
        const m10 = bData[y0 * bw + x1];
        const m01 = bData[y1 * bw + x0];
        const m11 = bData[y1 * bw + x1];
        const wMask =
          ((m00 * (1 - fx) + m10 * fx) * (1 - fy) + (m01 * (1 - fx) + m11 * fx) * fy) / 255;
        const w = wMask * strength * 0.84;
        if (w <= 0.005) continue;

        const pIdx = (row + x) * 4;
        const fIdx = (row + x) * 3;
        for (let c = 0; c < 3; c += 1) {
          const orig = pixels[pIdx + c];
          const low = lowFreq[fIdx + c];
          const micro = Math.max(-12, Math.min(12, orig - midFreq[fIdx + c]));
          const target = low + micro * 0.44;
          pixels[pIdx + c] = clamp255(orig + (target - orig) * w);
        }
      }
    }
    if (!faces.length) return;
  }

  if (!faces || faces.length === 0) return;

  for (let fIdx = 0; fIdx < faces.length; fIdx += 1) {
    const face = faces[fIdx];
    const sliders = resolveEffectiveFaceSliders(clean, fIdx);
    if (!isRetouchSlidersActive(sliders)) continue;

    // Compute pixel bounds in current buffer/tile for this face
    const ovalFull = mapIndicesToRoiPolygon(face.landmarks, FACE_OVAL_INDICES, width, height, 0, 0, tileRect);
    if (ovalFull.length < 3) continue;

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let i = 0; i < ovalFull.length; i += 1) {
      const p = ovalFull[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }

    const faceW = Math.max(8, maxX - minX);
    const faceH = Math.max(8, maxY - minY);
    const padX = Math.round(faceW * 0.16 + 12);
    const padY = Math.round(faceH * 0.14 + 12);
    const roiX = Math.max(0, Math.floor(minX - padX));
    const roiY = Math.max(0, Math.floor(minY - padY));
    const roiRight = Math.min(width, Math.ceil(maxX + padX));
    const roiBottom = Math.min(height, Math.ceil(maxY + padY));
    const roiW = roiRight - roiX;
    const roiH = roiBottom - roiY;
    if (roiW < 8 || roiH < 8) continue;

    // Copy ROI pixels into a compact contiguous array for ultra-fast cache-local DSP
    const roiPixels = new Uint8ClampedArray(roiW * roiH * 4);
    for (let y = 0; y < roiH; y += 1) {
      const srcOff = ((roiY + y) * width + roiX) * 4;
      const dstOff = y * roiW * 4;
      roiPixels.set(pixels.subarray(srcOff, srcOff + roiW * 4), dstOff);
    }

    const ovalPoly = ovalFull.map((p) => ({ x: p.x - roiX, y: p.y - roiY }));
    const leftEyePoly = mapIndicesToRoiPolygon(face.landmarks, LEFT_EYE_INDICES, width, height, roiX, roiY, tileRect);
    const rightEyePoly = mapIndicesToRoiPolygon(face.landmarks, RIGHT_EYE_INDICES, width, height, roiX, roiY, tileRect);
    const leftBrowPoly = mapIndicesToRoiPolygon(face.landmarks, LEFT_EYEBROW_INDICES, width, height, roiX, roiY, tileRect);
    const rightBrowPoly = mapIndicesToRoiPolygon(face.landmarks, RIGHT_EYEBROW_INDICES, width, height, roiX, roiY, tileRect);
    const outerLipsPoly = mapIndicesToRoiPolygon(face.landmarks, OUTER_LIPS_INDICES, width, height, roiX, roiY, tileRect);
    const innerMouthPoly = mapIndicesToRoiPolygon(face.landmarks, INNER_MOUTH_INDICES, width, height, roiX, roiY, tileRect);
    const leftUnderPoly = mapIndicesToRoiPolygon(face.landmarks, LEFT_UNDER_EYE_INDICES, width, height, roiX, roiY, tileRect);
    const rightUnderPoly = mapIndicesToRoiPolygon(face.landmarks, RIGHT_UNDER_EYE_INDICES, width, height, roiX, roiY, tileRect);
    const leftNostrilPoly = mapIndicesToRoiPolygon(face.landmarks, LEFT_NOSTRIL_INDICES, width, height, roiX, roiY, tileRect);
    const rightNostrilPoly = mapIndicesToRoiPolygon(face.landmarks, RIGHT_NOSTRIL_INDICES, width, height, roiX, roiY, tileRect);

    const softUnit = Math.max(2, Math.min(roiW, roiH) * 0.045);
    const ovalMask = rasterizeFeatheredPolygon(ovalPoly, roiW, roiH, softUnit * 1.45, 'inward');

    const needSkinMasks = sliders.skinSmoothing > 0 || sliders.skinToneEven > 0;
    const needEyes = sliders.eyeBrighten > 0 || sliders.eyeSharpen > 0;
    const needUnderEye = sliders.darkCircles > 0;
    const needTeeth = sliders.teethWhiten > 0;
    const needLips = sliders.lipColor > 0;

    let skinMask: Float32Array | null = null;
    if (needSkinMasks) {
      const featureFeather = Math.max(1.5, faceW * 0.025);
      const exEyeL = rasterizeFeatheredPolygon(leftEyePoly, roiW, roiH, featureFeather * 1.35, 'centered');
      const exEyeR = rasterizeFeatheredPolygon(rightEyePoly, roiW, roiH, featureFeather * 1.35, 'centered');
      const exBrowL = rasterizeFeatheredPolygon(leftBrowPoly, roiW, roiH, featureFeather * 1.15, 'centered');
      const exBrowR = rasterizeFeatheredPolygon(rightBrowPoly, roiW, roiH, featureFeather * 1.15, 'centered');
      const exLips = rasterizeFeatheredPolygon(outerLipsPoly, roiW, roiH, featureFeather * 1.25, 'centered');
      const exNosL = rasterizeFeatheredPolygon(leftNostrilPoly, roiW, roiH, featureFeather * 0.9, 'centered');
      const exNosR = rasterizeFeatheredPolygon(rightNostrilPoly, roiW, roiH, featureFeather * 0.9, 'centered');

      skinMask = new Float32Array(roiW * roiH);
      for (let i = 0; i < skinMask.length; i += 1) {
        const base = ovalMask[i];
        if (base <= 0.01) continue;
        const excl = Math.max(
          exEyeL[i],
          exEyeR[i],
          exBrowL[i],
          exBrowR[i],
          exLips[i],
          exNosL[i],
          exNosR[i]
        );
        // Suppress dark hair / deep facial hair without clipping shadowed cheekbones
        const p = i * 4;
        const luma = (0.299 * roiPixels[p] + 0.587 * roiPixels[p + 1] + 0.114 * roiPixels[p + 2]) / 255;
        const hairGate = smoothstep(0.08, 0.24, luma);
        skinMask[i] = clamp01(base * (1 - excl) * hairGate);
      }
    }

    // 1) Skin Smoothing (Two-scale Frequency Separation preserving skin micro-pores)
    let skinLowFreq: Float32Array | null = null;
    if (sliders.skinSmoothing > 0 && skinMask) {
      const rLarge = Math.max(2, Math.round(faceW * 0.024));
      const rSmall = Math.max(1, Math.round(faceW * 0.006));
      skinLowFreq = boxBlurRgbChannels(roiPixels, roiW, roiH, rLarge);
      const skinMidFreq = boxBlurRgbChannels(roiPixels, roiW, roiH, rSmall);
      const sNorm = (sliders.skinSmoothing / 100) * 0.86;

      for (let i = 0; i < skinMask.length; i += 1) {
        const w = skinMask[i] * sNorm;
        if (w <= 0.005) continue;
        const p = i * 4;
        const f = i * 3;
        for (let c = 0; c < 3; c += 1) {
          const orig = roiPixels[p + c];
          const low = skinLowFreq[f + c];
          const micro = Math.max(-11, Math.min(11, orig - skinMidFreq[f + c]));
          const target = low + micro * 0.46;
          roiPixels[p + c] = clamp255(orig + (target - orig) * w);
        }
      }
    }

    // 2) Skin Tone Even (reduces local redness / chromatic blotches toward face median chroma)
    if (sliders.skinToneEven > 0 && skinMask) {
      let sumCr = 0;
      let sumCb = 0;
      let sumW = 0;
      for (let i = 0; i < skinMask.length; i += 2) {
        const w = skinMask[i];
        if (w < 0.55) continue;
        const p = i * 4;
        const r = roiPixels[p];
        const g = roiPixels[p + 1];
        const b = roiPixels[p + 2];
        const cr = r - g;
        const cb = g - b;
        sumCr += cr * w;
        sumCb += cb * w;
        sumW += w;
      }
      const medCr = sumW > 1 ? sumCr / sumW : 24;
      const medCb = sumW > 1 ? sumCb / sumW : 16;
      const evenRadius = Math.max(3, Math.round(faceW * 0.032));
      const broadTone = boxBlurRgbChannels(roiPixels, roiW, roiH, evenRadius);
      const tNorm = (sliders.skinToneEven / 100) * 0.62;

      for (let i = 0; i < skinMask.length; i += 1) {
        const w = skinMask[i] * tNorm;
        if (w <= 0.005) continue;
        const p = i * 4;
        const f = i * 3;
        const r = roiPixels[p];
        const g = roiPixels[p + 1];
        const b = roiPixels[p + 2];
        const yLuma = 0.299 * r + 0.587 * g + 0.114 * b;

        // Blend local chroma slightly toward broad skin tone + global face median warm skin tone
        const br = broadTone[f];
        const bg = broadTone[f + 1];
        const bb = broadTone[f + 2];
        const targetCr = (br - bg) * 0.65 + medCr * 0.35;
        const targetCb = (bg - bb) * 0.65 + medCb * 0.35;
        const curCr = r - g;
        const curCb = g - b;

        // Extra redness suppression when localized R-G spikes above face median
        const rednessBoost = curCr > medCr + 8 ? Math.min(0.85, w * 1.28) : w;
        const nextCr = curCr + (targetCr - curCr) * rednessBoost;
        const nextCb = curCb + (targetCb - curCb) * w;

        // Reconstruct R, G, B keeping exact original luminance yLuma
        // G = yLuma - 0.299*nextCr + 0.114*nextCb
        const ng = yLuma - 0.299 * nextCr + 0.114 * nextCb;
        const nr = ng + nextCr;
        const nb = ng - nextCb;
        roiPixels[p] = clamp255(nr);
        roiPixels[p + 1] = clamp255(ng);
        roiPixels[p + 2] = clamp255(nb);
      }
    }

    // 3) Dark Circles (lighten & gently warm cool under-eye tear-trough shadows)
    if (needUnderEye) {
      const feather = Math.max(2, faceW * 0.032);
      const uMaskL = rasterizeFeatheredPolygon(leftUnderPoly, roiW, roiH, feather, 'inward');
      const uMaskR = rasterizeFeatheredPolygon(rightUnderPoly, roiW, roiH, feather, 'inward');
      const strength = clamp01(sliders.darkCircles / 100);

      for (let i = 0; i < uMaskL.length; i += 1) {
        const w = Math.max(uMaskL[i], uMaskR[i]) * strength;
        if (w <= 0.005) continue;
        const p = i * 4;
        const r = roiPixels[p];
        const g = roiPixels[p + 1];
        const b = roiPixels[p + 2];
        const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        // Focus shadow lift on mid/dark under-eye tones, sparing bright catchlights & lashes
        const shadowMask = smoothstep(0.08, 0.28, luma) * (1 - smoothstep(0.55, 0.85, luma));
        const lift = w * shadowMask * 34;
        const coolCast = Math.max(0, b - g * 0.92);
        roiPixels[p] = clamp255(r + lift * 1.06 + coolCast * 0.18 * w);
        roiPixels[p + 1] = clamp255(g + lift * 1.0);
        roiPixels[p + 2] = clamp255(b + lift * 0.84 - coolCast * 0.24 * w);
      }
    }

    // 4) Eye Brighten & Eye Sharpen (inside eye aperture, preserving dark pupil center & lashes)
    if (needEyes) {
      const eyeFeather = Math.max(1.2, faceW * 0.012);
      const eyeMaskL = rasterizeFeatheredPolygon(leftEyePoly, roiW, roiH, eyeFeather, 'inward');
      const eyeMaskR = rasterizeFeatheredPolygon(rightEyePoly, roiW, roiH, eyeFeather, 'inward');
      const fallbackIrisR = Math.max(3, faceW * 0.038);
      const irisL = getIrisGeometryInRoi(face.landmarks, LEFT_IRIS_CENTER, LEFT_IRIS_RING, width, height, roiX, roiY, fallbackIrisR, tileRect);
      const irisR = getIrisGeometryInRoi(face.landmarks, RIGHT_IRIS_CENTER, RIGHT_IRIS_RING, width, height, roiX, roiY, fallbackIrisR, tileRect);
      const eyeBlur =
        sliders.eyeSharpen > 0
          ? boxBlurRgbChannels(roiPixels, roiW, roiH, Math.max(1, Math.round(1.5 * detailRadiusScale)))
          : null;
      const brightenNorm = clamp01(sliders.eyeBrighten / 100);
      const sharpenNorm = clamp01(sliders.eyeSharpen / 100);

      for (let y = 0; y < roiH; y += 1) {
        const row = y * roiW;
        for (let x = 0; x < roiW; x += 1) {
          const i = row + x;
          const ew = Math.max(eyeMaskL[i], eyeMaskR[i]);
          if (ew <= 0.005) continue;

          // Exclude black pupil core inside iris
          let pupilGate = 1;
          if (irisL) {
            const dl = Math.hypot(x + 0.5 - irisL.cx, y + 0.5 - irisL.cy) / irisL.radius;
            pupilGate = Math.min(pupilGate, smoothstep(0.32, 0.58, dl));
          }
          if (irisR) {
            const dr = Math.hypot(x + 0.5 - irisR.cx, y + 0.5 - irisR.cy) / irisR.radius;
            pupilGate = Math.min(pupilGate, smoothstep(0.32, 0.58, dr));
          }

          const p = i * 4;
          const r = roiPixels[p];
          const g = roiPixels[p + 1];
          const b = roiPixels[p + 2];
          const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          // Exclude deep black eyelashes/pupil
          const darkGate = smoothstep(0.11, 0.25, luma);
          const effW = ew * pupilGate * darkGate;
          if (effW <= 0.005) continue;

          let nr = r;
          let ng = g;
          let nb = b;

          if (brightenNorm > 0) {
            const bw = effW * brightenNorm;
            const avg = (nr + ng + nb) / 3;
            const maxC = Math.max(nr, ng, nb);
            const minC = Math.min(nr, ng, nb);
            const chroma = (maxC - minC) / 255;
            // Gentle brightening + crisp sclera de-reddening for bright low-chroma sclera
            const gain = 1 + bw * 0.26 * (1 - Math.pow(luma, 1.8));
            nr *= gain;
            ng *= gain;
            nb *= gain;
            if (luma > 0.35 && chroma < 0.28) {
              const scleraW = bw * (1 - smoothstep(0.12, 0.28, chroma)) * 0.45;
              const nextAvg = (nr + ng + nb) / 3;
              nr = nr + (nextAvg - nr) * scleraW;
              ng = ng + (nextAvg - ng) * scleraW;
              nb = nb + (nextAvg - nb) * scleraW;
            }
            // Lift iris catchlight contrast
            if (luma > 0.22 && luma < 0.65 && avg > 0) {
              const midBoost = (luma - 0.36) * 18 * bw;
              nr += midBoost;
              ng += midBoost;
              nb += midBoost;
            }
          }

          if (eyeBlur && sharpenNorm > 0) {
            const f = i * 3;
            const sw = ew * smoothstep(0.08, 0.2, luma) * sharpenNorm * 1.15;
            nr += (r - eyeBlur[f]) * sw;
            ng += (g - eyeBlur[f + 1]) * sw;
            nb += (b - eyeBlur[f + 2]) * sw;
          }

          roiPixels[p] = clamp255(nr);
          roiPixels[p + 1] = clamp255(ng);
          roiPixels[p + 2] = clamp255(nb);
        }
      }
    }

    // 5) Teeth Whitening (strictly gates white-yellow teeth inside inner mouth cavity, excluding gums/tongue/lips)
    if (needTeeth) {
      const feather = Math.max(1.0, faceW * 0.012);
      const tMask = rasterizeFeatheredPolygon(innerMouthPoly, roiW, roiH, feather, 'inward');
      const tNorm = clamp01(sliders.teethWhiten / 100);

      for (let i = 0; i < tMask.length; i += 1) {
        const w = tMask[i] * tNorm;
        if (w <= 0.005) continue;
        const p = i * 4;
        const r = roiPixels[p];
        const g = roiPixels[p + 1];
        const b = roiPixels[p + 2];
        const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        // Pink gums/tongue/lips have significantly lower G/R and B/R ratios than teeth
        const greenRatio = g / Math.max(1, r);
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

        const brightGate = smoothstep(0.30, 0.52, luma);
        const nonRedGate = smoothstep(0.66, 0.83, greenRatio);
        const lowSatGate = 1 - smoothstep(0.28, 0.52, sat);
        const toothProb = brightGate * nonRedGate * lowSatGate;
        const tw = w * toothProb;
        if (tw <= 0.005) continue;

        const lift = (255 - (r + g + b) / 3) * 0.24 * tw;
        const rgMid = (r + g) * 0.5;
        // Neutralize yellow cast (boost blue toward R/G average) while preserving natural tooth shading
        const nb = b + Math.max(0, rgMid - b) * 0.68 * tw + lift;
        const nr = r + (rgMid - r) * 0.2 * tw + lift * 0.85;
        const ng = g + (rgMid - g) * 0.15 * tw + lift * 0.92;
        roiPixels[p] = clamp255(nr);
        roiPixels[p + 1] = clamp255(ng);
        roiPixels[p + 2] = clamp255(nb);
      }
    }

    // 6) Lip Color (outer lips minus inner mouth cavity, preserving natural lip creases & specular highlights)
    if (needLips) {
      const feather = Math.max(1.2, faceW * 0.015);
      const outerMask = rasterizeFeatheredPolygon(outerLipsPoly, roiW, roiH, feather, 'centered');
      const innerMask = rasterizeFeatheredPolygon(innerMouthPoly, roiW, roiH, feather * 0.85, 'inward');
      const [tr, tg, tb] = hexToRgb(sliders.lipColorHex);
      const lNorm = clamp01(sliders.lipColor / 100) * 0.62;
      const targetLuma = 0.299 * tr + 0.587 * tg + 0.114 * tb || 1;

      for (let i = 0; i < outerMask.length; i += 1) {
        const w = clamp01(outerMask[i] * (1 - innerMask[i])) * lNorm;
        if (w <= 0.005) continue;
        const p = i * 4;
        const r = roiPixels[p];
        const g = roiPixels[p + 1];
        const b = roiPixels[p + 2];
        const srcLuma = 0.299 * r + 0.587 * g + 0.114 * b;
        // Preserve natural gloss/specular highlights & deep lip crease shading
        const lumaScale = srcLuma / targetLuma;
        const glazedR = Math.min(255, tr * lumaScale * 0.72 + ((r * tr) / 255) * 0.28);
        const glazedG = Math.min(255, tg * lumaScale * 0.72 + ((g * tg) / 255) * 0.28);
        const glazedB = Math.min(255, tb * lumaScale * 0.72 + ((b * tb) / 255) * 0.28);
        roiPixels[p] = clamp255(r + (glazedR - r) * w);
        roiPixels[p + 1] = clamp255(g + (glazedG - g) * w);
        roiPixels[p + 2] = clamp255(b + (glazedB - b) * w);
      }
    }

    // 7) Face Light (soft radial/oval fill light across shadow planes of the face)
    if (sliders.faceLight > 0) {
      const noseTip =
        face.landmarks.length > 4
          ? mapUvToRoiPx(face.landmarks[4], width, height, roiX, roiY, tileRect)
          : { x: roiW * 0.5, y: roiH * 0.5 };
      const strength = clamp01(sliders.faceLight / 100) * 0.28;
      const rx = Math.max(4, faceW * 0.52);
      const ry = Math.max(4, faceH * 0.52);

      for (let y = 0; y < roiH; y += 1) {
        const row = y * roiW;
        const dy = (y + 0.5 - noseTip.y) / ry;
        for (let x = 0; x < roiW; x += 1) {
          const i = row + x;
          const om = ovalMask[i];
          if (om <= 0.005) continue;
          const dx = (x + 0.5 - noseTip.x) / rx;
          const radFalloff = 1 - smoothstep(0.15, 1.15, Math.hypot(dx, dy));
          const w = om * (0.45 + 0.55 * radFalloff) * strength;
          if (w <= 0.003) continue;
          const p = i * 4;
          for (let c = 0; c < 3; c += 1) {
            const v = roiPixels[p + c];
            // Soft screen-like lift protects highlights while opening shadow planes
            roiPixels[p + c] = clamp255(v + (255 - v) * w * (1 - (v / 255) * 0.4));
          }
        }
      }
    }

    // 8) Face Slim (subtle landmark-guided lower-cheek / jawline contour warp)
    if (sliders.faceSlim > 0 && face.landmarks.length > 263) {
      const leftEye = mapUvToRoiPx(face.landmarks[33], width, height, roiX, roiY, tileRect);
      const rightEye = mapUvToRoiPx(face.landmarks[263], width, height, roiX, roiY, tileRect);
      const topForehead = mapUvToRoiPx(face.landmarks[10], width, height, roiX, roiY, tileRect);
      const chin = mapUvToRoiPx(face.landmarks[152], width, height, roiX, roiY, tileRect);

      const centerX = (leftEye.x + rightEye.x) * 0.5;
      const centerY = (topForehead.y + chin.y) * 0.54;
      // Face orientation axes (rightward = ex, downward = ey)
      let axX = rightEye.x - leftEye.x;
      let axY = rightEye.y - leftEye.y;
      const eyeDist = Math.hypot(axX, axY);
      if (eyeDist > 2) {
        axX /= eyeDist;
        axY /= eyeDist;
      } else {
        axX = 1;
        axY = 0;
      }
      const ayX = -axY;
      const ayY = axX;

      const halfW = Math.max(8, faceW * 0.52);
      const halfH = Math.max(8, faceH * 0.48);
      // Very subtle max shift (3.4% of half-face width) so jawline slimming stays natural
      const maxPullPx = halfW * 0.058 * clamp01(sliders.faceSlim / 100);
      const warped = new Uint8ClampedArray(roiPixels);

      for (let y = 0; y < roiH; y += 1) {
        const row = y * roiW;
        for (let x = 0; x < roiW; x += 1) {
          const rx = x + 0.5 - centerX;
          const ry = y + 0.5 - centerY;
          const lat = (rx * axX + ry * axY) / halfW; // -1..1 across width
          const vert = (rx * ayX + ry * ayY) / halfH; // -1 forehead, +1 chin

          // Lower cheek / jawline region ONLY; central nose/mouth/eyes column strictly zero!
          const absLat = Math.abs(lat);
          const latW = smoothstep(0.42, 0.88, absLat) * (1 - smoothstep(0.92, 1.38, absLat));
          const vertW = smoothstep(-0.22, 0.25, vert) * (1 - smoothstep(0.75, 1.18, vert));
          const disp = maxPullPx * latW * vertW;
          if (disp <= 0.08) continue;

          // Pull sample outward so cheeks/jawline move softly inward
          const sign = lat >= 0 ? 1 : -1;
          const sx = x + axX * sign * disp;
          const sy = y + axY * sign * disp;

          const x0 = Math.max(0, Math.min(roiW - 1, Math.floor(sx)));
          const y0 = Math.max(0, Math.min(roiH - 1, Math.floor(sy)));
          const x1 = Math.max(0, Math.min(roiW - 1, x0 + 1));
          const y1 = Math.max(0, Math.min(roiH - 1, y0 + 1));
          const fx = sx - x0;
          const fy = sy - y0;

          const p00 = (y0 * roiW + x0) * 4;
          const p10 = (y0 * roiW + x1) * 4;
          const p01 = (y1 * roiW + x0) * 4;
          const p11 = (y1 * roiW + x1) * 4;
          const dst = (row + x) * 4;
          for (let c = 0; c < 3; c += 1) {
            const v0 = roiPixels[p00 + c] * (1 - fx) + roiPixels[p10 + c] * fx;
            const v1 = roiPixels[p01 + c] * (1 - fx) + roiPixels[p11 + c] * fx;
            warped[dst + c] = clamp255(v0 * (1 - fy) + v1 * fy);
          }
        }
      }
      roiPixels.set(warped);
    }

    // Write processed ROI back into full image pixels
    for (let y = 0; y < roiH; y += 1) {
      const srcOff = y * roiW * 4;
      const dstOff = ((roiY + y) * width + roiX) * 4;
      pixels.set(roiPixels.subarray(srcOff, srcOff + roiW * 4), dstOff);
    }
  }
}

// ============================================================================
// AUTOMATIC BLEMISH DETECTOR (uses Spot Removal Heal engine for 100% crispness)
// ============================================================================

export function findAutoBlemishesInSkin(options: {
  source: CanvasImageSource;
  width: number;
  height: number;
  faces: EphemeralDetectedFace[];
  selectedFaceIndex: number;
  existingSpots: SpotItem[];
  maxNewSpots?: number;
}): SpotItem[] {
  const { source, width, height, faces, selectedFaceIndex, existingSpots, maxNewSpots = 8 } =
    options;
  if (!faces || faces.length === 0 || width < 16 || height < 16) return [];

  const available = Math.max(0, spotUtils.MAX_SPOTS - existingSpots.length);
  const limit = Math.min(available, maxNewSpots);
  if (limit <= 0) return [];

  // Sample on a clean normalized copy (~640px max) for fast consistent spot detection
  const scale = Math.min(1, 640 / Math.max(width, height));
  const dw = Math.max(32, Math.round(width * scale));
  const dh = Math.max(32, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = dw;
  canvas.height = dh;

  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];
    ctx.drawImage(source, 0, 0, dw, dh);
    const imgData = ctx.getImageData(0, 0, dw, dh);
    const data = imgData.data;

    const targetFaces =
      selectedFaceIndex >= 0 && faces[selectedFaceIndex]
        ? [faces[selectedFaceIndex]]
        : faces;

    const candidates: { u: number; v: number; score: number; faceWUv: number }[] = [];

    for (const face of targetFaces) {
      const oval = mapIndicesToRoiPolygon(face.landmarks, FACE_OVAL_INDICES, dw, dh, 0, 0);
      if (oval.length < 3) continue;
      let minX = dw;
      let minY = dh;
      let maxX = -1;
      let maxY = -1;
      for (const p of oval) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const fW = maxX - minX;
      const fH = maxY - minY;
      if (fW < 18 || fH < 18) continue;

      const x0 = Math.max(2, Math.floor(minX));
      const y0 = Math.max(2, Math.floor(minY));
      const x1 = Math.min(dw - 3, Math.ceil(maxX));
      const y1 = Math.min(dh - 3, Math.ceil(maxY));
      const roiW = x1 - x0 + 1;
      const roiH = y1 - y0 + 1;

      const margin = Math.max(3, fW * 0.045);
      const exPolys = [
        LEFT_EYE_INDICES,
        RIGHT_EYE_INDICES,
        LEFT_EYEBROW_INDICES,
        RIGHT_EYEBROW_INDICES,
        OUTER_LIPS_INDICES,
        LEFT_NOSTRIL_INDICES,
        RIGHT_NOSTRIL_INDICES,
      ].map((ring) => mapIndicesToRoiPolygon(face.landmarks, ring, dw, dh, x0, y0));

      const exMasks = exPolys.map((poly) =>
        rasterizeFeatheredPolygon(poly, roiW, roiH, margin, 'centered')
      );
      const safeSkin = rasterizeFeatheredPolygon(
        oval.map((p) => ({ x: p.x - x0, y: p.y - y0 })),
        roiW,
        roiH,
        Math.max(4, fW * 0.08),
        'inward'
      );

      // Ring radius (~3.5% of face width, clamped 3..7px) compares center pixel against clean skin ring
      const ringR = Math.max(3, Math.min(7, Math.round(fW * 0.036)));
      for (let ry = ringR; ry < roiH - ringR; ry += 2) {
        const iy = y0 + ry;
        const rRow = ry * roiW;
        for (let rx = ringR; rx < roiW - ringR; rx += 2) {
          const iMask = rRow + rx;
          if (safeSkin[iMask] < 0.72) continue;
          let excluded = false;
          for (const em of exMasks) {
            if (em[iMask] > 0.1) {
              excluded = true;
              break;
            }
          }
          if (excluded) continue;

          const ix = x0 + rx;
          const cp = (iy * dw + ix) * 4;
          const cr = data[cp];
          const cg = data[cp + 1];
          const cb = data[cp + 2];
          const cLuma = 0.299 * cr + 0.587 * cg + 0.114 * cb;
          const cRed = cr - cg;

          // Average 8 ring samples around pixel
          let sumL = 0;
          let sumRed = 0;
          let ringVariance = 0;
          const ringLumas: number[] = [];
          for (let a = 0; a < 8; a += 1) {
            const ang = (a * Math.PI) / 4;
            const sx = Math.max(0, Math.min(dw - 1, Math.round(ix + Math.cos(ang) * ringR)));
            const sy = Math.max(0, Math.min(dh - 1, Math.round(iy + Math.sin(ang) * ringR)));
            const sp = (sy * dw + sx) * 4;
            const sl = 0.299 * data[sp] + 0.587 * data[sp + 1] + 0.114 * data[sp + 2];
            const srd = data[sp] - data[sp + 1];
            sumL += sl;
            sumRed += srd;
            ringLumas.push(sl);
          }
          const avgL = sumL / 8;
          const avgRed = sumRed / 8;
          for (const rl of ringLumas) ringVariance += Math.abs(rl - avgL);
          ringVariance /= 8;

          // Target isolated dark blemishes or inflamed red spots where surrounding skin ring is fairly uniform
          const darkDiff = Math.max(0, avgL - cLuma);
          const redDiff = Math.max(0, cRed - avgRed);
          const anomaly = darkDiff * 1.15 + redDiff * 1.35;
          if (anomaly > 16 && ringVariance < 14) {
            candidates.push({
              u: (ix + 0.5) / dw,
              v: (iy + 0.5) / dh,
              score: anomaly - ringVariance * 0.45,
              faceWUv: face.box.width,
            });
          }
        }
      }
    }

    // Non-maximum suppression & clean donor selection
    candidates.sort((a, b) => b.score - a.score);
    const created: SpotItem[] = [];
    const spotRadius = 0.011;
    const minDistSq = Math.pow(spotRadius * 3.2, 2);

    for (const cand of candidates) {
      if (created.length >= limit) break;
      const tooCloseExisting = existingSpots.some(
        (s) => (s.x - cand.u) ** 2 + (s.y - cand.v) ** 2 < minDistSq
      );
      if (tooCloseExisting) continue;
      const tooCloseNew = created.some(
        (s) => (s.x - cand.u) ** 2 + (s.y - cand.v) ** 2 < minDistSq
      );
      if (tooCloseNew) continue;

      const rUv = Math.max(0.007, Math.min(0.022, cand.faceWUv * 0.042));
      const size = Math.round(spotUtils.spotRadiusToSize(rUv));

      // Pick calmest adjacent donor spot at ~2.8x radius
      let bestSrcU = clamp01(cand.u + rUv * 2.8);
      let bestSrcV = clamp01(cand.v);
      let bestDiff = Infinity;
      const targetPx = (Math.floor(cand.v * dh) * dw + Math.floor(cand.u * dw)) * 4;
      const tLuma =
        0.299 * data[targetPx] + 0.587 * data[targetPx + 1] + 0.114 * data[targetPx + 2];

      for (let a = 0; a < 8; a += 1) {
        const ang = (a * Math.PI) / 4;
        const du = clamp01(cand.u + Math.cos(ang) * rUv * 2.8);
        const dv = clamp01(cand.v + Math.sin(ang) * rUv * 2.8);
        const dp = (Math.min(dh - 1, Math.floor(dv * dh)) * dw + Math.min(dw - 1, Math.floor(du * dw))) * 4;
        const dLuma = 0.299 * data[dp] + 0.587 * data[dp + 1] + 0.114 * data[dp + 2];
        const diff = Math.abs(dLuma - tLuma);
        if (dLuma >= tLuma && diff < bestDiff) {
          bestDiff = diff;
          bestSrcU = du;
          bestSrcV = dv;
        }
      }

      created.push(
        spotUtils.createDefaultSpot(cand.u, cand.v, {
          mode: 'heal',
          size,
          opacity: 100,
          sourceX: bestSrcU,
          sourceY: bestSrcV,
        })
      );
    }

    return created;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

// ============================================================================
// SINGLETON CANVAS / RENDER ENTRYPOINT (matched with processLensBlurIfEnabled)
// ============================================================================

class VseRetouchEngine {
  private outCanvas: HTMLCanvasElement | null = null;

  public process(
    source: CanvasImageSource,
    width: number,
    height: number,
    retouch: RetouchState | undefined | null,
    options: RetouchProcessOptions = {}
  ): CanvasImageSource {
    if (!isRetouchActive(retouch) || width <= 0 || height <= 0) {
      return source;
    }

    const faces = getEphemeralFacesForKey(options.cacheKey) || [];
    const hasManualBrush =
      Boolean(retouch?.manualMode) &&
      Number(retouch?.manualSmoothing || 0) > 0.01 &&
      retouch?.manualBrushData instanceof Uint8Array &&
      retouch.manualBrushData.some((v) => v > 0);

    if (faces.length === 0 && !hasManualBrush) {
      return source;
    }

    if (!this.outCanvas) {
      this.outCanvas = document.createElement('canvas');
    }
    const c = this.outCanvas;
    if (c.width !== width || c.height !== height) {
      c.width = width;
      c.height = height;
    }
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return source;

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height);

    const refScale =
      typeof options.detailRadiusScale === 'number' && Number.isFinite(options.detailRadiusScale)
        ? Math.max(0.08, options.detailRadiusScale)
        : Math.max(width, height) / DEFAULT_PREVIEW_REFERENCE_EDGE;

    applyRetouchToImageData({
      pixels: imgData.data,
      width,
      height,
      faces,
      retouch: sanitizeRetouchState(retouch),
      detailRadiusScale: refScale,
      fastPreview: Boolean(options.fastPreview),
      tileRect: options.tileRect,
    });

    ctx.putImageData(imgData, 0, 0);
    return c;
  }
}

let singletonRetouchEngine: VseRetouchEngine | null = null;

export function getRetouchEngine(): VseRetouchEngine {
  if (!singletonRetouchEngine) {
    singletonRetouchEngine = new VseRetouchEngine();
  }
  return singletonRetouchEngine;
}

export function processRetouchIfEnabled(
  source: CanvasImageSource,
  width: number,
  height: number,
  retouch: RetouchState | undefined | null,
  options: RetouchProcessOptions = {}
): CanvasImageSource {
  if (!isRetouchActive(retouch)) {
    return source;
  }
  return getRetouchEngine().process(source, width, height, retouch, options);
}
