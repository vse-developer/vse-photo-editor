import type { CameraWhiteBalance } from '../types/editor';

export interface DecodedImageResult {
  img: HTMLImageElement | ImageBitmap;
  objectUrl: string | null;
  orientation?: number;
  cameraWhiteBalance?: CameraWhiteBalance | null;
  fullWidth?: number;
  fullHeight?: number;
}

export interface RawDecodeWarning {
  shouldWarn: boolean;
  fileSizeMb: number;
  limitMb: number;
}

export interface RawWorkerOptions {
  format?: string;
  fileName?: string;
  onProgress?: (pct: number, text: string) => void;
  signal?: AbortSignal | null;
}

export interface ExportEncodeOptions {
  format: string;
  originalFormat?: string;
  quality?: number;
  sourceBlob?: Blob | null;
  removeMetadata?: boolean;
}

export interface ExportEncodeResult {
  blob: Blob;
  actualFormat: string;
  fellBackFrom?: string;
}

export interface VseImageFormatsApi {
  isRawFormat(format: string | null | undefined): boolean;
  normalizeFormatName(fmt: string | null | undefined): string;
  detectFormatFromBytes(bytes: Uint8Array, fileName?: string, mimeType?: string): string;
  detectFormatFromBlob(blob: Blob, fileName?: string): Promise<string>;
  shouldWarnBeforeRawDecode(blob: Blob): RawDecodeWarning;
  extractEmbeddedRawPreview(
    blob: Blob,
    hint?: { format?: string; fileName?: string }
  ): Promise<DecodedImageResult | null>;
  extractLibRawThumbnailFallback(
    blob: Blob,
    options?: RawWorkerOptions
  ): Promise<DecodedImageResult>;
  decodeRawHalfResolution(
    blob: Blob,
    options?: RawWorkerOptions
  ): Promise<DecodedImageResult>;
  decodeRawFullResolution(
    blob: Blob,
    options?: RawWorkerOptions
  ): Promise<DecodedImageResult>;
  decodeImageBlob(
    blob: Blob,
    hint?: { format?: string; mimeType?: string; fileName?: string }
  ): Promise<DecodedImageResult>;
  resolveExportFormat(selectedFormat: string, originalFormat?: string): string;
  canEncodeCanvasFormat(format: string): Promise<boolean>;
  encodeCanvasForExport(
    canvas: HTMLCanvasElement,
    options: ExportEncodeOptions
  ): Promise<ExportEncodeResult>;
  extractJpegExifApp1(blob: Blob): Promise<Uint8Array | null>;
  injectExifApp1IntoJpegBlob(blob: Blob, app1Segment: Uint8Array): Promise<Blob>;
  extractExifDateTaken(blob: Blob): Promise<number>;
  getFileExtensionForFormat(format: string): string;
  getFormatLabel(format: string): string;
}

declare global {
  interface Window {
    VseImageFormats: VseImageFormatsApi;
  }
}

export {};
