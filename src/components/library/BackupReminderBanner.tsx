import React from 'react';

interface BackupReminderBannerProps {
  visible: boolean;
  text: string;
  onBackupClick: () => void;
  onDismiss: () => void;
}

export const BackupReminderBanner: React.FC<BackupReminderBannerProps> = ({
  visible,
  text,
  onBackupClick,
  onDismiss,
}) => {
  return (
    <div
      className={visible ? 'library-backup-reminder' : 'library-backup-reminder is-hidden'}
      id="library-backup-reminder"
      role="status"
      aria-live="polite"
    >
      <div className="backup-reminder-copy">
        <strong className="backup-reminder-title">Time for a backup</strong>
        <span className="backup-reminder-text" id="library-backup-reminder-text">
          {text || 'It has been over 30 days since your last backup.'}
        </span>
      </div>
      <div className="backup-reminder-actions">
        <button
          type="button"
          id="library-reminder-backup-btn"
          className="btn btn-primary btn-compact"
          onClick={onBackupClick}
        >
          Back up
        </button>
        <button
          type="button"
          id="library-reminder-dismiss-btn"
          className="btn btn-ghost btn-compact"
          aria-label="Dismiss backup reminder"
          onClick={onDismiss}
        >
          Later
        </button>
      </div>
    </div>
  );
};
