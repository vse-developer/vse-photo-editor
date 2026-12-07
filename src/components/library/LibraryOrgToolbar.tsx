import React from 'react';
import type {
  LibraryFileTypeFilter,
  LibraryFilters,
  LibrarySortBy,
} from '../../types/editor';

interface LibraryOrgToolbarProps {
  visible: boolean;
  searchQuery: string;
  sortBy: LibrarySortBy;
  filters: LibraryFilters;
  filterPanelOpen: boolean;
  onSearchChange: (q: string) => void;
  onClearSearch: () => void;
  onSortChange: (sortBy: LibrarySortBy) => void;
  onToggleFilterPanel: () => void;
  onFiltersChange: (next: LibraryFilters) => void;
  onClearAllFiltersAndSearch: () => void;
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
  onSearchChange,
  onClearSearch,
  onSortChange,
  onToggleFilterPanel,
  onFiltersChange,
  onClearAllFiltersAndSearch,
}) => {
  let activeFilterCount = 0;
  if (filters.minRating > 0) activeFilterCount += 1;
  if (filters.flag !== 'all') activeFilterCount += 1;
  if (filters.editedOnly) activeFilterCount += 1;
  if (filters.fileType !== 'all') activeFilterCount += 1;

  const chips: { key: string; label: string; ariaLabel: string; onClear: () => void }[] = [];
  if (searchQuery.trim()) {
    chips.push({
      key: 'search',
      label: `Search: "${searchQuery.trim()}"`,
      ariaLabel: 'Clear search filter',
      onClear: onClearSearch,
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
      <div className="library-search-row">
        <div className="library-search-box">
          <svg className="library-search-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
          </svg>
          <input
            type="search"
            id="library-search-input"
            className="library-search-input"
            placeholder="Search by file name…"
            aria-label="Search photos by file name"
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
      </div>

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
