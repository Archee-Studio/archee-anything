"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useRegistry } from "@/components/RegistryProvider";
import { getCommonsRepo, type AnythingRepositoryView } from "@/lib/commons-api";
import { repoTabPath } from "@/lib/routes";

export type ForkFeedback =
  | { kind: "none" }
  | { kind: "text"; text: string }
  | { kind: "login" }
  | { kind: "created"; href: string };

export function RepoDetailPanel({
  detail,
  forkBusy = false,
  forkFeedback = { kind: "none" },
  onFork,
}: {
  detail: AnythingRepositoryView;
  forkBusy?: boolean;
  forkFeedback?: ForkFeedback;
  onFork?: () => void;
}) {
  return (
    <>
      <div className="repo-crumb">
        <Link href="/explore">← Explore</Link>
        <span>/</span>
        <strong>
          @{detail.owner}/{detail.slug}
        </strong>
      </div>
      <section className="repo-header">
        <div>
          <h1>{detail.title}</h1>
          <p className="repo-desc">{detail.summary}</p>
          <div className="badge-row">
            <span className="meta-pill">{detail.license}</span>
            <span className="meta-pill">{detail.visibility}</span>
            <span className="meta-pill">
              ★ {detail.stars} · ↓ {detail.installs}
            </span>
          </div>
        </div>
        <div className="repo-header-actions">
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
      <section className="specs-card">
        <h2>About</h2>
        <p>{detail.readme}</p>
        <p>Source files and design previews are not available yet.</p>
      </section>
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
                  <td>{revision.size_bytes} bytes</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>No revisions available.</p>
        )}
      </section>
    </>
  );
}

export function RepoView({ owner, slug }: { owner: string; slug: string }) {
  const { apiBase, parts } = useRegistry();
  const [detail, setDetail] = useState<AnythingRepositoryView | null>(null);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [forkBusy, setForkBusy] = useState(false);
  const [forkFeedback, setForkFeedback] = useState<ForkFeedback>({ kind: "none" });
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    let active = true;
    const key = `${owner}/${slug}`;
    setDetail(null);
    setRepoError(null);
    setForkFeedback({ kind: "none" });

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
      forkBusy={forkBusy}
      forkFeedback={forkFeedback}
      onFork={handleFork}
    />
  );
}
