import type { CameraWhiteBalance } from '../types/editor';

export interface PixelSampleBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface AutoToneResult {
  exposure: number;
  brightness: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  vibrance: number;
}

export function getBinPercentile(bins: Uint32Array, total: number, fraction: number): number {
  const target = Math.max(0, Math.min(total - 1, Math.floor(total * fraction)));
  let acc = 0;
  for (let i = 0; i < 256; i += 1) {
    acc += bins[i];
    if (acc > target) return i / 255;
  }
  return 1;
}

export function computeAutoToneFromSample(sample: PixelSampleBuffer | null): AutoToneResult | null {
  if (!sample || !sample.data || !sample.data.length) return null;

  const data = sample.data;
  const lumBins = new Uint32Array(256);
  let total = 0;
  let sumLum = 0;
  let sumSat = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const bin = Math.max(0, Math.min(255, Math.round(lum * 255)));
    lumBins[bin] += 1;
    sumLum += lum;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    sumSat += maxC > 0.04 ? (maxC - minC) / maxC : 0;
    total += 1;
  }

  if (total === 0) return null;

  const meanLum = sumLum / total;
  const meanSat = sumSat / total;
  const p50 = getBinPercentile(lumBins, total, 0.5);
  const rawP95 = getBinPercentile(lumBins, total, 0.95);
  let rawHiClipCount = 0;
  for (let i = 244; i < 256; i += 1) {
    rawHiClipCount += lumBins[i];
  }
  const rawHiClipFrac = rawHiClipCount / total;

  const weightedCenter = 0.62 * meanLum + 0.38 * p50;
  const rawEv = Math.log2(0.46 / Math.max(0.08, weightedCenter));
  const exposure = Math.max(-42, Math.min(42, Math.round(rawEv * 0.55 * 50)));

  const expGain = Math.pow(2, (exposure / 100) * 2.0);
  const postBins = new Uint32Array(256);
  let hiClipCount = 0;
  let darkShadowCount = 0;
  let blackCrushCount = 0;
  for (let i = 0; i < 256; i += 1) {
    const count = lumBins[i];
    if (!count) continue;
    const adjL = Math.max(0, Math.min(1, (i / 255) * expGain));
    const adjBin = Math.max(0, Math.min(255, Math.round(adjL * 255)));
    postBins[adjBin] += count;
    if (adjL >= 0.95) hiClipCount += count;
    if (adjL <= 0.16) darkShadowCount += count;
    if (adjL <= 0.02) blackCrushCount += count;
  }

  const eP01 = getBinPercentile(postBins, total, 0.01);
  const eP10 = getBinPercentile(postBins, total, 0.1);
  const eP15 = getBinPercentile(postBins, total, 0.15);
  const eP90 = getBinPercentile(postBins, total, 0.9);
  const eP95 = getBinPercentile(postBins, total, 0.95);
  const eP99 = getBinPercentile(postBins, total, 0.99);

  const hiClipFrac = hiClipCount / total;
  const darkFrac = darkShadowCount / total;
  const blackCrushFrac = blackCrushCount / total;

  let highlights = 0;
  if (hiClipFrac > 0.01 || eP95 > 0.86 || rawHiClipFrac > 0.015 || rawP95 > 0.9) {
    const excess =
      Math.max(0, eP95 - 0.82, rawP95 - 0.85) * 180 + Math.max(hiClipFrac, rawHiClipFrac) * 220;
    highlights = -Math.max(10, Math.min(58, Math.round(excess)));
  } else if (eP95 < 0.7) {
    highlights = Math.min(20, Math.round((0.72 - eP95) * 90));
  }

  let shadows = 0;
  if (darkFrac > 0.08 || eP15 < 0.17) {
    shadows = Math.max(8, Math.min(48, Math.round((0.18 - eP15) * 180 + darkFrac * 34)));
  } else if (eP15 > 0.28) {
    shadows = -Math.min(14, Math.round((eP15 - 0.28) * 55));
  }

  let whites = 0;
  if (hiClipFrac > 0.035 || rawHiClipFrac > 0.04) {
    whites = -Math.max(4, Math.min(24, Math.round(Math.max(hiClipFrac, rawHiClipFrac) * 180)));
  } else if (eP99 < 0.94 && hiClipFrac < 0.025) {
    whites = Math.max(4, Math.min(36, Math.round((0.95 - eP99) * 150)));
  }

  let blacks = 0;
  if (eP01 > 0.045) {
    blacks = -Math.max(6, Math.min(36, Math.round((eP01 - 0.02) * 260)));
  } else if (blackCrushFrac > 0.06) {
    blacks = Math.max(4, Math.min(22, Math.round((blackCrushFrac - 0.04) * 160)));
  }

  const spread = eP90 - eP10;
  let contrast = 0;
  if (spread < 0.62) {
    contrast = Math.max(6, Math.min(26, Math.round((0.66 - spread) * 75)));
  } else if (spread > 0.84) {
    contrast = -Math.min(12, Math.round((spread - 0.84) * 70));
  } else {
    contrast = 6;
  }

  let vibrance = 0;
  if (meanSat < 0.42) {
    vibrance = Math.max(6, Math.min(26, Math.round((0.46 - meanSat) * 70)));
  } else if (meanSat < 0.56) {
    vibrance = 6;
  }

  return {
    exposure,
    brightness: 0,
    contrast,
    highlights,
    shadows,
    whites,
    blacks,
    vibrance,
  };
}

export function solveTemperatureTintForNeutralRgb(
  r: number,
  g: number,
  b: number
): { temperature: number; tint: number } {
  const tNorm = (b - r) / 0.36;
  const nNorm = (g + 0.03 * tNorm - (r + b) * 0.5) / 0.26;
  return {
    temperature: Math.max(-100, Math.min(100, Math.round(tNorm * 100))),
    tint: Math.max(-100, Math.min(100, Math.round(nNorm * 100))),
  };
}

export function computeAutoWhiteBalanceFromSample(
  sample: PixelSampleBuffer | null
): { temperature: number; tint: number } {
  if (!sample || !sample.data) return { temperature: 0, tint: 0 };

  const data = sample.data;
  let wSum = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum < 0.08 || lum > 0.92) continue;

    const sat = maxC > 0.02 ? (maxC - minC) / maxC : 0;
    if (sat > 0.5) continue;

    const grayWeight = (1 - sat * 1.6) * (0.4 + 0.6 * (1 - Math.abs(lum * 2 - 1)));
    const w = Math.max(0.05, grayWeight);
    wSum += w;
    rSum += r * w;
    gSum += g * w;
    bSum += b * w;
  }

  if (wSum <= 0) return { temperature: 0, tint: 0 };
  const solved = solveTemperatureTintForNeutralRgb(rSum / wSum, gSum / wSum, bSum / wSum);
  return {
    temperature: Math.max(-65, Math.min(65, Math.round(solved.temperature * 0.78))),
    tint: Math.max(-45, Math.min(45, Math.round(solved.tint * 0.78))),
  };
}

export function computeRawDaylightOffset(
  cameraWhiteBalance?: CameraWhiteBalance | null
): { temperature: number; tint: number } | null {
  if (
    !cameraWhiteBalance ||
    !Array.isArray(cameraWhiteBalance.camMul) ||
    !Array.isArray(cameraWhiteBalance.preMul)
  ) {
    return null;
  }
  const c = cameraWhiteBalance.camMul;
  const p = cameraWhiteBalance.preMul;
  if (c[0] <= 0 || c[1] <= 0 || c[2] <= 0 || p[0] <= 0 || p[1] <= 0 || p[2] <= 0) {
    return null;
  }
  const relR = p[0] / p[1] / (c[0] / c[1]);
  const relB = p[2] / p[1] / (c[2] / c[1]);
  const norm = Math.max(0.1, (relR + 1 + relB) / 3);
  const nr = (0.5 * relR) / norm;
  const ng = 0.5 / norm;
  const nb = (0.5 * relB) / norm;
  const neutralDelta = solveTemperatureTintForNeutralRgb(nr, ng, nb);
  return {
    temperature: Math.max(-45, Math.min(45, -neutralDelta.temperature)),
    tint: Math.max(-35, Math.min(35, -neutralDelta.tint)),
  };
}
