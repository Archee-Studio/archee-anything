import { describe, expect, test } from "bun:test";

import { isAllowedApiBase, redactSecret, sanitizeHeaderToken } from "./env";
import { loadGitHubRepo, publishBundle } from "./github-sync";

describe("env and token hardening", () => {
  test("allows HTTPS API bases and localhost HTTP only", () => {
    expect(isAllowedApiBase("https://api.archee.studio")).toBe(true);
    expect(isAllowedApiBase("http://localhost:8787")).toBe(true);
    expect(isAllowedApiBase("http://127.0.0.1:8787")).toBe(true);
    expect(isAllowedApiBase("http://api.insecure.example")).toBe(false);
    expect(isAllowedApiBase("javascript:alert(1)")).toBe(false);
    expect(isAllowedApiBase("not-a-url")).toBe(false);
  });

  test("rejects tokens with control characters or internal whitespace", () => {
    expect(sanitizeHeaderToken("  ghp_example123  ")).toBe("ghp_example123");
    expect(sanitizeHeaderToken("   ")).toBe("");
    expect(() => sanitizeHeaderToken("ghp_bad\r\nX-Evil: 1")).toThrow();
    expect(() => sanitizeHeaderToken("ghp_bad token")).toThrow();
  });

  test("redacts tokens from error messages", () => {
    const secret = "ghp_secret_value";
    expect(redactSecret(`request failed with ${secret}`, secret)).toBe(
      "request failed with [redacted]",
    );
  });

  test("rejects insecure publish endpoints and redacts network errors", async () => {
    const request = {
      org_slug: "acme",
      repo_slug: "gearbox",
      version: "1.0.0",
      title: "Industrial Gearbox",
      summary: "Planetary stage",
      readme_md: "# Gearbox",
      arc_sources: { "parts/main.arcl": "part gear {}" },
      deps: [],
      bundle_bytes_len: 12,
      visibility: "private" as const,
    };
    await expect(
      publishBundle({
        apiBase: "http://evil.example",
        request,
        authToken: "tok_abc",
        fetcher: async () => new Response("{}", { status: 200 }),
      }),
    ).rejects.toThrow("HTTPS");

    await expect(
      publishBundle({
        apiBase: "https://api.archee.studio",
        request,
        authToken: "tok_secret_123",
        fetcher: async () => {
          throw new Error("boom tok_secret_123");
        },
      }),
    ).rejects.toThrow("boom [redacted]");

    await expect(
      loadGitHubRepo({
        input: "acme/gearbox",
        token: "tok_secret_456",
        fetcher: async () => {
          throw new Error("network tok_secret_456");
        },
      }),
    ).rejects.toThrow("network [redacted]");
  });
});
