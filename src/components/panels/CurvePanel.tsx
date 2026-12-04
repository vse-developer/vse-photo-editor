import React, { useEffect, useRef } from 'react';
import { curveUtils } from '../../engine';
import type { CurveChannelKey, CurvePoint, CurveState } from '../../types/editor';

interface CurvePanelProps {
  active: boolean;
  disabled: boolean;
  curve: CurveState;
  activeChannel: CurveChannelKey;
  onSelectChannel: (ch: CurveChannelKey) => void;
  onResetChannel: () => void;
  onCurveChange: (channel: CurveChannelKey, points: CurvePoint[], commit: boolean) => void;
}

const CHANNELS: { key: CurveChannelKey; label: string; color: string; glow: string }[] = [
  { key: 'rgb', label: 'RGB', color: '#f1f5f9', glow: 'rgba(241,245,249,0.28)' },
  { key: 'red', label: 'Red', color: '#ef4444', glow: 'rgba(239,68,68,0.28)' },
  { key: 'green', label: 'Green', color: '#22c55e', glow: 'rgba(34,197,94,0.28)' },
  { key: 'blue', label: 'Blue', color: '#3b82f6', glow: 'rgba(59,130,246,0.28)' },
];

const CURVE_PAD = 12;
const MAX_POINTS = 8;
const MIN_GAP = 0.025;
const HIT_RADIUS = 28;
const LINE_HIT_RADIUS = 32;
const DELETE_MARGIN = 18;

export const CurvePanel: React.FC<CurvePanelProps> = ({
  active,
  disabled,
  curve,
  activeChannel,
  onSelectChannel,
  onResetChannel,
  onCurveChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    pointIndex: number;
    removed: boolean;
    didMove: boolean;
    startX: number;
    startY: number;
  } | null>(null);
  const lastTapRef = useRef<{ time: number; index: number }>({ time: 0, index: -1 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cssW = Math.max(160, Math.round(canvas.clientWidth || 260));
    const cssH = Math.max(120, Math.round(canvas.clientHeight || 180));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }

    const innerW = Math.max(10, cssW - CURVE_PAD * 2);
    const innerH = Math.max(10, cssH - CURVE_PAD * 2);
    const toPx = (u: number, v: number) => ({
      x: CURVE_PAD + u * innerW,
      y: CURVE_PAD + (1 - v) * innerH,
    });

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Background & grid
    ctx.fillStyle = '#0d0f13';
    ctx.fillRect(0, 0, cssW, cssH);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const gx = CURVE_PAD + (innerW * i) / 4;
      const gy = CURVE_PAD + (innerH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(gx, CURVE_PAD);
      ctx.lineTo(gx, CURVE_PAD + innerH);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(CURVE_PAD, gy);
      ctx.lineTo(CURVE_PAD + innerW, gy);
      ctx.stroke();
    }

    // Diagonal baseline
    ctx.beginPath();
    ctx.moveTo(CURVE_PAD, CURVE_PAD + innerH);
    ctx.lineTo(CURVE_PAD + innerW, CURVE_PAD);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw inactive edited channels softly
    CHANNELS.forEach((ch) => {
      if (ch.key === activeChannel) return;
      const pts = curve[ch.key];
      if (!pts || curveUtils.isChannelCurveIdentity(pts)) return;
      const ev = curveUtils.createMonotoneSplineEvaluator(pts);
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      const steps = 64;
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const v = ev(u);
        const p = toPx(u, v);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = ch.color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    });

    // Draw active channel spline
    const activeMeta = CHANNELS.find((c) => c.key === activeChannel) || CHANNELS[0];
    const activePts = curve[activeChannel] || curveUtils.createDefaultChannelCurve();
    const evalFn = curveUtils.createMonotoneSplineEvaluator(activePts);

    ctx.beginPath();
    const steps = 80;
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const v = evalFn(u);
      const p = toPx(u, v);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = activeMeta.glow;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = activeMeta.color;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Control points
    activePts.forEach((pt, idx) => {
      const p = toPx(pt.x, pt.y);
      const isActiveDrag = dragRef.current && dragRef.current.pointIndex === idx && !dragRef.current.removed;
      ctx.beginPath();
      ctx.arc(p.x, p.y, isActiveDrag ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#0d0f13';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = activeMeta.color;
      ctx.stroke();
    });

    ctx.restore();
  }, [curve, activeChannel, active]);

  const getLocalCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const innerW = Math.max(10, rect.width - CURVE_PAD * 2);
    const innerH = Math.max(10, rect.height - CURVE_PAD * 2);
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const u = (lx - CURVE_PAD) / innerW;
    const v = 1 - (ly - CURVE_PAD) / innerH;
    return { lx, ly, rect, innerW, innerH, u, v };
  };

  const isIdentity = curveUtils.isChannelCurveIdentity(curve[activeChannel]);

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-curve"
      data-panel="curve"
      aria-label="Tone curve adjustments"
    >
      <div className="curve-controls">
        <div className="curve-header-row">
          <div className="curve-channels" role="radiogroup" aria-label="Select tone curve channel">
            {CHANNELS.map((ch) => {
              const isSelected = ch.key === activeChannel;
              const hasEdits = !curveUtils.isChannelCurveIdentity(curve[ch.key]);
              const classes = [
                'curve-channel-btn',
                isSelected ? 'is-active' : '',
                hasEdits ? 'has-edits' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <button
                  key={ch.key}
                  type="button"
                  className={classes}
                  data-curve-channel={ch.key}
                  role="radio"
                  aria-checked={isSelected}
                  disabled={disabled}
                  onClick={() => onSelectChannel(ch.key)}
                >
                  {ch.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            id="reset-curve-btn"
            className="btn btn-secondary btn-reset-curve"
            disabled={disabled || isIdentity}
            aria-label="Reset current channel curve"
            onClick={onResetChannel}
          >
            Reset curve
          </button>
        </div>

        <div className="curve-graph-wrap" id="curve-graph-wrap">
          <canvas
            ref={canvasRef}
            id="curve-canvas"
            className="curve-canvas"
            aria-label="Tone curve graph. Tap line to add a point, drag to bend, drag off graph or double-tap point to remove."
            onPointerDown={(e) => {
              if (disabled) return;
              const coords = getLocalCoords(e.clientX, e.clientY);
              if (!coords) return;
              const pts = [...(curve[activeChannel] || curveUtils.createDefaultChannelCurve())];

              // Hit existing point
              let hitIndex = -1;
              let bestDist = HIT_RADIUS;
              pts.forEach((pt, idx) => {
                const px = CURVE_PAD + pt.x * coords.innerW;
                const py = CURVE_PAD + (1 - pt.y) * coords.innerH;
                const d = Math.hypot(coords.lx - px, coords.ly - py);
                if (d < bestDist) {
                  bestDist = d;
                  hitIndex = idx;
                }
              });

              if (hitIndex !== -1) {
                const now = Date.now();
                const isInterior = hitIndex > 0 && hitIndex < pts.length - 1;
                if (
                  isInterior &&
                  lastTapRef.current.index === hitIndex &&
                  now - lastTapRef.current.time < 320
                ) {
                  pts.splice(hitIndex, 1);
                  lastTapRef.current = { time: 0, index: -1 };
                  onCurveChange(activeChannel, curveUtils.normalizeCurvePoints(pts), true);
                  return;
                }
                lastTapRef.current = { time: now, index: hitIndex };
                dragRef.current = {
                  pointerId: e.pointerId,
                  pointIndex: hitIndex,
                  removed: false,
                  didMove: false,
                  startX: coords.lx,
                  startY: coords.ly,
                };
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                return;
              }

              // Hit spline curve line to add new point
              if (pts.length < MAX_POINTS) {
                const clampU = Math.max(0.01, Math.min(0.99, coords.u));
                const evalFn = curveUtils.createMonotoneSplineEvaluator(pts);
                const curveY = evalFn(clampU);
                const curvePy = CURVE_PAD + (1 - curveY) * coords.innerH;
                if (Math.abs(coords.ly - curvePy) <= LINE_HIT_RADIUS) {
                  const tooClose = pts.some((p) => Math.abs(p.x - clampU) < MIN_GAP);
                  if (!tooClose) {
                    const clampV = Math.max(0, Math.min(1, coords.v));
                    const nextPts = curveUtils.normalizeCurvePoints([
                      ...pts,
                      { x: clampU, y: clampV },
                    ]);
                    const newIdx = nextPts.findIndex(
                      (p) => Math.abs(p.x - clampU) < 0.005
                    );
                    onCurveChange(activeChannel, nextPts, false);
                    dragRef.current = {
                      pointerId: e.pointerId,
                      pointIndex: newIdx !== -1 ? newIdx : 1,
                      removed: false,
                      didMove: true,
                      startX: coords.lx,
                      startY: coords.ly,
                    };
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                  }
                }
              }
            }}
            onPointerMove={(e) => {
              const drag = dragRef.current;
              if (!drag || drag.pointerId !== e.pointerId || drag.removed) return;
              const coords = getLocalCoords(e.clientX, e.clientY);
              if (!coords) return;
              if (Math.hypot(coords.lx - drag.startX, coords.ly - drag.startY) > 3) {
                drag.didMove = true;
              }

              const pts = [...(curve[activeChannel] || curveUtils.createDefaultChannelCurve())];
              const idx = drag.pointIndex;
              if (idx < 0 || idx >= pts.length) return;
              const isInterior = idx > 0 && idx < pts.length - 1;

              if (
                isInterior &&
                (coords.lx < -DELETE_MARGIN ||
                  coords.lx > coords.rect.width + DELETE_MARGIN ||
                  coords.ly < -DELETE_MARGIN ||
                  coords.ly > coords.rect.height + DELETE_MARGIN)
              ) {
                pts.splice(idx, 1);
                drag.removed = true;
                onCurveChange(activeChannel, curveUtils.normalizeCurvePoints(pts), true);
                return;
              }

              const prevX = idx > 0 ? pts[idx - 1].x + MIN_GAP : 0;
              const nextX = idx < pts.length - 1 ? pts[idx + 1].x - MIN_GAP : 1;
              const clampedX =
                idx === 0 || idx === pts.length - 1
                  ? Math.max(0, Math.min(1, coords.u))
                  : Math.max(prevX, Math.min(nextX, coords.u));
              const finalX =
                idx === 0
                  ? Math.min(pts[1].x - MIN_GAP, Math.max(0, clampedX))
                  : idx === pts.length - 1
                    ? Math.max(pts[pts.length - 2].x + MIN_GAP, Math.min(1, clampedX))
                    : clampedX;
              const finalY = Math.max(0, Math.min(1, coords.v));
              pts[idx] = { x: finalX, y: finalY };
              onCurveChange(activeChannel, curveUtils.normalizeCurvePoints(pts), false);
            }}
            onPointerUp={(e) => {
              const drag = dragRef.current;
              if (!drag || drag.pointerId !== e.pointerId) return;
              dragRef.current = null;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              if (!drag.removed && drag.didMove) {
                onCurveChange(
                  activeChannel,
                  curve[activeChannel] || curveUtils.createDefaultChannelCurve(),
                  true
                );
              }
            }}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
          />
        </div>

        <span className="curve-hint">Tap line to add • Drag off or double-tap point to remove</span>
      </div>
    </section>
  );
};
