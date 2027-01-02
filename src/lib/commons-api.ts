import type { CatalogPart, PartCategory } from "../types";
import { CATALOG_PARTS } from "./catalog";
import type { AnythingFetcher } from "./upload-client";

const MAX_REASON_LEN = 1000;
const SEGMENT_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;

export interface AnythingRepositoryCard {
  owner: string;
  slug: string;
  title: string;
  summary: string;
  tags: string[];
  installs: number;
  updated_at: string;
  license: string;
  visibility: string;
  verification_tier: string;
  source_format: string;
  stars: number;
  ports: unknown;
  envelope_mm: unknown;
}

export interface AnythingRevisionView {
  version: string;
  commit: string;
  size_bytes: number;
  bundle_sha256: string;
  certificate_id: string | null;
  created_at: string;
}

export interface AnythingDependencyView {
  alias: string;
  source: string;
  version: string;
}

export interface AnythingRepositoryView extends AnythingRepositoryCard {
  readme: string;
  revisions: AnythingRevisionView[];
  dependencies: AnythingDependencyView[];
  version: string | null;
  forked_from_id: string | null;
  checkpoint_ref: string | null;
  graph_blob_key: string | null;
  specs: unknown;
  verify_summary: unknown;
  moderation_status: string;
}

export interface ReportRepoResponse {
  id: string;
  status: string;
  created_at: string;
}

export interface TakedownRepoResponse {
  id: string;
  moderation_status: string;
  visibility: string;
  updated_at: string;
}

export interface ListCommonsQuery {
  q?: string;
  tier?: string;
  source_format?: string;
  tag?: string;
  license?: string;
  limit?: number;
  offset?: number;
}

export type CommonsErrorCode = "network" | "http" | "invalid_response" | "invalid_input";

export class CommonsApiError extends Error {
  readonly code: CommonsErrorCode;
  readonly status: number | null;

  constructor(code: CommonsErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = "CommonsApiError";
    this.code = code;
    this.status = status;
  }
}

export interface CommonsListResult {
  source: "live" | "fallback";
  cards: AnythingRepositoryCard[];
  parts: readonly CatalogPart[];
  error: CommonsApiError | null;
}

export interface CommonsDetailResult {
  source: "live" | "fallback";
  repo: AnythingRepositoryView | null;
  part: CatalogPart | null;
  error: CommonsApiError | null;
}

export type CommonsMutationResult<T> =
  | { ok: true; synced: true; data: T }
  | { ok: false; synced: false; offlineFallback: boolean; error: CommonsApiError };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function parseCard(value: unknown): AnythingRepositoryCard | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.owner !== "string" ||
    typeof value.slug !== "string" ||
    typeof value.title !== "string" ||
    typeof value.summary !== "string" ||
    !isStringArray(value.tags) ||
    typeof value.installs !== "number" ||
    !Number.isFinite(value.installs) ||
    typeof value.updated_at !== "string" ||
    typeof value.license !== "string" ||
    typeof value.visibility !== "string" ||
    typeof value.verification_tier !== "string" ||
    typeof value.source_format !== "string" ||
    typeof value.stars !== "number" ||
    !Number.isFinite(value.stars)
  ) {
    return null;
  }
  return {
    owner: value.owner,
    slug: value.slug,
    title: value.title,
    summary: value.summary,
    tags: [...value.tags],
    installs: value.installs,
    updated_at: value.updated_at,
    license: value.license,
    visibility: value.visibility,
    verification_tier: value.verification_tier,
    source_format: value.source_format,
    stars: value.stars,
    ports: value.ports ?? [],
    envelope_mm: value.envelope_mm ?? null,
  };
}

function parseRevision(value: unknown): AnythingRevisionView | null {
  if (!isRecord(value)) return null;
  const certId = value.certificate_id === undefined ? null : value.certificate_id;
  if (
    typeof value.version !== "string" ||
    typeof value.commit !== "string" ||
    typeof value.size_bytes !== "number" ||
    !Number.isFinite(value.size_bytes) ||
    typeof value.bundle_sha256 !== "string" ||
    !isNullableString(certId) ||
    typeof value.created_at !== "string"
  ) {
    return null;
  }
  return {
    version: value.version,
    commit: value.commit,
    size_bytes: value.size_bytes,
    bundle_sha256: value.bundle_sha256,
    certificate_id: certId,
    created_at: value.created_at,
  };
}

function parseDependency(value: unknown): AnythingDependencyView | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.alias !== "string" ||
    typeof value.source !== "string" ||
    typeof value.version !== "string"
  ) {
    return null;
  }
  return {
    alias: value.alias,
    source: value.source,
    version: value.version,
  };
}

function parseRepoView(value: unknown): AnythingRepositoryView | null {
  const card = parseCard(value);
  if (!card || !isRecord(value)) return null;
  if (
    typeof value.readme !== "string" ||
    !Array.isArray(value.revisions) ||
    !Array.isArray(value.dependencies) ||
    typeof value.moderation_status !== "string"
  ) {
    return null;
  }
  const revisions: AnythingRevisionView[] = [];
  for (const item of value.revisions) {
    const rev = parseRevision(item);
    if (!rev) return null;
    revisions.push(rev);
  }
  const dependencies: AnythingDependencyView[] = [];
  for (const item of value.dependencies) {
    const dep = parseDependency(item);
    if (!dep) return null;
    dependencies.push(dep);
  }
  return {
    ...card,
    readme: value.readme,
    revisions,
    dependencies,
    version: typeof value.version === "string" ? value.version : null,
    forked_from_id: typeof value.forked_from_id === "string" ? value.forked_from_id : null,
    checkpoint_ref: typeof value.checkpoint_ref === "string" ? value.checkpoint_ref : null,
    graph_blob_key: typeof value.graph_blob_key === "string" ? value.graph_blob_key : null,
    specs: value.specs ?? null,
    verify_summary: value.verify_summary ?? null,
    moderation_status: value.moderation_status,
  };
}

function parseReportResponse(value: unknown): ReportRepoResponse | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.status !== "string" ||
    typeof value.created_at !== "string"
  ) {
    return null;
  }
  return { id: value.id, status: value.status, created_at: value.created_at };
}

function parseTakedownResponse(value: unknown): TakedownRepoResponse | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.moderation_status !== "string" ||
    typeof value.visibility !== "string" ||
    typeof value.updated_at !== "string"
  ) {
    return null;
  }
  return {
    id: value.id,
    moderation_status: value.moderation_status,
    visibility: value.visibility,
    updated_at: value.updated_at,
  };
}

function inferCategory(tags: readonly string[], slug: string): PartCategory {
  const joined = `${slug} ${tags.join(" ")}`.toLowerCase();
  if (joined.includes("bearing")) return "bearings";
  if (joined.includes("bracket") || joined.includes("mount")) return "brackets";
  if (joined.includes("fastener") || joined.includes("bolt") || joined.includes("screw")) {
    return "fasteners";
  }
  if (joined.includes("assembly") || joined.includes("planetary") || joined.includes("stage")) {
    return "assemblies";
  }
  return "gears";
}

function extractPorts(rawPorts: unknown): string[] {
  if (Array.isArray(rawPorts)) {
    return rawPorts.filter((item): item is string => typeof item === "string" && item.length > 0);
  }
  if (isRecord(rawPorts)) {
    return Object.entries(rawPorts).map(([k, v]) => (typeof v === "string" ? `${k}:${v}` : k));
  }
  return [];
}

export function mapRepositoryCardToCatalogPart(card: AnythingRepositoryCard): CatalogPart {
  const existing = CATALOG_PARTS.find((part) => part.slug === card.slug);
  const ports = extractPorts(card.ports);
  return {
    slug: card.slug,
    title: card.title,
    category: existing?.category ?? inferCategory(card.tags, card.slug),
    standard: existing?.standard ?? card.source_format.toUpperCase(),
    material: existing?.material ?? card.license,
    summary: card.summary,
    ports: ports.length > 0 ? ports : (existing?.ports ?? []),
    revision: existing?.revision ?? 1,
    sealId: existing?.sealId,
    defaults: existing
      ? { ...existing.defaults }
      : { module: 2.0, teeth: 24, boreMm: 12.0, thicknessMm: 14.0 },
  };
}

function buildHeaders(authToken?: string, jsonBody = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (jsonBody) headers["Content-Type"] = "application/json";
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  return headers;
}

function normalizeBase(apiBase: string): string {
  return apiBase.replace(/(?<!\/)\/+$/, "");
}

function validateRepoPath(owner: string, slug: string): CommonsApiError | null {
  if (!SEGMENT_PATTERN.test(owner.trim()) || !SEGMENT_PATTERN.test(slug.trim())) {
    return new CommonsApiError("invalid_input", "Owner or repository slug is invalid.");
  }
  return null;
}

function validateReason(reason: string): { clean: string; error: CommonsApiError | null } {
  const clean = reason.trim();
  if (clean.length === 0 || clean.length > MAX_REASON_LEN) {
    return {
      clean,
      error: new CommonsApiError(
        "invalid_input",
        `Reason must be between 1 and ${MAX_REASON_LEN} characters.`,
      ),
    };
  }
  return { clean, error: null };
}

function toNetworkError(err: unknown): CommonsApiError {
  if (err instanceof CommonsApiError) return err;
  const msg = err instanceof Error ? err.message : "Network request failed.";
  return new CommonsApiError("network", msg);
}

export async function listCommonsRepos(options: {
  apiBase: string;
  query?: ListCommonsQuery;
  authToken?: string;
  fetcher?: AnythingFetcher;
  fallbackParts?: readonly CatalogPart[];
}): Promise<CommonsListResult> {
  const fallbackParts = options.fallbackParts ?? CATALOG_PARTS;
  const fetcher = options.fetcher ?? fetch;
  const base = normalizeBase(options.apiBase);
  const sp = new URLSearchParams();
  if (options.query?.q) sp.set("q", options.query.q);
  if (options.query?.tier) sp.set("tier", options.query.tier);
  if (options.query?.source_format) sp.set("source_format", options.query.source_format);
  if (options.query?.tag) sp.set("tag", options.query.tag);
  if (options.query?.license) sp.set("license", options.query.license);
  if (typeof options.query?.limit === "number") sp.set("limit", String(options.query.limit));
  if (typeof options.query?.offset === "number") sp.set("offset", String(options.query.offset));
  const qs = sp.toString();
  const url = `${base}/v1/anything${qs ? `?${qs}` : ""}`;

  try {
    const resp = await fetcher(url, {
      method: "GET",
      headers: buildHeaders(options.authToken),
      credentials: "include",
    });
    if (!resp.ok) {
      return {
        source: "fallback",
        cards: [],
        parts: fallbackParts,
        error: new CommonsApiError(
          "http",
          `GET /v1/anything failed (${resp.status}).`,
          resp.status,
        ),
      };
    }
    const payload: unknown = await resp.json();
    if (!Array.isArray(payload)) {
      return {
        source: "fallback",
        cards: [],
        parts: fallbackParts,
        error: new CommonsApiError("invalid_response", "Expected repository list array."),
      };
    }
    const cards: AnythingRepositoryCard[] = [];
    for (const item of payload) {
      const card = parseCard(item);
      if (!card) {
        return {
          source: "fallback",
          cards: [],
          parts: fallbackParts,
          error: new CommonsApiError("invalid_response", "Malformed repository card in response."),
        };
      }
      cards.push(card);
    }
    return {
      source: "live",
      cards,
      parts: cards.map(mapRepositoryCardToCatalogPart),
      error: null,
    };
  } catch (err) {
    return { source: "fallback", cards: [], parts: fallbackParts, error: toNetworkError(err) };
  }
}

const LIST_PAGE_SIZE = 100;
const LIST_MAX_PAGES = 50;

export async function listAllCommonsRepos(options: {
  apiBase: string;
  authToken?: string;
  fetcher?: AnythingFetcher;
  fallbackParts?: readonly CatalogPart[];
}): Promise<CommonsListResult> {
  const cards: AnythingRepositoryCard[] = [];
  for (let page = 0; page < LIST_MAX_PAGES; page += 1) {
    const result = await listCommonsRepos({
      ...options,
      query: { limit: LIST_PAGE_SIZE, offset: page * LIST_PAGE_SIZE },
    });
    if (result.source !== "live") return result;
    cards.push(...result.cards);
    if (result.cards.length < LIST_PAGE_SIZE) break;
  }
  return { source: "live", cards, parts: cards.map(mapRepositoryCardToCatalogPart), error: null };
}

export async function getCommonsRepo(options: {
  apiBase: string;
  owner: string;
  slug: string;
  authToken?: string;
  fetcher?: AnythingFetcher;
  fallbackParts?: readonly CatalogPart[];
}): Promise<CommonsDetailResult> {
  const fallbackParts = options.fallbackParts ?? CATALOG_PARTS;
  const fallbackPart = fallbackParts.find((part) => part.slug === options.slug) ?? null;
  const pathError = validateRepoPath(options.owner, options.slug);
  if (pathError) {
    return { source: "fallback", repo: null, part: fallbackPart, error: pathError };
  }

  const fetcher = options.fetcher ?? fetch;
  const base = normalizeBase(options.apiBase);
  const url = `${base}/v1/anything/${encodeURIComponent(options.owner.trim())}/${encodeURIComponent(options.slug.trim())}`;

  try {
    const resp = await fetcher(url, {
      method: "GET",
      headers: buildHeaders(options.authToken),
      credentials: "include",
    });
    if (!resp.ok) {
      return {
        source: "fallback",
        repo: null,
        part: fallbackPart,
        error: new CommonsApiError(
          "http",
          `GET /v1/anything/${options.owner}/${options.slug} failed (${resp.status}).`,
          resp.status,
        ),
      };
    }
    const payload: unknown = await resp.json();
    const repo = parseRepoView(payload);
    if (!repo) {
      return {
        source: "fallback",
        repo: null,
        part: fallbackPart,
        error: new CommonsApiError("invalid_response", "Malformed repository detail response."),
      };
    }
    return {
      source: "live",
      repo,
      part: mapRepositoryCardToCatalogPart(repo),
      error: null,
    };
  } catch (err) {
    return { source: "fallback", repo: null, part: fallbackPart, error: toNetworkError(err) };
  }
}

async function postModeration<T>(options: {
  apiBase: string;
  owner: string;
  slug: string;
  action: "report" | "takedown";
  reason: string;
  authToken?: string;
  fetcher?: AnythingFetcher;
  parser: (value: unknown) => T | null;
}): Promise<CommonsMutationResult<T>> {
  const pathError = validateRepoPath(options.owner, options.slug);
  if (pathError) {
    return { ok: false, synced: false, offlineFallback: false, error: pathError };
  }
  const reasonCheck = validateReason(options.reason);
  if (reasonCheck.error) {
    return { ok: false, synced: false, offlineFallback: false, error: reasonCheck.error };
  }

  const fetcher = options.fetcher ?? fetch;
  const base = normalizeBase(options.apiBase);
  const url = `${base}/v1/anything/${encodeURIComponent(options.owner.trim())}/${encodeURIComponent(options.slug.trim())}/${options.action}`;

  try {
    const resp = await fetcher(url, {
      method: "POST",
      headers: buildHeaders(options.authToken, true),
      credentials: "include",
      body: JSON.stringify({ reason: reasonCheck.clean }),
    });
    if (!resp.ok) {
      const offlineFallback =
        resp.status === 401 || resp.status === 403 || resp.status === 404 || resp.status >= 500;
      return {
        ok: false,
        synced: false,
        offlineFallback,
        error: new CommonsApiError(
          "http",
          `POST /v1/anything/${options.owner}/${options.slug}/${options.action} failed (${resp.status}).`,
          resp.status,
        ),
      };
    }
    const payload: unknown = await resp.json();
    const parsed = options.parser(payload);
    if (!parsed) {
      return {
        ok: false,
        synced: false,
        offlineFallback: true,
        error: new CommonsApiError(
          "invalid_response",
          `Malformed ${options.action} response payload.`,
        ),
      };
    }
    return { ok: true, synced: true, data: parsed };
  } catch (err) {
    return {
      ok: false,
      synced: false,
      offlineFallback: true,
      error: toNetworkError(err),
    };
  }
}

export async function submitReport(options: {
  apiBase: string;
  owner: string;
  slug: string;
  reason: string;
  authToken?: string;
  fetcher?: AnythingFetcher;
}): Promise<CommonsMutationResult<ReportRepoResponse>> {
  return postModeration({
    ...options,
    action: "report",
    parser: parseReportResponse,
  });
}

export async function submitTakedown(options: {
  apiBase: string;
  owner: string;
  slug: string;
  reason: string;
  authToken?: string;
  fetcher?: AnythingFetcher;
}): Promise<CommonsMutationResult<TakedownRepoResponse>> {
  return postModeration({
    ...options,
    action: "takedown",
    parser: parseTakedownResponse,
  });
}
