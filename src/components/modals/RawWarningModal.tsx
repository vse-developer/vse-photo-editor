import React from 'react';

interface RawWarningModalProps {
  open: boolean;
  message: string;
  onSelect: (choice: 'preview' | 'full' | 'cancel') => void;
}

export const RawWarningModal: React.FC<RawWarningModalProps> = ({ open, message, onSelect }) => {
  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="raw-warning-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="raw-warning-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onSelect('cancel');
      }}
    >
      <div className="modal-card batch-export-card">
        <h2 className="modal-title" id="raw-warning-title">
          Large RAW File
        </h2>
        <p className="modal-subtitle" id="raw-warning-message">
          {message}
        </p>
        <div className="psd-warning-actions">
          <button
            type="button"
            id="raw-warn-preview-btn"
            className="btn btn-primary psd-warning-btn"
            onClick={() => onSelect('preview')}
          >
            Open Embedded Preview
          </button>
          <button
            type="button"
            id="raw-warn-continue-btn"
            className="btn btn-secondary psd-warning-btn"
            onClick={() => onSelect('full')}
          >
            Decode RAW Anyway
          </button>
          <button
            type="button"
            id="raw-warn-cancel-btn"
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
