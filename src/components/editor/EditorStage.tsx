import React, { useState } from 'react';
import { ZOOM_INPUT_MAX_PCT, ZOOM_INPUT_MIN_PCT, ZOOM_SLIDER_MAX_PCT, ZOOM_SLIDER_MIN_PCT } from '../../engine/editState';

interface EditorStageProps {
  stageRef: React.RefObject<HTMLElement | null>;
  canvasWrapperRef: React.RefObject<HTMLDivElement | null>;
  editorCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  zoomDetailCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  originalCompareImgRef: React.RefObject<HTMLImageElement | null>;
  cropOverlayRef: React.RefObject<HTMLDivElement | null>;
  cropShadeBoxRef: React.RefObject<HTMLDivElement | null>;
  cropBoxRef: React.RefObject<HTMLDivElement | null>;
  clippingOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  maskOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  spotOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  wbPickerOverlayRef: React.RefObject<HTMLDivElement | null>;
  wbLoupeRef: React.RefObject<HTMLCanvasElement | null>;
  hasPhoto: boolean;
  isComparingOriginal: boolean;
  isShowingOriginalImg: boolean;
  originalFileUrl: string | null;
  rawPreviewOnly: boolean;
  rawProgressVisible: boolean;
  rawProgressText: string;
  rawProgressPct: number;
  isWbEyedropperActive: boolean;
  onCancelWbEyedropper: () => void;
  zoomControlVisible: boolean;
  zoomMode: 'fit' | 'fill' | 'custom';
  zoomPct: number;
  zoomIndicatorLabel: string;
  zoomPopoverOpen: boolean;
  onToggleZoomPopover: () => void;
  onZoomSliderChange: (pct: number) => void;
  onApplyCustomZoomPct: (pct: number) => void;
  onSelectZoomPreset: (preset: 'fit' | 'fill' | '100' | '200') => void;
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
  clippingOverlayRef,
  maskOverlayRef,
  spotOverlayRef,
  wbPickerOverlayRef,
  wbLoupeRef,
  hasPhoto,
  isComparingOriginal,
  isShowingOriginalImg,
  originalFileUrl,
  rawPreviewOnly,
  rawProgressVisible,
  rawProgressText,
  rawProgressPct,
  isWbEyedropperActive,
  onCancelWbEyedropper,
  zoomControlVisible,
  zoomMode,
  zoomPct,
  zoomIndicatorLabel,
  zoomPopoverOpen,
  onToggleZoomPopover,
  onZoomSliderChange,
  onApplyCustomZoomPct,
  onSelectZoomPreset,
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
  onWbPointerDown,
  onWbPointerMove,
  onWbPointerUp,
  onWbPointerCancel,
}) => {
  const [customZoomInput, setCustomZoomInput] = useState('100');

  return (
    <main
      ref={stageRef as React.RefObject<HTMLElement>}
      className="stage"
      id="stage"
      onPointerDown={onStagePointerDown}
      onPointerMove={onStagePointerMove}
      onPointerUp={onStagePointerUp}
      onPointerCancel={onStagePointerUp}
      onWheel={onStageWheel}
    >
      <div
        ref={canvasWrapperRef}
        className="canvas-wrapper"
        id="canvas-wrapper"
      >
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

        <canvas
          ref={clippingOverlayRef}
          className="clipping-overlay is-hidden"
          id="clipping-overlay-canvas"
          aria-hidden="true"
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
            isComparingOriginal || isShowingOriginalImg
              ? 'compare-badge'
              : 'compare-badge is-hidden'
          }
          id="compare-badge"
        >
          Original
        </div>
        <div
          className={rawPreviewOnly ? 'raw-preview-badge' : 'raw-preview-badge is-hidden'}
          id="raw-preview-badge"
          role="status"
        >
          Preview only
        </div>
      </div>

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
        className={zoomControlVisible ? 'stage-zoom-control' : 'stage-zoom-control is-hidden'}
        id="zoom-control-container"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          id="zoom-indicator-btn"
          className="stage-zoom-btn"
          aria-expanded={zoomPopoverOpen}
          aria-controls="zoom-popover-panel"
          aria-label="Zoom controls"
          onClick={() => {
            setCustomZoomInput(String(Math.round(zoomPct)));
            onToggleZoomPopover();
          }}
        >
          <svg className="stage-zoom-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
            <path d="M12 10h-2v2H9v-2H7V9h2V7h1v2h2v1z" />
          </svg>
          <span id="zoom-indicator-label">{zoomIndicatorLabel}</span>
        </button>

        <div
          className={zoomPopoverOpen ? 'zoom-popover-panel' : 'zoom-popover-panel is-hidden'}
          id="zoom-popover-panel"
          role="dialog"
          aria-label="Zoom level controls"
        >
          <div className="zoom-popover-header">
            <span className="zoom-popover-title">Zoom</span>
            <span className="zoom-popover-readout" id="zoom-popover-readout">
              {zoomIndicatorLabel}
            </span>
          </div>

          <div className="zoom-slider-wrap">
            <input
              type="range"
              id="zoom-slider-input"
              className="zoom-slider-input"
              min={ZOOM_SLIDER_MIN_PCT}
              max={ZOOM_SLIDER_MAX_PCT}
              step={1}
              value={Math.max(ZOOM_SLIDER_MIN_PCT, Math.min(ZOOM_SLIDER_MAX_PCT, Math.round(zoomPct)))}
              aria-label="Zoom percentage slider from 10% to 800%"
              onChange={(e) => {
                const v = Number(e.target.value);
                setCustomZoomInput(String(v));
                onZoomSliderChange(v);
              }}
            />
            <div className="zoom-range-labels" aria-hidden="true">
              <span>10%</span>
              <span>100%</span>
              <span>800%</span>
            </div>
          </div>

          <form
            className="zoom-custom-form"
            id="zoom-custom-form"
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Number(customZoomInput);
              if (Number.isFinite(parsed)) {
                onApplyCustomZoomPct(
                  Math.max(ZOOM_INPUT_MIN_PCT, Math.min(ZOOM_INPUT_MAX_PCT, Math.round(parsed)))
                );
              }
            }}
          >
            <label className="zoom-custom-label" htmlFor="zoom-percent-input">
              Custom %
            </label>
            <div className="zoom-custom-input-row">
              <input
                type="number"
                id="zoom-percent-input"
                className="zoom-percent-input"
                min={ZOOM_INPUT_MIN_PCT}
                max={ZOOM_INPUT_MAX_PCT}
                step={1}
                inputMode="numeric"
                placeholder="135"
                aria-label="Enter custom zoom percentage"
                value={customZoomInput}
                onChange={(e) => setCustomZoomInput(e.target.value)}
              />
              <button
                type="submit"
                id="zoom-percent-apply-btn"
                className="btn btn-primary zoom-apply-btn"
              >
                Set
              </button>
            </div>
          </form>

          <div className="zoom-quick-grid" role="group" aria-label="Quick zoom options">
            <button
              type="button"
              className={zoomMode === 'fit' ? 'zoom-quick-btn is-active' : 'zoom-quick-btn'}
              id="zoom-quick-fit"
              data-zoom-preset="fit"
              onClick={() => onSelectZoomPreset('fit')}
            >
              Fit
            </button>
            <button
              type="button"
              className={zoomMode === 'fill' ? 'zoom-quick-btn is-active' : 'zoom-quick-btn'}
              id="zoom-quick-fill"
              data-zoom-preset="fill"
              onClick={() => onSelectZoomPreset('fill')}
            >
              Fill
            </button>
            <button
              type="button"
              className={
                zoomMode === 'custom' && Math.round(zoomPct) === 100
                  ? 'zoom-quick-btn is-active'
                  : 'zoom-quick-btn'
              }
              id="zoom-quick-100"
              data-zoom-preset="100"
              onClick={() => onSelectZoomPreset('100')}
            >
              100%
            </button>
            <button
              type="button"
              className={
                zoomMode === 'custom' && Math.round(zoomPct) === 200
                  ? 'zoom-quick-btn is-active'
                  : 'zoom-quick-btn'
              }
              id="zoom-quick-200"
              data-zoom-preset="200"
              onClick={() => onSelectZoomPreset('200')}
            >
              200%
            </button>
          </div>
        </div>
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
