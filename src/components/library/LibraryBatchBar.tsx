import React from 'react';

interface LibraryBatchBarProps {
  visible: boolean;
  selectedCount: number;
  hasCopiedEdits: boolean;
  inAlbum: boolean;
  onBatchPaste: () => void;
  onBatchReset: () => void;
  onAddToAlbum: () => void;
  onRemoveFromAlbum: () => void;
  onBatchExport: () => void;
}

export const LibraryBatchBar: React.FC<LibraryBatchBarProps> = ({
  visible,
  selectedCount,
  hasCopiedEdits,
  inAlbum,
  onBatchPaste,
  onBatchReset,
  onAddToAlbum,
  onRemoveFromAlbum,
  onBatchExport,
}) => {
  return (
    <div
      className={visible ? 'library-batch-bar' : 'library-batch-bar is-hidden'}
      id="library-batch-bar"
    >
      <button
        type="button"
        id="library-batch-paste-btn"
        className="btn btn-secondary btn-batch-action"
        disabled={!hasCopiedEdits}
        aria-label="Paste edits to selected photos"
        onClick={onBatchPaste}
      >
        <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 2h-4.18C14.4.84 13.3 0 12 0c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm7 18H5V4h2v3h10V4h2v16z" />
        </svg>
        <span>Paste edits to selected</span>
      </button>

      <button
        type="button"
        id="library-batch-reset-btn"
        className="btn btn-secondary btn-batch-action"
        aria-label="Reset edits for selected photos"
        onClick={onBatchReset}
      >
        <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" />
        </svg>
        <span>Reset edits</span>
      </button>

      <button
        type="button"
        id="library-batch-album-btn"
        className="btn btn-secondary btn-batch-action"
        aria-label="Add selected photos to album"
        onClick={onAddToAlbum}
      >
        <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-1 8h-3v3h-2v-3h-3v-2h3V9h2v3h3v2z" />
        </svg>
        <span>Add to album</span>
      </button>

      <button
        type="button"
        id="library-batch-remove-album-btn"
        className={
          inAlbum
            ? 'btn btn-secondary btn-batch-action'
            : 'btn btn-secondary btn-batch-action is-hidden'
        }
        aria-label="Remove selected photos from this album"
        onClick={onRemoveFromAlbum}
      >
        <span>Remove</span>
      </button>

      <button
        type="button"
        id="library-batch-export-btn"
        className="btn btn-primary btn-batch-export"
        aria-label="Export selected photos"
        onClick={onBatchExport}
      >
        <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
        </svg>
        <span>Export</span>
        <span className="batch-export-count-pill" id="library-batch-count">
          {selectedCount}
        </span>
      </button>
    </div>
  );
};
