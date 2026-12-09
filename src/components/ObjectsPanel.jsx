import {
  Eye,
  EyeOff,
  Copy,
  Trash2,
  BringToFront,
  SendToBack,
  ChevronsUp,
  ChevronsDown,
  PanelRightClose,
  PanelRightOpen,
  GripVertical
} from "lucide-react";

import { useEffect, useState } from "react";
import ShapeThumbnail from "./ShapeThumbnail";

export default function ObjectsPanel({
  showObjectsPanel,
  setShowObjectsPanel,
  panelShapes,
  selectedId,
  getShapeDefaultLabel,
  onSelectShape,
  onRenameShape,
  onToggleVisible,
  onDuplicateShape,
  onDeleteShape,
  onMoveLayer,
  onMoveLayerToExtreme,
  onFocusInput,
  onReorderLayers,
  lockedShapeIds = []
}) {
  const [draggedId, setDraggedId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);

  useEffect(() => {
    const app = document.querySelector(".scratch-app");
    const toolbar = app?.querySelector(".scratch-topbar");

    if (!app || !toolbar) return;

    const updateTop = () => {
      const height = Math.ceil(toolbar.getBoundingClientRect().height);
      app.style.setProperty("--editor-toolbar-height", `${height}px`);
    };

    updateTop();

    const observer = new ResizeObserver(updateTop);

    observer.observe(toolbar);
    window.addEventListener("resize", updateTop);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateTop);
      app.style.removeProperty("--editor-toolbar-height");
    };
  }, []);

  function resetDrag() {
    setDraggedId(null);
    setHoveredId(null);
  }

  function handleDragStart(event, shapeId, isLocked) {
    if (isLocked) {
      event.preventDefault();
      return;
    }

    setDraggedId(shapeId);

    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", shapeId);
  }

  function handleDragOver(event, shapeId, isLocked) {
    if (!draggedId || isLocked) return;

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";

    setHoveredId(shapeId);
  }

  function handleDrop(event, shapeId) {
    event.preventDefault();

    const source = event.dataTransfer.getData("text/plain") || draggedId;
    const bounds = event.currentTarget.getBoundingClientRect();
    const placeBelow = event.clientY > bounds.top + bounds.height / 2;

    if (source && source !== shapeId) {
      onReorderLayers?.(source, shapeId, placeBelow);
    }

    resetDrag();
  }

  function stopPropagation(event) {
    event.stopPropagation();
  }

  return (
    <>
      <button
        className={`objects-side-toggle ${showObjectsPanel ? "open" : "closed"}`}
        type="button"
        onClick={() => setShowObjectsPanel((prev) => !prev)}
        title={
          showObjectsPanel
            ? "Skryť panel objektov"
            : "Zobraziť panel objektov"
        }
      >
        {showObjectsPanel ? <PanelRightClose /> : <PanelRightOpen />}
      </button>

      <aside
        className={`objects-panel ${showObjectsPanel ? "open" : "collapsed"}`}
      >
        <div className="objects-panel-header">
          <strong>Objekty a vrstvy</strong>

          <button
            className="objects-panel-close"
            type="button"
            onClick={() => setShowObjectsPanel(false)}
            title="Skryť panel"
          >
            ×
          </button>
        </div>

        {panelShapes.length === 0 && (
          <div className="objects-empty">
            Zatiaľ tu nie sú žiadne objekty.
          </div>
        )}

        <div className="objects-list">
          {panelShapes
            .map((shape, index) => ({ shape, index }))
            .reverse()
            .map(({ shape, index }) => {
              const isLocked = lockedShapeIds.includes(shape.id);
              const isVisible = shape.visible !== false;
              const isDragged = draggedId === shape.id;
              const isHovered = hoveredId === shape.id && !isDragged;

              const className = [
                "objects-item",
                selectedId === shape.id ? "selected" : "",
                isHovered ? "drop-target" : "",
                isDragged ? "dragged" : ""
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <div
                  key={shape.id}
                  className={className}
                  draggable={!isLocked}
                  onDragStart={(event) =>
                    handleDragStart(event, shape.id, isLocked)
                  }
                  onDragOver={(event) =>
                    handleDragOver(event, shape.id, isLocked)
                  }
                  onDrop={(event) => handleDrop(event, shape.id)}
                  onDragEnd={resetDrag}
                >
                  <span
                    className="objects-drag-handle"
                    title="Potiahni objekt vyššie alebo nižšie"
                  >
                    <GripVertical size={15} />
                  </span>

                  <button
                    className="objects-thumbnail-button"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelectShape(shape.id);
                    }}
                    title="Vybrať objekt"
                  >
                    <ShapeThumbnail shape={shape} />
                  </button>

                  <input
                    className="objects-rename-input"
                    value={shape.name ?? getShapeDefaultLabel(shape, index)}
                    onChange={(event) =>
                      onRenameShape(shape.id, event.target.value)
                    }
                    onFocus={(event) => {
                      event.stopPropagation();
                      onFocusInput(shape.id);
                    }}
                    title="Premenovať objekt"
                  />

                  <div
                    className="objects-actions-row"
                    onMouseDown={stopPropagation}
                    onClick={stopPropagation}
                  >
                    <MiniButton
                      title="Skryť / zobraziť"
                      active={isVisible}
                      onClick={() => onToggleVisible(shape.id)}
                    >
                      {isVisible ? <Eye /> : <EyeOff />}
                    </MiniButton>

                    <MiniButton
                      title="Duplikovať"
                      onClick={() => onDuplicateShape(shape.id)}
                    >
                      <Copy />
                    </MiniButton>

                    <MiniButton
                      title="Vymazať"
                      danger
                      onClick={() => onDeleteShape(shape.id)}
                    >
                      <Trash2 />
                    </MiniButton>

                    <MiniDivider />

                    <MiniButton
                      title="O 1 dopredu"
                      onClick={() => onMoveLayer(shape.id, "up")}
                    >
                      <BringToFront />
                    </MiniButton>

                    <MiniButton
                      title="O 1 dozadu"
                      onClick={() => onMoveLayer(shape.id, "down")}
                    >
                      <SendToBack />
                    </MiniButton>

                    <MiniButton
                      title="Úplne dopredu"
                      onClick={() =>
                        onMoveLayerToExtreme(shape.id, "front")
                      }
                    >
                      <ChevronsUp />
                    </MiniButton>

                    <MiniButton
                      title="Úplne dozadu"
                      onClick={() =>
                        onMoveLayerToExtreme(shape.id, "back")
                      }
                    >
                      <ChevronsDown />
                    </MiniButton>
                  </div>
                </div>
              );
            })}
        </div>
      </aside>
    </>
  );
}

function MiniButton({ title, onClick, children, active, danger }) {
  function stopEvent(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <button
      className={[
        "objects-mini-button",
        active ? "active" : "",
        danger ? "danger" : ""
      ]
        .filter(Boolean)
        .join(" ")}
      type="button"
      title={title}
      onMouseDown={stopEvent}
      onClick={(event) => {
        stopEvent(event);
        onClick?.();
      }}
    >
      {children}
    </button>
  );
}

function MiniDivider() {
  return <span className="objects-mini-divider" />;
}