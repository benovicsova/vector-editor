import { getBoundingBox } from "../utils/geometry";

function pointsToPath(points = [], closed = false) {
  if (!points.length) return "";

  const first = points[0];

  if (points.length === 1) {
    return `M ${first.x} ${first.y} L ${first.x + 0.01} ${first.y + 0.01}`;
  }

  let d = `M ${first.x} ${first.y}`;

  for (let i = 1; i < points.length - 1; i++) {
    const current = points[i];
    const next = points[i + 1];

    d += ` Q ${current.x} ${current.y} ${(current.x + next.x) / 2} ${(current.y + next.y) / 2}`;
  }

  const last = points[points.length - 1];

  d += ` L ${last.x} ${last.y}`;

  return closed ? `${d} Z` : d;
}

function isClosedPen(shape) {
  if (
    shape.type !== "pen" ||
    !Array.isArray(shape.points) ||
    shape.points.length < 3
  ) {
    return false;
  }

  const first = shape.points[0];
  const last = shape.points[shape.points.length - 1];

  return Math.hypot(first.x - last.x, first.y - last.y) <= 20;
}

function RotationWrapper({ shape, children }) {
  const rotation = Number(shape.rotation) || 0;
  const flipX = shape.type === "text" && shape.flipX ? -1 : 1;
  const flipY = shape.type === "text" && shape.flipY ? -1 : 1;

  if (!rotation && flipX === 1 && flipY === 1) {
    return <>{children}</>;
  }

  const box = getBoundingBox(shape);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;

  const transform = `translate(${cx} ${cy}) rotate(${rotation}) scale(${flipX} ${flipY}) translate(${-cx} ${-cy})`;

  return <g transform={transform}>{children}</g>;
}

export default function ShapeRenderer({
  shape,
  preview = false,
  locked = false,
  onPointerDown,
  zoom = 1
}) {
  if (!shape) return null;

  const stroke = shape.stroke || "#1f2937";
  const fill = shape.fill || "none";
  const strokeWidth =
    stroke === "none" ? 0 : Math.max(Number(shape.strokeWidth) || 1, 1);

  const strokeDasharray = preview ? "8 6" : undefined;

  const common = {
    onPointerDown,
    className: locked ? "shape locked-shape" : "shape"
  };

  const shapeStyle = {
    fill,
    stroke,
    strokeWidth,
    strokeDasharray
  };

  const lineStyle = {
    stroke,
    strokeWidth: Math.max(strokeWidth, 1),
    strokeLinecap: "round",
    strokeDasharray
  };

  const hitStyle = {
    stroke: "transparent",
    strokeWidth: Math.max(strokeWidth, 12 / zoom),
    strokeLinecap: "round",
    pointerEvents: "stroke",
    ...common
  };

  let element;

  switch (shape.type) {
    case "rect":
      element = (
        <rect
          x={Math.min(shape.x, shape.x + shape.w)}
          y={Math.min(shape.y, shape.y + shape.h)}
          width={Math.abs(shape.w)}
          height={Math.abs(shape.h)}
          pointerEvents="all"
          {...shapeStyle}
          {...common}
        />
      );
      break;

    case "ellipse":
      element = (
        <ellipse
          cx={shape.x + shape.w / 2}
          cy={shape.y + shape.h / 2}
          rx={Math.abs(shape.w / 2)}
          ry={Math.abs(shape.h / 2)}
          pointerEvents="all"
          {...shapeStyle}
          {...common}
        />
      );
      break;

    case "triangle":
    case "quad":
      element = (
        <polygon
          points={(shape.points || [])
            .map((point) => `${point.x},${point.y}`)
            .join(" ")}
          strokeLinejoin="round"
          pointerEvents="all"
          {...shapeStyle}
          {...common}
        />
      );
      break;

    case "line": {
      if (!shape.points || shape.points.length < 2) return null;

      const [a, b] = shape.points;

      const coordinates = {
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y
      };

      element = (
        <>
          <line
            {...coordinates}
            {...lineStyle}
            pointerEvents="none"
          />

          {!preview && (
            <line
              {...coordinates}
              {...hitStyle}
            />
          )}
        </>
      );
      break;
    }

    case "pen": {
      const closed = isClosedPen(shape);
      const d = pointsToPath(shape.points, closed);

      element = (
        <>
          <path
            d={d}
            fill={closed ? fill : "none"}
            strokeLinejoin="round"
            pointerEvents={closed ? "visiblePainted" : "none"}
            {...lineStyle}
            {...(closed ? common : {})}
          />

          {!preview && (
            <path
              d={d}
              fill="none"
              strokeLinejoin="round"
              {...hitStyle}
            />
          )}
        </>
      );
      break;
    }

    case "text":
      element = (
        <text
          x={shape.x}
          y={shape.y}
          fill={fill !== "none" ? fill : stroke}
          fontSize={shape.fontSize || 32}
          fontFamily={shape.fontFamily || "Arial"}
          fontWeight="700"
          pointerEvents="visiblePainted"
          {...common}
        >
          {shape.text}
        </text>
      );
      break;

    default:
      return null;
  }

  return (
    <RotationWrapper shape={shape}>
      {element}
    </RotationWrapper>
  );
}