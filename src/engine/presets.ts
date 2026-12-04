import { curveUtils } from './index';
import {
  ADJUSTMENT_KEYS,
  areCurvesEqual,
  areGradingStatesEqual,
  clampDetailValue,
  clampEffectsValue,
  cloneGradingState,
  cloneHslState,
  DETAIL_PRESET_KEYS,
  getAdjustmentDefaultValue,
  GRAIN_KEYS,
  HSL_COLOR_KEYS,
  HSL_PROPS,
  normalizeWbPresetKey,
  VIGNETTE_KEYS,
} from './editState';
import type { EditState, HslState, PresetRecord } from '../types/editor';

export const USER_PRESETS_STORAGE_KEY = 'vse_user_presets_v1';

export const BUILTIN_PRESETS: PresetRecord[] = [
  {
    id: 'builtin_vivid',
    name: 'Vivid',
    builtIn: true,
    values: {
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
    builtIn: true,
    values: {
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
    builtIn: true,
    values: {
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
    builtIn: true,
    values: {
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
    builtIn: true,
    values: {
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
    builtIn: true,
    values: {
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
    builtIn: true,
    values: {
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
  {
    id: 'builtin_bright_airy',
    name: 'Bright & Airy',
    builtIn: true,
    values: {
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
];

export function sanitizeUserPreset(raw: unknown): PresetRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : null;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : null;
  if (!id || !name || !obj.values || typeof obj.values !== 'object') return null;
  return {
    id,
    name: name.slice(0, 48),
    builtIn: false,
    createdAt: typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt) ? obj.createdAt : Date.now(),
    values: obj.values as Partial<EditState>,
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
    localStorage.setItem(USER_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // ignore quota errors
  }
}

export function doesEditStateMatchPreset(state: EditState, preset: PresetRecord): boolean {
  if (!preset || !preset.values) return false;
  const slidersMatch = ADJUSTMENT_KEYS.every(
    (key) => (state[key] || 0) === (preset.values[key] || 0)
  );
  if (!slidersMatch) return false;

  const detailMatch = DETAIL_PRESET_KEYS.every((key) => {
    const def = getAdjustmentDefaultValue(key);
    const curVal =
      typeof state[key] === 'number' && Number.isFinite(state[key]) ? state[key] : def;
    const preRaw = preset.values[key];
    const preVal = typeof preRaw === 'number' && Number.isFinite(preRaw) ? preRaw : def;
    return Math.abs(curVal - preVal) <= 1e-4;
  });
  if (!detailMatch) return false;

  const vignetteMatch = VIGNETTE_KEYS.every((key) => {
    const def = getAdjustmentDefaultValue(key);
    const curVal =
      typeof state[key] === 'number' && Number.isFinite(state[key]) ? state[key] : def;
    const preRaw = preset.values[key];
    const preVal = typeof preRaw === 'number' && Number.isFinite(preRaw) ? preRaw : def;
    return Math.abs(curVal - preVal) <= 1e-4;
  });
  if (!vignetteMatch) return false;

  const hasGrainValues = GRAIN_KEYS.some(
    (k) => typeof preset.values[k] === 'number' && Number.isFinite(preset.values[k])
  );
  if (hasGrainValues) {
    const grainMatch = GRAIN_KEYS.every((key) => {
      const def = getAdjustmentDefaultValue(key);
      const curVal =
        typeof state[key] === 'number' && Number.isFinite(state[key]) ? state[key] : def;
      const preRaw = preset.values[key];
      const preVal = typeof preRaw === 'number' && Number.isFinite(preRaw) ? preRaw : def;
      return Math.abs(curVal - preVal) <= 1e-4;
    });
    if (!grainMatch) return false;
  }

  const presetGrading = cloneGradingState(preset.values.grading);
  if (!areGradingStatesEqual(state.grading, presetGrading)) return false;

  const presetHsl = cloneHslState(preset.values.hsl as HslState | undefined);
  const hslMatch = HSL_COLOR_KEYS.every((color) =>
    HSL_PROPS.every((prop) => (state.hsl[color]?.[prop] || 0) === (presetHsl[color]?.[prop] || 0))
  );
  if (!hslMatch) return false;

  const presetCurve = curveUtils.cloneCurves(preset.values.curve);
  return areCurvesEqual(state.curve, presetCurve);
}

export function applyPresetToEditState(state: EditState, preset: PresetRecord): EditState {
  const next: EditState = {
    ...state,
    grading: cloneGradingState(preset.values.grading),
    hsl: cloneHslState(preset.values.hsl as HslState | undefined),
    curve: curveUtils.cloneCurves(preset.values.curve),
  };

  ADJUSTMENT_KEYS.forEach((key) => {
    next[key] = typeof preset.values[key] === 'number' ? (preset.values[key] as number) : 0;
  });

  if (preset.values.whiteBalancePreset) {
    next.whiteBalancePreset = normalizeWbPresetKey(preset.values.whiteBalancePreset);
  } else {
    next.whiteBalancePreset = next.temperature !== 0 || next.tint !== 0 ? 'custom' : 'as_shot';
  }

  DETAIL_PRESET_KEYS.forEach((key) => {
    const preRaw = preset.values[key];
    next[key] =
      typeof preRaw === 'number' && Number.isFinite(preRaw)
        ? clampDetailValue(key, preRaw)
        : getAdjustmentDefaultValue(key);
  });

  VIGNETTE_KEYS.forEach((key) => {
    const preRaw = preset.values[key];
    next[key] =
      typeof preRaw === 'number' && Number.isFinite(preRaw)
        ? clampEffectsValue(key, preRaw)
        : getAdjustmentDefaultValue(key);
  });

  const hasPresetGrain = GRAIN_KEYS.some(
    (k) => typeof preset.values[k] === 'number' && Number.isFinite(preset.values[k])
  );
  if (hasPresetGrain) {
    GRAIN_KEYS.forEach((key) => {
      const preRaw = preset.values[key];
      next[key] =
        typeof preRaw === 'number' && Number.isFinite(preRaw)
          ? clampEffectsValue(key, preRaw)
          : getAdjustmentDefaultValue(key);
    });
  }

  return next;
}
