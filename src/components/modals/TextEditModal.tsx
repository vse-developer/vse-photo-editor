import React, { useEffect, useRef, useState } from 'react';
import { getTextFontDef } from '../../engine/textFonts';

interface TextEditModalProps {
  open: boolean;
  initialText: string;
  fontId: string;
  onLiveChange: (text: string) => void;
  onCancel: () => void;
  onDone: (finalText: string) => void;
}

/**
 * Keyboard-friendly multiline text editor modal for typing or editing a TextLayer.
 * Typing updates preview live, while Undo/Redo history is committed as a single step
 * when the user closes/confirms the input.
 */
export const TextEditModal: React.FC<TextEditModalProps> = ({
  open,
  initialText,
  fontId,
  onLiveChange,
  onCancel,
  onDone,
}) => {
  const [draft, setDraft] = useState(initialText);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fontDef = getTextFontDef(fontId);

  useEffect(() => {
    if (open) {
      setDraft(initialText);
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        if (initialText === 'Tap to edit') {
          el.select();
        } else {
          const end = el.value.length;
          el.setSelectionRange(end, end);
        }
      });
    }
  }, [open, initialText]);

  const handleConfirm = () => {
    onDone(draft);
  };

  return (
    <div
      className={open ? 'modal-backdrop text-edit-backdrop' : 'modal-backdrop text-edit-backdrop is-hidden'}
      id="text-edit-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="text-edit-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleConfirm();
        }
      }}
    >
      <div className="modal-card text-edit-card">
        <div className="text-edit-modal-head">
          <h2 className="modal-title" id="text-edit-modal-title">
            Edit Text
          </h2>
          <button
            type="button"
            className="btn btn-ghost text-clear-btn"
            onClick={() => {
              setDraft('');
              onLiveChange('');
              textareaRef.current?.focus();
            }}
          >
            Clear
          </button>
        </div>

        <textarea
          ref={textareaRef}
          id="text-layer-textarea"
          className="modal-input text-edit-textarea"
          rows={4}
          placeholder="Type text... (supports multiple lines & Sinhala)"
          style={{ fontFamily: fontDef.cssFamily }}
          value={draft}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            onLiveChange(next);
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              handleConfirm();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onCancel();
            }
          }}
        />

        <div className="modal-actions">
          <button
            type="button"
            id="text-edit-cancel-btn"
            className="btn btn-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            id="text-edit-done-btn"
            className="btn btn-primary"
            onClick={handleConfirm}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
