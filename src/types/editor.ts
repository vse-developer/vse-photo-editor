export type EditorTabKey =
  | 'light'
  | 'color'
  | 'detail'
  | 'effects'
  | 'grading'
  | 'hsl'
  | 'curve'
  | 'masks'
  | 'spot'
  | 'crop'
  | 'presets'
  | 'snapshots'
  | 'history';

export type HslColorKey =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'aqua'
  | 'blue'
  | 'purple'
  | 'magenta';

export type HslPropKey = 'hue' | 'sat' | 'lum';

export interface HslChannelState {
  hue: number;
  sat: number;
  lum: number;
}

export type HslState = Record<HslColorKey, HslChannelState>;

export type GradingZoneKey = 'shadows' | 'midtones' | 'highlights' | 'global';

export interface GradingWheel {
  hue: number;
  sat: number;
  lum: number;
}

export interface GradingState {
  shadows: GradingWheel;
  midtones: GradingWheel;
  highlights: GradingWheel;
  global: GradingWheel;
  blending: number;
  balance: number;
}

export type CurveChannelKey = 'rgb' | 'red' | 'green' | 'blue';

export interface CurvePoint {
  x: number;
  y: number;
}

export type CurveState = Record<CurveChannelKey, CurvePoint[]>;

export type MaskType = 'linear' | 'radial' | 'brush';

export interface BaseMask {
  id: string;
  type: MaskType;
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  temperature: number;
  saturation: number;
}

export interface LinearMask extends BaseMask {
  type: 'linear';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RadialMask extends BaseMask {
  type: 'radial';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angle: number;
  feather: number;
  invert: boolean;
}

export interface BrushMask extends BaseMask {
  type: 'brush';
  brushSize: number;
  feather: number;
  flow: number;
  maskWidth: number;
  maskHeight: number;
  maskData: Uint8Array;
}

export type MaskItem = LinearMask | RadialMask | BrushMask;

export type SpotMode = 'heal' | 'clone';

export interface SpotItem {
  id: string;
  mode: SpotMode;
  x: number;
  y: number;
  sourceX: number;
  sourceY: number;
  radius: number;
  opacity: number;
}

export type CropAspectKey =
  | 'free'
  | 'original'
  | '1:1'
  | '4:5'
  | '5:4'
  | '3:2'
  | '2:3'
  | '4:3'
  | '3:4'
  | '16:9'
  | '9:16'
  | 'custom';

export interface CropState {
  aspect: CropAspectKey;
  x: number;
  y: number;
  width: number;
  height: number;
  customW: number;
  customH: number;
}

export type WbPresetKey =
  | 'as_shot'
  | 'auto'
  | 'daylight'
  | 'cloudy'
  | 'shade'
  | 'tungsten'
  | 'fluorescent'
  | 'flash'
  | 'custom';

export interface EditState {
  exposure: number;
  brightness: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  whiteBalancePreset: WbPresetKey;
  temperature: number;
  tint: number;
  vibrance: number;
  saturation: number;
  texture: number;
  clarity: number;
  dehaze: number;
  sharpenAmount: number;
  sharpenRadius: number;
  sharpenDetail: number;
  sharpenMasking: number;
  nrLuminance: number;
  nrColor: number;
  vignetteAmount: number;
  vignetteMidpoint: number;
  vignetteRoundness: number;
  vignetteFeather: number;
  grainAmount: number;
  grainSize: number;
  grainRoughness: number;
  grainSeed: number;
  grading: GradingState;
  hsl: HslState;
  curve: CurveState;
  masks: MaskItem[];
  spots: SpotItem[];
  crop: CropState;
  rotation: number;
  straighten: number;
}

export type PhotoFlag = 'none' | 'picked' | 'rejected';

export interface CameraWhiteBalance {
  camMul?: number[];
  preMul?: number[];
}

export interface SnapshotRecord {
  id: string;
  name: string;
  createdAt: number;
  editState: Partial<EditState>;
}

export interface PhotoRecord {
  id: string;
  name: string;
  nameLower?: string;
  originalFormat: string;
  mimeType: string;
  originalSize?: number;
  originalBlob?: Blob;
  originalBuffer?: ArrayBuffer;
  thumbnailBlob?: Blob | null;
  thumbnailBuffer?: ArrayBuffer | null;
  thumbnailMimeType?: string;
  width: number;
  height: number;
  cameraWhiteBalance?: CameraWhiteBalance | null;
  rawFullWidth?: number;
  rawFullHeight?: number;
  rawPreviewOnly?: boolean;
  rating: number;
  flag: PhotoFlag;
  albumIds: string[];
  snapshots: SnapshotRecord[];
  dateTaken: number;
  sortDateTaken?: number;
  editState: EditState | Partial<EditState>;
  hasEdits: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AlbumRecord {
  id: string;
  name: string;
  nameLower?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface PresetRecord {
  id: string;
  name: string;
  builtIn?: boolean;
  createdAt?: number;
  values: Partial<EditState>;
}

export interface HistoryEntry {
  label: string;
  timestamp: number;
  state: EditState;
}

export type CopyGroupKey =
  | 'light'
  | 'color'
  | 'hsl'
  | 'curve'
  | 'detail'
  | 'effects'
  | 'grading'
  | 'crop'
  | 'masks'
  | 'spots';

export interface CopiedEditsPayload {
  groups: CopyGroupKey[];
  values: Record<string, unknown>;
}

export type ExportFormat = 'original' | 'jpeg' | 'png' | 'webp' | 'tiff' | 'psd';
export type BatchExportSize = 'original' | '4096' | '2048' | '1080';
export type BackupSaveMethod = 'ask' | 'share' | 'download';

export interface AppSettings {
  exportFormat: ExportFormat;
  exportQuality: number;
  removeMetadata: boolean;
  showHistogram: boolean;
  backupSaveMethod: BackupSaveMethod;
}

export interface BatchExportOptions {
  format: ExportFormat;
  quality: number;
  size: BatchExportSize;
  removeMetadata: boolean;
}

export type LibrarySortBy =
  | 'date_imported_desc'
  | 'date_imported_asc'
  | 'date_taken_desc'
  | 'date_taken_asc'
  | 'name_asc'
  | 'rating_desc';

export type LibraryFileTypeFilter =
  | 'all'
  | 'jpeg'
  | 'png'
  | 'raw'
  | 'psd'
  | 'tiff'
  | 'webp'
  | 'heic';

export interface LibraryFilters {
  minRating: number;
  flag: 'all' | 'picked' | 'rejected' | 'none';
  editedOnly: boolean;
  fileType: LibraryFileTypeFilter;
}

export interface LastBackupInfo {
  timestamp: number;
  mode: 'json' | 'zip' | 'restore';
}

export interface BackupSavePromptState {
  blob: Blob;
  filename: string;
  mimeType: string;
  subtitle: string;
}

export interface BatchFailureItem {
  name: string;
  reason: string;
}
