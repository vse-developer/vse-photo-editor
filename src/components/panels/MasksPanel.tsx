import React from 'react';
import { SliderControl } from './SliderControl';
import { formatSliderReadout } from '../../engine/editState';
import { maskUtils } from '../../engine';
import type { BrushMask, MaskItem, MaskType, RadialMask } from '../../types/editor';

interface MasksPanelProps {
  active: boolean;
  disabled: boolean;
  masks: MaskItem[];
  selectedMaskId: string | null;
  showMaskOverlay: boolean;
  brushEraseMode: boolean;
  onAddMask: (type: MaskType) => void;
  onSelectMask: (id: string) => void;
  onDeleteMask: (id: string) => void;
  onToggleShowMask: () => void;
  onToggleInvertRadial: () => void;
  onToggleBrushErase: () => void;
  onBrushPropInput: (prop: 'brushSize' | 'feather' | 'flow', value: number) => void;
  onBrushPropCommit: () => void;
  onBrushPropReset: (prop: 'brushSize' | 'feather' | 'flow') => void;
  onMaskPropInput: (
    prop: 'feather' | 'exposure' | 'contrast' | 'highlights' | 'shadows' | 'temperature' | 'saturation',
    value: number
  ) => void;
  onMaskPropCommit: () => void;
  onMaskPropReset: (
    prop: 'feather' | 'exposure' | 'contrast' | 'highlights' | 'shadows' | 'temperature' | 'saturation'
  ) => void;
}

const MASK_ADJUST_SLIDERS: {
  prop: 'exposure' | 'contrast' | 'highlights' | 'shadows' | 'temperature' | 'saturation';
  label: string;
}[] = [
  { prop: 'exposure', label: 'Exposure' },
  { prop: 'contrast', label: 'Contrast' },
  { prop: 'highlights', label: 'Highlights' },
  { prop: 'shadows', label: 'Shadows' },
  { prop: 'temperature', label: 'Temperature' },
  { prop: 'saturation', label: 'Saturation' },
];

function getMaskLabel(mask: MaskItem, index: number): string {
  const prefix =
    mask.type === 'radial' ? 'Radial' : mask.type === 'brush' ? 'Brush' : 'Linear';
  return `${prefix} ${index + 1}`;
}

export const MasksPanel: React.FC<MasksPanelProps> = ({
  active,
  disabled,
  masks,
  selectedMaskId,
  showMaskOverlay,
  brushEraseMode,
  onAddMask,
  onSelectMask,
  onDeleteMask,
  onToggleShowMask,
  onToggleInvertRadial,
  onToggleBrushErase,
  onBrushPropInput,
  onBrushPropCommit,
  onBrushPropReset,
  onMaskPropInput,
  onMaskPropCommit,
  onMaskPropReset,
}) => {
  const selected = masks.find((m) => m.id === selectedMaskId) || (masks.length > 0 ? masks[0] : null);
  const atLimit = masks.length >= maskUtils.MAX_MASKS;
  const isRadial = Boolean(selected && selected.type === 'radial');
  const isBrush = Boolean(selected && selected.type === 'brush');
  const radialMask = isRadial ? (selected as RadialMask) : null;
  const brushMask = isBrush ? (selected as BrushMask) : null;
  const isShowingOverlay = Boolean(showMaskOverlay && selected);

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-masks"
      data-panel="masks"
      data-tutorial="masks-spots"
      aria-label="Local adjustment masks"
    >
      <div className="masks-controls">
        <div className="masks-top-row">
          <div className="masks-add-group" role="group" aria-label="Add mask">
            <button
              type="button"
              id="add-linear-mask-btn"
              className="btn btn-secondary btn-mask-action"
              disabled={disabled || atLimit}
              aria-label="Add linear gradient mask"
              onClick={() => onAddMask('linear')}
            >
              <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M4 20L20 4M6 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm16-12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                  strokeLinecap="round"
                />
              </svg>
              <span>Linear</span>
            </button>
            <button
              type="button"
              id="add-radial-mask-btn"
              className="btn btn-secondary btn-mask-action"
              disabled={disabled || atLimit}
              aria-label="Add radial gradient mask"
              onClick={() => onAddMask('radial')}
            >
              <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
                <ellipse
                  cx="12"
                  cy="12"
                  rx="8"
                  ry="6"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                />
                <circle cx="12" cy="12" r="2" fill="currentColor" />
              </svg>
              <span>Radial</span>
            </button>
            <button
              type="button"
              id="add-brush-mask-btn"
              className="btn btn-secondary btn-mask-action"
              disabled={disabled || atLimit}
              aria-label="Add brush mask"
              onClick={() => onAddMask('brush')}
            >
              <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 14c-1.66 0-3 1.34-3 3 0 1.31-1.16 2-2 2 .92 1.22 2.49 2 4 2 2.21 0 4-1.79 4-4 0-1.66-1.34-3-3-3zm13.71-9.37l-1.34-1.34a.996.996 0 0 0-1.41 0L9 12.25 11.75 15l8.96-8.96a.996.996 0 0 0 0-1.41z" />
              </svg>
              <span>Brush</span>
            </button>
          </div>

          <button
            type="button"
            id="show-mask-toggle-btn"
            className={
              isShowingOverlay ? 'btn btn-secondary btn-mask-toggle is-active' : 'btn btn-secondary btn-mask-toggle'
            }
            disabled={disabled || !selected}
            aria-pressed={isShowingOverlay}
            aria-label="Show selected mask as red overlay"
            onClick={onToggleShowMask}
          >
            <span className="mask-overlay-dot" aria-hidden="true" />
            <span>Show mask</span>
          </button>
        </div>

        <div
          className={masks.length === 0 ? 'masks-chips-row is-hidden' : 'masks-chips-row'}
          id="masks-list"
          role="list"
          aria-label="Active gradient masks"
        >
          {masks.map((mask, idx) => {
            const label = getMaskLabel(mask, idx);
            const isSelected = Boolean(selected && mask.id === selected.id);
            return (
              <div
                key={mask.id}
                className={isSelected ? 'mask-chip is-active' : 'mask-chip'}
                role="listitem"
              >
                <button
                  type="button"
                  className="mask-chip-select"
                  aria-label={`Select ${label}`}
                  onClick={() => onSelectMask(mask.id)}
                >
                  {label}
                </button>
                <button
                  type="button"
                  className="mask-chip-delete"
                  aria-label={`Delete ${label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteMask(mask.id);
                  }}
                >
                  &times;
                </button>
              </div>
            );
          })}
        </div>

        <p
          className={masks.length > 0 ? 'masks-empty-hint is-hidden' : 'masks-empty-hint'}
          id="masks-empty-hint"
        >
          Tap Linear, Radial, or Brush to add a local mask (up to 5).
        </p>

        <div
          className={!selected ? 'masks-editor-body is-hidden' : 'masks-editor-body'}
          id="masks-editor-body"
        >
          <div
            className={!isRadial ? 'mask-radial-row is-hidden' : 'mask-radial-row'}
            id="mask-radial-row"
          >
            <button
              type="button"
              id="mask-invert-btn"
              className={
                radialMask?.invert ? 'btn btn-secondary btn-mask-invert is-active' : 'btn btn-secondary btn-mask-invert'
              }
              disabled={disabled || !isRadial}
              aria-pressed={Boolean(radialMask?.invert)}
              aria-label="Invert radial mask"
              onClick={onToggleInvertRadial}
            >
              Invert
            </button>

            <SliderControl
              id="slider-mask-feather"
              label="Feather"
              value={radialMask ? radialMask.feather ?? 50 : 50}
              defaultValue={50}
              min={0}
              max={100}
              step={1}
              disabled={disabled || !isRadial}
              extraGroupClass="mask-feather-group"
              extraInputClass="mask-slider-input"
              displayValue={String(Math.round(radialMask ? radialMask.feather ?? 50 : 50))}
              onInput={(v) => onMaskPropInput('feather', v)}
              onCommit={onMaskPropCommit}
              onReset={() => onMaskPropReset('feather')}
            />
          </div>

          <div
            className={!isBrush ? 'mask-brush-controls is-hidden' : 'mask-brush-controls'}
            id="mask-brush-controls"
          >
            <div className="mask-brush-header-row">
              <button
                type="button"
                id="mask-erase-btn"
                className={
                  isBrush && brushEraseMode
                    ? 'btn btn-secondary btn-mask-erase is-active'
                    : 'btn btn-secondary btn-mask-erase'
                }
                disabled={disabled || !isBrush}
                aria-pressed={Boolean(isBrush && brushEraseMode)}
                aria-label="Toggle brush erase mode"
                onClick={onToggleBrushErase}
              >
                <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16.24 3.56l4.95 4.94c.78.79.78 2.05 0 2.84L12 20.53a4.008 4.008 0 0 1-5.66 0L2.81 17c-.78-.79-.78-2.05 0-2.84l10.6-10.6c.79-.78 2.05-.78 2.83 0zM4.22 15.58l3.54 3.53c.78.79 2.04.79 2.83 0l3.53-3.53-4.95-4.95-4.95 4.95z" />
                </svg>
                <span>Erase</span>
              </button>
              <span className="mask-brush-hint" id="mask-brush-hint">
                {brushEraseMode
                  ? 'Drag on photo to erase mask'
                  : 'Paint on the photo with your finger'}
              </span>
            </div>

            <div className="sliders-list mask-brush-sliders">
              <SliderControl
                id="slider-mask-brush-size"
                label="Size"
                value={brushMask ? brushMask.brushSize ?? 35 : 35}
                defaultValue={35}
                min={5}
                max={100}
                step={1}
                disabled={disabled || !isBrush}
                extraInputClass="brush-slider-input"
                displayValue={String(Math.round(brushMask ? brushMask.brushSize ?? 35 : 35))}
                onInput={(v) => onBrushPropInput('brushSize', v)}
                onCommit={onBrushPropCommit}
                onReset={() => onBrushPropReset('brushSize')}
              />

              <SliderControl
                id="slider-mask-brush-feather"
                label="Feather"
                value={brushMask ? brushMask.feather ?? 50 : 50}
                defaultValue={50}
                min={0}
                max={100}
                step={1}
                disabled={disabled || !isBrush}
                extraInputClass="brush-slider-input"
                displayValue={String(Math.round(brushMask ? brushMask.feather ?? 50 : 50))}
                onInput={(v) => onBrushPropInput('feather', v)}
                onCommit={onBrushPropCommit}
                onReset={() => onBrushPropReset('feather')}
              />

              <SliderControl
                id="slider-mask-brush-flow"
                label="Flow"
                value={brushMask ? brushMask.flow ?? 80 : 80}
                defaultValue={80}
                min={1}
                max={100}
                step={1}
                disabled={disabled || !isBrush}
                extraInputClass="brush-slider-input"
                displayValue={String(Math.round(brushMask ? brushMask.flow ?? 80 : 80))}
                onInput={(v) => onBrushPropInput('flow', v)}
                onCommit={onBrushPropCommit}
                onReset={() => onBrushPropReset('flow')}
              />
            </div>
          </div>

          <div className="sliders-list">
            {MASK_ADJUST_SLIDERS.map(({ prop, label }) => {
              const val = selected ? selected[prop] || 0 : 0;
              return (
                <SliderControl
                  key={prop}
                  id={`slider-mask-${prop}`}
                  label={label}
                  value={val}
                  defaultValue={0}
                  min={-100}
                  max={100}
                  step={1}
                  disabled={disabled || !selected}
                  hasZeroTick
                  extraInputClass="mask-slider-input"
                  displayValue={formatSliderReadout(prop, val)}
                  onInput={(v) => onMaskPropInput(prop, v)}
                  onCommit={onMaskPropCommit}
                  onReset={() => onMaskPropReset(prop)}
                />
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
