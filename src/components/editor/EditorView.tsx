import React from 'react';
import { EditorTopBar } from './EditorTopBar';
import { EditorStage } from './EditorStage';
import { PreviewBottomBar } from './PreviewBottomBar';
import { PhoneFloatingMiniToolbar } from './PhoneFloatingMiniToolbar';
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
  AppLanguage,
  EditorTabKey,
  PendingToolKey,
  PhoneSheetState,
  PhotoRecord,
  ViewportTier,
} from '../../types/editor';

interface EditorViewProps {
  visible: boolean;
  viewportTier: ViewportTier;
  isTouchDevice: boolean;
  isPhoneLandscape: boolean;
  hasPhoto: boolean;
  hasEdits: boolean;
  photoName: string;
  syncStatusLabel: string;
  canUndo: boolean;
  canRedo: boolean;
  hasCopiedEdits: boolean;
  menuOpen: boolean;
  isMaximized: boolean;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  leftPanelWidth: number;
  rightPanelWidth: number;
  phoneSheetState: PhoneSheetState;
  preferredOpenSheetState: Exclude<PhoneSheetState, 'collapsed'>;
  phonePanelHidden: boolean;
  floatingMiniBarOpen: boolean;
  language?: AppLanguage;
  cloudConnected: boolean;
  isComparingOriginal: boolean;
  isShowingOriginalImg: boolean;
  isHoldingBeforeRetouch?: boolean;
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
  perspectiveOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  maskOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  spotOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  lensBlurOverlayRef: React.RefObject<HTMLCanvasElement | null>;
  retouchOverlayRef: React.RefObject<HTMLCanvasElement | null>;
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
  onResizeLeftPanelWidth: (width: number) => void;
  onResizeRightPanelWidth: (width: number) => void;
  onChangePhoneSheetState: (next: PhoneSheetState) => void;
  onToggleFloatingMiniBar: () => void;
  onRatePhoto: (star: number) => void;
  onSelectAlbum: (albumId: string | null) => void;
  onSelectPhotoFromLeftPanel: (photo: PhotoRecord) => void;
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
  onAutoEnhance: () => void;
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
  onLensBlurPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onLensBlurPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onLensBlurPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onLensBlurPointerLeave: () => void;
  onRetouchPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onRetouchPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onRetouchPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onRetouchPointerLeave: () => void;
  onTextPointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onTextPointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onTextPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPerspectivePointerDown: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPerspectivePointerMove: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onPerspectivePointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onWbPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onWbPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onWbPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onWbPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCompareStart: () => void;
  onCompareEnd: () => void;
  onToggleCompare: () => void;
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
  isTouchDevice,
  isPhoneLandscape,
  hasPhoto,
  hasEdits,
  photoName,
  syncStatusLabel,
  canUndo,
  canRedo,
  hasCopiedEdits,
  menuOpen,
  isMaximized,
  leftPanelOpen,
  rightPanelOpen,
  leftPanelWidth,
  rightPanelWidth,
  phoneSheetState,
  preferredOpenSheetState,
  phonePanelHidden,
  floatingMiniBarOpen,
  language,
  cloudConnected,
  isComparingOriginal,
  isShowingOriginalImg,
  isHoldingBeforeRetouch,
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
  perspectiveOverlayRef,
  maskOverlayRef,
  spotOverlayRef,
  lensBlurOverlayRef,
  retouchOverlayRef,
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
  onResizeLeftPanelWidth,
  onResizeRightPanelWidth,
  onChangePhoneSheetState,
  onToggleFloatingMiniBar,
  onRatePhoto,
  onSelectAlbum,
  onSelectPhotoFromLeftPanel,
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
  onAutoEnhance,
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
  onLensBlurPointerDown,
  onLensBlurPointerMove,
  onLensBlurPointerUp,
  onLensBlurPointerLeave,
  onRetouchPointerDown,
  onRetouchPointerMove,
  onRetouchPointerUp,
  onRetouchPointerLeave,
  onTextPointerDown,
  onTextPointerMove,
  onTextPointerUp,
  onPerspectivePointerDown,
  onPerspectivePointerMove,
  onPerspectivePointerUp,
  onWbPointerDown,
  onWbPointerMove,
  onWbPointerUp,
  onWbPointerCancel,
  onCompareStart,
  onCompareEnd,
  onToggleCompare,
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
  const isTabletOrDesktop = viewportTier === 'tablet' || viewportTier === 'desktop';

  // Floating Apply/Cancel over the photo when the bottom sheet is minimized while a pending tool is active
  const floatingPendingTool =
    isPhone && phoneSheetState === 'collapsed' && activeOverlayTool ? activeOverlayTool : null;

  const shellClasses = [
    'app-shell',
    'editor-app-shell',
    `is-tier-${viewportTier}`,
    isTouchDevice ? 'is-touch-device' : '',
    isPhone && isPhoneLandscape ? 'is-phone-landscape' : '',
    isMaximized ? 'is-maximized' : '',
    visible ? '' : 'is-hidden',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={shellClasses} id="editor-view">
      <EditorTopBar
        hasPhoto={hasPhoto}
        hasEdits={hasEdits}
        photoName={photoName}
        syncStatusLabel={syncStatusLabel}
        canUndo={canUndo}
        canRedo={canRedo}
        hasCopiedEdits={hasCopiedEdits}
        isComparingOriginal={isComparingOriginal}
        isShowingOriginalImg={isShowingOriginalImg}
        menuOpen={menuOpen}
        isMaximized={isMaximized}
        language={language}
        cloudConnected={cloudConnected}
        onBackToLibrary={onBackToLibrary}
        onUndo={onUndo}
        onRedo={onRedo}
        onToggleMaximize={onToggleMaximize}
        onToggleMenu={onToggleMenu}
        onCopyEdits={onCopyEdits}
        onPasteEdits={onPasteEdits}
        onOpenPhotoInfo={onOpenPhotoInfo}
        onImportNewPhoto={onImportNewPhoto}
        onOpenSettings={onOpenSettings}
        onOpenLanguage={onOpenLanguage}
        onOpenBackupRestore={onOpenBackupRestore}
        onOpenGoogleAccount={onOpenGoogleAccount}
        onBatchExport={onBatchExport}
        onOpenTutorial={onOpenTutorial}
        onOpenShortcuts={onOpenShortcuts}
        onToggleCompare={onToggleCompare}
        onToggleShowOriginal={onToggleShowOriginal}
        onResetAll={onResetAll}
        onAutoEnhance={onAutoEnhance}
        onExport={onExport}
      />

      <div className="editor-workspace">
        {isTabletOrDesktop && !isMaximized && (
          <DesktopLeftPanel
            open={leftPanelOpen}
            panelWidth={leftPanelWidth}
            onToggleOpen={onToggleLeftPanel}
            onResizeWidth={onResizeLeftPanelWidth}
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
          {isTabletOrDesktop && (
            <PreviewBottomBar
              hasPhoto={hasPhoto}
              hasEdits={hasEdits}
              rating={activePhotoRating}
              dimensionsLabel={dimensionsLabel}
              autosaveVisible={autosaveVisible}
              isComparingOriginal={isComparingOriginal}
              isShowingOriginalImg={isShowingOriginalImg}
              isMaximized={isMaximized}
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
          )}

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
            perspectiveOverlayRef={perspectiveOverlayRef}
            maskOverlayRef={maskOverlayRef}
            spotOverlayRef={spotOverlayRef}
            lensBlurOverlayRef={lensBlurOverlayRef}
            retouchOverlayRef={retouchOverlayRef}
            textOverlayRef={textOverlayRef}
            wbPickerOverlayRef={wbPickerOverlayRef}
            wbLoupeRef={wbLoupeRef}
            hasPhoto={hasPhoto}
            isComparingOriginal={isComparingOriginal}
            isShowingOriginalImg={isShowingOriginalImg}
            isHoldingBeforeRetouch={isHoldingBeforeRetouch}
            isMaximized={isMaximized}
            geometryAngleDeg={geometryAngleDeg}
            floatingPendingTool={floatingPendingTool}
            originalFileUrl={originalFileUrl}
            rawPreviewOnly={rawPreviewOnly}
            rawProgressVisible={rawProgressVisible}
            rawProgressText={rawProgressText}
            rawProgressPct={rawProgressPct}
            isWbEyedropperActive={isWbEyedropperActive}
            phoneFloatingToolbar={
              isPhone && !phonePanelHidden ? (
                <PhoneFloatingMiniToolbar
                  hasPhoto={hasPhoto}
                  open={floatingMiniBarOpen}
                  rating={activePhotoRating}
                  isComparingOriginal={isComparingOriginal}
                  zoomControlVisible={zoomControlVisible}
                  zoomMode={zoomMode}
                  zoomPct={zoomPct}
                  zoomIndicatorLabel={zoomIndicatorLabel}
                  zoomPopoverOpen={zoomPopoverOpen}
                  onToggleOpen={onToggleFloatingMiniBar}
                  onRatePhoto={onRatePhoto}
                  onToggleZoomPopover={onToggleZoomPopover}
                  onZoomSliderChange={onZoomSliderChange}
                  onApplyCustomZoomPct={onApplyCustomZoomPct}
                  onSelectZoomPreset={onSelectZoomPreset}
                  onCompareStart={onCompareStart}
                  onCompareEnd={onCompareEnd}
                />
              ) : undefined
            }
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
            onLensBlurPointerDown={onLensBlurPointerDown}
            onLensBlurPointerMove={onLensBlurPointerMove}
            onLensBlurPointerUp={onLensBlurPointerUp}
            onLensBlurPointerLeave={onLensBlurPointerLeave}
            onRetouchPointerDown={onRetouchPointerDown}
            onRetouchPointerMove={onRetouchPointerMove}
            onRetouchPointerUp={onRetouchPointerUp}
            onRetouchPointerLeave={onRetouchPointerLeave}
            onTextPointerDown={onTextPointerDown}
            onTextPointerMove={onTextPointerMove}
            onTextPointerUp={onTextPointerUp}
            onPerspectivePointerDown={onPerspectivePointerDown}
            onPerspectivePointerMove={onPerspectivePointerMove}
            onPerspectivePointerUp={onPerspectivePointerUp}
            onWbPointerDown={onWbPointerDown}
            onWbPointerMove={onWbPointerMove}
            onWbPointerUp={onWbPointerUp}
            onWbPointerCancel={onWbPointerCancel}
          />

          {isPhone && isPhoneLandscape && !isMaximized && (
            <ControlDeck
              hasPhoto={hasPhoto}
              activeTab={activeTab}
              lastUsedTool={lastUsedTool}
              sheetState={phoneSheetState}
              preferredOpenSheetState={preferredOpenSheetState}
              panelHidden={phonePanelHidden}
              isPhoneLandscape={true}
              language={language}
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

        {isTabletOrDesktop && !isMaximized && (
          <DesktopRightPanel
            open={rightPanelOpen}
            panelWidth={rightPanelWidth}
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
            onToggleOpen={onToggleRightPanel}
            onResizeWidth={onResizeRightPanelWidth}
            onResetAll={onResetAll}
            onToggleSection={onToggleDesktopSection}
            onFocusAndOpenSection={onFocusDesktopSection}
            onInteractSection={onInteractDesktopSection}
            onApplySection={onApplyDesktopSection}
            onCancelSection={onCancelDesktopSection}
            tutorialFocusSectionKey={tutorialRightSection}
          />
        )}
      </div>

      {isPhone && !isPhoneLandscape && !isMaximized && (
        <ControlDeck
          hasPhoto={hasPhoto}
          activeTab={activeTab}
          lastUsedTool={lastUsedTool}
          sheetState={phoneSheetState}
          preferredOpenSheetState={preferredOpenSheetState}
          panelHidden={phonePanelHidden}
          isPhoneLandscape={false}
          language={language}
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
