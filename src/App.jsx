import { useEffect, useRef, useState } from "react";
import { TOOL } from "./constants";
import { initialShapes } from "./data/initialShapes";

import Toolbar from "./components/Toolbar";
import EditorCanvas from "./components/EditorCanvas";
import ObjectsPanel from "./components/ObjectsPanel";
import RoomModal from "./components/RoomModal";
import ProjectNameModal from "./components/ProjectNameModal";

import useCanvasHistory from "./hooks/useCanvasHistory";
import useCollaboration from "./hooks/useCollaboration";
import useShapeActions, { expandSelection, getShapeDefaultLabel } from "./hooks/useShapeActions";
import useEditorStyle from "./hooks/useEditorStyle";
import useProjectFiles, { readAutosave } from "./hooks/useProjectFiles";
import useKeyboardShortcuts from "./hooks/useKeyboardShortcuts";

export default function App() {
  const [restoredProject] = useState(readAutosave);
  const [shapes, setShapes] = useState(restoredProject?.shapes || initialShapes);
  const [tool, setTool] = useState(TOOL.RECT);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [zoom, setZoom] = useState(1);
  const [draft, setDraft] = useState(null);
  const [dragInfo, setDragInfo] = useState(null);
  const [showObjectsPanel, setShowObjectsPanel] = useState(true);

  const shapesRef = useRef(shapes);
  const dragInfoRef = useRef(dragInfo);
  const roomIdRef = useRef("");
  const roomReadyRef = useRef(false);

  const selectedShape = shapes.find((shape) => shape.id === selectedId) ?? null;
  const panelShapes = shapes.filter((shape) => !(dragInfo?.mode === "pen-draw" && shape.id === dragInfo.shapeId));

  function replaceCanvas(nextShapes) {
    shapesRef.current = nextShapes;
    setShapes(nextShapes);
  }

  function clearSelection() {
    setSelectedId(null);
    setSelectedIds([]);
  }

  function normalizeSelection(ids) {
    const nextIds = [...expandSelection(shapesRef.current, ids)];
    setSelectedIds(nextIds);
    setSelectedId(nextIds[0] || null);
  }

  function getCurrentSelectionIds() {
    return selectedIds.length > 0 ? selectedIds : selectedId ? [selectedId] : [];
  }

  const history = useCanvasHistory({
    shapesRef, replaceCanvas, roomIdRef, roomReadyRef,
    syncShapes: (...args) => collaboration.syncShapes(...args)
  });

  const collaboration = useCollaboration({
    shapesRef, dragInfoRef, roomIdRef, roomReadyRef, replaceCanvas,
    selectedId, selectedIds, setSelectedId, setSelectedIds, clearSelection,
    resetOwnHistory: history.resetOwnHistory, setDraft, setDragInfo
  });

  const {
    socketRef, roomId, connectionStatus, lockedShapes, focusedShapes,
    roomUsers, roomModal, joinInput, setJoinInput,
    roomError, setRoomError, userNameInput, setUserNameInput,
    createRoom, confirmCreateRoom, openJoinRoomModal, joinRoom,
    closeRoomModal, isShapeLocked, isOwnPresence, lockShape,
    unlockShape, flushPendingPatch
  } = collaboration;

  const {
    ownUndoCount, ownRedoCount, liveEditRef,
    resetOwnHistory, commitShapes, setShapesDirect,
    setShapesLive, performOwnHistory
  } = history;

  const {
    fill, stroke, strokeWidth, recentColors,
    fontFamily, fontSize, eyedropperTarget, setEyedropperTarget,
    handleFillChange, handleStrokeChange, handleStrokeWidthChange,
    handleFontFamilyChange, handleFontSizeChange,
    handleStartEyedropper, handlePickColorFromShape
  } = useEditorStyle({
    tool, selectedId, selectedShape, getCurrentSelectionIds,
    setShapesDirect, isShapeLocked, lockShape, unlockShape
  });

  const {
    clipboardRef, moveSelectedWithKeyboard, flipSelected,
    groupSelected, ungroupSelected, duplicateSelected, duplicateShapeById,
    pasteShape, deleteSelected, deleteShapeById, moveLayerById,
    moveLayerToExtremeById, reorderLayers, toggleShapeVisibleFromPanel,
    renameShapeFromPanel, selectShapeFromPanel, focusPanelInput
  } = useShapeActions({
    shapesRef, selectedId, selectedIds, setSelectedId, setSelectedIds,
    normalizeSelection, clearSelection, getCurrentSelectionIds, setTool,
    setShapesDirect, setShapesLive, isShapeLocked, lockShape, unlockShape
  });

  const {
    projectName, setProjectName, projectNameModal, setProjectNameModal,
    projectNameDraft, setProjectNameDraft, handleExportPng, handleExportSvg,
    confirmProjectNameModal, handleImportSvg
  } = useProjectFiles({
    shapes, restoredProject, roomIdRef, resetOwnHistory, commitShapes,
    clearSelection, setDraft, setDragInfo, setShowObjectsPanel
  });

  useEffect(() => {
    shapesRef.current = shapes;
    dragInfoRef.current = dragInfo;
  }, [shapes, dragInfo]);

  useEffect(() => {
    if (!dragInfo) {
      flushPendingPatch();
      liveEditRef.current = null;
    }
  }, [dragInfo]);

  function handleToolChange(nextTool) {
    setTool(nextTool);
    setEyedropperTarget(null);
    if (nextTool !== TOOL.SELECT) clearSelection();
  }

  function undo() {
    const lockedIds = new Set(lockedShapes.filter((item) => !isOwnPresence(item)).map((item) => item.shapeId));
    performOwnHistory("undo", lockedIds, clearSelection);
  }

  function redo() {
    const lockedIds = new Set(lockedShapes.filter((item) => !isOwnPresence(item)).map((item) => item.shapeId));
    performOwnHistory("redo", lockedIds, clearSelection);
  }

  useKeyboardShortcuts({
    shapesRef, selectedId, clipboardRef, getCurrentSelectionIds, normalizeSelection,
    setTool, isShapeLocked, moveSelectedWithKeyboard, handleExportPng, undo, redo,
    duplicateSelected, deleteSelected, pasteShape
  });

  const currentSelectionIds = getCurrentSelectionIds();
  const canEditSelection = currentSelectionIds.every((id) => !isShapeLocked(id));

  return (
    <div className="scratch-app">
      <Toolbar
        tool={tool}
        setTool={handleToolChange}
        fill={fill}
        setFill={handleFillChange}
        stroke={stroke}
        setStroke={handleStrokeChange}
        recentColors={recentColors}
        strokeWidth={strokeWidth}
        setStrokeWidth={handleStrokeWidthChange}
        eyedropperTarget={eyedropperTarget}
        onStartEyedropper={handleStartEyedropper}
        fontFamily={fontFamily}
        setFontFamily={handleFontFamilyChange}
        fontSize={fontSize}
        setFontSize={handleFontSizeChange}
        projectName={projectName}
        setProjectName={setProjectName}
        onExportPng={handleExportPng}
        onExportSvg={handleExportSvg}
        onImportSvg={handleImportSvg}
        onUndo={undo}
        onRedo={redo}
        onFlipHorizontal={() => flipSelected("horizontal")}
        onFlipVertical={() => flipSelected("vertical")}
        canFlip={currentSelectionIds.length > 0 && canEditSelection}
        onGroup={groupSelected}
        onUngroup={ungroupSelected}
        canGroup={currentSelectionIds.length > 1 && canEditSelection}
        canUngroup={currentSelectionIds.some((id) => shapes.some((shape) => shape.id === id && shape.groupId))}
        canUndo={ownUndoCount > 0}
        canRedo={ownRedoCount > 0}
        zoom={zoom}
        onZoomIn={() => setZoom((prev) => Math.min(prev + 0.25, 4))}
        onZoomOut={() => setZoom((prev) => Math.max(prev - 0.25, 0.25))}
        onResetZoom={() => setZoom(1)}
        roomId={roomId}
        onCreateRoom={createRoom}
        onJoinRoom={openJoinRoomModal}
        connectionStatus={connectionStatus}
        roomUsers={roomUsers}
        currentSocketId={socketRef.current?.id}
      />
      <ObjectsPanel
        showObjectsPanel={showObjectsPanel}
        setShowObjectsPanel={setShowObjectsPanel}
        panelShapes={panelShapes}
        selectedId={selectedId}
        getShapeDefaultLabel={getShapeDefaultLabel}
        onSelectShape={selectShapeFromPanel}
        onRenameShape={renameShapeFromPanel}
        onToggleVisible={toggleShapeVisibleFromPanel}
        onDuplicateShape={duplicateShapeById}
        onDeleteShape={deleteShapeById}
        onMoveLayer={moveLayerById}
        onMoveLayerToExtreme={moveLayerToExtremeById}
        onReorderLayers={reorderLayers}
        lockedShapeIds={lockedShapes.map((lock) => lock.shapeId)}
        onFocusInput={focusPanelInput}
      />
      <EditorCanvas
        tool={tool}
        setTool={handleToolChange}
        shapes={shapes}
        setShapes={setShapesDirect}
        setShapesLive={setShapesLive}
        selectedId={selectedId}
        setSelectedId={setSelectedId}
        selectedIds={selectedIds}
        setSelectedIds={setSelectedIds}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
        fontFamily={fontFamily}
        fontSize={fontSize}
        draft={draft}
        setDraft={setDraft}
        dragInfo={dragInfo}
        setDragInfo={setDragInfo}
        zoom={zoom}
        setZoom={setZoom}
        lockedShapes={lockedShapes}
        focusedShapes={focusedShapes}
        lockShape={lockShape}
        unlockShape={unlockShape}
        eyedropperTarget={eyedropperTarget}
        onPickColorFromShape={handlePickColorFromShape}
      />
      <RoomModal
        roomModal={roomModal}
        joinInput={joinInput}
        setJoinInput={setJoinInput}
        userNameInput={userNameInput}
        setUserNameInput={setUserNameInput}
        roomError={roomError}
        setRoomError={setRoomError}
        onCreateConfirm={confirmCreateRoom}
        onJoinConfirm={joinRoom}
        onClose={closeRoomModal}
      />
      {projectNameModal && (
        <ProjectNameModal
          value={projectNameDraft}
          setValue={setProjectNameDraft}
          onConfirm={confirmProjectNameModal}
          onCancel={() => setProjectNameModal(null)}
        />
      )}
    </div>
  );
}
