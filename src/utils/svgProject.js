import { NS, DEFAULT_NAME, number, clean, escapeXml, attr, pointText, displayName, uniqId } from "./svgUtils";

export { parseProjectSvg } from "./svgImport";

const PAD = 32;

function rectOf(shape) {
  if (["rect", "ellipse"].includes(shape.type)) {
    const x = number(shape.x), y = number(shape.y);
    const w = number(shape.w), h = number(shape.h);

    return { x: Math.min(x, x + w), y: Math.min(y, y + h), w: Math.abs(w), h: Math.abs(h) };
  }

  if (shape.type === "text") {
    const size = Math.max(number(shape.fontSize, 32), 8);

    return {
      x: number(shape.x),
      y: number(shape.y) - size,
      w: Math.max(1, clean(shape.text).length * size * 0.75),
      h: size * 1.3
    };
  }

  const points = Array.isArray(shape.points) ? shape.points : [];

  if (!points.length) return { x: 0, y: 0, w: 1, h: 1 };

  const xs = points.map((p) => number(p.x));
  const ys = points.map((p) => number(p.y));
  const x = Math.min(...xs), y = Math.min(...ys);

  return { x, y, w: Math.max(1, Math.max(...xs) - x), h: Math.max(1, Math.max(...ys) - y) };
}

function rotatedBounds(shape) {
  const r = rectOf(shape);
  const angle = number(shape.rotation) * Math.PI / 180;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const cos = Math.cos(angle), sin = Math.sin(angle);

  const pts = [
    [r.x, r.y], [r.x + r.w, r.y],
    [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]
  ];

  const xs = pts.map(([x, y]) => cx + (x - cx) * cos - (y - cy) * sin);
  const ys = pts.map(([x, y]) => cy + (x - cx) * sin + (y - cy) * cos);
  const extra = Math.max(1, number(shape.strokeWidth, 1)) / 2 + 2;

  return {
    x: Math.min(...xs) - extra,
    y: Math.min(...ys) - extra,
    x2: Math.max(...xs) + extra,
    y2: Math.max(...ys) + extra
  };
}

function getDocumentBounds(shapes) {
  const visible = shapes.filter((shape) => shape && shape.visible !== false);

  if (!visible.length) return { x: 0, y: 0, width: 1200, height: 800 };

  const boxes = visible.map(rotatedBounds);
  const x = Math.floor(Math.min(...boxes.map((b) => b.x)) - PAD);
  const y = Math.floor(Math.min(...boxes.map((b) => b.y)) - PAD);

  return {
    x, y,
    width: Math.max(1, Math.ceil(Math.max(...boxes.map((b) => b.x2)) + PAD - x)),
    height: Math.max(1, Math.ceil(Math.max(...boxes.map((b) => b.y2)) + PAD - y))
  };
}

function closedPen(shape) {
  const points = shape.points || [];

  if (points.length < 3) return false;

  const first = points[0], last = points.at(-1);

  return Math.hypot(number(first.x) - number(last.x), number(first.y) - number(last.y)) <= 20;
}

function penPath(points, closed) {
  if (!points?.length) return "";

  const first = points[0];

  if (points.length === 1) {
    return `M ${number(first.x)} ${number(first.y)} L ${number(first.x) + 0.01} ${number(first.y) + 0.01}`;
  }

  let d = `M ${number(first.x)} ${number(first.y)}`;

  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];

    d += ` Q ${number(a.x)} ${number(a.y)} ${(number(a.x) + number(b.x)) / 2} ${(number(a.y) + number(b.y)) / 2}`;
  }

  const last = points.at(-1);
  d += ` L ${number(last.x)} ${number(last.y)}`;

  return closed ? `${d} Z` : d;
}

function elementForShape(shape) {
  const isText = shape.type === "text";
  const closed = shape.type === "pen" && closedPen(shape);
  const fill = shape.fill || "none";
  const stroke = shape.stroke || "none";
  const strokeWidth = Math.max(1, number(shape.strokeWidth, 1));

  const exportFill = shape.type === "pen" && !closed
    ? "none"
    : isText && fill === "none"
      ? shape.stroke || "#1f2937"
      : fill;

  const base = [
    attr("data-ve-type", shape.type),
    attr("data-ve-id", shape.id || uniqId()),
    attr("data-ve-name", shape.name || ""),
    ...(shape.groupId ? [attr("data-ve-group", shape.groupId)] : []),
    ...(shape.visible === false ? [attr("visibility", "hidden")] : []),
    attr("stroke", isText ? "none" : stroke),
    attr("stroke-width", isText ? 0 : strokeWidth),
    attr("fill", exportFill),
    attr("data-ve-fill", fill),
    attr("stroke-linecap", "round"),
    attr("stroke-linejoin", "round")
  ];

  const r = rectOf(shape);
  const rotation = number(shape.rotation);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const flipX = isText && shape.flipX ? -1 : 1;
  const flipY = isText && shape.flipY ? -1 : 1;

  if (flipX !== 1 || flipY !== 1) {
    base.push(attr("transform", `translate(${cx} ${cy}) rotate(${rotation}) scale(${flipX} ${flipY}) translate(${-cx} ${-cy})`));
  } else if (rotation) {
    base.push(attr("transform", `rotate(${rotation} ${cx} ${cy})`));
  }

  if (isText) {
    base.push(attr("data-ve-stroke", stroke));
    base.push(attr("data-ve-stroke-width", strokeWidth));

    if (shape.flipX) base.push(attr("data-ve-flip-x", "true"));
    if (shape.flipY) base.push(attr("data-ve-flip-y", "true"));
  }

  const common = base.join("");

  if (shape.type === "rect") {
    return `<rect${common}${attr("x", r.x)}${attr("y", r.y)}${attr("width", r.w)}${attr("height", r.h)}/>`;
  }

  if (shape.type === "ellipse") {
    return `<ellipse${common}${attr("cx", number(shape.x) + number(shape.w) / 2)}${attr("cy", number(shape.y) + number(shape.h) / 2)}${attr("rx", Math.abs(number(shape.w) / 2))}${attr("ry", Math.abs(number(shape.h) / 2))}/>`;
  }

  if (shape.type === "triangle" || shape.type === "quad") {
    return `<polygon${common}${attr("points", pointText(shape.points))}/>`;
  }

  if (shape.type === "line") {
    if (!shape.points || shape.points.length < 2) return "";

    const [a, b] = shape.points;

    return `<line${common}${attr("x1", number(a.x))}${attr("y1", number(a.y))}${attr("x2", number(b.x))}${attr("y2", number(b.y))}/>`;
  }

  if (shape.type === "pen") {
    return `<path${common}${attr("d", penPath(shape.points, closed))}${attr("data-ve-points", pointText(shape.points))}/>`;
  }

  if (isText) {
    const size = Math.max(8, number(shape.fontSize, 32));

    return `<text${common}${attr("x", number(shape.x))}${attr("y", number(shape.y))}${attr("font-size", size)}${attr("font-family", shape.fontFamily || "Arial")}${attr("font-weight", "700")}>${escapeXml(shape.text)}</text>`;
  }

  return "";
}

export function serializeProjectSvg({ shapes = [], projectName = DEFAULT_NAME }) {
  if (!Array.isArray(shapes)) throw new Error("Neplatné objekty projektu.");

  const bounds = getDocumentBounds(shapes);
  let activeGroup = null;
  const parts = [];

  for (const shape of shapes) {
    const item = elementForShape(shape);

    if (!item) continue;

    const nextGroup = shape.groupId || null;

    if (nextGroup !== activeGroup) {
      if (activeGroup) parts.push("</g>");
      if (nextGroup) parts.push(`<g${attr("data-ve-group", nextGroup)}>`);

      activeGroup = nextGroup;
    }

    parts.push(item);
  }

  if (activeGroup) parts.push("</g>");

  const content = parts.join("\n  ");

  return `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="${NS}" xmlns:ve="https://vector-editor.local/metadata" version="1.1"` +
    `${attr("width", bounds.width)}${attr("height", bounds.height)}` +
    `${attr("viewBox", `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`)}` +
    `${attr("data-ve-version", "1")}${attr("data-ve-project-name", projectName)}>` +
    `\n  <title>${escapeXml(projectName)}</title>\n  ${content}\n</svg>\n`;
}

export function exportSvg({ shapes = [], projectName = DEFAULT_NAME }) {
  const svg = serializeProjectSvg({ shapes, projectName });
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  const link = document.createElement("a");

  link.href = url;
  link.download = `${displayName(projectName)}.svg`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 30000);
}