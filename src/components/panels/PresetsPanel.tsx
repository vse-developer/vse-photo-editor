import React, { useEffect, useRef } from 'react';
import { VseAdjustmentEngine, curveUtils } from '../../engine';
import {
  cloneGradingState,
  cloneHslState,
  createDefaultEditState,
} from '../../engine/editState';
import { doesEditStateMatchPreset } from '../../engine/presets';
import type { VseAdjustmentEngineInstance } from '../../engine/shaderEngine.d';
import type { EditState, HslState, PresetRecord } from '../../types/editor';

let sharedPresetEngine: VseAdjustmentEngineInstance | null = null;
function getPresetEngine(): VseAdjustmentEngineInstance | null {
  if (!sharedPresetEngine && typeof VseAdjustmentEngine === 'function') {
    sharedPresetEngine = new VseAdjustmentEngine();
  }
  return sharedPresetEngine;
}

interface PresetsPanelProps {
  active: boolean;
  disabled: boolean;
  presets: PresetRecord[];
  editState: EditState;
  presetThumbSourceCanvas: HTMLCanvasElement | null;
  presetThumbVersion: number;
  previewRefEdge: number;
  onSavePresetClick: () => void;
  onApplyPreset: (preset: PresetRecord) => void;
  onDeleteCustomPreset: (preset: PresetRecord) => void;
}

interface PresetCardProps {
  preset: PresetRecord;
  isActive: boolean;
  disabled: boolean;
  grainSeed: number;
  thumbCanvasSource: HTMLCanvasElement | null;
  thumbVersion: number;
  previewRefEdge: number;
  onApply: () => void;
  onLongPressDelete: () => void;
}

const PresetCard: React.FC<PresetCardProps> = ({
  preset,
  isActive,
  disabled,
  grainSeed,
  thumbCanvasSource,
  thumbVersion,
  previewRefEdge,
  onApply,
  onLongPressDelete,
}) => {
  const thumbRef = useRef<HTMLCanvasElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const startPosRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = thumbRef.current;
    if (!canvas || !thumbCanvasSource || thumbCanvasSource.width <= 1 || thumbCanvasSource.height <= 1) {
      return;
    }
    const engine = getPresetEngine();
    if (!engine) return;
    const tw = thumbCanvasSource.width;
    const th = thumbCanvasSource.height;
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
    const presetRadiusScale = Math.max(0.08, Math.max(tw, th) / Math.max(1, previewRefEdge));
    const values = preset.values || {};
    const tempState: EditState = {
      ...createDefaultEditState(),
      ...values,
      grainSeed: grainSeed || 1,
      grading: cloneGradingState(values.grading),
      hsl: cloneHslState(values.hsl as HslState | undefined),
      curve: curveUtils.cloneCurves(values.curve),
    };
    const processed = engine.process(thumbCanvasSource, tw, th, tempState, {
      detailRadiusScale: presetRadiusScale,
    });
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, tw, th);
      ctx.drawImage(processed, 0, 0, tw, th);
    }
  }, [preset, grainSeed, thumbCanvasSource, thumbVersion, previewRefEdge]);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  return (
    <button
      type="button"
      className={isActive ? 'preset-card is-active' : 'preset-card'}
      role="listitem"
      data-preset-id={preset.id}
      disabled={disabled}
      onPointerDown={(e) => {
        longPressTriggeredRef.current = false;
        startPosRef.current = { x: e.clientX, y: e.clientY };
        if (!preset.builtIn) {
          cancelLongPress();
          longPressTimerRef.current = window.setTimeout(() => {
            longPressTriggeredRef.current = true;
            longPressTimerRef.current = null;
            onLongPressDelete();
          }, 550);
        }
      }}
      onPointerMove={(e) => {
        if (longPressTimerRef.current !== null) {
          if (
            Math.hypot(e.clientX - startPosRef.current.x, e.clientY - startPosRef.current.y) > 10
          ) {
            cancelLongPress();
          }
        }
      }}
      onPointerUp={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (longPressTriggeredRef.current) return;
        onApply();
      }}
    >
      <canvas ref={thumbRef} className="preset-thumb" />
      {!preset.builtIn && (
        <span className="preset-custom-dot" title="Custom preset (long press to delete)" />
      )}
      <span className="preset-name">{preset.name}</span>
    </button>
  );
};

export const PresetsPanel: React.FC<PresetsPanelProps> = ({
  active,
  disabled,
  presets,
  editState,
  presetThumbSourceCanvas,
  presetThumbVersion,
  previewRefEdge,
  onSavePresetClick,
  onApplyPreset,
  onDeleteCustomPreset,
}) => {
  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-presets"
      data-panel="presets"
      aria-label="Color and light presets"
    >
      <div className="presets-header-row">
        <span className="presets-hint">Tap to apply • Long-press custom preset to delete</span>
        <button
          type="button"
          id="save-preset-btn"
          className="btn btn-secondary btn-save-preset"
          disabled={disabled}
          onClick={onSavePresetClick}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
          </svg>
          <span>Save as preset</span>
        </button>
      </div>
      <div className="presets-strip" id="presets-strip" role="list">
        {!disabled &&
          presets.map((preset) => (
            <PresetCard
              key={preset.id}
              preset={preset}
              isActive={doesEditStateMatchPreset(editState, preset)}
              disabled={disabled}
              grainSeed={editState.grainSeed}
              thumbCanvasSource={presetThumbSourceCanvas}
              thumbVersion={presetThumbVersion}
              previewRefEdge={previewRefEdge}
              onApply={() => onApplyPreset(preset)}
              onLongPressDelete={() => onDeleteCustomPreset(preset)}
            />
          ))}
      </div>
    </section>
  );
};
