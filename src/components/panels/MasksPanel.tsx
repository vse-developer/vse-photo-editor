import React, { useEffect, useState } from 'react';
import { SliderControl } from './SliderControl';
import { formatSliderReadout } from '../../engine/editState';
import { maskUtils } from '../../engine';
import { AI_MASK_LABELS, isAiMask, isAiMaskType, type AiModelProgress } from '../../engine/aiMasking';
import type {
  AiMask,
  AiMaskType,
  BrushMask,
  MaskCombineOp,
  MaskItem,
  MaskType,
  RadialMask,
} from '../../types/editor';

export type MaskAdjustPropKey =
  | 'exposure'
  | 'contrast'
  | 'highlights'
  | 'shadows'
  | 'temperature'
  | 'tint'
  | 'saturation'
  | 'clarity'
  | 'dehaze'
  | 'sharpen'
  | 'noise';

interface MasksPanelProps {
  active: boolean;
  disabled: boolean;
  masks: MaskItem[];
  selectedMaskId: string | null;
  showMaskOverlay: boolean;
  brushEraseMode: boolean;
  aiProgress: AiModelProgress | null;
  aiError: string | null;
  aiWarning: string | null;
  aiTapModeActive: boolean;
  onDismissAiBanner: () => void;
  onAddMask: (type: MaskType) => void;
  onCreateAiMask: (type: AiMaskType) => void;
  onToggleAiTapMode: (active?: boolean) => void;
  onSelectAiPerson: (personIndex: number) => void;
  onSelectMask: (id: string) => void;
  onToggleMaskVisible: (id: string) => void;
  onRenameMask: (id: string, name: string) => void;
  onDuplicateMask: (id: string) => void;
  onDeleteMask: (id: string) => void;
  onCombineMasks: (otherId: string, op: MaskCombineOp) => void;
  onToggleShowMask: () => void;
  onToggleInvertRadial: () => void;
  onToggleBrushErase: (erase?: boolean) => void;
  onBrushPropInput: (prop: 'brushSize' | 'feather' | 'flow', value: number) => void;
  onBrushPropCommit: () => void;
  onBrushPropReset: (prop: 'brushSize' | 'feather' | 'flow') => void;
  onAiRefineInput: (prop: 'brushSize' | 'feather' | 'smoothEdges', value: number) => void;
  onAiRefineCommit: () => void;
  onAiRefineReset: (prop: 'brushSize' | 'feather' | 'smoothEdges') => void;
  onToggleInvertAiMask: () => void;
  onMaskPropInput: (prop: 'feather' | MaskAdjustPropKey, value: number) => void;
  onMaskPropCommit: () => void;
  onMaskPropReset: (prop: 'feather' | MaskAdjustPropKey) => void;
}

const MASK_ADJUST_SLIDERS: {
  prop: MaskAdjustPropKey;
  label: string;
}[] = [
  { prop: 'exposure', label: 'Exposure' },
  { prop: 'contrast', label: 'Contrast' },
  { prop: 'highlights', label: 'Highlights' },
  { prop: 'shadows', label: 'Shadows' },
  { prop: 'temperature', label: 'Temperature' },
  { prop: 'tint', label: 'Tint' },
  { prop: 'saturation', label: 'Saturation' },
  { prop: 'clarity', label: 'Clarity' },
  { prop: 'dehaze', label: 'Dehaze' },
  { prop: 'sharpen', label: 'Sharpness' },
  { prop: 'noise', label: 'Noise' },
];

const AI_MASK_BUTTONS: {
  type: AiMaskType;
  label: string;
  title: string;
}[] = [
  { type: 'ai_subject', label: 'Subject', title: 'Auto-select main subject on device' },
  { type: 'ai_background', label: 'Background', title: 'Auto-select background (inverse of Subject)' },
  { type: 'ai_sky', label: 'Sky', title: 'Auto-select sky region on device' },
  { type: 'ai_people', label: 'People', title: 'Auto-select people (pick person if multiple)' },
  { type: 'ai_skin', label: 'Skin', title: 'Auto-select skin tones of detected people' },
  { type: 'ai_tap', label: 'Tap to Select', title: 'Tap any object on the photo to select it' },
];

export function getMaskDisplayName(mask: MaskItem, index: number): string {
  if (mask.name && mask.name.trim()) {
    return mask.name.trim();
  }
  if (isAiMaskType(mask.type)) {
    return `${AI_MASK_LABELS[mask.type]} ${index + 1}`;
  }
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
  aiProgress,
  aiError,
  aiWarning,
  aiTapModeActive,
  onDismissAiBanner,
  onAddMask,
  onCreateAiMask,
  onToggleAiTapMode,
  onSelectAiPerson,
  onSelectMask,
  onToggleMaskVisible,
  onRenameMask,
  onDuplicateMask,
  onDeleteMask,
  onCombineMasks,
  onToggleShowMask,
  onToggleInvertRadial,
  onToggleBrushErase,
  onBrushPropInput,
  onBrushPropCommit,
  onBrushPropReset,
  onAiRefineInput,
  onAiRefineCommit,
  onAiRefineReset,
  onToggleInvertAiMask,
  onMaskPropInput,
  onMaskPropCommit,
  onMaskPropReset,
}) => {
  const selected = masks.find((m) => m.id === selectedMaskId) || (masks.length > 0 ? masks[0] : null);
  const atLimit = masks.length >= maskUtils.MAX_MASKS;
  const aiBusy = Boolean(aiProgress);
  const isRadial = Boolean(selected && selected.type === 'radial');
  const isBrush = Boolean(selected && selected.type === 'brush');
  const aiSelected = isAiMask(selected) ? (selected as AiMask) : null;
  const isAi = Boolean(aiSelected);
  const radialMask = isRadial ? (selected as RadialMask) : null;
  const brushMask = isBrush ? (selected as BrushMask) : null;
  const isShowingOverlay = Boolean(showMaskOverlay && selected);

  const [editingMaskId, setEditingMaskId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [combineTargetId, setCombineTargetId] = useState<string>('');

  const otherMasks = selected ? masks.filter((m) => m.id !== selected.id) : [];

  useEffect(() => {
    if (otherMasks.length === 0) {
      if (combineTargetId) setCombineTargetId('');
    } else if (!otherMasks.some((m) => m.id === combineTargetId)) {
      setCombineTargetId(otherMasks[0].id);
    }
  }, [otherMasks, combineTargetId]);

  const commitRename = () => {
    if (!editingMaskId) return;
    const trimmed = editingName.trim();
    if (trimmed) {
      onRenameMask(editingMaskId, trimmed);
    }
    setEditingMaskId(null);
    setEditingName('');
  };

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
          <div className="masks-add-group" role="group" aria-label="Add shape or brush mask">
            <button
              type="button"
              id="add-linear-mask-btn"
              className="btn btn-secondary btn-mask-action"
              disabled={disabled || atLimit || aiBusy}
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
              disabled={disabled || atLimit || aiBusy}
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
              disabled={disabled || atLimit || aiBusy}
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
            className={[
              'btn',
              'btn-secondary',
              'btn-mask-toggle',
              isAi ? 'is-ai-overlay' : '',
              isShowingOverlay ? 'is-active' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            disabled={disabled || !selected}
            aria-pressed={isShowingOverlay}
            aria-label={isAi ? 'Show selected AI mask as teal overlay' : 'Show selected mask overlay'}
            onClick={onToggleShowMask}
          >
            <span className="mask-overlay-dot" aria-hidden="true" />
            <span>{isAi ? 'Teal mask' : 'Show mask'}</span>
          </button>
        </div>

        {/* AI Masking Section (100% On-Device) */}
        <div
          className="ai-masking-section"
          id="ai-masking-section"
          data-tutorial="ai-masking"
        >
          <div className="ai-masking-header">
            <span className="ai-masking-title">
              <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2l2.1 5.9L20 10l-5.9 2.1L12 18l-2.1-5.9L4 10l5.9-2.1L12 2zm7 14l1.1 2.9L23 20l-2.9 1.1L19 24l-1.1-2.9L15 20l2.9-1.1L19 16z" />
              </svg>
              AI Masking
            </span>
            <span className="ai-masking-privacy-note" title="All AI segmentation runs 100% locally in your browser">
              On-device
            </span>
          </div>

          <div className="ai-mask-buttons-grid" role="group" aria-label="AI mask selection">
            {AI_MASK_BUTTONS.map((item) => {
              const isTapActive = item.type === 'ai_tap' && aiTapModeActive;
              return (
                <button
                  key={item.type}
                  type="button"
                  id={`add-${item.type}-btn`}
                  title={item.title}
                  className={
                    isTapActive
                      ? 'btn btn-secondary btn-ai-mask is-tap-active'
                      : 'btn btn-secondary btn-ai-mask'
                  }
                  disabled={disabled || (atLimit && !isTapActive) || aiBusy}
                  aria-pressed={item.type === 'ai_tap' ? isTapActive : undefined}
                  onClick={() => onCreateAiMask(item.type)}
                >
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {aiTapModeActive && !aiProgress && (
            <div className="ai-tap-banner" role="status">
              <span>Tap any object on the photo to select it.</span>
              <button
                type="button"
                className="ai-banner-dismiss"
                onClick={() => onToggleAiTapMode(false)}
              >
                Done
              </button>
            </div>
          )}

          {aiProgress && (
            <div className="ai-progress-box" role="status" aria-live="polite">
              <div className="ai-progress-top">
                <span className="ai-progress-label">
                  {aiProgress.phase === 'downloading' && aiProgress.firstTimeDownload
                    ? 'Downloading AI model, first time only'
                    : aiProgress.label}
                </span>
                <span className="ai-progress-pct">{Math.round(aiProgress.pct)}%</span>
              </div>
              <div className="ai-progress-track">
                <div
                  className="ai-progress-fill"
                  style={{ width: `${Math.max(4, Math.min(100, aiProgress.pct))}%` }}
                />
              </div>
            </div>
          )}

          {aiError && (
            <div className="ai-banner ai-banner-error" role="alert">
              <span>{aiError}</span>
              <button type="button" className="ai-banner-dismiss" onClick={onDismissAiBanner}>
                Dismiss
              </button>
            </div>
          )}

          {aiWarning && !aiError && (
            <div className="ai-banner ai-banner-warning" role="status">
              <span>{aiWarning}</span>
              <button type="button" className="ai-banner-dismiss" onClick={onDismissAiBanner}>
                OK
              </button>
            </div>
          )}
        </div>

        {/* Masks Layer List (up to 8) */}
        <div className="masks-list-header">
          <span className="masks-list-count">
            Masks ({masks.length} / {maskUtils.MAX_MASKS})
          </span>
        </div>

        <div
          className={masks.length === 0 ? 'masks-layer-list is-hidden' : 'masks-layer-list'}
          id="masks-list"
          role="list"
          aria-label="Active adjustment masks"
        >
          {masks.map((mask, idx) => {
            const label = getMaskDisplayName(mask, idx);
            const isSelected = Boolean(selected && mask.id === selected.id);
            const isVisible = mask.visible !== false;
            const isEditing = editingMaskId === mask.id;
            const maskIsAi = isAiMaskType(mask.type);

            return (
              <div
                key={mask.id}
                className={[
                  'mask-layer-row',
                  isSelected ? 'is-active' : '',
                  !isVisible ? 'is-muted' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                role="listitem"
              >
                {isEditing ? (
                  <input
                    type="text"
                    className="mask-rename-input"
                    value={editingName}
                    maxLength={32}
                    autoFocus
                    aria-label={`Rename ${label}`}
                    onChange={(e) => setEditingName(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitRename();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingMaskId(null);
                      }
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="mask-layer-select"
                    aria-label={`Select ${label}`}
                    onClick={() => onSelectMask(mask.id)}
                  >
                    {maskIsAi && <span className="mask-ai-badge">AI</span>}
                    <span className="mask-layer-name">{label}</span>
                  </button>
                )}

                <div className="mask-layer-actions">
                  <button
                    type="button"
                    className={isVisible ? 'mask-layer-icon-btn' : 'mask-layer-icon-btn is-off'}
                    title={isVisible ? 'Hide mask adjustments' : 'Show mask adjustments'}
                    aria-label={isVisible ? `Hide ${label}` : `Show ${label}`}
                    aria-pressed={isVisible}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleMaskVisible(mask.id);
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      {isVisible ? (
                        <path d="M12 5C7 5 2.73 8.11 1 12.5 2.73 16.89 7 20 12 20s9.27-3.11 11-7.5C21.27 8.11 17 5 12 5zm0 12a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" />
                      ) : (
                        <path d="M2.81 2.81L1.39 4.22l3.18 3.18C2.96 8.83 1.72 10.55 1 12.5 2.73 16.89 7 20 12 20c2.01 0 3.91-.5 5.61-1.36l2.17 2.17 1.41-1.41L2.81 2.81zM12 18c-3.79 0-7.17-2.13-8.82-5.5.54-1.1 1.29-2.08 2.2-2.9l1.97 1.97A4.5 4.5 0 0 0 13.43 16l2.03 2.03c-1.08.3-2.24.47-3.46.47zm0-11c3.79 0 7.17 2.13 8.82 5.5-.46.94-1.08 1.81-1.82 2.55l1.43 1.43c1.07-1.12 1.95-2.45 2.57-3.98C21.27 8.11 17 5 12 5c-1.45 0-2.85.27-4.14.76l1.64 1.64C10.3 7.14 11.13 7 12 7z" />
                      )}
                    </svg>
                  </button>

                  <button
                    type="button"
                    className="mask-layer-icon-btn"
                    title="Rename mask"
                    aria-label={`Rename ${label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingMaskId(mask.id);
                      setEditingName(label);
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    className="mask-layer-icon-btn"
                    title="Duplicate mask"
                    disabled={disabled || atLimit}
                    aria-label={`Duplicate ${label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicateMask(mask.id);
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    className="mask-layer-icon-btn is-delete"
                    title="Delete mask"
                    aria-label={`Delete ${label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteMask(mask.id);
                    }}
                  >
                    &times;
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <p
          className={masks.length > 0 ? 'masks-empty-hint is-hidden' : 'masks-empty-hint'}
          id="masks-empty-hint"
        >
          Tap Linear, Radial, Brush, or an AI Mask above to select part of the photo (up to {maskUtils.MAX_MASKS}).
        </p>

        <div
          className={!selected ? 'masks-editor-body is-hidden' : 'masks-editor-body'}
          id="masks-editor-body"
        >
          {/* Radial controls */}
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

          {/* Classic Brush controls */}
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
                onClick={() => onToggleBrushErase()}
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

          {/* AI Mask Refine Controls */}
          {aiSelected && (
            <div className="ai-mask-refine-box" id="ai-mask-refine-box">
              {aiSelected.type === 'ai_people' && (aiSelected.personCount || 0) > 1 && (
                <div className="ai-people-selector" role="group" aria-label="Select person">
                  <span className="ai-sub-label">Pick Person:</span>
                  <div className="ai-people-chips">
                    <button
                      type="button"
                      className={
                        (aiSelected.personIndex ?? 0) === 0
                          ? 'ai-person-chip is-active'
                          : 'ai-person-chip'
                      }
                      onClick={() => onSelectAiPerson(0)}
                    >
                      All ({aiSelected.personCount})
                    </button>
                    {Array.from({ length: aiSelected.personCount || 0 }, (_, idx) => {
                      const pIdx = idx + 1;
                      return (
                        <button
                          key={pIdx}
                          type="button"
                          className={
                            aiSelected.personIndex === pIdx
                              ? 'ai-person-chip is-active'
                              : 'ai-person-chip'
                          }
                          onClick={() => onSelectAiPerson(pIdx)}
                        >
                          Person {pIdx}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="ai-refine-tools-row">
                <div className="ai-refine-brush-modes" role="group" aria-label="Refine mask">
                  {aiSelected.type === 'ai_tap' && (
                    <button
                      type="button"
                      id="ai-tap-repick-btn"
                      className={aiTapModeActive ? 'btn btn-secondary btn-refine-mode is-tap' : 'btn btn-secondary btn-refine-mode'}
                      disabled={disabled || aiBusy}
                      aria-pressed={aiTapModeActive}
                      onClick={() => onToggleAiTapMode(!aiTapModeActive)}
                    >
                      Tap Object
                    </button>
                  )}
                  <button
                    type="button"
                    id="ai-refine-add-btn"
                    className={
                      !aiTapModeActive && !brushEraseMode
                        ? 'btn btn-secondary btn-refine-mode is-add'
                        : 'btn btn-secondary btn-refine-mode'
                    }
                    disabled={disabled}
                    aria-pressed={!aiTapModeActive && !brushEraseMode}
                    onClick={() => {
                      if (aiTapModeActive) onToggleAiTapMode(false);
                      onToggleBrushErase(false);
                    }}
                  >
                    + Add
                  </button>
                  <button
                    type="button"
                    id="ai-refine-subtract-btn"
                    className={
                      !aiTapModeActive && brushEraseMode
                        ? 'btn btn-secondary btn-refine-mode is-subtract'
                        : 'btn btn-secondary btn-refine-mode'
                    }
                    disabled={disabled}
                    aria-pressed={!aiTapModeActive && brushEraseMode}
                    onClick={() => {
                      if (aiTapModeActive) onToggleAiTapMode(false);
                      onToggleBrushErase(true);
                    }}
                  >
                    &minus; Subtract
                  </button>
                </div>

                <button
                  type="button"
                  id="ai-mask-invert-btn"
                  className={
                    aiSelected.invert
                      ? 'btn btn-secondary btn-mask-invert is-active'
                      : 'btn btn-secondary btn-mask-invert'
                  }
                  disabled={disabled}
                  aria-pressed={Boolean(aiSelected.invert)}
                  aria-label="Invert AI mask"
                  onClick={onToggleInvertAiMask}
                >
                  Invert
                </button>
              </div>

              <div className="sliders-list ai-refine-sliders">
                <SliderControl
                  id="slider-ai-brush-size"
                  label="Brush Size"
                  value={aiSelected.brushSize ?? 32}
                  defaultValue={32}
                  min={5}
                  max={100}
                  step={1}
                  disabled={disabled}
                  extraInputClass="brush-slider-input"
                  displayValue={String(Math.round(aiSelected.brushSize ?? 32))}
                  onInput={(v) => onAiRefineInput('brushSize', v)}
                  onCommit={onAiRefineCommit}
                  onReset={() => onAiRefineReset('brushSize')}
                />
                <SliderControl
                  id="slider-ai-feather"
                  label="Feather"
                  value={aiSelected.feather ?? 10}
                  defaultValue={10}
                  min={0}
                  max={100}
                  step={1}
                  disabled={disabled}
                  extraInputClass="mask-slider-input"
                  displayValue={String(Math.round(aiSelected.feather ?? 10))}
                  onInput={(v) => onAiRefineInput('feather', v)}
                  onCommit={onAiRefineCommit}
                  onReset={() => onAiRefineReset('feather')}
                />
                <SliderControl
                  id="slider-ai-smooth"
                  label="Smooth edges"
                  value={aiSelected.smoothEdges ?? 12}
                  defaultValue={12}
                  min={0}
                  max={100}
                  step={1}
                  disabled={disabled}
                  extraInputClass="mask-slider-input"
                  displayValue={String(Math.round(aiSelected.smoothEdges ?? 12))}
                  onInput={(v) => onAiRefineInput('smoothEdges', v)}
                  onCommit={onAiRefineCommit}
                  onReset={() => onAiRefineReset('smoothEdges')}
                />
              </div>
            </div>
          )}

          {/* Combine Masks Row (Add / Subtract / Intersect with any other mask) */}
          {selected && otherMasks.length > 0 && (
            <div className="mask-combine-box" id="mask-combine-box">
              <div className="mask-combine-header">
                <span className="ai-sub-label">Combine with mask:</span>
                <select
                  id="mask-combine-select"
                  className="mask-combine-select"
                  value={combineTargetId}
                  disabled={disabled}
                  aria-label="Choose mask to combine with active mask"
                  onChange={(e) => setCombineTargetId(e.target.value)}
                >
                  {otherMasks.map((other) => {
                    const origIdx = masks.findIndex((m) => m.id === other.id);
                    return (
                      <option key={other.id} value={other.id}>
                        {getMaskDisplayName(other, Math.max(0, origIdx))}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="mask-combine-actions" role="group" aria-label="Combine operation">
                <button
                  type="button"
                  id="mask-combine-add-btn"
                  className="btn btn-secondary btn-combine-op"
                  disabled={disabled || !combineTargetId}
                  onClick={() => onCombineMasks(combineTargetId, 'add')}
                >
                  Add
                </button>
                <button
                  type="button"
                  id="mask-combine-subtract-btn"
                  className="btn btn-secondary btn-combine-op"
                  disabled={disabled || !combineTargetId}
                  onClick={() => onCombineMasks(combineTargetId, 'subtract')}
                >
                  Subtract
                </button>
                <button
                  type="button"
                  id="mask-combine-intersect-btn"
                  className="btn btn-secondary btn-combine-op"
                  disabled={disabled || !combineTargetId}
                  onClick={() => onCombineMasks(combineTargetId, 'intersect')}
                >
                  Intersect
                </button>
              </div>
            </div>
          )}

          {/* Local Adjustment Sliders (11 controls) */}
          <div className="sliders-list mask-local-adjust-sliders">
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
