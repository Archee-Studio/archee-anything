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

export interface ArclToken {
  kind: "plain" | "str" | "num" | "kw" | "type";
  text: string;
}

export function tokenizeArclLine(line: string): ArclToken[] {
  const tokenPattern = /"(?:\\.|[^"\\])*"|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_][a-zA-Z0-9_]*\b/g;
  const tokens: ArclToken[] = [];
  let cursor = 0;

  for (const match of line.matchAll(tokenPattern)) {
    const start = match.index ?? 0;
    const text = match[0];
    if (start > cursor) {
      tokens.push({ kind: "plain", text: line.slice(cursor, start) });
    }
    if (text.startsWith('"')) {
      tokens.push({ kind: "str", text });
    } else if (/^\d/.test(text)) {
      tokens.push({ kind: "num", text });
    } else if (KEYWORDS.has(text)) {
      tokens.push({ kind: "kw", text });
    } else if (TYPES.has(text)) {
      tokens.push({ kind: "type", text });
    } else {
      tokens.push({ kind: "plain", text });
    }
    cursor = start + text.length;
  }

  if (cursor < line.length) {
    tokens.push({ kind: "plain", text: line.slice(cursor) });
  }
  return tokens;
}

function highlightLine(line: string): string {
  return tokenizeArclLine(line)
    .map((tok) => {
      if (tok.kind === "str") return `<span class="tok-str">${escapeHtml(tok.text)}</span>`;
      if (tok.kind === "num") return `<span class="tok-num">${escapeHtml(tok.text)}</span>`;
      if (tok.kind === "kw") return `<span class="tok-kw">${escapeHtml(tok.text)}</span>`;
      if (tok.kind === "type") return `<span class="tok-type">${escapeHtml(tok.text)}</span>`;
      return escapeHtml(tok.text);
    })
    .join("");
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
