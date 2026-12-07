import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TUTORIAL_STEPS } from '../../engine/tutorialData';

interface SpotlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
  isLargeStage: boolean;
}

interface CardPosition {
  left: number;
  top: number;
  width: number;
  centered: boolean;
}

interface TutorialOverlayProps {
  open: boolean;
  stepIndex: number;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
  onFinish: () => void;
}

const VIEWPORT_MARGIN = 12;
const SPOTLIGHT_PAD = 6;
const CARD_GAP = 14;

/**
 * Finds the best currently visible DOM element matching `[data-tutorial="..."]`.
 * Clamps the returned rect to any scrollable panel/modal ancestor so the spotlight
 * never bleeds outside a scrolled container or off-screen.
 */
function resolveVisibleTargetRect(
  targetKey: string | null,
  fallbackKey?: string
): SpotlightRect | null {
  if (!targetKey || typeof document === 'undefined') return null;

  const findVisible = (key: string): HTMLElement | null => {
    const nodes = document.querySelectorAll<HTMLElement>(`[data-tutorial="${key}"]`);
    for (let i = 0; i < nodes.length; i += 1) {
      const el = nodes[i];
      if (
        el.closest('.is-hidden') ||
        (el.offsetParent === null && getComputedStyle(el).position !== 'fixed')
      ) {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width >= 6 && r.height >= 6) {
        return el;
      }
    }
    return null;
  };

  const targetEl = findVisible(targetKey) || (fallbackKey ? findVisible(fallbackKey) : null);
  if (!targetEl) return null;

  const raw = targetEl.getBoundingClientRect();
  let left = raw.left;
  let top = raw.top;
  let right = raw.right;
  let bottom = raw.bottom;

  // Clamp spotlight against scrollable ancestors (panel-viewport, desktop scroll, settings modal)
  let parent = targetEl.parentElement;
  while (parent && parent !== document.body) {
    const cls = parent.className || '';
    if (
      typeof cls === 'string' &&
      (cls.includes('panel-viewport') ||
        cls.includes('desktop-panel-scroll') ||
        cls.includes('settings-card') ||
        cls.includes('library-stage'))
    ) {
      const pr = parent.getBoundingClientRect();
      left = Math.max(left, pr.left + 2);
      top = Math.max(top, pr.top + 2);
      right = Math.min(right, pr.right - 2);
      bottom = Math.min(bottom, pr.bottom - 2);
    }
    parent = parent.parentElement;
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const isStage = targetKey === 'preview';
  const pad = isStage ? -4 : SPOTLIGHT_PAD;

  left = Math.max(4, left - pad);
  top = Math.max(4, top - pad);
  right = Math.min(vw - 4, right + pad);
  bottom = Math.min(vh - 4, bottom + pad);

  const width = Math.max(24, right - left);
  const height = Math.max(24, bottom - top);

  return {
    left,
    top,
    width,
    height,
    isLargeStage: width > vw * 0.6 && height > vh * 0.45,
  };
}

/**
 * Computes a viewport-safe tooltip card position that avoids covering small/medium
 * highlighted elements and strictly clamps within screen edges on phones and desktops.
 */
function computeCardPosition(
  spotlight: SpotlightRect | null,
  cardWidthMeasured: number,
  cardHeightMeasured: number
): CardPosition {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardW = Math.min(360, vw - VIEWPORT_MARGIN * 2);
  const effectiveW = Math.min(cardW, Math.max(260, cardWidthMeasured || cardW));
  const cardH = Math.max(150, Math.min(cardHeightMeasured || 220, vh - VIEWPORT_MARGIN * 2));

  const clampLeft = (x: number) =>
    Math.max(VIEWPORT_MARGIN, Math.min(vw - effectiveW - VIEWPORT_MARGIN, x));
  const clampTop = (y: number) =>
    Math.max(VIEWPORT_MARGIN, Math.min(vh - cardH - VIEWPORT_MARGIN, y));

  if (!spotlight) {
    return {
      left: Math.round((vw - effectiveW) / 2),
      top: Math.round(clampTop((vh - cardH) / 2)),
      width: cardW,
      centered: true,
    };
  }

  // If spotlight covers most of the screen (e.g. Preview Stage), dock neatly near bottom inside viewport
  if (spotlight.isLargeStage) {
    const centerX = spotlight.left + spotlight.width / 2 - effectiveW / 2;
    const preferBottomY = vh - cardH - VIEWPORT_MARGIN - 54;
    return {
      left: Math.round(clampLeft(centerX)),
      top: Math.round(clampTop(preferBottomY)),
      width: cardW,
      centered: false,
    };
  }

  const sRight = spotlight.left + spotlight.width;
  const sBottom = spotlight.top + spotlight.height;
  const spaceAbove = spotlight.top - VIEWPORT_MARGIN;
  const spaceBelow = vh - sBottom - VIEWPORT_MARGIN;
  const spaceLeft = spotlight.left - VIEWPORT_MARGIN;
  const spaceRight = vw - sRight - VIEWPORT_MARGIN;

  const alignedCenterX = spotlight.left + spotlight.width / 2 - effectiveW / 2;
  const alignedMidY = spotlight.top + spotlight.height / 2 - cardH / 2;

  // Prefer placing below or above on phones / top-bars, or to the side on desktop side panels
  if (spaceBelow >= cardH + CARD_GAP) {
    return {
      left: Math.round(clampLeft(alignedCenterX)),
      top: Math.round(clampTop(sBottom + CARD_GAP)),
      width: cardW,
      centered: false,
    };
  }

  if (spaceAbove >= cardH + CARD_GAP) {
    return {
      left: Math.round(clampLeft(alignedCenterX)),
      top: Math.round(clampTop(spotlight.top - cardH - CARD_GAP)),
      width: cardW,
      centered: false,
    };
  }

  if (spaceLeft >= effectiveW + CARD_GAP) {
    return {
      left: Math.round(clampLeft(spotlight.left - effectiveW - CARD_GAP)),
      top: Math.round(clampTop(alignedMidY)),
      width: cardW,
      centered: false,
    };
  }

  if (spaceRight >= effectiveW + CARD_GAP) {
    return {
      left: Math.round(clampLeft(sRight + CARD_GAP)),
      top: Math.round(clampTop(alignedMidY)),
      width: cardW,
      centered: false,
    };
  }

  // Tight viewport fallback: pick side (above vs below) with larger space and clamp inside screen
  const topCandidate =
    spaceBelow >= spaceAbove
      ? sBottom + 8
      : Math.max(VIEWPORT_MARGIN, spotlight.top - cardH - 8);

  return {
    left: Math.round(clampLeft(alignedCenterX)),
    top: Math.round(clampTop(topCandidate)),
    width: cardW,
    centered: false,
  };
}

/**
 * Interactive spotlight walkthrough overlay using VSE DEVELOPER brand palette:
 * Navy #14213D, Cream #F7F5F0, Amber #F5A623, Teal #2EC4B6, Coral #FF6B5B.
 */
export const TutorialOverlay: React.FC<TutorialOverlayProps> = ({
  open,
  stepIndex,
  onBack,
  onNext,
  onSkip,
  onFinish,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);
  const [cardPos, setCardPos] = useState<CardPosition>({
    left: 12,
    top: 100,
    width: 340,
    centered: true,
  });

  const safeIndex = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, stepIndex));
  const step = TUTORIAL_STEPS[safeIndex];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === TUTORIAL_STEPS.length - 1;

  const measureAndPosition = useCallback(() => {
    if (!open) return;
    const rect = resolveVisibleTargetRect(step.target, step.fallbackTarget);
    setSpotlight(rect);
    const cardEl = cardRef.current;
    const cw = cardEl ? cardEl.offsetWidth : Math.min(360, window.innerWidth - 24);
    const ch = cardEl ? cardEl.offsetHeight : 210;
    setCardPos(computeCardPosition(rect, cw, ch));
  }, [open, step.fallbackTarget, step.target]);

  // Measure on step change + re-measure after CSS drawer/scroll transitions settle
  useLayoutEffect(() => {
    if (!open) return;
    measureAndPosition();
    const rafId = requestAnimationFrame(measureAndPosition);
    const t1 = window.setTimeout(measureAndPosition, 90);
    const t2 = window.setTimeout(measureAndPosition, 240);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [open, safeIndex, measureAndPosition]);

  // Follow resizes, orientation changes, and scroll events continuously while open
  useEffect(() => {
    if (!open) return;
    const onUpdate = () => measureAndPosition();
    window.addEventListener('resize', onUpdate);
    window.addEventListener('orientationchange', onUpdate);
    document.addEventListener('scroll', onUpdate, true);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onUpdate);
      ro.observe(document.body);
      if (cardRef.current) ro.observe(cardRef.current);
    }

    return () => {
      window.removeEventListener('resize', onUpdate);
      window.removeEventListener('orientationchange', onUpdate);
      document.removeEventListener('scroll', onUpdate, true);
      ro?.disconnect();
    };
  }, [open, measureAndPosition]);

  // Keyboard navigation: Escape skips, ArrowLeft goes Back, ArrowRight advances/finishes
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onSkip();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isLast) onFinish();
        else onNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (!isFirst) onBack();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, isFirst, isLast, onBack, onNext, onSkip, onFinish]);

  if (!open) return null;

  const progressPct = Math.round(((safeIndex + 1) / TUTORIAL_STEPS.length) * 100);

  return (
    <div
      className="tutorial-overlay"
      id="tutorial-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-step-title"
      aria-describedby="tutorial-step-body"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Dimming backdrop or amber spotlight ring cutout */}
      {spotlight ? (
        <div
          className="tutorial-spotlight-ring"
          aria-hidden="true"
          style={{
            left: `${spotlight.left}px`,
            top: `${spotlight.top}px`,
            width: `${spotlight.width}px`,
            height: `${spotlight.height}px`,
          }}
        />
      ) : (
        <div className="tutorial-backdrop-dim" aria-hidden="true" />
      )}

      {/* Brand-styled Tooltip Card */}
      <div
        ref={cardRef}
        className={cardPos.centered ? 'tutorial-card is-centered' : 'tutorial-card'}
        style={{
          left: `${cardPos.left}px`,
          top: `${cardPos.top}px`,
          width: `${cardPos.width}px`,
        }}
      >
        <div className="tutorial-card-top">
          <span className="tutorial-step-counter" aria-label={`Step ${safeIndex + 1} of ${TUTORIAL_STEPS.length}`}>
            {safeIndex + 1} / {TUTORIAL_STEPS.length}
          </span>
          <button
            type="button"
            id="tutorial-skip-btn"
            className="tutorial-skip-btn"
            onClick={onSkip}
          >
            Skip
          </button>
        </div>

        <div className="tutorial-progress-track" aria-hidden="true">
          <div className="tutorial-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <h3 className="tutorial-card-title" id="tutorial-step-title">
          {step.title}
        </h3>
        <p className="tutorial-card-body" id="tutorial-step-body">
          {step.body}
        </p>

        {step.thankYou && (
          <div className="tutorial-thankyou-banner" role="note">
            {step.thankYou}
          </div>
        )}

        <div className="tutorial-card-actions">
          <button
            type="button"
            id="tutorial-back-btn"
            className="tutorial-btn tutorial-btn-back"
            disabled={isFirst}
            onClick={onBack}
          >
            Back
          </button>

          {isLast ? (
            <button
              type="button"
              id="tutorial-finish-btn"
              className="tutorial-btn tutorial-btn-finish"
              onClick={onFinish}
            >
              Finish
            </button>
          ) : (
            <button
              type="button"
              id="tutorial-next-btn"
              className="tutorial-btn tutorial-btn-next"
              onClick={onNext}
            >
              Next
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
