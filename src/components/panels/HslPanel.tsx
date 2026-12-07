import React from 'react';
import { SliderControl } from './SliderControl';
import { formatSliderReadout, HSL_COLOR_KEYS, HSL_COLOR_LABELS, HSL_PROPS } from '../../engine/editState';
import type { HslColorKey, HslPropKey, HslState } from '../../types/editor';

interface HslPanelProps {
  active: boolean;
  disabled: boolean;
  hsl: HslState;
  selectedColor: HslColorKey;
  onSelectColor: (color: HslColorKey) => void;
  onSliderInput: (prop: HslPropKey, value: number) => void;
  onSliderCommit: () => void;
  onSliderReset: (prop: HslPropKey) => void;
}

export const HslPanel: React.FC<HslPanelProps> = ({
  active,
  disabled,
  hsl,
  selectedColor,
  onSelectColor,
  onSliderInput,
  onSliderCommit,
  onSliderReset,
}) => {
  const activeBand = hsl[selectedColor] || { hue: 0, sat: 0, lum: 0 };

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-hsl"
      data-panel="hsl"
      data-tutorial="hsl-curve"
      aria-label="HSL color mixer adjustments"
    >
      <div className="hsl-controls">
        <div className="hsl-header-row">
          <span className="hsl-selected-label" id="hsl-selected-label">
            {HSL_COLOR_LABELS[selectedColor] || 'Red'}
          </span>
          <span className="hsl-hint">Double-tap slider label to reset</span>
        </div>

        <div className="hsl-swatches-row" role="radiogroup" aria-label="Select HSL color channel">
          {HSL_COLOR_KEYS.map((color) => {
            const isSelected = color === selectedColor;
            const band = hsl[color];
            const hasEdits = band ? HSL_PROPS.some((p) => (band[p] || 0) !== 0) : false;
            const classes = [
              'hsl-swatch-btn',
              isSelected ? 'is-active' : '',
              hasEdits ? 'has-edits' : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <button
                key={color}
                type="button"
                className={classes}
                data-hsl-color={color}
                role="radio"
                aria-checked={isSelected}
                aria-label={HSL_COLOR_LABELS[color]}
                disabled={disabled}
                onClick={() => onSelectColor(color)}
              >
                <span
                  className={`hsl-swatch-circle hsl-swatch-${color}`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>

        <div className="sliders-list hsl-sliders-list">
          <SliderControl
            id="slider-hsl-hue"
            label="Hue"
            value={activeBand.hue}
            min={-100}
            max={100}
            step={1}
            disabled={disabled}
            hasZeroTick
            extraInputClass="hsl-slider-input"
            displayValue={formatSliderReadout('hue', activeBand.hue)}
            onInput={(v) => onSliderInput('hue', v)}
            onCommit={onSliderCommit}
            onReset={() => onSliderReset('hue')}
          />
          <SliderControl
            id="slider-hsl-sat"
            label="Saturation"
            value={activeBand.sat}
            min={-100}
            max={100}
            step={1}
            disabled={disabled}
            hasZeroTick
            extraInputClass="hsl-slider-input"
            displayValue={formatSliderReadout('sat', activeBand.sat)}
            onInput={(v) => onSliderInput('sat', v)}
            onCommit={onSliderCommit}
            onReset={() => onSliderReset('sat')}
          />
          <SliderControl
            id="slider-hsl-lum"
            label="Luminance"
            value={activeBand.lum}
            min={-100}
            max={100}
            step={1}
            disabled={disabled}
            hasZeroTick
            extraInputClass="hsl-slider-input"
            displayValue={formatSliderReadout('lum', activeBand.lum)}
            onInput={(v) => onSliderInput('lum', v)}
            onCommit={onSliderCommit}
            onReset={() => onSliderReset('lum')}
          />
        </div>
      </div>
    </section>
  );
};
