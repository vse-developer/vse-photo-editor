import { imageFormats } from './index';
import {
  computeDetailRadiusScale,
  decodeForImport,
  disposeDecodedSource,
  getOrientedDimensions,
  getSourceHeight,
  getSourceWidth,
  renderTransformedFrame,
} from './imagePipeline';
import {
  MAX_SAFE_PSD_PIXELS,
  PSD_SAFE_MAX_EDGE,
} from './editState';
import { processLensBlurIfEnabled } from './lensBlur';
import { ensureRetouchReadyForExport, processRetouchIfEnabled } from './retouch';
import type { EditState, ExportFormat, PhotoRecord } from '../types/editor';
import type { VseAdjustmentEngineInstance } from './shaderEngine.d';

export function buildExportFilename(format: string, basePrefix = 'VSE_Edit'): string {
  const ext = imageFormats
    ? imageFormats.getFileExtensionForFormat(format)
    : format === 'png'
      ? 'png'
      : 'jpg';
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${basePrefix}_${stamp}.${ext}`;
}

export function buildBatchExportFilename(
  originalName: string,
  index: number,
  format: string
): string {
  const cleanBase = String(originalName || `Photo_${index + 1}`)
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const prefix = cleanBase || `Photo_${index + 1}`;
  const ext = imageFormats ? imageFormats.getFileExtensionForFormat(format) : 'jpg';
  return `${prefix}_edited.${ext}`;
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function yieldToUiFrame(): Promise<void> {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}

export async function checkLargePsdWarning(
  cropWidthPx: number,
  cropHeightPx: number,
  targetFormat: string
): Promise<{ needsWarning: boolean; megapixels: number }> {
  if (targetFormat !== 'psd') return { needsWarning: false, megapixels: 0 };
  const pixels = cropWidthPx * cropHeightPx;
  if (pixels <= MAX_SAFE_PSD_PIXELS) return { needsWarning: false, megapixels: 0 };
  return {
    needsWarning: true,
    megapixels: Math.round((pixels / 1000000) * 10) / 10,
  };
}

export function computeExportCanvasScale(
  outW: number,
  outH: number,
  maxEdge: number | null,
  maxTexLimit: number
): number {
  const longest = Math.max(outW, outH) || 1;
  let cap = maxTexLimit;
  if (maxEdge && maxEdge > 0) {
    cap = Math.min(cap, maxEdge);
  }
  return longest > cap ? cap / longest : 1;
}

export async function renderRecordToExportBlob(options: {
  record: PhotoRecord;
  editState: EditState;
  adjustmentEngine: VseAdjustmentEngineInstance;
  previewSourceCanvas: HTMLCanvasElement;
  fallbackPreviewDim: number;
  selectedFormat: ExportFormat;
  quality: number;
  removeMetadata: boolean;
  maxEdge?: number | null;
  forcePsdSafeScale?: boolean;
  activeOriginalImage?: CanvasImageSource | null;
  activeCameraWhiteBalance?: PhotoRecord['cameraWhiteBalance'];
}): Promise<{
  blob: Blob;
  actualFormat: string;
  fellBackFrom?: string;
  finalW: number;
  finalH: number;
}> {
  const {
    record,
    editState,
    adjustmentEngine,
    previewSourceCanvas,
    fallbackPreviewDim,
    selectedFormat,
    quality,
    removeMetadata,
    maxEdge,
    forcePsdSafeScale,
    activeOriginalImage,
    activeCameraWhiteBalance,
  } = options;

  let exportSource: CanvasImageSource | null = null;
  let tempObjectUrl: string | null = null;
  let tempDecodedSource: HTMLImageElement | ImageBitmap | null = null;
  let resolvedCamWb = activeCameraWhiteBalance || record.cameraWhiteBalance || null;

  try {
    const isRaw = Boolean(
      imageFormats && imageFormats.isRawFormat(record.originalFormat)
    );
    if (isRaw && record.originalBlob && imageFormats) {
      try {
        const fullRaw = await imageFormats.decodeRawFullResolution(record.originalBlob, {
          format: record.originalFormat,
          fileName: record.name,
        });
        exportSource = fullRaw.img;
        tempDecodedSource = fullRaw.img;
        tempObjectUrl = fullRaw.objectUrl;
        if (fullRaw.cameraWhiteBalance) {
          resolvedCamWb = fullRaw.cameraWhiteBalance;
        }
      } catch {
        exportSource = activeOriginalImage || null;
      }
    }

    if (!exportSource && activeOriginalImage) {
      exportSource = activeOriginalImage;
    }

    if (!exportSource && record.originalBlob) {
      const decoded = await decodeForImport(record.originalBlob, {
        format: record.originalFormat,
        mimeType: record.mimeType,
        fileName: record.name,
      });
      exportSource = decoded.img;
      tempDecodedSource = decoded.img as HTMLImageElement | ImageBitmap;
      tempObjectUrl = decoded.objectUrl;
    }

    if (!exportSource) {
      throw new Error('Original photo file could not be loaded.');
    }

    const srcW = getSourceWidth(exportSource as HTMLImageElement);
    const srcH = getSourceHeight(exportSource as HTMLImageElement);
    if (!srcW || !srcH) {
      throw new Error('Invalid image dimensions.');
    }

    const oriented = getOrientedDimensions(srcW, srcH, editState.rotation);
    const cropOutW = Math.max(1, Math.round(editState.crop.width * oriented.width));
    const cropOutH = Math.max(1, Math.round(editState.crop.height * oriented.height));

    let effectiveMaxEdge = maxEdge || null;
    if (forcePsdSafeScale) {
      effectiveMaxEdge = effectiveMaxEdge
        ? Math.min(effectiveMaxEdge, PSD_SAFE_MAX_EDGE)
        : PSD_SAFE_MAX_EDGE;
    }

    const targetFormat = imageFormats
      ? imageFormats.resolveExportFormat(selectedFormat, record.originalFormat)
      : selectedFormat === 'png'
        ? 'png'
        : 'jpeg';

    const maxTex = adjustmentEngine.maxTextureSize || 4096;
    const scale = computeExportCanvasScale(cropOutW, cropOutH, effectiveMaxEdge, maxTex);
    const targetOutW = Math.max(1, Math.round(cropOutW * scale));
    const targetOutH = Math.max(1, Math.round(cropOutH * scale));

    const engineW = Math.max(1, Math.min(maxTex, Math.round(srcW * scale)));
    const engineH = Math.max(1, Math.min(maxTex, Math.round(srcH * scale)));

    let sourceForEngine: CanvasImageSource = exportSource;
    const scaledInputCanvas = document.createElement('canvas');
    if (engineW !== srcW || engineH !== srcH) {
      scaledInputCanvas.width = engineW;
      scaledInputCanvas.height = engineH;
      const sCtx = scaledInputCanvas.getContext('2d');
      if (sCtx) {
        sCtx.imageSmoothingEnabled = true;
        sCtx.imageSmoothingQuality = 'high';
        sCtx.drawImage(exportSource, 0, 0, engineW, engineH);
        sourceForEngine = scaledInputCanvas;
      }
    }

    const detailRadiusScale = computeDetailRadiusScale(
      engineW,
      engineH,
      previewSourceCanvas,
      fallbackPreviewDim
    );
    const adjustedCanvas = adjustmentEngine.process(
      sourceForEngine,
      engineW,
      engineH,
      editState,
      { detailRadiusScale }
    );
    await ensureRetouchReadyForExport(
      adjustedCanvas,
      engineW,
      engineH,
      editState.retouch,
      record.id
    );
    const retouchedCanvas = processRetouchIfEnabled(
      adjustedCanvas,
      engineW,
      engineH,
      editState.retouch,
      { cacheKey: record.id, detailRadiusScale, fastPreview: false }
    );
    const exportAdjusted = processLensBlurIfEnabled(
      retouchedCanvas,
      engineW,
      engineH,
      editState.lensBlur,
      { detailRadiusScale, fastPreview: false }
    );

    const exportCanvas = document.createElement('canvas');
    const exportCtx = exportCanvas.getContext('2d');
    if (!exportCtx) {
      throw new Error('Could not create export canvas.');
    }

    try {
      renderTransformedFrame(
        exportAdjusted,
        engineW,
        engineH,
        exportCanvas,
        exportCtx,
        true,
        editState,
        { targetOutW, targetOutH }
      );

      // Draw text layers AFTER all pixel adjustments, crop, and rotation/straighten
      // so exposure/color/detail sliders never alter text colors and typography scales to export size.
      if (Array.isArray(editState.textLayers) && editState.textLayers.length > 0) {
        try {
          const [{ ensureBundledFontsLoaded }, { drawTextLayersOnFramedCanvas }] =
            await Promise.all([import('./textFonts'), import('./textRenderer')]);
          await ensureBundledFontsLoaded(editState.textLayers);
          drawTextLayersOnFramedCanvas(exportCanvas, exportCtx, engineW, engineH, editState, true);
        } catch (textErr) {
          console.warn('Skipped optional text overlay during export:', textErr);
        }
      }

      let blob: Blob;
      let actualFormat = targetFormat;
      let fellBackFrom: string | undefined;

      if (imageFormats) {
        const res = await imageFormats.encodeCanvasForExport(exportCanvas, {
          format: targetFormat,
          originalFormat: record.originalFormat,
          quality,
          sourceBlob: record.originalBlob || null,
          removeMetadata,
        });
        blob = res.blob;
        actualFormat = res.actualFormat;
        fellBackFrom = res.fellBackFrom;
      } else {
        const mime = targetFormat === 'png' ? 'image/png' : 'image/jpeg';
        blob = await new Promise<Blob>((resolve, reject) => {
          exportCanvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Could not encode image'))),
            mime,
            Math.max(0.5, Math.min(1, quality / 100))
          );
        });
      }

      if (resolvedCamWb && record.cameraWhiteBalance !== resolvedCamWb) {
        record.cameraWhiteBalance = resolvedCamWb;
      }

      return {
        blob,
        actualFormat,
        fellBackFrom,
        finalW: exportCanvas.width,
        finalH: exportCanvas.height,
      };
    } finally {
      exportCanvas.width = 0;
      exportCanvas.height = 0;
      scaledInputCanvas.width = 0;
      scaledInputCanvas.height = 0;
    }
  } finally {
    if (tempDecodedSource && tempDecodedSource !== activeOriginalImage) {
      disposeDecodedSource(tempDecodedSource);
    }
    if (tempObjectUrl) {
      URL.revokeObjectURL(tempObjectUrl);
    }
  }
}
