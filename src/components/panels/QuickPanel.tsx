import React, { useEffect, useRef, useState } from 'react';
import { VseAdjustmentEngine } from '../../engine';
import type { PixelSampleBuffer } from '../../engine/autoTone';
import {
  blendQuickActionState,
  computeQuickActionTargetState,
  DEFAULT_QUICK_INTENSITY,
  QUICK_ACTIONS,
  type QuickActionDef,
  type QuickActionId,
} from '../../engine/quickActions';
import { createDefaultEditState } from '../../engine/editState';
import type { VseAdjustmentEngineInstance } from '../../engine/shaderEngine.d';
import type { EditState } from '../../types/editor';
import { SliderControl } from './SliderControl';

let sharedQuickThumbEngine: VseAdjustmentEngineInstance | null = null;
function getQuickThumbEngine(): VseAdjustmentEngineInstance | null {
  if (!sharedQuickThumbEngine && typeof VseAdjustmentEngine === 'function') {
    sharedQuickThumbEngine = new VseAdjustmentEngine();
  }
  return sharedQuickThumbEngine;
}

// Thumbnail bitmap cache cleared automatically when active photo version changes
let cachedQuickThumbVersion = -1;
const cachedQuickThumbCanvases = new Map<string, HTMLCanvasElement>();

function getQuickThumbCacheKey(thumbVersion: number, actionId: QuickActionId): string {
  return `${thumbVersion}:${actionId}`;
}

function getCachedQuickThumb(
  thumbVersion: number,
  actionId: QuickActionId
): HTMLCanvasElement | null {
  if (cachedQuickThumbVersion !== thumbVersion) {
    cachedQuickThumbCanvases.clear();
    cachedQuickThumbVersion = thumbVersion;
    return null;
  }
  return cachedQuickThumbCanvases.get(getQuickThumbCacheKey(thumbVersion, actionId)) || null;
}

function setCachedQuickThumb(
  thumbVersion: number,
  actionId: QuickActionId,
  canvas: HTMLCanvasElement
): void {
  if (cachedQuickThumbVersion !== thumbVersion) {
    cachedQuickThumbCanvases.clear();
    cachedQuickThumbVersion = thumbVersion;
  }
  cachedQuickThumbCanvases.set(getQuickThumbCacheKey(thumbVersion, actionId), canvas);
}

// Coalesced RAF queue so lazy thumbnail generation stays fast on phones (max 2 cards per frame)
interface QuickThumbTask {
  id: string;
  run: () => void;
}
const pendingQuickThumbQueue: QuickThumbTask[] = [];
let quickQueueRafId: number | null = null;

function flushQuickThumbQueue(): void {
  quickQueueRafId = null;
  let processed = 0;
  while (pendingQuickThumbQueue.length > 0 && processed < 2) {
    const task = pendingQuickThumbQueue.shift();
    if (task) {
      task.run();
      processed += 1;
    }
  }
  if (pendingQuickThumbQueue.length > 0) {
    quickQueueRafId = window.requestAnimationFrame(flushQuickThumbQueue);
  }
}

function enqueueQuickThumbRender(id: string, run: () => void): () => void {
  for (let i = pendingQuickThumbQueue.length - 1; i >= 0; i -= 1) {
    if (pendingQuickThumbQueue[i].id === id) {
      pendingQuickThumbQueue.splice(i, 1);
    }
  }
  pendingQuickThumbQueue.push({ id, run });
  if (quickQueueRafId === null) {
    quickQueueRafId = window.requestAnimationFrame(flushQuickThumbQueue);
  }
  return () => {
    for (let i = pendingQuickThumbQueue.length - 1; i >= 0; i -= 1) {
      if (pendingQuickThumbQueue[i].id === id) {
        pendingQuickThumbQueue.splice(i, 1);
      }
    }
  };
}

interface QuickPanelProps {
  active: boolean;
  disabled: boolean;
  activeActionId: QuickActionId | null;
  intensity: number;
  canRevert: boolean;
  grainSeed: number;
  thumbSourceCanvas: HTMLCanvasElement | null;
  thumbVersion: number;
  previewRefEdge: number;
  onApplyAction: (actionId: QuickActionId) => void;
  onIntensityInput: (val: number) => void;
  onIntensityCommit: () => void;
  onRevert: () => void;
}

interface QuickActionCardProps {
  action: QuickActionDef;
  panelActive: boolean;
  isActive: boolean;
  disabled: boolean;
  grainSeed: number;
  thumbSourceCanvas: HTMLCanvasElement | null;
  thumbVersion: number;
  previewRefEdge: number;
  sampleBuffer: PixelSampleBuffer | null;
  onApply: () => void;
}

const QuickActionCard: React.FC<QuickActionCardProps> = ({
  action,
  panelActive,
  isActive,
  disabled,
  grainSeed,
  thumbSourceCanvas,
  thumbVersion,
  previewRefEdge,
  sampleBuffer,
  onApply,
}) => {
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [inView, setInView] = useState(false);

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

  useEffect(() => {
    if (!panelActive || !inView) return;
    const canvas = canvasRef.current;
    if (
      !canvas ||
      !thumbSourceCanvas ||
      thumbSourceCanvas.width <= 1 ||
      thumbSourceCanvas.height <= 1
    ) {
      return;
    }

    const tw = thumbSourceCanvas.width;
    const th = thumbSourceCanvas.height;
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }

    const paintFromBitmap = (srcCanvas: HTMLCanvasElement) => {
      const target = canvasRef.current;
      if (!target) return;
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, tw, th);
        ctx.drawImage(srcCanvas, 0, 0, tw, th);
      }
    };

    const cached = getCachedQuickThumb(thumbVersion, action.id);
    if (cached && cached.width === tw && cached.height === th) {
      paintFromBitmap(cached);
      return;
    }

    return enqueueQuickThumbRender(`quick:${action.id}`, () => {
      const stillCached = getCachedQuickThumb(thumbVersion, action.id);
      if (stillCached && stillCached.width === tw && stillCached.height === th) {
        paintFromBitmap(stillCached);
        return;
      }

      const engine = getQuickThumbEngine();
      if (!engine || !thumbSourceCanvas) return;

      const radiusScale = Math.max(0.08, Math.max(tw, th) / Math.max(1, previewRefEdge));
      const baseNeutral: EditState = {
        ...createDefaultEditState(),
        grainSeed: grainSeed || 1,
      };
      const targetState = computeQuickActionTargetState(baseNeutral, action.id, sampleBuffer);
      const previewState = blendQuickActionState(
        baseNeutral,
        targetState,
        DEFAULT_QUICK_INTENSITY,
        action.id
      );

      const processed = engine.process(thumbSourceCanvas, tw, th, previewState, {
        detailRadiusScale: radiusScale,
      });

      const cacheCanvas = document.createElement('canvas');
      cacheCanvas.width = tw;
      cacheCanvas.height = th;
      const cacheCtx = cacheCanvas.getContext('2d');
      if (cacheCtx) {
        cacheCtx.drawImage(processed, 0, 0, tw, th);
        setCachedQuickThumb(thumbVersion, action.id, cacheCanvas);
        paintFromBitmap(cacheCanvas);
      }
    });
  }, [
    panelActive,
    inView,
    action.id,
    grainSeed,
    thumbSourceCanvas,
    thumbVersion,
    previewRefEdge,
    sampleBuffer,
  ]);

  return (
    <button
      ref={cardRef}
      type="button"
      className={isActive ? 'quick-action-card is-active' : 'quick-action-card'}
      data-quick-action={action.id}
      disabled={disabled}
      aria-pressed={isActive}
      aria-label={`Apply ${action.name}`}
      title={action.shortDesc}
      onClick={onApply}
    >
      <div className="quick-thumb-wrap">
        <canvas ref={canvasRef} className="quick-thumb-canvas" />
        {action.id === 'auto_enhance' && (
          <span className="quick-smart-badge" aria-hidden="true">
            Auto
          </span>
        )}
      </div>
      <span className="quick-action-name">{action.name}</span>
      <span className="quick-action-desc">{action.shortDesc}</span>
    </button>
  );
};

export const QuickPanel: React.FC<QuickPanelProps> = ({
  active,
  disabled,
  activeActionId,
  intensity,
  canRevert,
  grainSeed,
  thumbSourceCanvas,
  thumbVersion,
  previewRefEdge,
  onApplyAction,
  onIntensityInput,
  onIntensityCommit,
  onRevert,
}) => {
  // Build reusable downscaled sample buffer whenever photo changes for Auto Enhance thumb
  const [sampleBuffer, setSampleBuffer] = useState<PixelSampleBuffer | null>(null);

  useEffect(() => {
    if (!thumbSourceCanvas || thumbSourceCanvas.width <= 1 || thumbSourceCanvas.height <= 1) {
      setSampleBuffer(null);
      return;
    }
    try {
      const ctx = thumbSourceCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      const data = ctx.getImageData(0, 0, thumbSourceCanvas.width, thumbSourceCanvas.height);
      setSampleBuffer({
        width: thumbSourceCanvas.width,
        height: thumbSourceCanvas.height,
        data: data.data,
      });
    } catch {
      setSampleBuffer(null);
    }
  }, [thumbSourceCanvas, thumbVersion]);

  const activeDef = activeActionId ? QUICK_ACTIONS.find((a) => a.id === activeActionId) : null;

  return (
    <section
      className={active ? 'tab-panel quick-panel' : 'tab-panel quick-panel is-hidden'}
      id="panel-quick"
      data-panel="quick"
      data-tutorial="quick-actions"
      aria-label="Quick Actions"
    >
      <div className="quick-header-box">
        <div className="quick-header-top">
          <span className="quick-active-status">
            {activeDef ? `Active: ${activeDef.name}` : 'One-tap instant looks'}
          </span>
          <button
            type="button"
            id="quick-revert-btn"
            className="btn btn-ghost btn-compact quick-revert-btn"
            disabled={disabled || !canRevert}
            onClick={onRevert}
          >
            Revert
          </button>
        </div>

        <SliderControl
          id="slider-quick-intensity"
          label="Intensity"
          value={intensity}
          defaultValue={DEFAULT_QUICK_INTENSITY}
          min={0}
          max={100}
          step={1}
          disabled={disabled}
          displayValue={`${intensity}%`}
          onInput={onIntensityInput}
          onCommit={onIntensityCommit}
          onReset={() => {
            onIntensityInput(DEFAULT_QUICK_INTENSITY);
            onIntensityCommit();
          }}
        />
      </div>

      <div className="quick-actions-grid" id="quick-actions-grid" role="list">
        {!disabled &&
          QUICK_ACTIONS.map((action) => (
            <QuickActionCard
              key={action.id}
              action={action}
              panelActive={active}
              isActive={activeActionId === action.id}
              disabled={disabled}
              grainSeed={grainSeed}
              thumbSourceCanvas={thumbSourceCanvas}
              thumbVersion={thumbVersion}
              previewRefEdge={previewRefEdge}
              sampleBuffer={sampleBuffer}
              onApply={() => onApplyAction(action.id)}
            />
          ))}
      </div>
    </section>
  );
};
