import React from 'react';
import { SliderControl } from './SliderControl';
import { EFFECTS_DEFAULTS, formatSliderReadout } from '../../engine/editState';
import type { EditState } from '../../types/editor';

interface EffectsPanelProps {
  active: boolean;
  disabled: boolean;
  editState: EditState;
  onSliderInput: (key: keyof EditState, value: number) => void;
  onSliderCommit: (key: keyof EditState) => void;
  onSliderReset: (key: keyof EditState) => void;
}

export const EffectsPanel: React.FC<EffectsPanelProps> = ({
  active,
  disabled,
  editState,
  onSliderInput,
  onSliderCommit,
  onSliderReset,
}) => {
  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-effects"
      data-panel="effects"
      aria-label="Vignette and grain effects"
    >
      <div className="detail-controls">
        <div className="detail-section-header">
          <span className="detail-section-title">Vignette</span>
          <span className="detail-section-hint">Double-tap slider label to reset</span>
        </div>

        <div className="sliders-list">
          <SliderControl
            id="slider-vignetteAmount"
            label="Amount"
            value={editState.vignetteAmount}
            defaultValue={EFFECTS_DEFAULTS.vignetteAmount}
            min={-100}
            max={100}
            step={1}
            disabled={disabled}
            hasZeroTick
            displayValue={formatSliderReadout('vignetteAmount', editState.vignetteAmount)}
            onInput={(v) => onSliderInput('vignetteAmount', v)}
            onCommit={() => onSliderCommit('vignetteAmount')}
            onReset={() => onSliderReset('vignetteAmount')}
          />
          <SliderControl
            id="slider-vignetteMidpoint"
            label="Midpoint"
            value={editState.vignetteMidpoint}
            defaultValue={EFFECTS_DEFAULTS.vignetteMidpoint}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            displayValue={formatSliderReadout('vignetteMidpoint', editState.vignetteMidpoint)}
            onInput={(v) => onSliderInput('vignetteMidpoint', v)}
            onCommit={() => onSliderCommit('vignetteMidpoint')}
            onReset={() => onSliderReset('vignetteMidpoint')}
          />
          <SliderControl
            id="slider-vignetteRoundness"
            label="Roundness"
            value={editState.vignetteRoundness}
            defaultValue={EFFECTS_DEFAULTS.vignetteRoundness}
            min={-100}
            max={100}
            step={1}
            disabled={disabled}
            hasZeroTick
            displayValue={formatSliderReadout('vignetteRoundness', editState.vignetteRoundness)}
            onInput={(v) => onSliderInput('vignetteRoundness', v)}
            onCommit={() => onSliderCommit('vignetteRoundness')}
            onReset={() => onSliderReset('vignetteRoundness')}
          />
          <SliderControl
            id="slider-vignetteFeather"
            label="Feather"
            value={editState.vignetteFeather}
            defaultValue={EFFECTS_DEFAULTS.vignetteFeather}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            displayValue={formatSliderReadout('vignetteFeather', editState.vignetteFeather)}
            onInput={(v) => onSliderInput('vignetteFeather', v)}
            onCommit={() => onSliderCommit('vignetteFeather')}
            onReset={() => onSliderReset('vignetteFeather')}
          />
        </div>

        <div className="detail-section-header">
          <span className="detail-section-title">Grain</span>
        </div>

        <div className="sliders-list">
          <SliderControl
            id="slider-grainAmount"
            label="Amount"
            value={editState.grainAmount}
            defaultValue={EFFECTS_DEFAULTS.grainAmount}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            displayValue={formatSliderReadout('grainAmount', editState.grainAmount)}
            onInput={(v) => onSliderInput('grainAmount', v)}
            onCommit={() => onSliderCommit('grainAmount')}
            onReset={() => onSliderReset('grainAmount')}
          />
          <SliderControl
            id="slider-grainSize"
            label="Size"
            value={editState.grainSize}
            defaultValue={EFFECTS_DEFAULTS.grainSize}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            displayValue={formatSliderReadout('grainSize', editState.grainSize)}
            onInput={(v) => onSliderInput('grainSize', v)}
            onCommit={() => onSliderCommit('grainSize')}
            onReset={() => onSliderReset('grainSize')}
          />
          <SliderControl
            id="slider-grainRoughness"
            label="Roughness"
            value={editState.grainRoughness}
            defaultValue={EFFECTS_DEFAULTS.grainRoughness}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            displayValue={formatSliderReadout('grainRoughness', editState.grainRoughness)}
            onInput={(v) => onSliderInput('grainRoughness', v)}
            onCommit={() => onSliderCommit('grainRoughness')}
            onReset={() => onSliderReset('grainRoughness')}
          />
        </div>
      </div>
    </section>
  );
};
