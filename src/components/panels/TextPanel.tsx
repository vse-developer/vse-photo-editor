import React, { useEffect, useState } from 'react';
import { SliderControl } from './SliderControl';
import { sanitizeHexColor, TEXT_LIMITS } from '../../engine/editState';
import { MAX_TEXT_LAYERS, QUICK_TEXT_COLORS, TEXT_FONTS } from '../../engine/textFonts';
import type { TextAlign, TextLayer } from '../../types/editor';

interface TextPanelProps {
  active: boolean;
  disabled: boolean;
  layers: TextLayer[];
  selectedTextId: string | null;
  showText: boolean;
  onAddText: () => void;
  onToggleShowText: () => void;
  onSelectLayer: (id: string) => void;
  onEditLayerText: (id: string) => void;
  onToggleLayerVisible: (id: string) => void;
  onDuplicateLayer: (id: string) => void;
  onReorderLayer: (id: string, direction: 'forward' | 'backward') => void;
  onDeleteLayer: (id: string) => void;
  onPatchLayerLive: (id: string, patch: Partial<TextLayer>) => void;
  onPatchLayerCommit: (id: string, patch: Partial<TextLayer>) => void;
  onCommitSliderStep: () => void;
}

interface ColorControlRowProps {
  idPrefix: string;
  label: string;
  value: string;
  disabled: boolean;
  onLiveChange: (hex: string) => void;
  onCommitChange: (hex: string) => void;
  onSliderCommit: () => void;
}

const ColorControlRow: React.FC<ColorControlRowProps> = ({
  idPrefix,
  label,
  value,
  disabled,
  onLiveChange,
  onCommitChange,
  onSliderCommit,
}) => {
  const [hexDraft, setHexDraft] = useState(value);

  useEffect(() => {
    setHexDraft(value);
  }, [value]);

  const applyHexDraft = (raw: string) => {
    const clean = sanitizeHexColor(raw, value);
    setHexDraft(clean);
    if (clean !== value) {
      onCommitChange(clean);
    }
  };

  return (
    <div className="text-color-block">
      <div className="text-subrow-header">
        <span className="slider-label">{label}</span>
        <div className="text-hex-input-group">
          <label className="text-picker-btn" title={`Pick ${label.toLowerCase()}`}>
            <span
              className="text-picker-preview"
              style={{ backgroundColor: value }}
              aria-hidden="true"
            />
            <input
              type="color"
              id={`${idPrefix}-color-native`}
              className="text-native-color-input"
              aria-label={`${label} picker`}
              disabled={disabled}
              value={value}
              onChange={(e) => {
                const next = sanitizeHexColor(e.target.value, value);
                setHexDraft(next);
                onLiveChange(next);
              }}
              onBlur={() => onSliderCommit()}
            />
          </label>
          <input
            type="text"
            id={`${idPrefix}-color-hex`}
            className="text-hex-input"
            aria-label={`${label} hex value`}
            maxLength={7}
            spellCheck={false}
            autoCapitalize="characters"
            disabled={disabled}
            value={hexDraft}
            onChange={(e) => {
              const raw = e.target.value;
              setHexDraft(raw);
              const trimmed = raw.trim();
              if (/^#?[0-9a-fA-F]{6}$/.test(trimmed)) {
                const prefixed = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
                onLiveChange(sanitizeHexColor(prefixed, value));
              }
            }}
            onBlur={() => applyHexDraft(hexDraft)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                applyHexDraft(hexDraft);
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
          />
        </div>
      </div>

      <div className="text-swatch-row" role="group" aria-label={`${label} quick swatches`}>
        {QUICK_TEXT_COLORS.map((swatch) => {
          const isCurrent = value.toUpperCase() === swatch.toUpperCase();
          return (
            <button
              key={swatch}
              type="button"
              className={isCurrent ? 'text-color-swatch is-active' : 'text-color-swatch'}
              style={{ backgroundColor: swatch }}
              aria-label={`Set ${label.toLowerCase()} to ${swatch}`}
              aria-pressed={isCurrent}
              disabled={disabled}
              onClick={() => onCommitChange(swatch)}
            />
          );
        })}
      </div>
    </div>
  );
};

export const TextPanel: React.FC<TextPanelProps> = ({
  active,
  disabled,
  layers,
  selectedTextId,
  showText,
  onAddText,
  onToggleShowText,
  onSelectLayer,
  onEditLayerText,
  onToggleLayerVisible,
  onDuplicateLayer,
  onReorderLayer,
  onDeleteLayer,
  onPatchLayerLive,
  onPatchLayerCommit,
  onCommitSliderStep,
}) => {
  const selectedLayer = layers.find((l) => l.id === selectedTextId) || layers[layers.length - 1] || null;
  const atLayerLimit = layers.length >= MAX_TEXT_LAYERS;

  return (
    <section
      className={active ? 'tab-panel' : 'tab-panel is-hidden'}
      id="panel-text"
      data-panel="text"
      data-tutorial="text"
      aria-label="Text layers and typography"
    >
      <div className="text-controls">
        {/* Top bar: Add Text + Layer Count + Show/Hide All Text Toggle */}
        <div className="text-top-row">
          <button
            type="button"
            id="add-text-layer-btn"
            className="btn btn-primary btn-add-text"
            disabled={disabled || atLayerLimit}
            onClick={onAddText}
          >
            <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 4v3h5.5v12h3V7H19V4H5zm14 9h-2v3h-3v2h3v3h2v-3h3v-2h-3v-3z" />
            </svg>
            <span>Add text</span>
          </button>

          <span className="text-count-pill" id="text-count-label">
            {layers.length} / {MAX_TEXT_LAYERS}
          </span>

          <button
            type="button"
            id="show-text-toggle-btn"
            className={showText ? 'btn btn-secondary btn-text-toggle is-active' : 'btn btn-secondary btn-text-toggle'}
            disabled={disabled || layers.length === 0}
            aria-pressed={showText}
            aria-label="Temporarily show or hide all text layers"
            onClick={onToggleShowText}
          >
            <span>{showText ? 'Show text: On' : 'Show text: Off'}</span>
          </button>
        </div>

        {/* Layer list (select, show/hide, duplicate, reorder, delete) */}
        {layers.length > 0 ? (
          <div className="text-layer-list" role="list" aria-label="Text layers">
            {[...layers].reverse().map((layer, revIdx) => {
              const actualIndex = layers.length - 1 - revIdx;
              const isSelected = selectedLayer?.id === layer.id;
              const isTopmost = actualIndex === layers.length - 1;
              const isBottommost = actualIndex === 0;
              const snippet = layer.text.replace(/\s+/g, ' ').trim() || 'Empty text';

              return (
                <div
                  key={layer.id}
                  role="listitem"
                  className={
                    isSelected
                      ? 'text-layer-row is-selected'
                      : !layer.visible
                        ? 'text-layer-row is-hidden-layer'
                        : 'text-layer-row'
                  }
                >
                  <button
                    type="button"
                    className="text-layer-select-btn"
                    onClick={() => onSelectLayer(layer.id)}
                    onDoubleClick={() => onEditLayerText(layer.id)}
                  >
                    <span className="text-layer-index">T{actualIndex + 1}</span>
                    <span className="text-layer-snippet">{snippet}</span>
                  </button>

                  <div className="text-layer-actions">
                    <button
                      type="button"
                      className="text-layer-icon-btn"
                      aria-label={layer.visible ? 'Hide text layer' : 'Show text layer'}
                      title={layer.visible ? 'Hide layer' : 'Show layer'}
                      disabled={disabled}
                      onClick={() => onToggleLayerVisible(layer.id)}
                    >
                      {layer.visible ? (
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46A11.804 11.804 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78l3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z" />
                        </svg>
                      )}
                    </button>

                    <button
                      type="button"
                      className="text-layer-icon-btn"
                      aria-label="Edit text content"
                      title="Edit text"
                      disabled={disabled}
                      onClick={() => onEditLayerText(layer.id)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      className="text-layer-icon-btn"
                      aria-label="Duplicate text layer"
                      title="Duplicate layer"
                      disabled={disabled || atLayerLimit}
                      onClick={() => onDuplicateLayer(layer.id)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      className="text-layer-icon-btn"
                      aria-label="Bring text layer forward"
                      title="Bring forward"
                      disabled={disabled || isTopmost}
                      onClick={() => onReorderLayer(layer.id, 'forward')}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      className="text-layer-icon-btn"
                      aria-label="Send text layer backward"
                      title="Send backward"
                      disabled={disabled || isBottommost}
                      onClick={() => onReorderLayer(layer.id, 'backward')}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      className="text-layer-icon-btn is-danger"
                      aria-label="Delete text layer"
                      title="Delete layer"
                      disabled={disabled}
                      onClick={() => onDeleteLayer(layer.id)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
                      </svg>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-empty-hint">
            Tap Add text to place a caption on the photo. Drag to move, or pinch &amp; twist with two fingers to resize and rotate.
          </p>
        )}

        {/* Style controls for selected layer */}
        {selectedLayer && (
          <div className="text-style-controls">
            <div className="text-edit-trigger-row">
              <button
                type="button"
                id="text-edit-content-btn"
                className="btn btn-secondary text-edit-content-btn"
                disabled={disabled}
                onClick={() => onEditLayerText(selectedLayer.id)}
              >
                <svg className="btn-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
                </svg>
                <span>Edit text</span>
              </button>

              {/* Format & Alignment Touch Controls */}
              <div className="text-format-group" role="group" aria-label="Text formatting">
                <button
                  type="button"
                  className={selectedLayer.bold ? 'text-toggle-chip is-active' : 'text-toggle-chip'}
                  aria-pressed={selectedLayer.bold}
                  aria-label="Bold"
                  disabled={disabled}
                  onClick={() => onPatchLayerCommit(selectedLayer.id, { bold: !selectedLayer.bold })}
                >
                  <strong>B</strong>
                </button>
                <button
                  type="button"
                  className={selectedLayer.italic ? 'text-toggle-chip is-active' : 'text-toggle-chip'}
                  aria-pressed={selectedLayer.italic}
                  aria-label="Italic"
                  disabled={disabled}
                  onClick={() => onPatchLayerCommit(selectedLayer.id, { italic: !selectedLayer.italic })}
                >
                  <em>I</em>
                </button>
                <button
                  type="button"
                  className={selectedLayer.underline ? 'text-toggle-chip is-active' : 'text-toggle-chip'}
                  aria-pressed={selectedLayer.underline}
                  aria-label="Underline"
                  disabled={disabled}
                  onClick={() =>
                    onPatchLayerCommit(selectedLayer.id, { underline: !selectedLayer.underline })
                  }
                >
                  <span style={{ textDecoration: 'underline' }}>U</span>
                </button>
              </div>

              <div className="text-format-group" role="group" aria-label="Text alignment">
                {(['left', 'center', 'right'] as TextAlign[]).map((alignOpt) => (
                  <button
                    key={alignOpt}
                    type="button"
                    className={
                      selectedLayer.align === alignOpt
                        ? 'text-toggle-chip is-active'
                        : 'text-toggle-chip'
                    }
                    aria-pressed={selectedLayer.align === alignOpt}
                    aria-label={`Align ${alignOpt}`}
                    disabled={disabled}
                    onClick={() => onPatchLayerCommit(selectedLayer.id, { align: alignOpt })}
                  >
                    {alignOpt === 'left' && (
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                        <path d="M15 15H3v2h12v-2zm0-8H3v2h12V7zM3 13h18v-2H3v2zm0 8h18v-2H3v2zM3 3v2h18V3H3z" />
                      </svg>
                    )}
                    {alignOpt === 'center' && (
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                        <path d="M7 15v2h10v-2H7zm-4 6h18v-2H3v2zm0-8h18v-2H3v2zm4-6v2h10V7H7zM3 3v2h18V3H3z" />
                      </svg>
                    )}
                    {alignOpt === 'right' && (
                      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                        <path d="M3 21h18v-2H3v2zm6-4h12v-2H9v2zm-6-4h18v-2H3v2zm6-4h12V7H9v2zM3 3v2h18V3H3z" />
                      </svg>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Bundled Offline Font Selector */}
            <div className="text-section-block">
              <div className="text-subrow-header">
                <span className="slider-label">Font</span>
                <span className="text-section-meta">
                  {TEXT_FONTS.find((f) => f.id === selectedLayer.fontId)?.label || 'Inter'}
                </span>
              </div>
              <div className="text-font-strip" role="listbox" aria-label="Bundled fonts">
                {TEXT_FONTS.map((font) => {
                  const isCurrent = selectedLayer.fontId === font.id;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      role="option"
                      aria-selected={isCurrent}
                      className={isCurrent ? 'text-font-chip is-active' : 'text-font-chip'}
                      disabled={disabled}
                      onClick={() => onPatchLayerCommit(selectedLayer.id, { fontId: font.id })}
                    >
                      <span
                        className="text-font-sample"
                        style={{
                          fontFamily: font.cssFamily,
                          fontWeight: font.normalWeight,
                        }}
                      >
                        {font.previewSample}
                      </span>
                      <span className="text-font-name">{font.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Typography Sliders + Color */}
            <div className="sliders-list">
              <SliderControl
                id="slider-text-size"
                label="Size"
                value={Math.round(selectedLayer.fontSize * 1000)}
                defaultValue={Math.round(TEXT_LIMITS.defaultFontSize * 1000)}
                min={Math.round(TEXT_LIMITS.minFontSize * 1000)}
                max={Math.round(TEXT_LIMITS.maxFontSize * 1000)}
                step={1}
                disabled={disabled}
                displayValue={String(Math.round(selectedLayer.fontSize * 1000))}
                onInput={(v) => onPatchLayerLive(selectedLayer.id, { fontSize: v / 1000 })}
                onCommit={onCommitSliderStep}
                onReset={() =>
                  onPatchLayerCommit(selectedLayer.id, { fontSize: TEXT_LIMITS.defaultFontSize })
                }
              />

              <SliderControl
                id="slider-text-opacity"
                label="Opacity"
                value={Math.round(selectedLayer.opacity)}
                defaultValue={100}
                min={TEXT_LIMITS.minOpacity}
                max={TEXT_LIMITS.maxOpacity}
                step={1}
                disabled={disabled}
                displayValue={`${Math.round(selectedLayer.opacity)}%`}
                onInput={(v) => onPatchLayerLive(selectedLayer.id, { opacity: v })}
                onCommit={onCommitSliderStep}
                onReset={() => onPatchLayerCommit(selectedLayer.id, { opacity: 100 })}
              />

              <ColorControlRow
                idPrefix="text-fill"
                label="Color"
                value={selectedLayer.color}
                disabled={disabled}
                onLiveChange={(hex) => onPatchLayerLive(selectedLayer.id, { color: hex })}
                onCommitChange={(hex) => onPatchLayerCommit(selectedLayer.id, { color: hex })}
                onSliderCommit={onCommitSliderStep}
              />

              <SliderControl
                id="slider-text-letter-spacing"
                label="Letter spacing"
                value={Math.round(selectedLayer.letterSpacing * 100)}
                defaultValue={0}
                min={Math.round(TEXT_LIMITS.minLetterSpacing * 100)}
                max={Math.round(TEXT_LIMITS.maxLetterSpacing * 100)}
                step={1}
                hasZeroTick
                disabled={disabled}
                displayValue={String(Math.round(selectedLayer.letterSpacing * 100))}
                onInput={(v) => onPatchLayerLive(selectedLayer.id, { letterSpacing: v / 100 })}
                onCommit={onCommitSliderStep}
                onReset={() => onPatchLayerCommit(selectedLayer.id, { letterSpacing: 0 })}
              />

              <SliderControl
                id="slider-text-line-height"
                label="Line height"
                value={Math.round(selectedLayer.lineHeight * 100)}
                defaultValue={125}
                min={Math.round(TEXT_LIMITS.minLineHeight * 100)}
                max={Math.round(TEXT_LIMITS.maxLineHeight * 100)}
                step={1}
                disabled={disabled}
                displayValue={(selectedLayer.lineHeight || 1.25).toFixed(2)}
                onInput={(v) => onPatchLayerLive(selectedLayer.id, { lineHeight: v / 100 })}
                onCommit={onCommitSliderStep}
                onReset={() => onPatchLayerCommit(selectedLayer.id, { lineHeight: 1.25 })}
              />
            </div>

            {/* Shadow Controls */}
            <div className="text-effect-card">
              <div className="text-effect-header">
                <span className="text-effect-title">Shadow</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedLayer.shadowEnabled}
                  className={
                    selectedLayer.shadowEnabled
                      ? 'text-switch-btn is-active'
                      : 'text-switch-btn'
                  }
                  disabled={disabled}
                  onClick={() =>
                    onPatchLayerCommit(selectedLayer.id, {
                      shadowEnabled: !selectedLayer.shadowEnabled,
                    })
                  }
                >
                  {selectedLayer.shadowEnabled ? 'On' : 'Off'}
                </button>
              </div>
              {selectedLayer.shadowEnabled && (
                <div className="sliders-list">
                  <ColorControlRow
                    idPrefix="text-shadow"
                    label="Shadow color"
                    value={selectedLayer.shadowColor}
                    disabled={disabled}
                    onLiveChange={(hex) =>
                      onPatchLayerLive(selectedLayer.id, { shadowColor: hex })
                    }
                    onCommitChange={(hex) =>
                      onPatchLayerCommit(selectedLayer.id, { shadowColor: hex })
                    }
                    onSliderCommit={onCommitSliderStep}
                  />
                  <SliderControl
                    id="slider-text-shadow-blur"
                    label="Blur"
                    value={Math.round(selectedLayer.shadowBlur)}
                    defaultValue={18}
                    min={TEXT_LIMITS.minShadowBlur}
                    max={TEXT_LIMITS.maxShadowBlur}
                    step={1}
                    disabled={disabled}
                    displayValue={String(Math.round(selectedLayer.shadowBlur))}
                    onInput={(v) => onPatchLayerLive(selectedLayer.id, { shadowBlur: v })}
                    onCommit={onCommitSliderStep}
                    onReset={() => onPatchLayerCommit(selectedLayer.id, { shadowBlur: 18 })}
                  />
                  <SliderControl
                    id="slider-text-shadow-ox"
                    label="Offset X"
                    value={Math.round(selectedLayer.shadowOffsetX)}
                    defaultValue={0}
                    min={TEXT_LIMITS.minShadowOffset}
                    max={TEXT_LIMITS.maxShadowOffset}
                    step={1}
                    hasZeroTick
                    disabled={disabled}
                    displayValue={String(Math.round(selectedLayer.shadowOffsetX))}
                    onInput={(v) => onPatchLayerLive(selectedLayer.id, { shadowOffsetX: v })}
                    onCommit={onCommitSliderStep}
                    onReset={() => onPatchLayerCommit(selectedLayer.id, { shadowOffsetX: 0 })}
                  />
                  <SliderControl
                    id="slider-text-shadow-oy"
                    label="Offset Y"
                    value={Math.round(selectedLayer.shadowOffsetY)}
                    defaultValue={6}
                    min={TEXT_LIMITS.minShadowOffset}
                    max={TEXT_LIMITS.maxShadowOffset}
                    step={1}
                    hasZeroTick
                    disabled={disabled}
                    displayValue={String(Math.round(selectedLayer.shadowOffsetY))}
                    onInput={(v) => onPatchLayerLive(selectedLayer.id, { shadowOffsetY: v })}
                    onCommit={onCommitSliderStep}
                    onReset={() => onPatchLayerCommit(selectedLayer.id, { shadowOffsetY: 6 })}
                  />
                </div>
              )}
            </div>

            {/* Outline Controls */}
            <div className="text-effect-card">
              <div className="text-effect-header">
                <span className="text-effect-title">Outline</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedLayer.outlineEnabled}
                  className={
                    selectedLayer.outlineEnabled
                      ? 'text-switch-btn is-active'
                      : 'text-switch-btn'
                  }
                  disabled={disabled}
                  onClick={() =>
                    onPatchLayerCommit(selectedLayer.id, {
                      outlineEnabled: !selectedLayer.outlineEnabled,
                    })
                  }
                >
                  {selectedLayer.outlineEnabled ? 'On' : 'Off'}
                </button>
              </div>
              {selectedLayer.outlineEnabled && (
                <div className="sliders-list">
                  <ColorControlRow
                    idPrefix="text-outline"
                    label="Outline color"
                    value={selectedLayer.outlineColor}
                    disabled={disabled}
                    onLiveChange={(hex) =>
                      onPatchLayerLive(selectedLayer.id, { outlineColor: hex })
                    }
                    onCommitChange={(hex) =>
                      onPatchLayerCommit(selectedLayer.id, { outlineColor: hex })
                    }
                    onSliderCommit={onCommitSliderStep}
                  />
                  <SliderControl
                    id="slider-text-outline-width"
                    label="Outline width"
                    value={Math.round(selectedLayer.outlineWidth)}
                    defaultValue={8}
                    min={TEXT_LIMITS.minOutlineWidth}
                    max={TEXT_LIMITS.maxOutlineWidth}
                    step={1}
                    disabled={disabled}
                    displayValue={String(Math.round(selectedLayer.outlineWidth))}
                    onInput={(v) => onPatchLayerLive(selectedLayer.id, { outlineWidth: v })}
                    onCommit={onCommitSliderStep}
                    onReset={() => onPatchLayerCommit(selectedLayer.id, { outlineWidth: 8 })}
                  />
                </div>
              )}
            </div>

            {/* Background Box Controls */}
            <div className="text-effect-card">
              <div className="text-effect-header">
                <span className="text-effect-title">Background box</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedLayer.boxEnabled}
                  className={
                    selectedLayer.boxEnabled
                      ? 'text-switch-btn is-active'
                      : 'text-switch-btn'
                  }
                  disabled={disabled}
                  onClick={() =>
                    onPatchLayerCommit(selectedLayer.id, {
                      boxEnabled: !selectedLayer.boxEnabled,
                    })
                  }
                >
                  {selectedLayer.boxEnabled ? 'On' : 'Off'}
                </button>
              </div>
              {selectedLayer.boxEnabled && (
                <div className="sliders-list">
                  <ColorControlRow
                    idPrefix="text-box"
                    label="Box color"
                    value={selectedLayer.boxColor}
                    disabled={disabled}
                    onLiveChange={(hex) => onPatchLayerLive(selectedLayer.id, { boxColor: hex })}
                    onCommitChange={(hex) =>
                      onPatchLayerCommit(selectedLayer.id, { boxColor: hex })
                    }
                    onSliderCommit={onCommitSliderStep}
                  />
                  <SliderControl
                    id="slider-text-box-opacity"
                    label="Box opacity"
                    value={Math.round(selectedLayer.boxOpacity)}
                    defaultValue={75}
                    min={0}
                    max={100}
                    step={1}
                    disabled={disabled}
                    displayValue={`${Math.round(selectedLayer.boxOpacity)}%`}
                    onInput={(v) => onPatchLayerLive(selectedLayer.id, { boxOpacity: v })}
                    onCommit={onCommitSliderStep}
                    onReset={() => onPatchLayerCommit(selectedLayer.id, { boxOpacity: 75 })}
                  />
                  <SliderControl
                    id="slider-text-box-radius"
                    label="Corner radius"
                    value={Math.round(selectedLayer.boxRadius)}
                    defaultValue={24}
                    min={TEXT_LIMITS.minBoxRadius}
                    max={TEXT_LIMITS.maxBoxRadius}
                    step={1}
                    disabled={disabled}
                    displayValue={String(Math.round(selectedLayer.boxRadius))}
                    onInput={(v) => onPatchLayerLive(selectedLayer.id, { boxRadius: v })}
                    onCommit={onCommitSliderStep}
                    onReset={() => onPatchLayerCommit(selectedLayer.id, { boxRadius: 24 })}
                  />
                  <SliderControl
                    id="slider-text-box-padding"
                    label="Padding"
                    value={Math.round(selectedLayer.boxPadding)}
                    defaultValue={36}
                    min={TEXT_LIMITS.minBoxPadding}
                    max={TEXT_LIMITS.maxBoxPadding}
                    step={1}
                    disabled={disabled}
                    displayValue={String(Math.round(selectedLayer.boxPadding))}
                    onInput={(v) => onPatchLayerLive(selectedLayer.id, { boxPadding: v })}
                    onCommit={onCommitSliderStep}
                    onReset={() => onPatchLayerCommit(selectedLayer.id, { boxPadding: 36 })}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
