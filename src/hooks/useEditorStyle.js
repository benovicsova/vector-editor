import { useEffect, useRef, useState } from "react";
import { COLOR_PALETTE, TOOL } from "../constants";
import { isClosedPen } from "../utils/editorCanvasGeometry";

const visibleColor = (color) => color && color !== "none" ? color : null;
const textColor = (shape) => visibleColor(shape.fill) || visibleColor(shape.stroke) || "#1f2937";

function getColorFromShapeForEyedropper(shape) {
  if (!shape) return null;
  const fill = visibleColor(shape.fill), stroke = visibleColor(shape.stroke);
  if (shape.type === "line" || (shape.type === "pen" && !isClosedPen(shape))) return stroke;
  return fill || stroke;
}

export default function useEditorStyle({ tool, selectedId, selectedShape, getCurrentSelectionIds,
  setShapesDirect, isShapeLocked, lockShape, unlockShape }) {
  const [fill, setFill] = useState("#855cd6");
  const [stroke, setStroke] = useState("#1f2937");
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [recentColors, setRecentColors] = useState(COLOR_PALETTE);
  const [fontFamily, setFontFamily] = useState("Arial");
  const [fontSize, setFontSize] = useState(32);
  const [eyedropperTarget, setEyedropperTarget] = useState(null);
  const eyedropperTargetRef = useRef({ mode: null, ids: [] });
  const textMode = tool === TOOL.TEXT || selectedShape?.type === "text";

  useEffect(() => {
    if (!selectedShape) return;
    if (selectedShape.type === "text") {
      const color = textColor(selectedShape);
      setFill(color);
      setStroke(color);
      setFontFamily(selectedShape.fontFamily || "Arial");
      setFontSize(selectedShape.fontSize || 32);
    } else {
      setFill(selectedShape.fill || "none");
      setStroke(selectedShape.stroke || "#1f2937");
    }
    setStrokeWidth(selectedShape.strokeWidth || 4);
  }, [selectedShape]);

  useEffect(() => {
    if (tool !== TOOL.TEXT) return;
    const color = visibleColor(fill) || visibleColor(stroke) || "#1f2937";
    setFill(color);
    setStroke(color);
  }, [tool]);

  function rememberColor(color) {
    if (!color || color === "none") return;
    setRecentColors((prev) => {
      if (prev.includes(color)) return prev;
      const baseColors = prev.length > 0 ? prev : COLOR_PALETTE;
      return [...baseColors.slice(1), color].slice(0, 5);
    });
  }

  function updateSelectedShapeStyle(property, value, forcedIds = null) {
    const ids = Array.isArray(forcedIds) && forcedIds.length > 0 ? forcedIds : getCurrentSelectionIds();
    if (!ids.length || ids.some(isShapeLocked)) return;
    setShapesDirect((prev) => prev.map((shape) => {
      if (!ids.includes(shape.id)) return shape;
      if (shape.type === "text" && (property === "fill" || property === "stroke")) {
        return value === "none" ? shape : { ...shape, fill: value, stroke: value };
      }
      if (property === "fill" && (shape.type === "line" || (shape.type === "pen" && !isClosedPen(shape)))) {
        return value === "none" ? shape : { ...shape, stroke: value };
      }
      return { ...shape, [property]: value };
    }));
  }

  function handleColorChange(property, color, options = {}) {
    if (textMode) {
      if (color === "none") return;
      setFill(color);
      setStroke(color);
    } else if (property === "fill") setFill(color);
    else setStroke(color);
    if (options.remember !== false && color !== "none") rememberColor(color);
    updateSelectedShapeStyle(property, color, options.ids);
  }

  function handleFillChange(color, options = {}) { handleColorChange("fill", color, options); }
  function handleStrokeChange(color, options = {}) { handleColorChange("stroke", color, options); }

  function handleStrokeWidthChange(nextStrokeWidth) {
    const normalized = Math.max(1, Number(nextStrokeWidth) || 1);
    setStrokeWidth(normalized);
    updateSelectedShapeStyle("strokeWidth", normalized);
  }

  function handleStartEyedropper(mode) {
    eyedropperTargetRef.current = { mode, ids: mode ? getCurrentSelectionIds() : [] };
    setEyedropperTarget(mode);
  }

  function handlePickColorFromShape(shape, pickedColorFromPoint) {
    const target = eyedropperTargetRef.current;
    const targetMode = target.mode || eyedropperTarget;
    const targetIds = target.ids?.length ? target.ids : getCurrentSelectionIds();
    if (!targetMode) return;
    const pickedColor = pickedColorFromPoint || getColorFromShapeForEyedropper(shape);
    if (!pickedColor || pickedColor === "none") { handleStartEyedropper(null); return; }
    if (targetMode === "stroke") handleStrokeChange(pickedColor, { ids: targetIds });
    else handleFillChange(pickedColor, { ids: targetIds });
    handleStartEyedropper(null);
  }

  function updateSelectedTextTypography(property, value) {
    if (!selectedId || selectedShape?.type !== "text" || isShapeLocked(selectedId)) return;
    lockShape(selectedId, () => {
      setShapesDirect((prev) => prev.map((shape) => shape.id === selectedId ? { ...shape, [property]: value } : shape));
      unlockShape(selectedId);
    });
  }

  function handleFontFamilyChange(nextFontFamily) {
    setFontFamily(nextFontFamily);
    updateSelectedTextTypography("fontFamily", nextFontFamily);
  }

  function handleFontSizeChange(nextFontSize) {
    const normalized = Math.max(8, Number(nextFontSize) || 8);
    setFontSize(normalized);
    updateSelectedTextTypography("fontSize", normalized);
  }

  return {
    fill, stroke, strokeWidth, recentColors, fontFamily, fontSize, eyedropperTarget, setEyedropperTarget,
    handleFillChange, handleStrokeChange, handleStrokeWidthChange, handleFontFamilyChange,
    handleFontSizeChange, handleStartEyedropper, handlePickColorFromShape
  };
}
