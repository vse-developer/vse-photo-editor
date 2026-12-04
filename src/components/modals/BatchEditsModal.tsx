import React from 'react';
import type { BatchFailureItem } from '../../types/editor';

interface BatchEditsModalProps {
  open: boolean;
  step: 'progress' | 'summary';
  progressTitle: string;
  progressCurrent: number;
  progressTotal: number;
  progressName: string;
  summaryTitle: string;
  summarySubtitle: string;
  failedItems: BatchFailureItem[];
  onCancelProgress: () => void;
  onCloseSummary: () => void;
}

export const BatchEditsModal: React.FC<BatchEditsModalProps> = ({
  open,
  step,
  progressTitle,
  progressCurrent,
  progressTotal,
  progressName,
  summaryTitle,
  summarySubtitle,
  failedItems,
  onCancelProgress,
  onCloseSummary,
}) => {
  const pct =
    progressTotal > 0
      ? Math.max(0, Math.min(100, Math.round((progressCurrent / progressTotal) * 100)))
      : 0;

  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="batch-edits-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-edits-progress-title"
    >
      <div className="modal-card batch-export-card">
        <div
          id="batch-edits-progress-view"
          className={step === 'progress' ? '' : 'is-hidden'}
        >
          <h2 className="modal-title" id="batch-edits-progress-title">
            {progressTitle}
          </h2>
          <p className="batch-progress-status" id="batch-edits-progress-text">
            Updating {progressCurrent} of {progressTotal}
          </p>
          <p className="batch-progress-name" id="batch-edits-current-name">
            {progressName}
          </p>
          <div
            className="batch-progress-track"
            id="batch-edits-progress-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div
              className="batch-progress-fill"
              id="batch-edits-progress-fill"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="modal-actions">
            <button
              type="button"
              id="batch-edits-progress-cancel-btn"
              className="btn btn-secondary"
              onClick={onCancelProgress}
            >
              Cancel
            </button>
          </div>
        </div>

        <div
          id="batch-edits-summary-view"
          className={step === 'summary' ? '' : 'is-hidden'}
        >
          <h2 className="modal-title" id="batch-edits-summary-title">
            {summaryTitle}
          </h2>
          <p className="modal-subtitle" id="batch-edits-summary-subtitle">
            {summarySubtitle}
          </p>
          <ul
            className={
              failedItems.length > 0 ? 'batch-failed-list' : 'batch-failed-list is-hidden'
            }
            id="batch-edits-failed-list"
            aria-label="Skipped photos"
          >
            {failedItems.map((item, idx) => (
              <li key={`${idx}-${item.name}`}>
                <strong>{item.name}</strong>: {item.reason}
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button
              type="button"
              id="batch-edits-summary-close-btn"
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
