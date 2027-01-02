import { describe, expect, test } from "bun:test";

import {
  buildPublishRequest,
  extractRecordVersion,
  GitHubSyncError,
  loadConnections,
  loadGitHubRepo,
  parseGitHubRepoInput,
  publishBundle,
  removeConnection,
  slugifyRepoSlug,
  syncGitHubRepo,
  upsertConnection,
  versionForCommit,
  type GitHubConnection,
  type GitHubSyncPreview,
  type KeyValueStorage,
} from "./github-sync";
import type { AnythingFetcher } from "./upload-client";

const META = {
  name: "Gearbox",
  full_name: "Acme/Gearbox",
  html_url: "https://github.com/Acme/Gearbox",
  description: "Planetary gearbox",
  default_branch: "main",
  owner: { login: "Acme" },
  stargazers_count: 12,
  private: false,
  license: { spdx_id: "MIT" },
  topics: ["gearbox"],
};

const TREE = {
  truncated: false,
  tree: [
    { path: "README.md", type: "blob", sha: "readme-sha", size: 30 },
    { path: "parts/ring.arcl", type: "blob", sha: "ring-sha", size: 100 },
    { path: "parts/sun.arcl", type: "blob", sha: "sun-sha", size: 90 },
    { path: "docs/notes.md", type: "blob", sha: "notes-sha", size: 20 },
  ],
};

const BLOBS: Record<string, string> = {
  "readme-sha": "# Gearbox\n",
  "ring-sha": 'record "Acme/Gearbox" "2.1.0"\npart ring {}\n',
  "sun-sha": 'record "Acme/Gearbox" "2.1.0"\npart sun {}\n',
};

const PUBLISH_RESPONSE = {
  org_slug: "acme",
  repo_slug: "gearbox",
  version: "2.1.0+gh.abcdef1",
  visibility: "public",
  arc_merkle_root: "root",
  sanitized_readme: "<p>Gearbox</p>",
  publishes_this_hour: 1,
  verify_url: "https://archee.studio/s/root",
  verification_tier: "arc",
  source_format: "arc",
  license: "Apache-2.0",
};

function urlOf(input: string | URL | Request): string {
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function githubFetcher(
  calls: Array<{
    url: string;
    method: string;
    authorization: string | null;
    accept: string | null;
  }>,
  overrides: { tree?: unknown; metaStatus?: number; commitStatus?: number } = {},
): AnythingFetcher {
  return async (input, init) => {
    const url = urlOf(input);
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method: init?.method ?? "GET",
      authorization: headers.get("Authorization"),
      accept: headers.get("Accept"),
    });
    if (url === "https://api.github.com/repos/Acme/Gearbox") {
      if (overrides.metaStatus && overrides.metaStatus !== 200) {
        return jsonResponse({ message: "Not Found" }, overrides.metaStatus);
      }
      return jsonResponse(META);
    }
    if (url === "https://api.github.com/repos/Acme/Gearbox/commits/main") {
      if (overrides.commitStatus && overrides.commitStatus !== 200) {
        return jsonResponse({ message: "No commit" }, overrides.commitStatus);
      }
      return jsonResponse({ sha: "abcdef1234567890" });
    }
    if (
      url === "https://api.github.com/repos/Acme/Gearbox/git/trees/abcdef1234567890?recursive=1"
    ) {
      return jsonResponse(overrides.tree ?? TREE);
    }
    if (url.startsWith("https://api.github.com/repos/Acme/Gearbox/git/blobs/")) {
      const sha = url.split("/").pop() ?? "";
      const body = BLOBS[sha];
      if (body === undefined) return jsonResponse({ message: "Not Found" }, 404);
      return new Response(body, { status: 200 });
    }
    return jsonResponse({ message: "unexpected" }, 404);
  };
}

class MemoryStorage implements KeyValueStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe("GitHub repository input parsing", () => {
  test("accepts URLs, owner/repo, SSH remotes and tree URLs", () => {
    expect(parseGitHubRepoInput("https://github.com/Acme/Gearbox")).toEqual({
      ok: true,
      owner: "Acme",
      repo: "Gearbox",
      ref: null,
      pathPrefix: null,
    });
    expect(parseGitHubRepoInput("https://github.com/Acme/Gearbox.git")).toEqual({
      ok: true,
      owner: "Acme",
      repo: "Gearbox",
      ref: null,
      pathPrefix: null,
    });
    expect(parseGitHubRepoInput("github.com/Acme/Gearbox/tree/feature/parts/gears")).toEqual({
      ok: true,
      owner: "Acme",
      repo: "Gearbox",
      ref: "feature",
      pathPrefix: "parts/gears",
    });
    expect(parseGitHubRepoInput("git@github.com:Acme/Gearbox.git")).toEqual({
      ok: true,
      owner: "Acme",
      repo: "Gearbox",
      ref: null,
      pathPrefix: null,
    });
    expect(parseGitHubRepoInput("  Acme/Gearbox/  ")).toEqual({
      ok: true,
      owner: "Acme",
      repo: "Gearbox",
      ref: null,
      pathPrefix: null,
    });
  });

  test("rejects empty input, non-GitHub hosts and bad names", () => {
    expect(parseGitHubRepoInput("").ok).toBe(false);
    expect(parseGitHubRepoInput("https://gitlab.com/Acme/Gearbox").ok).toBe(false);
    expect(parseGitHubRepoInput("Acme/Gearbox/tree/main").ok).toBe(false);
    expect(parseGitHubRepoInput("https://github.com/Acme/Gearbox/blob/main/a.arcl").ok).toBe(false);
    expect(parseGitHubRepoInput("Acme").ok).toBe(false);
    expect(parseGitHubRepoInput("Acme/../secret").ok).toBe(false);
    expect(parseGitHubRepoInput("https://github.com/Acme/Gearbox/tree/").ok).toBe(false);
  });
});

describe("GitHub source loading", () => {
  test("loads metadata, tree, README and .arcl blobs at the resolved commit", async () => {
    const calls: Array<{
      url: string;
      method: string;
      authorization: string | null;
      accept: string | null;
    }> = [];
    const preview = await loadGitHubRepo({
      input: "Acme/Gearbox",
      fetcher: githubFetcher(calls),
    });
    expect(preview.metadata.owner).toBe("Acme");
    expect(preview.metadata.fullName).toBe("Acme/Gearbox");
    expect(preview.metadata.license).toBe("MIT");
    expect(preview.ref).toBe("main");
    expect(preview.commitSha).toBe("abcdef1234567890");
    expect(preview.pathPrefix).toBe("");
    expect(preview.readmePath).toBe("README.md");
    expect(preview.readmeMd).toBe("# Gearbox\n");
    expect(preview.files.map((file) => file.path)).toEqual(["parts/ring.arcl", "parts/sun.arcl"]);
    expect(preview.recordVersion).toBe("2.1.0");
    expect(preview.suggestedVersion).toBe("2.1.0+gh.abcdef1");
    expect(preview.sourceBytes).toBeGreaterThan(0);
    expect(calls.some((call) => call.url.endsWith("/commits/main"))).toBe(true);
    const blobCalls = calls.filter((call) => call.url.includes("/git/blobs/"));
    expect(blobCalls).toHaveLength(3);
    expect(blobCalls.every((call) => call.accept?.includes("raw"))).toBe(true);
    expect(calls.every((call) => call.authorization === null)).toBe(true);
  });

  test("filters by folder prefix and sends a token for private repositories", async () => {
    const calls: Array<{
      url: string;
      method: string;
      authorization: string | null;
      accept: string | null;
    }> = [];
    const preview = await loadGitHubRepo({
      input: "https://github.com/Acme/Gearbox/tree/main/parts",
      token: "ghp_secret",
      fetcher: githubFetcher(calls),
    });
    expect(preview.pathPrefix).toBe("parts");
    expect(preview.files.map((file) => file.path)).toEqual(["parts/ring.arcl", "parts/sun.arcl"]);
    expect(calls.every((call) => call.authorization === "Bearer ghp_secret")).toBe(true);
  });

  test("surfaces missing sources, missing repos and rate limits", async () => {
    const noSources = await loadGitHubRepo({
      input: "Acme/Gearbox",
      pathPrefix: "docs",
      fetcher: githubFetcher([], {
        tree: { truncated: false, tree: [{ path: "docs/notes.md", type: "blob", sha: "x" }] },
      }),
    }).catch((err: unknown) => err);
    expect(noSources).toBeInstanceOf(GitHubSyncError);
    expect((noSources as GitHubSyncError).code).toBe("empty_repo");

    const missing = await loadGitHubRepo({
      input: "Acme/Private",
      fetcher: githubFetcher([], { metaStatus: 404 }),
    }).catch((err: unknown) => err);
    expect(missing).toBeInstanceOf(GitHubSyncError);
    expect((missing as GitHubSyncError).status).toBe(404);
    expect((missing as GitHubSyncError).message).toContain("token");

    const rateLimited = await loadGitHubRepo({
      input: "Acme/Gearbox",
      fetcher: async () => jsonResponse({ message: "API rate limit exceeded" }, 403),
    }).catch((err: unknown) => err);
    expect(rateLimited).toBeInstanceOf(GitHubSyncError);
    expect((rateLimited as GitHubSyncError).message).toContain("rate limit");
  });
});

describe("publish request and API client", () => {
  test("builds a valid publish request and version", async () => {
    const preview = await loadGitHubRepo({
      input: "Acme/Gearbox",
      fetcher: githubFetcher([]),
    });
    const request = buildPublishRequest(preview, { visibility: "unlisted" });
    expect(request.org_slug).toBe("acme");
    expect(request.repo_slug).toBe("gearbox");
    expect(request.version).toBe("2.1.0+gh.abcdef1");
    expect(request.title).toBe("Gearbox");
    expect(request.summary).toBe("Planetary gearbox");
    expect(request.readme_md).toBe("# Gearbox");
    expect(request.visibility).toBe("unlisted");
    expect(Object.keys(request.arc_sources)).toEqual(["parts/ring.arcl", "parts/sun.arcl"]);
    expect(request.bundle_bytes_len).toBeGreaterThan(0);
    expect(request.deps).toEqual([]);

    expect(slugifyRepoSlug(" My Gearbox! ")).toBe("my-gearbox");
    expect(slugifyRepoSlug("???")).toBe("design");
    expect(versionForCommit("1.0.0", "1234567890")).toBe("1.0.0+gh.1234567");
    expect(extractRecordVersion([{ source: 'record "a/b" "3.4.5"\n' }])).toBe("3.4.5");
    expect(() => buildPublishRequest(preview, { version: "bad/version" })).toThrow(GitHubSyncError);
  });

  test("posts the bundle to Archee Anything and parses the response", async () => {
    const preview = await loadGitHubRepo({
      input: "Acme/Gearbox",
      fetcher: githubFetcher([]),
    });
    const request = buildPublishRequest(preview);
    const calls: Array<{
      url: string;
      method: string;
      credentials: RequestCredentials | undefined;
      contentType: string | null;
      body: string;
    }> = [];
    const fetcher: AnythingFetcher = async (input, init) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: urlOf(input),
        method: init?.method ?? "GET",
        credentials: init?.credentials,
        contentType: headers.get("Content-Type"),
        body: typeof init?.body === "string" ? init.body : "",
      });
      return jsonResponse(PUBLISH_RESPONSE, 201);
    };
    const response = await publishBundle({
      apiBase: "https://api.archee.studio/",
      request,
      fetcher,
    });
    expect(response.repo_slug).toBe("gearbox");
    expect(response.verification_tier).toBe("arc");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.archee.studio/v1/anything/publish");
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.credentials).toBe("include");
    expect(calls[0]?.contentType).toBe("application/json");
    expect(JSON.parse(calls[0]?.body ?? "{}").arc_sources["parts/ring.arcl"]).toContain(
      "part ring",
    );
  });

  test("reports sign-in and server validation failures", async () => {
    const preview = await loadGitHubRepo({
      input: "Acme/Gearbox",
      fetcher: githubFetcher([]),
    });
    const request = buildPublishRequest(preview);
    const unauthorized = await publishBundle({
      apiBase: "https://api.archee.studio",
      request,
      fetcher: async () => jsonResponse({ error: "unauthorized", code: "unauthorized" }, 401),
    }).catch((err: unknown) => err);
    expect(unauthorized).toBeInstanceOf(GitHubSyncError);
    expect((unauthorized as GitHubSyncError).code).toBe("publish_http");
    expect((unauthorized as GitHubSyncError).status).toBe(401);

    const invalid = await publishBundle({
      apiBase: "https://api.archee.studio",
      request,
      fetcher: async () =>
        jsonResponse(
          { error: "invalid .arcl in parts/ring.arcl: expected }", code: "invalid_input" },
          400,
        ),
    }).catch((err: unknown) => err);
    expect(invalid).toBeInstanceOf(GitHubSyncError);
    expect((invalid as GitHubSyncError).message).toContain("invalid .arcl");
  });

  test("syncs end-to-end and keeps connections in storage", async () => {
    const previewFetcher = githubFetcher([]);
    const fetcher: AnythingFetcher = async (input, init) => {
      const url = urlOf(input);
      if (url.startsWith("https://api.archee.studio/v1/anything/publish")) {
        expect(init?.method).toBe("POST");
        return jsonResponse(PUBLISH_RESPONSE, 201);
      }
      return previewFetcher(input, init);
    };
    const result = await syncGitHubRepo({
      apiBase: "https://api.archee.studio",
      input: "Acme/Gearbox",
      visibility: "public",
      fetcher,
    });
    expect(result.request.repo_slug).toBe("gearbox");
    expect(result.connection.fullName).toBe("Acme/Gearbox");
    expect(result.connection.targetOwner).toBe("acme");
    expect(result.connection.targetSlug).toBe("gearbox");
    expect(result.connection.lastCommitSha).toBe("abcdef1234567890");
    expect(result.connection.lastVersion).toBe("2.1.0+gh.abcdef1");

    const storage = new MemoryStorage();
    const saved = upsertConnection(result.connection, storage);
    expect(saved).toHaveLength(1);
    const updated: GitHubConnection = {
      ...result.connection,
      lastCommitSha: "9999999999999999",
      lastVersion: "2.1.1+gh.9999999",
    };
    expect(upsertConnection(updated, storage)).toHaveLength(1);
    expect(loadConnections(storage)[0]?.lastVersion).toBe("2.1.1+gh.9999999");
    expect(removeConnection("acme/gearbox", storage)).toEqual([]);
    expect(loadConnections(storage)).toEqual([]);

    storage.setItem("archee.anything.github.connections.v1", "not-json");
    expect(loadConnections(storage)).toEqual([]);
    storage.setItem(
      "archee.anything.github.connections.v1",
      JSON.stringify([{ fullName: "broken" }, result.connection]),
    );
    expect(loadConnections(storage)).toHaveLength(1);
    expect(loadConnections(null)).toEqual([]);
  });

  test("keeps preview type stable for callers", async () => {
    const preview: GitHubSyncPreview = await loadGitHubRepo({
      input: "Acme/Gearbox",
      fetcher: githubFetcher([]),
    });
    expect(preview.truncated).toBe(false);
    expect(preview.metadata.topics).toEqual(["gearbox"]);
  });
});
