import { useRef } from "react";
import { TOOL } from "../constants";
import { duplicateShape, getBoundingBox, uid } from "../utils/geometry";
import { moveShapeByDelta } from "../utils/editorCanvasGeometry";

const SHAPE_LABELS = {
  rect: "Obdĺžnik",
  ellipse: "Elipsa",
  triangle: "Trojuholník",
  quad: "Štvoruholník",
  line: "Čiara",
  pen: "Kresba",
  text: "Text"
};

export function getShapeDefaultLabel(shape, index) {
  return `${SHAPE_LABELS[shape.type] || "Objekt"} ${index + 1}`;
}

export function expandSelection(shapes, ids) {
  const expanded = new Set(ids.filter(Boolean));

  const groups = new Set(shapes
    .filter((shape) => expanded.has(shape.id) && shape.groupId)
    .map((shape) => shape.groupId));

  for (const shape of shapes) {
    if (shape.groupId && groups.has(shape.groupId)) {
      expanded.add(shape.id);
    }
  }

  return expanded;
}

function makeOffsetCopy(shape, offset = 12) {
  const copy = duplicateShape(shape);

  if (typeof shape.x === "number") copy.x = shape.x + offset;
  if (typeof shape.y === "number") copy.y = shape.y + offset;

  if (Array.isArray(shape.points)) {
    copy.points = shape.points.map((point) => ({
      ...point,
      x: point.x + offset,
      y: point.y + offset
    }));
  }

  return copy;
}

export default function useShapeActions({
  shapesRef, selectedId, selectedIds, setSelectedId,
  setSelectedIds, normalizeSelection, clearSelection,
  getCurrentSelectionIds, setTool, setShapesDirect,
  setShapesLive, isShapeLocked, lockShape, unlockShape
}) {
  const clipboardRef = useRef(null);

  function moveSelectedWithKeyboard(dx, dy) {
    const ids = expandSelection(shapesRef.current, getCurrentSelectionIds());

    if (!ids.size || [...ids].some(isShapeLocked)) return;

    setShapesDirect((prev) => prev.map((shape) =>
      ids.has(shape.id) ? moveShapeByDelta(shape, dx, dy) : shape
    ));
  }

  function flipSelected(axis) {
    const ids = expandSelection(shapesRef.current, getCurrentSelectionIds());

    if (!ids.size || [...ids].some(isShapeLocked)) return;

    const selected = shapesRef.current.filter((shape) => ids.has(shape.id));

    if (!selected.length) return;

    const boxes = selected.map((shape) => getBoundingBox(shape));
    const minX = Math.min(...boxes.map((box) => box.x));
    const maxX = Math.max(...boxes.map((box) => box.x + box.w));
    const minY = Math.min(...boxes.map((box) => box.y));
    const maxY = Math.max(...boxes.map((box) => box.y + box.h));

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    setShapesDirect((prev) => prev.map((shape) => {
      if (!ids.has(shape.id)) return shape;

      const flipped = {
        ...shape,
        rotation: -(Number(shape.rotation) || 0)
      };

      if (shape.type === "rect" || shape.type === "ellipse") {
        if (axis === "horizontal") {
          flipped.x = 2 * centerX - shape.x - shape.w;
        } else {
          flipped.y = 2 * centerY - shape.y - shape.h;
        }
      } else if (shape.type === "text") {
        const box = getBoundingBox(shape);

        if (axis === "horizontal") {
          flipped.x = 2 * centerX - box.x - box.w;
          flipped.flipX = !Boolean(shape.flipX);
        } else {
          flipped.y = shape.y + 2 * (centerY - (box.y + box.h / 2));
          flipped.flipY = !Boolean(shape.flipY);
        }
      } else if (Array.isArray(shape.points)) {
        flipped.points = shape.points.map((point) =>
          axis === "horizontal"
            ? { ...point, x: 2 * centerX - point.x }
            : { ...point, y: 2 * centerY - point.y }
        );
      }

      return flipped;
    }));
  }

  function groupSelected() {
    const ids = getCurrentSelectionIds();

    if (ids.length < 2 || ids.some(isShapeLocked)) return;

    const expanded = expandSelection(shapesRef.current, ids);

    if ([...expanded].some(isShapeLocked)) return;

    const groupId = `group-${uid()}`;

    setShapesDirect((prev) => prev.map((shape) =>
      expanded.has(shape.id) ? { ...shape, groupId } : shape
    ));

    normalizeSelection([...expanded]);
    setTool(TOOL.SELECT);
  }

  function ungroupSelected() {
    const ids = getCurrentSelectionIds();

    const groups = new Set(shapesRef.current
      .filter((shape) => ids.includes(shape.id) && shape.groupId)
      .map((shape) => shape.groupId));

    if (!groups.size) return;

    const affected = shapesRef.current.filter((shape) => groups.has(shape.groupId));

    if (affected.some((shape) => isShapeLocked(shape.id))) return;

    setShapesDirect((prev) => prev.map((shape) => {
      if (!groups.has(shape.groupId)) return shape;

      const { groupId, ...ungroupedShape } = shape;

      return ungroupedShape;
    }));

    normalizeSelection(affected.map((shape) => shape.id));
    setTool(TOOL.SELECT);
  }

  function duplicateSelected() {
    const ids = getCurrentSelectionIds();

    if (!ids.length) return;

    const originals = shapesRef.current.filter((shape) => ids.includes(shape.id));

    if (!originals.length || originals.some((shape) => isShapeLocked(shape.id))) return;

    const copiedGroupIds = new Map();

    const copies = originals.map((shape) => {
      const copy = makeOffsetCopy(shape);

      copy.name = shape.name ? `${shape.name} kópia` : undefined;

      if (shape.groupId) {
        if (!copiedGroupIds.has(shape.groupId)) {
          copiedGroupIds.set(shape.groupId, `group-${uid()}`);
        }

        copy.groupId = copiedGroupIds.get(shape.groupId);
      } else {
        delete copy.groupId;
      }

      return copy;
    });

    setShapesDirect((prev) => [...prev, ...copies]);
    normalizeSelection(copies.map((shape) => shape.id));
    setTool(TOOL.SELECT);
  }

  function duplicateShapeById(shapeId) {
    const shape = shapesRef.current.find((item) => item.id === shapeId);

    if (!shape || isShapeLocked(shapeId)) return;

    const copy = makeOffsetCopy(shape);

    delete copy.groupId;
    copy.name = shape.name ? `${shape.name} kópia` : undefined;

    setShapesDirect((prev) => [...prev, copy]);
    normalizeSelection([copy.id]);
    setTool(TOOL.SELECT);
  }

  function pasteShape() {
    if (!clipboardRef.current) return;

    const originals = Array.isArray(clipboardRef.current)
      ? clipboardRef.current : [clipboardRef.current];

    if (!originals.length) return;

    const copiedGroupIds = new Map();

    const copies = originals.map((shape) => {
      const copy = duplicateShape(shape);

      if (shape.groupId) {
        if (!copiedGroupIds.has(shape.groupId)) {
          copiedGroupIds.set(shape.groupId, `group-${uid()}`);
        }

        copy.groupId = copiedGroupIds.get(shape.groupId);
      }

      return copy;
    });

    setShapesDirect((prev) => [...prev, ...copies]);
    clipboardRef.current = structuredClone(copies);

    normalizeSelection(copies.map((shape) => shape.id));
    setTool(TOOL.SELECT);
  }

  function deleteSelected() {
    const ids = getCurrentSelectionIds();

    if (!ids.length) return;

    const allowedIds = shapesRef.current
      .filter((shape) => ids.includes(shape.id) && !isShapeLocked(shape.id))
      .map((shape) => shape.id).reverse();

    for (const shapeId of allowedIds) {
      setShapesDirect((prev) => prev.filter((shape) => shape.id !== shapeId));
    }

    clearSelection();
  }

  function deleteShapeById(shapeId) {
    if (!shapeId || isShapeLocked(shapeId)) return;

    lockShape(shapeId, () => {
      setShapesDirect((prev) => prev.filter((shape) => shape.id !== shapeId));
      unlockShape(shapeId);

      if (selectedId === shapeId || selectedIds.includes(shapeId)) {
        setSelectedIds((prev) => prev.filter((id) => id !== shapeId));

        if (selectedId === shapeId) setSelectedId(null);
      }
    });
  }

  function moveLayerById(shapeId, direction) {
    if (!shapeId || isShapeLocked(shapeId)) return;

    lockShape(shapeId, () => {
      const currentShapes = shapesRef.current;
      const index = currentShapes.findIndex((shape) => shape.id === shapeId);
      const swapIndex = direction === "up" ? index + 1 : index - 1;

      if (swapIndex < 0 || swapIndex >= currentShapes.length) {
        unlockShape(shapeId);
        setSelectedId(shapeId);
        setTool(TOOL.SELECT);
        return;
      }

      const next = [...currentShapes];

      [next[index], next[swapIndex]] = [next[swapIndex], next[index]];

      setShapesDirect(next);

      requestAnimationFrame(() => {
        setSelectedId(shapeId);
        setTool(TOOL.SELECT);
      });

      unlockShape(shapeId);
    });
  }

  function moveLayerToExtremeById(shapeId, direction) {
    if (!shapeId || isShapeLocked(shapeId)) return;

    lockShape(shapeId, () => {
      const currentShapes = [...shapesRef.current];
      const index = currentShapes.findIndex((shape) => shape.id === shapeId);

      if (index < 0) {
        unlockShape(shapeId);
        setSelectedId(shapeId);
        setTool(TOOL.SELECT);
        return;
      }

      const [item] = currentShapes.splice(index, 1);

      if (direction === "front") currentShapes.push(item);
      else currentShapes.unshift(item);

      setShapesDirect(currentShapes);

      requestAnimationFrame(() => {
        setSelectedId(shapeId);
        setTool(TOOL.SELECT);
      });

      unlockShape(shapeId);
    });
  }

  function reorderLayers(draggedId, targetId, insertAfter = false) {
    if (!draggedId || !targetId || draggedId === targetId) return;
    if (isShapeLocked(draggedId) || isShapeLocked(targetId)) return;

    setShapesDirect((prev) => {
      const from = prev.findIndex((shape) => shape.id === draggedId);

      if (from < 0) return prev;

      const next = [...prev];
      const [moved] = next.splice(from, 1);
      const to = next.findIndex((shape) => shape.id === targetId);

      if (to < 0) return prev;

      next.splice(to + (insertAfter ? 0 : 1), 0, moved);

      return next;
    });
  }

  function toggleShapeVisibleFromPanel(shapeId) {
    const shape = shapesRef.current.find((item) => item.id === shapeId);

    if (!shape || isShapeLocked(shapeId)) return;

    lockShape(shapeId, () => {
      setShapesDirect((prev) => prev.map((item) =>
        item.id === shapeId ? { ...item, visible: item.visible === false } : item
      ));

      requestAnimationFrame(() => {
        setSelectedId(shapeId);
        setTool(TOOL.SELECT);
      });

      unlockShape(shapeId);
    });
  }

  function renameShapeFromPanel(shapeId, nextName) {
    if (isShapeLocked(shapeId)) return;

    setShapesLive((prev) => prev.map((shape) =>
      shape.id === shapeId ? { ...shape, name: nextName } : shape
    ));
  }

  function selectShapeFromPanel(shapeId) {
    const shape = shapesRef.current.find((item) => item.id === shapeId);

    if (!shape) return;

    if (shape.visible === false) {
      setShapesDirect((prev) => prev.map((item) =>
        item.id === shapeId ? { ...item, visible: true } : item
      ));
    }

    normalizeSelection([shapeId]);
    setTool(TOOL.SELECT);
  }

  function focusPanelInput(shapeId) {
    if (isShapeLocked(shapeId)) return;

    normalizeSelection([shapeId]);
    setTool(TOOL.SELECT);
  }

  return {
    clipboardRef,
    moveSelectedWithKeyboard, flipSelected,
    groupSelected, ungroupSelected,
    duplicateSelected, duplicateShapeById,
    pasteShape, deleteSelected, deleteShapeById,
    moveLayerById, moveLayerToExtremeById, reorderLayers,
    toggleShapeVisibleFromPanel, renameShapeFromPanel,
    selectShapeFromPanel, focusPanelInput
  };
}