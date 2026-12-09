import { CANVAS_WIDTH, CANVAS_HEIGHT } from "../constants";
import { pointsToPath } from "./exportProject";

function shapeToSvg(shape) {
  const style = `fill="${shape.fill}" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}"`;
  const rounded = 'stroke-linejoin="round" stroke-linecap="round"';

  if (shape.type === "rect") {
    const x = Math.min(shape.x, shape.x + shape.w);
    const y = Math.min(shape.y, shape.y + shape.h);
    const w = Math.abs(shape.w);
    const h = Math.abs(shape.h);

    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${style} />`;
  }

  if (shape.type === "ellipse") {
    return `<ellipse cx="${shape.x + shape.w / 2}" cy="${shape.y + shape.h / 2}" rx="${Math.abs(shape.w / 2)}" ry="${Math.abs(shape.h / 2)}" ${style} />`;
  }

  if (shape.type === "triangle") {
    const points = shape.points.map((point) => `${point.x},${point.y}`).join(" ");

    return `<polygon points="${points}" ${style} ${rounded} />`;
  }

  if (shape.type === "pen") {
    return `<path d="${pointsToPath(shape.points)}" fill="none" stroke="${shape.stroke}" stroke-width="${shape.strokeWidth}" ${rounded} />`;
  }

  return "";
}

export function exportSvg(shapes) {
  const body = shapes
    .filter((shape) => shape.visible)
    .map(shapeToSvg)
    .join("\n  ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}">
  ${body}
</svg>`;
}