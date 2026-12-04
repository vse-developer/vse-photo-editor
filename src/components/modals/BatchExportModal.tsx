import React from 'react';
import { imageFormats } from '../../engine';
import type {
  BatchExportOptions,
  BatchExportSize,
  BatchFailureItem,
  ExportFormat,
} from '../../types/editor';

export type BatchExportStep = 'options' | 'progress' | 'summary';

interface BatchExportModalProps {
  open: boolean;
  step: BatchExportStep;
  selectedCount: number;
  options: BatchExportOptions;
  progressCurrent: number;
  progressTotal: number;
  progressName: string;
  summaryTitle: string;
  summarySubtitle: string;
  failedItems: BatchFailureItem[];
  onChangeOptions: (next: BatchExportOptions) => void;
  onCancelOptions: () => void;
  onStartExport: () => void;
  onCancelProgress: () => void;
  onCloseSummary: () => void;
}

const FORMAT_BUTTONS: { key: ExportFormat; id: string; label: string }[] = [
  { key: 'original', id: 'batch-format-original-btn', label: 'Original' },
  { key: 'jpeg', id: 'batch-format-jpg-btn', label: 'JPEG' },
  { key: 'png', id: 'batch-format-png-btn', label: 'PNG' },
  { key: 'webp', id: 'batch-format-webp-btn', label: 'WebP' },
  { key: 'tiff', id: 'batch-format-tiff-btn', label: 'TIFF' },
  { key: 'psd', id: 'batch-format-psd-btn', label: 'PSD' },
];

const SIZE_BUTTONS: { key: BatchExportSize; label: string; aria?: string }[] = [
  { key: 'original', label: 'Original' },
  { key: '4096', label: '4096 px', aria: 'Long edge 4096 px' },
  { key: '2048', label: '2048 px', aria: 'Long edge 2048 px' },
  { key: '1080', label: '1080 px', aria: 'Long edge 1080 px' },
];

export const BatchExportModal: React.FC<BatchExportModalProps> = ({
  open,
  step,
  selectedCount,
  options,
  progressCurrent,
  progressTotal,
  progressName,
  summaryTitle,
  summarySubtitle,
  failedItems,
  onChangeOptions,
  onCancelOptions,
  onStartExport,
  onCancelProgress,
  onCloseSummary,
}) => {
  const showQuality = options.format === 'jpeg' || options.format === 'webp' || options.format === 'original';
  const ext =
    options.format === 'original'
      ? 'ext'
      : imageFormats
        ? imageFormats.getFileExtensionForFormat(options.format)
        : options.format === 'jpeg'
          ? 'jpg'
          : options.format;
  const pct =
    progressTotal > 0
      ? Math.max(0, Math.min(100, Math.round((progressCurrent / progressTotal) * 100)))
      : 0;

  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="batch-export-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-export-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && step === 'options') onCancelOptions();
      }}
    >
      <div className="modal-card batch-export-card">
        <div
          id="batch-export-options-view"
          className={step === 'options' ? '' : 'is-hidden'}
        >
          <h2 className="modal-title" id="batch-export-title">
            Batch Export
          </h2>
          <p className="modal-subtitle" id="batch-export-options-subtitle">
            {selectedCount === 1 ? '1 photo selected' : `${selectedCount} photos selected`}
          </p>

          <div className="batch-option-group">
            <span className="batch-option-label">Format</span>
            <div className="batch-format-grid" role="radiogroup" aria-label="Export file format">
              {FORMAT_BUTTONS.map((f) => {
                const active = options.format === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    className={active ? 'batch-seg-btn is-active' : 'batch-seg-btn'}
                    id={f.id}
                    data-batch-format={f.key}
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChangeOptions({ ...options, format: f.key })}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className={showQuality ? 'batch-option-group' : 'batch-option-group is-hidden'}
            id="batch-quality-group"
          >
            <div className="slider-header">
              <label htmlFor="slider-batch-quality" className="batch-option-label">
                Quality
              </label>
              <output
                htmlFor="slider-batch-quality"
                id="value-batch-quality"
                className="slider-value is-modified"
              >
                {options.quality}%
              </output>
            </div>
            <div className="slider-track-wrap">
              <input
                type="range"
                id="slider-batch-quality"
                className="slider-input"
                min={50}
                max={100}
                step={1}
                value={options.quality}
                onChange={(e) =>
                  onChangeOptions({ ...options, quality: Number(e.target.value) })
                }
              />
            </div>
          </div>

          <div className="batch-option-group">
            <div className="settings-toggle-row">
              <div className="settings-toggle-text">
                <span className="batch-option-label">Remove metadata</span>
                <span className="settings-danger-desc">
                  Strip camera and date EXIF data on export
                </span>
              </div>
              <button
                type="button"
                id="batch-remove-metadata-toggle"
                className={
                  options.removeMetadata ? 'mask-toggle-btn is-active' : 'mask-toggle-btn'
                }
                role="switch"
                aria-checked={options.removeMetadata}
                aria-label="Remove metadata"
                onClick={() =>
                  onChangeOptions({ ...options, removeMetadata: !options.removeMetadata })
                }
              >
                {options.removeMetadata ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <div className="batch-option-group">
            <span className="batch-option-label">
              Size <small className="batch-option-sub">(long edge)</small>
            </span>
            <div className="batch-size-grid" role="radiogroup" aria-label="Export output size">
              {SIZE_BUTTONS.map((s) => {
                const active = options.size === s.key;
                return (
                  <button
                    key={s.key}
                    type="button"
                    className={active ? 'batch-size-btn is-active' : 'batch-size-btn'}
                    data-batch-size={s.key}
                    role="radio"
                    aria-checked={active}
                    aria-label={s.aria}
                    onClick={() => onChangeOptions({ ...options, size: s.key })}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="batch-option-group batch-filename-box">
            <span className="batch-option-label">File name</span>
            <span className="batch-filename-preview" id="batch-filename-preview">
              {options.format === 'original'
                ? 'Original name + "_edited" (photo_edited.<same ext>)'
                : `Original name + "_edited" (photo_edited.${ext})`}
            </span>
          </div>

          <div className="modal-actions">
            <button
              type="button"
              id="batch-options-cancel-btn"
              className="btn btn-secondary"
              onClick={onCancelOptions}
            >
              Cancel
            </button>
            <button
              type="button"
              id="batch-options-start-btn"
              className="btn btn-primary"
              onClick={onStartExport}
            >
              Export
            </button>
          </div>
        </div>

        <div
          id="batch-export-progress-view"
          className={step === 'progress' ? '' : 'is-hidden'}
        >
          <h2 className="modal-title">Exporting Photos</h2>
          <p className="batch-progress-status" id="batch-export-progress-text">
            Exporting {progressCurrent} of {progressTotal}
          </p>
          <p className="batch-progress-name" id="batch-export-current-name">
            {progressName}
          </p>
          <div
            className="batch-progress-track"
            id="batch-export-progress-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <div
              className="batch-progress-fill"
              id="batch-export-progress-fill"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="modal-actions">
            <button
              type="button"
              id="batch-export-progress-cancel-btn"
              className="btn btn-secondary"
              onClick={onCancelProgress}
            >
              Cancel
            </button>
          </div>
        </div>

        <div
          id="batch-export-summary-view"
          className={step === 'summary' ? '' : 'is-hidden'}
        >
          <h2 className="modal-title" id="batch-export-summary-title">
            {summaryTitle}
          </h2>
          <p className="modal-subtitle" id="batch-export-summary-subtitle">
            {summarySubtitle}
          </p>
          <ul
            className={
              failedItems.length > 0 ? 'batch-failed-list' : 'batch-failed-list is-hidden'
            }
            id="batch-export-failed-list"
            aria-label="Failed photos"
          >
            {failedItems.map((item, idx) => (
              <li key={`${idx}-${item.name}`}>
                <strong>{item.name}</strong>: {item.reason}
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button
              type="button"
              id="batch-export-summary-close-btn"
              className="btn btn-primary"
              onClick={onCloseSummary}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
