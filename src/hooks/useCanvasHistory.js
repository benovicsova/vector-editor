import { useRef, useState } from "react";
import { createOwnStep, applyOwnStep } from "../utils/collaborationHistory";

export default function useCanvasHistory({
  shapesRef, replaceCanvas, roomIdRef, roomReadyRef, syncShapes
}) {
  const [ownUndoCount, setOwnUndoCount] = useState(0);
  const [ownRedoCount, setOwnRedoCount] = useState(0);

  const ownUndoRef = useRef([]);
  const ownRedoRef = useRef([]);
  const liveEditRef = useRef(null);

  function updateHistoryControls() {
    setOwnUndoCount(ownUndoRef.current.length);
    setOwnRedoCount(ownRedoRef.current.length);
  }

  function resetOwnHistory() {
    ownUndoRef.current = [];
    ownRedoRef.current = [];
    liveEditRef.current = null;
    updateHistoryControls();
  }

  function recordOwnStep(before, after, updatingLive = false) {
    const delta = createOwnStep(before, after);
    if (!delta) return;

    if (updatingLive && liveEditRef.current?.step) {
      const combined = new Map(
        liveEditRef.current.step.entries.map((entry) => [entry.id, entry])
      );

      for (const entry of delta.entries) {
        const previous = combined.get(entry.id);

        combined.set(entry.id, {
          id: entry.id,
          before: previous?.before ?? entry.before,
          after: entry.after
        });
      }

      const updated = { entries: [...combined.values()] };

      liveEditRef.current.step = updated;
      ownUndoRef.current[ownUndoRef.current.length - 1] = updated;
    } else {
      ownUndoRef.current.push(delta);

      if (ownUndoRef.current.length > 100) ownUndoRef.current.shift();

      ownRedoRef.current = [];

      if (updatingLive && liveEditRef.current) {
        liveEditRef.current.step = delta;
      }
    }

    updateHistoryControls();
  }

  function applyCanvasState(nextShapes, beforeShapes, shouldSync = true) {
    replaceCanvas(nextShapes);

    if (shouldSync) {
      syncShapes(nextShapes, beforeShapes, !liveEditRef.current);
    }
  }

  function commitShapes(nextShapes, shouldSync = true) {
    if (roomIdRef.current && !roomReadyRef.current) return;

    const before = shapesRef.current;

    if (nextShapes === before) {
      liveEditRef.current = { step: null };
      return;
    }

    liveEditRef.current = null;
    recordOwnStep(before, nextShapes);
    applyCanvasState(nextShapes, before, shouldSync);
  }

  function setShapesDirect(updater) {
    const before = shapesRef.current;
    const after = typeof updater === "function" ? updater(before) : updater;

    commitShapes(after);
  }

  function setShapesLive(updater) {
    if (roomIdRef.current && !roomReadyRef.current) return;

    const before = shapesRef.current;
    const after = typeof updater === "function" ? updater(before) : updater;

    if (before === after) return;

    recordOwnStep(before, after, Boolean(liveEditRef.current));
    applyCanvasState(after, before);
  }

  function performOwnHistory(direction, lockedIds, clearSelection) {
    if (roomIdRef.current && !roomReadyRef.current) return;

    liveEditRef.current = null;

    const source = direction === "undo" ? ownUndoRef.current : ownRedoRef.current;
    const destination = direction === "undo" ? ownRedoRef.current : ownUndoRef.current;

    if (!source.length) return;

    const step = source.pop();
    const before = shapesRef.current;
    const result = applyOwnStep(before, step, direction, lockedIds);

    if (!result.changed) {
      updateHistoryControls();
      return;
    }

    destination.push(step);
    updateHistoryControls();
    applyCanvasState(result.shapes, before);
    clearSelection();
  }

  return {
    ownUndoCount, ownRedoCount, liveEditRef,
    resetOwnHistory, commitShapes, setShapesDirect,
    setShapesLive, performOwnHistory
  };
}