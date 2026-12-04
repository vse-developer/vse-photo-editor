import type { EditState } from '../types/editor';

export const HISTOGRAM_SAMPLE_MAX_EDGE = 256;
export const HISTOGRAM_DRAG_THROTTLE_MS = 100;
export const CLIPPING_OVERLAY_MAX_EDGE = 512;

export interface HistogramBinsData {
  rBins: Uint32Array;
  gBins: Uint32Array;
  bBins: Uint32Array;
  lBins: Uint32Array;
  hasShadowClipping: boolean;
  hasHighlightClipping: boolean;
}

export function getHistogramSourceRegion(
  editorCanvas: HTMLCanvasElement,
  activeTab: string,
  isComparingOriginal: boolean,
  editState: EditState
): { sx: number; sy: number; sw: number; sh: number } {
  const cw = editorCanvas.width;
  const ch = editorCanvas.height;
  if (!cw || !ch) return { sx: 0, sy: 0, sw: 0, sh: 0 };

  if (activeTab === 'crop' && !isComparingOriginal && editState?.crop) {
    const sx = Math.max(0, Math.min(cw - 1, Math.floor((editState.crop.x || 0) * cw)));
    const sy = Math.max(0, Math.min(ch - 1, Math.floor((editState.crop.y || 0) * ch)));
    const sw = Math.max(1, Math.min(cw - sx, Math.round((editState.crop.width || 1) * cw)));
    const sh = Math.max(1, Math.min(ch - sy, Math.round((editState.crop.height || 1) * ch)));
    return { sx, sy, sw, sh };
  }
  return { sx: 0, sy: 0, sw: cw, sh: ch };
}

export function computeHistogramFromCanvas(
  editorCanvas: HTMLCanvasElement,
  sampleCanvas: HTMLCanvasElement,
  sampleCtx: CanvasRenderingContext2D,
  activeTab: string,
  isComparingOriginal: boolean,
  editState: EditState,
  outBins: HistogramBinsData
): boolean {
  const { sx, sy, sw, sh } = getHistogramSourceRegion(
    editorCanvas,
    activeTab,
    isComparingOriginal,
    editState
  );
  if (!sw || !sh) return false;

  const longest = Math.max(sw, sh);
  const scale = longest > HISTOGRAM_SAMPLE_MAX_EDGE ? HISTOGRAM_SAMPLE_MAX_EDGE / longest : 1;
  const sampleW = Math.max(1, Math.round(sw * scale));
  const sampleH = Math.max(1, Math.round(sh * scale));

  if (sampleCanvas.width !== sampleW || sampleCanvas.height !== sampleH) {
    sampleCanvas.width = sampleW;
    sampleCanvas.height = sampleH;
  }

  sampleCtx.imageSmoothingEnabled = false;
  sampleCtx.clearRect(0, 0, sampleW, sampleH);
  sampleCtx.drawImage(editorCanvas, sx, sy, sw, sh, 0, 0, sampleW, sampleH);

  const imgData = sampleCtx.getImageData(0, 0, sampleW, sampleH);
  const data = imgData.data;

  outBins.rBins.fill(0);
  outBins.gBins.fill(0);
  outBins.bBins.fill(0);
  outBins.lBins.fill(0);

  let shadowClips = 0;
  let highlightClips = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = (54 * r + 183 * g + 19 * b + 128) >> 8;

    outBins.rBins[r] += 1;
    outBins.gBins[g] += 1;
    outBins.bBins[b] += 1;
    outBins.lBins[lum] += 1;

    if (r <= 1 && g <= 1 && b <= 1) shadowClips += 1;
    if (r >= 254 && g >= 254 && b >= 254) highlightClips += 1;
  }

  outBins.hasShadowClipping = shadowClips > 0;
  outBins.hasHighlightClipping = highlightClips > 0;
  return true;
}

function drawHistogramChannelArea(
  ctx: CanvasRenderingContext2D,
  bins: Uint32Array,
  smoothBuf: Float32Array,
  peak: number,
  width: number,
  height: number,
  fillStyle: string,
  strokeStyle: string
): void {
  smoothBuf[0] = bins[0];
  smoothBuf[255] = bins[255];
  for (let i = 1; i < 255; i += 1) {
    smoothBuf[i] = 0.25 * bins[i - 1] + 0.5 * bins[i] + 0.25 * bins[i + 1];
  }

  const maxH = Math.max(4, height - 4);
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let i = 0; i < 256; i += 1) {
    const x = (i / 255) * width;
    const norm = Math.min(1, smoothBuf[i] / peak);
    const y = height - norm * maxH;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();

  ctx.beginPath();
  for (let i = 0; i < 256; i += 1) {
    const x = (i / 255) * width;
    const norm = Math.min(1, smoothBuf[i] / peak);
    const y = height - norm * maxH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawHistogramGraph(
  histogramCanvas: HTMLCanvasElement,
  histogramCtx: CanvasRenderingContext2D,
  bins: HistogramBinsData,
  smoothBuf: Float32Array
): void {
  const rectW = histogramCanvas.clientWidth;
  const rectH = histogramCanvas.clientHeight;
  if (!rectW || !rectH) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pxW = Math.max(1, Math.round(rectW * dpr));
  const pxH = Math.max(1, Math.round(rectH * dpr));
  if (histogramCanvas.width !== pxW || histogramCanvas.height !== pxH) {
    histogramCanvas.width = pxW;
    histogramCanvas.height = pxH;
  }

  histogramCtx.save();
  histogramCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  histogramCtx.clearRect(0, 0, rectW, rectH);

  histogramCtx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  histogramCtx.lineWidth = 1;
  for (let q = 1; q <= 3; q += 1) {
    const gx = Math.round((rectW * q) / 4) + 0.5;
    histogramCtx.beginPath();
    histogramCtx.moveTo(gx, 0);
    histogramCtx.lineTo(gx, rectH);
    histogramCtx.stroke();
  }

  let peak = 0;
  for (let i = 2; i <= 253; i += 1) {
    if (bins.lBins[i] > peak) peak = bins.lBins[i];
    if (bins.rBins[i] > peak) peak = bins.rBins[i];
    if (bins.gBins[i] > peak) peak = bins.gBins[i];
    if (bins.bBins[i] > peak) peak = bins.bBins[i];
  }
  if (peak <= 0) {
    for (let i = 0; i < 256; i += 1) {
      if (bins.lBins[i] > peak) peak = bins.lBins[i];
      if (bins.rBins[i] > peak) peak = bins.rBins[i];
      if (bins.gBins[i] > peak) peak = bins.gBins[i];
      if (bins.bBins[i] > peak) peak = bins.bBins[i];
    }
  }
  if (peak <= 0) {
    histogramCtx.restore();
    return;
  }

  histogramCtx.globalCompositeOperation = 'source-over';
  drawHistogramChannelArea(
    histogramCtx,
    bins.lBins,
    smoothBuf,
    peak,
    rectW,
    rectH,
    'rgba(148, 163, 184, 0.36)',
    'rgba(226, 232, 240, 0.48)'
  );

  histogramCtx.globalCompositeOperation = 'screen';
  drawHistogramChannelArea(
    histogramCtx,
    bins.rBins,
    smoothBuf,
    peak,
    rectW,
    rectH,
    'rgba(239, 68, 68, 0.48)',
    'rgba(248, 113, 113, 0.8)'
  );
  drawHistogramChannelArea(
    histogramCtx,
    bins.gBins,
    smoothBuf,
    peak,
    rectW,
    rectH,
    'rgba(34, 197, 94, 0.48)',
    'rgba(74, 222, 128, 0.8)'
  );
  drawHistogramChannelArea(
    histogramCtx,
    bins.bBins,
    smoothBuf,
    peak,
    rectW,
    rectH,
    'rgba(59, 130, 246, 0.52)',
    'rgba(96, 165, 250, 0.85)'
  );

  histogramCtx.globalCompositeOperation = 'source-over';
  histogramCtx.restore();
}

export function renderClippingOverlay(
  editorCanvas: HTMLCanvasElement,
  clipWorkCanvas: HTMLCanvasElement,
  clipWorkCtx: CanvasRenderingContext2D,
  clippingOverlayCanvas: HTMLCanvasElement,
  clippingOverlayCtx: CanvasRenderingContext2D,
  showShadowClipping: boolean,
  showHighlightClipping: boolean
): boolean {
  const cw = editorCanvas.width;
  const ch = editorCanvas.height;
  if (!cw || !ch || (!showShadowClipping && !showHighlightClipping)) {
    return false;
  }

  const longest = Math.max(cw, ch);
  const scale = longest > CLIPPING_OVERLAY_MAX_EDGE ? CLIPPING_OVERLAY_MAX_EDGE / longest : 1;
  const ow = Math.max(1, Math.round(cw * scale));
  const oh = Math.max(1, Math.round(ch * scale));

  if (clipWorkCanvas.width !== ow || clipWorkCanvas.height !== oh) {
    clipWorkCanvas.width = ow;
    clipWorkCanvas.height = oh;
  }
  clipWorkCtx.imageSmoothingEnabled = false;
  clipWorkCtx.clearRect(0, 0, ow, oh);
  clipWorkCtx.drawImage(editorCanvas, 0, 0, ow, oh);

  const srcData = clipWorkCtx.getImageData(0, 0, ow, oh);
  const src = srcData.data;

  if (clippingOverlayCanvas.width !== ow || clippingOverlayCanvas.height !== oh) {
    clippingOverlayCanvas.width = ow;
    clippingOverlayCanvas.height = oh;
  }
  const outImg = clippingOverlayCtx.createImageData(ow, oh);
  const out = outImg.data;

  for (let i = 0; i < src.length; i += 4) {
    if (src[i + 3] === 0) continue;
    const r = src[i];
    const g = src[i + 1];
    const b = src[i + 2];

    if (showShadowClipping && r <= 1 && g <= 1 && b <= 1) {
      out[i] = 59;
      out[i + 1] = 130;
      out[i + 2] = 246;
      out[i + 3] = 215;
    } else if (showHighlightClipping && r >= 254 && g >= 254 && b >= 254) {
      out[i] = 239;
      out[i + 1] = 68;
      out[i + 2] = 68;
      out[i + 3] = 215;
    }
  }

  clippingOverlayCtx.putImageData(outImg, 0, 0);
  return true;
}
