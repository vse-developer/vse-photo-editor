import { ASPECT_RATIOS, MIN_CROP_SIZE } from './editState';
import { computeStraightenScale, getOrientedDimensions } from './imagePipeline';
import {
  applyMat3Point,
  buildPerspectiveTransform,
  hasPerspectiveWarpNeeded,
  type Mat3,
} from './perspective';
import {
  computeFocusBlurFactorAtUv,
  computeLensBlurLinearGeometry,
  getLensBlurBrushOverlayRadiusPx,
  sampleBrushAtUv,
} from './lensBlur';
import {
  getRetouchBrushOverlayRadiusPx,
  type EphemeralDetectedFace,
} from './retouch';
import { isAiMask, isAiMaskType } from './aiMasking';
import type {
  AiMask,
  BrushMask,
  CropState,
  EditState,
  LensBlurState,
  MaskItem,
  PerspectiveGuideLine,
  RetouchState,
  SpotItem,
} from '../types/editor';
import type { PixelSampleBuffer } from './autoTone';

export interface MaskTransformContext {
  srcW: number;
  srcH: number;
  aspect: number;
  oriented: { width: number; height: number };
  crop: { x: number; y: number; width: number; height: number };
  outW: number;
  outH: number;
  offsetX: number;
  offsetY: number;
  rectW: number;
  rectH: number;
  wrapW: number;
  wrapH: number;
  totalAngleRad: number;
  cosA: number;
  sinA: number;
  fillScale: number;
  /** Non-null when Perspective Fix warp is active: maps source UV [0..1] -> outPx [0..outW, 0..outH] */
  uvToOutPx: Mat3 | null;
  /** Inverse mapping outPx [0..outW, 0..outH] -> source UV [0..1] */
  outPxToUv: Mat3 | null;
  /** Oriented norm [0..1] (pre-perspective) <-> outPx [0..outW, 0..outH] used for Guided Upright lines */
  orientedUvToOutPx: Mat3 | null;
  outPxToOrientedUv: Mat3 | null;
}

export interface DisplayedCanvasRect {
  left: number;
  top: number;
  width: number;
  height: number;
  wrapW: number;
  wrapH: number;
  scale: number;
}

export const MASK_HANDLE_HIT_RADIUS = 28;
export const SPOT_TOUCH_HIT_RADIUS = 26;
export const GUIDE_HANDLE_HIT_RADIUS = 28;

export function buildMaskTransformContext(
  srcW: number,
  srcH: number,
  dispRect: DisplayedCanvasRect,
  editState: EditState,
  applyCropBounds: boolean
): MaskTransformContext | null {
  if (!srcW || !srcH || !dispRect.width || !dispRect.height) return null;
  const aspect = srcW / Math.max(1, srcH);
  const oriented = getOrientedDimensions(srcW, srcH, editState.rotation);
  const crop = applyCropBounds ? editState.crop : { x: 0, y: 0, width: 1, height: 1 };
  const outW = Math.max(1, Math.round(crop.width * oriented.width));
  const outH = Math.max(1, Math.round(crop.height * oriented.height));
  const totalAngleRad = ((editState.rotation + editState.straighten) * Math.PI) / 180;
  const fillScale = computeStraightenScale(oriented.width, oriented.height, editState.straighten);

  let uvToOutPx: Mat3 | null = null;
  let outPxToUv: Mat3 | null = null;
  let orientedUvToOutPx: Mat3 | null = null;
  let outPxToOrientedUv: Mat3 | null = null;

  const perspActive = hasPerspectiveWarpNeeded(editState);
  const spec = buildPerspectiveTransform(srcW, srcH, editState, applyCropBounds, {
    outW,
    outH,
  });
  if (perspActive) {
    uvToOutPx = spec.uvToOutPx;
    outPxToUv = spec.outPxToUv;
  }

  const normRot = (((Math.round((editState.rotation || 0) / 90) * 90) % 360) + 360) % 360;
  let orientUvToSrcUvMat: Mat3;
  let srcUvToOrientUvMat: Mat3;
  if (normRot === 90) {
    orientUvToSrcUvMat = [0, 1, 0, -1, 0, 1, 0, 0, 1];
    srcUvToOrientUvMat = [0, -1, 1, 1, 0, 0, 0, 0, 1];
  } else if (normRot === 180) {
    orientUvToSrcUvMat = [-1, 0, 1, 0, -1, 1, 0, 0, 1];
    srcUvToOrientUvMat = [-1, 0, 1, 0, -1, 1, 0, 0, 1];
  } else if (normRot === 270) {
    orientUvToSrcUvMat = [0, -1, 1, 1, 0, 0, 0, 0, 1];
    srcUvToOrientUvMat = [0, 1, 0, -1, 0, 1, 0, 0, 1];
  } else {
    orientUvToSrcUvMat = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    srcUvToOrientUvMat = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  }

  const mul3 = (a: Mat3, b: Mat3): Mat3 => [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];

  orientedUvToOutPx = mul3(spec.uvToOutPx, orientUvToSrcUvMat);
  outPxToOrientedUv = mul3(srcUvToOrientUvMat, spec.outPxToUv);

  return {
    srcW,
    srcH,
    aspect,
    oriented,
    crop,
    outW,
    outH,
    offsetX: dispRect.left,
    offsetY: dispRect.top,
    rectW: dispRect.width,
    rectH: dispRect.height,
    wrapW: dispRect.wrapW,
    wrapH: dispRect.wrapH,
    totalAngleRad,
    cosA: Math.cos(totalAngleRad),
    sinA: Math.sin(totalAngleRad),
    fillScale,
    uvToOutPx,
    outPxToUv,
    orientedUvToOutPx,
    outPxToOrientedUv,
  };
}

export function sourceUvToOverlayPx(
  u: number,
  v: number,
  ctx: MaskTransformContext
): { x: number; y: number } {
  if (ctx.uvToOutPx) {
    const outPt = applyMat3Point(ctx.uvToOutPx, u, v);
    return {
      x: ctx.offsetX + (outPt.x / ctx.outW) * ctx.rectW,
      y: ctx.offsetY + (outPt.y / ctx.outH) * ctx.rectH,
    };
  }
  const sx = (u - 0.5) * ctx.srcW;
  const sy = (v - 0.5) * ctx.srcH;
  const rx = ctx.fillScale * (sx * ctx.cosA - sy * ctx.sinA);
  const ry = ctx.fillScale * (sx * ctx.sinA + sy * ctx.cosA);
  const pxOut = rx + ctx.oriented.width * 0.5 - ctx.crop.x * ctx.oriented.width;
  const pyOut = ry + ctx.oriented.height * 0.5 - ctx.crop.y * ctx.oriented.height;
  return {
    x: ctx.offsetX + (pxOut / ctx.outW) * ctx.rectW,
    y: ctx.offsetY + (pyOut / ctx.outH) * ctx.rectH,
  };
}

export function overlayPxToSourceUv(
  px: number,
  py: number,
  ctx: MaskTransformContext
): { u: number; v: number } {
  const localPx = px - ctx.offsetX;
  const localPy = py - ctx.offsetY;
  const pxOut = (localPx / ctx.rectW) * ctx.outW;
  const pyOut = (localPy / ctx.rectH) * ctx.outH;
  if (ctx.outPxToUv) {
    const uvPt = applyMat3Point(ctx.outPxToUv, pxOut, pyOut);
    return { u: uvPt.x, v: uvPt.y };
  }
  const rx = pxOut - ctx.oriented.width * 0.5 + ctx.crop.x * ctx.oriented.width;
  const ry = pyOut - ctx.oriented.height * 0.5 + ctx.crop.y * ctx.oriented.height;
  const sx = (rx * ctx.cosA + ry * ctx.sinA) / ctx.fillScale;
  const sy = (-rx * ctx.sinA + ry * ctx.cosA) / ctx.fillScale;
  return {
    u: sx / ctx.srcW + 0.5,
    v: sy / ctx.srcH + 0.5,
  };
}

export function orientedUvToOverlayPx(
  ou: number,
  ov: number,
  ctx: MaskTransformContext
): { x: number; y: number } {
  const normPt = applyMat3Point(
    ctx.orientedUvToOutPx || [ctx.outW, 0, 0, 0, ctx.outH, 0, 0, 0, 1],
    ou,
    ov
  );
  return {
    x: ctx.offsetX + (normPt.x / ctx.outW) * ctx.rectW,
    y: ctx.offsetY + (normPt.y / ctx.outH) * ctx.rectH,
  };
}

export function overlayPxToOrientedUv(
  px: number,
  py: number,
  ctx: MaskTransformContext
): { ou: number; ov: number } {
  const localPx = px - ctx.offsetX;
  const localPy = py - ctx.offsetY;
  const pxOut = (localPx / ctx.rectW) * ctx.outW;
  const pyOut = (localPy / ctx.rectH) * ctx.outH;
  if (ctx.outPxToOrientedUv) {
    const uvPt = applyMat3Point(ctx.outPxToOrientedUv, pxOut, pyOut);
    return { ou: uvPt.x, ov: uvPt.y };
  }
  return { ou: pxOut / ctx.outW, ov: pyOut / ctx.outH };
}

export function drawPerspectiveOverlayCanvas(options: {
  canvas: HTMLCanvasElement;
  tx: MaskTransformContext;
  showGrid: boolean;
  guidedMode: boolean;
  guidedLines: PerspectiveGuideLine[];
  activeGuideIndex: number;
  dispRect: DisplayedCanvasRect;
}) {
  const { canvas, tx, showGrid, guidedMode, guidedLines, activeGuideIndex, dispRect } = options;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tx.wrapW, tx.wrapH);

  // 1) Optional Perspective Grid across displayed photo rect
  if (showGrid && dispRect.width > 8 && dispRect.height > 8) {
    const cols = 6;
    const rows = 6;
    ctx.save();
    ctx.beginPath();
    ctx.rect(dispRect.left, dispRect.top, dispRect.width, dispRect.height);
    ctx.clip();

    for (let c = 1; c < cols; c += 1) {
      const x = dispRect.left + (dispRect.width * c) / cols;
      const isCenter = c === cols / 2;
      ctx.beginPath();
      ctx.moveTo(x, dispRect.top);
      ctx.lineTo(x, dispRect.top + dispRect.height);
      ctx.lineWidth = isCenter ? 1.5 : 1;
      ctx.strokeStyle = isCenter ? 'rgba(46, 196, 182, 0.72)' : 'rgba(247, 245, 240, 0.34)';
      ctx.stroke();
    }
    for (let r = 1; r < rows; r += 1) {
      const y = dispRect.top + (dispRect.height * r) / rows;
      const isCenter = r === rows / 2;
      ctx.beginPath();
      ctx.moveTo(dispRect.left, y);
      ctx.lineTo(dispRect.left + dispRect.width, y);
      ctx.lineWidth = isCenter ? 1.5 : 1;
      ctx.strokeStyle = isCenter ? 'rgba(46, 196, 182, 0.72)' : 'rgba(247, 245, 240, 0.34)';
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(245, 166, 35, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(dispRect.left + 0.5, dispRect.top + 0.5, dispRect.width - 1, dispRect.height - 1);
    ctx.restore();
  }

  // 2) Guided Upright lines (drawn only when Guided mode is active or lines exist during Geometry)
  if ((guidedMode || guidedLines.length > 0) && Array.isArray(guidedLines)) {
    guidedLines.forEach((ln, idx) => {
      const p1 = orientedUvToOverlayPx(ln.x1, ln.y1, tx);
      const p2 = orientedUvToOverlayPx(ln.x2, ln.y2, tx);
      const isActive = idx === activeGuideIndex;

      // Classify guide orientation in oriented normalized space
      const dx = Math.abs(ln.x2 - ln.x1) * tx.oriented.width;
      const dy = Math.abs(ln.y2 - ln.y1) * tx.oriented.height;
      const axisTag = dy >= dx ? 'V' : 'H';
      const lineColor = isActive ? '#F5A623' : '#2EC4B6';

      ctx.save();
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(20, 33, 61, 0.85)';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = lineColor;
      ctx.stroke();

      // Axis tag pill cleanly positioned at line midpoint
      const midX = (p1.x + p2.x) * 0.5;
      const midY = (p1.y + p2.y) * 0.5;
      ctx.fillStyle = '#14213D';
      ctx.beginPath();
      ctx.arc(midX, midY, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = lineColor;
      ctx.stroke();
      ctx.fillStyle = '#F7F5F0';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(axisTag, midX, midY + 0.5);

      // Large draggable endpoints
      [p1, p2].forEach((pt) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 11, 0, Math.PI * 2);
        ctx.fillStyle = '#14213D';
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = lineColor;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#F7F5F0';
        ctx.fill();
      });
      ctx.restore();
    });
  }

  ctx.restore();
}

export function getRadialRimPointsUv(
  mask: { cx: number; cy: number; rx: number; ry: number; angle: number },
  aspect: number
) {
  const cosM = Math.cos(mask.angle || 0);
  const sinM = Math.sin(mask.angle || 0);
  const rx = Math.max(0.02, mask.rx || 0.25);
  const ry = Math.max(0.02, mask.ry || 0.25);
  return {
    center: { u: mask.cx, v: mask.cy },
    right: { u: mask.cx + (cosM * rx) / aspect, v: mask.cy + sinM * rx },
    left: { u: mask.cx - (cosM * rx) / aspect, v: mask.cy - sinM * rx },
    bottom: { u: mask.cx - (sinM * ry) / aspect, v: mask.cy + cosM * ry },
    top: { u: mask.cx + (sinM * ry) / aspect, v: mask.cy - cosM * ry },
  };
}

export function getBrushOverlayRadiusPx(mask: BrushMask | AiMask, tx: MaskTransformContext): number {
  const minRectDim = Math.min(tx.rectW, tx.rectH);
  const sizeNorm = Math.max(5, Math.min(100, mask.brushSize ?? 35)) / 100;
  return Math.max(4, minRectDim * (0.015 + sizeNorm * 0.145));
}

export function getSpotOverlayRadiusPx(spot: SpotItem, tx: MaskTransformContext): number {
  const minRectDim = Math.min(tx.rectW, tx.rectH);
  return Math.max(6, Math.min(minRectDim * 0.28, (spot.radius || 0.03) * minRectDim));
}

function drawOverlayHandle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  style: { radius?: number; fill?: string; stroke?: string; lineWidth?: number; innerRing?: string }
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, style.radius || 9, 0, Math.PI * 2);
  if (style.fill) {
    ctx.fillStyle = style.fill;
    ctx.fill();
  }
  ctx.lineWidth = style.lineWidth || 2.5;
  ctx.strokeStyle = style.stroke || '#0d0f12';
  ctx.stroke();

  if (style.innerRing) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2, (style.radius || 9) - 3.5), 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = style.innerRing;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawMaskOverlayCanvas(options: {
  canvas: HTMLCanvasElement;
  tx: MaskTransformContext;
  masks: MaskItem[];
  selectedMaskId: string | null;
  brushCursorPos: { x: number; y: number } | null;
  brushEraseMode: boolean;
}) {
  const { canvas, tx, masks, selectedMaskId, brushCursorPos, brushEraseMode } = options;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tx.wrapW, tx.wrapH);

  const activeMask = masks.find((m) => m.id === selectedMaskId) || null;

  masks.forEach((m) => {
    if ((activeMask && m.id === activeMask.id) || (m.type !== 'radial' && m.type !== 'linear')) {
      return;
    }
    const p =
      m.type === 'radial'
        ? sourceUvToOverlayPx(m.cx, m.cy, tx)
        : sourceUvToOverlayPx((m.x1 + m.x2) * 0.5, (m.y1 + m.y2) * 0.5, tx);
    drawOverlayHandle(ctx, p.x, p.y, {
      radius: 6,
      fill: 'rgba(248, 250, 252, 0.45)',
      stroke: 'rgba(13, 15, 18, 0.85)',
      lineWidth: 2,
    });
  });

  if (!activeMask) {
    ctx.restore();
    return;
  }

  if (activeMask.type === 'brush' || isAiMask(activeMask)) {
    const rasterMask: BrushMask | AiMask = activeMask;
    if (isAiMask(rasterMask) && rasterMask.type === 'ai_tap' && Array.isArray(rasterMask.tapPoints)) {
      rasterMask.tapPoints.forEach((pt) => {
        const px = sourceUvToOverlayPx(pt.x, pt.y, tx);
        ctx.save();
        ctx.beginPath();
        ctx.arc(px.x, px.y, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#14213D';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#2EC4B6';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px.x, px.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#F7F5F0';
        ctx.fill();
        ctx.restore();
      });
    }
    if (brushCursorPos) {
      const radiusPx = getBrushOverlayRadiusPx(rasterMask, tx);
      const featherNorm = Math.max(0, Math.min(1, (rasterMask.feather ?? 50) / 100));
      const innerR = radiusPx * (1 - featherNorm * 0.96);

      if (featherNorm > 0.08 && innerR >= 2 && innerR < radiusPx - 2) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(brushCursorPos.x, brushCursorPos.y, innerR, 0, Math.PI * 2);
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.stroke();
        ctx.restore();
      }

      ctx.beginPath();
      ctx.arc(brushCursorPos.x, brushCursorPos.y, radiusPx, 0, Math.PI * 2);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(13, 15, 18, 0.78)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(brushCursorPos.x, brushCursorPos.y, radiusPx, 0, Math.PI * 2);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = isAiMask(rasterMask)
        ? brushEraseMode
          ? '#FF6B5B'
          : '#2EC4B6'
        : brushEraseMode
          ? '#fca5a5'
          : '#ffffff';
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (activeMask.type === 'radial') {
    const cosM = Math.cos(activeMask.angle || 0);
    const sinM = Math.sin(activeMask.angle || 0);
    const rx = Math.max(0.02, activeMask.rx || 0.25);
    const ry = Math.max(0.02, activeMask.ry || 0.25);
    const featherNorm = Math.max(0, Math.min(1, (activeMask.feather ?? 50) / 100));
    const innerScale = Math.max(0.015, 1.0 - featherNorm * 0.985);
    const steps = 72;

    if (innerScale < 0.95) {
      ctx.save();
      ctx.beginPath();
      for (let s = 0; s <= steps; s += 1) {
        const theta = (s / steps) * Math.PI * 2;
        const lx = rx * innerScale * Math.cos(theta);
        const ly = ry * innerScale * Math.sin(theta);
        const u = activeMask.cx + (lx * cosM - ly * sinM) / tx.aspect;
        const v = activeMask.cy + (lx * sinM + ly * cosM);
        const pt = sourceUvToOverlayPx(u, v, tx);
        if (s === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.stroke();
      ctx.restore();
    }

    const strokeEllipse = (strokeStyle: string, lineWidth: number) => {
      ctx.beginPath();
      for (let s = 0; s <= steps; s += 1) {
        const theta = (s / steps) * Math.PI * 2;
        const lx = rx * Math.cos(theta);
        const ly = ry * Math.sin(theta);
        const u = activeMask.cx + (lx * cosM - ly * sinM) / tx.aspect;
        const v = activeMask.cy + (lx * sinM + ly * cosM);
        const pt = sourceUvToOverlayPx(u, v, tx);
        if (s === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = strokeStyle;
      ctx.stroke();
    };
    strokeEllipse('rgba(13, 15, 18, 0.75)', 4);
    strokeEllipse('#ffffff', 2);

    const rim = getRadialRimPointsUv(activeMask, tx.aspect);
    const pCenter = sourceUvToOverlayPx(rim.center.u, rim.center.v, tx);
    [rim.left, rim.right, rim.top, rim.bottom].forEach((uv) => {
      const pt = sourceUvToOverlayPx(uv.u, uv.v, tx);
      drawOverlayHandle(ctx, pt.x, pt.y, {
        radius: 8,
        fill: '#f8fafc',
        stroke: '#0d0f12',
        lineWidth: 2.5,
      });
    });
    drawOverlayHandle(ctx, pCenter.x, pCenter.y, {
      radius: 10,
      fill: '#38bdf8',
      stroke: '#0d0f12',
      lineWidth: 2.5,
      innerRing: '#f8fafc',
    });
  } else if (activeMask.type === 'linear') {
    const pStart = sourceUvToOverlayPx(activeMask.x1, activeMask.y1, tx);
    const pEnd = sourceUvToOverlayPx(activeMask.x2, activeMask.y2, tx);
    const pMid = {
      x: (pStart.x + pEnd.x) * 0.5,
      y: (pStart.y + pEnd.y) * 0.5,
    };

    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pStart.x, pStart.y);
    ctx.lineTo(pEnd.x, pEnd.y);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = 'rgba(13, 15, 18, 0.78)';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pStart.x, pStart.y);
    ctx.lineTo(pEnd.x, pEnd.y);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    drawOverlayHandle(ctx, pStart.x, pStart.y, {
      radius: 10,
      fill: '#38bdf8',
      stroke: '#0d0f12',
      lineWidth: 2.5,
    });
    drawOverlayHandle(ctx, pMid.x, pMid.y, {
      radius: 9,
      fill: '#f8fafc',
      stroke: '#0d0f12',
      lineWidth: 2.5,
      innerRing: '#38bdf8',
    });
    drawOverlayHandle(ctx, pEnd.x, pEnd.y, {
      radius: 10,
      fill: 'rgba(13, 15, 18, 0.72)',
      stroke: '#f8fafc',
      lineWidth: 2.5,
    });
  }

  ctx.restore();
}

export interface BrushStrokeState {
  baseData: Uint8Array;
  strokeAlpha: Float32Array;
  erase: boolean;
  lastUv: { u: number; v: number };
  painted: boolean;
}

export function stampBrushSegment(
  mask: (BrushMask | AiMask) & { maskVersion?: number },
  strokeState: BrushStrokeState,
  tx: MaskTransformContext,
  uv0: { u: number; v: number },
  uv1: { u: number; v: number }
): void {
  const mw = mask.maskWidth | 0;
  const mh = mask.maskHeight | 0;
  if (mw <= 0 || mh <= 0 || !mask.maskData) return;

  const mx0 = uv0.u * mw - 0.5;
  const my0 = uv0.v * mh - 0.5;
  const mx1 = uv1.u * mw - 0.5;
  const my1 = uv1.v * mh - 0.5;

  const radiusOverlayPx = getBrushOverlayRadiusPx(mask, tx);
  const overlayPxPerMaskX = tx.fillScale * (tx.srcW / mw) * (tx.rectW / tx.outW);
  const overlayPxPerMaskY = tx.fillScale * (tx.srcH / mh) * (tx.rectH / tx.outH);
  const overlayPxPerMask = (overlayPxPerMaskX + overlayPxPerMaskY) * 0.5;
  const radiusMask = Math.max(0.75, radiusOverlayPx / Math.max(0.01, overlayPxPerMask));

  const isAi = isAiMaskType(mask.type);
  const featherNorm = Math.max(0, Math.min(1, (mask.feather ?? 50) / 100));
  const innerR = radiusMask * (1 - featherNorm * 0.96);
  const featherSpan = Math.max(0.5, radiusMask - innerR);
  const flowNorm = isAi
    ? 1.0
    : Math.max(0.01, Math.min(1, ((mask as BrushMask).flow ?? 80) / 100));

  const dx = mx1 - mx0;
  const dy = my1 - my0;
  const dist = Math.hypot(dx, dy);
  const stepSize = Math.max(0.45, radiusMask * 0.22);
  const steps = Math.max(1, Math.ceil(dist / stepSize));

  let dirtyMinX = mw;
  let dirtyMinY = mh;
  let dirtyMaxX = -1;
  let dirtyMaxY = -1;

  const strokeAlpha = strokeState.strokeAlpha;
  const rCeil = Math.ceil(radiusMask);

  for (let s = 0; s <= steps; s += 1) {
    const frac = steps === 0 ? 1 : s / steps;
    const cx = mx0 + dx * frac;
    const cy = my0 + dy * frac;

    const minX = Math.max(0, Math.floor(cx - rCeil));
    const maxX = Math.min(mw - 1, Math.ceil(cx + rCeil));
    const minY = Math.max(0, Math.floor(cy - rCeil));
    const maxY = Math.min(mh - 1, Math.ceil(cy + rCeil));

    if (minX > maxX || minY > maxY) continue;
    if (minX < dirtyMinX) dirtyMinX = minX;
    if (minY < dirtyMinY) dirtyMinY = minY;
    if (maxX > dirtyMaxX) dirtyMaxX = maxX;
    if (maxY > dirtyMaxY) dirtyMaxY = maxY;

    for (let py = minY; py <= maxY; py += 1) {
      const pdy = py - cy;
      const rowOff = py * mw;
      for (let px = minX; px <= maxX; px += 1) {
        const pdx = px - cx;
        const d = Math.hypot(pdx, pdy);
        if (d >= radiusMask) continue;

        let dabAlpha = 1;
        if (d > innerR) {
          const t = Math.max(0, Math.min(1, (d - innerR) / featherSpan));
          dabAlpha = 1 - t * t * (3 - 2 * t);
        }
        const idx = rowOff + px;
        if (dabAlpha > strokeAlpha[idx]) {
          strokeAlpha[idx] = dabAlpha;
        }
      }
    }
  }

  if (dirtyMaxX < dirtyMinX || dirtyMaxY < dirtyMinY) return;

  const baseData = strokeState.baseData;
  const outData = mask.maskData;
  const aiBaseTarget = isAi ? (mask as AiMask).baseData : null;
  const isInvertedAi = isAi && Boolean((mask as AiMask).invert);
  const erase = strokeState.erase;

  for (let py = dirtyMinY; py <= dirtyMaxY; py += 1) {
    const rowOff = py * mw;
    for (let px = dirtyMinX; px <= dirtyMaxX; px += 1) {
      const idx = rowOff + px;
      const sa = strokeAlpha[idx] * flowNorm;
      if (sa <= 0) continue;
      const baseVal = baseData[idx] / 255;
      const nextVal = erase ? baseVal * (1 - sa) : baseVal + (1 - baseVal) * sa;
      const nextByte = Math.max(0, Math.min(255, Math.round(nextVal * 255)));
      outData[idx] = nextByte;
      if (aiBaseTarget && idx < aiBaseTarget.length) {
        aiBaseTarget[idx] = isInvertedAi ? 255 - nextByte : nextByte;
      }
    }
  }

  mask.maskVersion = (mask.maskVersion || 0) + 1;
  strokeState.painted = true;
}

export function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function samplePreviewPixelStats(imgData: PixelSampleBuffer, u: number, v: number) {
  const w = imgData.width;
  const h = imgData.height;
  const data = imgData.data;
  const x = Math.max(0, Math.min(w - 1, Math.round(u * (w - 1))));
  const y = Math.max(0, Math.min(h - 1, Math.round(v * (h - 1))));
  const idx = (y * w + x) * 4;
  const r = data[idx];
  const g = data[idx + 1];
  const b = data[idx + 2];
  const xNext = Math.min(w - 1, x + 1);
  const yNext = Math.min(h - 1, y + 1);
  const idxR = (y * w + xNext) * 4;
  const idxD = (yNext * w + x) * 4;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const lumR = 0.2126 * data[idxR] + 0.7152 * data[idxR + 1] + 0.0722 * data[idxR + 2];
  const lumD = 0.2126 * data[idxD] + 0.7152 * data[idxD + 1] + 0.0722 * data[idxD + 2];
  const grad = Math.abs(lumR - lum) + Math.abs(lumD - lum);
  return { r, g, b, lum, grad };
}

export function findBestSpotSourceUv(
  imgData: PixelSampleBuffer | null,
  fallbackW: number,
  fallbackH: number,
  txU: number,
  txV: number,
  radius: number,
  existingSpots: SpotItem[]
): { sourceX: number; sourceY: number } {
  const w = imgData ? imgData.width : fallbackW || 100;
  const h = imgData ? imgData.height : fallbackH || 100;
  const aspect = w / Math.max(1, h);
  const radU = radius * Math.min(1, 1 / Math.max(0.001, aspect));
  const radV = radius * Math.min(1, aspect);

  const fallbackDirX = txU > 0.7 ? -1 : 1;
  const fallbackDirY = txV > 0.7 ? -1 : 1;
  let bestU = Math.max(0.02, Math.min(0.98, txU + fallbackDirX * radU * 2.5));
  let bestV = Math.max(0.02, Math.min(0.98, txV + fallbackDirY * radV * 2.5));

  if (!imgData) {
    return { sourceX: bestU, sourceY: bestV };
  }

  let ringR = 0;
  let ringG = 0;
  let ringB = 0;
  let ringLum = 0;
  let ringGrad = 0;
  const ringSamples = 16;
  for (let i = 0; i < ringSamples; i += 1) {
    const ang = (i / ringSamples) * Math.PI * 2;
    const su = Math.max(0, Math.min(1, txU + Math.cos(ang) * radU * 1.45));
    const sv = Math.max(0, Math.min(1, txV + Math.sin(ang) * radV * 1.45));
    const st = samplePreviewPixelStats(imgData, su, sv);
    ringR += st.r;
    ringG += st.g;
    ringB += st.b;
    ringLum += st.lum;
    ringGrad += st.grad;
  }
  ringR /= ringSamples;
  ringG /= ringSamples;
  ringB /= ringSamples;
  ringLum /= ringSamples;
  ringGrad /= ringSamples;

  const ringRadii = [2.35, 3.25, 4.35];
  const angleSteps = 16;
  let bestScore = Infinity;

  for (let rIdx = 0; rIdx < ringRadii.length; rIdx += 1) {
    const mult = ringRadii[rIdx];
    for (let aIdx = 0; aIdx < angleSteps; aIdx += 1) {
      const ang = (aIdx / angleSteps) * Math.PI * 2;
      const cu = txU + Math.cos(ang) * radU * mult;
      const cv = txV + Math.sin(ang) * radV * mult;

      if (
        cu < radU * 0.55 ||
        cu > 1 - radU * 0.55 ||
        cv < radV * 0.55 ||
        cv > 1 - radV * 0.55
      ) {
        continue;
      }

      let hitsOtherSpot = false;
      for (let sIdx = 0; sIdx < (existingSpots || []).length; sIdx += 1) {
        const other = existingSpots[sIdx];
        if (!other) continue;
        const dx = (cu - other.x) / Math.max(0.001, radU);
        const dy = (cv - other.y) / Math.max(0.001, radV);
        if (Math.hypot(dx, dy) < 1.35) {
          hitsOtherSpot = true;
          break;
        }
      }
      if (hitsOtherSpot) continue;

      let cR = 0;
      let cG = 0;
      let cB = 0;
      let cLum = 0;
      let cGrad = 0;
      let count = 0;
      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) {
          const st = samplePreviewPixelStats(
            imgData,
            cu + ox * radU * 0.45,
            cv + oy * radV * 0.45
          );
          cR += st.r;
          cG += st.g;
          cB += st.b;
          cLum += st.lum;
          cGrad += st.grad;
          count += 1;
        }
      }
      cR /= count;
      cG /= count;
      cB /= count;
      cLum /= count;
      cGrad /= count;

      const colorDiff = Math.abs(cR - ringR) + Math.abs(cG - ringG) + Math.abs(cB - ringB);
      const lumDiff = Math.abs(cLum - ringLum);
      const texDiff = Math.abs(cGrad - ringGrad);
      const distPenalty = rIdx * 4.5;
      const score = colorDiff * 0.8 + lumDiff * 1.4 + texDiff * 1.3 + distPenalty;

      if (score < bestScore) {
        bestScore = score;
        bestU = cu;
        bestV = cv;
      }
    }
  }

  return { sourceX: bestU, sourceY: bestV };
}

export function drawSpotOverlayCanvas(options: {
  canvas: HTMLCanvasElement;
  tx: MaskTransformContext;
  spots: SpotItem[];
  selectedSpotIndex: number;
  showSpotsOverlay: boolean;
}) {
  const { canvas, tx, spots, selectedSpotIndex, showSpotsOverlay } = options;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tx.wrapW, tx.wrapH);

  spots.forEach((spot, idx) => {
    if (idx === selectedSpotIndex) return;
    const pTarget = sourceUvToOverlayPx(spot.x, spot.y, tx);
    const rPx = getSpotOverlayRadiusPx(spot, tx);

    if (showSpotsOverlay) {
      ctx.beginPath();
      ctx.arc(pTarget.x, pTarget.y, rPx, 0, Math.PI * 2);
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(13, 15, 18, 0.78)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pTarget.x, pTarget.y, rPx, 0, Math.PI * 2);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(pTarget.x, pTarget.y, Math.max(5, Math.min(rPx, 9)), 0, Math.PI * 2);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(13, 15, 18, 0.65)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pTarget.x, pTarget.y, Math.max(5, Math.min(rPx, 9)), 0, Math.PI * 2);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
      ctx.stroke();
    }
  });

  const active =
    selectedSpotIndex >= 0 && selectedSpotIndex < spots.length ? spots[selectedSpotIndex] : null;
  if (active) {
    const pTarget = sourceUvToOverlayPx(active.x, active.y, tx);
    const pSource = sourceUvToOverlayPx(active.sourceX, active.sourceY, tx);
    const rPx = getSpotOverlayRadiusPx(active, tx);

    const dx = pSource.x - pTarget.x;
    const dy = pSource.y - pTarget.y;
    const dist = Math.hypot(dx, dy);

    if (dist > rPx * 2.05) {
      const ux = dx / dist;
      const uy = dy / dist;
      const lx1 = pTarget.x + ux * rPx;
      const ly1 = pTarget.y + uy * rPx;
      const lx2 = pSource.x - ux * rPx;
      const ly2 = pSource.y - uy * rPx;

      ctx.beginPath();
      ctx.moveTo(lx1, ly1);
      ctx.lineTo(lx2, ly2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(13, 15, 18, 0.72)';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(lx1, ly1);
      ctx.lineTo(lx2, ly2);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.stroke();
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(pSource.x, pSource.y, rPx, 0, Math.PI * 2);
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = 'rgba(13, 15, 18, 0.75)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pSource.x, pSource.y, rPx, 0, Math.PI * 2);
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#4ade80';
    ctx.stroke();
    ctx.restore();

    drawOverlayHandle(ctx, pSource.x, pSource.y, {
      radius: 5.5,
      fill: '#4ade80',
      stroke: '#0d0f12',
      lineWidth: 2,
    });

    ctx.beginPath();
    ctx.arc(pTarget.x, pTarget.y, rPx, 0, Math.PI * 2);
    ctx.lineWidth = 3.8;
    ctx.strokeStyle = 'rgba(13, 15, 18, 0.82)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pTarget.x, pTarget.y, rPx, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#38bdf8';
    ctx.stroke();
  }

  ctx.restore();
}

export function resolveCropTargetRatio(
  cropObj: CropState,
  origW: number,
  origH: number,
  rotation: number
): number | null {
  const spec = ASPECT_RATIOS[cropObj.aspect];
  if (typeof spec === 'number' && spec > 0) return spec;
  if (spec === 'original') {
    if (!origW || !origH) return null;
    const oriented = getOrientedDimensions(origW, origH, rotation);
    return oriented.width / Math.max(1, oriented.height);
  }
  if (spec === 'custom') {
    const cw = Number(cropObj.customW);
    const ch = Number(cropObj.customH);
    if (Number.isFinite(cw) && cw > 0 && Number.isFinite(ch) && ch > 0) {
      return cw / ch;
    }
    return 4 / 5;
  }
  return null;
}

export function fitCenteredCropForRatio(
  crop: CropState,
  targetRatio: number | null,
  origW: number,
  origH: number,
  rotation: number
): CropState {
  if (!targetRatio || !origW || !origH) {
    return { ...crop, x: 0, y: 0, width: 1, height: 1 };
  }
  const oriented = getOrientedDimensions(origW, origH, rotation);
  const frameRatio = oriented.width / Math.max(1, oriented.height);
  let normW = 1;
  let normH = 1;
  if (frameRatio > targetRatio) {
    normH = 1;
    normW = Math.min(1, (oriented.height * targetRatio) / oriented.width);
  } else {
    normW = 1;
    normH = Math.min(1, oriented.width / targetRatio / oriented.height);
  }
  return {
    ...crop,
    width: normW,
    height: normH,
    x: (1 - normW) / 2,
    y: (1 - normH) / 2,
  };
}

export function resizeCropRect(
  mode: string,
  s: CropState,
  dx: number,
  dy: number,
  origW: number,
  origH: number,
  rotation: number
): CropState {
  const targetRatio = resolveCropTargetRatio(s, origW, origH, rotation);
  if (!targetRatio || !origW || !origH) {
    let left = s.x;
    let top = s.y;
    let right = s.x + s.width;
    let bottom = s.y + s.height;

    if (mode.includes('w')) left = Math.max(0, Math.min(right - MIN_CROP_SIZE, s.x + dx));
    if (mode.includes('e')) right = Math.min(1, Math.max(left + MIN_CROP_SIZE, s.x + s.width + dx));
    if (mode.includes('n')) top = Math.max(0, Math.min(bottom - MIN_CROP_SIZE, s.y + dy));
    if (mode.includes('s')) bottom = Math.min(1, Math.max(top + MIN_CROP_SIZE, s.y + s.height + dy));

    const nextX = Math.max(0, left);
    const nextY = Math.max(0, top);
    return {
      ...s,
      x: nextX,
      y: nextY,
      width: Math.max(MIN_CROP_SIZE, Math.min(1 - nextX, right - left)),
      height: Math.max(MIN_CROP_SIZE, Math.min(1 - nextY, bottom - top)),
    };
  }

  const oriented = getOrientedDimensions(origW, origH, rotation);
  const normRatio = targetRatio * (oriented.height / Math.max(1, oriented.width));

  let minW: number;
  let minH: number;
  if (normRatio >= 1) {
    minH = Math.min(0.9, MIN_CROP_SIZE);
    minW = minH * normRatio;
    if (minW > 0.9) {
      minW = 0.9;
      minH = minW / normRatio;
    }
  } else {
    minW = Math.min(0.9, MIN_CROP_SIZE);
    minH = minW / normRatio;
    if (minH > 0.9) {
      minH = 0.9;
      minW = minH * normRatio;
    }
  }

  let left = s.x;
  let top = s.y;
  let w = s.width;
  let h = s.height;

  if (mode === 'n' || mode === 's') {
    const ay = mode === 'n' ? s.y + s.height : s.y;
    const cx = s.x + s.width / 2;
    const maxH = Math.min(mode === 'n' ? ay : 1 - ay, 1 / normRatio);
    const rawH = mode === 'n' ? s.height - dy : s.height + dy;
    h = Math.max(Math.min(minH, maxH), Math.min(maxH, rawH));
    w = h * normRatio;
    top = mode === 'n' ? ay - h : ay;
    left = Math.max(0, Math.min(1 - w, cx - w / 2));
  } else if (mode === 'w' || mode === 'e') {
    const ax = mode === 'w' ? s.x + s.width : s.x;
    const cy = s.y + s.height / 2;
    const maxW = Math.min(mode === 'w' ? ax : 1 - ax, 1 * normRatio);
    const rawW = mode === 'w' ? s.width - dx : s.width + dx;
    w = Math.max(Math.min(minW, maxW), Math.min(maxW, rawW));
    h = w / normRatio;
    left = mode === 'w' ? ax - w : ax;
    top = Math.max(0, Math.min(1 - h, cy - h / 2));
  } else {
    const anchorRight = mode.includes('w');
    const anchorBottom = mode.includes('n');
    const ax = anchorRight ? s.x + s.width : s.x;
    const ay = anchorBottom ? s.y + s.height : s.y;
    const maxW = anchorRight ? ax : 1 - ax;
    const maxH = anchorBottom ? ay : 1 - ay;
    const capW = Math.min(maxW, maxH * normRatio);

    const wFromX = anchorRight ? s.width - dx : s.width + dx;
    const wFromY = (anchorBottom ? s.height - dy : s.height + dy) * normRatio;
    const rawW = Math.abs(wFromX - s.width) >= Math.abs(wFromY - s.width) ? wFromX : wFromY;

    w = Math.max(Math.min(minW, capW), Math.min(capW, rawW));
    h = w / normRatio;
    left = anchorRight ? ax - w : ax;
    top = anchorBottom ? ay - h : ay;
  }

  return {
    ...s,
    x: Math.max(0, Math.min(1 - w, left)),
    y: Math.max(0, Math.min(1 - h, top)),
    width: w,
    height: h,
  };
}

// ============================================================================
// Lens Blur Overlay Visualization (Teal sharp zone + Radial/Linear/Brush UI)
// ============================================================================

export function getLensBlurRadialHandlesUv(lb: LensBlurState, aspect: number) {
  const safeAspect = Math.max(0.1, Number.isFinite(aspect) ? aspect : 1);
  const cosA = Math.cos(lb.radialAngle || 0);
  const sinA = Math.sin(lb.radialAngle || 0);
  const rx = Math.max(0.03, lb.radialRx || 0.28);
  const ry = Math.max(0.03, lb.radialRy || 0.28);
  const toUv = (lx: number, ly: number) => ({
    u: lb.radialCx + (lx * cosA - ly * sinA) / safeAspect,
    v: lb.radialCy + (lx * sinA + ly * cosA),
  });
  return {
    center: { u: lb.radialCx, v: lb.radialCy },
    left: toUv(-rx, 0),
    right: toUv(rx, 0),
    top: toUv(0, -ry),
    bottom: toUv(0, ry),
    // Rotation stem extends outside top edge
    rotate: toUv(0, -(ry + Math.max(0.08, Math.min(0.16, ry * 0.35)))),
  };
}

export function getLensBlurLinearHandlesUv(lb: LensBlurState, aspect: number) {
  const geom = computeLensBlurLinearGeometry(lb, aspect);
  const offset = 0.22;
  return {
    p1: { u: lb.linearX1, v: lb.linearY1 },
    p2: { u: lb.linearX2, v: lb.linearY2 },
    mid: { u: geom.midX, v: geom.midY },
    rot1: { u: lb.linearX1 + geom.txUv * offset, v: lb.linearY1 + geom.tyUv * offset },
    rot2: { u: lb.linearX2 - geom.txUv * offset, v: lb.linearY2 - geom.tyUv * offset },
    geom,
  };
}

let cachedOverlayScratchCanvas: HTMLCanvasElement | null = null;

function renderTealFocusTint(
  ctx: CanvasRenderingContext2D,
  tx: MaskTransformContext,
  lb: LensBlurState
) {
  if (tx.rectW < 8 || tx.rectH < 8) return;
  if (!cachedOverlayScratchCanvas) {
    cachedOverlayScratchCanvas = document.createElement('canvas');
  }
  const sc = cachedOverlayScratchCanvas;
  const targetMax = 168;
  const scale = Math.min(1, targetMax / Math.max(tx.rectW, tx.rectH));
  const sw = Math.max(16, Math.round(tx.rectW * scale));
  const sh = Math.max(16, Math.round(tx.rectH * scale));
  if (sc.width !== sw || sc.height !== sh) {
    sc.width = sw;
    sc.height = sh;
  }
  const sCtx = sc.getContext('2d');
  if (!sCtx) return;
  const imgData = sCtx.createImageData(sw, sh);
  const data = imgData.data;

  // Teal sharp highlight (#2EC4B6 = rgb(46, 196, 182))
  for (let py = 0; py < sh; py += 1) {
    const oy = tx.offsetY + ((py + 0.5) / sh) * tx.rectH;
    const row = py * sw;
    for (let px = 0; px < sw; px += 1) {
      const ox = tx.offsetX + ((px + 0.5) / sw) * tx.rectW;
      const uv = overlayPxToSourceUv(ox, oy, tx);
      if (uv.u < 0 || uv.u > 1 || uv.v < 0 || uv.v > 1) continue;
      let sharp = 1;
      if (lb.focusType === 'brush') {
        const painted = sampleBrushAtUv(lb, uv.u, uv.v);
        sharp = lb.invert ? 1 - painted : painted;
      } else {
        const blur = computeFocusBlurFactorAtUv(uv.u, uv.v, tx.aspect, lb);
        sharp = Math.max(0, Math.min(1, 1 - blur));
      }
      if (sharp <= 0.02) continue;
      const idx = (row + px) * 4;
      data[idx] = 46;
      data[idx + 1] = 196;
      data[idx + 2] = 182;
      data[idx + 3] = Math.round(sharp * 72);
    }
  }
  sCtx.putImageData(imgData, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(sc, tx.offsetX, tx.offsetY, tx.rectW, tx.rectH);
  ctx.restore();
}

export function drawLensBlurOverlayCanvas(options: {
  canvas: HTMLCanvasElement;
  tx: MaskTransformContext;
  lensBlur: LensBlurState;
  showFocusOverlay: boolean;
  brushCursorPos: { x: number; y: number } | null;
  brushEraseMode: boolean;
}) {
  const { canvas, tx, lensBlur, showFocusOverlay, brushCursorPos, brushEraseMode } = options;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tx.wrapW, tx.wrapH);

  // Translucent teal overlay showing the sharp focus area
  if (showFocusOverlay) {
    renderTealFocusTint(ctx, tx, lensBlur);
  }

  if (!showFocusOverlay) {
    // When overlay is hidden, only draw subtle brush cursor if moving in Brush mode
    if (lensBlur.focusType === 'brush' && brushCursorPos) {
      const rPx = getLensBlurBrushOverlayRadiusPx(lensBlur.brushSize, tx.rectW, tx.rectH);
      ctx.beginPath();
      ctx.arc(brushCursorPos.x, brushCursorPos.y, rPx, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(20, 33, 61, 0.78)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(brushCursorPos.x, brushCursorPos.y, rPx, 0, Math.PI * 2);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = brushEraseMode ? '#FF6B5B' : '#2EC4B6';
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (lensBlur.focusType === 'radial') {
    const cosM = Math.cos(lensBlur.radialAngle || 0);
    const sinM = Math.sin(lensBlur.radialAngle || 0);
    const rx = Math.max(0.03, lensBlur.radialRx || 0.28);
    const ry = Math.max(0.03, lensBlur.radialRy || 0.28);
    const featherNorm = Math.max(0, Math.min(1, (lensBlur.radialFeather ?? 50) / 100));
    const edgeSpan = 0.06 + featherNorm * 0.78;
    const innerScale = Math.max(0.08, 1.0 - edgeSpan * 0.45);
    const outerScale = 1.0 + edgeSpan * 0.55;
    const steps = 72;

    const strokeScaledEllipse = (scaleVal: number, strokeStyle: string, lineWidth: number, dashed = false) => {
      ctx.save();
      ctx.beginPath();
      for (let s = 0; s <= steps; s += 1) {
        const theta = (s / steps) * Math.PI * 2;
        const lx = rx * scaleVal * Math.cos(theta);
        const ly = ry * scaleVal * Math.sin(theta);
        const u = lensBlur.radialCx + (lx * cosM - ly * sinM) / tx.aspect;
        const v = lensBlur.radialCy + (lx * sinM + ly * cosM);
        const pt = sourceUvToOverlayPx(u, v, tx);
        if (s === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      if (dashed) ctx.setLineDash([5, 5]);
      ctx.lineWidth = lineWidth;
      ctx.strokeStyle = strokeStyle;
      ctx.stroke();
      ctx.restore();
    };

    if (featherNorm > 0.04) {
      strokeScaledEllipse(innerScale, 'rgba(247, 245, 240, 0.45)', 1.25, true);
      strokeScaledEllipse(outerScale, 'rgba(46, 196, 182, 0.55)', 1.25, true);
    }
    strokeScaledEllipse(1, 'rgba(20, 33, 61, 0.85)', 4);
    strokeScaledEllipse(1, '#2EC4B6', 2);

    const handles = getLensBlurRadialHandlesUv(lensBlur, tx.aspect);
    const pCenter = sourceUvToOverlayPx(handles.center.u, handles.center.v, tx);
    const pTop = sourceUvToOverlayPx(handles.top.u, handles.top.v, tx);
    const pRotate = sourceUvToOverlayPx(handles.rotate.u, handles.rotate.v, tx);

    // Rotation stem
    ctx.beginPath();
    ctx.moveTo(pTop.x, pTop.y);
    ctx.lineTo(pRotate.x, pRotate.y);
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = 'rgba(20, 33, 61, 0.8)';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pTop.x, pTop.y);
    ctx.lineTo(pRotate.x, pRotate.y);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#F5A623';
    ctx.stroke();

    [handles.left, handles.right, handles.top, handles.bottom].forEach((uv) => {
      const pt = sourceUvToOverlayPx(uv.u, uv.v, tx);
      drawOverlayHandle(ctx, pt.x, pt.y, {
        radius: 8,
        fill: '#F7F5F0',
        stroke: '#14213D',
        lineWidth: 2.5,
      });
    });

    // Rotation handle knob in brand amber
    drawOverlayHandle(ctx, pRotate.x, pRotate.y, {
      radius: 9,
      fill: '#F5A623',
      stroke: '#14213D',
      lineWidth: 2.5,
      innerRing: '#F7F5F0',
    });

    // Center move handle in brand teal
    drawOverlayHandle(ctx, pCenter.x, pCenter.y, {
      radius: 10.5,
      fill: '#2EC4B6',
      stroke: '#14213D',
      lineWidth: 2.5,
      innerRing: '#F7F5F0',
    });
  } else if (lensBlur.focusType === 'linear') {
    const handles = getLensBlurLinearHandlesUv(lensBlur, tx.aspect);
    const { geom } = handles;
    const ext = 2.2;
    const drawParallelLine = (
      cx: number,
      cy: number,
      color: string,
      width: number,
      dashed = false
    ) => {
      const a = sourceUvToOverlayPx(cx - geom.txUv * ext, cy - geom.tyUv * ext, tx);
      const b = sourceUvToOverlayPx(cx + geom.txUv * ext, cy + geom.tyUv * ext, tx);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      if (dashed) ctx.setLineDash([6, 5]);
      ctx.lineCap = 'round';
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.restore();
    };

    // Soft dashed feather bounds outside each boundary line
    const featherNorm = Math.max(0, Math.min(1, (lensBlur.linearFeather ?? 50) / 100));
    const fSpan = (0.02 + featherNorm * 0.36) * 0.65;
    if (featherNorm > 0.04) {
      const nUvX = geom.nx / tx.aspect;
      const nUvY = geom.ny;
      drawParallelLine(
        lensBlur.linearX1 - nUvX * fSpan,
        lensBlur.linearY1 - nUvY * fSpan,
        'rgba(46, 196, 182, 0.55)',
        1.4,
        true
      );
      drawParallelLine(
        lensBlur.linearX2 + nUvX * fSpan,
        lensBlur.linearY2 + nUvY * fSpan,
        'rgba(46, 196, 182, 0.55)',
        1.4,
        true
      );
    }

    // Two draggable boundary lines clipped gently to stage wrapper
    drawParallelLine(lensBlur.linearX1, lensBlur.linearY1, 'rgba(20, 33, 61, 0.82)', 4.2);
    drawParallelLine(lensBlur.linearX1, lensBlur.linearY1, '#2EC4B6', 2.0);
    drawParallelLine(lensBlur.linearX2, lensBlur.linearY2, 'rgba(20, 33, 61, 0.82)', 4.2);
    drawParallelLine(lensBlur.linearX2, lensBlur.linearY2, '#2EC4B6', 2.0);

    const p1 = sourceUvToOverlayPx(handles.p1.u, handles.p1.v, tx);
    const p2 = sourceUvToOverlayPx(handles.p2.u, handles.p2.v, tx);
    const pMid = sourceUvToOverlayPx(handles.mid.u, handles.mid.v, tx);
    const pRot1 = sourceUvToOverlayPx(handles.rot1.u, handles.rot1.v, tx);
    const pRot2 = sourceUvToOverlayPx(handles.rot2.u, handles.rot2.v, tx);

    // Subtle spine connecting line1 & line2
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(247, 245, 240, 0.55)';
    ctx.stroke();
    ctx.restore();

    // Line 1 & Line 2 drag handles
    [p1, p2].forEach((pt) => {
      drawOverlayHandle(ctx, pt.x, pt.y, {
        radius: 9,
        fill: '#F7F5F0',
        stroke: '#14213D',
        lineWidth: 2.5,
      });
    });

    // Tilt/rotate handles in amber
    [pRot1, pRot2].forEach((pt) => {
      drawOverlayHandle(ctx, pt.x, pt.y, {
        radius: 7.5,
        fill: '#F5A623',
        stroke: '#14213D',
        lineWidth: 2.2,
      });
    });

    // Center focus-band move handle in teal
    drawOverlayHandle(ctx, pMid.x, pMid.y, {
      radius: 10.5,
      fill: '#2EC4B6',
      stroke: '#14213D',
      lineWidth: 2.5,
      innerRing: '#F7F5F0',
    });
  } else if (lensBlur.focusType === 'brush' && brushCursorPos) {
    const rPx = getLensBlurBrushOverlayRadiusPx(lensBlur.brushSize, tx.rectW, tx.rectH);
    const featherNorm = Math.max(0, Math.min(1, (lensBlur.brushFeather ?? 50) / 100));
    const innerR = rPx * (1 - featherNorm * 0.94);

    if (featherNorm > 0.08 && innerR >= 2 && innerR < rPx - 2) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(brushCursorPos.x, brushCursorPos.y, innerR, 0, Math.PI * 2);
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = 'rgba(247, 245, 240, 0.72)';
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(brushCursorPos.x, brushCursorPos.y, rPx, 0, Math.PI * 2);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(20, 33, 61, 0.85)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(brushCursorPos.x, brushCursorPos.y, rPx, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = brushEraseMode ? '#FF6B5B' : '#2EC4B6';
    ctx.stroke();
  }

  ctx.restore();
}

let retouchTintScratch: HTMLCanvasElement | null = null;

function renderRetouchManualBrushTint(
  ctx: CanvasRenderingContext2D,
  tx: MaskTransformContext,
  retouch: RetouchState
) {
  const bw = retouch.manualBrushWidth | 0;
  const bh = retouch.manualBrushHeight | 0;
  const dataBytes = retouch.manualBrushData;
  if (bw <= 0 || bh <= 0 || !(dataBytes instanceof Uint8Array) || dataBytes.length !== bw * bh) {
    return;
  }
  const hasAny = dataBytes.some((v) => v > 0);
  if (!hasAny) return;

  const targetEdge = 180;
  const scale = Math.min(1, targetEdge / Math.max(1, Math.max(tx.rectW, tx.rectH)));
  const sw = Math.max(24, Math.round(tx.rectW * scale));
  const sh = Math.max(24, Math.round(tx.rectH * scale));

  if (!retouchTintScratch) {
    retouchTintScratch = document.createElement('canvas');
  }
  const sc = retouchTintScratch;
  if (sc.width !== sw || sc.height !== sh) {
    sc.width = sw;
    sc.height = sh;
  }
  const sCtx = sc.getContext('2d');
  if (!sCtx) return;

  const imgData = sCtx.createImageData(sw, sh);
  const data = imgData.data;

  for (let py = 0; py < sh; py += 1) {
    const oy = tx.offsetY + ((py + 0.5) / sh) * tx.rectH;
    const row = py * sw;
    for (let px = 0; px < sw; px += 1) {
      const ox = tx.offsetX + ((px + 0.5) / sw) * tx.rectW;
      const uv = overlayPxToSourceUv(ox, oy, tx);
      if (uv.u < 0 || uv.u > 1 || uv.v < 0 || uv.v > 1) continue;
      const bx = Math.max(0, Math.min(bw - 1, Math.round(uv.u * (bw - 1))));
      const by = Math.max(0, Math.min(bh - 1, Math.round(uv.v * (bh - 1))));
      const val = dataBytes[by * bw + bx] / 255;
      if (val <= 0.02) continue;
      const idx = (row + px) * 4;
      data[idx] = 46;
      data[idx + 1] = 196;
      data[idx + 2] = 182;
      data[idx + 3] = Math.round(val * 82);
    }
  }
  sCtx.putImageData(imgData, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(sc, tx.offsetX, tx.offsetY, tx.rectW, tx.rectH);
  ctx.restore();
}

export function drawRetouchOverlayCanvas(options: {
  canvas: HTMLCanvasElement;
  tx: MaskTransformContext;
  retouch: RetouchState;
  faces: EphemeralDetectedFace[];
  spots: SpotItem[];
  showFaceOutlines: boolean;
  tapBlemishMode: boolean;
  showManualOverlay: boolean;
  brushCursorPos: { x: number; y: number } | null;
  brushEraseMode: boolean;
}) {
  const {
    canvas,
    tx,
    retouch,
    faces,
    spots,
    showFaceOutlines,
    tapBlemishMode,
    showManualOverlay,
    brushCursorPos,
    brushEraseMode,
  } = options;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tx.wrapW, tx.wrapH);

  // 1) Manual skin smoothing brush overlay
  if (retouch.manualMode && showManualOverlay) {
    renderRetouchManualBrushTint(ctx, tx, retouch);
  }

  // 2) Subtle face selection brackets when multiple faces are detected (or active face picked)
  if (!retouch.manualMode && showFaceOutlines && faces.length > 0) {
    faces.forEach((face) => {
      const isSelected = retouch.selectedFaceIndex === face.index;
      if (faces.length === 1 && !isSelected) return;
      if (retouch.selectedFaceIndex >= 0 && !isSelected) return;

      const x0 = face.box.x;
      const y0 = face.box.y;
      const x1 = face.box.x + face.box.width;
      const y1 = face.box.y + face.box.height;
      const corners = [
        sourceUvToOverlayPx(x0, y0, tx),
        sourceUvToOverlayPx(x1, y0, tx),
        sourceUvToOverlayPx(x1, y1, tx),
        sourceUvToOverlayPx(x0, y1, tx),
      ];
      const minX = Math.min(...corners.map((p) => p.x));
      const maxX = Math.max(...corners.map((p) => p.x));
      const minY = Math.min(...corners.map((p) => p.y));
      const maxY = Math.max(...corners.map((p) => p.y));
      const w = maxX - minX;
      const h = maxY - minY;
      if (w < 8 || h < 8) return;

      const cLen = Math.min(18, Math.max(8, Math.min(w, h) * 0.22));
      ctx.save();
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.strokeStyle = isSelected ? '#F5A623' : 'rgba(46, 196, 182, 0.85)';

      // 4 crisp corner brackets
      ctx.beginPath();
      // Top-left
      ctx.moveTo(minX, minY + cLen);
      ctx.lineTo(minX, minY);
      ctx.lineTo(minX + cLen, minY);
      // Top-right
      ctx.moveTo(maxX - cLen, minY);
      ctx.lineTo(maxX, minY);
      ctx.lineTo(maxX, minY + cLen);
      // Bottom-right
      ctx.moveTo(maxX, maxY - cLen);
      ctx.lineTo(maxX, maxY);
      ctx.lineTo(maxX - cLen, maxY);
      // Bottom-left
      ctx.moveTo(minX + cLen, maxY);
      ctx.lineTo(minX, maxY);
      ctx.lineTo(minX, maxY - cLen);
      ctx.stroke();
      ctx.restore();
    });
  }

  // 3) Subtle blemish target rings while tap-blemish mode is active
  if (tapBlemishMode && spots.length > 0) {
    spots.forEach((spot) => {
      const pTarget = sourceUvToOverlayPx(spot.x, spot.y, tx);
      const pEdge = sourceUvToOverlayPx(
        spot.x + spot.radius / Math.max(0.001, tx.aspect),
        spot.y,
        tx
      );
      const rPx = Math.max(6, Math.hypot(pEdge.x - pTarget.x, pEdge.y - pTarget.y));
      ctx.save();
      ctx.beginPath();
      ctx.arc(pTarget.x, pTarget.y, rPx, 0, Math.PI * 2);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(20, 33, 61, 0.82)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pTarget.x, pTarget.y, rPx, 0, Math.PI * 2);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#2EC4B6';
      ctx.stroke();
      ctx.restore();
    });
  }

  // 4) Brush cursor circle in Manual Skin Brush mode
  if (retouch.manualMode && brushCursorPos) {
    const rPx = getRetouchBrushOverlayRadiusPx(retouch.manualBrushSize, tx.rectW, tx.rectH);
    const featherNorm = Math.max(0, Math.min(1, (retouch.manualBrushFeather ?? 55) / 100));
    const innerR = rPx * (1 - featherNorm * 0.94);

    if (featherNorm > 0.08 && innerR >= 2 && innerR < rPx - 2) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(brushCursorPos.x, brushCursorPos.y, innerR, 0, Math.PI * 2);
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = 'rgba(247, 245, 240, 0.72)';
      ctx.stroke();
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(brushCursorPos.x, brushCursorPos.y, rPx, 0, Math.PI * 2);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(20, 33, 61, 0.85)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(brushCursorPos.x, brushCursorPos.y, rPx, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = brushEraseMode ? '#FF6B5B' : '#2EC4B6';
    ctx.stroke();
  }

  ctx.restore();
}


