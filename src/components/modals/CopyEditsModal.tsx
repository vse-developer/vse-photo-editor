import React, { useEffect, useState } from 'react';
import { COPY_EDIT_GROUPS, DEFAULT_COPY_GROUP_KEYS } from '../../engine/editState';
import type { CopyGroupKey } from '../../types/editor';

interface CopyEditsModalProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: (groups: CopyGroupKey[]) => void;
}

export const CopyEditsModal: React.FC<CopyEditsModalProps> = ({ open, onCancel, onConfirm }) => {
  const [selected, setSelected] = useState<Set<CopyGroupKey>>(
    () => new Set(DEFAULT_COPY_GROUP_KEYS)
  );

  useEffect(() => {
    if (open) {
      setSelected(new Set(DEFAULT_COPY_GROUP_KEYS));
    }
  }, [open]);

  const toggleGroup = (key: CopyGroupKey) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="copy-edits-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="copy-edits-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-card batch-export-card">
        <div className="settings-header">
          <h2 className="modal-title" id="copy-edits-modal-title">
            Copy Edits
          </h2>
          <div className="copy-edits-quick-actions">
            <button
              type="button"
              id="copy-edits-defaults-btn"
              className="btn btn-ghost btn-compact"
              onClick={() => setSelected(new Set(DEFAULT_COPY_GROUP_KEYS))}
            >
              Default
            </button>
            <button
              type="button"
              id="copy-edits-all-btn"
              className="btn btn-ghost btn-compact"
              onClick={() => setSelected(new Set(COPY_EDIT_GROUPS.map((g) => g.key)))}
            >
              All
            </button>
          </div>
        </div>
        <p className="modal-subtitle">Choose which edit groups to copy to other photos.</p>
        <div
          className="copy-edits-list"
          id="copy-edits-list"
          role="group"
          aria-label="Edit groups to copy"
        >
          {COPY_EDIT_GROUPS.map((grp) => (
            <label key={grp.key} className="copy-edit-row" htmlFor={`copy-group-${grp.key}`}>
              <input
                type="checkbox"
                id={`copy-group-${grp.key}`}
                className="modal-checkbox copy-edit-group-checkbox"
                data-copy-group={grp.key}
                checked={selected.has(grp.key)}
                onChange={() => toggleGroup(grp.key)}
              />
              <span className="copy-edit-row-label">{grp.label}</span>
            </label>
          ))}
        </div>
        <div className="modal-actions">
          <button
            type="button"
            id="copy-edits-cancel-btn"
            className="btn btn-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            id="copy-edits-confirm-btn"
            className="btn btn-primary"
            disabled={selected.size === 0}
            onClick={() => onConfirm(Array.from(selected))}
          >
            Copy
          </button>
        </div>
      </div>
    </div>
  );
};
