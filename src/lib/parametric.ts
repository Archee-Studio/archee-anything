import type { ParametricMetrics, ParametricParams, Point2D, RefinementCheck } from "../types";

const PRESSURE_ANGLE_RAD = (20 * Math.PI) / 180;
const STEEL_DENSITY_G_PER_MM3 = 0.00785;

export const PARAM_LIMITS = {
  module: { min: 0.5, max: 6.0, step: 0.25 },
  teeth: { min: 10, max: 72, step: 1 },
  boreMm: { min: 4.0, max: 60.0, step: 0.5 },
  thicknessMm: { min: 3.0, max: 60.0, step: 0.5 },
} as const;

export function clampParam(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function normalizeParams(params: ParametricParams): ParametricParams {
  return {
    module: clampParam(params.module, PARAM_LIMITS.module.min, PARAM_LIMITS.module.max),
    teeth: Math.round(clampParam(params.teeth, PARAM_LIMITS.teeth.min, PARAM_LIMITS.teeth.max)),
    boreMm: clampParam(params.boreMm, PARAM_LIMITS.boreMm.min, PARAM_LIMITS.boreMm.max),
    thicknessMm: clampParam(
      params.thicknessMm,
      PARAM_LIMITS.thicknessMm.min,
      PARAM_LIMITS.thicknessMm.max,
    ),
  };
}

function keywayDimensions(boreMm: number): { widthMm: number; depthMm: number } {
  if (boreMm <= 8) return { widthMm: 2.0, depthMm: 1.0 };
  if (boreMm <= 12) return { widthMm: 4.0, depthMm: 1.8 };
  if (boreMm <= 17) return { widthMm: 5.0, depthMm: 2.3 };
  if (boreMm <= 22) return { widthMm: 6.0, depthMm: 2.8 };
  if (boreMm <= 30) return { widthMm: 8.0, depthMm: 3.3 };
  if (boreMm <= 38) return { widthMm: 10.0, depthMm: 3.3 };
  return { widthMm: 12.0, depthMm: 3.3 };
}

export function buildGearContour(
  teeth: number,
  rootRadius: number,
  pitchRadius: number,
  outerRadius: number,
): Point2D[] {
  const points: Point2D[] = [];
  const stepAngle = (2 * Math.PI) / teeth;
  const rootHalf = stepAngle * 0.28;
  const pitchHalf = stepAngle * 0.22;
  const tipHalf = stepAngle * 0.13;

  for (let i = 0; i < teeth; i++) {
    const center = i * stepAngle;
    const angles: readonly [number, number][] = [
      [center - rootHalf, rootRadius],
      [center - pitchHalf, pitchRadius],
      [center - tipHalf, outerRadius],
      [center + tipHalf, outerRadius],
      [center + pitchHalf, pitchRadius],
      [center + rootHalf, rootRadius],
    ];
    for (const [angle, radius] of angles) {
      points.push({
        x: Number((radius * Math.cos(angle)).toFixed(4)),
        y: Number((radius * Math.sin(angle)).toFixed(4)),
      });
    }
  }
  return points;
}

export function computeParametricMetrics(rawParams: ParametricParams): ParametricMetrics {
  const params = normalizeParams(rawParams);
  const pitchDiameterMm = Number((params.module * params.teeth).toFixed(3));
  const outerDiameterMm = Number((params.module * (params.teeth + 2)).toFixed(3));
  const rootDiameterMm = Number((params.module * (params.teeth - 2.5)).toFixed(3));
  const baseDiameterMm = Number((pitchDiameterMm * Math.cos(PRESSURE_ANGLE_RAD)).toFixed(3));
  const wallThicknessMm = Number(((rootDiameterMm - params.boreMm) / 2).toFixed(3));
  const keyway = keywayDimensions(params.boreMm);

  const pitchRadius = pitchDiameterMm / 2;
  const outerRadius = outerDiameterMm / 2;
  const rootRadius = Math.max(1, rootDiameterMm / 2);
  const boreRadius = params.boreMm / 2;
  const effectiveRadius = (pitchRadius + rootRadius) / 2;
  const crossSectionMm2 = Math.max(
    0,
    Math.PI * (effectiveRadius * effectiveRadius - boreRadius * boreRadius) -
      keyway.widthMm * keyway.depthMm,
  );
  const volumeMm3 = Number((crossSectionMm2 * params.thicknessMm).toFixed(2));
  const massGrams = Number((volumeMm3 * STEEL_DENSITY_G_PER_MM3).toFixed(2));

  const contactRatio = Number(
    (
      (2 *
        (Math.sqrt(Math.max(0, outerRadius * outerRadius - (baseDiameterMm / 2) ** 2)) -
          pitchRadius * Math.sin(PRESSURE_ANGLE_RAD))) /
      (Math.PI * params.module * Math.cos(PRESSURE_ANGLE_RAD))
    ).toFixed(3),
  );

  const checks: RefinementCheck[] = [];
  if (params.boreMm >= rootDiameterMm) {
    checks.push({
      code: "ARC_FIT_004",
      severity: "error",
      message: `Bore ${params.boreMm.toFixed(1)} mm exceeds root diameter ${rootDiameterMm.toFixed(1)} mm.`,
    });
  } else {
    checks.push({
      code: "ARC_FIT_004",
      severity: "pass",
      message: `Bore clearance verified (${params.boreMm.toFixed(1)} mm < ${rootDiameterMm.toFixed(1)} mm root).`,
    });
  }

  if (wallThicknessMm < 2.0) {
    checks.push({
      code: "ARC_DFM_001",
      severity: "error",
      message: `Root wall ${wallThicknessMm.toFixed(2)} mm is below 2.00 mm minimum DFM floor.`,
    });
  } else {
    checks.push({
      code: "ARC_DFM_001",
      severity: "pass",
      message: `Root wall ${wallThicknessMm.toFixed(2)} mm >= 2.00 mm minimum.`,
    });
  }

  if (params.teeth < 17) {
    checks.push({
      code: "ARC_DIM_011",
      severity: "warn",
      message: `z = ${params.teeth} (< 17) at 20 deg pressure angle requires profile shift to avoid undercut.`,
    });
  } else {
    checks.push({
      code: "ARC_DIM_011",
      severity: "pass",
      message: `Involute undercut-free tooth count (z = ${params.teeth}, contact ratio ${contactRatio.toFixed(2)}).`,
    });
  }

  const valid = checks.every((check) => check.severity !== "error");
  const contour = buildGearContour(params.teeth, rootRadius, pitchRadius, outerRadius);

  return {
    pitchDiameterMm,
    outerDiameterMm,
    rootDiameterMm,
    baseDiameterMm,
    wallThicknessMm,
    keywayWidthMm: keyway.widthMm,
    keywayDepthMm: keyway.depthMm,
    volumeMm3,
    massGrams,
    contactRatio,
    contour,
    checks,
    valid,
  };
}

export function renderDraftingCanvas(
  ctx: Omit<OffscreenCanvasRenderingContext2D, "canvas">,
  width: number,
  height: number,
  params: ParametricParams,
  metrics: ParametricMetrics,
  dark: boolean,
): void {
  const bg = dark ? "#0a142d" : "#ffffff";
  const grid = dark ? "#182650" : "#eef0f4";
  const ink = dark ? "#eef0f4" : "#131b26";
  const muted = dark ? "#8e99aa" : "#5a6675";
  const cobalt = dark ? "#8ba1ff" : "#1b39d0";
  const fillGear = dark ? "rgba(139, 161, 255, 0.12)" : "rgba(27, 57, 208, 0.06)";
  const danger = dark ? "#f87171" : "#b91c1c";

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 20; x < width; x += 20) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
  }
  for (let y = 20; y < height; y += 20) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  ctx.stroke();

  const cx = width * 0.48;
  const cy = height * 0.52;
  const maxSpan = Math.min(width * 0.72, height * 0.74);
  const scale = maxSpan / Math.max(metrics.outerDiameterMm, params.boreMm + 12, 16);

  ctx.save();
  ctx.strokeStyle = muted;
  ctx.lineWidth = 1;
  ctx.setLineDash([8, 4, 2, 4]);
  ctx.beginPath();
  ctx.moveTo(cx - maxSpan * 0.58, cy);
  ctx.lineTo(cx + maxSpan * 0.58, cy);
  ctx.moveTo(cx, cy - maxSpan * 0.58);
  ctx.lineTo(cx, cy + maxSpan * 0.58);
  ctx.stroke();
  ctx.restore();

  if (metrics.contour.length > 2) {
    ctx.save();
    ctx.beginPath();
    const first = metrics.contour[0];
    if (first) {
      ctx.moveTo(cx + first.x * scale, cy + first.y * scale);
      for (let i = 1; i < metrics.contour.length; i++) {
        const pt = metrics.contour[i];
        if (pt) ctx.lineTo(cx + pt.x * scale, cy + pt.y * scale);
      }
      ctx.closePath();
      ctx.fillStyle = fillGear;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = metrics.valid ? ink : danger;
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = cobalt;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(cx, cy, (metrics.pitchDiameterMm / 2) * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const boreRadiusPx = (params.boreMm / 2) * scale;
  const keyHalfW = (metrics.keywayWidthMm / 2) * scale;
  const keyDepthPx = metrics.keywayDepthMm * scale;
  const keyAngle = Math.asin(Math.min(0.95, keyHalfW / Math.max(1, boreRadiusPx)));

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, boreRadiusPx, -Math.PI / 2 + keyAngle, Math.PI * 1.5 - keyAngle, false);
  ctx.lineTo(cx - keyHalfW, cy - boreRadiusPx - keyDepthPx);
  ctx.lineTo(cx + keyHalfW, cy - boreRadiusPx - keyDepthPx);
  ctx.closePath();
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = metrics.valid ? ink : danger;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.font = '11px "Archee Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = cobalt;
  ctx.fillText(`PCD \u00d8${metrics.pitchDiameterMm.toFixed(1)} mm`, 14, 22);
  ctx.fillStyle = ink;
  ctx.fillText(
    `OD \u00d8${metrics.outerDiameterMm.toFixed(1)} · BORE \u00d8${params.boreMm.toFixed(1)} · T ${params.thicknessMm.toFixed(1)} mm`,
    14,
    38,
  );
  ctx.fillStyle = metrics.valid ? muted : danger;
  ctx.fillText(
    `m=${params.module.toFixed(2)} z=${params.teeth} · wall ${metrics.wallThicknessMm.toFixed(1)} mm · ${metrics.massGrams.toFixed(1)} g`,
    14,
    height - 14,
  );
  ctx.restore();
}
