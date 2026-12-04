import React from 'react';
import type { SnapshotRecord } from '../../types/editor';

interface SnapshotsPanelProps {
  active: boolean;
  hasPhoto: boolean;
  snapshots: SnapshotRecord[];
  onSaveSnapshot: () => void;
  onRestoreSnapshot: (snapshot: SnapshotRecord) => void;
  onRenameSnapshot: (snapshot: SnapshotRecord) => void;
  onDeleteSnapshot: (snapshot: SnapshotRecord) => void;
}

function formatSnapshotTimestamp(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return '';
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const SnapshotsPanel: React.FC<SnapshotsPanelProps> = ({
  active,
  hasPhoto,
  snapshots,
  onSaveSnapshot,
  onRestoreSnapshot,
  onRenameSnapshot,
  onDeleteSnapshot,
}) => {
  const countLabel = !hasPhoto
    ? 'Saved states for this photo'
    : snapshots.length === 0
      ? '0 snapshots'
      : snapshots.length === 1
        ? '1 snapshot'
        : `${snapshots.length} snapshots`;

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-snapshots"
      data-panel="snapshots"
      aria-label="Saved edit snapshots"
    >
      <div className="snapshots-header-row">
        <span className="snapshots-hint" id="snapshots-count-label">
          {countLabel}
        </span>
        <button
          type="button"
          id="save-snapshot-btn"
          className="btn btn-secondary btn-save-snapshot"
          disabled={!hasPhoto}
          onClick={onSaveSnapshot}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" />
          </svg>
          <span>Save snapshot</span>
        </button>
      </div>
      <p
        className={
          !hasPhoto || snapshots.length > 0
            ? 'snapshots-empty-hint is-hidden'
            : 'snapshots-empty-hint'
        }
        id="snapshots-empty-hint"
      >
        No snapshots yet. Save your current look to revisit it anytime.
      </p>
      <div className="snapshots-list" id="snapshots-list" role="list">
        {hasPhoto &&
          snapshots.map((snap) => (
            <div key={snap.id} className="snapshot-row" role="listitem">
              <button
                type="button"
                className="snapshot-restore-btn"
                aria-label={`Restore snapshot ${snap.name}`}
                onClick={() => onRestoreSnapshot(snap)}
              >
                <span className="snapshot-name">{snap.name}</span>
                <span className="snapshot-meta">
                  {formatSnapshotTimestamp(snap.createdAt) || 'Tap to restore'}
                </span>
              </button>
              <div className="snapshot-actions">
                <button
                  type="button"
                  className="snapshot-icon-btn"
                  aria-label={`Rename snapshot ${snap.name}`}
                  title="Rename"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRenameSnapshot(snap);
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1.003 1.003 0 0 0 0-1.42l-2.34-2.34a1.003 1.003 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="snapshot-icon-btn is-danger"
                  aria-label={`Delete snapshot ${snap.name}`}
                  title="Delete"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteSnapshot(snap);
                  }}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                  </svg>
                </button>
              </div>
            </div>
          ))}
      </div>
    </section>
  );
};
