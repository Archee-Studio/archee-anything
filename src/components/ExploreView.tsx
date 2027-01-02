"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { OwnerAvatar } from "@/components/OwnerAvatar";
import { useRegistry } from "@/components/RegistryProvider";
import {
  TIER_LABELS,
  countExploreBy,
  exploreFacetGroups,
  filterExploreEntries,
  initialExploreState,
  type ExploreEntry,
  type ExploreFilterKey,
  type ExploreState,
} from "@/lib/explore";
import { MACHINE_TYPES, OTHER_MACHINE, PART_KINDS } from "@/lib/taxonomy";

function countLabel(shown: number, total: number): string {
  return shown === total ? `${total} designs` : `${shown} of ${total} designs`;
}

function ExploreCard({ entry }: { entry: ExploreEntry }) {
  const href = `/@${encodeURIComponent(entry.owner)}/${encodeURIComponent(entry.slug)}`;
  const profileHref = `/@${encodeURIComponent(entry.owner)}`;
  const machine =
    MACHINE_TYPES.find((type) => type.id === entry.machineType)?.label ?? OTHER_MACHINE.label;
  const features = PART_KINDS.filter((kind) => entry.partKinds.includes(kind.id))
    .map((kind) => kind.label)
    .join(" · ");

  return (
    <article className="repo-card">
      <Link className="repo-thumb" href={href}>
        <span className="repo-thumb-empty">Preview unavailable</span>
        <span className="repo-thumb-badge">{entry.sourceFormat.toUpperCase()}</span>
        {entry.envelope ? <span className="repo-thumb-size">{entry.envelope}</span> : null}
      </Link>
      <div className="repo-card-body">
        <Link className="repo-card-title-link" href={href}>
          <h3 className="repo-card-title">{entry.title}</h3>
        </Link>
        <Link className="repo-handle-link repo-handle-with-avatar" href={profileHref}>
          <OwnerAvatar handle={entry.owner} size="sm" />
          <span>@{entry.owner}</span>
        </Link>
        <p className="repo-card-summary">{entry.summary}</p>
        <p className="repo-card-features">{features ? `${machine} · ${features}` : machine}</p>
        <div className="repo-card-foot">
          <span className={`tier-badge tier-${entry.verificationTier}`}>
            {TIER_LABELS[entry.verificationTier]}
          </span>
          <span>{entry.license}</span>
          <span>
            ★ {entry.stars} · ↓ {entry.installs}
          </span>
        </div>
      </div>
    </article>
  );
}

export function ExploreView({ initialQuery = "" }: { initialQuery?: string }) {
  const { status, error, entries, retry } = useRegistry();
  const [state, setState] = useState<ExploreState>(() => initialExploreState(initialQuery));

  const machineCounts = useMemo(() => countExploreBy(entries, "machine"), [entries]);
  const facetGroups = useMemo(() => exploreFacetGroups(entries), [entries]);
  const filtered = useMemo(() => filterExploreEntries(entries, state), [entries, state]);

  if (status === "loading") {
    return (
      <div className="empty-state" role="status">
        Loading repositories…
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="empty-state" role="alert">
        <h2>Repositories unavailable</h2>
        <p>{error}</p>
        <button type="button" className="btn" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }

  const updateFilter = (key: ExploreFilterKey, value: string): void => {
    setState((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <>
      <section className="explore-head">
        <div>
          <h1>Explore</h1>
          <p className="explore-lead">
            Public designs from every maker on the registry, by the machine they belong to and the
            parts in them.
          </p>
        </div>
        <a
          className="btn btn-primary"
          href="https://studio.archee.studio"
          target="_blank"
          rel="noopener noreferrer"
        >
          Publish from Studio ↗
        </a>
      </section>

      <input
        type="search"
        className="search-input explore-search"
        placeholder="Search designs, @makers, standards or materials"
        value={state.query}
        onChange={(event) => setState((prev) => ({ ...prev, query: event.target.value }))}
        aria-label="Search designs"
      />

      <section className="collections" aria-label="Machine types">
        {MACHINE_TYPES.map((type) => {
          const on = state.machine === type.id;
          const count = machineCounts.get(type.id) ?? 0;
          return (
            <button
              key={type.id}
              type="button"
              className={`collection${on ? " on" : ""}`}
              aria-pressed={on}
              onClick={() => updateFilter("machine", type.id)}
            >
              <span className="collection-label">{type.label}</span>
              <span className="collection-count">
                {count} {count === 1 ? "design" : "designs"}
              </span>
            </button>
          );
        })}
      </section>

      <div className="explore-layout">
        <aside className="facets" aria-label="Filters">
          {facetGroups.map((group) => (
            <div className="facet-group" role="group" aria-label={group.title} key={group.key}>
              <h2>{group.title}</h2>
              <button
                type="button"
                className={`facet${state[group.key] === "all" ? " on" : ""}`}
                aria-pressed={state[group.key] === "all"}
                onClick={() => updateFilter(group.key, "all")}
              >
                <span>All</span>
                <span className="facet-count">{entries.length}</span>
              </button>
              {group.options.map((option) => {
                const on = state[group.key] === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={`facet${on ? " on" : ""}`}
                    aria-pressed={on}
                    onClick={() => updateFilter(group.key, option.id)}
                  >
                    <span>{option.label}</span>
                    <span className="facet-count">{group.counts.get(option.id) ?? 0}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        <div>
          <div className="explore-toolbar">
            <span className="meta-pill" role="status">
              {countLabel(filtered.length, entries.length)}
            </span>
            <div className="chip-row">
              <button
                type="button"
                className={`chip${state.sort === "popular" ? " on" : ""}`}
                aria-pressed={state.sort === "popular"}
                onClick={() => setState((prev) => ({ ...prev, sort: "popular" }))}
              >
                Popular
              </button>
              <button
                type="button"
                className={`chip${state.sort === "new" ? " on" : ""}`}
                aria-pressed={state.sort === "new"}
                onClick={() => setState((prev) => ({ ...prev, sort: "new" }))}
              >
                New
              </button>
            </div>
            <div className="chip-row">
              <button
                type="button"
                className={`chip${state.view === "grid" ? " on" : ""}`}
                aria-pressed={state.view === "grid"}
                onClick={() => setState((prev) => ({ ...prev, view: "grid" }))}
              >
                Grid
              </button>
              <button
                type="button"
                className={`chip${state.view === "list" ? " on" : ""}`}
                aria-pressed={state.view === "list"}
                onClick={() => setState((prev) => ({ ...prev, view: "list" }))}
              >
                List
              </button>
            </div>
          </div>

          <section
            className={`repo-grid${state.view === "list" ? " as-list" : ""}`}
            aria-label="Designs"
          >
            {filtered.length === 0 ? (
              <div className="empty-state">
                <h2>No matching designs</h2>
                <p>Change the search or clear a filter.</p>
              </div>
            ) : (
              filtered.map((entry) => (
                <ExploreCard key={`${entry.owner}/${entry.slug}`} entry={entry} />
              ))
            )}
          </section>
        </div>
      </div>
    </>
  );
}
