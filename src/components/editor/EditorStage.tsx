import React from 'react';
import type { PendingToolKey } from '../../types/editor';

const FLOATING_TOOL_NAMES: Record<PendingToolKey, string> = {
  crop: 'Crop',
  geometry: 'Geometry',
  masks: 'Masks',
  spot: 'Spots',
  lensBlur: 'Lens Blur',
  retouch: 'Retouch',
  text: 'Text',
};

interface EditorStageProps {
  stageRef: React.RefObject<HTMLElement | null>;
  canvasWrapperRef: React.RefObject<HTMLDivElement | null>;
  editorCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  zoomDetailCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  originalCompareImgRef: React.RefObject<HTMLImageElement | null>;
  cropOverlayRef: React.RefObject<HTMLDivElement | null>;
  cropShadeBoxRef: React.RefObject<HTMLDivElement | null>;
  cropBoxRef: React.RefObject<HTMLDivElement | null>;
  geometryOverlayRef: React.RefObject<HTMLDivElement | null>;
  clippingOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  perspectiveOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  maskOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  spotOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  lensBlurOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  retouchOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  textOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  wbPickerOverlayRef: React.RefObject<HTMLDivElement | null>;
  wbLoupeRef: React.RefObject<HTMLCanvasElement | null>;
  hasPhoto: boolean;
  isComparingOriginal: boolean;
  isShowingOriginalImg: boolean;
  isHoldingBeforeRetouch?: boolean;
  isMaximized: boolean;
  geometryAngleDeg: number;
  floatingPendingTool: PendingToolKey | null;
  originalFileUrl: string | null;
  rawPreviewOnly: boolean;
  rawProgressVisible: boolean;
  rawProgressText: string;
  rawProgressPct: number;
  isWbEyedropperActive: boolean;
  phoneFloatingToolbar?: React.ReactNode;
  onCancelWbEyedropper: () => void;
  onToggleMaximize: () => void;
  onApplyFloatingPendingTool: (tool: PendingToolKey) => void;
  onCancelFloatingPendingTool: (tool: PendingToolKey) => void;
  onStagePointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onStagePointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  onStagePointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  onStageWheel: (e: React.WheelEvent<HTMLElement>) => void;
  onCropPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onMaskPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onMaskPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onMaskPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onMaskPointerLeave: () => void;
  onSpotPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onSpotPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onSpotPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onLensBlurPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onLensBlurPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onLensBlurPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onLensBlurPointerLeave: () => void;
  onRetouchPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onRetouchPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onRetouchPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onRetouchPointerLeave: () => void;
  onTextPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onTextPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onTextPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPerspectivePointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPerspectivePointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPerspectivePointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onWbPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onWbPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onWbPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onWbPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export const EditorStage: React.FC<EditorStageProps> = ({
  stageRef,
  canvasWrapperRef,
  editorCanvasRef,
  zoomDetailCanvasRef,
  originalCompareImgRef,
  cropOverlayRef,
  cropShadeBoxRef,
  cropBoxRef,
  geometryOverlayRef,
  clippingOverlayRef,
  perspectiveOverlayRef,
  maskOverlayRef,
  spotOverlayRef,
  lensBlurOverlayRef,
  retouchOverlayRef,
  textOverlayRef,
  wbPickerOverlayRef,
  wbLoupeRef,
  hasPhoto,
  isComparingOriginal,
  isShowingOriginalImg,
  isHoldingBeforeRetouch,
  isMaximized,
  geometryAngleDeg,
  floatingPendingTool,
  originalFileUrl,
  rawPreviewOnly,
  rawProgressVisible,
  rawProgressText,
  rawProgressPct,
  isWbEyedropperActive,
  phoneFloatingToolbar,
  onCancelWbEyedropper,
  onToggleMaximize,
  onApplyFloatingPendingTool,
  onCancelFloatingPendingTool,
  onStagePointerDown,
  onStagePointerMove,
  onStagePointerUp,
  onStageWheel,
  onCropPointerDown,
  onMaskPointerDown,
  onMaskPointerMove,
  onMaskPointerUp,
  onMaskPointerLeave,
  onSpotPointerDown,
  onSpotPointerMove,
  onSpotPointerUp,
  onLensBlurPointerDown,
  onLensBlurPointerMove,
  onLensBlurPointerUp,
  onLensBlurPointerLeave,
  onRetouchPointerDown,
  onRetouchPointerMove,
  onRetouchPointerUp,
  onRetouchPointerLeave,
  onTextPointerDown,
  onTextPointerMove,
  onTextPointerUp,
  onPerspectivePointerDown,
  onPerspectivePointerMove,
  onPerspectivePointerUp,
  onWbPointerDown,
  onWbPointerMove,
  onWbPointerUp,
  onWbPointerCancel,
}) => {
  return (
    <main
      ref={stageRef as React.RefObject<HTMLElement>}
      className="stage"
      id="stage"
      data-tutorial="preview"
      onPointerDown={onStagePointerDown}
      onPointerMove={onStagePointerMove}
      onPointerUp={onStagePointerUp}
      onPointerCancel={onStagePointerUp}
      onWheel={onStageWheel}
    >
      <div ref={canvasWrapperRef} className="canvas-wrapper" id="canvas-wrapper">
        <canvas
          ref={editorCanvasRef}
          id="editor-canvas"
          aria-label="Photo editing canvas"
          className={!hasPhoto || isShowingOriginalImg ? 'is-hidden' : ''}
        />
        <canvas
          ref={zoomDetailCanvasRef}
          className="zoom-detail-canvas is-hidden"
          id="zoom-detail-canvas"
          aria-hidden="true"
        />
        <img
          ref={originalCompareImgRef}
          id="original-compare-img"
          src={originalFileUrl || undefined}
          className={
            isShowingOriginalImg && originalFileUrl
              ? 'original-compare-img'
              : 'original-compare-img is-hidden'
          }
          alt="Original photo file"
        />

        <div
          ref={cropOverlayRef}
          className="crop-overlay is-hidden"
          id="crop-overlay"
          onPointerDown={onCropPointerDown}
        >
          <div className="crop-shade-clip" aria-hidden="true">
            <div ref={cropShadeBoxRef} className="crop-shade-box" id="crop-shade-box" />
          </div>
          <div ref={cropBoxRef} className="crop-box" id="crop-box" data-drag-mode="move">
            <span className="crop-grid-v crop-grid-v1" aria-hidden="true" />
            <span className="crop-grid-v crop-grid-v2" aria-hidden="true" />
            <span className="crop-grid-h crop-grid-h1" aria-hidden="true" />
            <span className="crop-grid-h crop-grid-h2" aria-hidden="true" />

            <span className="crop-handle handle-nw" data-drag-mode="nw" aria-label="Resize top-left crop" />
            <span className="crop-handle handle-ne" data-drag-mode="ne" aria-label="Resize top-right crop" />
            <span className="crop-handle handle-sw" data-drag-mode="sw" aria-label="Resize bottom-left crop" />
            <span className="crop-handle handle-se" data-drag-mode="se" aria-label="Resize bottom-right crop" />
            <span className="crop-edge edge-n" data-drag-mode="n" aria-hidden="true" />
            <span className="crop-edge edge-s" data-drag-mode="s" aria-hidden="true" />
            <span className="crop-edge edge-w" data-drag-mode="w" aria-hidden="true" />
            <span className="crop-edge edge-e" data-drag-mode="e" aria-hidden="true" />
          </div>
        </div>

        {/* Geometry alignment guide lines shown while Geometry mode is active */}
        <div
          ref={geometryOverlayRef}
          className="geometry-overlay is-hidden"
          id="geometry-overlay"
          aria-hidden="true"
        >
          <span className="geometry-line geometry-line-v1" />
          <span className="geometry-line geometry-line-v2" />
          <span className="geometry-line geometry-line-v3" />
          <span className="geometry-line geometry-line-h1" />
          <span className="geometry-line geometry-line-h2" />
          <span className="geometry-line geometry-line-h3" />
          <span className="geometry-horizon-bar" />
          <span className="geometry-angle-readout">
            {geometryAngleDeg > 0 ? `+${geometryAngleDeg.toFixed(1)}°` : `${geometryAngleDeg.toFixed(1)}°`}
          </span>
        </div>

        <canvas
          ref={clippingOverlayRef}
          className="clipping-overlay is-hidden"
          id="clipping-overlay-canvas"
          aria-hidden="true"
        />

        <canvas
          ref={perspectiveOverlayRef}
          className="perspective-overlay is-hidden"
          id="perspective-overlay-canvas"
          aria-label="Perspective grid and guided upright overlay"
          onPointerDown={onPerspectivePointerDown}
          onPointerMove={onPerspectivePointerMove}
          onPointerUp={onPerspectivePointerUp}
          onPointerCancel={onPerspectivePointerUp}
        />

        <canvas
          ref={maskOverlayRef}
          className="mask-overlay is-hidden"
          id="mask-overlay-canvas"
          aria-label="Interactive gradient mask overlay"
          onPointerDown={onMaskPointerDown}
          onPointerMove={onMaskPointerMove}
          onPointerUp={onMaskPointerUp}
          onPointerCancel={onMaskPointerUp}
          onPointerLeave={onMaskPointerLeave}
        />

        <canvas
          ref={spotOverlayRef}
          className="spot-overlay is-hidden"
          id="spot-overlay-canvas"
          aria-label="Interactive spot removal overlay"
          onPointerDown={onSpotPointerDown}
          onPointerMove={onSpotPointerMove}
          onPointerUp={onSpotPointerUp}
          onPointerCancel={onSpotPointerUp}
        />

        <canvas
          ref={lensBlurOverlayRef}
          className="lens-blur-overlay is-hidden"
          id="lens-blur-overlay-canvas"
          aria-label="Interactive Lens Blur focus overlay"
          onPointerDown={onLensBlurPointerDown}
          onPointerMove={onLensBlurPointerMove}
          onPointerUp={onLensBlurPointerUp}
          onPointerCancel={onLensBlurPointerUp}
          onPointerLeave={onLensBlurPointerLeave}
        />

        <canvas
          ref={retouchOverlayRef}
          className="retouch-overlay is-hidden"
          id="retouch-overlay-canvas"
          aria-label="Interactive Portrait Retouch overlay"
          onPointerDown={onRetouchPointerDown}
          onPointerMove={onRetouchPointerMove}
          onPointerUp={onRetouchPointerUp}
          onPointerCancel={onRetouchPointerUp}
          onPointerLeave={onRetouchPointerLeave}
        />

        <canvas
          ref={textOverlayRef}
          className="text-overlay is-hidden"
          id="text-overlay-canvas"
          aria-label="Interactive text layers overlay"
          onPointerDown={onTextPointerDown}
          onPointerMove={onTextPointerMove}
          onPointerUp={onTextPointerUp}
          onPointerCancel={onTextPointerUp}
        />

        <div
          ref={wbPickerOverlayRef}
          className={isWbEyedropperActive ? 'wb-picker-overlay' : 'wb-picker-overlay is-hidden'}
          id="wb-picker-overlay"
          aria-label="Tap neutral gray area on photo to set white balance"
          onPointerDown={onWbPointerDown}
          onPointerMove={onWbPointerMove}
          onPointerUp={onWbPointerUp}
          onPointerCancel={onWbPointerCancel}
        />
        <canvas
          ref={wbLoupeRef}
          className="wb-loupe is-hidden"
          id="wb-loupe"
          width={96}
          height={96}
          aria-hidden="true"
        />

        <div
          className={
            isComparingOriginal || isShowingOriginalImg || isHoldingBeforeRetouch
              ? 'compare-badge'
              : 'compare-badge is-hidden'
          }
          id="compare-badge"
        >
          {isHoldingBeforeRetouch && !isComparingOriginal && !isShowingOriginalImg
            ? 'Before Retouch'
            : 'Original'}
        </div>
        <div
          className={rawPreviewOnly ? 'raw-preview-badge' : 'raw-preview-badge is-hidden'}
          id="raw-preview-badge"
          role="status"
        >
          Preview only
        </div>
      </div>

      {/* Floating Cancel & Apply buttons when bottom sheet is minimized with a pending interactive tool active */}
      {floatingPendingTool && !isMaximized && !isWbEyedropperActive && (
        <div
          className="stage-floating-tool-bar"
          role="toolbar"
          aria-label={`${FLOATING_TOOL_NAMES[floatingPendingTool]} actions`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="stage-floating-cancel-btn"
            aria-label={`Cancel ${FLOATING_TOOL_NAMES[floatingPendingTool]} changes`}
            onClick={() => onCancelFloatingPendingTool(floatingPendingTool)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
            <span>Cancel</span>
          </button>
          <button
            type="button"
            className="stage-floating-apply-btn"
            aria-label={`Apply ${FLOATING_TOOL_NAMES[floatingPendingTool]} changes`}
            onClick={() => onApplyFloatingPendingTool(floatingPendingTool)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
            </svg>
            <span>Apply {FLOATING_TOOL_NAMES[floatingPendingTool]}</span>
          </button>
        </div>
      )}

      {/* Phone collapsible floating mini-toolbar over the photo */}
      {!isMaximized && phoneFloatingToolbar}

      {/* Restore panels floating button when Focus Mode is active */}
      {isMaximized && (
        <button
          type="button"
          id="restore-maximize-btn"
          className="stage-restore-maximize-btn"
          aria-label="Exit focus mode"
          title="Exit focus mode (tap photo, Tab, F, or Esc)"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onToggleMaximize}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" />
          </svg>
          <span>Exit focus</span>
        </button>
      )}

      <div
        className={isWbEyedropperActive ? 'wb-picker-banner' : 'wb-picker-banner is-hidden'}
        id="wb-picker-banner"
        role="status"
        aria-live="polite"
      >
        <span className="wb-picker-banner-text">Tap a neutral gray area</span>
        <button
          type="button"
          id="wb-picker-cancel-btn"
          className="btn btn-secondary wb-picker-cancel-btn"
          onClick={onCancelWbEyedropper}
        >
          Cancel
        </button>
      </div>

      <div
        className={rawProgressVisible ? 'raw-progress-pill' : 'raw-progress-pill is-hidden'}
        id="raw-progress-pill"
        role="status"
        aria-live="polite"
      >
        <div className="raw-progress-row">
          <span className="raw-progress-spinner" aria-hidden="true" />
          <span className="raw-progress-text" id="raw-progress-text">
            {rawProgressText}
          </span>
        </div>
        <div className="raw-progress-track" aria-hidden="true">
          <div
            className="raw-progress-fill"
            id="raw-progress-fill"
            style={{ width: `${Math.max(0, Math.min(100, rawProgressPct))}%` }}
          />
        </div>
      </div>
    </main>
  );
};
