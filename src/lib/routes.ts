import type { AppRoute, ProfileTab, RepoTab } from "../types";
import { hasConfiguratorQuery } from "./configurator-link";
import { SEAL_RECORDS } from "./seal";

function safeDecodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function extractSearchQuery(search: string): string {
  const trimmed = search.trim();
  if (!trimmed) return "";
  return trimmed.startsWith("?") ? trimmed : `?${trimmed}`;
}

function parseRepoTab(raw: string | undefined, search: string): RepoTab {
  const segment = raw?.trim().toLowerCase();
  if (segment === "2d") return "2d";
  if (segment === "code") return "code";
  if (segment === "bom" || segment === "specs") return "specs";
  if (segment === "revisions" || segment === "history" || segment === "seal") return "revisions";
  if (segment === "3d") return "3d";
  if (!search) return "3d";
  const param = new URLSearchParams(search).get("tab")?.trim().toLowerCase();
  if (param === "2d" || param === "code" || param === "specs" || param === "revisions") {
    return param;
  }
  if (param === "bom") return "specs";
  return "3d";
}

function parseProfileTab(raw: string | undefined, search: string): ProfileTab {
  const segment = raw?.trim().toLowerCase();
  if (segment === "starred") return "starred";
  const param = search ? new URLSearchParams(search).get("tab")?.trim().toLowerCase() : undefined;
  return param === "starred" ? "starred" : "repos";
}

export function repoTabPath(owner: string, slug: string, tab: RepoTab): string {
  const base = `/@${encodeURIComponent(owner)}/${encodeURIComponent(slug)}`;
  if (tab === "3d") return base;
  if (tab === "specs") return `${base}/bom`;
  return `${base}/${tab}`;
}

export function parseRoute(rawPath: string, rawSearch = ""): AppRoute {
  const qIndex = rawPath.indexOf("?");
  const pathname = qIndex >= 0 ? rawPath.slice(0, qIndex) : rawPath;
  const inlineSearch = qIndex >= 0 ? rawPath.slice(qIndex) : "";
  const search = extractSearchQuery(rawSearch || inlineSearch);
  const clean = pathname.replace(/(?<!\/)\/+$/, "") || "/";

  if (clean === "/" || clean === "/explore" || clean === "/browse") {
    const q = search ? new URLSearchParams(search).get("q")?.trim() : undefined;
    return q ? { kind: "explore", query: q } : { kind: "explore" };
  }
  if (clean === "/users" || clean === "/creators") {
    const q = search ? new URLSearchParams(search).get("q")?.trim() : undefined;
    return q ? { kind: "users", query: q } : { kind: "users" };
  }
  if (clean === "/share" || clean === "/new") {
    return { kind: "share" };
  }
  if (clean === "/sync" || clean === "/github") {
    return { kind: "sync" };
  }
  if (clean.startsWith("/@")) {
    const parts = clean.slice(2).split("/").filter(Boolean);
    const owner = parts[0] ? safeDecodeSegment(parts[0]) : "";
    const second = parts[1] ? safeDecodeSegment(parts[1]) : "";
    const third = parts[2] ? safeDecodeSegment(parts[2]) : undefined;
    if (owner && (!second || second === "starred" || second === "repos")) {
      return { kind: "profile", owner, tab: parseProfileTab(second, search) };
    }
    if (owner && second) {
      return { kind: "repo", owner, slug: second, tab: parseRepoTab(third, search) };
    }
    return { kind: "explore" };
  }
  if (clean.startsWith("/repos/")) {
    const parts = clean.slice(7).split("/").filter(Boolean);
    const owner = parts[0] ? safeDecodeSegment(parts[0]).replace(/^@/, "") : "";
    const slug = parts[1] ? safeDecodeSegment(parts[1]) : "";
    const third = parts[2] ? safeDecodeSegment(parts[2]) : undefined;
    if (owner && slug) {
      return { kind: "repo", owner, slug, tab: parseRepoTab(third, search) };
    }
    return { kind: "explore" };
  }
  if (clean.startsWith("/s/")) {
    const sealId = safeDecodeSegment(clean.slice(3));
    return { kind: "seal", sealId };
  }
  if (clean === "/s") {
    return { kind: "seal", sealId: SEAL_RECORDS[0]?.sealId ?? "seal-gear-m2z24-01" };
  }
  if (clean === "/parts") {
    return hasConfiguratorQuery(search)
      ? { kind: "catalog", partSlug: null, query: search }
      : { kind: "catalog", partSlug: null };
  }
  if (clean.startsWith("/parts/")) {
    const partSlug = safeDecodeSegment(clean.slice(7));
    return hasConfiguratorQuery(search)
      ? { kind: "catalog", partSlug, query: search }
      : { kind: "catalog", partSlug };
  }
  return { kind: "explore" };
}
