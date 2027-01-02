import { useMemo } from "react";

import { computeParametricMetrics } from "@/lib/parametric";
import type { CatalogPart, ParametricParams, Point2D } from "@/types";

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

export function PartThumbSvg({ part, params }: { part: CatalogPart; params?: ParametricParams }) {
  const view = useMemo(() => {
    const p = params ?? part.defaults;
    const metrics = computeParametricMetrics(p);
    const outerR = Math.max(12, metrics.outerDiameterMm * 0.5);
    const scale = 64 / outerR;
    const cx = 140;
    const cy = 88;
    const shiftX = 11;
    const shiftY = -10;
    const contour = sampleContour(metrics.contour, 96);

    const frontPath = `${contour
      .map((pt, i) => {
        const cmd = i === 0 ? "M" : "L";
        return `${cmd}${(cx + pt.x * scale).toFixed(1)},${(cy + pt.y * scale * 0.72).toFixed(1)}`;
      })
      .join(" ")} Z`;
    const backPath = `${contour
      .map((pt, i) => {
        const cmd = i === 0 ? "M" : "L";
        return `${cmd}${(cx + shiftX + pt.x * scale).toFixed(1)},${(cy + shiftY + pt.y * scale * 0.72).toFixed(1)}`;
      })
      .join(" ")} Z`;

    return {
      cx,
      cy,
      frontPath,
      backPath,
      boreRx: Math.max(4, p.boreMm * 0.5 * scale),
      boreRy: Math.max(3, p.boreMm * 0.5 * scale * 0.72),
      pitchRx: metrics.pitchDiameterMm * 0.5 * scale,
      pitchRy: metrics.pitchDiameterMm * 0.5 * scale * 0.72,
      patternId: `g-${part.slug.replaceAll(/[^a-zA-Z0-9_-]/g, "-")}`,
    };
  }, [part, params]);

  return (
    <svg
      className="repo-thumb-svg"
      viewBox="0 0 280 176"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={`${part.slug} preview`}
    >
      <defs>
        <pattern id={view.patternId} width="20" height="20" patternUnits="userSpaceOnUse">
          <path
            d="M 20 0 L 0 0 0 20"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.06"
            strokeWidth="1"
          />
        </pattern>
      </defs>
      <rect width="280" height="176" fill={`url(#${view.patternId})`} />
      <path
        d={view.backPath}
        fill="var(--tint)"
        stroke="var(--muted)"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <path d={view.frontPath} fill="var(--bg)" stroke="var(--fg)" strokeWidth="1.35" />
      <ellipse
        cx={view.cx}
        cy={view.cy}
        rx={view.pitchRx}
        ry={view.pitchRy}
        fill="none"
        stroke="var(--primary)"
        strokeOpacity="0.55"
        strokeDasharray="4 3"
        strokeWidth="1"
      />
      <ellipse
        cx={view.cx}
        cy={view.cy}
        rx={view.boreRx}
        ry={view.boreRy}
        fill="var(--surface)"
        stroke="var(--primary)"
        strokeWidth="1.35"
      />
      <line
        x1={view.cx - 12}
        y1={view.cy}
        x2={view.cx + 12}
        y2={view.cy}
        stroke="var(--muted)"
        strokeOpacity="0.5"
        strokeWidth="0.9"
      />
      <line
        x1={view.cx}
        y1={view.cy - 10}
        x2={view.cx}
        y2={view.cy + 10}
        stroke="var(--muted)"
        strokeOpacity="0.5"
        strokeWidth="0.9"
      />
    </svg>
  );
}
