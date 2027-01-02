import type { CatalogPart, ParametricMetrics, ParametricParams } from "../types";
import type { AnythingRepositoryCard, AnythingRepositoryView } from "./commons-api";
import { escapeHtml } from "./html";

const KEYWORDS = new Set([
  "record",
  "part",
  "assembly",
  "param",
  "port",
  "mate",
  "material",
  "standard",
  "license",
  "tier",
  "extrude",
  "profile",
  "bore",
  "keyway",
  "check",
  "assert",
  "export",
  "use",
]);

const TYPES = new Set(["mm", "deg", "g", "ratio", "f64", "u32", "string", "sha256"]);

export interface ArclSourceInput {
  owner: string;
  slug: string;
  title: string;
  version: string;
  license: string;
  tier: string;
  standard: string;
  material: string;
  ports: readonly string[];
  params: ParametricParams;
  metrics: ParametricMetrics;
  dependencies?: ReadonlyArray<{ alias: string; source: string; version: string }>;
}

export function buildArclInputFromPart(
  part: CatalogPart,
  params: ParametricParams,
  metrics: ParametricMetrics,
  card?: AnythingRepositoryCard | AnythingRepositoryView | null,
): ArclSourceInput {
  const owner = card?.owner ?? "archee";
  const version =
    card && "version" in card && typeof card.version === "string" && card.version.length > 0
      ? card.version
      : `${part.revision}.0.0`;
  const license = card?.license ?? "CERN-OHL-P-2.0";
  const tier = card?.verification_tier ?? "arc";
  const dependencies =
    card && "dependencies" in card && Array.isArray(card.dependencies)
      ? card.dependencies
      : undefined;

  return {
    owner,
    slug: part.slug,
    title: part.title,
    version,
    license,
    tier,
    standard: part.standard,
    material: part.material,
    ports: part.ports,
    params,
    metrics,
    dependencies,
  };
}

function sanitizeIdent(raw: string): string {
  const cleaned = raw.replaceAll(/[^a-zA-Z0-9_]/g, "_");
  return cleaned.length > 0 ? cleaned : "part";
}

function escapeQuoted(raw: string): string {
  return raw.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

export function generateArclSource(input: ArclSourceInput): string {
  const ident = sanitizeIdent(input.slug.replaceAll("-", "_"));
  const lines: string[] = [];

  lines.push(
    `record "${escapeQuoted(input.owner)}/${escapeQuoted(input.slug)}" "${escapeQuoted(input.version)}"`,
  );
  lines.push(`  license  "${escapeQuoted(input.license)}"`);
  lines.push(`  tier     "${escapeQuoted(input.tier)}"`);
  lines.push(`  standard "${escapeQuoted(input.standard)}"`);
  lines.push(`  material "${escapeQuoted(input.material)}"`);
  lines.push("");

  if (input.dependencies && input.dependencies.length > 0) {
    for (const dep of input.dependencies) {
      lines.push(
        `use ${sanitizeIdent(dep.alias)} = "${escapeQuoted(dep.source)}@${escapeQuoted(dep.version)}"`,
      );
    }
    lines.push("");
  }

  lines.push(`part ${ident} "${escapeQuoted(input.title)}" {`);
  lines.push(`  param module_mm    : mm  = ${input.params.module.toFixed(2)}`);
  lines.push(`  param teeth        : u32 = ${input.params.teeth}`);
  lines.push(`  param bore_mm      : mm  = ${input.params.boreMm.toFixed(1)}`);
  lines.push(`  param thickness_mm : mm  = ${input.params.thicknessMm.toFixed(1)}`);
  lines.push("");

  if (input.ports.length > 0) {
    input.ports.forEach((port, idx) => {
      lines.push(`  port mate_${idx + 1} = "${escapeQuoted(port)}"`);
    });
    lines.push("");
  }

  lines.push(`  profile involute(module_mm, teeth, pressure_deg = 20.0)`);
  lines.push(`  bore center(diameter = bore_mm)`);
  if (input.metrics.keywayWidthMm > 0) {
    lines.push(
      `  keyway din6885(width = ${input.metrics.keywayWidthMm.toFixed(2)}, depth = ${input.metrics.keywayDepthMm.toFixed(2)})`,
    );
  }
  lines.push(`  extrude solid(length = thickness_mm)`);
  lines.push("");
  lines.push(`  assert pitch_diameter_mm == ${input.metrics.pitchDiameterMm.toFixed(2)}`);
  lines.push(`  assert outer_diameter_mm == ${input.metrics.outerDiameterMm.toFixed(2)}`);
  lines.push(`  assert wall_thickness_mm == ${input.metrics.wallThicknessMm.toFixed(2)}`);
  lines.push(`  assert mass_g == ${input.metrics.massGrams.toFixed(1)}`);
  lines.push(`  export dxf, step, bom`);
  lines.push(`}`);

  return lines.join("\n");
}

function highlightLine(line: string): string {
  const tokenPattern = /"(?:\\.|[^"\\])*"|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_][a-zA-Z0-9_]*\b/g;
  let out = "";
  let cursor = 0;

  for (const match of line.matchAll(tokenPattern)) {
    const start = match.index ?? 0;
    const token = match[0];
    out += escapeHtml(line.slice(cursor, start));
    if (token.startsWith('"')) {
      out += `<span class="tok-str">${escapeHtml(token)}</span>`;
    } else if (/^\d/.test(token)) {
      out += `<span class="tok-num">${escapeHtml(token)}</span>`;
    } else if (KEYWORDS.has(token)) {
      out += `<span class="tok-kw">${escapeHtml(token)}</span>`;
    } else if (TYPES.has(token)) {
      out += `<span class="tok-type">${escapeHtml(token)}</span>`;
    } else {
      out += escapeHtml(token);
    }
    cursor = start + token.length;
  }

  out += escapeHtml(line.slice(cursor));
  return out;
}

export function renderArclCodeHtml(source: string): string {
  const lines = source.split("\n");
  return lines
    .map((line, index) => {
      const num = String(index + 1).padStart(2, " ");
      return `<div class="code-line"><span class="code-ln">${num}</span><span class="code-tx">${highlightLine(line) || " "}</span></div>`;
    })
    .join("");
}
