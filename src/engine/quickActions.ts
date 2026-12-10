import { computeAutoToneFromSample, type PixelSampleBuffer } from './autoTone';
import {
  ADJUSTMENT_KEYS,
  clampDetailValue,
  clampEffectsValue,
  cloneEditState,
  DETAIL_ALL_KEYS,
  EFFECTS_ALL_KEYS,
} from './editState';
import type { EditState } from '../types/editor';

export type QuickActionId =
  | 'auto_enhance'
  | 'brighten'
  | 'boost_color'
  | 'make_it_pop'
  | 'warm_up'
  | 'cool_down'
  | 'fix_dark'
  | 'fix_overexposed'
  | 'soft_portrait'
  | 'dramatic'
  | 'black_white'
  | 'sharpen_details'
  | 'dehaze';

export interface QuickActionDef {
  id: QuickActionId;
  name: string;
  shortDesc: string;
  accent: string;
  /** Key scalar deltas applied to baseState at 100% intensity (except auto_enhance / black_white). */
  deltas: Partial<Record<string, number>>;
}

export const DEFAULT_QUICK_INTENSITY = 70;

export const QUICK_ACTIONS: QuickActionDef[] = [
  {
    id: 'auto_enhance',
    name: 'Auto Enhance',
    shortDesc: 'Smart tone & color balance',
    accent: '#F5A623',
    deltas: {},
  },
  {
    id: 'brighten',
    name: 'Brighten',
    shortDesc: 'Lift exposure & open shadows',
    accent: '#F5A623',
    deltas: {
      exposure: 28,
      brightness: 16,
      shadows: 24,
      whites: 10,
      highlights: -8,
    },
  },
  {
    id: 'boost_color',
    name: 'Boost Color',
    shortDesc: 'Rich vibrance & clean saturation',
    accent: '#2EC4B6',
    deltas: {
      vibrance: 36,
      saturation: 18,
      contrast: 8,
    },
  },
  {
    id: 'make_it_pop',
    name: 'Make it Pop',
    shortDesc: 'Crisp clarity, depth & punch',
    accent: '#F5A623',
    deltas: {
      contrast: 22,
      clarity: 26,
      texture: 14,
      vibrance: 20,
      highlights: -14,
      shadows: 16,
      blacks: -12,
    },
  },
  {
    id: 'warm_up',
    name: 'Warm Up',
    shortDesc: 'Golden sunlit warmth',
    accent: '#F5A623',
    deltas: {
      temperature: 28,
      tint: 5,
      vibrance: 12,
      shadows: 8,
    },
  },
  {
    id: 'cool_down',
    name: 'Cool Down',
    shortDesc: 'Crisp cool blue tone',
    accent: '#2EC4B6',
    deltas: {
      temperature: -28,
      tint: -4,
      highlights: -6,
      clarity: 8,
    },
  },
  {
    id: 'fix_dark',
    name: 'Fix Dark Photo',
    shortDesc: 'Shadow recovery & noise clean',
    accent: '#2EC4B6',
    deltas: {
      exposure: 32,
      brightness: 14,
      shadows: 52,
      blacks: 18,
      highlights: -10,
      nrLuminance: 28,
      nrColor: 24,
    },
  },
  {
    id: 'fix_overexposed',
    name: 'Fix Overexposed',
    shortDesc: 'Recover bright highlights',
    accent: '#FF6B5B',
    deltas: {
      exposure: -28,
      highlights: -62,
      whites: -30,
      contrast: 10,
      dehaze: 12,
    },
  },
  {
    id: 'soft_portrait',
    name: 'Soft Portrait',
    shortDesc: 'Smooth skin & gentle warmth',
    accent: '#FF6B5B',
    deltas: {
      exposure: 8,
      contrast: -8,
      highlights: -14,
      shadows: 20,
      temperature: 8,
      texture: -28,
      clarity: -16,
      vibrance: 8,
      vignetteAmount: -14,
      vignetteFeather: 20,
    },
  },
  {
    id: 'dramatic',
    name: 'Dramatic',
    shortDesc: 'Deep contrast, dehaze & vignette',
    accent: '#FF6B5B',
    deltas: {
      contrast: 32,
      highlights: -28,
      shadows: 18,
      blacks: -22,
      clarity: 32,
      dehaze: 24,
      saturation: -12,
      vignetteAmount: -28,
    },
  },
  {
    id: 'black_white',
    name: 'Black & White',
    shortDesc: 'Classic high-contrast monochrome',
    accent: '#F7F5F0',
    deltas: {
      contrast: 26,
      highlights: -14,
      shadows: 16,
      whites: 14,
      blacks: -18,
      clarity: 20,
      grainAmount: 14,
    },
  },
  {
    id: 'sharpen_details',
    name: 'Sharpen Details',
    shortDesc: 'Crisp texture & edge definition',
    accent: '#2EC4B6',
    deltas: {
      texture: 28,
      clarity: 18,
      sharpenAmount: 48,
      sharpenDetail: 15,
      sharpenMasking: 12,
    },
  },
  {
    id: 'dehaze',
    name: 'Dehaze',
    shortDesc: 'Cut haze & deepen atmospheric clarity',
    accent: '#2EC4B6',
    deltas: {
      dehaze: 44,
      contrast: 12,
      clarity: 14,
      vibrance: 10,
      highlights: -8,
    },
  },
];

export function getQuickActionDef(actionId: QuickActionId): QuickActionDef {
  return QUICK_ACTIONS.find((a) => a.id === actionId) || QUICK_ACTIONS[0];
}

function clampAdjustmentScalar(key: string, value: number): number {
  if ((DETAIL_ALL_KEYS as readonly string[]).includes(key)) {
    return clampDetailValue(key, value);
  }
  if ((EFFECTS_ALL_KEYS as readonly string[]).includes(key)) {
    return clampEffectsValue(key, value);
  }
  if (key === 'exposure') {
    return Math.max(-100, Math.min(100, Math.round(value)));
  }
  return Math.max(-100, Math.min(100, Math.round(value)));
}

/**
 * Computes the 100%-intensity target EditState for a Quick Action starting from baseState.
 */
export function computeQuickActionTargetState(
  baseState: EditState,
  actionId: QuickActionId,
  sampleBuffer?: PixelSampleBuffer | null
): EditState {
  const next = cloneEditState(baseState);

  if (actionId === 'auto_enhance') {
    const autoTone = sampleBuffer ? computeAutoToneFromSample(sampleBuffer) : null;
    if (autoTone) {
      next.exposure = clampAdjustmentScalar('exposure', baseState.exposure + autoTone.exposure);
      next.contrast = clampAdjustmentScalar('contrast', baseState.contrast + Math.max(10, autoTone.contrast));
      next.highlights = clampAdjustmentScalar('highlights', baseState.highlights + autoTone.highlights);
      next.shadows = clampAdjustmentScalar('shadows', baseState.shadows + autoTone.shadows);
      next.whites = clampAdjustmentScalar('whites', baseState.whites + autoTone.whites);
      next.blacks = clampAdjustmentScalar('blacks', baseState.blacks + autoTone.blacks);
      next.vibrance = clampAdjustmentScalar('vibrance', baseState.vibrance + Math.max(12, autoTone.vibrance));
    } else {
      next.exposure = clampAdjustmentScalar('exposure', baseState.exposure + 6);
      next.contrast = clampAdjustmentScalar('contrast', baseState.contrast + 16);
      next.highlights = clampAdjustmentScalar('highlights', baseState.highlights - 14);
      next.shadows = clampAdjustmentScalar('shadows', baseState.shadows + 18);
      next.whites = clampAdjustmentScalar('whites', baseState.whites + 10);
      next.blacks = clampAdjustmentScalar('blacks', baseState.blacks - 8);
      next.vibrance = clampAdjustmentScalar('vibrance', baseState.vibrance + 14);
    }
    next.clarity = clampDetailValue('clarity', baseState.clarity + 12);
    next.texture = clampDetailValue('texture', baseState.texture + 8);
    next.sharpenAmount = clampDetailValue('sharpenAmount', Math.max(baseState.sharpenAmount, 18));
    return next;
  }

  const def = getQuickActionDef(actionId);
  const deltaEntries = Object.entries(def.deltas);
  for (let i = 0; i < deltaEntries.length; i += 1) {
    const [key, delta] = deltaEntries[i];
    if (typeof delta !== 'number') continue;
    const baseVal = Number((baseState as unknown as Record<string, unknown>)[key] ?? 0);
    (next as unknown as Record<string, unknown>)[key] = clampAdjustmentScalar(key, baseVal + delta);
  }

  if (actionId === 'black_white') {
    next.saturation = -100;
  }

  if (typeof def.deltas.temperature === 'number' || typeof def.deltas.tint === 'number') {
    next.whiteBalancePreset = 'custom';
  }

  return next;
}

const SCALAR_BLEND_KEYS: readonly string[] = [
  ...ADJUSTMENT_KEYS,
  ...DETAIL_ALL_KEYS,
  ...EFFECTS_ALL_KEYS,
];

/**
 * Smoothly blends between baseState (0%) and targetState (100%) according to intensityPct (0..100).
 * Keeps non-tonal features (Crop, Geometry, Perspective, Masks, Spots, Text) untouched.
 */
export function blendQuickActionState(
  baseState: EditState,
  targetState: EditState,
  intensityPct: number,
  actionId?: QuickActionId
): EditState {
  const t = Math.max(0, Math.min(1, intensityPct / 100));
  if (t <= 0) return cloneEditState(baseState);
  if (t >= 1) return cloneEditState(targetState);

  const blended = cloneEditState(baseState);
  const baseRec = baseState as unknown as Record<string, unknown>;
  const targetRec = targetState as unknown as Record<string, unknown>;
  const outRec = blended as unknown as Record<string, unknown>;

  for (let i = 0; i < SCALAR_BLEND_KEYS.length; i += 1) {
    const key = SCALAR_BLEND_KEYS[i];
    const bVal = Number(baseRec[key] ?? 0);
    const tVal = Number(targetRec[key] ?? 0);
    if (bVal === tVal) continue;

    // For Black & White, transition to monochrome quickly so default 70% intensity is pure B&W
    // while tonal contrast/clarity/grain still scale smoothly with the Intensity slider.
    const factor =
      actionId === 'black_white' && key === 'saturation' ? Math.min(1, t * 1.45) : t;
    const interp = bVal + (tVal - bVal) * factor;
    outRec[key] =
      key === 'sharpenRadius'
        ? Math.round(clampDetailValue('sharpenRadius', interp) * 10) / 10
        : clampAdjustmentScalar(key, Math.round(interp));
  }

  blended.whiteBalancePreset =
    targetState.whiteBalancePreset !== baseState.whiteBalancePreset && t > 0.05
      ? targetState.whiteBalancePreset
      : baseState.whiteBalancePreset;

  return blended;
}
