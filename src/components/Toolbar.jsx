import {
  MousePointer2, Square, Circle, Triangle, Pencil, Type,
  Undo2, Redo2, PaintBucket, Eraser, ZoomIn, ZoomOut,
  RotateCcw, Image, Save, Upload, Minus, Diamond,
  Group, Ungroup, FlipHorizontal2, FlipVertical2
} from "lucide-react";

import { COLOR_PALETTE, TOOL } from "../constants";
import { ToolbarGroup, IconButton } from "./ToolbarControls";
import ToolbarColorTools from "./ToolbarColorTools";
import ToolbarRoomTools from "./ToolbarRoomTools";

const MAIN_TOOLS = [
  [TOOL.SELECT, MousePointer2, "Výber"],
  [TOOL.PEN, Pencil, "Voľné kreslenie"],
  [TOOL.LINE, Minus, "Rovná čiara"],
  [TOOL.FILL, PaintBucket, "Vyplniť objekt"],
  [TOOL.ERASE, Eraser, "Guma"],
  [TOOL.TEXT, Type, "Text"]
];

const SHAPE_TOOLS = [
  [TOOL.RECT, Square, "Obdĺžnik"],
  [TOOL.ELLIPSE, Circle, "Elipsa"],
  [TOOL.TRIANGLE, Triangle, "Trojuholník"],
  [TOOL.QUAD, Diamond, "Štvoruholník"]
];

export default function Toolbar({
  tool,
  setTool,
  fill,
  setFill,
  stroke,
  setStroke,
  strokeWidth,
  setStrokeWidth,
  projectName,
  setProjectName,
  recentColors = COLOR_PALETTE,
  eyedropperTarget,
  onStartEyedropper,
  onExportPng,
  onExportSvg,
  onImportSvg,
  onUndo,
  onRedo,
  onGroup,
  onFlipHorizontal,
  onFlipVertical,
  canFlip = false,
  onUngroup,
  canGroup = false,
  canUngroup = false,
  canUndo,
  canRedo,
  zoom,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  roomId,
  onCreateRoom,
  onJoinRoom,
  connectionStatus,
  roomUsers = [],
  currentSocketId
}) {
  function renderTools(tools) {
    return tools.map(([value, Icon, title]) => (
      <IconButton key={value} active={tool === value}
        onClick={() => setTool(value)} title={title}>
        <Icon />
      </IconButton>
    ));
  }

  return (
    <header className="scratch-topbar">
      <div className="toolbar-row toolbar-row-main toolbar-single-row">
        <ToolbarGroup title="Nástroje" className="main-tools">
          {renderTools(MAIN_TOOLS)}
        </ToolbarGroup>

        <ToolbarGroup title="Tvary">
          {renderTools(SHAPE_TOOLS)}
        </ToolbarGroup>

        <ToolbarGroup title="Zoskupovanie">
          <IconButton onClick={onGroup} disabled={!canGroup}
            title="Zoskupiť označené objekty (Ctrl + klik)">
            <Group />
          </IconButton>

          <IconButton onClick={onUngroup} disabled={!canUngroup}
            title="Odskupiť označenú skupinu">
            <Ungroup />
          </IconButton>
        </ToolbarGroup>

        <ToolbarGroup title="Prevrátenie">
          <IconButton onClick={onFlipHorizontal} disabled={!canFlip}
            title="Prevrátiť vodorovne">
            <FlipHorizontal2 />
          </IconButton>

          <IconButton onClick={onFlipVertical} disabled={!canFlip}
            title="Prevrátiť zvislo">
            <FlipVertical2 />
          </IconButton>
        </ToolbarGroup>

        <ToolbarGroup title="História">
          <IconButton onClick={onUndo} disabled={!canUndo} title="Späť">
            <Undo2 />
          </IconButton>

          <IconButton onClick={onRedo} disabled={!canRedo} title="Znovu">
            <Redo2 />
          </IconButton>
        </ToolbarGroup>

        <ToolbarColorTools
          fill={fill}
          setFill={setFill}
          stroke={stroke}
          setStroke={setStroke}
          strokeWidth={strokeWidth}
          setStrokeWidth={setStrokeWidth}
          recentColors={recentColors}
          eyedropperTarget={eyedropperTarget}
          onStartEyedropper={onStartEyedropper}
        />

        <ToolbarGroup title="Zoom" className="zoom-tools">
          <IconButton onClick={onZoomOut} title="Oddialiť">
            <ZoomOut />
          </IconButton>

          <button className="zoom-label" onClick={onResetZoom}
            title="Resetovať priblíženie" type="button">
            {Math.round(zoom * 100)}%
          </button>

          <IconButton onClick={onZoomIn} title="Priblížiť">
            <ZoomIn />
          </IconButton>

          <IconButton onClick={onResetZoom} title="Resetovať priblíženie">
            <RotateCcw />
          </IconButton>
        </ToolbarGroup>

        <ToolbarGroup title="Projekt" className="text-inputs">
          <input className="project-name-input" value={projectName}
            onChange={(event) => setProjectName(event.target.value)}
            placeholder="Projekt" title="Názov projektu" />
        </ToolbarGroup>

        <ToolbarRoomTools
          roomId={roomId}
          onCreateRoom={onCreateRoom}
          onJoinRoom={onJoinRoom}
          connectionStatus={connectionStatus}
          roomUsers={roomUsers}
          currentSocketId={currentSocketId}
        />

        <ToolbarGroup title="Súbor" className="export-tools">
          <label className="icon-button" title="Otvoriť SVG projekt">
            <Upload />
            <input type="file" accept=".svg,image/svg+xml"
              onChange={onImportSvg} style={{ display: "none" }} />
          </label>

          <IconButton onClick={onExportPng} title="Export PNG">
            <Image />
          </IconButton>

          <IconButton onClick={onExportSvg} title="Export SVG">
            <Save />
          </IconButton>
        </ToolbarGroup>
      </div>
    </header>
  );
}