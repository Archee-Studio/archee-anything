import { escapeHtml } from "../lib/html";
import { initialsForHandle, type CreatorProfile } from "../lib/users";

export function filterCreators(
  profiles: readonly CreatorProfile[],
  query: string,
): CreatorProfile[] {
  const token = query.trim().toLowerCase();
  if (!token) return [...profiles];
  return profiles.filter((p) =>
    [p.handle, p.displayName, p.bio, p.role, p.location].join(" ").toLowerCase().includes(token),
  );
}

function renderCreatorCardsHtml(profiles: readonly CreatorProfile[], query: string): string {
  if (profiles.length === 0) {
    return `<div class="empty-state">
      <h2>No matching creators</h2>
      <p>No users match "${escapeHtml(query)}".</p>
    </div>`;
  }
  return profiles
    .map((profile) => {
      const href = `/@${encodeURIComponent(profile.handle)}`;
      return `
        <a class="creator-card" href="${href}" data-nav="profile" data-owner="${escapeHtml(profile.handle)}">
          <div class="creator-card-head">
            <span class="avatar-circle">${escapeHtml(initialsForHandle(profile.handle))}</span>
            <div class="creator-meta">
              <h2>${escapeHtml(profile.displayName)}</h2>
              <span class="repo-handle">@${escapeHtml(profile.handle)} · ${escapeHtml(profile.role)}</span>
            </div>
          </div>
          <p class="repo-card-summary">${escapeHtml(profile.bio)}</p>
          <div class="creator-stats">
            <span><strong>${profile.repos.length}</strong> repos</span>
            <span><strong>${profile.totalStars}</strong> stars</span>
            <span><strong>${profile.totalInstalls}</strong> installs</span>
            <span><strong>${profile.builtCount}</strong> built</span>
          </div>
        </a>
      `;
    })
    .join("");
}

export function renderUsersView(
  main: HTMLElement,
  profiles: readonly CreatorProfile[],
  query: string,
  onQueryChange: (next: string) => void,
): void {
  const filtered = filterCreators(profiles, query);
  main.innerHTML = `
    <section class="page-hero">
      <div>
        <div class="page-kicker">Community Directory</div>
        <h1>Engineers & Contributors</h1>
        <p class="page-lead">Browse creators publishing verified .arcl parts, assemblies, and engineering drawings on Archee Anything.</p>
      </div>
      <div class="page-hero-actions">
        <a class="btn primary" href="/share" data-nav="share">Share a design</a>
        <a class="btn" href="/explore" data-nav="explore">Explore repos</a>
      </div>
    </section>

    <section class="page-controls">
      <div class="page-search-row">
        <input
          type="search"
          class="search-input page-search"
          data-role="users-search"
          placeholder="Search @handle, name, or specialty…"
          value="${escapeHtml(query)}"
          aria-label="Search creators"
        />
        <span class="meta-pill">${filtered.length} / ${profiles.length} users</span>
      </div>
    </section>

    <section class="creator-grid" data-role="creator-grid">
      ${renderCreatorCardsHtml(filtered, query)}
    </section>
  `;

  const input = main.querySelector<HTMLInputElement>('[data-role="users-search"]');
  input?.addEventListener("input", () => {
    onQueryChange(input.value);
    const next = filterCreators(profiles, input.value);
    const grid = main.querySelector<HTMLElement>('[data-role="creator-grid"]');
    if (grid) grid.innerHTML = renderCreatorCardsHtml(next, input.value);
    const pill = main.querySelector<HTMLElement>(".page-search-row .meta-pill");
    if (pill) pill.textContent = `${next.length} / ${profiles.length} users`;
  });
}
