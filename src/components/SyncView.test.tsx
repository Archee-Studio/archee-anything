import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { isImeEnter, SyncConnectionsPanel, SyncPreviewPanel, SyncView } from "./SyncView";
import type { GitHubConnection, GitHubSyncPreview } from "../lib/github-sync";
import { parseRoute } from "../lib/routes";

const PREVIEW: GitHubSyncPreview = {
  metadata: {
    owner: "Acme",
    repo: "Gearbox",
    name: "Gearbox",
    fullName: "Acme/Gearbox",
    htmlUrl: "https://github.com/Acme/Gearbox",
    description: "Planetary <script>alert(1)</script> gearbox",
    defaultBranch: "main",
    license: "MIT",
    topics: ["gearbox"],
    stars: 12,
    private: false,
  },
  ref: "main",
  commitSha: "abcdef1234567890",
  pathPrefix: "parts",
  truncated: false,
  files: [
    {
      path: "parts/ring.arcl",
      source: 'record "Acme/Gearbox" "2.1.0"\npart ring {}\n',
      sizeBytes: 2048,
    },
  ],
  readmePath: "README.md",
  readmeMd: "# Gearbox",
  recordVersion: "2.1.0",
  suggestedVersion: "2.1.0+gh.abcdef1",
  sourceBytes: 2048,
};

const CONNECTION: GitHubConnection = {
  fullName: "Acme/Gearbox",
  owner: "Acme",
  repo: "Gearbox",
  ref: "main",
  pathPrefix: "parts",
  targetOwner: "acme",
  targetSlug: "gearbox",
  visibility: "public",
  lastCommitSha: "abcdef1234567890",
  lastVersion: "2.1.0+gh.abcdef1",
  lastSyncedAt: "2026-12-31T10:00:00.000Z",
};

describe("GitHub sync route and view", () => {
  test("routes /sync and the /github alias", () => {
    expect(parseRoute("/sync")).toEqual({ kind: "sync" });
    expect(parseRoute("/github/")).toEqual({ kind: "sync" });
  });

  test("renders the sync form with hardened token input and connected section", () => {
    const html = renderToStaticMarkup(
      createElement(SyncView, { apiBaseOverride: "https://api.archee.studio" }),
    );
    expect(html).toContain("Sync .arcl designs from GitHub");
    expect(html).toContain('data-role="sync-url"');
    expect(html).toContain('data-role="sync-token"');
    expect(html).toContain('type="password"');
    expect(html).toContain('autoComplete="off"');
    expect(html).toContain('spellCheck="false"');
    expect(html).toContain("Token stays in memory only");
    expect(html).toContain("Connected GitHub repositories");
    expect(html).toContain("Sync to Anything");
  });

  test("enforces single primary CTA and no spaced em-dashes in copy", () => {
    const html = renderToStaticMarkup(
      createElement(SyncView, { apiBaseOverride: "https://api.archee.studio" }),
    );
    const ctaMatches = html.match(/class="[^"]*\bbtn-cta\b[^"]*"/g) ?? [];
    expect(ctaMatches).toHaveLength(1);
    expect(html).not.toContain(" — ");
  });

  test("guards IME composition enter events", () => {
    expect(isImeEnter({ isComposing: true, keyCode: 13 })).toBe(true);
    expect(isImeEnter({ isComposing: false, keyCode: 229 })).toBe(true);
    expect(isImeEnter({ isComposing: false, keyCode: 13 })).toBe(false);
  });

  test("escapes preview metadata and shows file links, total size and version", () => {
    const html = renderToStaticMarkup(
      createElement(SyncPreviewPanel, { preview: PREVIEW, visibility: "unlisted" }),
    );
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("parts/ring.arcl");
    expect(html).toContain("https://github.com/Acme/Gearbox/blob/abcdef1234567890/parts/ring.arcl");
    expect(html).toContain("2.1.0+gh.abcdef1");
    expect(html).toContain("2.0 KB");
    expect(html).toContain("unlisted");
  });

  test("renders connected rows with sync and remove controls and actionable empty state", () => {
    const empty = renderToStaticMarkup(createElement(SyncConnectionsPanel, { connections: [] }));
    expect(empty).toContain("No repositories connected yet.");
    expect(empty).toContain('data-action="focus-repo-url"');
    const html = renderToStaticMarkup(
      createElement(SyncConnectionsPanel, { connections: [CONNECTION] }),
    );
    expect(html).toContain("Acme/Gearbox");
    expect(html).toContain('data-action="sync-connection"');
    expect(html).toContain('data-action="remove-connection"');
    expect(html).toContain("/@acme/gearbox");
    expect(html).toContain("2026-12-31 10:00:00 UTC");
  });
});
