import { createDefaultPerspective } from './editState';
import type {
  EditState,
  PerspectiveGuideLine,
  PerspectiveState,
  PerspectiveUprightMode,
} from '../types/editor';

export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

const PERSP_MAX_K = 0.36;
const ASPECT_MAX_POW = 0.42;
const OFFSET_MAX_FRAC = 0.35;

export function mat3Identity(): Mat3 {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

export function mat3Mul(a: Mat3, b: Mat3): Mat3 {
  return [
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
}

export function mat3Invert(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const I = a * e - b * d;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const invDet = 1 / det;
  return [
    A * invDet, D * invDet, G * invDet,
    B * invDet, E * invDet, H * invDet,
    C * invDet, F * invDet, I * invDet,
  ];
}

export function applyMat3Point(m: Mat3, x: number, y: number): { x: number; y: number; w: number } {
  const rx = m[0] * x + m[1] * y + m[2];
  const ry = m[3] * x + m[4] * y + m[5];
  const rw = m[6] * x + m[7] * y + m[8];
  const safeW = Math.abs(rw) < 1e-6 ? (rw >= 0 ? 1e-6 : -1e-6) : rw;
  return { x: rx / safeW, y: ry / safeW, w: rw };
}

function getOrientedDims(srcW: number, srcH: number, rotationDeg: number) {
  const normRot = (((Math.round((rotationDeg || 0) / 90) * 90) % 360) + 360) % 360;
  const isQuarter = normRot === 90 || normRot === 270;
  return {
    width: Math.max(1, isQuarter ? srcH : srcW),
    height: Math.max(1, isQuarter ? srcW : srcH),
    rotRad: (normRot * Math.PI) / 180,
  };
}

export function hasPerspectiveWarpNeeded(state: Partial<EditState>): boolean {
  const p = state.perspective;
  if (!p) return false;
  return (
    Math.abs(p.vertical || 0) > 1e-3 ||
    Math.abs(p.horizontal || 0) > 1e-3 ||
    Math.abs(p.rotate || 0) > 1e-3 ||
    Math.abs(p.aspect || 0) > 1e-3 ||
    Math.abs((p.scale ?? 100) - 100) > 1e-3 ||
    Math.abs(p.offsetX || 0) > 1e-3 ||
    Math.abs(p.offsetY || 0) > 1e-3 ||
    Boolean(p.constrainCrop)
  );
}

/**
 * Computes the largest axis-aligned rectangle of target aspect (halfW/halfH)
 * contained inside convex quadrilateral `quad` = [tl, tr, br, bl].
 */
function findConstrainedInscribedFit(
  quad: { x: number; y: number }[],
  halfW: number,
  halfH: number
): { cx: number; cy: number; scaleFill: number } {
  if (quad.length !== 4 || halfW <= 0 || halfH <= 0) {
    return { cx: 0, cy: 0, scaleFill: 1 };
  }

  // Compute centroid of quad as an interior anchor
  let avgX = 0;
  let avgY = 0;
  let minQx = Infinity;
  let maxQx = -Infinity;
  let minQy = Infinity;
  let maxQy = -Infinity;
  for (let k = 0; k < 4; k += 1) {
    avgX += quad[k].x;
    avgY += quad[k].y;
    minQx = Math.min(minQx, quad[k].x);
    maxQx = Math.max(maxQx, quad[k].x);
    minQy = Math.min(minQy, quad[k].y);
    maxQy = Math.max(maxQy, quad[k].y);
  }
  avgX *= 0.25;
  avgY *= 0.25;

  // Build normalized inward half-plane equations a*x + b*y + c >= 0 oriented using centroid
  const planes: { a: number; b: number; c: number }[] = [];
  for (let k = 0; k < 4; k += 1) {
    const p0 = quad[k];
    const p1 = quad[(k + 1) % 4];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    let a = -dy;
    let b = dx;
    let c = -(a * p0.x + b * p0.y);
    if (a * avgX + b * avgY + c < 0) {
      a = -a;
      b = -b;
      c = -c;
    }
    planes.push({ a, b, c });
  }

  const ratioHOverW = halfH / Math.max(1e-6, halfW);
  const evalMaxHw = (cx: number, cy: number): number => {
    let bestHw = Infinity;
    for (let i = 0; i < planes.length; i += 1) {
      const pl = planes[i];
      const slack = pl.a * cx + pl.b * cy + pl.c;
      if (slack <= 0) return 0;
      const denom = Math.abs(pl.a) + Math.abs(pl.b) * ratioHOverW;
      if (denom > 1e-8) {
        bestHw = Math.min(bestHw, slack / denom);
      }
    }
    return Number.isFinite(bestHw) ? Math.max(0, bestHw) : 0;
  };

  let bestCx = 0;
  let bestCy = 0;
  let bestHw = evalMaxHw(0, 0);

  // Sample grid around origin and centroid to locate maximum inscribed centered box
  const spanX = (maxQx - minQx) * 0.3;
  const spanY = (maxQy - minQy) * 0.3;
  const candidates: [number, number][] = [[avgX, avgY]];
  for (let iy = -3; iy <= 3; iy += 1) {
    for (let ix = -3; ix <= 3; ix += 1) {
      candidates.push([avgX + (ix / 3) * spanX, avgY + (iy / 3) * spanY]);
    }
  }
  for (let i = 0; i < candidates.length; i += 1) {
    const [cx, cy] = candidates[i];
    const hw = evalMaxHw(cx, cy);
    if (hw > bestHw + 1e-4) {
      bestHw = hw;
      bestCx = cx;
      bestCy = cy;
    }
  }

  if (bestHw <= 1e-3) {
    return { cx: 0, cy: 0, scaleFill: 1 };
  }
  return {
    cx: bestCx,
    cy: bestCy,
    scaleFill: Math.min(12, halfW / bestHw),
  };
}

export interface PerspectiveTransformSpec {
  outW: number;
  outH: number;
  orientedW: number;
  orientedH: number;
  crop: { x: number; y: number; width: number; height: number };
  /** Maps source normalized UV [0..1, 0..1] -> final output pixel [0..outW, 0..outH] */
  uvToOutPx: Mat3;
  /** Maps final output pixel [0..outW, 0..outH] -> source normalized UV [0..1, 0..1] */
  outPxToUv: Mat3;
  /** Maps source normalized UV [0..1, 0..1] -> oriented canvas px [0..orientedW, 0..orientedH] before crop */
  uvToOrientedPx: Mat3;
  /** Inverse of uvToOrientedPx */
  orientedPxToUv: Mat3;
}

/**
 * Builds the unified projective 3x3 homography from source UV [0..1]
 * through 90° orientation, fine rotation/straighten, vertical/horizontal tilt,
 * aspect ratio, optional constrainCrop, user scale/offsets, and crop box.
 */
export function buildPerspectiveTransform(
  srcW: number,
  srcH: number,
  state: Pick<EditState, 'rotation' | 'straighten' | 'crop' | 'perspective'>,
  applyCropBounds: boolean,
  targetOutDims?: { outW?: number; outH?: number }
): PerspectiveTransformSpec {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const oriented = getOrientedDims(safeSrcW, safeSrcH, state.rotation || 0);
  const W = oriented.width;
  const H = oriented.height;
  const halfW = W * 0.5;
  const halfH = H * 0.5;

  const p: PerspectiveState = state.perspective || createDefaultPerspective();

  // Step 1: source UV [0..1] -> centered source px -> 90° oriented px (centered)
  const uvToCenteredSrc: Mat3 = [
    safeSrcW, 0, -safeSrcW * 0.5,
    0, safeSrcH, -safeSrcH * 0.5,
    0, 0, 1,
  ];
  const cos90 = Math.cos(oriented.rotRad);
  const sin90 = Math.sin(oriented.rotRad);
  const rot90Mat: Mat3 = [
    cos90, -sin90, 0,
    sin90, cos90, 0,
    0, 0, 1,
  ];

  // Step 2: Fine rotation (straighten + perspective.rotate) in centered oriented px
  const totalFineDeg = (state.straighten || 0) + (p.rotate || 0);
  const fineRad = (totalFineDeg * Math.PI) / 180;
  const cosF = Math.cos(fineRad);
  const sinF = Math.sin(fineRad);
  const fineRotMat: Mat3 = [
    cosF, -sinF, 0,
    sinF, cosF, 0,
    0, 0, 1,
  ];

  // Step 3: Projective perspective keystone around center
  const kx = -((p.horizontal || 0) / 100) * PERSP_MAX_K;
  const ky = ((p.vertical || 0) / 100) * PERSP_MAX_K;
  const perspMat: Mat3 = [
    1, 0, 0,
    0, 1, 0,
    kx / Math.max(1, halfW), ky / Math.max(1, halfH), 1,
  ];

  // Step 4: Aspect stretch/squeeze around center
  const axScale = Math.pow(2, ((p.aspect || 0) / 100) * ASPECT_MAX_POW);
  const ayScale = 1 / Math.max(1e-4, axScale);
  const aspectMat: Mat3 = [
    axScale, 0, 0,
    0, ayScale, 0,
    0, 0, 1,
  ];

  // Combine UV -> centered post-aspect coordinates (before constrainCrop & user scale/offset)
  const uvToBaseCentered = mat3Mul(
    aspectMat,
    mat3Mul(perspMat, mat3Mul(fineRotMat, mat3Mul(rot90Mat, uvToCenteredSrc)))
  );

  // Step 5: Optional Constrain Crop (inscribes maximum area aspect-locked rect to hide blank corners)
  let constrainMat: Mat3 = mat3Identity();
  if (p.constrainCrop) {
    const corners = [
      applyMat3Point(uvToBaseCentered, 0, 0),
      applyMat3Point(uvToBaseCentered, 1, 0),
      applyMat3Point(uvToBaseCentered, 1, 1),
      applyMat3Point(uvToBaseCentered, 0, 1),
    ];
    if (corners.every((pt) => pt.w > 0.02)) {
      const fit = findConstrainedInscribedFit(corners, halfW, halfH);
      constrainMat = [
        fit.scaleFill, 0, -fit.cx * fit.scaleFill,
        0, fit.scaleFill, -fit.cy * fit.scaleFill,
        0, 0, 1,
      ];
    }
  }

  // Step 6: User Scale (50..150%) and X/Y Offset (-100..+100)
  const userScale = Math.max(0.5, Math.min(1.5, (p.scale ?? 100) / 100));
  const shiftX = ((p.offsetX || 0) / 100) * W * OFFSET_MAX_FRAC;
  const shiftY = ((p.offsetY || 0) / 100) * H * OFFSET_MAX_FRAC;
  const scaleOffsetMat: Mat3 = [
    userScale, 0, shiftX,
    0, userScale, shiftY,
    0, 0, 1,
  ];

  // Step 7: Centered -> [0..W, 0..H] oriented canvas pixels
  const centeredToOrientedPx: Mat3 = [
    1, 0, halfW,
    0, 1, halfH,
    0, 0, 1,
  ];

  const uvToOrientedPx = mat3Mul(
    centeredToOrientedPx,
    mat3Mul(scaleOffsetMat, mat3Mul(constrainMat, uvToBaseCentered))
  );
  const orientedPxToUv = mat3Invert(uvToOrientedPx) || mat3Identity();

  const crop = applyCropBounds && state.crop
    ? state.crop
    : { x: 0, y: 0, width: 1, height: 1 };
  const croppedW = Math.max(1, crop.width * W);
  const croppedH = Math.max(1, crop.height * H);
  const outW = Math.max(1, Math.round(targetOutDims?.outW || croppedW));
  const outH = Math.max(1, Math.round(targetOutDims?.outH || croppedH));
  const sxOut = outW / croppedW;
  const syOut = outH / croppedH;

  const orientedPxToOutPx: Mat3 = [
    sxOut, 0, -crop.x * W * sxOut,
    0, syOut, -crop.y * H * syOut,
    0, 0, 1,
  ];
  const uvToOutPx = mat3Mul(orientedPxToOutPx, uvToOrientedPx);
  const outPxToUv = mat3Invert(uvToOutPx) || mat3Identity();

  return {
    outW,
    outH,
    orientedW: W,
    orientedH: H,
    crop,
    uvToOutPx,
    outPxToUv,
    uvToOrientedPx,
    orientedPxToUv,
  };
}

// ============================================================================
// WebGL1 Hardware-Accelerated Homography Renderer + CPU Bilinear Fallback
// ============================================================================

interface CachedWarpGl {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  tex: WebGLTexture;
  uInvLoc: WebGLUniformLocation | null;
  posBuf: WebGLBuffer;
  lost: boolean;
}

let cachedWarpGl: CachedWarpGl | null = null;

function getOrCreateWarpGl(): CachedWarpGl | null {
  if (typeof document === 'undefined') return null;
  if (cachedWarpGl && !cachedWarpGl.lost && !cachedWarpGl.gl.isContextLost()) {
    return cachedWarpGl;
  }

  const canvas = document.createElement('canvas');
  const gl = (canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
  }) ||
    canvas.getContext('experimental-webgl', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
    })) as WebGLRenderingContext | null;
  if (!gl) return null;

  const vsSrc = `
    attribute vec2 aPos;
    varying vec2 vClip;
    void main() {
      vClip = aPos;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;
  const fsSrc = `
    precision highp float;
    uniform sampler2D uTex;
    uniform mat3 uClipToUv;
    varying vec2 vClip;
    void main() {
      vec3 mapped = uClipToUv * vec3(vClip, 1.0);
      if (mapped.z <= 0.0001) {
        gl_FragColor = vec4(0.0);
        return;
      }
      vec2 uv = mapped.xy / mapped.z;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        gl_FragColor = vec4(0.0);
        return;
      }
      gl_FragColor = texture2D(uTex, uv);
    }
  `;

  const compileShader = (type: number, src: string): WebGLShader | null => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const posBuf = gl.createBuffer();
  const tex = gl.createTexture();
  if (!posBuf || !tex) return null;

  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW
  );

  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const uInvLoc = gl.getUniformLocation(program, 'uClipToUv');
  const entry: CachedWarpGl = {
    canvas,
    gl,
    program,
    tex,
    uInvLoc,
    posBuf,
    lost: false,
  };
  canvas.addEventListener(
    'webglcontextlost',
    () => {
      entry.lost = true;
    },
    false
  );
  cachedWarpGl = entry;
  return entry;
}

function warpPerspectiveCpuBilinear(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  targetCanvas: HTMLCanvasElement,
  targetCtx: CanvasRenderingContext2D,
  outPxToUv: Mat3,
  outW: number,
  outH: number
): void {
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const sCtx = srcCanvas.getContext('2d');
  if (!sCtx) return;
  sCtx.drawImage(source, 0, 0, srcW, srcH);
  const srcData = sCtx.getImageData(0, 0, srcW, srcH).data;
  const dstImg = targetCtx.createImageData(outW, outH);
  const dstData = dstImg.data;

  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = outPxToUv;
  const maxSx = srcW - 1;
  const maxSy = srcH - 1;

  for (let y = 0; y < outH; y += 1) {
    const py = y + 0.5;
    let rx = m1 * py + m2 + m0 * 0.5;
    let ry = m4 * py + m5 + m3 * 0.5;
    let rw = m7 * py + m8 + m6 * 0.5;

    let dstIdx = y * outW * 4;
    for (let x = 0; x < outW; x += 1) {
      if (rw > 1e-5) {
        const u = rx / rw;
        const v = ry / rw;
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
          const sx = u * maxSx;
          const sy = v * maxSy;
          const x0 = Math.floor(sx);
          const y0 = Math.floor(sy);
          const x1 = x0 < maxSx ? x0 + 1 : maxSx;
          const y1 = y0 < maxSy ? y0 + 1 : maxSy;
          const fx = sx - x0;
          const fy = sy - y0;
          const invFx = 1 - fx;
          const invFy = 1 - fy;

          const i00 = (y0 * srcW + x0) * 4;
          const i10 = (y0 * srcW + x1) * 4;
          const i01 = (y1 * srcW + x0) * 4;
          const i11 = (y1 * srcW + x1) * 4;

          const w00 = invFx * invFy;
          const w10 = fx * invFy;
          const w01 = invFx * fy;
          const w11 = fx * fy;

          dstData[dstIdx] = Math.round(
            srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11
          );
          dstData[dstIdx + 1] = Math.round(
            srcData[i00 + 1] * w00 +
              srcData[i10 + 1] * w10 +
              srcData[i01 + 1] * w01 +
              srcData[i11 + 1] * w11
          );
          dstData[dstIdx + 2] = Math.round(
            srcData[i00 + 2] * w00 +
              srcData[i10 + 2] * w10 +
              srcData[i01 + 2] * w01 +
              srcData[i11 + 2] * w11
          );
          dstData[dstIdx + 3] = Math.round(
            srcData[i00 + 3] * w00 +
              srcData[i10 + 3] * w10 +
              srcData[i01 + 3] * w01 +
              srcData[i11 + 3] * w11
          );
        }
      }
      rx += m0;
      ry += m3;
      rw += m6;
      dstIdx += 4;
    }
  }

  targetCtx.clearRect(0, 0, outW, outH);
  targetCtx.putImageData(dstImg, 0, 0);
  if (targetCanvas.width !== outW || targetCanvas.height !== outH) {
    // defensive
    targetCtx.putImageData(dstImg, 0, 0);
  }
  srcCanvas.width = 0;
  srcCanvas.height = 0;
}

export function warpFrameWithHomography(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  targetCanvas: HTMLCanvasElement,
  targetCtx: CanvasRenderingContext2D,
  outPxToUv: Mat3,
  outW: number,
  outH: number
): void {
  if (targetCanvas.width !== outW || targetCanvas.height !== outH) {
    targetCanvas.width = outW;
    targetCanvas.height = outH;
  }

  const warpGl = getOrCreateWarpGl();
  if (warpGl) {
    const { gl, canvas, program, tex, uInvLoc, posBuf } = warpGl;
    const maxTex = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096;
    if (outW <= maxTex && outH <= maxTex && srcW <= maxTex && srcH <= maxTex) {
      try {
        if (canvas.width !== outW || canvas.height !== outH) {
          canvas.width = outW;
          canvas.height = outH;
        }
        gl.viewport(0, 0, outW, outH);
        gl.useProgram(program);

        // Clip (-1..1, y=+1 top, y=-1 bottom in WebGL gl_Position, mapped cleanly via FLIP_Y=false):
        // outPx.x = (clip.x + 1) * 0.5 * outW = (0.5 * outW) * clip.x + 0.5 * outW
        // outPx.y = (1 - clip.y) * 0.5 * outH = (-0.5 * outH) * clip.y + 0.5 * outH
        const clipToOutPx: Mat3 = [
          0.5 * outW, 0, 0.5 * outW,
          0, -0.5 * outH, 0.5 * outH,
          0, 0, 1,
        ];
        const clipToUv = mat3Mul(outPxToUv, clipToOutPx);
        // GLSL mat3 is column-major
        const colMajor = new Float32Array([
          clipToUv[0], clipToUv[3], clipToUv[6],
          clipToUv[1], clipToUv[4], clipToUv[7],
          clipToUv[2], clipToUv[5], clipToUv[8],
        ]);

        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);

        gl.uniformMatrix3fv(uInvLoc, false, colMajor);
        const posLoc = gl.getAttribLocation(program, 'aPos');
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        targetCtx.clearRect(0, 0, outW, outH);
        targetCtx.drawImage(canvas, 0, 0, outW, outH);
        return;
      } catch {
        // Fall through cleanly to CPU bilinear fallback
      }
    }
  }

  warpPerspectiveCpuBilinear(source, srcW, srcH, targetCanvas, targetCtx, outPxToUv, outW, outH);
}

// ============================================================================
// Auto Upright (Sobel Edge Detection + Hough Transform)
// ============================================================================

export interface AutoUprightResult {
  mode: PerspectiveUprightMode;
  vertical: number;
  horizontal: number;
  rotate: number;
}

interface DetectedHoughLine {
  orientation: 'horizontal' | 'vertical';
  /** Signed deviation from ideal horizontal (0 deg) or ideal vertical (0 deg), in degrees (-40..+40) */
  angleDevDeg: number;
  /** Signed offset position along perpendicular center axis in [-1..+1] (X for vertical lines, Y for horizontal lines) */
  centerCoord: number;
  score: number;
}

export function extractOrientedAnalysisRgba(
  source: HTMLCanvasElement,
  rotationDeg: number,
  maxEdge = 240
): { width: number; height: number; data: Uint8ClampedArray } | null {
  const sw = source.width;
  const sh = source.height;
  if (!sw || !sh) return null;
  const oriented = getOrientedDims(sw, sh, rotationDeg);
  const longEdge = Math.max(oriented.width, oriented.height);
  const scale = longEdge > maxEdge ? maxEdge / longEdge : 1;
  const aw = Math.max(24, Math.round(oriented.width * scale));
  const ah = Math.max(24, Math.round(oriented.height * scale));

  const c = document.createElement('canvas');
  c.width = aw;
  c.height = ah;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.save();
  ctx.translate(aw * 0.5, ah * 0.5);
  ctx.rotate(oriented.rotRad);
  ctx.drawImage(source, -sw * scale * 0.5, -sh * scale * 0.5, sw * scale, sh * scale);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, aw, ah);
  c.width = 0;
  c.height = 0;
  return { width: aw, height: ah, data: imgData.data };
}

/**
 * Runs Sobel edge detection + weighted Hough Transform on downscaled pixel data
 * to detect near-horizontal and near-vertical lines and solve upright adjustments.
 */
export function analyzeAutoUprightFromRgba(
  width: number,
  height: number,
  rgba: Uint8ClampedArray,
  requestedMode: 'auto' | 'level' | 'vertical' | 'full'
): AutoUprightResult {
  const w = width | 0;
  const h = height | 0;
  if (w < 16 || h < 16 || rgba.length < w * h * 4) {
    return { mode: requestedMode, vertical: 0, horizontal: 0, rotate: 0 };
  }

  // 1) Grayscale conversion + 3x3 Gaussian smoothing
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const p = i * 4;
    gray[i] = 0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2];
  }
  const smooth = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x;
      smooth[idx] =
        (gray[idx - w - 1] +
          2 * gray[idx - w] +
          gray[idx - w + 1] +
          2 * gray[idx - 1] +
          4 * gray[idx] +
          2 * gray[idx + 1] +
          gray[idx + w - 1] +
          2 * gray[idx + w] +
          gray[idx + w + 1]) /
        16;
    }
  }

  // 2) Sobel gradient magnitude + orientation
  const gradMag = new Float32Array(w * h);
  const gradGx = new Float32Array(w * h);
  const gradGy = new Float32Array(w * h);
  let maxMag = 0;
  const marginX = Math.max(2, Math.floor(w * 0.03));
  const marginY = Math.max(2, Math.floor(h * 0.03));

  for (let y = marginY; y < h - marginY; y += 1) {
    for (let x = marginX; x < w - marginX; x += 1) {
      const idx = y * w + x;
      const gx =
        -smooth[idx - w - 1] +
        smooth[idx - w + 1] -
        2 * smooth[idx - 1] +
        2 * smooth[idx + 1] -
        smooth[idx + w - 1] +
        smooth[idx + w + 1];
      const gy =
        -smooth[idx - w - 1] -
        2 * smooth[idx - w] -
        smooth[idx - w + 1] +
        smooth[idx + w - 1] +
        2 * smooth[idx + w] +
        smooth[idx + w + 1];
      const mag = Math.hypot(gx, gy);
      gradMag[idx] = mag;
      gradGx[idx] = gx;
      gradGy[idx] = gy;
      if (mag > maxMag) maxMag = mag;
    }
  }

  if (maxMag < 18) {
    return { mode: requestedMode, vertical: 0, horizontal: 0, rotate: 0 };
  }

  // Adaptive edge threshold keeping salient structural lines
  const edgeThreshold = Math.max(20, maxMag * 0.16);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const halfDiag = Math.ceil(Math.hypot(cx, cy));
  const rhoStep = 2;
  const numRho = Math.ceil((halfDiag * 2) / rhoStep) + 1;

  // Hough angular sweep: 0..179 deg at 0.5 deg step -> 360 angle bins
  const angleStepDeg = 0.5;
  const numAngles = Math.round(180 / angleStepDeg);
  const cosTable = new Float64Array(numAngles);
  const sinTable = new Float64Array(numAngles);
  for (let a = 0; a < numAngles; a += 1) {
    const rad = ((a * angleStepDeg) * Math.PI) / 180;
    cosTable[a] = Math.cos(rad);
    sinTable[a] = Math.sin(rad);
  }

  const acc = new Float32Array(numAngles * numRho);

  for (let y = marginY; y < h - marginY; y += 1) {
    const dy = y - cy;
    for (let x = marginX; x < w - marginX; x += 1) {
      const idx = y * w + x;
      const mag = gradMag[idx];
      if (mag < edgeThreshold) continue;
      const dx = x - cx;
      const wgt = Math.min(1.5, mag / Math.max(1, maxMag * 0.5));

      // Gradient direction theta_g in [0, 180) matches normal of the edge line
      let deg = (Math.atan2(gradGy[idx], gradGx[idx]) * 180) / Math.PI;
      if (deg < 0) deg += 180;
      if (deg >= 180) deg -= 180;

      // Vote within +-5 degrees of local gradient normal to dramatically reduce noise
      const centerBin = Math.round(deg / angleStepDeg) % numAngles;
      const windowBins = 8;
      for (let off = -windowBins; off <= windowBins; off += 1) {
        const a = (centerBin + off + numAngles) % numAngles;
        const rho = dx * cosTable[a] + dy * sinTable[a];
        const rIdx = Math.round((rho + halfDiag) / rhoStep);
        if (rIdx >= 0 && rIdx < numRho) {
          const angFalloff = 1 - Math.abs(off) / (windowBins + 1);
          acc[a * numRho + rIdx] += wgt * angFalloff;
        }
      }
    }
  }

  // 3) Extract top non-maximum suppressed lines
  const lines: DetectedHoughLine[] = [];
  const minPeakScore = Math.max(8, Math.min(w, h) * 0.08);

  const tryPushPeak = (
    orientation: 'horizontal' | 'vertical',
    aIdx: number,
    rIdx: number,
    score: number
  ) => {
    const thetaDeg = aIdx * angleStepDeg;
    const rho = rIdx * rhoStep - halfDiag;
    // Standard normal (cos theta, sin theta).
    // If theta near 90° -> horizontal line; angle deviation = thetaDeg - 90 (or line slope tan(angleDev)).
    // If theta near 0° / 180° -> vertical line; normal near x axis, deviation = thetaDeg (or thetaDeg - 180).
    let angleDevDeg: number;
    let centerCoord: number;
    if (orientation === 'horizontal') {
      // Slope of line: y = -x * (cos/sin) + rho/sin -> dy/dx = -cos(theta)/sin(theta) = tan(theta - 90°)
      angleDevDeg = thetaDeg - 90;
      const yAtCenter = rho / Math.max(0.25, Math.sin((thetaDeg * Math.PI) / 180));
      centerCoord = yAtCenter / Math.max(1, cy);
    } else {
      // Vertical line: dx/dy = -sin(theta)/cos(theta)
      angleDevDeg = thetaDeg <= 90 ? thetaDeg : thetaDeg - 180;
      const xAtCenter =
        rho /
        (Math.abs(Math.cos((thetaDeg * Math.PI) / 180)) < 0.25
          ? 0.25
          : Math.cos((thetaDeg * Math.PI) / 180));
      // When normal angle > 0 (top-right leaning edge), top has smaller X if theta>0 => dx/dy = -tan(theta)
      // Keep consistent sign: angleDevDeg = slope dx/dy in deg
      angleDevDeg = -angleDevDeg;
      centerCoord = xAtCenter / Math.max(1, cx);
    }

    if (Math.abs(centerCoord) > 1.05 || Math.abs(angleDevDeg) > 32) return;
    lines.push({ orientation, angleDevDeg, centerCoord, score });
  };

  for (let a = 0; a < numAngles; a += 1) {
    const deg = a * angleStepDeg;
    const isNearHoriz = deg >= 60 && deg <= 120;
    const isNearVert = deg <= 32 || deg >= 148;
    if (!isNearHoriz && !isNearVert) continue;

    for (let r = 2; r < numRho - 2; r += 1) {
      const val = acc[a * numRho + r];
      if (val < minPeakScore) continue;
      // 3x5 local NMS
      let isMax = true;
      for (let da = -3; da <= 3 && isMax; da += 1) {
        const na = (a + da + numAngles) % numAngles;
        for (let dr = -3; dr <= 3; dr += 1) {
          const nr = r + dr;
          if (nr < 0 || nr >= numRho) continue;
          if (acc[na * numRho + nr] > val) {
            isMax = false;
            break;
          }
        }
      }
      if (isMax) {
        tryPushPeak(isNearHoriz ? 'horizontal' : 'vertical', a, r, val);
      }
    }
  }

  lines.sort((x, y) => y.score - x.score);
  const horizLines = lines.filter((l) => l.orientation === 'horizontal').slice(0, 12);
  const vertLines = lines.filter((l) => l.orientation === 'vertical').slice(0, 12);

  // Estimate Level angle from strong horizontal lines (dy/dx = angleDevDeg -> rotate by -angleDevDeg to level)
  let levelRotate = 0;
  let horizConfidence = 0;
  if (horizLines.length > 0) {
    let wSum = 0;
    let aSum = 0;
    for (let i = 0; i < horizLines.length; i += 1) {
      const l = horizLines[i];
      wSum += l.score;
      aSum += l.angleDevDeg * l.score;
    }
    const meanHorizTilt = aSum / Math.max(1e-6, wSum);
    levelRotate = Math.max(-28, Math.min(28, -Math.round(meanHorizTilt * 2) / 2));
    horizConfidence = horizLines[0].score;
  }

  // Estimate Vertical keystone convergence:
  // If left line moves left going down (dx/dy < 0) & right moves right going down (dx/dy > 0),
  // lines converge toward TOP -> d(dx/dy)/dx > 0 -> needs POSITIVE vertical slider (w < 1 at top).
  let solvedVertical = 0;
  let vertConfidence = 0;
  if (vertLines.length >= 2) {
    let sw = 0;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < vertLines.length; i += 1) {
      const l = vertLines[i];
      const slope = Math.tan((l.angleDevDeg * Math.PI) / 180);
      sw += l.score;
      sx += l.centerCoord * l.score;
      sy += slope * l.score;
    }
    const mx = sx / sw;
    const my = sy / sw;
    let num = 0;
    let den = 0;
    for (let i = 0; i < vertLines.length; i += 1) {
      const l = vertLines[i];
      const slope = Math.tan((l.angleDevDeg * Math.PI) / 180);
      const dx = l.centerCoord - mx;
      num += l.score * dx * (slope - my);
      den += l.score * dx * dx;
    }
    if (den > 0.05) {
      const convRate = num / den;
      const kyNeeded = convRate * 1.05;
      const estVert = Math.round((kyNeeded / PERSP_MAX_K) * 100);
      solvedVertical = Math.max(-92, Math.min(92, estVert));
      vertConfidence = Math.min(vertLines[0].score, vertLines[1].score);
    }
    if (Math.abs(levelRotate) < 0.5 && Math.abs(my) > 0.008) {
      // Fallback small roll from mean vertical tilt (if dx/dy < 0 '/', rotate CCW -> negative)
      const vRollDeg = (Math.atan(my) * 180) / Math.PI;
      if (Math.abs(vRollDeg) < 12) {
        levelRotate = Math.max(-20, Math.min(20, Math.round(vRollDeg * 2) / 2));
      }
    }
  }

  // Estimate Horizontal keystone convergence across top vs bottom horizontal lines:
  // If top edge slopes down (+dy/dx) and bottom edge slopes up (-dy/dx), d(dy/dx)/dy < 0 ->
  // right side is compressed -> kx < 0 -> needs POSITIVE horizontal slider (since kx = -(H/100)*PERSP_MAX_K).
  let solvedHorizontal = 0;
  if (horizLines.length >= 2) {
    let sw = 0;
    let syPos = 0;
    let sSlope = 0;
    for (let i = 0; i < horizLines.length; i += 1) {
      const l = horizLines[i];
      const slope = Math.tan((l.angleDevDeg * Math.PI) / 180);
      sw += l.score;
      syPos += l.centerCoord * l.score;
      sSlope += slope * l.score;
    }
    const mPos = syPos / sw;
    const mSlope = sSlope / sw;
    let num = 0;
    let den = 0;
    for (let i = 0; i < horizLines.length; i += 1) {
      const l = horizLines[i];
      const slope = Math.tan((l.angleDevDeg * Math.PI) / 180);
      const dy = l.centerCoord - mPos;
      num += l.score * dy * (slope - mSlope);
      den += l.score * dy * dy;
    }
    if (den > 0.05) {
      const convRate = num / den;
      const kxNeeded = convRate * 1.05;
      const estHoriz = Math.round((-kxNeeded / PERSP_MAX_K) * 100);
      solvedHorizontal = Math.max(-92, Math.min(92, estHoriz));
    }
  }

  if (requestedMode === 'level') {
    return { mode: 'level', vertical: 0, horizontal: 0, rotate: levelRotate };
  }
  if (requestedMode === 'vertical') {
    return { mode: 'vertical', vertical: solvedVertical, horizontal: 0, rotate: levelRotate };
  }
  if (requestedMode === 'full') {
    return {
      mode: 'full',
      vertical: solvedVertical,
      horizontal: solvedHorizontal,
      rotate: levelRotate,
    };
  }

  // 'auto': pick best combination based on edge evidence strength
  if (Math.abs(solvedVertical) >= 4 && Math.abs(solvedHorizontal) >= 4 && vertConfidence > 0 && horizConfidence > 0) {
    return {
      mode: 'auto',
      vertical: solvedVertical,
      horizontal: solvedHorizontal,
      rotate: levelRotate,
    };
  }
  if (Math.abs(solvedVertical) >= 4 && vertConfidence >= horizConfidence * 0.55) {
    return {
      mode: 'auto',
      vertical: solvedVertical,
      horizontal: 0,
      rotate: levelRotate,
    };
  }
  return {
    mode: 'auto',
    vertical: 0,
    horizontal: 0,
    rotate: levelRotate,
  };
}

export function analyzeAutoUprightFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  rotationDeg: number,
  requestedMode: 'auto' | 'level' | 'vertical' | 'full'
): AutoUprightResult {
  const sample = extractOrientedAnalysisRgba(sourceCanvas, rotationDeg, 240);
  if (!sample) {
    return { mode: requestedMode, vertical: 0, horizontal: 0, rotate: 0 };
  }
  return analyzeAutoUprightFromRgba(sample.width, sample.height, sample.data, requestedMode);
}

// ============================================================================
// Guided Upright Solver (2 to 4 user-drawn perspective guide lines)
// ============================================================================

/**
 * Given 2 to 4 normalized guide lines drawn on the oriented image frame [0..1],
 * solves optimal `{ vertical, horizontal, rotate }` parameters so vertical guides
 * become vertically parallel and horizontal guides become horizontally parallel.
 */
export function solvePerspectiveFromGuideLines(
  orientedW: number,
  orientedH: number,
  lines: PerspectiveGuideLine[]
): { vertical: number; horizontal: number; rotate: number } {
  if (!Array.isArray(lines) || lines.length < 2) {
    return { vertical: 0, horizontal: 0, rotate: 0 };
  }

  const w = Math.max(1, orientedW);
  const h = Math.max(1, orientedH);
  const halfW = w * 0.5;
  const halfH = h * 0.5;

  const classified = lines
    .slice(0, 4)
    .map((ln) => {
      const x1 = (ln.x1 - 0.5) * w;
      const y1 = (ln.y1 - 0.5) * h;
      const x2 = (ln.x2 - 0.5) * w;
      const y2 = (ln.y2 - 0.5) * h;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const kind: 'vertical' | 'horizontal' = Math.abs(dy) >= Math.abs(dx) ? 'vertical' : 'horizontal';
      return { x1, y1, x2, y2, kind };
    })
    .filter((item) => Math.hypot(item.x2 - item.x1, item.y2 - item.y1) > 4);

  if (classified.length < 2) {
    return { vertical: 0, horizontal: 0, rotate: 0 };
  }

  const hasVertical = classified.some((c) => c.kind === 'vertical');
  const hasHorizontal = classified.some((c) => c.kind === 'horizontal');

  const evaluateCost = (vert: number, horiz: number, rotDeg: number): number => {
    const rad = (rotDeg * Math.PI) / 180;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    const kx = -(horiz / 100) * PERSP_MAX_K / halfW;
    const ky = (vert / 100) * PERSP_MAX_K / halfH;

    const projPt = (x: number, y: number) => {
      const rx = x * cosR - y * sinR;
      const ry = x * sinR + y * cosR;
      const pw = kx * rx + ky * ry + 1;
      if (pw <= 0.08) return null;
      return { x: rx / pw, y: ry / pw };
    };

    let cost = 0;
    for (let i = 0; i < classified.length; i += 1) {
      const ln = classified[i];
      const q1 = projPt(ln.x1, ln.y1);
      const q2 = projPt(ln.x2, ln.y2);
      if (!q1 || !q2) return 1e6;
      const dx = q2.x - q1.x;
      const dy = q2.y - q1.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-4) return 1e5;
      // Normalized squared alignment error
      const sinSqErr = ln.kind === 'vertical' ? (dx * dx) / lenSq : (dy * dy) / lenSq;
      cost += sinSqErr;
    }

    // Gentle regularization prevents unconstrained sliders from drifting
    const reg = 1.5e-6 * (vert * vert + horiz * horiz) + 1e-6 * (rotDeg * rotDeg);
    return cost + reg;
  };

  let v = 0;
  let hz = 0;
  let r = 0;

  // Initialize rough rotation from median line tilt
  let rInitSum = 0;
  for (let i = 0; i < classified.length; i += 1) {
    const ln = classified[i];
    const dx = ln.x2 - ln.x1;
    const dy = ln.y2 - ln.y1;
    if (ln.kind === 'vertical') {
      const signedDy = dy >= 0 ? dy : -dy;
      const signedDx = dy >= 0 ? dx : -dx;
      rInitSum += (Math.atan2(signedDx, Math.max(1e-3, signedDy)) * 180) / Math.PI;
    } else {
      const signedDx = dx >= 0 ? dx : -dx;
      const signedDy = dx >= 0 ? dy : -dy;
      rInitSum += (-Math.atan2(signedDy, Math.max(1e-3, signedDx)) * 180) / Math.PI;
    }
  }
  r = Math.max(-35, Math.min(35, rInitSum / classified.length));

  // Coarse-to-fine pattern search over (vertical, horizontal, rotate)
  const stepSchedule = [16, 8, 4, 2, 1, 0.5, 0.2];
  let bestCost = evaluateCost(v, hz, r);

  for (let sIdx = 0; sIdx < stepSchedule.length; sIdx += 1) {
    const step = stepSchedule[sIdx];
    const rStep = Math.max(0.1, step * 0.45);
    let improved = true;
    let iter = 0;
    while (improved && iter < 16) {
      improved = false;
      iter += 1;
      if (hasVertical || classified.length >= 2) {
        for (const dv of [-step, step]) {
          const nv = Math.max(-98, Math.min(98, v + dv));
          const c = evaluateCost(nv, hz, r);
          if (c < bestCost - 1e-9) {
            bestCost = c;
            v = nv;
            improved = true;
          }
        }
      }
      if (hasHorizontal || classified.length >= 3) {
        for (const dh of [-step, step]) {
          const nh = Math.max(-98, Math.min(98, hz + dh));
          const c = evaluateCost(v, nh, r);
          if (c < bestCost - 1e-9) {
            bestCost = c;
            hz = nh;
            improved = true;
          }
        }
      }
      for (const dr of [-rStep, rStep]) {
        const nr = Math.max(-42, Math.min(42, r + dr));
        const c = evaluateCost(v, hz, nr);
        if (c < bestCost - 1e-9) {
          bestCost = c;
          r = nr;
          improved = true;
        }
      }
    }
  }

  return {
    vertical: Math.max(-100, Math.min(100, Math.round(v))),
    horizontal: Math.max(-100, Math.min(100, Math.round(hz))),
    rotate: Math.max(-45, Math.min(45, Math.round(r * 2) / 2)),
  };
}
