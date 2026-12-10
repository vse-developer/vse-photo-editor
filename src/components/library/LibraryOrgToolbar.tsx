import React from 'react';
import type { ContentTagModelProgress, LibraryTagCount } from '../../engine/contentTagging';
import type {
  LibraryFileTypeFilter,
  LibraryFilters,
  LibrarySortBy,
} from '../../types/editor';

export interface LibraryScanStateUi {
  active: boolean;
  paused: boolean;
  scanned: number;
  total: number;
  currentName: string;
}

interface LibraryOrgToolbarProps {
  visible: boolean;
  searchQuery: string;
  sortBy: LibrarySortBy;
  filters: LibraryFilters;
  filterPanelOpen: boolean;
  topTags: LibraryTagCount[];
  unscannedTagCount: number;
  scanState: LibraryScanStateUi;
  tagModelProgress: ContentTagModelProgress | null;
  tagModelError: string | null;
  onSearchChange: (q: string) => void;
  onClearSearch: () => void;
  onSortChange: (sortBy: LibrarySortBy) => void;
  onToggleFilterPanel: () => void;
  onFiltersChange: (next: LibraryFilters) => void;
  onClearAllFiltersAndSearch: () => void;
  onScanLibrary: () => void;
  onPauseResumeScan: () => void;
  onCancelScan: () => void;
  onDismissTagError: () => void;
}

const RATING_OPTIONS = [
  { value: 0, label: 'Any' },
  { value: 1, label: '1★+' },
  { value: 2, label: '2★+' },
  { value: 3, label: '3★+' },
  { value: 4, label: '4★+' },
  { value: 5, label: '5★' },
];

const FLAG_OPTIONS: { value: LibraryFilters['flag']; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'picked', label: 'Picked' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'none', label: 'Unflagged' },
];

const FILE_TYPE_OPTIONS: { value: LibraryFileTypeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'jpeg', label: 'JPEG' },
  { value: 'png', label: 'PNG' },
  { value: 'raw', label: 'RAW' },
  { value: 'psd', label: 'PSD' },
  { value: 'tiff', label: 'TIFF' },
  { value: 'webp', label: 'WebP' },
  { value: 'heic', label: 'HEIC/AVIF' },
];

export const LibraryOrgToolbar: React.FC<LibraryOrgToolbarProps> = ({
  visible,
  searchQuery,
  sortBy,
  filters,
  filterPanelOpen,
  topTags,
  unscannedTagCount,
  scanState,
  tagModelProgress,
  tagModelError,
  onSearchChange,
  onClearSearch,
  onSortChange,
  onToggleFilterPanel,
  onFiltersChange,
  onClearAllFiltersAndSearch,
  onScanLibrary,
  onPauseResumeScan,
  onCancelScan,
  onDismissTagError,
}) => {
  let activeFilterCount = 0;
  if (filters.minRating > 0) activeFilterCount += 1;
  if (filters.flag !== 'all') activeFilterCount += 1;
  if (filters.editedOnly) activeFilterCount += 1;
  if (filters.fileType !== 'all') activeFilterCount += 1;
  if (filters.tag) activeFilterCount += 1;

  const chips: { key: string; label: string; ariaLabel: string; onClear: () => void }[] = [];
  if (searchQuery.trim()) {
    chips.push({
      key: 'search',
      label: `Search: "${searchQuery.trim()}"`,
      ariaLabel: 'Clear search filter',
      onClear: onClearSearch,
    });
  }
  if (filters.tag) {
    chips.push({
      key: 'tag',
      label: `Tag: #${filters.tag}`,
      ariaLabel: `Clear tag filter ${filters.tag}`,
      onClear: () => onFiltersChange({ ...filters, tag: null }),
    });
  }
  if (filters.minRating > 0) {
    chips.push({
      key: 'rating',
      label: filters.minRating === 5 ? '5★' : `${filters.minRating}★+`,
      ariaLabel: 'Clear rating filter',
      onClear: () => onFiltersChange({ ...filters, minRating: 0 }),
    });
  }
  if (filters.flag !== 'all') {
    const flagText =
      filters.flag === 'picked'
        ? 'Picked'
        : filters.flag === 'rejected'
          ? 'Rejected'
          : 'Unflagged';
    chips.push({
      key: 'flag',
      label: `Flag: ${flagText}`,
      ariaLabel: 'Clear flag filter',
      onClear: () => onFiltersChange({ ...filters, flag: 'all' }),
    });
  }
  if (filters.fileType !== 'all') {
    const typeOpt = FILE_TYPE_OPTIONS.find((t) => t.value === filters.fileType);
    chips.push({
      key: 'fileType',
      label: `Type: ${typeOpt ? typeOpt.label : filters.fileType.toUpperCase()}`,
      ariaLabel: 'Clear file type filter',
      onClear: () => onFiltersChange({ ...filters, fileType: 'all' }),
    });
  }
  if (filters.editedOnly) {
    chips.push({
      key: 'edited',
      label: 'Edited only',
      ariaLabel: 'Clear edited filter',
      onClear: () => onFiltersChange({ ...filters, editedOnly: false }),
    });
  }

  return (
    <section
      className={visible ? 'library-org-toolbar' : 'library-org-toolbar is-hidden'}
      id="library-org-toolbar"
      data-tutorial="library"
      aria-label="Search, sort, and filter photos"
    >
      <div className="library-search-row" data-tutorial="search-by-content">
        <div className="library-search-box">
          <svg className="library-search-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
          </svg>
          <input
            type="search"
            id="library-search-input"
            className="library-search-input"
            placeholder="Search name or content (dog, beach, sunset)…"
            aria-label="Search photos by file name or content tag"
            autoComplete="off"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          <button
            type="button"
            id="library-search-clear-btn"
            className={
              searchQuery ? 'library-search-clear-btn' : 'library-search-clear-btn is-hidden'
            }
            aria-label="Clear search text"
            onClick={onClearSearch}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>

        <select
          id="library-sort-select"
          className="library-sort-select"
          aria-label="Sort photos"
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value as LibrarySortBy)}
        >
          <option value="date_imported_desc">Imported: Newest</option>
          <option value="date_imported_asc">Imported: Oldest</option>
          <option value="date_taken_desc">Taken: Newest</option>
          <option value="date_taken_asc">Taken: Oldest</option>
          <option value="name_asc">Name: A–Z</option>
          <option value="rating_desc">Rating: High</option>
        </select>

        <button
          type="button"
          id="library-filter-toggle-btn"
          className={
            filterPanelOpen || activeFilterCount > 0
              ? 'btn btn-secondary library-filter-toggle-btn is-active'
              : 'btn btn-secondary library-filter-toggle-btn'
          }
          aria-expanded={filterPanelOpen}
          aria-controls="library-filter-panel"
          aria-label="Toggle library filters"
          onClick={onToggleFilterPanel}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 18h4v-2h-4v2zM3 6v2h18V6H3zm3 7h12v-2H6v2z" />
          </svg>
          <span>Filter</span>
          <span
            className={activeFilterCount > 0 ? 'filter-count-dot' : 'filter-count-dot is-hidden'}
            id="library-filter-badge"
          >
            {activeFilterCount}
          </span>
        </button>

        <button
          type="button"
          id="library-scan-tags-btn"
          className={
            scanState.active
              ? 'btn btn-secondary library-scan-btn is-scanning'
              : 'btn btn-secondary library-scan-btn'
          }
          disabled={scanState.active}
          title={
            unscannedTagCount > 0
              ? `Scan ${unscannedTagCount} photo${unscannedTagCount === 1 ? '' : 's'} on-device for content search`
              : 'All library photos have been scanned for content tags'
          }
          onClick={onScanLibrary}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58.55 0 1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41 0-.55-.23-1.06-.59-1.42zM5.5 7C4.67 7 4 6.33 4 5.5S4.67 4 5.5 4 7 4.67 7 5.5 6.33 7 5.5 7z" />
          </svg>
          <span>{scanState.active ? 'Scanning…' : 'Scan library'}</span>
          {!scanState.active && unscannedTagCount > 0 && (
            <span className="scan-count-dot" id="library-unscanned-badge">
              {unscannedTagCount}
            </span>
          )}
        </button>
      </div>

      {(scanState.active || tagModelProgress) && (
        <div className="library-scan-banner" id="library-scan-banner" role="status">
          <div className="library-scan-banner-head">
            <div className="library-scan-banner-copy">
              <strong className="library-scan-banner-title">
                {tagModelProgress
                  ? tagModelProgress.label
                  : scanState.paused
                    ? `Paused (${scanState.scanned} / ${scanState.total})`
                    : `Scanning ${scanState.scanned} / ${scanState.total}`}
              </strong>
              {!tagModelProgress && scanState.currentName && (
                <span className="library-scan-banner-sub">{scanState.currentName}</span>
              )}
            </div>
            {scanState.active && (
              <div className="library-scan-banner-actions">
                <button
                  type="button"
                  id="library-scan-pause-btn"
                  className="btn btn-secondary btn-compact"
                  onClick={onPauseResumeScan}
                >
                  {scanState.paused ? 'Resume' : 'Pause'}
                </button>
                <button
                  type="button"
                  id="library-scan-cancel-btn"
                  className="btn btn-ghost btn-compact"
                  onClick={onCancelScan}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <div className="library-scan-progress-track">
            <div
              className="library-scan-progress-fill"
              style={{
                width: `${
                  tagModelProgress
                    ? Math.max(4, Math.min(100, tagModelProgress.pct))
                    : scanState.total > 0
                      ? Math.max(3, Math.round((scanState.scanned / scanState.total) * 100))
                      : 0
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {tagModelError && (
        <div className="library-tag-error-banner" id="library-tag-error-banner" role="alert">
          <span>{tagModelError}</span>
          <button
            type="button"
            className="btn btn-ghost btn-compact"
            aria-label="Dismiss tagging notice"
            onClick={onDismissTagError}
          >
            Dismiss
          </button>
        </div>
      )}

      {(topTags.length > 0 || filters.tag) && (
        <div
          className="library-tag-chips-bar"
          id="library-tag-chips-bar"
          aria-label="Filter by content tags"
        >
          <span className="library-tag-chips-label">Tags</span>
          {topTags.map((item) => {
            const isSelected = filters.tag === item.tag;
            return (
              <button
                key={item.tag}
                type="button"
                className={isSelected ? 'library-content-tag-chip is-active' : 'library-content-tag-chip'}
                aria-pressed={isSelected}
                onClick={() =>
                  onFiltersChange({
                    ...filters,
                    tag: isSelected ? null : item.tag,
                  })
                }
              >
                <span>{item.tag}</span>
                <span className="library-content-tag-count">{item.count}</span>
              </button>
            );
          })}
          {(filters.tag || searchQuery.trim() || activeFilterCount > 0) && (
            <button
              type="button"
              id="library-tag-clear-filters-btn"
              className="library-clear-filters-chip"
              onClick={onClearAllFiltersAndSearch}
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      <div
        className={filterPanelOpen ? 'library-filter-panel' : 'library-filter-panel is-hidden'}
        id="library-filter-panel"
      >
        <div className="filter-group">
          <span className="filter-group-label">Rating</span>
          <div className="filter-pills-row" role="radiogroup" aria-label="Minimum star rating">
            {RATING_OPTIONS.map((opt) => {
              const isActive = filters.minRating === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={isActive ? 'filter-pill is-active' : 'filter-pill'}
                  data-filter-rating={opt.value}
                  role="radio"
                  aria-checked={isActive}
                  onClick={() => onFiltersChange({ ...filters, minRating: opt.value })}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="filter-group">
          <span className="filter-group-label">Flag</span>
          <div className="filter-pills-row" role="radiogroup" aria-label="Filter by flag">
            {FLAG_OPTIONS.map((opt) => {
              const isActive = filters.flag === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={isActive ? 'filter-pill is-active' : 'filter-pill'}
                  data-filter-flag={opt.value}
                  role="radio"
                  aria-checked={isActive}
                  onClick={() => onFiltersChange({ ...filters, flag: opt.value })}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="filter-group">
          <span className="filter-group-label">File type</span>
          <div className="filter-pills-row" role="radiogroup" aria-label="Filter by file format">
            {FILE_TYPE_OPTIONS.map((opt) => {
              const isActive = filters.fileType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={isActive ? 'filter-pill is-active' : 'filter-pill'}
                  data-filter-type={opt.value}
                  role="radio"
                  aria-checked={isActive}
                  onClick={() => onFiltersChange({ ...filters, fileType: opt.value })}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="filter-toggle-row">
          <span className="filter-group-label">Edited photos only</span>
          <button
            type="button"
            id="filter-edited-toggle"
            className={filters.editedOnly ? 'mask-toggle-btn is-active' : 'mask-toggle-btn'}
            role="switch"
            aria-checked={filters.editedOnly}
            aria-label="Filter to edited photos only"
            onClick={() => onFiltersChange({ ...filters, editedOnly: !filters.editedOnly })}
          >
            {filters.editedOnly ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      <div
        className={chips.length > 0 ? 'library-active-chips' : 'library-active-chips is-hidden'}
        id="library-active-chips"
        aria-label="Active filters"
      >
        {chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            className="filter-chip"
            aria-label={chip.ariaLabel}
            onClick={chip.onClear}
          >
            <span>{chip.label}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        ))}
        {chips.length > 1 && (
          <button
            type="button"
            className="filter-clear-all-btn"
            onClick={onClearAllFiltersAndSearch}
          >
            Clear all
          </button>
        )}
      </div>
    </section>
  );
};
