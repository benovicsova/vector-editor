import { useEffect, useState } from "react";
import { exportPng } from "../utils/exportProject";
import { exportSvg, parseProjectSvg } from "../utils/svgProject";
import { getShapeDefaultLabel } from "./useShapeActions";

const AUTOSAVE_KEY = "vector-editor:autosave:v2";

export function readAutosave() {
  try {
    const parsed = JSON.parse(localStorage.getItem(AUTOSAVE_KEY) || "null");
    return parsed && Array.isArray(parsed.shapes) ? parsed : null;
  } catch { return null; }
}

export default function useProjectFiles({ shapes, restoredProject, roomIdRef,
  resetOwnHistory, commitShapes, clearSelection, setDraft, setDragInfo, setShowObjectsPanel }) {
  const [projectName, setProjectName] = useState(restoredProject?.name || "");
  const [projectNameModal, setProjectNameModal] = useState(null);
  const [projectNameDraft, setProjectNameDraft] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({
        version: 2, name: projectName, shapes, savedAt: new Date().toISOString()
      }));
    } catch (error) { console.warn("Automatické uloženie nie je dostupné:", error); }
  }, [shapes, projectName]);

  function exportProject(action, name) {
    if (action === "png") exportPng({ shapes, projectName: name });
    if (action === "svg") {
      const namedShapes = shapes.map((shape, index) => ({
        ...shape, name: shape.name || getShapeDefaultLabel(shape, index)
      }));
      exportSvg({ shapes: namedShapes, projectName: name });
    }
  }

  function requestExport(action) {
    const normalizedName = projectName.trim();
    if (!normalizedName) {
      setProjectNameDraft("");
      setProjectNameModal({ action });
      return;
    }
    exportProject(action, normalizedName);
  }

  function handleExportPng() { requestExport("png"); }
  function handleExportSvg() { requestExport("svg"); }

  function confirmProjectNameModal() {
    const normalizedName = projectNameDraft.trim() || "projekt";
    setProjectName(normalizedName);
    setProjectNameModal(null);
    exportProject(projectNameModal?.action, normalizedName);
  }

  async function handleImportSvg(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const result = parseProjectSvg(await file.text());
      if (roomIdRef.current && !window.confirm("Načítaním SVG nahradíš spoločné plátno v aktuálnej miestnosti. Pokračovať?")) return;
      if (result.warnings.length > 0 && !window.confirm(
        `Niektoré prvky SVG nie sú podporované a pri importe sa vynechajú:\n` +
        result.warnings.slice(0, 5).join("\n") + `\n\nChceš importovať iba podporované objekty?`
      )) return;
      resetOwnHistory();
      commitShapes(result.shapes.map((shape, index) => ({ ...shape, name: shape.name || getShapeDefaultLabel(shape, index) })));
      setProjectName(result.name || file.name.replace(/\.svg$/i, ""));
      clearSelection();
      setDraft(null);
      setDragInfo(null);
      setShowObjectsPanel(true);
    } catch (error) { alert(error?.message || "Import SVG súboru zlyhal."); }
  }

  return { projectName, setProjectName, projectNameModal, setProjectNameModal, projectNameDraft,
    setProjectNameDraft, handleExportPng, handleExportSvg, confirmProjectNameModal, handleImportSvg };
}
