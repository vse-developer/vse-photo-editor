import React, { useState } from 'react';
import {
  ZOOM_INPUT_MAX_PCT,
  ZOOM_INPUT_MIN_PCT,
  ZOOM_SLIDER_MAX_PCT,
  ZOOM_SLIDER_MIN_PCT,
} from '../../engine/editState';
import { StarRatingBar } from './StarRatingBar';

interface PhoneFloatingMiniToolbarProps {
  hasPhoto: boolean;
  open: boolean;
  rating: number;
  isComparingOriginal: boolean;
  zoomControlVisible: boolean;
  zoomMode: 'fit' | 'fill' | 'custom';
  zoomPct: number;
  zoomIndicatorLabel: string;
  zoomPopoverOpen: boolean;
  onToggleOpen: () => void;
  onRatePhoto: (star: number) => void;
  onToggleZoomPopover: () => void;
  onZoomSliderChange: (pct: number) => void;
  onApplyCustomZoomPct: (pct: number) => void;
  onSelectZoomPreset: (preset: 'fit' | 'fill' | '100' | '200') => void;
  onCompareStart: () => void;
  onCompareEnd: () => void;
}

export const PhoneFloatingMiniToolbar: React.FC<PhoneFloatingMiniToolbarProps> = ({
  hasPhoto,
  open,
  rating,
  isComparingOriginal,
  zoomControlVisible,
  zoomMode,
  zoomPct,
  zoomIndicatorLabel,
  zoomPopoverOpen,
  onToggleOpen,
  onRatePhoto,
  onToggleZoomPopover,
  onZoomSliderChange,
  onApplyCustomZoomPct,
  onSelectZoomPreset,
  onCompareStart,
  onCompareEnd,
}) => {
  const [customZoomInput, setCustomZoomInput] = useState('100');

  if (!open) {
    return (
      <div
        className="stage-floating-mini-bar is-collapsed"
        id="phone-floating-mini-bar"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          id="phone-mini-bar-toggle-btn"
          className="mini-bar-collapse-btn"
          aria-expanded="false"
          aria-label="Show preview mini toolbar"
          title="Show zoom, before/after & rating"
          onClick={onToggleOpen}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z" />
          </svg>
          <span>Tools</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="stage-floating-mini-bar is-expanded"
      id="phone-floating-mini-bar"
      role="toolbar"
      aria-label="Preview quick controls"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mini-bar-section mini-bar-zoom-group">
        {zoomControlVisible && (
          <div className="preview-zoom-anchor">
            <button
              type="button"
              id="zoom-indicator-btn"
              className="mini-bar-btn mini-bar-zoom-trigger"
              aria-expanded={zoomPopoverOpen}
              aria-controls="zoom-popover-panel"
              aria-label="Zoom controls"
              onClick={() => {
                setCustomZoomInput(String(Math.round(zoomPct)));
                onToggleZoomPopover();
              }}
            >
              <span id="zoom-indicator-label">{zoomIndicatorLabel}</span>
            </button>

            <div
              className={
                zoomPopoverOpen
                  ? 'zoom-popover-panel is-bottom-anchored'
                  : 'zoom-popover-panel is-bottom-anchored is-hidden'
              }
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
          className={zoomMode === 'fit' ? 'mini-bar-btn is-active' : 'mini-bar-btn'}
          disabled={!hasPhoto}
          aria-label="Zoom to Fit"
          onClick={() => onSelectZoomPreset('fit')}
        >
          Fit
        </button>

        <button
          type="button"
          className={zoomMode === 'fill' ? 'mini-bar-btn is-active' : 'mini-bar-btn'}
          disabled={!hasPhoto}
          aria-label="Zoom to Fill"
          onClick={() => onSelectZoomPreset('fill')}
        >
          Fill
        </button>

        <button
          type="button"
          className={
            zoomMode === 'custom' && Math.round(zoomPct) === 100
              ? 'mini-bar-btn is-active'
              : 'mini-bar-btn'
          }
          disabled={!hasPhoto}
          aria-label="Zoom to 100%"
          onClick={() => onSelectZoomPreset('100')}
        >
          100%
        </button>
      </div>

      <span className="mini-bar-divider" aria-hidden="true" />

      <button
        type="button"
        id="compare-btn"
        className={isComparingOriginal ? 'mini-bar-btn is-comparing is-active' : 'mini-bar-btn'}
        disabled={!hasPhoto}
        aria-label="Press and hold for Before / After comparison"
        onPointerDown={onCompareStart}
        onPointerUp={onCompareEnd}
        onPointerCancel={onCompareEnd}
        onPointerLeave={onCompareEnd}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M10 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h5v2h2V1h-2v2zm0 15H5l5-6v6zm9-15h-5v2h5v13l-5-6v9h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" />
        </svg>
        <span className="mini-bar-compare-label">Compare</span>
      </button>

      <span className="mini-bar-divider" aria-hidden="true" />

      <div className="mini-bar-rating-wrap">
        <StarRatingBar rating={rating} disabled={!hasPhoto} onRate={onRatePhoto} />
      </div>

      <button
        type="button"
        id="phone-mini-bar-toggle-btn"
        className="mini-bar-btn mini-bar-collapse-icon-btn"
        aria-expanded="true"
        aria-label="Collapse preview mini toolbar"
        title="Collapse mini toolbar"
        onClick={onToggleOpen}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z" />
        </svg>
      </button>
    </div>
  );
};
