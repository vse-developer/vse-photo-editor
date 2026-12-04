import React from 'react';

interface HistogramDockProps {
  visible: boolean;
  collapsed: boolean;
  hasPhoto: boolean;
  histogramCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  hasShadowClipping: boolean;
  hasHighlightClipping: boolean;
  showShadowClipping: boolean;
  showHighlightClipping: boolean;
  onToggleCollapse: () => void;
  onToggleShadowClipping: () => void;
  onToggleHighlightClipping: () => void;
}

export const HistogramDock: React.FC<HistogramDockProps> = ({
  visible,
  collapsed,
  hasPhoto,
  histogramCanvasRef,
  hasShadowClipping,
  hasHighlightClipping,
  showShadowClipping,
  showHighlightClipping,
  onToggleCollapse,
  onToggleShadowClipping,
  onToggleHighlightClipping,
}) => {
  const dockClasses = [
    'histogram-dock',
    visible ? '' : 'is-hidden',
    collapsed ? 'is-collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={dockClasses} id="histogram-dock">
      <button
        type="button"
        id="histogram-toggle-btn"
        className="histogram-header-btn"
        aria-expanded={visible && !collapsed}
        aria-controls="histogram-body"
        aria-label="Collapse or expand histogram"
        onClick={onToggleCollapse}
      >
        <span className="histogram-header-left">
          <span className="histogram-label">Histogram</span>
          <span className="histogram-clip-pills" aria-hidden="true">
            <span
              className={
                !hasShadowClipping && !showShadowClipping
                  ? 'histogram-mini-dot histogram-mini-shadow is-hidden'
                  : 'histogram-mini-dot histogram-mini-shadow'
              }
              id="hist-mini-shadow-dot"
              title="Shadows clipped"
            />
            <span
              className={
                !hasHighlightClipping && !showHighlightClipping
                  ? 'histogram-mini-dot histogram-mini-highlight is-hidden'
                  : 'histogram-mini-dot histogram-mini-highlight'
              }
              id="hist-mini-highlight-dot"
              title="Highlights clipped"
            />
          </span>
        </span>
        <svg className="histogram-chevron" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
        </svg>
      </button>

      <div className="histogram-body" id="histogram-body">
        <div className="histogram-graph-box" id="histogram-graph-box">
          <canvas
            ref={histogramCanvasRef}
            id="histogram-canvas"
            className="histogram-canvas"
            aria-label="RGB and luminance histogram graph"
            onClick={onToggleCollapse}
          />

          <button
            type="button"
            id="hist-shadow-clip-btn"
            className={[
              'hist-clip-btn hist-clip-shadow',
              hasShadowClipping ? 'has-clipped' : '',
              showShadowClipping ? 'is-active' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-pressed={showShadowClipping}
            aria-label="Toggle shadow clipping overlay on photo"
            title="Shadow clipping warning (tap to show/hide blue clipped shadows)"
            disabled={!hasPhoto}
            onClick={(e) => {
              e.stopPropagation();
              onToggleShadowClipping();
            }}
          >
            <svg className="hist-clip-triangle" viewBox="0 0 16 16" aria-hidden="true">
              <polygon points="8,2 14,13 2,13" />
            </svg>
          </button>

          <button
            type="button"
            id="hist-highlight-clip-btn"
            className={[
              'hist-clip-btn hist-clip-highlight',
              hasHighlightClipping ? 'has-clipped' : '',
              showHighlightClipping ? 'is-active' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-pressed={showHighlightClipping}
            aria-label="Toggle highlight clipping overlay on photo"
            title="Highlight clipping warning (tap to show/hide red clipped highlights)"
            disabled={!hasPhoto}
            onClick={(e) => {
              e.stopPropagation();
              onToggleHighlightClipping();
            }}
          >
            <svg className="hist-clip-triangle" viewBox="0 0 16 16" aria-hidden="true">
              <polygon points="8,2 14,13 2,13" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
};
