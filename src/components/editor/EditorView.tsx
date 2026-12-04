import React from 'react';
import { EditorTopBar } from './EditorTopBar';
import { EditorStage } from './EditorStage';
import { ControlDeck } from './ControlDeck';
import type { EditorTabKey } from '../../types/editor';

interface EditorViewProps {
  visible: boolean;
  hasPhoto: boolean;
  hasEdits: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasCopiedEdits: boolean;
  menuOpen: boolean;
  isComparingOriginal: boolean;
  isShowingOriginalImg: boolean;
  originalFileUrl: string | null;
  rawPreviewOnly: boolean;
  rawProgressVisible: boolean;
  rawProgressText: string;
  rawProgressPct: number;
  isWbEyedropperActive: boolean;
  dimensionsLabel: string;
  autosaveVisible: boolean;
  activeTab: EditorTabKey;
  showHistogram: boolean;
  histogramCollapsed: boolean;
  hasShadowClipping: boolean;
  hasHighlightClipping: boolean;
  showShadowClipping: boolean;
  showHighlightClipping: boolean;
  zoomControlVisible: boolean;
  zoomMode: 'fit' | 'fill' | 'custom';
  zoomPct: number;
  zoomIndicatorLabel: string;
  zoomPopoverOpen: boolean;
  stageRef: React.RefObject<HTMLElement | null>;
  canvasWrapperRef: React.RefObject<HTMLDivElement | null>;
  editorCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  zoomDetailCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  originalCompareImgRef: React.RefObject<HTMLImageElement | null>;
  cropOverlayRef: React.RefObject<HTMLDivElement | null>;
  cropShadeBoxRef: React.RefObject<HTMLDivElement | null>;
  cropBoxRef: React.RefObject<HTMLDivElement | null>;
  clippingOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  maskOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  spotOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  wbPickerOverlayRef: React.RefObject<HTMLDivElement | null>;
  wbLoupeRef: React.RefObject<HTMLCanvasElement | null>;
  histogramCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onBackToLibrary: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleMenu: () => void;
  onCopyEdits: () => void;
  onPasteEdits: () => void;
  onImportNewPhoto: () => void;
  onOpenSettings: () => void;
  onExport: () => void;
  onCancelWbEyedropper: () => void;
  onToggleZoomPopover: () => void;
  onZoomSliderChange: (pct: number) => void;
  onApplyCustomZoomPct: (pct: number) => void;
  onSelectZoomPreset: (preset: 'fit' | 'fill' | '100' | '200') => void;
  onStagePointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onStagePointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  onStagePointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  onStageWheel: (e: React.WheelEvent<HTMLElement>) => void;
  onCropPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onMaskPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onMaskPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onMaskPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onMaskPointerLeave: () => void;
  onSpotPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onSpotPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onSpotPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onWbPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onWbPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onWbPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onWbPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCompareStart: () => void;
  onCompareEnd: () => void;
  onToggleShowOriginal: () => void;
  onResetAll: () => void;
  onToggleHistogramCollapse: () => void;
  onToggleShadowClipping: () => void;
  onToggleHighlightClipping: () => void;
  onSelectTab: (tab: EditorTabKey) => void;
  children: React.ReactNode;
}

export const EditorView: React.FC<EditorViewProps> = ({
  visible,
  hasPhoto,
  hasEdits,
  canUndo,
  canRedo,
  hasCopiedEdits,
  menuOpen,
  isComparingOriginal,
  isShowingOriginalImg,
  originalFileUrl,
  rawPreviewOnly,
  rawProgressVisible,
  rawProgressText,
  rawProgressPct,
  isWbEyedropperActive,
  dimensionsLabel,
  autosaveVisible,
  activeTab,
  showHistogram,
  histogramCollapsed,
  hasShadowClipping,
  hasHighlightClipping,
  showShadowClipping,
  showHighlightClipping,
  zoomControlVisible,
  zoomMode,
  zoomPct,
  zoomIndicatorLabel,
  zoomPopoverOpen,
  stageRef,
  canvasWrapperRef,
  editorCanvasRef,
  zoomDetailCanvasRef,
  originalCompareImgRef,
  cropOverlayRef,
  cropShadeBoxRef,
  cropBoxRef,
  clippingOverlayRef,
  maskOverlayRef,
  spotOverlayRef,
  wbPickerOverlayRef,
  wbLoupeRef,
  histogramCanvasRef,
  onBackToLibrary,
  onUndo,
  onRedo,
  onToggleMenu,
  onCopyEdits,
  onPasteEdits,
  onImportNewPhoto,
  onOpenSettings,
  onExport,
  onCancelWbEyedropper,
  onToggleZoomPopover,
  onZoomSliderChange,
  onApplyCustomZoomPct,
  onSelectZoomPreset,
  onStagePointerDown,
  onStagePointerMove,
  onStagePointerUp,
  onStageWheel,
  onCropPointerDown,
  onMaskPointerDown,
  onMaskPointerMove,
  onMaskPointerUp,
  onMaskPointerLeave,
  onSpotPointerDown,
  onSpotPointerMove,
  onSpotPointerUp,
  onWbPointerDown,
  onWbPointerMove,
  onWbPointerUp,
  onWbPointerCancel,
  onCompareStart,
  onCompareEnd,
  onToggleShowOriginal,
  onResetAll,
  onToggleHistogramCollapse,
  onToggleShadowClipping,
  onToggleHighlightClipping,
  onSelectTab,
  children,
}) => {
  return (
    <div className={visible ? 'app-shell' : 'app-shell is-hidden'} id="editor-view">
      <EditorTopBar
        hasPhoto={hasPhoto}
        canUndo={canUndo}
        canRedo={canRedo}
        hasCopiedEdits={hasCopiedEdits}
        menuOpen={menuOpen}
        onBackToLibrary={onBackToLibrary}
        onUndo={onUndo}
        onRedo={onRedo}
        onToggleMenu={onToggleMenu}
        onCopyEdits={onCopyEdits}
        onPasteEdits={onPasteEdits}
        onImportNewPhoto={onImportNewPhoto}
        onOpenSettings={onOpenSettings}
        onExport={onExport}
      />

      <EditorStage
        stageRef={stageRef}
        canvasWrapperRef={canvasWrapperRef}
        editorCanvasRef={editorCanvasRef}
        zoomDetailCanvasRef={zoomDetailCanvasRef}
        originalCompareImgRef={originalCompareImgRef}
        cropOverlayRef={cropOverlayRef}
        cropShadeBoxRef={cropShadeBoxRef}
        cropBoxRef={cropBoxRef}
        clippingOverlayRef={clippingOverlayRef}
        maskOverlayRef={maskOverlayRef}
        spotOverlayRef={spotOverlayRef}
        wbPickerOverlayRef={wbPickerOverlayRef}
        wbLoupeRef={wbLoupeRef}
        hasPhoto={hasPhoto}
        isComparingOriginal={isComparingOriginal}
        isShowingOriginalImg={isShowingOriginalImg}
        originalFileUrl={originalFileUrl}
        rawPreviewOnly={rawPreviewOnly}
        rawProgressVisible={rawProgressVisible}
        rawProgressText={rawProgressText}
        rawProgressPct={rawProgressPct}
        isWbEyedropperActive={isWbEyedropperActive}
        onCancelWbEyedropper={onCancelWbEyedropper}
        zoomControlVisible={zoomControlVisible}
        zoomMode={zoomMode}
        zoomPct={zoomPct}
        zoomIndicatorLabel={zoomIndicatorLabel}
        zoomPopoverOpen={zoomPopoverOpen}
        onToggleZoomPopover={onToggleZoomPopover}
        onZoomSliderChange={onZoomSliderChange}
        onApplyCustomZoomPct={onApplyCustomZoomPct}
        onSelectZoomPreset={onSelectZoomPreset}
        onStagePointerDown={onStagePointerDown}
        onStagePointerMove={onStagePointerMove}
        onStagePointerUp={onStagePointerUp}
        onStageWheel={onStageWheel}
        onCropPointerDown={onCropPointerDown}
        onMaskPointerDown={onMaskPointerDown}
        onMaskPointerMove={onMaskPointerMove}
        onMaskPointerUp={onMaskPointerUp}
        onMaskPointerLeave={onMaskPointerLeave}
        onSpotPointerDown={onSpotPointerDown}
        onSpotPointerMove={onSpotPointerMove}
        onSpotPointerUp={onSpotPointerUp}
        onWbPointerDown={onWbPointerDown}
        onWbPointerMove={onWbPointerMove}
        onWbPointerUp={onWbPointerUp}
        onWbPointerCancel={onWbPointerCancel}
      />

      <ControlDeck
        hasPhoto={hasPhoto}
        hasEdits={hasEdits}
        isComparingOriginal={isComparingOriginal}
        isShowingOriginalImg={isShowingOriginalImg}
        dimensionsLabel={dimensionsLabel}
        autosaveVisible={autosaveVisible}
        activeTab={activeTab}
        showHistogram={showHistogram}
        histogramCollapsed={histogramCollapsed}
        histogramCanvasRef={histogramCanvasRef}
        hasShadowClipping={hasShadowClipping}
        hasHighlightClipping={hasHighlightClipping}
        showShadowClipping={showShadowClipping}
        showHighlightClipping={showHighlightClipping}
        onCompareStart={onCompareStart}
        onCompareEnd={onCompareEnd}
        onToggleShowOriginal={onToggleShowOriginal}
        onResetAll={onResetAll}
        onToggleHistogramCollapse={onToggleHistogramCollapse}
        onToggleShadowClipping={onToggleShadowClipping}
        onToggleHighlightClipping={onToggleHighlightClipping}
        onSelectTab={onSelectTab}
      >
        {children}
      </ControlDeck>
    </div>
  );
};
