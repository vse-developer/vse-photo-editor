import React from 'react';
import { SliderControl } from './SliderControl';
import { DEFAULT_LIP_COLOR_HEX } from '../../engine/editState';
import { getActiveUiSliders, type EphemeralDetectedFace, type RetouchModelProgress } from '../../engine/retouch';
import { spotUtils } from '../../engine';
import type { RetouchSliders, RetouchState, SpotItem } from '../../types/editor';

export type RetouchNumericSliderKey = Exclude<keyof RetouchSliders, 'lipColorHex'>;

interface RetouchPanelProps {
  active: boolean;
  disabled: boolean;
  retouch: RetouchState;
  faces: EphemeralDetectedFace[];
  spots: SpotItem[];
  detecting: boolean;
  progress: RetouchModelProgress | null;
  modelError: string | null;
  hasAttemptedDetect: boolean;
  isHoldingBefore: boolean;
  tapBlemishMode: boolean;
  autoBlemishRunning: boolean;
  showManualOverlay: boolean;
  brushEraseMode: boolean;
  onToggleEnabled: () => void;
  onBeforeHoldStart: () => void;
  onBeforeHoldEnd: () => void;
  onReset: () => void;
  onSelectFace: (faceIndex: number) => void;
  onRedetectFaces: () => void;
  onDismissError: () => void;
  onSliderInput: (key: RetouchNumericSliderKey, value: number) => void;
  onSliderCommit: () => void;
  onSliderReset: (key: RetouchNumericSliderKey) => void;
  onLipColorChange: (hex: string, commit: boolean) => void;
  onToggleTapBlemishMode: () => void;
  onAutoBlemish: () => void;
  onRemoveLastSpot: () => void;
  onSetManualMode: (manual: boolean) => void;
  onToggleShowManualOverlay: () => void;
  onToggleBrushErase: () => void;
  onClearManualBrush: () => void;
  onManualPropInput: (
    prop: 'manualSmoothing' | 'manualBrushSize' | 'manualBrushFeather',
    value: number
  ) => void;
  onManualPropCommit: () => void;
  onManualPropReset: (prop: 'manualSmoothing' | 'manualBrushSize' | 'manualBrushFeather') => void;
}

const LIP_COLOR_SWATCHES = ['#C84B5A', '#B5384B', '#D46A6A', '#A14266', '#8C2D38'];

const NUMERIC_CONTROLS: {
  key: RetouchNumericSliderKey;
  label: string;
  group: 'skin' | 'eyes' | 'mouth' | 'contour';
}[] = [
  { key: 'skinSmoothing', label: 'Skin Smoothing', group: 'skin' },
  { key: 'skinToneEven', label: 'Skin Tone Even', group: 'skin' },
  { key: 'darkCircles', label: 'Dark Circles', group: 'eyes' },
  { key: 'eyeBrighten', label: 'Eye Brighten', group: 'eyes' },
  { key: 'eyeSharpen', label: 'Eye Sharpen', group: 'eyes' },
  { key: 'teethWhiten', label: 'Teeth Whitening', group: 'mouth' },
  { key: 'lipColor', label: 'Lip Color', group: 'mouth' },
  { key: 'faceLight', label: 'Face Light', group: 'contour' },
  { key: 'faceSlim', label: 'Face Slim', group: 'contour' },
];

export const RetouchPanel: React.FC<RetouchPanelProps> = ({
  active,
  disabled,
  retouch,
  faces,
  spots,
  detecting,
  progress,
  modelError,
  hasAttemptedDetect,
  isHoldingBefore,
  tapBlemishMode,
  autoBlemishRunning,
  showManualOverlay,
  brushEraseMode,
  onToggleEnabled,
  onBeforeHoldStart,
  onBeforeHoldEnd,
  onReset,
  onSelectFace,
  onRedetectFaces,
  onDismissError,
  onSliderInput,
  onSliderCommit,
  onSliderReset,
  onLipColorChange,
  onToggleTapBlemishMode,
  onAutoBlemish,
  onRemoveLastSpot,
  onSetManualMode,
  onToggleShowManualOverlay,
  onToggleBrushErase,
  onClearManualBrush,
  onManualPropInput,
  onManualPropCommit,
  onManualPropReset,
}) => {
  const uiSliders = getActiveUiSliders(retouch);
  const lipHex = uiSliders.lipColorHex || DEFAULT_LIP_COLOR_HEX;

  const isPushingPastNatural = retouch.manualMode
    ? retouch.manualSmoothing > 75
    : NUMERIC_CONTROLS.some((c) => uiSliders[c.key] > 75) || uiSliders.faceSlim > 65;

  const hasManualBrushData =
    retouch.manualBrushData instanceof Uint8Array &&
    retouch.manualBrushData.some((v) => v > 0);

  const skinControls = NUMERIC_CONTROLS.filter((c) => c.group === 'skin');
  const eyesControls = NUMERIC_CONTROLS.filter((c) => c.group === 'eyes');
  const mouthControls = NUMERIC_CONTROLS.filter((c) => c.group === 'mouth');
  const contourControls = NUMERIC_CONTROLS.filter((c) => c.group === 'contour');

  const renderSliderGroup = (items: typeof NUMERIC_CONTROLS) =>
    items.map((ctrl) => (
      <React.Fragment key={ctrl.key}>
        <SliderControl
          id={`slider-retouch-${ctrl.key}`}
          label={ctrl.label}
          min={0}
          max={100}
          defaultValue={0}
          value={Math.round(uiSliders[ctrl.key])}
          disabled={disabled}
          displayValue={String(Math.round(uiSliders[ctrl.key]))}
          onInput={(v) => onSliderInput(ctrl.key, v)}
          onCommit={onSliderCommit}
          onReset={() => onSliderReset(ctrl.key)}
        />
        {ctrl.key === 'lipColor' && (
          <div className="retouch-lip-palette" aria-label="Lip color shade">
            <span className="retouch-lip-label">Lip Shade</span>
            <div className="retouch-lip-swatches">
              {LIP_COLOR_SWATCHES.map((swatch) => {
                const isSelected = lipHex.toUpperCase() === swatch.toUpperCase();
                return (
                  <button
                    key={swatch}
                    type="button"
                    className={
                      isSelected ? 'retouch-lip-swatch is-active' : 'retouch-lip-swatch'
                    }
                    style={{ backgroundColor: swatch }}
                    disabled={disabled}
                    aria-label={`Select lip color ${swatch}`}
                    aria-pressed={isSelected}
                    onClick={() => onLipColorChange(swatch, true)}
                  />
                );
              })}
              <label
                className="retouch-lip-picker-btn"
                title="Choose custom lip shade"
              >
                <input
                  type="color"
                  aria-label="Custom lip color"
                  value={lipHex}
                  disabled={disabled}
                  onInput={(e) => onLipColorChange(e.currentTarget.value, false)}
                  onChange={(e) => onLipColorChange(e.currentTarget.value, true)}
                />
                <span
                  className="retouch-lip-picker-dot"
                  style={{ backgroundColor: lipHex }}
                  aria-hidden="true"
                />
              </label>
            </div>
          </div>
        )}
      </React.Fragment>
    ));

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-retouch"
      data-panel="retouch"
      data-tutorial="retouch"
      aria-label="Portrait Retouch"
    >
      <div className="retouch-panel">
        {/* Top Row: On/Off toggle, Before/After hold compare, Reset */}
        <div className="retouch-top-row">
          <button
            type="button"
            id="retouch-enable-btn"
            className={retouch.enabled ? 'retouch-power-btn is-on' : 'retouch-power-btn'}
            disabled={disabled}
            aria-pressed={retouch.enabled}
            onClick={onToggleEnabled}
          >
            <span className="retouch-power-dot" aria-hidden="true" />
            <span>{retouch.enabled ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            id="retouch-before-after-btn"
            className={
              isHoldingBefore
                ? 'btn btn-secondary retouch-compare-btn is-active'
                : 'btn btn-secondary retouch-compare-btn'
            }
            disabled={disabled}
            aria-pressed={isHoldingBefore}
            title="Press and hold to view before retouch"
            onPointerDown={(e) => {
              if (disabled) return;
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              onBeforeHoldStart();
            }}
            onPointerUp={onBeforeHoldEnd}
            onPointerCancel={onBeforeHoldEnd}
            onPointerLeave={onBeforeHoldEnd}
            onKeyDown={(e) => {
              if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !disabled) {
                e.preventDefault();
                onBeforeHoldStart();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                onBeforeHoldEnd();
              }
            }}
          >
            <span>{isHoldingBefore ? 'Before' : 'Hold Before/After'}</span>
          </button>

          <button
            type="button"
            id="retouch-reset-btn"
            className="btn btn-ghost retouch-reset-btn"
            disabled={disabled}
            onClick={onReset}
          >
            Reset
          </button>
        </div>

        {/* AI Model Download / Detection Progress Bar */}
        {detecting && progress && (
          <div className="retouch-progress-card" role="status" aria-live="polite">
            <div className="retouch-progress-head">
              <span className="retouch-progress-label">{progress.label}</span>
              <span className="retouch-progress-pct">{Math.round(progress.pct)}%</span>
            </div>
            <div className="retouch-progress-track">
              <div
                className="retouch-progress-fill"
                style={{ width: `${Math.max(4, Math.min(100, Math.round(progress.pct)))}%` }}
              />
            </div>
          </div>
        )}

        {/* Friendly Model Load Error with Fallback CTA */}
        {modelError && (
          <div className="retouch-notice-card is-error" role="alert">
            <p className="retouch-notice-text">{modelError}</p>
            <div className="retouch-notice-actions">
              <button
                type="button"
                className="btn btn-secondary retouch-notice-btn"
                onClick={() => {
                  onDismissError();
                  onSetManualMode(true);
                }}
              >
                Use Manual Skin Brush
              </button>
              <button
                type="button"
                className="btn btn-ghost retouch-notice-btn"
                onClick={onDismissError}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Mode / Face Picker Strip */}
        {!detecting && faces.length > 0 && (
          <div className="retouch-faces-section">
            <div className="retouch-section-head">
              <span className="retouch-section-label">
                {faces.length === 1 ? '1 Face Detected' : `${faces.length} Faces Detected`}
              </span>
              <button
                type="button"
                className={
                  retouch.manualMode
                    ? 'retouch-mode-pill is-active'
                    : 'retouch-mode-pill'
                }
                disabled={disabled}
                aria-pressed={retouch.manualMode}
                onClick={() => onSetManualMode(!retouch.manualMode)}
              >
                {retouch.manualMode ? 'Back to Face AI' : 'Manual Brush'}
              </button>
            </div>

            {!retouch.manualMode && (
              <div className="retouch-faces-strip" role="listbox" aria-label="Detected faces">
                <button
                  type="button"
                  role="option"
                  aria-selected={retouch.selectedFaceIndex === -1}
                  className={
                    retouch.selectedFaceIndex === -1
                      ? 'retouch-face-chip is-all is-active'
                      : 'retouch-face-chip is-all'
                  }
                  disabled={disabled}
                  onClick={() => onSelectFace(-1)}
                >
                  <span className="retouch-face-all-badge">All</span>
                  <span className="retouch-face-caption">All faces</span>
                </button>

                {faces.map((face) => {
                  const isSelected = retouch.selectedFaceIndex === face.index;
                  return (
                    <button
                      key={face.index}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={isSelected ? 'retouch-face-chip is-active' : 'retouch-face-chip'}
                      disabled={disabled}
                      onClick={() => onSelectFace(face.index)}
                    >
                      {face.thumbnailUrl ? (
                        <img
                          src={face.thumbnailUrl}
                          alt={`Face ${face.index + 1}`}
                          className="retouch-face-thumb"
                        />
                      ) : (
                        <span className="retouch-face-all-badge">{face.index + 1}</span>
                      )}
                      <span className="retouch-face-caption">Face {face.index + 1}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* No Face Detected Friendly Card + Manual Brush Option */}
        {!detecting && hasAttemptedDetect && faces.length === 0 && !retouch.manualMode && !modelError && (
          <div className="retouch-notice-card">
            <p className="retouch-notice-text">
              No face detected in this photo. You can retry detection or use manual brush smoothing.
            </p>
            <div className="retouch-notice-actions">
              <button
                type="button"
                id="retouch-use-manual-btn"
                className="btn btn-primary retouch-notice-btn"
                disabled={disabled}
                onClick={() => onSetManualMode(true)}
              >
                Use Manual Skin Brush
              </button>
              <button
                type="button"
                className="btn btn-secondary retouch-notice-btn"
                disabled={disabled}
                onClick={onRedetectFaces}
              >
                Retry Scan
              </button>
            </div>
          </div>
        )}

        {/* Natural Look Guardrail Hint */}
        {isPushingPastNatural && (
          <div className="retouch-natural-badge" role="note">
            <span className="retouch-natural-pill">Natural</span>
            <span className="retouch-natural-text">
              High values can look over-processed. Stay around 25–65 for natural skin texture.
            </span>
          </div>
        )}

        {/* Manual Skin Brush Fallback / Custom Mode */}
        {retouch.manualMode ? (
          <div className="retouch-manual-box">
            <div className="retouch-section-head">
              <span className="retouch-section-label">Manual Skin Brush</span>
              <button
                type="button"
                className="retouch-mode-pill"
                disabled={disabled}
                onClick={() => {
                  onSetManualMode(false);
                  if (faces.length === 0) onRedetectFaces();
                }}
              >
                {faces.length > 0 ? 'Use Face AI' : 'Scan Faces'}
              </button>
            </div>

            <div className="retouch-brush-actions">
              <button
                type="button"
                className={
                  !brushEraseMode ? 'retouch-seg-btn is-active' : 'retouch-seg-btn'
                }
                disabled={disabled}
                aria-pressed={!brushEraseMode}
                onClick={() => {
                  if (brushEraseMode) onToggleBrushErase();
                }}
              >
                Paint Skin
              </button>
              <button
                type="button"
                className={
                  brushEraseMode ? 'retouch-seg-btn is-erase is-active' : 'retouch-seg-btn'
                }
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
                className={
                  showManualOverlay
                    ? 'btn btn-secondary retouch-small-btn is-active'
                    : 'btn btn-secondary retouch-small-btn'
                }
                disabled={disabled}
                aria-pressed={showManualOverlay}
                onClick={onToggleShowManualOverlay}
              >
                Overlay
              </button>
              <button
                type="button"
                className="btn btn-ghost retouch-small-btn"
                disabled={disabled || !hasManualBrushData}
                onClick={onClearManualBrush}
              >
                Clear
              </button>
            </div>

            <p className="retouch-hint">
              Paint gently over skin on the photo to apply texture-preserving smoothing.
            </p>

            <div className="sliders-list">
              <SliderControl
                id="slider-retouch-manual-smoothing"
                label="Skin Smoothing"
                min={0}
                max={100}
                defaultValue={0}
                value={Math.round(retouch.manualSmoothing)}
                disabled={disabled}
                displayValue={String(Math.round(retouch.manualSmoothing))}
                onInput={(v) => onManualPropInput('manualSmoothing', v)}
                onCommit={onManualPropCommit}
                onReset={() => onManualPropReset('manualSmoothing')}
              />
              <SliderControl
                id="slider-retouch-manual-size"
                label="Brush Size"
                min={5}
                max={100}
                defaultValue={36}
                value={Math.round(retouch.manualBrushSize)}
                disabled={disabled}
                displayValue={String(Math.round(retouch.manualBrushSize))}
                onInput={(v) => onManualPropInput('manualBrushSize', v)}
                onCommit={onManualPropCommit}
                onReset={() => onManualPropReset('manualBrushSize')}
              />
              <SliderControl
                id="slider-retouch-manual-feather"
                label="Feather"
                min={0}
                max={100}
                defaultValue={55}
                value={Math.round(retouch.manualBrushFeather)}
                disabled={disabled}
                displayValue={String(Math.round(retouch.manualBrushFeather))}
                onInput={(v) => onManualPropInput('manualBrushFeather', v)}
                onCommit={onManualPropCommit}
                onReset={() => onManualPropReset('manualBrushFeather')}
              />
            </div>
          </div>
        ) : (
          <>
            {/* Blemish Removal Toolbar (uses existing healing spots engine) */}
            <div className="retouch-blemish-card">
              <div className="retouch-section-head">
                <span className="retouch-section-label">Blemish Removal</span>
                <span className="spot-count-pill">
                  {spots.length} / {spotUtils.MAX_SPOTS}
                </span>
              </div>
              <div className="retouch-blemish-actions">
                <button
                  type="button"
                  id="retouch-tap-blemish-btn"
                  className={
                    tapBlemishMode
                      ? 'btn btn-secondary retouch-blemish-btn is-active'
                      : 'btn btn-secondary retouch-blemish-btn'
                  }
                  disabled={disabled}
                  aria-pressed={tapBlemishMode}
                  onClick={onToggleTapBlemishMode}
                >
                  {tapBlemishMode ? 'Tap Spot Active' : 'Tap Blemish'}
                </button>

                <button
                  type="button"
                  id="retouch-auto-blemish-btn"
                  className="btn btn-secondary retouch-blemish-btn"
                  disabled={disabled || autoBlemishRunning || faces.length === 0 || spots.length >= spotUtils.MAX_SPOTS}
                  onClick={onAutoBlemish}
                >
                  {autoBlemishRunning ? 'Scanning…' : 'Auto blemish'}
                </button>

                <button
                  type="button"
                  id="retouch-undo-spot-btn"
                  className="btn btn-ghost retouch-small-btn"
                  disabled={disabled || spots.length === 0}
                  onClick={onRemoveLastSpot}
                >
                  Undo spot
                </button>
              </div>
              {tapBlemishMode && (
                <p className="retouch-hint">
                  Tap directly on any blemish on the photo to heal it naturally.
                </p>
              )}
            </div>

            {/* Portrait Sliders */}
            <div className="retouch-group">
              <span className="retouch-group-title">Skin</span>
              <div className="sliders-list">{renderSliderGroup(skinControls)}</div>
            </div>

            <div className="retouch-group">
              <span className="retouch-group-title">Eyes</span>
              <div className="sliders-list">{renderSliderGroup(eyesControls)}</div>
            </div>

            <div className="retouch-group">
              <span className="retouch-group-title">Mouth & Lips</span>
              <div className="sliders-list">{renderSliderGroup(mouthControls)}</div>
            </div>

            <div className="retouch-group">
              <span className="retouch-group-title">Face Light & Shape</span>
              <div className="sliders-list">{renderSliderGroup(contourControls)}</div>
            </div>
          </>
        )}

        <p className="retouch-privacy-note">
          Face detection runs 100% on-device. No face data is stored or uploaded.
        </p>
      </div>
    </section>
  );
};
