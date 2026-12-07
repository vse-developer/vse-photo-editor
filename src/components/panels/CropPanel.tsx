import React from 'react';
import { SliderControl } from './SliderControl';
import { formatSliderReadout } from '../../engine/editState';
import type { CropAspectKey, CropState } from '../../types/editor';

interface CropPanelProps {
  active: boolean;
  disabled: boolean;
  crop: CropState;
  rotation: number;
  straighten: number;
  hasPendingChanges: boolean;
  hideGeometry?: boolean;
  hideApplyCancel?: boolean;
  onSelectAspect: (aspect: CropAspectKey) => void;
  onCustomRatioChange: (customW: number, customH: number) => void;
  onFlip: () => void;
  onRotate90: () => void;
  onCancel: () => void;
  onApply: () => void;
  onStraightenInput: (val: number) => void;
  onStraightenCommit: () => void;
  onStraightenReset: () => void;
}

const ASPECT_OPTIONS: { key: CropAspectKey; label: string }[] = [
  { key: 'free', label: 'Free' },
  { key: 'original', label: 'Original' },
  { key: '1:1', label: '1:1' },
  { key: '4:5', label: '4:5' },
  { key: '5:4', label: '5:4' },
  { key: '3:2', label: '3:2' },
  { key: '2:3', label: '2:3' },
  { key: '4:3', label: '4:3' },
  { key: '3:4', label: '3:4' },
  { key: '16:9', label: '16:9' },
  { key: '9:16', label: '9:16' },
  { key: 'custom', label: 'Custom' },
];

export const CropPanel: React.FC<CropPanelProps> = ({
  active,
  disabled,
  crop,
  rotation,
  straighten,
  hasPendingChanges,
  hideGeometry = false,
  hideApplyCancel = false,
  onSelectAspect,
  onCustomRatioChange,
  onFlip,
  onRotate90,
  onCancel,
  onApply,
  onStraightenInput,
  onStraightenCommit,
  onStraightenReset,
}) => {
  const isCustom = crop.aspect === 'custom';

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-crop"
      data-panel="crop"
      data-tutorial="crop-geometry"
      aria-label="Crop and geometry"
    >
      <div className="crop-controls">
        <div className="aspect-scroll-row" role="group" aria-label="Aspect ratio presets">
          {ASPECT_OPTIONS.map((opt) => {
            const isActive = crop.aspect === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                className={isActive ? 'aspect-btn is-active' : 'aspect-btn'}
                data-aspect={opt.key}
                disabled={disabled}
                onClick={() => onSelectAspect(opt.key)}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div
          className={isCustom ? 'crop-custom-row' : 'crop-custom-row is-hidden'}
          id="crop-custom-bar"
        >
          <span className="crop-custom-label">Custom ratio</span>
          <div className="crop-custom-inputs">
            <input
              type="number"
              id="crop-custom-w"
              className="crop-custom-input"
              min={1}
              max={9999}
              step="any"
              value={crop.customW}
              disabled={disabled}
              aria-label="Custom aspect ratio width"
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n > 0) {
                  onCustomRatioChange(Math.min(9999, n), crop.customH);
                }
              }}
            />
            <span className="crop-custom-sep" aria-hidden="true">
              :
            </span>
            <input
              type="number"
              id="crop-custom-h"
              className="crop-custom-input"
              min={1}
              max={9999}
              step="any"
              value={crop.customH}
              disabled={disabled}
              aria-label="Custom aspect ratio height"
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n) && n > 0) {
                  onCustomRatioChange(crop.customW, Math.min(9999, n));
                }
              }}
            />
          </div>
        </div>

        <div
          className={
            hideApplyCancel && hideGeometry
              ? 'crop-tools-row is-single-col'
              : hideGeometry
                ? 'crop-tools-row is-three-col'
                : 'crop-tools-row'
          }
        >
          <button
            type="button"
            id="crop-flip-btn"
            className="btn btn-secondary crop-tool-btn"
            disabled={disabled}
            aria-label="Flip crop orientation"
            onClick={onFlip}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 21h2v-2h-2v2zm4-12h2V7h-2v2zM3 5v14c0 1.1.9 2 2 2h4v-2H5V5h4V3H5c-1.1 0-2 .9-2 2zm16-2v2h2c0-1.1-.9-2-2-2zm-8 20h2V1h-2v22zm8-6h2v-2h-2v2zM15 5h2V3h-2v2zm4 8h2v-2h-2v2zm0 8c1.1 0 2-.9 2-2h-2v2z" />
            </svg>
            <span>Flip Aspect</span>
          </button>

          {!hideGeometry && (
            <button
              type="button"
              id="rotate-btn"
              className="btn btn-secondary crop-tool-btn"
              disabled={disabled}
              aria-label="Rotate 90 degrees"
              onClick={onRotate90}
            >
              <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15.55 5.55L11 1v3.07C7.06 4.56 4 7.92 4 12s3.05 7.44 7 7.93v-2.02c-2.84-.48-5-2.94-5-5.91s2.16-5.43 5-5.91V10l4.55-4.45z" />
              </svg>
              <span id="rotate-label">{rotation === 0 ? '90°' : `${rotation}°`}</span>
            </button>
          )}

          {!hideApplyCancel && (
            <>
              <button
                type="button"
                id="crop-cancel-btn"
                className="btn btn-ghost crop-tool-btn"
                disabled={disabled || !hasPendingChanges}
                aria-label="Cancel crop changes"
                onClick={onCancel}
              >
                <span>Cancel</span>
              </button>

              <button
                type="button"
                id="crop-apply-btn"
                className={
                  hasPendingChanges
                    ? 'btn btn-primary crop-tool-btn has-pending'
                    : 'btn btn-primary crop-tool-btn'
                }
                disabled={disabled || !hasPendingChanges}
                aria-label="Apply crop changes"
                onClick={onApply}
              >
                <span>Apply</span>
              </button>
            </>
          )}
        </div>

        {!hideGeometry && (
          <SliderControl
            id="slider-straighten"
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
        )}
      </div>
    </section>
  );
};
