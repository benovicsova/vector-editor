export const NS = "http://www.w3.org/2000/svg";
export const DEFAULT_NAME = "projekt";

export function number(value, fallback = 0) {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
}

export const clean = (value, fallback = "") => String(value ?? fallback);

export function escapeXml(value) {
  return clean(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("'", "&apos;");
}

export const attr = (name, value) => ` ${name}="${escapeXml(value)}"`;

export function pointText(points) {
  return (points || []).map((p) => `${number(p.x)},${number(p.y)}`).join(" ");
}

export function displayName(name) {
  return clean(name).trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
    .replace(/\s+/g, "-") || DEFAULT_NAME;
}

export function uniqId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `svg-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}