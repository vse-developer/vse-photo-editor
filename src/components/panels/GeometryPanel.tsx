import React from 'react';
import { SliderControl } from './SliderControl';
import { formatSliderReadout, isPerspectiveIdentity } from '../../engine/editState';
import type { PerspectiveState, PerspectiveUprightMode } from '../../types/editor';

type PerspectiveNumericProp =
  | 'vertical'
  | 'horizontal'
  | 'rotate'
  | 'aspect'
  | 'scale'
  | 'offsetX'
  | 'offsetY';

interface GeometryPanelProps {
  active: boolean;
  disabled: boolean;
  rotation: number;
  straighten: number;
  perspective: PerspectiveState;
  showPerspectiveGrid: boolean;
  guidedUprightActive: boolean;
  onRotate90: () => void;
  onStraightenInput: (val: number) => void;
  onStraightenCommit: () => void;
  onStraightenReset: () => void;
  onResetGeometry: () => void;
  onRunAutoUpright: (mode: PerspectiveUprightMode) => void;
  onToggleGuidedUpright: () => void;
  onClearGuideLines: () => void;
  onTogglePerspectiveGrid: () => void;
  onToggleConstrainCrop: () => void;
  onPerspectiveInput: (prop: PerspectiveNumericProp, val: number) => void;
  onPerspectiveCommit: () => void;
  onPerspectiveResetProp: (prop: PerspectiveNumericProp) => void;
}

const UPRIGHT_BUTTONS: { mode: PerspectiveUprightMode; label: string }[] = [
  { mode: 'auto', label: 'Auto Upright' },
  { mode: 'level', label: 'Level' },
  { mode: 'vertical', label: 'Vertical' },
  { mode: 'full', label: 'Full' },
  { mode: 'off', label: 'Off' },
];

/**
 * Geometry & Perspective Fix panel containing 90° Rotation, Straighten,
 * Auto Upright modes, Guided Upright line drawing, Grid & Constrain Crop toggles,
 * and full 7-slider Perspective correction controls.
 */
export const GeometryPanel: React.FC<GeometryPanelProps> = ({
  active,
  disabled,
  rotation,
  straighten,
  perspective,
  showPerspectiveGrid,
  guidedUprightActive,
  onRotate90,
  onStraightenInput,
  onStraightenCommit,
  onStraightenReset,
  onResetGeometry,
  onRunAutoUpright,
  onToggleGuidedUpright,
  onClearGuideLines,
  onTogglePerspectiveGrid,
  onToggleConstrainCrop,
  onPerspectiveInput,
  onPerspectiveCommit,
  onPerspectiveResetProp,
}) => {
  const hasPerspEdits = !isPerspectiveIdentity(perspective);
  const hasGeometryEdits = rotation !== 0 || Math.abs(straighten) > 0.01 || hasPerspEdits;
  const guideCount = perspective.guidedLines?.length || 0;

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-geometry"
      data-panel="geometry"
      aria-label="Geometry and perspective"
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
            aria-label="Reset rotation, straighten and perspective"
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

        {/* Perspective Fix Block */}
        <div className="perspective-section" data-tutorial="perspective-fix">
          <div className="perspective-section-head">
            <span className="perspective-section-title">Perspective Fix</span>
            {perspective.uprightMode !== 'off' && (
              <span className="perspective-mode-tag">
                {perspective.uprightMode === 'guided'
                  ? 'Guided'
                  : perspective.uprightMode === 'auto'
                    ? 'Auto'
                    : perspective.uprightMode === 'full'
                      ? 'Full'
                      : perspective.uprightMode === 'level'
                        ? 'Level'
                        : 'Vertical'}
              </span>
            )}
          </div>

          {/* Auto Upright Mode Buttons */}
          <div className="perspective-upright-row" role="group" aria-label="Auto upright modes">
            {UPRIGHT_BUTTONS.map((item) => {
              const isSelected = perspective.uprightMode === item.mode;
              return (
                <button
                  key={item.mode}
                  type="button"
                  className={isSelected ? 'perspective-mode-btn is-active' : 'perspective-mode-btn'}
                  disabled={disabled}
                  onClick={() => onRunAutoUpright(item.mode)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Guided Upright + Grid + Constrain Crop Toggles */}
          <div className="perspective-toggles-row">
            <button
              type="button"
              id="perspective-guided-btn"
              className={
                guidedUprightActive
                  ? 'perspective-toggle-btn is-guided-active'
                  : 'perspective-toggle-btn'
              }
              disabled={disabled}
              aria-pressed={guidedUprightActive}
              onClick={onToggleGuidedUpright}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1.003 1.003 0 0 0 0-1.42l-2.34-2.34a1.003 1.003 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z" />
              </svg>
              <span>Guided</span>
            </button>

            <button
              type="button"
              id="perspective-grid-btn"
              className={
                showPerspectiveGrid ? 'perspective-toggle-btn is-active' : 'perspective-toggle-btn'
              }
              disabled={disabled}
              aria-pressed={showPerspectiveGrid}
              onClick={onTogglePerspectiveGrid}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM8 20H4v-4h4v4zm0-6H4v-4h4v4zm0-6H4V4h4v4zm6 12h-4v-4h4v4zm0-6h-4v-4h4v4zm0-6h-4V4h4v4zm6 12h-4v-4h4v4zm0-6h-4v-4h4v4zm0-6h-4V4h4v4z" />
              </svg>
              <span>Grid</span>
            </button>

            <button
              type="button"
              id="perspective-constrain-btn"
              className={
                perspective.constrainCrop
                  ? 'perspective-toggle-btn is-active'
                  : 'perspective-toggle-btn'
              }
              disabled={disabled}
              aria-pressed={perspective.constrainCrop}
              onClick={onToggleConstrainCrop}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M17 15h2V7c0-1.1-.9-2-2-2H9v2h8v8zM7 17V1H5v4H1v2h4v10c0 1.1.9 2 2 2h10v4h2v-4h4v-2H7z" />
              </svg>
              <span>Constrain Crop</span>
            </button>
          </div>

          {(guidedUprightActive || guideCount > 0) && (
            <div className="perspective-guided-banner">
              <span className="perspective-guided-status">
                {guideCount < 2
                  ? `Draw ${2 - guideCount} more line${2 - guideCount === 1 ? '' : 's'} along buildings or horizon (${guideCount}/4)`
                  : `${guideCount} / 4 guide lines active — drag endpoints to refine`}
              </span>
              {guideCount > 0 && (
                <button
                  type="button"
                  className="perspective-clear-guides-btn"
                  disabled={disabled}
                  onClick={onClearGuideLines}
                >
                  Clear
                </button>
              )}
            </div>
          )}

          {/* 7 Perspective Sliders */}
          <div className="perspective-sliders-list">
            <SliderControl
              id="slider-persp-vertical"
              label="Vertical"
              value={perspective.vertical}
              defaultValue={0}
              min={-100}
              max={100}
              step={1}
              disabled={disabled}
              hasZeroTick
              displayValue={`${perspective.vertical > 0 ? `+${perspective.vertical}` : perspective.vertical}`}
              onInput={(v) => onPerspectiveInput('vertical', v)}
              onCommit={onPerspectiveCommit}
              onReset={() => onPerspectiveResetProp('vertical')}
            />

            <SliderControl
              id="slider-persp-horizontal"
              label="Horizontal"
              value={perspective.horizontal}
              defaultValue={0}
              min={-100}
              max={100}
              step={1}
              disabled={disabled}
              hasZeroTick
              displayValue={`${perspective.horizontal > 0 ? `+${perspective.horizontal}` : perspective.horizontal}`}
              onInput={(v) => onPerspectiveInput('horizontal', v)}
              onCommit={onPerspectiveCommit}
              onReset={() => onPerspectiveResetProp('horizontal')}
            />

            <SliderControl
              id="slider-persp-rotate"
              label="Rotate"
              value={perspective.rotate}
              defaultValue={0}
              min={-45}
              max={45}
              step={0.5}
              disabled={disabled}
              hasZeroTick
              displayValue={formatSliderReadout('straighten', perspective.rotate)}
              onInput={(v) => onPerspectiveInput('rotate', v)}
              onCommit={onPerspectiveCommit}
              onReset={() => onPerspectiveResetProp('rotate')}
            />

            <SliderControl
              id="slider-persp-aspect"
              label="Aspect"
              value={perspective.aspect}
              defaultValue={0}
              min={-100}
              max={100}
              step={1}
              disabled={disabled}
              hasZeroTick
              displayValue={`${perspective.aspect > 0 ? `+${perspective.aspect}` : perspective.aspect}`}
              onInput={(v) => onPerspectiveInput('aspect', v)}
              onCommit={onPerspectiveCommit}
              onReset={() => onPerspectiveResetProp('aspect')}
            />

            <SliderControl
              id="slider-persp-scale"
              label="Scale"
              value={perspective.scale}
              defaultValue={100}
              min={50}
              max={150}
              step={1}
              disabled={disabled}
              displayValue={`${Math.round(perspective.scale)}%`}
              onInput={(v) => onPerspectiveInput('scale', v)}
              onCommit={onPerspectiveCommit}
              onReset={() => onPerspectiveResetProp('scale')}
            />

            <SliderControl
              id="slider-persp-offsetX"
              label="X Offset"
              value={perspective.offsetX}
              defaultValue={0}
              min={-100}
              max={100}
              step={1}
              disabled={disabled}
              hasZeroTick
              displayValue={`${perspective.offsetX > 0 ? `+${perspective.offsetX}` : perspective.offsetX}`}
              onInput={(v) => onPerspectiveInput('offsetX', v)}
              onCommit={onPerspectiveCommit}
              onReset={() => onPerspectiveResetProp('offsetX')}
            />

            <SliderControl
              id="slider-persp-offsetY"
              label="Y Offset"
              value={perspective.offsetY}
              defaultValue={0}
              min={-100}
              max={100}
              step={1}
              disabled={disabled}
              hasZeroTick
              displayValue={`${perspective.offsetY > 0 ? `+${perspective.offsetY}` : perspective.offsetY}`}
              onInput={(v) => onPerspectiveInput('offsetY', v)}
              onCommit={onPerspectiveCommit}
              onReset={() => onPerspectiveResetProp('offsetY')}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
