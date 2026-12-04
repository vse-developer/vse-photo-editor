import React from 'react';
import type { BatchFailureItem } from '../../types/editor';

interface BackupProgressModalProps {
  open: boolean;
  step: 'progress' | 'summary';
  progressTitle: string;
  progressText: string;
  progressName: string;
  progressPct: number;
  summaryTitle: string;
  summarySubtitle: string;
  summaryExtra: string;
  skippedItems: BatchFailureItem[];
  onCancelProgress: () => void;
  onCloseSummary: () => void;
}

export const BackupProgressModal: React.FC<BackupProgressModalProps> = ({
  open,
  step,
  progressTitle,
  progressText,
  progressName,
  progressPct,
  summaryTitle,
  summarySubtitle,
  summaryExtra,
  skippedItems,
  onCancelProgress,
  onCloseSummary,
}) => {
  const clampedPct = Math.max(0, Math.min(100, Math.round(progressPct)));

  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="backup-progress-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-progress-title"
    >
      <div className="modal-card batch-export-card">
        <div
          id="backup-progress-view"
          className={step === 'progress' ? '' : 'is-hidden'}
        >
          <h2 className="modal-title" id="backup-progress-title">
            {progressTitle}
          </h2>
          <p className="batch-progress-status" id="backup-progress-text">
            {progressText}
          </p>
          <p className="batch-progress-name" id="backup-current-name">
            {progressName}
          </p>
          <div
            className="batch-progress-track"
            id="backup-progress-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={clampedPct}
          >
            <div
              className="batch-progress-fill"
              id="backup-progress-fill"
              style={{ width: `${clampedPct}%` }}
            />
          </div>
          <div className="modal-actions">
            <button
              type="button"
              id="backup-progress-cancel-btn"
              className="btn btn-secondary"
              onClick={onCancelProgress}
            >
              Cancel
            </button>
          </div>
        </div>

        <div
          id="backup-summary-view"
          className={step === 'summary' ? '' : 'is-hidden'}
        >
          <h2 className="modal-title" id="backup-summary-title">
            {summaryTitle}
          </h2>
          <p className="modal-subtitle" id="backup-summary-subtitle">
            {summarySubtitle}
          </p>
          <p
            className={
              summaryExtra
                ? 'settings-danger-desc backup-summary-extra'
                : 'settings-danger-desc backup-summary-extra is-hidden'
            }
            id="backup-summary-extra"
          >
            {summaryExtra}
          </p>
          <ul
            className={
              skippedItems.length > 0 ? 'batch-failed-list' : 'batch-failed-list is-hidden'
            }
            id="backup-skipped-list"
            aria-label="Skipped items"
          >
            {skippedItems.map((item, idx) => (
              <li key={`${idx}-${item.name}`}>
                <strong>{item.name}</strong>: {item.reason}
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button
              type="button"
              id="backup-summary-close-btn"
              className="btn btn-primary"
              onClick={onCloseSummary}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
