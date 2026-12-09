import { NS, number, clean, uniqId } from "./svgUtils";

const TYPE_TAGS = new Set([
  "rect", "ellipse", "circle", "line", "polygon", "polyline", "path", "text"
]);

const CONTAINER_TAGS = new Set(["svg", "g", "a", "switch"]);
const IGNORED_TAGS = new Set(["title", "desc", "defs", "metadata", "style"]);

function parsePoints(text) {
  const nums = (clean(text).match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi) || []).map(Number);

  if (nums.length % 2 !== 0) {
    throw new Error("Neplatné súradnice bodov v SVG.");
  }

  const points = [];

  for (let i = 0; i < nums.length; i += 2) {
    points.push({ x: nums[i], y: nums[i + 1] });
  }

  return points;
}

function styleValue(node, key, fallback) {
  const direct = node.getAttribute(key);

  if (direct != null) return direct;

  const declaration = clean(node.getAttribute("style"))
    .split(";").map((item) => item.trim().split(":"));

  const match = declaration.find(([k]) => k?.trim() === key);

  return match ? match.slice(1).join(":").trim() : fallback;
}

function parseRotation(node) {
  const val = clean(node.getAttribute("transform"));

  if (!val) return 0;

  const m = /^\s*rotate\(\s*([-+\d.eE]+)(?:[\s,]+[-+\d.eE]+[\s,]+[-+\d.eE]+)?\s*\)\s*$/.exec(val);

  if (m) return number(m[1]);

  if (node.hasAttribute("data-ve-flip-x") || node.hasAttribute("data-ve-flip-y")) {
    const rotated = val.match(/\brotate\(\s*([-+\d.eE]+)\s*\)/);
    return rotated ? number(rotated[1]) : 0;
  }

  throw new Error("SVG obsahuje nepodporovanú transformáciu. Použi SVG uložené z editora.");
}

function parsePathPoints(node) {
  if (node.hasAttribute("data-ve-points")) {
    return parsePoints(node.getAttribute("data-ve-points"));
  }

  const d = node.getAttribute("d");

  if (!d) return [];

  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", d);

  const length = path.getTotalLength();

  if (!Number.isFinite(length)) {
    throw new Error("Krivku z SVG sa nepodarilo načítať.");
  }

  const steps = Math.max(2, Math.min(400, Math.ceil(length / 4)));
  const points = [];

  for (let i = 0; i <= steps; i++) {
    const point = path.getPointAtLength(length * i / steps);
    points.push({ x: point.x, y: point.y });
  }

  return points;
}

function parseShape(node, inherited = {}) {
  const tag = node.localName.toLowerCase();
  const storedType = node.getAttribute("data-ve-type");

  const type = storedType || ({
    polygon: "quad", polyline: "pen", path: "pen", circle: "ellipse"
  }[tag] || tag);

  if (!["rect", "ellipse", "triangle", "quad", "line", "pen", "text"].includes(type)) {
    throw new Error(`Nepodporovaný objekt SVG: ${tag}`);
  }

  const defaultFill = ["line", "path", "polyline"].includes(tag) ? "none" : "#000000";
  const fill = styleValue(node, "fill", inherited.fill ?? defaultFill);
  const stroke = styleValue(node, "stroke", inherited.stroke ?? "none");
  const strokeWidth = number(styleValue(node, "stroke-width", inherited.strokeWidth ?? 1), 1);

  const shape = {
    id: node.getAttribute("data-ve-id") || uniqId(),
    type,
    name: node.getAttribute("data-ve-name") || "",
    visible: styleValue(node, "visibility", inherited.visibility ?? "visible") !== "hidden" &&
      styleValue(node, "display", inherited.display ?? "inline") !== "none",
    fill: node.getAttribute("data-ve-fill") ?? fill,
    stroke,
    strokeWidth: Math.max(1, strokeWidth),
    rotation: parseRotation(node)
  };

  const groupId = node.getAttribute("data-ve-group") || inherited.groupId;

  if (groupId) shape.groupId = groupId;

  if (tag === "rect") {
    Object.assign(shape, {
      x: number(node.getAttribute("x")),
      y: number(node.getAttribute("y")),
      w: number(node.getAttribute("width")),
      h: number(node.getAttribute("height"))
    });
  }

  if (tag === "ellipse" || tag === "circle") {
    const cx = number(node.getAttribute("cx"));
    const cy = number(node.getAttribute("cy"));
    const rx = number(node.getAttribute(tag === "circle" ? "r" : "rx"));
    const ry = tag === "circle" ? rx : number(node.getAttribute("ry"));

    Object.assign(shape, {
      x: cx - rx, y: cy - ry,
      w: rx * 2, h: ry * 2
    });
  }

  if (tag === "line") {
    shape.points = [
      { x: number(node.getAttribute("x1")), y: number(node.getAttribute("y1")) },
      { x: number(node.getAttribute("x2")), y: number(node.getAttribute("y2")) }
    ];
  }

  if (tag === "polygon" || tag === "polyline") {
    shape.points = parsePoints(node.getAttribute("points"));

    if (tag === "polygon" && !storedType) {
      shape.type = shape.points.length === 3 ? "triangle"
        : shape.points.length === 4 ? "quad" : "pen";

      if (shape.type === "pen" && shape.points.length) {
        shape.points.push({ ...shape.points[0] });
      }
    }

    if (tag === "polyline") shape.type = "pen";
  }

  if (tag === "path") {
    shape.points = parsePathPoints(node);

    if (!storedType && /[zZ]\s*$/.test(node.getAttribute("d") || "") && shape.points.length > 2) {
      shape.points.push({ ...shape.points[0] });
    }
  }

  if (tag === "text") {
    shape.stroke = node.getAttribute("data-ve-stroke") ?? stroke;
    shape.strokeWidth = number(node.getAttribute("data-ve-stroke-width"), shape.strokeWidth);
    shape.flipX = node.getAttribute("data-ve-flip-x") === "true";
    shape.flipY = node.getAttribute("data-ve-flip-y") === "true";

    Object.assign(shape, {
      x: number(node.getAttribute("x")),
      y: number(node.getAttribute("y")),
      fontSize: Math.max(8, number(styleValue(node, "font-size", 32), 32)),
      fontFamily: styleValue(node, "font-family", "Arial"),
      text: node.textContent || ""
    });
  }

  return shape;
}

export function parseProjectSvg(xmlText) {
  if (typeof xmlText !== "string" || xmlText.length > 8_000_000) {
    throw new Error("SVG súbor je príliš veľký alebo neplatný.");
  }

  const xml = new DOMParser().parseFromString(xmlText, "image/svg+xml");

  if (xml.querySelector("parsererror") || xml.documentElement?.localName?.toLowerCase() !== "svg") {
    throw new Error("Súbor nie je platný SVG dokument.");
  }

  const root = xml.documentElement;
  const results = [];
  const unsupported = new Set();
  const seenIds = new Set();
  const ownFormat = root.hasAttribute("data-ve-version");

  function scan(node, inherited = {}) {
    for (const child of Array.from(node.children)) {
      const tag = child.localName.toLowerCase();

      if (IGNORED_TAGS.has(tag)) {
        if (!ownFormat && (tag === "style" || tag === "defs")) {
          unsupported.add(`${tag} (externé štýly/definície)`);
        }

        continue;
      }

      if (CONTAINER_TAGS.has(tag)) {
        const transform = child.getAttribute("transform");

        if (transform) {
          unsupported.add(`transformácia skupiny: ${transform}`);
          continue;
        }

        const groupId = child.getAttribute("data-ve-group") ||
          (tag === "g" ? inherited.groupId || `svg-group-${uniqId()}` : inherited.groupId);

        scan(child, {
          ...inherited,
          groupId,
          fill: styleValue(child, "fill", inherited.fill),
          stroke: styleValue(child, "stroke", inherited.stroke),
          strokeWidth: styleValue(child, "stroke-width", inherited.strokeWidth),
          visibility: styleValue(child, "visibility", inherited.visibility),
          display: styleValue(child, "display", inherited.display)
        });
      } else if (TYPE_TAGS.has(tag)) {
        try {
          if (!ownFormat && ["filter", "mask", "clip-path", "opacity"].some((name) => child.hasAttribute(name))) {
            throw new Error(`Nepodporovaný efekt prvku: ${tag}`);
          }

          if (!ownFormat && ["fill", "stroke"].some((name) => /url\s*\(/i.test(styleValue(child, name, "")))) {
            throw new Error(`Nepodporovaná farebná definícia prvku: ${tag}`);
          }

          const shape = parseShape(child, inherited);

          if (seenIds.has(shape.id)) shape.id = uniqId();

          seenIds.add(shape.id);
          results.push(shape);
        } catch (error) {
          unsupported.add(error.message);
        }
      } else {
        unsupported.add(tag);
      }
    }
  }

  scan(root);

  if (!results.length && unsupported.size) {
    throw new Error(`SVG nie je možné upravovať: ${Array.from(unsupported).slice(0, 3).join(", ")}`);
  }

  if (!results.length) {
    throw new Error("SVG neobsahuje podporované objekty.");
  }

  if (ownFormat && unsupported.size) {
    throw new Error(`Projekt sa nepodarilo úplne načítať: ${Array.from(unsupported).join(", ")}`);
  }

  return {
    shapes: results,
    name: root.getAttribute("data-ve-project-name") ||
      root.querySelector(":scope > title")?.textContent || "",
    warnings: Array.from(unsupported),
    nativeProject: ownFormat
  };
}