import React from 'react';
import { SliderControl } from './SliderControl';
import { DETAIL_DEFAULTS, formatSliderReadout } from '../../engine/editState';
import type { EditState } from '../../types/editor';

interface DetailPanelProps {
  active: boolean;
  disabled: boolean;
  editState: EditState;
  onSliderInput: (key: keyof EditState, value: number) => void;
  onSliderCommit: (key: keyof EditState) => void;
  onSliderReset: (key: keyof EditState) => void;
}

export const DetailPanel: React.FC<DetailPanelProps> = ({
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
      id="panel-detail"
      data-panel="detail"
      data-tutorial="detail-effects-grading"
      aria-label="Detail adjustments"
    >
      <div className="detail-controls">
        <div className="detail-section-header">
          <span className="detail-section-title">Presence</span>
          <span className="detail-section-hint">Double-tap slider label to reset</span>
        </div>

        <div className="sliders-list">
          <SliderControl
            id="slider-texture"
            label="Texture"
            value={editState.texture}
            defaultValue={DETAIL_DEFAULTS.texture}
            min={-100}
            max={100}
            step={1}
            disabled={disabled}
            hasZeroTick
            displayValue={formatSliderReadout('texture', editState.texture)}
            onInput={(v) => onSliderInput('texture', v)}
            onCommit={() => onSliderCommit('texture')}
            onReset={() => onSliderReset('texture')}
          />
          <SliderControl
            id="slider-clarity"
            label="Clarity"
            value={editState.clarity}
            defaultValue={DETAIL_DEFAULTS.clarity}
            min={-100}
            max={100}
            step={1}
            disabled={disabled}
            hasZeroTick
            displayValue={formatSliderReadout('clarity', editState.clarity)}
            onInput={(v) => onSliderInput('clarity', v)}
            onCommit={() => onSliderCommit('clarity')}
            onReset={() => onSliderReset('clarity')}
          />
          <SliderControl
            id="slider-dehaze"
            label="Dehaze"
            value={editState.dehaze}
            defaultValue={DETAIL_DEFAULTS.dehaze}
            min={-100}
            max={100}
            step={1}
            disabled={disabled}
            hasZeroTick
            displayValue={formatSliderReadout('dehaze', editState.dehaze)}
            onInput={(v) => onSliderInput('dehaze', v)}
            onCommit={() => onSliderCommit('dehaze')}
            onReset={() => onSliderReset('dehaze')}
          />
        </div>

        <div className="detail-section-header">
          <span className="detail-section-title">Sharpening</span>
        </div>

        <div className="sliders-list">
          <SliderControl
            id="slider-sharpenAmount"
            label="Amount"
            value={editState.sharpenAmount}
            defaultValue={DETAIL_DEFAULTS.sharpenAmount}
            min={0}
            max={150}
            step={1}
            disabled={disabled}
            displayValue={formatSliderReadout('sharpenAmount', editState.sharpenAmount)}
            onInput={(v) => onSliderInput('sharpenAmount', v)}
            onCommit={() => onSliderCommit('sharpenAmount')}
            onReset={() => onSliderReset('sharpenAmount')}
          />
          <SliderControl
            id="slider-sharpenRadius"
            label="Radius"
            value={editState.sharpenRadius}
            defaultValue={DETAIL_DEFAULTS.sharpenRadius}
            min={0.5}
            max={3.0}
            step={0.1}
            disabled={disabled}
            displayValue={formatSliderReadout('sharpenRadius', editState.sharpenRadius)}
            onInput={(v) => onSliderInput('sharpenRadius', v)}
            onCommit={() => onSliderCommit('sharpenRadius')}
            onReset={() => onSliderReset('sharpenRadius')}
          />
          <SliderControl
            id="slider-sharpenDetail"
            label="Detail"
            value={editState.sharpenDetail}
            defaultValue={DETAIL_DEFAULTS.sharpenDetail}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            displayValue={formatSliderReadout('sharpenDetail', editState.sharpenDetail)}
            onInput={(v) => onSliderInput('sharpenDetail', v)}
            onCommit={() => onSliderCommit('sharpenDetail')}
            onReset={() => onSliderReset('sharpenDetail')}
          />
          <SliderControl
            id="slider-sharpenMasking"
            label="Masking"
            value={editState.sharpenMasking}
            defaultValue={DETAIL_DEFAULTS.sharpenMasking}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            displayValue={formatSliderReadout('sharpenMasking', editState.sharpenMasking)}
            onInput={(v) => onSliderInput('sharpenMasking', v)}
            onCommit={() => onSliderCommit('sharpenMasking')}
            onReset={() => onSliderReset('sharpenMasking')}
          />
        </div>

        <div className="detail-section-header">
          <span className="detail-section-title">Noise Reduction</span>
        </div>

        <div className="sliders-list">
          <SliderControl
            id="slider-nrLuminance"
            label="Luminance"
            value={editState.nrLuminance}
            defaultValue={DETAIL_DEFAULTS.nrLuminance}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            displayValue={formatSliderReadout('nrLuminance', editState.nrLuminance)}
            onInput={(v) => onSliderInput('nrLuminance', v)}
            onCommit={() => onSliderCommit('nrLuminance')}
            onReset={() => onSliderReset('nrLuminance')}
          />
          <SliderControl
            id="slider-nrColor"
            label="Color"
            value={editState.nrColor}
            defaultValue={DETAIL_DEFAULTS.nrColor}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            displayValue={formatSliderReadout('nrColor', editState.nrColor)}
            onInput={(v) => onSliderInput('nrColor', v)}
            onCommit={() => onSliderCommit('nrColor')}
            onReset={() => onSliderReset('nrColor')}
          />
        </div>
      </div>
    </section>
  );
};
