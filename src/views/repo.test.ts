import { describe, expect, test } from "bun:test";
import { CATALOG_PARTS } from "../lib/catalog";
import type { AnythingRepositoryView } from "../lib/commons-api";
import { renderRepoView } from "./repo";

describe("repository details", () => {
  test("shows returned metadata and never presents generated source as a stored file", () => {
    const main = { innerHTML: "", querySelector: () => null } as unknown as HTMLElement;
    const part = CATALOG_PARTS[0];
    if (!part) throw new Error("missing test part");
    const repo: AnythingRepositoryView = {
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
    renderRepoView(main, {
      owner: repo.owner,
      slug: repo.slug,
      part,
      card: null,
      detail: repo,
      tab: "code",
      params: part.defaults,
      apiBase: "https://example.org",
      preview3d: null,
      viewport2d: null,
      onTabChange: () => {},
      onParamsChange: () => {},
    });
    expect(main.innerHTML).toContain("&lt;readme&gt;");
    expect(main.innerHTML).toContain("Source files and design previews are not available yet.");
    expect(main.innerHTML).not.toContain("param module_mm");
    expect(main.innerHTML).not.toContain("Build Flow · Passing");
    expect(main.innerHTML).toContain('data-action="fork"');
  });
});
