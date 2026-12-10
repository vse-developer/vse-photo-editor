import React, { useRef, useState } from 'react';
import { HistogramDock } from './HistogramDock';
import { isPendingToolKey } from '../../engine/editState';
import { tUi } from '../../engine/i18n';
import type {
  AppLanguage,
  EditorTabKey,
  PendingToolKey,
  PhoneSheetState,
} from '../../types/editor';

interface ControlDeckProps {
  hasPhoto: boolean;
  activeTab: EditorTabKey;
  lastUsedTool: EditorTabKey;
  sheetState: PhoneSheetState;
  preferredOpenSheetState: Exclude<PhoneSheetState, 'collapsed'>;
  panelHidden: boolean;
  isPhoneLandscape: boolean;
  language?: AppLanguage;
  histogramCollapsed: boolean;
  histogramCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  hasShadowClipping: boolean;
  hasHighlightClipping: boolean;
  showShadowClipping: boolean;
  showHighlightClipping: boolean;
  hasPendingForTab: (tab: EditorTabKey) => boolean;
  onChangeSheetState: (next: PhoneSheetState) => void;
  onToggleHistogramCollapse: () => void;
  onToggleShadowClipping: () => void;
  onToggleHighlightClipping: () => void;
  onSelectTab: (tab: EditorTabKey) => void;
  onApplyTool: (tab: EditorTabKey) => void;
  onCancelPendingTool: (tab: PendingToolKey) => void;
  children: React.ReactNode;
}

export interface ToolTabDefinition {
  key: EditorTabKey;
  label: string;
  group: number;
  icon: React.ReactNode;
}

export const TOOL_TABS: ToolTabDefinition[] = [
  // Group 1: Quick & Presets
  {
    key: 'quick',
    label: 'Quick',
    group: 1,
    icon: <path d="M13 2L4 14h7l-2 8 10-12h-7l1-8z" />,
  },
  {
    key: 'presets',
    label: 'Presets',
    group: 1,
    icon: (
      <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 15.5c-3.59 0-6.5-2.91-6.5-6.5S8.41 5.5 12 5.5s6.5 2.91 6.5 6.5-2.91 6.5-6.5 6.5zm0-10.5c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4z" />
    ),
  },
  // Group 2: Light, Color, HSL, Curve
  {
    key: 'light',
    label: 'Light',
    group: 2,
    icon: (
      <path d="M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2c.55 0 1-.45 1-1s-.45-1-1-1H2c-.55 0-1 .45-1 1s.45 1 1 1zm18 0h2c.55 0 1-.45 1-1s-.45-1-1-1h-2c-.55 0-1 .45-1 1s.45 1 1 1zM11 2v2c0 .55.45 1 1 1s1-.45 1-1V2c0-.55-.45-1-1-1s-1 .45-1 1zm0 18v2c0 .55.45 1 1 1s1-.45 1-1v-2c0-.55-.45-1-1-1s-1 .45-1 1zM5.99 4.58a.996.996 0 0 0-1.41 0 .996.996 0 0 0 0 1.41l1.06 1.06c.39.39 1.03.39 1.41 0s.39-1.03 0-1.41L5.99 4.58zm12.37 12.37a.996.996 0 0 0-1.41 0 .996.996 0 0 0 0 1.41l1.06 1.06c.39.39 1.03.39 1.41 0a.996.996 0 0 0 0-1.41l-1.06-1.06zm1.06-10.96a.996.996 0 0 0 0-1.41.996.996 0 0 0-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06zM7.05 18.36a.996.996 0 0 0 0-1.41.996.996 0 0 0-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06z" />
    ),
  },
  {
    key: 'color',
    label: 'Color',
    group: 2,
    icon: (
      <path d="M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8zm-5.5 9c-.83 0-1.5-.67-1.5-1.5S5.67 9 6.5 9 8 9.67 8 10.5 7.33 12 6.5 12zm3-4C8.67 8 8 7.33 8 6.5S8.67 5 9.5 5s1.5.67 1.5 1.5S10.33 8 9.5 8zm5 0c-.83 0-1.5-.67-1.5-1.5S13.67 5 14.5 5s1.5.67 1.5 1.5S15.33 8 14.5 8zm3 4c-.83 0-1.5-.67-1.5-1.5S16.67 9 17.5 9s1.5.67 1.5 1.5-.67 1.5-1.5 1.5z" />
    ),
  },
  {
    key: 'hsl',
    label: 'HSL',
    group: 2,
    icon: (
      <path d="M12 2C6.49 2 2 6.49 2 12s4.49 10 10 10 10-4.49 10-10S17.51 2 12 2zm-5 9.5a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm3-4a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm4 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm3 4a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm-5 6.5a3 3 0 1 1 0-6 3 3 0 0 1 0 6z" />
    ),
  },
  {
    key: 'curve',
    label: 'Curve',
    group: 2,
    icon: (
      <>
        <path d="M3 19c3.5-1 5.8-3.8 7.5-7.4C12.3 7.8 14.8 5 21 5v2c-5 0-6.9 2.3-8.6 5.8C10.5 16.8 7.9 19.9 3 21v-2z" />
        <circle cx="5" cy="19" r="2" />
        <circle cx="12" cy="12" r="2" />
        <circle cx="19" cy="6" r="2" />
      </>
    ),
  },
  // Group 3: Detail, Effects, Grading
  {
    key: 'detail',
    label: 'Detail',
    group: 3,
    icon: <path d="M12 3L2 20h20L12 3zm0 4.8L18.4 18H5.6L12 7.8z" />,
  },
  {
    key: 'effects',
    label: 'Effects',
    group: 3,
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
    group: 3,
    icon: (
      <>
        <circle cx="9" cy="9" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="15" cy="9" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="15" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      </>
    ),
  },
  // Group 4: Geometry, Crop, Lens Blur
  {
    key: 'geometry',
    label: 'Geometry',
    group: 4,
    icon: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M4 12h16M12 4v16" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 2" />
        <path d="M8 15l8-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </>
    ),
  },
  {
    key: 'crop',
    label: 'Crop',
    group: 4,
    icon: (
      <path d="M17 15h2V7c0-1.1-.9-2-2-2H9v2h8v8zM7 17V1H5v4H1v2h4v10c0 1.1.9 2 2 2h10v4h2v-4h4v-2H7z" />
    ),
  },
  {
    key: 'lensBlur',
    label: 'Lens Blur',
    group: 4,
    icon: (
      <>
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M12 3l2.6 5.4M20.6 9.5l-5.6 1.2M17.5 19.2l-3.7-4.5M6.5 19.2l2.9-5.1M3.4 9.5l5.4 1.6"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </>
    ),
  },
  // Group 5: Masks, Retouch, Heal (spot)
  {
    key: 'masks',
    label: 'Masks',
    group: 5,
    icon: (
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm0-13a5 5 0 1 0 0 10 5 5 0 0 0 0-10z" />
    ),
  },
  {
    key: 'retouch',
    label: 'Retouch',
    group: 5,
    icon: (
      <>
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="9" cy="10" r="1.2" />
        <circle cx="15" cy="10" r="1.2" />
        <path
          d="M8.5 14.5c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </>
    ),
  },
  {
    key: 'spot',
    label: 'Heal',
    group: 5,
    icon: (
      <>
        <circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" strokeWidth="2" />
        <circle cx="12" cy="12" r="1.5" />
        <path
          d="M12 2v3m0 14v3M2 12h3m14 0h3"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </>
    ),
  },
  // Group 6: Text
  {
    key: 'text',
    label: 'Text',
    group: 6,
    icon: <path d="M5 4v3h5.5v12h3V7H19V4H5z" />,
  },
  // Group 7: Snapshots & History
  {
    key: 'snapshots',
    label: 'Snapshots',
    group: 7,
    icon: (
      <path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z" />
    ),
  },
  {
    key: 'history',
    label: 'History',
    group: 7,
    icon: (
      <path d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z" />
    ),
  },
];

export const TAB_LABELS: Record<EditorTabKey, string> = TOOL_TABS.reduce(
  (acc, item) => {
    acc[item.key] = item.label;
    return acc;
  },
  {} as Record<EditorTabKey, string>
);

const SNAP_ORDER: PhoneSheetState[] = ['collapsed', 'peek', 'half', 'full'];

/**
 * Phone Bottom Sheet (and right-hand drawer in phone landscape) with drag handle,
 * 3 open snap heights ('peek', 'half', 'full') plus 'collapsed',
 * sticky top Apply / Collapse / Cancel header, and grouped Lightroom tool dock.
 */
export const ControlDeck: React.FC<ControlDeckProps> = ({
  hasPhoto,
  activeTab,
  lastUsedTool,
  sheetState,
  preferredOpenSheetState,
  panelHidden,
  isPhoneLandscape,
  language,
  histogramCollapsed,
  histogramCanvasRef,
  hasShadowClipping,
  hasHighlightClipping,
  showShadowClipping,
  showHighlightClipping,
  hasPendingForTab,
  onChangeSheetState,
  onToggleHistogramCollapse,
  onToggleShadowClipping,
  onToggleHighlightClipping,
  onSelectTab,
  onApplyTool,
  onCancelPendingTool,
  children,
}) => {
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    moved: boolean;
    startState: PhoneSheetState;
    fromHandle: boolean;
  } | null>(null);
  const [dragDeltaPx, setDragDeltaPx] = useState(0);

  const cycleSheetState = () => {
    if (sheetState === 'collapsed') onChangeSheetState('peek');
    else if (sheetState === 'peek') onChangeSheetState('half');
    else if (sheetState === 'half') onChangeSheetState('full');
    else onChangeSheetState('collapsed');
  };

  const startVerticalDrag = (e: React.PointerEvent<HTMLElement>, fromHandle: boolean) => {
    if (isPhoneLandscape) return;
    if (!fromHandle && (e.target as HTMLElement)?.closest('button')) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      moved: false,
      startState: sheetState,
      fromHandle,
    };
    setDragDeltaPx(0);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const moveVerticalDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dy) > 8) {
      drag.moved = true;
    }
    if (drag.moved) {
      setDragDeltaPx(Math.max(-120, Math.min(120, dy)));
    }
  };

  const endVerticalDrag = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = e.clientY - drag.startY;
    const wasMoved = drag.moved;
    const fromHandle = drag.fromHandle;
    dragRef.current = null;
    setDragDeltaPx(0);

    if (!wasMoved) {
      if (fromHandle) cycleSheetState();
      return;
    }

    const idx = SNAP_ORDER.indexOf(drag.startState);
    if (dy < -32) {
      const steps = dy < -180 ? 2 : 1;
      const nextIdx = Math.min(SNAP_ORDER.length - 1, Math.max(1, idx + steps));
      if (drag.startState === 'collapsed') {
        onSelectTab(lastUsedTool);
      }
      onChangeSheetState(SNAP_ORDER[nextIdx]);
    } else if (dy > 32) {
      const steps = dy > 170 ? 2 : 1;
      const nextIdx = Math.max(0, idx - steps);
      onChangeSheetState(SNAP_ORDER[nextIdx]);
    }
  };

  const isExpanded = sheetState !== 'collapsed';
  const activeToolLabel = TAB_LABELS[activeTab] || 'Tool';
  const supportsCancel = isPendingToolKey(activeTab);
  const hasPending = hasPendingForTab(activeTab);

  const deckClass = [
    'control-deck',
    'phone-bottom-sheet',
    `is-sheet-${sheetState}`,
    isPhoneLandscape ? 'is-landscape-drawer' : '',
    panelHidden ? 'is-panel-hidden' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <footer
      className={deckClass}
      data-sheet-state={sheetState}
      aria-label="Image adjustments"
      style={
        dragDeltaPx !== 0 && !isPhoneLandscape
          ? { transform: `translate3d(0, ${Math.round(dragDeltaPx * 0.28)}px, 0)` }
          : undefined
      }
    >
      {!isPhoneLandscape && (
        <button
          type="button"
          id="sheet-drag-handle"
          className="sheet-drag-handle"
          aria-label={`Resize editing panel (currently ${sheetState}; swipe up or down)`}
          onPointerDown={(e) => startVerticalDrag(e, true)}
          onPointerMove={moveVerticalDrag}
          onPointerUp={endVerticalDrag}
          onPointerCancel={endVerticalDrag}
        >
          <span className="sheet-drag-pill" aria-hidden="true" />
        </button>
      )}

      {/* Smooth 200ms slide track */}
      <div
        className={isExpanded ? 'phone-sheet-collapse-track is-open' : 'phone-sheet-collapse-track'}
        aria-hidden={!isExpanded}
      >
        <div className="phone-sheet-collapse-inner">
          <div className="phone-sheet-body">
            {/* Sticky panel header with tool name, snap chips, Cancel/Apply & Collapse */}
            <div
              className="panel-sticky-header"
              onPointerDown={(e) => startVerticalDrag(e, false)}
              onPointerMove={moveVerticalDrag}
              onPointerUp={endVerticalDrag}
              onPointerCancel={endVerticalDrag}
            >
              <div className="panel-sticky-title-group">
                <span className="panel-sticky-title">{activeToolLabel}</span>
                {supportsCancel && hasPending && (
                  <span className="panel-sticky-pending-dot" title="Unapplied changes" aria-hidden="true" />
                )}
              </div>

              <div className="panel-sticky-actions">
                {!isPhoneLandscape && (
                  <div className="sheet-snap-switcher" role="group" aria-label="Panel height">
                    {(['peek', 'half', 'full'] as const).map((snap) => (
                      <button
                        key={snap}
                        type="button"
                        className={sheetState === snap ? 'sheet-snap-btn is-active' : 'sheet-snap-btn'}
                        aria-label={`${snap} panel height`}
                        onClick={() => onChangeSheetState(snap)}
                      >
                        {snap === 'peek' ? 'Min' : snap === 'half' ? 'Half' : 'Full'}
                      </button>
                    ))}
                  </div>
                )}

                {supportsCancel && (
                  <button
                    type="button"
                    className="panel-header-cancel-btn"
                    disabled={!hasPhoto}
                    aria-label={`${tUi(language, 'Cancel')} ${activeToolLabel}`}
                    onClick={() => onCancelPendingTool(activeTab)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                    </svg>
                    <span>{tUi(language, 'Cancel')}</span>
                  </button>
                )}

                <button
                  type="button"
                  className={
                    hasPending
                      ? 'panel-header-apply-btn is-highlighted'
                      : 'panel-header-apply-btn'
                  }
                  disabled={!hasPhoto}
                  aria-label={`${tUi(language, 'Apply')} ${activeToolLabel}`}
                  onClick={() => onApplyTool(activeTab)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                  </svg>
                  <span>{tUi(language, 'Apply')}</span>
                </button>

                <button
                  type="button"
                  id="sheet-collapse-btn"
                  className="panel-header-collapse-btn"
                  aria-label={tUi(language, 'Collapse')}
                  title={tUi(language, 'Collapse')}
                  onClick={() => onChangeSheetState('collapsed')}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z" />
                  </svg>
                </button>
              </div>
            </div>

            <HistogramDock
              visible={isExpanded}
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

            <div
              className={
                activeTab === 'curve' ? 'panel-viewport is-curve-tab' : 'panel-viewport'
              }
            >
              {children}
            </div>
          </div>
        </div>
      </div>

      <nav className="tab-bar tab-bar-13" role="tablist" aria-label="Editing panels">
        {TOOL_TABS.map((t, idx) => {
          const prevGroup = idx > 0 ? TOOL_TABS[idx - 1].group : t.group;
          const showDivider = idx > 0 && prevGroup !== t.group;
          const isActive = activeTab === t.key && isExpanded;
          const isLastUsedMinimized = !isExpanded && lastUsedTool === t.key;
          return (
            <React.Fragment key={t.key}>
              {showDivider && <span className="tab-bar-group-divider" aria-hidden="true" />}
              <button
                type="button"
                className={[
                  'tab-btn',
                  isActive ? 'is-active' : '',
                  isLastUsedMinimized ? 'is-last-used' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                role="tab"
                aria-selected={isActive}
                data-tab={t.key}
                onClick={() => {
                  if (!isExpanded) {
                    onSelectTab(t.key);
                    onChangeSheetState(preferredOpenSheetState);
                  } else if (activeTab === t.key) {
                    onChangeSheetState('collapsed');
                  } else {
                    onSelectTab(t.key);
                  }
                }}
              >
                <span className="tab-icon-wrap">
                  <svg className="tab-icon" viewBox="0 0 24 24" aria-hidden="true">
                    {t.icon}
                  </svg>
                  {isLastUsedMinimized && <span className="tab-last-used-dot" aria-hidden="true" />}
                </span>
                <span>{t.label}</span>
              </button>
            </React.Fragment>
          );
        })}
      </nav>
    </footer>
  );
};
