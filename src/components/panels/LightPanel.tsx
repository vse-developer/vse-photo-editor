import React from 'react';
import { SliderControl } from './SliderControl';
import { formatSliderReadout } from '../../engine/editState';
import type { EditState } from '../../types/editor';

interface LightPanelProps {
  active: boolean;
  disabled: boolean;
  editState: EditState;
  onAutoTone: () => void;
  onSliderInput: (key: keyof EditState, value: number) => void;
  onSliderCommit: (key: keyof EditState) => void;
  onSliderReset: (key: keyof EditState) => void;
}

const LIGHT_SLIDERS: { key: 'exposure' | 'brightness' | 'contrast' | 'highlights' | 'shadows' | 'whites' | 'blacks'; label: string }[] = [
  { key: 'exposure', label: 'Exposure' },
  { key: 'brightness', label: 'Brightness' },
  { key: 'contrast', label: 'Contrast' },
  { key: 'highlights', label: 'Highlights' },
  { key: 'shadows', label: 'Shadows' },
  { key: 'whites', label: 'Whites' },
  { key: 'blacks', label: 'Blacks' },
];

export const LightPanel: React.FC<LightPanelProps> = ({
  active,
  disabled,
  editState,
  onAutoTone,
  onSliderInput,
  onSliderCommit,
  onSliderReset,
}) => {
  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-light"
      data-panel="light"
      data-tutorial="light"
      aria-label="Light adjustments"
    >
      <div className="light-auto-row">
        <button
          type="button"
          id="auto-tone-btn"
          className="btn btn-secondary btn-auto-tone"
          disabled={disabled}
          aria-label="Auto adjust Exposure, Contrast, Highlights, Shadows, Whites, Blacks, and Vibrance"
          onClick={onAutoTone}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5zM19 15l-1.25 2.75L15 19l2.75 1.25L19 23l1.25-2.75L23 19l-2.75-1.25L19 15z" />
          </svg>
          <span>Auto</span>
        </button>
        <span className="light-auto-hint">Balances tone &amp; vibrance</span>
      </div>

      <div className="sliders-list">
        {LIGHT_SLIDERS.map(({ key, label }) => (
          <SliderControl
            key={key}
            id={`slider-${key}`}
            label={label}
            value={editState[key]}
            min={-100}
            max={100}
            step={1}
            disabled={disabled}
            hasZeroTick
            displayValue={formatSliderReadout(key, editState[key])}
            onInput={(v) => onSliderInput(key, v)}
            onCommit={() => onSliderCommit(key)}
            onReset={() => onSliderReset(key)}
          />
        ))}
      </div>
    </section>
  );
};
