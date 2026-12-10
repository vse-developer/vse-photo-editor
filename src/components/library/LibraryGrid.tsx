import React from 'react';
import type { PhotoRecord } from '../../types/editor';

interface LibraryGridProps {
  visible: boolean;
  photos: PhotoRecord[];
  isSelectMode: boolean;
  selectedPhotoIds: Set<string>;
  thumbUrls: Map<string, string>;
  onCardClick: (photo: PhotoRecord) => void;
  onShowPhotoInfo: (photo: PhotoRecord) => void;
  onDeletePhoto: (photo: PhotoRecord) => void;
}

export const LibraryGrid: React.FC<LibraryGridProps> = ({
  visible,
  photos,
  isSelectMode,
  selectedPhotoIds,
  thumbUrls,
  onCardClick,
  onShowPhotoInfo,
  onDeletePhoto,
}) => {
  return (
    <div
      className={`${visible ? 'library-grid' : 'library-grid is-hidden'}${
        isSelectMode ? ' is-selecting' : ''
      }`}
      id="library-grid"
      role="list"
      aria-label="Imported photos"
    >
      {photos.map((photo) => {
        const isSelected = isSelectMode && selectedPhotoIds.has(photo.id);
        const rating = Math.max(0, Math.min(5, Math.round(photo.rating || 0)));
        const flag = photo.flag || 'none';
        const thumbUrl = thumbUrls.get(photo.id);
        const isCloudOnly = Boolean(photo.cloudOnly);
        const cardClass = [
          'library-card',
          isSelected ? 'is-selected' : '',
          flag === 'rejected' ? 'is-rejected' : '',
          isCloudOnly ? 'is-cloud-only' : '',
        ]
          .filter(Boolean)
          .join(' ');

        return (
          <div
            key={photo.id}
            className={cardClass}
            data-photo-id={photo.id}
            role="listitem"
            tabIndex={0}
            aria-selected={isSelected}
            aria-label={isSelectMode ? `Select ${photo.name}` : `Open ${photo.name}`}
            onClick={() => onCardClick(photo)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onCardClick(photo);
              }
            }}
          >
            {thumbUrl ? (
              <img
                className="library-thumb"
                src={thumbUrl}
                alt={photo.name || 'Imported photo'}
                loading="lazy"
                decoding="async"
              />
            ) : (
              <div className="library-thumb library-cloud-placeholder" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="library-cloud-placeholder-icon">
                  <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM17 13l-5 5-5-5h3V9h4v4h3z" />
                </svg>
                <span className="library-cloud-placeholder-name">{photo.name || 'Cloud photo'}</span>
              </div>
            )}

            {photo.hasEdits && <span className="edited-badge">Edited</span>}
            {isCloudOnly && (
              <span className="cloud-badge" title="Metadata & edits synced — tap to download original">
                In cloud
              </span>
            )}

            {(rating > 0 || flag === 'picked' || flag === 'rejected') && (
              <div className="library-thumb-org" aria-hidden="true">
                {rating > 0 && (
                  <span className="library-stars-overlay">
                    {Array.from({ length: rating }).map((_, idx) => (
                      <svg key={idx} viewBox="0 0 24 24">
                        <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
                      </svg>
                    ))}
                  </span>
                )}
                {(flag === 'picked' || flag === 'rejected') && (
                  <span
                    className={`library-flag-overlay ${
                      flag === 'picked' ? 'is-picked' : 'is-rejected'
                    }`}
                  >
                    {flag === 'picked' ? (
                      <svg viewBox="0 0 24 24">
                        <path d="M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6z" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24">
                        <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
                      </svg>
                    )}
                  </span>
                )}
              </div>
            )}

            <span className="library-select-check" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
              </svg>
            </span>

            <button
              type="button"
              className="library-info-btn"
              aria-label={`Photo info and tags for ${photo.name}`}
              title="Photo info & tags"
              onClick={(e) => {
                e.stopPropagation();
                onShowPhotoInfo(photo);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
              </svg>
            </button>

            <button
              type="button"
              className="library-delete-btn"
              aria-label="Delete photo from library"
              onClick={(e) => {
                e.stopPropagation();
                onDeletePhoto(photo);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
              </svg>
            </button>
          </div>
        );
      })}
    </div>
  );
};
