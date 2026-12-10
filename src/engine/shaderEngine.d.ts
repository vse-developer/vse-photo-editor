import type {
  CurveChannelKey,
  CurvePoint,
  CurveState,
  EditState,
  MaskItem,
  MaskType,
  SpotItem,
  SpotMode,
} from '../types/editor';

export interface AdjustmentProcessOptions {
  showMaskIndex?: number;
  showMaskColor?: [number, number, number];
  detailRadiusScale?: number;
  tileRect?: [number, number, number, number];
  fullWidth?: number;
  fullHeight?: number;
  overviewSource?: HTMLCanvasElement | HTMLImageElement | ImageBitmap | null;
  sourceDirty?: boolean;
  fastPreview?: boolean;
}

export interface NormalizeRgbaOptions {
  channels?: number;
  planar?: boolean;
  invertGray?: boolean;
  is16Bit?: boolean;
  rowStride?: number;
}

export interface VseAdjustmentEngineInstance {
  maxTextureSize: number;
  process(
    source: CanvasImageSource,
    width: number,
    height: number,
    editState: Partial<EditState>,
    options?: AdjustmentProcessOptions
  ): HTMLCanvasElement;
  hasActiveDetailEdits(editState: Partial<EditState>): boolean;
  resetSourceCache(): void;
  releaseMemory(): void;
}

export interface VseAdjustmentEngineConstructor {
  new (): VseAdjustmentEngineInstance;
  normalizeToRgba8(
    src: ArrayLike<number>,
    width: number,
    height: number,
    options?: NormalizeRgbaOptions
  ): Uint8ClampedArray;
}

export interface VseCurveUtils {
  CURVE_CHANNELS: CurveChannelKey[];
  createDefaultChannelCurve(): CurvePoint[];
  createDefaultCurves(): CurveState;
  normalizeCurvePoints(points: CurvePoint[]): CurvePoint[];
  cloneCurves(curves: Partial<CurveState> | null | undefined): CurveState;
  isChannelCurveIdentity(points: CurvePoint[]): boolean;
  hasAnyCurveEdits(curves: Partial<CurveState> | null | undefined): boolean;
  createMonotoneSplineEvaluator(points: CurvePoint[]): (x: number) => number;
  buildCurveLut(points: CurvePoint[], outLut: Uint8Array): Uint8Array;
}

export interface VseMaskUtils {
  MAX_MASKS: number;
  MASK_ADJUST_KEYS: string[];
  createDefaultMask(type: MaskType, id?: string, options?: Record<string, unknown>): MaskItem;
  sanitizeMask(rawMask: unknown, index?: number): MaskItem | null;
  cloneMasks(masks: unknown): MaskItem[];
  computeMaskWeightJs(u: number, v: number, aspect: number, mask: MaskItem): number;
}

export interface VseSpotUtils {
  MAX_SPOTS: number;
  SPOT_RADIUS_MIN: number;
  SPOT_RADIUS_MAX: number;
  DEFAULT_SPOT_SIZE: number;
  spotSizeToRadius(size: number): number;
  spotRadiusToSize(radius: number): number;
  createDefaultSpot(x: number, y: number, opts?: Partial<SpotItem> & { size?: number }): SpotItem;
  sanitizeSpot(rawSpot: unknown, index?: number): SpotItem | null;
  cloneSpots(spots: unknown): SpotItem[];
}

declare global {
  interface Window {
    VseAdjustmentEngine: VseAdjustmentEngineConstructor;
    VseCurveUtils: VseCurveUtils;
    VseMaskUtils: VseMaskUtils;
    VseSpotUtils: VseSpotUtils;
  }
}

export {};
