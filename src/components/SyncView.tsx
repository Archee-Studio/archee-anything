"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { useRegistryOptional } from "@/components/RegistryProvider";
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
} from "@/lib/github-sync";
import { repoTabPath } from "@/lib/routes";
import type { AnythingFetcher } from "@/lib/upload-client";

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

export function isImeEnter(
  event: Pick<KeyboardEvent, "nativeEvent"> | { isComposing: boolean; keyCode: number },
): boolean {
  if ("nativeEvent" in event) {
    return event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229;
  }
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

function EyeIcon() {
  return (
    <svg
      className="sync-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function SyncIcon() {
  return (
    <svg
      className="sync-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 0 1-15.4 6.4L3 16" />
      <path d="M3 12a9 9 0 0 1 15.4-6.4L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}

function ExternalIcon() {
  return (
    <svg
      className="sync-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

function PreviewSkeleton() {
  return (
    <div className="sync-skeleton" role="status" aria-label="Reading GitHub repository">
      <div className="sync-skeleton-bar sync-skeleton-line" />
      <div className="sync-skeleton-bar sync-skeleton-line short" />
      <div className="sync-skeleton-rows">
        <div className="sync-skeleton-row">
          <div className="sync-skeleton-bar sync-skeleton-path" />
          <div className="sync-skeleton-bar sync-skeleton-size" />
        </div>
        <div className="sync-skeleton-row">
          <div className="sync-skeleton-bar sync-skeleton-path" />
          <div className="sync-skeleton-bar sync-skeleton-size" />
        </div>
        <div className="sync-skeleton-row">
          <div className="sync-skeleton-bar sync-skeleton-path" />
          <div className="sync-skeleton-bar sync-skeleton-size" />
        </div>
      </div>
    </div>
  );
}

export function SyncConnectionsPanel({
  connections,
  syncingKey,
  onFocusRepoUrl,
  onSyncConnection,
  onRemoveConnection,
}: {
  connections: readonly GitHubConnection[];
  syncingKey?: string | null;
  onFocusRepoUrl?: () => void;
  onSyncConnection?: (connection: GitHubConnection) => void;
  onRemoveConnection?: (fullName: string) => void;
}) {
  if (connections.length === 0) {
    return (
      <div className="sync-empty-panel">
        <p>
          No repositories connected yet. Preview a GitHub repository and sync it to keep it here.
        </p>
        <button
          type="button"
          className="btn btn-sm"
          data-action="focus-repo-url"
          onClick={onFocusRepoUrl}
        >
          Connect a repository
        </button>
      </div>
    );
  }

  return (
    <>
      {connections.map((conn) => {
        const githubUrl = `https://github.com/${encodeURIComponent(conn.owner)}/${encodeURIComponent(conn.repo)}`;
        const targetHref = repoTabPath(conn.targetOwner, conn.targetSlug, "3d");
        const shortSha = conn.lastCommitSha.slice(0, 7);
        const busy = syncingKey === conn.fullName;

        return (
          <div className="sync-connection-row" key={conn.fullName} data-connection={conn.fullName}>
            <div className="sync-connection-main">
              <div className="sync-connection-title">
                <a
                  className="sync-connection-repo"
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {conn.fullName} <ExternalIcon />
                </a>
                <span className="sync-code-chip">{shortSha}</span>
                <span className="meta-pill">{conn.visibility}</span>
              </div>
              <div className="sync-connection-meta">
                <span>Branch {conn.ref}</span>
                {conn.pathPrefix ? <span>Folder {conn.pathPrefix}</span> : null}
                <span>Synced {formatTimestamp(conn.lastSyncedAt)}</span>
                <span>v{conn.lastVersion}</span>
                <Link href={targetHref}>
                  @{conn.targetOwner}/{conn.targetSlug}
                </Link>
              </div>
            </div>
            <div className="sync-connection-actions">
              <button
                type="button"
                className="btn btn-sm"
                data-action="sync-connection"
                disabled={busy}
                onClick={() => onSyncConnection?.(conn)}
              >
                {busy ? "Syncing…" : "Sync now"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-ghost-danger btn-sm"
                data-action="remove-connection"
                onClick={() => onRemoveConnection?.(conn.fullName)}
              >
                Remove
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
}

export function SyncPreviewPanel({
  preview,
  visibility,
}: {
  preview: GitHubSyncPreview;
  visibility: RepoVisibility;
}) {
  const githubUrl = preview.metadata.htmlUrl.replace(/\/+$/, "");
  const commitUrl = `${githubUrl}/commit/${encodeURIComponent(preview.commitSha)}`;

  return (
    <>
      <div className="sync-preview-meta">
        <div className="sync-preview-title">
          <strong>{preview.metadata.fullName}</strong>
          <span className="meta-pill">{preview.metadata.private ? "private" : "public"}</span>
          <span className="meta-pill tabular-figures">★ {preview.metadata.stars}</span>
          {preview.metadata.license ? (
            <span className="meta-pill">{preview.metadata.license}</span>
          ) : null}
        </div>
        <p>{preview.metadata.description || "No repository description."}</p>
        <div className="sync-facts">
          <span>
            Branch <strong>{preview.ref}</strong>
          </span>
          <span>
            Commit{" "}
            <a
              className="sync-code-chip"
              href={commitUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {preview.commitSha.slice(0, 7)}
            </a>
          </span>
          {preview.pathPrefix ? (
            <span>
              Folder <strong>{preview.pathPrefix}</strong>
            </span>
          ) : null}
          <span>
            Version <span className="sync-code-chip">{preview.suggestedVersion}</span>
            {preview.recordVersion ? ` (record ${preview.recordVersion})` : ""}
          </span>
          <span>
            Total <strong>{formatBytes(preview.sourceBytes)}</strong>
          </span>
          <span>
            Visibility <strong>{visibility}</strong>
          </span>
          <span>README {preview.readmePath ?? "Not found (summary used)"}</span>
        </div>
        {preview.truncated ? (
          <p className="sync-warning">
            GitHub truncated the repository tree. Add a folder filter to include every .arcl file.
          </p>
        ) : null}
      </div>
      <table className="data-table sync-file-table">
        <thead>
          <tr>
            <th>.arcl source ({preview.files.length})</th>
            <th className="sync-file-size">Size</th>
          </tr>
        </thead>
        <tbody>
          {preview.files.map((file) => {
            const blobUrl = `${githubUrl}/blob/${encodeURIComponent(preview.commitSha)}/${file.path
              .split("/")
              .map((segment) => encodeURIComponent(segment))
              .join("/")}`;
            return (
              <tr key={file.path}>
                <td className="sync-file-path">
                  <a href={blobUrl} target="_blank" rel="noopener noreferrer">
                    {file.path}
                  </a>
                </td>
                <td className="sync-file-size">{formatBytes(file.sizeBytes)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

export function SyncView({
  apiBaseOverride,
  fetcher,
  initialConnections,
}: {
  apiBaseOverride?: string;
  fetcher?: AnythingFetcher;
  initialConnections?: readonly GitHubConnection[];
}) {
  const registry = useRegistryOptional();
  const apiBase = apiBaseOverride ?? registry?.apiBase ?? "https://api.archee.studio";

  const [connections, setConnections] = useState<readonly GitHubConnection[]>(
    () => initialConnections ?? [],
  );
  const [repoInput, setRepoInput] = useState("");
  const [refInput, setRefInput] = useState("");
  const [pathInput, setPathInput] = useState("");
  const [slugInput, setSlugInput] = useState("");
  const [versionInput, setVersionInput] = useState("");
  const [visibility, setVisibility] = useState<RepoVisibility>("public");
  const [token, setToken] = useState("");
  const [urlInvalid, setUrlInvalid] = useState(false);
  const [flow, setFlow] = useState<SyncFlowState>({ phase: "idle" });
  const [syncingKey, setSyncingKey] = useState<string | null>(null);
  const [previewErrorEmpty, setPreviewErrorEmpty] = useState(false);

  const urlRef = useRef<HTMLInputElement | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (!initialConnections) {
      setConnections(loadConnections());
    }
    return () => {
      requestSeqRef.current += 1;
      setToken("");
    };
  }, [initialConnections]);

  const currentPreview: GitHubSyncPreview | null =
    flow.phase === "preview_ready" || flow.phase === "publishing" || flow.phase === "synced"
      ? flow.preview
      : flow.phase === "error"
        ? flow.preview
        : null;

  const isBusy =
    flow.phase === "loading_preview" || flow.phase === "publishing" || syncingKey !== null;
  const promoteRun = flow.phase === "preview_ready";

  const statusKind: SyncStatusKind =
    flow.phase === "loading_preview" || flow.phase === "publishing" || syncingKey !== null
      ? "live"
      : flow.phase === "preview_ready" || flow.phase === "synced"
        ? "ok"
        : flow.phase === "error"
          ? "error"
          : "idle";

  const focusRepoInput = (): void => {
    const input = urlRef.current;
    if (!input) return;
    input.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "center",
    });
    input.focus();
  };

  const handlePreview = async (): Promise<void> => {
    const trimmedInput = repoInput.trim();
    if (!trimmedInput) {
      setUrlInvalid(true);
      urlRef.current?.focus();
      setFlow({
        phase: "error",
        preview: null,
        message: "Enter a GitHub repository URL or owner/repo.",
        action: "focus_url",
      });
      return;
    }
    setUrlInvalid(false);
    setPreviewErrorEmpty(false);
    const requestId = (requestSeqRef.current += 1);
    setFlow({ phase: "loading_preview", requestId, stage: "Reading GitHub repository…" });
    try {
      const loaded = await loadGitHubRepo({
        input: trimmedInput,
        ref: refInput.trim() || undefined,
        pathPrefix: pathInput.trim() || undefined,
        token: token.trim() || undefined,
        fetcher,
        onStage: (stage) => {
          if (requestId !== requestSeqRef.current) return;
          setFlow({ phase: "loading_preview", requestId, stage });
        },
      });
      if (requestId !== requestSeqRef.current) return;
      if (!slugInput.trim()) {
        setSlugInput(slugifyRepoSlug(loaded.metadata.name));
      }
      setFlow({
        phase: "preview_ready",
        preview: loaded,
        stage: `Found ${loaded.files.length} .arcl file${loaded.files.length === 1 ? "" : "s"} at ${loaded.commitSha.slice(0, 7)}.`,
      });
    } catch (err) {
      if (requestId !== requestSeqRef.current) return;
      setPreviewErrorEmpty(true);
      setFlow({
        phase: "error",
        preview: null,
        message: errorMessage(err),
        action: "retry",
      });
    }
  };

  const handleSyncPreview = async (): Promise<void> => {
    if (!currentPreview) {
      setFlow({
        phase: "error",
        preview: null,
        message: "Preview the repository first.",
        action: "focus_url",
      });
      return;
    }
    let request: PublishBundleRequest;
    try {
      request = buildPublishRequest(currentPreview, {
        repoSlug: slugInput.trim() || undefined,
        version: versionInput.trim() || undefined,
        visibility,
      });
    } catch (err) {
      setFlow({
        phase: "error",
        preview: currentPreview,
        message: errorMessage(err),
        action: "retry",
      });
      return;
    }
    const requestId = (requestSeqRef.current += 1);
    setFlow({
      phase: "publishing",
      requestId,
      preview: currentPreview,
      stage: "Publishing .arcl bundle to Archee Anything…",
    });
    try {
      const response = await publishBundle({ apiBase, request, fetcher });
      if (requestId !== requestSeqRef.current) return;
      const connection = buildConnection(currentPreview, response);
      setConnections(upsertConnection(connection));
      setFlow({
        phase: "synced",
        preview: currentPreview,
        orgSlug: response.org_slug,
        repoSlug: response.repo_slug,
        version: response.version,
      });
    } catch (err) {
      if (requestId !== requestSeqRef.current) return;
      if (err instanceof GitHubSyncError && err.code === "publish_http" && err.status === 401) {
        setFlow({
          phase: "error",
          preview: currentPreview,
          message: "Sign in to Archee Studio to publish.",
          action: "sign_in",
        });
      } else if (
        err instanceof GitHubSyncError &&
        err.code === "publish_http" &&
        err.status === 409
      ) {
        setFlow({
          phase: "error",
          preview: currentPreview,
          message: `A repository already exists with this slug: ${err.message}`,
          action: "retry",
        });
      } else {
        setFlow({
          phase: "error",
          preview: currentPreview,
          message: errorMessage(err),
          action: "retry",
        });
      }
    }
  };

  const handleSyncConnection = async (connection: GitHubConnection): Promise<void> => {
    const requestId = (requestSeqRef.current += 1);
    setSyncingKey(connection.fullName);
    setFlow({
      phase: "loading_preview",
      requestId,
      stage: `Syncing ${connection.fullName} from GitHub…`,
    });
    try {
      const result = await syncGitHubRepo({
        apiBase,
        input: connection.fullName,
        ref: connection.ref,
        pathPrefix: connection.pathPrefix,
        token: token.trim() || undefined,
        repoSlug: connection.targetSlug,
        visibility: connection.visibility,
        fetcher,
        onStage: (stage) => {
          if (requestId !== requestSeqRef.current) return;
          setFlow({ phase: "loading_preview", requestId, stage });
        },
      });
      if (requestId !== requestSeqRef.current) return;
      setConnections(upsertConnection(result.connection));
      setFlow({
        phase: "synced",
        preview: result.preview,
        orgSlug: result.response.org_slug,
        repoSlug: result.response.repo_slug,
        version: result.response.version,
      });
    } catch (err) {
      if (requestId !== requestSeqRef.current) return;
      if (err instanceof GitHubSyncError && err.code === "publish_http" && err.status === 401) {
        setFlow({
          phase: "error",
          preview: currentPreview,
          message: "Sign in to Archee Studio to publish.",
          action: "sign_in",
        });
      } else {
        setFlow({
          phase: "error",
          preview: currentPreview,
          message: errorMessage(err),
          action: "retry",
        });
      }
    } finally {
      setSyncingKey(null);
    }
  };

  const handleRemoveConnection = (fullName: string): void => {
    setConnections(removeConnection(fullName));
    setFlow({ phase: "idle" });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    void handlePreview();
  };

  const handleFormKeyDown = (event: KeyboardEvent<HTMLFormElement>): void => {
    if (event.key === "Enter" && isImeEnter(event)) {
      event.preventDefault();
    }
  };

  return (
    <>
      <section className="sync-page-head">
        <div>
          <h1>Sync .arcl designs from GitHub</h1>
          <p className="sync-page-lead">
            Connect a GitHub repository, preview every .arcl source on its branch, and publish the
            bundle to Archee Anything.
          </p>
        </div>
        <div className="page-hero-actions">
          <Link className="btn" href="/explore">
            ← Explore
          </Link>
          <Link className="btn" href="/share">
            Share a draft
          </Link>
        </div>
      </section>

      <section className="sync-layout">
        <div className="sync-panel">
          <div className="sync-panel-head">
            <h2>Connect a repository</h2>
            <span className="sync-panel-meta">Token stays in memory only</span>
          </div>
          <form className="sync-form" onSubmit={handleSubmit} onKeyDown={handleFormKeyDown}>
            <div className="sync-form-section">
              <label className="sync-field sync-field-wide">
                <span className="sync-label">GitHub repository</span>
                <input
                  ref={urlRef}
                  type="text"
                  className="search-input"
                  data-role="sync-url"
                  placeholder="https://github.com/owner/repo or owner/repo"
                  autoComplete="off"
                  aria-invalid={urlInvalid || undefined}
                  value={repoInput}
                  onChange={(event) => {
                    setRepoInput(event.target.value);
                    setUrlInvalid(false);
                  }}
                />
              </label>
              <label className="sync-field">
                <span className="sync-label">Branch, tag or commit</span>
                <input
                  type="text"
                  className="search-input"
                  data-role="sync-ref"
                  placeholder="Default branch"
                  autoComplete="off"
                  value={refInput}
                  onChange={(event) => setRefInput(event.target.value)}
                />
              </label>
              <label className="sync-field">
                <span className="sync-label">Folder filter</span>
                <input
                  type="text"
                  className="search-input"
                  data-role="sync-path"
                  placeholder="designs/gearbox"
                  autoComplete="off"
                  value={pathInput}
                  onChange={(event) => setPathInput(event.target.value)}
                />
              </label>
            </div>
            <div className="sync-form-section">
              <label className="sync-field">
                <span className="sync-label">Target repository slug</span>
                <input
                  type="text"
                  className="search-input"
                  data-role="sync-slug"
                  placeholder="Auto from repository name"
                  autoComplete="off"
                  value={slugInput}
                  onChange={(event) => setSlugInput(event.target.value)}
                />
              </label>
              <label className="sync-field">
                <span className="sync-label">Version</span>
                <input
                  type="text"
                  className="search-input"
                  data-role="sync-version"
                  placeholder="Auto from .arcl + commit"
                  autoComplete="off"
                  value={versionInput}
                  onChange={(event) => setVersionInput(event.target.value)}
                />
              </label>
              <label className="sync-field">
                <span className="sync-label">Visibility</span>
                <select
                  className="search-input"
                  data-role="sync-visibility"
                  value={visibility}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === "unlisted" || value === "private" || value === "public") {
                      setVisibility(value);
                    }
                  }}
                >
                  <option value="public">Public: open gallery</option>
                  <option value="unlisted">Unlisted: link-only review</option>
                  <option value="private">Private: Studio team only</option>
                </select>
              </label>
              <label className="sync-field">
                <span className="sync-label">GitHub token</span>
                <div className="action-row">
                  <input
                    type="password"
                    className="search-input"
                    data-role="sync-token"
                    placeholder="Optional, private repos only"
                    autoComplete="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                  />
                  {token ? (
                    <button type="button" className="btn btn-sm" onClick={() => setToken("")}>
                      Clear
                    </button>
                  ) : null}
                </div>
              </label>
            </div>
            <div className="sync-actions">
              <button
                type="submit"
                className={promoteRun ? "btn" : "btn btn-cta"}
                data-action="preview-sync"
                disabled={isBusy}
              >
                <EyeIcon />
                <span>Preview .arcl files</span>
              </button>
              <button
                type="button"
                className={promoteRun ? "btn btn-cta" : "btn"}
                data-action="run-sync"
                disabled={isBusy || currentPreview === null}
                onClick={() => {
                  void handleSyncPreview();
                }}
              >
                <SyncIcon />
                <span>Sync to Anything</span>
              </button>
            </div>
          </form>
          <div
            className="sync-status-bar"
            data-role="sync-status"
            data-kind={statusKind}
            role={statusKind === "error" ? "alert" : "status"}
            aria-live="polite"
          >
            <span className="state-dot" data-state={statusKind} aria-hidden="true" />
            <span>
              {flow.phase === "idle" ? (
                "Enter a GitHub repository to preview its .arcl files."
              ) : flow.phase === "loading_preview" || flow.phase === "publishing" ? (
                flow.stage
              ) : flow.phase === "preview_ready" ? (
                flow.stage
              ) : flow.phase === "synced" ? (
                <>
                  Synced {flow.preview.files.length} .arcl file
                  {flow.preview.files.length === 1 ? "" : "s"} to{" "}
                  <Link href={repoTabPath(flow.orgSlug, flow.repoSlug, "3d")}>
                    @{flow.orgSlug}/{flow.repoSlug}
                  </Link>{" "}
                  (v{flow.version}).
                </>
              ) : flow.action === "sign_in" ? (
                <>
                  Sign in to{" "}
                  <a
                    href="https://studio.archee.studio/login"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Archee Studio ↗
                  </a>
                  , then try again.
                </>
              ) : (
                flow.message
              )}
            </span>
          </div>
          <p className="sync-note">
            Publishing needs an Archee Studio account.{" "}
            <a href="https://studio.archee.studio/login" target="_blank" rel="noopener noreferrer">
              Sign in ↗
            </a>
          </p>
        </div>

        <div className="sync-panel">
          <div className="sync-panel-head">
            <h2>Repository preview</h2>
            <span className="sync-panel-meta">
              {currentPreview
                ? `${currentPreview.files.length} file${currentPreview.files.length === 1 ? "" : "s"} · ${formatBytes(currentPreview.sourceBytes)}`
                : ""}
            </span>
          </div>
          {flow.phase === "loading_preview" ? (
            <PreviewSkeleton />
          ) : currentPreview ? (
            <SyncPreviewPanel preview={currentPreview} visibility={visibility} />
          ) : previewErrorEmpty ? (
            <div className="sync-empty-panel">
              <p>
                No preview available for this repository. Check the address, branch, or token and
                try again.
              </p>
            </div>
          ) : (
            <div className="sync-empty-panel">
              <p>
                Preview a repository to inspect its .arcl sources, commit, and bundle size before
                syncing.
              </p>
            </div>
          )}
        </div>
      </section>

      <section className="sync-group-card">
        <div className="sync-group-head">
          <h2>Connected GitHub repositories</h2>
          <span className="meta-pill tabular-figures">{connections.length}</span>
        </div>
        <div className="sync-group-body">
          <SyncConnectionsPanel
            connections={connections}
            syncingKey={syncingKey}
            onFocusRepoUrl={focusRepoInput}
            onSyncConnection={(conn) => {
              void handleSyncConnection(conn);
            }}
            onRemoveConnection={handleRemoveConnection}
          />
        </div>
      </section>
    </>
  );
}
