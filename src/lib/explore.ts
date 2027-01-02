import type { CatalogPart } from "../types";
import { mapRepositoryCardToCatalogPart, type AnythingRepositoryCard } from "./commons-api";
import { MACHINE_TYPES, OTHER_MACHINE, PART_KINDS, machineTypeOf, partKindsOf } from "./taxonomy";
import { assignFallbackOwner } from "./users";

export interface ExploreEntry {
  owner: string;
  slug: string;
  title: string;
  summary: string;
  license: string;
  verificationTier: "built" | "arc" | "drawing";
  sourceFormat: string;
  stars: number;
  installs: number;
  updatedAt: string;
  envelope: string;
  machineType: string;
  partKinds: readonly string[];
  tags: readonly string[];
  part: CatalogPart;
}

export interface ExploreState {
  query: string;
  machine: string;
  partKind: string;
  license: string;
  format: string;
  tier: string;
  tag: string;
  sort: "popular" | "new";
  view: "grid" | "list";
}

export type ExploreFilterKey = "machine" | "partKind" | "license" | "format" | "tier" | "tag";

export interface ExploreFilterOption {
  id: string;
  label: string;
}

export const TIER_LABELS: Record<ExploreEntry["verificationTier"], string> = {
  built: "Shop-Proven",
  arc: ".arcl Verified",
  drawing: "Checked Drawing",
};

export const EXPLORE_FILTER_KEYS: readonly ExploreFilterKey[] = [
  "machine",
  "partKind",
  "license",
  "format",
  "tier",
  "tag",
];

export const MAX_EXPLORE_TAGS = 12;

export function initialExploreState(query = ""): ExploreState {
  return {
    query,
    machine: "all",
    partKind: "all",
    license: "all",
    format: "all",
    tier: "all",
    tag: "all",
    sort: "popular",
    view: "grid",
  };
}

function normalizeTier(raw: string | undefined): ExploreEntry["verificationTier"] {
  if (raw === "built") return "built";
  if (raw === "drawing") return "drawing";
  return "arc";
}

function formatEnvelope(raw: unknown): string {
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === "object" && raw !== null
      ? Object.values(raw)
      : [];
  if (values.length < 2 || !values.every((v) => typeof v === "number" && Number.isFinite(v))) {
    return "";
  }
  return `${values.join(" × ")} mm`;
}

export function buildExploreEntries(
  parts: readonly CatalogPart[],
  cards: readonly AnythingRepositoryCard[],
): ExploreEntry[] {
  const cardBySlug = new Map<string, AnythingRepositoryCard>();
  for (const card of cards) {
    cardBySlug.set(card.slug, card);
  }
  return parts.map((part, index) => {
    const card = cardBySlug.get(part.slug);
    const tags = card?.tags ?? [part.category, part.standard];
    const text = [part.slug, part.title, part.summary, ...tags].join(" ").replaceAll("-", " ");
    return {
      owner: card?.owner ?? assignFallbackOwner(part.slug, index),
      slug: part.slug,
      title: part.title,
      summary: part.summary,
      license: card?.license ?? "CERN-OHL-P-2.0",
      verificationTier: card
        ? normalizeTier(card.verification_tier)
        : part.sealId
          ? "built"
          : "arc",
      sourceFormat: (card?.source_format ?? "arc").toLowerCase(),
      stars: card?.stars ?? Math.max(1, 28 - index * 3),
      installs: card?.installs ?? Math.max(4, 140 - index * 14),
      updatedAt: card?.updated_at ?? "",
      envelope: formatEnvelope(card?.envelope_mm),
      machineType: machineTypeOf(`${part.title} ${part.slug.replaceAll("-", " ")}`, text),
      partKinds: partKindsOf(text),
      tags,
      part,
    };
  });
}

export function buildLiveExploreEntries(cards: readonly AnythingRepositoryCard[]): ExploreEntry[] {
  return cards.flatMap((card) =>
    buildExploreEntries([mapRepositoryCardToCatalogPart(card)], [card]),
  );
}

export function valuesForExploreFilter(
  entry: ExploreEntry,
  key: ExploreFilterKey,
): readonly string[] {
  if (key === "machine") return [entry.machineType];
  if (key === "partKind") return entry.partKinds;
  if (key === "license") return [entry.license];
  if (key === "format") return [entry.sourceFormat];
  if (key === "tier") return [entry.verificationTier];
  return entry.tags;
}

export function filterExploreEntries(
  entries: readonly ExploreEntry[],
  state: ExploreState,
): ExploreEntry[] {
  const terms = state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matched = entries.filter((entry) => {
    for (const key of EXPLORE_FILTER_KEYS) {
      if (state[key] !== "all" && !valuesForExploreFilter(entry, key).includes(state[key])) {
        return false;
      }
    }
    const text = [
      entry.owner,
      entry.slug,
      entry.title,
      entry.summary,
      ...entry.tags,
      entry.part.standard,
      entry.part.material,
      ...entry.part.ports,
    ]
      .join(" ")
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });
  return matched.sort((a, b) =>
    state.sort === "new"
      ? b.updatedAt.localeCompare(a.updatedAt)
      : b.stars - a.stars || b.installs - a.installs,
  );
}

export function countExploreBy(
  entries: readonly ExploreEntry[],
  key: ExploreFilterKey,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const value of new Set(valuesForExploreFilter(entry, key))) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return counts;
}

export function optionsFromCounts(
  counts: ReadonlyMap<string, number>,
  label: (id: string) => string,
): ExploreFilterOption[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => ({ id, label: label(id) }));
}

export function exploreFacetGroups(entries: readonly ExploreEntry[]): Array<{
  key: ExploreFilterKey;
  title: string;
  options: ExploreFilterOption[];
  counts: Map<string, number>;
}> {
  const licenseCounts = countExploreBy(entries, "license");
  const formatCounts = countExploreBy(entries, "format");
  const tagCounts = countExploreBy(entries, "tag");
  return [
    {
      key: "machine",
      title: "Machine type",
      options: [...MACHINE_TYPES, OTHER_MACHINE],
      counts: countExploreBy(entries, "machine"),
    },
    {
      key: "partKind",
      title: "Parts",
      options: [...PART_KINDS],
      counts: countExploreBy(entries, "partKind"),
    },
    {
      key: "license",
      title: "Licence",
      options: optionsFromCounts(licenseCounts, (id) => id),
      counts: licenseCounts,
    },
    {
      key: "format",
      title: "Includes",
      options: optionsFromCounts(formatCounts, (id) => id.toUpperCase()),
      counts: formatCounts,
    },
    {
      key: "tier",
      title: "Verification",
      options: Object.entries(TIER_LABELS).map(([id, label]) => ({ id, label })),
      counts: countExploreBy(entries, "tier"),
    },
    {
      key: "tag",
      title: "Tags",
      options: optionsFromCounts(tagCounts, (id) => id).slice(0, MAX_EXPLORE_TAGS),
      counts: tagCounts,
    },
  ];
}
