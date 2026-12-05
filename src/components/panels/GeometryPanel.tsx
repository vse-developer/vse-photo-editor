import React from 'react';
import { SliderControl } from './SliderControl';
import { formatSliderReadout } from '../../engine/editState';

interface GeometryPanelProps {
  active: boolean;
  disabled: boolean;
  rotation: number;
  straighten: number;
  onRotate90: () => void;
  onStraightenInput: (val: number) => void;
  onStraightenCommit: () => void;
  onStraightenReset: () => void;
  onResetGeometry: () => void;
}

/**
 * Geometry section used on Desktop/Tablet right panel so Straighten & 90° Rotation
 * sit in their own collapsible tool section separate from Crop aspect framing.
 */
export const GeometryPanel: React.FC<GeometryPanelProps> = ({
  active,
  disabled,
  rotation,
  straighten,
  onRotate90,
  onStraightenInput,
  onStraightenCommit,
  onStraightenReset,
  onResetGeometry,
}) => {
  const hasGeometryEdits = rotation !== 0 || Math.abs(straighten) > 0.01;

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-geometry"
      data-panel="geometry"
      aria-label="Geometry and orientation"
    >
      <div className="geometry-controls">
        <div className="geometry-actions-row">
          <button
            type="button"
            id="geometry-rotate-btn"
            className="btn btn-secondary geometry-action-btn"
            disabled={disabled}
            aria-label="Rotate 90 degrees"
            onClick={onRotate90}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15.55 5.55L11 1v3.07C7.06 4.56 4 7.92 4 12s3.05 7.44 7 7.93v-2.02c-2.84-.48-5-2.94-5-5.91s2.16-5.43 5-5.91V10l4.55-4.45z" />
            </svg>
            <span>{rotation === 0 ? 'Rotate 90°' : `Rotated ${rotation}°`}</span>
          </button>

          <button
            type="button"
            id="geometry-reset-btn"
            className="btn btn-ghost geometry-action-btn"
            disabled={disabled || !hasGeometryEdits}
            aria-label="Reset rotation and straighten"
            onClick={onResetGeometry}
          >
            <span>Reset</span>
          </button>
        </div>

        <SliderControl
          id="desktop-slider-straighten"
          label="Straighten"
          value={straighten}
          defaultValue={0}
          min={-45}
          max={45}
          step={0.5}
          disabled={disabled}
          hasZeroTick
          displayValue={formatSliderReadout('straighten', straighten)}
          onInput={onStraightenInput}
          onCommit={onStraightenCommit}
          onReset={onStraightenReset}
        />
      </div>
    </section>
  );
};
