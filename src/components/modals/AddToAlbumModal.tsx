import React, { useEffect, useState } from 'react';
import type { AlbumRecord, PhotoRecord } from '../../types/editor';

interface AddToAlbumModalProps {
  open: boolean;
  albums: AlbumRecord[];
  selectedPhotos: PhotoRecord[];
  onNewAlbumClick: () => void;
  onCancel: () => void;
  onConfirm: (albumIds: string[]) => void;
}

export const AddToAlbumModal: React.FC<AddToAlbumModalProps> = ({
  open,
  albums,
  selectedPhotos,
  onNewAlbumClick,
  onCancel,
  onConfirm,
}) => {
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) {
      setCheckedIds(new Set());
    }
  }, [open]);

  const toggleAlbum = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="add-to-album-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-to-album-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-card batch-export-card">
        <div className="settings-header">
          <h2 className="modal-title" id="add-to-album-title">
            Add to Album
          </h2>
          <button
            type="button"
            id="add-to-album-new-btn"
            className="btn btn-secondary btn-compact"
            aria-label="Create new album"
            onClick={onNewAlbumClick}
          >
            + New album
          </button>
        </div>
        <p className="modal-subtitle" id="add-to-album-subtitle">
          {selectedPhotos.length === 1
            ? 'Choose one or more albums for the selected photo.'
            : `Choose one or more albums for ${selectedPhotos.length} selected photos.`}
        </p>
        <div className="add-to-album-list" id="add-to-album-list" role="group" aria-label="Albums">
          {albums.length === 0 ? (
            <p className="add-to-album-empty">
              No albums yet. Tap &quot;+ New album&quot; above to create one.
            </p>
          ) : (
            albums.map((album) => {
              const alreadyInCount = selectedPhotos.filter(
                (p) => Array.isArray(p.albumIds) && p.albumIds.includes(album.id)
              ).length;
              return (
                <label key={album.id} className="add-to-album-row">
                  <span className="add-to-album-row-left">
                    <input
                      type="checkbox"
                      className="modal-checkbox"
                      checked={checkedIds.has(album.id)}
                      onChange={() => toggleAlbum(album.id)}
                    />
                    <span className="add-to-album-row-name">{album.name}</span>
                  </span>
                  {alreadyInCount > 0 && (
                    <span className="add-to-album-row-count">
                      {alreadyInCount === selectedPhotos.length
                        ? 'Already added'
                        : `${alreadyInCount} in album`}
                    </span>
                  )}
                </label>
              );
            })
          )}
        </div>
        <div className="modal-actions">
          <button
            type="button"
            id="add-to-album-cancel-btn"
            className="btn btn-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            id="add-to-album-confirm-btn"
            className="btn btn-primary"
            disabled={albums.length === 0 || checkedIds.size === 0}
            onClick={() => onConfirm(Array.from(checkedIds))}
          >
            Add
          </button>
        </div>
      </div>
    </div>
  );
};
