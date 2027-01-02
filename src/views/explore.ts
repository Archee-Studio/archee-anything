import { mapRepositoryCardToCatalogPart, type AnythingRepositoryCard } from "../lib/commons-api";
import { escapeHtml } from "../lib/html";
import {
  MACHINE_TYPES,
  OTHER_MACHINE,
  PART_KINDS,
  machineTypeOf,
  partKindsOf,
} from "../lib/taxonomy";
import { assignFallbackOwner } from "../lib/users";
import type { CatalogPart } from "../types";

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

type FilterKey = "machine" | "partKind" | "license" | "format" | "tier" | "tag";

interface Option {
  id: string;
  label: string;
}

const TIER_LABELS: Record<ExploreEntry["verificationTier"], string> = {
  built: "Shop-Proven",
  arc: ".arcl Verified",
  drawing: "Checked Drawing",
};

const MAX_TAGS = 12;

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

function valuesFor(entry: ExploreEntry, key: FilterKey): readonly string[] {
  if (key === "machine") return [entry.machineType];
  if (key === "partKind") return entry.partKinds;
  if (key === "license") return [entry.license];
  if (key === "format") return [entry.sourceFormat];
  if (key === "tier") return [entry.verificationTier];
  return entry.tags;
}

const FILTER_KEYS: readonly FilterKey[] = [
  "machine",
  "partKind",
  "license",
  "format",
  "tier",
  "tag",
];

export function filterExploreEntries(
  entries: readonly ExploreEntry[],
  state: ExploreState,
): ExploreEntry[] {
  const terms = state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matched = entries.filter((entry) => {
    for (const key of FILTER_KEYS) {
      if (state[key] !== "all" && !valuesFor(entry, key).includes(state[key])) return false;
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

function countBy(entries: readonly ExploreEntry[], key: FilterKey): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    for (const value of new Set(valuesFor(entry, key))) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return counts;
}

function optionsFromCounts(
  counts: ReadonlyMap<string, number>,
  label: (id: string) => string,
): Option[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => ({ id, label: label(id) }));
}

function filterButton(key: FilterKey, option: Option, count: number, active: string): string {
  const on = active === option.id;
  return `<button type="button" class="facet${on ? " on" : ""}" aria-pressed="${on}" data-filter="${key}" data-value="${escapeHtml(option.id)}"><span>${escapeHtml(option.label)}</span><span class="facet-count">${count}</span></button>`;
}

function renderSidebarHtml(entries: readonly ExploreEntry[], state: ExploreState): string {
  const groups: readonly { key: FilterKey; title: string; options: readonly Option[] }[] = [
    { key: "machine", title: "Machine type", options: [...MACHINE_TYPES, OTHER_MACHINE] },
    { key: "partKind", title: "Parts", options: PART_KINDS },
    {
      key: "license",
      title: "Licence",
      options: optionsFromCounts(countBy(entries, "license"), (id) => id),
    },
    {
      key: "format",
      title: "Includes",
      options: optionsFromCounts(countBy(entries, "format"), (id) => id.toUpperCase()),
    },
    {
      key: "tier",
      title: "Verification",
      options: Object.entries(TIER_LABELS).map(([id, label]) => ({ id, label })),
    },
    {
      key: "tag",
      title: "Tags",
      options: optionsFromCounts(countBy(entries, "tag"), (id) => id).slice(0, MAX_TAGS),
    },
  ];
  return groups
    .map(({ key, title, options }) => {
      const counts = countBy(entries, key);
      const all = filterButton(key, { id: "all", label: "All" }, entries.length, state[key]);
      const rows = options
        .map((option) => filterButton(key, option, counts.get(option.id) ?? 0, state[key]))
        .join("");
      return `<div class="facet-group" role="group" aria-label="${title}"><h2>${title}</h2>${all}${rows}</div>`;
    })
    .join("");
}

function renderCollectionsHtml(entries: readonly ExploreEntry[], state: ExploreState): string {
  const counts = countBy(entries, "machine");
  return MACHINE_TYPES.map((type) => {
    const on = state.machine === type.id;
    const count = counts.get(type.id) ?? 0;
    return `<button type="button" class="collection${on ? " on" : ""}" aria-pressed="${on}" data-filter="machine" data-value="${type.id}">
      <span class="collection-label">${escapeHtml(type.label)}</span>
      <span class="collection-count">${count} ${count === 1 ? "design" : "designs"}</span>
    </button>`;
  }).join("");
}

function renderCardHtml(entry: ExploreEntry): string {
  const owner = escapeHtml(entry.owner);
  const slug = escapeHtml(entry.slug);
  const href = `/@${encodeURIComponent(entry.owner)}/${encodeURIComponent(entry.slug)}`;
  const machine =
    MACHINE_TYPES.find((type) => type.id === entry.machineType)?.label ?? OTHER_MACHINE.label;
  const features = PART_KINDS.filter((kind) => entry.partKinds.includes(kind.id))
    .map((kind) => kind.label)
    .join(" · ");
  return `
    <article class="repo-card">
      <a class="repo-thumb" href="${href}" data-nav="repo" data-owner="${owner}" data-slug="${slug}">
        <span class="repo-thumb-empty">Preview unavailable</span>
        <span class="repo-thumb-badge">${escapeHtml(entry.sourceFormat.toUpperCase())}</span>
        ${entry.envelope ? `<span class="repo-thumb-size">${escapeHtml(entry.envelope)}</span>` : ""}
      </a>
      <div class="repo-card-body">
        <a class="repo-card-title-link" href="${href}" data-nav="repo" data-owner="${owner}" data-slug="${slug}">
          <h3 class="repo-card-title">${escapeHtml(entry.title)}</h3>
        </a>
        <a class="repo-handle-link" href="/@${encodeURIComponent(entry.owner)}" data-nav="profile" data-owner="${owner}">@${owner}</a>
        <p class="repo-card-summary">${escapeHtml(entry.summary)}</p>
        <p class="repo-card-features">${escapeHtml(features ? `${machine} · ${features}` : machine)}</p>
        <div class="repo-card-foot">
          <span class="tier-badge tier-${entry.verificationTier}">${TIER_LABELS[entry.verificationTier]}</span>
          <span>${escapeHtml(entry.license)}</span>
          <span>★ ${entry.stars} · ↓ ${entry.installs}</span>
        </div>
      </div>
    </article>
  `;
}

function renderResultsHtml(entries: readonly ExploreEntry[]): string {
  if (entries.length === 0) {
    return `<div class="empty-state">
      <h2>No matching designs</h2>
      <p>Change the search or clear a filter.</p>
    </div>`;
  }
  return entries.map(renderCardHtml).join("");
}

function countLabel(shown: number, total: number): string {
  return shown === total ? `${total} designs` : `${shown} of ${total} designs`;
}

export function renderExploreView(
  main: HTMLElement,
  entries: readonly ExploreEntry[],
  state: ExploreState,
  onStateChange: (next: ExploreState) => void,
): void {
  const filtered = filterExploreEntries(entries, state);
  const toggle = (name: "sort" | "view", value: string, label: string): string => {
    const on = state[name] === value;
    return `<button type="button" class="chip${on ? " on" : ""}" aria-pressed="${on}" data-toggle="${name}" data-value="${value}">${label}</button>`;
  };

  main.innerHTML = `
    <section class="explore-head">
      <div>
        <h1>Explore</h1>
        <p class="explore-lead">Public designs from every maker on the registry, by the machine they belong to and the parts in them.</p>
      </div>
      <a class="btn btn-primary" href="https://studio.archee.studio" target="_blank" rel="noopener noreferrer">Publish from Studio ↗</a>
    </section>

    <input type="search" class="search-input explore-search" data-role="explore-search"
      placeholder="Search designs, @makers, standards or materials" value="${escapeHtml(state.query)}" aria-label="Search designs" />

    <section class="collections" aria-label="Machine types">${renderCollectionsHtml(entries, state)}</section>

    <div class="explore-layout">
      <aside class="facets" aria-label="Filters">${renderSidebarHtml(entries, state)}</aside>
      <div>
        <div class="explore-toolbar">
          <span class="meta-pill" role="status" data-role="explore-count">${countLabel(filtered.length, entries.length)}</span>
          <div class="chip-row">${toggle("sort", "popular", "Popular")}${toggle("sort", "new", "New")}</div>
          <div class="chip-row">${toggle("view", "grid", "Grid")}${toggle("view", "list", "List")}</div>
        </div>
        <section class="repo-grid${state.view === "list" ? " as-list" : ""}" data-role="repo-grid" aria-label="Designs">
          ${renderResultsHtml(filtered)}
        </section>
      </div>
    </div>
  `;

  let current = state;
  const search = main.querySelector<HTMLInputElement>('[data-role="explore-search"]');
  search?.addEventListener("input", () => {
    current = { ...current, query: search.value };
    onStateChange(current);
    const next = filterExploreEntries(entries, current);
    const grid = main.querySelector<HTMLElement>('[data-role="repo-grid"]');
    if (grid) grid.innerHTML = renderResultsHtml(next);
    const count = main.querySelector<HTMLElement>('[data-role="explore-count"]');
    if (count) count.textContent = countLabel(next.length, entries.length);
  });

  const apply = (next: ExploreState): void => {
    onStateChange(next);
    renderExploreView(main, entries, next, onStateChange);
  };
  for (const button of main.querySelectorAll<HTMLButtonElement>("button[data-filter]")) {
    button.addEventListener("click", () => {
      const key = FILTER_KEYS.find((k) => k === button.dataset.filter);
      const value = button.dataset.value;
      if (key && value !== undefined) apply({ ...current, [key]: value });
    });
  }
  for (const button of main.querySelectorAll<HTMLButtonElement>("button[data-toggle]")) {
    button.addEventListener("click", () => {
      const { toggle: name, value } = button.dataset;
      if (name === "sort" && (value === "popular" || value === "new")) {
        apply({ ...current, sort: value });
      }
      if (name === "view" && (value === "grid" || value === "list")) {
        apply({ ...current, view: value });
      }
    });
  }
}
