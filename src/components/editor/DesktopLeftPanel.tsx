import React, { useRef, useState } from 'react';
import type { AlbumRecord, PhotoRecord } from '../../types/editor';

export type LeftSectionKey = 'library' | 'presets' | 'snapshots' | 'history';

const LEFT_RAIL_ITEMS: { key: LeftSectionKey; label: string; icon: React.ReactNode }[] = [
  {
    key: 'library',
    label: 'Library & Albums',
    icon: (
      <path d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-1 9h-4v4h-2v-4H9V9h4V5h2v4h4v2z" />
    ),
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

interface DesktopLeftPanelProps {
  open: boolean;
  panelWidth: number;
  onToggleOpen: () => void;
  onResizeWidth: (width: number) => void;
  albums: AlbumRecord[];
  allPhotos: PhotoRecord[];
  filteredPhotos: PhotoRecord[];
  activeAlbumId: string | null;
  activePhotoId: string | null;
  thumbUrls: Map<string, string>;
  onSelectAlbum: (albumId: string | null) => void;
  onSelectPhoto: (photo: PhotoRecord) => void;
  tutorialFocusKey?: LeftSectionKey | null;
  presetsContent: React.ReactNode;
  snapshotsContent: React.ReactNode;
  historyContent: React.ReactNode;
}

/**
 * Lightroom-style left column shown on Desktop (>= 1024px).
 * Always keeps a slim icon rail visible; clicking the active rail icon collapses/expands the drawer.
 */
export const DesktopLeftPanel: React.FC<DesktopLeftPanelProps> = ({
  open,
  panelWidth,
  onToggleOpen,
  onResizeWidth,
  albums,
  allPhotos,
  filteredPhotos,
  activeAlbumId,
  activePhotoId,
  thumbUrls,
  onSelectAlbum,
  onSelectPhoto,
  tutorialFocusKey,
  presetsContent,
  snapshotsContent,
  historyContent,
}) => {
  const [activeRailSection, setActiveRailSection] = useState<LeftSectionKey>('library');
  const [openSections, setOpenSections] = useState<Record<LeftSectionKey, boolean>>({
    library: true,
    presets: true,
    snapshots: false,
    history: false,
  });
  const sectionRefs = useRef<Partial<Record<LeftSectionKey, HTMLElement | null>>>({});

  React.useEffect(() => {
    if (!tutorialFocusKey) return;
    setActiveRailSection(tutorialFocusKey);
    setOpenSections((prev) => ({ ...prev, [tutorialFocusKey]: true }));
    window.setTimeout(() => {
      sectionRefs.current[tutorialFocusKey]?.scrollIntoView({ behavior: 'auto', block: 'nearest' });
    }, 60);
  }, [tutorialFocusKey]);

  const toggleSection = (key: LeftSectionKey) => {
    setActiveRailSection(key);
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleRailIconClick = (key: LeftSectionKey) => {
    if (open && activeRailSection === key && openSections[key]) {
      onToggleOpen();
      return;
    }
    setActiveRailSection(key);
    setOpenSections((prev) => ({ ...prev, [key]: true }));
    if (!open) {
      onToggleOpen();
    }
    window.setTimeout(() => {
      sectionRefs.current[key]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  return (
    <div
      className={open ? 'desktop-side-cluster is-left is-open' : 'desktop-side-cluster is-left is-collapsed'}
      id="desktop-left-cluster"
    >
      {/* Persistent Left Icon Rail */}
      <nav className="desktop-icon-rail desktop-icon-rail-left" aria-label="Catalog and look sections">
        {LEFT_RAIL_ITEMS.map((item) => {
          const isRailActive = open && activeRailSection === item.key;
          const isLastUsedMinimized = !open && activeRailSection === item.key;
          return (
            <button
              key={item.key}
              type="button"
              className={[
                'desktop-rail-icon-btn',
                isRailActive ? 'is-active' : '',
                isLastUsedMinimized ? 'is-last-used' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              title={
                isRailActive
                  ? `${item.label} (click to collapse panel)`
                  : `Open ${item.label}`
              }
              aria-label={item.label}
              aria-pressed={isRailActive}
              onClick={() => handleRailIconClick(item.key)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {item.icon}
              </svg>
              {isLastUsedMinimized && <span className="rail-last-used-dot" aria-hidden="true" />}
            </button>
          );
        })}

        <div className="desktop-rail-spacer" />

        <button
          type="button"
          id={open ? 'desktop-collapse-left-rail-btn' : 'desktop-expand-left-btn'}
          className="desktop-rail-icon-btn"
          aria-label={open ? 'Collapse left panel' : 'Expand left panel'}
          title={open ? 'Collapse left panel' : 'Expand left panel'}
          onClick={onToggleOpen}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {open ? (
              <path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
            ) : (
              <path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
            )}
          </svg>
        </button>
      </nav>

      <aside
        className="desktop-side-panel desktop-left-panel"
        id="desktop-left-panel"
        aria-label="Library, Presets, Snapshots, and History"
        aria-hidden={!open}
        style={open ? ({ width: `${panelWidth}px` } as React.CSSProperties) : undefined}
      >
        <div className="desktop-panel-head">
          <span className="desktop-panel-title">Catalog &amp; Looks</span>
          <button
            type="button"
            id="desktop-collapse-left-btn"
            className="desktop-panel-collapse-btn"
            aria-label="Collapse left panel"
            title="Collapse left panel"
            onClick={onToggleOpen}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
            </svg>
          </button>
        </div>

        <div className="desktop-panel-scroll">
          {/* 1. Library / Albums */}
          <section
            ref={(el) => {
              sectionRefs.current.library = el;
            }}
            className="accordion-section"
          >
            <div className="accordion-header-row">
              <button
                type="button"
                className="accordion-header-toggle"
                aria-expanded={openSections.library}
                onClick={() => toggleSection('library')}
              >
                <span>Library / Albums</span>
                <svg
                  className={openSections.library ? 'accordion-chevron is-open' : 'accordion-chevron'}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
                </svg>
              </button>
            </div>
            {openSections.library && (
              <div className="accordion-body left-library-body">
                <div className="left-album-filter-row">
                  <select
                    className="left-album-select"
                    aria-label="Filter library by album"
                    value={activeAlbumId || ''}
                    onChange={(e) => onSelectAlbum(e.target.value || null)}
                  >
                    <option value="">All Photos ({allPhotos.length})</option>
                    {albums.map((alb) => {
                      const count = allPhotos.filter((p) => (p.albumIds || []).includes(alb.id)).length;
                      return (
                        <option key={alb.id} value={alb.id}>
                          {alb.name} ({count})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {filteredPhotos.length === 0 ? (
                  <p className="left-library-empty">No photos in this album.</p>
                ) : (
                  <div className="left-filmstrip-grid" role="list" aria-label="Photos in current album">
                    {filteredPhotos.map((photo) => {
                      const thumbUrl = thumbUrls.get(photo.id);
                      const isCurrent = photo.id === activePhotoId;
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          role="listitem"
                          className={isCurrent ? 'left-photo-tile is-active' : 'left-photo-tile'}
                          title={photo.name}
                          aria-current={isCurrent ? 'true' : undefined}
                          onClick={() => {
                            if (!isCurrent) onSelectPhoto(photo);
                          }}
                        >
                          {thumbUrl ? (
                            <img src={thumbUrl} alt={photo.name} loading="lazy" />
                          ) : (
                            <span className="left-photo-placeholder">
                              {photo.cloudOnly ? 'Cloud' : photo.name.slice(0, 6)}
                            </span>
                          )}
                          {photo.rating > 0 && (
                            <span className="left-photo-rating" aria-label={`${photo.rating} stars`}>
                              ★{photo.rating}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 2. Presets */}
          <section
            ref={(el) => {
              sectionRefs.current.presets = el;
            }}
            className="accordion-section"
          >
            <div className="accordion-header-row">
              <button
                type="button"
                className="accordion-header-toggle"
                aria-expanded={openSections.presets}
                onClick={() => toggleSection('presets')}
              >
                <span>Presets</span>
                <svg
                  className={openSections.presets ? 'accordion-chevron is-open' : 'accordion-chevron'}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
                </svg>
              </button>
            </div>
            {openSections.presets && <div className="accordion-body">{presetsContent}</div>}
          </section>

          {/* 3. Snapshots */}
          <section
            ref={(el) => {
              sectionRefs.current.snapshots = el;
            }}
            className="accordion-section"
          >
            <div className="accordion-header-row">
              <button
                type="button"
                className="accordion-header-toggle"
                aria-expanded={openSections.snapshots}
                onClick={() => toggleSection('snapshots')}
              >
                <span>Snapshots</span>
                <svg
                  className={openSections.snapshots ? 'accordion-chevron is-open' : 'accordion-chevron'}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
                </svg>
              </button>
            </div>
            {openSections.snapshots && <div className="accordion-body">{snapshotsContent}</div>}
          </section>

          {/* 4. History */}
          <section
            ref={(el) => {
              sectionRefs.current.history = el;
            }}
            className="accordion-section"
          >
            <div className="accordion-header-row">
              <button
                type="button"
                className="accordion-header-toggle"
                aria-expanded={openSections.history}
                onClick={() => toggleSection('history')}
              >
                <span>History</span>
                <svg
                  className={openSections.history ? 'accordion-chevron is-open' : 'accordion-chevron'}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
                </svg>
              </button>
            </div>
            {openSections.history && <div className="accordion-body">{historyContent}</div>}
          </section>
        </div>
      </aside>

      {open && (
        <div
          className="desktop-resize-handle is-left"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize left panel"
          onPointerDown={(e) => {
            e.preventDefault();
            const startX = e.clientX;
            const startW = panelWidth;
            const onMove = (mv: PointerEvent) => {
              const next = Math.max(210, Math.min(420, Math.round(startW + (mv.clientX - startX))));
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
    </div>
  );
};
