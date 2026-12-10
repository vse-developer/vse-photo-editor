import type { PhotoTagItem, PresetRecord } from '../types/editor';
import { getPresetSettings } from './presets';

export interface AdaptivePhotoAnalysis {
  avgBrightness: number; // 0..1
  shadowClipRatio: number; // 0..1 (lum < 0.1)
  highlightClipRatio: number; // 0..1 (lum > 0.88)
  contrastSpread: number; // p90 - p10 in 0..1
  avgSaturation: number; // 0..1
  warmth: number; // -1..+1 (R - B)
  skinToneRatio: number; // 0..1
  skyBlueRatio: number; // 0..1
  foliageGreenRatio: number; // 0..1
  isMonochrome: boolean;
  tags: string[];
}

export interface AdaptivePresetMatch {
  preset: PresetRecord;
  score: number;
  reason: string;
}

export function analyzeImageDataForAdaptivePresets(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  photoTags?: PhotoTagItem[] | string[]
): AdaptivePhotoAnalysis {
  const totalPixels = Math.max(1, width * height);
  const lumBins = new Uint32Array(256);

  let sumLum = 0;
  let sumSat = 0;
  let sumWarmth = 0;
  let shadowCount = 0;
  let highlightCount = 0;
  let lowSatCount = 0;
  let skinCount = 0;
  let skyBlueCount = 0;
  let foliageGreenCount = 0;

  for (let y = 0; y < height; y += 1) {
    const isUpper = y < height * 0.48;
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const r255 = data[idx];
      const g255 = data[idx + 1];
      const b255 = data[idx + 2];

      const r = r255 / 255;
      const g = g255 / 255;
      const b = b255 / 255;

      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const delta = maxC - minC;
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const sat = maxC > 0.001 ? delta / maxC : 0;

      const bin = Math.max(0, Math.min(255, Math.round(lum * 255)));
      lumBins[bin] += 1;

      sumLum += lum;
      sumSat += sat;
      sumWarmth += r - b;

      if (lum < 0.12) shadowCount += 1;
      if (lum > 0.86) highlightCount += 1;
      if (delta < 0.07) lowSatCount += 1;

      if (sat > 0.16 && maxC > 0.14) {
        let hue = 0;
        if (delta > 0.0001) {
          if (maxC === r) hue = ((g - b) / delta) % 6;
          else if (maxC === g) hue = (b - r) / delta + 2;
          else hue = (r - g) / delta + 4;
          hue *= 60;
          if (hue < 0) hue += 360;
        }
        if (hue >= 75 && hue <= 165) {
          foliageGreenCount += 1;
        } else if (isUpper && hue >= 188 && hue <= 250 && lum > 0.24) {
          skyBlueCount += 1;
        }
      }

      if (
        r255 > 80 &&
        g255 > 45 &&
        b255 > 25 &&
        r255 > g255 &&
        r255 > b255 &&
        r255 - g255 >= 10 &&
        r255 - b255 >= 20 &&
        sat < 0.68
      ) {
        skinCount += 1;
      }
    }
  }

  // Histogram p10 and p90 for dynamic contrast spread
  let p10Bin = 0;
  let p90Bin = 255;
  let acc = 0;
  const target10 = totalPixels * 0.1;
  const target90 = totalPixels * 0.9;
  for (let i = 0; i < 256; i += 1) {
    acc += lumBins[i];
    if (acc >= target10) {
      p10Bin = i;
      break;
    }
  }
  acc = 0;
  for (let i = 0; i < 256; i += 1) {
    acc += lumBins[i];
    if (acc >= target90) {
      p90Bin = i;
      break;
    }
  }

  const normalizedTags = Array.isArray(photoTags)
    ? photoTags
        .map((t) => (typeof t === 'string' ? t : t?.tag || '').trim().toLowerCase())
        .filter(Boolean)
    : [];

  const avgSat = sumSat / totalPixels;
  const monoRatio = lowSatCount / totalPixels;

  return {
    avgBrightness: sumLum / totalPixels,
    shadowClipRatio: shadowCount / totalPixels,
    highlightClipRatio: highlightCount / totalPixels,
    contrastSpread: Math.max(0, (p90Bin - p10Bin) / 255),
    avgSaturation: avgSat,
    warmth: sumWarmth / totalPixels,
    skinToneRatio: skinCount / totalPixels,
    skyBlueRatio: skyBlueCount / (totalPixels * 0.48),
    foliageGreenRatio: foliageGreenCount / totalPixels,
    isMonochrome: monoRatio > 0.9 || avgSat < 0.065,
    tags: Array.from(new Set(normalizedTags)),
  };
}

export function analyzePhotoForAdaptivePresets(
  canvas: HTMLCanvasElement | null,
  photoTags?: PhotoTagItem[] | string[]
): AdaptivePhotoAnalysis {
  const cleanTags = Array.isArray(photoTags)
    ? photoTags
        .map((t) => (typeof t === 'string' ? t : t?.tag || '').trim().toLowerCase())
        .filter(Boolean)
    : [];

  if (!canvas || canvas.width <= 1 || canvas.height <= 1) {
    return {
      avgBrightness: 0.48,
      shadowClipRatio: 0.1,
      highlightClipRatio: 0.08,
      contrastSpread: 0.52,
      avgSaturation: 0.34,
      warmth: 0,
      skinToneRatio: 0,
      skyBlueRatio: 0,
      foliageGreenRatio: 0,
      isMonochrome: cleanTags.includes('black & white'),
      tags: Array.from(new Set(cleanTags)),
    };
  }

  try {
    // Downsample readback if canvas exceeds ~120px for sub-millisecond analysis
    const maxSample = 96;
    const scale = Math.min(1, maxSample / Math.max(canvas.width, canvas.height));
    const sw = Math.max(16, Math.round(canvas.width * scale));
    const sh = Math.max(16, Math.round(canvas.height * scale));
    let sampleCanvas: HTMLCanvasElement = canvas;
    let tempCreated = false;
    if (scale < 1) {
      const tmp = document.createElement('canvas');
      tmp.width = sw;
      tmp.height = sh;
      const tCtx = tmp.getContext('2d', { willReadFrequently: true });
      if (tCtx) {
        tCtx.drawImage(canvas, 0, 0, sw, sh);
        sampleCanvas = tmp;
        tempCreated = true;
      }
    }
    const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      if (tempCreated) {
        sampleCanvas.width = 0;
        sampleCanvas.height = 0;
      }
      return analyzeImageDataForAdaptivePresets(new Uint8ClampedArray(4), 1, 1, cleanTags);
    }
    const imgData = ctx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height);
    const result = analyzeImageDataForAdaptivePresets(
      imgData.data,
      sampleCanvas.width,
      sampleCanvas.height,
      cleanTags
    );
    if (tempCreated) {
      sampleCanvas.width = 0;
      sampleCanvas.height = 0;
    }
    return result;
  } catch {
    return analyzeImageDataForAdaptivePresets(new Uint8ClampedArray(4), 1, 1, cleanTags);
  }
}

export function rankAdaptivePresets(
  presets: PresetRecord[],
  analysis: AdaptivePhotoAnalysis,
  limit = 6
): AdaptivePresetMatch[] {
  const tagSet = new Set(analysis.tags);

  const isPortrait =
    tagSet.has('person') ||
    tagSet.has('people') ||
    tagSet.has('face') ||
    analysis.skinToneRatio >= 0.14;

  const isLandscape =
    tagSet.has('mountain') ||
    tagSet.has('tree') ||
    tagSet.has('beach') ||
    tagSet.has('sea') ||
    tagSet.has('sky') ||
    tagSet.has('flower') ||
    (!isPortrait &&
      (analysis.skyBlueRatio >= 0.22 || analysis.foliageGreenRatio >= 0.22 || tagSet.has('outdoor')));

  const isSunset = tagSet.has('sunset') || (analysis.warmth > 0.14 && analysis.skyBlueRatio < 0.12 && isLandscape);
  const isFood = tagSet.has('food');
  const isCity = tagSet.has('city') || tagSet.has('building') || tagSet.has('car');
  const isDark =
    analysis.avgBrightness < 0.3 ||
    analysis.shadowClipRatio > 0.42 ||
    tagSet.has('night') ||
    tagSet.has('dark');
  const isOverexposed =
    analysis.avgBrightness > 0.68 ||
    analysis.highlightClipRatio > 0.26 ||
    tagSet.has('bright');
  const isLowSat = !analysis.isMonochrome && analysis.avgSaturation < 0.26;
  const isHighSat = analysis.avgSaturation > 0.48;
  const isFlatContrast = analysis.contrastSpread < 0.42;
  const isMonochromeScene = analysis.isMonochrome || tagSet.has('black & white');

  const isBwPreset = (p: PresetRecord, sat: number) =>
    p.category === 'Black & White' || sat <= -90;

  const scored: AdaptivePresetMatch[] = [];

  for (let i = 0; i < presets.length; i += 1) {
    const preset = presets[i];
    if (!preset.builtIn) continue;
    const s = getPresetSettings(preset);

    const exp = Number(s.exposure) || 0;
    const contrast = Number(s.contrast) || 0;
    const highlights = Number(s.highlights) || 0;
    const shadows = Number(s.shadows) || 0;
    const whites = Number(s.whites) || 0;
    const blacks = Number(s.blacks) || 0;
    const temp = Number(s.temperature) || 0;
    const vib = Number(s.vibrance) || 0;
    const sat = Number(s.saturation) || 0;
    const clarity = Number(s.clarity) || 0;
    const texture = Number(s.texture) || 0;
    const bw = isBwPreset(preset, sat);

    let score = 10;
    let bestReason = 'Balanced match for this photo';
    let bestContribution = 0;
    const addScore = (delta: number, reason?: string) => {
      score += delta;
      if (reason && delta > bestContribution) {
        bestContribution = delta;
        bestReason = reason;
      }
    };

    // 1. Portrait logic: favor Portrait presets, avoid harsh clarity or unnatural skin distortion
    if (isPortrait) {
      if (preset.category === 'Portrait') {
        addScore(36, 'Tailored for portraits');
        if (clarity <= 0 && texture <= 0) {
          addScore(10, 'Keeps skin soft & natural');
        }
      } else if (preset.category === 'Film & Vintage' && clarity <= 8 && !bw) {
        addScore(14, 'Natural film tones for portraits');
      } else if (preset.category === 'Creative' || clarity >= 18 || contrast >= 30) {
        addScore(-24);
      } else if (preset.id.includes('cyan') || preset.id.includes('green_matrix') || preset.id.includes('cyberpunk')) {
        addScore(-40);
      }
      if (temp < -18 && !isDark) {
        addScore(-10);
      }
    }

    // 2. Landscape / Nature / Sunset logic
    if (isLandscape) {
      if (preset.category === 'Landscape') {
        addScore(34, 'Enhances outdoor & landscape tones');
      }
      if (isSunset && (preset.id.includes('sunset') || preset.id.includes('golden') || temp >= 18)) {
        addScore(24, 'Brings out warm sunset colors');
      }
      if (analysis.skyBlueRatio >= 0.22 && (preset.id.includes('blue_sky') || preset.id.includes('ocean') || preset.id.includes('vivid'))) {
        addScore(18, 'Enhances sky & water blues');
      }
      if (analysis.foliageGreenRatio >= 0.22 && (preset.id.includes('forest') || preset.id.includes('vivid_nature'))) {
        addScore(18, 'Deepens natural greens');
      }
    }

    // 3. Dark / Night logic: lift shadows or lean into intentional moody looks
    if (isDark) {
      if (shadows >= 14 || exp >= 8) {
        addScore(26, 'Lifts dark shadows');
      } else if (
        preset.id.includes('moody') ||
        preset.id.includes('noir') ||
        preset.category === 'Cinematic'
      ) {
        addScore(20, 'Moody tone for low-light');
      }
      if (exp <= -12 && shadows < 0) {
        addScore(-16);
      }
    }

    // 4. Overexposed / Bright photo: lower highlights and tame whites
    if (isOverexposed) {
      if (highlights <= -16 || whites <= -10 || exp <= -4) {
        addScore(30, 'Recovers bright highlights');
      }
      if (exp >= 8 || whites >= 14) {
        addScore(-24);
      }
    }

    // 5. Low Saturation: suggest vivid presets
    if (isLowSat) {
      if (vib >= 16 || sat >= 10) {
        addScore(24, 'Boosts muted colors');
      } else if (!bw && sat <= -20) {
        addScore(-12);
      }
    }

    // 6. High Saturation: suggest softer / faded / film presets
    if (isHighSat) {
      if (sat <= -8 || vib <= -8 || blacks >= 10 || preset.category === 'Film & Vintage') {
        addScore(24, 'Softens intense colors');
      } else if (sat >= 20 || vib >= 32) {
        addScore(-16);
      }
    }

    // 7. Flat contrast: add gentle punch
    if (isFlatContrast && contrast >= 14 && contrast <= 28) {
      addScore(12, 'Adds clean contrast');
    }

    // 8. Food & City contextual cues
    if (isFood) {
      if (temp >= 6 && contrast >= 8 && vib >= 12 && !bw) {
        addScore(22, 'Rich appetizing warmth');
      }
    }
    if (isCity) {
      if (preset.category === 'Cinematic' || clarity >= 14) {
        addScore(20, 'Crisp architectural & urban tone');
      }
    }

    // 9. Black & White restraint: highlight B&W strongly when photo is already monochrome;
    // otherwise keep B&W selective so color presets dominate suggested picks.
    if (bw) {
      if (isMonochromeScene) {
        addScore(44, 'Suits monochrome lighting');
      } else if (isDark || analysis.contrastSpread > 0.65) {
        addScore(4, 'Classic monochrome contrast');
      } else {
        addScore(-26);
      }
    }

    // Tiny boost if this preset is not a redundant legacy alias when better curated match exists
    if (preset.category !== 'Classic') {
      score += 2;
    }

    scored.push({
      preset,
      score,
      reason: bestReason,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.preset.name.localeCompare(b.preset.name);
  });

  // Cap non-monochrome B&W picks in top suggestions to max 1 so user sees rich variety
  if (!isMonochromeScene) {
    const picked: AdaptivePresetMatch[] = [];
    let bwCount = 0;
    for (let i = 0; i < scored.length && picked.length < limit; i += 1) {
      const item = scored[i];
      const sat = Number(getPresetSettings(item.preset).saturation) || 0;
      const bw = item.preset.category === 'Black & White' || sat <= -90;
      if (bw) {
        if (bwCount >= 1) continue;
        bwCount += 1;
      }
      picked.push(item);
    }
    return picked;
  }

  return scored.slice(0, Math.max(1, limit));
}
