import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { avatarHueForHandle } from "./OwnerAvatar";
import { RepoDetailPanel } from "./RepoView";
import type { AnythingRepositoryView } from "../lib/commons-api";

const REPO: AnythingRepositoryView = {
  owner: "alice",
  slug: "engine",
  title: "Engine",
  summary: "A design",
  tags: [],
  installs: 0,
  updated_at: "2026-01-01",
  license: "MIT",
  visibility: "private",
  verification_tier: "arc",
  source_format: "arc",
  stars: 0,
  ports: [],
  envelope_mm: null,
  readme: "<readme>",
  revisions: [
    {
      version: "1.0.0",
      commit: "abc1234",
      size_bytes: 2048,
      bundle_sha256: "abc1234",
      certificate_id: null,
      created_at: "2026-01-01",
    },
  ],
  dependencies: [{ alias: "key", source: "archee/din6885-key", version: "1.0.0" }],
  version: "1.0.0",
  forked_from_id: null,
  checkpoint_ref: null,
  graph_blob_key: null,
  specs: null,
  verify_summary: null,
  moderation_status: "active",
};

describe("repository details", () => {
  test("escapes repository metadata, renders owner avatar, tabs, and actions", () => {
    const html = renderToStaticMarkup(createElement(RepoDetailPanel, { detail: REPO }));
    expect(html).toContain("&lt;readme&gt;");
    expect(html).toContain("Source files and design previews are not available yet.");
    expect(html).toContain('data-action="fork"');
    expect(html).toContain('data-action="toggle-report"');
    expect(html).toContain('href="/sync"');
    expect(html).toContain("avatar-circle sm");
    expect(html).toContain("Code (.arcl)");
    expect(html).not.toContain("param module_mm");
  });

  test("renders honest empty state and links in the file-first Code (.arcl) tab", () => {
    const html = renderToStaticMarkup(
      createElement(RepoDetailPanel, { detail: REPO, tab: "code" }),
    );
    expect(html).toContain("Source files and design previews are not available yet.");
    expect(html).toContain('href="/sync"');
    expect(html).toContain('href="/share"');
  });

  test("renders real source files when supplied to the Code (.arcl) tab", () => {
    const html = renderToStaticMarkup(
      createElement(RepoDetailPanel, {
        detail: REPO,
        tab: "code",
        sourceFiles: [
          { path: "parts/gear.arcl", source: 'part gear "Spur Gear" {}' },
          { path: "parts/shaft.arcl", source: 'part shaft "Drive Shaft" {}' },
        ],
      }),
    );
    expect(html).toContain("parts/gear.arcl");
    expect(html).toContain("parts/shaft.arcl");
    expect(html).toContain("tok-kw");
    expect(html).toContain("Download .arcl");
  });

  test("renders dependencies and formatted revisions tabs", () => {
    const depsHtml = renderToStaticMarkup(
      createElement(RepoDetailPanel, { detail: REPO, tab: "specs" }),
    );
    expect(depsHtml).toContain("archee/din6885-key");

    const revHtml = renderToStaticMarkup(
      createElement(RepoDetailPanel, { detail: REPO, tab: "revisions" }),
    );
    expect(revHtml).toContain("1.0.0");
    expect(revHtml).toContain("2.0 KB");
  });

  test("assigns deterministic avatar hues per handle", () => {
    expect(avatarHueForHandle("archee")).toBe(avatarHueForHandle("ARCHEE"));
    expect(avatarHueForHandle("nhankun")).toBeGreaterThanOrEqual(0);
  });
});
