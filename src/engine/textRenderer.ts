import { buildCanvasFontString } from './textFonts';
import { buildMaskTransformContext, sourceUvToOverlayPx } from './overlays';
import type { MaskTransformContext } from './overlays';
import type { EditState, TextLayer } from '../types/editor';

function clampAlpha(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = String(hex || '#000000').trim().replace('#', '');
  const full =
    cleaned.length === 3
      ? `${cleaned[0]}${cleaned[0]}${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}`
      : cleaned;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(0, 0, 0, ${clampAlpha(alpha, 1)})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${clampAlpha(alpha, 1)})`;
}

export interface MeasuredTextBlock {
  lines: string[];
  lineWidths: number[];
  fontSizePx: number;
  lineHeightPx: number;
  letterSpacingPx: number;
  textWidth: number;
  textHeight: number;
  boxX: number;
  boxY: number;
  boxWidth: number;
  boxHeight: number;
  padX: number;
  padY: number;
  cornerRadiusPx: number;
  firstBaselineY: number;
}

export interface TextCornerHandlePoint {
  x: number;
  y: number;
  centerX: number;
  centerY: number;
}

export const TEXT_CORNER_HANDLE_RADIUS = 16;
export const TEXT_CORNER_HIT_RADIUS = 30;

const graphemeSegmenter: { segment: (input: string) => Iterable<{ segment: string }> } | null =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new (Intl as unknown as {
        Segmenter: new (
          locale: string | undefined,
          opts: { granularity: 'grapheme' }
        ) => { segment: (input: string) => Iterable<{ segment: string }> };
      }).Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function splitGraphemes(line: string): string[] {
  if (!line) return [];
  if (graphemeSegmenter) {
    const out: string[] = [];
    for (const seg of graphemeSegmenter.segment(line)) {
      out.push(seg.segment);
    }
    return out;
  }
  return Array.from(line);
}

function measureLineWithSpacing(
  ctx: CanvasRenderingContext2D,
  line: string,
  letterSpacingPx: number
): number {
  if (!line) return 0;
  if (Math.abs(letterSpacingPx) < 0.05) {
    return ctx.measureText(line).width;
  }
  const clusters = splitGraphemes(line);
  if (clusters.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < clusters.length; i += 1) {
    total += ctx.measureText(clusters[i]).width;
    if (i < clusters.length - 1) total += letterSpacingPx;
  }
  return Math.max(2, total);
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  if (rad < 0.5) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Computes source-pixel-to-target-canvas-pixel scale factor for a transform context.
 * Because `fontSize` is normalized to `Math.min(srcW, srcH)`, multiplying by this factor
 * keeps typography, outline width, shadow offsets, and background box padding identical
 * across preview zoom levels, thumbnails, and full-resolution export.
 */
export function getTextPxScale(tx: MaskTransformContext): number {
  return (tx.rectW / Math.max(1, tx.outW)) * tx.fillScale;
}

export function getLayerFontSizePx(layer: TextLayer, tx: MaskTransformContext): number {
  const shortEdge = Math.min(tx.srcW, tx.srcH);
  return Math.max(4, layer.fontSize * shortEdge * getTextPxScale(tx));
}

export function getLayerScreenAngleDeg(layer: TextLayer, tx: MaskTransformContext): number {
  return layer.rotation + (tx.totalAngleRad * 180) / Math.PI;
}

/**
 * Measures a text layer in its rotated local coordinate space centered at (0, 0).
 */
export function measureTextLayerBlock(
  ctx: CanvasRenderingContext2D,
  layer: TextLayer,
  tx: MaskTransformContext
): MeasuredTextBlock {
  const fontSizePx = getLayerFontSizePx(layer, tx);
  const rawText = layer.text && layer.text.length > 0 ? layer.text : 'Tap to edit';
  const lines = rawText.split(/\r?\n/);
  const lineHeightPx = fontSizePx * Math.max(0.8, Math.min(2.6, layer.lineHeight || 1.25));
  const letterSpacingPx = fontSizePx * (layer.letterSpacing || 0);

  ctx.save();
  ctx.font = buildCanvasFontString(layer, fontSizePx);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  const lineWidths = lines.map((line) => measureLineWithSpacing(ctx, line, letterSpacingPx));
  const maxLineWidth = Math.max(fontSizePx * 0.8, ...lineWidths);
  const blockHeight = (lines.length - 1) * lineHeightPx + fontSizePx * 1.1;

  // Approximate visual center of stacked text lines
  const topY = -blockHeight * 0.5;
  const firstBaselineY = topY + fontSizePx * 0.86;

  const padScale = layer.boxEnabled ? Math.max(0.12, (layer.boxPadding ?? 36) / 100) : 0.22;
  const padX = fontSizePx * (layer.boxEnabled ? padScale * 1.25 : padScale);
  const padY = fontSizePx * (layer.boxEnabled ? padScale * 0.85 : padScale * 0.65);

  const boxWidth = maxLineWidth + padX * 2;
  const boxHeight = blockHeight + padY * 2;
  const boxX = -boxWidth * 0.5;
  const boxY = -boxHeight * 0.5;
  const cornerRadiusPx = layer.boxEnabled
    ? Math.min(boxWidth * 0.5, boxHeight * 0.5, fontSizePx * ((layer.boxRadius ?? 24) / 100))
    : 0;

  ctx.restore();

  return {
    lines,
    lineWidths,
    fontSizePx,
    lineHeightPx,
    letterSpacingPx,
    textWidth: maxLineWidth,
    textHeight: blockHeight,
    boxX,
    boxY,
    boxWidth,
    boxHeight,
    padX,
    padY,
    cornerRadiusPx,
    firstBaselineY,
  };
}

function drawAlignedTextLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  lineWidth: number,
  startX: number,
  baselineY: number,
  letterSpacingPx: number,
  mode: 'stroke' | 'fill'
): void {
  if (!line) return;

  // Native shaping pass when letter spacing is near zero so Sinhala / non-Latin ligatures remain intact
  if (Math.abs(letterSpacingPx) < 0.05) {
    if (mode === 'stroke') {
      ctx.strokeText(line, startX, baselineY);
    } else {
      ctx.fillText(line, startX, baselineY);
    }
    return;
  }

  const clusters = splitGraphemes(line);
  let cursorX = startX;
  for (let i = 0; i < clusters.length; i += 1) {
    const ch = clusters[i];
    if (mode === 'stroke') {
      ctx.strokeText(ch, cursorX, baselineY);
    } else {
      ctx.fillText(ch, cursorX, baselineY);
    }
    cursorX += ctx.measureText(ch).width + letterSpacingPx;
  }
  void lineWidth;
}

/**
 * Renders a single TextLayer at its photo-relative position onto `ctx`.
 */
export function drawSingleTextLayer(
  ctx: CanvasRenderingContext2D,
  layer: TextLayer,
  tx: MaskTransformContext,
  options: { isSelected?: boolean; showSelectionBox?: boolean } = {}
): void {
  if (!layer.visible) return;
  const center = sourceUvToOverlayPx(layer.x, layer.y, tx);
  const angleRad = (getLayerScreenAngleDeg(layer, tx) * Math.PI) / 180;
  const measured = measureTextLayerBlock(ctx, layer, tx);
  const layerAlpha = clampAlpha((layer.opacity ?? 100) / 100, 1);
  if (layerAlpha <= 0 && !options.isSelected) return;

  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(angleRad);

  // 1. Optional Background Box (never affected by photo adjustments)
  if (layer.boxEnabled && layerAlpha > 0) {
    const boxAlpha = clampAlpha(((layer.boxOpacity ?? 75) / 100) * layerAlpha, 0.75);
    if (boxAlpha > 0) {
      ctx.save();
      ctx.globalAlpha = boxAlpha;
      ctx.fillStyle = layer.boxColor || '#0F172A';
      drawRoundedRectPath(
        ctx,
        measured.boxX,
        measured.boxY,
        measured.boxWidth,
        measured.boxHeight,
        measured.cornerRadiusPx
      );
      ctx.fill();
      ctx.restore();
    }
  }

  // 2. Configure text typography + effects
  const fontStr = buildCanvasFontString(layer, measured.fontSizePx);
  const textAreaHalfW = measured.textWidth * 0.5;
  const outlinePx = layer.outlineEnabled
    ? Math.max(0.75, measured.fontSizePx * ((layer.outlineWidth ?? 8) / 100) * 2.1)
    : 0;

  const configureShadow = () => {
    if (!layer.shadowEnabled) {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      return;
    }
    const blurPx = Math.max(0, measured.fontSizePx * ((layer.shadowBlur ?? 18) / 100) * 1.15);
    const offX = measured.fontSizePx * ((layer.shadowOffsetX ?? 0) / 100) * 0.75;
    const offY = measured.fontSizePx * ((layer.shadowOffsetY ?? 6) / 100) * 0.75;
    // Rotate shadow offset gently in screen-relative coords or local coords cleanly
    ctx.shadowColor = hexToRgba(layer.shadowColor || '#000000', 0.85 * layerAlpha);
    ctx.shadowBlur = blurPx;
    ctx.shadowOffsetX = offX;
    ctx.shadowOffsetY = offY;
  };

  if (layerAlpha > 0) {
    ctx.save();
    ctx.globalAlpha = layerAlpha;
    ctx.font = fontStr;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    const getLineStartX = (lineW: number): number => {
      if (layer.align === 'left') return -textAreaHalfW;
      if (layer.align === 'right') return textAreaHalfW - lineW;
      return -lineW * 0.5;
    };

    // Outline pass (drawn beneath fill; receives drop shadow when both are active)
    if (layer.outlineEnabled && outlinePx > 0) {
      ctx.save();
      configureShadow();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = outlinePx;
      ctx.strokeStyle = layer.outlineColor || '#000000';
      for (let i = 0; i < measured.lines.length; i += 1) {
        const line = measured.lines[i];
        const lineW = measured.lineWidths[i];
        const startX = getLineStartX(lineW);
        const baselineY = measured.firstBaselineY + i * measured.lineHeightPx;
        drawAlignedTextLine(
          ctx,
          line,
          lineW,
          startX,
          baselineY,
          measured.letterSpacingPx,
          'stroke'
        );
        if (layer.underline && line.trim().length > 0) {
          const underY = baselineY + measured.fontSizePx * 0.14;
          ctx.beginPath();
          ctx.moveTo(startX, underY);
          ctx.lineTo(startX + lineW, underY);
          ctx.lineWidth = Math.max(1.5, measured.fontSizePx * 0.068 + outlinePx * 0.65);
          ctx.stroke();
          ctx.lineWidth = outlinePx;
        }
      }
      ctx.restore();
    }

    // Fill pass (carries shadow if no outline was drawn)
    ctx.save();
    if (!layer.outlineEnabled) {
      configureShadow();
    } else {
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }
    ctx.fillStyle = layer.color || '#FFFFFF';

    for (let i = 0; i < measured.lines.length; i += 1) {
      const line = measured.lines[i];
      const lineW = measured.lineWidths[i];
      const startX = getLineStartX(lineW);
      const baselineY = measured.firstBaselineY + i * measured.lineHeightPx;
      drawAlignedTextLine(
        ctx,
        line,
        lineW,
        startX,
        baselineY,
        measured.letterSpacingPx,
        'fill'
      );
      if (layer.underline && line.trim().length > 0) {
        const underY = baselineY + measured.fontSizePx * 0.14;
        const underH = Math.max(1.2, measured.fontSizePx * 0.068);
        ctx.fillRect(startX, underY - underH * 0.5, lineW, underH);
      }
    }
    ctx.restore();
    ctx.restore();
  }

  // 3. Selection frame & finger-friendly corner resize/rotate handle (stage only)
  if (options.isSelected && options.showSelectionBox) {
    const selPad = 6;
    const sx = measured.boxX - selPad;
    const sy = measured.boxY - selPad;
    const sw = measured.boxWidth + selPad * 2;
    const sh = measured.boxHeight + selPad * 2;

    ctx.save();
    ctx.globalAlpha = 1;
    // Outer dark halo for high contrast on bright photos
    ctx.strokeStyle = 'rgba(13, 15, 18, 0.72)';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(sx, sy, sw, sh);

    // Inner bright frame
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(sx, sy, sw, sh);
    ctx.setLineDash([]);

    // Corner resize + rotate handle at bottom-right corner
    const hx = sx + sw;
    const hy = sy + sh;

    ctx.beginPath();
    ctx.arc(hx, hy, TEXT_CORNER_HANDLE_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = '#38BDF8';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#0D0F12';
    ctx.stroke();

    // Inner double-arrow / rotate glyph inside the corner handle
    ctx.strokeStyle = '#09101D';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Curved arc + arrowhead + diagonal resize indicator
    ctx.beginPath();
    ctx.arc(hx, hy, 6.2, -Math.PI * 0.85, Math.PI * 0.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(hx - 4.5, hy - 4.5);
    ctx.lineTo(hx + 4.5, hy + 4.5);
    ctx.stroke();
    // Small arrowhead at bottom-right tip
    ctx.beginPath();
    ctx.moveTo(hx + 4.5, hy + 1);
    ctx.lineTo(hx + 4.5, hy + 4.5);
    ctx.lineTo(hx + 1, hy + 4.5);
    ctx.stroke();

    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws all visible text layers onto an overlay canvas on top of the preview stage.
 */
export function drawTextOverlayCanvas(options: {
  canvas: HTMLCanvasElement;
  tx: MaskTransformContext;
  layers: TextLayer[];
  selectedTextId: string | null;
  showSelectionBox: boolean;
  showText: boolean;
}): void {
  const { canvas, tx, layers, selectedTextId, showSelectionBox, showText } = options;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tx.wrapW, tx.wrapH);

  if (showText && Array.isArray(layers) && layers.length > 0) {
    layers.forEach((layer) => {
      drawSingleTextLayer(ctx, layer, tx, {
        isSelected: layer.id === selectedTextId,
        showSelectionBox,
      });
    });
  }

  ctx.restore();
}

/**
 * Draws all visible text layers directly onto an already cropped/transformed canvas
 * (used identically by Export, Batch Export, and Library Thumbnail generation).
 */
export function drawTextLayersOnFramedCanvas(
  targetCanvas: HTMLCanvasElement,
  targetCtx: CanvasRenderingContext2D,
  sourceWidth: number,
  sourceHeight: number,
  editState: EditState,
  applyCropBounds: boolean
): void {
  const layers = editState.textLayers;
  if (!Array.isArray(layers) || layers.length === 0) return;

  const tx = buildMaskTransformContext(
    sourceWidth,
    sourceHeight,
    {
      left: 0,
      top: 0,
      width: targetCanvas.width,
      height: targetCanvas.height,
      wrapW: targetCanvas.width,
      wrapH: targetCanvas.height,
      scale: 1,
    },
    editState,
    applyCropBounds
  );
  if (!tx) return;

  layers.forEach((layer) => {
    drawSingleTextLayer(targetCtx, layer, tx, {
      isSelected: false,
      showSelectionBox: false,
    });
  });
}

/**
 * Computes overlay-space coordinates for the selected layer's corner handle + center.
 */
export function getTextCornerHandlePosition(
  ctx: CanvasRenderingContext2D,
  layer: TextLayer,
  tx: MaskTransformContext
): TextCornerHandlePoint {
  const center = sourceUvToOverlayPx(layer.x, layer.y, tx);
  const measured = measureTextLayerBlock(ctx, layer, tx);
  const selPad = 6;
  const localX = measured.boxX + measured.boxWidth + selPad;
  const localY = measured.boxY + measured.boxHeight + selPad;
  const rad = (getLayerScreenAngleDeg(layer, tx) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: center.x + localX * cos - localY * sin,
    y: center.y + localX * sin + localY * cos,
    centerX: center.x,
    centerY: center.y,
  };
}

/**
 * Returns true if overlay coordinates `(px, py)` hit the selected text layer's corner resize/rotate handle.
 */
export function hitTestTextCornerHandle(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  layer: TextLayer,
  tx: MaskTransformContext,
  hitRadius = TEXT_CORNER_HIT_RADIUS
): boolean {
  if (!layer.visible) return false;
  const pt = getTextCornerHandlePosition(ctx, layer, tx);
  return Math.hypot(px - pt.x, py - pt.y) <= hitRadius;
}

/**
 * Hit tests visible text layers from topmost down to bottommost.
 */
export function hitTestTextLayerBody(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  layers: TextLayer[],
  tx: MaskTransformContext
): TextLayer | null {
  if (!Array.isArray(layers) || layers.length === 0) return null;
  for (let i = layers.length - 1; i >= 0; i -= 1) {
    const layer = layers[i];
    if (!layer || !layer.visible) continue;
    const center = sourceUvToOverlayPx(layer.x, layer.y, tx);
    const rad = (getLayerScreenAngleDeg(layer, tx) * Math.PI) / 180;
    const cos = Math.cos(-rad);
    const sin = Math.sin(-rad);
    const dx = px - center.x;
    const dy = py - center.y;
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;

    const measured = measureTextLayerBlock(ctx, layer, tx);
    const padHit = 14;
    if (
      localX >= measured.boxX - padHit &&
      localX <= measured.boxX + measured.boxWidth + padHit &&
      localY >= measured.boxY - padHit &&
      localY <= measured.boxY + measured.boxHeight + padHit
    ) {
      return layer;
    }
  }
  return null;
}
