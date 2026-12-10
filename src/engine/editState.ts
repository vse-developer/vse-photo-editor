import { curveUtils, maskUtils, spotUtils } from './index';
import { getTextFontDef, MAX_TEXT_LAYERS } from './textFonts';
import type {
  AiMask,
  AppSettings,
  CopiedEditsPayload,
  CopyGroupKey,
  CropAspectKey,
  CropState,
  EditState,
  GradingState,
  GradingWheel,
  GradingZoneKey,
  HslColorKey,
  HslPropKey,
  HslState,
  LensBlurBokehShape,
  LensBlurFocusType,
  LensBlurState,
  LensBlurStyle,
  MaskItem,
  PendingToolKey,
  PerspectiveGuideLine,
  PerspectiveState,
  PerspectiveUprightMode,
  RetouchSliders,
  RetouchState,
  SpotItem,
  TextAlign,
  TextLayer,
  WbPresetKey,
} from '../types/editor';

export const ADJUSTMENT_KEYS = [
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
  'saturation',
] as const;

export const DETAIL_DEFAULTS = {
  texture: 0,
  clarity: 0,
  dehaze: 0,
  sharpenAmount: 0,
  sharpenRadius: 1.0,
  sharpenDetail: 25,
  sharpenMasking: 0,
  nrLuminance: 0,
  nrColor: 0,
} as const;

export const DETAIL_PRESET_KEYS = [
  'texture',
  'clarity',
  'dehaze',
  'sharpenAmount',
  'sharpenRadius',
  'sharpenDetail',
  'sharpenMasking',
] as const;

export const DETAIL_NR_KEYS = ['nrLuminance', 'nrColor'] as const;
export const DETAIL_ALL_KEYS = [...DETAIL_PRESET_KEYS, ...DETAIL_NR_KEYS] as const;

export const EFFECTS_DEFAULTS = {
  vignetteAmount: 0,
  vignetteMidpoint: 50,
  vignetteRoundness: 0,
  vignetteFeather: 50,
  grainAmount: 0,
  grainSize: 25,
  grainRoughness: 50,
} as const;

export const VIGNETTE_KEYS = [
  'vignetteAmount',
  'vignetteMidpoint',
  'vignetteRoundness',
  'vignetteFeather',
] as const;
export const GRAIN_KEYS = ['grainAmount', 'grainSize', 'grainRoughness'] as const;
export const EFFECTS_ALL_KEYS = [...VIGNETTE_KEYS, ...GRAIN_KEYS] as const;

export const GRADING_WHEEL_KEYS: GradingZoneKey[] = [
  'shadows',
  'midtones',
  'highlights',
  'global',
];

export const HSL_COLOR_KEYS: HslColorKey[] = [
  'red',
  'orange',
  'yellow',
  'green',
  'aqua',
  'blue',
  'purple',
  'magenta',
];

export const HSL_COLOR_LABELS: Record<HslColorKey, string> = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  aqua: 'Aqua',
  blue: 'Blue',
  purple: 'Purple',
  magenta: 'Magenta',
};

export const HSL_PROPS: HslPropKey[] = ['hue', 'sat', 'lum'];

export const WB_PRESET_KEYS = new Set<WbPresetKey>([
  'as_shot',
  'auto',
  'daylight',
  'cloudy',
  'shade',
  'tungsten',
  'fluorescent',
  'flash',
  'custom',
]);

export const WB_LIGHTING_OFFSETS: Record<
  'daylight' | 'cloudy' | 'shade' | 'tungsten' | 'fluorescent' | 'flash',
  { temperature: number; tint: number }
> = {
  daylight: { temperature: 4, tint: 0 },
  cloudy: { temperature: 18, tint: 4 },
  shade: { temperature: 28, tint: 6 },
  tungsten: { temperature: -34, tint: -4 },
  fluorescent: { temperature: -14, tint: 16 },
  flash: { temperature: 8, tint: 2 },
};

export const ASPECT_RATIOS: Record<CropAspectKey, number | 'original' | 'custom' | null> = {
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
  custom: 'custom',
};

export const CROP_FLIP_PAIRS: Partial<Record<CropAspectKey, CropAspectKey>> = {
  '4:5': '5:4',
  '5:4': '4:5',
  '3:2': '2:3',
  '2:3': '3:2',
  '4:3': '3:4',
  '3:4': '4:3',
  '16:9': '9:16',
  '9:16': '16:9',
};

export const COPY_EDIT_GROUPS: { key: CopyGroupKey; label: string; defaultChecked: boolean }[] = [
  { key: 'light', label: 'Light', defaultChecked: true },
  { key: 'color', label: 'Color', defaultChecked: true },
  { key: 'hsl', label: 'HSL', defaultChecked: true },
  { key: 'curve', label: 'Curve', defaultChecked: true },
  { key: 'detail', label: 'Detail', defaultChecked: true },
  { key: 'effects', label: 'Effects', defaultChecked: true },
  { key: 'grading', label: 'Grading', defaultChecked: true },
  { key: 'crop', label: 'Crop and Rotation', defaultChecked: false },
  { key: 'masks', label: 'Masks', defaultChecked: false },
  { key: 'spots', label: 'Spots', defaultChecked: false },
  { key: 'lensBlur', label: 'Lens Blur', defaultChecked: false },
  { key: 'retouch', label: 'Retouch', defaultChecked: false },
];

export const LIGHT_KEYS = [
  'exposure',
  'brightness',
  'contrast',
  'highlights',
  'shadows',
  'whites',
  'blacks',
] as const;

export const COLOR_SLIDER_KEYS = [
  'temperature',
  'tint',
  'vibrance',
  'saturation',
] as const;

export const DEFAULT_COPY_GROUP_KEYS: CopyGroupKey[] = COPY_EDIT_GROUPS
  .filter((g) => g.defaultChecked)
  .map((g) => g.key);

export const DEFAULT_PREVIEW_REFERENCE_EDGE = 1280;
export const MAX_PREVIEW_DIMENSION = 2048;
export const MAX_PSD_PREVIEW_THRESHOLD = 2048;
export const MAX_SAFE_PSD_PIXELS = 50000000;
export const PSD_SAFE_MAX_EDGE = 4096;
export const LIBRARY_THUMB_SIZE = 300;
export const PRESET_THUMB_SIZE = 120;
export const MIN_CROP_SIZE = 0.1;
export const MAX_HISTORY_STEPS = 60;

export const TEXT_LIMITS = {
  minFontSize: 0.015,
  maxFontSize: 0.45,
  defaultFontSize: 0.075,
  minOpacity: 0,
  maxOpacity: 100,
  minLetterSpacing: -0.08,
  maxLetterSpacing: 0.6,
  minLineHeight: 0.8,
  maxLineHeight: 2.6,
  minShadowBlur: 0,
  maxShadowBlur: 60,
  minShadowOffset: -50,
  maxShadowOffset: 50,
  minOutlineWidth: 1,
  maxOutlineWidth: 30,
  minBoxRadius: 0,
  maxBoxRadius: 100,
  minBoxPadding: 0,
  maxBoxPadding: 100,
} as const;

export const ZOOM_SLIDER_MIN_PCT = 10;
export const ZOOM_SLIDER_MAX_PCT = 800;
export const ZOOM_INPUT_MIN_PCT = 5;
export const ZOOM_INPUT_MAX_PCT = 1600;
export const ZOOM_DETAIL_MAX_DIM = 2048;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  exportFormat: 'jpeg',
  exportQuality: 92,
  removeMetadata: false,
  showHistogram: false,
  backupSaveMethod: 'ask',
  cloudBackupOriginals: false,
  cloudWifiOnly: true,
  autoTagPhotos: true,
  language: 'en',
};

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function generatePhotoGrainSeed(): number {
  return Math.floor(Math.random() * 997) + 1;
}

export function getAdjustmentDefaultValue(key: string): number {
  if (key in DETAIL_DEFAULTS) {
    return DETAIL_DEFAULTS[key as keyof typeof DETAIL_DEFAULTS];
  }
  if (key in EFFECTS_DEFAULTS) {
    return EFFECTS_DEFAULTS[key as keyof typeof EFFECTS_DEFAULTS];
  }
  return 0;
}

export function clampDetailValue(key: string, rawValue: unknown): number {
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

export function clampEffectsValue(key: string, rawValue: unknown): number {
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

export function createDefaultGradingWheel(): GradingWheel {
  return { hue: 0, sat: 0, lum: 0 };
}

export function createDefaultGrading(): GradingState {
  return {
    shadows: createDefaultGradingWheel(),
    midtones: createDefaultGradingWheel(),
    highlights: createDefaultGradingWheel(),
    global: createDefaultGradingWheel(),
    blending: 50,
    balance: 0,
  };
}

export function cloneGradingState(grading?: Partial<GradingState> | null): GradingState {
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
        lum: Number.isFinite(l) ? Math.max(-100, Math.min(100, Math.round(l))) : 0,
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

export function createDefaultHsl(): HslState {
  const hsl = {} as HslState;
  HSL_COLOR_KEYS.forEach((color) => {
    hsl[color] = { hue: 0, sat: 0, lum: 0 };
  });
  return hsl;
}

export function cloneHslState(hsl?: Partial<HslState> | null): HslState {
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

export function createDefaultCrop(): CropState {
  return {
    aspect: 'free',
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    customW: 4,
    customH: 5,
  };
}

export function sanitizeCrop(savedCrop?: Partial<CropState> | null): CropState {
  const def = createDefaultCrop();
  if (!savedCrop || typeof savedCrop !== 'object') return def;
  if (
    typeof savedCrop.aspect === 'string' &&
    Object.prototype.hasOwnProperty.call(ASPECT_RATIOS, savedCrop.aspect)
  ) {
    def.aspect = savedCrop.aspect as CropAspectKey;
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

export const PERSPECTIVE_UPRIGHT_MODES = new Set<PerspectiveUprightMode>([
  'off',
  'auto',
  'level',
  'vertical',
  'full',
  'guided',
]);

export function createDefaultPerspective(): PerspectiveState {
  return {
    vertical: 0,
    horizontal: 0,
    rotate: 0,
    aspect: 0,
    scale: 100,
    offsetX: 0,
    offsetY: 0,
    constrainCrop: false,
    uprightMode: 'off',
    guidedLines: [],
  };
}

export function sanitizePerspectiveGuideLines(
  lines?: PerspectiveGuideLine[] | null
): PerspectiveGuideLine[] {
  if (!Array.isArray(lines)) return [];
  const out: PerspectiveGuideLine[] = [];
  for (let i = 0; i < lines.length && out.length < 4; i += 1) {
    const ln = lines[i];
    if (!ln || typeof ln !== 'object') continue;
    const x1 = Number(ln.x1);
    const y1 = Number(ln.y1);
    const x2 = Number(ln.x2);
    const y2 = Number(ln.y2);
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) {
      continue;
    }
    out.push({
      id: typeof ln.id === 'string' && ln.id.trim() ? ln.id : generateId('guide'),
      x1: Math.max(-0.25, Math.min(1.25, x1)),
      y1: Math.max(-0.25, Math.min(1.25, y1)),
      x2: Math.max(-0.25, Math.min(1.25, x2)),
      y2: Math.max(-0.25, Math.min(1.25, y2)),
    });
  }
  return out;
}

export function sanitizePerspective(saved?: Partial<PerspectiveState> | null): PerspectiveState {
  const def = createDefaultPerspective();
  if (!saved || typeof saved !== 'object') return def;
  def.vertical = clampFinite(saved.vertical, -100, 100, 0);
  def.horizontal = clampFinite(saved.horizontal, -100, 100, 0);
  def.rotate = clampFinite(saved.rotate, -45, 45, 0);
  def.aspect = clampFinite(saved.aspect, -100, 100, 0);
  def.scale = clampFinite(saved.scale, 50, 150, 100);
  def.offsetX = clampFinite(saved.offsetX, -100, 100, 0);
  def.offsetY = clampFinite(saved.offsetY, -100, 100, 0);
  def.constrainCrop = Boolean(saved.constrainCrop);
  def.uprightMode =
    typeof saved.uprightMode === 'string' &&
    PERSPECTIVE_UPRIGHT_MODES.has(saved.uprightMode as PerspectiveUprightMode)
      ? (saved.uprightMode as PerspectiveUprightMode)
      : 'off';
  def.guidedLines = sanitizePerspectiveGuideLines(saved.guidedLines);
  return def;
}

export function clonePerspectiveState(saved?: Partial<PerspectiveState> | null): PerspectiveState {
  return sanitizePerspective(saved);
}

export function isPerspectiveIdentity(p?: Partial<PerspectiveState> | null): boolean {
  const s = sanitizePerspective(p);
  return (
    Math.abs(s.vertical) <= 1e-4 &&
    Math.abs(s.horizontal) <= 1e-4 &&
    Math.abs(s.rotate) <= 1e-4 &&
    Math.abs(s.aspect) <= 1e-4 &&
    Math.abs(s.scale - 100) <= 1e-4 &&
    Math.abs(s.offsetX) <= 1e-4 &&
    Math.abs(s.offsetY) <= 1e-4 &&
    !s.constrainCrop &&
    s.guidedLines.length === 0
  );
}

export function arePerspectivesEqual(
  a?: Partial<PerspectiveState> | null,
  b?: Partial<PerspectiveState> | null
): boolean {
  const pa = sanitizePerspective(a);
  const pb = sanitizePerspective(b);
  if (
    Math.abs(pa.vertical - pb.vertical) > 1e-3 ||
    Math.abs(pa.horizontal - pb.horizontal) > 1e-3 ||
    Math.abs(pa.rotate - pb.rotate) > 1e-3 ||
    Math.abs(pa.aspect - pb.aspect) > 1e-3 ||
    Math.abs(pa.scale - pb.scale) > 1e-3 ||
    Math.abs(pa.offsetX - pb.offsetX) > 1e-3 ||
    Math.abs(pa.offsetY - pb.offsetY) > 1e-3 ||
    Boolean(pa.constrainCrop) !== Boolean(pb.constrainCrop) ||
    pa.uprightMode !== pb.uprightMode ||
    pa.guidedLines.length !== pb.guidedLines.length
  ) {
    return false;
  }
  for (let i = 0; i < pa.guidedLines.length; i += 1) {
    const la = pa.guidedLines[i];
    const lb = pb.guidedLines[i];
    if (
      la.id !== lb.id ||
      Math.abs(la.x1 - lb.x1) > 1e-4 ||
      Math.abs(la.y1 - lb.y1) > 1e-4 ||
      Math.abs(la.x2 - lb.x2) > 1e-4 ||
      Math.abs(la.y2 - lb.y2) > 1e-4
    ) {
      return false;
    }
  }
  return true;
}

export const LENS_BLUR_MASK_DIM = 256;

const LENS_BLUR_FOCUS_TYPES = new Set<LensBlurFocusType>(['radial', 'linear', 'brush']);
const LENS_BLUR_STYLES = new Set<LensBlurStyle>(['gaussian', 'bokeh']);
const LENS_BLUR_SHAPES = new Set<LensBlurBokehShape>(['circle', 'hexagon', 'heart', 'star']);

export function createDefaultLensBlurState(): LensBlurState {
  return {
    enabled: false,
    focusType: 'radial',
    blurAmount: 50,
    style: 'bokeh',
    bokehShape: 'circle',
    highlightBoost: 25,
    bokehBrightness: 50,
    bokehSize: 50,
    depthHint: 20,
    invert: false,
    radialCx: 0.5,
    radialCy: 0.5,
    radialRx: 0.28,
    radialRy: 0.28,
    radialAngle: 0,
    radialFeather: 50,
    linearX1: 0.5,
    linearY1: 0.36,
    linearX2: 0.5,
    linearY2: 0.64,
    linearFeather: 50,
    brushSize: 35,
    brushFeather: 50,
    brushWidth: LENS_BLUR_MASK_DIM,
    brushHeight: LENS_BLUR_MASK_DIM,
    brushVersion: 0,
    brushData: new Uint8Array(0),
  };
}

function restoreUint8MaskData(raw: unknown, expectedLen: number): Uint8Array {
  if (!raw || expectedLen <= 0) return new Uint8Array(0);
  if (raw instanceof Uint8Array) {
    return raw.length === expectedLen ? new Uint8Array(raw) : raw.length === 0 ? new Uint8Array(0) : new Uint8Array(expectedLen);
  }
  if (ArrayBuffer.isView(raw)) {
    const view = raw as unknown as ArrayLike<number>;
    if (view.length === 0) return new Uint8Array(0);
    if (view.length === expectedLen) {
      const copy = new Uint8Array(expectedLen);
      for (let i = 0; i < expectedLen; i += 1) copy[i] = Number(view[i]) || 0;
      return copy;
    }
  }
  if (Array.isArray(raw)) {
    if (raw.length === 0) return new Uint8Array(0);
    if (raw.length === expectedLen) {
      return Uint8Array.from(raw.map((v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0)))));
    }
  }
  if (typeof raw === 'object' && 'length' in (raw as Record<string, unknown>)) {
    const obj = raw as ArrayLike<number>;
    if (obj.length === expectedLen) {
      const out = new Uint8Array(expectedLen);
      for (let i = 0; i < expectedLen; i += 1) {
        out[i] = Math.max(0, Math.min(255, Math.round(Number(obj[i]) || 0)));
      }
      return out;
    }
  }
  return new Uint8Array(0);
}

export function sanitizeLensBlurState(saved?: Partial<LensBlurState> | null): LensBlurState {
  const def = createDefaultLensBlurState();
  if (!saved || typeof saved !== 'object') return def;
  def.enabled = Boolean(saved.enabled);
  def.focusType =
    typeof saved.focusType === 'string' && LENS_BLUR_FOCUS_TYPES.has(saved.focusType as LensBlurFocusType)
      ? (saved.focusType as LensBlurFocusType)
      : 'radial';
  def.blurAmount = clampFinite(saved.blurAmount, 0, 100, 50);
  def.style =
    typeof saved.style === 'string' && LENS_BLUR_STYLES.has(saved.style as LensBlurStyle)
      ? (saved.style as LensBlurStyle)
      : 'bokeh';
  def.bokehShape =
    typeof saved.bokehShape === 'string' && LENS_BLUR_SHAPES.has(saved.bokehShape as LensBlurBokehShape)
      ? (saved.bokehShape as LensBlurBokehShape)
      : 'circle';
  def.highlightBoost = clampFinite(saved.highlightBoost, 0, 100, 25);
  def.bokehBrightness = clampFinite(saved.bokehBrightness, 0, 100, 50);
  def.bokehSize = clampFinite(saved.bokehSize, 0, 100, 50);
  def.depthHint = clampFinite(saved.depthHint, 0, 100, 20);
  def.invert = Boolean(saved.invert);

  def.radialCx = clampFinite(saved.radialCx, -0.5, 1.5, 0.5);
  def.radialCy = clampFinite(saved.radialCy, -0.5, 1.5, 0.5);
  def.radialRx = clampFinite(saved.radialRx, 0.03, 1.5, 0.28);
  def.radialRy = clampFinite(saved.radialRy, 0.03, 1.5, 0.28);
  def.radialAngle = Number.isFinite(Number(saved.radialAngle)) ? Number(saved.radialAngle) : 0;
  def.radialFeather = clampFinite(saved.radialFeather, 0, 100, 50);

  def.linearX1 = clampFinite(saved.linearX1, -0.5, 1.5, 0.5);
  def.linearY1 = clampFinite(saved.linearY1, -0.5, 1.5, 0.36);
  def.linearX2 = clampFinite(saved.linearX2, -0.5, 1.5, 0.5);
  def.linearY2 = clampFinite(saved.linearY2, -0.5, 1.5, 0.64);
  def.linearFeather = clampFinite(saved.linearFeather, 0, 100, 50);

  def.brushSize = clampFinite(saved.brushSize, 5, 100, 35);
  def.brushFeather = clampFinite(saved.brushFeather, 0, 100, 50);
  def.brushWidth = Math.max(
    16,
    Math.min(1024, Math.round(clampFinite(saved.brushWidth, 16, 1024, LENS_BLUR_MASK_DIM)))
  );
  def.brushHeight = Math.max(
    16,
    Math.min(1024, Math.round(clampFinite(saved.brushHeight, 16, 1024, LENS_BLUR_MASK_DIM)))
  );
  def.brushVersion = Math.max(0, Math.round(clampFinite(saved.brushVersion, 0, 1e9, 0)));
  def.brushData = restoreUint8MaskData(saved.brushData, def.brushWidth * def.brushHeight);
  return def;
}

export function cloneLensBlurState(saved?: Partial<LensBlurState> | null): LensBlurState {
  return sanitizeLensBlurState(saved);
}

export function serializeLensBlurForJson(
  saved?: Partial<LensBlurState> | null
): Record<string, unknown> {
  const lb = sanitizeLensBlurState(saved);
  const hasPaintedBrush =
    lb.brushData instanceof Uint8Array && lb.brushData.some((v) => v > 0);
  return {
    ...lb,
    brushData: hasPaintedBrush ? Array.from(lb.brushData) : [],
  };
}

export function isLensBlurActive(lb?: Partial<LensBlurState> | null): boolean {
  if (!lb || typeof lb !== 'object') return false;
  return Boolean(lb.enabled) && clampFinite(lb.blurAmount, 0, 100, 0) > 0.01;
}

export function areLensBlurStatesEqual(
  a?: Partial<LensBlurState> | null,
  b?: Partial<LensBlurState> | null
): boolean {
  const la = sanitizeLensBlurState(a);
  const lb = sanitizeLensBlurState(b);
  if (
    la.enabled !== lb.enabled ||
    la.focusType !== lb.focusType ||
    Math.abs(la.blurAmount - lb.blurAmount) > 1e-3 ||
    la.style !== lb.style ||
    la.bokehShape !== lb.bokehShape ||
    Math.abs(la.highlightBoost - lb.highlightBoost) > 1e-3 ||
    Math.abs(la.bokehBrightness - lb.bokehBrightness) > 1e-3 ||
    Math.abs(la.bokehSize - lb.bokehSize) > 1e-3 ||
    Math.abs(la.depthHint - lb.depthHint) > 1e-3 ||
    la.invert !== lb.invert ||
    Math.abs(la.radialCx - lb.radialCx) > 1e-4 ||
    Math.abs(la.radialCy - lb.radialCy) > 1e-4 ||
    Math.abs(la.radialRx - lb.radialRx) > 1e-4 ||
    Math.abs(la.radialRy - lb.radialRy) > 1e-4 ||
    Math.abs(la.radialAngle - lb.radialAngle) > 1e-4 ||
    Math.abs(la.radialFeather - lb.radialFeather) > 1e-3 ||
    Math.abs(la.linearX1 - lb.linearX1) > 1e-4 ||
    Math.abs(la.linearY1 - lb.linearY1) > 1e-4 ||
    Math.abs(la.linearX2 - lb.linearX2) > 1e-4 ||
    Math.abs(la.linearY2 - lb.linearY2) > 1e-4 ||
    Math.abs(la.linearFeather - lb.linearFeather) > 1e-3 ||
    Math.abs(la.brushSize - lb.brushSize) > 1e-3 ||
    Math.abs(la.brushFeather - lb.brushFeather) > 1e-3 ||
    la.brushWidth !== lb.brushWidth ||
    la.brushHeight !== lb.brushHeight
  ) {
    return false;
  }
  if (la.brushData.length !== lb.brushData.length) return false;
  for (let i = 0; i < la.brushData.length; i += 1) {
    if (la.brushData[i] !== lb.brushData[i]) return false;
  }
  return true;
}

export const RETOUCH_MASK_DIM = 256;
export const DEFAULT_LIP_COLOR_HEX = '#C84B5A';

export const RETOUCH_SLIDER_KEYS = [
  'skinSmoothing',
  'skinToneEven',
  'darkCircles',
  'eyeBrighten',
  'eyeSharpen',
  'teethWhiten',
  'lipColor',
  'faceLight',
  'faceSlim',
] as const;

export function createDefaultRetouchSliders(): RetouchSliders {
  return {
    skinSmoothing: 0,
    skinToneEven: 0,
    darkCircles: 0,
    eyeBrighten: 0,
    eyeSharpen: 0,
    teethWhiten: 0,
    lipColor: 0,
    lipColorHex: DEFAULT_LIP_COLOR_HEX,
    faceLight: 0,
    faceSlim: 0,
  };
}

export function sanitizeRetouchSliders(
  saved?: Partial<RetouchSliders> | null
): RetouchSliders {
  const def = createDefaultRetouchSliders();
  if (!saved || typeof saved !== 'object') return def;
  RETOUCH_SLIDER_KEYS.forEach((k) => {
    def[k] = Math.round(clampFinite(saved[k], 0, 100, 0));
  });
  def.lipColorHex = sanitizeHexColor(saved.lipColorHex, DEFAULT_LIP_COLOR_HEX);
  return def;
}

export function isRetouchSlidersActive(sliders?: Partial<RetouchSliders> | null): boolean {
  if (!sliders || typeof sliders !== 'object') return false;
  return RETOUCH_SLIDER_KEYS.some((k) => Number(sliders[k] || 0) > 0.01);
}

export function areRetouchSlidersEqual(
  a?: Partial<RetouchSliders> | null,
  b?: Partial<RetouchSliders> | null
): boolean {
  const sa = sanitizeRetouchSliders(a);
  const sb = sanitizeRetouchSliders(b);
  for (let i = 0; i < RETOUCH_SLIDER_KEYS.length; i += 1) {
    const k = RETOUCH_SLIDER_KEYS[i];
    if (Math.abs(sa[k] - sb[k]) > 1e-3) return false;
  }
  return sa.lipColorHex === sb.lipColorHex;
}

export function createDefaultRetouchState(): RetouchState {
  return {
    enabled: false,
    selectedFaceIndex: -1,
    global: createDefaultRetouchSliders(),
    perFace: [],
    manualMode: false,
    manualSmoothing: 55,
    manualBrushSize: 36,
    manualBrushFeather: 55,
    manualBrushWidth: RETOUCH_MASK_DIM,
    manualBrushHeight: RETOUCH_MASK_DIM,
    manualBrushVersion: 0,
    manualBrushData: new Uint8Array(0),
  };
}

export function sanitizeRetouchState(saved?: Partial<RetouchState> | null): RetouchState {
  const def = createDefaultRetouchState();
  if (!saved || typeof saved !== 'object') return def;
  def.enabled = Boolean(saved.enabled);
  const rawIdx = Number(saved.selectedFaceIndex);
  def.selectedFaceIndex =
    Number.isFinite(rawIdx) && rawIdx >= -1 ? Math.min(15, Math.round(rawIdx)) : -1;
  def.global = sanitizeRetouchSliders(saved.global);
  def.perFace = Array.isArray(saved.perFace)
    ? saved.perFace.slice(0, 12).map((item) => sanitizeRetouchSliders(item))
    : [];
  def.manualMode = Boolean(saved.manualMode);
  def.manualSmoothing = Math.round(clampFinite(saved.manualSmoothing, 0, 100, 55));
  def.manualBrushSize = Math.round(clampFinite(saved.manualBrushSize, 5, 100, 36));
  def.manualBrushFeather = Math.round(clampFinite(saved.manualBrushFeather, 0, 100, 55));
  def.manualBrushWidth = Math.max(
    16,
    Math.min(1024, Math.round(clampFinite(saved.manualBrushWidth, 16, 1024, RETOUCH_MASK_DIM)))
  );
  def.manualBrushHeight = Math.max(
    16,
    Math.min(1024, Math.round(clampFinite(saved.manualBrushHeight, 16, 1024, RETOUCH_MASK_DIM)))
  );
  def.manualBrushVersion = Math.max(0, Math.round(clampFinite(saved.manualBrushVersion, 0, 1e9, 0)));
  def.manualBrushData = restoreUint8MaskData(
    saved.manualBrushData,
    def.manualBrushWidth * def.manualBrushHeight
  );
  return def;
}

export function cloneRetouchState(saved?: Partial<RetouchState> | null): RetouchState {
  return sanitizeRetouchState(saved);
}

export function serializeRetouchForJson(
  saved?: Partial<RetouchState> | null
): Record<string, unknown> {
  const rt = sanitizeRetouchState(saved);
  const hasManualBrush =
    rt.manualBrushData instanceof Uint8Array && rt.manualBrushData.some((v) => v > 0);
  return {
    ...rt,
    manualBrushData: hasManualBrush ? Array.from(rt.manualBrushData) : [],
  };
}

export function isRetouchActive(rt?: Partial<RetouchState> | null): boolean {
  if (!rt || typeof rt !== 'object' || !rt.enabled) return false;
  if (isRetouchSlidersActive(rt.global)) return true;
  if (Array.isArray(rt.perFace) && rt.perFace.some((f) => isRetouchSlidersActive(f))) {
    return true;
  }
  if (
    rt.manualMode &&
    Number(rt.manualSmoothing || 0) > 0.01 &&
    rt.manualBrushData instanceof Uint8Array &&
    rt.manualBrushData.some((v) => v > 0)
  ) {
    return true;
  }
  return false;
}

export function areRetouchStatesEqual(
  a?: Partial<RetouchState> | null,
  b?: Partial<RetouchState> | null
): boolean {
  const ra = sanitizeRetouchState(a);
  const rb = sanitizeRetouchState(b);
  if (
    ra.enabled !== rb.enabled ||
    ra.selectedFaceIndex !== rb.selectedFaceIndex ||
    ra.manualMode !== rb.manualMode ||
    Math.abs(ra.manualSmoothing - rb.manualSmoothing) > 1e-3 ||
    Math.abs(ra.manualBrushSize - rb.manualBrushSize) > 1e-3 ||
    Math.abs(ra.manualBrushFeather - rb.manualBrushFeather) > 1e-3 ||
    ra.manualBrushWidth !== rb.manualBrushWidth ||
    ra.manualBrushHeight !== rb.manualBrushHeight ||
    !areRetouchSlidersEqual(ra.global, rb.global) ||
    ra.perFace.length !== rb.perFace.length
  ) {
    return false;
  }
  for (let i = 0; i < ra.perFace.length; i += 1) {
    if (!areRetouchSlidersEqual(ra.perFace[i], rb.perFace[i])) return false;
  }
  if (ra.manualBrushData.length !== rb.manualBrushData.length) return false;
  for (let i = 0; i < ra.manualBrushData.length; i += 1) {
    if (ra.manualBrushData[i] !== rb.manualBrushData[i]) return false;
  }
  return true;
}

export function normalizeWbPresetKey(raw: unknown): WbPresetKey {
  return typeof raw === 'string' && WB_PRESET_KEYS.has(raw as WbPresetKey)
    ? (raw as WbPresetKey)
    : 'as_shot';
}

export function sanitizeHexColor(raw: unknown, fallback = '#FFFFFF'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9A-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return fallback;
}

function clampFinite(raw: unknown, min: number, max: number, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function normalizeTextAlign(raw: unknown): TextAlign {
  if (raw === 'left' || raw === 'right' || raw === 'center') return raw;
  return 'center';
}

export function createDefaultTextLayer(overrides: Partial<TextLayer> = {}): TextLayer {
  const fontDef = getTextFontDef(overrides.fontId || 'inter');
  return {
    id: typeof overrides.id === 'string' && overrides.id.trim() ? overrides.id : generateId('txt'),
    text: typeof overrides.text === 'string' ? overrides.text : 'Tap to edit',
    visible: overrides.visible !== undefined ? Boolean(overrides.visible) : true,
    x: clampFinite(overrides.x, -0.5, 1.5, 0.5),
    y: clampFinite(overrides.y, -0.5, 1.5, 0.5),
    fontSize: clampFinite(
      overrides.fontSize,
      TEXT_LIMITS.minFontSize,
      TEXT_LIMITS.maxFontSize,
      TEXT_LIMITS.defaultFontSize
    ),
    rotation: Number.isFinite(Number(overrides.rotation)) ? Number(overrides.rotation) : 0,
    fontId: fontDef.id,
    color: sanitizeHexColor(overrides.color, '#FFFFFF'),
    opacity: clampFinite(overrides.opacity, TEXT_LIMITS.minOpacity, TEXT_LIMITS.maxOpacity, 100),
    bold: Boolean(overrides.bold),
    italic: Boolean(overrides.italic),
    underline: Boolean(overrides.underline),
    align: normalizeTextAlign(overrides.align),
    letterSpacing: clampFinite(
      overrides.letterSpacing,
      TEXT_LIMITS.minLetterSpacing,
      TEXT_LIMITS.maxLetterSpacing,
      0
    ),
    lineHeight: clampFinite(
      overrides.lineHeight,
      TEXT_LIMITS.minLineHeight,
      TEXT_LIMITS.maxLineHeight,
      1.25
    ),
    shadowEnabled: overrides.shadowEnabled !== undefined ? Boolean(overrides.shadowEnabled) : true,
    shadowColor: sanitizeHexColor(overrides.shadowColor, '#000000'),
    shadowBlur: clampFinite(
      overrides.shadowBlur,
      TEXT_LIMITS.minShadowBlur,
      TEXT_LIMITS.maxShadowBlur,
      18
    ),
    shadowOffsetX: clampFinite(
      overrides.shadowOffsetX,
      TEXT_LIMITS.minShadowOffset,
      TEXT_LIMITS.maxShadowOffset,
      0
    ),
    shadowOffsetY: clampFinite(
      overrides.shadowOffsetY,
      TEXT_LIMITS.minShadowOffset,
      TEXT_LIMITS.maxShadowOffset,
      6
    ),
    outlineEnabled: Boolean(overrides.outlineEnabled),
    outlineColor: sanitizeHexColor(overrides.outlineColor, '#000000'),
    outlineWidth: clampFinite(
      overrides.outlineWidth,
      TEXT_LIMITS.minOutlineWidth,
      TEXT_LIMITS.maxOutlineWidth,
      8
    ),
    boxEnabled: Boolean(overrides.boxEnabled),
    boxColor: sanitizeHexColor(overrides.boxColor, '#0F172A'),
    boxOpacity: clampFinite(overrides.boxOpacity, 0, 100, 75),
    boxRadius: clampFinite(
      overrides.boxRadius,
      TEXT_LIMITS.minBoxRadius,
      TEXT_LIMITS.maxBoxRadius,
      24
    ),
    boxPadding: clampFinite(
      overrides.boxPadding,
      TEXT_LIMITS.minBoxPadding,
      TEXT_LIMITS.maxBoxPadding,
      36
    ),
  };
}

export function cloneTextLayer(layer: TextLayer): TextLayer {
  return createDefaultTextLayer(layer);
}

export function cloneTextLayers(layers?: TextLayer[] | null): TextLayer[] {
  if (!Array.isArray(layers)) return [];
  return layers
    .filter((item): item is TextLayer => Boolean(item && typeof item === 'object'))
    .slice(0, MAX_TEXT_LAYERS)
    .map((item) => createDefaultTextLayer(item));
}

export function createDefaultEditState(): EditState {
  return {
    exposure: 0,
    brightness: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    whiteBalancePreset: 'as_shot',
    temperature: 0,
    tint: 0,
    vibrance: 0,
    saturation: 0,
    texture: DETAIL_DEFAULTS.texture,
    clarity: DETAIL_DEFAULTS.clarity,
    dehaze: DETAIL_DEFAULTS.dehaze,
    sharpenAmount: DETAIL_DEFAULTS.sharpenAmount,
    sharpenRadius: DETAIL_DEFAULTS.sharpenRadius,
    sharpenDetail: DETAIL_DEFAULTS.sharpenDetail,
    sharpenMasking: DETAIL_DEFAULTS.sharpenMasking,
    nrLuminance: DETAIL_DEFAULTS.nrLuminance,
    nrColor: DETAIL_DEFAULTS.nrColor,
    vignetteAmount: EFFECTS_DEFAULTS.vignetteAmount,
    vignetteMidpoint: EFFECTS_DEFAULTS.vignetteMidpoint,
    vignetteRoundness: EFFECTS_DEFAULTS.vignetteRoundness,
    vignetteFeather: EFFECTS_DEFAULTS.vignetteFeather,
    grainAmount: EFFECTS_DEFAULTS.grainAmount,
    grainSize: EFFECTS_DEFAULTS.grainSize,
    grainRoughness: EFFECTS_DEFAULTS.grainRoughness,
    grainSeed: generatePhotoGrainSeed(),
    grading: createDefaultGrading(),
    hsl: createDefaultHsl(),
    curve: curveUtils.createDefaultCurves(),
    masks: [],
    spots: [],
    crop: createDefaultCrop(),
    rotation: 0,
    straighten: 0,
    perspective: createDefaultPerspective(),
    lensBlur: createDefaultLensBlurState(),
    retouch: createDefaultRetouchState(),
    textLayers: [],
  };
}

export function cloneEditState(state?: Partial<EditState> | null): EditState {
  const safe = state && typeof state === 'object' ? state : {};
  const validSeed =
    typeof safe.grainSeed === 'number' && Number.isFinite(safe.grainSeed) && safe.grainSeed > 0
      ? Math.floor(safe.grainSeed)
      : generatePhotoGrainSeed();
  const inferredWb: WbPresetKey =
    (safe.temperature || 0) !== 0 || (safe.tint || 0) !== 0 ? 'custom' : 'as_shot';
  return {
    ...createDefaultEditState(),
    ...safe,
    whiteBalancePreset: safe.whiteBalancePreset
      ? normalizeWbPresetKey(safe.whiteBalancePreset)
      : inferredWb,
    grainSeed: validSeed,
    grading: cloneGradingState(safe.grading),
    hsl: cloneHslState(safe.hsl),
    curve: curveUtils.cloneCurves(safe.curve),
    masks: maskUtils.cloneMasks(safe.masks),
    spots: spotUtils.cloneSpots(safe.spots),
    crop: sanitizeCrop(safe.crop),
    perspective: clonePerspectiveState(safe.perspective),
    lensBlur: cloneLensBlurState(safe.lensBlur),
    retouch: cloneRetouchState(safe.retouch),
    textLayers: cloneTextLayers(safe.textLayers),
  };
}

export function mergeWithDefaultEditState(saved?: Partial<EditState> | null): EditState {
  const base = createDefaultEditState();
  if (!saved || typeof saved !== 'object') return base;
  ADJUSTMENT_KEYS.forEach((key) => {
    const val = saved[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      base[key] = val;
    }
  });
  DETAIL_ALL_KEYS.forEach((key) => {
    const val = saved[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      base[key] = clampDetailValue(key, val);
    }
  });
  EFFECTS_ALL_KEYS.forEach((key) => {
    const val = saved[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      base[key] = clampEffectsValue(key, val);
    }
  });
  if (typeof saved.grainSeed === 'number' && Number.isFinite(saved.grainSeed) && saved.grainSeed > 0) {
    base.grainSeed = Math.floor(saved.grainSeed);
  }
  base.whiteBalancePreset = saved.whiteBalancePreset
    ? normalizeWbPresetKey(saved.whiteBalancePreset)
    : base.temperature !== 0 || base.tint !== 0
      ? 'custom'
      : 'as_shot';
  base.grading = cloneGradingState(saved.grading);
  base.hsl = cloneHslState(saved.hsl);
  base.curve = curveUtils.cloneCurves(saved.curve);
  base.masks = maskUtils.cloneMasks(saved.masks);
  base.spots = spotUtils.cloneSpots(saved.spots);
  if (typeof saved.rotation === 'number' && Number.isFinite(saved.rotation)) {
    base.rotation = (((Math.round(saved.rotation / 90) * 90) % 360) + 360) % 360;
  }
  if (typeof saved.straighten === 'number' && Number.isFinite(saved.straighten)) {
    base.straighten = Math.max(-45, Math.min(45, saved.straighten));
  }
  base.crop = sanitizeCrop(saved.crop);
  base.perspective = sanitizePerspective(saved.perspective);
  base.lensBlur = sanitizeLensBlurState(saved.lensBlur);
  base.retouch = sanitizeRetouchState(saved.retouch);
  base.textLayers = cloneTextLayers(saved.textLayers);
  return base;
}

export function extractAdjustmentValues(
  state: Partial<EditState>,
  options: { includeGrain?: boolean } = {}
): Partial<EditState> {
  const values: Partial<EditState> = {};
  ADJUSTMENT_KEYS.forEach((key) => {
    values[key] = state[key] || 0;
  });
  values.whiteBalancePreset = state.whiteBalancePreset
    ? normalizeWbPresetKey(state.whiteBalancePreset)
    : (values.temperature || 0) !== 0 || (values.tint || 0) !== 0
      ? 'custom'
      : 'as_shot';
  DETAIL_PRESET_KEYS.forEach((key) => {
    const v = state[key];
    values[key] =
      typeof v === 'number' && Number.isFinite(v) ? v : getAdjustmentDefaultValue(key);
  });
  VIGNETTE_KEYS.forEach((key) => {
    const v = state[key];
    values[key] =
      typeof v === 'number' && Number.isFinite(v)
        ? clampEffectsValue(key, v)
        : getAdjustmentDefaultValue(key);
  });
  if (options && options.includeGrain) {
    GRAIN_KEYS.forEach((key) => {
      const v = state[key];
      values[key] =
        typeof v === 'number' && Number.isFinite(v)
          ? clampEffectsValue(key, v)
          : getAdjustmentDefaultValue(key);
    });
  }
  values.grading = cloneGradingState(state.grading);
  values.hsl = cloneHslState(state.hsl);
  values.curve = curveUtils.cloneCurves(state.curve);
  if (state.lensBlur && isLensBlurActive(state.lensBlur)) {
    values.lensBlur = cloneLensBlurState(state.lensBlur);
  }
  if (state.retouch && isRetouchActive(state.retouch)) {
    values.retouch = cloneRetouchState(state.retouch);
  }
  return values;
}

export function hasGradingEdits(grading?: Partial<GradingState> | null): boolean {
  if (!grading || typeof grading !== 'object') return false;
  const bl =
    typeof grading.blending === 'number' && Number.isFinite(grading.blending) ? grading.blending : 50;
  const ba =
    typeof grading.balance === 'number' && Number.isFinite(grading.balance) ? grading.balance : 0;
  if (bl !== 50 || ba !== 0) return true;
  return GRADING_WHEEL_KEYS.some((zone) => {
    const w = grading[zone];
    return Boolean(w && ((w.sat || 0) > 0 || (w.lum || 0) !== 0));
  });
}

export function doesEditStateHaveEdits(state?: Partial<EditState> | null): boolean {
  const target = state || {};
  const defaults = createDefaultEditState();
  const anySliderChanged = ADJUSTMENT_KEYS.some(
    (key) => (target[key] || 0) !== (defaults[key] || 0)
  );
  const anyDetailChanged = DETAIL_ALL_KEYS.some((key) => {
    const def = getAdjustmentDefaultValue(key);
    const raw = target[key];
    const val = typeof raw === 'number' && Number.isFinite(raw) ? raw : def;
    return Math.abs(val - def) > 1e-4;
  });
  const anyEffectsChanged = EFFECTS_ALL_KEYS.some((key) => {
    const def = getAdjustmentDefaultValue(key);
    const raw = target[key];
    const val = typeof raw === 'number' && Number.isFinite(raw) ? raw : def;
    return Math.abs(val - def) > 1e-4;
  });
  const anyGradingChanged = hasGradingEdits(target.grading);
  const targetHsl = target.hsl || ({} as Partial<HslState>);
  const anyHslChanged = HSL_COLOR_KEYS.some((color) => {
    const band = targetHsl[color];
    return band ? HSL_PROPS.some((prop) => (band[prop] || 0) !== 0) : false;
  });
  const anyCurveChanged = curveUtils.hasAnyCurveEdits(target.curve);
  const anyMasksChanged = Array.isArray(target.masks) && target.masks.length > 0;
  const anySpotsChanged = Array.isArray(target.spots) && target.spots.length > 0;
  const anyTextChanged = Array.isArray(target.textLayers) && target.textLayers.length > 0;
  const crop = target.crop || defaults.crop;
  const cropChanged =
    crop.aspect !== 'free' ||
    Math.abs(crop.x) > 0.001 ||
    Math.abs(crop.y) > 0.001 ||
    Math.abs(crop.width - 1) > 0.001 ||
    Math.abs(crop.height - 1) > 0.001;

  const anyPerspectiveChanged = !isPerspectiveIdentity(target.perspective);
  const anyLensBlurChanged = isLensBlurActive(target.lensBlur);
  const anyRetouchChanged = isRetouchActive(target.retouch);
  return (
    anySliderChanged ||
    anyDetailChanged ||
    anyEffectsChanged ||
    anyGradingChanged ||
    anyHslChanged ||
    anyCurveChanged ||
    anyMasksChanged ||
    anySpotsChanged ||
    anyTextChanged ||
    (target.rotation || 0) !== 0 ||
    Math.abs(target.straighten || 0) > 0.001 ||
    anyPerspectiveChanged ||
    anyLensBlurChanged ||
    anyRetouchChanged ||
    cropChanged
  );
}

export function areCurvesEqual(
  a?: Partial<EditState['curve']> | null,
  b?: Partial<EditState['curve']> | null
): boolean {
  return JSON.stringify(curveUtils.cloneCurves(a)) === JSON.stringify(curveUtils.cloneCurves(b));
}

export const PENDING_TOOL_KEYS = new Set<PendingToolKey>([
  'crop',
  'geometry',
  'masks',
  'spot',
  'lensBlur',
  'retouch',
  'text',
]);

export function isPendingToolKey(tab: string | null | undefined): tab is PendingToolKey {
  return typeof tab === 'string' && PENDING_TOOL_KEYS.has(tab as PendingToolKey);
}

export function cloneMasksList(masks?: MaskItem[] | null): MaskItem[] {
  return maskUtils.cloneMasks(masks);
}

export function cloneSpotsList(spots?: SpotItem[] | null): SpotItem[] {
  return spotUtils.cloneSpots(spots);
}

export function areCropsEqual(a?: CropState | null, b?: CropState | null): boolean {
  const ca = a || createDefaultCrop();
  const cb = b || createDefaultCrop();
  if (ca.aspect !== cb.aspect) return false;
  if (
    Math.abs((ca.x || 0) - (cb.x || 0)) > 1e-4 ||
    Math.abs((ca.y || 0) - (cb.y || 0)) > 1e-4 ||
    Math.abs((ca.width || 1) - (cb.width || 1)) > 1e-4 ||
    Math.abs((ca.height || 1) - (cb.height || 1)) > 1e-4
  ) {
    return false;
  }
  if (ca.aspect === 'custom' && (ca.customW !== cb.customW || ca.customH !== cb.customH)) {
    return false;
  }
  return true;
}

export function areMasksEqual(a?: MaskItem[] | null, b?: MaskItem[] | null): boolean {
  const ma = Array.isArray(a) ? a : [];
  const mb = Array.isArray(b) ? b : [];
  if (ma.length !== mb.length) return false;
  for (let i = 0; i < ma.length; i += 1) {
    const x = ma[i];
    const y = mb[i];
    if (!x || !y || x.type !== y.type || x.id !== y.id) return false;
    if ((x.name || '') !== (y.name || '') || (x.visible !== false) !== (y.visible !== false)) {
      return false;
    }
    for (let k = 0; k < maskUtils.MASK_ADJUST_KEYS.length; k += 1) {
      const prop = maskUtils.MASK_ADJUST_KEYS[k] as keyof MaskItem;
      if (((x[prop] as number) || 0) !== ((y[prop] as number) || 0)) return false;
    }
    if (x.type === 'linear' && y.type === 'linear') {
      if (x.x1 !== y.x1 || x.y1 !== y.y1 || x.x2 !== y.x2 || x.y2 !== y.y2) return false;
    } else if (x.type === 'radial' && y.type === 'radial') {
      if (
        x.cx !== y.cx ||
        x.cy !== y.cy ||
        x.rx !== y.rx ||
        x.ry !== y.ry ||
        x.angle !== y.angle ||
        x.feather !== y.feather ||
        Boolean(x.invert) !== Boolean(y.invert)
      ) {
        return false;
      }
    } else if (x.type === 'brush' && y.type === 'brush') {
      if (
        x.brushSize !== y.brushSize ||
        x.feather !== y.feather ||
        x.flow !== y.flow ||
        x.maskWidth !== y.maskWidth ||
        x.maskHeight !== y.maskHeight
      ) {
        return false;
      }
      const dx = x.maskData;
      const dy = y.maskData;
      if (!dx || !dy || dx.length !== dy.length) return false;
      for (let j = 0; j < dx.length; j += 1) {
        if (dx[j] !== dy[j]) return false;
      }
    } else if (
      x.type.startsWith('ai_') &&
      y.type.startsWith('ai_') &&
      'maskData' in x &&
      'maskData' in y
    ) {
      const ax = x as AiMask;
      const ay = y as AiMask;
      if (
        ax.brushSize !== ay.brushSize ||
        ax.feather !== ay.feather ||
        ax.smoothEdges !== ay.smoothEdges ||
        Boolean(ax.invert) !== Boolean(ay.invert) ||
        ax.maskWidth !== ay.maskWidth ||
        ax.maskHeight !== ay.maskHeight ||
        (ax.personCount ?? 0) !== (ay.personCount ?? 0) ||
        (ax.personIndex ?? -1) !== (ay.personIndex ?? -1)
      ) {
        return false;
      }
      const dx = ax.maskData;
      const dy = ay.maskData;
      if (!dx || !dy || dx.length !== dy.length) return false;
      for (let j = 0; j < dx.length; j += 1) {
        if (dx[j] !== dy[j]) return false;
      }
      const bx = ax.baseData;
      const by = ay.baseData;
      if (!bx || !by || bx.length !== by.length) return false;
      for (let j = 0; j < bx.length; j += 1) {
        if (bx[j] !== by[j]) return false;
      }
      const tpx = ax.tapPoints || [];
      const tpy = ay.tapPoints || [];
      if (tpx.length !== tpy.length) return false;
      for (let j = 0; j < tpx.length; j += 1) {
        if (
          Math.abs(tpx[j].x - tpy[j].x) > 1e-4 ||
          Math.abs(tpx[j].y - tpy[j].y) > 1e-4
        ) {
          return false;
        }
      }
    }
  }
  return true;
}

export function areSpotsEqual(a?: SpotItem[] | null, b?: SpotItem[] | null): boolean {
  const sa = Array.isArray(a) ? a : [];
  const sb = Array.isArray(b) ? b : [];
  if (sa.length !== sb.length) return false;
  for (let i = 0; i < sa.length; i += 1) {
    const x = sa[i];
    const y = sb[i];
    if (!x || !y) return false;
    if (
      x.mode !== y.mode ||
      Math.abs((x.x || 0) - (y.x || 0)) > 1e-4 ||
      Math.abs((x.y || 0) - (y.y || 0)) > 1e-4 ||
      Math.abs((x.sourceX || 0) - (y.sourceX || 0)) > 1e-4 ||
      Math.abs((x.sourceY || 0) - (y.sourceY || 0)) > 1e-4 ||
      Math.abs((x.radius || 0) - (y.radius || 0)) > 1e-5 ||
      Math.abs((x.opacity || 0) - (y.opacity || 0)) > 1e-2
    ) {
      return false;
    }
  }
  return true;
}

export function areGradingStatesEqual(
  a?: Partial<GradingState> | null,
  b?: Partial<GradingState> | null
): boolean {
  const ga = cloneGradingState(a);
  const gb = cloneGradingState(b);
  if (ga.blending !== gb.blending || ga.balance !== gb.balance) return false;
  for (let i = 0; i < GRADING_WHEEL_KEYS.length; i += 1) {
    const z = GRADING_WHEEL_KEYS[i];
    if (ga[z].hue !== gb[z].hue || ga[z].sat !== gb[z].sat || ga[z].lum !== gb[z].lum) {
      return false;
    }
  }
  return true;
}

export function areEditStatesEqual(
  a?: Partial<EditState> | null,
  b?: Partial<EditState> | null
): boolean {
  if (!a || !b) return false;
  for (let i = 0; i < ADJUSTMENT_KEYS.length; i += 1) {
    const k = ADJUSTMENT_KEYS[i];
    if ((a[k] || 0) !== (b[k] || 0)) return false;
  }
  for (let i = 0; i < DETAIL_ALL_KEYS.length; i += 1) {
    const k = DETAIL_ALL_KEYS[i];
    const def = getAdjustmentDefaultValue(k);
    const va = typeof a[k] === 'number' && Number.isFinite(a[k]) ? (a[k] as number) : def;
    const vb = typeof b[k] === 'number' && Number.isFinite(b[k]) ? (b[k] as number) : def;
    if (Math.abs(va - vb) > 1e-4) return false;
  }
  for (let i = 0; i < EFFECTS_ALL_KEYS.length; i += 1) {
    const k = EFFECTS_ALL_KEYS[i];
    const def = getAdjustmentDefaultValue(k);
    const va = typeof a[k] === 'number' && Number.isFinite(a[k]) ? (a[k] as number) : def;
    const vb = typeof b[k] === 'number' && Number.isFinite(b[k]) ? (b[k] as number) : def;
    if (Math.abs(va - vb) > 1e-4) return false;
  }
  if (!areGradingStatesEqual(a.grading, b.grading)) return false;
  if ((a.rotation || 0) !== (b.rotation || 0)) return false;
  if (Math.abs((a.straighten || 0) - (b.straighten || 0)) > 1e-4) return false;
  const ca = a.crop || createDefaultCrop();
  const cb = b.crop || createDefaultCrop();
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
    const ha = a.hsl?.[cKey];
    const hb = b.hsl?.[cKey];
    for (let p = 0; p < HSL_PROPS.length; p += 1) {
      const prop = HSL_PROPS[p];
      if ((ha?.[prop] || 0) !== (hb?.[prop] || 0)) return false;
    }
  }
  if (!areCurvesEqual(a.curve, b.curve)) return false;
  if (!areMasksEqual(a.masks, b.masks)) return false;
  if (!areSpotsEqual(a.spots, b.spots)) return false;
  if (!arePerspectivesEqual(a.perspective, b.perspective)) return false;
  if (!areLensBlurStatesEqual(a.lensBlur, b.lensBlur)) return false;
  if (!areRetouchStatesEqual(a.retouch, b.retouch)) return false;
  return areTextLayersEqual(a.textLayers, b.textLayers);
}

export function areTextLayersEqual(a?: TextLayer[] | null, b?: TextLayer[] | null): boolean {
  const ta = Array.isArray(a) ? a : [];
  const tb = Array.isArray(b) ? b : [];
  if (ta.length !== tb.length) return false;
  for (let i = 0; i < ta.length; i += 1) {
    const x = ta[i];
    const y = tb[i];
    if (!x || !y) return false;
    if (
      x.id !== y.id ||
      x.text !== y.text ||
      Boolean(x.visible) !== Boolean(y.visible) ||
      Math.abs((x.x || 0) - (y.x || 0)) > 1e-4 ||
      Math.abs((x.y || 0) - (y.y || 0)) > 1e-4 ||
      Math.abs((x.fontSize || 0) - (y.fontSize || 0)) > 1e-4 ||
      Math.abs((x.rotation || 0) - (y.rotation || 0)) > 1e-2 ||
      x.fontId !== y.fontId ||
      x.color !== y.color ||
      Math.abs((x.opacity ?? 100) - (y.opacity ?? 100)) > 0.1 ||
      Boolean(x.bold) !== Boolean(y.bold) ||
      Boolean(x.italic) !== Boolean(y.italic) ||
      Boolean(x.underline) !== Boolean(y.underline) ||
      x.align !== y.align ||
      Math.abs((x.letterSpacing || 0) - (y.letterSpacing || 0)) > 1e-3 ||
      Math.abs((x.lineHeight || 1.25) - (y.lineHeight || 1.25)) > 1e-3 ||
      Boolean(x.shadowEnabled) !== Boolean(y.shadowEnabled) ||
      x.shadowColor !== y.shadowColor ||
      Math.abs((x.shadowBlur || 0) - (y.shadowBlur || 0)) > 0.1 ||
      Math.abs((x.shadowOffsetX || 0) - (y.shadowOffsetX || 0)) > 0.1 ||
      Math.abs((x.shadowOffsetY || 0) - (y.shadowOffsetY || 0)) > 0.1 ||
      Boolean(x.outlineEnabled) !== Boolean(y.outlineEnabled) ||
      x.outlineColor !== y.outlineColor ||
      Math.abs((x.outlineWidth || 0) - (y.outlineWidth || 0)) > 0.1 ||
      Boolean(x.boxEnabled) !== Boolean(y.boxEnabled) ||
      x.boxColor !== y.boxColor ||
      Math.abs((x.boxOpacity ?? 75) - (y.boxOpacity ?? 75)) > 0.1 ||
      Math.abs((x.boxRadius || 0) - (y.boxRadius || 0)) > 0.1 ||
      Math.abs((x.boxPadding || 0) - (y.boxPadding || 0)) > 0.1
    ) {
      return false;
    }
  }
  return true;
}

export function formatSliderReadout(key: string, val: number): string {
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

const HISTORY_KEY_LABELS: Record<string, string> = {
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
  straighten: 'Straighten',
};

export function formatCropAspectLabel(aspect?: CropAspectKey | string | null): string {
  if (!aspect || aspect === 'free') return 'Free';
  if (aspect === 'original') return 'Original';
  if (aspect === 'custom') return 'Custom';
  return aspect;
}

export function deriveHistoryStepLabel(prev: EditState | null, next: EditState): string {
  if (!prev) return 'Original';
  if (!doesEditStateHaveEdits(next)) return 'Reset all edits';

  const changedScalarKeys: string[] = [];
  ([...ADJUSTMENT_KEYS, ...DETAIL_ALL_KEYS, ...EFFECTS_ALL_KEYS] as const).forEach((k) => {
    const def = getAdjustmentDefaultValue(k);
    const pa = prev[k];
    const pb = next[k];
    const va = typeof pa === 'number' && Number.isFinite(pa) ? pa : def;
    const vb = typeof pb === 'number' && Number.isFinite(pb) ? pb : def;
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
    arePerspectivesEqual(prev.perspective, next.perspective) &&
    areLensBlurStatesEqual(prev.lensBlur, next.lensBlur) &&
    areRetouchStatesEqual(prev.retouch, next.retouch) &&
    areTextLayersEqual(prev.textLayers, next.textLayers) &&
    prev.rotation === next.rotation &&
    Math.abs((prev.straighten || 0) - (next.straighten || 0)) <= 1e-4
  ) {
    const key = changedScalarKeys[0];
    const title = HISTORY_KEY_LABELS[key] || key;
    const valStr = formatSliderReadout(key, Number(next[key as keyof EditState] || 0));
    return `${title} ${valStr}`;
  }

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
    if (ga.balance !== gb.balance) {
      return `Grading Balance ${gb.balance > 0 ? '+' + gb.balance : gb.balance}`;
    }
    return 'Color Grading';
  }

  for (let i = 0; i < HSL_COLOR_KEYS.length; i += 1) {
    const color = HSL_COLOR_KEYS[i];
    const ha = prev.hsl?.[color];
    const hb = next.hsl?.[color];
    for (let p = 0; p < HSL_PROPS.length; p += 1) {
      const prop = HSL_PROPS[p];
      if ((ha?.[prop] || 0) !== (hb?.[prop] || 0)) {
        const colorName = HSL_COLOR_LABELS[color] || color;
        const propName = prop === 'hue' ? 'Hue' : prop === 'sat' ? 'Sat' : 'Lum';
        const val = hb?.[prop] || 0;
        return `HSL ${colorName} ${propName} ${val > 0 ? '+' + val : val}`;
      }
    }
  }

  if (!areCurvesEqual(prev.curve, next.curve)) {
    const chLabels = { rgb: 'RGB', red: 'Red', green: 'Green', blue: 'Blue' } as const;
    const channels = ['rgb', 'red', 'green', 'blue'] as const;
    for (let i = 0; i < channels.length; i += 1) {
      const ch = channels[i];
      const ca = prev.curve?.[ch] || [];
      const cb = next.curve?.[ch] || [];
      if (JSON.stringify(ca) !== JSON.stringify(cb)) {
        return curveUtils.isChannelCurveIdentity(cb)
          ? `Reset Curve ${chLabels[ch]}`
          : `Curve ${chLabels[ch]}`;
      }
    }
    return 'Tone Curve';
  }

  if (!areMasksEqual(prev.masks, next.masks)) {
    const ma = Array.isArray(prev.masks) ? prev.masks : [];
    const mb = Array.isArray(next.masks) ? next.masks : [];
    if (mb.length > ma.length) {
      const added = mb[mb.length - 1];
      const kindMap: Record<string, string> = {
        radial: 'Radial',
        brush: 'Brush',
        linear: 'Linear',
        ai_subject: 'AI Subject',
        ai_background: 'AI Background',
        ai_sky: 'AI Sky',
        ai_people: 'AI People',
        ai_skin: 'AI Skin',
        ai_tap: 'AI Tap Select',
      };
      const kind = (added?.type && kindMap[added.type]) || 'Linear';
      return `${kind} Mask added`;
    }
    if (mb.length < ma.length) return 'Mask deleted';
    return 'Mask edited';
  }

  if (!areSpotsEqual(prev.spots, next.spots)) {
    const sa = Array.isArray(prev.spots) ? prev.spots : [];
    const sb = Array.isArray(next.spots) ? next.spots : [];
    if (sb.length > sa.length) {
      const added = sb[sb.length - 1];
      return added?.mode === 'clone' ? 'Spot clone added' : 'Spot heal added';
    }
    if (sb.length < sa.length) return 'Spot deleted';
    return 'Spot edited';
  }

  if (!areTextLayersEqual(prev.textLayers, next.textLayers)) {
    const ta = Array.isArray(prev.textLayers) ? prev.textLayers : [];
    const tb = Array.isArray(next.textLayers) ? next.textLayers : [];
    if (tb.length > ta.length) return 'Text added';
    if (tb.length < ta.length) return 'Text deleted';
    return 'Text edited';
  }

  const rotChanged = prev.rotation !== next.rotation;
  const strChanged = Math.abs((prev.straighten || 0) - (next.straighten || 0)) > 1e-4;
  const ca = prev.crop || createDefaultCrop();
  const cb = next.crop || createDefaultCrop();
  const cropChanged =
    ca.aspect !== cb.aspect ||
    Math.abs((ca.x || 0) - (cb.x || 0)) > 1e-4 ||
    Math.abs((ca.y || 0) - (cb.y || 0)) > 1e-4 ||
    Math.abs((ca.width || 1) - (cb.width || 1)) > 1e-4 ||
    Math.abs((ca.height || 1) - (cb.height || 1)) > 1e-4;

  if (!arePerspectivesEqual(prev.perspective, next.perspective)) {
    return 'Perspective adjusted';
  }

  if (!areLensBlurStatesEqual(prev.lensBlur, next.lensBlur)) {
    if (!prev.lensBlur?.enabled && next.lensBlur?.enabled) return 'Lens Blur enabled';
    if (prev.lensBlur?.enabled && !next.lensBlur?.enabled) return 'Lens Blur off';
    return 'Lens Blur';
  }

  if (!areRetouchStatesEqual(prev.retouch, next.retouch)) {
    if (!prev.retouch?.enabled && next.retouch?.enabled) return 'Retouch enabled';
    if (prev.retouch?.enabled && !next.retouch?.enabled) return 'Retouch off';
    return 'Retouch';
  }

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

export function buildCopyEditsPayload(
  sourceState: EditState,
  selectedGroups: CopyGroupKey[]
): CopiedEditsPayload {
  const groupSet = new Set(selectedGroups);
  const values: Record<string, unknown> = {};

  if (groupSet.has('light')) {
    LIGHT_KEYS.forEach((k) => {
      values[k] = sourceState[k] || 0;
    });
  }
  if (groupSet.has('color')) {
    values.whiteBalancePreset = normalizeWbPresetKey(sourceState.whiteBalancePreset);
    COLOR_SLIDER_KEYS.forEach((k) => {
      values[k] = sourceState[k] || 0;
    });
  }
  if (groupSet.has('hsl')) {
    values.hsl = cloneHslState(sourceState.hsl);
  }
  if (groupSet.has('curve')) {
    values.curve = curveUtils.cloneCurves(sourceState.curve);
  }
  if (groupSet.has('detail')) {
    DETAIL_ALL_KEYS.forEach((k) => {
      const val = sourceState[k];
      values[k] =
        typeof val === 'number' && Number.isFinite(val)
          ? clampDetailValue(k, val)
          : getAdjustmentDefaultValue(k);
    });
  }
  if (groupSet.has('effects')) {
    EFFECTS_ALL_KEYS.forEach((k) => {
      const val = sourceState[k];
      values[k] =
        typeof val === 'number' && Number.isFinite(val)
          ? clampEffectsValue(k, val)
          : getAdjustmentDefaultValue(k);
    });
  }
  if (groupSet.has('grading')) {
    values.grading = cloneGradingState(sourceState.grading);
  }
  if (groupSet.has('crop')) {
    values.crop = sanitizeCrop(sourceState.crop);
    values.rotation = sourceState.rotation || 0;
    values.straighten = sourceState.straighten || 0;
    values.perspective = clonePerspectiveState(sourceState.perspective);
  }
  if (groupSet.has('masks')) {
    values.masks = maskUtils.cloneMasks(sourceState.masks);
  }
  if (groupSet.has('spots')) {
    values.spots = spotUtils.cloneSpots(sourceState.spots);
  }
  if (groupSet.has('lensBlur')) {
    values.lensBlur = cloneLensBlurState(sourceState.lensBlur);
  }
  if (groupSet.has('retouch')) {
    values.retouch = cloneRetouchState(sourceState.retouch);
  }

  return {
    groups: selectedGroups,
    values,
  };
}

export function applyCopiedEditsToState(
  targetState: Partial<EditState>,
  copiedPayload: CopiedEditsPayload
): EditState {
  const merged = mergeWithDefaultEditState(targetState);
  const keptSeed = merged.grainSeed || generatePhotoGrainSeed();
  const groupSet = new Set(copiedPayload.groups);
  const v = copiedPayload.values;

  if (groupSet.has('light')) {
    LIGHT_KEYS.forEach((k) => {
      if (typeof v[k] === 'number' && Number.isFinite(v[k] as number)) {
        merged[k] = v[k] as number;
      }
    });
  }
  if (groupSet.has('color')) {
    if (v.whiteBalancePreset) {
      merged.whiteBalancePreset = normalizeWbPresetKey(v.whiteBalancePreset);
    }
    COLOR_SLIDER_KEYS.forEach((k) => {
      if (typeof v[k] === 'number' && Number.isFinite(v[k] as number)) {
        merged[k] = v[k] as number;
      }
    });
  }
  if (groupSet.has('hsl') && v.hsl) {
    merged.hsl = cloneHslState(v.hsl as HslState);
  }
  if (groupSet.has('curve') && v.curve) {
    merged.curve = curveUtils.cloneCurves(v.curve as EditState['curve']);
  }
  if (groupSet.has('detail')) {
    DETAIL_ALL_KEYS.forEach((k) => {
      if (typeof v[k] === 'number' && Number.isFinite(v[k] as number)) {
        merged[k] = clampDetailValue(k, v[k]);
      }
    });
  }
  if (groupSet.has('effects')) {
    EFFECTS_ALL_KEYS.forEach((k) => {
      if (typeof v[k] === 'number' && Number.isFinite(v[k] as number)) {
        merged[k] = clampEffectsValue(k, v[k]);
      }
    });
  }
  if (groupSet.has('grading') && v.grading) {
    merged.grading = cloneGradingState(v.grading as GradingState);
  }
  if (groupSet.has('crop')) {
    if (v.crop) merged.crop = sanitizeCrop(v.crop as CropState);
    if (typeof v.rotation === 'number' && Number.isFinite(v.rotation)) {
      merged.rotation = (((Math.round(v.rotation / 90) * 90) % 360) + 360) % 360;
    }
    if (typeof v.straighten === 'number' && Number.isFinite(v.straighten)) {
      merged.straighten = Math.max(-45, Math.min(45, v.straighten));
    }
    if (v.perspective) {
      merged.perspective = sanitizePerspective(v.perspective as PerspectiveState);
    }
  }
  if (groupSet.has('masks') && Array.isArray(v.masks)) {
    merged.masks = maskUtils.cloneMasks(v.masks);
  }
  if (groupSet.has('spots') && Array.isArray(v.spots)) {
    merged.spots = spotUtils.cloneSpots(v.spots);
  }
  if (groupSet.has('lensBlur') && v.lensBlur) {
    merged.lensBlur = cloneLensBlurState(v.lensBlur as EditState['lensBlur']);
  }
  if (groupSet.has('retouch') && v.retouch) {
    merged.retouch = cloneRetouchState(v.retouch as EditState['retouch']);
  }

  merged.grainSeed = keptSeed;
  return merged;
}
