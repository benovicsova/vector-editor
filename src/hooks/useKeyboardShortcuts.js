import { useEffect } from "react";
import { TOOL } from "../constants";

export default function useKeyboardShortcuts({
  shapesRef, selectedId, clipboardRef,
  getCurrentSelectionIds, normalizeSelection,
  setTool, isShapeLocked, moveSelectedWithKeyboard,
  handleExportPng, undo, redo,
  duplicateSelected, deleteSelected, pasteShape
}) {
  useEffect(() => {
    function handleKeyDown(event) {
      const target = event.target;

      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      const key = event.key.toLowerCase();
      const ctrlOrMeta = event.ctrlKey || event.metaKey;

      if (ctrlOrMeta && key === "s") {
        event.preventDefault();
        handleExportPng();
        return;
      }

      if (isTyping) return;

      if (ctrlOrMeta && key === "a") {
        event.preventDefault();

        if (event.repeat) return;

        const allVisibleIds = shapesRef.current
          .filter((shape) => shape.visible !== false)
          .map((shape) => shape.id);

        normalizeSelection(allVisibleIds);
        setTool(TOOL.SELECT);
        return;
      }

      if (!ctrlOrMeta && !event.altKey && [
        "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"
      ].includes(event.key)) {
        if (!getCurrentSelectionIds().length) return;

        event.preventDefault();

        const step = event.shiftKey ? 10 : 1;

        const dx = event.key === "ArrowLeft" ? -step
          : event.key === "ArrowRight" ? step : 0;

        const dy = event.key === "ArrowUp" ? -step
          : event.key === "ArrowDown" ? step : 0;

        moveSelectedWithKeyboard(dx, dy);
        return;
      }

      if (ctrlOrMeta && key === "z") {
        event.preventDefault();

        if (event.shiftKey) redo();
        else undo();

        return;
      }

      if (ctrlOrMeta && key === "y") {
        event.preventDefault();
        redo();
        return;
      }

      if (ctrlOrMeta && key === "d") {
        event.preventDefault();
        duplicateSelected();
        return;
      }

      if (ctrlOrMeta && (key === "c" || key === "x")) {
        const ids = getCurrentSelectionIds();

        const selected = shapesRef.current.filter((shape) => ids.includes(shape.id));

        if (!selected.length) return;

        event.preventDefault();

        if (key === "x" && selected.some((shape) => isShapeLocked(shape.id))) {
          return;
        }

        clipboardRef.current = structuredClone(selected);

        if (key === "x") deleteSelected();

        return;
      }

      if (ctrlOrMeta && key === "v") {
        event.preventDefault();
        pasteShape();
        return;
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        if (!selectedId) return;

        event.preventDefault();
        deleteSelected();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    shapesRef, selectedId, clipboardRef, getCurrentSelectionIds,
    normalizeSelection, setTool, isShapeLocked, moveSelectedWithKeyboard,
    handleExportPng, undo, redo, duplicateSelected, deleteSelected, pasteShape
  ]);
}