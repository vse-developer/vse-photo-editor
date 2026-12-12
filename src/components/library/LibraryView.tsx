import React from 'react';
import { BackupReminderBanner } from './BackupReminderBanner';
import { AlbumsSection } from './AlbumsSection';
import { LibraryOrgToolbar, type LibraryScanStateUi } from './LibraryOrgToolbar';
import { LibraryGrid } from './LibraryGrid';
import { LibraryBatchBar } from './LibraryBatchBar';
import type { ContentTagModelProgress, LibraryTagCount } from '../../engine/contentTagging';
import type {
  AlbumRecord,
  CloudAuthStatus,
  CloudTransferProgress,
  LibraryFilters,
  LibrarySortBy,
  PhotoRecord,
} from '../../types/editor';

export interface ImportNoticeItem {
  id: string;
  fileName: string;
  fileSizeLabel: string;
  reason: string;
  variant: 'error' | 'warning';
}

function lazyPreloadGisScript(): void {
  void import('../../engine/googleAuth')
    .then((mod) => mod.preloadGisScript())
    .catch(() => undefined);
}

interface LibraryViewProps {
  visible: boolean;
  photos: PhotoRecord[];
  allPhotos: PhotoRecord[];
  totalPhotoCount: number;
  albums: AlbumRecord[];
  activeAlbumId: string | null;
  hasActiveEditorPhoto: boolean;
  isSelectMode: boolean;
  selectedPhotoIds: Set<string>;
  thumbUrls: Map<string, string>;
  searchQuery: string;
  sortBy: LibrarySortBy;
  filters: LibraryFilters;
  filterPanelOpen: boolean;
  hasCopiedEdits: boolean;
  backupReminderVisible: boolean;
  backupReminderText: string;
  cloudConnected: boolean;
  cloudAuthStatus: CloudAuthStatus;
  cloudOnlyCount: number;
  cloudTransferProgress: CloudTransferProgress | null;
  cloudRestoringAll: boolean;
  onCloudReconnect: () => void;
  onRestoreAllFromCloud: () => void;
  onOpenEditor: () => void;
  onToggleSelectMode: (enabled: boolean) => void;
  onToggleSelectAll: () => void;
  onImportClick: () => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
  onDismissBackupReminder: () => void;
  onSelectAlbum: (albumId: string | null) => void;
  onNewAlbum: () => void;
  onRenameAlbum: (album: AlbumRecord) => void;
  onDeleteAlbum: (album: AlbumRecord) => void;
  onSearchChange: (q: string) => void;
  onClearSearch: () => void;
  onSortChange: (s: LibrarySortBy) => void;
  onToggleFilterPanel: () => void;
  onFiltersChange: (f: LibraryFilters) => void;
  onClearAllFiltersAndSearch: () => void;
  onCardClick: (photo: PhotoRecord) => void;
  onShowPhotoInfo: (photo: PhotoRecord) => void;
  onDeletePhoto: (photo: PhotoRecord) => void;
  onBatchPaste: () => void;
  onBatchReset: () => void;
  onAddToAlbum: () => void;
  onRemoveFromAlbum: () => void;
  onBatchExport: () => void;
  topTags: LibraryTagCount[];
  unscannedTagCount: number;
  scanState: LibraryScanStateUi;
  tagModelProgress: ContentTagModelProgress | null;
  tagModelError: string | null;
  onScanLibrary: () => void;
  onPauseResumeScan: () => void;
  onCancelScan: () => void;
  onDismissTagError: () => void;
  importNotices: ImportNoticeItem[];
  onDismissImportNotice: (id: string) => void;
  onDismissAllImportNotices: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  visible,
  photos,
  allPhotos,
  totalPhotoCount,
  albums,
  activeAlbumId,
  hasActiveEditorPhoto,
  isSelectMode,
  selectedPhotoIds,
  thumbUrls,
  searchQuery,
  sortBy,
  filters,
  filterPanelOpen,
  hasCopiedEdits,
  backupReminderVisible,
  backupReminderText,
  cloudConnected,
  cloudAuthStatus,
  cloudOnlyCount,
  cloudTransferProgress,
  cloudRestoringAll,
  onCloudReconnect,
  onRestoreAllFromCloud,
  onOpenEditor,
  onToggleSelectMode,
  onToggleSelectAll,
  onImportClick,
  onOpenSettings,
  onOpenTutorial,
  onDismissBackupReminder,
  onSelectAlbum,
  onNewAlbum,
  onRenameAlbum,
  onDeleteAlbum,
  onSearchChange,
  onClearSearch,
  onSortChange,
  onToggleFilterPanel,
  onFiltersChange,
  onClearAllFiltersAndSearch,
  onCardClick,
  onShowPhotoInfo,
  onDeletePhoto,
  onBatchPaste,
  onBatchReset,
  onAddToAlbum,
  onRemoveFromAlbum,
  onBatchExport,
  topTags,
  unscannedTagCount,
  scanState,
  tagModelProgress,
  tagModelError,
  onScanLibrary,
  onPauseResumeScan,
  onCancelScan,
  onDismissTagError,
  importNotices,
  onDismissImportNotice,
  onDismissAllImportNotices,
}) => {
  const hasFiltersOrSearch = Boolean(
    searchQuery.trim() ||
      filters.minRating > 0 ||
      filters.flag !== 'all' ||
      filters.editedOnly ||
      filters.fileType !== 'all' ||
      filters.tag
  );
  const countLabel =
    totalPhotoCount === 0
      ? 'Library'
      : hasFiltersOrSearch || activeAlbumId
        ? photos.length === 1
          ? `1 of ${totalPhotoCount}`
          : `${photos.length} of ${totalPhotoCount} photos`
        : totalPhotoCount === 1
          ? '1 photo'
          : `${totalPhotoCount} photos`;

  const allSelected = photos.length > 0 && selectedPhotoIds.size === photos.length;
  const showOrgSections = totalPhotoCount > 0 || albums.length > 0;
  const showEmptyLibrary = totalPhotoCount === 0 && !activeAlbumId;
  const showNoResults = !showEmptyLibrary && photos.length === 0;
  const currentAlbum = activeAlbumId ? albums.find((a) => a.id === activeAlbumId) || null : null;

  return (
    <div className={visible ? 'app-shell' : 'app-shell is-hidden'} id="library-view">
      <header className="top-bar library-top-bar">
        <div
          className={isSelectMode ? 'brand is-hidden' : 'brand'}
          id="library-brand"
          data-tutorial="library-fallback"
        >
          <img src="./icons/icon-192.png" alt="VSE Photo Editor icon" className="brand-icon" />
          <div className="brand-text">
            <span className="brand-title">VSE Photo Editor</span>
            <span className="brand-meta" id="library-count">
              {countLabel}
            </span>
          </div>
        </div>

        <div
          className={isSelectMode ? 'top-actions is-hidden' : 'top-actions'}
          id="library-normal-actions"
        >
          <button
            type="button"
            id="open-editor-btn"
            className={hasActiveEditorPhoto ? 'btn btn-secondary' : 'btn btn-secondary is-hidden'}
            aria-label="Switch to photo editor"
            onClick={onOpenEditor}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1.003 1.003 0 0 0 0-1.42l-2.34-2.34a1.003 1.003 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z" />
            </svg>
            <span>Editor</span>
          </button>

          <button
            type="button"
            id="library-select-btn"
            className={photos.length > 0 ? 'btn btn-secondary' : 'btn btn-secondary is-hidden'}
            aria-label="Select multiple photos for batch export"
            onClick={() => onToggleSelectMode(true)}
          >
            <span>Select</span>
          </button>

          <button
            type="button"
            id="library-import-btn"
            data-tutorial="import"
            className="btn btn-primary"
            aria-label="Import photo from gallery or camera"
            onClick={onImportClick}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
            </svg>
            <span>Import</span>
          </button>

          {cloudConnected && cloudAuthStatus === 'needs_reconnect' && (
            <button
              type="button"
              id="library-cloud-reconnect-btn"
              className="btn btn-secondary btn-compact cloud-reconnect-chip"
              title="Reconnect Google Drive sync"
              onPointerDown={() => lazyPreloadGisScript()}
              onClick={onCloudReconnect}
            >
              Reconnect
            </button>
          )}

          <button
            type="button"
            id="library-tutorial-btn"
            className="btn btn-icon-only btn-secondary"
            aria-label="Start interactive tutorial"
            title="Interactive Tutorial"
            onClick={onOpenTutorial}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z" />
            </svg>
          </button>

          <button
            type="button"
            id="library-settings-btn"
            className="btn btn-icon-only btn-secondary"
            aria-label="Open settings"
            onClick={onOpenSettings}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
            </svg>
          </button>
        </div>

        <div
          className={isSelectMode ? 'library-select-toolbar' : 'library-select-toolbar is-hidden'}
          id="library-select-toolbar"
        >
          <span className="library-selection-count" id="library-selection-count">
            {selectedPhotoIds.size} selected
          </span>
          <div className="top-actions">
            <button
              type="button"
              id="library-select-all-btn"
              className="btn btn-secondary btn-compact"
              aria-label="Select all photos"
              onClick={onToggleSelectAll}
            >
              {allSelected ? 'Deselect all' : 'Select all'}
            </button>
            <button
              type="button"
              id="library-cancel-select-btn"
              className="btn btn-ghost btn-compact"
              aria-label="Cancel selection"
              onClick={() => onToggleSelectMode(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      </header>

      <main
        className={
          isSelectMode && selectedPhotoIds.size > 0
            ? 'library-stage has-batch-bar'
            : 'library-stage'
        }
        id="library-stage"
      >
        <BackupReminderBanner
          visible={backupReminderVisible}
          text={backupReminderText}
          onBackupClick={onOpenSettings}
          onDismiss={onDismissBackupReminder}
        />

        {importNotices.length > 0 && (
          <div
            id="import-status-banner"
            className={
              importNotices.some((n) => n.variant === 'error')
                ? 'import-status-banner'
                : 'import-status-banner is-warning'
            }
            role="alert"
            aria-live="assertive"
          >
            <div className="import-status-banner-head">
              <span className="import-status-banner-title">
                {importNotices.some((n) => n.variant === 'error')
                  ? 'Photo Import Problem'
                  : 'Storage Notice (Kept Open in Session)'}
              </span>
              <button
                type="button"
                id="import-status-dismiss-all"
                className="import-status-dismiss-all"
                onClick={onDismissAllImportNotices}
              >
                Dismiss
              </button>
            </div>
            <ul className="import-status-list">
              {importNotices.map((notice) => (
                <li key={notice.id} className="import-status-item">
                  <div className="import-status-item-copy">
                    <span className="import-status-file">
                      {notice.fileName}
                      {notice.fileSizeLabel && (
                        <span className="import-status-size">({notice.fileSizeLabel})</span>
                      )}
                    </span>
                    <span className="import-status-reason">{notice.reason}</span>
                  </div>
                  <button
                    type="button"
                    className="import-status-item-close"
                    aria-label={`Dismiss notice for ${notice.fileName}`}
                    onClick={() => onDismissImportNotice(notice.id)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {cloudOnlyCount > 0 && (
          <div className="library-cloud-restore-bar" role="status">
            <div className="backup-reminder-copy">
              <strong className="library-cloud-restore-title">
                {cloudRestoringAll && cloudTransferProgress
                  ? `Restoring ${cloudTransferProgress.currentIndex} of ${cloudTransferProgress.totalCount}: ${cloudTransferProgress.currentName}`
                  : `${cloudOnlyCount} photo${cloudOnlyCount === 1 ? '' : 's'} in cloud`}
              </strong>
              <span className="backup-reminder-text">
                Edits are loaded. Tap any photo to download it, or restore all originals.
              </span>
            </div>
            <button
              type="button"
              id="library-cloud-restore-all-btn"
              className="btn btn-primary btn-compact"
              disabled={cloudRestoringAll}
              onClick={onRestoreAllFromCloud}
            >
              {cloudRestoringAll ? 'Restoring…' : 'Restore all'}
            </button>
          </div>
        )}

        <AlbumsSection
          visible={showOrgSections}
          albums={albums}
          allPhotos={allPhotos}
          activeAlbumId={activeAlbumId}
          thumbUrls={thumbUrls}
          onSelectAlbum={onSelectAlbum}
          onNewAlbum={onNewAlbum}
          onRenameAlbum={onRenameAlbum}
          onDeleteAlbum={onDeleteAlbum}
        />

        <LibraryOrgToolbar
          visible={totalPhotoCount > 0}
          searchQuery={searchQuery}
          sortBy={sortBy}
          filters={filters}
          filterPanelOpen={filterPanelOpen}
          topTags={topTags}
          unscannedTagCount={unscannedTagCount}
          scanState={scanState}
          tagModelProgress={tagModelProgress}
          tagModelError={tagModelError}
          onSearchChange={onSearchChange}
          onClearSearch={onClearSearch}
          onSortChange={onSortChange}
          onToggleFilterPanel={onToggleFilterPanel}
          onFiltersChange={onFiltersChange}
          onClearAllFiltersAndSearch={onClearAllFiltersAndSearch}
          onScanLibrary={onScanLibrary}
          onPauseResumeScan={onPauseResumeScan}
          onCancelScan={onCancelScan}
          onDismissTagError={onDismissTagError}
        />

        <section
          className={showEmptyLibrary ? 'empty-state' : 'empty-state is-hidden'}
          id="library-empty-state"
          aria-label="Empty library"
        >
          <div className="empty-emblem" aria-hidden="true">
            <svg viewBox="0 0 64 64" className="empty-svg">
              <circle
                cx="32"
                cy="32"
                r="24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray="6 4"
                opacity="0.5"
              />
              <path
                d="M22 20h6l2-3h8l2 3h6a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4V24a4 4 0 0 1 4-4zm10 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm0-3.2a4.8 4.8 0 1 1 0-9.6 4.8 4.8 0 0 1 0 9.6z"
                fill="currentColor"
              />
            </svg>
          </div>
          <h1 className="empty-title">Your Photo Library</h1>
          <p className="empty-subtitle">
            Import a photo to begin non-destructive editing. Originals and edit history stay saved
            locally on your device.
          </p>
          <button
            type="button"
            id="library-empty-import-btn"
            className="btn btn-hero"
            onClick={onImportClick}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z" />
            </svg>
            <span>Import Photo</span>
          </button>
          <p className="empty-hint">Supports phone gallery &amp; camera</p>
        </section>

        <section
          className={showNoResults ? 'library-no-results' : 'library-no-results is-hidden'}
          id="library-no-results-state"
          aria-live="polite"
        >
          <p className="library-no-results-title" id="library-no-results-title">
            {currentAlbum && !hasFiltersOrSearch
              ? `No photos in "${currentAlbum.name}"`
              : 'No matching photos'}
          </p>
          <p className="library-no-results-subtitle" id="library-no-results-subtitle">
            {currentAlbum && !hasFiltersOrSearch
              ? 'Use Select -> Add to album from All Photos to organize photos here.'
              : 'Try clearing search or filter options.'}
          </p>
          <button
            type="button"
            id="library-no-results-clear-btn"
            className={hasFiltersOrSearch ? 'btn btn-secondary' : 'btn btn-secondary is-hidden'}
            onClick={onClearAllFiltersAndSearch}
          >
            Clear filters
          </button>
        </section>

        <LibraryGrid
          visible={photos.length > 0}
          photos={photos}
          isSelectMode={isSelectMode}
          selectedPhotoIds={selectedPhotoIds}
          thumbUrls={thumbUrls}
          onCardClick={onCardClick}
          onShowPhotoInfo={onShowPhotoInfo}
          onDeletePhoto={onDeletePhoto}
        />
      </main>

      <LibraryBatchBar
        visible={isSelectMode && selectedPhotoIds.size > 0}
        selectedCount={selectedPhotoIds.size}
        hasCopiedEdits={hasCopiedEdits}
        inAlbum={Boolean(activeAlbumId)}
        onBatchPaste={onBatchPaste}
        onBatchReset={onBatchReset}
        onAddToAlbum={onAddToAlbum}
        onRemoveFromAlbum={onRemoveFromAlbum}
        onBatchExport={onBatchExport}
      />
    </div>
  );
};
