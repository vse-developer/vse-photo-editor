/**
 * VSE Photo Editor — Core Non-Destructive Editor, Library, Presets & History
 *
 * Key responsibilities:
 * 1. Central `editState` object holding all Light, Color, Crop, Rotation, and
 *    Straighten parameters (never modifying the original image).
 * 2. 60-step Undo/Redo history stack recording finished changes only.
 * 3. Built-in (8) & user-saved Presets with live thumbnail previews & IndexedDB
 *    persistence (long-press custom preset to delete).
 * 4. Photo Library grid backed by IndexedDB (`VseStorageDb`) with ~300px
 *    thumbnails, "Edited" badges, auto-save, and delete support.
 * 5. Copy / Paste edits across photos via the Editor menu.
 */

'use strict';

// ============================================================================
// 1. Central Edit State & Built-In Presets
// ============================================================================

const ADJUSTMENT_KEYS = [
  'exposure',
  'brightness',
  'contrast',
  'highlights',
  'shadows',
  'whites',
  'blacks',
  'temperature',
  'tint',
  'vibrance',
  'saturation'
];

// Default values for Detail tools; note Sharpen Radius defaults to 1.0 and Sharpen Detail to 25
const DETAIL_DEFAULTS = {
  texture: 0,
  clarity: 0,
  dehaze: 0,
  sharpenAmount: 0,
  sharpenRadius: 1.0,
  sharpenDetail: 25,
  sharpenMasking: 0,
  nrLuminance: 0,
  nrColor: 0
};

// Presets save & apply Presence + Sharpening, intentionally excluding Noise Reduction
const DETAIL_PRESET_KEYS = [
  'texture',
  'clarity',
  'dehaze',
  'sharpenAmount',
  'sharpenRadius',
  'sharpenDetail',
  'sharpenMasking'
];

const DETAIL_NR_KEYS = ['nrLuminance', 'nrColor'];
const DETAIL_ALL_KEYS = [...DETAIL_PRESET_KEYS, ...DETAIL_NR_KEYS];

// Default values for Effects (Vignette & Grain)
const EFFECTS_DEFAULTS = {
  vignetteAmount: 0,
  vignetteMidpoint: 50,
  vignetteRoundness: 0,
  vignetteFeather: 50,
  grainAmount: 0,
  grainSize: 25,
  grainRoughness: 50
};

const VIGNETTE_KEYS = [
  'vignetteAmount',
  'vignetteMidpoint',
  'vignetteRoundness',
  'vignetteFeather'
];
const GRAIN_KEYS = ['grainAmount', 'grainSize', 'grainRoughness'];
const EFFECTS_ALL_KEYS = [...VIGNETTE_KEYS, ...GRAIN_KEYS];

const GRADING_WHEEL_KEYS = ['shadows', 'midtones', 'highlights', 'global'];

function generatePhotoGrainSeed() {
  return Math.floor(Math.random() * 997) + 1;
}

function getAdjustmentDefaultValue(key) {
  if (Object.prototype.hasOwnProperty.call(DETAIL_DEFAULTS, key)) {
    return DETAIL_DEFAULTS[key];
  }
  if (Object.prototype.hasOwnProperty.call(EFFECTS_DEFAULTS, key)) {
    return EFFECTS_DEFAULTS[key];
  }
  return 0;
}

function clampDetailValue(key, rawValue) {
  const num = Number(rawValue);
  if (!Number.isFinite(num)) return getAdjustmentDefaultValue(key);
  if (key === 'texture' || key === 'clarity' || key === 'dehaze') {
    return Math.max(-100, Math.min(100, Math.round(num)));
  }
  if (key === 'sharpenAmount') {
    return Math.max(0, Math.min(150, Math.round(num)));
  }
  if (key === 'sharpenRadius') {
    return Math.round(Math.max(0.5, Math.min(3.0, num)) * 10) / 10;
  }
  if (
    key === 'sharpenDetail' ||
    key === 'sharpenMasking' ||
    key === 'nrLuminance' ||
    key === 'nrColor'
  ) {
    return Math.max(0, Math.min(100, Math.round(num)));
  }
  return num;
}

function clampEffectsValue(key, rawValue) {
  const num = Number(rawValue);
  if (!Number.isFinite(num)) return getAdjustmentDefaultValue(key);
  if (key === 'vignetteAmount' || key === 'vignetteRoundness') {
    return Math.max(-100, Math.min(100, Math.round(num)));
  }
  if (
    key === 'vignetteMidpoint' ||
    key === 'vignetteFeather' ||
    key === 'grainAmount' ||
    key === 'grainSize' ||
    key === 'grainRoughness'
  ) {
    return Math.max(0, Math.min(100, Math.round(num)));
  }
  return num;
}

function createDefaultGradingWheel() {
  return { hue: 0, sat: 0, lum: 0 };
}

function createDefaultGrading() {
  return {
    shadows: createDefaultGradingWheel(),
    midtones: createDefaultGradingWheel(),
    highlights: createDefaultGradingWheel(),
    global: createDefaultGradingWheel(),
    blending: 50,
    balance: 0
  };
}

function cloneGradingState(grading) {
  const cloned = createDefaultGrading();
  if (!grading || typeof grading !== 'object') return cloned;
  GRADING_WHEEL_KEYS.forEach((zone) => {
    const src = grading[zone];
    if (src && typeof src === 'object') {
      const h = Number(src.hue);
      const s = Number(src.sat);
      const l = Number(src.lum);
      cloned[zone] = {
        hue: Number.isFinite(h) ? ((Math.round(h) % 360) + 360) % 360 : 0,
        sat: Number.isFinite(s) ? Math.max(0, Math.min(100, Math.round(s))) : 0,
        lum: Number.isFinite(l) ? Math.max(-100, Math.min(100, Math.round(l))) : 0
      };
    }
  });
  if (typeof grading.blending === 'number' && Number.isFinite(grading.blending)) {
    cloned.blending = Math.max(0, Math.min(100, Math.round(grading.blending)));
  }
  if (typeof grading.balance === 'number' && Number.isFinite(grading.balance)) {
    cloned.balance = Math.max(-100, Math.min(100, Math.round(grading.balance)));
  }
  return cloned;
}

/**
 * Computes the target preview long-edge in physical pixels:
 * at least the editor stage CSS width * devicePixelRatio (min 1280 px reference),
 * up to MAX_PREVIEW_DIMENSION (2048 px), and never above gl.MAX_TEXTURE_SIZE.
 */
function getTargetPreviewDimension() {
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 4));
  const stageCssW = Math.max(
    (typeof canvasWrapperEl !== 'undefined' && canvasWrapperEl && canvasWrapperEl.clientWidth) || 0,
    (typeof stageEl !== 'undefined' && stageEl && stageEl.clientWidth) || 0,
    Math.max(320, (window.innerWidth || 360) - 24)
  );
  const physicalStageWidth = Math.ceil(stageCssW * dpr);
  const engineMaxTex =
    (typeof adjustmentEngine !== 'undefined' && adjustmentEngine && adjustmentEngine.maxTextureSize) ||
    4096;
  return Math.max(
    1,
    Math.min(
      engineMaxTex,
      MAX_PREVIEW_DIMENSION,
      Math.max(DEFAULT_PREVIEW_REFERENCE_EDGE, physicalStageWidth)
    )
  );
}

function getSourceWidth(src) {
  return (src && (src.naturalWidth || src.width)) || 0;
}

function getSourceHeight(src) {
  return (src && (src.naturalHeight || src.height)) || 0;
}

function disposeDecodedSource(src) {
  if (!src) return;
  try {
    if (typeof src.close === 'function') {
      src.close();
      return;
    }
    src.onload = null;
    src.onerror = null;
    if ('src' in src) {
      src.src = '';
    }
  } catch (_) {
    // ignore cleanup error
  }
}

/**
 * Downscales high-resolution sources in progressive 0.5x halving steps with high
 * smoothing quality rather than one coarse jump, preventing blocky aliasing.
 */
function drawResampledStepwise(source, sx, sy, sw, sh, dstW, dstH, outCanvas, outCtx) {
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
  let curSource = source;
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

/**
 * Scales Detail spatial blur radii proportionally to the active preview reference edge
 * so full-resolution exports match what the user saw while editing.
 */
function computeDetailRadiusScale(srcW, srcH) {
  const srcLongEdge = Math.max(srcW || 1, srcH || 1);
  const activePreviewLong = previewSourceCanvas.width && previewSourceCanvas.height
    ? Math.max(previewSourceCanvas.width, previewSourceCanvas.height)
    : getTargetPreviewDimension();
  const previewRefEdge = Math.min(srcLongEdge, Math.max(1, activePreviewLong));
  return srcLongEdge / Math.max(1, previewRefEdge);
}

const curveUtils = window.VseCurveUtils;
const maskUtils = window.VseMaskUtils;
const spotUtils = window.VseSpotUtils;
const imageFormats = window.VseImageFormats;

const HSL_COLOR_KEYS = [
  'red',
  'orange',
  'yellow',
  'green',
  'aqua',
  'blue',
  'purple',
  'magenta'
];

const HSL_COLOR_LABELS = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  aqua: 'Aqua',
  blue: 'Blue',
  purple: 'Purple',
  magenta: 'Magenta'
};

const HSL_PROPS = ['hue', 'sat', 'lum'];

function createDefaultHsl() {
  const hsl = {};
  HSL_COLOR_KEYS.forEach((color) => {
    hsl[color] = { hue: 0, sat: 0, lum: 0 };
  });
  return hsl;
}

function cloneHslState(hsl) {
  const cloned = createDefaultHsl();
  if (!hsl || typeof hsl !== 'object') return cloned;
  HSL_COLOR_KEYS.forEach((color) => {
    const band = hsl[color];
    if (band && typeof band === 'object') {
      HSL_PROPS.forEach((prop) => {
        if (typeof band[prop] === 'number' && Number.isFinite(band[prop])) {
          cloned[color][prop] = band[prop];
        }
      });
    }
  });
  return cloned;
}

function createDefaultCrop() {
  return {
    aspect: 'free', // 'free' | 'original' | '1:1' | '4:5' | '5:4' | '3:2' | '2:3' | '4:3' | '3:4' | '16:9' | '9:16' | 'custom'
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    customW: 4,
    customH: 5
  };
}

function createDefaultEditState() {
  return {
    // Light (-100 to +100)
    exposure: 0,
    brightness: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    // Color (-100 to +100) & White Balance preset
    whiteBalancePreset: 'as_shot',
    temperature: 0,
    tint: 0,
    vibrance: 0,
    saturation: 0,
    // Detail — Presence (-100 to +100)
    texture: DETAIL_DEFAULTS.texture,
    clarity: DETAIL_DEFAULTS.clarity,
    dehaze: DETAIL_DEFAULTS.dehaze,
    // Detail — Sharpening
    sharpenAmount: DETAIL_DEFAULTS.sharpenAmount,
    sharpenRadius: DETAIL_DEFAULTS.sharpenRadius,
    sharpenDetail: DETAIL_DEFAULTS.sharpenDetail,
    sharpenMasking: DETAIL_DEFAULTS.sharpenMasking,
    // Detail — Noise Reduction (0 to 100)
    nrLuminance: DETAIL_DEFAULTS.nrLuminance,
    nrColor: DETAIL_DEFAULTS.nrColor,
    // Effects — Vignette & Film Grain
    vignetteAmount: EFFECTS_DEFAULTS.vignetteAmount,
    vignetteMidpoint: EFFECTS_DEFAULTS.vignetteMidpoint,
    vignetteRoundness: EFFECTS_DEFAULTS.vignetteRoundness,
    vignetteFeather: EFFECTS_DEFAULTS.vignetteFeather,
    grainAmount: EFFECTS_DEFAULTS.grainAmount,
    grainSize: EFFECTS_DEFAULTS.grainSize,
    grainRoughness: EFFECTS_DEFAULTS.grainRoughness,
    // Fixed per-photo seed so grain never flickers while adjusting sliders
    grainSeed: generatePhotoGrainSeed(),
    // Color Grading (Shadows, Midtones, Highlights, Global wheels + Blending/Balance)
    grading: createDefaultGrading(),
    // HSL (24 values: 8 colors x { hue, sat, lum }, -100 to +100)
    hsl: createDefaultHsl(),
    // Tone Curve (up to 8 control points per channel: rgb, red, green, blue)
    curve: curveUtils.createDefaultCurves(),
    // Gradient Masks (up to 5 Linear, Radial, or Brush local adjustment masks)
    masks: [],
    // Spot Removal (up to 20 Heal/Clone spots applied first in the pipeline)
    spots: [],
    // Geometry
    crop: createDefaultCrop(),
    rotation: 0,    // 0, 90, 180, 270 degrees clockwise
    straighten: 0   // -45 to +45 degrees
  };
}

const WB_PRESET_KEYS = new Set([
  'as_shot',
  'auto',
  'daylight',
  'cloudy',
  'shade',
  'tungsten',
  'fluorescent',
  'flash',
  'custom'
]);

function normalizeWbPresetKey(raw) {
  return typeof raw === 'string' && WB_PRESET_KEYS.has(raw) ? raw : 'as_shot';
}

function cloneEditState(state) {
  const safe = state && typeof state === 'object' ? state : {};
  const validSeed = typeof safe.grainSeed === 'number' && Number.isFinite(safe.grainSeed) && safe.grainSeed > 0
    ? Math.floor(safe.grainSeed)
    : generatePhotoGrainSeed();
  const inferredWb = (safe.temperature || 0) !== 0 || (safe.tint || 0) !== 0 ? 'custom' : 'as_shot';
  return {
    ...createDefaultEditState(),
    ...safe,
    whiteBalancePreset: safe.whiteBalancePreset ? normalizeWbPresetKey(safe.whiteBalancePreset) : inferredWb,
    grainSeed: validSeed,
    grading: cloneGradingState(safe.grading),
    hsl: cloneHslState(safe.hsl),
    curve: curveUtils.cloneCurves(safe.curve),
    masks: maskUtils.cloneMasks(safe.masks),
    spots: spotUtils.cloneSpots(safe.spots),
    crop: sanitizeCrop(safe.crop)
  };
}

function sanitizeCrop(savedCrop) {
  const def = createDefaultCrop();
  if (!savedCrop || typeof savedCrop !== 'object') return def;
  if (typeof savedCrop.aspect === 'string' && Object.prototype.hasOwnProperty.call(ASPECT_RATIOS, savedCrop.aspect)) {
    def.aspect = savedCrop.aspect;
  }
  const rawX = typeof savedCrop.x === 'number' && Number.isFinite(savedCrop.x) ? savedCrop.x : 0;
  const rawY = typeof savedCrop.y === 'number' && Number.isFinite(savedCrop.y) ? savedCrop.y : 0;
  const x = Math.max(0, Math.min(1 - MIN_CROP_SIZE, rawX));
  const y = Math.max(0, Math.min(1 - MIN_CROP_SIZE, rawY));
  const rawW = typeof savedCrop.width === 'number' && Number.isFinite(savedCrop.width) ? savedCrop.width : 1;
  const rawH = typeof savedCrop.height === 'number' && Number.isFinite(savedCrop.height) ? savedCrop.height : 1;
  const rawCustomW = Number(savedCrop.customW);
  const rawCustomH = Number(savedCrop.customH);
  def.x = x;
  def.y = y;
  def.width = Math.max(MIN_CROP_SIZE, Math.min(1 - x, rawW));
  def.height = Math.max(MIN_CROP_SIZE, Math.min(1 - y, rawH));
  def.customW = Number.isFinite(rawCustomW) && rawCustomW > 0 ? Math.min(9999, rawCustomW) : 4;
  def.customH = Number.isFinite(rawCustomH) && rawCustomH > 0 ? Math.min(9999, rawCustomH) : 5;
  return def;
}

function mergeWithDefaultEditState(saved) {
  const base = createDefaultEditState();
  if (!saved || typeof saved !== 'object') return base;
  ADJUSTMENT_KEYS.forEach((key) => {
    if (typeof saved[key] === 'number' && Number.isFinite(saved[key])) {
      base[key] = saved[key];
    }
  });
  DETAIL_ALL_KEYS.forEach((key) => {
    if (typeof saved[key] === 'number' && Number.isFinite(saved[key])) {
      base[key] = clampDetailValue(key, saved[key]);
    }
  });
  EFFECTS_ALL_KEYS.forEach((key) => {
    if (typeof saved[key] === 'number' && Number.isFinite(saved[key])) {
      base[key] = clampEffectsValue(key, saved[key]);
    }
  });
  if (typeof saved.grainSeed === 'number' && Number.isFinite(saved.grainSeed) && saved.grainSeed > 0) {
    base.grainSeed = Math.floor(saved.grainSeed);
  }
  base.whiteBalancePreset = saved.whiteBalancePreset
    ? normalizeWbPresetKey(saved.whiteBalancePreset)
    : ((base.temperature !== 0 || base.tint !== 0) ? 'custom' : 'as_shot');
  base.grading = cloneGradingState(saved.grading);
  base.hsl = cloneHslState(saved.hsl);
  base.curve = curveUtils.cloneCurves(saved.curve);
  base.masks = maskUtils.cloneMasks(saved.masks);
  base.spots = spotUtils.cloneSpots(saved.spots);
  if (typeof saved.rotation === 'number' && Number.isFinite(saved.rotation)) {
    base.rotation = ((Math.round(saved.rotation / 90) * 90) % 360 + 360) % 360;
  }
  if (typeof saved.straighten === 'number' && Number.isFinite(saved.straighten)) {
    base.straighten = Math.max(-45, Math.min(45, saved.straighten));
  }
  base.crop = sanitizeCrop(saved.crop);
  return base;
}

// Presets include Light, Color, Presence, Sharpening, Vignette, Color Grading, HSL & Curve,
// plus Grain when explicitly included via the Save Preset checkbox;
// Geometry, Masks, Spots, and Noise Reduction remain per-photo.
function extractAdjustmentValues(state, options = {}) {
  const values = {};
  ADJUSTMENT_KEYS.forEach((key) => {
    values[key] = state[key] || 0;
  });
  values.whiteBalancePreset = state.whiteBalancePreset
    ? normalizeWbPresetKey(state.whiteBalancePreset)
    : ((values.temperature !== 0 || values.tint !== 0) ? 'custom' : 'as_shot');
  DETAIL_PRESET_KEYS.forEach((key) => {
    values[key] = typeof state[key] === 'number' && Number.isFinite(state[key])
      ? state[key]
      : getAdjustmentDefaultValue(key);
  });
  VIGNETTE_KEYS.forEach((key) => {
    values[key] = typeof state[key] === 'number' && Number.isFinite(state[key])
      ? clampEffectsValue(key, state[key])
      : getAdjustmentDefaultValue(key);
  });
  if (options && options.includeGrain) {
    GRAIN_KEYS.forEach((key) => {
      values[key] = typeof state[key] === 'number' && Number.isFinite(state[key])
        ? clampEffectsValue(key, state[key])
        : getAdjustmentDefaultValue(key);
    });
  }
  values.grading = cloneGradingState(state.grading);
  values.hsl = cloneHslState(state.hsl);
  values.curve = curveUtils.cloneCurves(state.curve);
  return values;
}

const COPY_EDIT_GROUPS = [
  { key: 'light', label: 'Light', defaultChecked: true },
  { key: 'color', label: 'Color', defaultChecked: true },
  { key: 'hsl', label: 'HSL', defaultChecked: true },
  { key: 'curve', label: 'Curve', defaultChecked: true },
  { key: 'detail', label: 'Detail', defaultChecked: true },
  { key: 'effects', label: 'Effects', defaultChecked: true },
  { key: 'grading', label: 'Grading', defaultChecked: true },
  { key: 'crop', label: 'Crop and Rotation', defaultChecked: false },
  { key: 'masks', label: 'Masks', defaultChecked: false },
  { key: 'spots', label: 'Spots', defaultChecked: false }
];

const LIGHT_KEYS = [
  'exposure',
  'brightness',
  'contrast',
  'highlights',
  'shadows',
  'whites',
  'blacks'
];

const COLOR_SLIDER_KEYS = [
  'temperature',
  'tint',
  'vibrance',
  'saturation'
];

const DEFAULT_COPY_GROUP_KEYS = COPY_EDIT_GROUPS
  .filter((g) => g.defaultChecked)
  .map((g) => g.key);

const BUILTIN_PRESETS = [
  {
    id: 'builtin_vivid',
    name: 'Vivid',
    builtIn: true,
    values: {
      exposure: 6, brightness: 4, contrast: 18, highlights: -10, shadows: 14,
      whites: 12, blacks: -8, temperature: 4, tint: 0, vibrance: 36, saturation: 18
    }
  },
  {
    id: 'builtin_matte',
    name: 'Matte',
    builtIn: true,
    values: {
      exposure: 4, brightness: 6, contrast: -18, highlights: -22, shadows: 24,
      whites: -14, blacks: 32, temperature: 6, tint: 4, vibrance: -10, saturation: -14
    }
  },
  {
    id: 'builtin_warm_sunset',
    name: 'Warm Sunset',
    builtIn: true,
    values: {
      exposure: 5, brightness: 4, contrast: 12, highlights: -16, shadows: 18,
      whites: 8, blacks: -6, temperature: 42, tint: 16, vibrance: 28, saturation: 14
    }
  },
  {
    id: 'builtin_cool_blue',
    name: 'Cool Blue',
    builtIn: true,
    values: {
      exposure: 0, brightness: 0, contrast: 14, highlights: -12, shadows: 10,
      whites: 6, blacks: -10, temperature: -38, tint: -8, vibrance: 16, saturation: -6
    }
  },
  {
    id: 'builtin_bw',
    name: 'Black & White',
    builtIn: true,
    values: {
      exposure: 4, brightness: 2, contrast: 28, highlights: -18, shadows: 16,
      whites: 20, blacks: -18, temperature: 0, tint: 0, vibrance: 0, saturation: -100
    }
  },
  {
    id: 'builtin_vintage',
    name: 'Vintage',
    builtIn: true,
    values: {
      exposure: -4, brightness: 4, contrast: -8, highlights: -20, shadows: 20,
      whites: -12, blacks: 22, temperature: 24, tint: -10, vibrance: -16, saturation: -22
    }
  },
  {
    id: 'builtin_moody',
    name: 'Moody',
    builtIn: true,
    values: {
      exposure: -14, brightness: -8, contrast: 22, highlights: -26, shadows: -12,
      whites: -8, blacks: -22, temperature: -14, tint: 6, vibrance: -12, saturation: -24
    }
  },
  {
    id: 'builtin_bright_airy',
    name: 'Bright & Airy',
    builtIn: true,
    values: {
      exposure: 20, brightness: 14, contrast: -10, highlights: -18, shadows: 34,
      whites: 18, blacks: 12, temperature: 8, tint: 4, vibrance: 14, saturation: 6
    }
  }
];

const ASPECT_RATIOS = {
  free: null,
  original: 'original',
  '1:1': 1,
  '4:5': 4 / 5,
  '5:4': 5 / 4,
  '3:2': 3 / 2,
  '2:3': 2 / 3,
  '4:3': 4 / 3,
  '3:4': 3 / 4,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
  custom: 'custom'
};

// Swaps portrait <-> landscape preset pairs when "Flip" is pressed
const CROP_FLIP_PAIRS = {
  '4:5': '5:4',
  '5:4': '4:5',
  '3:2': '2:3',
  '2:3': '3:2',
  '4:3': '3:4',
  '3:4': '4:3',
  '16:9': '9:16',
  '9:16': '16:9'
};

// Main editing preview targets screen CSS width * DPR (min 1280px, up to 2048px and <= MAX_TEXTURE_SIZE).
const DEFAULT_PREVIEW_REFERENCE_EDGE = 1280;
const MAX_PREVIEW_DIMENSION = 2048;
const MAX_PSD_PREVIEW_THRESHOLD = 2048;
const MAX_SAFE_PSD_PIXELS = 50000000;
const PSD_SAFE_MAX_EDGE = 4096;
const LIBRARY_THUMB_SIZE = 300;
const PRESET_THUMB_SIZE = 120;
const MIN_CROP_SIZE = 0.1;
const MAX_HISTORY_STEPS = 60;

const editState = createDefaultEditState();

// ============================================================================
// 2. DOM References
// ============================================================================

const fileInput = document.getElementById('file-input');

// Library screen
const libraryViewEl = document.getElementById('library-view');
const libraryBrandEl = document.getElementById('library-brand');
const libraryCountEl = document.getElementById('library-count');
const libraryNormalActionsEl = document.getElementById('library-normal-actions');
const openEditorBtn = document.getElementById('open-editor-btn');
const librarySelectBtn = document.getElementById('library-select-btn');
const libraryImportBtn = document.getElementById('library-import-btn');
const librarySettingsBtn = document.getElementById('library-settings-btn');
const librarySelectToolbarEl = document.getElementById('library-select-toolbar');
const librarySelectionCountEl = document.getElementById('library-selection-count');
const librarySelectAllBtn = document.getElementById('library-select-all-btn');
const libraryCancelSelectBtn = document.getElementById('library-cancel-select-btn');
const libraryStageEl = document.querySelector('.library-stage');
const libraryEmptyImportBtn = document.getElementById('library-empty-import-btn');
const libraryEmptyStateEl = document.getElementById('library-empty-state');
const libraryGridEl = document.getElementById('library-grid');
const libraryBatchBarEl = document.getElementById('library-batch-bar');
const libraryBatchPasteBtn = document.getElementById('library-batch-paste-btn');
const libraryBatchResetBtn = document.getElementById('library-batch-reset-btn');
const libraryBatchAlbumBtn = document.getElementById('library-batch-album-btn');
const libraryBatchRemoveAlbumBtn = document.getElementById('library-batch-remove-album-btn');
const libraryBatchExportBtn = document.getElementById('library-batch-export-btn');
const libraryBatchCountEl = document.getElementById('library-batch-count');

// Library Albums, Search, Sort & Filter controls
const libraryAlbumsSectionEl = document.getElementById('library-albums-section');
const newAlbumBtn = document.getElementById('new-album-btn');
const albumsStripEl = document.getElementById('albums-strip');
const activeAlbumBarEl = document.getElementById('active-album-bar');
const activeAlbumBackBtn = document.getElementById('active-album-back-btn');
const activeAlbumTitleEl = document.getElementById('active-album-title');
const activeAlbumCountEl = document.getElementById('active-album-count');
const activeAlbumRenameBtn = document.getElementById('active-album-rename-btn');
const activeAlbumDeleteBtn = document.getElementById('active-album-delete-btn');

const libraryOrgToolbarEl = document.getElementById('library-org-toolbar');
const librarySearchInputEl = document.getElementById('library-search-input');
const librarySearchClearBtn = document.getElementById('library-search-clear-btn');
const librarySortSelectEl = document.getElementById('library-sort-select');
const libraryFilterToggleBtn = document.getElementById('library-filter-toggle-btn');
const libraryFilterBadgeEl = document.getElementById('library-filter-badge');
const libraryFilterPanelEl = document.getElementById('library-filter-panel');
const filterRatingButtons = Array.from(document.querySelectorAll('[data-filter-rating]'));
const filterFlagButtons = Array.from(document.querySelectorAll('[data-filter-flag]'));
const filterTypeButtons = Array.from(document.querySelectorAll('[data-filter-type]'));
const filterEditedToggleBtn = document.getElementById('filter-edited-toggle');
const libraryActiveChipsEl = document.getElementById('library-active-chips');
const libraryNoResultsStateEl = document.getElementById('library-no-results-state');
const libraryNoResultsTitleEl = document.getElementById('library-no-results-title');
const libraryNoResultsSubtitleEl = document.getElementById('library-no-results-subtitle');
const libraryNoResultsClearBtn = document.getElementById('library-no-results-clear-btn');

// Editor screen
const editorViewEl = document.getElementById('editor-view');
const backLibraryBtn = document.getElementById('back-library-btn');
const undoBtn = document.getElementById('undo-btn');
const redoBtn = document.getElementById('redo-btn');
const editorMenuBtn = document.getElementById('editor-menu-btn');
const editorMenuEl = document.getElementById('editor-menu');
const menuCopyEditsBtn = document.getElementById('menu-copy-edits');
const menuPasteEditsBtn = document.getElementById('menu-paste-edits');
const menuOpenPhotoBtn = document.getElementById('menu-open-photo');
const menuSettingsBtn = document.getElementById('menu-settings');
const exportBtn = document.getElementById('export-btn');

const compareBtn = document.getElementById('compare-btn');
const showOriginalBtn = document.getElementById('show-original-btn');
const resetBtn = document.getElementById('reset-btn');
const autosaveIndicatorEl = document.getElementById('autosave-indicator');
const stageEl = document.getElementById('stage');
const canvasWrapperEl = document.getElementById('canvas-wrapper');
const editorCanvas = document.getElementById('editor-canvas');
const editorCtx = editorCanvas.getContext('2d');
const zoomDetailCanvas = document.getElementById('zoom-detail-canvas');
const zoomDetailCtx = zoomDetailCanvas ? zoomDetailCanvas.getContext('2d') : null;
const originalCompareImgEl = document.getElementById('original-compare-img');
const cropOverlayEl = document.getElementById('crop-overlay');
const cropShadeBoxEl = document.getElementById('crop-shade-box');
const cropBoxEl = document.getElementById('crop-box');
const clippingOverlayCanvas = document.getElementById('clipping-overlay-canvas');
const clippingOverlayCtx = clippingOverlayCanvas ? clippingOverlayCanvas.getContext('2d') : null;
const maskOverlayCanvas = document.getElementById('mask-overlay-canvas');
const maskOverlayCtx = maskOverlayCanvas.getContext('2d');
const spotOverlayCanvas = document.getElementById('spot-overlay-canvas');
const spotOverlayCtx = spotOverlayCanvas.getContext('2d');
const compareBadgeEl = document.getElementById('compare-badge');
const photoDimensionsEl = document.getElementById('photo-dimensions');
const toastEl = document.getElementById('toast');

// Histogram & clipping warning controls
const histogramDockEl = document.getElementById('histogram-dock');
const histogramToggleBtn = document.getElementById('histogram-toggle-btn');
const histogramCanvas = document.getElementById('histogram-canvas');
const histogramCtx = histogramCanvas ? histogramCanvas.getContext('2d') : null;
const histShadowClipBtn = document.getElementById('hist-shadow-clip-btn');
const histHighlightClipBtn = document.getElementById('hist-highlight-clip-btn');
const histMiniShadowDotEl = document.getElementById('hist-mini-shadow-dot');
const histMiniHighlightDotEl = document.getElementById('hist-mini-highlight-dot');

// Custom Zoom pill & popover controls
const zoomControlContainerEl = document.getElementById('zoom-control-container');
const zoomIndicatorBtn = document.getElementById('zoom-indicator-btn');
const zoomIndicatorLabelEl = document.getElementById('zoom-indicator-label');
const zoomPopoverPanelEl = document.getElementById('zoom-popover-panel');
const zoomPopoverReadoutEl = document.getElementById('zoom-popover-readout');
const zoomSliderInputEl = document.getElementById('zoom-slider-input');
const zoomCustomFormEl = document.getElementById('zoom-custom-form');
const zoomPercentInputEl = document.getElementById('zoom-percent-input');
const zoomPercentApplyBtn = document.getElementById('zoom-percent-apply-btn');
const zoomQuickPresetButtons = Array.from(document.querySelectorAll('.zoom-quick-btn[data-zoom-preset]'));
const panelViewportEl = document.querySelector('.panel-viewport');
const tabButtons = Array.from(document.querySelectorAll('.tab-btn'));
const tabPanels = Array.from(document.querySelectorAll('.tab-panel'));
const sliderInputs = Array.from(document.querySelectorAll('.slider-input[data-edit-key]'));
const hslSwatchButtons = Array.from(document.querySelectorAll('.hsl-swatch-btn'));
const hslSliderInputs = Array.from(document.querySelectorAll('.hsl-slider-input'));
const hslSelectedLabelEl = document.getElementById('hsl-selected-label');
const curveChannelButtons = Array.from(document.querySelectorAll('.curve-channel-btn'));
const resetCurveBtn = document.getElementById('reset-curve-btn');
const curveCanvas = document.getElementById('curve-canvas');
const curveCtx = curveCanvas.getContext('2d');
const addLinearMaskBtn = document.getElementById('add-linear-mask-btn');
const addRadialMaskBtn = document.getElementById('add-radial-mask-btn');
const addBrushMaskBtn = document.getElementById('add-brush-mask-btn');
const showMaskToggleBtn = document.getElementById('show-mask-toggle-btn');
const masksListEl = document.getElementById('masks-list');
const masksEmptyHintEl = document.getElementById('masks-empty-hint');
const masksEditorBodyEl = document.getElementById('masks-editor-body');
const maskRadialRowEl = document.getElementById('mask-radial-row');
const maskInvertBtn = document.getElementById('mask-invert-btn');
const maskBrushControlsEl = document.getElementById('mask-brush-controls');
const maskEraseBtn = document.getElementById('mask-erase-btn');
const maskBrushHintEl = document.getElementById('mask-brush-hint');
const maskSliderInputs = Array.from(document.querySelectorAll('.mask-slider-input'));
const brushSliderInputs = Array.from(document.querySelectorAll('.brush-slider-input'));
const spotModeHealBtn = document.getElementById('spot-mode-heal-btn');
const spotModeCloneBtn = document.getElementById('spot-mode-clone-btn');
const spotCountLabelEl = document.getElementById('spot-count-label');
const showSpotsToggleBtn = document.getElementById('show-spots-toggle-btn');
const deleteSpotBtn = document.getElementById('delete-spot-btn');
const spotHintEl = document.getElementById('spot-hint');
const spotSliderInputs = Array.from(document.querySelectorAll('.spot-slider-input'));
const aspectButtons = Array.from(document.querySelectorAll('.aspect-btn'));
const cropCustomBarEl = document.getElementById('crop-custom-bar');
const cropCustomWInput = document.getElementById('crop-custom-w');
const cropCustomHInput = document.getElementById('crop-custom-h');
const cropFlipBtn = document.getElementById('crop-flip-btn');
const rotateBtn = document.getElementById('rotate-btn');
const rotateLabelEl = document.getElementById('rotate-label');
const cropCancelBtn = document.getElementById('crop-cancel-btn');
const cropApplyBtn = document.getElementById('crop-apply-btn');
const presetsStripEl = document.getElementById('presets-strip');
const savePresetBtn = document.getElementById('save-preset-btn');

// Snapshots & History panels
const saveSnapshotBtn = document.getElementById('save-snapshot-btn');
const snapshotsCountLabelEl = document.getElementById('snapshots-count-label');
const snapshotsEmptyHintEl = document.getElementById('snapshots-empty-hint');
const snapshotsListEl = document.getElementById('snapshots-list');
const historyStepLabelEl = document.getElementById('history-step-label');
const historyListEl = document.getElementById('history-list');

// Auto Tone & White Balance Eyedropper controls
const autoToneBtn = document.getElementById('auto-tone-btn');
const wbPresetSelectEl = document.getElementById('wb-preset-select');
const wbEyedropperBtn = document.getElementById('wb-eyedropper-btn');
const wbEyedropperLabelEl = document.getElementById('wb-eyedropper-label');
const wbPickerOverlayEl = document.getElementById('wb-picker-overlay');
const wbLoupeCanvas = document.getElementById('wb-loupe');
const wbLoupeCtx = wbLoupeCanvas ? wbLoupeCanvas.getContext('2d') : null;
const wbPickerBannerEl = document.getElementById('wb-picker-banner');
const wbPickerCancelBtn = document.getElementById('wb-picker-cancel-btn');

// Color Grading wheels & sliders
const gradingWheelCanvases = Array.from(document.querySelectorAll('.grading-wheel-canvas[data-grading-wheel]'));
const gradingLumSliders = Array.from(document.querySelectorAll('.grading-lum-slider[data-grading-zone]'));
const gradingGlobalSliders = Array.from(document.querySelectorAll('.grading-global-slider[data-grading-prop]'));
const gradingWheelResetButtons = Array.from(document.querySelectorAll('[data-grading-reset-wheel]'));

// Modals
const savePresetModalEl = document.getElementById('save-preset-modal');
const presetNameInputEl = document.getElementById('preset-name-input');
const presetIncludeGrainCheckbox = document.getElementById('preset-include-grain');
const cancelSavePresetBtn = document.getElementById('cancel-save-preset-btn');
const confirmSavePresetBtn = document.getElementById('confirm-save-preset-btn');

const confirmModalEl = document.getElementById('confirm-modal');
const confirmModalTitleEl = document.getElementById('confirm-modal-title');
const confirmModalMessageEl = document.getElementById('confirm-modal-message');
const confirmCancelBtn = document.getElementById('confirm-cancel-btn');
const confirmOkBtn = document.getElementById('confirm-ok-btn');

const batchExportModalEl = document.getElementById('batch-export-modal');
const batchExportOptionsViewEl = document.getElementById('batch-export-options-view');
const batchExportOptionsSubtitleEl = document.getElementById('batch-export-options-subtitle');
const batchFormatButtons = Array.from(document.querySelectorAll('[data-batch-format]'));
const batchQualityGroupEl = document.getElementById('batch-quality-group');
const batchQualitySliderEl = document.getElementById('slider-batch-quality');
const batchQualityValueEl = document.getElementById('value-batch-quality');
const batchRemoveMetadataToggle = document.getElementById('batch-remove-metadata-toggle');
const batchSizeButtons = Array.from(document.querySelectorAll('.batch-size-btn'));
const batchFilenamePreviewEl = document.getElementById('batch-filename-preview');
const batchOptionsCancelBtn = document.getElementById('batch-options-cancel-btn');
const batchOptionsStartBtn = document.getElementById('batch-options-start-btn');

const batchExportProgressViewEl = document.getElementById('batch-export-progress-view');
const batchExportProgressTextEl = document.getElementById('batch-export-progress-text');
const batchExportCurrentNameEl = document.getElementById('batch-export-current-name');
const batchExportProgressBarEl = document.getElementById('batch-export-progress-bar');
const batchExportProgressFillEl = document.getElementById('batch-export-progress-fill');
const batchExportProgressCancelBtn = document.getElementById('batch-export-progress-cancel-btn');

const batchExportSummaryViewEl = document.getElementById('batch-export-summary-view');
const batchExportSummaryTitleEl = document.getElementById('batch-export-summary-title');
const batchExportSummarySubtitleEl = document.getElementById('batch-export-summary-subtitle');
const batchExportFailedListEl = document.getElementById('batch-export-failed-list');
const batchExportSummaryCloseBtn = document.getElementById('batch-export-summary-close-btn');

// Splash & Settings & First-Time Onboarding Modals
const appSplashEl = document.getElementById('app-splash');
const settingsModalEl = document.getElementById('settings-modal');
const settingsCloseBtn = document.getElementById('settings-close-btn');
const settingsFormatButtons = Array.from(document.querySelectorAll('[data-settings-format]'));
const settingsQualityGroupEl = document.getElementById('settings-quality-group');
const settingsQualitySliderEl = document.getElementById('slider-settings-quality');
const settingsQualityValueEl = document.getElementById('value-settings-quality');
const settingsRemoveMetadataToggle = document.getElementById('settings-remove-metadata-toggle');
const settingsHistogramToggle = document.getElementById('settings-histogram-toggle');
const settingsClearDataBtn = document.getElementById('settings-clear-data-btn');
const settingsBackupEditsBtn = document.getElementById('settings-backup-edits-btn');
const settingsBackupPhotosBtn = document.getElementById('settings-backup-photos-btn');
const settingsRestoreEditsBtn = document.getElementById('settings-restore-edits-btn');
const settingsBackupMethodButtons = Array.from(document.querySelectorAll('[data-backup-save-method]'));
const restoreBackupInputEl = document.getElementById('restore-backup-input');
const settingsLastBackupTextEl = document.getElementById('settings-last-backup-text');
const settingsBackupReminderEl = document.getElementById('settings-backup-reminder');
const settingsBackupReminderTextEl = document.getElementById('settings-backup-reminder-text');
const settingsVersionTextEl = document.getElementById('settings-version-text');

const libraryBackupReminderEl = document.getElementById('library-backup-reminder');
const libraryBackupReminderTextEl = document.getElementById('library-backup-reminder-text');
const libraryReminderBackupBtn = document.getElementById('library-reminder-backup-btn');
const libraryReminderDismissBtn = document.getElementById('library-reminder-dismiss-btn');

const backupProgressModalEl = document.getElementById('backup-progress-modal');
const backupProgressViewEl = document.getElementById('backup-progress-view');
const backupProgressTitleEl = document.getElementById('backup-progress-title');
const backupProgressTextEl = document.getElementById('backup-progress-text');
const backupCurrentNameEl = document.getElementById('backup-current-name');
const backupProgressBarEl = document.getElementById('backup-progress-bar');
const backupProgressFillEl = document.getElementById('backup-progress-fill');
const backupProgressCancelBtn = document.getElementById('backup-progress-cancel-btn');
const backupSummaryViewEl = document.getElementById('backup-summary-view');
const backupSummaryTitleEl = document.getElementById('backup-summary-title');
const backupSummarySubtitleEl = document.getElementById('backup-summary-subtitle');
const backupSummaryExtraEl = document.getElementById('backup-summary-extra');
const backupSkippedListEl = document.getElementById('backup-skipped-list');
const backupSummaryCloseBtn = document.getElementById('backup-summary-close-btn');

const backupSavePromptModalEl = document.getElementById('backup-save-prompt-modal');
const backupSavePromptTitleEl = document.getElementById('backup-save-prompt-title');
const backupSavePromptSubtitleEl = document.getElementById('backup-save-prompt-subtitle');
const backupSavePromptPickerBtn = document.getElementById('backup-save-prompt-picker-btn');
const backupSavePromptShareBtn = document.getElementById('backup-save-prompt-share-btn');
const backupSavePromptDownloadBtn = document.getElementById('backup-save-prompt-download-btn');
const backupSavePromptCancelBtn = document.getElementById('backup-save-prompt-cancel-btn');

const onboardingModalEl = document.getElementById('onboarding-modal');
const onboardingDismissBtn = document.getElementById('onboarding-dismiss-btn');

const psdWarningModalEl = document.getElementById('psd-warning-modal');
const psdWarningTitleEl = document.getElementById('psd-warning-title');
const psdWarningMessageEl = document.getElementById('psd-warning-message');
const psdWarnSmallerBtn = document.getElementById('psd-warn-smaller-btn');
const psdWarnJpegBtn = document.getElementById('psd-warn-jpeg-btn');
const psdWarnContinueBtn = document.getElementById('psd-warn-continue-btn');
const psdWarnCancelBtn = document.getElementById('psd-warn-cancel-btn');

// Camera RAW / DNG UI & warning modal
const rawPreviewBadgeEl = document.getElementById('raw-preview-badge');
const rawProgressPillEl = document.getElementById('raw-progress-pill');
const rawProgressTextEl = document.getElementById('raw-progress-text');
const rawProgressFillEl = document.getElementById('raw-progress-fill');
const rawWarningModalEl = document.getElementById('raw-warning-modal');
const rawWarningTitleEl = document.getElementById('raw-warning-title');
const rawWarningMessageEl = document.getElementById('raw-warning-message');
const rawWarnPreviewBtn = document.getElementById('raw-warn-preview-btn');
const rawWarnContinueBtn = document.getElementById('raw-warn-continue-btn');
const rawWarnCancelBtn = document.getElementById('raw-warn-cancel-btn');

// Album creation/rename & add-to-album modals
const albumNameModalEl = document.getElementById('album-name-modal');
const albumNameModalTitleEl = document.getElementById('album-name-modal-title');
const albumNameModalSubtitleEl = document.getElementById('album-name-modal-subtitle');
const albumNameInputEl = document.getElementById('album-name-input');
const albumNameCancelBtn = document.getElementById('album-name-cancel-btn');
const albumNameSaveBtn = document.getElementById('album-name-save-btn');

const addToAlbumModalEl = document.getElementById('add-to-album-modal');
const addToAlbumSubtitleEl = document.getElementById('add-to-album-subtitle');
const addToAlbumNewBtn = document.getElementById('add-to-album-new-btn');
const addToAlbumListEl = document.getElementById('add-to-album-list');
const addToAlbumCancelBtn = document.getElementById('add-to-album-cancel-btn');
const addToAlbumConfirmBtn = document.getElementById('add-to-album-confirm-btn');

// Copy Edits checklist modal, Snapshot Name modal & Batch Edits progress modal
const copyEditsModalEl = document.getElementById('copy-edits-modal');
const copyEditGroupCheckboxes = Array.from(document.querySelectorAll('.copy-edit-group-checkbox[data-copy-group]'));
const copyEditsDefaultsBtn = document.getElementById('copy-edits-defaults-btn');
const copyEditsAllBtn = document.getElementById('copy-edits-all-btn');
const copyEditsCancelBtn = document.getElementById('copy-edits-cancel-btn');
const copyEditsConfirmBtn = document.getElementById('copy-edits-confirm-btn');

const snapshotNameModalEl = document.getElementById('snapshot-name-modal');
const snapshotNameModalTitleEl = document.getElementById('snapshot-name-modal-title');
const snapshotNameModalSubtitleEl = document.getElementById('snapshot-name-modal-subtitle');
const snapshotNameInputEl = document.getElementById('snapshot-name-input');
const snapshotNameCancelBtn = document.getElementById('snapshot-name-cancel-btn');
const snapshotNameSaveBtn = document.getElementById('snapshot-name-save-btn');

const batchEditsModalEl = document.getElementById('batch-edits-modal');
const batchEditsProgressViewEl = document.getElementById('batch-edits-progress-view');
const batchEditsProgressTitleEl = document.getElementById('batch-edits-progress-title');
const batchEditsProgressTextEl = document.getElementById('batch-edits-progress-text');
const batchEditsCurrentNameEl = document.getElementById('batch-edits-current-name');
const batchEditsProgressBarEl = document.getElementById('batch-edits-progress-bar');
const batchEditsProgressFillEl = document.getElementById('batch-edits-progress-fill');
const batchEditsProgressCancelBtn = document.getElementById('batch-edits-progress-cancel-btn');
const batchEditsSummaryViewEl = document.getElementById('batch-edits-summary-view');
const batchEditsSummaryTitleEl = document.getElementById('batch-edits-summary-title');
const batchEditsSummarySubtitleEl = document.getElementById('batch-edits-summary-subtitle');
const batchEditsFailedListEl = document.getElementById('batch-edits-failed-list');
const batchEditsSummaryCloseBtn = document.getElementById('batch-edits-summary-close-btn');

const adjustmentEngine = new window.VseAdjustmentEngine();
const storageDb = window.VseStorageDb;

// ============================================================================
// 3. Runtime Application State
// ============================================================================

let currentScreen = 'library'; // 'library' | 'editor'
let activePhotoMeta = null;    // { id, name, width, height, createdAt }
let originalImage = null;      // HTMLImageElement (untouched)
let activeObjectUrl = null;

const previewSourceCanvas = document.createElement('canvas');
const previewSourceCtx = previewSourceCanvas.getContext('2d');

const presetThumbSourceCanvas = document.createElement('canvas');
const presetThumbSourceCtx = presetThumbSourceCanvas.getContext('2d');

let activeTab = 'light';
let selectedHslColor = 'red';
let activeCurveChannel = 'rgb';
let selectedMaskId = null;
let showMaskOverlay = false;
let brushEraseMode = false;
let brushCursorPos = null; // { x, y, active } on maskOverlayCanvas
let pendingDrawMaskId = null;
let selectedSpotIndex = -1;
let showSpotsOverlay = false;
let isWbEyedropperActive = false;
let spotDefaultSize = spotUtils ? spotUtils.DEFAULT_SPOT_SIZE : 35;
let spotDefaultOpacity = 100;
let spotDefaultMode = 'heal';
let previewSourcePixelsCache = null;
let isComparingOriginal = false;
let isShowingOriginalImg = false;
let activeOriginalFileUrl = null;

// Custom zoom & pan state (view-only: never modifies editState or Undo/Redo history)
const ZOOM_SLIDER_MIN_PCT = 10;
const ZOOM_SLIDER_MAX_PCT = 800;
const ZOOM_INPUT_MIN_PCT = 5;
const ZOOM_INPUT_MAX_PCT = 1600;
const ZOOM_DETAIL_MAX_DIM = 2048;
let zoomMode = 'fit'; // 'fit' | 'fill' | 'custom'
let zoomScale = 1; // 1.0 = 100% (1 full photo pixel = 1 screen CSS pixel)
let zoomPanX = 0;
let zoomPanY = 0;
let isZoomPopoverOpen = false;
let zoomPanDragState = null;
let pinchGestureState = null;
const stageActivePointers = new Map();
let lastStageTapInfo = { time: 0, x: 0, y: 0 };
let zoomSuppressGesturesUntil = 0;
const zoomDetailSourceCanvas = document.createElement('canvas');
const zoomDetailSourceCtx = zoomDetailSourceCanvas.getContext('2d');
let zoomDetailRenderTimerId = null;
let zoomDetailTileMeta = null;
let zoomDetailLastEditSignature = '';
let renderFrameId = null;
let resizeOverlayFrameId = null;
let toastTimerId = null;
let autosaveIndicatorTimerId = null;

// Histogram & clipping warning runtime state
const HISTOGRAM_SAMPLE_MAX_EDGE = 256;
const HISTOGRAM_DRAG_THROTTLE_MS = 100;
const CLIPPING_OVERLAY_MAX_EDGE = 512;
const histSampleCanvas = document.createElement('canvas');
const histSampleCtx = histSampleCanvas.getContext('2d', { willReadFrequently: true });
const clipWorkCanvas = document.createElement('canvas');
const clipWorkCtx = clipWorkCanvas.getContext('2d', { willReadFrequently: true });
const histRBins = new Uint32Array(256);
const histGBins = new Uint32Array(256);
const histBBins = new Uint32Array(256);
const histLBins = new Uint32Array(256);
const histSmoothBuf = new Float32Array(256);
let isHistogramCollapsed = false;
let showShadowClipping = false;
let showHighlightClipping = false;
let hasShadowClipping = false;
let hasHighlightClipping = false;
let histogramRafId = null;
let histogramThrottleTimerId = null;
let lastHistogramRunAt = 0;
let histogramForceNextImmediate = false;

const APP_VERSION = '1.0';
const SETTINGS_STORAGE_KEY = 'vse_settings_v1';
const LAST_BACKUP_STORAGE_KEY = 'vse_last_backup_v1';
const FIRST_ACTIVITY_STORAGE_KEY = 'vse_first_activity_v1';
const BACKUP_REMINDER_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;
const ONBOARDING_STORAGE_KEY = 'vse_onboarding_dismissed_v1';
const DEFAULT_APP_SETTINGS = {
  exportFormat: 'jpeg',     // 'original' | 'jpeg' | 'png' | 'webp' | 'tiff' | 'psd'
  exportQuality: 92,
  removeMetadata: false,
  showHistogram: true,
  backupSaveMethod: 'ask'   // 'ask' | 'share' | 'download'
};
let appSettings = { ...DEFAULT_APP_SETTINGS };
let splashDismissed = false;
let isBackupReminderDismissed = false;
let isBackupOrRestoreRunning = false;
let backupOrRestoreCancelled = false;

// Draft crop baseline so Crop/Rotate/Straighten edits apply as ONE Undo/Redo step (or revert on Cancel)
let cropSessionBaseline = null;

// Undo / Redo history stack
let historyStack = [];
let historyIndex = -1;

// Clipboard for Copy / Paste edits ({ groups: string[], values: object })
let copiedEdits = null;

// Library Batch Paste / Reset progress state
let isBatchEditsRunning = false;
let batchEditsCancelled = false;

// Snapshot create/rename modal state
let snapshotNameModalContext = { mode: 'create', snapshotId: null };

// Cached user presets loaded from IndexedDB
let userPresets = [];

// Track active thumbnail Object URLs in Library so we can revoke cleanly
let libraryThumbUrls = [];

// Pending confirmation callback
let pendingConfirmAction = null;

// Library multi-select, organizing (albums, search, sort, filters) & Batch Export state
let isLibrarySelectMode = false;
let selectedPhotoIds = new Set();
let cachedLibraryPhotos = [];
let cachedAlbums = [];
let totalLibraryPhotoCount = 0;
let activeAlbumId = null; // null = All Photos
let librarySearchQuery = '';
let librarySortBy = 'date_imported_desc';
const libraryFilters = {
  minRating: 0,
  flag: 'all',      // 'all' | 'picked' | 'rejected' | 'none'
  editedOnly: false,
  fileType: 'all'   // 'all' | 'jpeg' | 'png' | 'raw' | 'psd' | 'tiff' | 'webp' | 'heic'
};
let isLibraryFilterPanelOpen = false;
let libraryRenderToken = 0;
let libraryThumbObserver = null;
let librarySearchDebounceTimerId = null;

const batchExportOptions = {
  format: 'jpeg',        // 'original' | 'jpeg' | 'png' | 'webp' | 'tiff'
  quality: 92,           // 50..100 for JPEG and WebP
  size: 'original',      // 'original' | '4096' | '2048' | '1080'
  removeMetadata: false
};
let isBatchExportRunning = false;
let batchExportCancelled = false;

// Active background Step 2 RAW Worker job `{ photoId, abortController }`
let activeRawJob = null;

// ============================================================================
// 4. Service Worker, Persistent Storage & App Bootstrapping
// ============================================================================

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Register with a relative URL and './' scope so the SW works from both root and any subfolder
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
      console.warn('Service worker registration skipped:', err);
    });
  });
}

/**
 * Requests durable persistent storage from the browser so cached photos and
 * edits are less likely to be evicted under storage pressure.
 */
async function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      await navigator.storage.persist();
    }
  } catch (err) {
    console.warn('Persistent storage request skipped:', err);
  }
}

const SPLASH_MIN_DISPLAY_MS = 1000;
const SPLASH_MAX_DISPLAY_MS = 3000;
const splashStartedAt = Date.now();
let splashMinTimerId = null;

function prefersReducedMotion() {
  return Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function hideAppSplash() {
  if (splashDismissed || !appSplashEl) return;
  splashDismissed = true;
  if (splashMinTimerId !== null) {
    clearTimeout(splashMinTimerId);
    splashMinTimerId = null;
  }

  // Respect prefers-reduced-motion by hiding without animated fade transition
  if (prefersReducedMotion()) {
    appSplashEl.classList.add('is-hidden');
    return;
  }

  appSplashEl.classList.add('is-hiding');
  setTimeout(() => {
    if (appSplashEl) {
      appSplashEl.classList.add('is-hidden');
    }
  }, 360);
}

/**
 * Fades out the splash screen once the app is ready, enforcing at least 1s
 * of visibility (capped at 3s by the startup safety timer).
 */
function scheduleHideAppSplashWhenReady() {
  if (splashDismissed) return;
  const elapsed = Date.now() - splashStartedAt;
  const remaining = Math.max(0, SPLASH_MIN_DISPLAY_MS - elapsed);
  if (remaining === 0) {
    hideAppSplash();
  } else if (splashMinTimerId === null) {
    splashMinTimerId = setTimeout(hideAppSplash, remaining);
  }
}

// Guarantee the loading screen never stays visible past 3 seconds
setTimeout(hideAppSplash, SPLASH_MAX_DISPLAY_MS);

async function initApp() {
  try {
    if (settingsVersionTextEl) {
      settingsVersionTextEl.textContent = `Version ${APP_VERSION}`;
    }
    if (!window.VseAdjustmentEngine || !window.VseStorageDb) {
      showErrorToast('Editor engine failed to initialize. Please reload the app.');
      return;
    }
    // Load saved app preferences and user presets
    appSettings = loadAppSettings();
    batchExportOptions.format = appSettings.exportFormat;
    batchExportOptions.quality = appSettings.exportQuality;
    batchExportOptions.removeMetadata = Boolean(appSettings.removeMetadata);
    syncSettingsUI();
    applyHistogramVisibilityState();

    userPresets = loadUserPresetsFromLocalStorage();
    requestPersistentStorage();
    await refreshLibraryGrid();
    maybeShowFirstTimeOnboarding();
  } catch (err) {
    console.error('App initialization failed:', err);
    showErrorToast('Could not initialize app', err);
  } finally {
    scheduleHideAppSplashWhenReady();
  }
}

window.addEventListener('DOMContentLoaded', initApp);
window.addEventListener('error', (event) => {
  if (event && event.message) {
    console.error('Unhandled error:', event.error || event.message);
    showErrorToast(event.message);
  }
});
window.addEventListener('unhandledrejection', (event) => {
  const reason = event && event.reason;
  console.error('Unhandled promise rejection:', reason);
  if (reason) {
    showErrorToast('Operation failed', reason);
  }
});

// ============================================================================
// 5. Screen Navigation (Library <-> Editor) & Back Handling
// ============================================================================

function showLibraryScreen() {
  if (isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }
  closeZoomPopover();
  if (activeTab === 'crop' && cropHasPendingChanges()) {
    applyCropChanges({ silent: true });
  }
  closeEditorMenu();
  currentScreen = 'library';
  editorViewEl.classList.add('is-hidden');
  libraryViewEl.classList.remove('is-hidden');
  openEditorBtn.classList.toggle('is-hidden', !(originalImage && activePhotoMeta));
  syncLibrarySelectUI();
  refreshLibraryGrid();
}

function showEditorScreen() {
  if (isLibrarySelectMode) {
    setLibrarySelectMode(false);
  }
  currentScreen = 'editor';
  libraryViewEl.classList.add('is-hidden');
  editorViewEl.classList.remove('is-hidden');
  if (!history.state || history.state.screen !== 'editor') {
    history.pushState({ screen: 'editor' }, '');
  }
  if (originalImage) {
    requestAnimationFrame(() => scheduleHistogramUpdate({ immediate: true }));
  }
}

window.addEventListener('popstate', () => {
  if (onboardingModalEl && !onboardingModalEl.classList.contains('is-hidden')) {
    dismissFirstTimeOnboarding();
    return;
  }
  if (settingsModalEl && !settingsModalEl.classList.contains('is-hidden')) {
    closeSettingsModal();
    return;
  }
  if (batchExportModalEl && !batchExportModalEl.classList.contains('is-hidden')) {
    if (isBatchExportRunning) {
      cancelBatchExport();
    } else {
      closeBatchExportModal();
    }
    return;
  }
  if (rawWarningModalEl && !rawWarningModalEl.classList.contains('is-hidden')) {
    if (rawWarnCancelBtn) rawWarnCancelBtn.click();
    return;
  }
  if (psdWarningModalEl && !psdWarningModalEl.classList.contains('is-hidden')) {
    if (psdWarnCancelBtn) psdWarnCancelBtn.click();
    return;
  }
  if (batchEditsModalEl && !batchEditsModalEl.classList.contains('is-hidden')) {
    if (isBatchEditsRunning) {
      cancelBatchEdits();
    } else {
      closeBatchEditsModal();
    }
    return;
  }
  if (copyEditsModalEl && !copyEditsModalEl.classList.contains('is-hidden')) {
    closeCopyEditsModal();
    return;
  }
  if (snapshotNameModalEl && !snapshotNameModalEl.classList.contains('is-hidden')) {
    closeSnapshotNameModal();
    return;
  }
  if (albumNameModalEl && !albumNameModalEl.classList.contains('is-hidden')) {
    closeAlbumNameModal();
    return;
  }
  if (addToAlbumModalEl && !addToAlbumModalEl.classList.contains('is-hidden')) {
    closeAddToAlbumModal();
    return;
  }
  if (!savePresetModalEl.classList.contains('is-hidden')) {
    closeSavePresetModal();
    return;
  }
  if (!confirmModalEl.classList.contains('is-hidden')) {
    closeConfirmModal();
    return;
  }
  if (currentScreen === 'library' && isLibrarySelectMode) {
    setLibrarySelectMode(false);
    return;
  }
  if (currentScreen === 'editor' && isZoomPopoverOpen) {
    closeZoomPopover();
    return;
  }
  if (currentScreen === 'editor') {
    showLibraryScreen();
  }
});

// ============================================================================
// 6. Photo Library Management (IndexedDB)
// ============================================================================

function generateId(prefix) {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return `${prefix}_${window.crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Generates a small (~300px) JPG thumbnail Blob for fast Library grid display.
 * Can represent either the newly imported original or the current edited state.
 */
async function createThumbnailBlob(sourceCanvas, maxSide) {
  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const longest = Math.max(srcW, srcH) || 1;
  const scale = longest > maxSide ? maxSide / longest : 1;
  const thumbW = Math.max(1, Math.round(srcW * scale));
  const thumbH = Math.max(1, Math.round(srcH * scale));

  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const thumbCtx = thumbCanvas.getContext('2d');
  if (thumbCtx) {
    thumbCtx.drawImage(sourceCanvas, 0, 0, thumbW, thumbH);
  }

  try {
    return await new Promise((resolve) => {
      thumbCanvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.84);
    });
  } finally {
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;
  }
}

let pendingAutoSavePromise = null;

function normalizePhotoRating(val) {
  const num = Math.round(Number(val) || 0);
  return Math.max(0, Math.min(5, num));
}

function normalizePhotoFlag(val) {
  const str = String(val || 'none').toLowerCase();
  if (str === 'picked' || str === 'rejected') return str;
  return 'none';
}

function countActiveLibraryFilters() {
  let count = 0;
  if (libraryFilters.minRating > 0) count += 1;
  if (libraryFilters.flag !== 'all') count += 1;
  if (libraryFilters.editedOnly) count += 1;
  if (libraryFilters.fileType !== 'all') count += 1;
  return count;
}

function hasActiveLibrarySearchOrFilters() {
  return Boolean(librarySearchQuery.trim()) || countActiveLibraryFilters() > 0;
}

function clearLibrarySearchAndFilters() {
  librarySearchQuery = '';
  libraryFilters.minRating = 0;
  libraryFilters.flag = 'all';
  libraryFilters.editedOnly = false;
  libraryFilters.fileType = 'all';
  syncLibraryOrgControlsUI();
  refreshLibraryGrid();
}

function syncLibraryOrgControlsUI() {
  if (librarySearchInputEl && librarySearchInputEl.value !== librarySearchQuery) {
    librarySearchInputEl.value = librarySearchQuery;
  }
  if (librarySearchClearBtn) {
    librarySearchClearBtn.classList.toggle('is-hidden', !librarySearchQuery.trim());
  }
  if (librarySortSelectEl && librarySortSelectEl.value !== librarySortBy) {
    librarySortSelectEl.value = librarySortBy;
  }

  filterRatingButtons.forEach((btn) => {
    const val = Number(btn.dataset.filterRating || 0);
    const active = val === libraryFilters.minRating;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });

  filterFlagButtons.forEach((btn) => {
    const val = btn.dataset.filterFlag || 'all';
    const active = val === libraryFilters.flag;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });

  filterTypeButtons.forEach((btn) => {
    const val = btn.dataset.filterType || 'all';
    const active = val === libraryFilters.fileType;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });

  if (filterEditedToggleBtn) {
    const active = Boolean(libraryFilters.editedOnly);
    filterEditedToggleBtn.classList.toggle('is-active', active);
    filterEditedToggleBtn.setAttribute('aria-checked', String(active));
    filterEditedToggleBtn.textContent = active ? 'On' : 'Off';
  }

  const activeFilterCount = countActiveLibraryFilters();
  if (libraryFilterToggleBtn) {
    libraryFilterToggleBtn.classList.toggle('is-active', isLibraryFilterPanelOpen || activeFilterCount > 0);
    libraryFilterToggleBtn.setAttribute('aria-expanded', String(isLibraryFilterPanelOpen));
  }
  if (libraryFilterBadgeEl) {
    libraryFilterBadgeEl.textContent = String(activeFilterCount);
    libraryFilterBadgeEl.classList.toggle('is-hidden', activeFilterCount === 0);
  }
  if (libraryFilterPanelEl) {
    libraryFilterPanelEl.classList.toggle('is-hidden', !isLibraryFilterPanelOpen);
  }

  renderActiveLibraryFilterChips();
}

function getFileTypeChipLabel(typeKey) {
  const labels = {
    jpeg: 'JPEG',
    png: 'PNG',
    raw: 'RAW',
    psd: 'PSD',
    tiff: 'TIFF',
    webp: 'WebP',
    heic: 'HEIC/AVIF'
  };
  return labels[typeKey] || String(typeKey).toUpperCase();
}

function renderActiveLibraryFilterChips() {
  if (!libraryActiveChipsEl) return;
  libraryActiveChipsEl.innerHTML = '';

  const chips = [];
  const trimmedSearch = librarySearchQuery.trim();
  if (trimmedSearch) {
    chips.push({
      label: `Search: "${trimmedSearch}"`,
      ariaLabel: 'Clear search filter',
      onRemove: () => {
        librarySearchQuery = '';
        syncLibraryOrgControlsUI();
        refreshLibraryGrid();
      }
    });
  }
  if (libraryFilters.minRating > 0) {
    chips.push({
      label: libraryFilters.minRating === 5 ? '5★ only' : `${libraryFilters.minRating}★ & up`,
      ariaLabel: 'Clear rating filter',
      onRemove: () => {
        libraryFilters.minRating = 0;
        syncLibraryOrgControlsUI();
        refreshLibraryGrid();
      }
    });
  }
  if (libraryFilters.flag !== 'all') {
    const flagText = libraryFilters.flag === 'picked'
      ? 'Picked'
      : libraryFilters.flag === 'rejected'
        ? 'Rejected'
        : 'Unflagged';
    chips.push({
      label: `Flag: ${flagText}`,
      ariaLabel: 'Clear flag filter',
      onRemove: () => {
        libraryFilters.flag = 'all';
        syncLibraryOrgControlsUI();
        refreshLibraryGrid();
      }
    });
  }
  if (libraryFilters.fileType !== 'all') {
    chips.push({
      label: `Type: ${getFileTypeChipLabel(libraryFilters.fileType)}`,
      ariaLabel: 'Clear file type filter',
      onRemove: () => {
        libraryFilters.fileType = 'all';
        syncLibraryOrgControlsUI();
        refreshLibraryGrid();
      }
    });
  }
  if (libraryFilters.editedOnly) {
    chips.push({
      label: 'Edited only',
      ariaLabel: 'Clear edited only filter',
      onRemove: () => {
        libraryFilters.editedOnly = false;
        syncLibraryOrgControlsUI();
        refreshLibraryGrid();
      }
    });
  }

  if (chips.length === 0) {
    libraryActiveChipsEl.classList.add('is-hidden');
    return;
  }

  libraryActiveChipsEl.classList.remove('is-hidden');
  chips.forEach((chipDef) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-chip';
    btn.setAttribute('aria-label', chipDef.ariaLabel);

    const textSpan = document.createElement('span');
    textSpan.textContent = chipDef.label;
    btn.appendChild(textSpan);

    const closeSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    closeSvg.setAttribute('viewBox', '0 0 24 24');
    closeSvg.setAttribute('aria-hidden', 'true');
    closeSvg.innerHTML = '<path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>';
    btn.appendChild(closeSvg);

    btn.addEventListener('click', chipDef.onRemove);
    libraryActiveChipsEl.appendChild(btn);
  });

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'filter-clear-all-btn';
  clearBtn.textContent = 'Clear filters';
  clearBtn.addEventListener('click', clearLibrarySearchAndFilters);
  libraryActiveChipsEl.appendChild(clearBtn);
}

/**
 * Hydrates a library card's <img> from its stored thumbnail Blob lazily once.
 */
function hydrateLibraryCardThumbnail(card) {
  if (!card || !card._thumbBlob || !card._thumbImg) return;
  const thumbUrl = URL.createObjectURL(card._thumbBlob);
  libraryThumbUrls.push(thumbUrl);
  card._thumbImg.src = thumbUrl;
  card._thumbBlob = null;
}

function getLibraryThumbnailObserver() {
  if (typeof IntersectionObserver !== 'function') return null;
  if (libraryThumbObserver) return libraryThumbObserver;
  libraryThumbObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const card = entry.target;
        hydrateLibraryCardThumbnail(card);
        if (libraryThumbObserver) {
          libraryThumbObserver.unobserve(card);
        }
      });
    },
    {
      root: libraryStageEl || null,
      rootMargin: '320px 0px',
      threshold: 0.01
    }
  );
  return libraryThumbObserver;
}

function renderAlbumsStrip(albums, allPhotoMetaList) {
  if (!albumsStripEl) return;
  albumsStripEl.innerHTML = '';

  // Compute photo counts and newest cover thumbnail per album from metadata list
  const albumStats = new Map();
  let allCoverBlob = null;
  for (let i = 0; i < allPhotoMetaList.length; i += 1) {
    const p = allPhotoMetaList[i];
    if (!allCoverBlob && p.thumbnailBlob) {
      allCoverBlob = p.thumbnailBlob;
    }
    if (Array.isArray(p.albumIds)) {
      for (let j = 0; j < p.albumIds.length; j += 1) {
        const aid = p.albumIds[j];
        let st = albumStats.get(aid);
        if (!st) {
          st = { count: 0, coverBlob: null };
          albumStats.set(aid, st);
        }
        st.count += 1;
        if (!st.coverBlob && p.thumbnailBlob) {
          st.coverBlob = p.thumbnailBlob;
        }
      }
    }
  }

  const createChipCard = (id, name, count, coverBlob) => {
    const isActive = (id === null && activeAlbumId === null) || (id !== null && id === activeAlbumId);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = isActive ? 'album-chip-card is-active' : 'album-chip-card';
    btn.setAttribute('role', 'listitem');
    btn.setAttribute('aria-current', isActive ? 'true' : 'false');

    const cover = document.createElement('span');
    cover.className = 'album-chip-cover';
    if (coverBlob) {
      const img = document.createElement('img');
      const coverUrl = URL.createObjectURL(coverBlob);
      libraryThumbUrls.push(coverUrl);
      img.src = coverUrl;
      img.alt = '';
      img.loading = 'lazy';
      cover.appendChild(img);
    } else {
      cover.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>';
    }
    btn.appendChild(cover);

    const meta = document.createElement('span');
    meta.className = 'album-chip-meta';
    const titleEl = document.createElement('span');
    titleEl.className = 'album-chip-name';
    titleEl.textContent = name;
    const countEl = document.createElement('span');
    countEl.className = 'album-chip-count';
    countEl.textContent = count === 1 ? '1 photo' : `${count} photos`;
    meta.appendChild(titleEl);
    meta.appendChild(countEl);
    btn.appendChild(meta);

    btn.addEventListener('click', () => {
      activeAlbumId = id;
      if (isLibrarySelectMode) {
        selectedPhotoIds.clear();
      }
      refreshLibraryGrid();
    });
    return btn;
  };

  albumsStripEl.appendChild(
    createChipCard(null, 'All Photos', allPhotoMetaList.length, allCoverBlob)
  );

  albums.forEach((album) => {
    const st = albumStats.get(album.id) || { count: 0, coverBlob: null };
    albumsStripEl.appendChild(createChipCard(album.id, album.name, st.count, st.coverBlob));
  });

  // Update active album header bar
  const currentAlbum = activeAlbumId ? albums.find((a) => a.id === activeAlbumId) : null;
  if (activeAlbumBarEl) {
    if (currentAlbum) {
      const st = albumStats.get(currentAlbum.id) || { count: 0 };
      if (activeAlbumTitleEl) activeAlbumTitleEl.textContent = currentAlbum.name;
      if (activeAlbumCountEl) {
        activeAlbumCountEl.textContent = st.count === 1 ? '1 photo' : `${st.count} photos`;
      }
      activeAlbumBarEl.classList.remove('is-hidden');
    } else {
      activeAlbumBarEl.classList.add('is-hidden');
    }
  }
}

function buildLibraryPhotoCard(photo, thumbObserver, eagerLoadThumb) {
  const card = document.createElement('div');
  const isSelected = isLibrarySelectMode && selectedPhotoIds.has(photo.id);
  const rating = normalizePhotoRating(photo.rating);
  const flag = normalizePhotoFlag(photo.flag);

  let cardClass = 'library-card';
  if (isSelected) cardClass += ' is-selected';
  if (flag === 'rejected') cardClass += ' is-rejected';
  card.className = cardClass;
  card.dataset.photoId = photo.id;
  card.setAttribute('role', 'listitem');
  card.setAttribute('tabindex', '0');
  card.setAttribute('aria-selected', String(isSelected));
  card.setAttribute(
    'aria-label',
    isLibrarySelectMode ? `Select ${photo.name}` : `Open ${photo.name}`
  );

  const img = document.createElement('img');
  img.className = 'library-thumb';
  img.alt = photo.name || 'Imported photo';
  img.loading = 'lazy';
  img.decoding = 'async';
  card.appendChild(img);

  if (photo.thumbnailBlob) {
    card._thumbBlob = photo.thumbnailBlob;
    card._thumbImg = img;
    if (eagerLoadThumb || !thumbObserver) {
      hydrateLibraryCardThumbnail(card);
    } else {
      thumbObserver.observe(card);
    }
  }

  if (photo.hasEdits) {
    const badge = document.createElement('span');
    badge.className = 'edited-badge';
    badge.textContent = 'Edited';
    card.appendChild(badge);
  }

  // Bottom star rating & flag overlay on thumbnail
  if (rating > 0 || flag === 'picked' || flag === 'rejected') {
    const orgOverlay = document.createElement('div');
    orgOverlay.className = 'library-thumb-org';
    orgOverlay.setAttribute('aria-hidden', 'true');

    if (rating > 0) {
      const starsPill = document.createElement('span');
      starsPill.className = 'library-stars-overlay';
      starsPill.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>'.repeat(rating);
      orgOverlay.appendChild(starsPill);
    }

    if (flag === 'picked' || flag === 'rejected') {
      const flagPill = document.createElement('span');
      flagPill.className = `library-flag-overlay ${flag === 'picked' ? 'is-picked' : 'is-rejected'}`;
      flagPill.innerHTML = flag === 'picked'
        ? '<svg viewBox="0 0 24 24"><path d="M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6z"/></svg>'
        : '<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
      orgOverlay.appendChild(flagPill);
    }

    card.appendChild(orgOverlay);
  }

  // Selection checkmark badge (shown in Library select mode)
  const selectCheck = document.createElement('span');
  selectCheck.className = 'library-select-check';
  selectCheck.setAttribute('aria-hidden', 'true');
  selectCheck.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>';
  card.appendChild(selectCheck);

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'library-delete-btn';
  deleteBtn.setAttribute('aria-label', 'Delete photo from library');
  deleteBtn.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';
  deleteBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    openConfirmModal(
      'Delete Photo?',
      'This photo and its edits will be removed from your library.',
      async () => {
        try {
          await storageDb.deletePhoto(photo.id);
          selectedPhotoIds.delete(photo.id);
          if (activePhotoMeta && activePhotoMeta.id === photo.id) {
            releaseEditorResources();
          }
          await refreshLibraryGrid();
          showToast('Photo deleted');
        } catch (err) {
          console.error('Failed to delete photo:', err);
          showErrorToast('Could not delete photo', err);
        }
      },
      { confirmText: 'Delete', isDanger: true }
    );
  });
  card.appendChild(deleteBtn);

  const handleCardActivate = () => {
    if (isLibrarySelectMode) {
      toggleLibraryPhotoSelection(photo.id, card);
    } else {
      openSavedPhotoFromLibrary(photo.id);
    }
  };

  card.addEventListener('click', handleCardActivate);
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleCardActivate();
    }
  });

  return card;
}

async function refreshLibraryGrid() {
  if (pendingAutoSavePromise) {
    try {
      await pendingAutoSavePromise;
    } catch (_) {
      // ignore
    }
  }

  const renderToken = ++libraryRenderToken;
  if (libraryThumbObserver) {
    libraryThumbObserver.disconnect();
  }
  libraryThumbUrls.forEach((url) => URL.revokeObjectURL(url));
  libraryThumbUrls = [];

  let albums = [];
  let queryResult = { photos: [], totalCount: 0 };
  let allPhotosForAlbumStats = [];

  try {
    [queryResult, albums] = await Promise.all([
      storageDb.queryPhotos({
        albumId: activeAlbumId,
        search: librarySearchQuery,
        sortBy: librarySortBy,
        minRating: libraryFilters.minRating,
        flag: libraryFilters.flag,
        editedOnly: libraryFilters.editedOnly,
        fileType: libraryFilters.fileType
      }),
      storageDb.listAlbums()
    ]);

    // If the active album was deleted externally, fall back to All Photos cleanly
    if (activeAlbumId && !albums.some((a) => a.id === activeAlbumId)) {
      activeAlbumId = null;
      queryResult = await storageDb.queryPhotos({
        albumId: null,
        search: librarySearchQuery,
        sortBy: librarySortBy,
        minRating: libraryFilters.minRating,
        flag: libraryFilters.flag,
        editedOnly: libraryFilters.editedOnly,
        fileType: libraryFilters.fileType
      });
    }

    if (albums.length > 0 || activeAlbumId) {
      if (!activeAlbumId && !hasActiveLibrarySearchOrFilters()) {
        allPhotosForAlbumStats = queryResult.photos;
      } else {
        allPhotosForAlbumStats = await storageDb.listPhotos();
      }
    } else {
      allPhotosForAlbumStats = queryResult.photos;
    }
  } catch (err) {
    console.error('Failed to query library photos:', err);
    showErrorToast('Could not load saved photos', err);
  }

  if (renderToken !== libraryRenderToken) return;

  const photos = queryResult.photos || [];
  const totalCount = queryResult.totalCount || 0;
  cachedAlbums = albums;
  cachedLibraryPhotos = photos;
  totalLibraryPhotoCount = totalCount;

  // Prune selected IDs against currently displayed photos so Select All & Batch Export
  // always act strictly on what is visible
  const visibleIds = new Set(photos.map((p) => p.id));
  selectedPhotoIds.forEach((id) => {
    if (!visibleIds.has(id)) {
      selectedPhotoIds.delete(id);
    }
  });

  if (hasActiveLibrarySearchOrFilters() || activeAlbumId) {
    libraryCountEl.textContent =
      photos.length === 1
        ? `1 of ${totalCount}`
        : `${photos.length} of ${totalCount} photos`;
  } else {
    libraryCountEl.textContent =
      totalCount === 1 ? '1 photo' : `${totalCount} photos`;
  }

  const showOrgSections = totalCount > 0 || albums.length > 0;
  if (libraryAlbumsSectionEl) {
    libraryAlbumsSectionEl.classList.toggle('is-hidden', !showOrgSections);
  }
  if (libraryOrgToolbarEl) {
    libraryOrgToolbarEl.classList.toggle('is-hidden', totalCount === 0);
  }

  if (showOrgSections) {
    renderAlbumsStrip(albums, allPhotosForAlbumStats);
  } else if (activeAlbumBarEl) {
    activeAlbumBarEl.classList.add('is-hidden');
  }
  syncLibraryOrgControlsUI();
  if (typeof syncBackupStatusAndReminderUI === 'function') {
    syncBackupStatusAndReminderUI(totalCount);
  }

  libraryGridEl.innerHTML = '';

  if (totalCount === 0 && !activeAlbumId) {
    isLibrarySelectMode = false;
    selectedPhotoIds.clear();
    if (libraryEmptyStateEl) libraryEmptyStateEl.classList.remove('is-hidden');
    if (libraryNoResultsStateEl) libraryNoResultsStateEl.classList.add('is-hidden');
    libraryGridEl.classList.add('is-hidden');
    syncLibrarySelectUI();
    return;
  }

  if (photos.length === 0) {
    if (isLibrarySelectMode && selectedPhotoIds.size === 0) {
      isLibrarySelectMode = false;
    }
    if (libraryEmptyStateEl) libraryEmptyStateEl.classList.add('is-hidden');
    libraryGridEl.classList.add('is-hidden');
    if (libraryNoResultsStateEl) {
      libraryNoResultsStateEl.classList.remove('is-hidden');
      const filtering = hasActiveLibrarySearchOrFilters();
      if (libraryNoResultsTitleEl) {
        libraryNoResultsTitleEl.textContent =
          activeAlbumId && !filtering ? 'This album is empty' : 'No matching photos';
      }
      if (libraryNoResultsSubtitleEl) {
        libraryNoResultsSubtitleEl.textContent =
          activeAlbumId && !filtering
            ? 'Go to All Photos, tap Select, and add photos to this album.'
            : 'Try clearing your search or filter options.';
      }
      if (libraryNoResultsClearBtn) {
        libraryNoResultsClearBtn.classList.toggle('is-hidden', !filtering);
      }
    }
    syncLibrarySelectUI();
    return;
  }

  if (libraryEmptyStateEl) libraryEmptyStateEl.classList.add('is-hidden');
  if (libraryNoResultsStateEl) libraryNoResultsStateEl.classList.add('is-hidden');
  libraryGridEl.classList.remove('is-hidden');
  libraryGridEl.classList.toggle('is-selecting', isLibrarySelectMode);

  const observer = getLibraryThumbnailObserver();
  const EAGER_THUMB_COUNT = 18;
  const BATCH_SIZE = 60;
  let offset = 0;

  const appendNextBatch = () => {
    if (renderToken !== libraryRenderToken) return;
    const frag = document.createDocumentFragment();
    const limit = Math.min(photos.length, offset + BATCH_SIZE);
    for (let i = offset; i < limit; i += 1) {
      const card = buildLibraryPhotoCard(photos[i], observer, i < EAGER_THUMB_COUNT);
      frag.appendChild(card);
    }
    libraryGridEl.appendChild(frag);
    offset = limit;
    if (offset < photos.length) {
      requestAnimationFrame(appendNextBatch);
    }
  };

  appendNextBatch();
  syncLibrarySelectUI();
}

async function openSavedPhotoFromLibrary(photoId) {
  try {
    const record = await storageDb.getPhoto(photoId);
    if (!record || !record.originalBlob) {
      showErrorToast('Photo could not be loaded from the library.');
      return;
    }
    const blob = record.originalBlob instanceof Blob
      ? record.originalBlob
      : new Blob([record.originalBlob]);
    await loadBlobIntoEditor(blob, record, { alreadyInDb: true });
  } catch (err) {
    console.error('Error opening photo from library:', err);
    showErrorToast('Failed to open photo', err);
  }
}

/**
 * Triggers Gallery/Camera picker (Android Photo Picker / Camera sheet when in
 * Android WebView, or HTML file input in standalone browsers).
 */
function requestPhotoImport() {
  closeEditorMenu();
  if (window.AndroidPhotoBridge && typeof window.AndroidPhotoBridge.openPhotoChooser === 'function') {
    window.AndroidPhotoBridge.openPhotoChooser();
    return;
  }
  fileInput.value = '';
  fileInput.click();
}

window.onNativePhotoSelected = function onNativePhotoSelected(assetUrl, fileName) {
  importNewPhotoFromUrl(assetUrl, fileName || 'Camera/Gallery Photo');
};

async function decodeImageBlob(blob, hint) {
  if (imageFormats && typeof imageFormats.decodeImageBlob === 'function') {
    return imageFormats.decodeImageBlob(blob, hint);
  }
  if (!blob || (typeof blob.size === 'number' && blob.size === 0)) {
    throw new Error('Selected photo is empty.');
  }
  const objectUrl = URL.createObjectURL(blob);
  const img = new Image();
  img.style.imageOrientation = 'from-image';

  try {
    await new Promise((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('The image file could not be decoded.'));
      img.src = objectUrl;
    });
    if (typeof img.decode === 'function') {
      try {
        await img.decode();
      } catch (_) {
        // Ignore decode() rejection if onload already produced valid dimensions
      }
    }
    if (!getSourceWidth(img) || !getSourceHeight(img)) {
      throw new Error('Loaded image has invalid dimensions.');
    }
    return { img, objectUrl, format: '' };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function cancelActiveRawJob() {
  if (activeRawJob && activeRawJob.abortController) {
    try {
      activeRawJob.abortController.abort();
    } catch (_) {
      // ignore
    }
  }
  activeRawJob = null;
  setRawProgressUI(false, 0, '');
}

function setRawProgressUI(visible, percent, message) {
  if (!rawProgressPillEl) return;
  rawProgressPillEl.classList.toggle('is-hidden', !visible);
  if (visible) {
    if (rawProgressTextEl && message) {
      rawProgressTextEl.textContent = message;
    }
    if (rawProgressFillEl) {
      const clamped = Math.max(4, Math.min(100, Number(percent) || 0));
      rawProgressFillEl.style.width = `${clamped}%`;
    }
  }
}

function setRawPreviewOnlyUI(isPreviewOnly) {
  if (!rawPreviewBadgeEl) return;
  rawPreviewBadgeEl.classList.toggle('is-hidden', !isPreviewOnly);
}

/**
 * Warns the user when an oversized RAW file may stress mobile memory before
 * starting LibRaw WASM demosaicing.
 * @returns {Promise<'preview' | 'continue' | 'cancel'>}
 */
function openRawMemoryWarningModal(details) {
  if (!rawWarningModalEl) {
    return Promise.resolve('continue');
  }
  const sizeLabel = details && details.fileSizeMb ? `${details.fileSizeMb.toFixed(1)} MB` : 'Large';
  if (rawWarningTitleEl) {
    rawWarningTitleEl.textContent = `Large RAW File (${sizeLabel})`;
  }
  if (rawWarningMessageEl) {
    const fileLabel = (details && details.fileName) || 'This RAW photo';
    rawWarningMessageEl.textContent =
      `"${fileLabel}" is ${sizeLabel}. Full RAW decoding may take extra memory on this device. Open the fast embedded preview or decode RAW anyway?`;
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (choice) => {
      if (settled) return;
      settled = true;
      rawWarningModalEl.classList.add('is-hidden');
      cleanup();
      resolve(choice);
    };

    const onPreview = () => finish('preview');
    const onContinue = () => finish('continue');
    const onCancel = () => finish('cancel');
    const onBackdrop = (event) => {
      if (event.target === rawWarningModalEl) finish('cancel');
    };

    function cleanup() {
      if (rawWarnPreviewBtn) rawWarnPreviewBtn.removeEventListener('click', onPreview);
      if (rawWarnContinueBtn) rawWarnContinueBtn.removeEventListener('click', onContinue);
      if (rawWarnCancelBtn) rawWarnCancelBtn.removeEventListener('click', onCancel);
      rawWarningModalEl.removeEventListener('click', onBackdrop);
    }

    if (rawWarnPreviewBtn) rawWarnPreviewBtn.addEventListener('click', onPreview);
    if (rawWarnContinueBtn) rawWarnContinueBtn.addEventListener('click', onContinue);
    if (rawWarnCancelBtn) rawWarnCancelBtn.addEventListener('click', onCancel);
    rawWarningModalEl.addEventListener('click', onBackdrop);
    rawWarningModalEl.classList.remove('is-hidden');
  });
}

/**
 * Resolves a reliable image MIME type from an explicit hint, sniffed magic bytes,
 * detected format name, or filename extension.
 */
function resolvePhotoMimeType(mimeTypeHint, detectedFormat, fileName, bytesOrBuffer = null) {
  const cleanHint = String(mimeTypeHint || '').trim();
  if (cleanHint && cleanHint.toLowerCase() !== 'application/octet-stream') {
    return cleanHint;
  }

  if (bytesOrBuffer) {
    const u8 = bytesOrBuffer instanceof Uint8Array
      ? bytesOrBuffer
      : new Uint8Array(bytesOrBuffer instanceof ArrayBuffer ? bytesOrBuffer : bytesOrBuffer.buffer);
    if (u8.length >= 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      u8.length >= 8 &&
      u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47 &&
      u8[4] === 0x0d && u8[5] === 0x0a && u8[6] === 0x1a && u8[7] === 0x0a
    ) {
      return 'image/png';
    }
    if (
      u8.length >= 12 &&
      u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 &&
      u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50
    ) {
      return 'image/webp';
    }
    if (u8.length >= 4 && u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38) {
      return 'image/gif';
    }
    if (
      u8.length >= 4 &&
      ((u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 0x2a && u8[3] === 0x00) ||
        (u8[0] === 0x4d && u8[1] === 0x4d && u8[2] === 0x00 && u8[3] === 0x2a))
    ) {
      return 'image/tiff';
    }
    if (u8.length >= 4 && u8[0] === 0x38 && u8[1] === 0x42 && u8[2] === 0x50 && u8[3] === 0x53) {
      return 'image/vnd.adobe.photoshop';
    }
  }

  const fmt = String(detectedFormat || '').trim().toLowerCase();
  const extMatch = String(fileName || '').trim().toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = fmt || (extMatch ? extMatch[1] : '');
  const mimeMap = {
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
    dng: 'image/x-adobe-dng'
  };
  if (mimeMap[ext]) return mimeMap[ext];
  if (ext) return `image/${ext}`;
  return 'image/jpeg';
}

/**
 * Copies a File or Blob immediately into an in-memory `ArrayBuffer` and builds
 * a brand-new standalone `Blob` (`new Blob([copiedBytes], { type })`) so
 * Android Chrome IndexedDB never fails with `InvalidBlob` on File/slice handles.
 */
async function copyPhotoSourceToMemory(sourceBlob, options = {}) {
  const fileName = options.fileName || (sourceBlob && sourceBlob.name) || '';
  const detectedFormat = options.format || '';
  let buffer = null;

  if (options.preCopiedBuffer instanceof ArrayBuffer) {
    buffer = options.preCopiedBuffer;
  } else if (ArrayBuffer.isView(options.preCopiedBuffer)) {
    buffer = options.preCopiedBuffer.buffer.slice(
      options.preCopiedBuffer.byteOffset,
      options.preCopiedBuffer.byteOffset + options.preCopiedBuffer.byteLength
    );
  } else if (sourceBlob instanceof ArrayBuffer) {
    buffer = sourceBlob.slice(0);
  } else if (ArrayBuffer.isView(sourceBlob)) {
    buffer = sourceBlob.buffer.slice(sourceBlob.byteOffset, sourceBlob.byteOffset + sourceBlob.byteLength);
  } else if (sourceBlob && typeof sourceBlob.arrayBuffer === 'function') {
    buffer = await sourceBlob.arrayBuffer();
  } else if (sourceBlob && typeof Blob !== 'undefined' && sourceBlob instanceof Blob) {
    buffer = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('Could not read photo bytes into memory.'));
      reader.readAsArrayBuffer(sourceBlob);
    });
  }

  if (!buffer) {
    throw new Error('Photo data could not be read into memory.');
  }

  const mimeType = resolvePhotoMimeType(
    options.mimeType || (sourceBlob && sourceBlob.type) || '',
    detectedFormat,
    fileName,
    buffer
  );
  const blob = new Blob([buffer], { type: mimeType });
  return {
    buffer,
    blob,
    mimeType,
    size: buffer.byteLength
  };
}

/**
 * Builds a small library thumbnail and persists a newly imported photo record
 * (copying bytes into memory before starting the single-photo IndexedDB write).
 */
async function persistNewPhotoWithThumb(img, record, originalBlob, preCopiedBuffer = null) {
  const thumbCanvas = document.createElement('canvas');
  let thumbnailBlob = null;
  try {
    const srcW = getSourceWidth(img) || 1;
    const srcH = getSourceHeight(img) || 1;
    const longest = Math.max(srcW, srcH) || 1;
    const scale = longest > LIBRARY_THUMB_SIZE ? LIBRARY_THUMB_SIZE / longest : 1;
    const tw = Math.max(1, Math.round(srcW * scale));
    const th = Math.max(1, Math.round(srcH * scale));
    const thumbCtx = thumbCanvas.getContext('2d');
    if (thumbCtx) {
      drawResampledStepwise(img, 0, 0, srcW, srcH, tw, th, thumbCanvas, thumbCtx);
    }
    thumbnailBlob = await createThumbnailBlob(thumbCanvas, LIBRARY_THUMB_SIZE);
  } finally {
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;
  }

  const copied = await copyPhotoSourceToMemory(originalBlob, {
    mimeType: record.mimeType || (originalBlob && originalBlob.type) || '',
    format: record.originalFormat || '',
    fileName: record.name || '',
    preCopiedBuffer
  });

  record.mimeType = copied.mimeType;
  record.originalSize = copied.size;
  record.thumbnailBlob = thumbnailBlob;
  record.width = getSourceWidth(img);
  record.height = getSourceHeight(img);

  try {
    await storageDb.savePhoto({
      ...record,
      originalBlob: copied.blob,
      originalBuffer: copied.buffer,
      originalSize: copied.size,
      mimeType: copied.mimeType
    });
    return true;
  } catch (dbErr) {
    console.warn('Saving photo to library failed:', dbErr);
    return false;
  }
}

/**
 * Smoothly replaces the Step 1 embedded JPEG preview with the real Step 2
 * half-resolution demosaiced RAW bitmap while preserving active edits & history.
 */
function upgradeActiveRawPhoto(targetPhotoId, decodedRaw) {
  if (!activePhotoMeta || activePhotoMeta.id !== targetPhotoId) {
    URL.revokeObjectURL(decodedRaw.objectUrl);
    disposeDecodedSource(decodedRaw.img);
    return;
  }

  const prevUrl = activeObjectUrl;
  const prevImg = originalImage;

  activeObjectUrl = decodedRaw.objectUrl;
  originalImage = decodedRaw.img;
  activePhotoMeta.width = getSourceWidth(decodedRaw.img);
  activePhotoMeta.height = getSourceHeight(decodedRaw.img);
  if (decodedRaw.cameraWhiteBalance) {
    activePhotoMeta.cameraWhiteBalance = decodedRaw.cameraWhiteBalance;
  }
  if (decodedRaw.fullWidth) {
    activePhotoMeta.rawFullWidth = decodedRaw.fullWidth;
  }
  if (decodedRaw.fullHeight) {
    activePhotoMeta.rawFullHeight = decodedRaw.fullHeight;
  }
  activePhotoMeta.rawPreviewOnly = false;

  if (prevImg && prevImg !== decodedRaw.img) {
    disposeDecodedSource(prevImg);
  }
  if (prevUrl && prevUrl !== decodedRaw.objectUrl) {
    URL.revokeObjectURL(prevUrl);
  }

  previewSourcePixelsCache = null;
  if (typeof adjustmentEngine.releaseMemory === 'function') {
    adjustmentEngine.releaseMemory();
  } else {
    adjustmentEngine.resetSourceCache();
  }

  buildDownscaledPreviewSource(decodedRaw.img);
  buildPresetThumbSource(decodedRaw.img);
  setRawPreviewOnlyUI(false);
  updateDimensionsLabel();
  renderPreview();
  if (activeTab === 'presets') {
    renderPresetCards();
  }
  autoSaveActivePhoto();
}

/**
 * 3-step RAW/DNG open pipeline:
 *  - Step 1: Show embedded JPEG preview within ~1s (respecting orientation)
 *  - Step 2: Decode half-res sensor RAW in a Web Worker with camera WB + matrix
 *  - Step 3 happens only on Export (`decodeRawFullResolution`)
 */
async function openRawPhotoPipeline(originalBlob, existingRecord, opts = {}) {
  const fileName = (existingRecord && existingRecord.name) || opts.fileName || 'RAW Photo';
  const format = (existingRecord && existingRecord.originalFormat) ||
    (imageFormats ? await imageFormats.detectFormatFromBlob(originalBlob, fileName) : 'dng');

  let decodeMode = 'full'; // 'full' | 'preview'
  if (imageFormats && typeof imageFormats.shouldWarnBeforeRawDecode === 'function') {
    const memCheck = imageFormats.shouldWarnBeforeRawDecode(originalBlob);
    if (memCheck.shouldWarn) {
      const choice = await openRawMemoryWarningModal({
        fileName,
        fileSizeMb: memCheck.fileSizeMb,
        limitMb: memCheck.limitMb
      });
      if (choice === 'cancel') {
        return { cancelled: true, savedToDb: Boolean(opts.alreadyInDb) };
      }
      if (choice === 'preview') {
        decodeMode = 'preview';
      }
    }
  }

  const now = Date.now();
  let dateTaken = (existingRecord && existingRecord.dateTaken) || 0;
  if (!existingRecord && imageFormats && typeof imageFormats.extractExifDateTaken === 'function') {
    try {
      dateTaken = await imageFormats.extractExifDateTaken(originalBlob);
    } catch (_) {
      dateTaken = 0;
    }
  }
  const workingRecord = existingRecord
    ? { ...existingRecord, originalFormat: format }
    : {
        id: generateId('photo'),
        name: fileName,
        originalFormat: format,
        mimeType: originalBlob.type || '',
        thumbnailBlob: null,
        width: 0,
        height: 0,
        cameraWhiteBalance: null,
        rawFullWidth: 0,
        rawFullHeight: 0,
        rawPreviewOnly: decodeMode === 'preview',
        rating: 0,
        flag: 'none',
        albumIds: activeAlbumId ? [activeAlbumId] : [],
        dateTaken,
        editState: createDefaultEditState(),
        hasEdits: false,
        createdAt: now,
        updatedAt: now
      };

  // Step 1: Fast embedded JPEG preview extraction (does not wait for WASM)
  let previewDecoded = null;
  if (imageFormats && typeof imageFormats.extractEmbeddedRawPreview === 'function') {
    try {
      previewDecoded = await imageFormats.extractEmbeddedRawPreview(originalBlob, {
        format,
        fileName
      });
    } catch (previewErr) {
      console.warn(`Embedded preview extraction failed for "${fileName}":`, previewErr);
    }
  }

  let savedToDb = Boolean(opts.alreadyInDb);
  let didShowStep1 = false;

  if (previewDecoded && previewDecoded.img) {
    workingRecord.rawPreviewOnly = decodeMode === 'preview';
    if (opts.saveInitialRecord) {
      savedToDb = await persistNewPhotoWithThumb(previewDecoded.img, workingRecord, originalBlob);
      if (!savedToDb) {
        workingRecord.fallbackOriginalBlob = originalBlob;
        showErrorToast(`Saved "${fileName}" in session only (library storage error)`);
      }
    }
    try {
      applyLoadedPhotoToEditor(previewDecoded.img, previewDecoded.objectUrl, workingRecord);
    } catch (applyErr) {
      if (activeObjectUrl !== previewDecoded.objectUrl) {
        URL.revokeObjectURL(previewDecoded.objectUrl);
      }
      throw applyErr;
    }
    didShowStep1 = true;
    setRawPreviewOnlyUI(decodeMode === 'preview');

    if (decodeMode === 'preview') {
      showToast(`Opened embedded preview for "${fileName}"`);
      return { cancelled: false, savedToDb };
    }
  } else if (decodeMode === 'preview') {
    // No standalone JPEG stream found via quick scan — try LibRaw thumbnail extractor
    const thumbFallback = await imageFormats.extractLibRawThumbnailFallback(originalBlob, {
      format,
      fileName
    });
    workingRecord.rawPreviewOnly = true;
    if (opts.saveInitialRecord) {
      savedToDb = await persistNewPhotoWithThumb(thumbFallback.img, workingRecord, originalBlob);
      if (!savedToDb) {
        workingRecord.fallbackOriginalBlob = originalBlob;
        showErrorToast(`Saved "${fileName}" in session only (library storage error)`);
      }
    }
    try {
      applyLoadedPhotoToEditor(thumbFallback.img, thumbFallback.objectUrl, workingRecord);
    } catch (applyErr) {
      if (activeObjectUrl !== thumbFallback.objectUrl) {
        URL.revokeObjectURL(thumbFallback.objectUrl);
      }
      throw applyErr;
    }
    setRawPreviewOnlyUI(true);
    showToast(`Opened embedded preview for "${fileName}"`);
    return { cancelled: false, savedToDb };
  }

  // Step 2: Half-resolution RAW demosaic in a background Web Worker
  cancelActiveRawJob();
  const abortController = new AbortController();
  activeRawJob = { photoId: workingRecord.id, abortController };

  if (!didShowStep1) {
    showToast(`Decoding RAW "${fileName}"…`);
  }
  setRawProgressUI(true, 10, 'Loading RAW engine…');

  try {
    const decodedRaw = await imageFormats.decodeRawHalfResolution(originalBlob, {
      format,
      fileName,
      signal: abortController.signal,
      onProgress: (pct, msg) => {
        if (activeRawJob && activeRawJob.abortController === abortController) {
          setRawProgressUI(true, pct, msg);
        }
      }
    });

    if (abortController.signal.aborted) {
      URL.revokeObjectURL(decodedRaw.objectUrl);
      disposeDecodedSource(decodedRaw.img);
      return { cancelled: true, savedToDb };
    }

    if (didShowStep1) {
      upgradeActiveRawPhoto(workingRecord.id, decodedRaw);
    } else {
      workingRecord.cameraWhiteBalance = decodedRaw.cameraWhiteBalance || null;
      workingRecord.rawFullWidth = decodedRaw.fullWidth || getSourceWidth(decodedRaw.img) * 2;
      workingRecord.rawFullHeight = decodedRaw.fullHeight || getSourceHeight(decodedRaw.img) * 2;
      workingRecord.rawPreviewOnly = false;
      if (opts.saveInitialRecord && !savedToDb) {
        savedToDb = await persistNewPhotoWithThumb(decodedRaw.img, workingRecord, originalBlob);
        if (!savedToDb) {
          workingRecord.fallbackOriginalBlob = originalBlob;
          showErrorToast(`Saved "${fileName}" in session only (library storage error)`);
        }
      }
      try {
        applyLoadedPhotoToEditor(decodedRaw.img, decodedRaw.objectUrl, workingRecord);
      } catch (applyErr) {
        if (activeObjectUrl !== decodedRaw.objectUrl) {
          URL.revokeObjectURL(decodedRaw.objectUrl);
        }
        throw applyErr;
      }
      setRawPreviewOnlyUI(false);
    }

    return { cancelled: false, savedToDb };
  } catch (rawErr) {
    if (abortController.signal.aborted) {
      return { cancelled: true, savedToDb };
    }
    console.warn(`RAW decode failed for "${fileName}":`, rawErr);

    if (didShowStep1) {
      if (activePhotoMeta && activePhotoMeta.id === workingRecord.id) {
        activePhotoMeta.rawPreviewOnly = true;
        setRawPreviewOnlyUI(true);
        autoSaveActivePhoto();
      }
      showErrorToast(`RAW decode failed for "${fileName}" (Preview only)`, rawErr);
      return { cancelled: false, savedToDb };
    }

    // Secondary preview fallback if Step 1 quick scan found nothing and Step 2 failed
    try {
      const thumbFallback = await imageFormats.extractLibRawThumbnailFallback(originalBlob, {
        format,
        fileName
      });
      workingRecord.rawPreviewOnly = true;
      if (opts.saveInitialRecord && !savedToDb) {
        savedToDb = await persistNewPhotoWithThumb(thumbFallback.img, workingRecord, originalBlob);
        if (!savedToDb) {
          workingRecord.fallbackOriginalBlob = originalBlob;
        }
      }
      applyLoadedPhotoToEditor(thumbFallback.img, thumbFallback.objectUrl, workingRecord);
      setRawPreviewOnlyUI(true);
      showErrorToast(`RAW decode failed for "${fileName}" (Preview only)`, rawErr);
      return { cancelled: false, savedToDb };
    } catch (_) {
      throw new Error(`Could not decode RAW file "${fileName}": ${(rawErr && rawErr.message) || 'Unsupported camera format'}`);
    }
  } finally {
    if (activeRawJob && activeRawJob.abortController === abortController) {
      activeRawJob = null;
    }
    setRawProgressUI(false, 0, '');
  }
}

async function loadBlobIntoEditor(originalBlob, record, opts = {}) {
  const hint = {
    format: record && record.originalFormat,
    fileName: (record && record.name) || opts.fileName
  };
  const detectedFmt = hint.format ||
    (imageFormats ? await imageFormats.detectFormatFromBlob(originalBlob, hint.fileName) : '');
  if (imageFormats && imageFormats.isRawFormat(detectedFmt)) {
    return openRawPhotoPipeline(originalBlob, record, opts);
  }

  const { img, objectUrl, format, fallbackNotice } = await decodeImageBlob(originalBlob, hint);
  if (record && !record.originalFormat && format) {
    record.originalFormat = format;
  }
  const origFileUrl = (record && record.originalBlob instanceof Blob)
    ? URL.createObjectURL(record.originalBlob)
    : (originalBlob instanceof Blob ? URL.createObjectURL(originalBlob) : null);
  try {
    applyLoadedPhotoToEditor(img, objectUrl, record, { originalFileUrl: origFileUrl });
    if (fallbackNotice) {
      showToast(fallbackNotice);
    }
  } catch (err) {
    if (origFileUrl && origFileUrl !== activeOriginalFileUrl) {
      URL.revokeObjectURL(origFileUrl);
    }
    if (activeObjectUrl !== objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
    throw err;
  }
  return { cancelled: false, savedToDb: Boolean(opts.alreadyInDb) };
}

async function loadDecodedImageIntoEditor(decodedImg, record) {
  const objectUrl = decodedImg._tempObjectUrl || URL.createObjectURL(record.originalBlob);
  const origFileUrl = record && record.originalBlob instanceof Blob
    ? URL.createObjectURL(record.originalBlob)
    : null;
  try {
    applyLoadedPhotoToEditor(decodedImg, objectUrl, record, { originalFileUrl: origFileUrl });
    if (decodedImg._fallbackNotice) {
      showToast(decodedImg._fallbackNotice);
    }
  } catch (err) {
    if (origFileUrl && origFileUrl !== activeOriginalFileUrl) {
      URL.revokeObjectURL(origFileUrl);
    }
    if (activeObjectUrl !== objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
    throw err;
  }
}

// Decodes an imported blob using magic-byte format detection + codec routing
async function decodeForImport(blob, hint) {
  const decoded = await decodeImageBlob(blob, hint);
  decoded.img._tempObjectUrl = decoded.objectUrl;
  decoded.img._detectedFormat = decoded.format || '';
  decoded.img._fallbackNotice = decoded.fallbackNotice || '';
  return decoded.img;
}

/**
 * Releases unused WebGL textures, preview canvases, and Object URLs when
 * switching photos, deleting the active photo, or clearing all data.
 */
function releaseEditorResources(nextObjectUrlToKeep, options) {
  const opts = options || {};
  if (!opts.preserveRawJob) {
    cancelActiveRawJob();
  }
  if (renderFrameId !== null) {
    cancelAnimationFrame(renderFrameId);
    renderFrameId = null;
  }
  cancelScheduledHistogramUpdates();
  hideAutosaveIndicator();
  previewSourcePixelsCache = null;
  isShowingOriginalImg = false;
  if (showOriginalBtn) {
    showOriginalBtn.classList.remove('is-active');
    showOriginalBtn.setAttribute('aria-pressed', 'false');
  }
  if (originalCompareImgEl) {
    originalCompareImgEl.classList.add('is-hidden');
    originalCompareImgEl.removeAttribute('src');
    originalCompareImgEl.style.width = '';
    originalCompareImgEl.style.height = '';
    originalCompareImgEl.style.transform = '';
  }
  if (editorCanvas) {
    editorCanvas.classList.remove('is-hidden');
  }
  if (compareBadgeEl) {
    compareBadgeEl.textContent = 'Original';
    compareBadgeEl.classList.add('is-hidden');
  }
  if (activeOriginalFileUrl && activeOriginalFileUrl !== opts.keepOriginalFileUrl) {
    URL.revokeObjectURL(activeOriginalFileUrl);
    activeOriginalFileUrl = null;
  }

  if (originalImage && (!nextObjectUrlToKeep || activeObjectUrl !== nextObjectUrlToKeep)) {
    disposeDecodedSource(originalImage);
  }

  if (activeObjectUrl && activeObjectUrl !== nextObjectUrlToKeep) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }

  if (!nextObjectUrlToKeep) {
    activePhotoMeta = null;
    originalImage = null;
    cropSessionBaseline = null;
    historyStack = [];
    historyIndex = -1;
    setRawPreviewOnlyUI(false);
    resetZoomToFit({ skipTransform: true });
    clearZoomDetailTile();
    if (zoomDetailSourceCanvas) {
      zoomDetailSourceCanvas.width = 1;
      zoomDetailSourceCanvas.height = 1;
    }
    applyZoomTransform();
    syncZoomControlsUI();
    previewSourceCanvas.width = 1;
    previewSourceCanvas.height = 1;
    presetThumbSourceCanvas.width = 1;
    presetThumbSourceCanvas.height = 1;
    histSampleCanvas.width = 1;
    histSampleCanvas.height = 1;
    clipWorkCanvas.width = 1;
    clipWorkCanvas.height = 1;
    if (editorCanvas) {
      editorCanvas.width = 1;
      editorCanvas.height = 1;
    }
    hideClippingOverlay();
    clearHistogramCanvas();
    if (openEditorBtn) {
      openEditorBtn.classList.add('is-hidden');
    }
    if (typeof closeCopyEditsModal === 'function') closeCopyEditsModal();
    if (typeof closeSnapshotNameModal === 'function') closeSnapshotNameModal();
    if (typeof renderSnapshotsList === 'function') renderSnapshotsList();
    if (typeof renderHistoryList === 'function') renderHistoryList();
    setControlsEnabled(false);
    updateDimensionsLabel();
  }

  if (typeof exitWbEyedropperMode === 'function') {
    exitWbEyedropperMode({ silent: true });
  }
  if (typeof adjustmentEngine.releaseMemory === 'function') {
    adjustmentEngine.releaseMemory();
  } else {
    adjustmentEngine.resetSourceCache();
  }
}

function normalizePhotoSnapshotsList(rawSnapshots) {
  if (!Array.isArray(rawSnapshots)) return [];
  const seen = new Set();
  const list = [];
  for (let i = 0; i < rawSnapshots.length; i += 1) {
    const item = rawSnapshots[i];
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' && item.id.trim()
      ? item.id.trim()
      : generateId('snap');
    if (seen.has(id)) continue;
    seen.add(id);
    const createdAt = typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
      ? item.createdAt
      : Date.now();
    const name = typeof item.name === 'string' && item.name.trim()
      ? item.name.trim()
      : 'Snapshot';
    list.push({
      id,
      name,
      createdAt,
      editState: mergeWithDefaultEditState(item.editState)
    });
  }
  return list;
}

function applyLoadedPhotoToEditor(img, objectUrl, record, options = {}) {
  const srcW = getSourceWidth(img);
  const srcH = getSourceHeight(img);
  if (!img || !srcW || !srcH) {
    throw new Error('Cannot open photo with empty dimensions.');
  }

  const nextOrigFileUrl = options.originalFileUrl ||
    (record && record.originalBlob instanceof Blob ? URL.createObjectURL(record.originalBlob) : null);

  // Free WebGL textures and old image backing buffers from the previous photo first
  releaseEditorResources(objectUrl, { keepOriginalFileUrl: nextOrigFileUrl });
  activeObjectUrl = objectUrl;
  activeOriginalFileUrl = nextOrigFileUrl;

  originalImage = img;
  activePhotoMeta = {
    id: (record && record.id) || generateId('photo'),
    name: (record && record.name) || 'Photo',
    originalFormat: (record && record.originalFormat) || img._detectedFormat || '',
    mimeType: (record && record.mimeType) || '',
    width: srcW,
    height: srcH,
    cameraWhiteBalance: (record && record.cameraWhiteBalance) || null,
    rawFullWidth: (record && record.rawFullWidth) || 0,
    rawFullHeight: (record && record.rawFullHeight) || 0,
    rawPreviewOnly: Boolean(record && record.rawPreviewOnly),
    rating: normalizePhotoRating(record && record.rating),
    flag: normalizePhotoFlag(record && record.flag),
    albumIds: Array.isArray(record && record.albumIds) ? [...record.albumIds] : [],
    snapshots: normalizePhotoSnapshotsList(record && record.snapshots),
    dateTaken: (record && record.dateTaken) || 0,
    fallbackOriginalBlob: (record && record.fallbackOriginalBlob) || null,
    createdAt: (record && record.createdAt) || Date.now()
  };
  setRawPreviewOnlyUI(activePhotoMeta.rawPreviewOnly);

  // Reveal editor stage BEFORE measuring CSS stage width * DPR for previewSourceCanvas
  showEditorScreen();
  buildDownscaledPreviewSource(img);
  buildPresetThumbSource(img);

  // Restore saved edit values safely (including legacy or maskless records)
  const restored = mergeWithDefaultEditState(record && record.editState);
  Object.assign(editState, restored);
  editState.grading = cloneGradingState(restored.grading);
  editState.hsl = cloneHslState(restored.hsl);
  editState.curve = curveUtils.cloneCurves(restored.curve);
  editState.masks = maskUtils.cloneMasks(restored.masks);
  editState.spots = spotUtils.cloneSpots(restored.spots);
  editState.crop = sanitizeCrop(restored.crop);

  selectedMaskId = editState.masks.length > 0 ? editState.masks[0].id : null;
  pendingDrawMaskId = null;
  showMaskOverlay = false;
  brushEraseMode = false;
  brushCursorPos = null;
  selectedSpotIndex = editState.spots.length > 0 ? editState.spots.length - 1 : -1;
  showSpotsOverlay = false;
  spotDragState = null;
  resetZoomToFit({ skipTransform: true });
  clearZoomDetailTile();

  // Reset Undo/Redo history cleanly for the newly opened photo
  const initialLabel = doesEditStateHaveEdits(editState) ? 'Opened edits' : 'Original';
  historyStack = [{ label: initialLabel, state: cloneEditState(editState) }];
  historyIndex = 0;
  cropSessionBaseline = captureCropBaseline();

  syncAllControlsFromEditState();
  setControlsEnabled(true);
  renderSnapshotsList();
  renderHistoryList();
  renderPreview();
  syncZoomControlsUI();
  updateDimensionsLabel();
  if (activeTab === 'crop') {
    requestAnimationFrame(updateCropOverlayLayout);
  }
  if (activeTab === 'masks') {
    requestAnimationFrame(updateMaskOverlayLayout);
  }
  if (activeTab === 'spot') {
    requestAnimationFrame(updateSpotOverlayLayout);
  }
  if (activeTab === 'presets') {
    renderPresetCards();
  }

  // Inform user when a large PSD uses a scaled preview for smooth editing
  if (
    activePhotoMeta.originalFormat === 'psd' &&
    Math.max(srcW, srcH) > MAX_PSD_PREVIEW_THRESHOLD
  ) {
    showToast('Large PSD preview scaled down (full size kept for export)');
  }
}

function buildDownscaledPreviewSource(img) {
  const srcW = getSourceWidth(img);
  const srcH = getSourceHeight(img);
  const longest = Math.max(srcW, srcH);
  const targetMaxDim = getTargetPreviewDimension();
  const scale = longest > targetMaxDim ? targetMaxDim / longest : 1;

  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  if (!previewSourceCtx) {
    throw new Error('2D canvas context unavailable for preview.');
  }
  drawResampledStepwise(img, 0, 0, srcW, srcH, w, h, previewSourceCanvas, previewSourceCtx);
  previewSourcePixelsCache = null;
}

function buildPresetThumbSource(img) {
  const srcW = getSourceWidth(img);
  const srcH = getSourceHeight(img);
  const longest = Math.max(srcW, srcH) || 1;
  const scale = longest > PRESET_THUMB_SIZE ? PRESET_THUMB_SIZE / longest : 1;
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  drawResampledStepwise(img, 0, 0, srcW, srcH, w, h, presetThumbSourceCanvas, presetThumbSourceCtx);
}

function hideAutosaveIndicator() {
  clearTimeout(autosaveIndicatorTimerId);
  if (!autosaveIndicatorEl) return;
  autosaveIndicatorEl.classList.remove('is-visible');
  autosaveIndicatorEl.classList.add('is-hidden');
}

function showAutosaveIndicator() {
  if (!autosaveIndicatorEl || !originalImage) return;
  clearTimeout(autosaveIndicatorTimerId);
  autosaveIndicatorEl.classList.remove('is-hidden');
  requestAnimationFrame(() => {
    if (autosaveIndicatorEl) {
      autosaveIndicatorEl.classList.add('is-visible');
    }
  });
  autosaveIndicatorTimerId = setTimeout(() => {
    if (!autosaveIndicatorEl) return;
    autosaveIndicatorEl.classList.remove('is-visible');
    setTimeout(() => {
      if (autosaveIndicatorEl && !autosaveIndicatorEl.classList.contains('is-visible')) {
        autosaveIndicatorEl.classList.add('is-hidden');
      }
    }, 220);
  }, 1800);
}

/**
 * Persists updated editState and a fresh ~300px thumbnail to IndexedDB.
 * Leaves the untouched originalBlob in `photo_originals` completely intact.
 */
function autoSaveActivePhoto() {
  if (!activePhotoMeta || !originalImage || !previewSourceCanvas.width || !previewSourceCanvas.height) {
    return Promise.resolve();
  }

  const targetPhotoId = activePhotoMeta.id;
  const task = (async () => {
    const thumbRenderCanvas = document.createElement('canvas');
    try {
      const adjusted = adjustmentEngine.process(
        previewSourceCanvas,
        previewSourceCanvas.width,
        previewSourceCanvas.height,
        editState
      );
      const thumbRenderCtx = thumbRenderCanvas.getContext('2d');
      renderTransformedFrame(
        adjusted,
        previewSourceCanvas.width,
        previewSourceCanvas.height,
        thumbRenderCanvas,
        thumbRenderCtx,
        true
      );
      const thumbnailBlob = await createThumbnailBlob(thumbRenderCanvas, LIBRARY_THUMB_SIZE);

      await storageDb.savePhoto({
        id: targetPhotoId,
        name: activePhotoMeta.name,
        originalFormat: activePhotoMeta.originalFormat || '',
        mimeType: activePhotoMeta.mimeType || '',
        thumbnailBlob,
        width: activePhotoMeta.width,
        height: activePhotoMeta.height,
        cameraWhiteBalance: activePhotoMeta.cameraWhiteBalance || null,
        rawFullWidth: activePhotoMeta.rawFullWidth || 0,
        rawFullHeight: activePhotoMeta.rawFullHeight || 0,
        rawPreviewOnly: Boolean(activePhotoMeta.rawPreviewOnly),
        rating: normalizePhotoRating(activePhotoMeta.rating),
        flag: normalizePhotoFlag(activePhotoMeta.flag),
        albumIds: Array.isArray(activePhotoMeta.albumIds) ? activePhotoMeta.albumIds : [],
        snapshots: normalizePhotoSnapshotsList(activePhotoMeta.snapshots),
        dateTaken: activePhotoMeta.dateTaken || 0,
        editState: cloneEditState(editState),
        hasEdits: hasActiveEdits(),
        createdAt: activePhotoMeta.createdAt,
        updatedAt: Date.now()
      });

      if (activePhotoMeta && activePhotoMeta.id === targetPhotoId) {
        showAutosaveIndicator();
      }
    } catch (err) {
      console.warn('Auto-save failed:', err);
      showErrorToast('Could not save edits', err);
    } finally {
      thumbRenderCanvas.width = 0;
      thumbRenderCanvas.height = 0;
    }
  })();

  pendingAutoSavePromise = task;
  task.finally(() => {
    if (pendingAutoSavePromise === task) {
      pendingAutoSavePromise = null;
    }
  });
  return task;
}

// ============================================================================
// 7. Undo / Redo History Management (Non-Destructive, >= 50 Steps)
// ============================================================================

function areMasksEqual(masksA, masksB) {
  const a = Array.isArray(masksA) ? masksA : [];
  const b = Array.isArray(masksB) ? masksB : [];
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const ma = a[i];
    const mb = b[i];
    if (!ma || !mb || ma.id !== mb.id || ma.type !== mb.type) return false;
    for (let k = 0; k < maskUtils.MASK_ADJUST_KEYS.length; k += 1) {
      const key = maskUtils.MASK_ADJUST_KEYS[k];
      if ((ma[key] || 0) !== (mb[key] || 0)) return false;
    }
    if (ma.type === 'brush') {
      if (
        ma.brushSize !== mb.brushSize ||
        ma.feather !== mb.feather ||
        ma.flow !== mb.flow ||
        ma.maskWidth !== mb.maskWidth ||
        ma.maskHeight !== mb.maskHeight ||
        (ma.maskVersion || 0) !== (mb.maskVersion || 0)
      ) {
        return false;
      }
    } else if (ma.type === 'radial') {
      if (
        ma.cx !== mb.cx ||
        ma.cy !== mb.cy ||
        ma.rx !== mb.rx ||
        ma.ry !== mb.ry ||
        ma.angle !== mb.angle ||
        ma.feather !== mb.feather ||
        Boolean(ma.invert) !== Boolean(mb.invert)
      ) {
        return false;
      }
    } else {
      if (ma.x1 !== mb.x1 || ma.y1 !== mb.y1 || ma.x2 !== mb.x2 || ma.y2 !== mb.y2) {
        return false;
      }
    }
  }
  return true;
}

function areSpotsEqual(spotsA, spotsB) {
  const a = Array.isArray(spotsA) ? spotsA : [];
  const b = Array.isArray(spotsB) ? spotsB : [];
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const sa = a[i];
    const sb = b[i];
    if (!sa || !sb) return false;
    if (
      Math.abs((sa.x || 0) - (sb.x || 0)) > 1e-5 ||
      Math.abs((sa.y || 0) - (sb.y || 0)) > 1e-5 ||
      Math.abs((sa.sourceX || 0) - (sb.sourceX || 0)) > 1e-5 ||
      Math.abs((sa.sourceY || 0) - (sb.sourceY || 0)) > 1e-5 ||
      Math.abs((sa.radius || 0) - (sb.radius || 0)) > 1e-5 ||
      (sa.opacity ?? 100) !== (sb.opacity ?? 100) ||
      (sa.mode || 'heal') !== (sb.mode || 'heal')
    ) {
      return false;
    }
  }
  return true;
}

function areGradingStatesEqual(a, b) {
  const ga = cloneGradingState(a);
  const gb = cloneGradingState(b);
  if (ga.blending !== gb.blending || ga.balance !== gb.balance) return false;
  for (let i = 0; i < GRADING_WHEEL_KEYS.length; i += 1) {
    const zone = GRADING_WHEEL_KEYS[i];
    if (
      ga[zone].hue !== gb[zone].hue ||
      ga[zone].sat !== gb[zone].sat ||
      ga[zone].lum !== gb[zone].lum
    ) {
      return false;
    }
  }
  return true;
}

function areStatesEqual(a, b) {
  if (!a || !b) return a === b;
  if (a.rotation !== b.rotation || a.straighten !== b.straighten) return false;
  if (normalizeWbPresetKey(a.whiteBalancePreset) !== normalizeWbPresetKey(b.whiteBalancePreset)) return false;
  for (let i = 0; i < ADJUSTMENT_KEYS.length; i += 1) {
    const k = ADJUSTMENT_KEYS[i];
    if ((a[k] || 0) !== (b[k] || 0)) return false;
  }
  for (let i = 0; i < DETAIL_ALL_KEYS.length; i += 1) {
    const k = DETAIL_ALL_KEYS[i];
    const def = getAdjustmentDefaultValue(k);
    const va = typeof a[k] === 'number' && Number.isFinite(a[k]) ? a[k] : def;
    const vb = typeof b[k] === 'number' && Number.isFinite(b[k]) ? b[k] : def;
    if (Math.abs(va - vb) > 1e-4) return false;
  }
  for (let i = 0; i < EFFECTS_ALL_KEYS.length; i += 1) {
    const k = EFFECTS_ALL_KEYS[i];
    const def = getAdjustmentDefaultValue(k);
    const va = typeof a[k] === 'number' && Number.isFinite(a[k]) ? a[k] : def;
    const vb = typeof b[k] === 'number' && Number.isFinite(b[k]) ? b[k] : def;
    if (Math.abs(va - vb) > 1e-4) return false;
  }
  if (!areGradingStatesEqual(a.grading, b.grading)) return false;
  const ca = a.crop || {};
  const cb = b.crop || {};
  if (
    ca.aspect !== cb.aspect ||
    ca.x !== cb.x ||
    ca.y !== cb.y ||
    ca.width !== cb.width ||
    ca.height !== cb.height ||
    (ca.aspect === 'custom' && (ca.customW !== cb.customW || ca.customH !== cb.customH))
  ) {
    return false;
  }
  for (let i = 0; i < HSL_COLOR_KEYS.length; i += 1) {
    const cKey = HSL_COLOR_KEYS[i];
    const ha = (a.hsl && a.hsl[cKey]) || {};
    const hb = (b.hsl && b.hsl[cKey]) || {};
    for (let p = 0; p < HSL_PROPS.length; p += 1) {
      const prop = HSL_PROPS[p];
      if ((ha[prop] || 0) !== (hb[prop] || 0)) return false;
    }
  }
  if (!areCurvesEqual(a.curve, b.curve)) return false;
  if (!areMasksEqual(a.masks, b.masks)) return false;
  return areSpotsEqual(a.spots, b.spots);
}

const HISTORY_KEY_LABELS = {
  exposure: 'Exposure',
  brightness: 'Brightness',
  contrast: 'Contrast',
  highlights: 'Highlights',
  shadows: 'Shadows',
  whites: 'Whites',
  blacks: 'Blacks',
  temperature: 'Temp',
  tint: 'Tint',
  vibrance: 'Vibrance',
  saturation: 'Saturation',
  texture: 'Texture',
  clarity: 'Clarity',
  dehaze: 'Dehaze',
  sharpenAmount: 'Sharpening',
  sharpenRadius: 'Sharpen Radius',
  sharpenDetail: 'Sharpen Detail',
  sharpenMasking: 'Sharpen Masking',
  nrLuminance: 'Noise Reduction',
  nrColor: 'Color NR',
  vignetteAmount: 'Vignette',
  vignetteMidpoint: 'Vignette Midpoint',
  vignetteRoundness: 'Vignette Roundness',
  vignetteFeather: 'Vignette Feather',
  grainAmount: 'Grain',
  grainSize: 'Grain Size',
  grainRoughness: 'Grain Roughness',
  straighten: 'Straighten'
};

function getHistoryEntryState(entry) {
  if (!entry || typeof entry !== 'object') return createDefaultEditState();
  return entry.state && typeof entry.state === 'object' ? entry.state : entry;
}

function getHistoryEntryLabel(entry, index) {
  if (entry && typeof entry === 'object' && typeof entry.label === 'string' && entry.label.trim()) {
    return entry.label.trim();
  }
  return index === 0 ? 'Original' : `Edit ${index}`;
}

function formatCropAspectLabel(aspect) {
  if (!aspect || aspect === 'free') return 'Free';
  if (aspect === 'original') return 'Original';
  if (aspect === 'custom') return 'Custom';
  return aspect;
}

/**
 * Generates a short human-readable History entry name by comparing `prev` to `next`.
 */
function deriveHistoryStepLabel(prev, next) {
  if (!prev) return 'Original';
  if (!doesEditStateHaveEdits(next)) return 'Reset all edits';

  const changedScalarKeys = [];
  [...ADJUSTMENT_KEYS, ...DETAIL_ALL_KEYS, ...EFFECTS_ALL_KEYS].forEach((k) => {
    const def = getAdjustmentDefaultValue(k);
    const va = typeof prev[k] === 'number' && Number.isFinite(prev[k]) ? prev[k] : def;
    const vb = typeof next[k] === 'number' && Number.isFinite(next[k]) ? next[k] : def;
    if (Math.abs(va - vb) > 1e-4) {
      changedScalarKeys.push(k);
    }
  });

  if (
    changedScalarKeys.length === 1 &&
    areGradingStatesEqual(prev.grading, next.grading) &&
    areCurvesEqual(prev.curve, next.curve) &&
    areMasksEqual(prev.masks, next.masks) &&
    areSpotsEqual(prev.spots, next.spots) &&
    prev.rotation === next.rotation &&
    Math.abs((prev.straighten || 0) - (next.straighten || 0)) <= 1e-4
  ) {
    const key = changedScalarKeys[0];
    const title = HISTORY_KEY_LABELS[key] || key;
    const valStr = formatSliderReadout(key, next[key]);
    return `${title} ${valStr}`;
  }

  // Color Grading wheels & global controls
  if (!areGradingStatesEqual(prev.grading, next.grading)) {
    const ga = cloneGradingState(prev.grading);
    const gb = cloneGradingState(next.grading);
    for (let i = 0; i < GRADING_WHEEL_KEYS.length; i += 1) {
      const z = GRADING_WHEEL_KEYS[i];
      if (ga[z].hue !== gb[z].hue || ga[z].sat !== gb[z].sat || ga[z].lum !== gb[z].lum) {
        const zoneName = z.charAt(0).toUpperCase() + z.slice(1);
        return `Grading ${zoneName}`;
      }
    }
    if (ga.blending !== gb.blending) return `Grading Blending ${gb.blending}`;
    if (ga.balance !== gb.balance) return `Grading Balance ${gb.balance > 0 ? '+' + gb.balance : gb.balance}`;
    return 'Color Grading';
  }

  // HSL adjustments
  for (let i = 0; i < HSL_COLOR_KEYS.length; i += 1) {
    const color = HSL_COLOR_KEYS[i];
    const ha = (prev.hsl && prev.hsl[color]) || {};
    const hb = (next.hsl && next.hsl[color]) || {};
    for (let p = 0; p < HSL_PROPS.length; p += 1) {
      const prop = HSL_PROPS[p];
      if ((ha[prop] || 0) !== (hb[prop] || 0)) {
        const colorName = HSL_COLOR_LABELS[color] || color;
        const propName = prop === 'hue' ? 'Hue' : prop === 'sat' ? 'Sat' : 'Lum';
        const val = hb[prop] || 0;
        return `HSL ${colorName} ${propName} ${val > 0 ? '+' + val : val}`;
      }
    }
  }

  // Tone Curve channels
  if (!areCurvesEqual(prev.curve, next.curve)) {
    const chLabels = { rgb: 'RGB', red: 'Red', green: 'Green', blue: 'Blue' };
    const channels = ['rgb', 'red', 'green', 'blue'];
    for (let i = 0; i < channels.length; i += 1) {
      const ch = channels[i];
      const ca = (prev.curve && prev.curve[ch]) || [];
      const cb = (next.curve && next.curve[ch]) || [];
      if (JSON.stringify(ca) !== JSON.stringify(cb)) {
        return curveUtils.isChannelCurveIdentity(cb)
          ? `Reset Curve ${chLabels[ch]}`
          : `Curve ${chLabels[ch]}`;
      }
    }
    return 'Tone Curve';
  }

  // Masks
  if (!areMasksEqual(prev.masks, next.masks)) {
    const ma = Array.isArray(prev.masks) ? prev.masks : [];
    const mb = Array.isArray(next.masks) ? next.masks : [];
    if (mb.length > ma.length) {
      const added = mb[mb.length - 1];
      const kind = added && added.type === 'radial' ? 'Radial' : added && added.type === 'brush' ? 'Brush' : 'Linear';
      return `${kind} Mask added`;
    }
    if (mb.length < ma.length) return 'Mask deleted';
    return 'Mask edited';
  }

  // Spots
  if (!areSpotsEqual(prev.spots, next.spots)) {
    const sa = Array.isArray(prev.spots) ? prev.spots : [];
    const sb = Array.isArray(next.spots) ? next.spots : [];
    if (sb.length > sa.length) {
      const added = sb[sb.length - 1];
      return added && added.mode === 'clone' ? 'Spot clone added' : 'Spot heal added';
    }
    if (sb.length < sa.length) return 'Spot deleted';
    return 'Spot edited';
  }

  // Crop / Rotation / Straighten
  const rotChanged = prev.rotation !== next.rotation;
  const strChanged = Math.abs((prev.straighten || 0) - (next.straighten || 0)) > 1e-4;
  const ca = prev.crop || {};
  const cb = next.crop || {};
  const cropChanged =
    ca.aspect !== cb.aspect ||
    Math.abs((ca.x || 0) - (cb.x || 0)) > 1e-4 ||
    Math.abs((ca.y || 0) - (cb.y || 0)) > 1e-4 ||
    Math.abs((ca.width || 1) - (cb.width || 1)) > 1e-4 ||
    Math.abs((ca.height || 1) - (cb.height || 1)) > 1e-4;

  if (cropChanged && !rotChanged && !strChanged) {
    return `Crop ${formatCropAspectLabel(cb.aspect)}`;
  }
  if (rotChanged && !cropChanged && !strChanged) {
    return next.rotation === 0 ? 'Reset rotation' : `Rotate ${next.rotation}°`;
  }
  if (strChanged && !cropChanged && !rotChanged) {
    return `Straighten ${formatSliderReadout('straighten', next.straighten || 0)}`;
  }
  if (cropChanged || rotChanged || strChanged) {
    return 'Crop & Rotate';
  }

  if (changedScalarKeys.length > 1) {
    return `${HISTORY_KEY_LABELS[changedScalarKeys[0]] || 'Edit'} adjusted`;
  }
  return 'Adjustment';
}

/**
 * Records a single history step containing ONLY the lightweight `editState`
 * values (never image pixel buffers) when a user finishes a change.
 * Keeps up to MAX_HISTORY_STEPS (60) snapshots in memory for the active photo.
 */
function commitHistoryStep(explicitLabel) {
  if (!originalImage) return;
  const snapshot = cloneEditState(editState);
  const currentEntry = historyIndex >= 0 ? historyStack[historyIndex] : null;
  const currentState = currentEntry ? getHistoryEntryState(currentEntry) : null;

  // Skip recording if nothing actually changed from the current history step
  if (currentState && areStatesEqual(currentState, snapshot)) {
    return;
  }

  // Discard any forward redo branch once a new edit is committed
  if (historyIndex < historyStack.length - 1) {
    historyStack = historyStack.slice(0, historyIndex + 1);
  }

  const label = typeof explicitLabel === 'string' && explicitLabel.trim()
    ? explicitLabel.trim()
    : deriveHistoryStepLabel(currentState, snapshot);

  historyStack.push({ label, state: snapshot });
  if (historyStack.length > MAX_HISTORY_STEPS) {
    historyStack.shift();
  }
  historyIndex = historyStack.length - 1;

  syncActionButtons();
  renderHistoryList();
  autoSaveActivePhoto();
}

/**
 * Steps backward one history snapshot and re-renders from the untouched original.
 */
function undoEdit() {
  if (historyIndex <= 0) return;
  if (isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }
  historyIndex -= 1;
  restoreSnapshot(getHistoryEntryState(historyStack[historyIndex]));
}

/**
 * Steps forward one history snapshot and re-renders from the untouched original.
 */
function redoEdit() {
  if (historyIndex >= historyStack.length - 1) return;
  if (isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }
  historyIndex += 1;
  restoreSnapshot(getHistoryEntryState(historyStack[historyIndex]));
}

/**
 * Jumps directly to any entry in the current photo's in-memory History list.
 */
function jumpToHistoryIndex(targetIndex) {
  if (!originalImage) return;
  if (targetIndex < 0 || targetIndex >= historyStack.length) return;
  if (targetIndex === historyIndex) return;
  if (isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }
  historyIndex = targetIndex;
  restoreSnapshot(getHistoryEntryState(historyStack[historyIndex]));
}

function renderHistoryList() {
  if (!historyListEl) return;
  historyListEl.textContent = '';

  const total = historyStack.length;
  if (historyStepLabelEl) {
    if (total === 0) {
      historyStepLabelEl.textContent = '0 steps';
    } else {
      historyStepLabelEl.textContent = `Step ${Math.max(1, historyIndex + 1)} of ${total}`;
    }
  }

  if (total === 0) return;

  const frag = document.createDocumentFragment();
  for (let i = 0; i < total; i += 1) {
    const entry = historyStack[i];
    const isCurrent = i === historyIndex;
    const isFuture = i > historyIndex;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'history-step-btn';
    if (isCurrent) btn.classList.add('is-current');
    if (isFuture) btn.classList.add('is-redo-future');
    btn.setAttribute('role', 'listitem');
    btn.setAttribute('aria-current', isCurrent ? 'step' : 'false');

    const label = getHistoryEntryLabel(entry, i);
    const left = document.createElement('span');
    left.className = 'history-step-left';

    const idxPill = document.createElement('span');
    idxPill.className = 'history-step-index';
    idxPill.textContent = String(i + 1);

    const nameEl = document.createElement('span');
    nameEl.className = 'history-step-name';
    nameEl.textContent = label;

    left.appendChild(idxPill);
    left.appendChild(nameEl);
    btn.appendChild(left);

    if (isCurrent) {
      const tag = document.createElement('span');
      tag.className = 'history-step-tag';
      tag.textContent = 'Current';
      btn.appendChild(tag);
    }

    btn.addEventListener('click', () => jumpToHistoryIndex(i));
    frag.appendChild(btn);
  }

  historyListEl.appendChild(frag);
  if (activeTab === 'history') {
    const activeEl = historyListEl.querySelector('.history-step-btn.is-current');
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }
}

/**
 * Restores a saved `editState` snapshot into all UI controls, refreshes the
 * non-destructive preview, updates Undo/Redo button states, and auto-saves.
 */
function restoreSnapshot(snapshot) {
  const restored = cloneEditState(snapshot);
  Object.assign(editState, restored);
  editState.grading = cloneGradingState(restored.grading);
  editState.hsl = cloneHslState(restored.hsl);
  editState.curve = curveUtils.cloneCurves(restored.curve);
  editState.masks = maskUtils.cloneMasks(restored.masks);
  editState.spots = spotUtils.cloneSpots(restored.spots);
  editState.crop = sanitizeCrop(restored.crop);
  cropSessionBaseline = captureCropBaseline();
  ensureValidSelectedMask();
  ensureValidSelectedSpot();

  syncAllControlsFromEditState();
  renderHistoryList();
  renderPreview();
  updateDimensionsLabel();
  if (activeTab === 'crop') {
    requestAnimationFrame(updateCropOverlayLayout);
  }
  if (activeTab === 'curve') {
    requestAnimationFrame(drawCurveGraph);
  }
  if (activeTab === 'masks') {
    requestAnimationFrame(updateMaskOverlayLayout);
  }
  if (activeTab === 'spot') {
    requestAnimationFrame(updateSpotOverlayLayout);
  }
  if (activeTab === 'presets') {
    updateActivePresetHighlight();
  }
  autoSaveActivePhoto();
}

// ============================================================================
// 8. Geometry Helpers, Crop Session & Preview Rendering
// ============================================================================

function getOrientedDimensions(srcW, srcH, rotationDeg) {
  if (Math.abs(rotationDeg) % 180 === 90) {
    return { width: srcH, height: srcW };
  }
  return { width: srcW, height: srcH };
}

function computeStraightenScale(frameW, frameH, straightenDeg) {
  if (!straightenDeg) return 1;
  const rad = (Math.abs(straightenDeg) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return Math.max(
    cos + (frameH / frameW) * sin,
    (frameW / frameH) * sin + cos
  );
}

/**
 * Captures a lightweight snapshot of geometry fields (crop, rotation, straighten)
 * so the Crop tab can commit all adjustments in a single Undo/Redo step on Apply
 * or revert cleanly on Cancel.
 */
function captureCropBaseline() {
  return {
    crop: sanitizeCrop(editState.crop),
    rotation: editState.rotation,
    straighten: editState.straighten
  };
}

/**
 * Checks whether the current geometry state differs from `cropSessionBaseline`.
 */
function cropHasPendingChanges() {
  if (!cropSessionBaseline) return false;
  const base = cropSessionBaseline;
  if (editState.rotation !== base.rotation || Math.abs(editState.straighten - base.straighten) > 1e-4) {
    return true;
  }
  const cur = editState.crop;
  const bc = base.crop;
  if (
    cur.aspect !== bc.aspect ||
    Math.abs(cur.x - bc.x) > 1e-4 ||
    Math.abs(cur.y - bc.y) > 1e-4 ||
    Math.abs(cur.width - bc.width) > 1e-4 ||
    Math.abs(cur.height - bc.height) > 1e-4
  ) {
    return true;
  }
  if (cur.aspect === 'custom' && (cur.customW !== bc.customW || cur.customH !== bc.customH)) {
    return true;
  }
  return false;
}

/**
 * Resolves the numeric width/height aspect ratio for the given crop setting,
 * or returns `null` when Free mode is active.
 */
function resolveCropTargetRatio(cropObj) {
  const c = cropObj || editState.crop;
  const spec = ASPECT_RATIOS[c.aspect];
  if (typeof spec === 'number' && spec > 0) {
    return spec;
  }
  if (spec === 'original') {
    if (!originalImage) return null;
    const oriented = getOrientedDimensions(
      getSourceWidth(originalImage),
      getSourceHeight(originalImage),
      editState.rotation
    );
    return oriented.width / Math.max(1, oriented.height);
  }
  if (spec === 'custom') {
    const cw = Number(c.customW);
    const ch = Number(c.customH);
    if (Number.isFinite(cw) && cw > 0 && Number.isFinite(ch) && ch > 0) {
      return cw / ch;
    }
    return 4 / 5;
  }
  return null;
}

/**
 * Fits the largest possible crop rectangle of `targetRatio` (pixel width / pixel height)
 * centered on the currently oriented photo frame.
 */
function fitCenteredCropForRatio(targetRatio) {
  if (!targetRatio || !originalImage) {
    editState.crop.x = 0;
    editState.crop.y = 0;
    editState.crop.width = 1;
    editState.crop.height = 1;
    return;
  }

  const oriented = getOrientedDimensions(
    getSourceWidth(originalImage),
    getSourceHeight(originalImage),
    editState.rotation
  );
  const frameRatio = oriented.width / Math.max(1, oriented.height);

  let normW = 1;
  let normH = 1;
  if (frameRatio > targetRatio) {
    normH = 1;
    normW = Math.min(1, (oriented.height * targetRatio) / oriented.width);
  } else {
    normW = 1;
    normH = Math.min(1, (oriented.width / targetRatio) / oriented.height);
  }

  editState.crop.width = normW;
  editState.crop.height = normH;
  editState.crop.x = (1 - normW) / 2;
  editState.crop.y = (1 - normH) / 2;
}

/**
 * Switches the active aspect preset and immediately fits the largest centered
 * crop box of that ratio. Inside the Crop tab, commits are deferred until Apply.
 */
function applyAspectPreset(aspectKey, options = {}) {
  if (!Object.prototype.hasOwnProperty.call(ASPECT_RATIOS, aspectKey)) return;
  editState.crop.aspect = aspectKey;

  if (!originalImage) {
    syncCropButtons();
    return;
  }

  if (aspectKey === 'free') {
    editState.crop.x = 0;
    editState.crop.y = 0;
    editState.crop.width = 1;
    editState.crop.height = 1;
  } else {
    const ratio = resolveCropTargetRatio(editState.crop);
    fitCenteredCropForRatio(ratio);
  }

  syncCropButtons();
  updateCropOverlayLayout();
  updateDimensionsLabel();
  syncActionButtons();
  scheduleHistogramUpdate({ immediate: true });
  if (options.commit) {
    commitHistoryStep();
    cropSessionBaseline = captureCropBaseline();
    syncCropButtons();
  }
}

/**
 * Swaps portrait <-> landscape orientation for the active crop ratio (e.g. 4:5 <-> 5:4,
 * Custom W:H swapped, or Original/Free box dimensions inverted) and re-centers.
 */
function flipCropOrientation() {
  if (!originalImage) return;
  const currentAspect = editState.crop.aspect;
  const oriented = getOrientedDimensions(
    getSourceWidth(originalImage),
    getSourceHeight(originalImage),
    editState.rotation
  );

  if (CROP_FLIP_PAIRS[currentAspect]) {
    applyAspectPreset(CROP_FLIP_PAIRS[currentAspect], { commit: false });
    return;
  }

  if (currentAspect === 'custom') {
    const prevW = editState.crop.customW || 4;
    const prevH = editState.crop.customH || 5;
    editState.crop.customW = prevH;
    editState.crop.customH = prevW;
    fitCenteredCropForRatio(resolveCropTargetRatio(editState.crop));
    syncCropButtons();
    updateCropOverlayLayout();
    updateDimensionsLabel();
    syncActionButtons();
    scheduleHistogramUpdate({ immediate: true });
    return;
  }

  if (currentAspect === 'original') {
    // Flipping "Original" produces its perpendicular ratio as Custom W:H
    editState.crop.aspect = 'custom';
    editState.crop.customW = oriented.height;
    editState.crop.customH = oriented.width;
    fitCenteredCropForRatio(resolveCropTargetRatio(editState.crop));
    syncCropButtons();
    updateCropOverlayLayout();
    updateDimensionsLabel();
    syncActionButtons();
    scheduleHistogramUpdate({ immediate: true });
    return;
  }

  // In Free or 1:1 mode, invert the current visual box aspect ratio and center it
  const boxPxW = Math.max(1, editState.crop.width * oriented.width);
  const boxPxH = Math.max(1, editState.crop.height * oriented.height);
  fitCenteredCropForRatio(boxPxH / boxPxW);
  syncCropButtons();
  updateCropOverlayLayout();
  updateDimensionsLabel();
  syncActionButtons();
  scheduleHistogramUpdate({ immediate: true });
}

/**
 * Commits all pending Crop / Rotate / Straighten changes as ONE Undo/Redo step.
 */
function applyCropChanges(options = {}) {
  if (!originalImage) return;
  const changed = cropHasPendingChanges();
  let label = `Crop ${formatCropAspectLabel(editState.crop && editState.crop.aspect)}`;
  if (cropSessionBaseline) {
    const rotChanged = editState.rotation !== cropSessionBaseline.rotation;
    const strChanged = Math.abs((editState.straighten || 0) - (cropSessionBaseline.straighten || 0)) > 1e-4;
    const ca = cropSessionBaseline.crop || {};
    const cb = editState.crop || {};
    const boxChanged =
      ca.aspect !== cb.aspect ||
      Math.abs((ca.x || 0) - (cb.x || 0)) > 1e-4 ||
      Math.abs((ca.y || 0) - (cb.y || 0)) > 1e-4 ||
      Math.abs((ca.width || 1) - (cb.width || 1)) > 1e-4 ||
      Math.abs((ca.height || 1) - (cb.height || 1)) > 1e-4;
    if (rotChanged && !boxChanged && !strChanged) {
      label = editState.rotation === 0 ? 'Reset rotation' : `Rotate ${editState.rotation}°`;
    } else if (strChanged && !boxChanged && !rotChanged) {
      label = `Straighten ${formatSliderReadout('straighten', editState.straighten || 0)}`;
    } else if ((rotChanged || strChanged) && boxChanged) {
      label = 'Crop & Rotate';
    }
  }
  commitHistoryStep(label);
  cropSessionBaseline = captureCropBaseline();
  syncCropButtons();
  syncActionButtons();
  if (!options.silent) {
    showToast(changed ? 'Crop applied' : 'Crop up to date');
  }
}

/**
 * Discards unapplied Crop / Rotate / Straighten edits made during this Crop session
 * without pushing any Undo/Redo history entry.
 */
function cancelCropChanges() {
  if (!originalImage || !cropSessionBaseline) return;
  const changed = cropHasPendingChanges();
  editState.crop = sanitizeCrop(cropSessionBaseline.crop);
  editState.rotation = cropSessionBaseline.rotation;
  editState.straighten = cropSessionBaseline.straighten;

  syncAllControlsFromEditState();
  renderPreview();
  updateDimensionsLabel();
  updateCropOverlayLayout();
  if (changed) {
    showToast('Crop cancelled');
  }
}

function renderTransformedFrame(
  adjustedSource,
  srcW,
  srcH,
  targetCanvas,
  targetCtx,
  applyCropBounds,
  stateOverride,
  renderOptions
) {
  const activeState = stateOverride || editState;
  const opts = renderOptions || {};
  const oriented = getOrientedDimensions(srcW, srcH, activeState.rotation);
  const crop = applyCropBounds
    ? activeState.crop
    : { x: 0, y: 0, width: 1, height: 1 };

  const croppedSrcW = Math.max(1, crop.width * oriented.width);
  const croppedSrcH = Math.max(1, crop.height * oriented.height);
  const outW = Math.max(1, Math.round(opts.targetOutW || croppedSrcW));
  const outH = Math.max(1, Math.round(opts.targetOutH || croppedSrcH));

  if (targetCanvas.width !== outW || targetCanvas.height !== outH) {
    targetCanvas.width = outW;
    targetCanvas.height = outH;
  }

  const totalAngleRad = ((activeState.rotation + activeState.straighten) * Math.PI) / 180;
  const fillScale = computeStraightenScale(oriented.width, oriented.height, activeState.straighten);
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

/**
 * Computes the backing pixel size for `#editor-canvas` from its displayed CSS size
 * multiplied by `devicePixelRatio`, ensuring the canvas is never stretched from a tiny buffer.
 */
function computeEditorCanvasTargetSize(srcW, srcH, applyCropBounds) {
  const oriented = getOrientedDimensions(srcW, srcH, editState.rotation);
  const crop = applyCropBounds
    ? (editState.crop || { x: 0, y: 0, width: 1, height: 1 })
    : { x: 0, y: 0, width: 1, height: 1 };
  const croppedW = Math.max(1, crop.width * oriented.width);
  const croppedH = Math.max(1, crop.height * oriented.height);

  const wrapW = Math.max(1, (canvasWrapperEl && canvasWrapperEl.clientWidth) || (stageEl && stageEl.clientWidth) || 320);
  const wrapH = Math.max(1, (canvasWrapperEl && canvasWrapperEl.clientHeight) || (stageEl && stageEl.clientHeight) || 320);
  const fitCssScale = Math.min(wrapW / croppedW, wrapH / croppedH);
  const dispCssW = croppedW * fitCssScale;
  const dispCssH = croppedH * fitCssScale;
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 4));

  const engineMaxTex = (adjustmentEngine && adjustmentEngine.maxTextureSize) || 4096;
  const maxDim = Math.min(4096, engineMaxTex);

  // Match displayed CSS dimensions * DPR (capped safely inside GPU canvas bounds;
  // when zoomed beyond MAX_PREVIEW_DIMENSION, zoomDetailCanvas renders full-res tiles).
  let cssW = dispCssW;
  let cssH = dispCssH;
  if (typeof zoomMode !== 'undefined' && zoomMode !== 'fit' && originalImage) {
    const zoomedRect = getDisplayedCanvasRect();
    if (zoomedRect.width > cssW && zoomedRect.height > cssH) {
      cssW = zoomedRect.width;
      cssH = zoomedRect.height;
    }
  }
  const zoomMaxCap = zoomMode !== 'fit' ? Math.min(MAX_PREVIEW_DIMENSION, maxDim) : maxDim;
  let targetW = Math.max(1, Math.round(cssW * dpr));
  let targetH = Math.max(1, Math.round(cssH * dpr));
  if (Math.max(targetW, targetH) > zoomMaxCap) {
    const capScale = zoomMaxCap / Math.max(targetW, targetH);
    targetW = Math.max(1, Math.round(targetW * capScale));
    targetH = Math.max(1, Math.round(targetH * capScale));
  }
  return { targetOutW: targetW, targetOutH: targetH };
}

let lastRenderErrorAt = 0;

function schedulePreviewRender() {
  if (renderFrameId !== null) return;
  renderFrameId = requestAnimationFrame(() => {
    renderFrameId = null;
    renderPreview({ fromDrag: true });
  });
}

function renderPreview(options = {}) {
  // Cancel any pending rAF render so we never render more than once per animation frame
  if (renderFrameId !== null) {
    cancelAnimationFrame(renderFrameId);
    renderFrameId = null;
  }
  if (!originalImage || !previewSourceCanvas.width || !previewSourceCanvas.height) return;
  if (!editorCtx) {
    showErrorToast('Editor canvas is unavailable.');
    return;
  }

  try {
    // Keep the plain <img> view cleanly separated when "Show original" toggle is active
    if (isShowingOriginalImg && originalCompareImgEl) {
      editorCanvas.classList.add('is-hidden');
      originalCompareImgEl.classList.remove('is-hidden');
      cropOverlayEl.classList.add('is-hidden');
      maskOverlayCanvas.classList.add('is-hidden');
      spotOverlayCanvas.classList.add('is-hidden');
      hideClippingOverlay();
      clearZoomDetailTile();
      applyZoomTransform();
      syncZoomControlsUI();
      return;
    }
    if (originalCompareImgEl) {
      originalCompareImgEl.classList.add('is-hidden');
    }
    editorCanvas.classList.remove('is-hidden');

    const srcW = previewSourceCanvas.width;
    const srcH = previewSourceCanvas.height;

    if (isComparingOriginal) {
      const targetSize = computeEditorCanvasTargetSize(srcW, srcH, false);
      if (editorCanvas.width !== targetSize.targetOutW || editorCanvas.height !== targetSize.targetOutH) {
        editorCanvas.width = targetSize.targetOutW;
        editorCanvas.height = targetSize.targetOutH;
      }
      editorCtx.imageSmoothingEnabled = true;
      editorCtx.imageSmoothingQuality = 'high';
      editorCtx.clearRect(0, 0, targetSize.targetOutW, targetSize.targetOutH);
      editorCtx.drawImage(previewSourceCanvas, 0, 0, targetSize.targetOutW, targetSize.targetOutH);
      cropOverlayEl.classList.add('is-hidden');
      maskOverlayCanvas.classList.add('is-hidden');
      spotOverlayCanvas.classList.add('is-hidden');
      hideClippingOverlay();
      if (!isHighDetailTileNeeded()) {
        clearZoomDetailTile();
      }
      applyZoomTransform();
      syncZoomControlsUI();
      scheduleZoomDetailRender({ delayMs: 25 });
      scheduleHistogramUpdate({ immediate: true });
      return;
    }

    const previewState = (curveDragState && curveDragState.pendingDelete)
      ? {
          ...editState,
          curve: {
            ...editState.curve,
            [activeCurveChannel]: getActiveCurvePointsForRender()
          }
        }
      : editState;

    const masks = Array.isArray(editState.masks) ? editState.masks : [];
    const showMaskIndex =
      activeTab === 'masks' && showMaskOverlay && selectedMaskId
        ? masks.findIndex((m) => m && m.id === selectedMaskId)
        : -1;

    const adjustedCanvas = adjustmentEngine.process(
      previewSourceCanvas,
      srcW,
      srcH,
      previewState,
      {
        showMaskIndex,
        fastPreview: Boolean(options.fromDrag)
      }
    );

    const shouldApplyCrop = activeTab !== 'crop';
    const targetSize = computeEditorCanvasTargetSize(srcW, srcH, shouldApplyCrop);
    renderTransformedFrame(
      adjustedCanvas,
      srcW,
      srcH,
      editorCanvas,
      editorCtx,
      shouldApplyCrop,
      null,
      targetSize
    );

    zoomDetailLastEditSignature = '';
    if (options.fromDrag) {
      // Hide stale full-res tile while user drags an adjustment slider or brush
      clearZoomDetailTile();
    }

    applyZoomTransform();
    syncZoomControlsUI();
    scheduleZoomDetailRender({
      delayMs: options.fromDrag ? 95 : 55,
      fastPreview: Boolean(options.fromDrag)
    });

    if (activeTab === 'crop') {
      cropOverlayEl.classList.remove('is-hidden');
      updateCropOverlayLayout();
    } else {
      cropOverlayEl.classList.add('is-hidden');
    }

    if (activeTab === 'masks') {
      maskOverlayCanvas.classList.remove('is-hidden');
      updateMaskOverlayLayout();
    } else {
      maskOverlayCanvas.classList.add('is-hidden');
    }

    if (activeTab === 'spot') {
      spotOverlayCanvas.classList.remove('is-hidden');
      updateSpotOverlayLayout();
    } else {
      spotOverlayCanvas.classList.add('is-hidden');
    }

    // Update histogram & clipping overlays (throttled to 100ms while dragging, immediate otherwise)
    scheduleHistogramUpdate({ immediate: !options.fromDrag });
  } catch (err) {
    console.error('Preview render failed:', err);
    const now = Date.now();
    if (now - lastRenderErrorAt > 2500) {
      lastRenderErrorAt = now;
      showErrorToast('Could not render photo preview', err);
    }
  }
}

/**
 * Returns the full-resolution framed pixel dimensions of the current view
 * (respecting active rotation and crop outside the Crop tab).
 */
function getFramedFullDimensions() {
  const origW = getSourceWidth(originalImage);
  const origH = getSourceHeight(originalImage);
  if (!originalImage || !origW || !origH) {
    return { width: 1, height: 1, uncroppedWidth: 1, uncroppedHeight: 1 };
  }
  const oriented = getOrientedDimensions(origW, origH, editState.rotation);
  const useCrop = activeTab !== 'crop' && !isComparingOriginal && !isShowingOriginalImg;
  if (!useCrop) {
    return {
      width: Math.max(1, oriented.width),
      height: Math.max(1, oriented.height),
      uncroppedWidth: Math.max(1, oriented.width),
      uncroppedHeight: Math.max(1, oriented.height)
    };
  }
  const c = editState.crop || { x: 0, y: 0, width: 1, height: 1 };
  return {
    width: Math.max(1, Math.round((c.width || 1) * oriented.width)),
    height: Math.max(1, Math.round((c.height || 1) * oriented.height)),
    uncroppedWidth: Math.max(1, oriented.width),
    uncroppedHeight: Math.max(1, oriented.height)
  };
}

/**
 * Computes Fit and Fill zoom ratios relative to the current `#canvas-wrapper` size.
 * `1.0` always equals 100% (1 full-res photo pixel = 1 CSS screen pixel).
 */
function getZoomFitAndFillScales() {
  const full = getFramedFullDimensions();
  const wrapW = Math.max(1, (canvasWrapperEl && canvasWrapperEl.clientWidth) || editorCanvas.clientWidth || 320);
  const wrapH = Math.max(1, (canvasWrapperEl && canvasWrapperEl.clientHeight) || editorCanvas.clientHeight || 320);
  const fitScale = Math.max(0.01, Math.min(wrapW / full.width, wrapH / full.height));
  const fillScale = Math.max(0.01, Math.max(wrapW / full.width, wrapH / full.height));
  return { fitScale, fillScale, wrapW, wrapH, fullW: full.width, fullH: full.height };
}

function getEffectiveZoomScale() {
  const { fitScale, fillScale } = getZoomFitAndFillScales();
  if (zoomMode === 'fit') return fitScale;
  if (zoomMode === 'fill') return fillScale;
  return zoomScale;
}

/**
 * Clamps pan offsets so photos smaller than the viewport stay centered (`0, 0`)
 * and zoomed photos never pan beyond their outer edges.
 */
function clampZoomPan(nextPanX, nextPanY, scale) {
  const { fullW, fullH, wrapW, wrapH } = getZoomFitAndFillScales();
  const activeScale = typeof scale === 'number' && scale > 0 ? scale : getEffectiveZoomScale();
  const dispW = fullW * activeScale;
  const dispH = fullH * activeScale;
  const maxPanX = Math.max(0, (dispW - wrapW) * 0.5);
  const maxPanY = Math.max(0, (dispH - wrapH) * 0.5);
  return {
    panX: maxPanX <= 0.5 ? 0 : Math.max(-maxPanX, Math.min(maxPanX, nextPanX)),
    panY: maxPanY <= 0.5 ? 0 : Math.max(-maxPanY, Math.min(maxPanY, nextPanY)),
    dispW,
    dispH,
    wrapW,
    wrapH
  };
}

/**
 * Returns the exact CSS pixel rectangle of the rendered photo inside `#canvas-wrapper`.
 */
function getDisplayedCanvasRect() {
  const wrapW = Math.max(1, (canvasWrapperEl && canvasWrapperEl.clientWidth) || 320);
  const wrapH = Math.max(1, (canvasWrapperEl && canvasWrapperEl.clientHeight) || 320);
  if (!originalImage || !editorCanvas.width || !editorCanvas.height) {
    return { left: 0, top: 0, width: wrapW, height: wrapH, wrapW, wrapH, scale: 1 };
  }
  const scale = getEffectiveZoomScale();
  if (zoomMode === 'fit') {
    const dispW = editorCanvas.clientWidth || Math.max(1, getFramedFullDimensions().width * scale);
    const dispH = editorCanvas.clientHeight || Math.max(1, getFramedFullDimensions().height * scale);
    return {
      left: editorCanvas.offsetLeft,
      top: editorCanvas.offsetTop,
      width: dispW,
      height: dispH,
      wrapW,
      wrapH,
      scale
    };
  }
  const full = getFramedFullDimensions();
  const dispW = Math.max(1, full.width * scale);
  const dispH = Math.max(1, full.height * scale);
  return {
    left: (wrapW - dispW) * 0.5 + zoomPanX,
    top: (wrapH - dispH) * 0.5 + zoomPanY,
    width: dispW,
    height: dispH,
    wrapW,
    wrapH,
    scale
  };
}

function formatZoomPercentLabel(scale, mode) {
  const activeMode = mode || zoomMode;
  if (activeMode === 'fit') return 'Fit';
  const pct = Math.max(1, Math.round((scale || 1) * 100));
  if (activeMode === 'fill') return `Fill (${pct}%)`;
  return `${pct}%`;
}

function closeZoomPopover() {
  if (!isZoomPopoverOpen) return;
  isZoomPopoverOpen = false;
  if (zoomPopoverPanelEl) zoomPopoverPanelEl.classList.add('is-hidden');
  if (zoomIndicatorBtn) zoomIndicatorBtn.setAttribute('aria-expanded', 'false');
}

function openZoomPopover() {
  if (!originalImage) return;
  closeEditorMenu();
  isZoomPopoverOpen = true;
  if (zoomPopoverPanelEl) zoomPopoverPanelEl.classList.remove('is-hidden');
  if (zoomIndicatorBtn) zoomIndicatorBtn.setAttribute('aria-expanded', 'true');
  syncZoomControlsUI({ includeNumberInput: true });
}

function toggleZoomPopover() {
  if (isZoomPopoverOpen) {
    closeZoomPopover();
  } else {
    openZoomPopover();
  }
}

/**
 * Updates zoom pill badge, popover readout, slider position, custom percentage input,
 * and quick preset highlights without recording any Undo/Redo history.
 */
function syncZoomControlsUI(options = {}) {
  if (!zoomControlContainerEl) return;
  const shouldShow = Boolean(originalImage) && !isWbEyedropperActive;
  zoomControlContainerEl.classList.toggle('is-hidden', !shouldShow);

  const scale = originalImage ? getEffectiveZoomScale() : 1;
  const pct = Math.max(1, Math.round(scale * 100));
  const labelText = zoomMode === 'fit' ? 'Fit' : `${pct}%`;
  const readoutText = formatZoomPercentLabel(scale, zoomMode);

  if (zoomIndicatorBtn) {
    zoomIndicatorBtn.disabled = !originalImage;
    zoomIndicatorBtn.classList.toggle('is-active', zoomMode !== 'fit');
  }
  if (zoomIndicatorLabelEl) {
    zoomIndicatorLabelEl.textContent = labelText;
  }
  if (zoomPopoverReadoutEl) {
    zoomPopoverReadoutEl.textContent = readoutText;
  }
  if (zoomSliderInputEl) {
    zoomSliderInputEl.disabled = !originalImage;
    const clampedSlider = Math.max(ZOOM_SLIDER_MIN_PCT, Math.min(ZOOM_SLIDER_MAX_PCT, pct));
    zoomSliderInputEl.value = String(clampedSlider);
  }
  if (zoomPercentInputEl && zoomPercentApplyBtn) {
    zoomPercentInputEl.disabled = !originalImage;
    zoomPercentApplyBtn.disabled = !originalImage;
    const isFocused = document.activeElement === zoomPercentInputEl;
    if (options.includeNumberInput || (!isFocused && isZoomPopoverOpen)) {
      zoomPercentInputEl.value = String(pct);
    }
  }

  zoomQuickPresetButtons.forEach((btn) => {
    btn.disabled = !originalImage;
    const preset = btn.dataset.zoomPreset;
    let active = false;
    if (preset === 'fit') {
      active = zoomMode === 'fit';
    } else if (preset === 'fill') {
      active = zoomMode === 'fill';
    } else if (preset === '100') {
      active = zoomMode === 'custom' && Math.abs(scale - 1) < 0.005;
    } else if (preset === '200') {
      active = zoomMode === 'custom' && Math.abs(scale - 2) < 0.005;
    }
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function clearZoomDetailTile() {
  if (zoomDetailRenderTimerId !== null) {
    clearTimeout(zoomDetailRenderTimerId);
    zoomDetailRenderTimerId = null;
  }
  zoomDetailTileMeta = null;
  if (zoomDetailCanvas) {
    zoomDetailCanvas.classList.add('is-hidden');
    zoomDetailCanvas.width = 1;
    zoomDetailCanvas.height = 1;
    zoomDetailCanvas.style.width = '';
    zoomDetailCanvas.style.height = '';
    zoomDetailCanvas.style.transform = '';
  }
}

function positionZoomDetailCanvas() {
  if (!zoomDetailCanvas || !zoomDetailTileMeta || !originalImage) return;
  const full = getFramedFullDimensions();
  if (zoomDetailTileMeta.frameW !== full.width || zoomDetailTileMeta.frameH !== full.height) {
    zoomDetailCanvas.classList.add('is-hidden');
    return;
  }
  const rect = getDisplayedCanvasRect();
  const m = zoomDetailTileMeta;
  const scaleX = rect.width / Math.max(1, full.width);
  const scaleY = rect.height / Math.max(1, full.height);
  const tileCssW = Math.max(1, m.visW * scaleX);
  const tileCssH = Math.max(1, m.visH * scaleY);
  const tileLeft = rect.left + m.visLeft * scaleX;
  const tileTop = rect.top + m.visTop * scaleY;

  zoomDetailCanvas.style.left = '0px';
  zoomDetailCanvas.style.top = '0px';
  zoomDetailCanvas.style.transformOrigin = '0 0';
  zoomDetailCanvas.style.width = `${tileCssW}px`;
  zoomDetailCanvas.style.height = `${tileCssH}px`;
  zoomDetailCanvas.style.transform = `translate3d(${tileLeft.toFixed(2)}px, ${tileTop.toFixed(2)}px, 0)`;
  zoomDetailCanvas.classList.remove('is-hidden');
}

function getEffectiveZoomDetailMaxDim(wrapW, wrapH, dpr) {
  const engineMaxTex = (adjustmentEngine && adjustmentEngine.maxTextureSize) || 4096;
  const physicalEdge = Math.ceil(Math.max(wrapW || 360, wrapH || 360) * (dpr || 1) * 1.25);
  return Math.max(1280, Math.min(engineMaxTex, ZOOM_DETAIL_MAX_DIM, Math.max(2048, physicalEdge)));
}

function isHighDetailTileNeeded() {
  if (!originalImage || !previewSourceCanvas.width || isShowingOriginalImg) return false;
  const origW = getSourceWidth(originalImage);
  const origH = getSourceHeight(originalImage);
  if (Math.max(origW, origH) <= Math.max(previewSourceCanvas.width, previewSourceCanvas.height) + 16) {
    return false;
  }
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
  const previewRatio = previewSourceCanvas.width / Math.max(1, origW);
  const effectiveRatio = Math.min(1.0, getEffectiveZoomScale() * dpr);
  return effectiveRatio > previewRatio * 1.08;
}

function scheduleZoomDetailRender(options = {}) {
  if (zoomDetailRenderTimerId !== null) {
    clearTimeout(zoomDetailRenderTimerId);
    zoomDetailRenderTimerId = null;
  }
  if (!isHighDetailTileNeeded() || cropDragState || maskDragState || spotDragState) {
    if (!isHighDetailTileNeeded()) {
      clearZoomDetailTile();
      // If preview already covers original pixels cleanly (medium/small photo) but editorCanvas
      // was sized for Fit CSS*DPR and is now zoomed larger, re-render editorCanvas up to CSS*DPR.
      if (originalImage && editorCanvas && previewSourceCanvas.width && !isShowingOriginalImg && zoomMode !== 'fit') {
        const targetSize = computeEditorCanvasTargetSize(
          previewSourceCanvas.width,
          previewSourceCanvas.height,
          activeTab !== 'crop' && !isComparingOriginal
        );
        if (targetSize.targetOutW > editorCanvas.width + 32 || targetSize.targetOutH > editorCanvas.height + 32) {
          schedulePreviewRender();
        }
      }
    }
    return;
  }
  const delayMs = typeof options.delayMs === 'number' ? options.delayMs : 70;
  zoomDetailRenderTimerId = setTimeout(() => {
    zoomDetailRenderTimerId = null;
    renderZoomDetailTile({ fastPreview: Boolean(options.fastPreview) });
  }, delayMs);
}

/**
 * Renders the currently visible viewport region directly from full-resolution
 * `originalImage` pixels onto `#zoom-detail-canvas` whenever the screen physical
 * pixels exceed the preview resolution (both tightly cropped Fit and zoomed views).
 */
function renderZoomDetailTile(options = {}) {
  if (!zoomDetailCanvas || !zoomDetailCtx || !zoomDetailSourceCtx || !originalImage || !isHighDetailTileNeeded()) {
    clearZoomDetailTile();
    return;
  }
  if (cropDragState || maskDragState || spotDragState) return;

  const origW = getSourceWidth(originalImage);
  const origH = getSourceHeight(originalImage);
  const full = getFramedFullDimensions();
  const rect = getDisplayedCanvasRect();
  const scale = rect.scale;
  if (!scale || rect.width < 2 || rect.height < 2) return;

  // Compute visible region in framed full-res photo pixels with subtle overscan for smooth panning
  const marginScreenPx = Math.round(Math.max(rect.wrapW, rect.wrapH) * 0.16);
  const visLeft = Math.max(0, Math.floor((-marginScreenPx - rect.left) / scale));
  const visTop = Math.max(0, Math.floor((-marginScreenPx - rect.top) / scale));
  const visRight = Math.min(full.width, Math.ceil((rect.wrapW + marginScreenPx - rect.left) / scale));
  const visBottom = Math.min(full.height, Math.ceil((rect.wrapH + marginScreenPx - rect.top) / scale));
  const visW = Math.max(1, visRight - visLeft);
  const visH = Math.max(1, visBottom - visTop);

  const orientedFull = getOrientedDimensions(origW, origH, isComparingOriginal ? 0 : editState.rotation);
  const activeCrop = (activeTab !== 'crop' && !isComparingOriginal)
    ? (editState.crop || { x: 0, y: 0, width: 1, height: 1 })
    : { x: 0, y: 0, width: 1, height: 1 };
  const totalAngleDeg = isComparingOriginal ? 0 : (editState.rotation + editState.straighten);
  const totalAngleRad = (totalAngleDeg * Math.PI) / 180;
  const cosA = Math.cos(totalAngleRad);
  const sinA = Math.sin(totalAngleRad);
  const fillScale = isComparingOriginal
    ? 1
    : computeStraightenScale(orientedFull.width, orientedFull.height, editState.straighten);

  // Map all 4 corners of visible framed ROI back into originalImage coordinates
  const corners = [
    [visLeft, visTop],
    [visRight, visTop],
    [visLeft, visBottom],
    [visRight, visBottom]
  ];
  let minSx = Infinity;
  let minSy = Infinity;
  let maxSx = -Infinity;
  let maxSy = -Infinity;
  corners.forEach(([fx, fy]) => {
    const rx = fx - orientedFull.width * 0.5 + activeCrop.x * orientedFull.width;
    const ry = fy - orientedFull.height * 0.5 + activeCrop.y * orientedFull.height;
    const sx = (rx * cosA + ry * sinA) / fillScale + origW * 0.5;
    const sy = (-rx * sinA + ry * cosA) / fillScale + origH * 0.5;
    if (sx < minSx) minSx = sx;
    if (sy < minSy) minSy = sy;
    if (sx > maxSx) maxSx = sx;
    if (sy > maxSy) maxSy = sy;
  });

  // Pad source crop slightly so Gaussian blur / detail passes & bilinear filters have clean border pixels
  const padPx = 10;
  const srcCropX = Math.max(0, Math.floor(minSx - padPx));
  const srcCropY = Math.max(0, Math.floor(minSy - padPx));
  const srcCropRight = Math.min(origW, Math.ceil(maxSx + padPx));
  const srcCropBottom = Math.min(origH, Math.ceil(maxSy + padPx));
  const srcCropW = Math.max(1, srcCropRight - srcCropX);
  const srcCropH = Math.max(1, srcCropBottom - srcCropY);

  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
  const maxDetailDim = getEffectiveZoomDetailMaxDim(rect.wrapW, rect.wrapH, dpr);
  const desiredOutW = Math.max(1, Math.round(visW * scale * dpr));
  const desiredOutH = Math.max(1, Math.round(visH * scale * dpr));
  const outCapFactor = Math.min(1, maxDetailDim / Math.max(desiredOutW, desiredOutH));
  const outCanvasW = Math.max(1, Math.round(desiredOutW * outCapFactor));
  const outCanvasH = Math.max(1, Math.round(desiredOutH * outCapFactor));

  const srcCapScale = Math.min(
    1.0,
    Math.max(scale * dpr, (previewSourceCanvas.width / Math.max(1, origW)) * 1.1),
    maxDetailDim / Math.max(srcCropW, srcCropH)
  );
  const tileW = Math.max(1, Math.round(srcCropW * srcCapScale));
  const tileH = Math.max(1, Math.round(srcCropH * srcCapScale));

  drawResampledStepwise(
    originalImage,
    srcCropX,
    srcCropY,
    srcCropW,
    srcCropH,
    tileW,
    tileH,
    zoomDetailSourceCanvas,
    zoomDetailSourceCtx
  );

  let renderSource = zoomDetailSourceCanvas;
  if (!isComparingOriginal) {
    const tileRect = [
      srcCropX / origW,
      srcCropY / origH,
      srcCropW / origW,
      srcCropH / origH
    ];
    const previewPxPerOrig = previewSourceCanvas.width / Math.max(1, origW);
    const tilePxPerOrig = tileW / Math.max(1, srcCropW);
    const detailRadiusScale = tilePxPerOrig / Math.max(1e-5, previewPxPerOrig);
    const masks = Array.isArray(editState.masks) ? editState.masks : [];
    const showMaskIndex =
      activeTab === 'masks' && showMaskOverlay && selectedMaskId
        ? masks.findIndex((m) => m && m.id === selectedMaskId)
        : -1;
    const previewState = (curveDragState && curveDragState.pendingDelete)
      ? {
          ...editState,
          curve: {
            ...editState.curve,
            [activeCurveChannel]: getActiveCurvePointsForRender()
          }
        }
      : editState;

    renderSource = adjustmentEngine.process(
      zoomDetailSourceCanvas,
      tileW,
      tileH,
      previewState,
      {
        showMaskIndex,
        detailRadiusScale,
        tileRect,
        fullWidth: origW,
        fullHeight: origH,
        overviewSource: previewSourceCanvas,
        sourceDirty: true,
        fastPreview: Boolean(options.fastPreview)
      }
    );
  }

  if (zoomDetailCanvas.width !== outCanvasW || zoomDetailCanvas.height !== outCanvasH) {
    zoomDetailCanvas.width = outCanvasW;
    zoomDetailCanvas.height = outCanvasH;
  }
  const outScaleX = outCanvasW / visW;
  const outScaleY = outCanvasH / visH;

  zoomDetailCtx.save();
  zoomDetailCtx.imageSmoothingEnabled = true;
  zoomDetailCtx.imageSmoothingQuality = 'high';
  zoomDetailCtx.setTransform(1, 0, 0, 1, 0, 0);
  zoomDetailCtx.clearRect(0, 0, outCanvasW, outCanvasH);
  zoomDetailCtx.scale(outScaleX, outScaleY);
  zoomDetailCtx.translate(-visLeft, -visTop);
  zoomDetailCtx.translate(
    -activeCrop.x * orientedFull.width + orientedFull.width * 0.5,
    -activeCrop.y * orientedFull.height + orientedFull.height * 0.5
  );
  zoomDetailCtx.rotate(totalAngleRad);
  zoomDetailCtx.scale(fillScale, fillScale);
  zoomDetailCtx.drawImage(
    renderSource,
    -origW * 0.5 + srcCropX,
    -origH * 0.5 + srcCropY,
    srcCropW,
    srcCropH
  );
  zoomDetailCtx.restore();

  zoomDetailTileMeta = {
    visLeft,
    visTop,
    visW,
    visH,
    frameW: full.width,
    frameH: full.height
  };
  positionZoomDetailCanvas();
}

/**
 * Applies the active custom zoom scale and clamped pan translation to `#editor-canvas`
 * (and `#original-compare-img` when active), updates `#zoom-detail-canvas`, and
 * realigns clipping/crop/mask/spot overlays without pixelated scaling.
 */
function applyZoomTransform(options = {}) {
  if (!canvasWrapperEl || !editorCanvas) return;
  if (!originalImage || !editorCanvas.width || !editorCanvas.height || zoomMode === 'fit') {
    zoomScale = originalImage ? getZoomFitAndFillScales().fitScale : 1;
    zoomPanX = 0;
    zoomPanY = 0;
    canvasWrapperEl.classList.remove('is-zoomed', 'is-panning');
    editorCanvas.style.width = '';
    editorCanvas.style.height = '';
    editorCanvas.style.transform = '';
    if (originalCompareImgEl) {
      originalCompareImgEl.style.width = '';
      originalCompareImgEl.style.height = '';
      originalCompareImgEl.style.transform = '';
    }
    if (!isHighDetailTileNeeded() || isShowingOriginalImg) {
      clearZoomDetailTile();
    } else if (zoomDetailTileMeta) {
      positionZoomDetailCanvas();
    }
    if (!isShowingOriginalImg) {
      alignClippingOverlayToEditorCanvas();
      if (!options.skipOverlays) {
        if (activeTab === 'crop') updateCropOverlayLayout();
        if (activeTab === 'masks') updateMaskOverlayLayout();
        if (activeTab === 'spot') updateSpotOverlayLayout();
      }
    }
    return;
  }

  const activeScale = getEffectiveZoomScale();
  zoomScale = activeScale;
  const clamped = clampZoomPan(zoomPanX, zoomPanY, activeScale);
  zoomPanX = clamped.panX;
  zoomPanY = clamped.panY;

  canvasWrapperEl.classList.add('is-zoomed');
  editorCanvas.style.width = `${clamped.dispW}px`;
  editorCanvas.style.height = `${clamped.dispH}px`;
  editorCanvas.style.transform = `translate3d(${zoomPanX.toFixed(2)}px, ${zoomPanY.toFixed(2)}px, 0)`;
  if (originalCompareImgEl) {
    originalCompareImgEl.style.width = `${clamped.dispW}px`;
    originalCompareImgEl.style.height = `${clamped.dispH}px`;
    originalCompareImgEl.style.transform = `translate3d(${zoomPanX.toFixed(2)}px, ${zoomPanY.toFixed(2)}px, 0)`;
  }

  if (zoomDetailTileMeta && !isShowingOriginalImg) {
    positionZoomDetailCanvas();
  }
  if (!isShowingOriginalImg) {
    alignClippingOverlayToEditorCanvas();
    if (!options.skipOverlays) {
      if (activeTab === 'crop') updateCropOverlayLayout();
      if (activeTab === 'masks') updateMaskOverlayLayout();
      if (activeTab === 'spot') updateSpotOverlayLayout();
    }
  }
}

function resetZoomToFit(options = {}) {
  zoomMode = 'fit';
  zoomScale = originalImage ? getZoomFitAndFillScales().fitScale : 1;
  zoomPanX = 0;
  zoomPanY = 0;
  zoomPanDragState = null;
  pinchGestureState = null;
  clearZoomDetailTile();
  if (!options.skipTransform) {
    applyZoomTransform();
    syncZoomControlsUI();
  }
}

function setZoomFillMode() {
  if (!originalImage) return;
  const { fillScale } = getZoomFitAndFillScales();
  zoomMode = 'fill';
  zoomScale = fillScale;
  zoomPanX = 0;
  zoomPanY = 0;
  applyZoomTransform();
  syncZoomControlsUI({ includeNumberInput: true });
  scheduleZoomDetailRender({ delayMs: 40 });
}

function setZoomCustomScale(nextScale, options = {}) {
  if (!originalImage) return;
  const minAllowed = options.minScale || (ZOOM_INPUT_MIN_PCT / 100);
  const maxAllowed = options.maxScale || (ZOOM_INPUT_MAX_PCT / 100);
  const clampedScale = Math.max(minAllowed, Math.min(maxAllowed, nextScale));
  const prevScale = getEffectiveZoomScale();

  zoomMode = 'custom';
  if (typeof options.focalX === 'number' && typeof options.focalY === 'number') {
    // Preserve photo point under the gesture focal point (center-relative coords)
    const ratio = clampedScale / Math.max(1e-5, prevScale);
    zoomPanX = options.focalX - (options.focalX - zoomPanX) * ratio;
    zoomPanY = options.focalY - (options.focalY - zoomPanY) * ratio;
  } else {
    const ratio = clampedScale / Math.max(1e-5, prevScale);
    zoomPanX *= ratio;
    zoomPanY *= ratio;
  }

  zoomScale = clampedScale;
  applyZoomTransform();
  syncZoomControlsUI({ includeNumberInput: !options.fromNumberInput });
  if (!options.deferDetail) {
    scheduleZoomDetailRender({ delayMs: options.fromSlider ? 90 : 45 });
  }
}

function toggleDoubleTapZoom(clientX, clientY) {
  if (!originalImage || isWbEyedropperActive) return;
  const { fitScale, wrapW, wrapH } = getZoomFitAndFillScales();
  const curScale = getEffectiveZoomScale();
  const isAtFit = zoomMode === 'fit' || Math.abs(curScale - fitScale) < 0.008;

  if (!isAtFit) {
    resetZoomToFit();
    return;
  }

  const wrapRect = canvasWrapperEl.getBoundingClientRect();
  const focalX = clientX - wrapRect.left - wrapW * 0.5;
  const focalY = clientY - wrapRect.top - wrapH * 0.5;
  setZoomCustomScale(1.0, { focalX, focalY, minScale: 0.01, maxScale: ZOOM_INPUT_MAX_PCT / 100 });
}

// ============================================================================
// 9. Interactive Crop Box Pointer Handling
// ============================================================================

let cropDragState = null;

/**
 * Positions the interactive Crop overlay directly over the rendered canvas
 * at any zoom/pan level and mirrors the crop rectangle onto both `#crop-box`
 * (grid + 48px handles) and `#crop-shade-box` (outer darkened backdrop clipped to the photo).
 */
function updateCropOverlayLayout() {
  if (activeTab !== 'crop' || !originalImage || isComparingOriginal) return;

  const dispRect = getDisplayedCanvasRect();
  if (!dispRect.width || !dispRect.height) return;

  cropOverlayEl.style.left = `${dispRect.left}px`;
  cropOverlayEl.style.top = `${dispRect.top}px`;
  cropOverlayEl.style.width = `${dispRect.width}px`;
  cropOverlayEl.style.height = `${dispRect.height}px`;

  const { x, y, width, height } = editState.crop;
  const leftPct = `${x * 100}%`;
  const topPct = `${y * 100}%`;
  const widthPct = `${width * 100}%`;
  const heightPct = `${height * 100}%`;

  cropBoxEl.style.left = leftPct;
  cropBoxEl.style.top = topPct;
  cropBoxEl.style.width = widthPct;
  cropBoxEl.style.height = heightPct;

  if (cropShadeBoxEl) {
    cropShadeBoxEl.style.left = leftPct;
    cropShadeBoxEl.style.top = topPct;
    cropShadeBoxEl.style.width = widthPct;
    cropShadeBoxEl.style.height = heightPct;
  }
}

// Keep Crop/Mask/Spot/Clipping overlays, preview resolution, and zoom aligned when viewport resizes
function syncActiveOverlayOnViewportChange() {
  if (!originalImage || isComparingOriginal) return;
  // Rebuild preview buffer smoothly if the stage became wider/higher-DPR (e.g. orientation flip)
  if (!isShowingOriginalImg && previewSourceCanvas.width && previewSourceCanvas.height) {
    const origMax = Math.max(getSourceWidth(originalImage), getSourceHeight(originalImage));
    const desiredLong = Math.min(origMax, getTargetPreviewDimension());
    const currentLong = Math.max(previewSourceCanvas.width, previewSourceCanvas.height);
    if (desiredLong > currentLong + 64) {
      buildDownscaledPreviewSource(originalImage);
      renderPreview();
      return;
    }
  }
  applyZoomTransform({ skipOverlays: true });
  syncZoomControlsUI();
  if (!isShowingOriginalImg) {
    if (activeTab === 'crop') updateCropOverlayLayout();
    if (activeTab === 'masks') updateMaskOverlayLayout();
    if (activeTab === 'spot') updateSpotOverlayLayout();
    if (showShadowClipping || showHighlightClipping) alignClippingOverlayToEditorCanvas();
    if (appSettings.showHistogram && !isHistogramCollapsed) {
      drawHistogramGraph();
    }
    scheduleZoomDetailRender({ delayMs: 80 });
  }
}
window.addEventListener('resize', () => {
  requestAnimationFrame(syncActiveOverlayOnViewportChange);
});
if (typeof ResizeObserver === 'function' && editorCanvas) {
  const canvasResizeObserver = new ResizeObserver(() => {
    requestAnimationFrame(syncActiveOverlayOnViewportChange);
  });
  canvasResizeObserver.observe(editorCanvas);
}

  cropOverlayEl.addEventListener('pointerdown', (event) => {
  if (!originalImage || activeTab !== 'crop') return;
  const target = event.target.closest('[data-drag-mode]');
  if (!target) return;

  event.preventDefault();
  target.setPointerCapture(event.pointerId);

  const overlayRect = cropOverlayEl.getBoundingClientRect();
  cropDragState = {
    mode: target.dataset.dragMode,
    startX: event.clientX,
    startY: event.clientY,
    overlayW: overlayRect.width || 1,
    overlayH: overlayRect.height || 1,
    startCrop: { ...editState.crop }
  };
});

cropOverlayEl.addEventListener('pointermove', (event) => {
  if (!cropDragState || !originalImage) return;

  const dx = (event.clientX - cropDragState.startX) / cropDragState.overlayW;
  const dy = (event.clientY - cropDragState.startY) / cropDragState.overlayH;
  const s = cropDragState.startCrop;

  if (cropDragState.mode === 'move') {
    editState.crop.x = Math.max(0, Math.min(1 - s.width, s.x + dx));
    editState.crop.y = Math.max(0, Math.min(1 - s.height, s.y + dy));
  } else {
    resizeCropRect(cropDragState.mode, s, dx, dy);
  }

  updateCropOverlayLayout();
  updateDimensionsLabel();
  syncCropButtons();
  scheduleHistogramUpdate({ immediate: false });
});

const endCropDrag = () => {
  if (!cropDragState) return;
  cropDragState = null;
  syncCropButtons();
  syncActionButtons();
  scheduleHistogramUpdate({ immediate: true });
};
cropOverlayEl.addEventListener('pointerup', endCropDrag);
cropOverlayEl.addEventListener('pointercancel', endCropDrag);

/**
 * Resizes the normalized crop box `[x, y, width, height]` from a corner
 * (`nw`, `ne`, `sw`, `se`) or edge (`n`, `s`, `w`, `e`) handle.
 * When a non-Free aspect ratio is active, strictly preserves the locked ratio
 * and anchors the opposite corner/edge inside the [0, 1] image bounds.
 */
function resizeCropRect(mode, s, dx, dy) {
  const targetRatio = resolveCropTargetRatio(editState.crop);

  // Free aspect mode: resize dragged edges independently inside [0, 1]
  if (!targetRatio || !originalImage) {
    let left = s.x;
    let top = s.y;
    let right = s.x + s.width;
    let bottom = s.y + s.height;

    if (mode.includes('w')) left = Math.max(0, Math.min(right - MIN_CROP_SIZE, s.x + dx));
    if (mode.includes('e')) right = Math.min(1, Math.max(left + MIN_CROP_SIZE, s.x + s.width + dx));
    if (mode.includes('n')) top = Math.max(0, Math.min(bottom - MIN_CROP_SIZE, s.y + dy));
    if (mode.includes('s')) bottom = Math.min(1, Math.max(top + MIN_CROP_SIZE, s.y + s.height + dy));

    editState.crop.x = Math.max(0, left);
    editState.crop.y = Math.max(0, top);
    editState.crop.width = Math.max(MIN_CROP_SIZE, Math.min(1 - editState.crop.x, right - left));
    editState.crop.height = Math.max(MIN_CROP_SIZE, Math.min(1 - editState.crop.y, bottom - top));
    return;
  }

  // Locked aspect mode: convert target pixel ratio to normalized [0..1] ratio
  const oriented = getOrientedDimensions(
    getSourceWidth(originalImage),
    getSourceHeight(originalImage),
    editState.rotation
  );
  const normRatio = targetRatio * (oriented.height / Math.max(1, oriented.width));

  let minW;
  let minH;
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
    // Vertical edge handle: anchor opposite horizontal edge and center horizontally
    const ay = mode === 'n' ? s.y + s.height : s.y;
    const cx = s.x + s.width / 2;
    const maxH = Math.min(mode === 'n' ? ay : (1 - ay), 1 / normRatio);
    const rawH = mode === 'n' ? (s.height - dy) : (s.height + dy);
    h = Math.max(Math.min(minH, maxH), Math.min(maxH, rawH));
    w = h * normRatio;
    top = mode === 'n' ? ay - h : ay;
    left = Math.max(0, Math.min(1 - w, cx - w / 2));
  } else if (mode === 'w' || mode === 'e') {
    // Horizontal edge handle: anchor opposite vertical edge and center vertically
    const ax = mode === 'w' ? s.x + s.width : s.x;
    const cy = s.y + s.height / 2;
    const maxW = Math.min(mode === 'w' ? ax : (1 - ax), 1 * normRatio);
    const rawW = mode === 'w' ? (s.width - dx) : (s.width + dx);
    w = Math.max(Math.min(minW, maxW), Math.min(maxW, rawW));
    h = w / normRatio;
    left = mode === 'w' ? ax - w : ax;
    top = Math.max(0, Math.min(1 - h, cy - h / 2));
  } else {
    // Corner handle: anchor opposite corner strictly inside [0, 1]^2
    const anchorRight = mode.includes('w');
    const anchorBottom = mode.includes('n');
    const ax = anchorRight ? s.x + s.width : s.x;
    const ay = anchorBottom ? s.y + s.height : s.y;
    const maxW = anchorRight ? ax : (1 - ax);
    const maxH = anchorBottom ? ay : (1 - ay);
    const capW = Math.min(maxW, maxH * normRatio);

    const wFromX = anchorRight ? (s.width - dx) : (s.width + dx);
    const wFromY = (anchorBottom ? (s.height - dy) : (s.height + dy)) * normRatio;
    const rawW = Math.abs(wFromX - s.width) >= Math.abs(wFromY - s.width) ? wFromX : wFromY;

    w = Math.max(Math.min(minW, capW), Math.min(capW, rawW));
    h = w / normRatio;
    left = anchorRight ? ax - w : ax;
    top = anchorBottom ? ay - h : ay;
  }

  editState.crop.x = Math.max(0, Math.min(1 - w, left));
  editState.crop.y = Math.max(0, Math.min(1 - h, top));
  editState.crop.width = w;
  editState.crop.height = h;
}

// ============================================================================
// 10. Presets Panel (8 Built-In + localStorage User Presets)
// ============================================================================

const USER_PRESETS_STORAGE_KEY = 'vse_user_presets_v1';

/**
 * Loads user-saved presets from localStorage. Each preset contains an `id`,
 * `name`, `createdAt`, and `values` (Light & Color values only).
 * @returns {Array<object>}
 */
function loadUserPresetsFromLocalStorage() {
  try {
    const raw = localStorage.getItem(USER_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('Could not read presets from localStorage:', err);
    return [];
  }
}

/**
 * Persists the user presets array to localStorage so it survives app restarts.
 * @param {Array<object>} presets
 */
function persistUserPresetsToLocalStorage(presets) {
  localStorage.setItem(USER_PRESETS_STORAGE_KEY, JSON.stringify(presets));
}

function getAllPresets() {
  return [...BUILTIN_PRESETS, ...userPresets];
}

function areCurvesEqual(a, b) {
  const normA = curveUtils.cloneCurves(a);
  const normB = curveUtils.cloneCurves(b);
  return curveUtils.CURVE_CHANNELS.every((ch) => {
    const ptsA = normA[ch];
    const ptsB = normB[ch];
    if (ptsA.length !== ptsB.length) return false;
    return ptsA.every(
      (pt, i) => Math.abs(pt.x - ptsB[i].x) < 1e-4 && Math.abs(pt.y - ptsB[i].y) < 1e-4
    );
  });
}

function doesEditStateMatchPreset(preset) {
  const basicMatches = ADJUSTMENT_KEYS.every(
    (key) => (editState[key] || 0) === (preset.values[key] || 0)
  );
  if (!basicMatches) return false;
  const detailMatches = DETAIL_PRESET_KEYS.every((key) => {
    const def = getAdjustmentDefaultValue(key);
    const curVal = typeof editState[key] === 'number' && Number.isFinite(editState[key]) ? editState[key] : def;
    const presetVal = typeof preset.values[key] === 'number' && Number.isFinite(preset.values[key])
      ? preset.values[key]
      : def;
    return Math.abs(curVal - presetVal) <= 1e-4;
  });
  if (!detailMatches) return false;
  const vignetteMatches = VIGNETTE_KEYS.every((key) => {
    const def = getAdjustmentDefaultValue(key);
    const curVal = typeof editState[key] === 'number' && Number.isFinite(editState[key]) ? editState[key] : def;
    const presetVal = typeof preset.values[key] === 'number' && Number.isFinite(preset.values[key])
      ? preset.values[key]
      : def;
    return Math.abs(curVal - presetVal) <= 1e-4;
  });
  if (!vignetteMatches) return false;
  if (Object.prototype.hasOwnProperty.call(preset.values, 'grainAmount')) {
    const grainMatches = GRAIN_KEYS.every((key) => {
      const def = getAdjustmentDefaultValue(key);
      const curVal = typeof editState[key] === 'number' && Number.isFinite(editState[key]) ? editState[key] : def;
      const presetVal = typeof preset.values[key] === 'number' && Number.isFinite(preset.values[key])
        ? preset.values[key]
        : def;
      return Math.abs(curVal - presetVal) <= 1e-4;
    });
    if (!grainMatches) return false;
  }
  if (!areGradingStatesEqual(editState.grading, preset.values.grading || createDefaultGrading())) {
    return false;
  }
  const presetHsl = preset.values.hsl || {};
  const hslMatches = HSL_COLOR_KEYS.every((color) => {
    const a = editState.hsl[color] || {};
    const b = presetHsl[color] || {};
    return HSL_PROPS.every((prop) => (a[prop] || 0) === (b[prop] || 0));
  });
  if (!hslMatches) return false;
  return areCurvesEqual(editState.curve, preset.values.curve);
}

/**
 * Renders each built-in and custom preset card using a small thumbnail of the
 * currently loaded photo with that preset's Light, Color, Detail (Presence &
 * Sharpening), Effects, Color Grading, HSL & Curve values applied.
 */
function renderPresetCards() {
  if (!originalImage || !presetThumbSourceCanvas.width) return;

  try {
    presetsStripEl.innerHTML = '';
    const tw = presetThumbSourceCanvas.width;
    const th = presetThumbSourceCanvas.height;
    const previewRef = previewSourceCanvas.width && previewSourceCanvas.height
      ? Math.max(previewSourceCanvas.width, previewSourceCanvas.height)
      : getTargetPreviewDimension();
    const presetRadiusScale = Math.max(0.08, Math.max(tw, th) / Math.max(1, previewRef));

    getAllPresets().forEach((preset) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'preset-card';
      card.setAttribute('role', 'listitem');
      card.dataset.presetId = preset.id;
      if (doesEditStateMatchPreset(preset)) {
        card.classList.add('is-active');
      }

      // Render small thumbnail preview of the current photo with this preset applied
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.className = 'preset-thumb';
      thumbCanvas.width = tw;
      thumbCanvas.height = th;
      const values = (preset && preset.values) || {};
      const tempState = {
        ...createDefaultEditState(),
        ...values,
        grainSeed: editState.grainSeed || 1,
        grading: cloneGradingState(values.grading),
        hsl: cloneHslState(values.hsl),
        curve: curveUtils.cloneCurves(values.curve)
      };
      const processed = adjustmentEngine.process(
        presetThumbSourceCanvas,
        tw,
        th,
        tempState,
        { detailRadiusScale: presetRadiusScale }
      );
      thumbCanvas.getContext('2d').drawImage(processed, 0, 0, tw, th);
      card.appendChild(thumbCanvas);

      if (!preset.builtIn) {
        const dot = document.createElement('span');
        dot.className = 'preset-custom-dot';
        dot.title = 'Custom preset (long press to delete)';
        card.appendChild(dot);
      }

      const label = document.createElement('span');
      label.className = 'preset-name';
      label.textContent = preset.name;
      card.appendChild(label);

      attachPresetCardListeners(card, preset);
      presetsStripEl.appendChild(card);
    });
  } catch (err) {
    console.error('Failed to render preset thumbnails:', err);
    showErrorToast('Could not render presets', err);
  }
}

/**
 * Attaches tap-to-apply and long-press-to-delete (for custom user presets)
 * listeners, canceling the long press if the user scrolls horizontally.
 */
function attachPresetCardListeners(card, preset) {
  let longPressTimer = null;
  let longPressTriggered = false;
  let startX = 0;
  let startY = 0;

  card.addEventListener('pointerdown', (event) => {
    longPressTriggered = false;
    startX = event.clientX;
    startY = event.clientY;

    // Only user-created presets can be deleted via long press
    if (!preset.builtIn) {
      longPressTimer = setTimeout(() => {
        longPressTriggered = true;
        openConfirmModal(
          'Delete Preset?',
          `Delete your custom preset "${preset.name}"?`,
          () => {
            userPresets = userPresets.filter((item) => item.id !== preset.id);
            persistUserPresetsToLocalStorage(userPresets);
            renderPresetCards();
            showToast(`Deleted "${preset.name}"`);
          },
          { confirmText: 'Delete', isDanger: true }
        );
      }, 550);
    }
  });

  card.addEventListener('pointermove', (event) => {
    if (!longPressTimer) return;
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 10) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  });

  const cancelLongPress = () => {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  };
  card.addEventListener('pointerup', cancelLongPress);
  card.addEventListener('pointercancel', cancelLongPress);

  // Prevent browser context menu on long press
  card.addEventListener('contextmenu', (event) => event.preventDefault());

  card.addEventListener('click', () => {
    if (longPressTriggered) return;
    applyPreset(preset);
  });
}

/**
 * Applies a preset's Light, Color, Detail (Presence & Sharpening), Vignette,
 * Color Grading, HSL & Curve values — plus Grain if saved with the preset —
 * while preserving crop, rotation, straighten, masks, spots, and Noise Reduction,
 * and records ONE Undo/Redo history step.
 */
function applyPreset(preset) {
  if (!originalImage) return;
  ADJUSTMENT_KEYS.forEach((key) => {
    editState[key] = preset.values[key] || 0;
  });
  editState.whiteBalancePreset = preset.values.whiteBalancePreset
    ? normalizeWbPresetKey(preset.values.whiteBalancePreset)
    : ((editState.temperature !== 0 || editState.tint !== 0) ? 'custom' : 'as_shot');
  DETAIL_PRESET_KEYS.forEach((key) => {
    editState[key] = typeof preset.values[key] === 'number' && Number.isFinite(preset.values[key])
      ? clampDetailValue(key, preset.values[key])
      : getAdjustmentDefaultValue(key);
  });
  VIGNETTE_KEYS.forEach((key) => {
    editState[key] = typeof preset.values[key] === 'number' && Number.isFinite(preset.values[key])
      ? clampEffectsValue(key, preset.values[key])
      : getAdjustmentDefaultValue(key);
  });
  if (Object.prototype.hasOwnProperty.call(preset.values, 'grainAmount')) {
    GRAIN_KEYS.forEach((key) => {
      editState[key] = typeof preset.values[key] === 'number' && Number.isFinite(preset.values[key])
        ? clampEffectsValue(key, preset.values[key])
        : getAdjustmentDefaultValue(key);
    });
  }
  editState.grading = cloneGradingState(preset.values.grading);
  editState.hsl = cloneHslState(preset.values.hsl);
  editState.curve = curveUtils.cloneCurves(preset.values.curve);

  syncAllControlsFromEditState();
  renderPreview();
  updateActivePresetHighlight();
  commitHistoryStep(`Applied preset ${preset.name}`);
  showToast(`Applied ${preset.name}`);
}

function updateActivePresetHighlight() {
  const presetsById = new Map(getAllPresets().map((p) => [p.id, p]));
  presetsStripEl.querySelectorAll('.preset-card').forEach((card) => {
    const preset = presetsById.get(card.dataset.presetId);
    card.classList.toggle('is-active', Boolean(preset && doesEditStateMatchPreset(preset)));
  });
}

// ============================================================================
// 11. Copy / Paste / Sync Edits, Snapshots & Editor Menu
// ============================================================================

function toggleEditorMenu(forceOpen) {
  const isHidden = editorMenuEl.classList.contains('is-hidden');
  const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : isHidden;
  editorMenuEl.classList.toggle('is-hidden', !nextOpen);
  editorMenuBtn.setAttribute('aria-expanded', String(nextOpen));
}

function closeEditorMenu() {
  editorMenuEl.classList.add('is-hidden');
  editorMenuBtn.setAttribute('aria-expanded', 'false');
}

function extractCopiedGroupsPayload(sourceState, groupKeys) {
  const selectedGroups = Array.isArray(groupKeys) && groupKeys.length > 0
    ? COPY_EDIT_GROUPS.map((g) => g.key).filter((k) => groupKeys.includes(k))
    : [...DEFAULT_COPY_GROUP_KEYS];
  const groupSet = new Set(selectedGroups);
  const src = sourceState || {};
  const values = {};

  if (groupSet.has('light')) {
    LIGHT_KEYS.forEach((key) => {
      values[key] = typeof src[key] === 'number' && Number.isFinite(src[key]) ? src[key] : 0;
    });
  }
  if (groupSet.has('color')) {
    COLOR_SLIDER_KEYS.forEach((key) => {
      values[key] = typeof src[key] === 'number' && Number.isFinite(src[key]) ? src[key] : 0;
    });
    values.whiteBalancePreset = src.whiteBalancePreset
      ? normalizeWbPresetKey(src.whiteBalancePreset)
      : ((values.temperature !== 0 || values.tint !== 0) ? 'custom' : 'as_shot');
  }
  if (groupSet.has('hsl')) {
    values.hsl = cloneHslState(src.hsl);
  }
  if (groupSet.has('curve')) {
    values.curve = curveUtils.cloneCurves(src.curve);
  }
  if (groupSet.has('detail')) {
    DETAIL_ALL_KEYS.forEach((key) => {
      values[key] = typeof src[key] === 'number' && Number.isFinite(src[key])
        ? clampDetailValue(key, src[key])
        : getAdjustmentDefaultValue(key);
    });
  }
  if (groupSet.has('effects')) {
    EFFECTS_ALL_KEYS.forEach((key) => {
      values[key] = typeof src[key] === 'number' && Number.isFinite(src[key])
        ? clampEffectsValue(key, src[key])
        : getAdjustmentDefaultValue(key);
    });
  }
  if (groupSet.has('grading')) {
    values.grading = cloneGradingState(src.grading);
  }
  if (groupSet.has('crop')) {
    values.crop = sanitizeCrop(src.crop);
    values.rotation = typeof src.rotation === 'number' && Number.isFinite(src.rotation)
      ? ((Math.round(src.rotation / 90) * 90) % 360 + 360) % 360
      : 0;
    values.straighten = typeof src.straighten === 'number' && Number.isFinite(src.straighten)
      ? Math.max(-45, Math.min(45, src.straighten))
      : 0;
  }
  if (groupSet.has('masks')) {
    values.masks = maskUtils.cloneMasks(src.masks);
  }
  if (groupSet.has('spots')) {
    values.spots = spotUtils.cloneSpots(src.spots);
  }

  return { groups: selectedGroups, values };
}

function applyCopiedGroupsToState(targetState, payload) {
  if (!targetState || !payload || !Array.isArray(payload.groups) || !payload.values) {
    return;
  }
  const groupSet = new Set(payload.groups);
  const src = payload.values;

  if (groupSet.has('light')) {
    LIGHT_KEYS.forEach((key) => {
      targetState[key] = typeof src[key] === 'number' && Number.isFinite(src[key]) ? src[key] : 0;
    });
  }
  if (groupSet.has('color')) {
    COLOR_SLIDER_KEYS.forEach((key) => {
      targetState[key] = typeof src[key] === 'number' && Number.isFinite(src[key]) ? src[key] : 0;
    });
    targetState.whiteBalancePreset = src.whiteBalancePreset
      ? normalizeWbPresetKey(src.whiteBalancePreset)
      : ((targetState.temperature !== 0 || targetState.tint !== 0) ? 'custom' : 'as_shot');
  }
  if (groupSet.has('hsl')) {
    targetState.hsl = cloneHslState(src.hsl);
  }
  if (groupSet.has('curve')) {
    targetState.curve = curveUtils.cloneCurves(src.curve);
  }
  if (groupSet.has('detail')) {
    DETAIL_ALL_KEYS.forEach((key) => {
      targetState[key] = typeof src[key] === 'number' && Number.isFinite(src[key])
        ? clampDetailValue(key, src[key])
        : getAdjustmentDefaultValue(key);
    });
  }
  if (groupSet.has('effects')) {
    // Preserve destination photo's grainSeed so film grain stays anchored per photo
    EFFECTS_ALL_KEYS.forEach((key) => {
      targetState[key] = typeof src[key] === 'number' && Number.isFinite(src[key])
        ? clampEffectsValue(key, src[key])
        : getAdjustmentDefaultValue(key);
    });
  }
  if (groupSet.has('grading')) {
    targetState.grading = cloneGradingState(src.grading);
  }
  if (groupSet.has('crop')) {
    targetState.crop = sanitizeCrop(src.crop);
    targetState.rotation = typeof src.rotation === 'number' && Number.isFinite(src.rotation)
      ? ((Math.round(src.rotation / 90) * 90) % 360 + 360) % 360
      : 0;
    targetState.straighten = typeof src.straighten === 'number' && Number.isFinite(src.straighten)
      ? Math.max(-45, Math.min(45, src.straighten))
      : 0;
  }
  if (groupSet.has('masks')) {
    targetState.masks = maskUtils.cloneMasks(src.masks);
  }
  if (groupSet.has('spots')) {
    targetState.spots = spotUtils.cloneSpots(src.spots);
  }
}

function setCopyEditCheckboxes(groupKeys) {
  const keySet = new Set(groupKeys);
  copyEditGroupCheckboxes.forEach((cb) => {
    const key = cb.dataset.copyGroup;
    cb.checked = keySet.has(key);
  });
  updateCopyEditsConfirmState();
}

function updateCopyEditsConfirmState() {
  if (!copyEditsConfirmBtn) return;
  const anyChecked = copyEditGroupCheckboxes.some((cb) => cb.checked);
  copyEditsConfirmBtn.disabled = !anyChecked;
}

function openCopyEditsModal() {
  if (!originalImage) return;
  closeEditorMenu();
  if (!copyEditsModalEl) {
    copiedEdits = extractCopiedGroupsPayload(editState, DEFAULT_COPY_GROUP_KEYS);
    syncActionButtons();
    syncLibrarySelectUI();
    showToast('Edits copied');
    return;
  }
  // Reset checklist to spec defaults: everything checked EXCEPT Crop, Masks, Spots
  setCopyEditCheckboxes(DEFAULT_COPY_GROUP_KEYS);
  copyEditsModalEl.classList.remove('is-hidden');
}

function closeCopyEditsModal() {
  if (!copyEditsModalEl) return;
  copyEditsModalEl.classList.add('is-hidden');
}

function confirmCopyEditsModal() {
  if (!originalImage) return;
  const chosenGroups = copyEditGroupCheckboxes
    .filter((cb) => cb.checked && cb.dataset.copyGroup)
    .map((cb) => cb.dataset.copyGroup);

  if (chosenGroups.length === 0) {
    showToast('Select at least one edit group to copy');
    return;
  }

  copiedEdits = extractCopiedGroupsPayload(editState, chosenGroups);
  closeCopyEditsModal();
  syncActionButtons();
  syncLibrarySelectUI();

  const count = chosenGroups.length;
  showToast(count === 1 ? 'Copied 1 edit group' : `Copied ${count} edit groups`);
}

function pasteCopiedEdits() {
  if (!originalImage || !copiedEdits) return;
  if (isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }
  applyCopiedGroupsToState(editState, copiedEdits);
  const groupSet = new Set(copiedEdits.groups || []);
  if (groupSet.has('crop')) {
    cropSessionBaseline = captureCropBaseline();
  }
  if (groupSet.has('masks')) {
    selectedMaskId = editState.masks.length > 0 ? editState.masks[0].id : null;
    pendingDrawMaskId = null;
    ensureValidSelectedMask();
  }
  if (groupSet.has('spots')) {
    selectedSpotIndex = editState.spots.length > 0 ? editState.spots.length - 1 : -1;
    ensureValidSelectedSpot();
  }

  syncAllControlsFromEditState();
  renderPreview();
  updateDimensionsLabel();
  if (activeTab === 'crop') {
    requestAnimationFrame(updateCropOverlayLayout);
  } else if (activeTab === 'masks') {
    requestAnimationFrame(updateMaskOverlayLayout);
  } else if (activeTab === 'spot') {
    requestAnimationFrame(updateSpotOverlayLayout);
  } else if (activeTab === 'presets') {
    updateActivePresetHighlight();
  }
  commitHistoryStep('Paste edits');
  closeEditorMenu();
  showToast('Edits pasted');
}

// ----------------------------------------------------------------------------
// Per-Photo Snapshots Management (Stored with photo in IndexedDB)
// ----------------------------------------------------------------------------

function formatDefaultSnapshotName(timestamp = Date.now()) {
  const d = new Date(timestamp);
  try {
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  } catch (_) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
}

function formatSnapshotTimestamp(timestamp) {
  if (!timestamp) return '';
  try {
    return new Date(timestamp).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  } catch (_) {
    return '';
  }
}

async function persistActivePhotoSnapshots() {
  if (!activePhotoMeta || !activePhotoMeta.id) return;
  const list = normalizePhotoSnapshotsList(activePhotoMeta.snapshots);
  activePhotoMeta.snapshots = list;
  await storageDb.updatePhotoMeta(activePhotoMeta.id, { snapshots: list });
}

function renderSnapshotsList() {
  if (!snapshotsListEl) return;
  snapshotsListEl.textContent = '';

  const hasPhoto = Boolean(originalImage && activePhotoMeta);
  const snapshots = hasPhoto ? normalizePhotoSnapshotsList(activePhotoMeta.snapshots) : [];

  if (saveSnapshotBtn) {
    saveSnapshotBtn.disabled = !hasPhoto;
  }
  if (snapshotsCountLabelEl) {
    if (!hasPhoto) {
      snapshotsCountLabelEl.textContent = 'Saved states for this photo';
    } else if (snapshots.length === 0) {
      snapshotsCountLabelEl.textContent = '0 snapshots';
    } else {
      snapshotsCountLabelEl.textContent = snapshots.length === 1
        ? '1 snapshot'
        : `${snapshots.length} snapshots`;
    }
  }
  if (snapshotsEmptyHintEl) {
    snapshotsEmptyHintEl.classList.toggle('is-hidden', !hasPhoto || snapshots.length > 0);
  }
  if (!hasPhoto || snapshots.length === 0) return;

  const frag = document.createDocumentFragment();
  snapshots.forEach((snap) => {
    const row = document.createElement('div');
    row.className = 'snapshot-row';
    row.setAttribute('role', 'listitem');

    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'snapshot-restore-btn';
    restoreBtn.setAttribute('aria-label', `Restore snapshot ${snap.name}`);

    const nameEl = document.createElement('span');
    nameEl.className = 'snapshot-name';
    nameEl.textContent = snap.name;

    const metaEl = document.createElement('span');
    metaEl.className = 'snapshot-meta';
    metaEl.textContent = formatSnapshotTimestamp(snap.createdAt) || 'Tap to restore';

    restoreBtn.appendChild(nameEl);
    restoreBtn.appendChild(metaEl);
    restoreBtn.addEventListener('click', () => restoreSavedSnapshot(snap));

    const actions = document.createElement('div');
    actions.className = 'snapshot-actions';

    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.className = 'snapshot-icon-btn';
    renameBtn.setAttribute('aria-label', `Rename snapshot ${snap.name}`);
    renameBtn.title = 'Rename';
    renameBtn.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1.003 1.003 0 0 0 0-1.42l-2.34-2.34a1.003 1.003 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z"/></svg>';
    renameBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      openSnapshotNameModal({ mode: 'rename', snapshot: snap });
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'snapshot-icon-btn is-danger';
    deleteBtn.setAttribute('aria-label', `Delete snapshot ${snap.name}`);
    deleteBtn.title = 'Delete';
    deleteBtn.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';
    deleteBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      confirmDeleteSavedSnapshot(snap);
    });

    actions.appendChild(renameBtn);
    actions.appendChild(deleteBtn);

    row.appendChild(restoreBtn);
    row.appendChild(actions);
    frag.appendChild(row);
  });

  snapshotsListEl.appendChild(frag);
}

function openSnapshotNameModal(options = {}) {
  if (!originalImage || !activePhotoMeta || !snapshotNameModalEl) return;
  const mode = options.mode === 'rename' && options.snapshot ? 'rename' : 'create';
  snapshotNameModalContext = {
    mode,
    snapshotId: mode === 'rename' ? options.snapshot.id : null
  };

  if (snapshotNameModalTitleEl) {
    snapshotNameModalTitleEl.textContent = mode === 'rename' ? 'Rename Snapshot' : 'Save Snapshot';
  }
  if (snapshotNameModalSubtitleEl) {
    snapshotNameModalSubtitleEl.textContent = mode === 'rename'
      ? 'Enter a new name for this snapshot.'
      : 'Stores your current edit settings so you can return to them later.';
  }
  if (snapshotNameSaveBtn) {
    snapshotNameSaveBtn.textContent = mode === 'rename' ? 'Rename' : 'Save';
  }
  if (snapshotNameInputEl) {
    snapshotNameInputEl.value = mode === 'rename'
      ? options.snapshot.name
      : formatDefaultSnapshotName(Date.now());
  }

  snapshotNameModalEl.classList.remove('is-hidden');
  setTimeout(() => {
    if (snapshotNameInputEl) {
      snapshotNameInputEl.focus();
      snapshotNameInputEl.select();
    }
  }, 50);
}

function closeSnapshotNameModal() {
  if (!snapshotNameModalEl) return;
  snapshotNameModalEl.classList.add('is-hidden');
}

async function submitSnapshotNameModal() {
  if (!originalImage || !activePhotoMeta || !snapshotNameInputEl) return;
  const trimmed = snapshotNameInputEl.value.trim();
  const mode = snapshotNameModalContext.mode;

  if (mode === 'rename') {
    if (!trimmed) {
      showToast('Please enter a snapshot name');
      return;
    }
    const list = normalizePhotoSnapshotsList(activePhotoMeta.snapshots);
    const target = list.find((s) => s.id === snapshotNameModalContext.snapshotId);
    if (!target) {
      closeSnapshotNameModal();
      return;
    }
    target.name = trimmed;
    activePhotoMeta.snapshots = list;
    closeSnapshotNameModal();
    renderSnapshotsList();
    try {
      await persistActivePhotoSnapshots();
      showToast('Snapshot renamed');
    } catch (err) {
      console.warn('Renaming snapshot failed:', err);
      showErrorToast('Could not rename snapshot', err);
    }
    return;
  }

  const now = Date.now();
  const snapName = trimmed || formatDefaultSnapshotName(now);
  const newSnapshot = {
    id: generateId('snap'),
    name: snapName,
    createdAt: now,
    editState: cloneEditState(editState)
  };
  const existingList = normalizePhotoSnapshotsList(activePhotoMeta.snapshots);
  // Prepend newest snapshot first
  activePhotoMeta.snapshots = [newSnapshot, ...existingList];
  closeSnapshotNameModal();
  renderSnapshotsList();

  try {
    await persistActivePhotoSnapshots();
    showToast(`Saved snapshot "${snapName}"`);
  } catch (err) {
    console.warn('Saving snapshot failed:', err);
    showErrorToast('Could not save snapshot', err);
  }
}

function restoreSavedSnapshot(snapshot) {
  if (!originalImage || !snapshot || !snapshot.editState) return;
  if (isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }
  const keptSeed = editState.grainSeed || generatePhotoGrainSeed();
  const restored = mergeWithDefaultEditState(snapshot.editState);
  if (!snapshot.editState.grainSeed) {
    restored.grainSeed = keptSeed;
  }

  if (areStatesEqual(editState, restored)) {
    showToast(`Already matches "${snapshot.name}"`);
    return;
  }

  Object.assign(editState, restored);
  editState.grading = cloneGradingState(restored.grading);
  editState.hsl = cloneHslState(restored.hsl);
  editState.curve = curveUtils.cloneCurves(restored.curve);
  editState.masks = maskUtils.cloneMasks(restored.masks);
  editState.spots = spotUtils.cloneSpots(restored.spots);
  editState.crop = sanitizeCrop(restored.crop);
  cropSessionBaseline = captureCropBaseline();
  selectedMaskId = editState.masks.length > 0 ? editState.masks[0].id : null;
  pendingDrawMaskId = null;
  selectedSpotIndex = editState.spots.length > 0 ? editState.spots.length - 1 : -1;
  ensureValidSelectedMask();
  ensureValidSelectedSpot();

  syncAllControlsFromEditState();
  renderPreview();
  updateDimensionsLabel();
  if (activeTab === 'crop') {
    requestAnimationFrame(updateCropOverlayLayout);
  } else if (activeTab === 'masks') {
    requestAnimationFrame(updateMaskOverlayLayout);
  } else if (activeTab === 'spot') {
    requestAnimationFrame(updateSpotOverlayLayout);
  } else if (activeTab === 'presets') {
    updateActivePresetHighlight();
  }
  commitHistoryStep(`Snapshot: ${snapshot.name}`);
  showToast(`Restored "${snapshot.name}"`);
}

function confirmDeleteSavedSnapshot(snapshot) {
  if (!activePhotoMeta || !snapshot) return;
  openConfirmModal(
    `Delete "${snapshot.name}"?`,
    'Remove this saved snapshot? Your current edits and original photo remain unchanged.',
    async () => {
      const list = normalizePhotoSnapshotsList(activePhotoMeta.snapshots);
      activePhotoMeta.snapshots = list.filter((s) => s.id !== snapshot.id);
      renderSnapshotsList();
      try {
        await persistActivePhotoSnapshots();
        showToast('Snapshot deleted');
      } catch (err) {
        console.warn('Deleting snapshot failed:', err);
        showErrorToast('Could not delete snapshot', err);
      }
    },
    { confirmText: 'Delete', isDanger: true }
  );
}

// ============================================================================
// 12. Full-Resolution Export (Multi-Format, Capability Fallback & EXIF)
// ============================================================================

/**
 * Shows a mobile-memory warning dialog before exporting a PSD larger than 50 MP,
 * offering a smaller PSD, a JPEG export, continuing full size, or canceling.
 * @returns {Promise<'smaller' | 'jpeg' | 'continue' | 'cancel'>}
 */
function openPsdMemoryWarningModal(details) {
  if (!psdWarningModalEl) {
    return Promise.resolve('continue');
  }
  const mpLabel = details && details.megapixels ? details.megapixels.toFixed(1) : '50+';
  if (psdWarningTitleEl) {
    psdWarningTitleEl.textContent = `Large PSD Export (${mpLabel} MP)`;
  }
  if (psdWarningMessageEl) {
    psdWarningMessageEl.textContent =
      (details && details.message) ||
      `This image is ${mpLabel} megapixels. Exporting a full-resolution PSD may exceed your phone's memory.`;
  }
  if (psdWarnSmallerBtn && details && details.smallerLabel) {
    psdWarnSmallerBtn.textContent = details.smallerLabel;
  } else if (psdWarnSmallerBtn) {
    psdWarnSmallerBtn.textContent = `Export Smaller PSD (${PSD_SAFE_MAX_EDGE} px)`;
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (choice) => {
      if (settled) return;
      settled = true;
      psdWarningModalEl.classList.add('is-hidden');
      cleanup();
      resolve(choice);
    };

    const onSmaller = () => finish('smaller');
    const onJpeg = () => finish('jpeg');
    const onContinue = () => finish('continue');
    const onCancel = () => finish('cancel');
    const onBackdrop = (event) => {
      if (event.target === psdWarningModalEl) finish('cancel');
    };

    function cleanup() {
      if (psdWarnSmallerBtn) psdWarnSmallerBtn.removeEventListener('click', onSmaller);
      if (psdWarnJpegBtn) psdWarnJpegBtn.removeEventListener('click', onJpeg);
      if (psdWarnContinueBtn) psdWarnContinueBtn.removeEventListener('click', onContinue);
      if (psdWarnCancelBtn) psdWarnCancelBtn.removeEventListener('click', onCancel);
      psdWarningModalEl.removeEventListener('click', onBackdrop);
    }

    if (psdWarnSmallerBtn) psdWarnSmallerBtn.addEventListener('click', onSmaller);
    if (psdWarnJpegBtn) psdWarnJpegBtn.addEventListener('click', onJpeg);
    if (psdWarnContinueBtn) psdWarnContinueBtn.addEventListener('click', onContinue);
    if (psdWarnCancelBtn) psdWarnCancelBtn.addEventListener('click', onCancel);
    psdWarningModalEl.addEventListener('click', onBackdrop);
    psdWarningModalEl.classList.remove('is-hidden');
  });
}

/**
 * Downscales `sourceCanvas` proportionally so its longest edge never exceeds
 * `maxLongEdge` (and pixel area stays within `MAX_SAFE_PSD_PIXELS` if needed).
 */
function downscaleCanvasForExport(sourceCanvas, maxLongEdge) {
  const curW = sourceCanvas.width;
  const curH = sourceCanvas.height;
  const longest = Math.max(curW, curH);
  if (!maxLongEdge || longest <= maxLongEdge) {
    return sourceCanvas;
  }

  const scale = maxLongEdge / longest;
  const targetW = Math.max(1, Math.round(curW * scale));
  const targetH = Math.max(1, Math.round(curH * scale));
  const resizedCanvas = document.createElement('canvas');
  const resizedCtx = resizedCanvas.getContext('2d');
  if (!resizedCtx) {
    resizedCanvas.width = 0;
    resizedCanvas.height = 0;
    throw new Error('Resize canvas context unavailable.');
  }
  drawResampledStepwise(sourceCanvas, 0, 0, curW, curH, targetW, targetH, resizedCanvas, resizedCtx);
  return resizedCanvas;
}

async function exportSinglePhoto() {
  if (!originalImage) return;
  if (isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }

  if (activeTab === 'crop' && cropHasPendingChanges()) {
    applyCropChanges({ silent: true });
  }

  let requestedFormat = appSettings.exportFormat || 'jpeg';
  const qualityValue = Math.max(50, Math.min(100, Number(appSettings.exportQuality) || 92));
  const removeMetadata = Boolean(appSettings.removeMetadata);
  let maxLongEdge = 0;

  // Estimate full cropped output resolution (use sensor full size for half-res RAWs)
  let originalFmt = (activePhotoMeta && activePhotoMeta.originalFormat) || '';
  const isRaw = Boolean(imageFormats && imageFormats.isRawFormat(originalFmt));
  const fullW = getSourceWidth(originalImage);
  const fullH = getSourceHeight(originalImage);
  const estFullW = isRaw && !activePhotoMeta.rawPreviewOnly
    ? (activePhotoMeta.rawFullWidth || fullW * 2)
    : fullW;
  const estFullH = isRaw && !activePhotoMeta.rawPreviewOnly
    ? (activePhotoMeta.rawFullHeight || fullH * 2)
    : fullH;
  const oriented = getOrientedDimensions(estFullW, estFullH, editState.rotation);
  const estOutW = Math.max(1, Math.round(editState.crop.width * oriented.width));
  const estOutH = Math.max(1, Math.round(editState.crop.height * oriented.height));
  const estPixels = estOutW * estOutH;

  const resolvedFmt = imageFormats
    ? imageFormats.resolveExportFormat(requestedFormat, originalFmt)
    : requestedFormat;

  if (resolvedFmt === 'psd' && estPixels > MAX_SAFE_PSD_PIXELS) {
    const choice = await openPsdMemoryWarningModal({
      megapixels: estPixels / 1000000,
      smallerLabel: `Export Smaller PSD (${PSD_SAFE_MAX_EDGE} px)`,
      message: `${estOutW} × ${estOutH} px (${(estPixels / 1000000).toFixed(1)} MP) exceeds 50 MP. Exporting a full-size PSD may run out of memory on a phone.`
    });
    if (choice === 'cancel') return;
    if (choice === 'smaller') {
      requestedFormat = 'psd';
      maxLongEdge = PSD_SAFE_MAX_EDGE;
    } else if (choice === 'jpeg') {
      requestedFormat = 'jpeg';
    }
  }

  exportBtn.disabled = true;
  const previewLabel = imageFormats
    ? imageFormats.getFormatLabel(
        imageFormats.resolveExportFormat(requestedFormat, originalFmt)
      )
    : 'JPEG';
  showToast(
    isRaw && !activePhotoMeta.rawPreviewOnly
      ? `Decoding full-res RAW for ${previewLabel}…`
      : `Exporting ${maxLongEdge ? 'resized' : 'full-resolution'} ${previewLabel}…`
  );
  await new Promise((resolve) => requestAnimationFrame(resolve));

  const exportCanvas = document.createElement('canvas');
  let finalCanvas = exportCanvas;
  let fullResRawDecoded = null;
  try {
    // Fetch untouched original blob from IndexedDB for Step 3 RAW decode / EXIF preservation
    let sourceBlob = (activePhotoMeta && activePhotoMeta.fallbackOriginalBlob) || null;
    if (!sourceBlob && activePhotoMeta && activePhotoMeta.id) {
      try {
        const storedRecord = await storageDb.getPhoto(activePhotoMeta.id);
        if (storedRecord && storedRecord.originalBlob) {
          sourceBlob = storedRecord.originalBlob instanceof Blob
            ? storedRecord.originalBlob
            : new Blob([storedRecord.originalBlob]);
          if (!originalFmt && storedRecord.originalFormat) {
            originalFmt = storedRecord.originalFormat;
          }
          if (!originalFmt && imageFormats) {
            originalFmt = await imageFormats.detectFormatFromBlob(sourceBlob, activePhotoMeta.name);
          }
        }
      } catch (_) {
        // Proceed without stored blob if storage lookup fails
      }
    }

    // Step 3: Decode camera RAW at full resolution ONLY during Export
    let exportSourceImage = originalImage;
    let exportSourceW = fullW;
    let exportSourceH = fullH;

    if (
      imageFormats &&
      imageFormats.isRawFormat(originalFmt) &&
      !activePhotoMeta.rawPreviewOnly
    ) {
      if (!sourceBlob) {
        throw new Error(`Original RAW data for "${activePhotoMeta.name || 'photo'}" could not be found.`);
      }
      fullResRawDecoded = await imageFormats.decodeRawFullResolution(sourceBlob, {
        format: originalFmt,
        fileName: activePhotoMeta.name
      });
      exportSourceImage = fullResRawDecoded.img;
      exportSourceW = getSourceWidth(fullResRawDecoded.img);
      exportSourceH = getSourceHeight(fullResRawDecoded.img);
    }

    const adjustedFullCanvas = adjustmentEngine.process(
      exportSourceImage,
      exportSourceW,
      exportSourceH,
      editState,
      { detailRadiusScale: computeDetailRadiusScale(exportSourceW, exportSourceH) }
    );

    const exportCtx = exportCanvas.getContext('2d');
    if (!exportCtx) {
      throw new Error('Could not create export canvas.');
    }
    renderTransformedFrame(
      adjustedFullCanvas,
      exportSourceW,
      exportSourceH,
      exportCanvas,
      exportCtx,
      true
    );

    if (maxLongEdge > 0 && Math.max(exportCanvas.width, exportCanvas.height) > maxLongEdge) {
      finalCanvas = downscaleCanvasForExport(exportCanvas, maxLongEdge);
      exportCanvas.width = 0;
      exportCanvas.height = 0;
    }

    const outW = finalCanvas.width;
    const outH = finalCanvas.height;

    let exportedBlob;
    let actualFormat = 'jpeg';
    let fellBackFrom = '';

    if (imageFormats && typeof imageFormats.encodeCanvasForExport === 'function') {
      const encoded = await imageFormats.encodeCanvasForExport(finalCanvas, {
        format: requestedFormat,
        originalFormat: originalFmt,
        quality: qualityValue,
        sourceBlob,
        removeMetadata
      });
      exportedBlob = encoded.blob;
      actualFormat = encoded.actualFormat;
      fellBackFrom = encoded.fellBackFrom || '';
    } else {
      actualFormat = requestedFormat === 'png' ? 'png' : 'jpeg';
      const mimeType = actualFormat === 'png' ? 'image/png' : 'image/jpeg';
      exportedBlob = await new Promise((resolve) => {
        finalCanvas.toBlob(resolve, mimeType, actualFormat === 'png' ? undefined : qualityValue / 100);
      });
    }

    finalCanvas.width = 0;
    finalCanvas.height = 0;
    sourceBlob = null;

    if (!exportedBlob) throw new Error(`Could not encode ${actualFormat.toUpperCase()} image.`);

    const filename = buildExportFilename(actualFormat);

    if (window.AndroidPhotoBridge && typeof window.AndroidPhotoBridge.beginExport === 'function') {
      await sendBlobToAndroidBridge(exportedBlob, filename);
      if (fellBackFrom && imageFormats) {
        showToast(
          `${imageFormats.getFormatLabel(fellBackFrom)} export is not supported in this browser; saved as JPEG instead.`
        );
      }
    } else {
      triggerBrowserDownload(exportedBlob, filename);
      if (fellBackFrom && imageFormats) {
        showToast(
          `${imageFormats.getFormatLabel(fellBackFrom)} export is not supported in this browser; saved ${filename} as JPEG (${outW}×${outH})`
        );
      } else {
        showToast(`Saved ${filename} (${outW}×${outH})`);
      }
    }
  } catch (error) {
    console.error('Export failed:', error);
    const label = activePhotoMeta && activePhotoMeta.name
      ? `Export failed for "${activePhotoMeta.name}"`
      : 'Export failed';
    showErrorToast(label, error);
  } finally {
    finalCanvas.width = 0;
    finalCanvas.height = 0;
    if (exportCanvas !== finalCanvas) {
      exportCanvas.width = 0;
      exportCanvas.height = 0;
    }
    if (fullResRawDecoded) {
      try {
        fullResRawDecoded.img.onload = null;
        fullResRawDecoded.img.onerror = null;
        fullResRawDecoded.img.src = '';
      } catch (_) {
        // ignore
      }
      URL.revokeObjectURL(fullResRawDecoded.objectUrl);
    }
    exportBtn.disabled = !originalImage;
    if (typeof adjustmentEngine.releaseMemory === 'function') {
      adjustmentEngine.releaseMemory();
    } else {
      adjustmentEngine.resetSourceCache();
    }
    renderPreview();
  }
}

async function sendBlobToAndroidBridge(blob, filename) {
  // Prefer chunked disk-streamed export whenever available (critical for large ZIP photo backups)
  if (
    window.AndroidPhotoBridge &&
    typeof window.AndroidPhotoBridge.beginStreamedExport === 'function' &&
    typeof window.AndroidPhotoBridge.appendStreamedExportChunk === 'function' &&
    typeof window.AndroidPhotoBridge.finishStreamedExport === 'function'
  ) {
    const SLICE_BYTES = 393216; // Multiple of 3 bytes (384 KB) for clean base64 chunk encoding
    window.AndroidPhotoBridge.beginStreamedExport(filename);
    try {
      for (let offset = 0; offset < blob.size; offset += SLICE_BYTES) {
        const end = Math.min(blob.size, offset + SLICE_BYTES);
        const slice = blob.slice(offset, end);
        const buf = typeof slice.arrayBuffer === 'function'
          ? await slice.arrayBuffer()
          : await new Promise((resolve, reject) => {
              const r = new FileReader();
              r.onload = () => resolve(r.result);
              r.onerror = () => reject(r.error || new Error('Could not read export chunk.'));
              r.readAsArrayBuffer(slice);
            });
        const chunkB64 = uint8ArrayToBase64(new Uint8Array(buf));
        if (chunkB64) {
          window.AndroidPhotoBridge.appendStreamedExportChunk(chunkB64);
        }
      }
      window.AndroidPhotoBridge.finishStreamedExport();
      hideToast();
      return;
    } catch (streamErr) {
      try {
        window.AndroidPhotoBridge.finishStreamedExport();
      } catch (_) {
        // ignore cleanup
      }
      throw streamErr;
    }
  }

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Could not prepare file for export.'));
    reader.readAsDataURL(blob);
  });

  const base64Payload = String(dataUrl).split(',')[1] || '';
  const chunkSize = 262144;

  window.AndroidPhotoBridge.beginExport(filename);
  for (let offset = 0; offset < base64Payload.length; offset += chunkSize) {
    window.AndroidPhotoBridge.appendExportChunk(
      base64Payload.slice(offset, offset + chunkSize)
    );
  }
  window.AndroidPhotoBridge.finishExport();
  hideToast();
}

function triggerBrowserDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function buildExportFilename(format) {
  const ext = imageFormats ? imageFormats.getFileExtensionForFormat(format) : (format === 'png' ? 'png' : 'jpg');
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `VSE_Edit_${stamp}.${ext}`;
}

// ============================================================================
// 13. UI Sync, Modals & Event Bindings
// ============================================================================

function hasHslEditsForColor(colorKey) {
  const band = editState.hsl[colorKey];
  if (!band) return false;
  return HSL_PROPS.some((prop) => band[prop] !== 0);
}

function hasGradingEdits(grading) {
  if (!grading || typeof grading !== 'object') return false;
  const bl = typeof grading.blending === 'number' && Number.isFinite(grading.blending) ? grading.blending : 50;
  const ba = typeof grading.balance === 'number' && Number.isFinite(grading.balance) ? grading.balance : 0;
  if (bl !== 50 || ba !== 0) return true;
  return GRADING_WHEEL_KEYS.some((zone) => {
    const w = grading[zone];
    return w && ((w.sat || 0) > 0 || (w.lum || 0) !== 0);
  });
}

function doesEditStateHaveEdits(state) {
  const target = state || {};
  const defaults = createDefaultEditState();
  const anySliderChanged = ADJUSTMENT_KEYS.some((key) => (target[key] || 0) !== (defaults[key] || 0));
  const anyDetailChanged = DETAIL_ALL_KEYS.some((key) => {
    const def = getAdjustmentDefaultValue(key);
    const val = typeof target[key] === 'number' && Number.isFinite(target[key]) ? target[key] : def;
    return Math.abs(val - def) > 1e-4;
  });
  const anyEffectsChanged = EFFECTS_ALL_KEYS.some((key) => {
    const def = getAdjustmentDefaultValue(key);
    const val = typeof target[key] === 'number' && Number.isFinite(target[key]) ? target[key] : def;
    return Math.abs(val - def) > 1e-4;
  });
  const anyGradingChanged = hasGradingEdits(target.grading);
  const targetHsl = target.hsl || {};
  const anyHslChanged = HSL_COLOR_KEYS.some((color) => {
    const band = targetHsl[color];
    return band ? HSL_PROPS.some((prop) => (band[prop] || 0) !== 0) : false;
  });
  const anyCurveChanged = curveUtils.hasAnyCurveEdits(target.curve);
  const anyMasksChanged = Array.isArray(target.masks) && target.masks.length > 0;
  const anySpotsChanged = Array.isArray(target.spots) && target.spots.length > 0;
  const crop = target.crop || defaults.crop;
  const cropChanged =
    crop.aspect !== 'free' ||
    Math.abs(crop.x) > 0.001 ||
    Math.abs(crop.y) > 0.001 ||
    Math.abs(crop.width - 1) > 0.001 ||
    Math.abs(crop.height - 1) > 0.001;

  return (
    anySliderChanged ||
    anyDetailChanged ||
    anyEffectsChanged ||
    anyGradingChanged ||
    anyHslChanged ||
    anyCurveChanged ||
    anyMasksChanged ||
    anySpotsChanged ||
    (target.rotation || 0) !== 0 ||
    Math.abs(target.straighten || 0) > 0.001 ||
    cropChanged
  );
}

function hasActiveEdits() {
  return doesEditStateHaveEdits(editState);
}

function setControlsEnabled(enabled) {
  if (autoToneBtn) autoToneBtn.disabled = !enabled;
  if (wbPresetSelectEl) wbPresetSelectEl.disabled = !enabled;
  if (wbEyedropperBtn) wbEyedropperBtn.disabled = !enabled;
  sliderInputs.forEach((input) => { input.disabled = !enabled; });
  hslSliderInputs.forEach((input) => { input.disabled = !enabled; });
  hslSwatchButtons.forEach((btn) => { btn.disabled = !enabled; });
  gradingLumSliders.forEach((input) => { input.disabled = !enabled; });
  gradingGlobalSliders.forEach((input) => { input.disabled = !enabled; });
  gradingWheelCanvases.forEach((cv) => { cv.classList.toggle('is-disabled', !enabled); });
  curveChannelButtons.forEach((btn) => { btn.disabled = !enabled; });
  aspectButtons.forEach((btn) => { btn.disabled = !enabled; });
  if (cropCustomWInput) cropCustomWInput.disabled = !enabled;
  if (cropCustomHInput) cropCustomHInput.disabled = !enabled;
  if (cropFlipBtn) cropFlipBtn.disabled = !enabled;
  rotateBtn.disabled = !enabled;
  if (cropCancelBtn) cropCancelBtn.disabled = !enabled;
  if (cropApplyBtn) cropApplyBtn.disabled = !enabled;
  compareBtn.disabled = !enabled;
  if (showOriginalBtn) showOriginalBtn.disabled = !enabled;
  exportBtn.disabled = !enabled;
  savePresetBtn.disabled = !enabled;
  if (saveSnapshotBtn) saveSnapshotBtn.disabled = !enabled;
  syncZoomControlsUI();
  syncWhiteBalanceControls();
  syncGradingControls();
  syncCurveControls();
  syncMaskControls();
  syncSpotControls();
  syncActionButtons();
}

function syncActionButtons() {
  resetBtn.disabled = !originalImage || !hasActiveEdits();
  undoBtn.disabled = historyIndex <= 0;
  redoBtn.disabled = historyIndex >= historyStack.length - 1;
  menuPasteEditsBtn.disabled = !originalImage || !copiedEdits;
}

function formatSliderReadout(key, val) {
  if (key === 'straighten') {
    const sign = val > 0 ? '+' : '';
    return `${sign}${val}°`;
  }
  if (key === 'sharpenRadius') {
    return Number(val).toFixed(1);
  }
  if (
    key === 'sharpenAmount' ||
    key === 'sharpenDetail' ||
    key === 'sharpenMasking' ||
    key === 'nrLuminance' ||
    key === 'nrColor' ||
    key === 'vignetteMidpoint' ||
    key === 'vignetteFeather' ||
    key === 'grainAmount' ||
    key === 'grainSize' ||
    key === 'grainRoughness' ||
    key === 'blending'
  ) {
    return String(Math.round(val));
  }
  return val > 0 ? `+${val}` : String(val);
}

function updateSliderReadout(key, value) {
  const outputEl = document.getElementById(`value-${key}`);
  if (!outputEl) return;
  outputEl.textContent = formatSliderReadout(key, value);
  const defVal = getAdjustmentDefaultValue(key);
  outputEl.classList.toggle('is-modified', Math.abs(value - defVal) > 1e-4);
}

function updateHslSliderReadout(prop, value) {
  const outputEl = document.getElementById(`value-hsl-${prop}`);
  if (!outputEl) return;
  outputEl.textContent = formatSliderReadout(prop, value);
  outputEl.classList.toggle('is-modified', value !== 0);
}

function syncHslControls() {
  if (hslSelectedLabelEl) {
    hslSelectedLabelEl.textContent = HSL_COLOR_LABELS[selectedHslColor] || 'Red';
  }
  hslSwatchButtons.forEach((btn) => {
    const color = btn.dataset.hslColor;
    const isActive = color === selectedHslColor;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
    btn.classList.toggle('has-edits', hasHslEditsForColor(color));
  });
  const activeBand = editState.hsl[selectedHslColor] || { hue: 0, sat: 0, lum: 0 };
  hslSliderInputs.forEach((input) => {
    const prop = input.dataset.hslProp;
    if (!prop) return;
    const val = activeBand[prop] || 0;
    input.value = String(val);
    updateHslSliderReadout(prop, val);
  });
}

function syncCurveControls() {
  curveChannelButtons.forEach((btn) => {
    const ch = btn.dataset.curveChannel;
    const isActive = ch === activeCurveChannel;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
    btn.classList.toggle(
      'has-edits',
      !curveUtils.isChannelCurveIdentity(editState.curve[ch])
    );
  });
  if (resetCurveBtn) {
    resetCurveBtn.disabled =
      !originalImage ||
      curveUtils.isChannelCurveIdentity(editState.curve[activeCurveChannel]);
  }
  drawCurveGraph();
}

function syncCropButtons() {
  const activeAspect = editState.crop.aspect || 'free';
  aspectButtons.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.aspect === activeAspect);
  });
  if (cropCustomBarEl) {
    cropCustomBarEl.classList.toggle('is-hidden', activeAspect !== 'custom');
  }
  if (cropCustomWInput && document.activeElement !== cropCustomWInput) {
    cropCustomWInput.value = String(editState.crop.customW || 4);
  }
  if (cropCustomHInput && document.activeElement !== cropCustomHInput) {
    cropCustomHInput.value = String(editState.crop.customH || 5);
  }
  rotateLabelEl.textContent = editState.rotation === 0 ? '90°' : `${editState.rotation}°`;

  const hasPending = cropHasPendingChanges();
  if (cropApplyBtn) {
    cropApplyBtn.classList.toggle('has-pending', hasPending);
  }
  if (cropCancelBtn) {
    cropCancelBtn.disabled = !originalImage;
  }
}

function syncWhiteBalanceControls() {
  if (wbPresetSelectEl) {
    wbPresetSelectEl.value = normalizeWbPresetKey(editState.whiteBalancePreset);
  }
  if (wbEyedropperBtn) {
    wbEyedropperBtn.classList.toggle('is-active', Boolean(isWbEyedropperActive));
    wbEyedropperBtn.setAttribute('aria-pressed', String(Boolean(isWbEyedropperActive)));
  }
  if (wbEyedropperLabelEl) {
    wbEyedropperLabelEl.textContent = isWbEyedropperActive ? 'Cancel' : 'Eyedropper';
  }
}

function syncAllControlsFromEditState() {
  sliderInputs.forEach((input) => {
    const key = input.dataset.editKey;
    if (!key) return;
    input.value = String(editState[key]);
    updateSliderReadout(key, editState[key]);
  });
  syncWhiteBalanceControls();
  syncGradingControls();
  syncHslControls();
  syncCurveControls();
  syncMaskControls();
  syncSpotControls();
  syncCropButtons();
  syncActionButtons();
}

function resetSingleSlider(key) {
  if (!originalImage) return;
  const input = document.getElementById(`slider-${key}`);
  if (!input || input.disabled) return;

  const defVal = getAdjustmentDefaultValue(key);
  editState[key] = defVal;
  input.value = String(defVal);
  updateSliderReadout(key, defVal);
  if (key === 'temperature' || key === 'tint') {
    editState.whiteBalancePreset = (editState.temperature === 0 && editState.tint === 0) ? 'as_shot' : 'custom';
    syncWhiteBalanceControls();
  }
  renderPreview();
  if (key === 'straighten' && activeTab === 'crop') {
    syncCropButtons();
    syncActionButtons();
    return;
  }
  commitHistoryStep();
}

function resetSingleHslSlider(prop) {
  if (!originalImage) return;
  const input = document.getElementById(`slider-hsl-${prop}`);
  if (!input || input.disabled) return;

  editState.hsl[selectedHslColor][prop] = 0;
  input.value = '0';
  updateHslSliderReadout(prop, 0);
  syncHslControls();
  syncActionButtons();
  renderPreview();
  commitHistoryStep();
}

function resetCurrentCurveChannel() {
  if (!originalImage) return;
  if (curveUtils.isChannelCurveIdentity(editState.curve[activeCurveChannel])) return;
  editState.curve[activeCurveChannel] = curveUtils.createDefaultChannelCurve();
  syncCurveControls();
  syncActionButtons();
  renderPreview();
  commitHistoryStep();
}

function resetAllEdits() {
  if (!originalImage) return;
  exitWbEyedropperMode({ silent: true });
  const keptSeed = editState.grainSeed || generatePhotoGrainSeed();
  const defaults = createDefaultEditState();
  Object.assign(editState, defaults);
  editState.whiteBalancePreset = 'as_shot';
  editState.grainSeed = keptSeed;
  editState.grading = createDefaultGrading();
  editState.hsl = createDefaultHsl();
  editState.curve = curveUtils.createDefaultCurves();
  editState.masks = [];
  editState.spots = [];
  editState.crop = createDefaultCrop();
  selectedMaskId = null;
  pendingDrawMaskId = null;
  showMaskOverlay = false;
  brushEraseMode = false;
  brushCursorPos = null;
  selectedSpotIndex = -1;
  showSpotsOverlay = false;
  spotDragState = null;
  cropSessionBaseline = captureCropBaseline();

  syncAllControlsFromEditState();
  renderPreview();
  updateDimensionsLabel();
  if (activeTab === 'presets') {
    updateActivePresetHighlight();
  }
  commitHistoryStep('Reset all edits');
  showToast('All edits reset');
}

function updateDimensionsLabel() {
  if (!originalImage) {
    photoDimensionsEl.textContent = '0 × 0 px';
    return;
  }
  const oriented = getOrientedDimensions(
    getSourceWidth(originalImage),
    getSourceHeight(originalImage),
    editState.rotation
  );
  const outW = Math.max(1, Math.round(editState.crop.width * oriented.width));
  const outH = Math.max(1, Math.round(editState.crop.height * oriented.height));
  photoDimensionsEl.textContent = `${outW} × ${outH} px`;
}

function switchTab(nextTab) {
  const prevTab = activeTab;
  if (prevTab === 'crop' && nextTab !== 'crop' && cropHasPendingChanges()) {
    applyCropChanges({ silent: true });
  }
  if (nextTab !== 'color' && isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }

  activeTab = nextTab;
  if (nextTab !== 'masks') {
    brushCursorPos = null;
  }
  closeZoomPopover();
  syncZoomControlsUI();
  if (panelViewportEl) {
    panelViewportEl.classList.toggle('is-curve-tab', nextTab === 'curve');
  }
  tabButtons.forEach((btn) => {
    const isActive = btn.dataset.tab === nextTab;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });
  tabPanels.forEach((panel) => {
    panel.classList.toggle('is-hidden', panel.dataset.panel !== nextTab);
  });
  if (nextTab === 'crop' && prevTab !== 'crop') {
    cropSessionBaseline = captureCropBaseline();
    syncCropButtons();
  }
  renderPreview();
  if (nextTab === 'crop') {
    requestAnimationFrame(updateCropOverlayLayout);
  }
  if (nextTab === 'curve') {
    requestAnimationFrame(drawCurveGraph);
  }
  if (nextTab === 'masks') {
    requestAnimationFrame(updateMaskOverlayLayout);
  }
  if (nextTab === 'spot') {
    requestAnimationFrame(updateSpotOverlayLayout);
  }
  if (nextTab === 'grading') {
    requestAnimationFrame(drawAllGradingWheels);
  }
  if (nextTab === 'presets') {
    renderPresetCards();
  }
  if (nextTab === 'snapshots') {
    renderSnapshotsList();
  }
  if (nextTab === 'history') {
    renderHistoryList();
  }
}

function showToast(message, isError = false) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.toggle('is-error', Boolean(isError));
  toastEl.classList.remove('is-hidden');
  clearTimeout(toastTimerId);
  toastTimerId = setTimeout(hideToast, isError ? 4600 : 2800);
}

function showErrorToast(prefix, err) {
  const detail = err && err.message ? `: ${err.message}` : '';
  showToast(`${prefix}${detail}`, true);
}

function hideToast() {
  if (!toastEl) return;
  toastEl.classList.add('is-hidden');
  toastEl.classList.remove('is-error');
}

// Modals
function openSavePresetModal() {
  presetNameInputEl.value = '';
  if (presetIncludeGrainCheckbox) {
    presetIncludeGrainCheckbox.checked = false;
  }
  savePresetModalEl.classList.remove('is-hidden');
  setTimeout(() => presetNameInputEl.focus(), 50);
}

function closeSavePresetModal() {
  savePresetModalEl.classList.add('is-hidden');
}

function openConfirmModal(title, message, onConfirm, options = {}) {
  const confirmText = options.confirmText || 'Delete';
  const isDanger = options.isDanger !== false;
  confirmModalTitleEl.textContent = title;
  confirmModalMessageEl.textContent = message;
  if (confirmOkBtn) {
    confirmOkBtn.textContent = confirmText;
    confirmOkBtn.classList.toggle('btn-danger', isDanger);
    confirmOkBtn.classList.toggle('btn-primary', !isDanger);
  }
  pendingConfirmAction = onConfirm;
  confirmModalEl.classList.remove('is-hidden');
}

function closeConfirmModal() {
  confirmModalEl.classList.add('is-hidden');
  pendingConfirmAction = null;
}

// ============================================================================
// 14. Event Listeners
// ============================================================================

openEditorBtn.addEventListener('click', () => {
  if (originalImage && activePhotoMeta) {
    showEditorScreen();
  }
});
libraryImportBtn.addEventListener('click', requestPhotoImport);
libraryEmptyImportBtn.addEventListener('click', requestPhotoImport);
menuOpenPhotoBtn.addEventListener('click', requestPhotoImport);

backLibraryBtn.addEventListener('click', () => {
  if (history.state && history.state.screen === 'editor') {
    history.back();
  } else {
    showLibraryScreen();
  }
});

undoBtn.addEventListener('click', undoEdit);
redoBtn.addEventListener('click', redoEdit);
resetBtn.addEventListener('click', () => {
  if (!originalImage || !hasActiveEdits()) return;
  openConfirmModal(
    'Reset All Edits?',
    'This will reset all Light, Color, Detail, Effects, Color Grading, HSL, Curve, Masks, Spot, and Crop adjustments on this photo.',
    () => resetAllEdits(),
    { confirmText: 'Reset all', isDanger: true }
  );
});
exportBtn.addEventListener('click', exportSinglePhoto);

editorMenuBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  toggleEditorMenu();
});
document.addEventListener('click', (event) => {
  if (!editorMenuEl.contains(event.target) && event.target !== editorMenuBtn) {
    closeEditorMenu();
  }
  if (
    isZoomPopoverOpen &&
    zoomControlContainerEl &&
    !zoomControlContainerEl.contains(event.target)
  ) {
    closeZoomPopover();
  }
});
menuCopyEditsBtn.addEventListener('click', openCopyEditsModal);
menuPasteEditsBtn.addEventListener('click', pasteCopiedEdits);

if (copyEditsDefaultsBtn) {
  copyEditsDefaultsBtn.addEventListener('click', () => setCopyEditCheckboxes(DEFAULT_COPY_GROUP_KEYS));
}
if (copyEditsAllBtn) {
  copyEditsAllBtn.addEventListener('click', () => {
    setCopyEditCheckboxes(COPY_EDIT_GROUPS.map((g) => g.key));
  });
}
copyEditGroupCheckboxes.forEach((cb) => {
  cb.addEventListener('change', updateCopyEditsConfirmState);
});
if (copyEditsCancelBtn) {
  copyEditsCancelBtn.addEventListener('click', closeCopyEditsModal);
}
if (copyEditsConfirmBtn) {
  copyEditsConfirmBtn.addEventListener('click', confirmCopyEditsModal);
}
if (copyEditsModalEl) {
  copyEditsModalEl.addEventListener('click', (event) => {
    if (event.target === copyEditsModalEl) closeCopyEditsModal();
  });
}

if (saveSnapshotBtn) {
  saveSnapshotBtn.addEventListener('click', () => openSnapshotNameModal({ mode: 'create' }));
}
if (snapshotNameCancelBtn) {
  snapshotNameCancelBtn.addEventListener('click', closeSnapshotNameModal);
}
if (snapshotNameSaveBtn) {
  snapshotNameSaveBtn.addEventListener('click', submitSnapshotNameModal);
}
if (snapshotNameInputEl) {
  snapshotNameInputEl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitSnapshotNameModal();
    }
  });
}
if (snapshotNameModalEl) {
  snapshotNameModalEl.addEventListener('click', (event) => {
    if (event.target === snapshotNameModalEl) closeSnapshotNameModal();
  });
}

// Copies picked photo bytes into memory as an ArrayBuffer + fresh Blob, builds thumbnail,
// and saves one photo per short IndexedDB transaction BEFORE revoking any object URLs.
async function importPhotoBlobRecord(sourceBlob, fileName, options = {}) {
  const copied = await copyPhotoSourceToMemory(sourceBlob, {
    mimeType: options.mimeType || (sourceBlob && sourceBlob.type) || '',
    format: options.format || '',
    fileName,
    preCopiedBuffer: options.preCopiedBuffer
  });
  const memoryBlob = copied.blob;

  const detectedFormat = imageFormats
    ? await imageFormats.detectFormatFromBlob(memoryBlob, fileName)
    : '';
  let img = null;
  let decodedTempUrl = null;
  let resolvedFormat = detectedFormat;
  let cameraWhiteBalance = null;
  let rawFullWidth = 0;
  let rawFullHeight = 0;
  let rawPreviewOnly = false;

  try {
    if (options.preferFastRawPreview && imageFormats && imageFormats.isRawFormat(detectedFormat)) {
      let embedded = null;
      try {
        embedded = await imageFormats.extractEmbeddedRawPreview(memoryBlob, {
          format: detectedFormat,
          fileName
        });
      } catch (_) {
        embedded = null;
      }
      if (embedded && embedded.img) {
        img = embedded.img;
        decodedTempUrl = embedded.objectUrl;
      } else {
        try {
          const halfDecoded = await imageFormats.decodeRawHalfResolution(memoryBlob, {
            format: detectedFormat,
            fileName
          });
          img = halfDecoded.img;
          decodedTempUrl = halfDecoded.objectUrl;
          cameraWhiteBalance = halfDecoded.cameraWhiteBalance || null;
          rawFullWidth = halfDecoded.fullWidth || 0;
          rawFullHeight = halfDecoded.fullHeight || 0;
        } catch (halfErr) {
          const thumbFallback = await imageFormats.extractLibRawThumbnailFallback(memoryBlob, {
            format: detectedFormat,
            fileName
          });
          img = thumbFallback.img;
          decodedTempUrl = thumbFallback.objectUrl;
          rawPreviewOnly = true;
        }
      }
    } else {
      img = await decodeForImport(memoryBlob, {
        format: detectedFormat,
        fileName
      });
      decodedTempUrl = img._tempObjectUrl || null;
      resolvedFormat = detectedFormat || img._detectedFormat || '';
    }

    const thumbCanvas = document.createElement('canvas');
    let thumbnailBlob = null;
    try {
      const srcW = getSourceWidth(img) || 1;
      const srcH = getSourceHeight(img) || 1;
      const longest = Math.max(srcW, srcH) || 1;
      const scale = longest > LIBRARY_THUMB_SIZE ? LIBRARY_THUMB_SIZE / longest : 1;
      const tw = Math.max(1, Math.round(srcW * scale));
      const th = Math.max(1, Math.round(srcH * scale));
      const thumbCtx = thumbCanvas.getContext('2d');
      if (thumbCtx) {
        drawResampledStepwise(img, 0, 0, srcW, srcH, tw, th, thumbCanvas, thumbCtx);
      }
      thumbnailBlob = await createThumbnailBlob(thumbCanvas, LIBRARY_THUMB_SIZE);
    } finally {
      thumbCanvas.width = 0;
      thumbCanvas.height = 0;
    }

    const now = Date.now();
    let dateTaken = 0;
    if (imageFormats && typeof imageFormats.extractExifDateTaken === 'function') {
      try {
        dateTaken = await imageFormats.extractExifDateTaken(memoryBlob);
      } catch (_) {
        dateTaken = 0;
      }
    }

    const finalMimeType = resolvePhotoMimeType(
      copied.mimeType,
      resolvedFormat,
      fileName,
      copied.buffer
    );
    const finalBlob = finalMimeType === copied.mimeType
      ? memoryBlob
      : new Blob([copied.buffer], { type: finalMimeType });

    const record = {
      id: generateId('photo'),
      name: fileName || `Photo ${new Date(now).toLocaleTimeString()}`,
      originalFormat: resolvedFormat,
      mimeType: finalMimeType,
      originalSize: copied.size,
      originalBlob: finalBlob,
      originalBuffer: copied.buffer,
      thumbnailBlob,
      width: getSourceWidth(img),
      height: getSourceHeight(img),
      cameraWhiteBalance,
      rawFullWidth,
      rawFullHeight,
      rawPreviewOnly,
      rating: 0,
      flag: 'none',
      albumIds: activeAlbumId ? [activeAlbumId] : [],
      snapshots: [],
      dateTaken,
      editState: createDefaultEditState(),
      hasEdits: false,
      createdAt: now,
      updatedAt: now
    };

    let savedToDb = true;
    let saveError = '';
    try {
      await storageDb.savePhoto(record);
    } catch (dbErr) {
      savedToDb = false;
      saveError = (dbErr && dbErr.message) || 'Could not save photo to device storage.';
      console.warn('Saving photo to library failed:', dbErr);
    }

    return { img, decodedTempUrl, record, savedToDb, saveError };
  } catch (err) {
    if (decodedTempUrl && activeObjectUrl !== decodedTempUrl) {
      URL.revokeObjectURL(decodedTempUrl);
    }
    throw err;
  }
}

function cleanupDecodedTempImage(entry) {
  if (!entry) return;
  if (entry.img) {
    disposeDecodedSource(entry.img);
  }
  if (entry.decodedTempUrl && activeObjectUrl !== entry.decodedTempUrl) {
    URL.revokeObjectURL(entry.decodedTempUrl);
  }
}

// File input change (supports single and multi-file Library/Editor import)
fileInput.addEventListener('change', async (event) => {
  const files = Array.from((event.target && event.target.files) || []);
  if (files.length === 0) return;

  if (files.length === 1) {
    const file = files[0];
    let imported = null;
    try {
      const copied = await copyPhotoSourceToMemory(file, {
        mimeType: file.type || '',
        fileName: file.name
      });
      const detectedFmt = imageFormats
        ? await imageFormats.detectFormatFromBlob(copied.blob, file.name)
        : '';
      if (imageFormats && imageFormats.isRawFormat(detectedFmt)) {
        await openRawPhotoPipeline(copied.blob, null, {
          fileName: file.name,
          saveInitialRecord: true
        });
        return;
      }
      imported = await importPhotoBlobRecord(copied.blob, file.name, {
        mimeType: copied.mimeType,
        preCopiedBuffer: copied.buffer
      });
      if (!imported.savedToDb) {
        showErrorToast(
          `Saved "${file.name}" in session only`,
          imported.saveError ? new Error(imported.saveError) : undefined
        );
      }
      await loadDecodedImageIntoEditor(imported.img, imported.record);
    } catch (err) {
      cleanupDecodedTempImage(imported);
      console.error(`Import failed for "${file.name}":`, err);
      showErrorToast(`Could not read "${file.name}"`, err);
    }
    return;
  }

  // Multi-file import: process one by one so heavy HEIC/TIFF/RAW decoding never exhausts memory
  let importedCount = 0;
  const failedFiles = [];
  showToast(`Importing ${files.length} photos…`);

  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    let imported = null;
    try {
      imported = await importPhotoBlobRecord(file, file.name, { preferFastRawPreview: true });
      if (!imported.savedToDb) {
        failedFiles.push({
          name: file.name,
          reason: imported.saveError || 'Could not save photo to IndexedDB'
        });
      } else {
        importedCount += 1;
      }
      // Always revoke decodedTempUrl only AFTER savePhoto has finished
      cleanupDecodedTempImage(imported);
    } catch (err) {
      cleanupDecodedTempImage(imported);
      console.warn(`Skipping unreadable file "${file.name}":`, err);
      failedFiles.push({
        name: file.name,
        reason: err && err.message ? err.message : 'Unsupported or corrupted file'
      });
    }
  }

  if (currentScreen === 'library') {
    await refreshLibraryGrid();
  }

  if (failedFiles.length > 0) {
    const firstFail = failedFiles[0];
    const failSummary = failedFiles.length === 1
      ? `Could not import "${firstFail.name}" (${firstFail.reason})`
      : `Could not import ${failedFiles.length} files (e.g. "${firstFail.name}": ${firstFail.reason})`;
    if (importedCount > 0) {
      showToast(`Imported ${importedCount} photos. ${failSummary}`, true);
    } else {
      showToast(failSummary, true);
    }
  } else if (importedCount > 0) {
    showToast(`Imported ${importedCount} photos to Library`);
  }
});

// Single-URL import used by the Android native Photo Picker / Camera bridge
async function importNewPhotoFromUrl(srcUrl, fileName) {
  let imported = null;
  try {
    if (!srcUrl) {
      throw new Error('No photo source provided.');
    }
    const response = await fetch(srcUrl);
    if (!response.ok) {
      throw new Error(`Could not read photo (HTTP ${response.status}).`);
    }
    const fetchedBlob = await response.blob();
    const copied = await copyPhotoSourceToMemory(fetchedBlob, {
      mimeType: fetchedBlob.type || '',
      fileName
    });

    const detectedFmt = imageFormats
      ? await imageFormats.detectFormatFromBlob(copied.blob, fileName)
      : '';
    if (imageFormats && imageFormats.isRawFormat(detectedFmt)) {
      await openRawPhotoPipeline(copied.blob, null, {
        fileName,
        saveInitialRecord: true
      });
      return;
    }

    imported = await importPhotoBlobRecord(copied.blob, fileName, {
      mimeType: copied.mimeType,
      preCopiedBuffer: copied.buffer
    });
    if (!imported.savedToDb) {
      showErrorToast(
        'Saved locally in session only',
        imported.saveError ? new Error(imported.saveError) : undefined
      );
    }
    await loadDecodedImageIntoEditor(imported.img, imported.record);
  } catch (err) {
    cleanupDecodedTempImage(imported);
    console.error('Import failed:', err);
    const label = fileName ? `Could not read "${fileName}"` : 'Could not open the selected image';
    showErrorToast(label, err);
  } finally {
    // Only revoke temporary source object URLs after the photo bytes have been saved
    if (srcUrl && srcUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(srcUrl);
      } catch (_) {
        // ignore
      }
    }
  }
}

// Bottom tabs
tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// Sliders: `input` updates live preview per move; `change` commits ONE history step on release
sliderInputs.forEach((input) => {
  const key = input.dataset.editKey;
  if (!key) return;

  input.addEventListener('input', () => {
    const numericVal = Number(input.value);
    editState[key] = numericVal;
    updateSliderReadout(key, numericVal);
    if (key === 'straighten') {
      syncCropButtons();
    }
    if (key === 'temperature' || key === 'tint') {
      editState.whiteBalancePreset = 'custom';
      syncWhiteBalanceControls();
    }
    syncActionButtons();
    schedulePreviewRender();
  });

  input.addEventListener('change', () => {
    // Re-render full multi-pass Detail quality upon slider release
    if (DETAIL_ALL_KEYS.includes(key) || adjustmentEngine.hasActiveDetailEdits(editState)) {
      renderPreview();
    } else {
      scheduleHistogramUpdate({ immediate: true });
    }
    // Straighten inside the Crop tab waits for the Crop "Apply" button so it counts as 1 step
    if (key === 'straighten' && activeTab === 'crop') {
      syncCropButtons();
      syncActionButtons();
      return;
    }
    commitHistoryStep();
  });
});

// HSL color swatches & 3 per-color sliders (Hue, Saturation, Luminance)
hslSwatchButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextColor = btn.dataset.hslColor;
    if (!nextColor || !HSL_COLOR_LABELS[nextColor]) return;
    selectedHslColor = nextColor;
    syncHslControls();
  });
});

hslSliderInputs.forEach((input) => {
  const prop = input.dataset.hslProp;
  if (!prop) return;

  input.addEventListener('input', () => {
    const numericVal = Number(input.value);
    editState.hsl[selectedHslColor][prop] = numericVal;
    updateHslSliderReadout(prop, numericVal);
    syncHslControls();
    syncActionButtons();
    schedulePreviewRender();
  });

  input.addEventListener('change', () => {
    if (adjustmentEngine.hasActiveDetailEdits(editState)) {
      renderPreview();
    } else {
      scheduleHistogramUpdate({ immediate: true });
    }
    commitHistoryStep();
  });
});

// Double-tap slider label or value resets just that slider to 0 (+1 history step)
const lastTapTimestamps = new WeakMap();
document.querySelectorAll('[data-reset-key]').forEach((el) => {
  const key = el.dataset.resetKey;
  if (!key) return;

  el.addEventListener('dblclick', (event) => {
    event.preventDefault();
    resetSingleSlider(key);
  });

  el.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse') return;
    const now = performance.now();
    const prev = lastTapTimestamps.get(el) || 0;
    if (now - prev > 40 && now - prev < 340) {
      event.preventDefault();
      lastTapTimestamps.set(el, 0);
      resetSingleSlider(key);
    } else {
      lastTapTimestamps.set(el, now);
    }
  });
});

document.querySelectorAll('[data-hsl-reset]').forEach((el) => {
  const prop = el.dataset.hslReset;
  if (!prop) return;

  el.addEventListener('dblclick', (event) => {
    event.preventDefault();
    resetSingleHslSlider(prop);
  });

  el.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse') return;
    const now = performance.now();
    const prev = lastTapTimestamps.get(el) || 0;
    if (now - prev > 40 && now - prev < 340) {
      event.preventDefault();
      lastTapTimestamps.set(el, 0);
      resetSingleHslSlider(prop);
    } else {
      lastTapTimestamps.set(el, now);
    }
  });
});

// ============================================================================
// 14b. Interactive Color Grading Wheels & Controls
// ============================================================================

const gradingWheelBgCache = new Map();
let activeGradingDrag = null; // { zone, pointerId }

function hslDegreesToRgb255(hueDeg, sat01, light01) {
  const h = (((hueDeg % 360) + 360) % 360) / 360;
  const c = (1 - Math.abs(2 * light01 - 1)) * sat01;
  const hp = h * 6;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) {
    r1 = c; g1 = x;
  } else if (hp < 2) {
    r1 = x; g1 = c;
  } else if (hp < 3) {
    g1 = c; b1 = x;
  } else if (hp < 4) {
    g1 = x; b1 = c;
  } else if (hp < 5) {
    r1 = x; b1 = c;
  } else {
    r1 = c; b1 = x;
  }
  const m = light01 - c * 0.5;
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255)
  ];
}

function getOrBuildGradingWheelBg(pixelSize, radiusPx) {
  const cacheKey = `${pixelSize}_${Math.round(radiusPx)}`;
  const cached = gradingWheelBgCache.get(cacheKey);
  if (cached) return cached;

  const off = document.createElement('canvas');
  off.width = pixelSize;
  off.height = pixelSize;
  const octx = off.getContext('2d');
  if (!octx) return null;

  const imgData = octx.createImageData(pixelSize, pixelSize);
  const data = imgData.data;
  const cx = pixelSize * 0.5;
  const cy = pixelSize * 0.5;
  const maxR = Math.max(8, radiusPx);

  for (let y = 0; y < pixelSize; y += 1) {
    const dy = y - cy;
    for (let x = 0; x < pixelSize; x += 1) {
      const dx = x - cx;
      const dist = Math.hypot(dx, dy);
      const idx = (y * pixelSize + x) * 4;
      if (dist > maxR + 1.5) {
        data[idx + 3] = 0;
        continue;
      }

      const normR = Math.min(1, dist / maxR);
      const hueDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      const sat01 = Math.pow(normR, 0.92);
      const [rgbR, rgbG, rgbB] = hslDegreesToRgb255(hueDeg, sat01, 0.5);
      // Blend toward a dark neutral slate at center so both warm/cool tints stand out clearly
      const neutral = 54 + 18 * (1 - normR);
      const mix = Math.min(1, normR * 1.15);
      const outR = Math.round(neutral + (rgbR - neutral) * mix);
      const outG = Math.round(neutral + (rgbG - neutral) * mix);
      const outB = Math.round(neutral + (rgbB - neutral) * mix);
      const edgeAlpha = dist <= maxR - 1 ? 255 : Math.max(0, Math.min(255, Math.round((maxR + 1 - dist) * 127.5)));

      data[idx] = outR;
      data[idx + 1] = outG;
      data[idx + 2] = outB;
      data[idx + 3] = edgeAlpha;
    }
  }
  octx.putImageData(imgData, 0, 0);

  // Subtle concentric rings + center crosshair for fine tint alignment
  octx.save();
  octx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  octx.lineWidth = Math.max(1, pixelSize / 160);
  [0.333, 0.667, 1.0].forEach((frac) => {
    octx.beginPath();
    octx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
    octx.stroke();
  });
  const crossLen = Math.max(4, maxR * 0.1);
  octx.beginPath();
  octx.moveTo(cx - crossLen, cy);
  octx.lineTo(cx + crossLen, cy);
  octx.moveTo(cx, cy - crossLen);
  octx.lineTo(cx, cy + crossLen);
  octx.stroke();
  octx.restore();

  gradingWheelBgCache.set(cacheKey, off);
  return off;
}

function drawGradingWheel(zone) {
  const canvas = document.getElementById(`grading-wheel-${zone}`);
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect || rect.width < 10 || rect.height < 10) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssSize = Math.min(rect.width, rect.height);
  const pixelSize = Math.max(40, Math.round(cssSize * dpr));
  if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
    canvas.width = pixelSize;
    canvas.height = pixelSize;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pad = Math.round(9 * dpr);
  const radius = Math.max(12, pixelSize * 0.5 - pad);
  const cx = pixelSize * 0.5;
  const cy = pixelSize * 0.5;

  ctx.clearRect(0, 0, pixelSize, pixelSize);
  const bg = getOrBuildGradingWheelBg(pixelSize, radius);
  if (bg) {
    ctx.drawImage(bg, 0, 0, pixelSize, pixelSize);
  }

  const grading = editState.grading || createDefaultGrading();
  const wheel = grading[zone] || createDefaultGradingWheel();
  const angleRad = (wheel.hue * Math.PI) / 180;
  const normDist = Math.max(0, Math.min(1, (wheel.sat || 0) / 100));
  const dotX = cx + Math.cos(angleRad) * normDist * radius;
  const dotY = cy + Math.sin(angleRad) * normDist * radius;

  if (normDist > 0.01) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = Math.max(1.2, 1.4 * dpr);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(dotX, dotY);
    ctx.stroke();
    ctx.restore();
  }

  // Draggable indicator dot
  const dotRadius = Math.max(5, 6.5 * dpr);
  const [dotR, dotG, dotB] = wheel.sat > 0
    ? hslDegreesToRgb255(wheel.hue, Math.max(0.25, normDist), 0.54)
    : [220, 224, 232];

  ctx.save();
  ctx.beginPath();
  ctx.arc(dotX, dotY, dotRadius + 1.5 * dpr, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(dotX, dotY, dotRadius, 0, Math.PI * 2);
  ctx.fillStyle = `rgb(${dotR}, ${dotG}, ${dotB})`;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, 2 * dpr);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}

function drawAllGradingWheels() {
  GRADING_WHEEL_KEYS.forEach((zone) => drawGradingWheel(zone));
}

function syncGradingZoneUI(zone) {
  const grading = editState.grading || createDefaultGrading();
  const wheel = grading[zone] || createDefaultGradingWheel();

  const readoutEl = document.getElementById(`grading-readout-${zone}`);
  if (readoutEl) {
    readoutEl.textContent = `${Math.round(wheel.hue)}° · ${Math.round(wheel.sat)}%`;
    readoutEl.classList.toggle('is-modified', (wheel.sat || 0) > 0);
  }

  const lumSlider = document.getElementById(`slider-grading-${zone}-lum`);
  if (lumSlider) {
    lumSlider.value = String(wheel.lum || 0);
  }
  const lumOutput = document.getElementById(`value-grading-${zone}-lum`);
  if (lumOutput) {
    lumOutput.textContent = formatSliderReadout('lum', wheel.lum || 0);
    lumOutput.classList.toggle('is-modified', (wheel.lum || 0) !== 0);
  }

  const resetWheelBtn = document.getElementById(`grading-reset-${zone}`);
  if (resetWheelBtn) {
    resetWheelBtn.disabled = !originalImage || ((wheel.sat || 0) === 0 && (wheel.lum || 0) === 0);
  }

  drawGradingWheel(zone);
}

function syncGradingControls() {
  if (!editState.grading) {
    editState.grading = createDefaultGrading();
  }
  GRADING_WHEEL_KEYS.forEach((zone) => syncGradingZoneUI(zone));

  const blendingVal = typeof editState.grading.blending === 'number' ? editState.grading.blending : 50;
  const blendingInput = document.getElementById('slider-grading-blending');
  const blendingOutput = document.getElementById('value-grading-blending');
  if (blendingInput) blendingInput.value = String(blendingVal);
  if (blendingOutput) {
    blendingOutput.textContent = formatSliderReadout('blending', blendingVal);
    blendingOutput.classList.toggle('is-modified', blendingVal !== 50);
  }

  const balanceVal = typeof editState.grading.balance === 'number' ? editState.grading.balance : 0;
  const balanceInput = document.getElementById('slider-grading-balance');
  const balanceOutput = document.getElementById('value-grading-balance');
  if (balanceInput) balanceInput.value = String(balanceVal);
  if (balanceOutput) {
    balanceOutput.textContent = formatSliderReadout('balance', balanceVal);
    balanceOutput.classList.toggle('is-modified', balanceVal !== 0);
  }
}

function updateGradingWheelFromPointer(canvas, zone, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  if (!rect || rect.width < 10 || rect.height < 10) return;

  const cssSize = Math.min(rect.width, rect.height);
  const radius = Math.max(8, cssSize * 0.5 - 9);
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  const dx = clientX - cx;
  const dy = clientY - cy;
  const dist = Math.hypot(dx, dy);

  const sat = dist < 3 ? 0 : Math.max(0, Math.min(100, Math.round((dist / radius) * 100)));
  const hue = sat === 0 ? 0 : (((Math.round((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360);

  if (!editState.grading) {
    editState.grading = createDefaultGrading();
  }
  editState.grading[zone].hue = hue;
  editState.grading[zone].sat = sat;
  syncGradingZoneUI(zone);
  syncActionButtons();
  schedulePreviewRender();
}

function resetGradingWheel(zone) {
  if (!originalImage || !GRADING_WHEEL_KEYS.includes(zone)) return;
  if (!editState.grading) editState.grading = createDefaultGrading();
  const cur = editState.grading[zone];
  if (cur && cur.hue === 0 && cur.sat === 0 && cur.lum === 0) return;
  editState.grading[zone] = createDefaultGradingWheel();
  syncGradingZoneUI(zone);
  syncActionButtons();
  renderPreview();
  commitHistoryStep();
}

function resetGradingSlider(spec) {
  if (!originalImage || !spec) return;
  if (!editState.grading) editState.grading = createDefaultGrading();
  if (spec === 'blending') {
    editState.grading.blending = 50;
  } else if (spec === 'balance') {
    editState.grading.balance = 0;
  } else if (spec.endsWith(':lum')) {
    const zone = spec.split(':')[0];
    if (!GRADING_WHEEL_KEYS.includes(zone)) return;
    editState.grading[zone].lum = 0;
  } else {
    return;
  }
  syncGradingControls();
  syncActionButtons();
  renderPreview();
  commitHistoryStep();
}

gradingWheelCanvases.forEach((canvas) => {
  const zone = canvas.dataset.gradingWheel;
  if (!zone || !GRADING_WHEEL_KEYS.includes(zone)) return;

  canvas.addEventListener('pointerdown', (event) => {
    if (!originalImage) return;
    event.preventDefault();
    if (typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (_) {
        // ignore capture error
      }
    }
    activeGradingDrag = { zone, pointerId: event.pointerId };
    updateGradingWheelFromPointer(canvas, zone, event.clientX, event.clientY);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!activeGradingDrag || activeGradingDrag.zone !== zone || activeGradingDrag.pointerId !== event.pointerId) {
      return;
    }
    event.preventDefault();
    updateGradingWheelFromPointer(canvas, zone, event.clientX, event.clientY);
  });

  const finishWheelDrag = (event) => {
    if (!activeGradingDrag || activeGradingDrag.zone !== zone || activeGradingDrag.pointerId !== event.pointerId) {
      return;
    }
    activeGradingDrag = null;
    if (typeof canvas.releasePointerCapture === 'function') {
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch (_) {
        // ignore
      }
    }
    if (adjustmentEngine.hasActiveDetailEdits(editState)) {
      renderPreview();
    } else {
      scheduleHistogramUpdate({ immediate: true });
    }
    commitHistoryStep();
  };

  canvas.addEventListener('pointerup', finishWheelDrag);
  canvas.addEventListener('pointercancel', finishWheelDrag);
});

gradingLumSliders.forEach((input) => {
  const zone = input.dataset.gradingZone;
  if (!zone || !GRADING_WHEEL_KEYS.includes(zone)) return;

  input.addEventListener('input', () => {
    if (!editState.grading) editState.grading = createDefaultGrading();
    editState.grading[zone].lum = Math.max(-100, Math.min(100, Math.round(Number(input.value) || 0)));
    syncGradingZoneUI(zone);
    syncActionButtons();
    schedulePreviewRender();
  });

  input.addEventListener('change', () => {
    if (adjustmentEngine.hasActiveDetailEdits(editState)) {
      renderPreview();
    } else {
      scheduleHistogramUpdate({ immediate: true });
    }
    commitHistoryStep();
  });
});

gradingGlobalSliders.forEach((input) => {
  const prop = input.dataset.gradingProp;
  if (prop !== 'blending' && prop !== 'balance') return;

  input.addEventListener('input', () => {
    if (!editState.grading) editState.grading = createDefaultGrading();
    const raw = Math.round(Number(input.value) || 0);
    editState.grading[prop] = prop === 'blending'
      ? Math.max(0, Math.min(100, raw))
      : Math.max(-100, Math.min(100, raw));
    syncGradingControls();
    syncActionButtons();
    schedulePreviewRender();
  });

  input.addEventListener('change', () => {
    if (adjustmentEngine.hasActiveDetailEdits(editState)) {
      renderPreview();
    } else {
      scheduleHistogramUpdate({ immediate: true });
    }
    commitHistoryStep();
  });
});

gradingWheelResetButtons.forEach((btn) => {
  const zone = btn.dataset.gradingResetWheel;
  if (!zone) return;
  btn.addEventListener('click', () => resetGradingWheel(zone));
});

document.querySelectorAll('[data-grading-reset]').forEach((el) => {
  const spec = el.dataset.gradingReset;
  if (!spec) return;

  el.addEventListener('dblclick', (event) => {
    event.preventDefault();
    resetGradingSlider(spec);
  });

  el.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse') return;
    const now = performance.now();
    const prev = lastTapTimestamps.get(el) || 0;
    if (now - prev > 40 && now - prev < 340) {
      event.preventDefault();
      lastTapTimestamps.set(el, 0);
      resetGradingSlider(spec);
    } else {
      lastTapTimestamps.set(el, now);
    }
  });
});

// Crop aspect presets, Custom ratio inputs, Flip, Rotate 90°, Cancel, Apply
aspectButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!originalImage) return;
    applyAspectPreset(btn.dataset.aspect, { commit: false });
  });
});

function handleCustomAspectInputChange(isCommit) {
  if (!originalImage || !cropCustomWInput || !cropCustomHInput) return;
  const wVal = Number(cropCustomWInput.value);
  const hVal = Number(cropCustomHInput.value);
  if (!Number.isFinite(wVal) || wVal <= 0 || !Number.isFinite(hVal) || hVal <= 0) {
    // Restore last valid numbers when user leaves the input empty/invalid
    if (isCommit) {
      cropCustomWInput.value = String(editState.crop.customW || 4);
      cropCustomHInput.value = String(editState.crop.customH || 5);
    }
    return;
  }
  editState.crop.aspect = 'custom';
  editState.crop.customW = Math.min(9999, wVal);
  editState.crop.customH = Math.min(9999, hVal);
  fitCenteredCropForRatio(resolveCropTargetRatio(editState.crop));
  syncCropButtons();
  updateCropOverlayLayout();
  updateDimensionsLabel();
  syncActionButtons();
  scheduleHistogramUpdate({ immediate: isCommit });
}

if (cropCustomWInput) {
  cropCustomWInput.addEventListener('input', () => handleCustomAspectInputChange(false));
  cropCustomWInput.addEventListener('change', () => handleCustomAspectInputChange(true));
}
if (cropCustomHInput) {
  cropCustomHInput.addEventListener('input', () => handleCustomAspectInputChange(false));
  cropCustomHInput.addEventListener('change', () => handleCustomAspectInputChange(true));
}

if (cropFlipBtn) {
  cropFlipBtn.addEventListener('click', flipCropOrientation);
}

rotateBtn.addEventListener('click', () => {
  if (!originalImage) return;
  editState.rotation = (editState.rotation + 90) % 360;
  if (editState.crop.aspect === 'free') {
    // Rotate existing free crop box 90 degrees clockwise so it tracks the rotated image
    const prev = editState.crop;
    const nextX = Math.max(0, Math.min(1 - prev.height, 1 - (prev.y + prev.height)));
    const nextY = Math.max(0, Math.min(1 - prev.width, prev.x));
    editState.crop.x = nextX;
    editState.crop.y = nextY;
    editState.crop.width = prev.height;
    editState.crop.height = prev.width;
    syncCropButtons();
    updateCropOverlayLayout();
    updateDimensionsLabel();
    syncActionButtons();
  } else {
    applyAspectPreset(editState.crop.aspect, { commit: false });
  }
  renderPreview();
});

if (cropCancelBtn) {
  cropCancelBtn.addEventListener('click', cancelCropChanges);
}
if (cropApplyBtn) {
  cropApplyBtn.addEventListener('click', () => applyCropChanges({ silent: false }));
}

// Presets modal handlers
savePresetBtn.addEventListener('click', () => {
  if (!originalImage) return;
  openSavePresetModal();
});

cancelSavePresetBtn.addEventListener('click', closeSavePresetModal);
savePresetModalEl.addEventListener('click', (event) => {
  if (event.target === savePresetModalEl) closeSavePresetModal();
});

function handleSavePresetConfirm() {
  const trimmed = presetNameInputEl.value.trim();
  if (!trimmed) {
    presetNameInputEl.focus();
    return;
  }

  const includeGrain = Boolean(presetIncludeGrainCheckbox && presetIncludeGrainCheckbox.checked);
  const preset = {
    id: generateId('preset'),
    name: trimmed,
    values: extractAdjustmentValues(editState, { includeGrain }),
    createdAt: Date.now()
  };

  try {
    userPresets = [...userPresets, preset];
    persistUserPresetsToLocalStorage(userPresets);
    closeSavePresetModal();
    renderPresetCards();
    showToast(`Saved preset "${trimmed}"`);
  } catch (err) {
    console.error('Failed to save preset:', err);
    showToast('Could not save preset.');
  }
}

confirmSavePresetBtn.addEventListener('click', handleSavePresetConfirm);
presetNameInputEl.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') handleSavePresetConfirm();
});

// Confirm delete modal handlers
confirmCancelBtn.addEventListener('click', closeConfirmModal);
confirmModalEl.addEventListener('click', (event) => {
  if (event.target === confirmModalEl) closeConfirmModal();
});
confirmOkBtn.addEventListener('click', async () => {
  const action = pendingConfirmAction;
  closeConfirmModal();
  if (action) {
    try {
      await action();
    } catch (err) {
      console.error('Confirmed action failed:', err);
      showErrorToast('Action failed', err);
    }
  }
});

// Compare hold button
function setCompareMode(active) {
  if (!originalImage) return;
  if (active && isShowingOriginalImg) {
    setShowOriginalImgMode(false, { skipRender: true });
  }
  if (active && isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }
  isComparingOriginal = active;
  compareBtn.classList.toggle('is-comparing', active);
  compareBadgeEl.textContent = 'Original';
  compareBadgeEl.classList.toggle('is-hidden', !active);
  renderPreview();
}

/**
 * Toggles the persistent "Show original" button, displaying the raw/original file
 * directly inside a plain <img> element (temporary diagnostic/comparison control).
 */
function setShowOriginalImgMode(active, options = {}) {
  if (!originalImage || !originalCompareImgEl) return;
  if (active && isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }
  if (active && isComparingOriginal) {
    isComparingOriginal = false;
    compareBtn.classList.remove('is-comparing');
  }
  isShowingOriginalImg = Boolean(active);
  if (showOriginalBtn) {
    showOriginalBtn.classList.toggle('is-active', isShowingOriginalImg);
    showOriginalBtn.setAttribute('aria-pressed', String(isShowingOriginalImg));
  }
  if (compareBadgeEl) {
    compareBadgeEl.textContent = isShowingOriginalImg ? 'Original file' : 'Original';
    compareBadgeEl.classList.toggle('is-hidden', !isShowingOriginalImg);
  }
  if (isShowingOriginalImg) {
    const primaryUrl = activeOriginalFileUrl || activeObjectUrl || '';
    if (primaryUrl && originalCompareImgEl.getAttribute('src') !== primaryUrl) {
      originalCompareImgEl.onerror = () => {
        // Non-browser formats (e.g. RAW/TIFF/PSD) cannot render in <img> directly; fall back to decoded PNG URL
        if (activeObjectUrl && originalCompareImgEl.getAttribute('src') !== activeObjectUrl) {
          originalCompareImgEl.onerror = null;
          originalCompareImgEl.src = activeObjectUrl;
        }
      };
      originalCompareImgEl.src = primaryUrl;
    }
  }
  if (!options.skipRender) {
    renderPreview();
  }
}

if (showOriginalBtn) {
  showOriginalBtn.addEventListener('click', () => {
    if (!originalImage || showOriginalBtn.disabled) return;
    setShowOriginalImgMode(!isShowingOriginalImg);
  });
}

compareBtn.addEventListener('pointerdown', (event) => {
  if (compareBtn.disabled || !originalImage) return;
  event.preventDefault();
  compareBtn.setPointerCapture(event.pointerId);
  setCompareMode(true);
});

const releaseCompare = () => {
  if (isComparingOriginal) setCompareMode(false);
};
compareBtn.addEventListener('pointerup', releaseCompare);
compareBtn.addEventListener('pointercancel', releaseCompare);
compareBtn.addEventListener('lostpointercapture', releaseCompare);

// Custom Zoom Popover Controls, Pinch-to-Zoom, Pan & Double-Tap Fit <-> 100%
if (zoomIndicatorBtn) {
  zoomIndicatorBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!originalImage || zoomIndicatorBtn.disabled) return;
    toggleZoomPopover();
  });
}

if (zoomSliderInputEl) {
  zoomSliderInputEl.addEventListener('input', () => {
    if (!originalImage) return;
    const pct = Math.max(ZOOM_SLIDER_MIN_PCT, Math.min(ZOOM_SLIDER_MAX_PCT, Number(zoomSliderInputEl.value) || 100));
    setZoomCustomScale(pct / 100, { fromSlider: true });
  });
  zoomSliderInputEl.addEventListener('change', () => {
    if (!originalImage) return;
    scheduleZoomDetailRender({ delayMs: 25 });
  });
}

if (zoomCustomFormEl && zoomPercentInputEl) {
  zoomCustomFormEl.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!originalImage) return;
    const parsed = Number(zoomPercentInputEl.value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      zoomPercentInputEl.value = String(Math.round(getEffectiveZoomScale() * 100));
      return;
    }
    const clampedPct = Math.max(ZOOM_INPUT_MIN_PCT, Math.min(ZOOM_INPUT_MAX_PCT, Math.round(parsed)));
    setZoomCustomScale(clampedPct / 100, { fromNumberInput: false });
    zoomPercentInputEl.blur();
  });
}

zoomQuickPresetButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!originalImage) return;
    const preset = btn.dataset.zoomPreset;
    if (preset === 'fit') {
      resetZoomToFit();
    } else if (preset === 'fill') {
      setZoomFillMode();
    } else {
      const targetPct = Number(preset);
      if (Number.isFinite(targetPct) && targetPct > 0) {
        setZoomCustomScale(targetPct / 100);
      }
    }
  });
});

/**
 * Cancels any in-progress single-finger overlay drag without creating an Undo
 * step or dropping an unintended spot/brush mark when a two-finger pinch begins.
 */
function abortSingleFingerOverlayGestureForPinch() {
  if (cropDragState) {
    const startCrop = cropDragState.startCrop;
    cropDragState = null;
    if (startCrop) {
      editState.crop = { ...startCrop };
      updateCropOverlayLayout();
      updateDimensionsLabel();
      syncCropButtons();
    }
  }
  if (maskDragState) {
    const drag = maskDragState;
    maskDragState = null;
    const mask = (editState.masks || []).find((m) => m.id === drag.maskId);
    if (mask) {
      if (drag.mode === 'brush-paint' && drag.strokeState && drag.strokeState.baseData) {
        mask.maskData.set(drag.strokeState.baseData);
        mask.maskVersion = (mask.maskVersion || 0) + 1;
      } else if (drag.startSnapshot) {
        Object.assign(mask, drag.startSnapshot);
      }
    }
    brushCursorPos = null;
    renderPreview();
  }
  if (spotDragState) {
    const drag = spotDragState;
    spotDragState = null;
    const spots = editState.spots || [];
    if (drag.isNewSpot && drag.spotIndex >= 0 && drag.spotIndex < spots.length) {
      spots.splice(drag.spotIndex, 1);
      selectedSpotIndex = spots.length > 0 ? Math.min(drag.spotIndex, spots.length - 1) : -1;
    } else if (drag.startSpot && spots[drag.spotIndex]) {
      Object.assign(spots[drag.spotIndex], drag.startSpot);
    }
    syncSpotControls();
    syncActionButtons();
    renderPreview();
  }
}

if (canvasWrapperEl) {
  // Capture phase tracks multi-touch gestures reliably across all tabs (including Crop/Masks/Spot)
  canvasWrapperEl.addEventListener('pointerdown', (event) => {
    if (!originalImage || isWbEyedropperActive) return;
    if (event.target && event.target.closest && event.target.closest('#zoom-control-container, #wb-picker-overlay')) {
      return;
    }

    if (isZoomPopoverOpen) {
      closeZoomPopover();
    }

    stageActivePointers.set(event.pointerId, {
      clientX: event.clientX,
      clientY: event.clientY,
      pointerType: event.pointerType
    });

    if (stageActivePointers.size === 2) {
      // Transition cleanly from 1-finger action (pan or accidental overlay start) into 2-finger pinch-zoom + pan
      zoomPanDragState = null;
      abortSingleFingerOverlayGestureForPinch();
      canvasWrapperEl.classList.remove('is-panning');

      const pts = Array.from(stageActivePointers.values());
      const p1 = pts[0];
      const p2 = pts[1];
      const wrapRect = canvasWrapperEl.getBoundingClientRect();
      const midClientX = (p1.clientX + p2.clientX) * 0.5;
      const midClientY = (p1.clientY + p2.clientY) * 0.5;

      pinchGestureState = {
        startDist: Math.max(8, Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY)),
        startMidX: midClientX - wrapRect.left - wrapRect.width * 0.5,
        startMidY: midClientY - wrapRect.top - wrapRect.height * 0.5,
        startScale: getEffectiveZoomScale(),
        startPanX: zoomPanX,
        startPanY: zoomPanY
      };
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (stageActivePointers.size > 2) {
      event.stopPropagation();
      return;
    }

    // Suppress brief post-pinch lingering single finger from starting accidental spot/brush strokes
    if (performance.now() < zoomSuppressGesturesUntil && (activeTab === 'masks' || activeTab === 'spot' || activeTab === 'crop')) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    // Check whether a single-finger drag should pan the canvas
    if (zoomMode !== 'fit') {
      const targetCropDrag = activeTab === 'crop' && event.target.closest && event.target.closest('[data-drag-mode]');
      const isDirectCanvasTab = activeTab !== 'masks' && activeTab !== 'spot' && !targetCropDrag;
      if (isDirectCanvasTab) {
        const clamped = clampZoomPan(zoomPanX, zoomPanY, getEffectiveZoomScale());
        const canPan =
          clamped.dispW > clamped.wrapW + 0.5 || clamped.dispH > clamped.wrapH + 0.5;
        if (canPan) {
          event.preventDefault();
          try {
            canvasWrapperEl.setPointerCapture(event.pointerId);
          } catch (_) {
            // ignore
          }
          canvasWrapperEl.classList.add('is-panning');
          zoomPanDragState = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originPanX: zoomPanX,
            originPanY: zoomPanY,
            moved: false
          };
        }
      }
    }
  }, { capture: true });

  canvasWrapperEl.addEventListener('pointermove', (event) => {
    if (stageActivePointers.has(event.pointerId)) {
      const entry = stageActivePointers.get(event.pointerId);
      entry.clientX = event.clientX;
      entry.clientY = event.clientY;
    }

    if (pinchGestureState && stageActivePointers.size >= 2) {
      event.preventDefault();
      event.stopPropagation();

      const pts = Array.from(stageActivePointers.values());
      const p1 = pts[0];
      const p2 = pts[1];
      const dist = Math.max(8, Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY));
      const { fitScale } = getZoomFitAndFillScales();
      const minPinchScale = Math.min(ZOOM_SLIDER_MIN_PCT / 100, fitScale);
      const maxPinchScale = Math.max(ZOOM_SLIDER_MAX_PCT / 100, getEffectiveZoomScale());
      const rawScale = pinchGestureState.startScale * (dist / pinchGestureState.startDist);
      const nextScale = Math.max(minPinchScale, Math.min(maxPinchScale, rawScale));

      const wrapRect = canvasWrapperEl.getBoundingClientRect();
      const curMidX = (p1.clientX + p2.clientX) * 0.5 - wrapRect.left - wrapRect.width * 0.5;
      const curMidY = (p1.clientY + p2.clientY) * 0.5 - wrapRect.top - wrapRect.height * 0.5;

      const ratio = nextScale / Math.max(1e-5, pinchGestureState.startScale);
      const nextPanX = curMidX - (pinchGestureState.startMidX - pinchGestureState.startPanX) * ratio;
      const nextPanY = curMidY - (pinchGestureState.startMidY - pinchGestureState.startPanY) * ratio;

      zoomMode = 'custom';
      zoomScale = nextScale;
      zoomPanX = nextPanX;
      zoomPanY = nextPanY;
      applyZoomTransform();
      syncZoomControlsUI();
      return;
    }

    if (zoomPanDragState && event.pointerId === zoomPanDragState.pointerId) {
      event.preventDefault();
      const dx = event.clientX - zoomPanDragState.startX;
      const dy = event.clientY - zoomPanDragState.startY;
      if (Math.hypot(dx, dy) > 4) {
        zoomPanDragState.moved = true;
      }
      zoomPanX = zoomPanDragState.originPanX + dx;
      zoomPanY = zoomPanDragState.originPanY + dy;
      applyZoomTransform();
      return;
    }

    if (performance.now() < zoomSuppressGesturesUntil && (activeTab === 'masks' || activeTab === 'spot' || activeTab === 'crop')) {
      event.stopPropagation();
    }
  }, { capture: true });

  const handleStagePointerEnd = (event) => {
    const hadPointer = stageActivePointers.has(event.pointerId);
    stageActivePointers.delete(event.pointerId);

    if (pinchGestureState) {
      event.stopPropagation();
      zoomSuppressGesturesUntil = performance.now() + 260;
      if (stageActivePointers.size < 2) {
        pinchGestureState = null;
        // Snap cleanly to Fit mode if user pinched all the way back to Fit resolution
        const { fitScale } = getZoomFitAndFillScales();
        if (zoomScale <= fitScale * 1.02) {
          resetZoomToFit();
        } else {
          applyZoomTransform();
          syncZoomControlsUI({ includeNumberInput: true });
          scheduleZoomDetailRender({ delayMs: 45 });
        }
      }
      return;
    }

    let panWasMoved = false;
    if (zoomPanDragState && event.pointerId === zoomPanDragState.pointerId) {
      panWasMoved = Boolean(zoomPanDragState.moved);
      zoomPanDragState = null;
      canvasWrapperEl.classList.remove('is-panning');
      try {
        if (canvasWrapperEl.hasPointerCapture && canvasWrapperEl.hasPointerCapture(event.pointerId)) {
          canvasWrapperEl.releasePointerCapture(event.pointerId);
        }
      } catch (_) {
        // ignore
      }
      scheduleZoomDetailRender({ delayMs: 45 });
    }

    // Double-tap on photo switches smoothly between Fit and 100%
    if (
      hadPointer &&
      event.type === 'pointerup' &&
      !panWasMoved &&
      stageActivePointers.size === 0 &&
      performance.now() >= zoomSuppressGesturesUntil &&
      originalImage &&
      !isWbEyedropperActive &&
      activeTab !== 'spot' &&
      activeTab !== 'masks' &&
      !(activeTab === 'crop' && event.target && event.target.closest && event.target.closest('.crop-handle, .crop-edge')) &&
      !(event.target && event.target.closest && event.target.closest('#zoom-control-container, #wb-picker-overlay'))
    ) {
      const now = performance.now();
      const dt = now - lastStageTapInfo.time;
      const tapDist = Math.hypot(event.clientX - lastStageTapInfo.x, event.clientY - lastStageTapInfo.y);
      if (dt > 35 && dt < 320 && tapDist < 36) {
        lastStageTapInfo = { time: 0, x: 0, y: 0 };
        toggleDoubleTapZoom(event.clientX, event.clientY);
      } else {
        lastStageTapInfo = { time: now, x: event.clientX, y: event.clientY };
      }
    }
  };

  canvasWrapperEl.addEventListener('pointerup', handleStagePointerEnd, { capture: true });
  canvasWrapperEl.addEventListener('pointercancel', handleStagePointerEnd, { capture: true });

  // Desktop / trackpad wheel zoom around cursor position
  canvasWrapperEl.addEventListener('wheel', (event) => {
    if (!originalImage || isWbEyedropperActive) return;
    if (event.target && event.target.closest && event.target.closest('#zoom-control-container')) return;
    event.preventDefault();
    const curScale = getEffectiveZoomScale();
    const { fitScale } = getZoomFitAndFillScales();
    const zoomFactor = Math.exp(-event.deltaY * 0.0022);
    const minWheelScale = Math.min(ZOOM_SLIDER_MIN_PCT / 100, fitScale);
    const wrapRect = canvasWrapperEl.getBoundingClientRect();
    const focalX = event.clientX - wrapRect.left - wrapRect.width * 0.5;
    const focalY = event.clientY - wrapRect.top - wrapRect.height * 0.5;
    const targetScale = curScale * zoomFactor;
    if (targetScale <= fitScale * 1.01 && zoomFactor < 1 && fitScale >= minWheelScale) {
      resetZoomToFit();
    } else {
      setZoomCustomScale(targetScale, {
        focalX,
        focalY,
        minScale: minWheelScale,
        maxScale: ZOOM_SLIDER_MAX_PCT / 100,
        deferDetail: true
      });
      scheduleZoomDetailRender({ delayMs: 85 });
    }
  }, { passive: false });
}

// ============================================================================
// 15. Interactive Tone Curve Editor (Monotone Cubic Spline, Max 8 Points)
// ============================================================================

const CURVE_GRAPH_PADDING = 16;
const CURVE_MAX_POINTS = 8;
const CURVE_MIN_POINT_GAP = 0.025;
const CURVE_POINT_HIT_RADIUS = 28;
const CURVE_LINE_HIT_RADIUS = 32;
const CURVE_DELETE_MARGIN = 18;

const CURVE_CHANNEL_COLORS = {
  rgb: '#f8fafc',
  red: '#ef4444',
  green: '#22c55e',
  blue: '#3b82f6'
};

let curveDragState = null;
let lastCurvePointTap = { index: -1, time: 0 };

function getCurvePlotMetrics() {
  const rect = curveCanvas.getBoundingClientRect();
  const size = Math.max(1, rect.width || curveCanvas.clientWidth || 200);
  const plotSize = Math.max(1, size - CURVE_GRAPH_PADDING * 2);
  return { rect, size, plotSize, pad: CURVE_GRAPH_PADDING };
}

function curvePointToCanvasPx(pt, metrics) {
  return {
    x: metrics.pad + pt.x * metrics.plotSize,
    y: metrics.pad + (1 - pt.y) * metrics.plotSize
  };
}

function canvasPxToCurveNorm(cx, cy, metrics) {
  return {
    x: (cx - metrics.pad) / metrics.plotSize,
    y: 1 - (cy - metrics.pad) / metrics.plotSize
  };
}

/**
 * Returns the active channel's points, omitting a point currently dragged off
 * the graph so the spline and preview smoothly preview its removal.
 */
function getActiveCurvePointsForRender() {
  const pts = editState.curve[activeCurveChannel] || curveUtils.createDefaultChannelCurve();
  if (curveDragState && curveDragState.pendingDelete) {
    return pts.filter((_, idx) => idx !== curveDragState.pointIndex);
  }
  return pts;
}

/**
 * Draws the square 4x4 grid, diagonal baseline, subtle inactive curves, active
 * monotone cubic spline, and large finger-friendly control points.
 */
function drawCurveGraph() {
  if (!curveCanvas || !curveCtx) return;
  const metrics = getCurvePlotMetrics();
  if (metrics.size <= 1) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const pixelTarget = Math.round(metrics.size * dpr);
  if (curveCanvas.width !== pixelTarget || curveCanvas.height !== pixelTarget) {
    curveCanvas.width = pixelTarget;
    curveCanvas.height = pixelTarget;
  }

  curveCtx.save();
  curveCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  curveCtx.clearRect(0, 0, metrics.size, metrics.size);

  const { pad, plotSize } = metrics;

  // Background fill
  curveCtx.fillStyle = '#0b0d10';
  curveCtx.fillRect(0, 0, metrics.size, metrics.size);

  // Subtle 4x4 grid lines inside plot area
  curveCtx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const pos = pad + (plotSize * i) / 4;
    curveCtx.strokeStyle = i === 2 ? 'rgba(255, 255, 255, 0.15)' : 'rgba(255, 255, 255, 0.07)';
    curveCtx.beginPath();
    curveCtx.moveTo(pos, pad);
    curveCtx.lineTo(pos, pad + plotSize);
    curveCtx.stroke();

    curveCtx.beginPath();
    curveCtx.moveTo(pad, pos);
    curveCtx.lineTo(pad + plotSize, pos);
    curveCtx.stroke();
  }

  // Diagonal reference line (no change: bottom-left -> top-right)
  curveCtx.save();
  curveCtx.setLineDash([4, 4]);
  curveCtx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  curveCtx.lineWidth = 1;
  curveCtx.beginPath();
  curveCtx.moveTo(pad, pad + plotSize);
  curveCtx.lineTo(pad + plotSize, pad);
  curveCtx.stroke();
  curveCtx.restore();

  // Draw faint preview of other edited channels in the background
  curveUtils.CURVE_CHANNELS.forEach((ch) => {
    if (ch === activeCurveChannel) return;
    const chPts = editState.curve[ch];
    if (curveUtils.isChannelCurveIdentity(chPts)) return;
    const evalOther = curveUtils.createMonotoneSplineEvaluator(chPts);
    curveCtx.save();
    curveCtx.globalAlpha = 0.28;
    curveCtx.strokeStyle = CURVE_CHANNEL_COLORS[ch];
    curveCtx.lineWidth = 1.5;
    curveCtx.beginPath();
    for (let s = 0; s <= 64; s += 1) {
      const nx = s / 64;
      const ny = evalOther(nx);
      const p = curvePointToCanvasPx({ x: nx, y: ny }, metrics);
      if (s === 0) curveCtx.moveTo(p.x, p.y);
      else curveCtx.lineTo(p.x, p.y);
    }
    curveCtx.stroke();
    curveCtx.restore();
  });

  // Draw active channel monotone cubic spline
  const splinePts = getActiveCurvePointsForRender();
  const evaluate = curveUtils.createMonotoneSplineEvaluator(splinePts);
  const strokeColor = CURVE_CHANNEL_COLORS[activeCurveChannel] || '#f8fafc';

  const samples = 96;
  curveCtx.save();
  curveCtx.beginPath();
  for (let s = 0; s <= samples; s += 1) {
    const nx = s / samples;
    const ny = evaluate(nx);
    const p = curvePointToCanvasPx({ x: nx, y: ny }, metrics);
    if (s === 0) curveCtx.moveTo(p.x, p.y);
    else curveCtx.lineTo(p.x, p.y);
  }
  curveCtx.strokeStyle = strokeColor;
  curveCtx.lineWidth = 2.5;
  curveCtx.lineJoin = 'round';
  curveCtx.lineCap = 'round';
  curveCtx.stroke();

  // Subtle shaded fill below the active spline
  curveCtx.lineTo(pad + plotSize, pad + plotSize);
  curveCtx.lineTo(pad, pad + plotSize);
  curveCtx.closePath();
  curveCtx.globalAlpha = 0.08;
  curveCtx.fillStyle = strokeColor;
  curveCtx.fill();
  curveCtx.restore();

  // Draw large touch-friendly control points
  const pts = editState.curve[activeCurveChannel] || curveUtils.createDefaultChannelCurve();
  pts.forEach((pt, idx) => {
    const isDragging = Boolean(curveDragState && curveDragState.pointIndex === idx);
    const isPendingDelete = Boolean(isDragging && curveDragState.pendingDelete);
    const px = curvePointToCanvasPx(pt, metrics);

    // Outer touch halo
    curveCtx.beginPath();
    curveCtx.arc(px.x, px.y, isDragging ? 14 : 11, 0, Math.PI * 2);
    curveCtx.fillStyle = isPendingDelete
      ? 'rgba(239, 68, 68, 0.25)'
      : 'rgba(56, 189, 248, 0.16)';
    curveCtx.fill();

    // Main circular control point handle
    curveCtx.beginPath();
    curveCtx.arc(px.x, px.y, isDragging ? 8.5 : 7, 0, Math.PI * 2);
    curveCtx.fillStyle = isPendingDelete ? '#ef4444' : '#0b0d10';
    curveCtx.fill();
    curveCtx.lineWidth = 2.5;
    curveCtx.strokeStyle = isPendingDelete ? '#fca5a5' : strokeColor;
    curveCtx.stroke();
  });

  curveCtx.restore();
}

curveChannelButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const nextChannel = btn.dataset.curveChannel;
    if (!nextChannel || !CURVE_CHANNEL_COLORS[nextChannel]) return;
    activeCurveChannel = nextChannel;
    curveDragState = null;
    lastCurvePointTap = { index: -1, time: 0 };
    syncCurveControls();
  });
});

if (resetCurveBtn) {
  resetCurveBtn.addEventListener('click', resetCurrentCurveChannel);
}

curveCanvas.addEventListener('pointerdown', (event) => {
  if (!originalImage) return;
  event.preventDefault();

  const metrics = getCurvePlotMetrics();
  const cx = event.clientX - metrics.rect.left;
  const cy = event.clientY - metrics.rect.top;
  const pts = editState.curve[activeCurveChannel];

  // 1. Check if the user tapped an existing control point
  let closestIdx = -1;
  let closestDist = Infinity;
  pts.forEach((pt, idx) => {
    const p = curvePointToCanvasPx(pt, metrics);
    const d = Math.hypot(cx - p.x, cy - p.y);
    if (d < closestDist) {
      closestDist = d;
      closestIdx = idx;
    }
  });

  if (closestIdx !== -1 && closestDist <= CURVE_POINT_HIT_RADIUS) {
    curveCanvas.setPointerCapture(event.pointerId);
    curveDragState = {
      pointIndex: closestIdx,
      addedNew: false,
      pendingDelete: false,
      startClientX: event.clientX,
      startClientY: event.clientY,
      moved: false
    };
    drawCurveGraph();
    return;
  }

  // 2. Otherwise check if the user tapped near the curve line to add a point
  const withinGraphX = cx >= metrics.pad - 14 && cx <= metrics.pad + metrics.plotSize + 14;
  const withinGraphY = cy >= metrics.pad - 14 && cy <= metrics.pad + metrics.plotSize + 14;
  if (!withinGraphX || !withinGraphY) return;

  const evaluate = curveUtils.createMonotoneSplineEvaluator(pts);
  let minLineDist = Infinity;
  for (let s = 0; s <= 96; s += 1) {
    const nx = s / 96;
    const ny = evaluate(nx);
    const p = curvePointToCanvasPx({ x: nx, y: ny }, metrics);
    const d = Math.hypot(cx - p.x, cy - p.y);
    if (d < minLineDist) {
      minLineDist = d;
    }
  }

  if (minLineDist > CURVE_LINE_HIT_RADIUS) return;

  if (pts.length >= CURVE_MAX_POINTS) {
    showToast(`Maximum ${CURVE_MAX_POINTS} points per curve`);
    return;
  }

  const norm = canvasPxToCurveNorm(cx, cy, metrics);
  const clampedX = Math.max(CURVE_MIN_POINT_GAP, Math.min(1 - CURVE_MIN_POINT_GAP, norm.x));

  // Find sorted insertion index and keep minimum spacing from neighbors
  let insertIdx = pts.findIndex((pt) => pt.x > clampedX);
  if (insertIdx <= 0) insertIdx = 1;
  if (insertIdx >= pts.length) insertIdx = pts.length - 1;

  const minAllowedX = pts[insertIdx - 1].x + CURVE_MIN_POINT_GAP;
  const maxAllowedX = pts[insertIdx].x - CURVE_MIN_POINT_GAP;
  if (minAllowedX > maxAllowedX) {
    return;
  }

  const finalX = Math.max(minAllowedX, Math.min(maxAllowedX, clampedX));
  const finalY = evaluate(finalX);
  pts.splice(insertIdx, 0, { x: finalX, y: finalY });

  curveCanvas.setPointerCapture(event.pointerId);
  curveDragState = {
    pointIndex: insertIdx,
    addedNew: true,
    pendingDelete: false,
    startClientX: event.clientX,
    startClientY: event.clientY,
    moved: true
  };

  syncCurveControls();
  syncActionButtons();
  schedulePreviewRender();
});

curveCanvas.addEventListener('pointermove', (event) => {
  if (!curveDragState || !originalImage) return;

  const distMoved = Math.hypot(
    event.clientX - curveDragState.startClientX,
    event.clientY - curveDragState.startClientY
  );
  if (distMoved > 4) {
    curveDragState.moved = true;
  }

  const metrics = getCurvePlotMetrics();
  const cx = event.clientX - metrics.rect.left;
  const cy = event.clientY - metrics.rect.top;
  const pts = editState.curve[activeCurveChannel];
  const idx = curveDragState.pointIndex;
  const pt = pts[idx];
  if (!pt) return;

  const norm = canvasPxToCurveNorm(cx, cy, metrics);
  const clampedY = Math.max(0, Math.min(1, norm.y));
  const isEndpoint = idx === 0 || idx === pts.length - 1;

  if (isEndpoint) {
    // End points can only move vertically along x=0 or x=1
    pt.x = idx === 0 ? 0 : 1;
    pt.y = clampedY;
    curveDragState.pendingDelete = false;
  } else {
    const isOffGraph =
      cx < metrics.pad - CURVE_DELETE_MARGIN ||
      cx > metrics.pad + metrics.plotSize + CURVE_DELETE_MARGIN ||
      cy < metrics.pad - CURVE_DELETE_MARGIN ||
      cy > metrics.pad + metrics.plotSize + CURVE_DELETE_MARGIN;

    curveDragState.pendingDelete = isOffGraph;
    if (!isOffGraph) {
      const minX = pts[idx - 1].x + CURVE_MIN_POINT_GAP;
      const maxX = pts[idx + 1].x - CURVE_MIN_POINT_GAP;
      pt.x = Math.max(minX, Math.min(maxX, norm.x));
      pt.y = clampedY;
    }
  }

  drawCurveGraph();
  schedulePreviewRender();
});

function finishCurveDrag(event) {
  if (!curveDragState) return;
  const drag = curveDragState;
  curveDragState = null;

  if (curveCanvas.hasPointerCapture && event && event.pointerId !== undefined) {
    try {
      if (curveCanvas.hasPointerCapture(event.pointerId)) {
        curveCanvas.releasePointerCapture(event.pointerId);
      }
    } catch (_) {
      // ignore
    }
  }

  const pts = editState.curve[activeCurveChannel];
  const idx = drag.pointIndex;
  const isInterior = idx > 0 && idx < pts.length - 1;

  if (drag.pendingDelete && isInterior) {
    pts.splice(idx, 1);
    lastCurvePointTap = { index: -1, time: 0 };
    syncCurveControls();
    syncActionButtons();
    renderPreview();
    commitHistoryStep();
    return;
  }

  if (!drag.moved && !drag.addedNew) {
    const now = performance.now();
    if (
      isInterior &&
      lastCurvePointTap.index === idx &&
      now - lastCurvePointTap.time < 360
    ) {
      pts.splice(idx, 1);
      lastCurvePointTap = { index: -1, time: 0 };
      syncCurveControls();
      syncActionButtons();
      renderPreview();
      commitHistoryStep();
      return;
    }
    lastCurvePointTap = { index: idx, time: now };
    drawCurveGraph();
    return;
  }

  lastCurvePointTap = { index: -1, time: 0 };
  syncCurveControls();
  syncActionButtons();
  renderPreview();
  commitHistoryStep();
}

curveCanvas.addEventListener('pointerup', finishCurveDrag);
curveCanvas.addEventListener('pointercancel', finishCurveDrag);

// Keep Crop, Mask overlay, Spot overlay, and Curve canvas aligned when viewport resizes (at most 1 frame)
if ('ResizeObserver' in window) {
  const resizeObserver = new ResizeObserver(() => {
    if (resizeOverlayFrameId !== null) return;
    resizeOverlayFrameId = requestAnimationFrame(() => {
      resizeOverlayFrameId = null;
      applyZoomTransform({ skipOverlays: true });
      syncZoomControlsUI();
      updateCropOverlayLayout();
      if (activeTab === 'masks') {
        updateMaskOverlayLayout();
      }
      if (activeTab === 'spot') {
        updateSpotOverlayLayout();
      }
      if (activeTab === 'curve') {
        drawCurveGraph();
      }
      if (activeTab === 'grading') {
        drawAllGradingWheels();
      }
    });
  });
  resizeObserver.observe(canvasWrapperEl);
  resizeObserver.observe(editorCanvas);
  resizeObserver.observe(curveCanvas);
  gradingWheelCanvases.forEach((cv) => resizeObserver.observe(cv));
}

// ============================================================================
// 16. Interactive Gradient Masks (Linear & Radial, Max 5 Masks)
// ============================================================================

const MASK_HANDLE_HIT_RADIUS = 28; // >= 48dp touch target diameter (56px)

let maskDragState = null;

function ensureValidSelectedMask() {
  const masks = editState.masks || [];
  if (masks.length === 0) {
    selectedMaskId = null;
    pendingDrawMaskId = null;
    return null;
  }
  let selected = masks.find((m) => m.id === selectedMaskId);
  if (!selected) {
    selected = masks[masks.length - 1];
    selectedMaskId = selected.id;
  }
  return selected;
}

function getSelectedMask() {
  return ensureValidSelectedMask();
}

function getMaskLabel(mask, index) {
  const prefix = mask.type === 'radial'
    ? 'Radial'
    : mask.type === 'brush'
      ? 'Brush'
      : 'Linear';
  return `${prefix} ${index + 1}`;
}

function getMaskTransformContext() {
  if (!originalImage || !previewSourceCanvas.width) return null;
  const dispRect = getDisplayedCanvasRect();
  if (!dispRect.width || !dispRect.height) return null;

  const srcW = previewSourceCanvas.width;
  const srcH = previewSourceCanvas.height;
  const aspect = srcW / Math.max(1, srcH);
  const oriented = getOrientedDimensions(srcW, srcH, editState.rotation);
  const crop = activeTab !== 'crop' ? editState.crop : { x: 0, y: 0, width: 1, height: 1 };
  const outW = Math.max(1, Math.round(crop.width * oriented.width));
  const outH = Math.max(1, Math.round(crop.height * oriented.height));
  const totalAngleRad = ((editState.rotation + editState.straighten) * Math.PI) / 180;
  const fillScale = computeStraightenScale(oriented.width, oriented.height, editState.straighten);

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
    fillScale
  };
}

function sourceUvToOverlayPx(u, v, ctx) {
  const sx = (u - 0.5) * ctx.srcW;
  const sy = (v - 0.5) * ctx.srcH;
  const rx = ctx.fillScale * (sx * ctx.cosA - sy * ctx.sinA);
  const ry = ctx.fillScale * (sx * ctx.sinA + sy * ctx.cosA);
  const pxOut = rx + ctx.oriented.width * 0.5 - ctx.crop.x * ctx.oriented.width;
  const pyOut = ry + ctx.oriented.height * 0.5 - ctx.crop.y * ctx.oriented.height;
  return {
    x: ctx.offsetX + (pxOut / ctx.outW) * ctx.rectW,
    y: ctx.offsetY + (pyOut / ctx.outH) * ctx.rectH
  };
}

function overlayPxToSourceUv(px, py, ctx) {
  const localPx = px - ctx.offsetX;
  const localPy = py - ctx.offsetY;
  const pxOut = (localPx / ctx.rectW) * ctx.outW;
  const pyOut = (localPy / ctx.rectH) * ctx.outH;
  const rx = pxOut - ctx.oriented.width * 0.5 + ctx.crop.x * ctx.oriented.width;
  const ry = pyOut - ctx.oriented.height * 0.5 + ctx.crop.y * ctx.oriented.height;
  const sx = (rx * ctx.cosA + ry * ctx.sinA) / ctx.fillScale;
  const sy = (-rx * ctx.sinA + ry * ctx.cosA) / ctx.fillScale;
  return {
    u: sx / ctx.srcW + 0.5,
    v: sy / ctx.srcH + 0.5
  };
}

function getRadialRimPointsUv(mask, aspect) {
  const cosM = Math.cos(mask.angle || 0);
  const sinM = Math.sin(mask.angle || 0);
  const rx = Math.max(0.02, mask.rx || 0.25);
  const ry = Math.max(0.02, mask.ry || 0.25);
  return {
    center: { u: mask.cx, v: mask.cy },
    right: { u: mask.cx + (cosM * rx) / aspect, v: mask.cy + sinM * rx },
    left: { u: mask.cx - (cosM * rx) / aspect, v: mask.cy - sinM * rx },
    bottom: { u: mask.cx - (sinM * ry) / aspect, v: mask.cy + cosM * ry },
    top: { u: mask.cx + (sinM * ry) / aspect, v: mask.cy - cosM * ry }
  };
}

function updateMaskOverlayLayout() {
  if (activeTab !== 'masks' || !originalImage || isComparingOriginal) return;
  const wrapW = Math.max(1, (canvasWrapperEl && canvasWrapperEl.clientWidth) || editorCanvas.clientWidth || 1);
  const wrapH = Math.max(1, (canvasWrapperEl && canvasWrapperEl.clientHeight) || editorCanvas.clientHeight || 1);

  // Always keep overlay canvas sized to viewport (safe bitmap size even at 800% zoom)
  maskOverlayCanvas.style.left = '0px';
  maskOverlayCanvas.style.top = '0px';
  maskOverlayCanvas.style.width = `${wrapW}px`;
  maskOverlayCanvas.style.height = `${wrapH}px`;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.max(1, Math.round(wrapW * dpr));
  const targetH = Math.max(1, Math.round(wrapH * dpr));
  if (maskOverlayCanvas.width !== targetW || maskOverlayCanvas.height !== targetH) {
    maskOverlayCanvas.width = targetW;
    maskOverlayCanvas.height = targetH;
  }

  drawMaskOverlay();
}

function drawOverlayHandle(ctx, x, y, style) {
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

function drawMaskOverlay() {
  const tx = getMaskTransformContext();
  if (!tx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const ctx = maskOverlayCtx;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tx.wrapW, tx.wrapH);

  const masks = editState.masks || [];
  const activeMask = getSelectedMask();

  // Draw subtle inactive mask center pins for Linear/Radial masks so user can tap them on the photo
  masks.forEach((m) => {
    if ((activeMask && m.id === activeMask.id) || m.type === 'brush') return;
    const p = m.type === 'radial'
      ? sourceUvToOverlayPx(m.cx, m.cy, tx)
      : sourceUvToOverlayPx((m.x1 + m.x2) * 0.5, (m.y1 + m.y2) * 0.5, tx);
    drawOverlayHandle(ctx, p.x, p.y, {
      radius: 6,
      fill: 'rgba(248, 250, 252, 0.45)',
      stroke: 'rgba(13, 15, 18, 0.85)',
      lineWidth: 2
    });
  });

  if (!activeMask) {
    ctx.restore();
    return;
  }

  if (activeMask.type === 'brush') {
    // Show a circle on screen matching the brush size while painting (or mouse hover)
    if (brushCursorPos) {
      const radiusPx = getBrushOverlayRadiusPx(activeMask, tx);
      const featherNorm = Math.max(0, Math.min(1, (activeMask.feather ?? 50) / 100));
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
      ctx.strokeStyle = brushEraseMode ? '#fca5a5' : '#ffffff';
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

    // Draw inner feather ellipse when feather > 5%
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

    // Draw outer ellipse ring (dark halo + bright crisp stroke)
    const strokeEllipse = (strokeStyle, lineWidth) => {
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
    const rimPoints = [rim.left, rim.right, rim.top, rim.bottom].map((uv) =>
      sourceUvToOverlayPx(uv.u, uv.v, tx)
    );
    rimPoints.forEach((pt) => {
      drawOverlayHandle(ctx, pt.x, pt.y, {
        radius: 8,
        fill: '#f8fafc',
        stroke: '#0d0f12',
        lineWidth: 2.5
      });
    });
    drawOverlayHandle(ctx, pCenter.x, pCenter.y, {
      radius: 10,
      fill: '#38bdf8',
      stroke: '#0d0f12',
      lineWidth: 2.5,
      innerRing: '#f8fafc'
    });
  } else {
    // Linear mask: line from Start (full effect) to End (0 effect) + middle move handle
    const pStart = sourceUvToOverlayPx(activeMask.x1, activeMask.y1, tx);
    const pEnd = sourceUvToOverlayPx(activeMask.x2, activeMask.y2, tx);
    const pMid = {
      x: (pStart.x + pEnd.x) * 0.5,
      y: (pStart.y + pEnd.y) * 0.5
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

    // Start handle (solid accent = 100% effect)
    drawOverlayHandle(ctx, pStart.x, pStart.y, {
      radius: 10,
      fill: '#38bdf8',
      stroke: '#0d0f12',
      lineWidth: 2.5
    });
    // Middle handle (move whole gradient)
    drawOverlayHandle(ctx, pMid.x, pMid.y, {
      radius: 9,
      fill: '#f8fafc',
      stroke: '#0d0f12',
      lineWidth: 2.5,
      innerRing: '#38bdf8'
    });
    // End handle (hollow ring = 0% effect)
    drawOverlayHandle(ctx, pEnd.x, pEnd.y, {
      radius: 10,
      fill: 'rgba(13, 15, 18, 0.72)',
      stroke: '#f8fafc',
      lineWidth: 2.5
    });
  }

  ctx.restore();
}

function updateBrushSliderReadout(prop, value) {
  const domKey = prop === 'brushSize' ? 'brush-size' : prop === 'feather' ? 'brush-feather' : 'brush-flow';
  const outputEl = document.getElementById(`value-mask-${domKey}`);
  if (!outputEl) return;
  outputEl.textContent = String(Math.round(value));
  const defaultVal = prop === 'brushSize' ? 35 : prop === 'feather' ? 50 : 80;
  outputEl.classList.toggle('is-modified', value !== defaultVal);
}

function updateMaskSliderReadout(prop, value) {
  const outputEl = document.getElementById(`value-mask-${prop}`);
  if (!outputEl) return;
  if (prop === 'feather') {
    outputEl.textContent = String(Math.round(value));
    outputEl.classList.toggle('is-modified', value !== 50);
  } else {
    outputEl.textContent = formatSliderReadout(prop, value);
    outputEl.classList.toggle('is-modified', value !== 0);
  }
}

function syncMaskControls() {
  const hasPhoto = Boolean(originalImage);
  const masks = editState.masks || [];
  const selected = ensureValidSelectedMask();
  const atLimit = masks.length >= maskUtils.MAX_MASKS;

  if (addLinearMaskBtn) addLinearMaskBtn.disabled = !hasPhoto || atLimit;
  if (addRadialMaskBtn) addRadialMaskBtn.disabled = !hasPhoto || atLimit;
  if (addBrushMaskBtn) addBrushMaskBtn.disabled = !hasPhoto || atLimit;
  if (showMaskToggleBtn) {
    showMaskToggleBtn.disabled = !hasPhoto || !selected;
    const isShowing = Boolean(showMaskOverlay && selected);
    showMaskToggleBtn.classList.toggle('is-active', isShowing);
    showMaskToggleBtn.setAttribute('aria-pressed', String(isShowing));
  }

  if (masksListEl) {
    masksListEl.innerHTML = '';
    masksListEl.classList.toggle('is-hidden', masks.length === 0);

    masks.forEach((mask, idx) => {
      const chip = document.createElement('div');
      chip.className = 'mask-chip';
      chip.setAttribute('role', 'listitem');
      if (selected && mask.id === selected.id) {
        chip.classList.add('is-active');
      }

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'mask-chip-select';
      selectBtn.textContent = getMaskLabel(mask, idx);
      selectBtn.setAttribute('aria-label', `Select ${getMaskLabel(mask, idx)}`);
      selectBtn.addEventListener('click', () => {
        selectedMaskId = mask.id;
        pendingDrawMaskId = null;
        brushCursorPos = null;
        syncMaskControls();
        renderPreview();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mask-chip-delete';
      delBtn.innerHTML = '&times;';
      delBtn.setAttribute('aria-label', `Delete ${getMaskLabel(mask, idx)}`);
      delBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        deleteMask(mask.id);
      });

      chip.appendChild(selectBtn);
      chip.appendChild(delBtn);
      masksListEl.appendChild(chip);
    });
  }

  if (masksEmptyHintEl) {
    masksEmptyHintEl.classList.toggle('is-hidden', masks.length > 0);
  }
  if (masksEditorBodyEl) {
    masksEditorBodyEl.classList.toggle('is-hidden', !selected);
  }

  const isRadial = Boolean(selected && selected.type === 'radial');
  const isBrush = Boolean(selected && selected.type === 'brush');

  if (maskRadialRowEl) {
    maskRadialRowEl.classList.toggle('is-hidden', !isRadial);
  }
  if (maskInvertBtn) {
    maskInvertBtn.disabled = !hasPhoto || !isRadial;
    const inverted = Boolean(isRadial && selected.invert);
    maskInvertBtn.classList.toggle('is-active', inverted);
    maskInvertBtn.setAttribute('aria-pressed', String(inverted));
  }

  if (maskBrushControlsEl) {
    maskBrushControlsEl.classList.toggle('is-hidden', !isBrush);
  }
  if (maskEraseBtn) {
    maskEraseBtn.disabled = !hasPhoto || !isBrush;
    maskEraseBtn.classList.toggle('is-active', Boolean(isBrush && brushEraseMode));
    maskEraseBtn.setAttribute('aria-pressed', String(Boolean(isBrush && brushEraseMode)));
  }
  if (maskBrushHintEl) {
    maskBrushHintEl.textContent = brushEraseMode
      ? 'Drag on photo to erase mask'
      : 'Paint on the photo with your finger';
  }

  brushSliderInputs.forEach((input) => {
    const prop = input.dataset.brushProp;
    if (!prop) return;
    if (!selected || !isBrush) {
      input.disabled = true;
      const fallback = prop === 'brushSize' ? 35 : prop === 'feather' ? 50 : 80;
      input.value = String(fallback);
      updateBrushSliderReadout(prop, fallback);
      return;
    }
    input.disabled = !hasPhoto;
    const fallback = prop === 'brushSize' ? 35 : prop === 'feather' ? 50 : 80;
    const val = selected[prop] ?? fallback;
    input.value = String(val);
    updateBrushSliderReadout(prop, val);
  });

  maskSliderInputs.forEach((input) => {
    const prop = input.dataset.maskProp;
    if (!prop) return;
    if (!selected || (prop === 'feather' && !isRadial)) {
      input.disabled = true;
      const fallback = prop === 'feather' ? 50 : 0;
      input.value = String(fallback);
      updateMaskSliderReadout(prop, fallback);
      return;
    }
    input.disabled = !hasPhoto;
    const val = prop === 'feather' ? (selected.feather ?? 50) : (selected[prop] || 0);
    input.value = String(val);
    updateMaskSliderReadout(prop, val);
  });
}

function addMask(type) {
  if (!originalImage) return;
  if (editState.masks.length >= maskUtils.MAX_MASKS) {
    showToast(`Maximum ${maskUtils.MAX_MASKS} masks reached`);
    return;
  }

  const tx = getMaskTransformContext();
  const brushDims = type === 'brush'
    ? {
        width: Math.max(16, Math.round((previewSourceCanvas.width || 512) / 4)),
        height: Math.max(16, Math.round((previewSourceCanvas.height || 512) / 4))
      }
    : null;
  const newMask = maskUtils.createDefaultMask(type, null, brushDims);

  if (type === 'brush') {
    brushEraseMode = false;
  } else if (tx) {
    if (type === 'radial') {
      const centerUv = overlayPxToSourceUv(tx.rectW * 0.5, tx.rectH * 0.5, tx);
      const pxPerSrcH = tx.fillScale * tx.srcH * (tx.rectH / tx.outH);
      newMask.cx = centerUv.u;
      newMask.cy = centerUv.v;
      newMask.rx = Math.max(0.05, (tx.rectW * 0.28) / Math.max(1, pxPerSrcH));
      newMask.ry = Math.max(0.05, (tx.rectH * 0.22) / Math.max(1, pxPerSrcH));
      newMask.angle = -tx.totalAngleRad;
    } else {
      const startUv = overlayPxToSourceUv(tx.rectW * 0.5, tx.rectH * 0.28, tx);
      const endUv = overlayPxToSourceUv(tx.rectW * 0.5, tx.rectH * 0.72, tx);
      newMask.x1 = startUv.u;
      newMask.y1 = startUv.v;
      newMask.x2 = endUv.u;
      newMask.y2 = endUv.v;
    }
  }

  editState.masks.push(newMask);
  selectedMaskId = newMask.id;
  pendingDrawMaskId = type === 'brush' ? null : newMask.id;
  brushCursorPos = null;

  syncMaskControls();
  syncActionButtons();
  renderPreview();
  commitHistoryStep();
}

function deleteMask(maskId) {
  if (!originalImage) return;
  const idx = editState.masks.findIndex((m) => m.id === maskId);
  if (idx < 0) return;

  editState.masks.splice(idx, 1);
  if (pendingDrawMaskId === maskId) {
    pendingDrawMaskId = null;
  }
  if (selectedMaskId === maskId) {
    const next = editState.masks[Math.min(idx, editState.masks.length - 1)];
    selectedMaskId = next ? next.id : null;
    brushCursorPos = null;
  }
  if (editState.masks.length === 0) {
    showMaskOverlay = false;
  }

  syncMaskControls();
  syncActionButtons();
  renderPreview();
  commitHistoryStep();
}

function resetSingleMaskSlider(prop) {
  const mask = getSelectedMask();
  if (!originalImage || !mask) return;
  const defaultVal = prop === 'feather' ? 50 : 0;
  mask[prop] = defaultVal;
  const input = document.getElementById(`slider-mask-${prop}`);
  if (input) input.value = String(defaultVal);
  updateMaskSliderReadout(prop, defaultVal);
  renderPreview();
  commitHistoryStep();
}

function resetSingleBrushSlider(prop) {
  const mask = getSelectedMask();
  if (!originalImage || !mask || mask.type !== 'brush') return;
  const defaultVal = prop === 'brushSize' ? 35 : prop === 'feather' ? 50 : 80;
  mask[prop] = defaultVal;
  const domKey = prop === 'brushSize' ? 'brush-size' : prop === 'feather' ? 'brush-feather' : 'brush-flow';
  const input = document.getElementById(`slider-mask-${domKey}`);
  if (input) input.value = String(defaultVal);
  updateBrushSliderReadout(prop, defaultVal);
  drawMaskOverlay();
  commitHistoryStep();
}

function getBrushOverlayRadiusPx(mask, tx) {
  const minRectDim = Math.min(tx.rectW, tx.rectH);
  const sizeNorm = Math.max(5, Math.min(100, mask.brushSize ?? 35)) / 100;
  return Math.max(4, minRectDim * (0.015 + sizeNorm * 0.145));
}

/**
 * Stamps smooth interpolated circular dabs along a segment in Source UV space
 * into `strokeState.strokeAlpha` (max-composited per stroke so Flow stays even
 * without overlap dark-spots), then composites the dirty bounding box against
 * the pre-stroke snapshot.
 */
function stampBrushSegment(mask, strokeState, tx, uv0, uv1) {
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

  const featherNorm = Math.max(0, Math.min(1, (mask.feather ?? 50) / 100));
  const innerR = radiusMask * (1 - featherNorm * 0.96);
  const featherSpan = Math.max(0.5, radiusMask - innerR);
  const flowNorm = Math.max(0.01, Math.min(1, (mask.flow ?? 80) / 100));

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
  const erase = strokeState.erase;

  for (let py = dirtyMinY; py <= dirtyMaxY; py += 1) {
    const rowOff = py * mw;
    for (let px = dirtyMinX; px <= dirtyMaxX; px += 1) {
      const idx = rowOff + px;
      const sa = strokeAlpha[idx] * flowNorm;
      if (sa <= 0) continue;
      const baseVal = baseData[idx] / 255;
      const nextVal = erase ? baseVal * (1 - sa) : baseVal + (1 - baseVal) * sa;
      outData[idx] = Math.max(0, Math.min(255, Math.round(nextVal * 255)));
    }
  }

  mask.maskVersion = (mask.maskVersion || 0) + 1;
  strokeState.painted = true;
}

if (addLinearMaskBtn) {
  addLinearMaskBtn.addEventListener('click', () => addMask('linear'));
}
if (addRadialMaskBtn) {
  addRadialMaskBtn.addEventListener('click', () => addMask('radial'));
}
if (addBrushMaskBtn) {
  addBrushMaskBtn.addEventListener('click', () => addMask('brush'));
}
if (showMaskToggleBtn) {
  showMaskToggleBtn.addEventListener('click', () => {
    if (!originalImage || !getSelectedMask()) return;
    showMaskOverlay = !showMaskOverlay;
    syncMaskControls();
    renderPreview();
  });
}
if (maskInvertBtn) {
  maskInvertBtn.addEventListener('click', () => {
    const mask = getSelectedMask();
    if (!originalImage || !mask || mask.type !== 'radial') return;
    mask.invert = !mask.invert;
    syncMaskControls();
    renderPreview();
    commitHistoryStep();
  });
}
if (maskEraseBtn) {
  maskEraseBtn.addEventListener('click', () => {
    const mask = getSelectedMask();
    if (!originalImage || !mask || mask.type !== 'brush') return;
    brushEraseMode = !brushEraseMode;
    syncMaskControls();
    drawMaskOverlay();
  });
}

brushSliderInputs.forEach((input) => {
  const prop = input.dataset.brushProp;
  if (!prop) return;

  input.addEventListener('input', () => {
    const mask = getSelectedMask();
    if (!mask || mask.type !== 'brush') return;
    const numericVal = Number(input.value);
    mask[prop] = numericVal;
    updateBrushSliderReadout(prop, numericVal);
    drawMaskOverlay();
  });

  input.addEventListener('change', () => {
    commitHistoryStep();
  });
});

maskSliderInputs.forEach((input) => {
  const prop = input.dataset.maskProp;
  if (!prop) return;

  input.addEventListener('input', () => {
    const mask = getSelectedMask();
    if (!mask) return;
    const numericVal = Number(input.value);
    mask[prop] = numericVal;
    updateMaskSliderReadout(prop, numericVal);
    syncActionButtons();
    schedulePreviewRender();
  });

  input.addEventListener('change', () => {
    scheduleHistogramUpdate({ immediate: true });
    commitHistoryStep();
  });
});

document.querySelectorAll('[data-mask-reset]').forEach((el) => {
  const prop = el.dataset.maskReset;
  if (!prop) return;

  el.addEventListener('dblclick', (event) => {
    event.preventDefault();
    resetSingleMaskSlider(prop);
  });

  el.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse') return;
    const now = performance.now();
    const prev = lastTapTimestamps.get(el) || 0;
    if (now - prev > 40 && now - prev < 340) {
      event.preventDefault();
      lastTapTimestamps.set(el, 0);
      resetSingleMaskSlider(prop);
    } else {
      lastTapTimestamps.set(el, now);
    }
  });
});

document.querySelectorAll('[data-brush-reset]').forEach((el) => {
  const prop = el.dataset.brushReset;
  if (!prop) return;

  el.addEventListener('dblclick', (event) => {
    event.preventDefault();
    resetSingleBrushSlider(prop);
  });

  el.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse') return;
    const now = performance.now();
    const prev = lastTapTimestamps.get(el) || 0;
    if (now - prev > 40 && now - prev < 340) {
      event.preventDefault();
      lastTapTimestamps.set(el, 0);
      resetSingleBrushSlider(prop);
    } else {
      lastTapTimestamps.set(el, now);
    }
  });
});

function distPointToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

maskOverlayCanvas.addEventListener('pointerdown', (event) => {
  if (!originalImage || activeTab !== 'masks' || isComparingOriginal) return;
  const tx = getMaskTransformContext();
  if (!tx) return;

  const rect = maskOverlayCanvas.getBoundingClientRect();
  const px = event.clientX - rect.left;
  const py = event.clientY - rect.top;
  const mask = getSelectedMask();

  if (!mask) return;

  // Brush mask painting: immediate stroke with live brush circle cursor
  if (mask.type === 'brush') {
    event.preventDefault();
    maskOverlayCanvas.setPointerCapture(event.pointerId);
    const startUv = overlayPxToSourceUv(px, py, tx);
    const len = mask.maskWidth * mask.maskHeight;
    const strokeState = {
      baseData: new Uint8Array(mask.maskData),
      strokeAlpha: new Float32Array(len),
      erase: brushEraseMode,
      lastUv: startUv,
      painted: false
    };
    brushCursorPos = { x: px, y: py, active: true };
    stampBrushSegment(mask, strokeState, tx, startUv, startUv);

    maskDragState = {
      maskId: mask.id,
      mode: 'brush-paint',
      startPx: px,
      startPy: py,
      startUv,
      strokeState,
      moved: true
    };
    drawMaskOverlay();
    schedulePreviewRender();
    return;
  }

  let mode = null;
  let startSnapshot = null;

  if (mask.type === 'radial') {
    const rim = getRadialRimPointsUv(mask, tx.aspect);
    const pCenter = sourceUvToOverlayPx(rim.center.u, rim.center.v, tx);
    const pLeft = sourceUvToOverlayPx(rim.left.u, rim.left.v, tx);
    const pRight = sourceUvToOverlayPx(rim.right.u, rim.right.v, tx);
    const pTop = sourceUvToOverlayPx(rim.top.u, rim.top.v, tx);
    const pBottom = sourceUvToOverlayPx(rim.bottom.u, rim.bottom.v, tx);

    const dLeft = Math.hypot(px - pLeft.x, py - pLeft.y);
    const dRight = Math.hypot(px - pRight.x, py - pRight.y);
    const dTop = Math.hypot(px - pTop.x, py - pTop.y);
    const dBottom = Math.hypot(px - pBottom.x, py - pBottom.y);
    const dCenter = Math.hypot(px - pCenter.x, py - pCenter.y);

    if (Math.min(dLeft, dRight) <= MASK_HANDLE_HIT_RADIUS) {
      mode = 'radial-rx';
    } else if (Math.min(dTop, dBottom) <= MASK_HANDLE_HIT_RADIUS) {
      mode = 'radial-ry';
    } else if (dCenter <= MASK_HANDLE_HIT_RADIUS) {
      mode = 'radial-move';
    } else if (pendingDrawMaskId === mask.id) {
      mode = 'radial-draw';
    } else {
      const uv = overlayPxToSourceUv(px, py, tx);
      const cosM = Math.cos(mask.angle || 0);
      const sinM = Math.sin(mask.angle || 0);
      const dx = (uv.u - mask.cx) * tx.aspect;
      const dy = uv.v - mask.cy;
      const lx = dx * cosM + dy * sinM;
      const ly = -dx * sinM + dy * cosM;
      const normDist = Math.hypot(lx / Math.max(0.02, mask.rx), ly / Math.max(0.02, mask.ry));
      if (normDist < 0.85) {
        mode = 'radial-move';
      }
    }
    startSnapshot = { cx: mask.cx, cy: mask.cy, rx: mask.rx, ry: mask.ry, angle: mask.angle };
  } else {
    const pStart = sourceUvToOverlayPx(mask.x1, mask.y1, tx);
    const pEnd = sourceUvToOverlayPx(mask.x2, mask.y2, tx);
    const pMid = { x: (pStart.x + pEnd.x) * 0.5, y: (pStart.y + pEnd.y) * 0.5 };

    const dStart = Math.hypot(px - pStart.x, py - pStart.y);
    const dEnd = Math.hypot(px - pEnd.x, py - pEnd.y);
    const dMid = Math.hypot(px - pMid.x, py - pMid.y);

    if (dStart <= MASK_HANDLE_HIT_RADIUS) {
      mode = 'linear-start';
    } else if (dEnd <= MASK_HANDLE_HIT_RADIUS) {
      mode = 'linear-end';
    } else if (dMid <= MASK_HANDLE_HIT_RADIUS || distPointToSegment(px, py, pStart.x, pStart.y, pEnd.x, pEnd.y) <= 22) {
      mode = 'linear-mid';
    } else if (pendingDrawMaskId === mask.id) {
      startSnapshot = { x1: mask.x1, y1: mask.y1, x2: mask.x2, y2: mask.y2 };
      mode = 'linear-draw';
      const startUv = overlayPxToSourceUv(px, py, tx);
      mask.x1 = startUv.u;
      mask.y1 = startUv.v;
      mask.x2 = startUv.u;
      mask.y2 = startUv.v;
    }
    if (!startSnapshot) {
      startSnapshot = { x1: mask.x1, y1: mask.y1, x2: mask.x2, y2: mask.y2 };
    }
  }

  // If user tapped outside the active mask, check if they tapped another Linear/Radial pin
  if (!mode) {
    for (let i = 0; i < editState.masks.length; i += 1) {
      const m = editState.masks[i];
      if (m.id === mask.id || m.type === 'brush') continue;
      const pinPx = m.type === 'radial'
        ? sourceUvToOverlayPx(m.cx, m.cy, tx)
        : sourceUvToOverlayPx((m.x1 + m.x2) * 0.5, (m.y1 + m.y2) * 0.5, tx);
      if (Math.hypot(px - pinPx.x, py - pinPx.y) <= MASK_HANDLE_HIT_RADIUS) {
        selectedMaskId = m.id;
        pendingDrawMaskId = null;
        syncMaskControls();
        renderPreview();
        return;
      }
    }
    return;
  }

  event.preventDefault();
  maskOverlayCanvas.setPointerCapture(event.pointerId);

  const startUv = overlayPxToSourceUv(px, py, tx);
  maskDragState = {
    maskId: mask.id,
    mode,
    startPx: px,
    startPy: py,
    startUv,
    startSnapshot,
    moved: false
  };
});

maskOverlayCanvas.addEventListener('pointermove', (event) => {
  if (!originalImage || activeTab !== 'masks' || isComparingOriginal) return;
  const tx = getMaskTransformContext();
  if (!tx) return;

  const rect = maskOverlayCanvas.getBoundingClientRect();
  const px = event.clientX - rect.left;
  const py = event.clientY - rect.top;

  // Show hover brush circle for mouse cursor when a brush mask is active
  if (!maskDragState) {
    const active = getSelectedMask();
    if (active && active.type === 'brush' && event.pointerType === 'mouse') {
      brushCursorPos = { x: px, y: py, active: false };
      drawMaskOverlay();
    }
    return;
  }

  const mask = editState.masks.find((m) => m.id === maskDragState.maskId);
  if (!mask) return;

  if (maskDragState.mode === 'brush-paint') {
    const uv = overlayPxToSourceUv(px, py, tx);
    brushCursorPos = { x: px, y: py, active: true };
    stampBrushSegment(mask, maskDragState.strokeState, tx, maskDragState.strokeState.lastUv, uv);
    maskDragState.strokeState.lastUv = uv;
    drawMaskOverlay();
    schedulePreviewRender();
    return;
  }

  if (Math.hypot(px - maskDragState.startPx, py - maskDragState.startPy) > 3) {
    maskDragState.moved = true;
  }

  const uv = overlayPxToSourceUv(px, py, tx);
  const du = uv.u - maskDragState.startUv.u;
  const dv = uv.v - maskDragState.startUv.v;
  const snap = maskDragState.startSnapshot;

  if (maskDragState.mode === 'linear-start') {
    mask.x1 = uv.u;
    mask.y1 = uv.v;
  } else if (maskDragState.mode === 'linear-end') {
    mask.x2 = uv.u;
    mask.y2 = uv.v;
  } else if (maskDragState.mode === 'linear-draw') {
    mask.x2 = uv.u;
    mask.y2 = uv.v;
  } else if (maskDragState.mode === 'linear-mid') {
    mask.x1 = snap.x1 + du;
    mask.y1 = snap.y1 + dv;
    mask.x2 = snap.x2 + du;
    mask.y2 = snap.y2 + dv;
  } else if (maskDragState.mode === 'radial-move') {
    mask.cx = snap.cx + du;
    mask.cy = snap.cy + dv;
  } else if (maskDragState.mode === 'radial-rx' || maskDragState.mode === 'radial-ry') {
    const dx = (uv.u - mask.cx) * tx.aspect;
    const dy = uv.v - mask.cy;
    const cosM = Math.cos(mask.angle || 0);
    const sinM = Math.sin(mask.angle || 0);
    if (maskDragState.mode === 'radial-rx') {
      const lx = dx * cosM + dy * sinM;
      mask.rx = Math.max(0.02, Math.abs(lx));
    } else {
      const ly = -dx * sinM + dy * cosM;
      mask.ry = Math.max(0.02, Math.abs(ly));
    }
  } else if (maskDragState.mode === 'radial-draw') {
    const midPx = (maskDragState.startPx + px) * 0.5;
    const midPy = (maskDragState.startPy + py) * 0.5;
    const centerUv = overlayPxToSourceUv(midPx, midPy, tx);
    const pxPerSrcH = tx.fillScale * tx.srcH * (tx.rectH / tx.outH);
    mask.cx = centerUv.u;
    mask.cy = centerUv.v;
    mask.rx = Math.max(0.025, Math.abs(px - maskDragState.startPx) / (2 * Math.max(1, pxPerSrcH)));
    mask.ry = Math.max(0.025, Math.abs(py - maskDragState.startPy) / (2 * Math.max(1, pxPerSrcH)));
    mask.angle = -tx.totalAngleRad;
  }

  drawMaskOverlay();
  schedulePreviewRender();
});

function finishMaskDrag(event) {
  if (!maskDragState) return;
  const drag = maskDragState;
  maskDragState = null;

  if (maskOverlayCanvas.hasPointerCapture && event && event.pointerId !== undefined) {
    try {
      if (maskOverlayCanvas.hasPointerCapture(event.pointerId)) {
        maskOverlayCanvas.releasePointerCapture(event.pointerId);
      }
    } catch (_) {
      // ignore
    }
  }

  if (drag.mode === 'brush-paint') {
    brushCursorPos = null;
    if (drag.strokeState && drag.strokeState.painted) {
      renderPreview();
      commitHistoryStep();
    } else {
      drawMaskOverlay();
    }
    return;
  }

  if (drag.moved) {
    if (pendingDrawMaskId === drag.maskId) {
      pendingDrawMaskId = null;
    }
    renderPreview();
    commitHistoryStep();
  } else {
    if (drag.mode === 'linear-draw' && drag.startSnapshot) {
      const mask = editState.masks.find((m) => m.id === drag.maskId);
      if (mask) {
        mask.x1 = drag.startSnapshot.x1;
        mask.y1 = drag.startSnapshot.y1;
        mask.x2 = drag.startSnapshot.x2;
        mask.y2 = drag.startSnapshot.y2;
      }
    }
    drawMaskOverlay();
  }
}

maskOverlayCanvas.addEventListener('pointerup', finishMaskDrag);
maskOverlayCanvas.addEventListener('pointercancel', finishMaskDrag);
maskOverlayCanvas.addEventListener('pointerleave', () => {
  if (!maskDragState && brushCursorPos) {
    brushCursorPos = null;
    drawMaskOverlay();
  }
});

// ============================================================================
// 17. Spot Removal (Tap-to-Heal / Clone, Auto-Source Picker, Up to 20 Spots)
// ============================================================================

const SPOT_TOUCH_HIT_RADIUS = 28; // >= 48dp touch target diameter (56px)
let spotDragState = null;

function ensureValidSelectedSpot() {
  const spots = editState.spots || [];
  if (spots.length === 0) {
    selectedSpotIndex = -1;
    return null;
  }
  if (selectedSpotIndex < 0 || selectedSpotIndex >= spots.length) {
    selectedSpotIndex = spots.length - 1;
  }
  return spots[selectedSpotIndex];
}

function getSelectedSpot() {
  const spots = editState.spots || [];
  if (selectedSpotIndex < 0 || selectedSpotIndex >= spots.length) return null;
  return spots[selectedSpotIndex];
}

function getSpotOverlayRadiusPx(spot, tx) {
  const minSrcDim = Math.min(tx.srcW, tx.srcH);
  const rSrcPx = spot.radius * minSrcDim;
  return Math.max(8, rSrcPx * tx.fillScale * (tx.rectW / Math.max(1, tx.outW)));
}

function updateSpotSliderReadout(prop, value) {
  const outputEl = document.getElementById(`value-spot-${prop}`);
  if (!outputEl) return;
  outputEl.textContent = String(Math.round(value));
  const defaultVal = prop === 'size' ? spotUtils.DEFAULT_SPOT_SIZE : 100;
  outputEl.classList.toggle('is-modified', value !== defaultVal);
}

function syncSpotControls() {
  const hasPhoto = Boolean(originalImage);
  const spots = editState.spots || [];
  if (selectedSpotIndex >= spots.length) {
    selectedSpotIndex = spots.length - 1;
  }
  const selected = getSelectedSpot();

  if (spotCountLabelEl) {
    spotCountLabelEl.textContent = `${spots.length} / ${spotUtils.MAX_SPOTS}`;
  }
  if (showSpotsToggleBtn) {
    showSpotsToggleBtn.disabled = !hasPhoto || spots.length === 0;
    const isShowing = Boolean(showSpotsOverlay && spots.length > 0);
    showSpotsToggleBtn.classList.toggle('is-active', isShowing);
    showSpotsToggleBtn.setAttribute('aria-pressed', String(isShowing));
  }
  if (deleteSpotBtn) {
    deleteSpotBtn.disabled = !hasPhoto || !selected;
  }

  const activeMode = selected ? selected.mode : spotDefaultMode;
  if (spotModeHealBtn) {
    spotModeHealBtn.disabled = !hasPhoto;
    const isHeal = activeMode !== 'clone';
    spotModeHealBtn.classList.toggle('is-active', isHeal);
    spotModeHealBtn.setAttribute('aria-checked', String(isHeal));
  }
  if (spotModeCloneBtn) {
    spotModeCloneBtn.disabled = !hasPhoto;
    const isClone = activeMode === 'clone';
    spotModeCloneBtn.classList.toggle('is-active', isClone);
    spotModeCloneBtn.setAttribute('aria-checked', String(isClone));
  }

  if (spotHintEl) {
    if (!hasPhoto) {
      spotHintEl.textContent = 'Open a photo to remove spots.';
    } else if (selected) {
      spotHintEl.textContent = `Spot ${selectedSpotIndex + 1} of ${spots.length} selected • Drag target or source circle`;
    } else if (spots.length >= spotUtils.MAX_SPOTS) {
      spotHintEl.textContent = `Maximum ${spotUtils.MAX_SPOTS} spots reached • Tap a spot to edit or delete`;
    } else {
      spotHintEl.textContent = 'Tap a spot on the photo to remove it. Drag circles to adjust.';
    }
  }

  const sizeVal = selected ? spotUtils.spotRadiusToSize(selected.radius) : spotDefaultSize;
  const opacityVal = selected ? Math.round(selected.opacity ?? 100) : spotDefaultOpacity;

  spotSliderInputs.forEach((input) => {
    const prop = input.dataset.spotProp;
    if (!prop) return;
    input.disabled = !hasPhoto;
    const val = prop === 'size' ? sizeVal : opacityVal;
    input.value = String(val);
    updateSpotSliderReadout(prop, val);
  });
}

function getPreviewSourcePixels() {
  if (!previewSourceCanvas.width || !previewSourceCanvas.height || !previewSourceCtx) {
    return null;
  }
  if (!previewSourcePixelsCache) {
    previewSourcePixelsCache = previewSourceCtx.getImageData(
      0,
      0,
      previewSourceCanvas.width,
      previewSourceCanvas.height
    );
  }
  return previewSourcePixelsCache;
}

function samplePreviewPixelStats(imgData, u, v) {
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

/**
 * Automatically picks a nearby source patch with similar texture and brightness
 * outside the target circle so spots heal cleanly right on first tap.
 */
function findBestSpotSourceUv(txU, txV, radius, existingSpots) {
  const imgData = getPreviewSourcePixels();
  const w = imgData ? imgData.width : (previewSourceCanvas.width || 100);
  const h = imgData ? imgData.height : (previewSourceCanvas.height || 100);
  const aspect = w / Math.max(1, h);
  const radU = radius * Math.min(1, 1 / Math.max(0.001, aspect));
  const radV = radius * Math.min(1, aspect);

  // Fallback offset nudged inward from image edges
  const fallbackDirX = txU > 0.7 ? -1 : 1;
  const fallbackDirY = txV > 0.7 ? -1 : 1;
  let bestU = Math.max(0.02, Math.min(0.98, txU + fallbackDirX * radU * 2.5));
  let bestV = Math.max(0.02, Math.min(0.98, txV + fallbackDirY * radV * 2.5));

  if (!imgData) {
    return { sourceX: bestU, sourceY: bestV };
  }

  // Measure surrounding ring around target (brightness, color & texture energy)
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

      // Stay well inside the image boundaries
      if (cu < radU * 0.55 || cu > 1 - radU * 0.55 || cv < radV * 0.55 || cv > 1 - radV * 0.55) {
        continue;
      }

      // Avoid picking another spot's blemish target area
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

function updateSpotOverlayLayout() {
  if (activeTab !== 'spot' || !originalImage || isComparingOriginal) return;
  const wrapW = Math.max(1, (canvasWrapperEl && canvasWrapperEl.clientWidth) || editorCanvas.clientWidth || 1);
  const wrapH = Math.max(1, (canvasWrapperEl && canvasWrapperEl.clientHeight) || editorCanvas.clientHeight || 1);

  // Always keep overlay canvas sized to viewport (safe bitmap size even at 800% zoom)
  spotOverlayCanvas.style.left = '0px';
  spotOverlayCanvas.style.top = '0px';
  spotOverlayCanvas.style.width = `${wrapW}px`;
  spotOverlayCanvas.style.height = `${wrapH}px`;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.max(1, Math.round(wrapW * dpr));
  const targetH = Math.max(1, Math.round(wrapH * dpr));
  if (spotOverlayCanvas.width !== targetW || spotOverlayCanvas.height !== targetH) {
    spotOverlayCanvas.width = targetW;
    spotOverlayCanvas.height = targetH;
  }

  drawSpotOverlay();
}

function drawSpotOverlay() {
  const tx = getMaskTransformContext();
  if (!tx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const ctx = spotOverlayCtx;
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tx.wrapW, tx.wrapH);

  const spots = editState.spots || [];

  // 1. Draw unselected spots (full outlined circles when Show spots is ON, subtle tap rings otherwise)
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

  // 2. Draw selected spot's target circle, source circle, and connecting line
  const active = getSelectedSpot();
  if (active) {
    const pTarget = sourceUvToOverlayPx(active.x, active.y, tx);
    const pSource = sourceUvToOverlayPx(active.sourceX, active.sourceY, tx);
    const rPx = getSpotOverlayRadiusPx(active, tx);

    const dx = pSource.x - pTarget.x;
    const dy = pSource.y - pTarget.y;
    const dist = Math.hypot(dx, dy);

    // Thin connecting line from target edge to source edge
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

    // Source circle (dashed green outline + small drag center dot)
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
      lineWidth: 2
    });

    // Target circle (area being fixed — crisp accent cyan outline)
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

function setSpotMode(nextMode) {
  if (!originalImage) return;
  const resolved = nextMode === 'clone' ? 'clone' : 'heal';
  spotDefaultMode = resolved;
  const selected = getSelectedSpot();
  if (selected && selected.mode !== resolved) {
    selected.mode = resolved;
    syncSpotControls();
    renderPreview();
    commitHistoryStep();
  } else {
    syncSpotControls();
  }
}

function deleteSelectedSpot() {
  if (!originalImage) return;
  const spots = editState.spots || [];
  if (selectedSpotIndex < 0 || selectedSpotIndex >= spots.length) return;

  spots.splice(selectedSpotIndex, 1);
  if (spots.length === 0) {
    selectedSpotIndex = -1;
    showSpotsOverlay = false;
  } else {
    selectedSpotIndex = Math.min(selectedSpotIndex, spots.length - 1);
  }

  syncSpotControls();
  syncActionButtons();
  renderPreview();
  commitHistoryStep();
}

function resetSingleSpotSlider(prop) {
  if (!originalImage) return;
  const defaultVal = prop === 'size' ? spotUtils.DEFAULT_SPOT_SIZE : 100;
  if (prop === 'size') {
    spotDefaultSize = defaultVal;
  } else {
    spotDefaultOpacity = defaultVal;
  }
  const selected = getSelectedSpot();
  if (selected) {
    if (prop === 'size') {
      selected.radius = spotUtils.spotSizeToRadius(defaultVal);
    } else {
      selected.opacity = defaultVal;
    }
    syncSpotControls();
    renderPreview();
    commitHistoryStep();
  } else {
    syncSpotControls();
  }
}

if (spotModeHealBtn) {
  spotModeHealBtn.addEventListener('click', () => setSpotMode('heal'));
}
if (spotModeCloneBtn) {
  spotModeCloneBtn.addEventListener('click', () => setSpotMode('clone'));
}
if (showSpotsToggleBtn) {
  showSpotsToggleBtn.addEventListener('click', () => {
    if (!originalImage || (editState.spots || []).length === 0) return;
    showSpotsOverlay = !showSpotsOverlay;
    syncSpotControls();
    drawSpotOverlay();
  });
}
if (deleteSpotBtn) {
  deleteSpotBtn.addEventListener('click', deleteSelectedSpot);
}

spotSliderInputs.forEach((input) => {
  const prop = input.dataset.spotProp;
  if (!prop) return;

  input.addEventListener('input', () => {
    const numericVal = Number(input.value);
    if (prop === 'size') {
      spotDefaultSize = numericVal;
    } else {
      spotDefaultOpacity = numericVal;
    }
    updateSpotSliderReadout(prop, numericVal);

    const selected = getSelectedSpot();
    if (selected) {
      if (prop === 'size') {
        selected.radius = spotUtils.spotSizeToRadius(numericVal);
      } else {
        selected.opacity = numericVal;
      }
      drawSpotOverlay();
      schedulePreviewRender();
    }
  });

  input.addEventListener('change', () => {
    if (getSelectedSpot()) {
      scheduleHistogramUpdate({ immediate: true });
      commitHistoryStep();
    }
  });
});

document.querySelectorAll('[data-spot-reset]').forEach((el) => {
  const prop = el.dataset.spotReset;
  if (!prop) return;

  el.addEventListener('dblclick', (event) => {
    event.preventDefault();
    resetSingleSpotSlider(prop);
  });

  el.addEventListener('pointerup', (event) => {
    if (event.pointerType === 'mouse') return;
    const now = performance.now();
    const prev = lastTapTimestamps.get(el) || 0;
    if (now - prev > 40 && now - prev < 340) {
      event.preventDefault();
      lastTapTimestamps.set(el, 0);
      resetSingleSpotSlider(prop);
    } else {
      lastTapTimestamps.set(el, now);
    }
  });
});

spotOverlayCanvas.addEventListener('pointerdown', (event) => {
  if (!originalImage || activeTab !== 'spot' || isComparingOriginal) return;
  const tx = getMaskTransformContext();
  if (!tx) return;

  const rect = spotOverlayCanvas.getBoundingClientRect();
  const px = event.clientX - rect.left;
  const py = event.clientY - rect.top;

  const spots = editState.spots || [];
  const selected = getSelectedSpot();

  let dragMode = null;
  let targetIdx = -1;
  let isNewSpot = false;

  // 1. Check handles of the currently selected spot first (source vs target)
  if (selected) {
    const pTarget = sourceUvToOverlayPx(selected.x, selected.y, tx);
    const pSource = sourceUvToOverlayPx(selected.sourceX, selected.sourceY, tx);
    const rPx = getSpotOverlayRadiusPx(selected, tx);
    const hitR = Math.max(SPOT_TOUCH_HIT_RADIUS, rPx + 8);
    const dSource = Math.hypot(px - pSource.x, py - pSource.y);
    const dTarget = Math.hypot(px - pTarget.x, py - pTarget.y);

    if (dSource <= hitR && dSource <= dTarget) {
      dragMode = 'move-source';
      targetIdx = selectedSpotIndex;
    } else if (dTarget <= hitR) {
      dragMode = 'move-target';
      targetIdx = selectedSpotIndex;
    }
  }

  // 2. Otherwise check if the user tapped another existing spot to select it
  if (!dragMode) {
    let bestHitIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < spots.length; i += 1) {
      const s = spots[i];
      const pTarget = sourceUvToOverlayPx(s.x, s.y, tx);
      const rPx = getSpotOverlayRadiusPx(s, tx);
      const hitR = Math.max(SPOT_TOUCH_HIT_RADIUS, rPx + 8);
      const d = Math.hypot(px - pTarget.x, py - pTarget.y);
      if (d <= hitR && d < bestDist) {
        bestDist = d;
        bestHitIdx = i;
      }
    }
    if (bestHitIdx >= 0) {
      selectedSpotIndex = bestHitIdx;
      dragMode = 'move-target';
      targetIdx = bestHitIdx;
      syncSpotControls();
      drawSpotOverlay();
    }
  }

  // 3. Otherwise create a new spot at the tapped location with auto-matched source
  if (!dragMode) {
    if (spots.length >= spotUtils.MAX_SPOTS) {
      showToast(`Maximum ${spotUtils.MAX_SPOTS} spots reached`);
      return;
    }

    const startUv = overlayPxToSourceUv(px, py, tx);
    const u = Math.max(0, Math.min(1, startUv.u));
    const v = Math.max(0, Math.min(1, startUv.v));
    const radius = spotUtils.spotSizeToRadius(spotDefaultSize);
    const autoSrc = findBestSpotSourceUv(u, v, radius, spots);
    const newSpot = spotUtils.createDefaultSpot(
      u,
      v,
      autoSrc.sourceX,
      autoSrc.sourceY,
      radius,
      spotDefaultOpacity,
      spotDefaultMode
    );

    spots.push(newSpot);
    selectedSpotIndex = spots.length - 1;
    targetIdx = selectedSpotIndex;
    dragMode = 'move-target';
    isNewSpot = true;

    syncSpotControls();
    syncActionButtons();
    renderPreview();
  }

  event.preventDefault();
  if (spotOverlayCanvas.setPointerCapture) {
    spotOverlayCanvas.setPointerCapture(event.pointerId);
  }

  const spot = spots[targetIdx];
  const startUv = overlayPxToSourceUv(px, py, tx);
  spotDragState = {
    spotIndex: targetIdx,
    mode: dragMode,
    isNewSpot,
    moved: false,
    startPx: px,
    startPy: py,
    startUv,
    startSpot: { x: spot.x, y: spot.y, sourceX: spot.sourceX, sourceY: spot.sourceY }
  };
});

spotOverlayCanvas.addEventListener('pointermove', (event) => {
  if (!spotDragState || !originalImage || activeTab !== 'spot') return;
  const tx = getMaskTransformContext();
  if (!tx) return;

  const rect = spotOverlayCanvas.getBoundingClientRect();
  const px = event.clientX - rect.left;
  const py = event.clientY - rect.top;

  if (Math.hypot(px - spotDragState.startPx, py - spotDragState.startPy) > 4) {
    spotDragState.moved = true;
  }
  if (!spotDragState.moved) return;

  const spots = editState.spots || [];
  const spot = spots[spotDragState.spotIndex];
  if (!spot) return;

  const uv = overlayPxToSourceUv(px, py, tx);
  const du = uv.u - spotDragState.startUv.u;
  const dv = uv.v - spotDragState.startUv.v;

  if (spotDragState.mode === 'move-source') {
    spot.sourceX = Math.max(0, Math.min(1, spotDragState.startSpot.sourceX + du));
    spot.sourceY = Math.max(0, Math.min(1, spotDragState.startSpot.sourceY + dv));
  } else {
    spot.x = Math.max(0, Math.min(1, spotDragState.startSpot.x + du));
    spot.y = Math.max(0, Math.min(1, spotDragState.startSpot.y + dv));
  }

  drawSpotOverlay();
  schedulePreviewRender();
});

function finishSpotDrag(event) {
  if (!spotDragState) return;
  const drag = spotDragState;
  spotDragState = null;

  if (spotOverlayCanvas.hasPointerCapture && event && event.pointerId !== undefined) {
    try {
      if (spotOverlayCanvas.hasPointerCapture(event.pointerId)) {
        spotOverlayCanvas.releasePointerCapture(event.pointerId);
      }
    } catch (_) {
      // ignore
    }
  }

  if (drag.isNewSpot || drag.moved) {
    renderPreview();
    commitHistoryStep();
  } else {
    drawSpotOverlay();
  }
}

spotOverlayCanvas.addEventListener('pointerup', finishSpotDrag);
spotOverlayCanvas.addEventListener('pointercancel', finishSpotDrag);

// ============================================================================
// 18. Library Multi-Select & Sequential Batch Export (ZIP or One-by-One)
// ============================================================================

const ANDROID_BRIDGE_ZIP_MAX_BYTES = 24 * 1024 * 1024; // Avoid oversized base64 IPC spikes in WebView

/**
 * Toggles multi-select mode in the Library screen. Exiting clears selections.
 */
function setLibrarySelectMode(enabled) {
  const canSelect = Boolean(enabled) && cachedLibraryPhotos.length > 0;
  isLibrarySelectMode = canSelect;
  if (!canSelect) {
    selectedPhotoIds.clear();
  }
  syncLibraryGridSelectionVisuals();
  syncLibrarySelectUI();
}

function syncLibraryGridSelectionVisuals() {
  if (!libraryGridEl) return;
  libraryGridEl.classList.toggle('is-selecting', isLibrarySelectMode);
  const cards = libraryGridEl.querySelectorAll('.library-card');
  cards.forEach((card) => {
    const id = card.dataset.photoId;
    const isSelected = isLibrarySelectMode && Boolean(id && selectedPhotoIds.has(id));
    card.classList.toggle('is-selected', isSelected);
    card.setAttribute('aria-selected', String(isSelected));
    const photoName = (card.querySelector('.library-thumb') && card.querySelector('.library-thumb').alt) || 'photo';
    card.setAttribute('aria-label', isLibrarySelectMode ? `Select ${photoName}` : `Open ${photoName}`);
  });
}

function syncLibrarySelectUI() {
  const hasPhotos = cachedLibraryPhotos.length > 0;
  const selectedCount = selectedPhotoIds.size;

  if (librarySelectBtn) {
    librarySelectBtn.classList.toggle('is-hidden', !hasPhotos || isLibrarySelectMode);
  }
  if (libraryBrandEl) {
    libraryBrandEl.classList.toggle('is-hidden', isLibrarySelectMode);
  }
  if (libraryNormalActionsEl) {
    libraryNormalActionsEl.classList.toggle('is-hidden', isLibrarySelectMode);
  }
  if (librarySelectToolbarEl) {
    librarySelectToolbarEl.classList.toggle('is-hidden', !isLibrarySelectMode);
  }
  if (librarySelectionCountEl) {
    librarySelectionCountEl.textContent = `${selectedCount} selected`;
  }
  if (librarySelectAllBtn) {
    const allSelected = hasPhotos && selectedCount === cachedLibraryPhotos.length;
    librarySelectAllBtn.textContent = allSelected ? 'Deselect all' : 'Select all';
    librarySelectAllBtn.setAttribute(
      'aria-label',
      allSelected ? 'Deselect all photos' : 'Select all photos'
    );
  }

  const showBatchBar = isLibrarySelectMode && selectedCount > 0;
  if (libraryBatchBarEl) {
    libraryBatchBarEl.classList.toggle('is-hidden', !showBatchBar);
  }
  if (libraryBatchPasteBtn) {
    libraryBatchPasteBtn.disabled = !copiedEdits || selectedCount === 0;
  }
  if (libraryBatchResetBtn) {
    libraryBatchResetBtn.disabled = selectedCount === 0;
  }
  if (libraryBatchRemoveAlbumBtn) {
    libraryBatchRemoveAlbumBtn.classList.toggle('is-hidden', !showBatchBar || !activeAlbumId);
  }
  if (libraryBatchCountEl) {
    libraryBatchCountEl.textContent = String(selectedCount);
  }
  if (libraryStageEl) {
    libraryStageEl.classList.toggle('has-batch-bar', showBatchBar);
  }
}

function toggleLibraryPhotoSelection(photoId, cardEl) {
  if (!photoId) return;
  if (selectedPhotoIds.has(photoId)) {
    selectedPhotoIds.delete(photoId);
  } else {
    selectedPhotoIds.add(photoId);
  }
  if (cardEl) {
    const isSelected = selectedPhotoIds.has(photoId);
    cardEl.classList.toggle('is-selected', isSelected);
    cardEl.setAttribute('aria-selected', String(isSelected));
  }
  syncLibrarySelectUI();
}

function toggleSelectAllLibraryPhotos() {
  if (cachedLibraryPhotos.length === 0) return;
  const allSelected = selectedPhotoIds.size === cachedLibraryPhotos.length;
  selectedPhotoIds.clear();
  if (!allSelected) {
    cachedLibraryPhotos.forEach((photo) => {
      if (photo && photo.id) selectedPhotoIds.add(photo.id);
    });
  }
  syncLibraryGridSelectionVisuals();
  syncLibrarySelectUI();
}

function doesFormatUseQuality(format) {
  const norm = imageFormats ? imageFormats.normalizeFormatName(format) : String(format || '').toLowerCase();
  return norm === 'jpeg' || norm === 'webp';
}

/**
 * Builds `<originalName>-edited.<ext>` with safe characters and collision handling.
 */
function buildBatchEditedFilename(originalName, format, usedNames) {
  const ext = imageFormats
    ? imageFormats.getFileExtensionForFormat(format)
    : (format === 'png' ? 'png' : 'jpg');
  const raw = typeof originalName === 'string' ? originalName.trim() : '';
  const withoutExt = raw.replace(/\.[^/.\\]+$/, '');
  const sanitized = withoutExt
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  const baseName = sanitized || 'photo';

  let candidate = `${baseName}-edited.${ext}`;
  if (usedNames instanceof Set) {
    let counter = 2;
    while (usedNames.has(candidate.toLowerCase())) {
      candidate = `${baseName}-edited_${counter}.${ext}`;
      counter += 1;
    }
    usedNames.add(candidate.toLowerCase());
  }
  return candidate;
}

function getSelectedLibraryPhotosInOrder() {
  return cachedLibraryPhotos.filter((photo) => photo && selectedPhotoIds.has(photo.id));
}

function syncBatchExportOptionsUI() {
  const selected = getSelectedLibraryPhotosInOrder();
  const count = selected.length;
  if (batchExportOptionsSubtitleEl) {
    batchExportOptionsSubtitleEl.textContent =
      count === 1 ? '1 photo selected' : `${count} photos selected`;
  }

  const currentFmt = batchExportOptions.format || 'jpeg';
  batchFormatButtons.forEach((btn) => {
    const active = btn.dataset.batchFormat === currentFmt;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });

  // Quality slider applies strictly to JPEG and WebP
  const showQuality = doesFormatUseQuality(currentFmt);
  if (batchQualityGroupEl) {
    batchQualityGroupEl.classList.toggle('is-hidden', !showQuality);
  }
  if (batchQualitySliderEl) {
    batchQualitySliderEl.value = String(batchExportOptions.quality);
  }
  if (batchQualityValueEl) {
    batchQualityValueEl.textContent = `${batchExportOptions.quality}%`;
  }

  if (batchRemoveMetadataToggle) {
    const stripMeta = Boolean(batchExportOptions.removeMetadata);
    batchRemoveMetadataToggle.classList.toggle('is-active', stripMeta);
    batchRemoveMetadataToggle.setAttribute('aria-checked', String(stripMeta));
    batchRemoveMetadataToggle.textContent = stripMeta ? 'On' : 'Off';
  }

  batchSizeButtons.forEach((btn) => {
    const active = btn.dataset.batchSize === String(batchExportOptions.size);
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });

  if (batchFilenamePreviewEl) {
    const samplePhoto = selected[0] || {};
    const sampleSourceName = samplePhoto.name || 'photo.jpg';
    const sampleResolvedFmt = imageFormats
      ? imageFormats.resolveExportFormat(currentFmt, samplePhoto.originalFormat)
      : currentFmt;
    const exampleFile = buildBatchEditedFilename(sampleSourceName, sampleResolvedFmt);
    batchFilenamePreviewEl.textContent = `Original name + "-edited" (${exampleFile})`;
  }
}

function showBatchModalView(viewName) {
  if (batchExportOptionsViewEl) {
    batchExportOptionsViewEl.classList.toggle('is-hidden', viewName !== 'options');
  }
  if (batchExportProgressViewEl) {
    batchExportProgressViewEl.classList.toggle('is-hidden', viewName !== 'progress');
  }
  if (batchExportSummaryViewEl) {
    batchExportSummaryViewEl.classList.toggle('is-hidden', viewName !== 'summary');
  }
}

function openBatchExportModal() {
  if (isBatchExportRunning || selectedPhotoIds.size === 0 || !batchExportModalEl) return;
  batchExportOptions.format = appSettings.exportFormat;
  batchExportOptions.quality = appSettings.exportQuality;
  batchExportOptions.removeMetadata = Boolean(appSettings.removeMetadata);
  showBatchModalView('options');
  syncBatchExportOptionsUI();
  batchExportModalEl.classList.remove('is-hidden');
}

function closeBatchExportModal() {
  if (isBatchExportRunning || !batchExportModalEl) return;
  batchExportModalEl.classList.add('is-hidden');
}

function updateBatchProgressUI(currentIndex, totalCount, photoName, completedCount) {
  if (batchExportProgressTextEl) {
    batchExportProgressTextEl.textContent = `Exporting ${currentIndex} of ${totalCount}`;
  }
  if (batchExportCurrentNameEl) {
    batchExportCurrentNameEl.textContent = photoName || '';
  }
  const pct = totalCount > 0 ? Math.max(0, Math.min(100, Math.round((completedCount / totalCount) * 100))) : 0;
  if (batchExportProgressFillEl) {
    batchExportProgressFillEl.style.width = `${pct}%`;
  }
  if (batchExportProgressBarEl) {
    batchExportProgressBarEl.setAttribute('aria-valuenow', String(pct));
  }
}

function cancelBatchExport() {
  if (!isBatchExportRunning) return;
  batchExportCancelled = true;
  if (batchExportProgressTextEl) {
    batchExportProgressTextEl.textContent = 'Cancelling…';
  }
  if (batchExportProgressCancelBtn) {
    batchExportProgressCancelBtn.disabled = true;
  }
}

function yieldToUiFrame() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(resolve, 0));
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/**
 * Renders one saved photo record from its originalBlob through the full
 * AdjustmentEngine pipeline (Spots -> Light -> Color -> Curve -> HSL -> Masks)
 * and Geometry (Rotation -> Straighten -> Crop -> optional Long-Edge Resize),
 * then explicitly releases temporary buffers and GPU textures.
 */
async function renderPhotoForBatchExport(record, options) {
  if (!record || !record.originalBlob) {
    throw new Error('Original image data is missing.');
  }

  const sourceBlob = record.originalBlob instanceof Blob
    ? record.originalBlob
    : new Blob([record.originalBlob]);

  const origFormat = record.originalFormat ||
    (imageFormats ? await imageFormats.detectFormatFromBlob(sourceBlob, record.name) : '');

  let decoded;
  if (imageFormats && imageFormats.isRawFormat(origFormat)) {
    if (record.rawPreviewOnly) {
      // Export using embedded JPEG preview when RAW was opened in preview-only mode
      decoded = (await imageFormats.extractEmbeddedRawPreview(sourceBlob, {
        format: origFormat,
        fileName: record.name
      })) || (await imageFormats.extractLibRawThumbnailFallback(sourceBlob, {
        format: origFormat,
        fileName: record.name
      }));
    } else {
      // Step 3: Decode full-resolution camera RAW sequentially, one photo at a time
      decoded = await imageFormats.decodeRawFullResolution(sourceBlob, {
        format: origFormat,
        fileName: record.name
      });
    }
  } else {
    decoded = await decodeImageBlob(sourceBlob, {
      format: origFormat,
      fileName: record.name
    });
  }

  const { img, objectUrl } = decoded;
  const transformedCanvas = document.createElement('canvas');
  let outputCanvas = transformedCanvas;

  try {
    const fullW = getSourceWidth(img);
    const fullH = getSourceHeight(img);
    const safeState = mergeWithDefaultEditState(record.editState);

    // Same shader/fallback adjustment processing used by single-photo export (scaled Detail radii)
    const adjustedFullCanvas = adjustmentEngine.process(
      img,
      fullW,
      fullH,
      safeState,
      { detailRadiusScale: computeDetailRadiusScale(fullW, fullH) }
    );

    const transformedCtx = transformedCanvas.getContext('2d');
    if (!transformedCtx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    renderTransformedFrame(
      adjustedFullCanvas,
      fullW,
      fullH,
      transformedCanvas,
      transformedCtx,
      true,
      safeState
    );

    // Downscale proportionally when a max long edge is selected (never upscale)
    const maxLongEdge = options.size === 'original' ? 0 : Number(options.size);
    const curW = transformedCanvas.width;
    const curH = transformedCanvas.height;
    const curLongest = Math.max(curW, curH);

    if (maxLongEdge > 0 && curLongest > maxLongEdge) {
      const scale = maxLongEdge / curLongest;
      const scaledW = Math.max(1, Math.round(curW * scale));
      const scaledH = Math.max(1, Math.round(curH * scale));
      const resizedCanvas = document.createElement('canvas');
      resizedCanvas.width = scaledW;
      resizedCanvas.height = scaledH;
      const resizedCtx = resizedCanvas.getContext('2d');
      if (!resizedCtx) {
        throw new Error('Resize canvas context unavailable.');
      }
      resizedCtx.imageSmoothingEnabled = true;
      resizedCtx.imageSmoothingQuality = 'high';
      resizedCtx.drawImage(transformedCanvas, 0, 0, scaledW, scaledH);
      transformedCanvas.width = 0;
      transformedCanvas.height = 0;
      outputCanvas = resizedCanvas;
    }

    if (imageFormats && typeof imageFormats.encodeCanvasForExport === 'function') {
      return await imageFormats.encodeCanvasForExport(outputCanvas, {
        format: options.format,
        originalFormat: origFormat,
        quality: options.quality,
        sourceBlob,
        removeMetadata: Boolean(options.removeMetadata)
      });
    }

    const isPng = options.format === 'png';
    const mimeType = isPng ? 'image/png' : 'image/jpeg';
    const qualityArg = isPng ? undefined : Math.max(0.5, Math.min(1, (options.quality || 92) / 100));

    const exportedBlob = await new Promise((resolve) => {
      outputCanvas.toBlob(resolve, mimeType, qualityArg);
    });

    if (!exportedBlob) {
      throw new Error('Could not encode exported image.');
    }
    return {
      blob: exportedBlob,
      actualFormat: isPng ? 'png' : 'jpeg',
      fellBackFrom: ''
    };
  } finally {
    outputCanvas.width = 0;
    outputCanvas.height = 0;
    if (transformedCanvas !== outputCanvas) {
      transformedCanvas.width = 0;
      transformedCanvas.height = 0;
    }
    try {
      img.onload = null;
      img.onerror = null;
      img.src = '';
    } catch (_) {
      // ignore
    }
    URL.revokeObjectURL(objectUrl);
    if (typeof adjustmentEngine.releaseMemory === 'function') {
      adjustmentEngine.releaseMemory();
    } else {
      adjustmentEngine.resetSourceCache();
    }
  }
}

function buildBatchZipFilename() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `VSE_Batch_${stamp}.zip`;
}

async function downloadEntriesIndividually(entries, useAndroidBridge) {
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (useAndroidBridge) {
      await sendBlobToAndroidBridge(entry.data, entry.name);
    } else {
      triggerBrowserDownload(entry.data, entry.name);
      if (i < entries.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  }
}

async function deliverBatchExportedFiles(exportedEntries) {
  const useAndroidBridge = Boolean(
    window.AndroidPhotoBridge && typeof window.AndroidPhotoBridge.beginExport === 'function'
  );
  const zipMod = window.VseZipBuilder;
  const zipSupported = Boolean(zipMod && typeof zipMod.isSupported === 'function' && zipMod.isSupported());
  const totalBytes = exportedEntries.reduce((sum, item) => sum + (item.data ? item.data.size || 0 : 0), 0);

  // Use single ZIP archive whenever supported (keeping WebView IPC under size limit)
  if (zipSupported && (!useAndroidBridge || totalBytes <= ANDROID_BRIDGE_ZIP_MAX_BYTES)) {
    try {
      const zipName = buildBatchZipFilename();
      const zipBlob = await zipMod.createZipBlob(exportedEntries);
      if (useAndroidBridge) {
        await sendBlobToAndroidBridge(zipBlob, zipName);
      } else {
        triggerBrowserDownload(zipBlob, zipName);
      }
      return { method: 'zip', zipName };
    } catch (zipErr) {
      console.warn('ZIP packaging failed, falling back to individual files:', zipErr);
    }
  }

  await downloadEntriesIndividually(exportedEntries, useAndroidBridge);
  return { method: 'individual' };
}

function showBatchExportSummary(succeededCount, failedItems, deliveryInfo, deliveryError, fallbackFormats) {
  showBatchModalView('summary');

  if (batchExportSummaryTitleEl) {
    batchExportSummaryTitleEl.textContent =
      succeededCount > 0 ? 'Batch Export Complete' : 'Batch Export Failed';
  }

  const parts = [];
  if (failedItems.length > 0) {
    parts.push(`${succeededCount} exported, ${failedItems.length} failed`);
  } else {
    parts.push(`${succeededCount} exported`);
  }
  if (deliveryError) {
    parts.push(`Could not save output: ${deliveryError}`);
  } else if (deliveryInfo && deliveryInfo.method === 'zip' && deliveryInfo.zipName) {
    parts.push(`Saved as ${deliveryInfo.zipName}`);
  } else if (succeededCount > 0) {
    parts.push(
      succeededCount === 1 ? 'Saved 1 file' : `Saved ${succeededCount} files individually`
    );
  }
  if (fallbackFormats && fallbackFormats.size > 0 && imageFormats) {
    const labels = Array.from(fallbackFormats).map((f) => imageFormats.getFormatLabel(f)).join('/');
    parts.push(`${labels} unsupported in browser — fell back to JPEG`);
  }

  if (batchExportSummarySubtitleEl) {
    batchExportSummarySubtitleEl.textContent = parts.join(' • ');
  }

  if (batchExportFailedListEl) {
    batchExportFailedListEl.innerHTML = '';
    if (failedItems.length > 0) {
      failedItems.forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item.reason ? `${item.name}: ${item.reason}` : item.name;
        batchExportFailedListEl.appendChild(li);
      });
      batchExportFailedListEl.classList.remove('is-hidden');
    } else {
      batchExportFailedListEl.classList.add('is-hidden');
    }
  }
}

async function runBatchExport() {
  if (isBatchExportRunning) return;
  const targets = getSelectedLibraryPhotosInOrder();
  if (targets.length === 0) return;

  const optionsSnapshot = {
    format: batchExportOptions.format,
    quality: batchExportOptions.quality,
    size: batchExportOptions.size,
    removeMetadata: Boolean(batchExportOptions.removeMetadata)
  };

  // Warn before running batch PSD export on any photo >50 MP at Original size
  if (optionsSnapshot.size === 'original') {
    let maxOversizedMp = 0;
    for (let i = 0; i < targets.length; i += 1) {
      const m = targets[i];
      if (!m) continue;
      const targetFmt = imageFormats
        ? imageFormats.resolveExportFormat(optionsSnapshot.format, m.originalFormat)
        : optionsSnapshot.format;
      if (targetFmt !== 'psd') continue;
      const crop = sanitizeCrop(m.editState && m.editState.crop);
      const isRawTarget = Boolean(imageFormats && imageFormats.isRawFormat(m.originalFormat) && !m.rawPreviewOnly);
      const baseW = isRawTarget ? (m.rawFullWidth || m.width || 0) : (m.width || 0);
      const baseH = isRawTarget ? (m.rawFullHeight || m.height || 0) : (m.height || 0);
      const estPixels = baseW * baseH * crop.width * crop.height;
      if (estPixels > MAX_SAFE_PSD_PIXELS) {
        maxOversizedMp = Math.max(maxOversizedMp, estPixels / 1000000);
      }
    }

    if (maxOversizedMp > 0) {
      const choice = await openPsdMemoryWarningModal({
        megapixels: maxOversizedMp,
        smallerLabel: `Export Smaller (${PSD_SAFE_MAX_EDGE} px)`,
        message: `At least one selected photo is ${maxOversizedMp.toFixed(1)} MP (over 50 MP). Exporting full-size PSDs may exceed your phone's memory.`
      });
      if (choice === 'cancel') return;
      if (choice === 'smaller') {
        optionsSnapshot.size = String(PSD_SAFE_MAX_EDGE);
      } else if (choice === 'jpeg') {
        optionsSnapshot.format = 'jpeg';
      }
    }
  }

  isBatchExportRunning = true;
  batchExportCancelled = false;
  if (batchExportProgressCancelBtn) {
    batchExportProgressCancelBtn.disabled = false;
  }

  showBatchModalView('progress');

  const total = targets.length;
  const exportedEntries = [];
  const failedItems = [];
  const usedNames = new Set();
  const fallbackFormats = new Set();

  try {
    for (let i = 0; i < total; i += 1) {
      if (batchExportCancelled) break;

      const meta = targets[i];
      const displayName = (meta && meta.name) || `Photo ${i + 1}`;
      updateBatchProgressUI(i + 1, total, displayName, i);
      await yieldToUiFrame();

      if (batchExportCancelled) break;

      try {
        const record = await storageDb.getPhoto(meta.id);
        if (!record) {
          throw new Error('Photo not found in library.');
        }
        const encoded = await renderPhotoForBatchExport(record, optionsSnapshot);
        if (encoded.fellBackFrom) {
          fallbackFormats.add(encoded.fellBackFrom);
        }
        const outputName = buildBatchEditedFilename(
          record.name || displayName,
          encoded.actualFormat,
          usedNames
        );
        exportedEntries.push({ name: outputName, data: encoded.blob });
      } catch (err) {
        console.warn(`Batch export failed for "${displayName}":`, err);
        failedItems.push({
          name: displayName,
          reason: err && err.message ? err.message : 'Processing failed'
        });
      }

      updateBatchProgressUI(i + 1, total, displayName, i + 1);
    }

    if (batchExportCancelled) {
      exportedEntries.length = 0;
      isBatchExportRunning = false;
      closeBatchExportModal();
      showToast('Batch export cancelled');
      return;
    }

    let deliveryInfo = null;
    let deliveryError = '';
    if (exportedEntries.length > 0) {
      if (batchExportProgressTextEl) {
        batchExportProgressTextEl.textContent = 'Preparing files…';
      }
      await yieldToUiFrame();
      try {
        deliveryInfo = await deliverBatchExportedFiles(exportedEntries);
      } catch (err) {
        console.error('Batch file save failed:', err);
        deliveryError = err && err.message ? err.message : 'Save error';
      }
    }

    isBatchExportRunning = false;
    showBatchExportSummary(exportedEntries.length, failedItems, deliveryInfo, deliveryError, fallbackFormats);
  } finally {
    isBatchExportRunning = false;
    if (batchExportProgressCancelBtn) {
      batchExportProgressCancelBtn.disabled = false;
    }
    if (originalImage) {
      adjustmentEngine.resetSourceCache();
      renderPreview();
    }
  }
}

function showBatchEditsModalView(viewName) {
  if (batchEditsProgressViewEl) {
    batchEditsProgressViewEl.classList.toggle('is-hidden', viewName !== 'progress');
  }
  if (batchEditsSummaryViewEl) {
    batchEditsSummaryViewEl.classList.toggle('is-hidden', viewName !== 'summary');
  }
}

function updateBatchEditsProgressUI(currentIndex, totalCount, photoName, completedCount, mode) {
  const verb = mode === 'reset' ? 'Resetting' : 'Updating';
  if (batchEditsProgressTextEl) {
    batchEditsProgressTextEl.textContent = `${verb} ${currentIndex} of ${totalCount}`;
  }
  if (batchEditsCurrentNameEl) {
    batchEditsCurrentNameEl.textContent = photoName || '';
  }
  const pct = totalCount > 0 ? Math.max(0, Math.min(100, Math.round((completedCount / totalCount) * 100))) : 0;
  if (batchEditsProgressFillEl) {
    batchEditsProgressFillEl.style.width = `${pct}%`;
  }
  if (batchEditsProgressBarEl) {
    batchEditsProgressBarEl.setAttribute('aria-valuenow', String(pct));
  }
}

function closeBatchEditsModal() {
  if (isBatchEditsRunning || !batchEditsModalEl) return;
  batchEditsModalEl.classList.add('is-hidden');
}

function cancelBatchEdits() {
  if (!isBatchEditsRunning) return;
  batchEditsCancelled = true;
  if (batchEditsProgressTextEl) {
    batchEditsProgressTextEl.textContent = 'Cancelling…';
  }
  if (batchEditsProgressCancelBtn) {
    batchEditsProgressCancelBtn.disabled = true;
  }
}

/**
 * Applies copied edit groups ('paste') or clears all edits ('reset') across
 * all currently selected Library photos sequentially, updating thumbnails and
 * IndexedDB records with live progress and a summary report.
 */
async function runBatchEditAction(mode) {
  if (isBatchEditsRunning || isBatchExportRunning) return;
  const isReset = mode === 'reset';
  if (!isReset && !copiedEdits) {
    showToast('Copy edits from a photo first');
    return;
  }
  const targets = getSelectedLibraryPhotosInOrder();
  if (targets.length === 0) return;

  isBatchEditsRunning = true;
  batchEditsCancelled = false;
  if (batchEditsProgressCancelBtn) {
    batchEditsProgressCancelBtn.disabled = false;
  }
  if (batchEditsProgressTitleEl) {
    batchEditsProgressTitleEl.textContent = isReset ? 'Resetting Edits' : 'Pasting Edits';
  }
  showBatchEditsModalView('progress');
  if (batchEditsModalEl) {
    batchEditsModalEl.classList.remove('is-hidden');
  }

  const total = targets.length;
  let updatedCount = 0;
  const failedItems = [];

  try {
    for (let i = 0; i < total; i += 1) {
      if (batchEditsCancelled) break;

      const meta = targets[i];
      const displayName = (meta && meta.name) || `Photo ${i + 1}`;
      updateBatchEditsProgressUI(i + 1, total, displayName, i, mode);
      await yieldToUiFrame();

      if (batchEditsCancelled) break;

      try {
        const fullRecord = await storageDb.getPhoto(meta.id);
        if (!fullRecord) {
          throw new Error('Photo not found in library.');
        }

        let nextState;
        if (isReset) {
          nextState = createDefaultEditState();
          if (fullRecord.editState && typeof fullRecord.editState.grainSeed === 'number') {
            nextState.grainSeed = fullRecord.editState.grainSeed;
          }
        } else {
          nextState = mergeWithDefaultEditState(fullRecord.editState);
          applyCopiedGroupsToState(nextState, copiedEdits);
        }

        const hasEdits = doesEditStateHaveEdits(nextState);
        let nextThumbBlob = fullRecord.thumbnailBlob || null;
        if (fullRecord.originalBlob) {
          nextThumbBlob = await regeneratePhotoThumbnailForState(fullRecord, nextState);
        }

        await storageDb.savePhoto({
          id: fullRecord.id,
          name: fullRecord.name,
          originalFormat: fullRecord.originalFormat || '',
          mimeType: fullRecord.mimeType || '',
          thumbnailBlob: nextThumbBlob,
          width: fullRecord.width || 0,
          height: fullRecord.height || 0,
          cameraWhiteBalance: fullRecord.cameraWhiteBalance || null,
          rawFullWidth: fullRecord.rawFullWidth || 0,
          rawFullHeight: fullRecord.rawFullHeight || 0,
          rawPreviewOnly: Boolean(fullRecord.rawPreviewOnly),
          rating: normalizePhotoRating(fullRecord.rating),
          flag: normalizePhotoFlag(fullRecord.flag),
          albumIds: Array.isArray(fullRecord.albumIds) ? fullRecord.albumIds : [],
          snapshots: normalizePhotoSnapshotsList(fullRecord.snapshots),
          dateTaken: fullRecord.dateTaken || 0,
          editState: nextState,
          hasEdits,
          createdAt: fullRecord.createdAt,
          updatedAt: Date.now()
        });

        updatedCount += 1;

        // Keep open editor photo synchronized if it was part of the batch selection
        if (activePhotoMeta && activePhotoMeta.id === fullRecord.id && originalImage) {
          Object.assign(editState, nextState);
          editState.grading = cloneGradingState(nextState.grading);
          editState.hsl = cloneHslState(nextState.hsl);
          editState.curve = curveUtils.cloneCurves(nextState.curve);
          editState.masks = maskUtils.cloneMasks(nextState.masks);
          editState.spots = spotUtils.cloneSpots(nextState.spots);
          editState.crop = sanitizeCrop(nextState.crop);
          cropSessionBaseline = captureCropBaseline();
          selectedMaskId = editState.masks.length > 0 ? editState.masks[0].id : null;
          pendingDrawMaskId = null;
          ensureValidSelectedMask();
          selectedSpotIndex = editState.spots.length > 0 ? editState.spots.length - 1 : -1;
          ensureValidSelectedSpot();
          commitHistoryStep(isReset ? 'Reset all edits' : 'Paste edits');
          syncAllControlsFromEditState();
        }
      } catch (err) {
        console.warn(`Batch ${mode} failed for "${displayName}":`, err);
        failedItems.push({
          name: displayName,
          reason: err && err.message ? err.message : 'Update failed'
        });
      }

      updateBatchEditsProgressUI(i + 1, total, displayName, i + 1, mode);
    }

    if (typeof adjustmentEngine.releaseMemory === 'function') {
      adjustmentEngine.releaseMemory();
    }

    await refreshLibraryGrid();

    if (batchEditsCancelled) {
      isBatchEditsRunning = false;
      closeBatchEditsModal();
      const partialNote = updatedCount > 0
        ? ` (${updatedCount} ${updatedCount === 1 ? 'photo' : 'photos'} already updated)`
        : '';
      showToast(`Batch ${isReset ? 'reset' : 'paste'} cancelled${partialNote}`);
      return;
    }

    const photoNoun = updatedCount === 1 ? 'photo' : 'photos';
    const summaryLine = isReset
      ? `Reset edits for ${updatedCount} ${photoNoun}.`
      : `Pasted edits to ${updatedCount} ${photoNoun}.`;

    if (batchEditsSummaryTitleEl) {
      if (updatedCount > 0 && failedItems.length === 0) {
        batchEditsSummaryTitleEl.textContent = isReset ? 'Edits Reset' : 'Edits Pasted';
      } else if (updatedCount > 0) {
        batchEditsSummaryTitleEl.textContent = 'Completed with Skipped Photos';
      } else {
        batchEditsSummaryTitleEl.textContent = 'No Photos Updated';
      }
    }
    if (batchEditsSummarySubtitleEl) {
      batchEditsSummarySubtitleEl.textContent = failedItems.length > 0
        ? `${summaryLine} ${failedItems.length} could not be updated.`
        : summaryLine;
    }
    if (batchEditsFailedListEl) {
      batchEditsFailedListEl.innerHTML = '';
      if (failedItems.length > 0) {
        failedItems.forEach((item) => {
          const li = document.createElement('li');
          li.className = 'batch-failed-item';
          const nameSpan = document.createElement('span');
          nameSpan.className = 'batch-failed-name';
          nameSpan.textContent = item.name;
          const reasonSpan = document.createElement('span');
          reasonSpan.className = 'batch-failed-reason';
          reasonSpan.textContent = item.reason;
          li.appendChild(nameSpan);
          li.appendChild(reasonSpan);
          batchEditsFailedListEl.appendChild(li);
        });
        batchEditsFailedListEl.classList.remove('is-hidden');
      } else {
        batchEditsFailedListEl.classList.add('is-hidden');
      }
    }

    isBatchEditsRunning = false;
    showBatchEditsModalView('summary');
    showToast(isReset ? `Reset edits for ${updatedCount} ${photoNoun}` : `Pasted edits to ${updatedCount} ${photoNoun}`);
  } finally {
    isBatchEditsRunning = false;
    if (batchEditsProgressCancelBtn) {
      batchEditsProgressCancelBtn.disabled = false;
    }
    if (originalImage) {
      adjustmentEngine.resetSourceCache();
      renderPreview();
    }
  }
}

// Album Modals & Library Organizing Event Bindings
let albumModalState = null; // { mode: 'create' | 'rename', albumId?: string, onCreated?: (album) => void }
let addToAlbumPendingCheckedIds = new Set();

function openAlbumNameModal(opts) {
  if (!albumNameModalEl) return;
  const options = opts || { mode: 'create' };
  albumModalState = options;
  if (albumNameModalTitleEl) {
    albumNameModalTitleEl.textContent = options.mode === 'rename' ? 'Rename Album' : 'New Album';
  }
  if (albumNameModalSubtitleEl) {
    albumNameModalSubtitleEl.textContent = options.mode === 'rename'
      ? 'Choose a new name for this album (your photos stay untouched).'
      : 'Organize photos into custom collections.';
  }
  if (albumNameSaveBtn) {
    albumNameSaveBtn.textContent = options.mode === 'rename' ? 'Rename' : 'Create';
  }
  if (albumNameInputEl) {
    albumNameInputEl.value = options.initialName || '';
  }
  albumNameModalEl.classList.remove('is-hidden');
  if (albumNameInputEl) {
    requestAnimationFrame(() => {
      albumNameInputEl.focus();
      albumNameInputEl.select();
    });
  }
}

function closeAlbumNameModal() {
  if (!albumNameModalEl) return;
  albumNameModalEl.classList.add('is-hidden');
  albumModalState = null;
}

async function submitAlbumNameModal() {
  if (!albumModalState || !albumNameInputEl) return;
  const rawName = albumNameInputEl.value.trim();
  if (!rawName) {
    showToast('Please enter an album name');
    albumNameInputEl.focus();
    return;
  }

  const state = albumModalState;
  try {
    if (state.mode === 'rename' && state.albumId) {
      await storageDb.renameAlbum(state.albumId, rawName);
      closeAlbumNameModal();
      await refreshLibraryGrid();
      showToast('Album renamed');
    } else {
      const created = await storageDb.createAlbum(rawName);
      closeAlbumNameModal();
      if (typeof state.onCreated === 'function') {
        await state.onCreated(created);
      } else {
        await refreshLibraryGrid();
      }
      showToast(`Created album "${created.name}"`);
    }
  } catch (err) {
    console.error('Album save failed:', err);
    showErrorToast('Could not save album', err);
  }
}

function renderAddToAlbumChecklist() {
  if (!addToAlbumListEl) return;
  addToAlbumListEl.innerHTML = '';

  if (cachedAlbums.length === 0) {
    const emptyMsg = document.createElement('p');
    emptyMsg.className = 'add-to-album-empty';
    emptyMsg.textContent = 'No albums yet. Tap "+ New album" above to create one.';
    addToAlbumListEl.appendChild(emptyMsg);
    if (addToAlbumConfirmBtn) {
      addToAlbumConfirmBtn.disabled = true;
    }
    return;
  }

  if (addToAlbumConfirmBtn) {
    addToAlbumConfirmBtn.disabled = addToAlbumPendingCheckedIds.size === 0;
  }

  const selectedPhotos = getSelectedLibraryPhotosInOrder();
  cachedAlbums.forEach((album) => {
    const row = document.createElement('label');
    row.className = 'add-to-album-row';

    const left = document.createElement('span');
    left.className = 'add-to-album-row-left';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'modal-checkbox';
    checkbox.checked = addToAlbumPendingCheckedIds.has(album.id);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        addToAlbumPendingCheckedIds.add(album.id);
      } else {
        addToAlbumPendingCheckedIds.delete(album.id);
      }
      if (addToAlbumConfirmBtn) {
        addToAlbumConfirmBtn.disabled = addToAlbumPendingCheckedIds.size === 0;
      }
    });

    const nameSpan = document.createElement('span');
    nameSpan.className = 'add-to-album-row-name';
    nameSpan.textContent = album.name;

    left.appendChild(checkbox);
    left.appendChild(nameSpan);
    row.appendChild(left);

    const alreadyInCount = selectedPhotos.filter(
      (p) => Array.isArray(p.albumIds) && p.albumIds.includes(album.id)
    ).length;
    if (alreadyInCount > 0) {
      const hintSpan = document.createElement('span');
      hintSpan.className = 'add-to-album-row-count';
      hintSpan.textContent =
        alreadyInCount === selectedPhotos.length ? 'Already added' : `${alreadyInCount} in album`;
      row.appendChild(hintSpan);
    }

    addToAlbumListEl.appendChild(row);
  });
}

async function openAddToAlbumModal() {
  if (!addToAlbumModalEl) return;
  const selectedIds = Array.from(selectedPhotoIds);
  if (selectedIds.length === 0) return;

  try {
    cachedAlbums = await storageDb.listAlbums();
  } catch (_) {
    // fallback to existing cachedAlbums
  }

  addToAlbumPendingCheckedIds = new Set();
  if (addToAlbumSubtitleEl) {
    addToAlbumSubtitleEl.textContent = selectedIds.length === 1
      ? 'Choose albums for 1 selected photo.'
      : `Choose albums for ${selectedIds.length} selected photos.`;
  }
  renderAddToAlbumChecklist();
  addToAlbumModalEl.classList.remove('is-hidden');
}

function closeAddToAlbumModal() {
  if (!addToAlbumModalEl) return;
  addToAlbumModalEl.classList.add('is-hidden');
  addToAlbumPendingCheckedIds.clear();
}

async function confirmAddToAlbums() {
  const photoIds = Array.from(selectedPhotoIds);
  const albumIds = Array.from(addToAlbumPendingCheckedIds);
  if (photoIds.length === 0 || albumIds.length === 0) return;

  try {
    await storageDb.addPhotosToAlbums(photoIds, albumIds);
    if (activePhotoMeta && photoIds.includes(activePhotoMeta.id)) {
      const merged = new Set(Array.isArray(activePhotoMeta.albumIds) ? activePhotoMeta.albumIds : []);
      albumIds.forEach((aid) => merged.add(aid));
      activePhotoMeta.albumIds = Array.from(merged);
    }
    closeAddToAlbumModal();
    setLibrarySelectMode(false);
    await refreshLibraryGrid();
    const albumLabel = albumIds.length === 1 ? 'album' : `${albumIds.length} albums`;
    showToast(`Added ${photoIds.length === 1 ? 'photo' : `${photoIds.length} photos`} to ${albumLabel}`);
  } catch (err) {
    console.error('Adding photos to album failed:', err);
    showErrorToast('Could not add photos to album', err);
  }
}

async function removeSelectedPhotosFromCurrentAlbum() {
  if (!activeAlbumId || selectedPhotoIds.size === 0) return;
  const photoIds = Array.from(selectedPhotoIds);
  try {
    await storageDb.removePhotosFromAlbum(photoIds, activeAlbumId);
    if (activePhotoMeta && photoIds.includes(activePhotoMeta.id) && Array.isArray(activePhotoMeta.albumIds)) {
      activePhotoMeta.albumIds = activePhotoMeta.albumIds.filter((aid) => aid !== activeAlbumId);
    }
    setLibrarySelectMode(false);
    await refreshLibraryGrid();
    showToast(`Removed ${photoIds.length === 1 ? 'photo' : `${photoIds.length} photos`} from album`);
  } catch (err) {
    console.error('Removing photos from album failed:', err);
    showErrorToast('Could not remove photos from album', err);
  }
}

// Albums, Search, Sort & Filter Event Bindings
if (newAlbumBtn) {
  newAlbumBtn.addEventListener('click', () => openAlbumNameModal({ mode: 'create' }));
}
if (activeAlbumBackBtn) {
  activeAlbumBackBtn.addEventListener('click', () => {
    activeAlbumId = null;
    if (isLibrarySelectMode) {
      selectedPhotoIds.clear();
    }
    refreshLibraryGrid();
  });
}
if (activeAlbumRenameBtn) {
  activeAlbumRenameBtn.addEventListener('click', () => {
    if (!activeAlbumId) return;
    const current = cachedAlbums.find((a) => a.id === activeAlbumId);
    if (!current) return;
    openAlbumNameModal({
      mode: 'rename',
      albumId: current.id,
      initialName: current.name
    });
  });
}
if (activeAlbumDeleteBtn) {
  activeAlbumDeleteBtn.addEventListener('click', () => {
    if (!activeAlbumId) return;
    const current = cachedAlbums.find((a) => a.id === activeAlbumId);
    const albumLabel = current ? current.name : 'this album';
    openConfirmModal(
      `Delete "${albumLabel}"?`,
      'The album will be deleted, but all photos inside it will remain in your library.',
      async () => {
        try {
          const targetId = activeAlbumId;
          await storageDb.deleteAlbum(targetId);
          if (activePhotoMeta && Array.isArray(activePhotoMeta.albumIds)) {
            activePhotoMeta.albumIds = activePhotoMeta.albumIds.filter((aid) => aid !== targetId);
          }
          activeAlbumId = null;
          if (isLibrarySelectMode) {
            selectedPhotoIds.clear();
          }
          await refreshLibraryGrid();
          showToast('Album deleted (photos kept)');
        } catch (err) {
          console.error('Failed to delete album:', err);
          showErrorToast('Could not delete album', err);
        }
      },
      { confirmText: 'Delete album', isDanger: true }
    );
  });
}

if (albumNameCancelBtn) {
  albumNameCancelBtn.addEventListener('click', closeAlbumNameModal);
}
if (albumNameSaveBtn) {
  albumNameSaveBtn.addEventListener('click', submitAlbumNameModal);
}
if (albumNameInputEl) {
  albumNameInputEl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitAlbumNameModal();
    }
  });
}
if (albumNameModalEl) {
  albumNameModalEl.addEventListener('click', (event) => {
    if (event.target === albumNameModalEl) {
      closeAlbumNameModal();
    }
  });
}

if (libraryBatchAlbumBtn) {
  libraryBatchAlbumBtn.addEventListener('click', openAddToAlbumModal);
}
if (libraryBatchRemoveAlbumBtn) {
  libraryBatchRemoveAlbumBtn.addEventListener('click', removeSelectedPhotosFromCurrentAlbum);
}
if (addToAlbumCancelBtn) {
  addToAlbumCancelBtn.addEventListener('click', closeAddToAlbumModal);
}
if (addToAlbumConfirmBtn) {
  addToAlbumConfirmBtn.addEventListener('click', confirmAddToAlbums);
}
if (addToAlbumNewBtn) {
  addToAlbumNewBtn.addEventListener('click', () => {
    openAlbumNameModal({
      mode: 'create',
      onCreated: async (createdAlbum) => {
        cachedAlbums = await storageDb.listAlbums();
        if (createdAlbum && createdAlbum.id) {
          addToAlbumPendingCheckedIds.add(createdAlbum.id);
        }
        renderAddToAlbumChecklist();
        await refreshLibraryGrid();
      }
    });
  });
}
if (addToAlbumModalEl) {
  addToAlbumModalEl.addEventListener('click', (event) => {
    if (event.target === addToAlbumModalEl) {
      closeAddToAlbumModal();
    }
  });
}

if (librarySearchInputEl) {
  librarySearchInputEl.addEventListener('input', () => {
    librarySearchQuery = librarySearchInputEl.value || '';
    if (librarySearchClearBtn) {
      librarySearchClearBtn.classList.toggle('is-hidden', !librarySearchQuery.trim());
    }
    clearTimeout(librarySearchDebounceTimerId);
    librarySearchDebounceTimerId = setTimeout(() => {
      renderActiveLibraryFilterChips();
      refreshLibraryGrid();
    }, 120);
  });
}
if (librarySearchClearBtn) {
  librarySearchClearBtn.addEventListener('click', () => {
    clearTimeout(librarySearchDebounceTimerId);
    librarySearchQuery = '';
    syncLibraryOrgControlsUI();
    refreshLibraryGrid();
  });
}
if (librarySortSelectEl) {
  librarySortSelectEl.addEventListener('change', () => {
    librarySortBy = librarySortSelectEl.value || 'date_imported_desc';
    refreshLibraryGrid();
  });
}
if (libraryFilterToggleBtn) {
  libraryFilterToggleBtn.addEventListener('click', () => {
    isLibraryFilterPanelOpen = !isLibraryFilterPanelOpen;
    syncLibraryOrgControlsUI();
  });
}
filterRatingButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    libraryFilters.minRating = Number(btn.dataset.filterRating || 0);
    syncLibraryOrgControlsUI();
    refreshLibraryGrid();
  });
});
filterFlagButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    libraryFilters.flag = btn.dataset.filterFlag || 'all';
    syncLibraryOrgControlsUI();
    refreshLibraryGrid();
  });
});
filterTypeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    libraryFilters.fileType = btn.dataset.filterType || 'all';
    syncLibraryOrgControlsUI();
    refreshLibraryGrid();
  });
});
if (filterEditedToggleBtn) {
  filterEditedToggleBtn.addEventListener('click', () => {
    libraryFilters.editedOnly = !libraryFilters.editedOnly;
    syncLibraryOrgControlsUI();
    refreshLibraryGrid();
  });
}
if (libraryNoResultsClearBtn) {
  libraryNoResultsClearBtn.addEventListener('click', clearLibrarySearchAndFilters);
}

// Library Select Mode & Batch Export Event Bindings
if (librarySelectBtn) {
  librarySelectBtn.addEventListener('click', () => setLibrarySelectMode(true));
}
if (libraryCancelSelectBtn) {
  libraryCancelSelectBtn.addEventListener('click', () => setLibrarySelectMode(false));
}
if (librarySelectAllBtn) {
  librarySelectAllBtn.addEventListener('click', toggleSelectAllLibraryPhotos);
}
if (libraryBatchPasteBtn) {
  libraryBatchPasteBtn.addEventListener('click', () => {
    if (!copiedEdits) {
      showToast('Copy edits from a photo first');
      return;
    }
    runBatchEditAction('paste');
  });
}
if (libraryBatchResetBtn) {
  libraryBatchResetBtn.addEventListener('click', () => {
    const count = selectedPhotoIds.size;
    if (count === 0) return;
    const label = count === 1 ? '1 selected photo' : `${count} selected photos`;
    openConfirmModal(
      'Reset Edits?',
      `Reset all adjustments, crop, masks, and spots on ${label}? Ratings, flags, albums, and snapshots will be kept.`,
      () => runBatchEditAction('reset'),
      { confirmText: 'Reset edits', isDanger: true }
    );
  });
}
if (libraryBatchExportBtn) {
  libraryBatchExportBtn.addEventListener('click', openBatchExportModal);
}
if (batchEditsProgressCancelBtn) {
  batchEditsProgressCancelBtn.addEventListener('click', cancelBatchEdits);
}
if (batchEditsSummaryCloseBtn) {
  batchEditsSummaryCloseBtn.addEventListener('click', () => {
    closeBatchEditsModal();
    setLibrarySelectMode(false);
  });
}
if (batchEditsModalEl) {
  batchEditsModalEl.addEventListener('click', (event) => {
    if (event.target === batchEditsModalEl && !isBatchEditsRunning) {
      closeBatchEditsModal();
    }
  });
}

batchFormatButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const fmt = btn.dataset.batchFormat;
    if (!fmt) return;
    batchExportOptions.format = fmt;
    syncBatchExportOptionsUI();
  });
});
if (batchRemoveMetadataToggle) {
  batchRemoveMetadataToggle.addEventListener('click', () => {
    batchExportOptions.removeMetadata = !batchExportOptions.removeMetadata;
    syncBatchExportOptionsUI();
  });
}
if (batchQualitySliderEl) {
  batchQualitySliderEl.addEventListener('input', () => {
    batchExportOptions.quality = Math.max(50, Math.min(100, Number(batchQualitySliderEl.value) || 92));
    if (batchQualityValueEl) {
      batchQualityValueEl.textContent = `${batchExportOptions.quality}%`;
    }
  });
}
batchSizeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const size = btn.dataset.batchSize;
    if (!size) return;
    batchExportOptions.size = size;
    syncBatchExportOptionsUI();
  });
});

if (batchOptionsCancelBtn) {
  batchOptionsCancelBtn.addEventListener('click', closeBatchExportModal);
}
if (batchOptionsStartBtn) {
  batchOptionsStartBtn.addEventListener('click', runBatchExport);
}
if (batchExportProgressCancelBtn) {
  batchExportProgressCancelBtn.addEventListener('click', cancelBatchExport);
}
if (batchExportSummaryCloseBtn) {
  batchExportSummaryCloseBtn.addEventListener('click', () => {
    closeBatchExportModal();
    setLibrarySelectMode(false);
  });
}
if (batchExportModalEl) {
  batchExportModalEl.addEventListener('click', (event) => {
    if (event.target === batchExportModalEl && !isBatchExportRunning) {
      closeBatchExportModal();
    }
  });
}

// ============================================================================
// 19. Settings Screen & First-Time Onboarding Hint Modal
// ============================================================================

const VALID_EXPORT_SETTINGS_FORMATS = new Set(['original', 'jpeg', 'png', 'webp', 'tiff', 'psd']);
const VALID_BACKUP_SAVE_METHODS = new Set(['ask', 'share', 'download']);

/**
 * Checks whether the Web Share API supports sharing `File` objects (Android Chrome / iOS Safari).
 */
function supportsWebFileShare(testFile = null) {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File !== 'function'
  ) {
    return false;
  }
  try {
    if (testFile) {
      return Boolean(navigator.canShare({ files: [testFile] }));
    }
    const probeJson = new File(['{}'], 'VSE-Photo-Editor-backup.json', {
      type: 'application/json'
    });
    const probeZip = new File([new Uint8Array([0x50, 0x4b, 0x05, 0x06])], 'VSE-Photo-Editor-backup.zip', {
      type: 'application/zip'
    });
    return Boolean(
      navigator.canShare({ files: [probeJson] }) ||
        navigator.canShare({ files: [probeZip] })
    );
  } catch (_) {
    return false;
  }
}

/**
 * Detects which backup save mechanisms this device/browser supports so Settings
 * displays only supported options and save delivery chooses the best path.
 */
function getBackupSaveCapabilities() {
  const hasSavePicker =
    typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';
  const hasWebFileShare = supportsWebFileShare();
  const hasAndroidShare =
    typeof window !== 'undefined' &&
    Boolean(window.AndroidPhotoBridge) &&
    typeof window.AndroidPhotoBridge.supportsNativeShare === 'function' &&
    Boolean(window.AndroidPhotoBridge.supportsNativeShare());
  const hasShareSheet = hasWebFileShare || hasAndroidShare;
  return {
    hasSavePicker,
    hasWebFileShare,
    hasAndroidShare,
    hasShareSheet,
    hasDownload: true
  };
}

function getSupportedBackupSaveMethods(caps = getBackupSaveCapabilities()) {
  const supported = new Set(['download']);
  if (caps.hasSavePicker || caps.hasShareSheet) {
    supported.add('ask');
  }
  if (caps.hasShareSheet) {
    supported.add('share');
  }
  return supported;
}

function resolveEffectiveBackupSaveMethod(requestedMethod, caps = getBackupSaveCapabilities()) {
  const method = VALID_BACKUP_SAVE_METHODS.has(requestedMethod) ? requestedMethod : 'ask';
  const supported = getSupportedBackupSaveMethods(caps);
  if (supported.has(method)) return method;
  if (method === 'share' && supported.has('ask')) return 'ask';
  return 'download';
}

function loadAppSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw);
    const normFmt = imageFormats
      ? imageFormats.normalizeFormatName(parsed && parsed.exportFormat)
      : (parsed && parsed.exportFormat === 'png' ? 'png' : 'jpeg');
    const format = VALID_EXPORT_SETTINGS_FORMATS.has(normFmt)
      ? normFmt
      : DEFAULT_APP_SETTINGS.exportFormat;
    const qualityNum = parsed && typeof parsed.exportQuality === 'number' && Number.isFinite(parsed.exportQuality)
      ? Math.round(parsed.exportQuality)
      : DEFAULT_APP_SETTINGS.exportQuality;
    const saveMethod = parsed && VALID_BACKUP_SAVE_METHODS.has(parsed.backupSaveMethod)
      ? parsed.backupSaveMethod
      : DEFAULT_APP_SETTINGS.backupSaveMethod;
    return {
      exportFormat: format,
      exportQuality: Math.max(50, Math.min(100, qualityNum)),
      removeMetadata: Boolean(parsed && parsed.removeMetadata),
      showHistogram:
        parsed && typeof parsed.showHistogram === 'boolean'
          ? parsed.showHistogram
          : DEFAULT_APP_SETTINGS.showHistogram,
      backupSaveMethod: saveMethod
    };
  } catch (err) {
    console.warn('Could not read settings from localStorage:', err);
    return { ...DEFAULT_APP_SETTINGS };
  }
}

function persistAppSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.warn('Could not save settings:', err);
    showErrorToast('Could not save settings', err);
  }
}

function syncSettingsUI() {
  const currentFmt = appSettings.exportFormat || 'jpeg';
  settingsFormatButtons.forEach((btn) => {
    const active = btn.dataset.settingsFormat === currentFmt;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });

  // Quality slider applies strictly to JPEG and WebP
  const showQuality = doesFormatUseQuality(currentFmt);
  if (settingsQualityGroupEl) {
    settingsQualityGroupEl.classList.toggle('is-hidden', !showQuality);
  }
  if (settingsQualitySliderEl) {
    settingsQualitySliderEl.value = String(appSettings.exportQuality);
  }
  if (settingsQualityValueEl) {
    settingsQualityValueEl.textContent = `${appSettings.exportQuality}%`;
  }
  if (settingsRemoveMetadataToggle) {
    const stripMeta = Boolean(appSettings.removeMetadata);
    settingsRemoveMetadataToggle.classList.toggle('is-active', stripMeta);
    settingsRemoveMetadataToggle.setAttribute('aria-checked', String(stripMeta));
    settingsRemoveMetadataToggle.textContent = stripMeta ? 'On' : 'Off';
  }
  if (settingsHistogramToggle) {
    const showHist = Boolean(appSettings.showHistogram);
    settingsHistogramToggle.classList.toggle('is-active', showHist);
    settingsHistogramToggle.setAttribute('aria-checked', String(showHist));
    settingsHistogramToggle.textContent = showHist ? 'On' : 'Off';
  }

  // Show only the "Backup save method" options supported by this device
  const backupCaps = getBackupSaveCapabilities();
  const supportedBackupMethods = getSupportedBackupSaveMethods(backupCaps);
  const effectiveSaveMethod = resolveEffectiveBackupSaveMethod(appSettings.backupSaveMethod, backupCaps);
  settingsBackupMethodButtons.forEach((btn) => {
    const method = btn.dataset.backupSaveMethod;
    const isSupported = supportedBackupMethods.has(method);
    const isActive = isSupported && method === effectiveSaveMethod;
    btn.classList.toggle('is-hidden', !isSupported);
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
  });

  if (typeof syncBackupStatusAndReminderUI === 'function') {
    syncBackupStatusAndReminderUI(totalLibraryPhotoCount);
  }
}

function openSettingsModal() {
  if (isWbEyedropperActive) {
    exitWbEyedropperMode({ silent: true });
  }
  closeEditorMenu();
  if (!settingsModalEl) return;
  syncSettingsUI();
  settingsModalEl.classList.remove('is-hidden');
}

function closeSettingsModal() {
  if (!settingsModalEl) return;
  settingsModalEl.classList.add('is-hidden');
}

async function clearAllAppData() {
  try {
    await storageDb.clearAllData();
  } catch (err) {
    console.error('Failed to clear IndexedDB data:', err);
    showErrorToast('Could not clear stored photos', err);
    return;
  }

  try {
    localStorage.removeItem(USER_PRESETS_STORAGE_KEY);
    localStorage.removeItem(SETTINGS_STORAGE_KEY);
    localStorage.removeItem(LAST_BACKUP_STORAGE_KEY);
    localStorage.removeItem(FIRST_ACTIVITY_STORAGE_KEY);
  } catch (_) {
    // ignore storage removal warnings
  }

  userPresets = [];
  copiedEdits = null;
  selectedPhotoIds.clear();
  isLibrarySelectMode = false;
  cachedAlbums = [];
  activeAlbumId = null;
  librarySearchQuery = '';
  librarySortBy = 'date_imported_desc';
  libraryFilters.minRating = 0;
  libraryFilters.flag = 'all';
  libraryFilters.editedOnly = false;
  libraryFilters.fileType = 'all';
  isLibraryFilterPanelOpen = false;
  syncLibraryOrgControlsUI();
  appSettings = { ...DEFAULT_APP_SETTINGS };
  batchExportOptions.format = appSettings.exportFormat;
  batchExportOptions.quality = appSettings.exportQuality;
  batchExportOptions.size = 'original';
  batchExportOptions.removeMetadata = false;
  showShadowClipping = false;
  showHighlightClipping = false;
  isHistogramCollapsed = false;
  isBackupReminderDismissed = false;
  syncSettingsUI();
  applyHistogramVisibilityState();

  releaseEditorResources();
  closeSettingsModal();
  if (currentScreen === 'editor') {
    showLibraryScreen();
  } else {
    await refreshLibraryGrid();
  }
  showToast('All data cleared');
}

function maybeShowFirstTimeOnboarding() {
  if (!onboardingModalEl) return;
  try {
    if (localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1') {
      return;
    }
  } catch (_) {
    // Show once if localStorage is unavailable
  }
  onboardingModalEl.classList.remove('is-hidden');
}

function dismissFirstTimeOnboarding() {
  if (onboardingModalEl) {
    onboardingModalEl.classList.add('is-hidden');
  }
  try {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch (_) {
    // ignore
  }
}

function uint8ArrayToBase64(bytes) {
  if (!bytes || !bytes.length) return '';
  const chunkSize = 8192;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64) {
  if (typeof base64 !== 'string' || !base64) return null;
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function serializeEditStateForBackup(rawState) {
  const cloned = cloneEditState(rawState);
  if (Array.isArray(cloned.masks)) {
    cloned.masks = cloned.masks.map((mask) => {
      if (!mask || mask.type !== 'brush') return mask;
      const copy = { ...mask };
      if (copy.maskData && copy.maskData.length) {
        const bytes = copy.maskData instanceof Uint8Array
          ? copy.maskData
          : Uint8Array.from(copy.maskData);
        copy.maskDataBase64 = uint8ArrayToBase64(bytes);
      }
      delete copy.maskData;
      return copy;
    });
  }
  return cloned;
}

function deserializeEditStateFromBackup(rawState) {
  if (!rawState || typeof rawState !== 'object') {
    return createDefaultEditState();
  }
  const prepared = { ...rawState };
  if (Array.isArray(rawState.masks)) {
    prepared.masks = rawState.masks.map((mask) => {
      if (!mask || typeof mask !== 'object') return mask;
      if (mask.type === 'brush' && typeof mask.maskDataBase64 === 'string') {
        try {
          const decoded = base64ToUint8Array(mask.maskDataBase64);
          return { ...mask, maskData: decoded };
        } catch (_) {
          return mask;
        }
      }
      return mask;
    });
  }
  return mergeWithDefaultEditState(prepared);
}

// Names backups like "VSE-Photo-Editor-backup-2026-12-02.json" or ".zip"
function buildBackupFilename(ext = 'json') {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const dateStamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const cleanExt = ext === 'zip' ? 'zip' : 'json';
  return `VSE-Photo-Editor-backup-${dateStamp}.${cleanExt}`;
}

function normalizePhotoMatchName(name) {
  return String(name || '').trim().toLowerCase();
}

// ----------------------------------------------------------------------------
// Last Backup Tracking & 30-Day Friendly Reminder
// ----------------------------------------------------------------------------

function readLastBackupInfo() {
  try {
    const raw = localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.timestamp !== 'number' || !Number.isFinite(parsed.timestamp) || parsed.timestamp <= 0) {
      return null;
    }
    return {
      timestamp: parsed.timestamp,
      type: parsed.type === 'zip' ? 'zip' : 'json'
    };
  } catch (_) {
    return null;
  }
}

function recordLastBackup(type) {
  const info = {
    timestamp: Date.now(),
    type: type === 'zip' ? 'zip' : 'json'
  };
  try {
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, JSON.stringify(info));
  } catch (_) {
    // ignore storage warnings
  }
  isBackupReminderDismissed = false;
  syncBackupStatusAndReminderUI(totalLibraryPhotoCount);
}

function ensureFirstActivityTimestamp(photoCount) {
  if (!photoCount || photoCount <= 0) return 0;
  try {
    const existing = Number(localStorage.getItem(FIRST_ACTIVITY_STORAGE_KEY) || 0);
    if (Number.isFinite(existing) && existing > 0) {
      return existing;
    }
    const now = Date.now();
    localStorage.setItem(FIRST_ACTIVITY_STORAGE_KEY, String(now));
    return now;
  } catch (_) {
    return 0;
  }
}

function formatBackupDateLabel(timestamp) {
  try {
    return new Date(timestamp).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (_) {
    return new Date(timestamp).toDateString();
  }
}

function getBackupReminderState(photoCount) {
  const lastBackup = readLastBackupInfo();
  const now = Date.now();
  if (lastBackup) {
    const elapsed = now - lastBackup.timestamp;
    const overdue = elapsed >= BACKUP_REMINDER_INTERVAL_MS;
    const daysAgo = Math.max(30, Math.floor(elapsed / (24 * 60 * 60 * 1000)));
    return {
      lastBackup,
      isOverdue: overdue,
      message: overdue
        ? `Friendly reminder: It has been ${daysAgo} days since your last backup.`
        : ''
    };
  }
  const firstActivity = ensureFirstActivityTimestamp(photoCount);
  if (photoCount > 0 && firstActivity > 0 && now - firstActivity >= BACKUP_REMINDER_INTERVAL_MS) {
    return {
      lastBackup: null,
      isOverdue: true,
      message: 'Friendly reminder: You have not backed up your photos in over 30 days.'
    };
  }
  return {
    lastBackup: null,
    isOverdue: false,
    message: ''
  };
}

function syncBackupStatusAndReminderUI(photoCount = totalLibraryPhotoCount) {
  const state = getBackupReminderState(photoCount);
  if (settingsLastBackupTextEl) {
    if (state.lastBackup) {
      const kind = state.lastBackup.type === 'zip' ? 'with photos' : 'JSON';
      settingsLastBackupTextEl.textContent = `Last backup: ${formatBackupDateLabel(state.lastBackup.timestamp)} (${kind})`;
    } else {
      settingsLastBackupTextEl.textContent = 'Last backup: Never';
    }
  }
  if (settingsBackupReminderEl) {
    settingsBackupReminderEl.classList.toggle('is-hidden', !state.isOverdue);
    if (state.isOverdue && settingsBackupReminderTextEl) {
      settingsBackupReminderTextEl.textContent = state.message;
    }
  }
  if (libraryBackupReminderEl) {
    const showBanner = Boolean(state.isOverdue && photoCount > 0 && !isBackupReminderDismissed);
    libraryBackupReminderEl.classList.toggle('is-hidden', !showBanner);
    if (showBanner && libraryBackupReminderTextEl) {
      libraryBackupReminderTextEl.textContent = state.message.replace(/^Friendly reminder:\s*/i, '');
    }
  }
}

// ----------------------------------------------------------------------------
// Backup / Restore Progress & Summary Modal Helpers
// ----------------------------------------------------------------------------

function setBackupActionsDisabled(disabled) {
  if (settingsBackupEditsBtn) settingsBackupEditsBtn.disabled = disabled;
  if (settingsBackupPhotosBtn) settingsBackupPhotosBtn.disabled = disabled;
  if (settingsRestoreEditsBtn) settingsRestoreEditsBtn.disabled = disabled;
}

function openBackupProgressModal(titleText) {
  if (!backupProgressModalEl) return;
  if (backupProgressTitleEl) backupProgressTitleEl.textContent = titleText || 'Creating Backup';
  if (backupProgressTextEl) backupProgressTextEl.textContent = 'Preparing…';
  if (backupCurrentNameEl) backupCurrentNameEl.textContent = '';
  if (backupProgressFillEl) backupProgressFillEl.style.width = '0%';
  if (backupProgressBarEl) backupProgressBarEl.setAttribute('aria-valuenow', '0');
  if (backupProgressCancelBtn) backupProgressCancelBtn.disabled = false;
  if (backupProgressViewEl) backupProgressViewEl.classList.remove('is-hidden');
  if (backupSummaryViewEl) backupSummaryViewEl.classList.add('is-hidden');
  backupProgressModalEl.classList.remove('is-hidden');
}

function updateBackupProgressUI(currentIndex, totalCount, itemName, completedUnits = currentIndex, statusPrefix = 'Processing') {
  const safeTotal = Math.max(1, totalCount);
  const pct = Math.max(0, Math.min(100, Math.round((completedUnits / safeTotal) * 100)));
  if (backupProgressTextEl) {
    backupProgressTextEl.textContent = `${statusPrefix} ${Math.min(currentIndex, safeTotal)} of ${safeTotal}`;
  }
  if (backupCurrentNameEl) {
    backupCurrentNameEl.textContent = itemName || '';
  }
  if (backupProgressFillEl) {
    backupProgressFillEl.style.width = `${pct}%`;
  }
  if (backupProgressBarEl) {
    backupProgressBarEl.setAttribute('aria-valuenow', String(pct));
  }
}

function showBackupSummaryModal({ title, subtitle, extra = '', skippedItems = [] }) {
  if (!backupProgressModalEl) return;
  if (backupProgressViewEl) backupProgressViewEl.classList.add('is-hidden');
  if (backupSummaryViewEl) backupSummaryViewEl.classList.remove('is-hidden');
  if (backupSummaryTitleEl) backupSummaryTitleEl.textContent = title || 'Complete';
  if (backupSummarySubtitleEl) backupSummarySubtitleEl.textContent = subtitle || '';
  if (backupSummaryExtraEl) {
    backupSummaryExtraEl.textContent = extra || '';
    backupSummaryExtraEl.classList.toggle('is-hidden', !extra);
  }
  if (backupSkippedListEl) {
    backupSkippedListEl.innerHTML = '';
    if (Array.isArray(skippedItems) && skippedItems.length > 0) {
      skippedItems.forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item.reason ? `${item.name}: ${item.reason}` : item.name;
        backupSkippedListEl.appendChild(li);
      });
      backupSkippedListEl.classList.remove('is-hidden');
    } else {
      backupSkippedListEl.classList.add('is-hidden');
    }
  }
  backupProgressModalEl.classList.remove('is-hidden');
}

function closeBackupProgressModal() {
  if (isBackupOrRestoreRunning || !backupProgressModalEl) return;
  backupProgressModalEl.classList.add('is-hidden');
}

async function regeneratePhotoThumbnailForState(fullRecord, targetEditState) {
  if (!fullRecord || !fullRecord.originalBlob) return fullRecord ? fullRecord.thumbnailBlob : null;
  const sourceBlob = fullRecord.originalBlob instanceof Blob
    ? fullRecord.originalBlob
    : new Blob([fullRecord.originalBlob]);
  let decoded = null;
  if (imageFormats && imageFormats.isRawFormat(fullRecord.originalFormat)) {
    try {
      decoded = await imageFormats.extractEmbeddedRawPreview(sourceBlob, {
        format: fullRecord.originalFormat,
        fileName: fullRecord.name
      });
    } catch (_) {
      decoded = null;
    }
  }
  if (!decoded) {
    decoded = await decodeImageBlob(sourceBlob, {
      format: fullRecord.originalFormat,
      fileName: fullRecord.name
    });
  }
  const { img, objectUrl } = decoded;
  const baseCanvas = document.createElement('canvas');
  const outCanvas = document.createElement('canvas');
  try {
    const srcW = getSourceWidth(img) || 1;
    const srcH = getSourceHeight(img) || 1;
    const longest = Math.max(srcW, srcH) || 1;
    const scale = longest > LIBRARY_THUMB_SIZE ? LIBRARY_THUMB_SIZE / longest : 1;
    const tw = Math.max(1, Math.round(srcW * scale));
    const th = Math.max(1, Math.round(srcH * scale));
    const baseCtx = baseCanvas.getContext('2d');
    if (!baseCtx) return fullRecord.thumbnailBlob || null;
    drawResampledStepwise(img, 0, 0, srcW, srcH, tw, th, baseCanvas, baseCtx);

    const previewRef = getTargetPreviewDimension();
    const thumbRadiusScale = Math.max(0.08, Math.max(tw, th) / Math.max(1, previewRef));
    const adjusted = adjustmentEngine.process(
      baseCanvas,
      tw,
      th,
      targetEditState,
      { detailRadiusScale: thumbRadiusScale }
    );
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return fullRecord.thumbnailBlob || null;
    renderTransformedFrame(adjusted, tw, th, outCanvas, outCtx, true, targetEditState);
    return await createThumbnailBlob(outCanvas, LIBRARY_THUMB_SIZE);
  } finally {
    baseCanvas.width = 0;
    baseCanvas.height = 0;
    outCanvas.width = 0;
    outCanvas.height = 0;
    disposeDecodedSource(img);
    URL.revokeObjectURL(objectUrl);
  }
}

function buildExportedSettingsPayload() {
  return {
    exportFormat: appSettings.exportFormat || DEFAULT_APP_SETTINGS.exportFormat,
    exportQuality: Number.isFinite(appSettings.exportQuality) ? appSettings.exportQuality : DEFAULT_APP_SETTINGS.exportQuality,
    removeMetadata: Boolean(appSettings.removeMetadata),
    showHistogram: Boolean(appSettings.showHistogram),
    backupSaveMethod: VALID_BACKUP_SAVE_METHODS.has(appSettings.backupSaveMethod)
      ? appSettings.backupSaveMethod
      : DEFAULT_APP_SETTINGS.backupSaveMethod
  };
}

function buildExportedPresetsPayload() {
  return (Array.isArray(userPresets) ? userPresets : []).map((preset) => {
    const hasGrain = Boolean(
      preset && preset.values && Object.prototype.hasOwnProperty.call(preset.values, 'grainAmount')
    );
    return {
      id: preset.id,
      name: preset.name,
      createdAt: preset.createdAt || Date.now(),
      values: extractAdjustmentValues(mergeWithDefaultEditState(preset.values), {
        includeGrain: hasGrain
      })
    };
  });
}

function buildExportedPhotoEntry(photo, extraFields) {
  return {
    name: photo.name || 'Untitled Photo',
    mimeType: photo.mimeType || '',
    fileSize: photo.originalSize || 0,
    width: photo.width || 0,
    height: photo.height || 0,
    hasEdits: Boolean(photo.hasEdits),
    rating: normalizePhotoRating(photo.rating),
    flag: normalizePhotoFlag(photo.flag),
    albumIds: Array.isArray(photo.albumIds) ? [...photo.albumIds] : [],
    snapshots: normalizePhotoSnapshotsList(photo.snapshots).map((snap) => ({
      id: snap.id,
      name: snap.name,
      createdAt: snap.createdAt,
      editState: serializeEditStateForBackup(snap.editState)
    })),
    dateTaken: photo.dateTaken || 0,
    updatedAt: photo.updatedAt || Date.now(),
    editState: serializeEditStateForBackup(photo.editState),
    ...(extraFields || {})
  };
}

function sanitizeZipLeafFilename(name, fallbackIndex) {
  const raw = String(name || `photo_${fallbackIndex}`).trim();
  const clean = raw.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_');
  return clean || `photo_${fallbackIndex}`;
}

// Tracks pending native Android Share sheet promises keyed by callbackId
const pendingNativeBackupShareResolvers = new Map();

window.__onNativeBackupShareResult = function handleNativeBackupShareResult(callbackId, outcome) {
  const resolver = pendingNativeBackupShareResolvers.get(callbackId);
  if (!resolver) return;
  pendingNativeBackupShareResolvers.delete(callbackId);
  if (outcome === 'shared') {
    resolver.resolve({ status: 'shared', method: 'android_share' });
  } else if (outcome === 'cancelled') {
    resolver.resolve({ status: 'cancelled', method: 'android_share' });
  } else {
    resolver.reject(new Error('Could not open the system Share sheet.'));
  }
};

/**
 * Streams a backup Blob to the native Android Share sheet bridge and awaits
 * the user's share vs. cancel result.
 */
async function shareBackupViaAndroidBridge(blob, filename, mimeType) {
  const bridge = window.AndroidPhotoBridge;
  if (
    !bridge ||
    typeof bridge.beginStreamedShare !== 'function' ||
    typeof bridge.appendStreamedExportChunk !== 'function' ||
    typeof bridge.finishStreamedShare !== 'function'
  ) {
    return { status: 'unsupported', method: 'android_share' };
  }

  const callbackId = `share_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const resultPromise = new Promise((resolve, reject) => {
    pendingNativeBackupShareResolvers.set(callbackId, { resolve, reject });
  });

  const SLICE_BYTES = 393216; // 384 KB chunks (multiple of 3 bytes for base64)
  bridge.beginStreamedShare(callbackId, filename, mimeType);
  try {
    for (let offset = 0; offset < blob.size; offset += SLICE_BYTES) {
      const end = Math.min(blob.size, offset + SLICE_BYTES);
      const slice = blob.slice(offset, end);
      const buf = typeof slice.arrayBuffer === 'function'
        ? await slice.arrayBuffer()
        : await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = () => reject(r.error || new Error('Could not read backup chunk.'));
            r.readAsArrayBuffer(slice);
          });
      const chunkB64 = uint8ArrayToBase64(new Uint8Array(buf));
      if (chunkB64) {
        bridge.appendStreamedExportChunk(chunkB64);
      }
    }
    bridge.finishStreamedShare();
  } catch (err) {
    pendingNativeBackupShareResolvers.delete(callbackId);
    throw err;
  }

  return await resultPromise;
}

/**
 * Opens the File System Access "Save as" dialog (`window.showSaveFilePicker`) on
 * desktop Chrome/Edge so the user can pick the destination folder and filename.
 * Returns `{ status: 'cancelled' }` silently when the user cancels.
 */
async function saveBackupWithFilePicker(blob, filename, mimeType) {
  if (typeof window.showSaveFilePicker !== 'function') {
    return { status: 'unsupported', method: 'save_picker' };
  }
  const isZip = filename.toLowerCase().endsWith('.zip') || mimeType === 'application/zip';
  try {
    const fileHandle = await window.showSaveFilePicker({
      suggestedName: filename,
      types: [
        isZip
          ? { description: 'VSE Photo Backup (ZIP)', accept: { 'application/zip': ['.zip'] } }
          : { description: 'VSE Backup (JSON)', accept: { 'application/json': ['.json'] } }
      ]
    });
    const writable = await fileHandle.createWritable();
    try {
      await writable.write(blob);
      await writable.close();
    } catch (writeErr) {
      try {
        await writable.abort();
      } catch (_) {
        // ignore abort error
      }
      throw writeErr;
    }
    return { status: 'saved', method: 'save_picker' };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { status: 'cancelled', method: 'save_picker' };
    }
    throw err;
  }
}

/**
 * Opens the OS Share sheet with the backup `File` via `navigator.share` (Android/iOS)
 * or the native Android Share bridge inside the WebView container.
 * Returns `{ status: 'cancelled' }` silently when the user dismisses the sheet.
 */
async function shareBackupWithSystemSheet(blob, filename, mimeType) {
  const cleanMime = mimeType || (filename.toLowerCase().endsWith('.zip') ? 'application/zip' : 'application/json');

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    typeof File === 'function'
  ) {
    const shareFile = new File([blob], filename, { type: cleanMime });
    let canShareFiles = false;
    try {
      canShareFiles = Boolean(navigator.canShare({ files: [shareFile] }));
    } catch (_) {
      canShareFiles = false;
    }
    if (canShareFiles) {
      try {
        await navigator.share({
          files: [shareFile],
          title: filename
        });
        return { status: 'shared', method: 'share' };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { status: 'cancelled', method: 'share' };
        }
        throw err;
      }
    }
  }

  if (
    window.AndroidPhotoBridge &&
    typeof window.AndroidPhotoBridge.supportsNativeShare === 'function' &&
    window.AndroidPhotoBridge.supportsNativeShare()
  ) {
    return await shareBackupViaAndroidBridge(blob, filename, cleanMime);
  }

  return { status: 'unsupported', method: 'share' };
}

async function downloadBackupNormally(blob, filename) {
  if (window.AndroidPhotoBridge && typeof window.AndroidPhotoBridge.beginExport === 'function') {
    await sendBlobToAndroidBridge(blob, filename);
  } else {
    triggerBrowserDownload(blob, filename);
  }
  return { status: 'downloaded', method: 'download' };
}

/**
 * Prompts the user with a fresh click target when a slow ZIP creation causes
 * `showSaveFilePicker` or `navigator.share` to lose transient user activation (`NotAllowedError`).
 */
function promptBackupSaveWithFreshGesture({ blob, filename, mimeType, allowPicker, allowShare }) {
  if (!backupSavePromptModalEl) {
    return downloadBackupNormally(blob, filename);
  }

  return new Promise((resolve, reject) => {
    const cleanMime = mimeType || (filename.toLowerCase().endsWith('.zip') ? 'application/zip' : 'application/json');
    if (backupSavePromptTitleEl) {
      backupSavePromptTitleEl.textContent = 'Backup Ready to Save';
    }
    if (backupSavePromptSubtitleEl) {
      backupSavePromptSubtitleEl.textContent = `Choose how to save "${filename}".`;
    }
    if (backupSavePromptPickerBtn) {
      backupSavePromptPickerBtn.classList.toggle('is-hidden', !allowPicker);
    }
    if (backupSavePromptShareBtn) {
      backupSavePromptShareBtn.classList.toggle('is-hidden', !allowShare);
    }

    const cleanup = () => {
      if (backupSavePromptPickerBtn) backupSavePromptPickerBtn.onclick = null;
      if (backupSavePromptShareBtn) backupSavePromptShareBtn.onclick = null;
      if (backupSavePromptDownloadBtn) backupSavePromptDownloadBtn.onclick = null;
      if (backupSavePromptCancelBtn) backupSavePromptCancelBtn.onclick = null;
      backupSavePromptModalEl.onclick = null;
      backupSavePromptModalEl.classList.add('is-hidden');
    };

    if (backupSavePromptPickerBtn && allowPicker) {
      backupSavePromptPickerBtn.onclick = async () => {
        try {
          const res = await saveBackupWithFilePicker(blob, filename, cleanMime);
          cleanup();
          if (res.status === 'saved' || res.status === 'cancelled') {
            resolve(res);
          } else {
            resolve(await downloadBackupNormally(blob, filename));
          }
        } catch (err) {
          cleanup();
          if (err && (err.name === 'SecurityError' || err.name === 'NotAllowedError')) {
            try {
              resolve(await downloadBackupNormally(blob, filename));
            } catch (dlErr) {
              reject(dlErr);
            }
          } else {
            reject(err);
          }
        }
      };
    }

    if (backupSavePromptShareBtn && allowShare) {
      backupSavePromptShareBtn.onclick = async () => {
        try {
          const res = await shareBackupWithSystemSheet(blob, filename, cleanMime);
          cleanup();
          if (res.status === 'shared' || res.status === 'cancelled') {
            resolve(res);
          } else {
            resolve(await downloadBackupNormally(blob, filename));
          }
        } catch (err) {
          cleanup();
          if (err && (err.name === 'SecurityError' || err.name === 'NotAllowedError')) {
            try {
              resolve(await downloadBackupNormally(blob, filename));
            } catch (dlErr) {
              reject(dlErr);
            }
          } else {
            reject(err);
          }
        }
      };
    }

    if (backupSavePromptDownloadBtn) {
      backupSavePromptDownloadBtn.onclick = async () => {
        cleanup();
        try {
          resolve(await downloadBackupNormally(blob, filename));
        } catch (err) {
          reject(err);
        }
      };
    }

    const cancelAction = () => {
      cleanup();
      resolve({ status: 'cancelled', method: 'prompt' });
    };

    if (backupSavePromptCancelBtn) {
      backupSavePromptCancelBtn.onclick = cancelAction;
    }
    backupSavePromptModalEl.onclick = (event) => {
      if (event.target === backupSavePromptModalEl) cancelAction();
    };

    backupSavePromptModalEl.classList.remove('is-hidden');
  });
}

/**
 * Saves a finished backup Blob according to the user's "Backup save method" setting
 * and device capabilities:
 *   1. `window.showSaveFilePicker` ("Save as" dialog on desktop Chrome/Edge)
 *   2. `navigator.canShare` + `navigator.share` or Android Share bridge (Android & iOS)
 *   3. Normal file download fallback
 *
 * Returns `{ status: 'saved' | 'shared' | 'downloaded' | 'cancelled', method }`.
 * Cancellation never throws or triggers a fallback download.
 */
async function deliverBackupBlob(blob, filename, mimeType = '') {
  const cleanMime = mimeType || (filename.toLowerCase().endsWith('.zip') ? 'application/zip' : 'application/json');
  const caps = getBackupSaveCapabilities();
  const effectiveMethod = resolveEffectiveBackupSaveMethod(appSettings.backupSaveMethod, caps);

  // Explicit "Download" preference skips picker and Share sheet
  if (effectiveMethod === 'download') {
    return await downloadBackupNormally(blob, filename);
  }

  // Explicit "Share sheet" preference tries system Share sheet first
  if (effectiveMethod === 'share') {
    try {
      const shareRes = await shareBackupWithSystemSheet(blob, filename, cleanMime);
      if (shareRes.status === 'shared' || shareRes.status === 'cancelled') {
        return shareRes;
      }
    } catch (shareErr) {
      if (shareErr && shareErr.name === 'NotAllowedError') {
        return await promptBackupSaveWithFreshGesture({
          blob,
          filename,
          mimeType: cleanMime,
          allowPicker: false,
          allowShare: true
        });
      }
      if (!shareErr || shareErr.name !== 'SecurityError') {
        throw shareErr;
      }
    }
    return await downloadBackupNormally(blob, filename);
  }

  // Default "Ask every time": best method supported by the device
  // 1. Desktop Chrome/Edge "Save as" dialog (`window.showSaveFilePicker`)
  if (caps.hasSavePicker) {
    try {
      const pickerRes = await saveBackupWithFilePicker(blob, filename, cleanMime);
      if (pickerRes.status === 'saved' || pickerRes.status === 'cancelled') {
        return pickerRes;
      }
    } catch (pickerErr) {
      if (pickerErr && pickerErr.name === 'NotAllowedError') {
        return await promptBackupSaveWithFreshGesture({
          blob,
          filename,
          mimeType: cleanMime,
          allowPicker: true,
          allowShare: caps.hasShareSheet
        });
      }
      // SecurityError can occur inside cross-origin frames; fall through to Share/Download
      if (!pickerErr || (pickerErr.name !== 'SecurityError' && pickerErr.name !== 'TypeError')) {
        throw pickerErr;
      }
    }
  }

  // 2. Android & iOS system Share sheet (`navigator.canShare` + `navigator.share` or Android bridge)
  if (caps.hasShareSheet) {
    try {
      const shareRes = await shareBackupWithSystemSheet(blob, filename, cleanMime);
      if (shareRes.status === 'shared' || shareRes.status === 'cancelled') {
        return shareRes;
      }
    } catch (shareErr) {
      if (shareErr && shareErr.name === 'NotAllowedError') {
        return await promptBackupSaveWithFreshGesture({
          blob,
          filename,
          mimeType: cleanMime,
          allowPicker: false,
          allowShare: true
        });
      }
      if (!shareErr || shareErr.name !== 'SecurityError') {
        throw shareErr;
      }
    }
  }

  // 3. Normal file download fallback
  return await downloadBackupNormally(blob, filename);
}

/**
 * "Backup": Creates a compact `.json` file containing, for every photo:
 * file name, edit values, snapshots, rating, flag, and album membership;
 * plus albums, all user presets, and app settings (no image data).
 */
async function backupEditsToJson() {
  if (isBackupOrRestoreRunning) return;
  setBackupActionsDisabled(true);
  try {
    if (pendingAutoSavePromise) {
      try {
        await pendingAutoSavePromise;
      } catch (_) {
        // ignore pending save error
      }
    }

    const [photos, albums] = await Promise.all([
      storageDb.listPhotos(),
      storageDb.listAlbums()
    ]);

    const exportedPhotos = photos.map((photo) => buildExportedPhotoEntry(photo));
    const exportedAlbums = (Array.isArray(albums) ? albums : []).map((album) => ({
      id: album.id,
      name: album.name,
      createdAt: album.createdAt || Date.now()
    }));
    const exportedPresets = buildExportedPresetsPayload();

    const payload = {
      app: 'VSE Photo Editor',
      version: 2,
      appVersion: APP_VERSION,
      backupType: 'metadata',
      exportedAt: new Date().toISOString(),
      photos: exportedPhotos,
      albums: exportedAlbums,
      presets: exportedPresets,
      settings: buildExportedSettingsPayload()
    };

    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json' });
    const filename = buildBackupFilename('json');

    const delivery = await deliverBackupBlob(blob, filename, 'application/json');
    if (delivery && delivery.status === 'cancelled') {
      // User cancelled Save As / Share sheet: do not show an error or update Last backup
      return;
    }

    recordLastBackup('json');

    const photoCountLabel = exportedPhotos.length === 1 ? '1 photo' : `${exportedPhotos.length} photos`;
    const presetCountLabel = exportedPresets.length === 1 ? '1 preset' : `${exportedPresets.length} presets`;
    const verb = delivery && delivery.status === 'shared' ? 'shared' : 'saved';
    showToast(`Backup ${verb} (${photoCountLabel}, ${presetCountLabel})`);
  } catch (err) {
    console.error('Backup failed:', err);
    showErrorToast('Could not create backup', err);
  } finally {
    setBackupActionsDisabled(false);
  }
}

/**
 * "Backup with photos": Builds a ZIP archive in the browser containing
 * `backup.json` and every original photo file, reading and hashing ONE photo
 * at a time so phone memory stays bounded, while showing a progress bar.
 */
async function backupWithPhotosToZip() {
  if (isBackupOrRestoreRunning) return;
  const zipMod = window.VseZipBuilder;
  if (!zipMod || typeof zipMod.createIncrementalZipWriter !== 'function') {
    showErrorToast('ZIP backup is not supported on this browser.');
    return;
  }

  setBackupActionsDisabled(true);
  isBackupOrRestoreRunning = true;
  backupOrRestoreCancelled = false;

  try {
    if (pendingAutoSavePromise) {
      try {
        await pendingAutoSavePromise;
      } catch (_) {
        // ignore pending save error
      }
    }

    const [photoSummaries, albums] = await Promise.all([
      storageDb.listPhotos(),
      storageDb.listAlbums()
    ]);

    if (!photoSummaries || photoSummaries.length === 0) {
      isBackupOrRestoreRunning = false;
      showToast('No photos in Library — use Backup for presets & settings');
      return;
    }

    openBackupProgressModal('Backing Up Photos');
    const total = photoSummaries.length;
    const writer = zipMod.createIncrementalZipWriter();
    const exportedPhotos = [];
    const skippedItems = [];

    for (let i = 0; i < total; i += 1) {
      if (backupOrRestoreCancelled) break;

      const summary = photoSummaries[i];
      const displayName = (summary && summary.name) || `Photo ${i + 1}`;
      updateBackupProgressUI(i + 1, total, displayName, i, 'Packing photo');
      await yieldToUiFrame();

      if (backupOrRestoreCancelled) break;

      try {
        // Load one original photo blob at a time from IndexedDB
        const fullRecord = await storageDb.getPhoto(summary.id);
        if (!fullRecord || !fullRecord.originalBlob) {
          throw new Error('Original photo file is missing');
        }
        const safeLeaf = sanitizeZipLeafFilename(fullRecord.name || displayName, i + 1);
        const rawEntryPath = `photos/${String(i + 1).padStart(4, '0')}_${safeLeaf}`;
        const originalBlob = fullRecord.originalBlob instanceof Blob
          ? fullRecord.originalBlob
          : new Blob([fullRecord.originalBlob]);

        const storedZipPath = await writer.addEntry(rawEntryPath, originalBlob);
        exportedPhotos.push(
          buildExportedPhotoEntry(fullRecord, {
            zipEntry: storedZipPath,
            fileSize: originalBlob.size || fullRecord.originalSize || 0,
            originalFormat: fullRecord.originalFormat || '',
            mimeType: fullRecord.mimeType || originalBlob.type || '',
            cameraWhiteBalance: fullRecord.cameraWhiteBalance || null,
            rawFullWidth: fullRecord.rawFullWidth || 0,
            rawFullHeight: fullRecord.rawFullHeight || 0,
            rawPreviewOnly: Boolean(fullRecord.rawPreviewOnly),
            createdAt: fullRecord.createdAt || Date.now()
          })
        );
      } catch (photoErr) {
        console.warn(`Skipped photo "${displayName}" during ZIP backup:`, photoErr);
        skippedItems.push({
          name: displayName,
          reason: photoErr && photoErr.message ? photoErr.message : 'Read error'
        });
      }

      updateBackupProgressUI(i + 1, total, displayName, i + 1, 'Packing photo');
    }

    if (backupOrRestoreCancelled) {
      isBackupOrRestoreRunning = false;
      closeBackupProgressModal();
      showToast('Backup cancelled');
      return;
    }

    if (exportedPhotos.length === 0) {
      isBackupOrRestoreRunning = false;
      closeBackupProgressModal();
      showErrorToast('No photos could be added to the backup.');
      return;
    }

    if (backupProgressTextEl) {
      backupProgressTextEl.textContent = 'Writing backup archive…';
    }
    if (backupCurrentNameEl) {
      backupCurrentNameEl.textContent = 'backup.json';
    }
    await yieldToUiFrame();

    const exportedAlbums = (Array.isArray(albums) ? albums : []).map((album) => ({
      id: album.id,
      name: album.name,
      createdAt: album.createdAt || Date.now()
    }));
    const exportedPresets = buildExportedPresetsPayload();

    const manifestPayload = {
      app: 'VSE Photo Editor',
      version: 2,
      appVersion: APP_VERSION,
      backupType: 'full',
      exportedAt: new Date().toISOString(),
      photos: exportedPhotos,
      albums: exportedAlbums,
      presets: exportedPresets,
      settings: buildExportedSettingsPayload()
    };

    await writer.addEntry('backup.json', JSON.stringify(manifestPayload, null, 2));
    const zipBlob = writer.finalize();
    const zipFilename = buildBackupFilename('zip');

    if (backupProgressTextEl) {
      backupProgressTextEl.textContent = 'Saving backup file…';
    }
    if (backupCurrentNameEl) {
      backupCurrentNameEl.textContent = zipFilename;
    }
    await yieldToUiFrame();

    const delivery = await deliverBackupBlob(zipBlob, zipFilename, 'application/zip');
    if (delivery && delivery.status === 'cancelled') {
      // User cancelled Save As / Share sheet: close progress without error or updating Last backup
      isBackupOrRestoreRunning = false;
      closeBackupProgressModal();
      return;
    }

    recordLastBackup('zip');

    isBackupOrRestoreRunning = false;
    const savedLabel = exportedPhotos.length === 1 ? '1 photo backed up' : `${exportedPhotos.length} photos backed up`;
    const skippedLabel = skippedItems.length > 0 ? `, ${skippedItems.length} skipped` : '';
    showBackupSummaryModal({
      title: 'Backup Complete',
      subtitle: `${savedLabel}${skippedLabel} (${zipFilename})`,
      extra: `${exportedPresets.length} presets and app settings included.`,
      skippedItems
    });
  } catch (err) {
    console.error('Backup with photos failed:', err);
    isBackupOrRestoreRunning = false;
    closeBackupProgressModal();
    showErrorToast('Could not create photo backup', err);
  } finally {
    isBackupOrRestoreRunning = false;
    backupOrRestoreCancelled = false;
    if (backupProgressCancelBtn) backupProgressCancelBtn.disabled = false;
    setBackupActionsDisabled(false);
  }
}

function applyRestoredAppSettings(rawSettings) {
  if (!rawSettings || typeof rawSettings !== 'object') return false;
  const normFmt = imageFormats
    ? imageFormats.normalizeFormatName(rawSettings.exportFormat)
    : (rawSettings.exportFormat === 'png' ? 'png' : 'jpeg');
  const format = VALID_EXPORT_SETTINGS_FORMATS.has(normFmt)
    ? normFmt
    : appSettings.exportFormat;
  const qualityNum = typeof rawSettings.exportQuality === 'number' && Number.isFinite(rawSettings.exportQuality)
    ? Math.round(rawSettings.exportQuality)
    : appSettings.exportQuality;
  const backupSaveMethod = VALID_BACKUP_SAVE_METHODS.has(rawSettings.backupSaveMethod)
    ? rawSettings.backupSaveMethod
    : (appSettings.backupSaveMethod || DEFAULT_APP_SETTINGS.backupSaveMethod);

  appSettings = {
    exportFormat: format,
    exportQuality: Math.max(50, Math.min(100, qualityNum)),
    removeMetadata:
      typeof rawSettings.removeMetadata === 'boolean'
        ? rawSettings.removeMetadata
        : Boolean(appSettings.removeMetadata),
    showHistogram:
      typeof rawSettings.showHistogram === 'boolean'
        ? rawSettings.showHistogram
        : Boolean(appSettings.showHistogram),
    backupSaveMethod
  };
  batchExportOptions.format = appSettings.exportFormat;
  batchExportOptions.quality = appSettings.exportQuality;
  batchExportOptions.removeMetadata = Boolean(appSettings.removeMetadata);
  persistAppSettings(appSettings);
  syncSettingsUI();
  applyHistogramVisibilityState();
  return true;
}

/**
 * Imports one extracted ZIP backup photo into IndexedDB.
 *
 * Accepts copied in-memory bytes (`originalBuffer` + brand-new `originalBlob`),
 * performs all slow decoding/thumbnail work BEFORE starting the single-photo
 * IndexedDB transaction, and never revokes `decodedTempUrl` until saving finishes.
 */
async function importNewPhotoFromBackupBlob(photoInput, entry, mappedAlbumIds, restoredState, mergedSnapshots) {
  const fileName = String(entry.name || 'Restored Photo').trim() || 'Restored Photo';
  const copied = photoInput && photoInput.buffer instanceof ArrayBuffer
    ? photoInput
    : await copyPhotoSourceToMemory(
        photoInput && photoInput.originalBlob ? photoInput.originalBlob : photoInput,
        {
          mimeType: (photoInput && photoInput.mimeType) || entry.mimeType || '',
          format: entry.originalFormat || '',
          fileName,
          preCopiedBuffer: photoInput && photoInput.originalBuffer
        }
      );

  const memoryBlob = copied.blob;
  const detectedFormat = imageFormats
    ? await imageFormats.detectFormatFromBlob(memoryBlob, fileName)
    : String(entry.originalFormat || '').toLowerCase();
  const resolvedFormat = String(entry.originalFormat || detectedFormat || '').toLowerCase();
  const resolvedMimeType = resolvePhotoMimeType(
    copied.mimeType || entry.mimeType || '',
    resolvedFormat,
    fileName,
    copied.buffer
  );
  const finalOriginalBlob = resolvedMimeType === memoryBlob.type
    ? memoryBlob
    : new Blob([copied.buffer], { type: resolvedMimeType });

  let img = null;
  let decodedTempUrl = null;
  let cameraWhiteBalance = entry.cameraWhiteBalance || null;
  let rawFullWidth = entry.rawFullWidth || 0;
  let rawFullHeight = entry.rawFullHeight || 0;
  let rawPreviewOnly = Boolean(entry.rawPreviewOnly);

  try {
    if (imageFormats && imageFormats.isRawFormat(resolvedFormat)) {
      let embedded = null;
      try {
        embedded = await imageFormats.extractEmbeddedRawPreview(finalOriginalBlob, {
          format: resolvedFormat,
          fileName
        });
      } catch (_) {
        embedded = null;
      }
      if (embedded && embedded.img) {
        img = embedded.img;
        decodedTempUrl = embedded.objectUrl;
      } else {
        try {
          const halfDecoded = await imageFormats.decodeRawHalfResolution(finalOriginalBlob, {
            format: resolvedFormat,
            fileName
          });
          img = halfDecoded.img;
          decodedTempUrl = halfDecoded.objectUrl;
          cameraWhiteBalance = halfDecoded.cameraWhiteBalance || cameraWhiteBalance;
          rawFullWidth = halfDecoded.fullWidth || rawFullWidth;
          rawFullHeight = halfDecoded.fullHeight || rawFullHeight;
        } catch (_) {
          const thumbFallback = await imageFormats.extractLibRawThumbnailFallback(finalOriginalBlob, {
            format: resolvedFormat,
            fileName
          });
          img = thumbFallback.img;
          decodedTempUrl = thumbFallback.objectUrl;
          rawPreviewOnly = true;
        }
      }
    } else {
      img = await decodeForImport(finalOriginalBlob, {
        format: resolvedFormat,
        fileName
      });
      decodedTempUrl = img._tempObjectUrl || null;
    }

    const baseCanvas = document.createElement('canvas');
    const outCanvas = document.createElement('canvas');
    let thumbnailBlob = null;
    const srcW = getSourceWidth(img) || entry.width || 1;
    const srcH = getSourceHeight(img) || entry.height || 1;

    try {
      const longest = Math.max(srcW, srcH) || 1;
      const scale = longest > LIBRARY_THUMB_SIZE ? LIBRARY_THUMB_SIZE / longest : 1;
      const tw = Math.max(1, Math.round(srcW * scale));
      const th = Math.max(1, Math.round(srcH * scale));
      const baseCtx = baseCanvas.getContext('2d');
      if (baseCtx && img) {
        drawResampledStepwise(img, 0, 0, srcW, srcH, tw, th, baseCanvas, baseCtx);
        const previewRef = getTargetPreviewDimension();
        const thumbRadiusScale = Math.max(0.08, Math.max(tw, th) / Math.max(1, previewRef));
        const adjusted = adjustmentEngine.process(
          baseCanvas,
          tw,
          th,
          restoredState,
          { detailRadiusScale: thumbRadiusScale }
        );
        const outCtx = outCanvas.getContext('2d');
        if (outCtx) {
          renderTransformedFrame(adjusted, tw, th, outCanvas, outCtx, true, restoredState);
          thumbnailBlob = await createThumbnailBlob(outCanvas, LIBRARY_THUMB_SIZE);
        }
      }
    } finally {
      baseCanvas.width = 0;
      baseCanvas.height = 0;
      outCanvas.width = 0;
      outCanvas.height = 0;
    }

    let dateTaken = typeof entry.dateTaken === 'number' && entry.dateTaken > 0 ? entry.dateTaken : 0;
    if (!dateTaken && imageFormats && typeof imageFormats.extractExifDateTaken === 'function') {
      try {
        dateTaken = await imageFormats.extractExifDateTaken(finalOriginalBlob);
      } catch (_) {
        dateTaken = 0;
      }
    }

    const now = Date.now();
    const record = {
      id: generateId('photo'),
      name: fileName,
      originalFormat: resolvedFormat,
      mimeType: resolvedMimeType,
      originalSize: copied.size,
      originalBlob: finalOriginalBlob,
      originalBuffer: copied.buffer,
      thumbnailBlob,
      width: srcW,
      height: srcH,
      cameraWhiteBalance,
      rawFullWidth,
      rawFullHeight,
      rawPreviewOnly,
      rating: normalizePhotoRating(entry.rating),
      flag: normalizePhotoFlag(entry.flag),
      albumIds: mappedAlbumIds,
      snapshots: mergedSnapshots,
      dateTaken,
      editState: restoredState,
      hasEdits: doesEditStateHaveEdits(restoredState),
      createdAt: typeof entry.createdAt === 'number' && entry.createdAt > 0 ? entry.createdAt : now,
      updatedAt: typeof entry.updatedAt === 'number' && entry.updatedAt > 0 ? entry.updatedAt : now
    };
    // Save in a short single-photo transaction BEFORE revoking any decoded object URL
    await storageDb.savePhoto(record);
    return record;
  } finally {
    if (img) {
      try {
        img.onload = null;
        img.onerror = null;
        img.src = '';
      } catch (_) {
        // ignore
      }
    }
    if (decodedTempUrl) {
      URL.revokeObjectURL(decodedTempUrl);
    }
  }
}

/**
 * Reads a byte slice `[start, end)` from a File or Blob without loading the
 * entire file into memory.
 */
async function readFileSliceUint8Array(file, start, end) {
  const safeStart = Math.max(0, start);
  const safeEnd = Math.min(file.size, Math.max(safeStart, end));
  const slice = file.slice(safeStart, safeEnd);
  const buf = typeof slice.arrayBuffer === 'function'
    ? await slice.arrayBuffer()
    : await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error('Could not read file bytes.'));
        reader.readAsArrayBuffer(slice);
      });
  return new Uint8Array(buf);
}

function formatBackupByteSize(byteCount) {
  const n = Math.max(0, Number(byteCount) || 0);
  if (n < 1024) {
    return `${n} ${n === 1 ? 'byte' : 'bytes'}`;
  }
  const exact = `${n.toLocaleString()} bytes`;
  if (n < 1024 * 1024) {
    return `${(n / 1024).toFixed(1)} KB (${exact})`;
  }
  return `${(n / (1024 * 1024)).toFixed(2)} MB (${exact})`;
}

function detectBomAndEncoding(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { bomLength: 3, encoding: 'utf-8' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { bomLength: 2, encoding: 'utf-16le' };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { bomLength: 2, encoding: 'utf-16be' };
  }
  return { bomLength: 0, encoding: 'utf-8' };
}

function decodeBytesWithEncoding(bytes, encoding = 'utf-8') {
  if (typeof TextDecoder === 'function') {
    try {
      return new TextDecoder(encoding, { fatal: false }).decode(bytes);
    } catch (_) {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
  }
  if (encoding === 'utf-16le' || encoding === 'utf-16be') {
    let out = '';
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const code = encoding === 'utf-16le'
        ? (bytes[i] | (bytes[i + 1] << 8))
        : ((bytes[i] << 8) | bytes[i + 1]);
      out += String.fromCharCode(code);
    }
    return out;
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  try {
    return decodeURIComponent(escape(out));
  } catch (_) {
    return out;
  }
}

/**
 * Detects backup format strictly from file content bytes (ignoring file name,
 * extension, and MIME type):
 * - First 4 bytes `50 4B 03 04` ("PK\x03\x04") -> `'zip'`
 * - First non-whitespace character after optional UTF-8/UTF-16 BOM is `{` -> `'json'`
 * - Otherwise -> `'unknown'`
 */
async function detectBackupFileType(file) {
  if (!file || typeof file.slice !== 'function') {
    return { kind: 'unknown', encoding: 'utf-8', headerBytes: new Uint8Array(0) };
  }

  const initialChunkSize = Math.min(file.size, 4096);
  const headerBytes = await readFileSliceUint8Array(file, 0, initialChunkSize);

  // 1. Check ZIP magic bytes `50 4B 03 04` ("PK\x03\x04")
  if (
    headerBytes.length >= 4 &&
    headerBytes[0] === 0x50 &&
    headerBytes[1] === 0x4b &&
    headerBytes[2] === 0x03 &&
    headerBytes[3] === 0x04
  ) {
    return { kind: 'zip', encoding: 'utf-8', headerBytes };
  }

  // 2. Check for JSON object starting with `{` after an optional BOM and whitespace
  const { bomLength, encoding } = detectBomAndEncoding(headerBytes);
  const maxInspectBytes = Math.min(file.size, 65536);
  let inspectBytes = headerBytes;
  if (file.size > initialChunkSize) {
    const initialDecoded = decodeBytesWithEncoding(headerBytes.subarray(bomLength), encoding)
      .replace(/^\uFEFF/, '')
      .trimStart();
    if (initialDecoded.length === 0) {
      inspectBytes = await readFileSliceUint8Array(file, 0, maxInspectBytes);
    }
  }

  const decodedText = decodeBytesWithEncoding(inspectBytes.subarray(bomLength), encoding)
    .replace(/^\uFEFF/, '')
    .trimStart();

  if (decodedText.startsWith('{')) {
    return { kind: 'json', encoding, headerBytes };
  }

  return { kind: 'unknown', encoding, headerBytes };
}

function formatHexPreview(bytes, maxBytes = 12) {
  const count = Math.min(bytes.length, maxBytes);
  if (count === 0) return 'none';
  const parts = [];
  for (let i = 0; i < count; i += 1) {
    parts.push(bytes[i].toString(16).toUpperCase().padStart(2, '0'));
  }
  return bytes.length > maxBytes ? `${parts.join(' ')} …` : parts.join(' ');
}

function describeUnknownBackupFile(file, headerBytes) {
  const bytes = headerBytes instanceof Uint8Array ? headerBytes : new Uint8Array(0);
  const fileName = (file && file.name) ? file.name : 'Unnamed file';
  const sizeLabel = formatBackupByteSize(file ? file.size : 0);
  const hexPreview = formatHexPreview(bytes, 12);

  let detectedDesc = 'unrecognized binary data';
  if (!file || file.size === 0 || bytes.length === 0) {
    detectedDesc = 'empty file (0 bytes)';
  } else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    detectedDesc = 'PNG image';
  } else if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    detectedDesc = 'JPEG image';
  } else if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    detectedDesc = 'GIF image';
  } else if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    detectedDesc = 'WebP image';
  } else if (
    bytes.length >= 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
  ) {
    detectedDesc = 'TIFF image';
  } else if (bytes.length >= 4 && bytes[0] === 0x38 && bytes[1] === 0x42 && bytes[2] === 0x50 && bytes[3] === 0x53) {
    detectedDesc = 'Photoshop PSD image';
  } else if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d
  ) {
    detectedDesc = 'PDF document';
  } else if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x05 && bytes[3] === 0x06) {
    detectedDesc = 'empty ZIP archive (no files stored inside)';
  } else if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x07 && bytes[3] === 0x08) {
    detectedDesc = 'split ZIP volume (not a standalone backup archive)';
  } else if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    detectedDesc = 'GZIP archive (not a ZIP backup)';
  } else if (bytes.length >= 4 && bytes[0] === 0x52 && bytes[1] === 0x61 && bytes[2] === 0x72 && bytes[3] === 0x21) {
    detectedDesc = 'RAR archive (not a ZIP backup)';
  } else if (
    bytes.length >= 6 &&
    bytes[0] === 0x37 && bytes[1] === 0x7a && bytes[2] === 0xbc && bytes[3] === 0xaf && bytes[4] === 0x27 && bytes[5] === 0x1c
  ) {
    detectedDesc = '7-Zip archive (not a ZIP backup)';
  } else {
    const { bomLength, encoding } = detectBomAndEncoding(bytes);
    const sampleBytes = bytes.subarray(bomLength, Math.min(bytes.length, 256));
    let printableCount = 0;
    for (let i = 0; i < sampleBytes.length; i += 1) {
      const b = sampleBytes[i];
      if (b === 0x09 || b === 0x0a || b === 0x0d || (b >= 0x20 && b <= 0x7e) || b >= 0x80) {
        printableCount += 1;
      }
    }
    if (sampleBytes.length > 0 && printableCount / sampleBytes.length >= 0.85) {
      const snippet = decodeBytesWithEncoding(sampleBytes, encoding)
        .replace(/^\uFEFF/, '')
        .trimStart()
        .replace(/\s+/g, ' ')
        .slice(0, 36);
      const lowerSnippet = snippet.toLowerCase();
      if (lowerSnippet.startsWith('<!doctype html') || lowerSnippet.startsWith('<html')) {
        detectedDesc = 'HTML web page';
      } else if (lowerSnippet.startsWith('<?xml') || lowerSnippet.startsWith('<svg')) {
        detectedDesc = 'XML / SVG document';
      } else if (snippet.startsWith('[')) {
        detectedDesc = 'JSON array (VSE backups are JSON objects starting with "{")';
      } else if (snippet.length > 0) {
        detectedDesc = `plain text starting with "${snippet}"`;
      } else {
        detectedDesc = 'blank whitespace text';
      }
    }
  }

  return {
    headline: `"${fileName}" is not a VSE ZIP or JSON backup.`,
    detailsText: `Size: ${sizeLabel} • Detected: ${detectedDesc} • First bytes: ${hexPreview}.`,
    expectedHint: 'Expected a ZIP backup starting with 50 4B 03 04 ("PK") or a JSON backup starting with "{".'
  };
}

async function readJsonFileWithEncoding(file, encoding = 'utf-8') {
  const bytes = await readFileSliceUint8Array(file, 0, file.size);
  const { bomLength, encoding: detectedEnc } = detectBomAndEncoding(bytes);
  const activeEncoding = bomLength > 0 ? detectedEnc : (encoding || 'utf-8');
  return decodeBytesWithEncoding(bytes.subarray(bomLength), activeEncoding).replace(/^\uFEFF/, '');
}

/**
 * Extracts plausible photo entries from a damaged ZIP whose `backup.json`
 * is missing or unreadable so the original photos can still be rescued.
 */
function buildRecoveredPhotosFromDamagedZip(zipReader) {
  if (!zipReader || !Array.isArray(zipReader.entries)) return [];
  const recovered = [];
  for (let i = 0; i < zipReader.entries.length; i += 1) {
    const entry = zipReader.entries[i];
    if (!entry || !entry.name) continue;
    const lowerPath = entry.name.toLowerCase();
    if (
      lowerPath.endsWith('/') ||
      lowerPath === 'backup.json' ||
      lowerPath.endsWith('/backup.json') ||
      lowerPath.startsWith('__macosx/') ||
      lowerPath.endsWith('/.ds_store') ||
      lowerPath === '.ds_store' ||
      lowerPath.endsWith('.json')
    ) {
      continue;
    }
    const rawLeaf = entry.name.split('/').pop() || entry.name;
    // Strip the 4-digit index prefix added by `backupWithPhotosToZip` (`photos/0001_IMG.jpg`)
    const restoredName = entry.name.startsWith('photos/')
      ? rawLeaf.replace(/^\d{4}_/, '') || rawLeaf
      : rawLeaf;

    recovered.push({
      name: restoredName,
      zipEntry: entry.name,
      _recoveredRawZipEntry: true
    });
  }
  return recovered;
}

function normalizeZipPathKey(pathStr) {
  return String(pathStr || '').replace(/^\/+/, '').toLowerCase();
}

/**
 * Executes the confirmed restore of a JSON or ZIP backup, processing photos one
 * at a time and presenting a clear summary ("X restored, Y skipped").
 */
async function executeRestoreBackup({
  parsed,
  zipReader,
  zipDamageInfo = null,
  recoveredWithoutManifest = false
}) {
  if (isBackupOrRestoreRunning) return;
  isBackupOrRestoreRunning = true;
  backupOrRestoreCancelled = false;
  setBackupActionsDisabled(true);

  const backupPhotos = Array.isArray(parsed.photos) ? parsed.photos : [];
  const backupAlbums = Array.isArray(parsed.albums) ? parsed.albums : [];
  const backupPresets = Array.isArray(parsed.presets) ? parsed.presets : [];
  const hasSettings = Boolean(parsed.settings && typeof parsed.settings === 'object');

  const showProgress = Boolean(zipReader || backupPhotos.length > 5);
  if (showProgress) {
    openBackupProgressModal('Restoring Backup');
  }

  try {
    if (pendingAutoSavePromise) {
      try {
        await pendingAutoSavePromise;
      } catch (_) {
        // ignore pending save error
      }
    }

    // 1. Restore app settings if present
    let restoredSettings = false;
    if (hasSettings) {
      restoredSettings = applyRestoredAppSettings(parsed.settings);
    }

    // 2. Restore albums first and map backup album IDs to local album IDs
    const albumIdMap = new Map();
    let createdAlbumsCount = 0;
    if (backupAlbums.length > 0) {
      const existingAlbums = await storageDb.listAlbums();
      for (let i = 0; i < backupAlbums.length; i += 1) {
        const rawAlbum = backupAlbums[i];
        if (!rawAlbum || typeof rawAlbum.name !== 'string') continue;
        const cleanName = rawAlbum.name.trim();
        if (!cleanName) continue;
        const matchById = rawAlbum.id ? existingAlbums.find((a) => a.id === rawAlbum.id) : null;
        const matchByName = existingAlbums.find(
          (a) => String(a.name || '').trim().toLowerCase() === cleanName.toLowerCase()
        );
        const existing = matchById || matchByName;
        if (existing) {
          if (rawAlbum.id) albumIdMap.set(rawAlbum.id, existing.id);
        } else {
          const created = await storageDb.createAlbum(
            cleanName,
            typeof rawAlbum.id === 'string' ? rawAlbum.id : undefined,
            typeof rawAlbum.createdAt === 'number' ? rawAlbum.createdAt : undefined
          );
          existingAlbums.push(created);
          if (rawAlbum.id) albumIdMap.set(rawAlbum.id, created.id);
          createdAlbumsCount += 1;
        }
      }
    }

    // Index existing Library photos by exact trimmed name and lowercase name
    const libraryPhotos = await storageDb.listPhotos();
    const exactLibLookup = new Map();
    const lowerLibLookup = new Map();
    libraryPhotos.forEach((p) => {
      const trimmed = String(p.name || '').trim();
      if (!trimmed) return;
      if (!exactLibLookup.has(trimmed)) exactLibLookup.set(trimmed, []);
      exactLibLookup.get(trimmed).push(p);
      const lower = normalizePhotoMatchName(trimmed);
      if (!lowerLibLookup.has(lower)) lowerLibLookup.set(lower, []);
      lowerLibLookup.get(lower).push(p);
    });

    // Helper to check if a photo with the SAME file name AND SAME byte size already exists in Library
    const hasExistingPhotoWithSameNameAndSize = async (photoName, targetByteSize) => {
      const candidates =
        exactLibLookup.get(photoName) || lowerLibLookup.get(normalizePhotoMatchName(photoName)) || [];
      if (candidates.length === 0 || !(targetByteSize > 0)) return false;
      for (let idx = 0; idx < candidates.length; idx += 1) {
        const candidate = candidates[idx];
        let libSize = typeof candidate.originalSize === 'number' ? candidate.originalSize : 0;
        if (!(libSize > 0) && typeof storageDb.getPhotoOriginalSize === 'function') {
          libSize = await storageDb.getPhotoOriginalSize(candidate.id);
          candidate.originalSize = libSize;
        }
        if (libSize > 0 && libSize === targetByteSize) {
          return true;
        }
      }
      return false;
    };

    const registerLibraryPhotoInLookup = (savedRecord) => {
      if (!savedRecord || !savedRecord.name) return;
      const trimmed = String(savedRecord.name).trim();
      if (!trimmed) return;
      if (!exactLibLookup.has(trimmed)) exactLibLookup.set(trimmed, []);
      exactLibLookup.get(trimmed).push(savedRecord);
      const lower = normalizePhotoMatchName(trimmed);
      if (!lowerLibLookup.has(lower)) lowerLibLookup.set(lower, []);
      lowerLibLookup.get(lower).push(savedRecord);
    };

    // Index readable and damaged ZIP entries if restoring a ZIP backup
    const zipEntryByPath = new Map();
    const zipEntryByNameLower = new Map();
    const damagedZipEntryByPath = new Map();
    if (zipReader && Array.isArray(zipReader.entries)) {
      zipReader.entries.forEach((ze) => {
        if (!ze || !ze.name) return;
        zipEntryByPath.set(ze.name, ze);
        zipEntryByPath.set(normalizeZipPathKey(ze.name), ze);
        const leaf = ze.name.split('/').pop() || '';
        if (leaf) {
          const leafLower = leaf.toLowerCase();
          if (!zipEntryByNameLower.has(leafLower)) {
            zipEntryByNameLower.set(leafLower, ze);
          }
        }
      });
    }
    if (zipReader && Array.isArray(zipReader.damagedEntries)) {
      zipReader.damagedEntries.forEach((de) => {
        if (!de || !de.name) return;
        damagedZipEntryByPath.set(de.name, de);
        damagedZipEntryByPath.set(normalizeZipPathKey(de.name), de);
      });
    }

    let restoredCount = 0;
    let skippedCount = 0;
    const skippedItems = [];
    const total = backupPhotos.length;

    for (let i = 0; i < total; i += 1) {
      if (backupOrRestoreCancelled) break;

      const entry = backupPhotos[i];
      const entryName = entry && typeof entry.name === 'string' ? entry.name.trim() : '';
      const displayName = entryName || `Photo ${i + 1}`;
      if (showProgress) {
        updateBackupProgressUI(i + 1, total, displayName, i, 'Restoring photo');
        await yieldToUiFrame();
      }
      if (backupOrRestoreCancelled) break;

      if (!entry || !entryName) {
        skippedCount += 1;
        skippedItems.push({ name: displayName, reason: 'Missing file name in backup' });
        continue;
      }

      const hasMatchedEdits = Boolean(
        !entry._recoveredRawZipEntry && entry.editState && typeof entry.editState === 'object'
      );
      const restoredState = hasMatchedEdits
        ? deserializeEditStateFromBackup(entry.editState)
        : createDefaultEditState();

      const buildMappedAlbumIds = (existingIds) => {
        const merged = new Set(Array.isArray(existingIds) ? existingIds : []);
        if (Array.isArray(entry.albumIds)) {
          entry.albumIds.forEach((aid) => {
            const mapped = albumIdMap.get(aid) || aid;
            if (typeof mapped === 'string' && mapped.trim()) {
              merged.add(mapped.trim());
            }
          });
        }
        return Array.from(merged);
      };

      const mergeSnapshotsForRecord = (existingSnapshots) => {
        const merged = normalizePhotoSnapshotsList(existingSnapshots);
        if (Array.isArray(entry.snapshots)) {
          const seenSnapIds = new Set(merged.map((s) => s.id));
          entry.snapshots.forEach((rawSnap) => {
            if (!rawSnap || typeof rawSnap !== 'object') return;
            const sid = typeof rawSnap.id === 'string' && rawSnap.id.trim()
              ? rawSnap.id.trim()
              : generateId('snap');
            if (seenSnapIds.has(sid)) return;
            seenSnapIds.add(sid);
            merged.push({
              id: sid,
              name: typeof rawSnap.name === 'string' && rawSnap.name.trim() ? rawSnap.name.trim() : 'Snapshot',
              createdAt: typeof rawSnap.createdAt === 'number' && Number.isFinite(rawSnap.createdAt)
                ? rawSnap.createdAt
                : Date.now(),
              editState: deserializeEditStateFromBackup(rawSnap.editState)
            });
          });
        }
        return merged;
      };

      if (zipReader) {
        // ZIP backup: check damaged/missing entry, check name+size duplicate, extract as ArrayBuffer,
        // create brand-new Blob, and save ONE photo per IndexedDB transaction.
        const zipEntryKey = entry.zipEntry ? normalizeZipPathKey(entry.zipEntry) : '';
        const damagedEntryObj =
          (entry.zipEntry && (damagedZipEntryByPath.get(entry.zipEntry) || damagedZipEntryByPath.get(zipEntryKey))) ||
          null;

        if (damagedEntryObj) {
          skippedCount += 1;
          skippedItems.push({
            name: displayName,
            reason: damagedEntryObj.damageReason || 'Damaged or truncated inside ZIP archive'
          });
          continue;
        }

        const zipEntryObj =
          (entry.zipEntry && (zipEntryByPath.get(entry.zipEntry) || zipEntryByPath.get(zipEntryKey))) ||
          zipEntryByNameLower.get(entryName.toLowerCase());

        if (!zipEntryObj) {
          skippedCount += 1;
          skippedItems.push({ name: displayName, reason: 'Photo file missing from ZIP' });
          continue;
        }

        try {
          const knownSize = zipEntryObj.uncompressedSize > 0
            ? zipEntryObj.uncompressedSize
            : (typeof entry.fileSize === 'number' && entry.fileSize > 0 ? entry.fileSize : 0);

          if (knownSize > 0 && await hasExistingPhotoWithSameNameAndSize(entryName, knownSize)) {
            skippedCount += 1;
            skippedItems.push({ name: displayName, reason: 'skipped: already exists' });
            continue;
          }

          // Extract entry directly into memory as an ArrayBuffer (not a file-backed Blob slice)
          const copiedBuffer = typeof zipReader.getEntryArrayBuffer === 'function'
            ? await zipReader.getEntryArrayBuffer(zipEntryObj)
            : await (await zipReader.getEntryBlob(zipEntryObj, entry.mimeType || '')).arrayBuffer();

          if (knownSize <= 0 && await hasExistingPhotoWithSameNameAndSize(entryName, copiedBuffer.byteLength)) {
            skippedCount += 1;
            skippedItems.push({ name: displayName, reason: 'skipped: already exists' });
            continue;
          }

          const mimeType = resolvePhotoMimeType(
            entry.mimeType || '',
            entry.originalFormat || '',
            entryName,
            copiedBuffer
          );
          const originalBlob = new Blob([copiedBuffer], { type: mimeType });
          const mappedAlbums = buildMappedAlbumIds([]);
          const mergedSnapshots = mergeSnapshotsForRecord([]);
          const savedRecord = await importNewPhotoFromBackupBlob(
            {
              originalBlob,
              originalBuffer: copiedBuffer,
              buffer: copiedBuffer,
              blob: originalBlob,
              mimeType,
              size: copiedBuffer.byteLength
            },
            entry,
            mappedAlbums,
            restoredState,
            mergedSnapshots
          );
          registerLibraryPhotoInLookup(savedRecord);
          restoredCount += 1;
        } catch (importErr) {
          console.warn(`Skipped photo "${displayName}" during ZIP restore:`, importErr);
          skippedCount += 1;
          skippedItems.push({
            name: displayName,
            reason: (importErr && importErr.message) ? importErr.message : 'Could not read or save photo'
          });
        }
      } else {
        // JSON backup: apply edits/snapshots/ratings/flags/albums to matching Library photo(s)
        const matchingLibraryRecords =
          exactLibLookup.get(entryName) || lowerLibLookup.get(normalizePhotoMatchName(entryName)) || [];

        if (matchingLibraryRecords.length > 0) {
          for (let k = 0; k < matchingLibraryRecords.length; k += 1) {
            const photoMeta = matchingLibraryRecords[k];
            const nextState = hasMatchedEdits
              ? restoredState
              : mergeWithDefaultEditState(photoMeta.editState);
            const hasEdits = doesEditStateHaveEdits(nextState);
            const mergedSnapshots = mergeSnapshotsForRecord(photoMeta.snapshots);
            const restoredRating = entry.rating !== undefined
              ? normalizePhotoRating(entry.rating)
              : normalizePhotoRating(photoMeta.rating);
            const restoredFlag = entry.flag !== undefined
              ? normalizePhotoFlag(entry.flag)
              : normalizePhotoFlag(photoMeta.flag);
            const restoredAlbumIds = buildMappedAlbumIds(photoMeta.albumIds);
            const restoredDateTaken = photoMeta.dateTaken > 0
              ? photoMeta.dateTaken
              : (typeof entry.dateTaken === 'number' && entry.dateTaken > 0 ? entry.dateTaken : 0);

            let nextThumbBlob = photoMeta.thumbnailBlob || null;
            if (hasMatchedEdits) {
              try {
                const fullRecord = await storageDb.getPhoto(photoMeta.id);
                if (fullRecord && fullRecord.originalBlob) {
                  nextThumbBlob = await regeneratePhotoThumbnailForState(fullRecord, nextState);
                }
              } catch (thumbErr) {
                console.warn('Thumbnail refresh skipped during restore:', thumbErr);
              }
            }

            await storageDb.savePhoto({
              id: photoMeta.id,
              name: photoMeta.name,
              originalFormat: photoMeta.originalFormat || '',
              mimeType: photoMeta.mimeType || '',
              thumbnailBlob: nextThumbBlob,
              width: photoMeta.width,
              height: photoMeta.height,
              cameraWhiteBalance: photoMeta.cameraWhiteBalance || null,
              rawFullWidth: photoMeta.rawFullWidth || 0,
              rawFullHeight: photoMeta.rawFullHeight || 0,
              rawPreviewOnly: Boolean(photoMeta.rawPreviewOnly),
              rating: restoredRating,
              flag: restoredFlag,
              albumIds: restoredAlbumIds,
              snapshots: mergedSnapshots,
              dateTaken: restoredDateTaken,
              editState: nextState,
              hasEdits,
              createdAt: photoMeta.createdAt,
              updatedAt: Date.now()
            });

            if (activePhotoMeta && activePhotoMeta.id === photoMeta.id) {
              activePhotoMeta.rating = restoredRating;
              activePhotoMeta.flag = restoredFlag;
              activePhotoMeta.albumIds = restoredAlbumIds;
              activePhotoMeta.snapshots = mergedSnapshots;
              if (restoredDateTaken > 0) {
                activePhotoMeta.dateTaken = restoredDateTaken;
              }
              renderSnapshotsList();
              if (originalImage && hasMatchedEdits) {
                Object.assign(editState, nextState);
                editState.grading = cloneGradingState(nextState.grading);
                editState.hsl = cloneHslState(nextState.hsl);
                editState.curve = curveUtils.cloneCurves(nextState.curve);
                editState.masks = maskUtils.cloneMasks(nextState.masks);
                editState.spots = spotUtils.cloneSpots(nextState.spots);
                editState.crop = sanitizeCrop(nextState.crop);
                cropSessionBaseline = captureCropBaseline();
                selectedMaskId = editState.masks.length > 0 ? editState.masks[0].id : null;
                pendingDrawMaskId = null;
                selectedSpotIndex = editState.spots.length > 0 ? editState.spots.length - 1 : -1;
                commitHistoryStep('Restored backup');
                syncAllControlsFromEditState();
                renderPreview();
              }
            }
          }
          restoredCount += 1;
        } else {
          // JSON backup: no image data included, so photos not already in Library are skipped
          skippedCount += 1;
          skippedItems.push({ name: displayName, reason: 'Not in Library' });
        }
      }

      if (showProgress) {
        updateBackupProgressUI(i + 1, total, displayName, i + 1, 'Restoring photo');
      }
    }

    // Account for any damaged ZIP entries when backup.json was unavailable (so every unreadable entry is reported)
    if (recoveredWithoutManifest && zipReader && Array.isArray(zipReader.damagedEntries)) {
      zipReader.damagedEntries.forEach((de) => {
        if (!de || !de.name) return;
        const rawLeaf = de.name.split('/').pop() || de.name;
        const cleanName = de.name.startsWith('photos/') ? (rawLeaf.replace(/^\d{4}_/, '') || rawLeaf) : rawLeaf;
        skippedCount += 1;
        skippedItems.push({
          name: cleanName,
          reason: de.damageReason || 'Damaged or truncated inside ZIP archive'
        });
      });
    }

    if (typeof adjustmentEngine.releaseMemory === 'function') {
      adjustmentEngine.releaseMemory();
    }

    // 3. Restore user presets
    let restoredPresetsCount = 0;
    if (!backupOrRestoreCancelled && backupPresets.length > 0) {
      const nextPresets = Array.isArray(userPresets) ? userPresets.map((p) => ({ ...p })) : [];
      backupPresets.forEach((rawPreset) => {
        if (!rawPreset || typeof rawPreset.name !== 'string' || !rawPreset.values || typeof rawPreset.values !== 'object') {
          return;
        }
        const presetName = rawPreset.name.trim();
        if (!presetName) return;

        const hasGrain = Object.prototype.hasOwnProperty.call(rawPreset.values, 'grainAmount');
        const cleanValues = extractAdjustmentValues(mergeWithDefaultEditState(rawPreset.values), {
          includeGrain: hasGrain
        });
        const normalizedName = presetName.toLowerCase();
        const existingIndex = nextPresets.findIndex(
          (p) => (rawPreset.id && p.id === rawPreset.id) || String(p.name || '').trim().toLowerCase() === normalizedName
        );

        const cleanPreset = {
          id: existingIndex >= 0
            ? nextPresets[existingIndex].id
            : (typeof rawPreset.id === 'string' && rawPreset.id ? rawPreset.id : generateId('preset')),
          name: presetName,
          builtIn: false,
          createdAt: rawPreset.createdAt || Date.now(),
          values: cleanValues
        };

        if (existingIndex >= 0) {
          nextPresets[existingIndex] = cleanPreset;
        } else {
          nextPresets.push(cleanPreset);
        }
        restoredPresetsCount += 1;
      });

      if (restoredPresetsCount > 0) {
        userPresets = nextPresets;
        persistUserPresetsToLocalStorage(userPresets);
        if (originalImage) {
          renderPresetCards();
        }
      }
    }

    await refreshLibraryGrid();
    if (originalImage && currentScreen === 'editor') {
      renderPreview();
    }

    isBackupOrRestoreRunning = false;
    const summaryHeadline = `${restoredCount} restored, ${skippedCount} skipped`;
    const extraParts = [];
    if (zipDamageInfo && zipDamageInfo.isDamaged) {
      extraParts.push(
        recoveredWithoutManifest
          ? 'The ZIP file was damaged and backup.json was unreadable, so readable photos were recovered without edits/settings.'
          : 'The ZIP file was damaged; readable items were restored and damaged items were skipped.'
      );
    }
    if (restoredPresetsCount > 0) {
      extraParts.push(restoredPresetsCount === 1 ? '1 preset restored' : `${restoredPresetsCount} presets restored`);
    }
    if (createdAlbumsCount > 0) {
      extraParts.push(createdAlbumsCount === 1 ? '1 album created' : `${createdAlbumsCount} albums created`);
    }
    if (restoredSettings) {
      extraParts.push('App settings restored');
    }

    if (backupOrRestoreCancelled) {
      closeBackupProgressModal();
      showToast(`Restore stopped (${summaryHeadline})`);
    } else if (showProgress || skippedCount > 0 || backupPhotos.length > 0 || (zipDamageInfo && zipDamageInfo.isDamaged)) {
      showBackupSummaryModal({
        title: zipDamageInfo && zipDamageInfo.isDamaged ? 'Partial Restore Complete' : 'Restore Complete',
        subtitle: summaryHeadline,
        extra: extraParts.join(' • '),
        skippedItems
      });
    } else {
      showToast(`Restore complete (${extraParts.join(', ') || summaryHeadline})`);
    }
  } catch (err) {
    console.error('Restore failed:', err);
    isBackupOrRestoreRunning = false;
    closeBackupProgressModal();
    showErrorToast('Could not restore backup', err);
  } finally {
    isBackupOrRestoreRunning = false;
    backupOrRestoreCancelled = false;
    if (backupProgressCancelBtn) backupProgressCancelBtn.disabled = false;
    setBackupActionsDisabled(false);
  }
}

/**
 * Inspects a selected backup file strictly by its byte content (ZIP `50 4B 03 04`
 * or JSON `{` after optional BOM and whitespace), handles damaged ZIP recovery,
 * shows clear diagnostics on unrecognized files, and always asks for confirmation
 * before overwriting or importing data.
 */
async function handleRestoreBackupFileSelected(file) {
  if (!file || isBackupOrRestoreRunning) return;
  setBackupActionsDisabled(true);

  try {
    let parsed = null;
    let zipReader = null;
    let zipDamageInfo = null;
    let recoveredWithoutManifest = false;

    const detected = await detectBackupFileType(file);

    if (detected.kind === 'unknown') {
      const info = describeUnknownBackupFile(file, detected.headerBytes);
      setBackupActionsDisabled(false);
      showBackupSummaryModal({
        title: 'Could Not Open Backup',
        subtitle: info.headline,
        extra: `${info.detailsText} ${info.expectedHint}`,
        skippedItems: []
      });
      return;
    }

    if (detected.kind === 'zip') {
      const zipMod = window.VseZipBuilder;
      if (!zipMod || typeof zipMod.openZipFile !== 'function') {
        throw new Error('ZIP backup reading is not supported on this browser.');
      }
      zipReader = await zipMod.openZipFile(file, { tolerant: true });

      const manifestEntry = zipReader.entries.find((e) => {
        if (!e || !e.name) return false;
        const lower = normalizeZipPathKey(e.name);
        return lower === 'backup.json' || lower.endsWith('/backup.json');
      });
      const damagedManifestEntry = (zipReader.damagedEntries || []).find((e) => {
        if (!e || !e.name) return false;
        const lower = normalizeZipPathKey(e.name);
        return lower === 'backup.json' || lower.endsWith('/backup.json');
      });

      const damageWarnings = Array.isArray(zipReader.warnings) ? [...zipReader.warnings] : [];
      let isZipDamaged = Boolean(zipReader.isDamaged);

      if (manifestEntry) {
        try {
          const manifestBlob = await zipReader.getEntryBlob(manifestEntry, 'application/json');
          const rawManifestText = await readJsonFileWithEncoding(manifestBlob, 'utf-8');
          parsed = JSON.parse(rawManifestText);
        } catch (manifestErr) {
          isZipDamaged = true;
          damageWarnings.push(
            manifestErr && manifestErr.message
              ? `backup.json inside the ZIP could not be read (${manifestErr.message}).`
              : 'backup.json inside the ZIP is corrupted.'
          );
          parsed = null;
        }
      } else if (damagedManifestEntry) {
        isZipDamaged = true;
        damageWarnings.push(
          damagedManifestEntry.damageReason || 'backup.json inside the ZIP is truncated or damaged.'
        );
      } else if (isZipDamaged) {
        damageWarnings.push('backup.json is missing from the damaged ZIP archive.');
      }

      if (!parsed) {
        const recoveredPhotos = isZipDamaged ? buildRecoveredPhotosFromDamagedZip(zipReader) : [];
        if (isZipDamaged && recoveredPhotos.length > 0) {
          // Recover readable photo files even when backup.json at the end of a truncated ZIP is lost
          recoveredWithoutManifest = true;
          parsed = {
            app: 'VSE Photo Editor',
            version: 2,
            backupType: 'recovered',
            photos: recoveredPhotos,
            albums: [],
            presets: []
          };
        } else if (isZipDamaged) {
          const reasonText = damageWarnings.length > 0
            ? damageWarnings.join(' ')
            : 'Archive directory and entries could not be read.';
          setBackupActionsDisabled(false);
          showBackupSummaryModal({
            title: 'Damaged ZIP Backup',
            subtitle: `"${file.name || 'Backup file'}" (${formatBackupByteSize(file.size)}) is damaged and no readable backup data or photos could be recovered.`,
            extra: reasonText,
            skippedItems: (zipReader.damagedEntries || []).map((d) => ({
              name: d.name,
              reason: d.damageReason || 'Corrupted or truncated'
            }))
          });
          return;
        } else {
          throw new Error(
            `ZIP archive "${file.name || 'Backup file'}" (${formatBackupByteSize(file.size)}) contains ${zipReader.entries.length} files, but does not contain backup.json.`
          );
        }
      }

      if (isZipDamaged) {
        zipDamageInfo = {
          isDamaged: true,
          warnings: damageWarnings
        };
      }
    } else {
      // detected.kind === 'json' (starts with '{' after optional BOM and whitespace)
      const rawText = await readJsonFileWithEncoding(file, detected.encoding);
      try {
        parsed = JSON.parse(rawText);
      } catch (jsonErr) {
        setBackupActionsDisabled(false);
        showBackupSummaryModal({
          title: 'Invalid JSON Backup',
          subtitle: `"${file.name || 'Backup file'}" (${formatBackupByteSize(file.size)}) starts with "{" like JSON, but could not be parsed.`,
          extra: `Details: ${jsonErr && jsonErr.message ? jsonErr.message : 'Syntax error or truncated file.'}`,
          skippedItems: []
        });
        return;
      }
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (!Array.isArray(parsed.photos) && !Array.isArray(parsed.presets) && !Array.isArray(parsed.albums) && !parsed.settings)
    ) {
      throw new Error('This file does not contain VSE Photo Editor backup data (missing photos, presets, albums, or settings).');
    }

    const backupPhotos = Array.isArray(parsed.photos) ? parsed.photos : [];
    const backupPresets = Array.isArray(parsed.presets) ? parsed.presets : [];
    const backupAlbums = Array.isArray(parsed.albums) ? parsed.albums : [];
    const hasSettings = Boolean(parsed.settings && typeof parsed.settings === 'object');

    // Analyze how many existing Library photos match before asking confirmation
    const libraryPhotos = await storageDb.listPhotos();
    const libByLowerName = new Map();
    libraryPhotos.forEach((p) => {
      const lower = normalizePhotoMatchName(p.name);
      if (!lower) return;
      if (!libByLowerName.has(lower)) libByLowerName.set(lower, []);
      libByLowerName.get(lower).push(p);
    });

    const zipEntryByPathConfirm = new Map();
    const zipEntryByLeafConfirm = new Map();
    if (zipReader && Array.isArray(zipReader.entries)) {
      zipReader.entries.forEach((ze) => {
        if (!ze || !ze.name) return;
        zipEntryByPathConfirm.set(normalizeZipPathKey(ze.name), ze);
        const leaf = (ze.name.split('/').pop() || '').toLowerCase();
        if (leaf && !zipEntryByLeafConfirm.has(leaf)) {
          zipEntryByLeafConfirm.set(leaf, ze);
        }
      });
    }

    let matchingCount = 0;
    let newOrUnmatchedCount = 0;
    for (let i = 0; i < backupPhotos.length; i += 1) {
      const entry = backupPhotos[i];
      const name = entry && typeof entry.name === 'string' ? entry.name.trim() : '';
      if (!name) {
        newOrUnmatchedCount += 1;
        continue;
      }
      const lower = normalizePhotoMatchName(name);
      const nameCandidates = libByLowerName.get(lower) || [];

      if (zipReader) {
        // For ZIP backups, treat as "already exists" ONLY when both file name AND size match
        const ze =
          (entry.zipEntry && zipEntryByPathConfirm.get(normalizeZipPathKey(entry.zipEntry))) ||
          zipEntryByLeafConfirm.get(lower);
        const entrySize = (ze && ze.uncompressedSize > 0)
          ? ze.uncompressedSize
          : (typeof entry.fileSize === 'number' && entry.fileSize > 0 ? entry.fileSize : 0);

        let sameNameAndSize = false;
        if (nameCandidates.length > 0 && entrySize > 0) {
          for (let c = 0; c < nameCandidates.length; c += 1) {
            const cand = nameCandidates[c];
            let candSize = typeof cand.originalSize === 'number' ? cand.originalSize : 0;
            if (!(candSize > 0) && typeof storageDb.getPhotoOriginalSize === 'function') {
              candSize = await storageDb.getPhotoOriginalSize(cand.id);
              cand.originalSize = candSize;
            }
            if (candSize > 0 && candSize === entrySize) {
              sameNameAndSize = true;
              break;
            }
          }
        }
        if (sameNameAndSize) {
          matchingCount += 1;
        } else {
          newOrUnmatchedCount += 1;
        }
      } else {
        if (nameCandidates.length > 0) {
          matchingCount += 1;
        } else {
          newOrUnmatchedCount += 1;
        }
      }
    }

    const summaryDetails = [];
    if (zipReader) {
      if (newOrUnmatchedCount > 0) {
        summaryDetails.push(
          recoveredWithoutManifest
            ? `recover ${newOrUnmatchedCount} readable ${newOrUnmatchedCount === 1 ? 'photo' : 'photos'} into your Library`
            : `import ${newOrUnmatchedCount} ${newOrUnmatchedCount === 1 ? 'photo' : 'photos'}`
        );
      }
      if (matchingCount > 0) {
        summaryDetails.push(`skip ${matchingCount} already in Library (same file name and size)`);
      }
    } else {
      if (matchingCount > 0) {
        summaryDetails.push(`overwrite edits, snapshots, ratings, flags, and albums on ${matchingCount} matching ${matchingCount === 1 ? 'photo' : 'photos'}`);
      }
      if (newOrUnmatchedCount > 0) {
        summaryDetails.push(`skip ${newOrUnmatchedCount} ${newOrUnmatchedCount === 1 ? 'photo' : 'photos'} not in Library`);
      }
    }
    if (backupPresets.length > 0) {
      summaryDetails.push(`${backupPresets.length} ${backupPresets.length === 1 ? 'preset' : 'presets'}`);
    }
    if (backupAlbums.length > 0) {
      summaryDetails.push(`${backupAlbums.length} ${backupAlbums.length === 1 ? 'album' : 'albums'}`);
    }
    if (hasSettings) {
      summaryDetails.push('app settings');
    }

    const damagedWarningPrefix = zipDamageInfo && zipDamageInfo.isDamaged
      ? (recoveredWithoutManifest
        ? `Warning: This ZIP file is damaged and backup.json could not be read (${zipDamageInfo.warnings.slice(0, 2).join(' ')}). Edits, presets, albums, and settings cannot be restored, but readable photos can still be recovered. `
        : `Warning: This ZIP file appears damaged (${zipDamageInfo.warnings.slice(0, 2).join(' ')}). Whatever can be read will be restored and damaged items will be skipped. `)
      : '';

    const baseMessage = summaryDetails.length > 0
      ? `This will ${summaryDetails.join(', ')}. ${recoveredWithoutManifest ? '' : 'Existing edits, matching presets, and settings may be overwritten. '}Continue?`
      : 'This backup will be applied to your VSE Photo Editor Library and settings. Continue?';

    const confirmMessage = `${damagedWarningPrefix}${baseMessage}`;

    setBackupActionsDisabled(false);
    openConfirmModal(
      zipDamageInfo && zipDamageInfo.isDamaged
        ? 'Damaged ZIP — Restore Readable Data?'
        : (zipReader ? 'Restore Full Backup?' : 'Restore Backup?'),
      confirmMessage,
      () => {
        executeRestoreBackup({
          parsed,
          zipReader,
          zipDamageInfo,
          recoveredWithoutManifest
        });
      },
      { confirmText: 'Restore', isDanger: true }
    );
  } catch (err) {
    console.error('Could not open backup file:', err);
    showErrorToast('Could not open backup file', err);
    setBackupActionsDisabled(false);
  } finally {
    if (restoreBackupInputEl) restoreBackupInputEl.value = '';
  }
}

// Settings Event Bindings
if (librarySettingsBtn) {
  librarySettingsBtn.addEventListener('click', openSettingsModal);
}
if (menuSettingsBtn) {
  menuSettingsBtn.addEventListener('click', openSettingsModal);
}
if (settingsCloseBtn) {
  settingsCloseBtn.addEventListener('click', closeSettingsModal);
}
if (settingsModalEl) {
  settingsModalEl.addEventListener('click', (event) => {
    if (event.target === settingsModalEl) {
      closeSettingsModal();
    }
  });
}
settingsFormatButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const fmt = btn.dataset.settingsFormat;
    if (!fmt || !VALID_EXPORT_SETTINGS_FORMATS.has(fmt)) return;
    appSettings.exportFormat = fmt;
    batchExportOptions.format = fmt;
    persistAppSettings(appSettings);
    syncSettingsUI();
  });
});
if (settingsRemoveMetadataToggle) {
  settingsRemoveMetadataToggle.addEventListener('click', () => {
    appSettings.removeMetadata = !appSettings.removeMetadata;
    batchExportOptions.removeMetadata = Boolean(appSettings.removeMetadata);
    persistAppSettings(appSettings);
    syncSettingsUI();
  });
}
if (settingsHistogramToggle) {
  settingsHistogramToggle.addEventListener('click', () => {
    appSettings.showHistogram = !appSettings.showHistogram;
    if (appSettings.showHistogram) {
      isHistogramCollapsed = false;
    } else {
      showShadowClipping = false;
      showHighlightClipping = false;
    }
    persistAppSettings(appSettings);
    syncSettingsUI();
    applyHistogramVisibilityState();
  });
}
if (settingsQualitySliderEl) {
  settingsQualitySliderEl.addEventListener('input', () => {
    appSettings.exportQuality = Math.max(50, Math.min(100, Number(settingsQualitySliderEl.value) || 92));
    if (settingsQualityValueEl) {
      settingsQualityValueEl.textContent = `${appSettings.exportQuality}%`;
    }
  });
  settingsQualitySliderEl.addEventListener('change', () => {
    batchExportOptions.quality = appSettings.exportQuality;
    persistAppSettings(appSettings);
  });
}
settingsBackupMethodButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const method = btn.dataset.backupSaveMethod;
    if (!method || !VALID_BACKUP_SAVE_METHODS.has(method)) return;
    if (!getSupportedBackupSaveMethods().has(method)) return;
    appSettings.backupSaveMethod = method;
    persistAppSettings(appSettings);
    syncSettingsUI();
  });
});
if (settingsBackupEditsBtn) {
  settingsBackupEditsBtn.addEventListener('click', backupEditsToJson);
}
if (settingsBackupPhotosBtn) {
  settingsBackupPhotosBtn.addEventListener('click', backupWithPhotosToZip);
}
if (settingsRestoreEditsBtn && restoreBackupInputEl) {
  settingsRestoreEditsBtn.addEventListener('click', () => {
    restoreBackupInputEl.value = '';
    if (
      window.AndroidPhotoBridge &&
      typeof window.AndroidPhotoBridge.setNextFileChooserAllowAny === 'function'
    ) {
      window.AndroidPhotoBridge.setNextFileChooserAllowAny(true);
    }
    restoreBackupInputEl.click();
  });
  restoreBackupInputEl.addEventListener('change', (event) => {
    const file = event.target && event.target.files ? event.target.files[0] : null;
    if (file) {
      handleRestoreBackupFileSelected(file);
    }
  });
}
if (backupProgressCancelBtn) {
  backupProgressCancelBtn.addEventListener('click', () => {
    backupOrRestoreCancelled = true;
    if (backupProgressTextEl) {
      backupProgressTextEl.textContent = 'Cancelling…';
    }
    backupProgressCancelBtn.disabled = true;
  });
}
if (backupSummaryCloseBtn) {
  backupSummaryCloseBtn.addEventListener('click', closeBackupProgressModal);
}
if (backupProgressModalEl) {
  backupProgressModalEl.addEventListener('click', (event) => {
    if (event.target === backupProgressModalEl && !isBackupOrRestoreRunning) {
      closeBackupProgressModal();
    }
  });
}
if (libraryReminderBackupBtn) {
  libraryReminderBackupBtn.addEventListener('click', openSettingsModal);
}
if (libraryReminderDismissBtn) {
  libraryReminderDismissBtn.addEventListener('click', () => {
    isBackupReminderDismissed = true;
    syncBackupStatusAndReminderUI(totalLibraryPhotoCount);
  });
}
if (settingsClearDataBtn) {
  settingsClearDataBtn.addEventListener('click', () => {
    openConfirmModal(
      'Clear All Data?',
      'This permanently deletes all saved photos, edits, custom presets, and resets settings.',
      () => clearAllAppData(),
      { confirmText: 'Clear all', isDanger: true }
    );
  });
}

// Onboarding Event Bindings
if (onboardingDismissBtn) {
  onboardingDismissBtn.addEventListener('click', dismissFirstTimeOnboarding);
}
if (onboardingModalEl) {
  onboardingModalEl.addEventListener('click', (event) => {
    if (event.target === onboardingModalEl) {
      dismissFirstTimeOnboarding();
    }
  });
}

// ============================================================================
// 20. Live RGB + Luminance Histogram & Clipping Warnings (Blue Shadows / Red Highlights)
// ============================================================================

/**
 * Cancels any pending histogram animation-frame callback or drag throttle timer.
 */
function cancelScheduledHistogramUpdates() {
  if (histogramRafId !== null) {
    cancelAnimationFrame(histogramRafId);
    histogramRafId = null;
  }
  if (histogramThrottleTimerId !== null) {
    clearTimeout(histogramThrottleTimerId);
    histogramThrottleTimerId = null;
  }
  histogramForceNextImmediate = false;
}

/**
 * Aligns `#clipping-overlay-canvas` pixel-for-pixel over `#editor-canvas`.
 */
function alignClippingOverlayToEditorCanvas() {
  if (!clippingOverlayCanvas || !editorCanvas) return;
  const dispRect = getDisplayedCanvasRect();
  if (!dispRect.width || !dispRect.height) return;
  if (zoomMode === 'fit') {
    clippingOverlayCanvas.style.left = `${editorCanvas.offsetLeft}px`;
    clippingOverlayCanvas.style.top = `${editorCanvas.offsetTop}px`;
    clippingOverlayCanvas.style.width = `${dispRect.width}px`;
    clippingOverlayCanvas.style.height = `${dispRect.height}px`;
    clippingOverlayCanvas.style.transform = editorCanvas.style.transform || '';
  } else {
    clippingOverlayCanvas.style.left = `${(dispRect.wrapW - dispRect.width) * 0.5}px`;
    clippingOverlayCanvas.style.top = `${(dispRect.wrapH - dispRect.height) * 0.5}px`;
    clippingOverlayCanvas.style.width = `${dispRect.width}px`;
    clippingOverlayCanvas.style.height = `${dispRect.height}px`;
    clippingOverlayCanvas.style.transform = editorCanvas.style.transform || '';
  }
}

function hideClippingOverlay() {
  if (!clippingOverlayCanvas) return;
  clippingOverlayCanvas.classList.add('is-hidden');
}

function clearHistogramCanvas() {
  hasShadowClipping = false;
  hasHighlightClipping = false;
  syncClippingIndicatorButtons();
  if (!histogramCanvas || !histogramCtx) return;
  histogramCtx.clearRect(0, 0, histogramCanvas.width, histogramCanvas.height);
}

/**
 * Updates shadow (top-left) and highlight (top-right) clipping triangle states.
 */
function syncClippingIndicatorButtons() {
  if (histShadowClipBtn) {
    histShadowClipBtn.classList.toggle('has-clipped', Boolean(hasShadowClipping));
    histShadowClipBtn.classList.toggle('is-active', Boolean(showShadowClipping));
    histShadowClipBtn.setAttribute('aria-pressed', String(Boolean(showShadowClipping)));
  }
  if (histHighlightClipBtn) {
    histHighlightClipBtn.classList.toggle('has-clipped', Boolean(hasHighlightClipping));
    histHighlightClipBtn.classList.toggle('is-active', Boolean(showHighlightClipping));
    histHighlightClipBtn.setAttribute('aria-pressed', String(Boolean(showHighlightClipping)));
  }
  if (histMiniShadowDotEl) {
    histMiniShadowDotEl.classList.toggle('is-hidden', !hasShadowClipping && !showShadowClipping);
  }
  if (histMiniHighlightDotEl) {
    histMiniHighlightDotEl.classList.toggle('is-hidden', !hasHighlightClipping && !showHighlightClipping);
  }
}

/**
 * Applies Settings default show/hide and local collapse state to `#histogram-dock`.
 */
function applyHistogramVisibilityState() {
  const dockEnabled = Boolean(appSettings.showHistogram);
  if (histogramDockEl) {
    histogramDockEl.classList.toggle('is-hidden', !dockEnabled);
    histogramDockEl.classList.toggle('is-collapsed', isHistogramCollapsed);
  }
  if (histogramToggleBtn) {
    histogramToggleBtn.setAttribute('aria-expanded', String(dockEnabled && !isHistogramCollapsed));
  }

  if (!dockEnabled) {
    cancelScheduledHistogramUpdates();
    hideClippingOverlay();
  } else if (originalImage && (!isHistogramCollapsed || showShadowClipping || showHighlightClipping)) {
    scheduleHistogramUpdate({ immediate: true });
  }

  if (originalImage) {
    requestAnimationFrame(syncActiveOverlayOnViewportChange);
  }
}

function toggleHistogramCollapsed() {
  if (!appSettings.showHistogram) return;
  isHistogramCollapsed = !isHistogramCollapsed;
  applyHistogramVisibilityState();
}

/**
 * Returns the source rectangle inside `editorCanvas` representing the edited
 * image (inside the Crop tab, restricts sampling to the active crop box).
 */
function getHistogramSourceRegion() {
  const cw = editorCanvas ? editorCanvas.width : 0;
  const ch = editorCanvas ? editorCanvas.height : 0;
  if (!cw || !ch) return { sx: 0, sy: 0, sw: 0, sh: 0 };

  if (activeTab === 'crop' && !isComparingOriginal && editState && editState.crop) {
    const sx = Math.max(0, Math.min(cw - 1, Math.floor((editState.crop.x || 0) * cw)));
    const sy = Math.max(0, Math.min(ch - 1, Math.floor((editState.crop.y || 0) * ch)));
    const sw = Math.max(1, Math.min(cw - sx, Math.round((editState.crop.width || 1) * cw)));
    const sh = Math.max(1, Math.min(ch - sy, Math.round((editState.crop.height || 1) * ch)));
    return { sx, sy, sw, sh };
  }
  return { sx: 0, sy: 0, sw: cw, sh: ch };
}

/**
 * Samples the current edited preview canvas down to <= 256px long edge and
 * accumulates 256-bin Red, Green, Blue, and BT.709 Luminance counts plus
 * shadow/highlight clipping flags.
 */
function computeHistogramFromPreview() {
  if (!editorCanvas || !histSampleCtx) return false;
  const { sx, sy, sw, sh } = getHistogramSourceRegion();
  if (!sw || !sh) return false;

  const longest = Math.max(sw, sh);
  const scale = longest > HISTOGRAM_SAMPLE_MAX_EDGE ? HISTOGRAM_SAMPLE_MAX_EDGE / longest : 1;
  const sampleW = Math.max(1, Math.round(sw * scale));
  const sampleH = Math.max(1, Math.round(sh * scale));

  if (histSampleCanvas.width !== sampleW || histSampleCanvas.height !== sampleH) {
    histSampleCanvas.width = sampleW;
    histSampleCanvas.height = sampleH;
  }

  // Nearest-neighbor keeps pure clipped 0/255 values intact and is fast on phones
  histSampleCtx.imageSmoothingEnabled = false;
  histSampleCtx.clearRect(0, 0, sampleW, sampleH);
  histSampleCtx.drawImage(editorCanvas, sx, sy, sw, sh, 0, 0, sampleW, sampleH);

  const imgData = histSampleCtx.getImageData(0, 0, sampleW, sampleH);
  const data = imgData.data;

  histRBins.fill(0);
  histGBins.fill(0);
  histBBins.fill(0);
  histLBins.fill(0);

  let shadowClips = 0;
  let highlightClips = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = (54 * r + 183 * g + 19 * b + 128) >> 8;

    histRBins[r] += 1;
    histGBins[g] += 1;
    histBBins[b] += 1;
    histLBins[lum] += 1;

    if (r <= 1 && g <= 1 && b <= 1) shadowClips += 1;
    if (r >= 254 && g >= 254 && b >= 254) highlightClips += 1;
  }

  hasShadowClipping = shadowClips > 0;
  hasHighlightClipping = highlightClips > 0;
  return true;
}

/**
 * Draws a single normalized channel polygon (and crisp top curve) onto `histogramCtx`.
 */
function drawHistogramChannelArea(bins, peak, width, height, fillStyle, strokeStyle) {
  // Light 3-tap smoothing on interior bins so curves look continuous without erasing spikes
  histSmoothBuf[0] = bins[0];
  histSmoothBuf[255] = bins[255];
  for (let i = 1; i < 255; i += 1) {
    histSmoothBuf[i] = 0.25 * bins[i - 1] + 0.5 * bins[i] + 0.25 * bins[i + 1];
  }

  const maxH = Math.max(4, height - 4);
  histogramCtx.beginPath();
  histogramCtx.moveTo(0, height);
  for (let i = 0; i < 256; i += 1) {
    const x = (i / 255) * width;
    const norm = Math.min(1, histSmoothBuf[i] / peak);
    const y = height - norm * maxH;
    histogramCtx.lineTo(x, y);
  }
  histogramCtx.lineTo(width, height);
  histogramCtx.closePath();
  histogramCtx.fillStyle = fillStyle;
  histogramCtx.fill();

  // Crisp upper contour
  histogramCtx.beginPath();
  for (let i = 0; i < 256; i += 1) {
    const x = (i / 255) * width;
    const norm = Math.min(1, histSmoothBuf[i] / peak);
    const y = height - norm * maxH;
    if (i === 0) histogramCtx.moveTo(x, y);
    else histogramCtx.lineTo(x, y);
  }
  histogramCtx.strokeStyle = strokeStyle;
  histogramCtx.lineWidth = 1;
  histogramCtx.stroke();
}

/**
 * Renders gray Luminance behind semi-transparent overlapping Red, Green, and Blue areas.
 */
function drawHistogramGraph() {
  if (!histogramCanvas || !histogramCtx || !originalImage || isHistogramCollapsed || !appSettings.showHistogram) {
    return;
  }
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

  // Subtle darkroom grid guides at 25%, 50%, 75%
  histogramCtx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  histogramCtx.lineWidth = 1;
  for (let q = 1; q <= 3; q += 1) {
    const gx = Math.round((rectW * q) / 4) + 0.5;
    histogramCtx.beginPath();
    histogramCtx.moveTo(gx, 0);
    histogramCtx.lineTo(gx, rectH);
    histogramCtx.stroke();
  }

  // Normalize peak using interior bins (2..253) so clipped 0/255 edges don't flatten midtones
  let peak = 0;
  for (let i = 2; i <= 253; i += 1) {
    if (histLBins[i] > peak) peak = histLBins[i];
    if (histRBins[i] > peak) peak = histRBins[i];
    if (histGBins[i] > peak) peak = histGBins[i];
    if (histBBins[i] > peak) peak = histBBins[i];
  }
  if (peak <= 0) {
    for (let i = 0; i < 256; i += 1) {
      if (histLBins[i] > peak) peak = histLBins[i];
      if (histRBins[i] > peak) peak = histRBins[i];
      if (histGBins[i] > peak) peak = histGBins[i];
      if (histBBins[i] > peak) peak = histBBins[i];
    }
  }
  if (peak <= 0) {
    histogramCtx.restore();
    return;
  }

  // 1. Gray Luminance area behind RGB channels
  histogramCtx.globalCompositeOperation = 'source-over';
  drawHistogramChannelArea(
    histLBins,
    peak,
    rectW,
    rectH,
    'rgba(148, 163, 184, 0.36)',
    'rgba(226, 232, 240, 0.48)'
  );

  // 2. Semi-transparent overlapping Red, Green, and Blue areas
  histogramCtx.globalCompositeOperation = 'screen';
  drawHistogramChannelArea(
    histRBins,
    peak,
    rectW,
    rectH,
    'rgba(239, 68, 68, 0.48)',
    'rgba(248, 113, 113, 0.8)'
  );
  drawHistogramChannelArea(
    histGBins,
    peak,
    rectW,
    rectH,
    'rgba(34, 197, 94, 0.48)',
    'rgba(74, 222, 128, 0.8)'
  );
  drawHistogramChannelArea(
    histBBins,
    peak,
    rectW,
    rectH,
    'rgba(59, 130, 246, 0.52)',
    'rgba(96, 165, 250, 0.85)'
  );

  histogramCtx.globalCompositeOperation = 'source-over';
  histogramCtx.restore();
}

/**
 * Draws the blue (shadow) and red (highlight) clipping warning overlay onto
 * `#clipping-overlay-canvas` aligned directly above `#editor-canvas`.
 */
function updateClippingOverlay() {
  if (
    !clippingOverlayCanvas ||
    !clippingOverlayCtx ||
    !clipWorkCtx ||
    !originalImage ||
    isComparingOriginal ||
    (!showShadowClipping && !showHighlightClipping) ||
    !editorCanvas ||
    !editorCanvas.width ||
    !editorCanvas.height
  ) {
    hideClippingOverlay();
    return;
  }

  const cw = editorCanvas.width;
  const ch = editorCanvas.height;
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
      // Blue overlay for clipped shadows
      out[i] = 59;
      out[i + 1] = 130;
      out[i + 2] = 246;
      out[i + 3] = 215;
    } else if (showHighlightClipping && r >= 254 && g >= 254 && b >= 254) {
      // Red overlay for clipped highlights
      out[i] = 239;
      out[i + 1] = 68;
      out[i + 2] = 68;
      out[i + 3] = 215;
    }
  }

  clippingOverlayCtx.putImageData(outImg, 0, 0);
  clippingOverlayCanvas.classList.remove('is-hidden');
  alignClippingOverlayToEditorCanvas();
}

function runHistogramAndClippingUpdate() {
  if (!originalImage || !editorCanvas || !editorCanvas.width || !editorCanvas.height) {
    clearHistogramCanvas();
    hideClippingOverlay();
    return;
  }

  if (appSettings.showHistogram && !isHistogramCollapsed) {
    if (computeHistogramFromPreview()) {
      syncClippingIndicatorButtons();
      drawHistogramGraph();
    }
  } else if (showShadowClipping || showHighlightClipping) {
    // Still keep mini dots/clipping overlay current if clipping display is enabled
    syncClippingIndicatorButtons();
  }

  updateClippingOverlay();
}

/**
 * Schedules a histogram + clipping update at most once per animation frame.
 * During rapid slider/pointer dragging (`immediate: false`), updates are throttled
 * to every 100 ms so mid-range phones stay responsive; releasing triggers an immediate update.
 */
function scheduleHistogramUpdate(options = {}) {
  const immediate = Boolean(options.immediate);
  if (!originalImage || !editorCanvas || !editorCanvas.width || !editorCanvas.height) {
    clearHistogramCanvas();
    hideClippingOverlay();
    return;
  }

  const dockVisible = Boolean(appSettings.showHistogram) && !isHistogramCollapsed;
  const overlayActive = !isComparingOriginal && (showShadowClipping || showHighlightClipping);
  if (!dockVisible && !overlayActive) {
    return;
  }

  const enqueueRaf = () => {
    if (histogramThrottleTimerId !== null) {
      clearTimeout(histogramThrottleTimerId);
      histogramThrottleTimerId = null;
    }
    if (histogramRafId !== null) return;
    histogramRafId = requestAnimationFrame(() => {
      histogramRafId = null;
      lastHistogramRunAt = performance.now();
      histogramForceNextImmediate = false;
      runHistogramAndClippingUpdate();
    });
  };

  if (immediate || histogramForceNextImmediate) {
    histogramForceNextImmediate = true;
    enqueueRaf();
    return;
  }

  const elapsed = performance.now() - lastHistogramRunAt;
  if (elapsed >= HISTOGRAM_DRAG_THROTTLE_MS) {
    enqueueRaf();
  } else if (histogramThrottleTimerId === null) {
    histogramThrottleTimerId = setTimeout(() => {
      histogramThrottleTimerId = null;
      enqueueRaf();
    }, Math.max(0, HISTOGRAM_DRAG_THROTTLE_MS - elapsed));
  }
}

if (histogramToggleBtn) {
  histogramToggleBtn.addEventListener('click', toggleHistogramCollapsed);
}
if (histogramCanvas) {
  histogramCanvas.addEventListener('click', toggleHistogramCollapsed);
}
if (histShadowClipBtn) {
  histShadowClipBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!originalImage) return;
    showShadowClipping = !showShadowClipping;
    syncClippingIndicatorButtons();
    updateClippingOverlay();
  });
}
if (histHighlightClipBtn) {
  histHighlightClipBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!originalImage) return;
    showHighlightClipping = !showHighlightClipping;
    syncClippingIndicatorButtons();
    updateClippingOverlay();
  });
}

// ============================================================================
// 22. Auto Tone Analyzer & White Balance Eyedropper / Presets
// ============================================================================

/**
 * Renders the untouched downscaled source through active Crop/Rotation/Straighten
 * onto a small (~256px) analysis canvas and returns its RGBA pixel buffer.
 */
function sampleNeutralFramedPixels(maxEdge = 256, stateForRender = null) {
  if (!originalImage || !previewSourceCanvas.width || !previewSourceCanvas.height) {
    return null;
  }
  const srcW = previewSourceCanvas.width;
  const srcH = previewSourceCanvas.height;
  const sourceCanvas = stateForRender
    ? adjustmentEngine.process(previewSourceCanvas, srcW, srcH, stateForRender)
    : previewSourceCanvas;

  const framedCanvas = document.createElement('canvas');
  const framedCtx = framedCanvas.getContext('2d');
  const sampleCanvas = document.createElement('canvas');
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!framedCtx || !sampleCtx) return null;

  try {
    renderTransformedFrame(sourceCanvas, srcW, srcH, framedCanvas, framedCtx, true, editState);
    const fw = Math.max(1, framedCanvas.width);
    const fh = Math.max(1, framedCanvas.height);
    const longest = Math.max(fw, fh);
    const scale = longest > maxEdge ? maxEdge / longest : 1;
    const sw = Math.max(1, Math.round(fw * scale));
    const sh = Math.max(1, Math.round(fh * scale));

    sampleCanvas.width = sw;
    sampleCanvas.height = sh;
    sampleCtx.imageSmoothingEnabled = true;
    sampleCtx.imageSmoothingQuality = 'medium';
    sampleCtx.drawImage(framedCanvas, 0, 0, sw, sh);

    return {
      width: sw,
      height: sh,
      data: sampleCtx.getImageData(0, 0, sw, sh).data
    };
  } finally {
    framedCanvas.width = 0;
    framedCanvas.height = 0;
    sampleCanvas.width = 0;
    sampleCanvas.height = 0;
  }
}

function getBinPercentile(bins, total, fraction) {
  const target = Math.max(0, Math.min(total - 1, Math.floor(total * fraction)));
  let acc = 0;
  for (let i = 0; i < 256; i += 1) {
    acc += bins[i];
    if (acc > target) return i / 255;
  }
  return 1;
}

/**
 * Analyzes the photo's downscaled luminance histogram and saturation spread to
 * compute natural, non-extreme Light (Exposure, Contrast, Highlights, Shadows,
 * Whites, Blacks) and Vibrance values. Never runs automatically on import.
 */
function computeAutoToneAdjustments() {
  const sample = sampleNeutralFramedPixels(256, null);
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
  const p50 = getBinPercentile(lumBins, total, 0.50);
  const rawP95 = getBinPercentile(lumBins, total, 0.95);
  let rawHiClipCount = 0;
  for (let i = 244; i < 256; i += 1) {
    rawHiClipCount += lumBins[i];
  }
  const rawHiClipFrac = rawHiClipCount / total;

  // 1. Exposure: gently center midtone brightness without clipping extremes
  const weightedCenter = 0.62 * meanLum + 0.38 * p50;
  const rawEv = Math.log2(0.46 / Math.max(0.08, weightedCenter));
  const exposure = Math.max(-42, Math.min(42, Math.round(rawEv * 0.55 * 50)));

  // Simulate post-exposure histogram bins so Highlights/Shadows/Whites/Blacks coordinate smoothly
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
  const eP10 = getBinPercentile(postBins, total, 0.10);
  const eP15 = getBinPercentile(postBins, total, 0.15);
  const eP90 = getBinPercentile(postBins, total, 0.90);
  const eP95 = getBinPercentile(postBins, total, 0.95);
  const eP99 = getBinPercentile(postBins, total, 0.99);

  const hiClipFrac = hiClipCount / total;
  const darkFrac = darkShadowCount / total;
  const blackCrushFrac = blackCrushCount / total;

  // 2. Recover clipped or crowded highlights; softly boost very dim highlights
  let highlights = 0;
  if (hiClipFrac > 0.01 || eP95 > 0.86 || rawHiClipFrac > 0.015 || rawP95 > 0.90) {
    const excess = Math.max(0, eP95 - 0.82, rawP95 - 0.85) * 180 + Math.max(hiClipFrac, rawHiClipFrac) * 220;
    highlights = -Math.max(10, Math.min(58, Math.round(excess)));
  } else if (eP95 < 0.70) {
    highlights = Math.min(20, Math.round((0.72 - eP95) * 90));
  }

  // 3. Moderately lift dark shadows while keeping contrast natural
  let shadows = 0;
  if (darkFrac > 0.08 || eP15 < 0.17) {
    shadows = Math.max(8, Math.min(48, Math.round((0.18 - eP15) * 180 + darkFrac * 34)));
  } else if (eP15 > 0.28) {
    shadows = -Math.min(14, Math.round((eP15 - 0.28) * 55));
  }

  // 4. Anchor white & black points near histogram ends without harsh clipping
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

  // 5. Moderate contrast based on tonal dynamic spread
  const spread = eP90 - eP10;
  let contrast = 0;
  if (spread < 0.62) {
    contrast = Math.max(6, Math.min(26, Math.round((0.66 - spread) * 75)));
  } else if (spread > 0.84) {
    contrast = -Math.min(12, Math.round((spread - 0.84) * 70));
  } else {
    contrast = 6;
  }

  // 6. Natural Vibrance boost targeting muted images while protecting saturated hues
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
    vibrance
  };
}

function applyAutoToneAdjustments() {
  if (!originalImage) return;
  const computed = computeAutoToneAdjustments();
  if (!computed) {
    showErrorToast('Could not analyze photo histogram.');
    return;
  }

  // Apply ONLY Light tone values + Vibrance, leaving Temp/Tint/Saturation/HSL/Curve/Masks/Spots/Crop untouched
  editState.exposure = computed.exposure;
  editState.brightness = computed.brightness;
  editState.contrast = computed.contrast;
  editState.highlights = computed.highlights;
  editState.shadows = computed.shadows;
  editState.whites = computed.whites;
  editState.blacks = computed.blacks;
  editState.vibrance = computed.vibrance;

  syncAllControlsFromEditState();
  renderPreview();
  if (activeTab === 'presets') {
    updateActivePresetHighlight();
  }
  commitHistoryStep('Auto tone');
  showToast('Auto adjustments applied');
}

if (autoToneBtn) {
  autoToneBtn.addEventListener('click', applyAutoToneAdjustments);
}

// ============================================================================
// White Balance Calculations (Exact Inverse of Shader Temperature & Tint)
// ============================================================================

/**
 * Computes Temperature (-100..+100) and Tint (-100..+100) that neutralize the
 * given normalized RGB (0..1) sample using the exact inverse of shader-engine's
 * White Balance offset equations:
 *   r' = r + 0.18*T + 0.10*N
 *   g' = g + 0.03*T - 0.16*N
 *   b' = b - 0.18*T + 0.10*N
 */
function solveTemperatureTintForNeutralRgb(r, g, b) {
  const tNorm = (b - r) / 0.36;
  const nNorm = (g + 0.03 * tNorm - (r + b) * 0.5) / 0.26;
  return {
    temperature: Math.max(-100, Math.min(100, Math.round(tNorm * 100))),
    tint: Math.max(-100, Math.min(100, Math.round(nNorm * 100)))
  };
}

/**
 * Estimates Auto White Balance from low-chroma midtones in the preview image,
 * keeping strong intentional color scenes natural.
 */
function computeAutoWhiteBalanceValues() {
  const neutralState = { ...editState, temperature: 0, tint: 0 };
  const sample = sampleNeutralFramedPixels(256, neutralState);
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
    if (sat > 0.50) continue;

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
    tint: Math.max(-45, Math.min(45, Math.round(solved.tint * 0.78)))
  };
}

/**
 * For RAW photos containing LibRaw camera metadata (`camMul` vs Daylight `preMul`),
 * calculates the relative Daylight offset from As-Shot so standard WB lighting presets
 * reflect the camera's calibrated sensor multipliers.
 */
function computeRawDaylightOffset() {
  const wb = activePhotoMeta && activePhotoMeta.cameraWhiteBalance;
  if (!wb || !Array.isArray(wb.camMul) || !Array.isArray(wb.preMul)) {
    return null;
  }
  const c = wb.camMul;
  const p = wb.preMul;
  if (c[0] <= 0 || c[1] <= 0 || c[2] <= 0 || p[0] <= 0 || p[1] <= 0 || p[2] <= 0) {
    return null;
  }
  const relR = (p[0] / p[1]) / (c[0] / c[1]);
  const relB = (p[2] / p[1]) / (c[2] / c[1]);
  // Normalize neutral gray (0.5, 0.5, 0.5) transformed by relative multiplier ratio
  const norm = Math.max(0.1, (relR + 1 + relB) / 3);
  const nr = (0.5 * relR) / norm;
  const ng = 0.5 / norm;
  const nb = (0.5 * relB) / norm;
  // Relative gain already represents target daylight vs as-shot, so negate neutralizer offset
  const neutralDelta = solveTemperatureTintForNeutralRgb(nr, ng, nb);
  return {
    temperature: Math.max(-45, Math.min(45, -neutralDelta.temperature)),
    tint: Math.max(-35, Math.min(35, -neutralDelta.tint))
  };
}

const WB_LIGHTING_OFFSETS = {
  daylight: { temperature: 4, tint: 0 },
  cloudy: { temperature: 18, tint: 4 },
  shade: { temperature: 28, tint: 6 },
  tungsten: { temperature: -34, tint: -4 },
  fluorescent: { temperature: -14, tint: 16 },
  flash: { temperature: 8, tint: 2 }
};

function applyWhiteBalancePreset(presetKey) {
  if (!originalImage) return;
  const key = normalizeWbPresetKey(presetKey);
  exitWbEyedropperMode({ silent: true });

  let nextTemp = editState.temperature;
  let nextTint = editState.tint;

  if (key === 'as_shot') {
    // RAW files are decoded with LibRaw camera as-shot WB (-w), so 0/0 preserves camera WB directly
    nextTemp = 0;
    nextTint = 0;
  } else if (key === 'auto') {
    const autoWb = computeAutoWhiteBalanceValues();
    nextTemp = autoWb.temperature;
    nextTint = autoWb.tint;
  } else if (Object.prototype.hasOwnProperty.call(WB_LIGHTING_OFFSETS, key)) {
    const rawDaylight = computeRawDaylightOffset();
    const baseShift = WB_LIGHTING_OFFSETS[key];
    if (rawDaylight) {
      const relFromDaylightTemp = baseShift.temperature - WB_LIGHTING_OFFSETS.daylight.temperature;
      const relFromDaylightTint = baseShift.tint - WB_LIGHTING_OFFSETS.daylight.tint;
      nextTemp = Math.max(-100, Math.min(100, rawDaylight.temperature + relFromDaylightTemp));
      nextTint = Math.max(-100, Math.min(100, rawDaylight.tint + relFromDaylightTint));
    } else {
      nextTemp = baseShift.temperature;
      nextTint = baseShift.tint;
    }
  } else {
    // 'custom' keeps current sliders
    editState.whiteBalancePreset = 'custom';
    syncWhiteBalanceControls();
    return;
  }

  editState.whiteBalancePreset = key;
  editState.temperature = nextTemp;
  editState.tint = nextTint;

  syncAllControlsFromEditState();
  renderPreview();
  if (activeTab === 'presets') {
    updateActivePresetHighlight();
  }
  const wbLabels = {
    as_shot: 'WB As Shot',
    auto: 'WB Auto',
    daylight: 'WB Daylight',
    cloudy: 'WB Cloudy',
    shade: 'WB Shade',
    tungsten: 'WB Tungsten',
    fluorescent: 'WB Fluorescent',
    flash: 'WB Flash'
  };
  commitHistoryStep(wbLabels[key] || 'White Balance');
}

// ============================================================================
// White Balance Eyedropper Mode + Magnifier Loupe
// ============================================================================

let wbNeutralPixelsCache = null; // { width, height, data }
let wbActivePointerId = null;

function prepareWbNeutralSampleCache() {
  if (!originalImage || !previewSourceCanvas.width || !previewSourceCanvas.height) {
    wbNeutralPixelsCache = null;
    return;
  }
  const srcW = previewSourceCanvas.width;
  const srcH = previewSourceCanvas.height;
  // Render current edits WITHOUT Temp/Tint so sampled RGB yields exact absolute Temp/Tint
  const neutralState = { ...editState, temperature: 0, tint: 0 };
  const adjusted = adjustmentEngine.process(previewSourceCanvas, srcW, srcH, neutralState);
  const workCanvas = document.createElement('canvas');
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!workCtx) {
    wbNeutralPixelsCache = null;
    return;
  }
  try {
    renderTransformedFrame(adjusted, srcW, srcH, workCanvas, workCtx, true, editState);
    wbNeutralPixelsCache = {
      width: workCanvas.width,
      height: workCanvas.height,
      data: workCtx.getImageData(0, 0, workCanvas.width, workCanvas.height).data
    };
  } finally {
    workCanvas.width = 0;
    workCanvas.height = 0;
  }
}

function enterWbEyedropperMode() {
  if (!originalImage || isWbEyedropperActive) return;
  if (isComparingOriginal) setCompareMode(false);
  closeZoomPopover();
  isWbEyedropperActive = true;
  wbActivePointerId = null;
  prepareWbNeutralSampleCache();

  if (wbPickerOverlayEl) wbPickerOverlayEl.classList.remove('is-hidden');
  if (wbPickerBannerEl) wbPickerBannerEl.classList.remove('is-hidden');
  if (wbLoupeCanvas) wbLoupeCanvas.classList.add('is-hidden');
  syncZoomControlsUI();
  syncWhiteBalanceControls();
}

function exitWbEyedropperMode(options = {}) {
  const wasActive = isWbEyedropperActive;
  isWbEyedropperActive = false;
  wbActivePointerId = null;
  wbNeutralPixelsCache = null;

  if (wbPickerOverlayEl) wbPickerOverlayEl.classList.add('is-hidden');
  if (wbPickerBannerEl) wbPickerBannerEl.classList.add('is-hidden');
  if (wbLoupeCanvas) wbLoupeCanvas.classList.add('is-hidden');
  syncZoomControlsUI();
  syncWhiteBalanceControls();

  if (wasActive && options.showCancelToast) {
    showToast('White balance picker cancelled');
  }
}

function mapClientPointToEditorCanvas(clientX, clientY) {
  if (!editorCanvas || !editorCanvas.width || !editorCanvas.height) return null;
  const rect = editorCanvas.getBoundingClientRect();
  if (!rect || rect.width < 2 || rect.height < 2) return null;
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
    return null;
  }
  const cx = ((clientX - rect.left) / rect.width) * editorCanvas.width;
  const cy = ((clientY - rect.top) / rect.height) * editorCanvas.height;
  return {
    x: Math.max(0, Math.min(editorCanvas.width - 1, cx)),
    y: Math.max(0, Math.min(editorCanvas.height - 1, cy))
  };
}

function updateWbLoupeAtPointer(clientX, clientY) {
  if (!wbLoupeCanvas || !wbLoupeCtx || !editorCanvas || !editorCanvas.width) return;
  const pt = mapClientPointToEditorCanvas(clientX, clientY);
  if (!pt) {
    wbLoupeCanvas.classList.add('is-hidden');
    return;
  }

  const size = 96;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pxSize = Math.round(size * dpr);
  if (wbLoupeCanvas.width !== pxSize || wbLoupeCanvas.height !== pxSize) {
    wbLoupeCanvas.width = pxSize;
    wbLoupeCanvas.height = pxSize;
  }

  // Position magnifier loupe cleanly above the user's finger (flip below only near top edge)
  const left = Math.max(8, Math.min(window.innerWidth - size - 8, Math.round(clientX - size * 0.5)));
  let top = Math.round(clientY - size - 34);
  if (top < 8) {
    top = Math.min(window.innerHeight - size - 8, Math.round(clientY + 34));
  }
  wbLoupeCanvas.style.left = `${left}px`;
  wbLoupeCanvas.style.top = `${top}px`;
  wbLoupeCanvas.classList.remove('is-hidden');

  // Render crisp 4x zoomed region centered on exact pixel
  const zoomSpan = 21; // 21x21 preview pixels zoomed into 96px diameter (~4.5x magnification)
  const halfSpan = (zoomSpan - 1) * 0.5;

  wbLoupeCtx.save();
  wbLoupeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  wbLoupeCtx.clearRect(0, 0, size, size);
  wbLoupeCtx.fillStyle = '#0d0f12';
  wbLoupeCtx.fillRect(0, 0, size, size);
  wbLoupeCtx.imageSmoothingEnabled = false;
  wbLoupeCtx.drawImage(
    editorCanvas,
    pt.x - halfSpan,
    pt.y - halfSpan,
    zoomSpan,
    zoomSpan,
    0,
    0,
    size,
    size
  );

  // Draw 5x5 sampling target box & crosshair at center
  const pxScale = size / zoomSpan;
  const boxSize = 5 * pxScale;
  const halfSize = size * 0.5;
  wbLoupeCtx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
  wbLoupeCtx.lineWidth = 3;
  wbLoupeCtx.strokeRect(halfSize - boxSize * 0.5, halfSize - boxSize * 0.5, boxSize, boxSize);
  wbLoupeCtx.strokeStyle = '#38bdf8';
  wbLoupeCtx.lineWidth = 1.5;
  wbLoupeCtx.strokeRect(halfSize - boxSize * 0.5, halfSize - boxSize * 0.5, boxSize, boxSize);

  wbLoupeCtx.beginPath();
  wbLoupeCtx.moveTo(halfSize - 10, halfSize);
  wbLoupeCtx.lineTo(halfSize - boxSize * 0.5 - 2, halfSize);
  wbLoupeCtx.moveTo(halfSize + boxSize * 0.5 + 2, halfSize);
  wbLoupeCtx.lineTo(halfSize + 10, halfSize);
  wbLoupeCtx.moveTo(halfSize, halfSize - 10);
  wbLoupeCtx.lineTo(halfSize, halfSize - boxSize * 0.5 - 2);
  wbLoupeCtx.moveTo(halfSize, halfSize + boxSize * 0.5 + 2);
  wbLoupeCtx.lineTo(halfSize, halfSize + 10);
  wbLoupeCtx.strokeStyle = '#ffffff';
  wbLoupeCtx.lineWidth = 1.5;
  wbLoupeCtx.stroke();
  wbLoupeCtx.restore();
}

function applyWhiteBalanceFromPoint(clientX, clientY) {
  if (!wbNeutralPixelsCache || !wbNeutralPixelsCache.data) return false;
  const pt = mapClientPointToEditorCanvas(clientX, clientY);
  if (!pt) return false;

  const w = wbNeutralPixelsCache.width;
  const h = wbNeutralPixelsCache.height;
  const data = wbNeutralPixelsCache.data;
  const cx = Math.max(0, Math.min(w - 1, Math.round((pt.x / Math.max(1, editorCanvas.width)) * w)));
  const cy = Math.max(0, Math.min(h - 1, Math.round((pt.y / Math.max(1, editorCanvas.height)) * h)));

  // Average a 5x5 pixel area around the tapped point
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (let dy = -2; dy <= 2; dy += 1) {
    const sy = Math.max(0, Math.min(h - 1, cy + dy));
    for (let dx = -2; dx <= 2; dx += 1) {
      const sx = Math.max(0, Math.min(w - 1, cx + dx));
      const idx = (sy * w + sx) * 4;
      if (data[idx + 3] === 0) continue;
      rSum += data[idx] / 255;
      gSum += data[idx + 1] / 255;
      bSum += data[idx + 2] / 255;
      count += 1;
    }
  }

  if (count === 0) return false;
  const avgR = rSum / count;
  const avgG = gSum / count;
  const avgB = bSum / count;
  if (Math.max(avgR, avgG, avgB) < 0.02) {
    showToast('Tap a slightly brighter neutral area');
    return true;
  }

  const solved = solveTemperatureTintForNeutralRgb(avgR, avgG, avgB);
  editState.temperature = solved.temperature;
  editState.tint = solved.tint;
  editState.whiteBalancePreset = 'custom';

  exitWbEyedropperMode({ silent: true });
  syncAllControlsFromEditState();
  renderPreview();
  if (activeTab === 'presets') {
    updateActivePresetHighlight();
  }
  commitHistoryStep('WB Eyedropper');

  const fmtTemp = solved.temperature > 0 ? `+${solved.temperature}` : String(solved.temperature);
  const fmtTint = solved.tint > 0 ? `+${solved.tint}` : String(solved.tint);
  showToast(`White balance set (${fmtTemp}, ${fmtTint})`);
  return true;
}

if (wbPresetSelectEl) {
  wbPresetSelectEl.addEventListener('change', () => {
    applyWhiteBalancePreset(wbPresetSelectEl.value);
  });
}

if (wbEyedropperBtn) {
  wbEyedropperBtn.addEventListener('click', () => {
    if (!originalImage) return;
    if (isWbEyedropperActive) {
      exitWbEyedropperMode({ showCancelToast: true });
    } else {
      enterWbEyedropperMode();
    }
  });
}

if (wbPickerCancelBtn) {
  wbPickerCancelBtn.addEventListener('click', () => {
    exitWbEyedropperMode({ showCancelToast: true });
  });
}

if (wbPickerOverlayEl) {
  wbPickerOverlayEl.addEventListener('pointerdown', (event) => {
    if (!isWbEyedropperActive || !originalImage) return;
    event.preventDefault();
    event.stopPropagation();
    wbActivePointerId = event.pointerId;
    if (typeof wbPickerOverlayEl.setPointerCapture === 'function') {
      try {
        wbPickerOverlayEl.setPointerCapture(event.pointerId);
      } catch (_) {
        // ignore capture error
      }
    }
    updateWbLoupeAtPointer(event.clientX, event.clientY);
  });

  wbPickerOverlayEl.addEventListener('pointermove', (event) => {
    if (!isWbEyedropperActive || wbActivePointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    updateWbLoupeAtPointer(event.clientX, event.clientY);
  });

  wbPickerOverlayEl.addEventListener('pointerup', (event) => {
    if (!isWbEyedropperActive || wbActivePointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    wbActivePointerId = null;
    if (typeof wbPickerOverlayEl.releasePointerCapture === 'function') {
      try {
        wbPickerOverlayEl.releasePointerCapture(event.pointerId);
      } catch (_) {
        // ignore
      }
    }
    if (wbLoupeCanvas) wbLoupeCanvas.classList.add('is-hidden');
    applyWhiteBalanceFromPoint(event.clientX, event.clientY);
  });

  wbPickerOverlayEl.addEventListener('pointercancel', (event) => {
    if (wbActivePointerId !== event.pointerId) return;
    wbActivePointerId = null;
    if (wbLoupeCanvas) wbLoupeCanvas.classList.add('is-hidden');
  });
}







