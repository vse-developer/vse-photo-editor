import React from 'react';
import { SliderControl } from './SliderControl';
import { spotUtils } from '../../engine';
import type { SpotItem, SpotMode } from '../../types/editor';

interface SpotPanelProps {
  active: boolean;
  disabled: boolean;
  spots: SpotItem[];
  selectedSpotIndex: number;
  spotDefaultMode: SpotMode;
  spotDefaultSize: number;
  spotDefaultOpacity: number;
  showSpotsOverlay: boolean;
  onSetMode: (mode: SpotMode) => void;
  onToggleShowSpots: () => void;
  onDeleteSpot: () => void;
  onSpotPropInput: (prop: 'size' | 'opacity', value: number) => void;
  onSpotPropCommit: () => void;
  onSpotPropReset: (prop: 'size' | 'opacity') => void;
}

export const SpotPanel: React.FC<SpotPanelProps> = ({
  active,
  disabled,
  spots,
  selectedSpotIndex,
  spotDefaultMode,
  spotDefaultSize,
  spotDefaultOpacity,
  showSpotsOverlay,
  onSetMode,
  onToggleShowSpots,
  onDeleteSpot,
  onSpotPropInput,
  onSpotPropCommit,
  onSpotPropReset,
}) => {
  const selected =
    selectedSpotIndex >= 0 && selectedSpotIndex < spots.length ? spots[selectedSpotIndex] : null;
  const activeMode: SpotMode = selected ? selected.mode : spotDefaultMode;
  const activeSize = selected
    ? Math.round(spotUtils.spotRadiusToSize(selected.radius))
    : spotDefaultSize;
  const activeOpacity = selected ? Math.round(selected.opacity ?? 100) : spotDefaultOpacity;

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-spot"
      data-panel="spot"
      aria-label="Spot removal"
    >
      <div className="spot-controls">
        <div className="spot-top-row">
          <div className="spot-mode-group" role="radiogroup" aria-label="Spot removal mode">
            <button
              type="button"
              className={activeMode === 'heal' ? 'spot-mode-btn is-active' : 'spot-mode-btn'}
              id="spot-mode-heal-btn"
              data-spot-mode="heal"
              role="radio"
              aria-checked={activeMode === 'heal'}
              disabled={disabled}
              onClick={() => onSetMode('heal')}
            >
              Heal
            </button>
            <button
              type="button"
              className={activeMode === 'clone' ? 'spot-mode-btn is-active' : 'spot-mode-btn'}
              id="spot-mode-clone-btn"
              data-spot-mode="clone"
              role="radio"
              aria-checked={activeMode === 'clone'}
              disabled={disabled}
              onClick={() => onSetMode('clone')}
            >
              Clone
            </button>
          </div>

          <span className="spot-count-pill" id="spot-count-label">
            {spots.length} / {spotUtils.MAX_SPOTS}
          </span>

          <div className="spot-actions-row">
            <button
              type="button"
              id="show-spots-toggle-btn"
              className={
                showSpotsOverlay && spots.length > 0
                  ? 'btn btn-secondary btn-spot-toggle is-active'
                  : 'btn btn-secondary btn-spot-toggle'
              }
              disabled={disabled || spots.length === 0}
              aria-pressed={Boolean(showSpotsOverlay && spots.length > 0)}
              aria-label="Show all spots as outlined circles"
              onClick={onToggleShowSpots}
            >
              <span className="spot-outline-dot" aria-hidden="true" />
              <span>Show spots</span>
            </button>

            <button
              type="button"
              id="delete-spot-btn"
              className="btn btn-secondary btn-spot-delete"
              disabled={disabled || !selected}
              aria-label="Delete selected spot"
              onClick={onDeleteSpot}
            >
              <span>Delete spot</span>
            </button>
          </div>
        </div>

        <p className="spot-hint" id="spot-hint">
          Tap a spot on the photo to remove it. Drag circles to adjust.
        </p>

        <div className="sliders-list">
          <SliderControl
            id="slider-spot-size"
            label="Size"
            value={activeSize}
            defaultValue={spotUtils.DEFAULT_SPOT_SIZE}
            min={5}
            max={100}
            step={1}
            disabled={disabled}
            extraInputClass="spot-slider-input"
            displayValue={String(activeSize)}
            onInput={(v) => onSpotPropInput('size', v)}
            onCommit={onSpotPropCommit}
            onReset={() => onSpotPropReset('size')}
          />

          <SliderControl
            id="slider-spot-opacity"
            label="Opacity"
            value={activeOpacity}
            defaultValue={100}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            extraInputClass="spot-slider-input"
            displayValue={String(activeOpacity)}
            onInput={(v) => onSpotPropInput('opacity', v)}
            onCommit={onSpotPropCommit}
            onReset={() => onSpotPropReset('opacity')}
          />
        </div>
      </div>
    </section>
  );
};
