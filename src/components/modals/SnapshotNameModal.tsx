import React, { useEffect, useRef, useState } from 'react';

interface SnapshotNameModalProps {
  open: boolean;
  mode: 'create' | 'rename';
  initialName: string;
  onCancel: () => void;
  onSave: (name: string) => void;
}

export const SnapshotNameModal: React.FC<SnapshotNameModalProps> = ({
  open,
  mode,
  initialName,
  onCancel,
  onSave,
}) => {
  const [name, setName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setName(initialName);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [open, initialName]);

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    onSave(trimmed.slice(0, 48));
  };

  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="snapshot-name-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="snapshot-name-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-card">
        <h2 className="modal-title" id="snapshot-name-modal-title">
          {mode === 'rename' ? 'Rename Snapshot' : 'Save Snapshot'}
        </h2>
        <p className="modal-subtitle" id="snapshot-name-modal-subtitle">
          {mode === 'rename'
            ? 'Enter a new name for this snapshot.'
            : 'Stores your current edit settings so you can return to them later.'}
        </p>
        <input
          ref={inputRef}
          type="text"
          id="snapshot-name-input"
          className="modal-input"
          maxLength={48}
          placeholder="Snapshot name"
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSave();
            } else if (e.key === 'Escape') {
              onCancel();
            }
          }}
        />
        <div className="modal-actions">
          <button
            type="button"
            id="snapshot-name-cancel-btn"
            className="btn btn-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            id="snapshot-name-save-btn"
            className="btn btn-primary"
            onClick={handleSave}
          >
            {mode === 'rename' ? 'Rename' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
};
