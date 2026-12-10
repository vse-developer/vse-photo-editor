import {
  DEFAULT_PREVIEW_REFERENCE_EDGE,
  LENS_BLUR_MASK_DIM,
  isLensBlurActive,
  sanitizeLensBlurState,
} from './editState';
import type { LensBlurBokehShape, LensBlurState } from '../types/editor';

export { isLensBlurActive };

export interface LensBlurProcessOptions {
  detailRadiusScale?: number;
  fastPreview?: boolean;
}

export interface LensBlurBrushStrokeState {
  baseData: Uint8Array;
  strokeAlpha: Float32Array;
  erase: boolean;
  lastUv: { u: number; v: number };
  painted: boolean;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / span);
  return t * t * (3 - 2 * t);
}

/**
 * Computes the normalized [0..1] bokeh aperture mask weight for normalized offset (nx, ny)
 * in [-1..1]^2 (y pointing UP in upright image space).
 */
export function evalBokehShapeWeight(
  nx: number,
  ny: number,
  shape: LensBlurBokehShape
): number {
  if (shape === 'hexagon') {
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const d = Math.max(ax * 0.8660254 + ay * 0.5, ay) / 0.88;
    return 1 - smoothstep(0.88, 1.04, d);
  }
  if (shape === 'heart') {
    // Upright heart centered comfortably inside [-1..1]^2: two top lobes (+y), tip at bottom (-y).
    const sx = nx * 1.18;
    const sy = ny * 1.18 + 0.14;
    const x2 = sx * sx;
    const yRoot = Math.sqrt(Math.max(0, Math.abs(sx)));
    const dy = sy - 0.62 * yRoot;
    const d2 = x2 + dy * dy;
    const d = Math.sqrt(d2) / 0.78;
    return 1 - smoothstep(0.88, 1.04, d);
  }
  if (shape === 'star') {
    // 5-pointed star polygon rotated so top tip points straight UP (+y)
    const r = Math.hypot(nx, ny);
    if (r < 1e-5) return 1;
    let theta = Math.atan2(ny, nx) - Math.PI * 0.5;
    const sector = (Math.PI * 2) / 5;
    theta = ((theta % sector) + sector) % sector;
    theta = Math.abs(theta - sector * 0.5);
    // Star radius alternates between outer = 1.0 (theta=sector/2) and inner = 0.44 (theta=0)
    const halfSec = sector * 0.5;
    const p = theta / halfSec; // 0 at inner valley, 1 at outer tip
    // Line segment in polar-like interpolation gives crisp straight star edges
    const inner = 0.42;
    const outer = 0.98;
    const ax = inner * Math.cos(0);
    const ay = inner * Math.sin(0);
    const bx = outer * Math.cos(halfSec);
    const by = outer * Math.sin(halfSec);
    const px = r * Math.cos(theta);
    const py = r * Math.sin(theta);
    // Cross product sign of (B-A) x (P-A) determines inside/outside straight star edge
    const edgeDx = bx - ax;
    const edgeDy = by - ay;
    const signedDist = ((px - ax) * edgeDy - (py - ay) * edgeDx) / Math.hypot(edgeDx, edgeDy);
    // Positive signedDist is outside the star edge; convert to normalized [0..1]
    const normDist = 1.0 + signedDist * 1.35 + (p < 0 ? 0 : 0);
    return 1 - smoothstep(0.88, 1.05, normDist);
  }
  // circle
  const r = Math.hypot(nx, ny);
  return 1 - smoothstep(0.88, 1.04, r);
}

/**
 * Pure CPU reference for focus blur factor at normalized source UV (u, v) in [0..1]^2.
 * Returns 0.0 when in sharp focus and up to 1.0 at maximum blur.
 */
export function computeFocusBlurFactorAtUv(
  u: number,
  v: number,
  aspect: number,
  lb: LensBlurState,
  brushSamples?: { sharp: number; broad: number }
): number {
  const safeAspect = Math.max(0.1, Number.isFinite(aspect) ? aspect : 1);
  const depthNorm = clamp01((lb.depthHint ?? 0) / 100);
  let tFeather = 0;
  let extraDist = 0;

  if (lb.focusType === 'radial') {
    const dx = (u - lb.radialCx) * safeAspect;
    const dy = v - lb.radialCy;
    const cosA = Math.cos(lb.radialAngle || 0);
    const sinA = Math.sin(lb.radialAngle || 0);
    const lx = dx * cosA + dy * sinA;
    const ly = -dx * sinA + dy * cosA;
    const rx = Math.max(0.03, lb.radialRx || 0.28);
    const ry = Math.max(0.03, lb.radialRy || 0.28);
    const r = Math.hypot(lx / rx, ly / ry);
    const featherNorm = clamp01((lb.radialFeather ?? 50) / 100);
    const edgeSpan = 0.06 + featherNorm * 0.78;

    if (!lb.invert) {
      tFeather = smoothstep(1.0 - edgeSpan * 0.45, 1.0 + edgeSpan * 0.55, r);
      extraDist = Math.max(0, r - 1.0);
    } else {
      tFeather = 1.0 - smoothstep(1.0 - edgeSpan * 0.45, 1.0 + edgeSpan * 0.55, r);
      extraDist = Math.max(0, 1.0 - r);
    }
  } else if (lb.focusType === 'linear') {
    let dx = (lb.linearX2 - lb.linearX1) * safeAspect;
    let dy = lb.linearY2 - lb.linearY1;
    let spanLen = Math.hypot(dx, dy);
    if (spanLen < 0.015) {
      dx = 0;
      dy = 0.015;
      spanLen = 0.015;
    }
    const nx = dx / spanLen;
    const ny = dy / spanLen;
    const midX = (lb.linearX1 + lb.linearX2) * 0.5;
    const midY = (lb.linearY1 + lb.linearY2) * 0.5;
    const relX = (u - midX) * safeAspect;
    const relY = v - midY;
    const proj = Math.abs(relX * nx + relY * ny);
    const halfBand = spanLen * 0.5;
    const featherNorm = clamp01((lb.linearFeather ?? 50) / 100);
    const featherSpan = 0.02 + featherNorm * 0.36;
    const distFromEdge = proj - halfBand;

    if (!lb.invert) {
      tFeather = smoothstep(-featherSpan * 0.35, featherSpan * 0.65, distFromEdge);
      extraDist = Math.max(0, distFromEdge / 0.45);
    } else {
      tFeather = 1.0 - smoothstep(-featherSpan * 0.35, featherSpan * 0.65, distFromEdge);
      extraDist = Math.max(0, -distFromEdge / Math.max(0.06, halfBand));
    }
  } else {
    // Brush mode: stored value 1 = sharp focus painted, 0 = background blurred
    const sharp = brushSamples ? clamp01(brushSamples.sharp) : sampleBrushAtUv(lb, u, v);
    const broad = brushSamples ? clamp01(brushSamples.broad) : sharp;
    const featherNorm = clamp01((lb.brushFeather ?? 50) / 100);
    const blendedSharp = sharp * (1 - featherNorm * 0.35) + broad * (featherNorm * 0.35);
    if (!lb.invert) {
      tFeather = clamp01(1.0 - blendedSharp);
      extraDist = clamp01(1.0 - broad);
    } else {
      tFeather = clamp01(blendedSharp);
      extraDist = clamp01(broad);
    }
  }

  const depthRamp = 1.0 - depthNorm + depthNorm * (0.22 + 0.78 * smoothstep(0.0, 1.25, extraDist));
  return clamp01(tFeather * depthRamp);
}

export function sampleBrushAtUv(lb: LensBlurState, u: number, v: number): number {
  const bw = lb.brushWidth || LENS_BLUR_MASK_DIM;
  const bh = lb.brushHeight || LENS_BLUR_MASK_DIM;
  const data = lb.brushData;
  if (!data || data.length !== bw * bh) return 0;
  const x = clamp01(u) * (bw - 1);
  const y = clamp01(v) * (bh - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(bw - 1, x0 + 1);
  const y1 = Math.min(bh - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const v00 = data[y0 * bw + x0] / 255;
  const v10 = data[y0 * bw + x1] / 255;
  const v01 = data[y1 * bw + x0] / 255;
  const v11 = data[y1 * bw + x1] / 255;
  return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
}

export function computeLensBlurLinearGeometry(lb: LensBlurState, aspect: number) {
  const safeAspect = Math.max(0.1, Number.isFinite(aspect) ? aspect : 1);
  let dx = (lb.linearX2 - lb.linearX1) * safeAspect;
  let dy = lb.linearY2 - lb.linearY1;
  let spanLen = Math.hypot(dx, dy);
  if (spanLen < 0.015) {
    dx = 0;
    dy = 0.015;
    spanLen = 0.015;
  }
  const nx = dx / spanLen;
  const ny = dy / spanLen;
  // Tangent perpendicular to normal in aspect-corrected space
  const tx = -ny;
  const ty = nx;
  return {
    midX: (lb.linearX1 + lb.linearX2) * 0.5,
    midY: (lb.linearY1 + lb.linearY2) * 0.5,
    nx,
    ny,
    txUv: tx / safeAspect,
    tyUv: ty,
    halfBand: spanLen * 0.5,
  };
}

export function getLensBlurBrushOverlayRadiusPx(
  brushSize: number,
  displayRectWidth: number,
  displayRectHeight: number
): number {
  const minDisp = Math.max(120, Math.min(displayRectWidth, displayRectHeight));
  const frac = 0.008 + Math.max(0, Math.min(1, (brushSize - 5) / 95)) * 0.085;
  return Math.max(6, Math.round(minDisp * frac));
}

export function ensureLensBlurBrushAllocated(lb: LensBlurState): LensBlurState {
  const bw = Math.max(16, Math.min(1024, lb.brushWidth || LENS_BLUR_MASK_DIM));
  const bh = Math.max(16, Math.min(1024, lb.brushHeight || LENS_BLUR_MASK_DIM));
  const len = bw * bh;
  if (lb.brushData instanceof Uint8Array && lb.brushData.length === len) {
    return lb;
  }
  return {
    ...lb,
    brushWidth: bw,
    brushHeight: bh,
    brushData: new Uint8Array(len),
  };
}

export function stampLensBlurBrushSegment(
  lb: LensBlurState,
  stroke: LensBlurBrushStrokeState,
  uv0: { u: number; v: number },
  uv1: { u: number; v: number },
  overlayPxPerUvX: number,
  overlayPxPerUvY: number,
  radiusOverlayPx: number
): boolean {
  const bw = lb.brushWidth || LENS_BLUR_MASK_DIM;
  const bh = lb.brushHeight || LENS_BLUR_MASK_DIM;
  if (bw <= 0 || bh <= 0 || lb.brushData.length !== bw * bh) return false;

  const mx0 = uv0.u * bw - 0.5;
  const my0 = uv0.v * bh - 0.5;
  const mx1 = uv1.u * bw - 0.5;
  const my1 = uv1.v * bh - 0.5;

  const pxPerMaskX = overlayPxPerUvX / bw;
  const pxPerMaskY = overlayPxPerUvY / bh;
  const pxPerMask = Math.max(0.01, (pxPerMaskX + pxPerMaskY) * 0.5);
  const radiusMask = Math.max(1.0, radiusOverlayPx / pxPerMask);

  const featherNorm = clamp01((lb.brushFeather ?? 50) / 100);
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
        lb.brushData[idx] = Math.max(0, Math.min(255, Math.round(target * 255)));
      }
    }
    stroke.painted = true;
    lb.brushVersion = (lb.brushVersion || 0) + 1;
    return true;
  }
  return false;
}

/** Fast separable box blur (2 passes) on a Uint8Array mask -> Float32/Uint8 smoothed alpha [0..255] */
function computeSmoothedBrushChannel(
  data: Uint8Array,
  w: number,
  h: number,
  radius: number
): Uint8Array {
  const len = w * h;
  const out = new Uint8Array(len);
  if (!data || data.length !== len) return out;
  const tmp = new Float32Array(len);
  const r = Math.max(1, Math.min(24, Math.round(radius)));
  const win = 2 * r + 1;

  // Horizontal pass
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    let sum = data[row] * r;
    for (let k = 0; k <= r; k += 1) {
      sum += data[row + Math.min(w - 1, k)];
    }
    for (let x = 0; x < w; x += 1) {
      tmp[row + x] = sum / win;
      const outIdx = Math.max(0, x - r);
      const inIdx = Math.min(w - 1, x + r + 1);
      sum += data[row + inIdx] - data[row + outIdx];
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x += 1) {
    let sum = tmp[x] * r;
    for (let k = 0; k <= r; k += 1) {
      sum += tmp[Math.min(h - 1, k) * w + x];
    }
    for (let y = 0; y < h; y += 1) {
      out[y * w + x] = Math.max(0, Math.min(255, Math.round(sum / win)));
      const outY = Math.max(0, y - r);
      const inY = Math.min(h - 1, y + r + 1);
      sum += tmp[inY * w + x] - tmp[outY * w + x];
    }
  }
  return out;
}

// ============================================================================
// WebGL1 Hardware-Accelerated Lens Blur Engine + Clean Canvas 2D Fallback
// ============================================================================

const VERT_SRC = `
attribute vec2 aPos;
attribute vec2 aUv;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Computes continuous CoC blur factor [0..1] in source UV space and prefilters highlights
const FRAG_PREP_SRC = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uSource;
uniform sampler2D uBrushTex;

uniform int uFocusType; // 0=radial, 1=linear, 2=brush
uniform float uAspect;
uniform float uDepthHint;
uniform float uInvert;

// Radial
uniform vec2 uRadialCenter;
uniform vec2 uRadialRadii;
uniform vec2 uRadialRot; // (cos, sin)
uniform float uRadialFeather;

// Linear
uniform vec2 uLinearMid;
uniform vec2 uLinearNormal;
uniform float uLinearHalfBand;
uniform float uLinearFeather;

// Brush
uniform float uBrushFeather;
uniform float uHasBrush;

// Highlight boost & bokeh brightness
uniform float uHighlightBoost;
uniform float uBokehBrightness;

void main() {
  vec4 src = texture2D(uSource, vUv);
  // Flip vUv.y to source photo top-to-bottom UV [0..1]
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);

  float tFeather = 0.0;
  float extraDist = 0.0;

  if (uFocusType == 0) {
    vec2 d = vec2((uv.x - uRadialCenter.x) * uAspect, uv.y - uRadialCenter.y);
    float lx = d.x * uRadialRot.x + d.y * uRadialRot.y;
    float ly = -d.x * uRadialRot.y + d.y * uRadialRot.x;
    float r = length(vec2(lx / uRadialRadii.x, ly / uRadialRadii.y));
    float span = 0.06 + uRadialFeather * 0.78;
    float f = smoothstep(1.0 - span * 0.45, 1.0 + span * 0.55, r);
    if (uInvert < 0.5) {
      tFeather = f;
      extraDist = max(0.0, r - 1.0);
    } else {
      tFeather = 1.0 - f;
      extraDist = max(0.0, 1.0 - r);
    }
  } else if (uFocusType == 1) {
    vec2 rel = vec2((uv.x - uLinearMid.x) * uAspect, uv.y - uLinearMid.y);
    float proj = abs(dot(rel, uLinearNormal));
    float featherSpan = 0.02 + uLinearFeather * 0.36;
    float distFromEdge = proj - uLinearHalfBand;
    float f = smoothstep(-featherSpan * 0.35, featherSpan * 0.65, distFromEdge);
    if (uInvert < 0.5) {
      tFeather = f;
      extraDist = max(0.0, distFromEdge / 0.45);
    } else {
      tFeather = 1.0 - f;
      extraDist = max(0.0, -distFromEdge / max(0.06, uLinearHalfBand));
    }
  } else {
    float sharp = 0.0;
    float broad = 0.0;
    if (uHasBrush > 0.5) {
      vec4 b = texture2D(uBrushTex, uv);
      sharp = b.r;
      broad = b.g;
    }
    float blended = mix(sharp, broad, uBrushFeather * 0.35);
    if (uInvert < 0.5) {
      tFeather = clamp(1.0 - blended, 0.0, 1.0);
      extraDist = clamp(1.0 - broad, 0.0, 1.0);
    } else {
      tFeather = clamp(blended, 0.0, 1.0);
      extraDist = clamp(broad, 0.0, 1.0);
    }
  }

  float depthRamp = mix(1.0, 0.22 + 0.78 * smoothstep(0.0, 1.25, extraDist), uDepthHint);
  float coc = clamp(tFeather * depthRamp, 0.0, 1.0);

  // Highlight boost + bokeh brightness lift weighted by CoC so sharp areas never bloom
  float luma = dot(src.rgb, vec3(0.2126, 0.7152, 0.0722));
  float spec = pow(smoothstep(0.46, 0.96, luma), 2.1) * (uHighlightBoost * 3.8);
  float bGain = mix(0.82, 1.48, uBokehBrightness);
  vec3 boosted = src.rgb * (1.0 + spec * coc) * mix(1.0, bGain, coc);

  // Output: RGB = boosted color, A = CoC blur factor [0..1]
  gl_FragColor = vec4(boosted, coc);
}
`;

// Separable CoC-aware Gaussian blur pass (anti-halo weighting rejects sharp foreground bleed)
const FRAG_GAUSS_SRC = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDirPx; // directional step in UV per pixel
uniform float uRadiusPx;

void main() {
  vec4 center = texture2D(uTex, vUv);
  float centerCoc = center.a;
  float r = max(0.5, uRadiusPx * centerCoc);
  if (r < 0.65) {
    gl_FragColor = center;
    return;
  }

  vec3 accRgb = vec3(0.0);
  float accW = 0.0;

  // 13-tap (-6..6) normalized Gaussian with CoC foreground isolation
  for (int i = -6; i <= 6; i++) {
    float fi = float(i);
    float norm = fi / 6.0;
    float gw = exp(-2.4 * norm * norm);
    vec2 suv = clamp(vUv + uDirPx * (norm * r), vec2(0.001), vec2(0.999));
    vec4 s = texture2D(uTex, suv);
    // Prevent sharp in-focus pixels from bleeding into background blur
    float cocGate = mix(0.03, 1.0, smoothstep(0.02, 0.28, s.a));
    // Softly match CoC disparity
    float depthKeep = mix(cocGate, 1.0, 1.0 - smoothstep(0.15, 0.55, centerCoc));
    float w = gw * depthKeep;
    accRgb += s.rgb * w;
    accW += w;
  }

  vec3 blurred = accW > 1e-5 ? (accRgb / accW) : center.rgb;
  gl_FragColor = vec4(blurred, centerCoc);
}
`;

// High-quality shaped Bokeh aperture gather pass (Circle, Hexagon, Heart, Star)
const FRAG_BOKEH_SRC = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform float uRadiusPx;
uniform int uShape; // 0=circle, 1=hexagon, 2=heart, 3=star
uniform int uGridHalf; // 2 (5x5 fast) or 4 (9x9 quality)

float evalShape(vec2 p) {
  if (uShape == 1) {
    // Hexagon
    vec2 ap = abs(p);
    float d = max(ap.x * 0.8660254 + ap.y * 0.5, ap.y) / 0.88;
    return 1.0 - smoothstep(0.88, 1.04, d);
  }
  if (uShape == 2) {
    // Heart (p.y > 0 is top of image)
    vec2 sp = vec2(p.x * 1.18, p.y * 1.18 + 0.14);
    float dy = sp.y - 0.62 * sqrt(max(0.0, abs(sp.x)));
    float d = sqrt(sp.x * sp.x + dy * dy) / 0.78;
    return 1.0 - smoothstep(0.88, 1.04, d);
  }
  if (uShape == 3) {
    // 5-pointed star (top point at +Y)
    float r = length(p);
    if (r < 1e-5) return 1.0;
    float theta = atan(p.y, p.x) - 1.5707963;
    float sec = 1.25663706; // 2*PI/5
    theta = mod(mod(theta, sec) + sec, sec);
    theta = abs(theta - sec * 0.5);
    float halfSec = sec * 0.5;
    float inner = 0.42;
    float outer = 0.98;
    vec2 a = vec2(inner, 0.0);
    vec2 b = vec2(outer * cos(halfSec), outer * sin(halfSec));
    vec2 pt = vec2(r * cos(theta), r * sin(theta));
    vec2 edge = b - a;
    float sd = ((pt.x - a.x) * edge.y - (pt.y - a.y) * edge.x) / length(edge);
    float nd = 1.0 + sd * 1.35;
    return 1.0 - smoothstep(0.88, 1.05, nd);
  }
  return 1.0 - smoothstep(0.88, 1.04, length(p));
}

void main() {
  vec4 center = texture2D(uTex, vUv);
  float centerCoc = center.a;
  float r = uRadiusPx * centerCoc;
  if (r < 0.75) {
    gl_FragColor = center;
    return;
  }

  float denom = max(1.0, float(uGridHalf));
  vec3 accRgb = vec3(0.0);
  float accW = 0.0;

  for (int gy = -4; gy <= 4; gy++) {
    if (gy < -uGridHalf || gy > uGridHalf) continue;
    for (int gx = -4; gx <= 4; gx++) {
      if (gx < -uGridHalf || gx > uGridHalf) continue;
      vec2 np = vec2(float(gx), float(gy)) / denom;
      float shapeW = evalShape(np);
      if (shapeW <= 0.001) continue;

      vec2 suv = clamp(vUv + np * r * uTexelSize, vec2(0.001), vec2(0.999));
      vec4 s = texture2D(uTex, suv);

      // Isolate sharp pixels so they do not smear onto blurred backdrop
      float cocGate = mix(0.03, 1.0, smoothstep(0.02, 0.28, s.a));
      float depthKeep = mix(cocGate, 1.0, 1.0 - smoothstep(0.12, 0.50, centerCoc));

      // Weight bokeh highlight intensity so bright highlights form luminous shaped discs
      float luma = dot(s.rgb, vec3(0.2126, 0.7152, 0.0722));
      float hdrWeight = 1.0 + max(0.0, luma - 0.78) * 1.85;
      float w = shapeW * depthKeep * hdrWeight;
      accRgb += s.rgb * w;
      accW += w;
    }
  }

  vec3 res = accW > 1e-5 ? (accRgb / accW) : center.rgb;
  // Soft highlight shoulder compression to preserve warm bokeh hues
  vec3 softHighlight = res / (vec3(1.0) + max(vec3(0.0), res - vec3(1.0)) * 0.22);
  gl_FragColor = vec4(softHighlight, centerCoc);
}
`;

// Smooths micro grid stippling on large bokeh radii without destroying aperture edges
const FRAG_SOFTEN_SRC = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexelSize;
uniform float uSpread;

void main() {
  vec4 c = texture2D(uTex, vUv);
  float s = uSpread * smoothstep(0.05, 0.35, c.a);
  if (s < 0.25) {
    gl_FragColor = c;
    return;
  }
  vec2 d1 = uTexelSize * s * 0.85;
  vec2 d2 = uTexelSize * s * 0.45;
  vec3 acc = c.rgb * 0.32;
  float w = 0.32;
  vec4 t1 = texture2D(uTex, clamp(vUv + vec2(d1.x, 0.0), 0.001, 0.999));
  vec4 t2 = texture2D(uTex, clamp(vUv - vec2(d1.x, 0.0), 0.001, 0.999));
  vec4 t3 = texture2D(uTex, clamp(vUv + vec2(0.0, d1.y), 0.001, 0.999));
  vec4 t4 = texture2D(uTex, clamp(vUv - vec2(0.0, d1.y), 0.001, 0.999));
  vec4 t5 = texture2D(uTex, clamp(vUv + d2, 0.001, 0.999));
  vec4 t6 = texture2D(uTex, clamp(vUv - d2, 0.001, 0.999));
  vec4 t7 = texture2D(uTex, clamp(vUv + vec2(d2.x, -d2.y), 0.001, 0.999));
  vec4 t8 = texture2D(uTex, clamp(vUv + vec2(-d2.x, d2.y), 0.001, 0.999));
  acc += (t1.rgb + t2.rgb + t3.rgb + t4.rgb) * 0.09 + (t5.rgb + t6.rgb + t7.rgb + t8.rgb) * 0.08;
  w += 0.68;
  gl_FragColor = vec4(acc / w, c.a);
}
`;

// Full-resolution final crossfade composite: keeps focused subject 100% tack sharp with zero seams
const FRAG_COMPOSITE_SRC = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uSource;
uniform sampler2D uBlurred;
uniform sampler2D uPrep;
uniform float uBlurMix; // scales overall transition smoothness when blurAmount is low

void main() {
  vec4 sharp = texture2D(uSource, vUv);
  vec4 blurSample = texture2D(uBlurred, vUv);
  float coc = texture2D(uPrep, vUv).a;
  float alpha = clamp(smoothstep(0.015, 0.24, coc) * uBlurMix, 0.0, 1.0);
  vec3 finalRgb = mix(sharp.rgb, clamp(blurSample.rgb, 0.0, 1.0), alpha);
  gl_FragColor = vec4(finalRgb, sharp.a);
}
`;

class VseLensBlurEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private quadBuf: WebGLBuffer | null = null;
  private sourceTex: WebGLTexture | null = null;
  private brushTex: WebGLTexture | null = null;
  private brushUploadVersion = -1;
  private brushUploadRef: Uint8Array | null = null;

  private progPrep: WebGLProgram | null = null;
  private progGauss: WebGLProgram | null = null;
  private progBokeh: WebGLProgram | null = null;
  private progSoften: WebGLProgram | null = null;
  private progComposite: WebGLProgram | null = null;

  private prepFbo: { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } | null = null;
  private pingFbo: { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } | null = null;
  private pongFbo: { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } | null = null;
  private lowPingFbo: { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } | null = null;
  private lowPongFbo: { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } | null = null;

  private contextLost = false;
  public maxTextureSize = 2048;

  // Fallback 2D canvases
  private fallbackOut: HTMLCanvasElement | null = null;
  private fallbackWork: HTMLCanvasElement | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.initGl();
  }

  private compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn('LensBlur shader compile error:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  private linkProgram(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('LensBlur program link error:', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  private initGl(): void {
    try {
      const gl = this.canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: true,
        antialias: false,
        depth: false,
        stencil: false,
      });
      if (!gl) return;
      this.gl = gl;
      this.maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;

      this.canvas.addEventListener('webglcontextlost', (ev) => {
        ev.preventDefault();
        this.contextLost = true;
      });
      this.canvas.addEventListener('webglcontextrestored', () => {
        this.contextLost = false;
        this.disposeGlObjects();
        this.initGl();
      });

      this.progPrep = this.linkProgram(gl, VERT_SRC, FRAG_PREP_SRC);
      this.progGauss = this.linkProgram(gl, VERT_SRC, FRAG_GAUSS_SRC);
      this.progBokeh = this.linkProgram(gl, VERT_SRC, FRAG_BOKEH_SRC);
      this.progSoften = this.linkProgram(gl, VERT_SRC, FRAG_SOFTEN_SRC);
      this.progComposite = this.linkProgram(gl, VERT_SRC, FRAG_COMPOSITE_SRC);

      if (
        !this.progPrep ||
        !this.progGauss ||
        !this.progBokeh ||
        !this.progSoften ||
        !this.progComposite
      ) {
        this.disposeGlObjects();
        this.gl = null;
        return;
      }

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([
          -1, -1, 0, 0,
          1, -1, 1, 0,
          -1, 1, 0, 1,
          -1, 1, 0, 1,
          1, -1, 1, 0,
          1, 1, 1, 1,
        ]),
        gl.STATIC_DRAW
      );
      this.quadBuf = buf;

      this.sourceTex = this.createLinearTex(gl);
      this.brushTex = this.createLinearTex(gl);
    } catch {
      this.gl = null;
    }
  }

  private createLinearTex(gl: WebGLRenderingContext): WebGLTexture | null {
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  private ensureFbo(
    slot: { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } | null,
    w: number,
    h: number
  ): { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number } | null {
    const gl = this.gl;
    if (!gl) return null;
    if (slot && slot.w === w && slot.h === h) return slot;
    if (slot) {
      gl.deleteFramebuffer(slot.fbo);
      gl.deleteTexture(slot.tex);
    }
    const tex = this.createLinearTex(gl);
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, w, h };
  }

  private bindQuad(prog: WebGLProgram): void {
    const gl = this.gl;
    if (!gl || !this.quadBuf) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    const aUv = gl.getAttribLocation(prog, 'aUv');
    if (aPos >= 0) {
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    }
    if (aUv >= 0) {
      gl.enableVertexAttribArray(aUv);
      gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);
    }
  }

  private disposeGlObjects(): void {
    const gl = this.gl;
    if (!gl) return;
    [this.prepFbo, this.pingFbo, this.pongFbo, this.lowPingFbo, this.lowPongFbo].forEach((s) => {
      if (s) {
        gl.deleteFramebuffer(s.fbo);
        gl.deleteTexture(s.tex);
      }
    });
    this.prepFbo = null;
    this.pingFbo = null;
    this.pongFbo = null;
    this.lowPingFbo = null;
    this.lowPongFbo = null;
    if (this.sourceTex) gl.deleteTexture(this.sourceTex);
    if (this.brushTex) gl.deleteTexture(this.brushTex);
    if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
    this.sourceTex = null;
    this.brushTex = null;
    this.quadBuf = null;
    [this.progPrep, this.progGauss, this.progBokeh, this.progSoften, this.progComposite].forEach((p) => {
      if (p) gl.deleteProgram(p);
    });
    this.progPrep = null;
    this.progGauss = null;
    this.progBokeh = null;
    this.progSoften = null;
    this.progComposite = null;
  }

  public process(
    source: CanvasImageSource,
    width: number,
    height: number,
    lb: LensBlurState,
    options: LensBlurProcessOptions = {}
  ): CanvasImageSource {
    if (!isLensBlurActive(lb) || width <= 0 || height <= 0) {
      return source;
    }
    const clean = sanitizeLensBlurState(lb);
    const fast = Boolean(options.fastPreview);
    const refScale =
      typeof options.detailRadiusScale === 'number' && Number.isFinite(options.detailRadiusScale)
        ? Math.max(0.08, options.detailRadiusScale)
        : Math.max(width, height) / DEFAULT_PREVIEW_REFERENCE_EDGE;

    if (this.gl && !this.contextLost && this.progPrep && this.progComposite) {
      try {
        return this.processWebGL(source, width, height, clean, refScale, fast);
      } catch (err) {
        console.warn('LensBlur WebGL pass failed, falling back to 2D:', err);
      }
    }
    return this.processCanvas2D(source, width, height, clean, refScale, fast);
  }

  private processWebGL(
    source: CanvasImageSource,
    width: number,
    height: number,
    lb: LensBlurState,
    refScale: number,
    fast: boolean
  ): CanvasImageSource {
    const gl = this.gl!;
    const outW = Math.min(this.maxTextureSize, Math.max(1, Math.round(width)));
    const outH = Math.min(this.maxTextureSize, Math.max(1, Math.round(height)));

    if (this.canvas.width !== outW || this.canvas.height !== outH) {
      this.canvas.width = outW;
      this.canvas.height = outH;
    }

    // Upload source texture with Y flipped so vTexCoord.y = 1 is image top
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);

    // Upload Brush RGBA mask if active
    const hasBrush =
      lb.focusType === 'brush' &&
      lb.brushData instanceof Uint8Array &&
      lb.brushData.length === lb.brushWidth * lb.brushHeight;
    if (hasBrush) {
      if (this.brushUploadRef !== lb.brushData || this.brushUploadVersion !== lb.brushVersion) {
        const bw = lb.brushWidth;
        const bh = lb.brushHeight;
        const smooth = computeSmoothedBrushChannel(
          lb.brushData,
          bw,
          bh,
          Math.max(2, Math.round((lb.brushFeather / 100) * 14 + 3))
        );
        const rgba = new Uint8Array(bw * bh * 4);
        for (let i = 0; i < bw * bh; i += 1) {
          const p = i * 4;
          rgba[p] = lb.brushData[i];
          rgba[p + 1] = smooth[i];
          rgba[p + 2] = 0;
          rgba[p + 3] = 255;
        }
        gl.bindTexture(gl.TEXTURE_2D, this.brushTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        this.brushUploadRef = lb.brushData;
        this.brushUploadVersion = lb.brushVersion;
      }
    }

    // Determine work FBO dimensions
    const workCap = fast ? 520 : 1280;
    const workScale = Math.min(1, workCap / Math.max(outW, outH));
    const workW = Math.max(32, Math.round(outW * workScale));
    const workH = Math.max(32, Math.round(outH * workScale));
    const lowW = Math.max(16, Math.round(workW * 0.5));
    const lowH = Math.max(16, Math.round(workH * 0.5));

    this.prepFbo = this.ensureFbo(this.prepFbo, workW, workH);
    this.pingFbo = this.ensureFbo(this.pingFbo, workW, workH);
    this.pongFbo = this.ensureFbo(this.pongFbo, workW, workH);
    this.lowPingFbo = this.ensureFbo(this.lowPingFbo, lowW, lowH);
    this.lowPongFbo = this.ensureFbo(this.lowPongFbo, lowW, lowH);
    if (!this.prepFbo || !this.pingFbo || !this.pongFbo || !this.lowPingFbo || !this.lowPongFbo) {
      throw new Error('Could not allocate Lens Blur FBOs');
    }

    const aspect = outW / Math.max(1, outH);
    const focusTypeInt = lb.focusType === 'radial' ? 0 : lb.focusType === 'linear' ? 1 : 2;
    const linearGeom = computeLensBlurLinearGeometry(lb, aspect);

    // 1) Prep Pass -> prepFbo (CoC + Highlight boost)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.prepFbo.fbo);
    gl.viewport(0, 0, workW, workH);
    this.bindQuad(this.progPrep!);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.uniform1i(gl.getUniformLocation(this.progPrep!, 'uSource'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.brushTex);
    gl.uniform1i(gl.getUniformLocation(this.progPrep!, 'uBrushTex'), 1);

    gl.uniform1i(gl.getUniformLocation(this.progPrep!, 'uFocusType'), focusTypeInt);
    gl.uniform1f(gl.getUniformLocation(this.progPrep!, 'uAspect'), aspect);
    gl.uniform1f(gl.getUniformLocation(this.progPrep!, 'uDepthHint'), lb.depthHint / 100);
    gl.uniform1f(gl.getUniformLocation(this.progPrep!, 'uInvert'), lb.invert ? 1 : 0);

    gl.uniform2f(gl.getUniformLocation(this.progPrep!, 'uRadialCenter'), lb.radialCx, lb.radialCy);
    gl.uniform2f(
      gl.getUniformLocation(this.progPrep!, 'uRadialRadii'),
      Math.max(0.03, lb.radialRx),
      Math.max(0.03, lb.radialRy)
    );
    gl.uniform2f(
      gl.getUniformLocation(this.progPrep!, 'uRadialRot'),
      Math.cos(lb.radialAngle || 0),
      Math.sin(lb.radialAngle || 0)
    );
    gl.uniform1f(gl.getUniformLocation(this.progPrep!, 'uRadialFeather'), lb.radialFeather / 100);

    gl.uniform2f(gl.getUniformLocation(this.progPrep!, 'uLinearMid'), linearGeom.midX, linearGeom.midY);
    gl.uniform2f(gl.getUniformLocation(this.progPrep!, 'uLinearNormal'), linearGeom.nx, linearGeom.ny);
    gl.uniform1f(gl.getUniformLocation(this.progPrep!, 'uLinearHalfBand'), linearGeom.halfBand);
    gl.uniform1f(gl.getUniformLocation(this.progPrep!, 'uLinearFeather'), lb.linearFeather / 100);

    gl.uniform1f(gl.getUniformLocation(this.progPrep!, 'uBrushFeather'), lb.brushFeather / 100);
    gl.uniform1f(gl.getUniformLocation(this.progPrep!, 'uHasBrush'), hasBrush ? 1 : 0);

    gl.uniform1f(gl.getUniformLocation(this.progPrep!, 'uHighlightBoost'), lb.highlightBoost / 100);
    gl.uniform1f(gl.getUniformLocation(this.progPrep!, 'uBokehBrightness'), lb.bokehBrightness / 100);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Base blur radius scaled cleanly to workFbo resolution & photo size
    const amountNorm = clamp01(lb.blurAmount / 100);
    const sizeScale = 0.45 + (lb.bokehSize / 100) * 1.15;
    const baseRadiusOutPx = (3 + Math.pow(amountNorm, 1.15) * 44) * refScale * (lb.style === 'bokeh' ? sizeScale : 1.0);
    const radiusWorkPx = Math.max(0.8, Math.min(72, baseRadiusOutPx * (workW / outW)));

    let finalBlurTex = this.prepFbo.tex;

    if (lb.style === 'gaussian') {
      // Multi-stage separable Gaussian on workFbo
      const runGauss = (
        inTex: WebGLTexture,
        outFbo: WebGLFramebuffer,
        w: number,
        h: number,
        dx: number,
        dy: number,
        rad: number
      ) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, outFbo);
        gl.viewport(0, 0, w, h);
        this.bindQuad(this.progGauss!);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, inTex);
        gl.uniform1i(gl.getUniformLocation(this.progGauss!, 'uTex'), 0);
        gl.uniform2f(gl.getUniformLocation(this.progGauss!, 'uDirPx'), dx / w, dy / h);
        gl.uniform1f(gl.getUniformLocation(this.progGauss!, 'uRadiusPx'), rad);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      };

      const pass1R = Math.min(18, radiusWorkPx * 0.55);
      runGauss(this.prepFbo.tex, this.pingFbo.fbo, workW, workH, 1, 0, pass1R);
      runGauss(this.pingFbo.tex, this.pongFbo.fbo, workW, workH, 0, 1, pass1R);

      if (radiusWorkPx > 9 && !fast) {
        // Coarse half-res Gaussian pass eliminates banding on very strong blurs
        const lowRad = Math.min(26, radiusWorkPx * 0.48);
        runGauss(this.pongFbo.tex, this.lowPingFbo.fbo, lowW, lowH, 1, 0, lowRad);
        runGauss(this.lowPingFbo.tex, this.lowPongFbo.fbo, lowW, lowH, 0, 1, lowRad);
        finalBlurTex = this.lowPongFbo.tex;
      } else {
        finalBlurTex = this.pongFbo.tex;
      }
    } else {
      // Shaped Bokeh aperture pass
      const shapeInt =
        lb.bokehShape === 'hexagon'
          ? 1
          : lb.bokehShape === 'heart'
            ? 2
            : lb.bokehShape === 'star'
              ? 3
              : 0;
      const bokehInputFbo = fast ? this.lowPingFbo : this.pingFbo;
      const bokehPassW = bokehInputFbo.w;
      const bokehPassH = bokehInputFbo.h;
      const bokehRadPass = Math.max(1.0, radiusWorkPx * (bokehPassW / workW));

      // Micro-pre-soften input slightly so pinpricks don't dot-alias under large aperture radii
      gl.bindFramebuffer(gl.FRAMEBUFFER, bokehInputFbo.fbo);
      gl.viewport(0, 0, bokehPassW, bokehPassH);
      this.bindQuad(this.progSoften!);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.prepFbo.tex);
      gl.uniform1i(gl.getUniformLocation(this.progSoften!, 'uTex'), 0);
      gl.uniform2f(
        gl.getUniformLocation(this.progSoften!, 'uTexelSize'),
        1 / bokehPassW,
        1 / bokehPassH
      );
      gl.uniform1f(
        gl.getUniformLocation(this.progSoften!, 'uSpread'),
        Math.min(2.6, Math.max(0.6, bokehRadPass * 0.08))
      );
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      const bokehOutFbo = fast ? this.lowPongFbo : this.pongFbo;
      gl.bindFramebuffer(gl.FRAMEBUFFER, bokehOutFbo.fbo);
      gl.viewport(0, 0, bokehPassW, bokehPassH);
      this.bindQuad(this.progBokeh!);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, bokehInputFbo.tex);
      gl.uniform1i(gl.getUniformLocation(this.progBokeh!, 'uTex'), 0);
      gl.uniform2f(
        gl.getUniformLocation(this.progBokeh!, 'uTexelSize'),
        1 / bokehPassW,
        1 / bokehPassH
      );
      gl.uniform1f(gl.getUniformLocation(this.progBokeh!, 'uRadiusPx'), bokehRadPass);
      gl.uniform1i(gl.getUniformLocation(this.progBokeh!, 'uShape'), shapeInt);
      gl.uniform1i(gl.getUniformLocation(this.progBokeh!, 'uGridHalf'), fast ? 2 : 4);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // Gentle 9-tap smoothing cleans grid steps on huge radii without blurring crisp shape edges
      const polishFbo = fast ? this.lowPingFbo : this.pingFbo;
      gl.bindFramebuffer(gl.FRAMEBUFFER, polishFbo.fbo);
      gl.viewport(0, 0, bokehPassW, bokehPassH);
      this.bindQuad(this.progSoften!);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, bokehOutFbo.tex);
      gl.uniform1i(gl.getUniformLocation(this.progSoften!, 'uTex'), 0);
      gl.uniform2f(
        gl.getUniformLocation(this.progSoften!, 'uTexelSize'),
        1 / bokehPassW,
        1 / bokehPassH
      );
      gl.uniform1f(
        gl.getUniformLocation(this.progSoften!, 'uSpread'),
        Math.min(2.4, Math.max(0.5, bokehRadPass * 0.09))
      );
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      finalBlurTex = polishFbo.tex;
    }

    // 4) Full-resolution final composite onto Screen Canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, outW, outH);
    this.bindQuad(this.progComposite!);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.uniform1i(gl.getUniformLocation(this.progComposite!, 'uSource'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, finalBlurTex);
    gl.uniform1i(gl.getUniformLocation(this.progComposite!, 'uBlurred'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.prepFbo.tex);
    gl.uniform1i(gl.getUniformLocation(this.progComposite!, 'uPrep'), 2);
    gl.uniform1f(
      gl.getUniformLocation(this.progComposite!, 'uBlurMix'),
      clamp01(Math.pow(amountNorm, 0.45) * 1.15)
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.flush();
    return this.canvas;
  }

  /**
   * Clean Canvas 2D fallback if WebGL is unavailable on a constrained device.
   */
  private processCanvas2D(
    source: CanvasImageSource,
    width: number,
    height: number,
    lb: LensBlurState,
    refScale: number,
    fast: boolean
  ): CanvasImageSource {
    if (!this.fallbackOut) this.fallbackOut = document.createElement('canvas');
    if (!this.fallbackWork) this.fallbackWork = document.createElement('canvas');

    const outC = this.fallbackOut;
    const workC = this.fallbackWork;
    outC.width = width;
    outC.height = height;

    const outCtx = outC.getContext('2d', { willReadFrequently: true });
    if (!outCtx) return source;
    outCtx.clearRect(0, 0, width, height);
    outCtx.drawImage(source, 0, 0, width, height);

    const cap = fast ? 360 : 720;
    const sc = Math.min(1, cap / Math.max(width, height));
    const ww = Math.max(16, Math.round(width * sc));
    const wh = Math.max(16, Math.round(height * sc));
    workC.width = ww;
    workC.height = wh;
    const wCtx = workC.getContext('2d', { willReadFrequently: true });
    if (!wCtx) return source;

    const amountNorm = clamp01(lb.blurAmount / 100);
    const sizeScale = 0.5 + (lb.bokehSize / 100) * 1.0;
    const blurPx = Math.max(1, Math.round((3 + amountNorm * 32) * refScale * sc * sizeScale));
    wCtx.clearRect(0, 0, ww, wh);
    wCtx.filter = `blur(${blurPx}px)`;
    wCtx.drawImage(source, 0, 0, ww, wh);
    wCtx.filter = 'none';

    const sharpImg = outCtx.getImageData(0, 0, width, height);
    wCtx.drawImage(workC, 0, 0);
    // Upscale blurred to outC on temp canvas or sample directly from wCtx
    const blurCanvas = document.createElement('canvas');
    blurCanvas.width = width;
    blurCanvas.height = height;
    const bCtx = blurCanvas.getContext('2d', { willReadFrequently: true });
    if (!bCtx) return source;
    bCtx.imageSmoothingEnabled = true;
    bCtx.imageSmoothingQuality = 'high';
    bCtx.drawImage(workC, 0, 0, width, height);
    const blurImg = bCtx.getImageData(0, 0, width, height);
    blurCanvas.width = 0;
    blurCanvas.height = 0;

    const sData = sharpImg.data;
    const bData = blurImg.data;
    const aspect = width / Math.max(1, height);
    const boostGain = (lb.highlightBoost / 100) * 1.6;
    const bBright = 0.82 + (lb.bokehBrightness / 100) * 0.65;

    for (let y = 0; y < height; y += 1) {
      const v = (y + 0.5) / height;
      const row = y * width;
      for (let x = 0; x < width; x += 1) {
        const u = (x + 0.5) / width;
        const coc = computeFocusBlurFactorAtUv(u, v, aspect, lb);
        if (coc <= 0.01) continue;
        const idx = (row + x) * 4;
        const br = bData[idx];
        const bg = bData[idx + 1];
        const bb = bData[idx + 2];
        const luma = (0.2126 * br + 0.7152 * bg + 0.0722 * bb) / 255;
        const hi = Math.pow(smoothstep(0.5, 0.96, luma), 2) * boostGain;
        const mult = (1 + hi * coc) * (1 + (bBright - 1) * coc);
        const alpha = smoothstep(0.015, 0.24, coc);
        const inv = 1 - alpha;
        sData[idx] = Math.min(255, Math.round(sData[idx] * inv + Math.min(255, br * mult) * alpha));
        sData[idx + 1] = Math.min(
          255,
          Math.round(sData[idx + 1] * inv + Math.min(255, bg * mult) * alpha)
        );
        sData[idx + 2] = Math.min(
          255,
          Math.round(sData[idx + 2] * inv + Math.min(255, bb * mult) * alpha)
        );
      }
    }

    outCtx.putImageData(sharpImg, 0, 0);
    return outC;
  }
}

let singletonLensBlur: VseLensBlurEngine | null = null;

export function getLensBlurEngine(): VseLensBlurEngine {
  if (!singletonLensBlur) {
    singletonLensBlur = new VseLensBlurEngine();
  }
  return singletonLensBlur;
}

export function processLensBlurIfEnabled(
  source: CanvasImageSource,
  width: number,
  height: number,
  lensBlur: LensBlurState | undefined | null,
  options: LensBlurProcessOptions = {}
): CanvasImageSource {
  if (!isLensBlurActive(lensBlur)) {
    return source;
  }
  return getLensBlurEngine().process(source, width, height, lensBlur!, options);
}
