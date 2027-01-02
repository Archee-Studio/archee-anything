import rawCatalog from "../data/catalog.json";
import type { CatalogCategoryFilter, CatalogPart, PartCategory } from "../types";

export const PART_CATEGORIES: readonly CatalogCategoryFilter[] = [
  "all",
  "gears",
  "bearings",
  "brackets",
  "fasteners",
  "assemblies",
];

function isPartCategory(value: string): value is PartCategory {
  return (
    value === "gears" ||
    value === "bearings" ||
    value === "brackets" ||
    value === "fasteners" ||
    value === "assemblies"
  );
}

export const CATALOG_PARTS: readonly CatalogPart[] = rawCatalog
  .filter((entry) => isPartCategory(entry.category))
  .map((entry) => ({
    slug: entry.slug,
    title: entry.title,
    category: isPartCategory(entry.category) ? entry.category : "gears",
    standard: entry.standard,
    material: entry.material,
    summary: entry.summary,
    ports: [...entry.ports],
    revision: entry.revision,
    sealId: "sealId" in entry && typeof entry.sealId === "string" ? entry.sealId : undefined,
    defaults: {
      module: entry.defaults.module,
      teeth: entry.defaults.teeth,
      boreMm: entry.defaults.boreMm,
      thicknessMm: entry.defaults.thicknessMm,
    },
  }));

export function filterCatalog(
  parts: readonly CatalogPart[],
  query: string,
  category: CatalogCategoryFilter,
): CatalogPart[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);

  return parts.filter((part) => {
    if (category !== "all" && part.category !== category) return false;
    if (tokens.length === 0) return true;
    const haystack = [
      part.slug,
      part.title,
      part.category,
      part.standard,
      part.material,
      part.summary,
      ...part.ports,
    ]
      .join(" ")
      .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

export function findPartBySlug(
  parts: readonly CatalogPart[],
  slug: string | null,
): CatalogPart | undefined {
  if (!slug) return undefined;
  return parts.find((part) => part.slug === slug);
}

export function categoryCounts(
  parts: readonly CatalogPart[],
): Record<CatalogCategoryFilter, number> {
  const counts: Record<CatalogCategoryFilter, number> = {
    all: parts.length,
    gears: 0,
    bearings: 0,
    brackets: 0,
    fasteners: 0,
    assemblies: 0,
  };
  for (const part of parts) {
    counts[part.category] += 1;
  }
  return counts;
}
