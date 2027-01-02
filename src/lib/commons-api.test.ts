import { describe, expect, test } from "bun:test";

import { CATALOG_PARTS } from "./catalog";
import {
  getCommonsRepo,
  listCommonsRepos,
  mapRepositoryCardToCatalogPart,
  submitReport,
  submitTakedown,
  type AnythingRepositoryCard,
  type AnythingRepositoryView,
} from "./commons-api";
import type { AnythingFetcher } from "./upload-client";

const SAMPLE_CARD: AnythingRepositoryCard = {
  owner: "archee",
  slug: "iso-spur-gear-m2-z24",
  title: "Live ISO Spur Gear",
  summary: "Live Commons catalog entry",
  tags: ["gears", "iso53"],
  installs: 42,
  updated_at: "2026-12-20T10:00:00Z",
  license: "MIT",
  visibility: "public",
  verification_tier: "built",
  source_format: "arc",
  stars: 7,
  ports: ["shaft:12H7/k6"],
  envelope_mm: { outer: 52, width: 14 },
};

const SAMPLE_VIEW: AnythingRepositoryView = {
  ...SAMPLE_CARD,
  readme: "# Live ISO Spur Gear",
  revisions: [
    {
      version: "1.2.0",
      commit: "abcdef123456",
      size_bytes: 2048,
      bundle_sha256: "abcdef1234567890",
      certificate_id: "seal-gear-m2z24-01",
      created_at: "2026-12-20T10:00:00Z",
    },
  ],
  dependencies: [{ alias: "key", source: "archee/din6885-key", version: "1.0.0" }],
  version: "1.2.0",
  forked_from_id: null,
  checkpoint_ref: "main",
  graph_blob_key: null,
  specs: { module: 2 },
  verify_summary: { passed: true },
  moderation_status: "active",
};

function urlOf(input: string | URL | Request): string {
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

describe("commons-api client", () => {
  test("lists live Commons repos with query params and maps them to CatalogPart", async () => {
    const requestedUrls: string[] = [];
    const fetcher: AnythingFetcher = async (input) => {
      requestedUrls.push(urlOf(input));
      return new Response(JSON.stringify([SAMPLE_CARD]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const result = await listCommonsRepos({
      apiBase: "https://api.archee.studio/",
      query: { q: "gear", tier: "built", limit: 10 },
      fetcher,
    });

    expect(requestedUrls).toEqual([
      "https://api.archee.studio/v1/anything?q=gear&tier=built&limit=10",
    ]);
    expect(result.source).toBe("live");
    expect(result.error).toBeNull();
    expect(result.cards).toHaveLength(1);
    expect(result.parts[0]?.title).toBe("Live ISO Spur Gear");

    const mapped = mapRepositoryCardToCatalogPart({
      ...SAMPLE_CARD,
      slug: "custom-bearing-6204",
      tags: ["bearing"],
      ports: { inner: "20k6" },
    });
    expect(mapped.category).toBe("bearings");
    expect(mapped.ports).toEqual(["inner:20k6"]);
  });

  test("falls back gracefully to static CATALOG_PARTS on network, HTTP, or malformed responses", async () => {
    const networkFetcher: AnythingFetcher = async () => {
      throw new Error("offline");
    };
    const netRes = await listCommonsRepos({
      apiBase: "https://api.archee.studio",
      fetcher: networkFetcher,
    });
    expect(netRes.source).toBe("fallback");
    expect(netRes.parts).toEqual(CATALOG_PARTS);
    expect(netRes.error?.code).toBe("network");

    const httpFetcher: AnythingFetcher = async () => new Response("nope", { status: 503 });
    const httpRes = await listCommonsRepos({
      apiBase: "https://api.archee.studio",
      fetcher: httpFetcher,
    });
    expect(httpRes.source).toBe("fallback");
    expect(httpRes.error?.code).toBe("http");
    expect(httpRes.error?.status).toBe(503);

    const badShapeFetcher: AnythingFetcher = async () =>
      new Response(JSON.stringify([{ owner: "archee" }]), { status: 200 });
    const badRes = await listCommonsRepos({
      apiBase: "https://api.archee.studio",
      fetcher: badShapeFetcher,
    });
    expect(badRes.source).toBe("fallback");
    expect(badRes.error?.code).toBe("invalid_response");
  });

  test("preserves an empty live repository list", async () => {
    const emptyFetcher: AnythingFetcher = async () => new Response("[]", { status: 200 });
    const emptyRes = await listCommonsRepos({
      apiBase: "https://api.archee.studio",
      fetcher: emptyFetcher,
    });
    expect(emptyRes.source).toBe("live");
    expect(emptyRes.error).toBeNull();
    expect(emptyRes.cards).toEqual([]);
    expect(emptyRes.parts).toEqual([]);
  });

  test("fetches live repo detail and falls back on 404 or invalid slug", async () => {
    const okFetcher: AnythingFetcher = async () =>
      new Response(JSON.stringify(SAMPLE_VIEW), { status: 200 });
    const okRes = await getCommonsRepo({
      apiBase: "https://api.archee.studio",
      owner: "archee",
      slug: "iso-spur-gear-m2-z24",
      fetcher: okFetcher,
    });
    expect(okRes.source).toBe("live");
    expect(okRes.repo?.revisions[0]?.version).toBe("1.2.0");
    expect(okRes.repo?.dependencies[0]?.alias).toBe("key");

    const notFoundFetcher: AnythingFetcher = async () => new Response("missing", { status: 404 });
    const missRes = await getCommonsRepo({
      apiBase: "https://api.archee.studio",
      owner: "archee",
      slug: "iso-spur-gear-m2-z24",
      fetcher: notFoundFetcher,
    });
    expect(missRes.source).toBe("fallback");
    expect(missRes.part?.slug).toBe("iso-spur-gear-m2-z24");
    expect(missRes.error?.status).toBe(404);

    const invalidRes = await getCommonsRepo({
      apiBase: "https://api.archee.studio",
      owner: "../bad",
      slug: "part",
      fetcher: okFetcher,
    });
    expect(invalidRes.source).toBe("fallback");
    expect(invalidRes.error?.code).toBe("invalid_input");
  });

  test("submits report and takedown with validation and offline/401 fallback signaling", async () => {
    const reportFetcher: AnythingFetcher = async (input, init) => {
      expect(urlOf(input)).toBe("https://api.archee.studio/v1/anything/archee/part-1/report");
      expect(init?.method).toBe("POST");
      return new Response(
        JSON.stringify({
          id: "rep-1",
          status: "open",
          created_at: "2026-12-26T00:00:00Z",
        }),
        { status: 201 },
      );
    };
    const reportRes = await submitReport({
      apiBase: "https://api.archee.studio",
      owner: "archee",
      slug: "part-1",
      reason: "Copyright notice",
      fetcher: reportFetcher,
    });
    expect(reportRes.ok).toBe(true);
    if (reportRes.ok) {
      expect(reportRes.synced).toBe(true);
      expect(reportRes.data.status).toBe("open");
    }

    const emptyReason = await submitTakedown({
      apiBase: "https://api.archee.studio",
      owner: "archee",
      slug: "part-1",
      reason: "   ",
      fetcher: reportFetcher,
    });
    expect(emptyReason.ok).toBe(false);
    if (!emptyReason.ok) {
      expect(emptyReason.error.code).toBe("invalid_input");
      expect(emptyReason.offlineFallback).toBe(false);
    }

    const takedownOkFetcher: AnythingFetcher = async () =>
      new Response(
        JSON.stringify({
          id: "repo-1",
          moderation_status: "taken_down",
          visibility: "private",
          updated_at: "2026-12-26T00:00:00Z",
        }),
        { status: 200 },
      );
    const tdOk = await submitTakedown({
      apiBase: "https://api.archee.studio",
      owner: "archee",
      slug: "part-1",
      reason: "Faculty takedown",
      authToken: "tok",
      fetcher: takedownOkFetcher,
    });
    expect(tdOk.ok).toBe(true);
    if (tdOk.ok) {
      expect(tdOk.data.moderation_status).toBe("taken_down");
    }

    const unauthFetcher: AnythingFetcher = async () => new Response("unauth", { status: 401 });
    const td401 = await submitTakedown({
      apiBase: "https://api.archee.studio",
      owner: "archee",
      slug: "part-1",
      reason: "Faculty takedown",
      fetcher: unauthFetcher,
    });
    expect(td401.ok).toBe(false);
    if (!td401.ok) {
      expect(td401.synced).toBe(false);
      expect(td401.offlineFallback).toBe(true);
      expect(td401.error.status).toBe(401);
    }
  });
});
