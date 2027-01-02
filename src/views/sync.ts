import {
  buildConnection,
  buildPublishRequest,
  GitHubSyncError,
  loadConnections,
  loadGitHubRepo,
  publishBundle,
  removeConnection,
  slugifyRepoSlug,
  syncGitHubRepo,
  upsertConnection,
  type GitHubConnection,
  type GitHubSyncPreview,
  type PublishBundleRequest,
  type RepoVisibility,
} from "../lib/github-sync";
import { escapeHtml } from "../lib/html";
import { repoTabPath } from "../lib/routes";
import type { AnythingFetcher } from "../lib/upload-client";

export interface SyncViewContext {
  apiBase: string;
  fetcher?: AnythingFetcher;
}

type SyncStatusKind = "idle" | "live" | "ok" | "error";

type SyncFlowState =
  | { phase: "idle" }
  | { phase: "loading_preview"; requestId: number; stage: string }
  | { phase: "preview_ready"; preview: GitHubSyncPreview; stage: string }
  | { phase: "publishing"; requestId: number; preview: GitHubSyncPreview; stage: string }
  | {
      phase: "synced";
      preview: GitHubSyncPreview;
      orgSlug: string;
      repoSlug: string;
      version: string;
    }
  | {
      phase: "error";
      preview: GitHubSyncPreview | null;
      message: string;
      action?: "sign_in" | "focus_url" | "retry";
    };

const ICON_EYE = `<svg class="sync-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>`;
const ICON_SYNC = `<svg class="sync-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 1-15.4 6.4L3 16"/><path d="M3 12a9 9 0 0 1 15.4-6.4L21 8"/><path d="M21 3v5h-5"/><path d="M3 21v-5h5"/></svg>`;
const ICON_EXTERNAL = `<svg class="sync-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`;

export function isImeEnter(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestamp(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date
    .toISOString()
    .replace("T", " ")
    .replace(/\.\d+Z$/, " UTC");
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return "Sync failed.";
}

function renderStatusContent(kind: SyncStatusKind, html: string): string {
  return `<span class="state-dot" data-state="${kind}" aria-hidden="true"></span><span>${html}</span>`;
}

function renderPreviewSkeleton(): string {
  return `<div class="sync-skeleton" role="status" aria-label="Reading GitHub repository">
    <div class="sync-skeleton-bar sync-skeleton-line"></div>
    <div class="sync-skeleton-bar sync-skeleton-line short"></div>
    <div class="sync-skeleton-rows">
      <div class="sync-skeleton-row"><div class="sync-skeleton-bar sync-skeleton-path"></div><div class="sync-skeleton-bar sync-skeleton-size"></div></div>
      <div class="sync-skeleton-row"><div class="sync-skeleton-bar sync-skeleton-path"></div><div class="sync-skeleton-bar sync-skeleton-size"></div></div>
      <div class="sync-skeleton-row"><div class="sync-skeleton-bar sync-skeleton-path"></div><div class="sync-skeleton-bar sync-skeleton-size"></div></div>
    </div>
  </div>`;
}

export function renderConnectionRows(connections: readonly GitHubConnection[]): string {
  if (connections.length === 0) {
    return `<div class="sync-empty-panel">
      <p>No repositories connected yet. Preview a GitHub repository and sync it to keep it here.</p>
      <button type="button" class="btn btn-sm" data-action="focus-repo-url">Connect a repository</button>
    </div>`;
  }
  return connections
    .map((conn) => {
      const githubUrl = `https://github.com/${encodeURIComponent(conn.owner)}/${encodeURIComponent(conn.repo)}`;
      const targetHref = repoTabPath(conn.targetOwner, conn.targetSlug, "3d");
      const shortSha = conn.lastCommitSha.slice(0, 7);
      return `<div class="sync-connection-row" data-connection="${escapeHtml(conn.fullName)}">
        <div class="sync-connection-main">
          <div class="sync-connection-title">
            <a class="sync-connection-repo" href="${escapeHtml(githubUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(conn.fullName)} ${ICON_EXTERNAL}</a>
            <span class="sync-code-chip">${escapeHtml(shortSha)}</span>
            <span class="meta-pill">${escapeHtml(conn.visibility)}</span>
          </div>
          <div class="sync-connection-meta">
            <span>Branch ${escapeHtml(conn.ref)}</span>
            ${conn.pathPrefix ? `<span>Folder ${escapeHtml(conn.pathPrefix)}</span>` : ""}
            <span>Synced ${escapeHtml(formatTimestamp(conn.lastSyncedAt))}</span>
            <span>v${escapeHtml(conn.lastVersion)}</span>
            <a href="${escapeHtml(targetHref)}" data-nav="repo" data-owner="${escapeHtml(conn.targetOwner)}" data-slug="${escapeHtml(conn.targetSlug)}">@${escapeHtml(conn.targetOwner)}/${escapeHtml(conn.targetSlug)}</a>
          </div>
        </div>
        <div class="sync-connection-actions">
          <button type="button" class="btn btn-sm" data-action="sync-connection">Sync now</button>
          <button type="button" class="btn btn-ghost btn-ghost-danger btn-sm" data-action="remove-connection">Remove</button>
        </div>
      </div>`;
    })
    .join("");
}

export function renderPreviewHtml(preview: GitHubSyncPreview, visibility: RepoVisibility): string {
  const githubUrl = preview.metadata.htmlUrl.replace(/\/+$/, "");
  const commitUrl = `${githubUrl}/commit/${encodeURIComponent(preview.commitSha)}`;
  const fileRows = preview.files
    .map((file) => {
      const blobUrl = `${githubUrl}/blob/${encodeURIComponent(preview.commitSha)}/${file.path
        .split("/")
        .map((segment) => encodeURIComponent(segment))
        .join("/")}`;
      return `<tr><td class="sync-file-path"><a href="${escapeHtml(blobUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(file.path)}</a></td><td class="sync-file-size">${escapeHtml(formatBytes(file.sizeBytes))}</td></tr>`;
    })
    .join("");
  const readmeLabel = preview.readmePath
    ? escapeHtml(preview.readmePath)
    : "Not found (summary used)";
  return `<div class="sync-preview-meta">
      <div class="sync-preview-title">
        <strong>${escapeHtml(preview.metadata.fullName)}</strong>
        <span class="meta-pill">${preview.metadata.private ? "private" : "public"}</span>
        <span class="meta-pill tabular-figures">★ ${preview.metadata.stars}</span>
        ${preview.metadata.license ? `<span class="meta-pill">${escapeHtml(preview.metadata.license)}</span>` : ""}
      </div>
      <p>${escapeHtml(preview.metadata.description || "No repository description.")}</p>
      <div class="sync-facts">
        <span>Branch <strong>${escapeHtml(preview.ref)}</strong></span>
        <span>Commit <a class="sync-code-chip" href="${escapeHtml(commitUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(preview.commitSha.slice(0, 7))}</a></span>
        ${preview.pathPrefix ? `<span>Folder <strong>${escapeHtml(preview.pathPrefix)}</strong></span>` : ""}
        <span>Version <span class="sync-code-chip">${escapeHtml(preview.suggestedVersion)}</span>${preview.recordVersion ? ` (record ${escapeHtml(preview.recordVersion)})` : ""}</span>
        <span>Total <strong>${escapeHtml(formatBytes(preview.sourceBytes))}</strong></span>
        <span>Visibility <strong>${escapeHtml(visibility)}</strong></span>
        <span>README ${readmeLabel}</span>
      </div>
      ${preview.truncated ? '<p class="sync-warning">GitHub truncated the repository tree. Add a folder filter to include every .arcl file.</p>' : ""}
    </div>
    <table class="data-table sync-file-table">
      <thead><tr><th>.arcl source (${preview.files.length})</th><th class="sync-file-size">Size</th></tr></thead>
      <tbody>${fileRows}</tbody>
    </table>`;
}

export function renderSyncView(main: HTMLElement, ctx: SyncViewContext): void {
  const connections = loadConnections();
  main.innerHTML = `
    <section class="sync-page-head">
      <div>
        <h1>Sync .arcl designs from GitHub</h1>
        <p class="sync-page-lead">Connect a GitHub repository, preview every .arcl source on its branch, and publish the bundle to Archee Anything.</p>
      </div>
      <div class="page-hero-actions">
        <a class="btn" href="/explore" data-nav="explore">← Explore</a>
        <a class="btn" href="/share" data-nav="share">Share a draft</a>
      </div>
    </section>

    <section class="sync-layout">
      <div class="sync-panel">
        <div class="sync-panel-head">
          <h2>Connect a repository</h2>
          <span class="sync-panel-meta">Token stays in this tab</span>
        </div>
        <form class="sync-form" data-role="sync-form">
          <div class="sync-form-section">
            <label class="sync-field sync-field-wide">
              <span class="sync-label">GitHub repository</span>
              <input type="text" class="search-input" data-role="sync-url" placeholder="https://github.com/owner/repo or owner/repo" autocomplete="off" />
            </label>
            <label class="sync-field">
              <span class="sync-label">Branch, tag or commit</span>
              <input type="text" class="search-input" data-role="sync-ref" placeholder="Default branch" autocomplete="off" />
            </label>
            <label class="sync-field">
              <span class="sync-label">Folder filter</span>
              <input type="text" class="search-input" data-role="sync-path" placeholder="designs/gearbox" autocomplete="off" />
            </label>
          </div>
          <div class="sync-form-section">
            <label class="sync-field">
              <span class="sync-label">Target repository slug</span>
              <input type="text" class="search-input" data-role="sync-slug" placeholder="Auto from repository name" autocomplete="off" />
            </label>
            <label class="sync-field">
              <span class="sync-label">Version</span>
              <input type="text" class="search-input" data-role="sync-version" placeholder="Auto from .arcl + commit" autocomplete="off" />
            </label>
            <label class="sync-field">
              <span class="sync-label">Visibility</span>
              <select class="search-input" data-role="sync-visibility">
                <option value="public">Public: open gallery</option>
                <option value="unlisted">Unlisted: link-only review</option>
                <option value="private">Private: Studio team only</option>
              </select>
            </label>
            <label class="sync-field">
              <span class="sync-label">GitHub token</span>
              <input type="password" class="search-input" data-role="sync-token" placeholder="Optional, private repos only" autocomplete="off" />
            </label>
          </div>
          <div class="sync-actions">
            <button type="submit" class="btn btn-cta" data-action="preview-sync">${ICON_EYE}<span>Preview .arcl files</span></button>
            <button type="button" class="btn" data-action="run-sync" disabled>${ICON_SYNC}<span>Sync to Anything</span></button>
          </div>
        </form>
        <div class="sync-status-bar" data-role="sync-status" data-kind="idle" role="status" aria-live="polite">
          ${renderStatusContent("idle", "Enter a GitHub repository to preview its .arcl files.")}
        </div>
        <p class="sync-note">Publishing needs an Archee Studio account. <a href="https://studio.archee.studio/login" target="_blank" rel="noopener noreferrer">Sign in ↗</a></p>
      </div>

      <div class="sync-panel">
        <div class="sync-panel-head">
          <h2>Repository preview</h2>
          <span class="sync-panel-meta" data-role="sync-preview-meta"></span>
        </div>
        <div data-role="sync-preview">
          <div class="sync-empty-panel">
            <p>Preview a repository to inspect its .arcl sources, commit, and bundle size before syncing.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="sync-group-card">
      <div class="sync-group-head">
        <h2>Connected GitHub repositories</h2>
        <span class="meta-pill tabular-figures" data-role="sync-connection-count">${connections.length}</span>
      </div>
      <div class="sync-group-body" data-role="sync-connections">${renderConnectionRows(connections)}</div>
    </section>
  `;

  const form = main.querySelector<HTMLFormElement>('[data-role="sync-form"]');
  const urlInput = main.querySelector<HTMLInputElement>('[data-role="sync-url"]');
  const refInput = main.querySelector<HTMLInputElement>('[data-role="sync-ref"]');
  const pathInput = main.querySelector<HTMLInputElement>('[data-role="sync-path"]');
  const slugInput = main.querySelector<HTMLInputElement>('[data-role="sync-slug"]');
  const versionInput = main.querySelector<HTMLInputElement>('[data-role="sync-version"]');
  const visibilitySelect = main.querySelector<HTMLSelectElement>('[data-role="sync-visibility"]');
  const tokenInput = main.querySelector<HTMLInputElement>('[data-role="sync-token"]');
  const previewBtn = main.querySelector<HTMLButtonElement>('button[data-action="preview-sync"]');
  const runBtn = main.querySelector<HTMLButtonElement>('button[data-action="run-sync"]');
  const statusEl = main.querySelector<HTMLElement>('[data-role="sync-status"]');
  const previewEl = main.querySelector<HTMLElement>('[data-role="sync-preview"]');
  const previewMetaEl = main.querySelector<HTMLElement>('[data-role="sync-preview-meta"]');
  const connectionsEl = main.querySelector<HTMLElement>('[data-role="sync-connections"]');
  const connectionCountEl = main.querySelector<HTMLElement>('[data-role="sync-connection-count"]');

  let requestSeq = 0;
  let state: SyncFlowState = { phase: "idle" };

  const setStatus = (kind: SyncStatusKind, html: string): void => {
    if (!statusEl) return;
    statusEl.dataset.kind = kind;
    statusEl.setAttribute("role", kind === "error" ? "alert" : "status");
    statusEl.innerHTML = renderStatusContent(kind, html);
  };

  const getCurrentPreview = (): GitHubSyncPreview | null => {
    if (
      state.phase === "preview_ready" ||
      state.phase === "publishing" ||
      state.phase === "synced"
    ) {
      return state.preview;
    }
    if (state.phase === "error") return state.preview;
    return null;
  };

  const updateConnectionsUi = (next: readonly GitHubConnection[]): void => {
    if (connectionsEl) connectionsEl.innerHTML = renderConnectionRows(next);
    if (connectionCountEl) connectionCountEl.textContent = String(next.length);
  };

  const applyState = (nextState: SyncFlowState): void => {
    state = nextState;
    const isBusy = state.phase === "loading_preview" || state.phase === "publishing";
    const currentPreview = getCurrentPreview();

    if (previewBtn && runBtn) {
      const promoteRun = state.phase === "preview_ready";
      previewBtn.className = promoteRun ? "btn" : "btn btn-cta";
      runBtn.className = promoteRun ? "btn btn-cta" : "btn";
      previewBtn.disabled = isBusy;
      runBtn.disabled = isBusy || currentPreview === null;
    }

    if (previewMetaEl) {
      previewMetaEl.textContent = currentPreview
        ? `${currentPreview.files.length} file${currentPreview.files.length === 1 ? "" : "s"} · ${formatBytes(currentPreview.sourceBytes)}`
        : "";
    }

    switch (state.phase) {
      case "idle":
        setStatus("idle", "Enter a GitHub repository to preview its .arcl files.");
        break;
      case "loading_preview":
        setStatus("live", escapeHtml(state.stage));
        if (previewEl) previewEl.innerHTML = renderPreviewSkeleton();
        break;
      case "preview_ready":
        setStatus("ok", escapeHtml(state.stage));
        break;
      case "publishing":
        setStatus("live", escapeHtml(state.stage));
        break;
      case "synced": {
        const href = repoTabPath(state.orgSlug, state.repoSlug, "3d");
        setStatus(
          "ok",
          `Synced ${escapeHtml(String(state.preview.files.length))} .arcl file${state.preview.files.length === 1 ? "" : "s"} to <a href="${escapeHtml(href)}">@${escapeHtml(state.orgSlug)}/${escapeHtml(state.repoSlug)}</a> (v${escapeHtml(state.version)}).`,
        );
        break;
      }
      case "error": {
        if (state.action === "sign_in") {
          setStatus(
            "error",
            'Sign in to <a href="https://studio.archee.studio/login" target="_blank" rel="noopener noreferrer">Archee Studio ↗</a>, then try again.',
          );
        } else {
          setStatus("error", escapeHtml(state.message));
        }
        break;
      }
    }
  };

  const readForm = (): {
    input: string;
    ref: string;
    pathPrefix: string;
    slug: string;
    version: string;
    token: string;
    visibility: RepoVisibility;
  } => {
    const rawVisibility = visibilitySelect?.value ?? "public";
    const visibility: RepoVisibility =
      rawVisibility === "unlisted" || rawVisibility === "private" ? rawVisibility : "public";
    return {
      input: urlInput?.value.trim() ?? "",
      ref: refInput?.value.trim() ?? "",
      pathPrefix: pathInput?.value.trim() ?? "",
      slug: slugInput?.value.trim() ?? "",
      version: versionInput?.value.trim() ?? "",
      token: tokenInput?.value.trim() ?? "",
      visibility,
    };
  };

  const focusRepoInput = (): void => {
    if (!urlInput) return;
    urlInput.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "center",
    });
    urlInput.focus();
  };

  const handlePreview = async (): Promise<void> => {
    const values = readForm();
    if (!values.input) {
      urlInput?.setAttribute("aria-invalid", "true");
      urlInput?.focus();
      applyState({
        phase: "error",
        preview: null,
        message: "Enter a GitHub repository URL or owner/repo.",
        action: "focus_url",
      });
      return;
    }
    urlInput?.removeAttribute("aria-invalid");
    const requestId = (requestSeq += 1);
    applyState({ phase: "loading_preview", requestId, stage: "Reading GitHub repository…" });
    try {
      const loaded = await loadGitHubRepo({
        input: values.input,
        ref: values.ref || undefined,
        pathPrefix: values.pathPrefix || undefined,
        token: values.token || undefined,
        fetcher: ctx.fetcher,
        onStage: (stage) => {
          if (requestId !== requestSeq) return;
          applyState({ phase: "loading_preview", requestId, stage });
        },
      });
      if (requestId !== requestSeq) return;
      if (slugInput && !slugInput.value.trim()) {
        slugInput.value = slugifyRepoSlug(loaded.metadata.name);
      }
      if (previewEl) previewEl.innerHTML = renderPreviewHtml(loaded, readForm().visibility);
      applyState({
        phase: "preview_ready",
        preview: loaded,
        stage: `Found ${loaded.files.length} .arcl file${loaded.files.length === 1 ? "" : "s"} at ${loaded.commitSha.slice(0, 7)}.`,
      });
    } catch (err) {
      if (requestId !== requestSeq) return;
      if (previewEl) {
        previewEl.innerHTML =
          '<div class="sync-empty-panel"><p>No preview available for this repository. Check the address, branch, or token and try again.</p></div>';
      }
      applyState({
        phase: "error",
        preview: null,
        message: errorMessage(err),
        action: "retry",
      });
    }
  };

  const handleSyncPreview = async (): Promise<void> => {
    const loaded = getCurrentPreview();
    if (!loaded) {
      applyState({
        phase: "error",
        preview: null,
        message: "Preview the repository first.",
        action: "focus_url",
      });
      return;
    }
    const values = readForm();
    let request: PublishBundleRequest;
    try {
      request = buildPublishRequest(loaded, {
        repoSlug: values.slug || undefined,
        version: values.version || undefined,
        visibility: values.visibility,
      });
    } catch (err) {
      applyState({
        phase: "error",
        preview: loaded,
        message: errorMessage(err),
        action: "retry",
      });
      return;
    }
    const requestId = (requestSeq += 1);
    applyState({
      phase: "publishing",
      requestId,
      preview: loaded,
      stage: "Publishing .arcl bundle to Archee Anything…",
    });
    try {
      const response = await publishBundle({
        apiBase: ctx.apiBase,
        request,
        fetcher: ctx.fetcher,
      });
      if (requestId !== requestSeq) return;
      const connection = buildConnection(loaded, response);
      updateConnectionsUi(upsertConnection(connection));
      applyState({
        phase: "synced",
        preview: loaded,
        orgSlug: response.org_slug,
        repoSlug: response.repo_slug,
        version: response.version,
      });
    } catch (err) {
      if (requestId !== requestSeq) return;
      if (err instanceof GitHubSyncError && err.code === "publish_http" && err.status === 401) {
        applyState({
          phase: "error",
          preview: loaded,
          message: "Sign in to Archee Studio to publish.",
          action: "sign_in",
        });
      } else if (
        err instanceof GitHubSyncError &&
        err.code === "publish_http" &&
        err.status === 409
      ) {
        applyState({
          phase: "error",
          preview: loaded,
          message: `A repository already exists with this slug: ${err.message}`,
          action: "retry",
        });
      } else {
        applyState({
          phase: "error",
          preview: loaded,
          message: errorMessage(err),
          action: "retry",
        });
      }
    }
  };

  urlInput?.addEventListener("input", () => {
    urlInput.removeAttribute("aria-invalid");
  });

  form?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && isImeEnter(event)) {
      event.preventDefault();
    }
  });

  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    void handlePreview();
  });

  runBtn?.addEventListener("click", () => {
    void handleSyncPreview();
  });

  const syncSavedConnection = async (
    connection: GitHubConnection,
    button: HTMLButtonElement,
  ): Promise<void> => {
    const label = button.textContent;
    const requestId = (requestSeq += 1);
    button.disabled = true;
    button.textContent = "Syncing…";
    setStatus("live", `Syncing ${escapeHtml(connection.fullName)} from GitHub…`);
    try {
      const result = await syncGitHubRepo({
        apiBase: ctx.apiBase,
        input: connection.fullName,
        ref: connection.ref,
        pathPrefix: connection.pathPrefix,
        token: tokenInput?.value.trim() || undefined,
        repoSlug: connection.targetSlug,
        visibility: connection.visibility,
        fetcher: ctx.fetcher,
        onStage: (stage) => {
          if (requestId !== requestSeq) return;
          setStatus("live", escapeHtml(stage));
        },
      });
      if (requestId !== requestSeq) return;
      updateConnectionsUi(upsertConnection(result.connection));
      if (previewEl) {
        previewEl.innerHTML = renderPreviewHtml(result.preview, result.response.visibility);
      }
      applyState({
        phase: "synced",
        preview: result.preview,
        orgSlug: result.response.org_slug,
        repoSlug: result.response.repo_slug,
        version: result.response.version,
      });
    } catch (err) {
      if (requestId !== requestSeq) return;
      if (err instanceof GitHubSyncError && err.code === "publish_http" && err.status === 401) {
        applyState({
          phase: "error",
          preview: getCurrentPreview(),
          message: "Sign in to Archee Studio to publish.",
          action: "sign_in",
        });
      } else {
        applyState({
          phase: "error",
          preview: getCurrentPreview(),
          message: errorMessage(err),
          action: "retry",
        });
      }
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  };

  connectionsEl?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>("button[data-action]");
    if (!button) return;
    if (button.dataset.action === "focus-repo-url") {
      focusRepoInput();
      return;
    }
    const row = button.closest<HTMLElement>("[data-connection]");
    const fullName = row?.dataset.connection ?? "";
    if (!fullName) return;
    if (button.dataset.action === "remove-connection") {
      updateConnectionsUi(removeConnection(fullName));
      setStatus("idle", `Removed ${escapeHtml(fullName)} from this browser.`);
      return;
    }
    if (button.dataset.action === "sync-connection") {
      const connection = loadConnections().find(
        (item) => item.fullName.toLowerCase() === fullName.toLowerCase(),
      );
      if (!connection) return;
      void syncSavedConnection(connection, button);
    }
  });
}
