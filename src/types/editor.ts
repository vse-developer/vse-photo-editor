export type EditorTabKey =
  | 'quick'
  | 'light'
  | 'color'
  | 'detail'
  | 'effects'
  | 'grading'
  | 'hsl'
  | 'curve'
  | 'geometry'
  | 'masks'
  | 'spot'
  | 'lensBlur'
  | 'retouch'
  | 'crop'
  | 'text'
  | 'presets'
  | 'snapshots'
  | 'history';

/** Tools that support interactive pending-action sessions (Apply commits 1 Undo step, Cancel discards). */
export type PendingToolKey = 'crop' | 'geometry' | 'masks' | 'spot' | 'lensBlur' | 'retouch' | 'text';

export type ViewportTier = 'phone' | 'tablet' | 'desktop';
export type PhoneSheetState = 'collapsed' | 'peek' | 'half' | 'full';
export type AppLanguage = 'en' | 'es' | 'fr' | 'de' | 'pt' | 'ja';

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

export type AiMaskType =
  | 'ai_subject'
  | 'ai_background'
  | 'ai_sky'
  | 'ai_people'
  | 'ai_skin'
  | 'ai_tap';

export type MaskType = 'linear' | 'radial' | 'brush' | AiMaskType;

export type MaskCombineOp = 'add' | 'subtract' | 'intersect';

export interface BaseMask {
  id: string;
  type: MaskType;
  name?: string;
  visible?: boolean;
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  temperature: number;
  tint: number;
  saturation: number;
  clarity: number;
  dehaze: number;
  sharpen: number;
  noise: number;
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

export interface AiMask extends BaseMask {
  type: AiMaskType;
  brushSize: number;
  feather: number;
  smoothEdges: number;
  invert: boolean;
  maskWidth: number;
  maskHeight: number;
  maskData: Uint8Array;
  baseData: Uint8Array;
  personLabels?: Uint8Array;
  personCount?: number;
  personIndex?: number;
  tapPoints?: { x: number; y: number }[];
}

export type MaskItem = LinearMask | RadialMask | BrushMask | AiMask;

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

export interface PerspectiveGuideLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type PerspectiveUprightMode = 'off' | 'auto' | 'level' | 'vertical' | 'full' | 'guided';

export interface PerspectiveState {
  vertical: number;
  horizontal: number;
  rotate: number;
  aspect: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  constrainCrop: boolean;
  uprightMode: PerspectiveUprightMode;
  guidedLines: PerspectiveGuideLine[];
}

export type LensBlurFocusType = 'radial' | 'linear' | 'brush';
export type LensBlurStyle = 'gaussian' | 'bokeh';
export type LensBlurBokehShape = 'circle' | 'hexagon' | 'heart' | 'star';

export interface LensBlurState {
  enabled: boolean;
  focusType: LensBlurFocusType;
  blurAmount: number;
  style: LensBlurStyle;
  bokehShape: LensBlurBokehShape;
  highlightBoost: number;
  bokehBrightness: number;
  bokehSize: number;
  depthHint: number;
  invert: boolean;
  /** Radial focus ellipse center/radii/angle in source photo UV space (0..1, radians). */
  radialCx: number;
  radialCy: number;
  radialRx: number;
  radialRy: number;
  radialAngle: number;
  radialFeather: number;
  /** Tilt-shift parallel line midpoints in source photo UV space (0..1). */
  linearX1: number;
  linearY1: number;
  linearX2: number;
  linearY2: number;
  linearFeather: number;
  /** Brush focus mask (0 = blurred, 255 = sharp focus in source photo UV space). */
  brushSize: number;
  brushFeather: number;
  brushWidth: number;
  brushHeight: number;
  brushVersion: number;
  brushData: Uint8Array;
}

export interface RetouchSliders {
  skinSmoothing: number;
  skinToneEven: number;
  darkCircles: number;
  eyeBrighten: number;
  eyeSharpen: number;
  teethWhiten: number;
  lipColor: number;
  lipColorHex: string;
  faceLight: number;
  faceSlim: number;
}

export interface RetouchState {
  enabled: boolean;
  /** -1 = apply to All faces, 0..N-1 = specific face index */
  selectedFaceIndex: number;
  global: RetouchSliders;
  perFace: RetouchSliders[];
  /** Manual brush smoothing fallback when no face is found or selected by user */
  manualMode: boolean;
  manualSmoothing: number;
  manualBrushSize: number;
  manualBrushFeather: number;
  manualBrushWidth: number;
  manualBrushHeight: number;
  manualBrushVersion: number;
  manualBrushData: Uint8Array;
}

export type TextAlign = 'left' | 'center' | 'right';

export interface TextLayer {
  id: string;
  text: string;
  visible: boolean;
  /** Normalized anchor center in source photo UV space (0..1 across original photo width/height). */
  x: number;
  y: number;
  /** Relative font size as a fraction of the source photo short edge (e.g. 0.065 = 6.5%). */
  fontSize: number;
  /** Degrees in source photo space (counteracts photo rotation+straighten when added so text starts upright). */
  rotation: number;
  fontId: string;
  color: string;
  /** Text fill/stroke opacity (0..100). */
  opacity: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: TextAlign;
  /** Extra spacing between graphemes in em units (-0.08..0.6). */
  letterSpacing: number;
  /** Line height multiplier (0.8..2.6). */
  lineHeight: number;
  shadowEnabled: boolean;
  shadowColor: string;
  /** Shadow blur relative to font size (0..60). */
  shadowBlur: number;
  /** Shadow X offset relative to font size (-50..50). */
  shadowOffsetX: number;
  /** Shadow Y offset relative to font size (-50..50). */
  shadowOffsetY: number;
  outlineEnabled: boolean;
  outlineColor: string;
  /** Outline stroke width relative to font size (1..30). */
  outlineWidth: number;
  boxEnabled: boolean;
  boxColor: string;
  /** Background box opacity (0..100). */
  boxOpacity: number;
  /** Background box corner radius relative to font size (0..100). */
  boxRadius: number;
  /** Background box padding relative to font size (0..100). */
  boxPadding: number;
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
  perspective: PerspectiveState;
  lensBlur: LensBlurState;
  retouch: RetouchState;
  textLayers: TextLayer[];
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

export type PhotoTagSource = 'auto' | 'custom';

export interface PhotoTagItem {
  tag: string;
  confidence: number;
  source?: PhotoTagSource;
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
  tags?: PhotoTagItem[];
  tagsScannedAt?: number;
  dateTaken: number;
  sortDateTaken?: number;
  editState: EditState | Partial<EditState>;
  hasEdits: boolean;
  /** True when metadata + edits were restored from Drive library.json and original file is not yet downloaded locally. */
  cloudOnly?: boolean;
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

export type PresetCategory =
  | 'Portrait'
  | 'Landscape'
  | 'Black & White'
  | 'Film & Vintage'
  | 'Cinematic'
  | 'Creative'
  | 'Classic';

export interface PresetSettings
  extends Omit<Partial<EditState>, 'hsl' | 'curve' | 'grading'> {
  hsl?: Partial<Record<HslColorKey, Partial<HslChannelState>>>;
  curve?: Partial<CurveState>;
  grading?: {
    shadows?: Partial<GradingWheel>;
    midtones?: Partial<GradingWheel>;
    highlights?: Partial<GradingWheel>;
    global?: Partial<GradingWheel>;
    blending?: number;
    balance?: number;
  };
}

export interface PresetRecord {
  id: string;
  name: string;
  category?: PresetCategory;
  builtIn?: boolean;
  createdAt?: number;
  settings?: PresetSettings;
  values?: Partial<EditState>;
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
  | 'spots'
  | 'lensBlur'
  | 'retouch';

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
  cloudBackupOriginals: boolean;
  cloudWifiOnly: boolean;
  autoTagPhotos: boolean;
  language?: AppLanguage;
  updatedAt?: number;
}

export interface GoogleUserProfile {
  name: string;
  email: string;
  picture: string;
}

export type CloudAuthStatus =
  | 'signed_out'
  | 'signing_in'
  | 'connected'
  | 'needs_reconnect';

export type CloudSyncPhase =
  | 'idle'
  | 'syncing_library'
  | 'uploading'
  | 'restoring'
  | 'deleting'
  | 'waiting_wifi'
  | 'offline'
  | 'error';

export interface CloudTransferProgress {
  currentIndex: number;
  totalCount: number;
  currentName: string;
  bytesDone: number;
  bytesTotal: number;
  pct: number;
}

export interface CloudStorageUsage {
  appBytes: number;
  appFileCount: number;
  driveFreeBytes: number | null;
  driveTotalBytes: number | null;
  checkedAt: number;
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
  tag: string | null;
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
