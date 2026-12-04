import React, { useEffect, useRef, useState } from 'react';

interface AlbumNameModalProps {
  open: boolean;
  mode: 'create' | 'rename';
  initialName: string;
  onCancel: () => void;
  onSave: (name: string) => void;
}

export const AlbumNameModal: React.FC<AlbumNameModalProps> = ({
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
    onSave(trimmed.slice(0, 40));
  };

  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="album-name-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="album-name-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-card">
        <h2 className="modal-title" id="album-name-modal-title">
          {mode === 'rename' ? 'Rename Album' : 'New Album'}
        </h2>
        <p className="modal-subtitle" id="album-name-modal-subtitle">
          {mode === 'rename'
            ? 'Enter a new name for this album.'
            : 'Organize photos into custom collections.'}
        </p>
        <input
          ref={inputRef}
          type="text"
          id="album-name-input"
          className="modal-input"
          maxLength={40}
          placeholder="e.g. Street Trip"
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
            id="album-name-cancel-btn"
            className="btn btn-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            id="album-name-save-btn"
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
