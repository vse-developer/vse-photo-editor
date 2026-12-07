import React from 'react';
import { EditorTopBar } from './EditorTopBar';
import { EditorStage } from './EditorStage';
import { PreviewBottomBar } from './PreviewBottomBar';
import { ControlDeck } from './ControlDeck';
import { DesktopLeftPanel } from './DesktopLeftPanel';
import {
  DesktopRightPanel,
  type RightToolSectionItem,
  type RightToolSectionKey,
} from './DesktopRightPanel';
import { HistogramDock } from './HistogramDock';
import type {
  AlbumRecord,
  EditorTabKey,
  PendingToolKey,
  PhoneSheetState,
  PhotoRecord,
  ViewportTier,
} from '../../types/editor';

interface EditorViewProps {
  visible: boolean;
  viewportTier: ViewportTier;
  hasPhoto: boolean;
  hasEdits: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasCopiedEdits: boolean;
  menuOpen: boolean;
  isMaximized: boolean;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  phoneSheetState: PhoneSheetState;
  phonePanelHidden: boolean;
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
  lastUsedTool: EditorTabKey;
  activeOverlayTool: PendingToolKey | null;
  geometryAngleDeg: number;
  focusedDesktopTool: RightToolSectionKey;
  desktopOpenSections: Record<RightToolSectionKey, boolean>;
  hasPendingForTab: (tab: EditorTabKey) => boolean;
  tutorialLeftSection?: 'library' | 'presets' | 'snapshots' | 'history' | null;
  tutorialRightSection?: RightToolSectionKey | null;
  tutorialTabletMode?: 'tools' | 'presets' | 'snapshots' | 'history' | null;
  activePhotoRating: number;
  activePhotoId: string | null;
  albums: AlbumRecord[];
  allPhotos: PhotoRecord[];
  filteredPhotos: PhotoRecord[];
  activeAlbumId: string | null;
  thumbUrls: Map<string, string>;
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
  geometryOverlayRef: React.RefObject<HTMLDivElement | null>;
  clippingOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  maskOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  spotOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  textOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  wbPickerOverlayRef: React.RefObject<HTMLDivElement | null>;
  wbLoupeRef: React.RefObject<HTMLCanvasElement | null>;
  histogramCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onBackToLibrary: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleMaximize: () => void;
  onToggleLeftPanel: () => void;
  onToggleRightPanel: () => void;
  onChangePhoneSheetState: (next: PhoneSheetState) => void;
  onRatePhoto: (star: number) => void;
  onSelectAlbum: (albumId: string | null) => void;
  onSelectPhotoFromLeftPanel: (photo: PhotoRecord) => void;
  onToggleMenu: () => void;
  onCopyEdits: () => void;
  onPasteEdits: () => void;
  onImportNewPhoto: () => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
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
  onTextPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onTextPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onTextPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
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
  onApplyTool: (tab: EditorTabKey) => void;
  onCancelPendingTool: (tab: PendingToolKey) => void;
  onToggleDesktopSection: (key: RightToolSectionKey) => void;
  onFocusDesktopSection: (key: RightToolSectionKey) => void;
  onInteractDesktopSection: (key: RightToolSectionKey) => void;
  onApplyDesktopSection: (key: RightToolSectionKey) => void;
  onCancelDesktopSection: (key: PendingToolKey) => void;
  desktopToolSections: RightToolSectionItem[];
  presetsPanelNode: React.ReactNode;
  snapshotsPanelNode: React.ReactNode;
  historyPanelNode: React.ReactNode;
  children: React.ReactNode;
}

export const EditorView: React.FC<EditorViewProps> = ({
  visible,
  viewportTier,
  hasPhoto,
  hasEdits,
  canUndo,
  canRedo,
  hasCopiedEdits,
  menuOpen,
  isMaximized,
  leftPanelOpen,
  rightPanelOpen,
  phoneSheetState,
  phonePanelHidden,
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
  lastUsedTool,
  activeOverlayTool,
  geometryAngleDeg,
  focusedDesktopTool,
  desktopOpenSections,
  hasPendingForTab,
  tutorialLeftSection,
  tutorialRightSection,
  tutorialTabletMode,
  activePhotoRating,
  activePhotoId,
  albums,
  allPhotos,
  filteredPhotos,
  activeAlbumId,
  thumbUrls,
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
  geometryOverlayRef,
  clippingOverlayRef,
  maskOverlayRef,
  spotOverlayRef,
  textOverlayRef,
  wbPickerOverlayRef,
  wbLoupeRef,
  histogramCanvasRef,
  onBackToLibrary,
  onUndo,
  onRedo,
  onToggleMaximize,
  onToggleLeftPanel,
  onToggleRightPanel,
  onChangePhoneSheetState,
  onRatePhoto,
  onSelectAlbum,
  onSelectPhotoFromLeftPanel,
  onToggleMenu,
  onCopyEdits,
  onPasteEdits,
  onImportNewPhoto,
  onOpenSettings,
  onOpenTutorial,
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
  onTextPointerDown,
  onTextPointerMove,
  onTextPointerUp,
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
  onApplyTool,
  onCancelPendingTool,
  onToggleDesktopSection,
  onFocusDesktopSection,
  onInteractDesktopSection,
  onApplyDesktopSection,
  onCancelDesktopSection,
  desktopToolSections,
  presetsPanelNode,
  snapshotsPanelNode,
  historyPanelNode,
  children,
}) => {
  const isPhone = viewportTier === 'phone';
  const isTablet = viewportTier === 'tablet';
  const isDesktop = viewportTier === 'desktop';

  // Floating Apply/Cancel over the photo when the bottom sheet is minimized while a pending tool is active
  const floatingPendingTool =
    isPhone && phoneSheetState === 'collapsed' && activeOverlayTool ? activeOverlayTool : null;

  const shellClasses = [
    'app-shell',
    'editor-app-shell',
    `is-tier-${viewportTier}`,
    isMaximized ? 'is-maximized' : '',
    visible ? '' : 'is-hidden',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={shellClasses} id="editor-view">
      <EditorTopBar
        hasPhoto={hasPhoto}
        canUndo={canUndo}
        canRedo={canRedo}
        hasCopiedEdits={hasCopiedEdits}
        menuOpen={menuOpen}
        isMaximized={isMaximized}
        onBackToLibrary={onBackToLibrary}
        onUndo={onUndo}
        onRedo={onRedo}
        onToggleMaximize={onToggleMaximize}
        onToggleMenu={onToggleMenu}
        onCopyEdits={onCopyEdits}
        onPasteEdits={onPasteEdits}
        onImportNewPhoto={onImportNewPhoto}
        onOpenSettings={onOpenSettings}
        onOpenTutorial={onOpenTutorial}
        onExport={onExport}
      />

      <div className="editor-workspace">
        {isDesktop && !isMaximized && (
          <DesktopLeftPanel
            open={leftPanelOpen}
            onToggleOpen={onToggleLeftPanel}
            albums={albums}
            allPhotos={allPhotos}
            filteredPhotos={filteredPhotos}
            activeAlbumId={activeAlbumId}
            activePhotoId={activePhotoId}
            thumbUrls={thumbUrls}
            onSelectAlbum={onSelectAlbum}
            onSelectPhoto={onSelectPhotoFromLeftPanel}
            tutorialFocusKey={tutorialLeftSection}
            presetsContent={presetsPanelNode}
            snapshotsContent={snapshotsPanelNode}
            historyContent={historyPanelNode}
          />
        )}

        <div className="editor-center-column">
          <EditorStage
            stageRef={stageRef}
            canvasWrapperRef={canvasWrapperRef}
            editorCanvasRef={editorCanvasRef}
            zoomDetailCanvasRef={zoomDetailCanvasRef}
            originalCompareImgRef={originalCompareImgRef}
            cropOverlayRef={cropOverlayRef}
            cropShadeBoxRef={cropShadeBoxRef}
            cropBoxRef={cropBoxRef}
            geometryOverlayRef={geometryOverlayRef}
            clippingOverlayRef={clippingOverlayRef}
            maskOverlayRef={maskOverlayRef}
            spotOverlayRef={spotOverlayRef}
            textOverlayRef={textOverlayRef}
            wbPickerOverlayRef={wbPickerOverlayRef}
            wbLoupeRef={wbLoupeRef}
            hasPhoto={hasPhoto}
            isComparingOriginal={isComparingOriginal}
            isShowingOriginalImg={isShowingOriginalImg}
            isMaximized={isMaximized}
            geometryAngleDeg={geometryAngleDeg}
            floatingPendingTool={floatingPendingTool}
            originalFileUrl={originalFileUrl}
            rawPreviewOnly={rawPreviewOnly}
            rawProgressVisible={rawProgressVisible}
            rawProgressText={rawProgressText}
            rawProgressPct={rawProgressPct}
            isWbEyedropperActive={isWbEyedropperActive}
            onCancelWbEyedropper={onCancelWbEyedropper}
            onToggleMaximize={onToggleMaximize}
            onApplyFloatingPendingTool={onApplyTool}
            onCancelFloatingPendingTool={onCancelPendingTool}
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
            onTextPointerDown={onTextPointerDown}
            onTextPointerMove={onTextPointerMove}
            onTextPointerUp={onTextPointerUp}
            onWbPointerDown={onWbPointerDown}
            onWbPointerMove={onWbPointerMove}
            onWbPointerUp={onWbPointerUp}
            onWbPointerCancel={onWbPointerCancel}
          />

          <PreviewBottomBar
            hasPhoto={hasPhoto}
            hasEdits={hasEdits}
            rating={activePhotoRating}
            dimensionsLabel={dimensionsLabel}
            autosaveVisible={autosaveVisible}
            isComparingOriginal={isComparingOriginal}
            isShowingOriginalImg={isShowingOriginalImg}
            isMaximized={isMaximized || (isPhone && phonePanelHidden)}
            zoomControlVisible={zoomControlVisible}
            zoomMode={zoomMode}
            zoomPct={zoomPct}
            zoomIndicatorLabel={zoomIndicatorLabel}
            zoomPopoverOpen={zoomPopoverOpen}
            onRatePhoto={onRatePhoto}
            onToggleZoomPopover={onToggleZoomPopover}
            onZoomSliderChange={onZoomSliderChange}
            onApplyCustomZoomPct={onApplyCustomZoomPct}
            onSelectZoomPreset={onSelectZoomPreset}
            onCompareStart={onCompareStart}
            onCompareEnd={onCompareEnd}
            onToggleShowOriginal={onToggleShowOriginal}
            onResetAll={onResetAll}
            onToggleMaximize={onToggleMaximize}
          />
        </div>

        {(isDesktop || isTablet) && !isMaximized && (
          <DesktopRightPanel
            open={rightPanelOpen}
            isTabletOnly={isTablet}
            focusedDesktopTool={focusedDesktopTool}
            openSections={desktopOpenSections}
            activeOverlayTool={activeOverlayTool}
            hasPhoto={hasPhoto}
            hasEdits={hasEdits}
            hasPendingForTab={hasPendingForTab}
            histogramNode={
              <HistogramDock
                visible={true}
                collapsed={histogramCollapsed}
                hasPhoto={hasPhoto}
                histogramCanvasRef={histogramCanvasRef}
                hasShadowClipping={hasShadowClipping}
                hasHighlightClipping={hasHighlightClipping}
                showShadowClipping={showShadowClipping}
                showHighlightClipping={showHighlightClipping}
                onToggleCollapse={onToggleHistogramCollapse}
                onToggleShadowClipping={onToggleShadowClipping}
                onToggleHighlightClipping={onToggleHighlightClipping}
              />
            }
            sections={desktopToolSections}
            tabletExtraPanels={{
              presets: presetsPanelNode,
              snapshots: snapshotsPanelNode,
              history: historyPanelNode,
            }}
            onToggleOpen={onToggleRightPanel}
            onResetAll={onResetAll}
            onToggleSection={onToggleDesktopSection}
            onFocusAndOpenSection={onFocusDesktopSection}
            onInteractSection={onInteractDesktopSection}
            onApplySection={onApplyDesktopSection}
            onCancelSection={onCancelDesktopSection}
            tutorialFocusSectionKey={tutorialRightSection}
            tutorialTabletMode={tutorialTabletMode}
          />
        )}
      </div>

      {isPhone && !isMaximized && (
        <ControlDeck
          hasPhoto={hasPhoto}
          activeTab={activeTab}
          lastUsedTool={lastUsedTool}
          sheetState={phoneSheetState}
          panelHidden={phonePanelHidden}
          histogramCollapsed={histogramCollapsed}
          histogramCanvasRef={histogramCanvasRef}
          hasShadowClipping={hasShadowClipping}
          hasHighlightClipping={hasHighlightClipping}
          showShadowClipping={showShadowClipping}
          showHighlightClipping={showHighlightClipping}
          hasPendingForTab={hasPendingForTab}
          onChangeSheetState={onChangePhoneSheetState}
          onToggleHistogramCollapse={onToggleHistogramCollapse}
          onToggleShadowClipping={onToggleShadowClipping}
          onToggleHighlightClipping={onToggleHighlightClipping}
          onSelectTab={onSelectTab}
          onApplyTool={onApplyTool}
          onCancelPendingTool={onCancelPendingTool}
        >
          {children}
        </ControlDeck>
      )}
    </div>
  );
};
