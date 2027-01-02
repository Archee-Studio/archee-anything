"use client";

import Link from "next/link";
import { useMemo } from "react";

import { OwnerAvatar } from "@/components/OwnerAvatar";
import { PartThumbSvg } from "@/components/PartThumbSvg";
import { useRegistry } from "@/components/RegistryProvider";
import { TIER_LABELS, type ExploreEntry } from "@/lib/explore";
import { buildCreatorDirectory, findCreatorByHandle } from "@/lib/users";
import type { ProfileTab } from "@/types";

function ProfileRepoCards({ repos }: { repos: readonly ExploreEntry[] }) {
  if (repos.length === 0) {
    return (
      <div className="empty-state">
        <h2>No repositories here yet</h2>
        <p>Publish a checked .arcl design to populate this profile.</p>
      </div>
    );
  }

  return (
    <>
      {repos.map((entry) => {
        const href = `/@${encodeURIComponent(entry.owner)}/${encodeURIComponent(entry.slug)}`;
        return (
          <Link key={`${entry.owner}/${entry.slug}`} className="repo-card" href={href}>
            <div className="repo-thumb">
              <PartThumbSvg part={entry.part} />
              <span className="repo-thumb-badge">{entry.sourceFormat.toUpperCase()}</span>
            </div>
            <div className="repo-card-body">
              <div className="repo-card-top">
                <span className="repo-handle">{entry.slug}</span>
                <span className={`tier-badge tier-${entry.verificationTier}`}>
                  {TIER_LABELS[entry.verificationTier]}
                </span>
              </div>
              <h2 className="repo-card-title">{entry.title}</h2>
              <p className="repo-card-summary">{entry.summary}</p>
              <div className="repo-card-foot">
                <span>{entry.license}</span>
                <span>
                  ★ {entry.stars} · ↓ {entry.installs}
                </span>
              </div>
            </div>
          </Link>
        );
      })}
    </>
  );
}

export function ProfileView({ handle, tab }: { handle: string; tab: ProfileTab }) {
  const { status, error, entries, retry } = useRegistry();

  const profile = useMemo(() => {
    const profiles = buildCreatorDirectory(entries);
    return findCreatorByHandle(profiles, handle);
  }, [entries, handle]);

  if (status === "loading") {
    return (
      <div className="empty-state" role="status">
        Loading creator profile…
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="empty-state" role="alert">
        <h2>Profile unavailable</h2>
        <p>{error}</p>
        <button type="button" className="btn" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }

  if (!profile) {
    return (
      <>
        <div className="repo-crumb">
          <Link href="/users">← Users</Link>
          <span>/</span>
          <strong>@{handle}</strong>
        </div>
        <div className="empty-state">
          <h2>Creator @{handle} not found</h2>
          <p>No public repositories are published under this handle yet.</p>
          <div className="page-hero-actions" style={{ justifyContent: "center", marginTop: 12 }}>
            <Link className="btn" href="/users">
              Browse users
            </Link>
            <Link className="btn primary" href="/explore">
              Explore all repos
            </Link>
          </div>
        </div>
      </>
    );
  }

  const base = `/@${encodeURIComponent(profile.handle)}`;

  return (
    <>
      <div className="repo-crumb">
        <Link href="/users">← Users</Link>
        <span>/</span>
        <strong>@{profile.handle}</strong>
      </div>

      <section className="profile-hero">
        <div className="profile-id">
          <OwnerAvatar handle={profile.handle} size="lg" />
          <div>
            <div className="badge-row">
              <span className="tier-badge tier-arc">{profile.role}</span>
              <span className="meta-pill">{profile.location}</span>
            </div>
            <h1>{profile.displayName}</h1>
            <div className="repo-handle">@{profile.handle}</div>
            <p className="repo-desc">{profile.bio}</p>
          </div>
        </div>
        <div className="profile-kpis">
          <div className="metric-box">
            <div className="metric-k">Repos</div>
            <div className="metric-v">{profile.repos.length}</div>
          </div>
          <div className="metric-box">
            <div className="metric-k">Stars</div>
            <div className="metric-v">{profile.totalStars}</div>
          </div>
          <div className="metric-box">
            <div className="metric-k">Installs</div>
            <div className="metric-v">{profile.totalInstalls}</div>
          </div>
          <div className="metric-box">
            <div className="metric-k">Shop-Proven</div>
            <div className="metric-v">{profile.builtCount}</div>
          </div>
        </div>
      </section>

      <nav className="repo-tabs" aria-label="Profile views">
        <Link className={`repo-tab${tab === "repos" ? " active" : ""}`} href={base}>
          Repositories ({profile.repos.length})
        </Link>
        <Link className={`repo-tab${tab === "starred" ? " active" : ""}`} href={`${base}/starred`}>
          Starred
        </Link>
      </nav>

      <section className="repo-grid">
        {tab === "starred" ? (
          <p>Starred repositories are not available yet.</p>
        ) : (
          <ProfileRepoCards repos={profile.repos} />
        )}
      </section>
    </>
  );
}
