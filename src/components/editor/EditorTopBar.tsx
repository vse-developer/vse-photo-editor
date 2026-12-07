import React from 'react';

interface EditorTopBarProps {
  hasPhoto: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasCopiedEdits: boolean;
  menuOpen: boolean;
  isMaximized: boolean;
  onBackToLibrary: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleMaximize: () => void;
  onToggleMenu: () => void;
  onCopyEdits: () => void;
  onPasteEdits: () => void;
  onImportNewPhoto: () => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
  onExport: () => void;
}

export const EditorTopBar: React.FC<EditorTopBarProps> = ({
  hasPhoto,
  canUndo,
  canRedo,
  hasCopiedEdits,
  menuOpen,
  isMaximized,
  onBackToLibrary,
  onUndo,
  onRedo,
  onToggleMaximize,
  onToggleMenu,
  onCopyEdits,
  onPasteEdits,
  onImportNewPhoto,
  onOpenSettings,
  onOpenTutorial,
  onExport,
}) => {
  return (
    <header className={isMaximized ? 'top-bar editor-top-bar is-hidden' : 'top-bar editor-top-bar'}>
      <div className="top-left-group">
        <button
          type="button"
          id="back-library-btn"
          className="btn btn-secondary btn-library-switch"
          aria-label="Switch to photo library"
          onClick={onBackToLibrary}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 8h4V4H4v4zm6 12h4v-4h-4v4zm-6 0h4v-4H4v4zm0-6h4v-4H4v4zm6 0h4v-4h-4v4zm6-10v4h4V4h-4zm-6 4h4V4h-4v4zm6 6h4v-4h-4v4zm0 6h4v-4h-4v4z" />
          </svg>
          <span>Library</span>
        </button>

        <div className="tutorial-undo-redo-group" data-tutorial="undo-history-apply">
          <button
            type="button"
            id="undo-btn"
            className="btn btn-icon-only btn-secondary"
            disabled={!canUndo}
            aria-label="Undo last edit"
            title="Undo (Ctrl+Z)"
            onClick={onUndo}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z" />
            </svg>
          </button>

          <button
            type="button"
            id="redo-btn"
            className="btn btn-icon-only btn-secondary"
            disabled={!canRedo}
            aria-label="Redo edit"
            title="Redo (Ctrl+Shift+Z / Ctrl+Y)"
            onClick={onRedo}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16c1.05-3.19 4.05-5.5 7.6-5.5 1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z" />
            </svg>
          </button>
        </div>
      </div>

      <div className="top-actions">
        <button
          type="button"
          id="editor-tutorial-btn"
          className="btn btn-icon-only btn-secondary"
          aria-label="Start interactive tutorial"
          title="Interactive Tutorial"
          onClick={onOpenTutorial}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z" />
          </svg>
        </button>

        <button
          type="button"
          id="top-maximize-btn"
          className="btn btn-icon-only btn-secondary"
          aria-label="Maximize preview"
          title="Maximize preview (Tab)"
          onClick={onToggleMaximize}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />
          </svg>
        </button>

        <div className="menu-anchor">
          <button
            type="button"
            id="editor-menu-btn"
            className="btn btn-icon-only btn-secondary"
            aria-haspopup="true"
            aria-expanded={menuOpen}
            aria-label="Editor options menu"
            onClick={(e) => {
              e.stopPropagation();
              onToggleMenu();
            }}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z" />
            </svg>
          </button>

          <div
            className={menuOpen ? 'dropdown-menu' : 'dropdown-menu is-hidden'}
            id="editor-menu"
            role="menu"
          >
            <button
              type="button"
              className="menu-item"
              id="menu-copy-edits"
              role="menuitem"
              disabled={!hasPhoto}
              onClick={onCopyEdits}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
              </svg>
              <span>Copy edits</span>
            </button>
            <button
              type="button"
              className="menu-item"
              id="menu-paste-edits"
              role="menuitem"
              disabled={!hasPhoto || !hasCopiedEdits}
              onClick={onPasteEdits}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 2h-4.18C14.4.84 13.3 0 12 0c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm7 18H5V4h2v3h10V4h2v16z" />
              </svg>
              <span>Paste edits</span>
            </button>
            <div className="menu-divider" />
            <button
              type="button"
              className="menu-item"
              id="menu-open-photo"
              role="menuitem"
              onClick={onImportNewPhoto}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 5v14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-4.86 8.86l-3 3.87L9 13.14 6 17h12l-3.86-5.14z" />
              </svg>
              <span>Import new photo</span>
            </button>
            <button
              type="button"
              className="menu-item"
              id="menu-settings"
              role="menuitem"
              onClick={onOpenSettings}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z" />
              </svg>
              <span>Settings</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          id="export-btn"
          data-tutorial="export"
          className="btn btn-primary"
          disabled={!hasPhoto}
          aria-label="Export edited photo as full-resolution JPG"
          onClick={onExport}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
          </svg>
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
