const DEFAULT_PROJECT_NAME = "projekt";
const EXPORT_PADDING = 40;

function safeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalizeColor(value, fallback = "#1f2937") {
  return !value || value === "none" ? fallback : value;
}

function getSafeFileName(name) {
  return String(name || "")
    .trim()
    .replace(/[<>:"/\\|?*]+/g, "-")
    .replace(/\s+/g, "-") || DEFAULT_PROJECT_NAME;
}

export function pointsToPath(points, closed = false) {
  if (!points || points.length === 0) return "";

  let path = `M ${points[0].x} ${points[0].y}`;

  if (points.length === 1) return path;

  for (let i = 1; i < points.length - 1; i++) {
    const current = points[i];
    const next = points[i + 1];
    const midX = (current.x + next.x) / 2;
    const midY = (current.y + next.y) / 2;

    path += ` Q ${current.x} ${current.y} ${midX} ${midY}`;
  }

  const last = points[points.length - 1];
  path += ` L ${last.x} ${last.y}`;

  return closed ? `${path} Z` : path;
}

function drawPointsToCanvasPath(context, points, closed = false) {
  if (!points || points.length === 0) return;

  context.beginPath();
  context.moveTo(points[0].x, points[0].y);

  if (points.length === 1) {
    context.lineTo(points[0].x + 0.01, points[0].y + 0.01);
  } else {
    for (let i = 1; i < points.length - 1; i++) {
      const current = points[i];
      const next = points[i + 1];
      const midX = (current.x + next.x) / 2;
      const midY = (current.y + next.y) / 2;

      context.quadraticCurveTo(current.x, current.y, midX, midY);
    }

    const last = points[points.length - 1];
    context.lineTo(last.x, last.y);
  }

  if (closed) context.closePath();
}

function isClosedPen(shape) {
  if (shape.type !== "pen" || !Array.isArray(shape.points) || shape.points.length < 3) {
    return false;
  }

  const first = shape.points[0];
  const last = shape.points[shape.points.length - 1];

  if (!first || !last) return false;

  return Math.hypot(first.x - last.x, first.y - last.y) <= 20;
}

function getTextBounds(shape) {
  const text = String(shape.text || "");
  const fontSize = Math.max(safeNumber(shape.fontSize, 32), 8);

  return {
    x: safeNumber(shape.x),
    y: safeNumber(shape.y) - fontSize,
    width: Math.max(text.length * fontSize * 0.6, fontSize),
    height: fontSize * 1.4
  };
}

function getPointsBounds(points = []) {
  if (!points.length) return { x: 0, y: 0, width: 1, height: 1 };

  const xs = points.map((point) => safeNumber(point.x));
  const ys = points.map((point) => safeNumber(point.y));

  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);

  return {
    x: minX,
    y: minY,
    width: Math.max(maxX - minX, 1),
    height: Math.max(maxY - minY, 1)
  };
}

function getShapeBounds(shape) {
  if (!shape) return { x: 0, y: 0, width: 1, height: 1 };

  if (shape.type === "rect" || shape.type === "ellipse") {
    const x1 = safeNumber(shape.x);
    const y1 = safeNumber(shape.y);
    const x2 = x1 + safeNumber(shape.w);
    const y2 = y1 + safeNumber(shape.h);

    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.max(Math.abs(x2 - x1), 1),
      height: Math.max(Math.abs(y2 - y1), 1)
    };
  }

  if (["triangle", "quad", "pen", "line"].includes(shape.type)) {
    return getPointsBounds(shape.points || []);
  }

  if (shape.type === "text") return getTextBounds(shape);

  return { x: 0, y: 0, width: 1, height: 1 };
}

function getShapeCenter(shape) {
  const bounds = getShapeBounds(shape);

  return {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2
  };
}

function withRotation(context, shape, draw) {
  const rotation = safeNumber(shape.rotation);
  const flipX = shape.type === "text" && shape.flipX ? -1 : 1;
  const flipY = shape.type === "text" && shape.flipY ? -1 : 1;

  if (!rotation && flipX === 1 && flipY === 1) {
    draw();
    return;
  }

  const center = getShapeCenter(shape);

  context.save();
  context.translate(center.x, center.y);
  context.rotate((rotation * Math.PI) / 180);
  context.scale(flipX, flipY);
  context.translate(-center.x, -center.y);
  draw();
  context.restore();
}

function setupStrokeAndFill(context, shape) {
  const stroke = shape.stroke || "#1f2937";
  const fill = shape.fill || "none";
  const strokeWidth = Math.max(safeNumber(shape.strokeWidth, 1), 1);

  context.lineWidth = strokeWidth;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.strokeStyle = stroke === "none" ? "transparent" : stroke;
  context.fillStyle = fill === "none" ? "transparent" : fill;

  return { stroke, fill };
}

function getVisibleShapes(shapes = []) {
  return shapes.filter((shape) => shape && shape.visible !== false);
}

function getExportBounds(visibleShapes) {
  if (visibleShapes.length === 0) {
    return { x: 0, y: 0, width: 1200, height: 800 };
  }

  const boxes = visibleShapes.map(getShapeBounds);

  const minX = Math.min(...boxes.map((box) => box.x));
  const minY = Math.min(...boxes.map((box) => box.y));
  const maxX = Math.max(...boxes.map((box) => box.x + box.width));
  const maxY = Math.max(...boxes.map((box) => box.y + box.height));

  return {
    x: minX - EXPORT_PADDING,
    y: minY - EXPORT_PADDING,
    width: Math.max(maxX - minX + EXPORT_PADDING * 2, 1),
    height: Math.max(maxY - minY + EXPORT_PADDING * 2, 1)
  };
}

function drawShape(context, shape) {
  if (!shape || shape.visible === false) return;

  withRotation(context, shape, () => {
    const { stroke, fill } = setupStrokeAndFill(context, shape);

    if (shape.type === "rect") {
      const x = Math.min(shape.x, shape.x + shape.w);
      const y = Math.min(shape.y, shape.y + shape.h);

      context.beginPath();
      context.rect(x, y, Math.abs(shape.w), Math.abs(shape.h));
    } else if (shape.type === "ellipse") {
      const cx = safeNumber(shape.x) + safeNumber(shape.w) / 2;
      const cy = safeNumber(shape.y) + safeNumber(shape.h) / 2;
      const rx = Math.max(Math.abs(safeNumber(shape.w) / 2), 0.1);
      const ry = Math.max(Math.abs(safeNumber(shape.h) / 2), 0.1);

      context.beginPath();
      context.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    } else if (shape.type === "triangle" || shape.type === "quad") {
      if (!Array.isArray(shape.points) || shape.points.length === 0) return;

      context.beginPath();
      context.moveTo(shape.points[0].x, shape.points[0].y);

      for (let i = 1; i < shape.points.length; i++) {
        context.lineTo(shape.points[i].x, shape.points[i].y);
      }

      context.closePath();
    } else if (shape.type === "line") {
      if (!Array.isArray(shape.points) || shape.points.length < 2) return;

      context.beginPath();
      context.moveTo(shape.points[0].x, shape.points[0].y);
      context.lineTo(shape.points[1].x, shape.points[1].y);

      if (stroke !== "none") context.stroke();
      return;
    } else if (shape.type === "pen") {
      if (!Array.isArray(shape.points) || shape.points.length === 0) return;

      const closed = isClosedPen(shape);

      drawPointsToCanvasPath(context, shape.points, closed);

      if (closed && fill !== "none") context.fill();
      if (stroke !== "none") context.stroke();
      return;
    } else if (shape.type === "text") {
      const text = String(shape.text || "");

      if (!text) return;

      const fontSize = Math.max(safeNumber(shape.fontSize, 32), 8);
      const fontFamily = shape.fontFamily || "Arial";

      context.fillStyle = fill !== "none" ? fill : normalizeColor(shape.stroke);
      context.font = `${fontSize}px ${fontFamily}`;
      context.textBaseline = "alphabetic";
      context.fillText(text, safeNumber(shape.x), safeNumber(shape.y));
      return;
    } else {
      return;
    }

    if (fill !== "none") context.fill();
    if (stroke !== "none") context.stroke();
  });
}

function forceOpaqueWhiteBackground(canvas) {
  const output = document.createElement("canvas");

  output.width = canvas.width;
  output.height = canvas.height;

  const ctx = output.getContext("2d", { alpha: false });

  if (!ctx) return canvas;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, output.width, output.height);
  ctx.drawImage(canvas, 0, 0);

  return output;
}

function triggerBlobDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = fileName;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 120000);
}

export function exportProjectAsPng({ shapes = [], projectName = DEFAULT_PROJECT_NAME }) {
  try {
    const visible = getVisibleShapes(shapes);
    const bounds = getExportBounds(visible);

    const width = Math.max(1, Math.ceil(bounds.width));
    const height = Math.max(1, Math.ceil(bounds.height));

    const canvas = document.createElement("canvas");

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d", { alpha: true });

    if (!ctx) throw new Error("Nepodarilo sa vytvoriť plátno pre PNG.");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(-bounds.x, -bounds.y);
    visible.forEach((shape) => drawShape(ctx, shape));
    ctx.restore();

    const output = forceOpaqueWhiteBackground(canvas);
    const fileName = `${getSafeFileName(projectName)}.png`;

    output.toBlob((blob) => {
      if (!blob) {
        alert("PNG export zlyhal.");
        return;
      }

      triggerBlobDownload(blob, fileName);
    }, "image/png");
  } catch {
    alert("PNG export zlyhal.");
  }
}

export const exportPng = exportProjectAsPng;