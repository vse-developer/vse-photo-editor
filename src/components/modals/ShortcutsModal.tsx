import React from 'react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: {
  title: string;
  items: { keys: string[]; label: string }[];
}[] = [
  {
    title: 'History & File',
    items: [
      { keys: ['Ctrl / ⌘', 'Z'], label: 'Undo last edit' },
      { keys: ['Ctrl / ⌘', 'Shift', 'Z'], label: 'Redo edit' },
      { keys: ['Ctrl / ⌘', 'E'], label: 'Export photo' },
      { keys: ['Ctrl / ⌘', 'C'], label: 'Copy edit settings' },
      { keys: ['Ctrl / ⌘', 'V'], label: 'Paste edit settings' },
    ],
  },
  {
    title: 'Preview & Focus',
    items: [
      { keys: ['0'], label: 'Zoom to Fit canvas' },
      { keys: ['\\'], label: 'Hold for Before / After' },
      { keys: ['Tab'], label: 'Toggle Focus mode (hide UI)' },
      { keys: ['F'], label: 'Toggle Focus mode' },
      { keys: ['?'], label: 'Open Keyboard Shortcuts' },
    ],
  },
  {
    title: 'Rating & Tools',
    items: [
      { keys: ['1 – 5'], label: 'Set star rating (Shift+0 clears)' },
      { keys: ['Enter'], label: 'Apply active tool session' },
      { keys: ['Esc'], label: 'Cancel active tool or exit Focus' },
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="shortcuts-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card shortcuts-modal-card">
        <div className="settings-header">
          <h2 className="modal-title" id="shortcuts-modal-title">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            id="shortcuts-close-btn"
            className="btn btn-icon-only btn-ghost"
            aria-label="Close keyboard shortcuts"
            onClick={onClose}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>
        <p className="modal-subtitle">
          Fast desktop navigation for editing, zooming, and reviewing photos.
        </p>

        <div className="shortcuts-groups">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="shortcuts-group">
              <h3 className="shortcuts-group-title">{group.title}</h3>
              <div className="shortcuts-list">
                {group.items.map((item) => (
                  <div key={item.label} className="shortcut-row">
                    <span className="shortcut-label">{item.label}</span>
                    <span className="shortcut-keys">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={`${item.label}_${k}`}>
                          {idx > 0 && <span className="shortcut-plus">+</span>}
                          <kbd className="shortcut-kbd">{k}</kbd>
                        </React.Fragment>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-primary"
            id="shortcuts-done-btn"
            onClick={onClose}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
