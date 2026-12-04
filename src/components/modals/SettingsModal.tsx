import React, { useMemo, useRef } from 'react';
import {
  APP_VERSION,
  formatBackupAgeText,
  getBackupSaveCapabilities,
} from '../../engine/backupService';
import type {
  AppSettings,
  BackupSaveMethod,
  ExportFormat,
  LastBackupInfo,
} from '../../types/editor';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  lastBackupInfo: LastBackupInfo | null;
  backupReminderVisible: boolean;
  backupReminderText: string;
  onClose: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onBackupEditsJson: () => void;
  onBackupWithPhotosZip: () => void;
  onRestoreBackupFile: (file: File) => void;
  onClearAllData: () => void;
}

const FORMAT_BUTTONS: { key: ExportFormat; id: string; label: string }[] = [
  { key: 'original', id: 'settings-format-original-btn', label: 'Original' },
  { key: 'jpeg', id: 'settings-format-jpg-btn', label: 'JPEG' },
  { key: 'png', id: 'settings-format-png-btn', label: 'PNG' },
  { key: 'webp', id: 'settings-format-webp-btn', label: 'WebP' },
  { key: 'tiff', id: 'settings-format-tiff-btn', label: 'TIFF' },
  { key: 'psd', id: 'settings-format-psd-btn', label: 'PSD' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  lastBackupInfo,
  backupReminderVisible,
  backupReminderText,
  onClose,
  onUpdateSettings,
  onBackupEditsJson,
  onBackupWithPhotosZip,
  onRestoreBackupFile,
  onClearAllData,
}) => {
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const caps = useMemo(() => getBackupSaveCapabilities(), []);
  const showQuality =
    settings.exportFormat === 'jpeg' ||
    settings.exportFormat === 'webp' ||
    settings.exportFormat === 'original';

  const backupMethods: { key: BackupSaveMethod; id: string; label: string; visible: boolean }[] = [
    { key: 'ask', id: 'settings-backup-method-ask-btn', label: 'Ask every time', visible: true },
    {
      key: 'share',
      id: 'settings-backup-method-share-btn',
      label: 'Share sheet',
      visible: caps.hasShareSheet,
    },
    {
      key: 'download',
      id: 'settings-backup-method-download-btn',
      label: 'Download',
      visible: true,
    },
  ];

  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="settings-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card settings-card">
        <div className="settings-header">
          <h2 className="modal-title" id="settings-modal-title">
            Settings
          </h2>
          <button
            type="button"
            id="settings-close-btn"
            className="btn btn-icon-only btn-ghost"
            aria-label="Close settings"
            onClick={onClose}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
            </svg>
          </button>
        </div>
        <p className="modal-subtitle">Default export preferences and local device storage.</p>

        <div className="batch-option-group">
          <span className="batch-option-label">Default export format</span>
          <div
            className="batch-format-grid"
            role="radiogroup"
            aria-label="Default export format"
          >
            {FORMAT_BUTTONS.map((f) => {
              const active = settings.exportFormat === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  className={active ? 'batch-seg-btn is-active' : 'batch-seg-btn'}
                  id={f.id}
                  data-settings-format={f.key}
                  role="radio"
                  aria-checked={active}
                  onClick={() => onUpdateSettings({ ...settings, exportFormat: f.key })}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          className={showQuality ? 'batch-option-group' : 'batch-option-group is-hidden'}
          id="settings-quality-group"
        >
          <div className="slider-header">
            <label htmlFor="slider-settings-quality" className="batch-option-label">
              Default quality
            </label>
            <output
              htmlFor="slider-settings-quality"
              id="value-settings-quality"
              className="slider-value is-modified"
            >
              {settings.exportQuality}%
            </output>
          </div>
          <div className="slider-track-wrap">
            <input
              type="range"
              id="slider-settings-quality"
              className="slider-input"
              min={50}
              max={100}
              step={1}
              value={settings.exportQuality}
              onChange={(e) =>
                onUpdateSettings({ ...settings, exportQuality: Number(e.target.value) })
              }
            />
          </div>
        </div>

        <div className="batch-option-group">
          <div className="settings-toggle-row">
            <div className="settings-toggle-text">
              <span className="batch-option-label">Remove metadata</span>
              <span className="settings-danger-desc">
                Strip camera and date EXIF data when exporting
              </span>
            </div>
            <button
              type="button"
              id="settings-remove-metadata-toggle"
              className={
                settings.removeMetadata ? 'mask-toggle-btn is-active' : 'mask-toggle-btn'
              }
              role="switch"
              aria-checked={settings.removeMetadata}
              aria-label="Remove metadata"
              onClick={() =>
                onUpdateSettings({ ...settings, removeMetadata: !settings.removeMetadata })
              }
            >
              {settings.removeMetadata ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        <div className="batch-option-group">
          <div className="settings-toggle-row">
            <div className="settings-toggle-text">
              <span className="batch-option-label">Show histogram by default</span>
              <span className="settings-danger-desc">
                Display the live RGB histogram above editing panels
              </span>
            </div>
            <button
              type="button"
              id="settings-histogram-toggle"
              className={
                settings.showHistogram ? 'mask-toggle-btn is-active' : 'mask-toggle-btn'
              }
              role="switch"
              aria-checked={settings.showHistogram}
              aria-label="Show histogram by default"
              onClick={() =>
                onUpdateSettings({ ...settings, showHistogram: !settings.showHistogram })
              }
            >
              {settings.showHistogram ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        <div className="settings-backup-box" id="settings-backup-section">
          <div className="settings-backup-text">
            <div className="settings-backup-header-row">
              <span className="batch-option-label">Backup &amp; Restore</span>
              <span className="settings-last-backup-text" id="settings-last-backup-text">
                {formatBackupAgeText(lastBackupInfo)}
              </span>
            </div>
            <span className="settings-danger-desc">
              Back up edits, snapshots, ratings, flags, albums, presets, and settings as a small
              JSON file — or include original photos in a ZIP archive.
            </span>
          </div>

          <div
            className={
              backupReminderVisible
                ? 'settings-backup-reminder'
                : 'settings-backup-reminder is-hidden'
            }
            id="settings-backup-reminder"
            role="status"
          >
            <svg className="backup-reminder-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
            </svg>
            <span id="settings-backup-reminder-text">
              {backupReminderText ||
                'Friendly reminder: It has been over 30 days since your last backup.'}
            </span>
          </div>

          <div className="settings-backup-method-group" id="settings-backup-method-group">
            <span className="batch-option-label" id="settings-backup-method-label">
              Backup save method
            </span>
            <div
              className="settings-backup-method-grid"
              role="radiogroup"
              aria-labelledby="settings-backup-method-label"
            >
              {backupMethods
                .filter((m) => m.visible)
                .map((m) => {
                  const active = settings.backupSaveMethod === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      className={active ? 'batch-seg-btn is-active' : 'batch-seg-btn'}
                      id={m.id}
                      data-backup-save-method={m.key}
                      role="radio"
                      aria-checked={active}
                      onClick={() => onUpdateSettings({ ...settings, backupSaveMethod: m.key })}
                    >
                      {m.label}
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="settings-backup-actions">
            <button
              type="button"
              id="settings-backup-edits-btn"
              className="btn btn-secondary settings-backup-btn"
              onClick={onBackupEditsJson}
            >
              <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" />
              </svg>
              <span>Backup</span>
            </button>
            <button
              type="button"
              id="settings-backup-photos-btn"
              className="btn btn-secondary settings-backup-btn"
              onClick={onBackupWithPhotosZip}
            >
              <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-4 10h-3v3h-2v-3H8v-2h3v-3h2v3h3v2z" />
              </svg>
              <span>Backup with photos</span>
            </button>
            <button
              type="button"
              id="settings-restore-edits-btn"
              className="btn btn-secondary settings-backup-btn settings-backup-btn-full"
              onClick={() => {
                if (restoreInputRef.current) {
                  restoreInputRef.current.value = '';
                  restoreInputRef.current.click();
                }
              }}
            >
              <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z" />
              </svg>
              <span>Restore</span>
            </button>
          </div>

          <p className="settings-backup-tip" id="settings-backup-tip">
            <svg className="backup-tip-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM17 13l-5 5-5-5h3V9h4v4h3z" />
            </svg>
            <span>
              Save your backup to Google Drive or another cloud so you can recover your photos if
              you lose this device.
            </span>
          </p>

          <input
            ref={restoreInputRef}
            type="file"
            id="restore-backup-input"
            hidden
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onRestoreBackupFile(file);
            }}
          />
        </div>

        <div className="settings-danger-box">
          <div className="settings-danger-text">
            <span className="batch-option-label">Device Storage</span>
            <span className="settings-danger-desc">
              Remove all saved photos, edits, custom presets, and reset preferences.
            </span>
          </div>
          <button
            type="button"
            id="settings-clear-data-btn"
            className="btn btn-danger settings-clear-btn"
            onClick={onClearAllData}
          >
            Clear all data
          </button>
        </div>

        <section
          className="settings-about-box"
          id="settings-about-section"
          aria-labelledby="settings-about-heading"
        >
          <span className="settings-about-heading" id="settings-about-heading">
            About
          </span>
          <div className="settings-about-row">
            <img
              src="./icons/icon-192.png"
              alt="VSE Photo Editor icon"
              className="settings-about-icon"
              width={44}
              height={44}
            />
            <div className="settings-about-meta">
              <strong className="settings-about-app">VSE Photo Editor</strong>
              <span className="settings-about-dev">Developed by VSE DEVELOPER</span>
              <span className="settings-about-version" id="settings-version-text">
                Version {APP_VERSION}
              </span>
              <span className="settings-about-note">
                Completely free to use — no subscriptions, ads, or watermarks on your photos.
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
