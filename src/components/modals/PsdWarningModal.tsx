import React from 'react';

interface PsdWarningModalProps {
  open: boolean;
  message: string;
  onSelect: (choice: 'smaller' | 'jpeg' | 'full' | 'cancel') => void;
}

export const PsdWarningModal: React.FC<PsdWarningModalProps> = ({ open, message, onSelect }) => {
  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="psd-warning-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="psd-warning-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onSelect('cancel');
      }}
    >
      <div className="modal-card batch-export-card">
        <h2 className="modal-title" id="psd-warning-title">
          Large PSD Export
        </h2>
        <p className="modal-subtitle" id="psd-warning-message">
          {message}
        </p>
        <div className="psd-warning-actions">
          <button
            type="button"
            id="psd-warn-smaller-btn"
            className="btn btn-primary psd-warning-btn"
            onClick={() => onSelect('smaller')}
          >
            Export Smaller PSD
          </button>
          <button
            type="button"
            id="psd-warn-jpeg-btn"
            className="btn btn-secondary psd-warning-btn"
            onClick={() => onSelect('jpeg')}
          >
            Export as JPEG Instead
          </button>
          <button
            type="button"
            id="psd-warn-continue-btn"
            className="btn btn-secondary psd-warning-btn"
            onClick={() => onSelect('full')}
          >
            Export Full-Size PSD Anyway
          </button>
          <button
            type="button"
            id="psd-warn-cancel-btn"
            className="btn btn-ghost psd-warning-btn"
            onClick={() => onSelect('cancel')}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
