import React, { useEffect, useRef } from 'react';
import { SliderControl } from './SliderControl';
import { formatSliderReadout } from '../../engine/editState';
import type { GradingState, GradingZoneKey } from '../../types/editor';

interface GradingPanelProps {
  active: boolean;
  disabled: boolean;
  grading: GradingState;
  onWheelChange: (zone: GradingZoneKey, hue: number, sat: number) => void;
  onWheelCommit: (zone: GradingZoneKey) => void;
  onResetWheel: (zone: GradingZoneKey) => void;
  onLumInput: (zone: GradingZoneKey, lum: number) => void;
  onLumCommit: (zone: GradingZoneKey) => void;
  onLumReset: (zone: GradingZoneKey) => void;
  onGlobalInput: (prop: 'blending' | 'balance', val: number) => void;
  onGlobalCommit: (prop: 'blending' | 'balance') => void;
  onGlobalReset: (prop: 'blending' | 'balance') => void;
}

const ZONES: { key: GradingZoneKey; title: string }[] = [
  { key: 'shadows', title: 'Shadows' },
  { key: 'midtones', title: 'Midtones' },
  { key: 'highlights', title: 'Highlights' },
  { key: 'global', title: 'Global' },
];

function hslToRgb(hDeg: number, sNorm: number, lNorm: number): [number, number, number] {
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const hp = (((hDeg % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) {
    r1 = c;
    g1 = x;
  } else if (hp < 2) {
    r1 = x;
    g1 = c;
  } else if (hp < 3) {
    g1 = c;
    b1 = x;
  } else if (hp < 4) {
    g1 = x;
    b1 = c;
  } else if (hp < 5) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  const m = lNorm - c * 0.5;
  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

function buildWheelSpectrum(sizePx: number): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = sizePx;
  off.height = sizePx;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  const img = ctx.createImageData(sizePx, sizePx);
  const data = img.data;
  const half = sizePx * 0.5;
  const rMax = Math.max(1, half - 2);

  for (let y = 0; y < sizePx; y += 1) {
    const dy = y + 0.5 - half;
    for (let x = 0; x < sizePx; x += 1) {
      const dx = x + 0.5 - half;
      const dist = Math.hypot(dx, dy);
      const idx = (y * sizePx + x) * 4;
      if (dist > rMax + 1) {
        data[idx + 3] = 0;
        continue;
      }
      const normDist = Math.min(1, dist / rMax);
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle < 0) angle += 360;
      const [r, g, b] = hslToRgb(angle, normDist, 0.52);
      const edgeAlpha = dist > rMax ? Math.max(0, 1 - (dist - rMax)) : 1;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = Math.round(edgeAlpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return off;
}

const WheelCanvas: React.FC<{
  zone: GradingZoneKey;
  title: string;
  hue: number;
  sat: number;
  disabled: boolean;
  active: boolean;
  onChange: (hue: number, sat: number) => void;
  onCommit: () => void;
}> = ({ zone, title, hue, sat, disabled, active, onChange, onCommit }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spectrumCacheRef = useRef<{ size: number; canvas: HTMLCanvasElement } | null>(null);
  const draggingRef = useRef<boolean>(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cssSize = Math.max(88, Math.round(canvas.clientWidth || 112));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxSize = Math.round(cssSize * dpr);
    if (canvas.width !== pxSize || canvas.height !== pxSize) {
      canvas.width = pxSize;
      canvas.height = pxSize;
    }

    if (!spectrumCacheRef.current || spectrumCacheRef.current.size !== pxSize) {
      spectrumCacheRef.current = { size: pxSize, canvas: buildWheelSpectrum(pxSize) };
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pxSize, pxSize);
    ctx.drawImage(spectrumCacheRef.current.canvas, 0, 0);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const half = cssSize * 0.5;
    const radius = Math.max(10, half - 7);

    // Outer ring & center crosshair
    ctx.beginPath();
    ctx.arc(half, half, radius + 3, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(half, half, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fill();

    // Handle dot
    const rad = (hue * Math.PI) / 180;
    const dist = (Math.max(0, Math.min(100, sat)) / 100) * radius;
    const hx = half + Math.cos(rad) * dist;
    const hy = half + Math.sin(rad) * dist;

    if (sat > 0) {
      ctx.beginPath();
      ctx.moveTo(half, half);
      ctx.lineTo(hx, hy);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    const [hr, hg, hb] = hslToRgb(hue, Math.min(1, sat / 100), 0.55);
    ctx.beginPath();
    ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgb(${hr}, ${hg}, ${hb})`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.restore();
  }, [hue, sat, active]);

  const updateFromClient = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const halfW = rect.width * 0.5;
    const halfH = rect.height * 0.5;
    const radius = Math.max(10, Math.min(halfW, halfH) - 7);
    const dx = clientX - (rect.left + halfW);
    const dy = clientY - (rect.top + halfH);
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle < 0) angle += 360;
    const dist = Math.hypot(dx, dy);
    const nextSat = Math.max(0, Math.min(100, Math.round((dist / radius) * 100)));
    const nextHue = nextSat === 0 ? 0 : Math.round(angle) % 360;
    onChange(nextHue, nextSat);
  };

  return (
    <canvas
      ref={canvasRef}
      className={disabled ? 'grading-wheel-canvas is-disabled' : 'grading-wheel-canvas'}
      id={`grading-wheel-${zone}`}
      data-grading-wheel={zone}
      aria-label={`${title} color wheel`}
      onPointerDown={(e) => {
        if (disabled) return;
        e.preventDefault();
        draggingRef.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current || disabled) return;
        e.preventDefault();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (!draggingRef.current) return;
        draggingRef.current = false;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        onCommit();
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
    />
  );
};

export const GradingPanel: React.FC<GradingPanelProps> = ({
  active,
  disabled,
  grading,
  onWheelChange,
  onWheelCommit,
  onResetWheel,
  onLumInput,
  onLumCommit,
  onLumReset,
  onGlobalInput,
  onGlobalCommit,
  onGlobalReset,
}) => {
  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-grading"
      data-panel="grading"
      aria-label="Color grading wheels"
    >
      <div className="grading-controls">
        <div className="detail-section-header">
          <span className="detail-section-title">Color Wheels</span>
          <span className="detail-section-hint">Drag dot for hue &amp; sat</span>
        </div>

        <div className="grading-wheels-grid">
          {ZONES.map(({ key, title }) => {
            const w = grading[key];
            const isWheelModified = w.sat > 0 || w.lum !== 0;
            return (
              <div key={key} className="grading-wheel-card" data-grading-zone={key}>
                <div className="grading-card-header">
                  <div className="grading-card-titles">
                    <span className="grading-zone-title">{title}</span>
                    <span className="grading-zone-readout" id={`grading-readout-${key}`}>
                      {w.hue}° · {w.sat}%
                    </span>
                  </div>
                  <button
                    type="button"
                    className={
                      isWheelModified ? 'btn-wheel-reset is-modified' : 'btn-wheel-reset'
                    }
                    id={`grading-reset-${key}`}
                    data-grading-reset-wheel={key}
                    aria-label={`Reset ${title} color wheel`}
                    disabled={disabled || !isWheelModified}
                    onClick={() => onResetWheel(key)}
                  >
                    Reset
                  </button>
                </div>

                <div className="grading-wheel-wrap">
                  <WheelCanvas
                    zone={key}
                    title={title}
                    hue={w.hue}
                    sat={w.sat}
                    disabled={disabled}
                    active={active}
                    onChange={(hue, sat) => onWheelChange(key, hue, sat)}
                    onCommit={() => onWheelCommit(key)}
                  />
                </div>

                <SliderControl
                  id={`slider-grading-${key}-lum`}
                  label="Luminance"
                  value={w.lum}
                  min={-100}
                  max={100}
                  step={1}
                  disabled={disabled}
                  hasZeroTick
                  extraGroupClass="grading-lum-group"
                  extraInputClass="grading-lum-slider"
                  displayValue={formatSliderReadout('lum', w.lum)}
                  onInput={(v) => onLumInput(key, v)}
                  onCommit={() => onLumCommit(key)}
                  onReset={() => onLumReset(key)}
                />
              </div>
            );
          })}
        </div>

        <div className="detail-section-header">
          <span className="detail-section-title">Range Controls</span>
          <span className="detail-section-hint">Double-tap slider label to reset</span>
        </div>

        <div className="sliders-list">
          <SliderControl
            id="slider-grading-blending"
            label="Blending"
            value={grading.blending}
            defaultValue={50}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            extraInputClass="grading-global-slider"
            displayValue={formatSliderReadout('blending', grading.blending)}
            onInput={(v) => onGlobalInput('blending', v)}
            onCommit={() => onGlobalCommit('blending')}
            onReset={() => onGlobalReset('blending')}
          />
          <SliderControl
            id="slider-grading-balance"
            label="Balance"
            value={grading.balance}
            defaultValue={0}
            min={-100}
            max={100}
            step={1}
            disabled={disabled}
            hasZeroTick
            extraInputClass="grading-global-slider"
            displayValue={formatSliderReadout('balance', grading.balance)}
            onInput={(v) => onGlobalInput('balance', v)}
            onCommit={() => onGlobalCommit('balance')}
            onReset={() => onGlobalReset('balance')}
          />
        </div>
      </div>
    </section>
  );
};
