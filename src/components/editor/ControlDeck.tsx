import React from 'react';
import { HistogramDock } from './HistogramDock';
import type { EditorTabKey } from '../../types/editor';

interface ControlDeckProps {
  hasPhoto: boolean;
  hasEdits: boolean;
  isComparingOriginal: boolean;
  isShowingOriginalImg: boolean;
  dimensionsLabel: string;
  autosaveVisible: boolean;
  activeTab: EditorTabKey;
  showHistogram: boolean;
  histogramCollapsed: boolean;
  histogramCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  hasShadowClipping: boolean;
  hasHighlightClipping: boolean;
  showShadowClipping: boolean;
  showHighlightClipping: boolean;
  onCompareStart: () => void;
  onCompareEnd: () => void;
  onToggleShowOriginal: () => void;
  onResetAll: () => void;
  onToggleHistogramCollapse: () => void;
  onToggleShadowClipping: () => void;
  onToggleHighlightClipping: () => void;
  onSelectTab: (tab: EditorTabKey) => void;
  children: React.ReactNode;
}

const TABS: { key: EditorTabKey; label: string; icon: React.ReactNode }[] = [
  {
    key: 'light',
    label: 'Light',
    icon: (
      <path d="M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2c.55 0 1-.45 1-1s-.45-1-1-1H2c-.55 0-1 .45-1 1s.45 1 1 1zm18 0h2c.55 0 1-.45 1-1s-.45-1-1-1h-2c-.55 0-1 .45-1 1s.45 1 1 1zM11 2v2c0 .55.45 1 1 1s1-.45 1-1V2c0-.55-.45-1-1-1s-1 .45-1 1zm0 18v2c0 .55.45 1 1 1s1-.45 1-1v-2c0-.55-.45-1-1-1s-1 .45-1 1zM5.99 4.58a.996.996 0 0 0-1.41 0 .996.996 0 0 0 0 1.41l1.06 1.06c.39.39 1.03.39 1.41 0s.39-1.03 0-1.41L5.99 4.58zm12.37 12.37a.996.996 0 0 0-1.41 0 .996.996 0 0 0 0 1.41l1.06 1.06c.39.39 1.03.39 1.41 0a.996.996 0 0 0 0-1.41l-1.06-1.06zm1.06-10.96a.996.996 0 0 0 0-1.41.996.996 0 0 0-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06zM7.05 18.36a.996.996 0 0 0 0-1.41.996.996 0 0 0-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06z" />
    ),
  },
  {
    key: 'color',
    label: 'Color',
    icon: (
      <path d="M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z" />
    ),
  },
  {
    key: 'detail',
    label: 'Detail',
    icon: <path d="M12 3L2 20h20L12 3zm0 4.8L18.4 18H5.6L12 7.8z" />,
  },
  {
    key: 'effects',
    label: 'Effects',
    icon: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
        <ellipse cx="12" cy="12" rx="6" ry="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2 2" />
        <circle cx="8" cy="9" r="1" />
        <circle cx="16" cy="15" r="1" />
      </>
    ),
  },
  {
    key: 'grading',
    label: 'Grading',
    icon: (
      <>
        <circle cx="9" cy="9" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="15" cy="9" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="15" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </>
    ),
  },
  {
    key: 'hsl',
    label: 'HSL',
    icon: (
      <path d="M12 2C6.49 2 2 6.49 2 12s4.49 10 10 10 10-4.49 10-10S17.51 2 12 2zm-5 9.5a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm3-4a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm4 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm3 4a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm-5 6.5a3 3 0 1 1 0-6 3 3 0 0 1 0 6z" />
    ),
  },
  {
    key: 'curve',
    label: 'Curve',
    icon: (
      <>
        <path d="M3 19c3.5-1 5.8-3.8 7.5-7.4C12.3 7.8 14.8 5 21 5v2c-5 0-6.9 2.3-8.6 5.8C10.5 16.8 7.9 19.9 3 21v-2z" />
        <circle cx="5" cy="19" r="2" />
        <circle cx="12" cy="12" r="2" />
        <circle cx="19" cy="6" r="2" />
      </>
    ),
  },
  {
    key: 'masks',
    label: 'Masks',
    icon: (
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm0-13a5 5 0 1 0 0 10 5 5 0 0 0 0-10z" />
    ),
  },
  {
    key: 'spot',
    label: 'Spot',
    icon: (
      <>
        <circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="1.5" />
        <path d="M12 2v3m0 14v3M2 12h3m14 0h3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </>
    ),
  },
  {
    key: 'crop',
    label: 'Crop',
    icon: <path d="M17 15h2V7c0-1.1-.9-2-2-2H9v2h8v8zM7 17V1H5v4H1v2h4v10c0 1.1.9 2 2 2h10v4h2v-4h4v-2H7z" />,
  },
  {
    key: 'presets',
    label: 'Presets',
    icon: (
      <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 15.5c-3.59 0-6.5-2.91-6.5-6.5S8.41 5.5 12 5.5s6.5 2.91 6.5 6.5-2.91 6.5-6.5 6.5zm0-10.5c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4z" />
    ),
  },
  {
    key: 'snapshots',
    label: 'Snapshots',
    icon: (
      <path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z" />
    ),
  },
  {
    key: 'history',
    label: 'History',
    icon: (
      <path d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z" />
    ),
  },
];

export const ControlDeck: React.FC<ControlDeckProps> = ({
  hasPhoto,
  hasEdits,
  isComparingOriginal,
  isShowingOriginalImg,
  dimensionsLabel,
  autosaveVisible,
  activeTab,
  showHistogram,
  histogramCollapsed,
  histogramCanvasRef,
  hasShadowClipping,
  hasHighlightClipping,
  showShadowClipping,
  showHighlightClipping,
  onCompareStart,
  onCompareEnd,
  onToggleShowOriginal,
  onResetAll,
  onToggleHistogramCollapse,
  onToggleShadowClipping,
  onToggleHighlightClipping,
  onSelectTab,
  children,
}) => {
  return (
    <footer className="control-deck" aria-label="Image adjustments">
      <div className="deck-header">
        <div className="deck-compare-group">
          <button
            type="button"
            id="compare-btn"
            className={isComparingOriginal ? 'btn btn-compare is-active' : 'btn btn-compare'}
            disabled={!hasPhoto}
            aria-label="Press and hold to compare with original photo"
            onPointerDown={onCompareStart}
            onPointerUp={onCompareEnd}
            onPointerCancel={onCompareEnd}
            onPointerLeave={onCompareEnd}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M10 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h5v2h2V1h-2v2zm0 15H5l5-6v6zm9-15h-5v2h5v13l-5-6v9h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" />
            </svg>
            <span>Compare</span>
          </button>

          <button
            type="button"
            id="show-original-btn"
            className={
              isShowingOriginalImg ? 'btn btn-show-original is-active' : 'btn btn-show-original'
            }
            disabled={!hasPhoto}
            aria-pressed={isShowingOriginalImg}
            aria-label="Toggle viewing original file inside a plain image element"
            onClick={onToggleShowOriginal}
          >
            <span>Show original</span>
          </button>
        </div>

        <div className="deck-status-group">
          <span className="dimensions-pill" id="photo-dimensions">
            {dimensionsLabel}
          </span>
          <span
            className={autosaveVisible ? 'autosave-pill' : 'autosave-pill is-hidden'}
            id="autosave-indicator"
            role="status"
            aria-live="polite"
          >
            <svg className="autosave-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
            </svg>
            <span>Saved</span>
          </span>
        </div>

        <button
          type="button"
          id="reset-btn"
          className="btn btn-ghost"
          disabled={!hasPhoto || !hasEdits}
          aria-label="Reset all adjustments"
          onClick={onResetAll}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" />
          </svg>
          <span>Reset all</span>
        </button>
      </div>

      <HistogramDock
        visible={showHistogram}
        collapsed={histogramCollapsed}
        hasPhoto={hasPhoto}
        histogramCanvasRef={histogramCanvasRef}
        hasShadowClipping={hasShadowClipping}
        hasHighlightClipping={hasHighlightClipping}
        showShadowClipping={showShadowClipping}
        showHighlightClipping={showHighlightClipping}
        onToggleCollapse={onToggleHistogramCollapse}
        onToggleShadowClipping={onToggleShadowClipping}
        onToggleHighlightClipping={onToggleHighlightClipping}
      />

      <div className={activeTab === 'curve' ? 'panel-viewport is-curve-tab' : 'panel-viewport'}>
        {children}
      </div>

      <nav className="tab-bar tab-bar-13" role="tablist" aria-label="Editing panels">
        {TABS.map((t) => {
          const isActive = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              className={isActive ? 'tab-btn is-active' : 'tab-btn'}
              role="tab"
              aria-selected={isActive}
              data-tab={t.key}
              onClick={() => onSelectTab(t.key)}
            >
              <svg className="tab-icon" viewBox="0 0 24 24" aria-hidden="true">
                {t.icon}
              </svg>
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>
    </footer>
  );
};
