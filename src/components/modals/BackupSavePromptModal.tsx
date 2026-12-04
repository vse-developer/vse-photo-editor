import React from 'react';
import { getBackupSaveCapabilities } from '../../engine/backupService';
import type { BackupSavePromptState } from '../../types/editor';

interface BackupSavePromptModalProps {
  promptState: BackupSavePromptState | null;
  onPicker: () => void;
  onShare: () => void;
  onDownload: () => void;
  onCancel: () => void;
}

export const BackupSavePromptModal: React.FC<BackupSavePromptModalProps> = ({
  promptState,
  onPicker,
  onShare,
  onDownload,
  onCancel,
}) => {
  const caps = getBackupSaveCapabilities();

  return (
    <div
      className={promptState ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="backup-save-prompt-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-save-prompt-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-card batch-export-card">
        <h2 className="modal-title" id="backup-save-prompt-title">
          Backup Ready to Save
        </h2>
        <p className="modal-subtitle" id="backup-save-prompt-subtitle">
          {promptState?.subtitle || 'Choose where to save your backup file.'}
        </p>
        <div className="psd-warning-actions">
          <button
            type="button"
            id="backup-save-prompt-picker-btn"
            className={
              caps.hasSavePicker
                ? 'btn btn-primary psd-warning-btn'
                : 'btn btn-primary psd-warning-btn is-hidden'
            }
            onClick={onPicker}
          >
            Save as…
          </button>
          <button
            type="button"
            id="backup-save-prompt-share-btn"
            className={
              caps.hasShareSheet
                ? 'btn btn-primary psd-warning-btn'
                : 'btn btn-primary psd-warning-btn is-hidden'
            }
            onClick={onShare}
          >
            Open Share sheet
          </button>
          <button
            type="button"
            id="backup-save-prompt-download-btn"
            className="btn btn-secondary psd-warning-btn"
            onClick={onDownload}
          >
            Download file
          </button>
          <button
            type="button"
            id="backup-save-prompt-cancel-btn"
            className="btn btn-ghost psd-warning-btn"
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
