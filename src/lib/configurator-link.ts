import type { ParametricParams } from "../types";
import { PARAM_LIMITS, clampParam, normalizeParams } from "./parametric";

const CONFIG_KEYS = ["m", "z", "bore", "t", "module", "teeth", "bore_mm", "thickness_mm"] as const;

function formatCompactNumber(value: number, maxDecimals: number): string {
  return String(Number(value.toFixed(maxDecimals)));
}

function parseFiniteParam(raw: string | null): number | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export function encodeConfiguratorUrl(
  partSlug: string,
  rawParams: ParametricParams,
  origin?: string,
): string {
  const params = normalizeParams(rawParams);
  const query = new URLSearchParams();
  query.set("m", formatCompactNumber(params.module, 2));
  query.set("z", String(params.teeth));
  query.set("bore", formatCompactNumber(params.boreMm, 1));
  query.set("t", formatCompactNumber(params.thicknessMm, 1));
  const path = `/parts/${encodeURIComponent(partSlug)}?${query.toString()}`;
  if (!origin) return path;
  const cleanOrigin = origin.replace(/\/+$/, "");
  return `${cleanOrigin}${path}`;
}

export function hasConfiguratorQuery(search: string): boolean {
  const clean = search.startsWith("?") ? search.slice(1) : search;
  if (!clean) return false;
  const sp = new URLSearchParams(clean);
  return CONFIG_KEYS.some((key) => sp.has(key));
}

export function decodeConfiguratorQuery(search: string): Partial<ParametricParams> {
  const clean = search.startsWith("?") ? search.slice(1) : search;
  if (!clean) return {};
  const sp = new URLSearchParams(clean);
  const out: Partial<ParametricParams> = {};

  const rawModule = parseFiniteParam(sp.get("m") ?? sp.get("module"));
  if (rawModule !== null) {
    out.module = clampParam(rawModule, PARAM_LIMITS.module.min, PARAM_LIMITS.module.max);
  }

  const rawTeeth = parseFiniteParam(sp.get("z") ?? sp.get("teeth"));
  if (rawTeeth !== null) {
    out.teeth = Math.round(clampParam(rawTeeth, PARAM_LIMITS.teeth.min, PARAM_LIMITS.teeth.max));
  }

  const rawBore = parseFiniteParam(sp.get("bore") ?? sp.get("bore_mm"));
  if (rawBore !== null) {
    out.boreMm = clampParam(rawBore, PARAM_LIMITS.boreMm.min, PARAM_LIMITS.boreMm.max);
  }

  const rawThickness = parseFiniteParam(sp.get("t") ?? sp.get("thickness_mm"));
  if (rawThickness !== null) {
    out.thicknessMm = clampParam(
      rawThickness,
      PARAM_LIMITS.thicknessMm.min,
      PARAM_LIMITS.thicknessMm.max,
    );
  }

  return out;
}

export function applyConfiguratorQuery(
  defaults: ParametricParams,
  search: string,
): ParametricParams {
  const overrides = decodeConfiguratorQuery(search);
  return normalizeParams({
    module: overrides.module ?? defaults.module,
    teeth: overrides.teeth ?? defaults.teeth,
    boreMm: overrides.boreMm ?? defaults.boreMm,
    thicknessMm: overrides.thicknessMm ?? defaults.thicknessMm,
  });
}
