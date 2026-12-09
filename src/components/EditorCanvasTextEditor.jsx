import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FONT_OPTIONS } from "../utils/editorCanvasGeometry";

export default function EditorCanvasTextEditor({ textEditor, setTextEditor, fill, stroke, onConfirm, onCancel }) {
  const inputRef = useRef(null);
  const editorRef = useRef(null);
  const [viewport, setViewport] = useState({ scale: 1, left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity });
  const isOpen = Boolean(textEditor);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const svg = editorRef.current?.ownerSVGElement;
    if (!svg) return;
    function updateScale() {
      const matrix = svg.getScreenCTM();
      const next = matrix ? Math.hypot(matrix.a, matrix.b) : 1;
      if (!matrix || !Number.isFinite(next) || next <= 0) return;
      const rect = svg.getBoundingClientRect();
      const bounds = {
        scale: next,
        left: (rect.left + 6 - matrix.e) / next,
        top: (rect.top + 6 - matrix.f) / next,
        right: (rect.right - 6 - matrix.e) / next,
        bottom: (rect.bottom - 6 - matrix.f) / next
      };
      setViewport((prev) => Object.keys(bounds).every((key) => prev[key] === bounds[key]) ? prev : bounds);
    }
    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(svg);
    const attributes = new MutationObserver(updateScale);
    attributes.observe(svg, { attributes: true, attributeFilter: ["viewBox"] });
    window.addEventListener("resize", updateScale);
    return () => {
      observer.disconnect(); attributes.disconnect(); window.removeEventListener("resize", updateScale);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [isOpen, textEditor?.shapeId, textEditor?.mode]);

  if (!textEditor) return null;
  const fontSize = Math.max(8, Math.min(400, Number(textEditor.fontSize) || 32));
  const previewSize = Math.max(16, Math.min(48, fontSize));
  const { scale, left, top, right, bottom } = viewport;
  const width = Math.min(360, Math.max(220, (right - left) * scale));
  const height = previewSize + 135;
  const x = Math.max(left, Math.min(textEditor.x, right - width / scale));
  const preferredY = textEditor.y - (previewSize + 90) / scale;
  const y = Math.max(top, Math.min(preferredY, bottom - height / scale));
  const color = fill && fill !== "none" ? fill : stroke && stroke !== "none" ? stroke : "#1f2937";
  const updateProperty = (property, value) => setTextEditor((prev) => prev ? { ...prev, [property]: value } : prev);
  const stopPropagation = (event) => event.stopPropagation();

  function handleKeyDown(event) {
    event.stopPropagation();
    if (event.key === "Enter") { event.preventDefault(); onConfirm(); }
    if (event.key === "Escape") { event.preventDefault(); onCancel(); }
  }

  return (
    <foreignObject ref={editorRef} x={x} y={y}
      width={width / scale} height={height / scale} onPointerDown={stopPropagation}
      onPointerMove={stopPropagation} onPointerUp={stopPropagation} onDoubleClick={stopPropagation} onClick={stopPropagation}>
      <div className="svg-text-editor" xmlns="http://www.w3.org/1999/xhtml"
        style={{ width, transform: `scale(${1 / scale})`, transformOrigin: "top left" }}>
        <div className="text-editor-row">
          <input ref={inputRef} className="svg-text-input" type="text" placeholder="Napíš text"
            value={textEditor.text} onChange={(event) => updateProperty("text", event.target.value)}
            onKeyDown={handleKeyDown} style={{ fontFamily: textEditor.fontFamily || "Arial", fontSize: previewSize, color }} />
        </div>
        <div className="text-editor-row">
          <select className="svg-text-select" value={textEditor.fontFamily || "Arial"}
            onChange={(event) => updateProperty("fontFamily", event.target.value)} onKeyDown={handleKeyDown}>
            {FONT_OPTIONS.map((font) => <option key={font} value={font}>{font}</option>)}
          </select>
          <input className="svg-text-size" type="number" min="8" max="400" step="1" title="Veľkosť písma"
            value={textEditor.fontSize ?? 32} onChange={(event) => updateProperty("fontSize", event.target.value)}
            onBlur={() => updateProperty("fontSize", fontSize)} onKeyDown={handleKeyDown} />
        </div>
        <div className="text-editor-row">
          <button type="button" className="svg-text-confirm" onClick={onConfirm}>Potvrdiť</button>
          <button type="button" className="svg-text-cancel" onClick={onCancel}>Zrušiť</button>
        </div>
      </div>
    </foreignObject>
  );
}
