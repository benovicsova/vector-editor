import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PaintBucket, Minus, Ban, Palette, Pipette } from "lucide-react";
import { COLOR_PALETTE } from "../constants";
import { ToolbarGroup } from "./ToolbarControls";

const DEFAULT_COLORS = ["#855cd6", "#1f2937", "#ef4444", "#22c55e", "#3b82f6"];
const COLOR_MENU_WIDTH = 300;
const COLOR_MENU_HEIGHT = 104;
const WINDOW_PADDING = 10;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

function normalizeColors(colors = []) {
  const source = Array.isArray(colors) && colors.length ? colors : DEFAULT_COLORS;
  return [...new Set([...source, ...COLOR_PALETTE, ...DEFAULT_COLORS])]
    .filter((color) => color && color !== "none").slice(0, 5);
}

function getMenuPosition(button) {
  const rect = button.closest(".color-tools")?.getBoundingClientRect() ?? button.getBoundingClientRect();
  const maxLeft = Math.max(WINDOW_PADDING, window.innerWidth - COLOR_MENU_WIDTH - WINDOW_PADDING);
  const maxTop = Math.max(WINDOW_PADDING, window.innerHeight - COLOR_MENU_HEIGHT - WINDOW_PADDING);
  const top = rect.bottom + 8 > maxTop ? rect.top - COLOR_MENU_HEIGHT - 8 : rect.bottom + 8;
  return { left: clamp(rect.left, WINDOW_PADDING, maxLeft), top: clamp(top, WINDOW_PADDING, maxTop) };
}

export default function ToolbarColorTools({ fill, setFill, stroke, setStroke, strokeWidth, setStrokeWidth,
  recentColors = COLOR_PALETTE, eyedropperTarget, onStartEyedropper }) {
  const [draftFill, setDraftFill] = useState(fill === "none" ? "#ffffff" : fill);
  const [draftStroke, setDraftStroke] = useState(stroke === "none" ? "#1f2937" : stroke);
  const [customFill, setCustomFill] = useState(draftFill);
  const [customStroke, setCustomStroke] = useState(draftStroke);
  const [openColorMenu, setOpenColorMenu] = useState(null);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0 });
  const fillButtonRef = useRef(null), strokeButtonRef = useRef(null), menuRef = useRef(null);
  const menuColors = useMemo(() => normalizeColors(recentColors), [recentColors]);

  useEffect(() => {
    setDraftFill(fill === "none" ? "#ffffff" : fill);
    if (fill !== "none") setCustomFill(fill);
  }, [fill]);

  useEffect(() => {
    setDraftStroke(stroke === "none" ? "#1f2937" : stroke);
    if (stroke !== "none") setCustomStroke(stroke);
  }, [stroke]);

  useEffect(() => {
    function handlePointerDown(event) {
      if (menuRef.current?.contains(event.target) || fillButtonRef.current?.contains(event.target) ||
          strokeButtonRef.current?.contains(event.target)) return;
      setOpenColorMenu(null);
    }
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setOpenColorMenu(null);
        onStartEyedropper?.(null);
      }
    }
    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onStartEyedropper]);

  useEffect(() => {
    if (!openColorMenu) return;
    function repositionMenu() {
      const button = (openColorMenu === "fill" ? fillButtonRef : strokeButtonRef).current;
      if (button) setMenuPosition(getMenuPosition(button));
    }
    window.addEventListener("resize", repositionMenu);
    window.addEventListener("scroll", repositionMenu, true);
    return () => {
      window.removeEventListener("resize", repositionMenu);
      window.removeEventListener("scroll", repositionMenu, true);
    };
  }, [openColorMenu]);

  function openMenu(type, event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuPosition(getMenuPosition(event.currentTarget));
    setOpenColorMenu(type);
    if (type === "fill") setCustomFill(draftFill);
    else setCustomStroke(draftStroke);
  }

  function commitColor(type, color, options = {}) {
    if (!color) return;
    const remember = options.remember !== false;
    if (type === "fill") {
      setDraftFill(color === "none" ? "#ffffff" : color);
      if (color !== "none") setCustomFill(color);
      setFill(color, { remember });
    } else {
      setDraftStroke(color === "none" ? "#1f2937" : color);
      if (color !== "none") setCustomStroke(color);
      setStroke(color, { remember });
    }
  }

  const customColorValue = openColorMenu === "stroke" ? customStroke : customFill;
  const portalTarget = openColorMenu && fillButtonRef.current?.closest(".scratch-topbar")?.parentElement;

  return (
    <>
      <ToolbarGroup title="Farby" className="color-tools">
        <button ref={fillButtonRef} className={openColorMenu === "fill" ? "color-menu-button active" : "color-menu-button"}
          style={{ width: "auto", minWidth: 48, flexShrink: 0 }} type="button" title="Farba výplne" onClick={(event) => openMenu("fill", event)}>
          <PaintBucket size={16} style={{ flexShrink: 0 }} />
          <span className="toolbar-color-preview" style={{ background: fill === "none" ? "#ffffff" : fill, flexShrink: 0 }} />
        </button>
        <button className={fill === "none" ? "icon-button active" : "icon-button"} type="button" title="Bez výplne"
          onClick={() => commitColor("fill", fill === "none" ? customFill || DEFAULT_COLORS[0] : "none", { remember: false })}>
          <span className="no-fill-preview" />
        </button>
        <button ref={strokeButtonRef} className={openColorMenu === "stroke" ? "color-menu-button active" : "color-menu-button"}
          style={{ width: "auto", minWidth: 48, flexShrink: 0 }} type="button" title="Farba obrysu / čiary" onClick={(event) => openMenu("stroke", event)}>
          <Minus size={16} strokeWidth={3} style={{ flexShrink: 0 }} />
          <span className="toolbar-color-preview" style={{ background: stroke === "none" ? "#ffffff" : stroke, flexShrink: 0 }} />
        </button>
        <button className={stroke === "none" ? "icon-button active" : "icon-button"} type="button" title="Bez obrysu"
          onClick={() => commitColor("stroke", stroke === "none" ? customStroke || "#1f2937" : "none", { remember: false })}>
          <Ban />
        </button>
        <input className="stroke-width" type="number" min="1" max="30" value={strokeWidth}
          onChange={(event) => setStrokeWidth(Number(event.target.value))} title="Hrúbka čiary" />
      </ToolbarGroup>
      {portalTarget && createPortal(
        <div ref={menuRef} className="floating-color-menu" style={{ top: menuPosition.top, left: menuPosition.left }}
          onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
          <div className="floating-color-title">{openColorMenu === "fill" ? "Výplň" : "Obrys / čiara"}</div>
          <div className="floating-color-content">
            <div className="floating-color-grid">
              {menuColors.map((color) => (
                <button key={`${openColorMenu}-${color}`} className="floating-color-dot" type="button"
                  style={{ background: color }} title={color} onClick={(event) => {
                    event.preventDefault(); event.stopPropagation(); commitColor(openColorMenu, color);
                  }} />
              ))}
            </div>
            <div className="floating-color-tools">
              <label className="floating-color-native" title="Vybrať novú farbu">
                <Palette size={16} />
                <input type="color" value={customColorValue} onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()} onChange={(event) => commitColor(openColorMenu, event.target.value, { remember: false })}
                  onBlur={(event) => commitColor(openColorMenu, event.target.value)}
                  onMouseUp={(event) => commitColor(openColorMenu, event.currentTarget.value)} />
              </label>
              <button className={eyedropperTarget === openColorMenu ? "floating-color-eyedropper active" : "floating-color-eyedropper"}
                type="button" title="Kvapkadlo" onClick={(event) => {
                  event.preventDefault(); event.stopPropagation(); onStartEyedropper?.(openColorMenu);
                }}><Pipette size={16} /></button>
            </div>
          </div>
        </div>, portalTarget)}
    </>
  );
}
