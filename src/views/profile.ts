import { escapeHtml } from "../lib/html";
import { renderPartThumbSvg } from "../lib/preview3d";
import { initialsForHandle, type CreatorProfile } from "../lib/users";
import type { ProfileTab } from "../types";
import type { ExploreEntry } from "./explore";

function renderProfileReposHtml(repos: readonly ExploreEntry[]): string {
  if (repos.length === 0) {
    return `<div class="empty-state">
      <h2>No repositories here yet</h2>
      <p>Publish a checked .arcl design to populate this profile.</p>
    </div>`;
  }
  return repos
    .map((entry) => {
      const href = `/@${encodeURIComponent(entry.owner)}/${encodeURIComponent(entry.slug)}`;
      const tierClass =
        entry.verificationTier === "built"
          ? "tier-built"
          : entry.verificationTier === "drawing"
            ? "tier-drawing"
            : "tier-arc";
      const tierLabel =
        entry.verificationTier === "built"
          ? "Shop-Proven"
          : entry.verificationTier === "drawing"
            ? "Checked Drawing"
            : ".arcl Verified";
      return `
        <a class="repo-card" href="${href}" data-nav="repo" data-owner="${escapeHtml(entry.owner)}" data-slug="${escapeHtml(entry.slug)}">
          <div class="repo-thumb">
            ${renderPartThumbSvg(entry.part)}
            <span class="repo-thumb-badge">${escapeHtml(entry.sourceFormat.toUpperCase())}</span>
          </div>
          <div class="repo-card-body">
            <div class="repo-card-top">
              <span class="repo-handle">${escapeHtml(entry.slug)}</span>
              <span class="tier-badge ${tierClass}">${tierLabel}</span>
            </div>
            <h2 class="repo-card-title">${escapeHtml(entry.title)}</h2>
            <p class="repo-card-summary">${escapeHtml(entry.summary)}</p>
            <div class="repo-card-foot">
              <span>${escapeHtml(entry.license)}</span>
              <span>★ ${entry.stars} · ↓ ${entry.installs}</span>
            </div>
          </div>
        </a>
      `;
    })
    .join("");
}

export function renderProfileView(
  main: HTMLElement,
  handle: string,
  profile: CreatorProfile | null,
  allEntries: readonly ExploreEntry[],
  tab: ProfileTab,
  onTabChange: (next: ProfileTab) => void,
): void {
  if (!profile) {
    main.innerHTML = `
      <div class="repo-crumb">
        <a href="/users" data-nav="users">← Users</a>
        <span>/</span>
        <strong>@${escapeHtml(handle)}</strong>
      </div>
      <div class="empty-state">
        <h2>Creator @${escapeHtml(handle)} not found</h2>
        <p>No public repositories are published under this handle yet.</p>
        <div class="page-hero-actions" style="justify-content:center;margin-top:12px;">
          <a class="btn" href="/users" data-nav="users">Browse users</a>
          <a class="btn primary" href="/explore" data-nav="explore">Explore all repos</a>
        </div>
      </div>
    `;
    return;
  }

  const base = `/@${encodeURIComponent(profile.handle)}`;
  const shown = profile.repos;

  main.innerHTML = `
    <div class="repo-crumb">
      <a href="/users" data-nav="users">← Users</a>
      <span>/</span>
      <strong>@${escapeHtml(profile.handle)}</strong>
    </div>

    <section class="profile-hero">
      <div class="profile-id">
        <span class="avatar-circle lg">${escapeHtml(initialsForHandle(profile.handle))}</span>
        <div>
          <div class="badge-row">
            <span class="tier-badge tier-arc">${escapeHtml(profile.role)}</span>
            <span class="meta-pill">${escapeHtml(profile.location)}</span>
          </div>
          <h1>${escapeHtml(profile.displayName)}</h1>
          <div class="repo-handle">@${escapeHtml(profile.handle)}</div>
          <p class="repo-desc">${escapeHtml(profile.bio)}</p>
        </div>
      </div>
      <div class="profile-kpis">
        <div class="metric-box"><div class="metric-k">Repos</div><div class="metric-v">${profile.repos.length}</div></div>
        <div class="metric-box"><div class="metric-k">Stars</div><div class="metric-v">${profile.totalStars}</div></div>
        <div class="metric-box"><div class="metric-k">Installs</div><div class="metric-v">${profile.totalInstalls}</div></div>
        <div class="metric-box"><div class="metric-k">Shop-Proven</div><div class="metric-v">${profile.builtCount}</div></div>
      </div>
    </section>

    <nav class="repo-tabs" aria-label="Profile views">
      <a class="repo-tab${tab === "repos" ? " active" : ""}" href="${base}" data-profile-tab="repos">Repositories (${profile.repos.length})</a>
      <a class="repo-tab${tab === "starred" ? " active" : ""}" href="${base}/starred" data-profile-tab="starred">Starred</a>
    </nav>

    <section class="repo-grid">
      ${tab === "starred" ? "<p>Starred repositories are not available yet.</p>" : renderProfileReposHtml(shown)}
    </section>
  `;

  for (const link of main.querySelectorAll<HTMLAnchorElement>("a[data-profile-tab]")) {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const next = link.dataset.profileTab;
      if (next === "repos" || next === "starred") {
        onTabChange(next);
      }
    });
  }
}
