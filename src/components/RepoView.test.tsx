import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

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
  revisions: [],
  dependencies: [],
  version: null,
  forked_from_id: null,
  checkpoint_ref: null,
  graph_blob_key: null,
  specs: null,
  verify_summary: null,
  moderation_status: "active",
};

describe("repository details", () => {
  test("escapes repository metadata and omits unavailable source and previews", () => {
    const html = renderToStaticMarkup(createElement(RepoDetailPanel, { detail: REPO }));
    expect(html).toContain("&lt;readme&gt;");
    expect(html).toContain("Source files and design previews are not available yet.");
    expect(html).toContain('data-action="fork"');
    expect(html).not.toContain("param module_mm");
    expect(html).toContain("No revisions available.");
  });
});
