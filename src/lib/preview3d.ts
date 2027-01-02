import type { CatalogPart, ParametricMetrics, ParametricParams, Point2D } from "../types";
import { escapeHtml } from "./html";
import { computeParametricMetrics } from "./parametric";

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Projected {
  x: number;
  y: number;
  z: number;
}

export interface Preview3DController {
  update(params: ParametricParams, metrics: ParametricMetrics, dark: boolean): void;
  resetCamera(): void;
  dispose(): void;
}

function projectPoint(
  p: Vec3,
  yaw: number,
  pitch: number,
  scale: number,
  cx: number,
  cy: number,
): Projected {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);

  const rx = p.x * cosY - p.z * sinY;
  const rz1 = p.x * sinY + p.z * cosY;
  const ry = p.y * cosP - rz1 * sinP;
  const rz = p.y * sinP + rz1 * cosP;

  const perspective = 420 / Math.max(120, 420 - rz * 0.85);
  return {
    x: cx + rx * scale * perspective,
    y: cy - ry * scale * perspective,
    z: rz,
  };
}

function buildBoreRing(radius: number, count: number): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    pts.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
  }
  return pts;
}

function sampleContour(contour: readonly Point2D[], maxPoints: number): Point2D[] {
  if (contour.length <= maxPoints) return [...contour];
  const step = Math.ceil(contour.length / maxPoints);
  const out: Point2D[] = [];
  for (let i = 0; i < contour.length; i += step) {
    const pt = contour[i];
    if (pt) out.push(pt);
  }
  return out;
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  pts: readonly Projected[],
  fill: string,
  stroke: string,
  lineWidth: number,
): void {
  if (pts.length < 2) return;
  const first = pts[0];
  if (!first) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i += 1) {
    const pt = pts[i];
    if (pt) ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function draw3DScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  params: ParametricParams,
  metrics: ParametricMetrics,
  yaw: number,
  pitch: number,
  zoom: number,
  dark: boolean,
): void {
  const bg = dark ? "#0a142d" : "#f8f9fb";
  const gridColor = dark ? "rgba(183,190,201,0.12)" : "rgba(19,27,38,0.08)";
  const edge = dark ? "#d8dee9" : "#131b26";
  const accent = dark ? "#8ba1ff" : "#1b39d0";
  const boreColor = dark ? "#0f141c" : "#e3e8f0";
  const topBase = dark ? "#2a3548" : "#dfe6f2";
  const botBase = dark ? "#1c2432" : "#c5d0e3";

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const outerR = Math.max(12, metrics.outerDiameterMm * 0.5);
  const halfT = Math.max(3, params.thicknessMm * 0.5);
  const maxDim = Math.max(outerR * 2.2, params.thicknessMm * 2.0);
  const scale = (Math.min(width, height) * 0.68 * zoom) / maxDim;
  const cx = width * 0.5;
  const cy = height * 0.52;

  const gridExtent = outerR * 1.45;
  const gridStep = gridExtent / 3;
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;
  for (let i = -3; i <= 3; i += 1) {
    const pos = i * gridStep;
    const a = projectPoint({ x: -gridExtent, y: -halfT - 6, z: pos }, yaw, pitch, scale, cx, cy);
    const b = projectPoint({ x: gridExtent, y: -halfT - 6, z: pos }, yaw, pitch, scale, cx, cy);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    const c = projectPoint({ x: pos, y: -halfT - 6, z: -gridExtent }, yaw, pitch, scale, cx, cy);
    const d = projectPoint({ x: pos, y: -halfT - 6, z: gridExtent }, yaw, pitch, scale, cx, cy);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.stroke();
  }

  const contour = sampleContour(metrics.contour, 144);
  const topRing = contour.map((p) =>
    projectPoint({ x: p.x, y: halfT, z: p.y }, yaw, pitch, scale, cx, cy),
  );
  const botRing = contour.map((p) =>
    projectPoint({ x: p.x, y: -halfT, z: p.y }, yaw, pitch, scale, cx, cy),
  );

  const boreR = Math.max(2, params.boreMm * 0.5);
  const borePts = buildBoreRing(boreR, 36);
  const boreTop = borePts.map((p) =>
    projectPoint({ x: p.x, y: halfT, z: p.y }, yaw, pitch, scale, cx, cy),
  );
  const boreBot = borePts.map((p) =>
    projectPoint({ x: p.x, y: -halfT, z: p.y }, yaw, pitch, scale, cx, cy),
  );

  interface SideFace {
    depth: number;
    shade: number;
    pts: Projected[];
  }
  const faces: SideFace[] = [];
  for (let i = 0; i < contour.length; i += 1) {
    const j = (i + 1) % contour.length;
    const t0 = topRing[i];
    const t1 = topRing[j];
    const b1 = botRing[j];
    const b0 = botRing[i];
    if (!t0 || !t1 || !b1 || !b0) continue;
    const c0 = contour[i];
    const c1 = contour[j];
    const nx = c0 && c1 ? c1.y - c0.y : 0;
    const nz = c0 && c1 ? -(c1.x - c0.x) : 1;
    const norm = Math.hypot(nx, nz) || 1;
    const lx = Math.cos(yaw + 0.65);
    const lz = Math.sin(yaw + 0.65);
    const shade = Math.max(0.18, Math.min(1, ((nx / norm) * lx + (nz / norm) * lz) * 0.5 + 0.55));
    faces.push({
      depth: (t0.z + t1.z + b1.z + b0.z) * 0.25,
      shade,
      pts: [t0, t1, b1, b0],
    });
  }
  faces.sort((a, b) => a.depth - b.depth);

  drawPolygon(ctx, botRing, botBase, edge, 0.9);
  for (const face of faces) {
    const lum = dark ? Math.round(28 + face.shade * 38) : Math.round(165 + face.shade * 68);
    const fill = dark
      ? `rgb(${lum}, ${Math.min(255, lum + 10)}, ${Math.min(255, lum + 24)})`
      : `rgb(${lum - 8}, ${lum}, ${Math.min(255, lum + 18)})`;
    drawPolygon(ctx, face.pts, fill, dark ? "rgba(216,222,233,0.45)" : "rgba(19,27,38,0.38)", 0.7);
  }
  drawPolygon(ctx, topRing, topBase, edge, 1.15);

  drawPolygon(ctx, boreBot, boreColor, accent, 0.85);
  drawPolygon(ctx, boreTop, boreColor, accent, 1.25);

  ctx.font = '11px "Archee Mono", ui-monospace, monospace';
  ctx.fillStyle = dark ? "#b7bec9" : "#445160";
  ctx.fillText(`OD ${metrics.outerDiameterMm.toFixed(1)} mm`, 14, 22);
  ctx.fillText(`Bore ${params.boreMm.toFixed(1)} mm`, 14, 38);
  ctx.fillText(`W ${params.thicknessMm.toFixed(1)} mm`, 14, 54);
  ctx.textAlign = "right";
  ctx.fillText("Drag to orbit · Scroll to zoom", width - 14, height - 14);
  ctx.textAlign = "left";
}

export function createPreview3D(
  canvas: HTMLCanvasElement,
  initialParams: ParametricParams,
  initialMetrics: ParametricMetrics,
  initialDark: boolean,
): Preview3DController {
  const ctx = canvas.getContext("2d");
  let params = initialParams;
  let metrics = initialMetrics;
  let dark = initialDark;
  let yaw = 0.62;
  let pitch = 0.52;
  let zoom = 1;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  const paint = (): void => {
    if (!ctx) return;
    draw3DScene(ctx, canvas.width, canvas.height, params, metrics, yaw, pitch, zoom, dark);
  };

  const onPointerDown = (event: PointerEvent): void => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    yaw += dx * 0.01;
    pitch = Math.max(-1.25, Math.min(1.25, pitch + dy * 0.01));
    paint();
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
  };

  const onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const factor = event.deltaY > 0 ? 0.92 : 1.08;
    zoom = Math.max(0.65, Math.min(2.2, zoom * factor));
    paint();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  paint();

  return {
    update(nextParams, nextMetrics, nextDark): void {
      params = nextParams;
      metrics = nextMetrics;
      dark = nextDark;
      paint();
    },
    resetCamera(): void {
      yaw = 0.62;
      pitch = 0.52;
      zoom = 1;
      paint();
    },
    dispose(): void {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
    },
  };
}

export function renderPartThumbSvg(part: CatalogPart, params?: ParametricParams): string {
  const p = params ?? part.defaults;
  const metrics = computeParametricMetrics(p);
  const outerR = Math.max(12, metrics.outerDiameterMm * 0.5);
  const scale = 64 / outerR;
  const cx = 140;
  const cy = 88;
  const shiftX = 11;
  const shiftY = -10;
  const contour = sampleContour(metrics.contour, 96);

  const frontPath = contour
    .map((pt, i) => {
      const cmd = i === 0 ? "M" : "L";
      return `${cmd}${(cx + pt.x * scale).toFixed(1)},${(cy + pt.y * scale * 0.72).toFixed(1)}`;
    })
    .join(" ");
  const backPath = contour
    .map((pt, i) => {
      const cmd = i === 0 ? "M" : "L";
      return `${cmd}${(cx + shiftX + pt.x * scale).toFixed(1)},${(cy + shiftY + pt.y * scale * 0.72).toFixed(1)}`;
    })
    .join(" ");

  const boreRx = Math.max(4, p.boreMm * 0.5 * scale).toFixed(1);
  const boreRy = Math.max(3, p.boreMm * 0.5 * scale * 0.72).toFixed(1);
  const pitchRx = (metrics.pitchDiameterMm * 0.5 * scale).toFixed(1);
  const pitchRy = (metrics.pitchDiameterMm * 0.5 * scale * 0.72).toFixed(1);

  const safeSlug = escapeHtml(part.slug.replaceAll(/[^a-zA-Z0-9_-]/g, "-"));
  return `<svg class="repo-thumb-svg" viewBox="0 0 280 176" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeHtml(part.slug)} preview">
    <defs>
      <pattern id="g-${safeSlug}" width="20" height="20" patternUnits="userSpaceOnUse">
        <path d="M 20 0 L 0 0 0 20" fill="none" stroke="currentColor" stroke-opacity="0.06" stroke-width="1"/>
      </pattern>
    </defs>
    <rect width="280" height="176" fill="url(#g-${safeSlug})"/>
    <path d="${backPath} Z" fill="var(--tint)" stroke="var(--muted)" stroke-opacity="0.45" stroke-width="1"/>
    <path d="${frontPath} Z" fill="var(--bg)" stroke="var(--fg)" stroke-width="1.35"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${pitchRx}" ry="${pitchRy}" fill="none" stroke="var(--primary)" stroke-opacity="0.55" stroke-dasharray="4 3" stroke-width="1"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${boreRx}" ry="${boreRy}" fill="var(--surface)" stroke="var(--primary)" stroke-width="1.35"/>
    <line x1="${cx - 12}" y1="${cy}" x2="${cx + 12}" y2="${cy}" stroke="var(--muted)" stroke-opacity="0.5" stroke-width="0.9"/>
    <line x1="${cx}" y1="${cy - 10}" x2="${cx}" y2="${cy + 10}" stroke="var(--muted)" stroke-opacity="0.5" stroke-width="0.9"/>
  </svg>`;
}
