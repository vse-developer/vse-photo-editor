import React, { useMemo } from 'react';
import type { AlbumRecord, PhotoRecord } from '../../types/editor';

interface AlbumsSectionProps {
  visible: boolean;
  albums: AlbumRecord[];
  allPhotos: PhotoRecord[];
  activeAlbumId: string | null;
  thumbUrls: Map<string, string>;
  onSelectAlbum: (albumId: string | null) => void;
  onNewAlbum: () => void;
  onRenameAlbum: (album: AlbumRecord) => void;
  onDeleteAlbum: (album: AlbumRecord) => void;
}

export const AlbumsSection: React.FC<AlbumsSectionProps> = ({
  visible,
  albums,
  allPhotos,
  activeAlbumId,
  thumbUrls,
  onSelectAlbum,
  onNewAlbum,
  onRenameAlbum,
  onDeleteAlbum,
}) => {
  const { allCoverUrl, albumStats, currentAlbum } = useMemo(() => {
    const stats = new Map<string, { count: number; coverUrl: string | null }>();
    let firstCover: string | null = null;
    for (let i = 0; i < allPhotos.length; i += 1) {
      const p = allPhotos[i];
      const url = thumbUrls.get(p.id) || null;
      if (!firstCover && url) firstCover = url;
      if (Array.isArray(p.albumIds)) {
        for (let j = 0; j < p.albumIds.length; j += 1) {
          const aid = p.albumIds[j];
          let st = stats.get(aid);
          if (!st) {
            st = { count: 0, coverUrl: null };
            stats.set(aid, st);
          }
          st.count += 1;
          if (!st.coverUrl && url) {
            st.coverUrl = url;
          }
        }
      }
    }
    const active = activeAlbumId ? albums.find((a) => a.id === activeAlbumId) || null : null;
    return { allCoverUrl: firstCover, albumStats: stats, currentAlbum: active };
  }, [albums, allPhotos, activeAlbumId, thumbUrls]);

  const currentStats = currentAlbum ? albumStats.get(currentAlbum.id) || { count: 0 } : null;

  return (
    <section
      className={visible ? 'library-albums-section' : 'library-albums-section is-hidden'}
      id="library-albums-section"
      aria-label="Albums"
    >
      <div className="albums-header-row">
        <h2 className="albums-section-title">Albums</h2>
        <button
          type="button"
          id="new-album-btn"
          className="btn btn-secondary btn-new-album"
          aria-label="Create new album"
          onClick={onNewAlbum}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
          </svg>
          <span>New album</span>
        </button>
      </div>

      <div className="albums-strip" id="albums-strip" role="list" aria-label="Album list">
        <button
          type="button"
          className={activeAlbumId === null ? 'album-chip-card is-active' : 'album-chip-card'}
          role="listitem"
          aria-current={activeAlbumId === null ? 'true' : 'false'}
          onClick={() => onSelectAlbum(null)}
        >
          <span className="album-chip-cover">
            {allCoverUrl ? (
              <img src={allCoverUrl} alt="" loading="lazy" />
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z" />
              </svg>
            )}
          </span>
          <span className="album-chip-meta">
            <span className="album-chip-name">All Photos</span>
            <span className="album-chip-count">
              {allPhotos.length === 1 ? '1 photo' : `${allPhotos.length} photos`}
            </span>
          </span>
        </button>

        {albums.map((album) => {
          const st = albumStats.get(album.id) || { count: 0, coverUrl: null };
          const isActive = activeAlbumId === album.id;
          return (
            <button
              key={album.id}
              type="button"
              className={isActive ? 'album-chip-card is-active' : 'album-chip-card'}
              role="listitem"
              aria-current={isActive ? 'true' : 'false'}
              onClick={() => onSelectAlbum(album.id)}
            >
              <span className="album-chip-cover">
                {st.coverUrl ? (
                  <img src={st.coverUrl} alt="" loading="lazy" />
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z" />
                  </svg>
                )}
              </span>
              <span className="album-chip-meta">
                <span className="album-chip-name">{album.name}</span>
                <span className="album-chip-count">
                  {st.count === 1 ? '1 photo' : `${st.count} photos`}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div
        className={currentAlbum ? 'active-album-bar' : 'active-album-bar is-hidden'}
        id="active-album-bar"
      >
        <div className="active-album-left">
          <button
            type="button"
            id="active-album-back-btn"
            className="btn btn-secondary btn-album-action"
            aria-label="Back to All Photos"
            onClick={() => onSelectAlbum(null)}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
            </svg>
            <span>All</span>
          </button>
          <div className="active-album-titles">
            <span className="active-album-title" id="active-album-title">
              {currentAlbum ? currentAlbum.name : 'Album'}
            </span>
            <span className="active-album-count" id="active-album-count">
              {currentStats
                ? currentStats.count === 1
                  ? '1 photo'
                  : `${currentStats.count} photos`
                : '0 photos'}
            </span>
          </div>
        </div>
        <div className="active-album-actions">
          <button
            type="button"
            id="active-album-rename-btn"
            className="btn btn-secondary btn-album-action"
            aria-label="Rename album"
            onClick={() => currentAlbum && onRenameAlbum(currentAlbum)}
          >
            Rename
          </button>
          <button
            type="button"
            id="active-album-delete-btn"
            className="btn btn-secondary btn-album-action btn-album-danger"
            aria-label="Delete album"
            onClick={() => currentAlbum && onDeleteAlbum(currentAlbum)}
          >
            Delete
          </button>
        </div>
      </div>
    </section>
  );
};
