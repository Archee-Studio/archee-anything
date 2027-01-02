"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";

import { ArclCodeBlock } from "@/components/ArclCodeBlock";
import {
  BomIcon,
  CodeFileIcon,
  DrawingIcon,
  HistoryIcon,
  IssueIcon,
  PullRequestIcon,
  RepoIcon,
} from "@/components/Icons";
import { OwnerAvatar } from "@/components/OwnerAvatar";
import { useRegistry } from "@/components/RegistryProvider";
import { getCommonsRepo, submitReport, type AnythingRepositoryView } from "@/lib/commons-api";
import { repoTabPath } from "@/lib/routes";
import type { RepoTab } from "@/types";

export interface RepoSourceFile {
  path: string;
  source: string;
}

export type ForkFeedback =
  | { kind: "none" }
  | { kind: "text"; text: string }
  | { kind: "login" }
  | { kind: "created"; href: string };

const REPO_TABS: ReadonlyArray<{ tab: RepoTab; label: string }> = [
  { tab: "3d", label: "Overview" },
  { tab: "2d", label: "2D" },
  { tab: "code", label: "Code (.arcl)" },
  { tab: "specs", label: "BOM & Deps" },
  { tab: "revisions", label: "Revisions" },
];

function TabIcon({ tab }: { tab: RepoTab }) {
  switch (tab) {
    case "3d":
      return <RepoIcon />;
    case "2d":
      return <DrawingIcon />;
    case "code":
      return <CodeFileIcon />;
    case "specs":
      return <BomIcon />;
    case "revisions":
      return <HistoryIcon />;
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface RepoDetailPanelProps {
  detail: AnythingRepositoryView;
  tab?: RepoTab;
  sourceFiles?: readonly RepoSourceFile[];
  selectedFilePath?: string | null;
  copiedFile?: boolean;
  forkBusy?: boolean;
  forkFeedback?: ForkFeedback;
  reportOpen?: boolean;
  reportReason?: string;
  reportBusy?: boolean;
  reportStatus?: string;
  onTabChange?: (tab: RepoTab) => void;
  onSelectFile?: (path: string) => void;
  onCopyFile?: () => void;
  onDownloadFile?: () => void;
  onFork?: () => void;
  onToggleReport?: () => void;
  onReportReasonChange?: (value: string) => void;
  onSubmitReport?: () => void;
}

export function RepoDetailPanel({
  detail,
  tab = "3d",
  sourceFiles = [],
  selectedFilePath = null,
  copiedFile = false,
  forkBusy = false,
  forkFeedback = { kind: "none" },
  reportOpen = false,
  reportReason = "",
  reportBusy = false,
  reportStatus = "",
  onTabChange,
  onSelectFile,
  onCopyFile,
  onDownloadFile,
  onFork,
  onToggleReport,
  onReportReasonChange,
  onSubmitReport,
}: RepoDetailPanelProps) {
  const activeFile = useMemo(() => {
    if (sourceFiles.length === 0) return null;
    if (selectedFilePath) {
      const match = sourceFiles.find((file) => file.path === selectedFilePath);
      if (match) return match;
    }
    return sourceFiles[0] ?? null;
  }, [sourceFiles, selectedFilePath]);

  const handleReportSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    onSubmitReport?.();
  };

  return (
    <>
      <div className="repo-crumb">
        <Link href="/explore">← Explore</Link>
        <span>/</span>
        <Link
          className="repo-handle-link repo-handle-with-avatar"
          href={`/@${encodeURIComponent(detail.owner)}`}
        >
          <OwnerAvatar handle={detail.owner} size="sm" />
          <strong>
            @{detail.owner}/{detail.slug}
          </strong>
        </Link>
      </div>
      <section className="repo-header">
        <div>
          <h1>{detail.title}</h1>
          <p className="repo-desc">{detail.summary}</p>
          <div className="badge-row">
            <span className="meta-pill">{detail.license}</span>
            <span className="meta-pill">{detail.visibility}</span>
            <span className="meta-pill">{detail.verification_tier}</span>
            <span className="meta-pill">
              ★ {detail.stars} · ↓ {detail.installs}
            </span>
          </div>
        </div>
        <div className="repo-header-actions">
          <Link className="btn btn-sm repo-action-inline" href="/sync">
            <PullRequestIcon />
            <span>Sync</span>
          </Link>
          <button
            type="button"
            className="btn btn-sm repo-action-inline"
            data-action="toggle-report"
            aria-expanded={reportOpen}
            onClick={onToggleReport}
          >
            <IssueIcon />
            <span>Report issue</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            data-action="fork"
            disabled={forkBusy}
            onClick={onFork}
          >
            Fork
          </button>
        </div>
      </section>
      <div data-role="fork-feedback" role="status" aria-live="polite">
        {forkFeedback.kind === "text" ? forkFeedback.text : null}
        {forkFeedback.kind === "login" ? (
          <>
            Sign in or create an account in{" "}
            <a href="https://studio.archee.studio/login" target="_blank" rel="noopener noreferrer">
              Archee Studio ↗
            </a>
            , then return here and try again.
          </>
        ) : null}
        {forkFeedback.kind === "created" ? (
          <>
            Private fork created. <Link href={forkFeedback.href}>Open your fork →</Link>
          </>
        ) : null}
      </div>
      {reportOpen ? (
        <section className="specs-card">
          <h2>Report an issue</h2>
          <form className="repo-report-form" onSubmit={handleReportSubmit}>
            <textarea
              className="arcl-editor"
              rows={3}
              placeholder="Describe the drawing error, tolerance mismatch, or copyright issue…"
              value={reportReason}
              onChange={(event) => onReportReasonChange?.(event.target.value)}
            />
            <div className="action-row">
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={reportBusy || !reportReason.trim()}
              >
                {reportBusy ? "Submitting…" : "Submit report"}
              </button>
              {reportStatus ? <span role="status">{reportStatus}</span> : null}
            </div>
          </form>
        </section>
      ) : null}
      <nav className="repo-tabs" aria-label="Repository sections">
        {REPO_TABS.map(({ tab: itemTab, label }) => {
          const active = tab === itemTab;
          return (
            <Link
              key={itemTab}
              className={`repo-tab${active ? " active" : ""}`}
              href={repoTabPath(detail.owner, detail.slug, itemTab)}
              aria-current={active ? "page" : undefined}
              onClick={(event) => {
                if (!onTabChange) return;
                event.preventDefault();
                onTabChange(itemTab);
              }}
            >
              <TabIcon tab={itemTab} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
      {tab === "3d" ? (
        <div className="specs-layout">
          <section className="specs-card">
            <h2>About</h2>
            <p>{detail.readme}</p>
            <p>Source files and design previews are not available yet.</p>
          </section>
          <section className="specs-card">
            <h2>Repository</h2>
            <table className="data-table">
              <tbody>
                <tr>
                  <th>License</th>
                  <td>{detail.license}</td>
                </tr>
                <tr>
                  <th>Visibility</th>
                  <td>{detail.visibility}</td>
                </tr>
                <tr>
                  <th>Format</th>
                  <td>{detail.source_format.toUpperCase()}</td>
                </tr>
                <tr>
                  <th>Latest version</th>
                  <td>{detail.version ?? "—"}</td>
                </tr>
              </tbody>
            </table>
          </section>
        </div>
      ) : null}
      {tab === "2d" ? (
        <section className="specs-card">
          <h2>2D Drawing</h2>
          <p>Source files and design previews are not available yet.</p>
        </section>
      ) : null}
      {tab === "code" ? (
        activeFile ? (
          <>
            {sourceFiles.length > 1 ? (
              <div className="repo-tabs" role="tablist" aria-label="Source files">
                {sourceFiles.map((file) => {
                  const active = file.path === activeFile.path;
                  return (
                    <button
                      key={file.path}
                      type="button"
                      className={`repo-tab${active ? " active" : ""}`}
                      role="tab"
                      aria-selected={active}
                      onClick={() => onSelectFile?.(file.path)}
                    >
                      <CodeFileIcon />
                      <span>{file.path}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <section className="code-panel">
              <div className="repo-canvas-head">
                <span data-role="source-path">{activeFile.path}</span>
                <span className="action-row">
                  <button type="button" className="btn btn-sm" onClick={onCopyFile}>
                    {copiedFile ? "Copied" : "Copy"}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={onDownloadFile}>
                    Download .arcl
                  </button>
                </span>
              </div>
              <ArclCodeBlock source={activeFile.source} />
            </section>
          </>
        ) : (
          <section className="specs-card repo-file-empty">
            <h2>.arcl Source</h2>
            <p>Source files and design previews are not available yet.</p>
            <div className="action-row">
              <Link className="btn btn-sm repo-action-inline" href="/sync">
                <PullRequestIcon />
                <span>Sync from GitHub</span>
              </Link>
              <Link className="btn btn-sm repo-action-inline" href="/share">
                <CodeFileIcon />
                <span>Draft .arcl</span>
              </Link>
            </div>
          </section>
        )
      ) : null}
      {tab === "specs" ? (
        <section className="specs-card">
          <h2>Dependencies</h2>
          {detail.dependencies.length > 0 ? (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Alias</th>
                  <th>Source</th>
                  <th>Version</th>
                </tr>
              </thead>
              <tbody>
                {detail.dependencies.map((dep) => (
                  <tr key={`${dep.alias}-${dep.source}-${dep.version}`}>
                    <td>{dep.alias}</td>
                    <td>{dep.source}</td>
                    <td>{dep.version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No pinned dependencies.</p>
          )}
        </section>
      ) : null}
      {tab === "revisions" ? (
        <section className="specs-card">
          <h2>Revisions</h2>
          {detail.revisions.length > 0 ? (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Version</th>
                  <th>Date</th>
                  <th>Size</th>
                </tr>
              </thead>
              <tbody>
                {detail.revisions.map((revision) => (
                  <tr key={`${revision.version}-${revision.commit}`}>
                    <td>{revision.version}</td>
                    <td>{revision.created_at}</td>
                    <td>{formatBytes(revision.size_bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No revisions available.</p>
          )}
        </section>
      ) : null}
    </>
  );
}

export function RepoView({
  owner,
  slug,
  initialTab = "3d",
}: {
  owner: string;
  slug: string;
  initialTab?: RepoTab;
}) {
  const { apiBase, parts } = useRegistry();
  const [tab, setTab] = useState<RepoTab>(initialTab);
  const [detail, setDetail] = useState<AnythingRepositoryView | null>(null);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [forkBusy, setForkBusy] = useState(false);
  const [forkFeedback, setForkFeedback] = useState<ForkFeedback>({ kind: "none" });
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportStatus, setReportStatus] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let active = true;
    const key = `${owner}/${slug}`;
    setDetail(null);
    setRepoError(null);
    setForkFeedback({ kind: "none" });
    setReportOpen(false);
    setReportReason("");
    setReportStatus("");

    void getCommonsRepo({
      apiBase,
      owner,
      slug,
      fallbackParts: parts,
    }).then((res) => {
      if (!active) return;
      if (res.source === "live" && res.repo && `${res.repo.owner}/${res.repo.slug}` === key) {
        setDetail(res.repo);
      } else {
        setRepoError(res.error?.message ?? "The registry returned an unexpected repository.");
      }
    });

    return () => {
      active = false;
    };
  }, [apiBase, owner, slug, parts, reloadNonce]);

  const handleTabChange = (nextTab: RepoTab): void => {
    setTab(nextTab);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", repoTabPath(owner, slug, nextTab));
    }
  };

  const handleFork = (): void => {
    setForkBusy(true);
    setForkFeedback({
      kind: "text",
      text: "Creating a private fork in your Archee account…",
    });
    void fetch(
      `${apiBase.replace(/\/+$/, "")}/v1/anything/${encodeURIComponent(owner)}/${encodeURIComponent(slug)}/fork`,
      {
        method: "POST",
        credentials: "include",
        referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibility: "private" }),
      },
    )
      .then(async (response) => {
        if (response.status === 401) {
          setForkFeedback({ kind: "login" });
        } else if (response.status === 409) {
          setForkFeedback({
            kind: "text",
            text: "A repository with this name already exists in your account.",
          });
        } else if (!response.ok) {
          setForkFeedback({
            kind: "text",
            text: `Could not create the fork (${response.status}). Please try again.`,
          });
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
            setForkFeedback({
              kind: "text",
              text: "The fork was created, but its address was unavailable. Check your account before retrying.",
            });
            return;
          }
          setForkFeedback({
            kind: "created",
            href: repoTabPath(result.owner, result.slug, "3d"),
          });
        }
      })
      .catch(() => {
        setForkFeedback({
          kind: "text",
          text: "Could not reach Archee. Check your connection and try again.",
        });
      })
      .finally(() => {
        setForkBusy(false);
      });
  };

  const handleSubmitReport = (): void => {
    const trimmed = reportReason.trim();
    if (!trimmed) return;
    setReportBusy(true);
    setReportStatus("Submitting report…");
    void submitReport({ apiBase, owner, slug, reason: trimmed })
      .then((res) => {
        if (res.ok) {
          setReportStatus(`Report submitted (${res.data.status}).`);
          setReportReason("");
        } else {
          setReportStatus(res.error.message);
        }
      })
      .finally(() => {
        setReportBusy(false);
      });
  };

  if (!detail) {
    if (repoError) {
      return (
        <div className="empty-state" role="alert">
          <h2>Repository unavailable</h2>
          <p>{repoError}</p>
          <button
            type="button"
            className="btn"
            onClick={() => setReloadNonce((value) => value + 1)}
          >
            Try again
          </button>
        </div>
      );
    }
    return (
      <div className="empty-state" role="status">
        Loading repository…
      </div>
    );
  }

  return (
    <RepoDetailPanel
      detail={detail}
      tab={tab}
      forkBusy={forkBusy}
      forkFeedback={forkFeedback}
      reportOpen={reportOpen}
      reportReason={reportReason}
      reportBusy={reportBusy}
      reportStatus={reportStatus}
      onTabChange={handleTabChange}
      onFork={handleFork}
      onToggleReport={() => setReportOpen((prev) => !prev)}
      onReportReasonChange={setReportReason}
      onSubmitReport={handleSubmitReport}
    />
  );
}
