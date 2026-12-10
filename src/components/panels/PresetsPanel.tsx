import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { VseAdjustmentEngine, curveUtils } from '../../engine';
import {
  cloneGradingState,
  cloneHslState,
  createDefaultEditState,
} from '../../engine/editState';
import {
  applyPresetToEditState,
  doesEditStateMatchPreset,
  PRESET_FILTER_CATEGORIES,
  type PresetFilterCategory,
} from '../../engine/presets';
import { processLensBlurIfEnabled } from '../../engine/lensBlur';
import { processRetouchIfEnabled } from '../../engine/retouch';
import type { AdaptivePresetMatch } from '../../engine/adaptivePresets';
import type { VseAdjustmentEngineInstance } from '../../engine/shaderEngine.d';
import type { EditState, PresetRecord } from '../../types/editor';
import { SliderControl } from './SliderControl';

let sharedPresetEngine: VseAdjustmentEngineInstance | null = null;
function getPresetEngine(): VseAdjustmentEngineInstance | null {
  if (!sharedPresetEngine && typeof VseAdjustmentEngine === 'function') {
    sharedPresetEngine = new VseAdjustmentEngine();
  }
  return sharedPresetEngine;
}

// Thumbnail bitmap cache cleared automatically when active photo version changes
let cachedThumbVersion = -1;
const cachedThumbCanvases = new Map<string, HTMLCanvasElement>();

function getThumbCacheKey(thumbVersion: number, preset: PresetRecord): string {
  return `${thumbVersion}:${preset.id}:${preset.createdAt || 0}`;
}

function getCachedPresetThumb(thumbVersion: number, preset: PresetRecord): HTMLCanvasElement | null {
  if (cachedThumbVersion !== thumbVersion) {
    cachedThumbCanvases.clear();
    cachedThumbVersion = thumbVersion;
    return null;
  }
  return cachedThumbCanvases.get(getThumbCacheKey(thumbVersion, preset)) || null;
}

function setCachedPresetThumb(
  thumbVersion: number,
  preset: PresetRecord,
  canvas: HTMLCanvasElement
): void {
  if (cachedThumbVersion !== thumbVersion) {
    cachedThumbCanvases.clear();
    cachedThumbVersion = thumbVersion;
  }
  cachedThumbCanvases.set(getThumbCacheKey(thumbVersion, preset), canvas);
}

// Coalesced RAF queue so lazy thumbnail generation renders max 2 cards per frame
interface ThumbRenderTask {
  id: string;
  run: () => void;
}
const pendingThumbQueue: ThumbRenderTask[] = [];
let thumbQueueRafId: number | null = null;

function flushThumbQueue(): void {
  thumbQueueRafId = null;
  const maxPerFrame = 2;
  let processed = 0;
  while (pendingThumbQueue.length > 0 && processed < maxPerFrame) {
    const task = pendingThumbQueue.shift();
    if (task) {
      task.run();
      processed += 1;
    }
  }
  if (pendingThumbQueue.length > 0) {
    thumbQueueRafId = window.requestAnimationFrame(flushThumbQueue);
  }
}

function enqueueThumbRender(id: string, run: () => void): () => void {
  // Replace any older queued task with the same card key
  for (let i = pendingThumbQueue.length - 1; i >= 0; i -= 1) {
    if (pendingThumbQueue[i].id === id) {
      pendingThumbQueue.splice(i, 1);
    }
  }
  pendingThumbQueue.push({ id, run });
  if (thumbQueueRafId === null) {
    thumbQueueRafId = window.requestAnimationFrame(flushThumbQueue);
  }
  return () => {
    for (let i = pendingThumbQueue.length - 1; i >= 0; i -= 1) {
      if (pendingThumbQueue[i].id === id) {
        pendingThumbQueue.splice(i, 1);
      }
    }
  };
}

interface PresetsPanelProps {
  active: boolean;
  disabled: boolean;
  builtinPresets: PresetRecord[];
  userPresets: PresetRecord[];
  favoriteIds: string[];
  activePresetId: string | null;
  presetAmount: number;
  canResetPreset: boolean;
  editState: EditState;
  presetThumbSourceCanvas: HTMLCanvasElement | null;
  presetThumbVersion: number;
  previewRefEdge: number;
  onSavePresetClick: () => void;
  onApplyPreset: (preset: PresetRecord) => void;
  onPresetAmountInput: (amount: number) => void;
  onPresetAmountCommit: () => void;
  onResetPreset: () => void;
  onToggleFavorite: (presetId: string) => void;
  onDeleteCustomPreset: (preset: PresetRecord) => void;
  suggestedPresets?: AdaptivePresetMatch[];
  onRefreshSuggestions?: () => void;
}

interface PresetCardProps {
  preset: PresetRecord;
  panelActive: boolean;
  isActive: boolean;
  isFavorite: boolean;
  disabled: boolean;
  grainSeed: number;
  thumbCanvasSource: HTMLCanvasElement | null;
  thumbVersion: number;
  previewRefEdge: number;
  badgeText?: string;
  onApply: () => void;
  onToggleFavorite: () => void;
  onLongPressDelete: () => void;
}

const PresetCard: React.FC<PresetCardProps> = ({
  preset,
  panelActive,
  isActive,
  isFavorite,
  disabled,
  grainSeed,
  thumbCanvasSource,
  thumbVersion,
  previewRefEdge,
  badgeText,
  onApply,
  onToggleFavorite,
  onLongPressDelete,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLCanvasElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const startPosRef = useRef({ x: 0, y: 0 });
  const [inView, setInView] = useState(false);

  // Track lazy visibility using IntersectionObserver while panel is active
  useEffect(() => {
    if (!panelActive) return;
    const node = cardRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (let i = 0; i < entries.length; i += 1) {
          if (entries[i].isIntersecting) {
            setInView(true);
            observer.disconnect();
            break;
          }
        }
      },
      { rootMargin: '160px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [panelActive]);

  // Paint thumbnail lazily from cache or queued WebGL render
  useEffect(() => {
    if (!panelActive || !inView) return;
    const canvas = thumbRef.current;
    if (
      !canvas ||
      !thumbCanvasSource ||
      thumbCanvasSource.width <= 1 ||
      thumbCanvasSource.height <= 1
    ) {
      return;
    }

    const tw = thumbCanvasSource.width;
    const th = thumbCanvasSource.height;
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }

    const paintFromBitmap = (srcCanvas: HTMLCanvasElement) => {
      const target = thumbRef.current;
      if (!target) return;
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, tw, th);
        ctx.drawImage(srcCanvas, 0, 0, tw, th);
      }
    };

    const cached = getCachedPresetThumb(thumbVersion, preset);
    if (cached && cached.width === tw && cached.height === th) {
      paintFromBitmap(cached);
      return;
    }

    const taskKey = `${preset.builtIn ? 'b' : 'u'}:${preset.id}`;
    return enqueueThumbRender(taskKey, () => {
      const stillCached = getCachedPresetThumb(thumbVersion, preset);
      if (stillCached && stillCached.width === tw && stillCached.height === th) {
        paintFromBitmap(stillCached);
        return;
      }

      const engine = getPresetEngine();
      if (!engine || !thumbCanvasSource) return;

      const presetRadiusScale = Math.max(0.08, Math.max(tw, th) / Math.max(1, previewRefEdge));
      const baseNeutral: EditState = {
        ...createDefaultEditState(),
        grainSeed: grainSeed || 1,
        grading: cloneGradingState(null),
        hsl: cloneHslState(null),
        curve: curveUtils.createDefaultCurves(),
      };
      const tempState = applyPresetToEditState(baseNeutral, preset, 100);
      const processedColor = engine.process(thumbCanvasSource, tw, th, tempState, {
        detailRadiusScale: presetRadiusScale,
      });
      const processedRetouch = processRetouchIfEnabled(processedColor, tw, th, tempState.retouch, {
        detailRadiusScale: presetRadiusScale,
        fastPreview: true,
      });
      const processed = processLensBlurIfEnabled(processedRetouch, tw, th, tempState.lensBlur, {
        detailRadiusScale: presetRadiusScale,
        fastPreview: true,
      });

      const cacheCanvas = document.createElement('canvas');
      cacheCanvas.width = tw;
      cacheCanvas.height = th;
      const cacheCtx = cacheCanvas.getContext('2d');
      if (cacheCtx) {
        cacheCtx.drawImage(processed, 0, 0, tw, th);
        setCachedPresetThumb(thumbVersion, preset, cacheCanvas);
        paintFromBitmap(cacheCanvas);
      }
    });
  }, [
    panelActive,
    inView,
    preset,
    grainSeed,
    thumbCanvasSource,
    thumbVersion,
    previewRefEdge,
  ]);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  return (
    <div
      ref={cardRef}
      className={isActive ? 'preset-card is-active' : 'preset-card'}
      role="listitem"
      data-preset-id={preset.id}
    >
      <button
        type="button"
        className="preset-card-main"
        disabled={disabled}
        aria-pressed={isActive}
        aria-label={`Apply preset ${preset.name}`}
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
        <span className="preset-name" title={preset.name}>
          {preset.name}
        </span>
      </button>

      <button
        type="button"
        className={isFavorite ? 'preset-fav-btn is-favorited' : 'preset-fav-btn'}
        aria-label={isFavorite ? `Remove ${preset.name} from favorites` : `Favorite ${preset.name}`}
        aria-pressed={isFavorite}
        title={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite();
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {isFavorite ? (
            <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
          ) : (
            <path d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z" />
          )}
        </svg>
      </button>

      {badgeText && <span className="preset-best-badge">{badgeText}</span>}

      {!preset.builtIn && (
        <span className="preset-custom-dot" title="Custom preset (long press to delete)" />
      )}
    </div>
  );
};

export const PresetsPanel: React.FC<PresetsPanelProps> = ({
  active,
  disabled,
  builtinPresets,
  userPresets,
  favoriteIds,
  activePresetId,
  presetAmount,
  canResetPreset,
  editState,
  presetThumbSourceCanvas,
  presetThumbVersion,
  previewRefEdge,
  onSavePresetClick,
  onApplyPreset,
  onPresetAmountInput,
  onPresetAmountCommit,
  onResetPreset,
  onToggleFavorite,
  onDeleteCustomPreset,
  suggestedPresets = [],
  onRefreshSuggestions,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<PresetFilterCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const allPresetsList = useMemo(
    () => [...userPresets, ...builtinPresets],
    [userPresets, builtinPresets]
  );

  const activePresetObj = useMemo(() => {
    if (!activePresetId) return null;
    return allPresetsList.find((p) => p.id === activePresetId) || null;
  }, [activePresetId, allPresetsList]);

  const filteredBuiltinPresets = useMemo(() => {
    return builtinPresets.filter((preset) => {
      if (normalizedQuery && !preset.name.toLowerCase().includes(normalizedQuery)) {
        return false;
      }
      if (selectedCategory === 'All') return true;
      if (selectedCategory === 'Favorites') return favoriteSet.has(preset.id);
      return preset.category === selectedCategory;
    });
  }, [builtinPresets, favoriteSet, normalizedQuery, selectedCategory]);

  const filteredUserPresets = useMemo(() => {
    return userPresets.filter((preset) => {
      if (normalizedQuery && !preset.name.toLowerCase().includes(normalizedQuery)) {
        return false;
      }
      if (selectedCategory === 'Favorites') {
        return favoriteSet.has(preset.id);
      }
      return true;
    });
  }, [userPresets, favoriteSet, normalizedQuery, selectedCategory]);

  const isPresetCardActive = useCallback(
    (preset: PresetRecord) => {
      if (activePresetId) {
        return activePresetId === preset.id;
      }
      return doesEditStateMatchPreset(editState, preset);
    },
    [activePresetId, editState]
  );

  const showMyPresetsSection = selectedCategory === 'All' || selectedCategory === 'Favorites';

  return (
    <section
      className={active ? 'tab-panel presets-panel' : 'tab-panel presets-panel is-hidden'}
      id="panel-presets"
      data-panel="presets"
      data-tutorial="presets"
      aria-label="Color and light presets"
    >
      {/* Top Toolbar: Search + Save Preset */}
      <div className="presets-top-bar">
        <div className="presets-search-wrap">
          <svg className="presets-search-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
          </svg>
          <input
            type="search"
            id="presets-search-input"
            className="presets-search-input"
            placeholder="Search presets..."
            aria-label="Search presets by name"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="presets-search-clear"
              aria-label="Clear preset search"
              onClick={() => setSearchQuery('')}
            >
              ×
            </button>
          )}
        </div>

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
          <span>Save</span>
        </button>
      </div>

      {/* Category Chips Bar */}
      <div className="presets-categories-bar" role="tablist" aria-label="Preset categories">
        {PRESET_FILTER_CATEGORIES.map((category) => {
          const isSelected = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={isSelected ? 'preset-cat-chip is-active' : 'preset-cat-chip'}
              onClick={() => setSelectedCategory(category)}
            >
              {category === 'Favorites' && (
                <svg className="preset-cat-star" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
                </svg>
              )}
              <span>{category}</span>
            </button>
          );
        })}
      </div>

      {/* Preset Amount & Reset Controls */}
      <div className="presets-amount-box">
        <div className="presets-amount-head">
          <span className="presets-active-label">
            {activePresetObj ? `Active: ${activePresetObj.name}` : 'Tap a preset to apply'}
          </span>
          <button
            type="button"
            id="preset-reset-btn"
            className="btn btn-ghost btn-compact preset-reset-btn"
            disabled={disabled || !canResetPreset}
            onClick={onResetPreset}
          >
            Reset
          </button>
        </div>
        <SliderControl
          id="slider-presetAmount"
          label="Amount"
          value={presetAmount}
          defaultValue={100}
          min={0}
          max={100}
          step={1}
          disabled={disabled || !activePresetObj}
          displayValue={`${presetAmount}%`}
          onInput={onPresetAmountInput}
          onCommit={onPresetAmountCommit}
          onReset={() => {
            if (activePresetObj) {
              onPresetAmountInput(100);
              onPresetAmountCommit();
            }
          }}
        />
      </div>

      {/* Suggested for this photo (100% local pixel & tag analysis) */}
      <div
        className="presets-section-block presets-suggested-block"
        id="suggested-presets-section"
        data-tutorial="suggested-presets"
      >
        <div className="presets-section-header">
          <span className="presets-section-title">Suggested for this photo</span>
          {onRefreshSuggestions && (
            <button
              type="button"
              id="presets-refresh-suggestions-btn"
              className="btn btn-ghost btn-compact presets-refresh-btn"
              disabled={disabled}
              onClick={onRefreshSuggestions}
            >
              Refresh
            </button>
          )}
        </div>
        {!disabled && suggestedPresets.length > 0 ? (
          <div className="presets-strip presets-grid presets-suggested-grid" id="suggested-presets-strip" role="list">
            {suggestedPresets.map((match, idx) => (
              <PresetCard
                key={`sug-${match.preset.id}`}
                preset={match.preset}
                panelActive={active}
                isActive={isPresetCardActive(match.preset)}
                isFavorite={favoriteSet.has(match.preset.id)}
                disabled={disabled}
                grainSeed={editState.grainSeed}
                thumbCanvasSource={presetThumbSourceCanvas}
                thumbVersion={presetThumbVersion}
                previewRefEdge={previewRefEdge}
                badgeText={idx === 0 ? 'Best match' : undefined}
                onApply={() => onApplyPreset(match.preset)}
                onToggleFavorite={() => onToggleFavorite(match.preset.id)}
                onLongPressDelete={() => {}}
              />
            ))}
          </div>
        ) : (
          <p className="presets-empty-note">
            Open a photo to get local preset recommendations matched to lighting and scene.
          </p>
        )}
      </div>

      {/* Separate My Presets Section */}
      {showMyPresetsSection && (
        <div className="presets-section-block" id="my-presets-section">
          <div className="presets-section-header">
            <span className="presets-section-title">My Presets ({filteredUserPresets.length})</span>
            <span className="presets-hint">Long-press to delete</span>
          </div>
          {filteredUserPresets.length > 0 ? (
            <div className="presets-strip presets-grid" id="my-presets-strip" role="list">
              {!disabled &&
                filteredUserPresets.map((preset) => (
                  <PresetCard
                    key={preset.id}
                    preset={preset}
                    panelActive={active}
                    isActive={isPresetCardActive(preset)}
                    isFavorite={favoriteSet.has(preset.id)}
                    disabled={disabled}
                    grainSeed={editState.grainSeed}
                    thumbCanvasSource={presetThumbSourceCanvas}
                    thumbVersion={presetThumbVersion}
                    previewRefEdge={previewRefEdge}
                    onApply={() => onApplyPreset(preset)}
                    onToggleFavorite={() => onToggleFavorite(preset.id)}
                    onLongPressDelete={() => onDeleteCustomPreset(preset)}
                  />
                ))}
            </div>
          ) : (
            <p className="presets-empty-note">
              {selectedCategory === 'Favorites' && userPresets.length > 0
                ? 'No favorited custom presets match your filter.'
                : normalizedQuery
                  ? 'No saved presets match your search.'
                  : 'No custom presets yet. Adjust sliders and tap Save.'}
            </p>
          )}
        </div>
      )}

      {/* Built-in Presets Grid */}
      <div className="presets-section-block" id="builtin-presets-section">
        <div className="presets-section-header">
          <span className="presets-section-title">
            {selectedCategory === 'All'
              ? `Built-in Presets (${filteredBuiltinPresets.length})`
              : `${selectedCategory} (${filteredBuiltinPresets.length})`}
          </span>
        </div>

        {filteredBuiltinPresets.length > 0 ? (
          <div className="presets-strip presets-grid" id="presets-strip" role="list">
            {!disabled &&
              filteredBuiltinPresets.map((preset) => (
                <PresetCard
                  key={preset.id}
                  preset={preset}
                  panelActive={active}
                  isActive={isPresetCardActive(preset)}
                  isFavorite={favoriteSet.has(preset.id)}
                  disabled={disabled}
                  grainSeed={editState.grainSeed}
                  thumbCanvasSource={presetThumbSourceCanvas}
                  thumbVersion={presetThumbVersion}
                  previewRefEdge={previewRefEdge}
                  onApply={() => onApplyPreset(preset)}
                  onToggleFavorite={() => onToggleFavorite(preset.id)}
                  onLongPressDelete={() => {}}
                />
              ))}
          </div>
        ) : (
          <p className="presets-empty-note">
            {selectedCategory === 'Favorites'
              ? 'No favorite presets yet. Tap the star icon on any preset to save it here.'
              : 'No presets match your search.'}
          </p>
        )}
      </div>
    </section>
  );
};
