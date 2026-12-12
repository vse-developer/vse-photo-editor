import React, { useMemo, useRef } from 'react';
import {
  APP_VERSION,
  formatBackupAgeText,
  getBackupSaveCapabilities,
} from '../../engine/backupService';
import { formatCloudBytes } from '../../engine/driveSync';
import { LANGUAGE_OPTIONS } from '../../engine/i18n';
import type {
  AppLanguage,
  AppSettings,
  BackupSaveMethod,
  CloudAuthStatus,
  CloudStorageUsage,
  CloudSyncPhase,
  CloudTransferProgress,
  ExportFormat,
  GoogleUserProfile,
  LastBackupInfo,
} from '../../types/editor';

function lazyPreloadGisScript(): void {
  void import('../../engine/googleAuth')
    .then((mod) => mod.preloadGisScript())
    .catch(() => undefined);
}

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  lastBackupInfo: LastBackupInfo | null;
  backupReminderVisible: boolean;
  backupReminderText: string;
  // ---- Google Drive Cloud Backup props ----
  cloudConnected: boolean;
  cloudAuthStatus: CloudAuthStatus;
  cloudProfile: GoogleUserProfile | null;
  cloudSyncPhase: CloudSyncPhase;
  cloudTransferProgress: CloudTransferProgress | null;
  cloudUsage: CloudStorageUsage | null;
  cloudError: string | null;
  cloudLastSyncedAt: number | null;
  cloudOnlyCount: number;
  onGoogleSignIn: () => void;
  onGoogleReconnect: () => void;
  onGoogleSignOut: () => void;
  onCloudSyncNow: () => void;
  onCloudRetryUpload: () => void;
  onCloudCancelTransfer: () => void;
  onCloudRestoreAll: () => void;
  onDeleteCloudData: () => void;
  // ---- Existing Backup / Settings props ----
  onClose: () => void;
  onOpenTutorial: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onBackupEditsJson: () => void;
  onBackupWithPhotosZip: () => void;
  onRestoreBackupFile: (file: File) => void;
  onClearAllAutoTags: () => void;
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

function formatCloudSyncAge(ts: number | null): string {
  if (!ts) return 'Not synced yet';
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Synced just now';
  if (mins < 60) return `Synced ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Synced ${hrs}h ago`;
  return `Synced ${new Date(ts).toLocaleDateString()}`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  lastBackupInfo,
  backupReminderVisible,
  backupReminderText,
  cloudConnected,
  cloudAuthStatus,
  cloudProfile,
  cloudSyncPhase,
  cloudTransferProgress,
  cloudUsage,
  cloudError,
  cloudLastSyncedAt,
  cloudOnlyCount,
  onGoogleSignIn,
  onGoogleReconnect,
  onGoogleSignOut,
  onCloudSyncNow,
  onCloudRetryUpload,
  onCloudCancelTransfer,
  onCloudRestoreAll,
  onDeleteCloudData,
  onClose,
  onOpenTutorial,
  onUpdateSettings,
  onBackupEditsJson,
  onBackupWithPhotosZip,
  onRestoreBackupFile,
  onClearAllAutoTags,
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

  const isBusy =
    cloudSyncPhase === 'syncing_library' ||
    cloudSyncPhase === 'uploading' ||
    cloudSyncPhase === 'restoring' ||
    cloudSyncPhase === 'deleting';

  const initials = (cloudProfile?.name || cloudProfile?.email || 'G')
    .trim()
    .slice(0, 1)
    .toUpperCase();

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
        <p className="modal-subtitle">Default export preferences, language, optional cloud sync, and local storage.</p>

        <div className="batch-option-group" id="settings-language-section">
          <span className="batch-option-label" id="settings-language-label">
            Language
          </span>
          <div
            className="batch-format-grid"
            role="radiogroup"
            aria-labelledby="settings-language-label"
          >
            {LANGUAGE_OPTIONS.map((lang) => {
              const currentLang: AppLanguage = settings.language || 'en';
              const active = currentLang === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  id={`settings-lang-${lang.code}-btn`}
                  className={active ? 'batch-seg-btn is-active' : 'batch-seg-btn'}
                  role="radio"
                  aria-checked={active}
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      language: lang.code,
                      updatedAt: Date.now(),
                    })
                  }
                >
                  {lang.nativeLabel}
                </button>
              );
            })}
          </div>
        </div>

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
                  onClick={() =>
                    onUpdateSettings({ ...settings, exportFormat: f.key, updatedAt: Date.now() })
                  }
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
                onUpdateSettings({
                  ...settings,
                  exportQuality: Number(e.target.value),
                  updatedAt: Date.now(),
                })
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
                onUpdateSettings({
                  ...settings,
                  removeMetadata: !settings.removeMetadata,
                  updatedAt: Date.now(),
                })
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
                onUpdateSettings({
                  ...settings,
                  showHistogram: !settings.showHistogram,
                  updatedAt: Date.now(),
                })
              }
            >
              {settings.showHistogram ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        <div className="batch-option-group">
          <div className="settings-toggle-row">
            <div className="settings-toggle-text">
              <span className="batch-option-label">Auto-tag photos</span>
              <span className="settings-danger-desc">
                Automatically tag photo content on import in your browser (100% on-device)
              </span>
            </div>
            <button
              type="button"
              id="settings-auto-tag-toggle"
              className={
                settings.autoTagPhotos ? 'mask-toggle-btn is-active' : 'mask-toggle-btn'
              }
              role="switch"
              aria-checked={settings.autoTagPhotos}
              aria-label="Auto-tag photos"
              onClick={() =>
                onUpdateSettings({
                  ...settings,
                  autoTagPhotos: !settings.autoTagPhotos,
                  updatedAt: Date.now(),
                })
              }
            >
              {settings.autoTagPhotos ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        <div className="settings-danger-box">
          <div className="settings-danger-text">
            <span className="batch-option-label">Content Search Tags</span>
            <span className="settings-danger-desc">
              Remove all automatically generated tags from your library (custom tags you added are kept).
            </span>
          </div>
          <button
            type="button"
            id="settings-clear-auto-tags-btn"
            className="btn btn-secondary settings-clear-btn"
            onClick={onClearAllAutoTags}
          >
            Delete all auto tags
          </button>
        </div>

        {/* Account & Optional Google Drive Cloud Backup */}
        <section
          className="settings-account-box"
          id="settings-account-section"
          data-tutorial="backup-finish"
          aria-labelledby="settings-account-heading"
        >
          <div className="settings-backup-header-row">
            <span className="batch-option-label" id="settings-account-heading">
              Account
            </span>
            {cloudConnected && (
              <span className="settings-last-backup-text" id="settings-cloud-sync-age">
                {cloudAuthStatus === 'needs_reconnect'
                  ? 'Reconnect needed'
                  : cloudSyncPhase === 'offline'
                    ? 'Offline (local saved)'
                    : cloudSyncPhase === 'waiting_wifi'
                      ? 'Waiting for Wi-Fi'
                      : formatCloudSyncAge(cloudLastSyncedAt)}
              </span>
            )}
          </div>

          {!cloudConnected ? (
            <div className="settings-account-signedout">
              <span className="settings-danger-desc">
                Optional: sign in with Google to back up your edits, presets, settings, and
                optionally original photos across devices.
              </span>
              <button
                type="button"
                id="google-signin-btn"
                className="gsi-material-button"
                disabled={cloudAuthStatus === 'signing_in'}
                onPointerDown={() => lazyPreloadGisScript()}
                onClick={onGoogleSignIn}
              >
                <span className="gsi-material-button-icon" aria-hidden="true">
                  <svg viewBox="0 0 48 48">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </span>
                <span className="gsi-material-button-contents">
                  {cloudAuthStatus === 'signing_in' ? 'Signing in…' : 'Sign in with Google'}
                </span>
              </button>
              {cloudError && (
                <div className="settings-cloud-error" role="alert">
                  <span>{cloudError}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="settings-account-connected">
              <div className="settings-account-profile">
                {cloudProfile?.picture ? (
                  <img
                    src={cloudProfile.picture}
                    alt={cloudProfile.name || 'Google profile'}
                    className="settings-account-avatar"
                    referrerPolicy="no-referrer"
                    width={40}
                    height={40}
                  />
                ) : (
                  <div className="settings-account-avatar settings-account-avatar-fallback" aria-hidden="true">
                    {initials}
                  </div>
                )}
                <div className="settings-account-identity">
                  <strong className="settings-account-name">
                    {cloudProfile?.name || 'Google Account'}
                  </strong>
                  {cloudProfile?.email && (
                    <span className="settings-account-email">{cloudProfile.email}</span>
                  )}
                </div>
                {cloudAuthStatus === 'needs_reconnect' && (
                  <button
                    type="button"
                    id="settings-cloud-reconnect-btn"
                    className="btn btn-primary btn-compact"
                    onPointerDown={() => lazyPreloadGisScript()}
                    onClick={onGoogleReconnect}
                  >
                    Reconnect
                  </button>
                )}
              </div>

              <div className="settings-toggle-row">
                <div className="settings-toggle-text">
                  <span className="batch-option-label">Back up original photos</span>
                  <span className="settings-danger-desc">
                    Upload full original files to Google Drive (one at a time)
                  </span>
                </div>
                <button
                  type="button"
                  id="settings-cloud-originals-toggle"
                  className={
                    settings.cloudBackupOriginals
                      ? 'mask-toggle-btn is-active'
                      : 'mask-toggle-btn'
                  }
                  role="switch"
                  aria-checked={settings.cloudBackupOriginals}
                  aria-label="Back up original photos"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      cloudBackupOriginals: !settings.cloudBackupOriginals,
                      updatedAt: Date.now(),
                    })
                  }
                >
                  {settings.cloudBackupOriginals ? 'On' : 'Off'}
                </button>
              </div>

              <div className="settings-toggle-row">
                <div className="settings-toggle-text">
                  <span className="batch-option-label">Wi-Fi only</span>
                  <span className="settings-danger-desc">
                    Pause automatic photo uploads on cellular connections
                  </span>
                </div>
                <button
                  type="button"
                  id="settings-cloud-wifi-toggle"
                  className={
                    settings.cloudWifiOnly ? 'mask-toggle-btn is-active' : 'mask-toggle-btn'
                  }
                  role="switch"
                  aria-checked={settings.cloudWifiOnly}
                  aria-label="Wi-Fi only"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      cloudWifiOnly: !settings.cloudWifiOnly,
                      updatedAt: Date.now(),
                    })
                  }
                >
                  {settings.cloudWifiOnly ? 'On' : 'Off'}
                </button>
              </div>

              <div className="settings-cloud-usage" id="settings-cloud-usage-line">
                {cloudUsage ? (
                  <span>
                    App cloud data: <strong>{formatCloudBytes(cloudUsage.appBytes)}</strong>
                    {cloudUsage.driveFreeBytes !== null
                      ? ` • ${formatCloudBytes(cloudUsage.driveFreeBytes)} free in Drive`
                      : ''}
                  </span>
                ) : (
                  <span>App cloud data: Tap Sync now to check usage</span>
                )}
              </div>

              {cloudTransferProgress && (
                <div className="settings-cloud-progress" role="status">
                  <div className="settings-cloud-progress-head">
                    <span className="settings-cloud-progress-title">
                      {cloudSyncPhase === 'restoring' ? 'Downloading' : 'Uploading'}{' '}
                      {cloudTransferProgress.currentIndex} of {cloudTransferProgress.totalCount}:{' '}
                      {cloudTransferProgress.currentName}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-compact"
                      onClick={onCloudCancelTransfer}
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="batch-progress-track">
                    <div
                      className="batch-progress-fill"
                      style={{ width: `${Math.max(2, Math.min(100, cloudTransferProgress.pct))}%` }}
                    />
                  </div>
                </div>
              )}

              {cloudError && (
                <div className="settings-cloud-error" role="alert">
                  <span>{cloudError}</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    onPointerDown={() => {
                      if (cloudAuthStatus === 'needs_reconnect') lazyPreloadGisScript();
                    }}
                    onClick={
                      cloudAuthStatus === 'needs_reconnect'
                        ? onGoogleReconnect
                        : onCloudRetryUpload
                    }
                  >
                    {cloudAuthStatus === 'needs_reconnect' ? 'Reconnect' : 'Retry'}
                  </button>
                </div>
              )}

              <div className="settings-cloud-actions">
                <button
                  type="button"
                  id="settings-cloud-sync-btn"
                  className="btn btn-secondary settings-backup-btn"
                  disabled={isBusy}
                  onClick={onCloudSyncNow}
                >
                  <span>{isBusy ? 'Syncing…' : 'Sync now'}</span>
                </button>
                {cloudOnlyCount > 0 ? (
                  <button
                    type="button"
                    id="settings-cloud-restore-all-btn"
                    className="btn btn-primary settings-backup-btn"
                    disabled={isBusy}
                    onClick={onCloudRestoreAll}
                  >
                    <span>Restore all ({cloudOnlyCount})</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    id="settings-google-signout-btn"
                    className="btn btn-secondary settings-backup-btn"
                    disabled={isBusy}
                    onClick={onGoogleSignOut}
                  >
                    <span>Sign out</span>
                  </button>
                )}
              </div>

              {cloudOnlyCount > 0 && (
                <button
                  type="button"
                  id="settings-google-signout-secondary-btn"
                  className="btn btn-secondary settings-backup-btn"
                  disabled={isBusy}
                  onClick={onGoogleSignOut}
                >
                  <span>Sign out</span>
                </button>
              )}

              <button
                type="button"
                id="settings-delete-cloud-btn"
                className="btn btn-danger settings-clear-btn"
                disabled={isBusy}
                onClick={onDeleteCloudData}
              >
                Delete my cloud data
              </button>
            </div>
          )}

          <p className="settings-danger-desc settings-cloud-disclosure">
            Your edits and photos are stored in a hidden app folder in your own Google Drive. Only
            this app can read them, and the developer cannot see them. You can remove them any time
            here or in Google account settings &gt; Manage third-party access.
          </p>
        </section>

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
                      onClick={() =>
                        onUpdateSettings({
                          ...settings,
                          backupSaveMethod: m.key,
                          updatedAt: Date.now(),
                        })
                      }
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

        <div className="settings-tutorial-box">
          <div className="settings-danger-text">
            <span className="batch-option-label">Interactive Tutorial</span>
            <span className="settings-danger-desc">
              Replay the 22-step walkthrough for editing tools, content search, suggested presets, AI masking, portrait retouch, export, and backup.
            </span>
          </div>
          <button
            type="button"
            id="settings-tutorial-btn"
            className="btn btn-secondary settings-tutorial-btn"
            onClick={onOpenTutorial}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z" />
            </svg>
            <span>Tutorial</span>
          </button>
        </div>

        <section
          className="settings-about-box"
          id="settings-privacy-section"
          aria-labelledby="settings-privacy-heading"
        >
          <span className="settings-about-heading" id="settings-privacy-heading">
            Privacy &amp; On-Device AI
          </span>
          <p className="settings-danger-desc" style={{ margin: 0 }}>
            AI Masking, Portrait Retouch (478-point face landmark detection), Content Tagging, and
            Adaptive Preset suggestions run 100% locally on your device inside your browser. Models
            download once for offline use, and no face data, tags, or photos are ever uploaded to
            developer servers.
          </p>
        </section>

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
              <div className="settings-about-links">
                <a
                  href="./privacy.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="settings-about-link"
                >
                  Privacy Policy
                </a>
                <a
                  href="./about.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="settings-about-link"
                >
                  About
                </a>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
