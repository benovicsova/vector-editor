import { useMemo, useRef, useState } from "react";

import { CANVAS_WIDTH, CANVAS_HEIGHT, TOOL } from "../constants";
import { clamp, distance, getBoundingBox, uid } from "../utils/geometry";
import {
  ERASER_RADIUS,
  constrainLinePoint,
  createQuadFromDraft,
  createTriangleFromDraft,
  eraserTouchesShape,
  getAngle,
  getBoundsForShapes,
  getBoundsCenter,
  getConstrainedBox,
  getEditPoints,
  getRotation,
  getShapeCenter,
  isClosedPen,
  isDraftLargeEnough,
  moveShapeByDelta,
  scaleShapeFromCenter,
  shapeIntersectsBounds,
  unrotatePoint
} from "../utils/editorCanvasGeometry";

import ShapeRenderer from "./ShapeRenderer";
import EditorCanvasSelectionControls from "./EditorCanvasSelectionControls";
import EditorCanvasTextEditor from "./EditorCanvasTextEditor";

function normalizeBounds(start, current) {
  return {
    x: Math.min(start.x, current.x),
    y: Math.min(start.y, current.y),
    w: Math.abs(current.x - start.x),
    h: Math.abs(current.y - start.y)
  };
}

export default function EditorCanvas({
  tool,
  setTool,
  shapes,
  setShapes,
  setShapesLive,
  selectedId,
  setSelectedId,
  selectedIds = [],
  setSelectedIds,
  fill,
  stroke,
  strokeWidth,
  fontFamily,
  fontSize,
  draft,
  setDraft,
  dragInfo,
  setDragInfo,
  zoom,
  setZoom,
  lockedShapes = [],
  focusedShapes = [],
  lockShape,
  unlockShape,
  eyedropperTarget = null,
  onPickColorFromShape
}) {
  const svgRef = useRef(null);
  const linePointDragRef = useRef(null);

  const [camera, setCamera] = useState({
    x: CANVAS_WIDTH / 2,
    y: CANVAS_HEIGHT / 2
  });

  const [eraserPosition, setEraserPosition] = useState(null);
  const [textEditor, setTextEditor] = useState(null);
  const [eyedropperPreview, setEyedropperPreview] = useState(null);

  const updateShapesLive = setShapesLive || setShapes;

  const normalizedSelectedIds = useMemo(() => {
    const ids = new Set();

    for (const id of selectedIds) {
      if (shapes.some((shape) => shape.id === id)) ids.add(id);
    }

    if (selectedId && shapes.some((shape) => shape.id === selectedId)) {
      ids.add(selectedId);
    }

    return Array.from(ids);
  }, [selectedId, selectedIds, shapes]);

  const selectedShape = shapes.find((shape) => shape.id === selectedId) ?? null;
  const selectedBounds = selectedShape ? getBoundingBox(selectedShape) : null;
  const selectedCenter = selectedShape ? getShapeCenter(selectedShape) : null;
  const selectedRotation = selectedShape ? getRotation(selectedShape) : 0;

  const multipleSelectedShapes = normalizedSelectedIds
    .map((id) => shapes.find((shape) => shape.id === id))
    .filter(Boolean);

  const multiSelectionBounds = getBoundsForShapes(
    multipleSelectedShapes.length > 1 ? multipleSelectedShapes : []
  );

  const viewBox = useMemo(() => {
    const width = CANVAS_WIDTH / zoom;
    const height = CANVAS_HEIGHT / zoom;
    const x = camera.x - width / 2;
    const y = camera.y - height / 2;

    return {
      x,
      y,
      width,
      height,
      value: `${x} ${y} ${width} ${height}`
    };
  }, [zoom, camera]);

  const style = { fill, stroke, strokeWidth };

  function groupMemberIds(shape) {
    if (!shape?.groupId) return shape ? [shape.id] : [];

    return shapes
      .filter((item) => item.groupId === shape.groupId)
      .map((item) => item.id);
  }

  function expandGroupIds(ids) {
    const expanded = new Set(
      ids.filter((id) => shapes.some((shape) => shape.id === id))
    );

    const groupIds = new Set(
      shapes
        .filter((shape) => expanded.has(shape.id) && shape.groupId)
        .map((shape) => shape.groupId)
    );

    for (const shape of shapes) {
      if (shape.groupId && groupIds.has(shape.groupId)) {
        expanded.add(shape.id);
      }
    }

    return [...expanded];
  }

  function setSelection(nextIds) {
    const uniqueIds = expandGroupIds(nextIds);
    setSelectedIds?.(uniqueIds);
    setSelectedId(uniqueIds[0] || null);
  }

  function clearSelection() {
    setSelectedIds?.([]);
    setSelectedId(null);
  }

  function prepareLiveHistoryStep() {
    setShapes((prev) => prev);
  }

  function withShapeLock(shapeId, callback) {
    if (!lockShape) {
      callback();
      return;
    }

    lockShape(shapeId, (response) => {
      if (response === false || response?.success === false) return;
      callback();
    });
  }

  function getLock(shapeId) {
    return lockedShapes.find((item) => item.shapeId === shapeId) ?? null;
  }

  function getFocus(shapeId) {
    return focusedShapes.find((item) => item.shapeId === shapeId) ?? null;
  }

  function isLocked(shapeId) {
    return Boolean(getLock(shapeId));
  }

  function anyLocked(shapeIds = []) {
    return shapeIds.some(isLocked);
  }

  function screenPointToSvgPoint(event, svgElement) {
    const svg =
      svgRef.current ||
      svgElement?.ownerSVGElement ||
      svgElement?.closest?.("svg") ||
      svgElement;

    const fallback = {
      x: event.clientX,
      y: event.clientY
    };

    if (!svg || typeof svg.createSVGPoint !== "function") {
      return fallback;
    }

    const screenMatrix = svg.getScreenCTM();

    if (!screenMatrix) return fallback;

    const point = svg.createSVGPoint();

    point.x = event.clientX;
    point.y = event.clientY;

    const transformedPoint = point.matrixTransform(screenMatrix.inverse());

    return {
      x: transformedPoint.x,
      y: transformedPoint.y
    };
  }

  function getSvgPoint(event) {
    return screenPointToSvgPoint(event, event.currentTarget);
  }

  function distanceToSegment(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;

    if (lengthSquared === 0) return distance(point, start);

    const t = clamp(
      ((point.x - start.x) * dx + (point.y - start.y) * dy) /
        lengthSquared,
      0,
      1
    );

    return distance(point, {
      x: start.x + t * dx,
      y: start.y + t * dy
    });
  }

  function pointInPolygon(point, points = []) {
    if (points.length < 3) return false;

    let inside = false;

    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const pi = points[i];
      const pj = points[j];

      const intersects =
        pi.y > point.y !== pj.y > point.y &&
        point.x <
          ((pj.x - pi.x) * (point.y - pi.y)) /
            (pj.y - pi.y || 1) +
            pi.x;

      if (intersects) inside = !inside;
    }

    return inside;
  }

  function isPointNearPolyline(point, points = [], tolerance = 8) {
    if (points.length === 0) return false;

    if (points.length === 1) {
      return distance(point, points[0]) <= tolerance;
    }

    for (let i = 0; i < points.length - 1; i++) {
      if (distanceToSegment(point, points[i], points[i + 1]) <= tolerance) {
        return true;
      }
    }

    return false;
  }

  function getPointInShapeCoordinates(shape, point) {
    const rotation = getRotation(shape);

    if (!rotation) return point;

    return unrotatePoint(point, getShapeCenter(shape), rotation);
  }

  function getShapeTolerance(shape) {
    return Math.max(
      (Number(shape.strokeWidth) || 1) / 2 + 6 / zoom,
      6 / zoom
    );
  }

  function getClosedPoints(shape) {
    return [...(shape.points || []), shape.points?.[0]].filter(Boolean);
  }

  function getEllipseParameters(shape, point) {
    const cx = shape.x + shape.w / 2;
    const cy = shape.y + shape.h / 2;
    const rx = Math.max(Math.abs(shape.w / 2), 0.1);
    const ry = Math.max(Math.abs(shape.h / 2), 0.1);

    const normalized =
      ((point.x - cx) * (point.x - cx)) / (rx * rx) +
      ((point.y - cy) * (point.y - cy)) / (ry * ry);

    return { rx, ry, normalized };
  }

  function shapeContainsPoint(shape, point) {
    const localPoint = getPointInShapeCoordinates(shape, point);
    const box = getBoundingBox(shape);
    const tolerance = getShapeTolerance(shape);

    if (shape.type === "rect" || shape.type === "text") {
      return (
        localPoint.x >= box.x - tolerance &&
        localPoint.x <= box.x + box.w + tolerance &&
        localPoint.y >= box.y - tolerance &&
        localPoint.y <= box.y + box.h + tolerance
      );
    }

    if (shape.type === "ellipse") {
      return getEllipseParameters(shape, localPoint).normalized <= 1.12;
    }

    if (shape.type === "triangle" || shape.type === "quad") {
      return (
        pointInPolygon(localPoint, shape.points || []) ||
        isPointNearPolyline(localPoint, getClosedPoints(shape), tolerance)
      );
    }

    if (shape.type === "line") {
      return isPointNearPolyline(localPoint, shape.points || [], tolerance);
    }

    if (shape.type === "pen") {
      if (isClosedPen(shape) && pointInPolygon(localPoint, shape.points || [])) {
        return true;
      }

      return isPointNearPolyline(localPoint, shape.points || [], tolerance);
    }

    return false;
  }

  function getShapeAtPoint(point) {
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];

      if (shape.visible === false) continue;
      if (shapeContainsPoint(shape, point)) return shape;
    }

    return null;
  }

  function eraseAt(point) {
    updateShapesLive((prev) =>
      prev.filter((shape) => {
        if (isLocked(shape.id)) return true;

        return !eraserTouchesShape(point, shape, ERASER_RADIUS / zoom);
      })
    );
  }

  function startErase(point) {
    prepareLiveHistoryStep();
    clearSelection();
    setEraserPosition(point);
    setDragInfo({ mode: "erase" });
    eraseAt(point);
  }

  function startPan(event) {
    event.preventDefault();

    setDraft(null);
    setEraserPosition(null);

    setDragInfo({
      mode: "pan",
      startClient: {
        x: event.clientX,
        y: event.clientY
      },
      originalCamera: {
        x: camera.x,
        y: camera.y
      }
    });
  }

  function updatePan(event) {
    const rect = event.currentTarget.getBoundingClientRect();

    const dx = event.clientX - dragInfo.startClient.x;
    const dy = event.clientY - dragInfo.startClient.y;

    const worldDx = (dx / rect.width) * viewBox.width;
    const worldDy = (dy / rect.height) * viewBox.height;

    setCamera({
      x: dragInfo.originalCamera.x - worldDx,
      y: dragInfo.originalCamera.y - worldDy
    });
  }

  function openTextEditorForCreate(point) {
    setTool(TOOL.TEXT);
    clearSelection();

    setTextEditor({
      mode: "create",
      x: point.x,
      y: point.y,
      text: "",
      fontFamily: fontFamily || "Arial",
      fontSize: fontSize || 32
    });
  }

  function openTextEditorForEdit(shape) {
    if (isLocked(shape.id)) return;

    withShapeLock(shape.id, () => {
      setTool(TOOL.SELECT);
      setSelection([shape.id]);

      setTextEditor({
        mode: "edit",
        shapeId: shape.id,
        x: shape.x,
        y: shape.y,
        text: shape.text || "",
        fontFamily: shape.fontFamily || fontFamily || "Arial",
        fontSize: shape.fontSize || fontSize || 32
      });
    });
  }

  function commitTextEditor() {
    if (!textEditor) return;

    const text = textEditor.text.trim();

    const textProperties = {
      text,
      fontFamily: textEditor.fontFamily || "Arial",
      fontSize: Math.max(8, Number(textEditor.fontSize) || 32)
    };

    if (textEditor.mode === "create") {
      if (text) {
        const newShape = {
          id: uid(),
          type: "text",
          ...textProperties,
          x: textEditor.x,
          y: textEditor.y,
          fill: fill === "none" ? stroke : fill,
          stroke,
          strokeWidth,
          rotation: 0,
          visible: true
        };

        setShapes((prev) => [...prev, newShape]);
        setSelection([newShape.id]);
        setTool(TOOL.SELECT);
      }

      setTextEditor(null);
      return;
    }

    if (textEditor.mode === "edit") {
      if (text) {
        setShapes((prev) =>
          prev.map((shape) =>
            shape.id === textEditor.shapeId
              ? { ...shape, ...textProperties }
              : shape
          )
        );
      }

      unlockShape?.(textEditor.shapeId);
      setTool(TOOL.SELECT);
      setSelection([textEditor.shapeId]);
      setTextEditor(null);
    }
  }

  function cancelTextEditor() {
    if (textEditor?.mode === "edit") {
      unlockShape?.(textEditor.shapeId);
      setSelection([textEditor.shapeId]);
      setTool(TOOL.SELECT);
    }

    setTextEditor(null);
  }

  function startDrawingAt(point, event) {
    if (tool === TOOL.TEXT) {
      openTextEditorForCreate(point);
      return;
    }

    clearSelection();

    if (tool === TOOL.RECT || tool === TOOL.ELLIPSE) {
      setDraft({
        type: tool === TOOL.RECT ? "rect" : "ellipse",
        x: point.x,
        y: point.y,
        w: 0,
        h: 0,
        rotation: 0,
        ...style
      });

      return;
    }

    if (tool === TOOL.TRIANGLE || tool === TOOL.QUAD) {
      setDraft({
        type: tool === TOOL.TRIANGLE ? "triangle-box" : "quad-box",
        x1: point.x,
        y1: point.y,
        x2: point.x,
        y2: point.y,
        ...(tool === TOOL.TRIANGLE
          ? { equilateral: Boolean(event?.shiftKey) }
          : {}),
        rotation: 0,
        ...style
      });

      return;
    }

    if (tool === TOOL.LINE) {
      setDraft({
        type: "line",
        points: [point, point],
        fill: "none",
        stroke,
        strokeWidth,
        rotation: 0,
        visible: true
      });

      return;
    }

    if (tool === TOOL.PEN) {
      const newShape = {
        id: uid(),
        type: "pen",
        points: [point],
        fill: "none",
        stroke,
        strokeWidth,
        rotation: 0,
        visible: true
      };

      prepareLiveHistoryStep();
      updateShapesLive((prev) => [...prev, newShape]);

      setDragInfo({
        mode: "pen-draw",
        shapeId: newShape.id,
        startPoint: point,
        straight: Boolean(event?.shiftKey)
      });
    }
  }

  function focusShape(shape, append = false) {
    const members = groupMemberIds(shape);

    if (anyLocked(members)) return;

    setTool(TOOL.SELECT);
    setDraft(null);
    setDragInfo(null);
    setEraserPosition(null);

    if (append) {
      const baseIds = normalizedSelectedIds;
      const isSelected = members.every((id) => baseIds.includes(id));

      setSelection(
        isSelected
          ? baseIds.filter((id) => !members.includes(id))
          : [...baseIds, ...members]
      );

      return;
    }

    setSelection(members);
  }

  function finishActiveEdit() {
    if (dragInfo?.mode === "pen-draw") {
      updateShapesLive((prev) => {
        const shape = prev.find((item) => item.id === dragInfo.shapeId);

        if (!shape || shape.points.length < 2) {
          return prev.filter((item) => item.id !== dragInfo.shapeId);
        }

        return prev;
      });

      return;
    }

    const editModes = [
      "move-shape",
      "move-point",
      "rotate-shape",
      "scale-shape",
      "move-selection",
      "scale-selection"
    ];

    if (editModes.includes(dragInfo?.mode)) {
      const idsThatShouldStayLocked = new Set(
        [selectedId, ...(selectedIds || [])].filter(Boolean)
      );

      if (dragInfo.shapeId && !idsThatShouldStayLocked.has(dragInfo.shapeId)) {
        unlockShape?.(dragInfo.shapeId);
      }

      if (Array.isArray(dragInfo.shapeIds)) {
        for (const id of dragInfo.shapeIds) {
          if (!idsThatShouldStayLocked.has(id)) {
            unlockShape?.(id);
          }
        }
      }
    }
  }

  function handleWheel(event) {
    event.preventDefault();

    const rect = event.currentTarget.getBoundingClientRect();

    const mouseRatioX = (event.clientX - rect.left) / rect.width;
    const mouseRatioY = (event.clientY - rect.top) / rect.height;

    const mouseBeforeZoom = {
      x: viewBox.x + mouseRatioX * viewBox.width,
      y: viewBox.y + mouseRatioY * viewBox.height
    };

    const nextZoom = clamp(
      zoom * (event.deltaY < 0 ? 1.12 : 0.88),
      0.2,
      5
    );

    const nextWidth = CANVAS_WIDTH / nextZoom;
    const nextHeight = CANVAS_HEIGHT / nextZoom;

    setZoom(nextZoom);

    setCamera({
      x: mouseBeforeZoom.x - mouseRatioX * nextWidth + nextWidth / 2,
      y: mouseBeforeZoom.y - mouseRatioY * nextHeight + nextHeight / 2
    });
  }

  function hasSelectionModifier(event) {
    return event.ctrlKey || event.metaKey || event.shiftKey;
  }

  function handlePointerDown(event) {
    if (event.button === 2) {
      startPan(event);
      return;
    }

    const point = getSvgPoint(event);

    if (textEditor) {
      commitTextEditor();
      return;
    }

    if (eyedropperTarget) {
      event.preventDefault();

      const pickedShape = getShapeAtPoint(point);

      if (pickedShape) {
        onPickColorFromShape?.(
          pickedShape,
          getEyedropperColorFromShape(pickedShape, point)
        );
      }

      setEyedropperPreview(null);
      return;
    }

    if (tool === TOOL.ERASE) {
      startErase(point);
      return;
    }

    if (tool === TOOL.SELECT) {
      if (!hasSelectionModifier(event)) {
        clearSelection();
      }

      setDragInfo({
        mode: "select-rect",
        start: point,
        current: point,
        append: hasSelectionModifier(event),
        originalIds: normalizedSelectedIds
      });

      return;
    }

    if (tool === TOOL.FILL) {
      if (!hasSelectionModifier(event)) {
        clearSelection();
      }

      return;
    }

    startDrawingAt(point, event);
  }

  function getFallbackColorFromShape(shape) {
    if (!shape) return null;

    if (shape.type === "line") {
      return shape.stroke && shape.stroke !== "none" ? shape.stroke : null;
    }

    if (shape.type === "pen") {
      if (isClosedPen(shape) && shape.fill && shape.fill !== "none") {
        return shape.fill;
      }

      return shape.stroke && shape.stroke !== "none" ? shape.stroke : null;
    }

    if (shape.fill && shape.fill !== "none") return shape.fill;
    if (shape.stroke && shape.stroke !== "none") return shape.stroke;

    return null;
  }

  function getEyedropperColorFromShape(shape, point) {
    if (!shape) return null;

    const localPoint = point
      ? getPointInShapeCoordinates(shape, point)
      : null;

    const box = getBoundingBox(shape);
    const tolerance = getShapeTolerance(shape);

    const hasFill = Boolean(shape.fill && shape.fill !== "none");
    const hasStroke = Boolean(shape.stroke && shape.stroke !== "none");

    if (!localPoint) {
      return getFallbackColorFromShape(shape);
    }

    if (shape.type === "line") {
      return hasStroke ? shape.stroke : null;
    }

    if (shape.type === "rect") {
      const nearLeft = Math.abs(localPoint.x - box.x) <= tolerance;
      const nearRight = Math.abs(localPoint.x - (box.x + box.w)) <= tolerance;
      const nearTop = Math.abs(localPoint.y - box.y) <= tolerance;
      const nearBottom = Math.abs(localPoint.y - (box.y + box.h)) <= tolerance;

      if ((nearLeft || nearRight || nearTop || nearBottom) && hasStroke) {
        return shape.stroke;
      }

      if (hasFill) return shape.fill;
      if (hasStroke) return shape.stroke;

      return null;
    }

    if (shape.type === "ellipse") {
      const { rx, ry, normalized } = getEllipseParameters(shape, localPoint);

      const strokeBand = Math.max(tolerance / Math.max(rx, ry), 0.02);

      if (Math.abs(normalized - 1) <= strokeBand * 2 && hasStroke) {
        return shape.stroke;
      }

      if (normalized <= 1 && hasFill) return shape.fill;
      if (hasStroke) return shape.stroke;

      return null;
    }

    if (
      shape.type === "triangle" ||
      shape.type === "quad" ||
      (shape.type === "pen" && isClosedPen(shape))
    ) {
      if (
        isPointNearPolyline(localPoint, getClosedPoints(shape), tolerance) &&
        hasStroke
      ) {
        return shape.stroke;
      }

      if (pointInPolygon(localPoint, shape.points || []) && hasFill) {
        return shape.fill;
      }

      if (hasStroke) return shape.stroke;

      return null;
    }

    if (shape.type === "pen") {
      return hasStroke ? shape.stroke : null;
    }

    if (shape.type === "text") {
      if (hasFill) return shape.fill;
      if (hasStroke) return shape.stroke;

      return null;
    }

    return getFallbackColorFromShape(shape);
  }

  function updateEyedropperPreview(event, shape = null) {
    if (!eyedropperTarget) return;

    const point = getSvgPoint(event);
    const pickedShape = shape || getShapeAtPoint(point);
    const color = getEyedropperColorFromShape(pickedShape, point);

    setEyedropperPreview({
      x: point.x,
      y: point.y,
      color: color || "#ffffff",
      hasColor: Boolean(color)
    });
  }

  function getLineDragDelta(session, clientX, clientY) {
    const screenDx = clientX - session.startClientX;
    const screenDy = clientY - session.startClientY;
    const matrix = svgRef.current?.getScreenCTM();

    if (!matrix) return null;

    let inverse;

    try {
      inverse = matrix.inverse();
    } catch {
      return null;
    }

    const dx = inverse.a * screenDx + inverse.c * screenDy;
    const dy = inverse.b * screenDx + inverse.d * screenDy;

    const radians = -(session.rotation * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);

    const localDx = dx * cos - dy * sin;
    const localDy = dx * sin + dy * cos;

    if (!Number.isFinite(localDx) || !Number.isFinite(localDy)) {
      return null;
    }

    return { x: localDx, y: localDy };
  }

  function updateLineEndpointFromPointer(event) {
    const session = linePointDragRef.current;

    if (!session || session.pointerId !== event.pointerId) return false;

    session.lastClientX = event.clientX;
    session.lastClientY = event.clientY;

    if (!session.lockConfirmed) return true;

    const delta = getLineDragDelta(session, event.clientX, event.clientY);

    if (!delta) return true;

    updateShapesLive((previousShapes) =>
      previousShapes.map((item) => {
        if (item.id !== session.shapeId) return item;

        return {
          ...item,
          points: session.originalShape.points.map((endpoint, index) =>
            index === session.pointIndex
              ? {
                  x: endpoint.x + delta.x,
                  y: endpoint.y + delta.y
                }
              : { ...endpoint }
          )
        };
      })
    );

    return true;
  }

  function handlePointerMove(event) {
    if (updateLineEndpointFromPointer(event)) return;

    if (dragInfo?.mode === "pan") {
      updatePan(event);
      return;
    }

    const point = getSvgPoint(event);

    if (eyedropperTarget) {
      updateEyedropperPreview(event);
      return;
    }

    if (tool === TOOL.ERASE) {
      setEraserPosition(point);
    }

    if (dragInfo?.mode === "select-rect") {
      setDragInfo((prev) => ({ ...prev, current: point }));
      return;
    }

    if (dragInfo?.mode === "erase") {
      eraseAt(point);
      return;
    }

    if (draft?.type === "rect" || draft?.type === "ellipse") {
      setDraft((prev) => {
        const box = getConstrainedBox(
          { x: prev.x, y: prev.y },
          point,
          event.shiftKey
        );

        return { ...prev, w: box.w, h: box.h };
      });

      return;
    }

    if (draft?.type === "triangle-box") {
      setDraft((prev) => ({
        ...prev,
        x2: point.x,
        y2: point.y,
        equilateral: event.shiftKey
      }));

      return;
    }

    if (draft?.type === "quad-box") {
      setDraft((prev) => ({
        ...prev,
        x2: point.x,
        y2: point.y
      }));

      return;
    }

    if (draft?.type === "line") {
      setDraft((prev) => ({
        ...prev,
        points: [
          prev.points[0],
          constrainLinePoint(prev.points[0], point, event.shiftKey)
        ]
      }));

      return;
    }

    if (dragInfo?.mode === "pen-draw") {
      updateShapesLive((prev) =>
        prev.map((shape) => {
          if (shape.id !== dragInfo.shapeId) return shape;

          if (event.shiftKey || dragInfo.straight) {
            return {
              ...shape,
              points: [
                dragInfo.startPoint,
                constrainLinePoint(
                  dragInfo.startPoint,
                  point,
                  event.shiftKey || dragInfo.straight
                )
              ]
            };
          }

          const last = shape.points[shape.points.length - 1];

          if (last && distance(last, point) < 7) return shape;

          return {
            ...shape,
            points: [...shape.points, point]
          };
        })
      );

      return;
    }

    if (dragInfo?.mode === "move-selection") {
      const dx = point.x - dragInfo.start.x;
      const dy = point.y - dragInfo.start.y;

      updateShapesLive((prev) =>
        prev.map((shape) => {
          const original = dragInfo.originalShapes.find(
            (item) => item.id === shape.id
          );

          return original ? moveShapeByDelta(original, dx, dy) : shape;
        })
      );

      return;
    }

    if (dragInfo?.mode === "scale-selection") {
      const currentDistance = Math.max(
        distance(dragInfo.center, point),
        1
      );

      const scale = currentDistance / dragInfo.startDistance;

      updateShapesLive((prev) =>
        prev.map((shape) => {
          const original = dragInfo.originalShapes.find(
            (item) => item.id === shape.id
          );

          return original
            ? scaleShapeFromCenter(original, dragInfo.center, scale)
            : shape;
        })
      );

      return;
    }

    if (dragInfo?.mode === "rotate-shape") {
      const currentAngle = getAngle(dragInfo.center, point);
      const delta = currentAngle - dragInfo.startAngle;
      const nextRotation = dragInfo.originalRotation + delta;

      updateShapesLive((prev) =>
        prev.map((shape) =>
          shape.id === dragInfo.shapeId
            ? { ...shape, rotation: nextRotation }
            : shape
        )
      );

      return;
    }

    if (dragInfo?.mode === "scale-shape") {
      const localPoint = unrotatePoint(
        point,
        dragInfo.center,
        dragInfo.rotation
      );

      const currentDistance = Math.max(
        distance(dragInfo.center, localPoint),
        1
      );

      const scale = currentDistance / dragInfo.startDistance;

      updateShapesLive((prev) =>
        prev.map((shape) =>
          shape.id === dragInfo.shapeId
            ? scaleShapeFromCenter(
                dragInfo.originalShape,
                dragInfo.center,
                scale
              )
            : shape
        )
      );

      return;
    }

    if (dragInfo?.mode === "move-shape") {
      const dx = point.x - dragInfo.start.x;
      const dy = point.y - dragInfo.start.y;

      updateShapesLive((prev) =>
        prev.map((shape) =>
          shape.id === dragInfo.shapeId
            ? moveShapeByDelta(dragInfo.originalShape, dx, dy)
            : shape
        )
      );

      return;
    }

    if (dragInfo?.mode === "move-point") {
      updateShapesLive((prev) =>
        prev.map((shape) => {
          if (shape.id !== dragInfo.shapeId) return shape;

          if (shape.type === "line" && dragInfo.originalShape) {
            return shape;
          }

          const localPoint = unrotatePoint(
            point,
            dragInfo.center,
            dragInfo.rotation
          );

          if (shape.type === "rect" || shape.type === "ellipse") {
            const anchor = dragInfo.anchor;

            const box = getConstrainedBox(
              anchor,
              localPoint,
              event.shiftKey
            );

            return {
              ...shape,
              x: anchor.x,
              y: anchor.y,
              w: box.w,
              h: box.h
            };
          }

          if (shape.type === "text") {
            return {
              ...shape,
              x: localPoint.x,
              y: localPoint.y
            };
          }

          return {
            ...shape,
            points: shape.points.map((pt, index) =>
              index === dragInfo.pointIndex
                ? { x: localPoint.x, y: localPoint.y }
                : pt
            )
          };
        })
      );
    }
  }

  function handlePointerUp() {
    if (linePointDragRef.current) {
      linePointDragRef.current.active = false;
      linePointDragRef.current = null;
    }

    const hadDraft = Boolean(draft);
    const wasDrawing = dragInfo?.mode === "pen-draw";
    const wasErasing = dragInfo?.mode === "erase";

    if (dragInfo?.mode === "select-rect") {
      const selectionBounds = normalizeBounds(
        dragInfo.start,
        dragInfo.current
      );

      const isClick =
        selectionBounds.w < 4 / zoom &&
        selectionBounds.h < 4 / zoom;

      if (!isClick) {
        const idsInside = shapes
          .filter(
            (shape) =>
              shape.visible !== false &&
              !isLocked(shape.id) &&
              shapeIntersectsBounds(shape, selectionBounds)
          )
          .map((shape) => shape.id);

        const nextIds = dragInfo.append
          ? Array.from(
              new Set([...(dragInfo.originalIds || []), ...idsInside])
            )
          : idsInside;

        const expanded = expandGroupIds(nextIds);

        setSelection(
          expanded.filter((shapeId) => !isLocked(shapeId))
        );
      }
    }

    if (draft && isDraftLargeEnough(draft)) {
      if (draft.type === "rect" || draft.type === "ellipse") {
        setShapes((prev) => [
          ...prev,
          { id: uid(), visible: true, ...draft }
        ]);
      }

      if (draft.type === "triangle-box") {
        setShapes((prev) => [
          ...prev,
          createTriangleFromDraft(draft, style)
        ]);
      }

      if (draft.type === "quad-box") {
        setShapes((prev) => [
          ...prev,
          createQuadFromDraft(draft, style)
        ]);
      }

      if (draft.type === "line") {
        setShapes((prev) => [...prev, { id: uid(), ...draft }]);
      }
    }

    finishActiveEdit();

    if (hadDraft || wasDrawing || wasErasing) {
      clearSelection();
    }

    setDraft(null);
    setDragInfo(null);
  }

  function isDrawingTool() {
    return [
      TOOL.RECT,
      TOOL.ELLIPSE,
      TOOL.TRIANGLE,
      TOOL.QUAD,
      TOOL.LINE,
      TOOL.PEN,
      TOOL.TEXT
    ].includes(tool);
  }

  function handleShapeDoubleClick(event, shape) {
    event.stopPropagation();
    event.preventDefault();

    if (textEditor) {
      commitTextEditor();
    }

    if (hasSelectionModifier(event)) {
      focusShape(shape, true);
      return;
    }

    if (shape.type === "text") {
      openTextEditorForEdit(shape);
      return;
    }

    focusShape(shape);
  }

  function startSelectionMove(point, movingIds) {
    prepareLiveHistoryStep();

    setDragInfo({
      mode: "move-selection",
      shapeIds: movingIds,
      start: point,
      originalShapes: shapes
        .filter((item) => movingIds.includes(item.id))
        .map((item) => structuredClone(item))
    });
  }

  function handleShapePointerDown(event, shape) {
    event.stopPropagation();

    if (event.button === 2) {
      startPan(event);
      return;
    }

    if (textEditor) {
      commitTextEditor();
      return;
    }

    if (event.detail >= 2) {
      handleShapeDoubleClick(event, shape);
      return;
    }

    if (eyedropperTarget) {
      event.preventDefault();

      const point = getSvgPoint(event);
      const pickedShape = getShapeAtPoint(point) || shape;
      const pickedColor = getEyedropperColorFromShape(pickedShape, point);

      updateEyedropperPreview(event, pickedShape);
      onPickColorFromShape?.(pickedShape, pickedColor);
      setEyedropperPreview(null);

      return;
    }

    if (isDrawingTool()) {
      startDrawingAt(getSvgPoint(event), event);
      return;
    }

    if (isLocked(shape.id)) return;

    if (tool === TOOL.FILL) {
      withShapeLock(shape.id, () => {
        setShapes((prev) =>
          prev.map((item) => {
            if (item.id !== shape.id) return item;

            if (item.type === "pen" && !isClosedPen(item)) {
              return {
                ...item,
                stroke: fill === "none" ? item.stroke : fill
              };
            }

            if (item.type === "line") {
              return fill === "none"
                ? item
                : { ...item, stroke: fill };
            }

            if (item.type === "text" && fill === "none") {
              return item;
            }

            return { ...item, fill };
          })
        );

        unlockShape?.(shape.id);
      });

      return;
    }

    if (tool === TOOL.ERASE) {
      startErase(getSvgPoint(event));
      return;
    }

    if (tool !== TOOL.SELECT) return;

    if (hasSelectionModifier(event)) {
      focusShape(shape, true);
      return;
    }

    const point = getSvgPoint(event);

    if (shape.groupId) {
      const members = groupMemberIds(shape);

      if (anyLocked(members)) return;

      const movingIds = normalizedSelectedIds.includes(shape.id)
        ? normalizedSelectedIds
        : members;

      setSelection(movingIds);
      startSelectionMove(point, movingIds);

      return;
    }

    if (
      normalizedSelectedIds.length > 1 &&
      normalizedSelectedIds.includes(shape.id)
    ) {
      if (anyLocked(normalizedSelectedIds)) return;

      startSelectionMove(point, normalizedSelectedIds);

      return;
    }

    withShapeLock(shape.id, () => {
      setSelection([shape.id]);
      prepareLiveHistoryStep();

      setDragInfo({
        mode: "move-shape",
        shapeId: shape.id,
        start: point,
        originalShape: structuredClone(shape)
      });
    });
  }

  function startPointDrag(event, shape, pointIndex) {
    event.preventDefault();
    event.stopPropagation();

    if (tool !== TOOL.SELECT || isLocked(shape.id)) return;

    try {
      svgRef.current?.setPointerCapture(event.pointerId);
    } catch {}

    const center = getShapeCenter(shape);
    const rotation = getRotation(shape);
    const startPointer = getSvgPoint(event);

    if (shape.type === "line") {
      const session = {
        active: true,
        lockConfirmed: false,
        pointerId: event.pointerId,
        shapeId: shape.id,
        pointIndex,
        center,
        rotation,
        startPointer,
        startClientX: event.clientX,
        startClientY: event.clientY,
        originalShape: structuredClone(shape),
        lastClientX: event.clientX,
        lastClientY: event.clientY
      };

      linePointDragRef.current = session;

      withShapeLock(shape.id, () => {
        if (!session.active || linePointDragRef.current !== session) return;

        session.lockConfirmed = true;

        setSelection([shape.id]);
        prepareLiveHistoryStep();

        setDragInfo({
          mode: "move-point",
          shapeId: shape.id,
          pointIndex,
          center,
          rotation,
          startPointer,
          originalShape: session.originalShape
        });

        updateLineEndpointFromPointer({
          pointerId: session.pointerId,
          clientX: session.lastClientX,
          clientY: session.lastClientY,
          currentTarget: svgRef.current
        });
      });

      return;
    }

    withShapeLock(shape.id, () => {
      setSelection([shape.id]);
      prepareLiveHistoryStep();

      if (shape.type === "rect" || shape.type === "ellipse") {
        const points = getEditPoints(shape);
        const oppositePointMap = { 0: 2, 1: 3, 2: 0, 3: 1 };

        setDragInfo({
          mode: "move-point",
          shapeId: shape.id,
          pointIndex,
          anchor: points[oppositePointMap[pointIndex]],
          center,
          rotation
        });

        return;
      }

      setDragInfo({
        mode: "move-point",
        shapeId: shape.id,
        pointIndex,
        center,
        rotation,
        startPointer,
        originalShape: structuredClone(shape)
      });
    });
  }

  function startRotationDrag(event, shape) {
    event.stopPropagation();

    if (tool !== TOOL.SELECT || isLocked(shape.id)) return;

    const point = getSvgPoint(event);
    const center = getShapeCenter(shape);

    withShapeLock(shape.id, () => {
      setSelection([shape.id]);
      prepareLiveHistoryStep();

      setDragInfo({
        mode: "rotate-shape",
        shapeId: shape.id,
        center,
        startAngle: getAngle(center, point),
        originalRotation: getRotation(shape)
      });
    });
  }

  function startScaleDrag(event, shape) {
    event.stopPropagation();

    if (tool !== TOOL.SELECT || isLocked(shape.id)) return;

    const center = getShapeCenter(shape);
    const rotation = getRotation(shape);
    const point = getSvgPoint(event);
    const localPoint = unrotatePoint(point, center, rotation);
    const startDistance = Math.max(distance(center, localPoint), 1);

    withShapeLock(shape.id, () => {
      setSelection([shape.id]);
      prepareLiveHistoryStep();

      setDragInfo({
        mode: "scale-shape",
        shapeId: shape.id,
        center,
        rotation,
        startDistance,
        originalShape: structuredClone(shape)
      });
    });
  }

  function startMultiScaleDrag(event, center) {
    event.stopPropagation();

    if (anyLocked(normalizedSelectedIds)) return;

    const point = getSvgPoint(event);
    const startDistance = Math.max(distance(center, point), 1);

    prepareLiveHistoryStep();

    setDragInfo({
      mode: "scale-selection",
      shapeIds: normalizedSelectedIds,
      center,
      startDistance,
      originalShapes: shapes
        .filter((shape) => normalizedSelectedIds.includes(shape.id))
        .map((shape) => structuredClone(shape))
    });
  }

  const selectionRectBounds =
    dragInfo?.mode === "select-rect"
      ? normalizeBounds(dragInfo.start, dragInfo.current)
      : null;

  return (
    <main className="scratch-canvas-panel">
      <svg
        ref={svgRef}
        viewBox={viewBox.value}
        className={
          eyedropperTarget
            ? "canvas eyedropper-mode"
            : tool === TOOL.ERASE
              ? "canvas eraser-mode"
              : "canvas"
        }
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => {
          handlePointerUp();

          try {
            if (svgRef.current?.hasPointerCapture(event.pointerId)) {
              svgRef.current.releasePointerCapture(event.pointerId);
            }
          } catch {}
        }}
        onPointerLeave={() => {
          setEraserPosition(null);
          setEyedropperPreview(null);

          if (!dragInfo || dragInfo.mode === "pan") {
            handlePointerUp();
          }
        }}
        onPointerCancel={handlePointerUp}
        onContextMenu={(event) => event.preventDefault()}
      >
        <rect
          x="-5000"
          y="-5000"
          width="10000"
          height="10000"
          fill="white"
        />

        {shapes.map((shape) => {
          if (shape.visible === false) return null;

          const lock = getLock(shape.id);
          const focus = getFocus(shape.id);
          const presence = lock || focus;
          const bounds = presence ? getBoundingBox(shape) : null;

          return (
            <g
              key={shape.id}
              onDoubleClick={(event) =>
                handleShapeDoubleClick(event, shape)
              }
              onPointerMove={(event) =>
                updateEyedropperPreview(event, shape)
              }
            >
              <ShapeRenderer
                shape={shape}
                zoom={zoom}
                locked={Boolean(lock)}
                onPointerDown={(event) =>
                  handleShapePointerDown(event, shape)
                }
              />

              {presence && (
                <g pointerEvents="none">
                  <rect
                    x={bounds.x}
                    y={bounds.y - 28 / zoom}
                    width={
                      Math.max(
                        (presence.userName || "Používateľ").length * 9,
                        72
                      ) / zoom
                    }
                    height={22 / zoom}
                    rx={8 / zoom}
                    fill={presence.userColor || "#3b82f6"}
                    opacity="0.94"
                  />

                  <text
                    x={bounds.x + 8 / zoom}
                    y={bounds.y - 12 / zoom}
                    fill="white"
                    fontSize={13 / zoom}
                    fontWeight="800"
                  >
                    {presence.userName || "Používateľ"}
                  </text>

                  <rect
                    x={bounds.x - 5 / zoom}
                    y={bounds.y - 5 / zoom}
                    width={bounds.w + 10 / zoom}
                    height={bounds.h + 10 / zoom}
                    fill="none"
                    stroke={presence.userColor || "#3b82f6"}
                    strokeWidth={lock ? 3 / zoom : 2 / zoom}
                    strokeDasharray={
                      lock
                        ? `${8 / zoom} ${5 / zoom}`
                        : `${5 / zoom} ${4 / zoom}`
                    }
                  />
                </g>
              )}
            </g>
          );
        })}

        {["rect", "ellipse", "line"].includes(draft?.type) && (
          <ShapeRenderer shape={draft} preview />
        )}

        {draft?.type === "triangle-box" && (
          <ShapeRenderer
            shape={createTriangleFromDraft(draft, style)}
            preview
          />
        )}

        {draft?.type === "quad-box" && (
          <ShapeRenderer
            shape={createQuadFromDraft(draft, style)}
            preview
          />
        )}

        {selectionRectBounds && (
          <rect
            x={selectionRectBounds.x}
            y={selectionRectBounds.y}
            width={selectionRectBounds.w}
            height={selectionRectBounds.h}
            fill="rgba(133, 92, 214, 0.08)"
            stroke="#855cd6"
            strokeDasharray={`${6 / zoom} ${4 / zoom}`}
            strokeWidth={2 / zoom}
            pointerEvents="none"
          />
        )}

        {eyedropperTarget && eyedropperPreview && (
          <g pointerEvents="none">
            <circle
              cx={eyedropperPreview.x}
              cy={eyedropperPreview.y}
              r={12 / zoom}
              fill="white"
              stroke="#4c1d95"
              strokeWidth={2 / zoom}
            />

            <circle
              cx={eyedropperPreview.x}
              cy={eyedropperPreview.y}
              r={7 / zoom}
              fill={eyedropperPreview.color}
              stroke="#cbd5e1"
              strokeWidth={1 / zoom}
            />

            <line
              x1={eyedropperPreview.x - 18 / zoom}
              y1={eyedropperPreview.y}
              x2={eyedropperPreview.x + 18 / zoom}
              y2={eyedropperPreview.y}
              stroke="#4c1d95"
              strokeWidth={1.2 / zoom}
            />

            <line
              x1={eyedropperPreview.x}
              y1={eyedropperPreview.y - 18 / zoom}
              x2={eyedropperPreview.x}
              y2={eyedropperPreview.y + 18 / zoom}
              stroke="#4c1d95"
              strokeWidth={1.2 / zoom}
            />
          </g>
        )}

        <EditorCanvasSelectionControls
          tool={tool}
          zoom={zoom}
          selectedShape={selectedShape}
          selectedBounds={selectedBounds}
          selectedCenter={selectedCenter}
          selectedRotation={selectedRotation}
          selectedIds={normalizedSelectedIds}
          selectedShapes={multipleSelectedShapes}
          multiSelectionBounds={multiSelectionBounds}
          onStartPointDrag={startPointDrag}
          onStartRotationDrag={startRotationDrag}
          onStartScaleDrag={startScaleDrag}
          onStartMultiScaleDrag={startMultiScaleDrag}
        />

        <EditorCanvasTextEditor
          textEditor={textEditor}
          setTextEditor={setTextEditor}
          fill={fill}
          stroke={stroke}
          onConfirm={commitTextEditor}
          onCancel={cancelTextEditor}
        />

        {tool === TOOL.ERASE && eraserPosition && (
          <circle
            cx={eraserPosition.x}
            cy={eraserPosition.y}
            r={ERASER_RADIUS / zoom}
            fill="rgba(133, 92, 214, 0.12)"
            stroke="#855cd6"
            strokeWidth={2 / zoom}
            strokeDasharray={`${6 / zoom} ${4 / zoom}`}
            pointerEvents="none"
          />
        )}
      </svg>
    </main>
  );
}