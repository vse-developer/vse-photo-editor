import React, { useState } from 'react';
import { formatCloudBytes } from '../../engine/driveSync';
import type { AlbumRecord, PhotoRecord } from '../../types/editor';
import type { ContentTagModelProgress } from '../../engine/contentTagging';

interface PhotoInfoModalProps {
  open: boolean;
  photo: PhotoRecord | null;
  albums: AlbumRecord[];
  thumbUrl: string | null;
  scanningSingle: boolean;
  modelProgress: ContentTagModelProgress | null;
  scanError: string | null;
  onClose: () => void;
  onRemoveTag: (photo: PhotoRecord, tag: string) => void;
  onAddCustomTag: (photo: PhotoRecord, tag: string) => void;
  onScanPhotoTags: (photo: PhotoRecord) => void;
}

export const PhotoInfoModal: React.FC<PhotoInfoModalProps> = ({
  open,
  photo,
  albums,
  thumbUrl,
  scanningSingle,
  modelProgress,
  scanError,
  onClose,
  onRemoveTag,
  onAddCustomTag,
  onScanPhotoTags,
}) => {
  const [newTagInput, setNewTagInput] = useState('');

  if (!open || !photo) {
    return null;
  }

  const tags = Array.isArray(photo.tags) ? photo.tags : [];
  const albumNames = (photo.albumIds || [])
    .map((id) => albums.find((a) => a.id === id)?.name)
    .filter((name): name is string => Boolean(name));

  const handleSubmitTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagInput.trim();
    if (!clean) return;
    onAddCustomTag(photo, clean);
    setNewTagInput('');
  };

  const dateTakenText =
    photo.dateTaken && photo.dateTaken > 0
      ? new Date(photo.dateTaken).toLocaleString()
      : new Date(photo.createdAt || Date.now()).toLocaleString();

  return (
    <div
      className="modal-backdrop"
      id="photo-info-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-info-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card photo-info-card">
        <div className="settings-header">
          <h2 className="modal-title" id="photo-info-title">
            Photo Info &amp; Tags
          </h2>
          <button
            type="button"
            id="photo-info-close-btn"
            className="btn btn-icon-only btn-ghost"
            aria-label="Close photo info"
            onClick={onClose}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>

        <div className="photo-info-summary">
          {thumbUrl ? (
            <img src={thumbUrl} alt={photo.name} className="photo-info-thumb" />
          ) : (
            <div className="photo-info-thumb photo-info-thumb-empty" aria-hidden="true">
              IMG
            </div>
          )}
          <div className="photo-info-meta">
            <strong className="photo-info-filename" title={photo.name}>
              {photo.name}
            </strong>
            <span className="photo-info-line">
              {photo.width} × {photo.height} px
              {photo.originalFormat ? ` • ${photo.originalFormat.toUpperCase()}` : ''}
              {photo.originalSize ? ` • ${formatCloudBytes(photo.originalSize)}` : ''}
            </span>
            <span className="photo-info-line">Date: {dateTakenText}</span>
            <span className="photo-info-line">
              Rating: {photo.rating > 0 ? `${photo.rating}★` : 'None'}
              {photo.flag && photo.flag !== 'none' ? ` • ${photo.flag}` : ''}
              {albumNames.length > 0 ? ` • ${albumNames.join(', ')}` : ''}
            </span>
          </div>
        </div>

        <div className="photo-info-tags-section">
          <div className="photo-info-tags-head">
            <span className="batch-option-label">Content Tags ({tags.length})</span>
            <button
              type="button"
              id="photo-info-scan-btn"
              className="btn btn-secondary btn-compact"
              disabled={scanningSingle || Boolean(photo.cloudOnly)}
              onClick={() => onScanPhotoTags(photo)}
            >
              {scanningSingle
                ? 'Scanning…'
                : photo.tagsScannedAt && photo.tagsScannedAt > 0
                  ? 'Rescan tags'
                  : 'Auto-tag now'}
            </button>
          </div>

          {modelProgress && (
            <div className="photo-info-progress" role="status">
              <div className="photo-info-progress-row">
                <span>{modelProgress.label}</span>
                <span>{modelProgress.pct}%</span>
              </div>
              <div className="batch-progress-track">
                <div
                  className="batch-progress-fill"
                  style={{ width: `${Math.max(4, Math.min(100, modelProgress.pct))}%` }}
                />
              </div>
            </div>
          )}

          {scanError && (
            <p className="photo-info-error" role="alert">
              {scanError}
            </p>
          )}

          {tags.length > 0 ? (
            <div className="photo-info-tags-list" id="photo-info-tags-list">
              {tags.map((item) => {
                const isCustom = item.source === 'custom';
                return (
                  <span
                    key={item.tag}
                    className={
                      isCustom ? 'photo-tag-chip is-custom' : 'photo-tag-chip is-auto'
                    }
                    title={
                      isCustom
                        ? 'Custom tag'
                        : `Auto tag (${Math.round(item.confidence * 100)}% confidence)`
                    }
                  >
                    <span className="photo-tag-text">{item.tag}</span>
                    {!isCustom && (
                      <span className="photo-tag-conf">
                        {Math.round(item.confidence * 100)}%
                      </span>
                    )}
                    <button
                      type="button"
                      className="photo-tag-remove-btn"
                      aria-label={`Remove tag ${item.tag}`}
                      onClick={() => onRemoveTag(photo, item.tag)}
                    >
                      ×
                    </button>
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="photo-info-empty-tags">
              No content tags yet. Tap &ldquo;Auto-tag now&rdquo; or add your own custom tag below.
            </p>
          )}

          <form className="photo-info-add-form" onSubmit={handleSubmitTag}>
            <input
              type="text"
              id="photo-info-tag-input"
              className="modal-input photo-info-tag-input"
              maxLength={40}
              placeholder="Add custom tag (e.g. vacation, family)…"
              aria-label="New custom tag"
              value={newTagInput}
              onChange={(e) => setNewTagInput(e.target.value)}
            />
            <button
              type="submit"
              id="photo-info-add-tag-btn"
              className="btn btn-primary btn-compact"
              disabled={!newTagInput.trim()}
            >
              Add tag
            </button>
          </form>

          <p className="photo-info-privacy-note">
            All auto-tagging runs 100% locally in your browser — photos never leave your device.
          </p>
        </div>
      </div>
    </div>
  );
};
