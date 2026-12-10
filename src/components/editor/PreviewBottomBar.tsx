import React, { useState } from 'react';
import {
  ZOOM_INPUT_MAX_PCT,
  ZOOM_INPUT_MIN_PCT,
  ZOOM_SLIDER_MAX_PCT,
  ZOOM_SLIDER_MIN_PCT,
} from '../../engine/editState';
import { StarRatingBar } from './StarRatingBar';

interface PreviewBottomBarProps {
  hasPhoto: boolean;
  hasEdits: boolean;
  rating: number;
  dimensionsLabel: string;
  autosaveVisible: boolean;
  isComparingOriginal: boolean;
  isShowingOriginalImg: boolean;
  isMaximized: boolean;
  zoomControlVisible: boolean;
  zoomMode: 'fit' | 'fill' | 'custom';
  zoomPct: number;
  zoomIndicatorLabel: string;
  zoomPopoverOpen: boolean;
  onRatePhoto: (star: number) => void;
  onToggleZoomPopover: () => void;
  onZoomSliderChange: (pct: number) => void;
  onApplyCustomZoomPct: (pct: number) => void;
  onSelectZoomPreset: (preset: 'fit' | 'fill' | '100' | '200') => void;
  onCompareStart: () => void;
  onCompareEnd: () => void;
  onToggleShowOriginal: () => void;
  onResetAll: () => void;
  onToggleMaximize: () => void;
}

/**
 * Compact strip directly beneath the photo preview on all screen sizes:
 * holds Zoom, Fit/Fill quick toggles, Before/After compare, 5-star rating, and Maximize toggle.
 */
export const PreviewBottomBar: React.FC<PreviewBottomBarProps> = ({
  hasPhoto,
  hasEdits,
  rating,
  dimensionsLabel,
  autosaveVisible,
  isComparingOriginal,
  isShowingOriginalImg,
  isMaximized,
  zoomControlVisible,
  zoomMode,
  zoomPct,
  zoomIndicatorLabel,
  zoomPopoverOpen,
  onRatePhoto,
  onToggleZoomPopover,
  onZoomSliderChange,
  onApplyCustomZoomPct,
  onSelectZoomPreset,
  onCompareStart,
  onCompareEnd,
  onToggleShowOriginal,
  onResetAll,
  onToggleMaximize,
}) => {
  const [customZoomInput, setCustomZoomInput] = useState('100');

  return (
    <div
      className={
        isMaximized
          ? 'preview-bottom-bar is-top-toolbar is-hidden'
          : 'preview-bottom-bar is-top-toolbar'
      }
      id="preview-bottom-bar"
      aria-label="Preview controls and rating"
    >
      {/* Left group: Zoom indicator popover + quick Fit / Fill buttons */}
      <div
        className="preview-bar-group preview-bar-zoom"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {zoomControlVisible && (
          <div className="preview-zoom-anchor">
            <button
              type="button"
              id="zoom-indicator-btn"
              className="preview-bar-btn preview-zoom-trigger"
              aria-expanded={zoomPopoverOpen}
              aria-controls="zoom-popover-panel"
              aria-label="Zoom controls"
              onClick={() => {
                setCustomZoomInput(String(Math.round(zoomPct)));
                onToggleZoomPopover();
              }}
            >
              <svg className="preview-bar-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
              </svg>
              <span id="zoom-indicator-label">{zoomIndicatorLabel}</span>
            </button>

            <div
              className={zoomPopoverOpen ? 'zoom-popover-panel is-top-anchored' : 'zoom-popover-panel is-top-anchored is-hidden'}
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
                  value={Math.max(
                    ZOOM_SLIDER_MIN_PCT,
                    Math.min(ZOOM_SLIDER_MAX_PCT, Math.round(zoomPct))
                  )}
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
        )}

        <button
          type="button"
          className={zoomMode === 'fit' ? 'preview-bar-btn is-active' : 'preview-bar-btn'}
          disabled={!hasPhoto}
          aria-label="Fit photo to preview"
          onClick={() => onSelectZoomPreset('fit')}
        >
          Fit
        </button>

        <button
          type="button"
          className={zoomMode === 'fill' ? 'preview-bar-btn is-active' : 'preview-bar-btn'}
          disabled={!hasPhoto}
          aria-label="Fill preview area"
          onClick={() => onSelectZoomPreset('fill')}
        >
          Fill
        </button>

        <button
          type="button"
          className={
            zoomMode === 'custom' && Math.round(zoomPct) === 100
              ? 'preview-bar-btn is-active'
              : 'preview-bar-btn'
          }
          disabled={!hasPhoto}
          aria-label="Zoom to 100%"
          onClick={() => onSelectZoomPreset('100')}
        >
          100%
        </button>
      </div>

      {/* Center group: Compact 5-Star Rating (without any flag buttons) */}
      <div className="preview-bar-group preview-bar-rating">
        <StarRatingBar rating={rating} disabled={!hasPhoto} onRate={onRatePhoto} />
      </div>

      {/* Right group: Before/After compare, Show original, Metadata, Reset, Maximize */}
      <div className="preview-bar-group preview-bar-actions">
        <button
          type="button"
          id="compare-btn"
          className={
            isComparingOriginal ? 'preview-bar-btn is-comparing is-active' : 'preview-bar-btn'
          }
          disabled={!hasPhoto}
          title="Before / After (hold \ on desktop)"
          aria-label="Press and hold to compare with original photo"
          onPointerDown={onCompareStart}
          onPointerUp={onCompareEnd}
          onPointerCancel={onCompareEnd}
          onPointerLeave={onCompareEnd}
        >
          <svg className="preview-bar-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h5v2h2V1h-2v2zm0 15H5l5-6v6zm9-15h-5v2h5v13l-5-6v9h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" />
          </svg>
          <span>Before/After</span>
        </button>

        <button
          type="button"
          id="show-original-btn"
          className={
            isShowingOriginalImg
              ? 'preview-bar-btn preview-show-orig-btn is-active'
              : 'preview-bar-btn preview-show-orig-btn'
          }
          disabled={!hasPhoto}
          aria-pressed={isShowingOriginalImg}
          aria-label="Toggle viewing original photo"
          onClick={onToggleShowOriginal}
        >
          Orig
        </button>

        <button
          type="button"
          id="reset-btn"
          className="preview-bar-btn preview-reset-btn"
          disabled={!hasPhoto || !hasEdits}
          aria-label="Reset all adjustments"
          title="Reset all adjustments"
          onClick={onResetAll}
        >
          Reset
        </button>

        <span className="preview-bar-dims" id="photo-dimensions">
          {dimensionsLabel}
        </span>

        {autosaveVisible && (
          <span className="preview-bar-saved" id="autosave-indicator" role="status" aria-live="polite">
            Saved
          </span>
        )}

        <button
          type="button"
          id="maximize-preview-btn"
          className="preview-bar-btn preview-maximize-btn"
          aria-label="Maximize preview"
          title="Maximize preview (Tab)"
          onClick={onToggleMaximize}
        >
          <svg className="preview-bar-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />
          </svg>
        </button>
      </div>
    </div>
  );
};
