import React from 'react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmText?: string;
  isDanger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  message,
  confirmText = 'Delete',
  isDanger = true,
  onCancel,
  onConfirm,
}) => {
  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="confirm-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-card">
        <h2 className="modal-title" id="confirm-modal-title">
          {title}
        </h2>
        <p className="modal-subtitle" id="confirm-modal-message">
          {message}
        </p>
        <div className="modal-actions">
          <button
            type="button"
            id="confirm-cancel-btn"
            className="btn btn-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            id="confirm-ok-btn"
            className={isDanger ? 'btn btn-danger' : 'btn btn-primary'}
            onClick={onConfirm}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};
