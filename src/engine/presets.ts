import { curveUtils } from './index';
import {
  ADJUSTMENT_KEYS,
  areCurvesEqual,
  areGradingStatesEqual,
  areLensBlurStatesEqual,
  areRetouchStatesEqual,
  clampDetailValue,
  clampEffectsValue,
  cloneEditState,
  cloneGradingState,
  cloneHslState,
  DETAIL_ALL_KEYS,
  DETAIL_PRESET_KEYS,
  EFFECTS_ALL_KEYS,
  getAdjustmentDefaultValue,
  GRAIN_KEYS,
  GRADING_WHEEL_KEYS,
  HSL_COLOR_KEYS,
  HSL_PROPS,
  isLensBlurActive,
  isRetouchActive,
  normalizeWbPresetKey,
  RETOUCH_SLIDER_KEYS,
  sanitizeLensBlurState,
  sanitizeRetouchSliders,
  sanitizeRetouchState,
  serializeLensBlurForJson,
  serializeRetouchForJson,
  VIGNETTE_KEYS,
} from './editState';
import type {
  CurveChannelKey,
  CurvePoint,
  EditState,
  GradingState,
  GradingWheel,
  HslColorKey,
  HslState,
  PresetCategory,
  PresetRecord,
  PresetSettings,
} from '../types/editor';

export const USER_PRESETS_STORAGE_KEY = 'vse_user_presets_v1';
export const FAVORITE_PRESETS_STORAGE_KEY = 'vse_fav_presets';

export type PresetFilterCategory =
  | 'All'
  | 'Favorites'
  | 'Portrait'
  | 'Landscape'
  | 'Black & White'
  | 'Film & Vintage'
  | 'Cinematic'
  | 'Creative';

export const PRESET_FILTER_CATEGORIES: PresetFilterCategory[] = [
  'All',
  'Favorites',
  'Portrait',
  'Landscape',
  'Black & White',
  'Film & Vintage',
  'Cinematic',
  'Creative',
];

export interface BuiltinPresetEntry extends PresetRecord {
  id: string;
  name: string;
  category: PresetCategory;
  builtIn: true;
  settings: PresetSettings;
}

/**
 * 50 built-in curated presets across 6 categories (plus the 7 original
 * legacy built-in presets under 'Classic' so existing user references stay valid).
 */
export const BUILTIN_PRESETS: BuiltinPresetEntry[] = [
  // ========================================================================
  // PORTRAIT (9)
  // ========================================================================
  {
    id: 'builtin_portrait_soft_skin',
    name: 'Soft Skin',
    category: 'Portrait',
    builtIn: true,
    settings: {
      exposure: 6,
      contrast: -6,
      highlights: -12,
      shadows: 16,
      temperature: 6,
      texture: -22,
      clarity: -6,
      hsl: {
        orange: { sat: -6, lum: 10 },
      },
    },
  },
  {
    id: 'builtin_portrait_warm_glow',
    name: 'Warm Glow',
    category: 'Portrait',
    builtIn: true,
    settings: {
      exposure: 8,
      contrast: 4,
      highlights: -14,
      shadows: 18,
      temperature: 16,
      tint: 4,
      vibrance: 10,
      clarity: -10,
      vignetteAmount: -12,
      vignetteFeather: 75,
      grading: {
        highlights: { hue: 38, sat: 16, lum: 4 },
      },
    },
  },
  {
    id: 'builtin_portrait_clean_beauty',
    name: 'Clean Beauty',
    category: 'Portrait',
    builtIn: true,
    settings: {
      exposure: 10,
      contrast: 6,
      highlights: -10,
      shadows: 14,
      whites: 10,
      vibrance: 10,
      texture: -12,
      sharpenAmount: 22,
      hsl: {
        orange: { sat: -8, lum: 12 },
      },
    },
  },
  {
    id: 'builtin_portrait_golden_portrait',
    name: 'Golden Portrait',
    category: 'Portrait',
    builtIn: true,
    settings: {
      exposure: 4,
      contrast: 10,
      highlights: -14,
      shadows: 20,
      temperature: 22,
      tint: 4,
      vibrance: 16,
      grading: {
        shadows: { hue: 28, sat: 10, lum: 0 },
        highlights: { hue: 42, sat: 24, lum: 6 },
      },
    },
  },
  {
    id: 'builtin_portrait_studio_pop',
    name: 'Studio Pop',
    category: 'Portrait',
    builtIn: true,
    settings: {
      contrast: 18,
      highlights: -14,
      shadows: 14,
      whites: 10,
      blacks: -8,
      texture: 8,
      clarity: 12,
      sharpenAmount: 32,
      vignetteAmount: -14,
    },
  },
  {
    id: 'builtin_portrait_matte_skin',
    name: 'Matte Skin',
    category: 'Portrait',
    builtIn: true,
    settings: {
      contrast: -12,
      highlights: -18,
      shadows: 16,
      blacks: 24,
      texture: -20,
      saturation: -8,
      hsl: {
        orange: { sat: -10, lum: 8 },
      },
      curve: {
        rgb: [
          { x: 0, y: 0.05 },
          { x: 0.25, y: 0.23 },
          { x: 0.75, y: 0.77 },
          { x: 1, y: 0.96 },
        ],
      },
    },
  },
  {
    id: 'builtin_portrait_rosy_cheeks',
    name: 'Rosy Cheeks',
    category: 'Portrait',
    builtIn: true,
    settings: {
      exposure: 6,
      highlights: -10,
      shadows: 12,
      tint: 8,
      texture: -10,
      hsl: {
        red: { hue: 8, sat: 20, lum: 4 },
        orange: { lum: 10 },
      },
      grading: {
        midtones: { hue: 345, sat: 10, lum: 2 },
      },
    },
  },
  {
    id: 'builtin_portrait_natural_light',
    name: 'Natural Light',
    category: 'Portrait',
    builtIn: true,
    settings: {
      exposure: 8,
      highlights: -14,
      shadows: 18,
      whites: 6,
      temperature: 6,
      vibrance: 12,
      clarity: 6,
      sharpenAmount: 18,
    },
  },
  {
    id: 'builtin_bright_airy',
    name: 'Bright & Airy',
    category: 'Portrait',
    builtIn: true,
    settings: {
      exposure: 20,
      brightness: 14,
      contrast: -10,
      highlights: -18,
      shadows: 34,
      whites: 18,
      blacks: 12,
      temperature: 8,
      tint: 4,
      vibrance: 14,
      saturation: 6,
    },
  },

  // ========================================================================
  // LANDSCAPE (9)
  // ========================================================================
  {
    id: 'builtin_landscape_vivid_nature',
    name: 'Vivid Nature',
    category: 'Landscape',
    builtIn: true,
    settings: {
      contrast: 14,
      highlights: -12,
      shadows: 12,
      vibrance: 26,
      saturation: 10,
      clarity: 14,
      dehaze: 10,
      hsl: {
        green: { hue: 8, sat: 20, lum: 4 },
        blue: { sat: 16, lum: -6 },
      },
    },
  },
  {
    id: 'builtin_landscape_deep_forest',
    name: 'Deep Forest',
    category: 'Landscape',
    builtIn: true,
    settings: {
      exposure: -6,
      contrast: 16,
      shadows: 12,
      blacks: -12,
      clarity: 16,
      dehaze: 12,
      vignetteAmount: -18,
      hsl: {
        green: { hue: 18, sat: 14, lum: -14 },
        yellow: { hue: 20, sat: -12, lum: -8 },
      },
    },
  },
  {
    id: 'builtin_landscape_blue_sky',
    name: 'Blue Sky',
    category: 'Landscape',
    builtIn: true,
    settings: {
      contrast: 12,
      highlights: -20,
      temperature: -8,
      vibrance: 18,
      dehaze: 18,
      sharpenAmount: 24,
      hsl: {
        aqua: { sat: 16, lum: -6 },
        blue: { hue: -6, sat: 28, lum: -16 },
      },
    },
  },
  {
    id: 'builtin_landscape_golden_hour',
    name: 'Golden Hour',
    category: 'Landscape',
    builtIn: true,
    settings: {
      exposure: 6,
      highlights: -18,
      shadows: 22,
      temperature: 26,
      tint: 8,
      vibrance: 20,
      hsl: {
        orange: { sat: 16, lum: 6 },
        yellow: { hue: -14, sat: 18 },
      },
      grading: {
        shadows: { hue: 26, sat: 12, lum: 0 },
        highlights: { hue: 40, sat: 24, lum: 4 },
      },
    },
  },
  {
    id: 'builtin_landscape_misty_morning',
    name: 'Misty Morning',
    category: 'Landscape',
    builtIn: true,
    settings: {
      exposure: 8,
      contrast: -12,
      highlights: -16,
      shadows: 20,
      temperature: -10,
      saturation: -16,
      clarity: -10,
      dehaze: -22,
      grading: {
        highlights: { hue: 200, sat: 12, lum: 4 },
      },
    },
  },
  {
    id: 'builtin_landscape_sunset_blaze',
    name: 'Sunset Blaze',
    category: 'Landscape',
    builtIn: true,
    settings: {
      contrast: 16,
      highlights: -24,
      shadows: 18,
      temperature: 30,
      tint: 14,
      vibrance: 26,
      vignetteAmount: -16,
      hsl: {
        red: { hue: 8, sat: 24 },
        orange: { sat: 22 },
        purple: { sat: 20 },
      },
    },
  },
  {
    id: 'builtin_landscape_ocean_blue',
    name: 'Ocean Blue',
    category: 'Landscape',
    builtIn: true,
    settings: {
      contrast: 14,
      highlights: -14,
      temperature: -16,
      vibrance: 18,
      dehaze: 14,
      hsl: {
        yellow: { sat: -18 },
        aqua: { hue: -8, sat: 26, lum: 4 },
        blue: { hue: -12, sat: 22, lum: -8 },
      },
    },
  },
  {
    id: 'builtin_landscape_desert_warm',
    name: 'Desert Warm',
    category: 'Landscape',
    builtIn: true,
    settings: {
      contrast: 14,
      highlights: -16,
      shadows: 14,
      temperature: 24,
      clarity: 14,
      dehaze: 10,
      hsl: {
        orange: { hue: -8, sat: 18 },
        yellow: { hue: -16, sat: 14 },
        blue: { sat: -20, lum: -10 },
      },
    },
  },
  {
    id: 'builtin_landscape_autumn_leaves',
    name: 'Autumn Leaves',
    category: 'Landscape',
    builtIn: true,
    settings: {
      contrast: 14,
      temperature: 16,
      vibrance: 20,
      clarity: 10,
      hsl: {
        red: { hue: 6, sat: 18 },
        orange: { hue: -8, sat: 24 },
        yellow: { hue: -32, sat: 24, lum: 4 },
        green: { hue: -38, sat: -24, lum: -6 },
      },
    },
  },

  // ========================================================================
  // BLACK & WHITE (7)
  // ========================================================================
  {
    id: 'builtin_bw_classic',
    name: 'Classic B&W',
    category: 'Black & White',
    builtIn: true,
    settings: {
      contrast: 18,
      highlights: -14,
      shadows: 14,
      whites: 12,
      blacks: -10,
      saturation: -100,
      clarity: 10,
      sharpenAmount: 20,
    },
  },
  {
    id: 'builtin_bw_high_contrast',
    name: 'High Contrast B&W',
    category: 'Black & White',
    builtIn: true,
    settings: {
      contrast: 36,
      highlights: -16,
      shadows: -8,
      whites: 26,
      blacks: -28,
      saturation: -100,
      clarity: 22,
      curve: {
        rgb: [
          { x: 0, y: 0 },
          { x: 0.22, y: 0.15 },
          { x: 0.78, y: 0.86 },
          { x: 1, y: 1 },
        ],
      },
    },
  },
  {
    id: 'builtin_bw_soft',
    name: 'Soft B&W',
    category: 'Black & White',
    builtIn: true,
    settings: {
      exposure: 6,
      contrast: -10,
      highlights: -18,
      shadows: 24,
      blacks: 14,
      saturation: -100,
      texture: -10,
      clarity: -8,
    },
  },
  {
    id: 'builtin_bw_film_noir',
    name: 'Film Noir',
    category: 'Black & White',
    builtIn: true,
    settings: {
      exposure: -10,
      contrast: 32,
      highlights: -20,
      shadows: -16,
      blacks: -24,
      saturation: -100,
      clarity: 18,
      vignetteAmount: -36,
      vignetteFeather: 60,
      grainAmount: 28,
      grainSize: 30,
    },
  },
  {
    id: 'builtin_bw_silver_tone',
    name: 'Silver Tone',
    category: 'Black & White',
    builtIn: true,
    settings: {
      contrast: 20,
      highlights: -12,
      shadows: 12,
      whites: 14,
      blacks: -12,
      saturation: -100,
      grading: {
        shadows: { hue: 215, sat: 14, lum: -4 },
        highlights: { hue: 45, sat: 8, lum: 2 },
      },
    },
  },
  {
    id: 'builtin_bw_faded',
    name: 'Faded B&W',
    category: 'Black & White',
    builtIn: true,
    settings: {
      contrast: -12,
      highlights: -20,
      shadows: 20,
      blacks: 26,
      saturation: -100,
      grainAmount: 20,
      curve: {
        rgb: [
          { x: 0, y: 0.08 },
          { x: 0.28, y: 0.26 },
          { x: 0.75, y: 0.78 },
          { x: 1, y: 0.94 },
        ],
      },
    },
  },
  {
    id: 'builtin_bw_grainy',
    name: 'Grainy B&W',
    category: 'Black & White',
    builtIn: true,
    settings: {
      contrast: 24,
      highlights: -12,
      shadows: 10,
      blacks: -14,
      saturation: -100,
      clarity: 16,
      grainAmount: 48,
      grainSize: 42,
      grainRoughness: 68,
    },
  },

  // ========================================================================
  // FILM & VINTAGE (9)
  // ========================================================================
  {
    id: 'builtin_film_kodak_warm',
    name: 'Kodak Warm',
    category: 'Film & Vintage',
    builtIn: true,
    settings: {
      exposure: 4,
      contrast: 8,
      highlights: -18,
      shadows: 20,
      temperature: 16,
      tint: 4,
      vibrance: 10,
      saturation: -6,
      grainAmount: 18,
      grainSize: 22,
      hsl: {
        yellow: { hue: -10, sat: 10 },
        green: { hue: -12, sat: -18 },
      },
    },
  },
  {
    id: 'builtin_film_fuji_fade',
    name: 'Fuji Fade',
    category: 'Film & Vintage',
    builtIn: true,
    settings: {
      contrast: -6,
      highlights: -16,
      shadows: 22,
      blacks: 14,
      temperature: -8,
      tint: -8,
      saturation: -10,
      grainAmount: 16,
      hsl: {
        green: { hue: 14, sat: 12 },
        aqua: { sat: 14 },
      },
      grading: {
        shadows: { hue: 162, sat: 14, lum: 2 },
      },
    },
  },
  {
    id: 'builtin_film_retro_70s',
    name: 'Retro 70s',
    category: 'Film & Vintage',
    builtIn: true,
    settings: {
      exposure: -2,
      contrast: -10,
      highlights: -20,
      shadows: 16,
      blacks: 22,
      temperature: 24,
      tint: -6,
      saturation: -18,
      grainAmount: 24,
      curve: {
        rgb: [
          { x: 0, y: 0.07 },
          { x: 0.3, y: 0.29 },
          { x: 0.75, y: 0.77 },
          { x: 1, y: 0.95 },
        ],
        blue: [
          { x: 0, y: 0.04 },
          { x: 0.5, y: 0.46 },
          { x: 1, y: 0.88 },
        ],
      },
    },
  },
  {
    id: 'builtin_film_polaroid',
    name: 'Polaroid',
    category: 'Film & Vintage',
    builtIn: true,
    settings: {
      contrast: -6,
      highlights: -14,
      shadows: 18,
      blacks: 16,
      temperature: 12,
      tint: -6,
      saturation: -12,
      vignetteAmount: -16,
      grainAmount: 20,
      grading: {
        shadows: { hue: 185, sat: 14, lum: 4 },
        highlights: { hue: 48, sat: 16, lum: 2 },
      },
    },
  },
  {
    id: 'builtin_film_faded_film',
    name: 'Faded Film',
    category: 'Film & Vintage',
    builtIn: true,
    settings: {
      contrast: -16,
      highlights: -20,
      shadows: 24,
      blacks: 28,
      vibrance: -8,
      saturation: -16,
      grainAmount: 22,
      curve: {
        rgb: [
          { x: 0, y: 0.09 },
          { x: 0.28, y: 0.28 },
          { x: 0.76, y: 0.78 },
          { x: 1, y: 0.93 },
        ],
      },
    },
  },
  {
    id: 'builtin_film_cross_process',
    name: 'Cross Process',
    category: 'Film & Vintage',
    builtIn: true,
    settings: {
      contrast: 18,
      highlights: -10,
      shadows: 10,
      saturation: 10,
      grainAmount: 18,
      curve: {
        red: [
          { x: 0, y: 0.03 },
          { x: 0.32, y: 0.26 },
          { x: 0.72, y: 0.78 },
          { x: 1, y: 0.98 },
        ],
        green: [
          { x: 0, y: 0 },
          { x: 0.25, y: 0.28 },
          { x: 0.75, y: 0.76 },
          { x: 1, y: 1 },
        ],
        blue: [
          { x: 0, y: 0.08 },
          { x: 0.3, y: 0.34 },
          { x: 0.7, y: 0.64 },
          { x: 1, y: 0.9 },
        ],
      },
    },
  },
  {
    id: 'builtin_film_sepia_classic',
    name: 'Sepia Classic',
    category: 'Film & Vintage',
    builtIn: true,
    settings: {
      contrast: 12,
      highlights: -14,
      shadows: 16,
      blacks: 8,
      saturation: -100,
      vignetteAmount: -22,
      grainAmount: 18,
      grading: {
        shadows: { hue: 28, sat: 18, lum: -2 },
        global: { hue: 34, sat: 34, lum: 0 },
      },
    },
  },
  {
    id: 'builtin_film_old_photo',
    name: 'Old Photo',
    category: 'Film & Vintage',
    builtIn: true,
    settings: {
      contrast: -8,
      highlights: -18,
      shadows: 16,
      blacks: 22,
      temperature: 22,
      saturation: -78,
      clarity: -10,
      vignetteAmount: -30,
      grainAmount: 34,
      grainSize: 36,
      grading: {
        shadows: { hue: 36, sat: 24, lum: 4 },
        highlights: { hue: 44, sat: 22, lum: -4 },
      },
    },
  },
  {
    id: 'builtin_film_lomo',
    name: 'Lomo',
    category: 'Film & Vintage',
    builtIn: true,
    settings: {
      contrast: 26,
      highlights: -12,
      blacks: -14,
      temperature: 8,
      vibrance: 22,
      saturation: 18,
      vignetteAmount: -42,
      vignetteMidpoint: 42,
      vignetteFeather: 55,
      grainAmount: 24,
    },
  },

  // ========================================================================
  // CINEMATIC (8)
  // ========================================================================
  {
    id: 'builtin_cinema_teal_orange',
    name: 'Teal & Orange',
    category: 'Cinematic',
    builtIn: true,
    settings: {
      contrast: 18,
      highlights: -16,
      shadows: 14,
      blacks: -10,
      vibrance: 14,
      hsl: {
        orange: { hue: -6, sat: 16, lum: 4 },
        aqua: { sat: 18 },
        blue: { hue: -26, sat: 18 },
      },
      grading: {
        shadows: { hue: 194, sat: 28, lum: -4 },
        highlights: { hue: 34, sat: 22, lum: 2 },
        blending: 60,
      },
    },
  },
  {
    id: 'builtin_cinema_blockbuster',
    name: 'Blockbuster',
    category: 'Cinematic',
    builtIn: true,
    settings: {
      contrast: 24,
      highlights: -18,
      shadows: 12,
      blacks: -14,
      clarity: 14,
      dehaze: 10,
      vignetteAmount: -20,
      grading: {
        shadows: { hue: 205, sat: 22, lum: -4 },
        highlights: { hue: 40, sat: 16, lum: 2 },
      },
    },
  },
  {
    id: 'builtin_cinema_moody_blue',
    name: 'Moody Blue',
    category: 'Cinematic',
    builtIn: true,
    settings: {
      exposure: -10,
      contrast: 16,
      highlights: -22,
      shadows: 8,
      blacks: -14,
      temperature: -22,
      saturation: -18,
      vignetteAmount: -22,
      grading: {
        shadows: { hue: 215, sat: 26, lum: -4 },
        midtones: { hue: 212, sat: 14, lum: -2 },
      },
    },
  },
  {
    id: 'builtin_cinema_cold_drama',
    name: 'Cold Drama',
    category: 'Cinematic',
    builtIn: true,
    settings: {
      exposure: -6,
      contrast: 22,
      highlights: -18,
      blacks: -16,
      temperature: -26,
      tint: -4,
      saturation: -22,
      clarity: 18,
      dehaze: 12,
      grading: {
        shadows: { hue: 220, sat: 22, lum: -4 },
        highlights: { hue: 200, sat: 16, lum: 0 },
      },
    },
  },
  {
    id: 'builtin_cinema_warm_cinema',
    name: 'Warm Cinema',
    category: 'Cinematic',
    builtIn: true,
    settings: {
      contrast: 16,
      highlights: -18,
      shadows: 14,
      blacks: -10,
      temperature: 18,
      tint: 6,
      saturation: -8,
      clarity: 8,
      vignetteAmount: -20,
      grainAmount: 16,
      grading: {
        shadows: { hue: 32, sat: 18, lum: -2 },
        highlights: { hue: 42, sat: 22, lum: 2 },
      },
    },
  },
  {
    id: 'builtin_cinema_neo_noir',
    name: 'Neo Noir',
    category: 'Cinematic',
    builtIn: true,
    settings: {
      exposure: -10,
      contrast: 26,
      highlights: -20,
      shadows: -8,
      blacks: -20,
      saturation: -12,
      clarity: 16,
      vignetteAmount: -28,
      grading: {
        shadows: { hue: 210, sat: 26, lum: -6 },
        highlights: { hue: 325, sat: 18, lum: 2 },
      },
    },
  },
  {
    id: 'builtin_cinema_green_matrix',
    name: 'Green Matrix',
    category: 'Cinematic',
    builtIn: true,
    settings: {
      contrast: 20,
      highlights: -14,
      shadows: 8,
      blacks: -14,
      tint: -24,
      saturation: -16,
      clarity: 12,
      grading: {
        shadows: { hue: 142, sat: 26, lum: -4 },
        midtones: { hue: 138, sat: 20, lum: 0 },
        highlights: { hue: 115, sat: 14, lum: 2 },
      },
    },
  },
  {
    id: 'builtin_cinema_dusty_film',
    name: 'Dusty Film',
    category: 'Cinematic',
    builtIn: true,
    settings: {
      contrast: 6,
      highlights: -20,
      shadows: 18,
      blacks: 16,
      temperature: 14,
      saturation: -22,
      dehaze: -8,
      grainAmount: 26,
      grading: {
        shadows: { hue: 36, sat: 16, lum: 2 },
        highlights: { hue: 46, sat: 16, lum: -2 },
      },
    },
  },

  // ========================================================================
  // CREATIVE (8)
  // ========================================================================
  {
    id: 'builtin_creative_cyberpunk',
    name: 'Cyberpunk',
    category: 'Creative',
    builtIn: true,
    settings: {
      contrast: 22,
      highlights: -12,
      shadows: 14,
      tint: 18,
      vibrance: 24,
      hsl: {
        blue: { hue: -24, sat: 28 },
        purple: { sat: 24 },
        magenta: { hue: 12, sat: 28 },
      },
      grading: {
        shadows: { hue: 192, sat: 34, lum: -2 },
        highlights: { hue: 312, sat: 30, lum: 4 },
      },
    },
  },
  {
    id: 'builtin_creative_vaporwave',
    name: 'Vaporwave',
    category: 'Creative',
    builtIn: true,
    settings: {
      contrast: -6,
      highlights: -14,
      shadows: 20,
      blacks: 14,
      temperature: -12,
      tint: 20,
      vibrance: 18,
      grading: {
        shadows: { hue: 255, sat: 26, lum: 4 },
        midtones: { hue: 185, sat: 16, lum: 2 },
        highlights: { hue: 320, sat: 28, lum: 4 },
      },
    },
  },
  {
    id: 'builtin_creative_dreamy_glow',
    name: 'Dreamy Glow',
    category: 'Creative',
    builtIn: true,
    settings: {
      exposure: 10,
      contrast: -12,
      highlights: -10,
      shadows: 22,
      temperature: 8,
      vibrance: 10,
      texture: -18,
      clarity: -28,
      dehaze: -10,
    },
  },
  {
    id: 'builtin_creative_pastel',
    name: 'Pastel',
    category: 'Creative',
    builtIn: true,
    settings: {
      exposure: 8,
      contrast: -18,
      highlights: -18,
      shadows: 26,
      blacks: 18,
      vibrance: 14,
      saturation: -16,
      grading: {
        shadows: { hue: 195, sat: 14, lum: 4 },
        highlights: { hue: 335, sat: 14, lum: 4 },
      },
    },
  },
  {
    id: 'builtin_creative_dark_moody',
    name: 'Dark & Moody',
    category: 'Creative',
    builtIn: true,
    settings: {
      exposure: -16,
      contrast: 22,
      highlights: -26,
      shadows: -12,
      blacks: -20,
      temperature: -10,
      saturation: -26,
      clarity: 16,
      vignetteAmount: -28,
    },
  },
  {
    id: 'builtin_creative_bright_pop',
    name: 'Bright Pop',
    category: 'Creative',
    builtIn: true,
    settings: {
      exposure: 10,
      contrast: 18,
      highlights: -10,
      shadows: 18,
      whites: 14,
      vibrance: 32,
      saturation: 12,
      clarity: 12,
      sharpenAmount: 24,
    },
  },
  {
    id: 'builtin_creative_duotone_teal',
    name: 'Duotone Teal',
    category: 'Creative',
    builtIn: true,
    settings: {
      contrast: 18,
      highlights: -12,
      shadows: 14,
      saturation: -100,
      grading: {
        shadows: { hue: 192, sat: 46, lum: -6 },
        midtones: { hue: 184, sat: 34, lum: 0 },
        highlights: { hue: 175, sat: 22, lum: 4 },
      },
    },
  },
  {
    id: 'builtin_creative_duotone_amber',
    name: 'Duotone Amber',
    category: 'Creative',
    builtIn: true,
    settings: {
      contrast: 18,
      highlights: -12,
      shadows: 14,
      saturation: -100,
      grading: {
        shadows: { hue: 28, sat: 42, lum: -6 },
        midtones: { hue: 38, sat: 38, lum: 0 },
        highlights: { hue: 46, sat: 26, lum: 4 },
      },
    },
  },

  // ========================================================================
  // CLASSIC (7 preserved legacy built-in presets)
  // ========================================================================
  {
    id: 'builtin_vivid',
    name: 'Vivid',
    category: 'Classic',
    builtIn: true,
    settings: {
      exposure: 6,
      brightness: 4,
      contrast: 18,
      highlights: -10,
      shadows: 14,
      whites: 12,
      blacks: -8,
      temperature: 4,
      tint: 0,
      vibrance: 36,
      saturation: 18,
    },
  },
  {
    id: 'builtin_matte',
    name: 'Matte',
    category: 'Classic',
    builtIn: true,
    settings: {
      exposure: 4,
      brightness: 6,
      contrast: -18,
      highlights: -22,
      shadows: 24,
      whites: -14,
      blacks: 32,
      temperature: 6,
      tint: 4,
      vibrance: -10,
      saturation: -14,
    },
  },
  {
    id: 'builtin_warm_sunset',
    name: 'Warm Sunset',
    category: 'Classic',
    builtIn: true,
    settings: {
      exposure: 5,
      brightness: 4,
      contrast: 12,
      highlights: -16,
      shadows: 18,
      whites: 8,
      blacks: -6,
      temperature: 42,
      tint: 16,
      vibrance: 28,
      saturation: 14,
    },
  },
  {
    id: 'builtin_cool_blue',
    name: 'Cool Blue',
    category: 'Classic',
    builtIn: true,
    settings: {
      exposure: 0,
      brightness: 0,
      contrast: 14,
      highlights: -12,
      shadows: 10,
      whites: 6,
      blacks: -10,
      temperature: -38,
      tint: -8,
      vibrance: 16,
      saturation: -6,
    },
  },
  {
    id: 'builtin_bw',
    name: 'Black & White',
    category: 'Classic',
    builtIn: true,
    settings: {
      exposure: 4,
      brightness: 2,
      contrast: 28,
      highlights: -18,
      shadows: 16,
      whites: 20,
      blacks: -18,
      temperature: 0,
      tint: 0,
      vibrance: 0,
      saturation: -100,
    },
  },
  {
    id: 'builtin_vintage',
    name: 'Vintage',
    category: 'Classic',
    builtIn: true,
    settings: {
      exposure: -4,
      brightness: 4,
      contrast: -8,
      highlights: -20,
      shadows: 20,
      whites: -12,
      blacks: 22,
      temperature: 24,
      tint: -10,
      vibrance: -16,
      saturation: -22,
    },
  },
  {
    id: 'builtin_moody',
    name: 'Moody',
    category: 'Classic',
    builtIn: true,
    settings: {
      exposure: -14,
      brightness: -8,
      contrast: 22,
      highlights: -26,
      shadows: -12,
      whites: -8,
      blacks: -22,
      temperature: -14,
      tint: 6,
      vibrance: -12,
      saturation: -24,
    },
  },
];

export function getPresetSettings(preset: PresetRecord): PresetSettings {
  return preset.settings || preset.values || {};
}

export function loadFavoritePresetIdsFromLocalStorage(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITE_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (let i = 0; i < parsed.length; i += 1) {
      const id = typeof parsed[i] === 'string' ? parsed[i].trim() : '';
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function saveFavoritePresetIdsToLocalStorage(ids: string[]): void {
  try {
    localStorage.setItem(FAVORITE_PRESETS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore quota errors
  }
}

export function sanitizeUserPreset(raw: unknown): PresetRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : null;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : null;
  const rawValues =
    obj.values && typeof obj.values === 'object'
      ? obj.values
      : obj.settings && typeof obj.settings === 'object'
        ? obj.settings
        : null;
  if (!id || !name || !rawValues) return null;
  const valuesObj = { ...(rawValues as Record<string, unknown>) };
  if (valuesObj.lensBlur && typeof valuesObj.lensBlur === 'object') {
    valuesObj.lensBlur = sanitizeLensBlurState(valuesObj.lensBlur as Partial<EditState['lensBlur']>);
  }
  if (valuesObj.retouch && typeof valuesObj.retouch === 'object') {
    valuesObj.retouch = sanitizeRetouchState(valuesObj.retouch as Partial<EditState['retouch']>);
  }
  return {
    id,
    name: name.slice(0, 48),
    builtIn: false,
    createdAt:
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now(),
    values: valuesObj as Partial<EditState>,
  };
}

export function loadUserPresetsFromLocalStorage(): PresetRecord[] {
  try {
    const raw = localStorage.getItem(USER_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => sanitizeUserPreset(item))
      .filter((item): item is PresetRecord => item !== null)
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch {
    return [];
  }
}

export function saveUserPresetsToLocalStorage(presets: PresetRecord[]): void {
  try {
    const serializable = presets.map((p) => {
      const vals = p.values;
      if (vals && (vals.lensBlur || vals.retouch)) {
        return {
          ...p,
          values: {
            ...vals,
            ...(vals.lensBlur ? { lensBlur: serializeLensBlurForJson(vals.lensBlur) } : {}),
            ...(vals.retouch ? { retouch: serializeRetouchForJson(vals.retouch) } : {}),
          },
        };
      }
      return p;
    });
    localStorage.setItem(USER_PRESETS_STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // ignore quota errors
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function blendCurveChannelPoints(
  basePoints: CurvePoint[],
  targetPoints: CurvePoint[],
  t: number
): CurvePoint[] {
  if (t <= 0) return curveUtils.normalizeCurvePoints(basePoints);
  if (t >= 0.999) return curveUtils.normalizeCurvePoints(targetPoints);

  const normBase = curveUtils.normalizeCurvePoints(basePoints);
  const normTarget = curveUtils.normalizeCurvePoints(targetPoints);

  // Fast exact interpolation when base is identity diagonal
  if (curveUtils.isChannelCurveIdentity(normBase)) {
    return curveUtils.normalizeCurvePoints(
      normTarget.map((pt) => ({
        x: pt.x,
        y: clamp01(pt.x + (pt.y - pt.x) * t),
      }))
    );
  }

  const evalBase = curveUtils.createMonotoneSplineEvaluator(normBase);
  const evalTarget = curveUtils.createMonotoneSplineEvaluator(normTarget);
  const xs = [0, 1];
  normBase.forEach((p) => {
    if (p.x > 0.02 && p.x < 0.98) xs.push(p.x);
  });
  normTarget.forEach((p) => {
    if (p.x > 0.02 && p.x < 0.98 && !xs.some((existing) => Math.abs(existing - p.x) < 0.04)) {
      xs.push(p.x);
    }
  });
  xs.sort((a, b) => a - b);

  const limitedXs = xs.length > 8 ? [0, ...xs.slice(1, xs.length - 1).slice(0, 6), 1] : xs;
  return curveUtils.normalizeCurvePoints(
    limitedXs.map((x) => {
      const yb = evalBase(x);
      const yt = evalTarget(x);
      return {
        x,
        y: clamp01(yb + (yt - yb) * t),
      };
    })
  );
}

function blendGradingWheel(base: GradingWheel, target: Partial<GradingWheel>, t: number): GradingWheel {
  const th = typeof target.hue === 'number' && Number.isFinite(target.hue) ? target.hue : base.hue;
  const ts = typeof target.sat === 'number' && Number.isFinite(target.sat) ? target.sat : base.sat;
  const tl = typeof target.lum === 'number' && Number.isFinite(target.lum) ? target.lum : base.lum;

  const baseRad = (base.hue * Math.PI) / 180;
  const targetRad = (th * Math.PI) / 180;
  const bx = base.sat * Math.cos(baseRad);
  const by = base.sat * Math.sin(baseRad);
  const tx = ts * Math.cos(targetRad);
  const ty = ts * Math.sin(targetRad);
  const rx = bx + (tx - bx) * t;
  const ry = by + (ty - by) * t;

  const sat = Math.max(0, Math.min(100, Math.round(Math.hypot(rx, ry))));
  const hue =
    sat === 0
      ? ((Math.round(t >= 0.5 ? th : base.hue) % 360) + 360) % 360
      : ((Math.round((Math.atan2(ry, rx) * 180) / Math.PI) % 360) + 360) % 360;
  const lum = Math.max(-100, Math.min(100, Math.round(base.lum + (tl - base.lum) * t)));
  return { hue, sat, lum };
}

/**
 * Checks whether an EditState matches a preset's full adjustment profile
 * (with unlisted adjustment keys treated as defaults).
 */
export function doesEditStateMatchPreset(state: EditState, preset: PresetRecord): boolean {
  const s = getPresetSettings(preset);
  if (!preset || Object.keys(s).length === 0) return false;

  const slidersMatch = ADJUSTMENT_KEYS.every(
    (key) => (state[key] || 0) === (typeof s[key] === 'number' ? s[key] : 0)
  );
  if (!slidersMatch) return false;

  const detailMatch = DETAIL_PRESET_KEYS.every((key) => {
    const def = getAdjustmentDefaultValue(key);
    const curVal =
      typeof state[key] === 'number' && Number.isFinite(state[key]) ? state[key] : def;
    const preRaw = s[key];
    const preVal = typeof preRaw === 'number' && Number.isFinite(preRaw) ? preRaw : def;
    return Math.abs(curVal - preVal) <= 1e-4;
  });
  if (!detailMatch) return false;

  const vignetteMatch = VIGNETTE_KEYS.every((key) => {
    const def = getAdjustmentDefaultValue(key);
    const curVal =
      typeof state[key] === 'number' && Number.isFinite(state[key]) ? state[key] : def;
    const preRaw = s[key];
    const preVal = typeof preRaw === 'number' && Number.isFinite(preRaw) ? preRaw : def;
    return Math.abs(curVal - preVal) <= 1e-4;
  });
  if (!vignetteMatch) return false;

  const hasGrainValues = GRAIN_KEYS.some(
    (k) => typeof s[k] === 'number' && Number.isFinite(s[k])
  );
  if (hasGrainValues) {
    const grainMatch = GRAIN_KEYS.every((key) => {
      const def = getAdjustmentDefaultValue(key);
      const curVal =
        typeof state[key] === 'number' && Number.isFinite(state[key]) ? state[key] : def;
      const preRaw = s[key];
      const preVal = typeof preRaw === 'number' && Number.isFinite(preRaw) ? preRaw : def;
      return Math.abs(curVal - preVal) <= 1e-4;
    });
    if (!grainMatch) return false;
  }

  const presetGrading = cloneGradingState(s.grading as Partial<GradingState> | undefined);
  if (!areGradingStatesEqual(state.grading, presetGrading)) return false;

  const presetHsl = cloneHslState(s.hsl as Partial<HslState> | undefined);
  const hslMatch = HSL_COLOR_KEYS.every((color) =>
    HSL_PROPS.every((prop) => (state.hsl[color]?.[prop] || 0) === (presetHsl[color]?.[prop] || 0))
  );
  if (!hslMatch) return false;

  if (s.lensBlur && !areLensBlurStatesEqual(state.lensBlur, s.lensBlur)) {
    return false;
  }

  if (s.retouch && !areRetouchStatesEqual(state.retouch, s.retouch)) {
    return false;
  }

  const presetCurve = curveUtils.cloneCurves(s.curve);
  return areCurvesEqual(state.curve, presetCurve);
}

/**
 * Applies a preset onto `baseState`, changing ONLY the setting keys listed in the preset
 * and blending smoothly between `baseState` (amount = 0) and full preset target (amount = 100).
 */
export function applyPresetToEditState(
  baseState: EditState,
  preset: PresetRecord,
  amountPct = 100
): EditState {
  const t = Math.max(0, Math.min(1, Number(amountPct) / 100));
  const next = cloneEditState(baseState);
  if (t <= 0.0001) return next;

  const s = getPresetSettings(preset);

  ADJUSTMENT_KEYS.forEach((key) => {
    const targetVal = s[key];
    if (typeof targetVal === 'number' && Number.isFinite(targetVal)) {
      const baseVal =
        typeof baseState[key] === 'number' && Number.isFinite(baseState[key]) ? baseState[key] : 0;
      next[key] = Math.max(-100, Math.min(100, Math.round(baseVal + (targetVal - baseVal) * t)));
    }
  });

  if (
    s.whiteBalancePreset !== undefined ||
    s.temperature !== undefined ||
    s.tint !== undefined
  ) {
    if (s.whiteBalancePreset && t >= 0.5) {
      next.whiteBalancePreset = normalizeWbPresetKey(s.whiteBalancePreset);
    } else {
      next.whiteBalancePreset =
        next.temperature !== 0 || next.tint !== 0 ? 'custom' : 'as_shot';
    }
  }

  DETAIL_ALL_KEYS.forEach((key) => {
    const targetVal = s[key];
    if (typeof targetVal === 'number' && Number.isFinite(targetVal)) {
      const def = getAdjustmentDefaultValue(key);
      const baseVal =
        typeof baseState[key] === 'number' && Number.isFinite(baseState[key]) ? baseState[key] : def;
      next[key] = clampDetailValue(key, baseVal + (targetVal - baseVal) * t);
    }
  });

  EFFECTS_ALL_KEYS.forEach((key) => {
    const targetVal = s[key];
    if (typeof targetVal === 'number' && Number.isFinite(targetVal)) {
      const def = getAdjustmentDefaultValue(key);
      const baseVal =
        typeof baseState[key] === 'number' && Number.isFinite(baseState[key]) ? baseState[key] : def;
      next[key] = clampEffectsValue(key, baseVal + (targetVal - baseVal) * t);
    }
  });

  if (s.hsl && typeof s.hsl === 'object') {
    HSL_COLOR_KEYS.forEach((color: HslColorKey) => {
      const band = s.hsl?.[color];
      if (!band || typeof band !== 'object') return;
      HSL_PROPS.forEach((prop) => {
        const targetVal = band[prop];
        if (typeof targetVal === 'number' && Number.isFinite(targetVal)) {
          const baseVal = baseState.hsl[color]?.[prop] || 0;
          next.hsl[color][prop] = Math.max(
            -100,
            Math.min(100, Math.round(baseVal + (targetVal - baseVal) * t))
          );
        }
      });
    });
  }

  if (s.grading && typeof s.grading === 'object') {
    GRADING_WHEEL_KEYS.forEach((zone) => {
      const targetWheel = s.grading?.[zone];
      if (!targetWheel || typeof targetWheel !== 'object') return;
      next.grading[zone] = blendGradingWheel(baseState.grading[zone], targetWheel, t);
    });
    if (typeof s.grading.blending === 'number' && Number.isFinite(s.grading.blending)) {
      const baseBlend = baseState.grading.blending ?? 50;
      next.grading.blending = Math.max(
        0,
        Math.min(100, Math.round(baseBlend + (s.grading.blending - baseBlend) * t))
      );
    }
    if (typeof s.grading.balance === 'number' && Number.isFinite(s.grading.balance)) {
      const baseBal = baseState.grading.balance ?? 0;
      next.grading.balance = Math.max(
        -100,
        Math.min(100, Math.round(baseBal + (s.grading.balance - baseBal) * t))
      );
    }
  }

  if (s.curve && typeof s.curve === 'object') {
    const channels: CurveChannelKey[] = ['rgb', 'red', 'green', 'blue'];
    channels.forEach((ch) => {
      const targetPts = s.curve?.[ch];
      if (!Array.isArray(targetPts) || targetPts.length < 2) return;
      next.curve[ch] = blendCurveChannelPoints(baseState.curve[ch], targetPts, t);
    });
  }

  if (s.lensBlur && isLensBlurActive(s.lensBlur)) {
    const targetLb = sanitizeLensBlurState(s.lensBlur);
    const baseLb = sanitizeLensBlurState(baseState.lensBlur);
    const startBlur = baseLb.enabled ? baseLb.blurAmount : 0;
    const blendedBlur = Math.max(0, Math.min(100, Math.round(startBlur + (targetLb.blurAmount - startBlur) * t)));
    next.lensBlur = {
      ...targetLb,
      enabled: blendedBlur > 0,
      blurAmount: blendedBlur,
      highlightBoost: Math.max(
        0,
        Math.min(100, Math.round(baseLb.highlightBoost + (targetLb.highlightBoost - baseLb.highlightBoost) * t))
      ),
      bokehBrightness: Math.max(
        0,
        Math.min(100, Math.round(baseLb.bokehBrightness + (targetLb.bokehBrightness - baseLb.bokehBrightness) * t))
      ),
      bokehSize: Math.max(
        0,
        Math.min(100, Math.round(baseLb.bokehSize + (targetLb.bokehSize - baseLb.bokehSize) * t))
      ),
      depthHint: Math.max(
        0,
        Math.min(100, Math.round(baseLb.depthHint + (targetLb.depthHint - baseLb.depthHint) * t))
      ),
    };
  }

  if (s.retouch && isRetouchActive(s.retouch)) {
    const targetRt = sanitizeRetouchState(s.retouch);
    const baseRt = sanitizeRetouchState(baseState.retouch);
    const nextGlobal = sanitizeRetouchSliders(baseRt.global);
    RETOUCH_SLIDER_KEYS.forEach((k) => {
      const baseVal = baseRt.enabled ? baseRt.global[k] : 0;
      nextGlobal[k] = Math.max(0, Math.min(100, Math.round(baseVal + (targetRt.global[k] - baseVal) * t)));
    });
    nextGlobal.lipColorHex = t >= 0.5 ? targetRt.global.lipColorHex : baseRt.global.lipColorHex;
    next.retouch = {
      ...baseRt,
      enabled: true,
      selectedFaceIndex: -1,
      global: nextGlobal,
      perFace: targetRt.perFace.map((pf, idx) => {
        const basePf = baseRt.enabled && baseRt.perFace[idx] ? baseRt.perFace[idx] : baseRt.global;
        const blended = sanitizeRetouchSliders(basePf);
        RETOUCH_SLIDER_KEYS.forEach((k) => {
          const bv = baseRt.enabled ? basePf[k] : 0;
          blended[k] = Math.max(0, Math.min(100, Math.round(bv + (pf[k] - bv) * t)));
        });
        blended.lipColorHex = t >= 0.5 ? pf.lipColorHex : basePf.lipColorHex;
        return blended;
      }),
    };
  }

  return next;
}

/**
 * Resets preset-modifiable adjustment channels (Light, Color, HSL, Tone Curve, Detail,
 * Effects, Color Grading) back to neutral defaults while preserving crop, geometry,
 * masks, spots, text layers, and grain seed.
 */
export function resetPresetAdjustmentsOnEditState(state: EditState): EditState {
  const next = cloneEditState(state);
  ADJUSTMENT_KEYS.forEach((key) => {
    next[key] = 0;
  });
  next.whiteBalancePreset = 'as_shot';
  DETAIL_ALL_KEYS.forEach((key) => {
    next[key] = getAdjustmentDefaultValue(key);
  });
  EFFECTS_ALL_KEYS.forEach((key) => {
    next[key] = getAdjustmentDefaultValue(key);
  });
  next.grading = cloneGradingState(null);
  next.hsl = cloneHslState(null);
  next.curve = curveUtils.createDefaultCurves();
  return next;
}
