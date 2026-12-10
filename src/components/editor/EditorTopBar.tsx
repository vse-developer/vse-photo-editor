import React from 'react';
import { tUi } from '../../engine/i18n';
import type { AppLanguage } from '../../types/editor';

interface EditorTopBarProps {
  hasPhoto: boolean;
  hasEdits: boolean;
  photoName: string;
  syncStatusLabel: string;
  canUndo: boolean;
  canRedo: boolean;
  hasCopiedEdits: boolean;
  isComparingOriginal: boolean;
  isShowingOriginalImg: boolean;
  menuOpen: boolean;
  isMaximized: boolean;
  language?: AppLanguage;
  cloudConnected: boolean;
  onBackToLibrary: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleMaximize: () => void;
  onToggleMenu: () => void;
  onCopyEdits: () => void;
  onPasteEdits: () => void;
  onOpenPhotoInfo: () => void;
  onImportNewPhoto: () => void;
  onOpenSettings: () => void;
  onOpenLanguage: () => void;
  onOpenBackupRestore: () => void;
  onOpenGoogleAccount: () => void;
  onBatchExport: () => void;
  onOpenTutorial: () => void;
  onOpenShortcuts: () => void;
  onToggleCompare: () => void;
  onToggleShowOriginal: () => void;
  onResetAll: () => void;
  onAutoEnhance: () => void;
  onExport: () => void;
}

export const EditorTopBar: React.FC<EditorTopBarProps> = ({
  hasPhoto,
  hasEdits,
  photoName,
  syncStatusLabel,
  canUndo,
  canRedo,
  hasCopiedEdits,
  isComparingOriginal,
  isShowingOriginalImg,
  menuOpen,
  isMaximized,
  language,
  cloudConnected,
  onBackToLibrary,
  onUndo,
  onRedo,
  onToggleMaximize,
  onToggleMenu,
  onCopyEdits,
  onPasteEdits,
  onOpenPhotoInfo,
  onImportNewPhoto,
  onOpenSettings,
  onOpenLanguage,
  onOpenBackupRestore,
  onOpenGoogleAccount,
  onBatchExport,
  onOpenTutorial,
  onOpenShortcuts,
  onToggleCompare,
  onToggleShowOriginal,
  onResetAll,
  onAutoEnhance,
  onExport,
}) => {
  const displayPhotoName = photoName.trim() || 'Untitled photo';

  return (
    <header className={isMaximized ? 'top-bar editor-top-bar is-hidden' : 'top-bar editor-top-bar'}>
      {/* Left: Back / Library */}
      <div className="top-left-group">
        <button
          type="button"
          id="back-library-btn"
          className="btn btn-secondary btn-library-switch"
          aria-label={tUi(language, 'Library')}
          title={tUi(language, 'Library')}
          onClick={onBackToLibrary}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
          </svg>
          <span className="btn-library-label">{tUi(language, 'Library')}</span>
        </button>
      </div>

      {/* Center: Photo filename + real save/sync status */}
      <div className="editor-top-center" title={displayPhotoName}>
        <span className="editor-top-photo-name" id="editor-top-photo-name">
          {displayPhotoName}
        </span>
        {hasPhoto && syncStatusLabel && (
          <span
            className="editor-top-sync-status"
            id="editor-top-sync-status"
            role="status"
            aria-live="polite"
          >
            {syncStatusLabel}
          </span>
        )}
      </div>

      {/* Right: Undo, Redo, Desktop quick utilities, Export (pinned right), Overflow ⋮ */}
      <div className="top-actions">
        <div className="tutorial-undo-redo-group" data-tutorial="undo-history-apply">
          <button
            type="button"
            id="undo-btn"
            className="btn btn-icon-only btn-secondary"
            disabled={!canUndo}
            aria-label={tUi(language, 'Undo')}
            title={`${tUi(language, 'Undo')} (Ctrl+Z)`}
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
            aria-label={tUi(language, 'Redo')}
            title={`${tUi(language, 'Redo')} (Ctrl+Shift+Z)`}
            onClick={onRedo}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18.4 10.6C16.55 8.99 14.15 8 11.5 8c-4.65 0-8.58 3.03-9.96 7.22L3.9 16c1.05-3.19 4.05-5.5 7.6-5.5 1.95 0 3.73.72 5.12 1.88L13 16h9V7l-3.6 3.6z" />
            </svg>
          </button>
        </div>

        <button
          type="button"
          id="top-auto-enhance-btn"
          className="btn btn-auto-enhance top-bar-desktop-only"
          disabled={!hasPhoto}
          aria-label={tUi(language, 'Auto Enhance')}
          title={`${tUi(language, 'Auto Enhance')} (one-tap smart tone & color)`}
          onClick={onAutoEnhance}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M13 2L4 14h7l-2 8 10-12h-7l1-8z" />
          </svg>
          <span className="btn-auto-enhance-label">{tUi(language, 'Auto Enhance')}</span>
        </button>

        <button
          type="button"
          id="editor-shortcuts-btn"
          className="btn btn-icon-only btn-secondary top-bar-desktop-only"
          aria-label={tUi(language, 'Keyboard shortcuts')}
          title={`${tUi(language, 'Keyboard shortcuts')} (?)`}
          onClick={onOpenShortcuts}
        >
          <span className="top-btn-glyph" aria-hidden="true">
            ?
          </span>
        </button>

        <button
          type="button"
          id="editor-tutorial-btn"
          className="btn btn-icon-only btn-secondary top-bar-desktop-only"
          aria-label={tUi(language, 'Help & Tutorial')}
          title={tUi(language, 'Help & Tutorial')}
          onClick={onOpenTutorial}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z" />
          </svg>
        </button>

        <button
          type="button"
          id="top-maximize-btn"
          className="btn btn-icon-only btn-secondary top-bar-desktop-only"
          aria-label={tUi(language, 'Focus mode')}
          title={`${tUi(language, 'Focus mode')} (Tab / F)`}
          onClick={onToggleMaximize}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />
          </svg>
        </button>

        <button
          type="button"
          id="export-btn"
          data-tutorial="export"
          className="btn btn-primary top-bar-export-btn"
          disabled={!hasPhoto}
          aria-label={tUi(language, 'Export')}
          title={`${tUi(language, 'Export')} (Ctrl+E)`}
          onClick={onExport}
        >
          <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
          </svg>
          <span className="top-bar-export-label">{tUi(language, 'Export')}</span>
        </button>

        <div className="menu-anchor">
          <button
            type="button"
            id="editor-menu-btn"
            className="btn btn-icon-only btn-secondary"
            aria-haspopup="true"
            aria-expanded={menuOpen}
            aria-label="More options"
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
              className="menu-item menu-item-export"
              id="menu-export-photo"
              role="menuitem"
              disabled={!hasPhoto}
              onClick={onExport}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
              </svg>
              <span>{tUi(language, 'Export')}</span>
            </button>

            <button
              type="button"
              className="menu-item"
              id="menu-auto-enhance"
              role="menuitem"
              disabled={!hasPhoto}
              onClick={onAutoEnhance}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M13 2L4 14h7l-2 8 10-12h-7l1-8z" />
              </svg>
              <span>{tUi(language, 'Auto Enhance')}</span>
            </button>

            <button
              type="button"
              className={isComparingOriginal ? 'menu-item is-active' : 'menu-item'}
              id="menu-compare-toggle"
              role="menuitem"
              disabled={!hasPhoto}
              onClick={onToggleCompare}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M10 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h5v2h2V1h-2v2zm0 15H5l5-6v6zm9-15h-5v2h5v13l-5-6v9h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" />
              </svg>
              <span>{tUi(language, 'Before / After')}</span>
            </button>

            <button
              type="button"
              className={isShowingOriginalImg ? 'menu-item is-active' : 'menu-item'}
              id="menu-show-original"
              role="menuitem"
              disabled={!hasPhoto}
              onClick={onToggleShowOriginal}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
              </svg>
              <span>{tUi(language, 'Original')}</span>
            </button>

            <button
              type="button"
              className="menu-item"
              id="menu-reset-all"
              role="menuitem"
              disabled={!hasPhoto || !hasEdits}
              onClick={onResetAll}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" />
              </svg>
              <span>{tUi(language, 'Reset')}</span>
            </button>

            <div className="menu-divider" />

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
            <button
              type="button"
              className="menu-item"
              id="menu-photo-info"
              role="menuitem"
              disabled={!hasPhoto}
              onClick={onOpenPhotoInfo}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
              </svg>
              <span>Photo info &amp; tags</span>
            </button>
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

            <div className="menu-divider" />

            <button
              type="button"
              className="menu-item"
              id="menu-toggle-maximize"
              role="menuitem"
              onClick={onToggleMaximize}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />
              </svg>
              <span>{isMaximized ? tUi(language, 'Exit focus') : tUi(language, 'Focus mode')}</span>
            </button>

            <button
              type="button"
              className="menu-item"
              id="menu-batch-export"
              role="menuitem"
              onClick={onBatchExport}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M18 7l-1.41-1.41-6.34 6.34 1.41 1.41L18 7zm4.24-1.41L11.66 16.17 7.48 12l-1.41 1.41L11.66 19l12-12-1.42-1.41zM.41 13.41L6 19l1.41-1.41L1.83 12 .41 13.41z" />
              </svg>
              <span>{tUi(language, 'Batch export')}</span>
            </button>

            <button
              type="button"
              className="menu-item"
              id="menu-backup-restore"
              role="menuitem"
              onClick={onOpenBackupRestore}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z" />
              </svg>
              <span>{tUi(language, 'Backup & Restore')}</span>
            </button>

            <button
              type="button"
              className="menu-item"
              id="menu-google-signin"
              role="menuitem"
              onClick={onOpenGoogleAccount}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z" />
              </svg>
              <span>{cloudConnected ? 'Google Drive connected' : tUi(language, 'Google sign-in')}</span>
            </button>

            <div className="menu-divider" />

            <button
              type="button"
              className="menu-item"
              id="menu-language"
              role="menuitem"
              onClick={onOpenLanguage}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12.87 15.07l-2.54-2.51.03-.03c1.74-1.94 2.98-4.17 3.71-6.53H17V4h-7V2H8v2H1v1.99h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7l1.62-4.33L19.12 17h-3.24z" />
              </svg>
              <span>{tUi(language, 'Language')}</span>
            </button>

            <button
              type="button"
              className="menu-item"
              id="menu-shortcuts"
              role="menuitem"
              onClick={onOpenShortcuts}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z" />
              </svg>
              <span>{tUi(language, 'Keyboard shortcuts')}</span>
            </button>

            <button
              type="button"
              className="menu-item"
              id="menu-tutorial"
              role="menuitem"
              onClick={onOpenTutorial}
            >
              <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z" />
              </svg>
              <span>{tUi(language, 'Help & Tutorial')}</span>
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
              <span>{tUi(language, 'Settings')}</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
