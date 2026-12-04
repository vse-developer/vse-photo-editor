import React, { useEffect, useRef, useState } from 'react';

interface SavePresetModalProps {
  open: boolean;
  onCancel: () => void;
  onSave: (name: string, includeGrain: boolean) => void;
}

export const SavePresetModal: React.FC<SavePresetModalProps> = ({ open, onCancel, onSave }) => {
  const [name, setName] = useState('');
  const [includeGrain, setIncludeGrain] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setIncludeGrain(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const handleSubmit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      inputRef.current?.focus();
      return;
    }
    onSave(trimmed.slice(0, 32), includeGrain);
  };

  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="save-preset-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-preset-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-card">
        <h2 className="modal-title" id="save-preset-title">
          Save as Preset
        </h2>
        <p className="modal-subtitle">
          Saves Light, Color, Detail, Vignette, Color Grading, HSL, and Curve adjustments.
        </p>
        <input
          ref={inputRef}
          type="text"
          id="preset-name-input"
          className="modal-input"
          maxLength={32}
          placeholder="e.g. Golden Hour"
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmit();
            } else if (e.key === 'Escape') {
              onCancel();
            }
          }}
        />
        <label className="modal-checkbox-row" htmlFor="preset-include-grain">
          <input
            type="checkbox"
            id="preset-include-grain"
            className="modal-checkbox"
            checked={includeGrain}
            onChange={(e) => setIncludeGrain(e.target.checked)}
          />
          <span>Include grain</span>
        </label>
        <div className="modal-actions">
          <button
            type="button"
            id="cancel-save-preset-btn"
            className="btn btn-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            id="confirm-save-preset-btn"
            className="btn btn-primary"
            onClick={handleSubmit}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
};
