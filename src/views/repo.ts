import type { AnythingRepositoryCard, AnythingRepositoryView } from "../lib/commons-api";
import type { GeometryViewport } from "../lib/geometry-seam";
import { escapeHtml } from "../lib/html";
import type { Preview3DController } from "../lib/preview3d";
import { repoTabPath } from "../lib/routes";
import type { CatalogPart, ParametricParams, RepoTab } from "../types";

export interface RepoViewContext {
  owner: string;
  slug: string;
  part: CatalogPart;
  card: AnythingRepositoryCard | null;
  detail: AnythingRepositoryView | null;
  tab: RepoTab;
  params: ParametricParams;
  apiBase: string;
  preview3d: Preview3DController | null;
  viewport2d: GeometryViewport | null;
  onTabChange: (tab: RepoTab) => void;
  onParamsChange: (next: ParametricParams) => void;
}

export function disposeRepoView(ctx: Pick<RepoViewContext, "preview3d" | "viewport2d">): void {
  ctx.preview3d?.dispose();
  ctx.preview3d = null;
  ctx.viewport2d?.dispose();
  ctx.viewport2d = null;
}

export function renderRepoView(main: HTMLElement, ctx: RepoViewContext): void {
  disposeRepoView(ctx);
  const repo = ctx.detail;
  if (!repo) {
    main.innerHTML = '<div class="empty-state" role="status">Loading repository…</div>';
    return;
  }
  const revisions = repo.revisions
    .map(
      (revision) =>
        `<tr><td>${escapeHtml(revision.version)}</td><td>${escapeHtml(revision.created_at)}</td><td>${revision.size_bytes} bytes</td></tr>`,
    )
    .join("");
  main.innerHTML = `<div class="repo-crumb"><a href="/explore" data-nav="explore">← Explore</a><span>/</span><strong>@${escapeHtml(repo.owner)}/${escapeHtml(repo.slug)}</strong></div>
    <section class="repo-header"><div><h1>${escapeHtml(repo.title)}</h1><p class="repo-desc">${escapeHtml(repo.summary)}</p><div class="badge-row"><span class="meta-pill">${escapeHtml(repo.license)}</span><span class="meta-pill">${escapeHtml(repo.visibility)}</span><span class="meta-pill">★ ${repo.stars} · ↓ ${repo.installs}</span></div></div>
    <div class="repo-header-actions"><button type="button" class="btn btn-sm" data-action="fork">Fork</button></div></section>
    <div data-role="fork-feedback" role="status" aria-live="polite"></div>
    <section class="specs-card"><h2>About</h2><p>${escapeHtml(repo.readme)}</p><p>Source files and design previews are not available yet.</p></section>
    <section class="specs-card"><h2>Revisions</h2>${revisions ? `<table class="data-table"><thead><tr><th>Version</th><th>Date</th><th>Size</th></tr></thead><tbody>${revisions}</tbody></table>` : "<p>No revisions available.</p>"}</section>`;
  const forkButton = main.querySelector<HTMLButtonElement>('[data-action="fork"]');
  const feedback = main.querySelector<HTMLElement>('[data-role="fork-feedback"]');
  forkButton?.addEventListener("click", () => {
    if (!feedback) return;
    forkButton.disabled = true;
    feedback.textContent = "Creating a private fork in your Archee account…";
    void fetch(
      `${ctx.apiBase.replace(/\/+$/, "")}/v1/anything/${encodeURIComponent(ctx.owner)}/${encodeURIComponent(ctx.slug)}/fork`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibility: "private" }),
      },
    )
      .then(async (response) => {
        if (response.status === 401) {
          feedback.innerHTML =
            'Sign in or create an account in <a href="https://studio.archee.studio/login" target="_blank" rel="noopener noreferrer">Archee Studio ↗</a>, then return here and try again.';
        } else if (response.status === 409) {
          feedback.textContent = "A repository with this name already exists in your account.";
        } else if (!response.ok) {
          feedback.textContent = `Could not create the fork (${response.status}). Please try again.`;
        } else {
          const result: unknown = await response.json().catch(() => null);
          if (
            !result ||
            typeof result !== "object" ||
            !("owner" in result) ||
            !("slug" in result) ||
            typeof result.owner !== "string" ||
            typeof result.slug !== "string" ||
            !result.owner ||
            !result.slug
          ) {
            feedback.textContent =
              "The fork was created, but its address was unavailable. Check your account before retrying.";
            return;
          }
          const href = repoTabPath(result.owner, result.slug, "3d");
          feedback.innerHTML = `Private fork created. <a href="${escapeHtml(href)}">Open your fork →</a>`;
        }
      })
      .catch(() => {
        feedback.textContent = "Could not reach Archee. Check your connection and try again.";
      })
      .finally(() => {
        forkButton.disabled = false;
      });
  });
}
