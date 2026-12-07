import React from 'react';
import { SliderControl } from './SliderControl';
import { formatSliderReadout } from '../../engine/editState';
import type { EditState, WbPresetKey } from '../../types/editor';

interface ColorPanelProps {
  active: boolean;
  disabled: boolean;
  editState: EditState;
  isWbEyedropperActive: boolean;
  onSelectWbPreset: (preset: WbPresetKey) => void;
  onToggleWbEyedropper: () => void;
  onSliderInput: (key: keyof EditState, value: number) => void;
  onSliderCommit: (key: keyof EditState) => void;
  onSliderReset: (key: keyof EditState) => void;
}

export const ColorPanel: React.FC<ColorPanelProps> = ({
  active,
  disabled,
  editState,
  isWbEyedropperActive,
  onSelectWbPreset,
  onToggleWbEyedropper,
  onSliderInput,
  onSliderCommit,
  onSliderReset,
}) => {
  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-color"
      data-panel="color"
      data-tutorial="color"
      aria-label="Color adjustments"
    >
      <div className="wb-controls-bar">
        <div className="wb-select-group">
          <label htmlFor="wb-preset-select" className="wb-select-label">
            WB
          </label>
          <select
            id="wb-preset-select"
            className="wb-select"
            aria-label="White balance preset"
            disabled={disabled}
            value={editState.whiteBalancePreset}
            onChange={(e) => onSelectWbPreset(e.target.value as WbPresetKey)}
          >
            <option value="as_shot">As Shot</option>
            <option value="auto">Auto</option>
            <option value="daylight">Daylight</option>
            <option value="cloudy">Cloudy</option>
            <option value="shade">Shade</option>
            <option value="tungsten">Tungsten</option>
            <option value="fluorescent">Fluorescent</option>
            <option value="flash">Flash</option>
            <option value="custom">Custom</option>
          </select>
        </div>

        <button
          type="button"
          id="wb-eyedropper-btn"
          className={
            isWbEyedropperActive
              ? 'btn btn-secondary wb-eyedropper-btn is-active'
              : 'btn btn-secondary wb-eyedropper-btn'
          }
          aria-pressed={isWbEyedropperActive}
          aria-label="Pick white balance from photo"
          disabled={disabled}
          onClick={onToggleWbEyedropper}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20.71 5.63l-2.34-2.34a.996.996 0 0 0-1.41 0l-3.12 3.12-1.93-1.91-1.41 1.41 1.42 1.42L3 16.25V21h4.75l8.92-8.92 1.42 1.42 1.41-1.41-1.92-1.92 3.12-3.12c.4-.4.4-1.03.01-1.42zM6.92 19L5 17.08l8.06-8.06 1.92 1.92L6.92 19z" />
          </svg>
          <span id="wb-eyedropper-label">{isWbEyedropperActive ? 'Cancel' : 'Eyedropper'}</span>
        </button>
      </div>

      <div className="sliders-list">
        <SliderControl
          id="slider-temperature"
          label="Temperature"
          value={editState.temperature}
          min={-100}
          max={100}
          step={1}
          disabled={disabled}
          hasZeroTick
          extraInputClass="slider-temp"
          displayValue={formatSliderReadout('temperature', editState.temperature)}
          onInput={(v) => onSliderInput('temperature', v)}
          onCommit={() => onSliderCommit('temperature')}
          onReset={() => onSliderReset('temperature')}
        />
        <SliderControl
          id="slider-tint"
          label="Tint"
          value={editState.tint}
          min={-100}
          max={100}
          step={1}
          disabled={disabled}
          hasZeroTick
          extraInputClass="slider-tint"
          displayValue={formatSliderReadout('tint', editState.tint)}
          onInput={(v) => onSliderInput('tint', v)}
          onCommit={() => onSliderCommit('tint')}
          onReset={() => onSliderReset('tint')}
        />
        <SliderControl
          id="slider-vibrance"
          label="Vibrance"
          value={editState.vibrance}
          min={-100}
          max={100}
          step={1}
          disabled={disabled}
          hasZeroTick
          displayValue={formatSliderReadout('vibrance', editState.vibrance)}
          onInput={(v) => onSliderInput('vibrance', v)}
          onCommit={() => onSliderCommit('vibrance')}
          onReset={() => onSliderReset('vibrance')}
        />
        <SliderControl
          id="slider-saturation"
          label="Saturation"
          value={editState.saturation}
          min={-100}
          max={100}
          step={1}
          disabled={disabled}
          hasZeroTick
          displayValue={formatSliderReadout('saturation', editState.saturation)}
          onInput={(v) => onSliderInput('saturation', v)}
          onCommit={() => onSliderCommit('saturation')}
          onReset={() => onSliderReset('saturation')}
        />
      </div>
    </section>
  );
};
