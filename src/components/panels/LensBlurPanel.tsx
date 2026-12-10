import React from 'react';
import { SliderControl } from './SliderControl';
import type {
  LensBlurBokehShape,
  LensBlurFocusType,
  LensBlurState,
  LensBlurStyle,
} from '../../types/editor';

interface LensBlurPanelProps {
  active: boolean;
  disabled: boolean;
  lensBlur: LensBlurState;
  showFocusOverlay: boolean;
  brushEraseMode: boolean;
  onToggleEnabled: () => void;
  onToggleShowOverlay: () => void;
  onToggleInvert: () => void;
  onReset: () => void;
  onSetFocusType: (type: LensBlurFocusType) => void;
  onSetStyle: (style: LensBlurStyle) => void;
  onSetBokehShape: (shape: LensBlurBokehShape) => void;
  onToggleBrushErase: () => void;
  onClearBrush: () => void;
  onPropInput: (
    prop:
      | 'blurAmount'
      | 'highlightBoost'
      | 'bokehBrightness'
      | 'bokehSize'
      | 'depthHint'
      | 'radialFeather'
      | 'linearFeather'
      | 'brushSize'
      | 'brushFeather',
    value: number
  ) => void;
  onPropCommit: () => void;
  onPropReset: (
    prop:
      | 'blurAmount'
      | 'highlightBoost'
      | 'bokehBrightness'
      | 'bokehSize'
      | 'depthHint'
      | 'radialFeather'
      | 'linearFeather'
      | 'brushSize'
      | 'brushFeather'
  ) => void;
}

const BOKEH_SHAPES: {
  key: LensBlurBokehShape;
  label: string;
  icon: React.ReactNode;
}[] = [
  {
    key: 'circle',
    label: 'Circle',
    icon: <circle cx="12" cy="12" r="7.5" fill="currentColor" />,
  },
  {
    key: 'hexagon',
    label: 'Hexagon',
    icon: (
      <polygon
        points="12,3.5 19.4,7.75 19.4,16.25 12,20.5 4.6,16.25 4.6,7.75"
        fill="currentColor"
      />
    ),
  },
  {
    key: 'heart',
    label: 'Heart',
    icon: (
      <path
        d="M12 20.4l-1.35-1.23C5.85 14.8 2.7 11.93 2.7 8.42A4.82 4.82 0 0 1 7.6 3.5c1.7 0 3.33.8 4.4 2.06A5.86 5.86 0 0 1 16.4 3.5a4.82 4.82 0 0 1 4.9 4.92c0 3.51-3.15 6.38-7.95 10.75L12 20.4z"
        fill="currentColor"
      />
    ),
  },
  {
    key: 'star',
    label: 'Star',
    icon: (
      <polygon
        points="12,3 14.7,8.7 21,9.5 16.4,13.9 17.6,20.2 12,17.1 6.4,20.2 7.6,13.9 3,9.5 9.3,8.7"
        fill="currentColor"
      />
    ),
  },
];

export const LensBlurPanel: React.FC<LensBlurPanelProps> = ({
  active,
  disabled,
  lensBlur,
  showFocusOverlay,
  brushEraseMode,
  onToggleEnabled,
  onToggleShowOverlay,
  onToggleInvert,
  onReset,
  onSetFocusType,
  onSetStyle,
  onSetBokehShape,
  onToggleBrushErase,
  onClearBrush,
  onPropInput,
  onPropCommit,
  onPropReset,
}) => {
  const hasPaintedBrush =
    lensBlur.brushData instanceof Uint8Array &&
    lensBlur.brushData.some((v) => v > 0);

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-lensBlur"
      data-panel="lensBlur"
      data-tutorial="lens-blur"
      aria-label="Lens Blur and Bokeh"
    >
      <div className="lens-blur-panel">
        {/* Top Control Row: On/Off + Show Focus Overlay + Invert + Reset */}
        <div className="lens-blur-top-row">
          <button
            type="button"
            id="lens-blur-enable-btn"
            className={
              lensBlur.enabled ? 'lens-blur-power-btn is-on' : 'lens-blur-power-btn'
            }
            disabled={disabled}
            aria-pressed={lensBlur.enabled}
            onClick={onToggleEnabled}
          >
            <span className="lens-blur-power-dot" aria-hidden="true" />
            <span>{lensBlur.enabled ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            id="lens-blur-overlay-btn"
            className={
              showFocusOverlay ? 'btn btn-secondary lens-blur-overlay-btn is-active' : 'btn btn-secondary lens-blur-overlay-btn'
            }
            disabled={disabled}
            aria-pressed={showFocusOverlay}
            title="Show or hide teal sharp-focus overlay"
            onClick={onToggleShowOverlay}
          >
            <span className="lens-blur-overlay-dot" aria-hidden="true" />
            <span>Overlay</span>
          </button>

          <button
            type="button"
            id="lens-blur-invert-btn"
            className={
              lensBlur.invert ? 'btn btn-secondary lens-blur-invert-btn is-active' : 'btn btn-secondary lens-blur-invert-btn'
            }
            disabled={disabled}
            aria-pressed={lensBlur.invert}
            title="Swap sharp focus and blurred areas"
            onClick={onToggleInvert}
          >
            Invert
          </button>

          <button
            type="button"
            id="lens-blur-reset-btn"
            className="btn btn-ghost lens-blur-reset-btn"
            disabled={disabled}
            onClick={onReset}
          >
            Reset
          </button>
        </div>

        {/* Focus Area Mode Selector */}
        <div className="lens-blur-block">
          <span className="lens-blur-section-label">Focus Area</span>
          <div className="lens-blur-seg" role="radiogroup" aria-label="Focus area mode">
            {(
              [
                { key: 'radial', label: 'Radial' },
                { key: 'linear', label: 'Linear' },
                { key: 'brush', label: 'Brush' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.key}
                type="button"
                role="radio"
                aria-checked={lensBlur.focusType === mode.key}
                className={
                  lensBlur.focusType === mode.key ? 'lens-blur-seg-btn is-active' : 'lens-blur-seg-btn'
                }
                disabled={disabled}
                onClick={() => onSetFocusType(mode.key)}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <p className="lens-blur-hint">
            {lensBlur.focusType === 'radial'
              ? 'Drag center to move, handles to resize or rotate, or pinch with 2 fingers.'
              : lensBlur.focusType === 'linear'
                ? 'Drag either tilt-shift line or center handle to move and tilt.'
                : 'Paint on photo to keep sharp. Toggle Erase to blur painted areas.'}
          </p>
        </div>

        {/* Mode-specific Focus Controls */}
        {lensBlur.focusType === 'radial' && (
          <div className="lens-blur-sliders">
            <SliderControl
              id="slider-lb-radial-feather"
              label="Feather"
              min={0}
              max={100}
              defaultValue={50}
              value={Math.round(lensBlur.radialFeather)}
              disabled={disabled}
              displayValue={String(Math.round(lensBlur.radialFeather))}
              onInput={(v) => onPropInput('radialFeather', v)}
              onCommit={onPropCommit}
              onReset={() => onPropReset('radialFeather')}
            />
          </div>
        )}

        {lensBlur.focusType === 'linear' && (
          <div className="lens-blur-sliders">
            <SliderControl
              id="slider-lb-linear-feather"
              label="Feather"
              min={0}
              max={100}
              defaultValue={50}
              value={Math.round(lensBlur.linearFeather)}
              disabled={disabled}
              displayValue={String(Math.round(lensBlur.linearFeather))}
              onInput={(v) => onPropInput('linearFeather', v)}
              onCommit={onPropCommit}
              onReset={() => onPropReset('linearFeather')}
            />
          </div>
        )}

        {lensBlur.focusType === 'brush' && (
          <div className="lens-blur-block">
            <div className="lens-blur-brush-row">
              <button
                type="button"
                id="lens-blur-brush-paint-btn"
                className={!brushEraseMode ? 'lens-blur-seg-btn is-active' : 'lens-blur-seg-btn'}
                disabled={disabled}
                aria-pressed={!brushEraseMode}
                onClick={() => {
                  if (brushEraseMode) onToggleBrushErase();
                }}
              >
                Keep Sharp
              </button>
              <button
                type="button"
                id="lens-blur-brush-erase-btn"
                className={brushEraseMode ? 'lens-blur-seg-btn is-erase' : 'lens-blur-seg-btn'}
                disabled={disabled}
                aria-pressed={brushEraseMode}
                onClick={() => {
                  if (!brushEraseMode) onToggleBrushErase();
                }}
              >
                Erase
              </button>
              <button
                type="button"
                id="lens-blur-brush-clear-btn"
                className="btn btn-ghost lens-blur-clear-btn"
                disabled={disabled || !hasPaintedBrush}
                onClick={onClearBrush}
              >
                Clear
              </button>
            </div>
            <div className="lens-blur-sliders">
              <SliderControl
                id="slider-lb-brush-size"
                label="Brush Size"
                min={5}
                max={100}
                defaultValue={35}
                value={Math.round(lensBlur.brushSize)}
                disabled={disabled}
                displayValue={String(Math.round(lensBlur.brushSize))}
                onInput={(v) => onPropInput('brushSize', v)}
                onCommit={onPropCommit}
                onReset={() => onPropReset('brushSize')}
              />
              <SliderControl
                id="slider-lb-brush-feather"
                label="Feather"
                min={0}
                max={100}
                defaultValue={50}
                value={Math.round(lensBlur.brushFeather)}
                disabled={disabled}
                displayValue={String(Math.round(lensBlur.brushFeather))}
                onInput={(v) => onPropInput('brushFeather', v)}
                onCommit={onPropCommit}
                onReset={() => onPropReset('brushFeather')}
              />
            </div>
          </div>
        )}

        {/* Blur Style & Amount */}
        <div className="lens-blur-block">
          <span className="lens-blur-section-label">Blur Style</span>
          <div className="lens-blur-seg" role="radiogroup" aria-label="Blur style">
            {(
              [
                { key: 'gaussian', label: 'Gaussian' },
                { key: 'bokeh', label: 'Bokeh' },
              ] as const
            ).map((s) => (
              <button
                key={s.key}
                type="button"
                role="radio"
                aria-checked={lensBlur.style === s.key}
                className={
                  lensBlur.style === s.key ? 'lens-blur-seg-btn is-active' : 'lens-blur-seg-btn'
                }
                disabled={disabled}
                onClick={() => onSetStyle(s.key)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="lens-blur-sliders">
          <SliderControl
            id="slider-lb-blur-amount"
            label="Blur Amount"
            min={0}
            max={100}
            defaultValue={50}
            value={Math.round(lensBlur.blurAmount)}
            disabled={disabled}
            displayValue={String(Math.round(lensBlur.blurAmount))}
            onInput={(v) => onPropInput('blurAmount', v)}
            onCommit={onPropCommit}
            onReset={() => onPropReset('blurAmount')}
          />

          <SliderControl
            id="slider-lb-depth-hint"
            label="Depth Hint"
            min={0}
            max={100}
            defaultValue={20}
            value={Math.round(lensBlur.depthHint)}
            disabled={disabled}
            displayValue={String(Math.round(lensBlur.depthHint))}
            onInput={(v) => onPropInput('depthHint', v)}
            onCommit={onPropCommit}
            onReset={() => onPropReset('depthHint')}
          />
        </div>

        {/* Bokeh Controls */}
        {lensBlur.style === 'bokeh' && (
          <div className="lens-blur-block">
            <span className="lens-blur-section-label">Bokeh Shape</span>
            <div className="lens-blur-shape-grid" role="radiogroup" aria-label="Bokeh shape">
              {BOKEH_SHAPES.map((shape) => (
                <button
                  key={shape.key}
                  type="button"
                  role="radio"
                  aria-checked={lensBlur.bokehShape === shape.key}
                  className={
                    lensBlur.bokehShape === shape.key
                      ? 'lens-blur-shape-btn is-active'
                      : 'lens-blur-shape-btn'
                  }
                  disabled={disabled}
                  onClick={() => onSetBokehShape(shape.key)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {shape.icon}
                  </svg>
                  <span>{shape.label}</span>
                </button>
              ))}
            </div>

            <div className="lens-blur-sliders">
              <SliderControl
                id="slider-lb-bokeh-size"
                label="Bokeh Size"
                min={0}
                max={100}
                defaultValue={50}
                value={Math.round(lensBlur.bokehSize)}
                disabled={disabled}
                displayValue={String(Math.round(lensBlur.bokehSize))}
                onInput={(v) => onPropInput('bokehSize', v)}
                onCommit={onPropCommit}
                onReset={() => onPropReset('bokehSize')}
              />
              <SliderControl
                id="slider-lb-highlight-boost"
                label="Highlight Boost"
                min={0}
                max={100}
                defaultValue={25}
                value={Math.round(lensBlur.highlightBoost)}
                disabled={disabled}
                displayValue={String(Math.round(lensBlur.highlightBoost))}
                onInput={(v) => onPropInput('highlightBoost', v)}
                onCommit={onPropCommit}
                onReset={() => onPropReset('highlightBoost')}
              />
              <SliderControl
                id="slider-lb-bokeh-brightness"
                label="Bokeh Brightness"
                min={0}
                max={100}
                defaultValue={50}
                value={Math.round(lensBlur.bokehBrightness)}
                disabled={disabled}
                displayValue={String(Math.round(lensBlur.bokehBrightness))}
                onInput={(v) => onPropInput('bokehBrightness', v)}
                onCommit={onPropCommit}
                onReset={() => onPropReset('bokehBrightness')}
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
