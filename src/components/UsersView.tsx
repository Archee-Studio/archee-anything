"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { OwnerAvatar } from "@/components/OwnerAvatar";
import { useRegistry } from "@/components/RegistryProvider";
import { buildCreatorDirectory, filterCreators } from "@/lib/users";

export function UsersView({ initialQuery = "" }: { initialQuery?: string }) {
  const { status, error, entries, retry } = useRegistry();
  const [query, setQuery] = useState(initialQuery);

  const profiles = useMemo(() => buildCreatorDirectory(entries), [entries]);
  const filtered = useMemo(() => filterCreators(profiles, query), [profiles, query]);

  if (status === "loading") {
    return (
      <div className="empty-state" role="status">
        Loading creators…
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="empty-state" role="alert">
        <h2>Creators unavailable</h2>
        <p>{error}</p>
        <button type="button" className="btn" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }

  return (
    <>
      <section className="page-hero">
        <div>
          <div className="page-kicker">Community Directory</div>
          <h1>Engineers &amp; Contributors</h1>
          <p className="page-lead">
            Browse creators publishing verified .arcl parts, assemblies, and engineering drawings on
            Archee Anything.
          </p>
        </div>
        <div className="page-hero-actions">
          <Link className="btn primary" href="/share">
            Share a design
          </Link>
          <Link className="btn" href="/explore">
            Explore repos
          </Link>
        </div>
      </section>

      <section className="page-controls">
        <div className="page-search-row">
          <input
            type="search"
            className="search-input page-search"
            placeholder="Search @handle, name, or specialty…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search creators"
          />
          <span className="meta-pill">
            {filtered.length} / {profiles.length} users
          </span>
        </div>
      </section>

      <section className="creator-grid">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <h2>No matching creators</h2>
            <p>No users match &quot;{query}&quot;.</p>
          </div>
        ) : (
          filtered.map((profile) => (
            <Link
              key={profile.handle}
              className="creator-card"
              href={`/@${encodeURIComponent(profile.handle)}`}
            >
              <div className="creator-card-head">
                <OwnerAvatar handle={profile.handle} size="md" />
                <div className="creator-meta">
                  <h2>{profile.displayName}</h2>
                  <span className="repo-handle">
                    @{profile.handle} · {profile.role}
                  </span>
                </div>
              </div>
              <p className="repo-card-summary">{profile.bio}</p>
              <div className="creator-stats">
                <span>
                  <strong>{profile.repos.length}</strong> repos
                </span>
                <span>
                  <strong>{profile.totalStars}</strong> stars
                </span>
                <span>
                  <strong>{profile.totalInstalls}</strong> installs
                </span>
                <span>
                  <strong>{profile.builtCount}</strong> built
                </span>
              </div>
            </Link>
          ))
        )}
      </section>
    </>
  );
}
