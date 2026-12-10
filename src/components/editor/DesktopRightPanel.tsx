import React, { useRef } from 'react';
import { TOOL_TABS } from './ControlDeck';
import { isPendingToolKey } from '../../engine/editState';
import type { EditorTabKey, PendingToolKey } from '../../types/editor';

export type RightToolSectionKey =
  | 'quick'
  | 'light'
  | 'color'
  | 'hsl'
  | 'curve'
  | 'detail'
  | 'effects'
  | 'grading'
  | 'geometry'
  | 'crop'
  | 'masks'
  | 'spot'
  | 'lensBlur'
  | 'retouch'
  | 'text';

export interface RightToolSectionItem {
  key: RightToolSectionKey;
  label: string;
  content: React.ReactNode;
}

const RIGHT_TOOL_ICONS: Partial<Record<RightToolSectionKey, React.ReactNode>> = {};
const RIGHT_TOOL_GROUPS: Partial<Record<RightToolSectionKey, number>> = {};
for (const item of TOOL_TABS) {
  RIGHT_TOOL_ICONS[item.key as RightToolSectionKey] = item.icon;
  RIGHT_TOOL_GROUPS[item.key as RightToolSectionKey] = item.group;
}

interface DesktopRightPanelProps {
  open: boolean;
  panelWidth: number;
  focusedDesktopTool: RightToolSectionKey;
  openSections: Record<RightToolSectionKey, boolean>;
  activeOverlayTool: PendingToolKey | null;
  hasPhoto: boolean;
  hasEdits: boolean;
  hasPendingForTab: (tab: EditorTabKey) => boolean;
  histogramNode: React.ReactNode;
  sections: RightToolSectionItem[];
  onToggleOpen: () => void;
  onResizeWidth: (width: number) => void;
  onResetAll: () => void;
  onToggleSection: (key: RightToolSectionKey) => void;
  onFocusAndOpenSection: (key: RightToolSectionKey) => void;
  onInteractSection: (key: RightToolSectionKey) => void;
  onApplySection: (key: RightToolSectionKey) => void;
  onCancelSection: (key: PendingToolKey) => void;
  tutorialFocusSectionKey?: RightToolSectionKey | null;
}

/**
 * Right panel used on Desktop (>= 1024px) and Tablet (768px - 1023px).
 * Displays a slim outer icon rail at all times (toggles collapse/expand & jumps to section),
 * the Histogram at top, and all 12 editing tools as collapsible sections with Apply / Cancel buttons.
 */
export const DesktopRightPanel: React.FC<DesktopRightPanelProps> = ({
  open,
  panelWidth,
  focusedDesktopTool,
  openSections,
  activeOverlayTool,
  hasPhoto,
  hasEdits,
  hasPendingForTab,
  histogramNode,
  sections,
  onToggleOpen,
  onResizeWidth,
  onResetAll,
  onToggleSection,
  onFocusAndOpenSection,
  onInteractSection,
  onApplySection,
  onCancelSection,
  tutorialFocusSectionKey,
}) => {
  const sectionRefs = useRef<Partial<Record<RightToolSectionKey, HTMLElement | null>>>({});

  React.useEffect(() => {
    if (!tutorialFocusSectionKey) return;
    window.setTimeout(() => {
      sectionRefs.current[tutorialFocusSectionKey]?.scrollIntoView({ behavior: 'auto', block: 'start' });
    }, 60);
  }, [tutorialFocusSectionKey]);

  const handleRailToolClick = (key: RightToolSectionKey) => {
    if (open && focusedDesktopTool === key && openSections[key]) {
      onToggleOpen();
      return;
    }
    onFocusAndOpenSection(key);
    if (!open) {
      onToggleOpen();
    }
    window.setTimeout(() => {
      sectionRefs.current[key]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 70);
  };

  return (
    <div
      className={open ? 'desktop-side-cluster is-right is-open' : 'desktop-side-cluster is-right is-collapsed'}
      id="desktop-right-cluster"
    >
      {open && (
        <div
          className="desktop-resize-handle is-right"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize right panel"
          onPointerDown={(e) => {
            e.preventDefault();
            const startX = e.clientX;
            const startW = panelWidth;
            const onMove = (mv: PointerEvent) => {
              const next = Math.max(256, Math.min(480, Math.round(startW - (mv.clientX - startX))));
              onResizeWidth(next);
            };
            const onUp = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              window.removeEventListener('pointercancel', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);
          }}
        />
      )}

      <aside
        className="desktop-side-panel desktop-right-panel"
        id="desktop-right-panel"
        aria-label="Histogram and Editing Tools"
        aria-hidden={!open}
        style={open ? ({ width: `${panelWidth}px` } as React.CSSProperties) : undefined}
      >
        <div className="desktop-panel-head">
          <span className="desktop-panel-title">Edit</span>
          <div className="desktop-panel-head-actions">
            <button
              type="button"
              className="btn btn-ghost desktop-head-reset-btn"
              disabled={!hasPhoto || !hasEdits}
              onClick={onResetAll}
            >
              Reset all
            </button>
            <button
              type="button"
              id="desktop-collapse-right-btn"
              className="desktop-panel-collapse-btn"
              aria-label="Collapse right panel"
              title="Collapse right panel"
              onClick={onToggleOpen}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
              </svg>
            </button>
          </div>
        </div>

        {/* Histogram sits pinned at top of right panel */}
        <div className="desktop-right-histogram">{histogramNode}</div>

        <div className="desktop-panel-scroll desktop-tools-scroll">
          {sections.map((section) => {
              const isExpanded = openSections[section.key];
              const isPendingTool = isPendingToolKey(section.key);
              const isOverlayActive = isPendingTool && activeOverlayTool === section.key;
              const isFocused = focusedDesktopTool === section.key && isExpanded;
              const hasPending = hasPendingForTab(section.key);

              return (
                <section
                  key={section.key}
                  ref={(el) => {
                    sectionRefs.current[section.key] = el;
                  }}
                  className={[
                    'accordion-section',
                    isOverlayActive ? 'is-tool-active' : '',
                    isFocused ? 'is-focused' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  data-desktop-section={section.key}
                >
                  <div className="accordion-header-row">
                    <button
                      type="button"
                      className="accordion-header-toggle"
                      aria-expanded={isExpanded}
                      onClick={() => onToggleSection(section.key)}
                    >
                      <span className="accordion-header-title">{section.label}</span>
                      {isPendingTool && hasPending && (
                        <span
                          className="panel-sticky-pending-dot"
                          title="Unapplied changes"
                          aria-hidden="true"
                        />
                      )}
                      <svg
                        className={isExpanded ? 'accordion-chevron is-open' : 'accordion-chevron'}
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
                      </svg>
                    </button>

                    {isExpanded && (
                      <div className="accordion-header-actions">
                        {isPendingTool && (
                          <button
                            type="button"
                            className="section-cancel-btn"
                            disabled={!hasPhoto}
                            aria-label={`Cancel ${section.label} changes`}
                            title={`Cancel ${section.label} (Esc)`}
                            onClick={() => onCancelSection(section.key as PendingToolKey)}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                            </svg>
                            <span>Cancel</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className={
                            hasPending ? 'section-apply-btn is-highlighted' : 'section-apply-btn'
                          }
                          disabled={!hasPhoto}
                          aria-label={`Apply ${section.label} and collapse section`}
                          title={`Apply ${section.label} (Enter)`}
                          onClick={() => onApplySection(section.key)}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                          </svg>
                          <span>Apply</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {isExpanded && (
                    <div
                      className="accordion-body desktop-tool-body"
                      onPointerDownCapture={() => onInteractSection(section.key)}
                    >
                      {section.content}
                    </div>
                  )}
                </section>
              );
            })}
        </div>
      </aside>

      {/* Persistent Right Icon Rail */}
      <nav className="desktop-icon-rail desktop-icon-rail-right" aria-label="Editing tools rail">
        <button
          type="button"
          id={open ? 'desktop-collapse-right-rail-btn' : 'desktop-expand-right-btn'}
          className="desktop-rail-icon-btn"
          aria-label={open ? 'Collapse editing panel' : 'Expand editing panel'}
          title={open ? 'Collapse editing panel' : 'Expand editing panel'}
          onClick={onToggleOpen}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {open ? (
              <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
            ) : (
              <path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
            )}
          </svg>
        </button>

        <div className="desktop-rail-divider" aria-hidden="true" />

        <div className="desktop-rail-tools-scroll">
          {sections.map((section, idx) => {
            const prevGroup = idx > 0 ? RIGHT_TOOL_GROUPS[sections[idx - 1].key] : RIGHT_TOOL_GROUPS[section.key];
            const showDivider = idx > 0 && prevGroup !== RIGHT_TOOL_GROUPS[section.key];
            const isRailActive = open && focusedDesktopTool === section.key && openSections[section.key];
            const isLastUsedMinimized = !open && focusedDesktopTool === section.key;
            const isPendingOverlay = activeOverlayTool === section.key;
            return (
              <React.Fragment key={section.key}>
                {showDivider && <div className="desktop-rail-divider" aria-hidden="true" />}
                <button
                  type="button"
                  className={[
                    'desktop-rail-icon-btn',
                    isRailActive || isPendingOverlay ? 'is-active' : '',
                    isLastUsedMinimized ? 'is-last-used' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  title={
                    isRailActive
                      ? `${section.label} (click to collapse panel)`
                      : `Open ${section.label}`
                  }
                  aria-label={section.label}
                  aria-pressed={isRailActive}
                  onClick={() => handleRailToolClick(section.key)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {RIGHT_TOOL_ICONS[section.key]}
                  </svg>
                  {isLastUsedMinimized && <span className="rail-last-used-dot" aria-hidden="true" />}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
