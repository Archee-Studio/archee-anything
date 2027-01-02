import { isAllowedApiBase, redactSecret, sanitizeHeaderToken } from "./env";
import type { AnythingFetcher } from "./upload-client";

export const GITHUB_API_BASE = "https://api.github.com";
export const GITHUB_CONNECTIONS_STORAGE_KEY = "archee.anything.github.connections.v1";
export const MAX_SYNC_BUNDLE_BYTES = 8 * 1024 * 1024;
export const MAX_ARCL_FILES = 200;

export type RepoVisibility = "public" | "unlisted" | "private";

export type GitHubSyncErrorCode =
  | "invalid_input"
  | "network"
  | "github_http"
  | "empty_repo"
  | "too_large"
  | "publish_http"
  | "invalid_response";

export class GitHubSyncError extends Error {
  readonly code: GitHubSyncErrorCode;
  readonly status: number | null;

  constructor(code: GitHubSyncErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = "GitHubSyncError";
    this.code = code;
    this.status = status;
  }
}

export type GitHubRepoParseResult =
  | { ok: true; owner: string; repo: string; ref: string | null; pathPrefix: string | null }
  | { ok: false; error: string };

export interface GitHubRepoMetadata {
  owner: string;
  repo: string;
  name: string;
  fullName: string;
  htmlUrl: string;
  description: string;
  defaultBranch: string;
  license: string | null;
  topics: string[];
  stars: number;
  private: boolean;
}

export interface GitHubArclFile {
  path: string;
  source: string;
  sizeBytes: number;
}

export interface GitHubSyncPreview {
  metadata: GitHubRepoMetadata;
  ref: string;
  commitSha: string;
  pathPrefix: string;
  truncated: boolean;
  files: GitHubArclFile[];
  readmePath: string | null;
  readmeMd: string;
  recordVersion: string | null;
  suggestedVersion: string;
  sourceBytes: number;
}

export interface PublishBundleRequest {
  org_slug: string;
  repo_slug: string;
  version: string;
  title: string;
  summary: string;
  readme_md: string;
  arc_sources: Record<string, string>;
  deps: string[];
  bundle_bytes_len: number;
  visibility: RepoVisibility;
}

export interface PublishBundleResponse {
  org_slug: string;
  repo_slug: string;
  version: string;
  visibility: RepoVisibility;
  arc_merkle_root: string;
  sanitized_readme: string;
  publishes_this_hour: number;
  verify_url: string;
  unlisted_token?: string;
  bundle_key?: string;
  bundle_sha256?: string;
  verification_tier: string;
  source_format: string;
  license: string;
}

export interface GitHubConnection {
  fullName: string;
  owner: string;
  repo: string;
  ref: string;
  pathPrefix: string;
  targetOwner: string;
  targetSlug: string;
  visibility: RepoVisibility;
  lastCommitSha: string;
  lastVersion: string;
  lastSyncedAt: string;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LoadGitHubRepoOptions {
  input: string;
  ref?: string;
  pathPrefix?: string;
  token?: string;
  fetcher?: AnythingFetcher;
  onStage?: (stage: string) => void;
}

export interface BuildPublishRequestOptions {
  orgSlug?: string;
  repoSlug?: string;
  version?: string;
  title?: string;
  summary?: string;
  visibility?: RepoVisibility;
}

export interface PublishBundleOptions {
  apiBase: string;
  request: PublishBundleRequest;
  fetcher?: AnythingFetcher;
  authToken?: string;
}

export interface SyncGitHubRepoOptions extends LoadGitHubRepoOptions {
  apiBase: string;
  repoSlug?: string;
  version?: string;
  visibility?: RepoVisibility;
  authToken?: string;
}

export interface GitHubSyncResult {
  preview: GitHubSyncPreview;
  request: PublishBundleRequest;
  response: PublishBundleResponse;
  connection: GitHubConnection;
}

interface GitHubTreeEntry {
  path: string;
  type: string;
  sha: string;
  size: number | null;
}

interface GitHubTree {
  entries: GitHubTreeEntry[];
  truncated: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeDecodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function isValidNameSegment(raw: string): boolean {
  return (
    raw.length > 0 &&
    raw.length <= 100 &&
    raw !== "." &&
    raw !== ".." &&
    /^[A-Za-z0-9._-]+$/.test(raw)
  );
}

export function parseGitHubRepoInput(raw: string): GitHubRepoParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter a GitHub repository URL or owner/repo." };
  }
  let text = trimmed;
  let ref: string | null = null;
  let pathPrefix: string | null = null;
  let owner = "";
  let repo = "";
  if (text.toLowerCase().startsWith("git@github.com:")) {
    text = text.slice("git@github.com:".length);
  } else if (text.toLowerCase().startsWith("ssh://git@github.com/")) {
    text = text.slice("ssh://git@github.com/".length);
  }
  if (text.toLowerCase().startsWith("github.com/")) {
    text = `https://${text}`;
  }
  if (/^https?:\/\//i.test(text)) {
    let url: URL;
    try {
      url = new URL(text);
    } catch {
      return { ok: false, error: "Enter a valid GitHub repository URL." };
    }
    const host = url.hostname.toLowerCase();
    if (host !== "github.com" && host !== "www.github.com") {
      return { ok: false, error: "Only GitHub repositories are supported." };
    }
    const segments = url.pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => safeDecodeSegment(segment));
    if (segments.length < 2) {
      return { ok: false, error: "GitHub URL is missing owner or repository name." };
    }
    owner = segments[0] ?? "";
    repo = (segments[1] ?? "").replace(/\.git$/i, "");
    if (segments.length > 2) {
      if (segments[2] !== "tree") {
        return { ok: false, error: "Use a GitHub repository or tree URL." };
      }
      ref = segments[3]?.trim() || null;
      if (!ref) {
        return { ok: false, error: "GitHub tree URL is missing a branch or tag." };
      }
      if (segments.length > 4) {
        pathPrefix = segments.slice(4).join("/");
      }
    }
  } else {
    if (text.includes("://")) {
      return { ok: false, error: "Only GitHub repositories are supported." };
    }
    const parts = text.split("/").filter(Boolean);
    if (parts.length !== 2) {
      return {
        ok: false,
        error: "Enter a GitHub repository as owner/repo or https://github.com/owner/repo.",
      };
    }
    owner = parts[0] ?? "";
    repo = (parts[1] ?? "").replace(/\.git$/i, "");
  }
  if (!isValidNameSegment(owner) || !isValidNameSegment(repo)) {
    return { ok: false, error: "GitHub owner or repository name contains invalid characters." };
  }
  return { ok: true, owner, repo, ref, pathPrefix };
}

export function normalizePathPrefix(raw: string): string {
  return raw
    .trim()
    .replaceAll("\\", "/")
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0 && segment !== "." && segment !== "..")
    .join("/");
}

export function slugifyRepoSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]+/g, "-")
    .replaceAll(/-+/g, "-")
    .replaceAll(/^[-_]+|[-_]+$/g, "");
  if (!cleaned) return "design";
  return cleaned.slice(0, 64).replaceAll(/[-_]+$/g, "") || "design";
}

export function isValidVersion(version: string): boolean {
  const value = version.trim();
  if (!value || value.length > 64 || value.includes("..") || value.includes("/")) {
    return false;
  }
  return /^[0-9A-Za-z.+_-]+$/.test(value);
}

export function versionForCommit(base: string | null | undefined, commitSha: string): string {
  const suffix = `+gh.${commitSha.slice(0, 7) || "local"}`;
  const withoutBuild = (base ?? "").trim().split("+")[0] ?? "";
  const candidate = isValidVersion(withoutBuild) ? withoutBuild : "0.1.0";
  const maxBase = Math.max(1, 64 - suffix.length);
  const trimmedBase = candidate.slice(0, maxBase);
  const combined = `${trimmedBase}${suffix}`;
  if (isValidVersion(combined)) return combined;
  return `0.1.0${suffix}`.slice(0, 64);
}

export function extractRecordVersion(files: readonly { source: string }[]): string | null {
  for (const file of files) {
    const match = /^\s*record\s+"[^"\n]+"\s+"([^"\n]+)"/m.exec(file.source);
    const version = match?.[1]?.trim();
    if (version && isValidVersion(version)) return version;
  }
  return null;
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function parseMetadata(
  payload: unknown,
  fallbackOwner: string,
  fallbackRepo: string,
): GitHubRepoMetadata | null {
  if (!isRecord(payload)) return null;
  if (
    typeof payload.name !== "string" ||
    typeof payload.full_name !== "string" ||
    typeof payload.html_url !== "string" ||
    typeof payload.default_branch !== "string"
  ) {
    return null;
  }
  const ownerLogin =
    isRecord(payload.owner) && typeof payload.owner.login === "string"
      ? payload.owner.login
      : fallbackOwner;
  const description = typeof payload.description === "string" ? payload.description : "";
  const stars =
    typeof payload.stargazers_count === "number" && Number.isFinite(payload.stargazers_count)
      ? payload.stargazers_count
      : 0;
  const isPrivate = payload.private === true;
  const topics = Array.isArray(payload.topics)
    ? payload.topics.filter((item): item is string => typeof item === "string")
    : [];
  let license: string | null = null;
  if (
    isRecord(payload.license) &&
    typeof payload.license.spdx_id === "string" &&
    payload.license.spdx_id !== "NOASSERTION"
  ) {
    license = payload.license.spdx_id;
  }
  return {
    owner: ownerLogin || fallbackOwner,
    repo: payload.name || fallbackRepo,
    name: payload.name || fallbackRepo,
    fullName: payload.full_name || `${ownerLogin}/${payload.name}`,
    htmlUrl: payload.html_url,
    description,
    defaultBranch: payload.default_branch,
    license,
    topics,
    stars,
    private: isPrivate,
  };
}

function parseTree(payload: unknown): GitHubTree | null {
  if (!isRecord(payload) || !Array.isArray(payload.tree)) return null;
  const entries: GitHubTreeEntry[] = [];
  for (const item of payload.tree) {
    if (!isRecord(item)) continue;
    if (typeof item.path !== "string" || typeof item.type !== "string") continue;
    if (typeof item.sha !== "string" || !item.sha) continue;
    const size =
      typeof item.size === "number" && Number.isFinite(item.size) && item.size >= 0
        ? item.size
        : null;
    entries.push({ path: item.path, type: item.type, sha: item.sha, size });
  }
  return { entries, truncated: payload.truncated === true };
}

function githubHeaders(token: string, accept: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function normalizeToken(raw: string | undefined): string {
  try {
    return sanitizeHeaderToken(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid access token.";
    throw new GitHubSyncError("invalid_input", message);
  }
}

async function fetchGitHub(
  fetcher: AnythingFetcher,
  url: string,
  headers: Record<string, string>,
  token = "",
): Promise<Response> {
  try {
    return await fetcher(url, { method: "GET", headers, referrerPolicy: "no-referrer" });
  } catch (err) {
    const detail = err instanceof Error ? redactSecret(err.message, token) : "network error";
    throw new GitHubSyncError("network", `Could not reach GitHub: ${detail}`, null);
  }
}

async function githubErrorDetail(resp: Response): Promise<string> {
  let text = "";
  try {
    text = await resp.text();
  } catch {
    return "";
  }
  if (!text) return "";
  try {
    const payload: unknown = JSON.parse(text);
    if (isRecord(payload) && typeof payload.message === "string") {
      return payload.message.slice(0, 200);
    }
  } catch {
    return text.slice(0, 200);
  }
  return text.slice(0, 200);
}

async function ensureGitHubOk(resp: Response, subject: string): Promise<void> {
  if (resp.ok) return;
  const detail = await githubErrorDetail(resp);
  if (resp.status === 404) {
    throw new GitHubSyncError(
      "github_http",
      `GitHub could not find ${subject}. Check the URL and branch, or add a token for a private repository.`,
      404,
    );
  }
  if (resp.status === 401) {
    throw new GitHubSyncError(
      "github_http",
      "GitHub rejected the access token. Check that it is valid and can read this repository.",
      401,
    );
  }
  if (resp.status === 403 || resp.status === 429) {
    const lower = detail.toLowerCase();
    if (resp.status === 429 || lower.includes("rate limit") || lower.includes("secondary rate")) {
      throw new GitHubSyncError(
        "github_http",
        "GitHub API rate limit reached. Add a GitHub token or wait a few minutes and try again.",
        resp.status,
      );
    }
    throw new GitHubSyncError(
      "github_http",
      `GitHub refused access to ${subject}${detail ? `: ${detail}` : "."}`,
      resp.status,
    );
  }
  throw new GitHubSyncError(
    "github_http",
    `GitHub request for ${subject} failed (${resp.status})${detail ? `: ${detail}` : "."}`,
    resp.status,
  );
}

function isArclPath(path: string, prefix: string): boolean {
  if (!path.toLowerCase().endsWith(".arcl")) return false;
  if (!prefix) return true;
  return path === prefix || path.startsWith(`${prefix}/`);
}

function readmeRank(path: string): number {
  if (path.includes("/")) return -1;
  const lower = path.toLowerCase();
  if (lower === "readme.md") return 0;
  if (lower === "readme.markdown") return 1;
  if (lower === "readme.txt") return 2;
  if (lower === "readme") return 3;
  return lower.startsWith("readme.") ? 4 : -1;
}

function pickReadme(entries: readonly GitHubTreeEntry[]): GitHubTreeEntry | null {
  let best: GitHubTreeEntry | null = null;
  let bestRank = Number.POSITIVE_INFINITY;
  for (const entry of entries) {
    if (entry.type !== "blob") continue;
    const rank = readmeRank(entry.path);
    if (rank < 0) continue;
    if (rank < bestRank || (rank === bestRank && best && entry.path < best.path)) {
      best = entry;
      bestRank = rank;
    }
  }
  return best;
}

async function fetchBlobText(
  fetcher: AnythingFetcher,
  owner: string,
  repo: string,
  sha: string,
  token: string,
): Promise<string> {
  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${encodeURIComponent(sha)}`;
  const resp = await fetchGitHub(
    fetcher,
    url,
    githubHeaders(token, "application/vnd.github.raw+json"),
    token,
  );
  await ensureGitHubOk(resp, `source blob ${sha.slice(0, 7)}`);
  return resp.text();
}

export async function loadGitHubRepo(options: LoadGitHubRepoOptions): Promise<GitHubSyncPreview> {
  const fetcher = options.fetcher ?? fetch;
  const token = normalizeToken(options.token);
  const parsed = parseGitHubRepoInput(options.input);
  if (!parsed.ok) throw new GitHubSyncError("invalid_input", parsed.error);
  const { owner, repo } = parsed;
  const repoPath = `${owner}/${repo}`;
  const repoUrl = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  options.onStage?.("Reading GitHub repository…");
  const metaResp = await fetchGitHub(
    fetcher,
    repoUrl,
    githubHeaders(token, "application/vnd.github+json"),
    token,
  );
  await ensureGitHubOk(metaResp, repoPath);
  let metaPayload: unknown;
  try {
    metaPayload = await metaResp.json();
  } catch {
    throw new GitHubSyncError(
      "invalid_response",
      "GitHub returned invalid repository metadata.",
      null,
    );
  }
  const metadata = parseMetadata(metaPayload, owner, repo);
  if (!metadata) {
    throw new GitHubSyncError(
      "invalid_response",
      "GitHub returned unexpected repository metadata.",
      null,
    );
  }

  const ref = (options.ref?.trim() || parsed.ref || "").trim() || metadata.defaultBranch;
  if (!ref) {
    throw new GitHubSyncError(
      "invalid_input",
      "Repository has no default branch; enter a branch, tag or commit.",
    );
  }
  options.onStage?.(`Reading ${ref}…`);
  const commitResp = await fetchGitHub(
    fetcher,
    `${repoUrl}/commits/${encodeURIComponent(ref)}`,
    githubHeaders(token, "application/vnd.github+json"),
    token,
  );
  await ensureGitHubOk(commitResp, `branch or commit ${ref} in ${repoPath}`);
  let commitPayload: unknown;
  try {
    commitPayload = await commitResp.json();
  } catch {
    throw new GitHubSyncError("invalid_response", "GitHub returned invalid commit data.", null);
  }
  const commitSha =
    isRecord(commitPayload) && typeof commitPayload.sha === "string"
      ? commitPayload.sha.trim()
      : "";
  if (!commitSha) {
    throw new GitHubSyncError("invalid_response", "GitHub did not return a commit hash.", null);
  }

  options.onStage?.("Listing repository files…");
  const treeResp = await fetchGitHub(
    fetcher,
    `${repoUrl}/git/trees/${encodeURIComponent(commitSha)}?recursive=1`,
    githubHeaders(token, "application/vnd.github+json"),
    token,
  );
  await ensureGitHubOk(treeResp, `repository tree for ${repoPath}`);
  let treePayload: unknown;
  try {
    treePayload = await treeResp.json();
  } catch {
    throw new GitHubSyncError("invalid_response", "GitHub returned invalid tree data.", null);
  }
  const tree = parseTree(treePayload);
  if (!tree) {
    throw new GitHubSyncError("invalid_response", "GitHub returned an unexpected file tree.", null);
  }

  const pathPrefix = normalizePathPrefix(options.pathPrefix ?? parsed.pathPrefix ?? "");
  const arclEntries = tree.entries
    .filter((entry) => entry.type === "blob" && isArclPath(entry.path, pathPrefix))
    .sort((a, b) => a.path.localeCompare(b.path));
  if (arclEntries.length === 0) {
    throw new GitHubSyncError(
      "empty_repo",
      `No .arcl files found in ${metadata.fullName} at ${ref}${pathPrefix ? ` under ${pathPrefix}` : ""}.`,
      null,
    );
  }
  if (arclEntries.length > MAX_ARCL_FILES) {
    throw new GitHubSyncError(
      "too_large",
      `Found ${arclEntries.length} .arcl files; the limit per sync is ${MAX_ARCL_FILES}. Narrow the folder filter.`,
      null,
    );
  }
  const declaredBytes = arclEntries.reduce((sum, entry) => sum + (entry.size ?? 0), 0);
  if (declaredBytes > MAX_SYNC_BUNDLE_BYTES) {
    throw new GitHubSyncError(
      "too_large",
      `Repository .arcl files are ${Math.ceil(declaredBytes / (1024 * 1024))} MB; the sync limit is ${MAX_SYNC_BUNDLE_BYTES / (1024 * 1024)} MB. Narrow the folder filter.`,
      null,
    );
  }

  const files: GitHubArclFile[] = [];
  let sourceBytes = 0;
  for (const [index, entry] of arclEntries.entries()) {
    options.onStage?.(`Fetching ${entry.path} (${index + 1}/${arclEntries.length})…`);
    const source = await fetchBlobText(fetcher, owner, repo, entry.sha, token);
    if (!source.trim()) {
      throw new GitHubSyncError("empty_repo", `Source file ${entry.path} is empty.`, null);
    }
    const sizeBytes = byteLength(source);
    sourceBytes += sizeBytes;
    if (sourceBytes > MAX_SYNC_BUNDLE_BYTES) {
      throw new GitHubSyncError(
        "too_large",
        `Repository .arcl files exceed the ${MAX_SYNC_BUNDLE_BYTES / (1024 * 1024)} MB sync limit.`,
        null,
      );
    }
    files.push({ path: entry.path, source, sizeBytes });
  }

  let readmeMd = "";
  let readmePath: string | null = null;
  const readmeEntry = pickReadme(tree.entries);
  if (readmeEntry) {
    options.onStage?.("Reading README…");
    readmeMd = await fetchBlobText(fetcher, owner, repo, readmeEntry.sha, token);
    readmePath = readmeEntry.path;
    if (sourceBytes + byteLength(readmeMd) > MAX_SYNC_BUNDLE_BYTES) {
      throw new GitHubSyncError(
        "too_large",
        `Repository sources and README exceed the ${MAX_SYNC_BUNDLE_BYTES / (1024 * 1024)} MB sync limit.`,
        null,
      );
    }
  }

  const recordVersion = extractRecordVersion(files);
  const suggestedVersion = versionForCommit(recordVersion, commitSha);
  return {
    metadata,
    ref,
    commitSha,
    pathPrefix,
    truncated: tree.truncated,
    files,
    readmePath,
    readmeMd,
    recordVersion,
    suggestedVersion,
    sourceBytes,
  };
}

export function buildPublishRequest(
  preview: GitHubSyncPreview,
  options: BuildPublishRequestOptions = {},
): PublishBundleRequest {
  const repoSlug = slugifyRepoSlug(options.repoSlug?.trim() || preview.metadata.name);
  const orgSlug = slugifyRepoSlug(options.orgSlug?.trim() || preview.metadata.owner);
  const explicitVersion = options.version?.trim() ?? "";
  const version = explicitVersion || preview.suggestedVersion;
  if (!isValidVersion(version)) {
    throw new GitHubSyncError(
      "invalid_input",
      "Version must be 1-64 characters using letters, digits, '.', '+', '-', or '_' and cannot contain '..' or '/'.",
    );
  }
  const visibility = options.visibility ?? "public";
  if (visibility !== "public" && visibility !== "unlisted" && visibility !== "private") {
    throw new GitHubSyncError("invalid_input", "Visibility must be public, unlisted or private.");
  }
  const title =
    (options.title?.trim() || preview.metadata.name || repoSlug).slice(0, 120) || repoSlug;
  const summary = (
    options.summary?.trim() ||
    preview.metadata.description.trim() ||
    `Synced from GitHub ${preview.metadata.fullName}.`
  ).slice(0, 500);
  const readme = preview.readmeMd.trim() || summary;
  const arcSources: Record<string, string> = {};
  for (const file of [...preview.files].sort((a, b) => a.path.localeCompare(b.path))) {
    arcSources[file.path] = file.source;
  }
  let bytes = byteLength(readme);
  for (const [path, source] of Object.entries(arcSources)) {
    bytes += byteLength(path) + byteLength(source);
  }
  if (bytes > MAX_SYNC_BUNDLE_BYTES) {
    throw new GitHubSyncError(
      "too_large",
      `Sync payload is ${Math.ceil(bytes / (1024 * 1024))} MB; the limit is ${MAX_SYNC_BUNDLE_BYTES / (1024 * 1024)} MB.`,
      null,
    );
  }
  return {
    org_slug: orgSlug,
    repo_slug: repoSlug,
    version,
    title,
    summary,
    readme_md: readme,
    arc_sources: arcSources,
    deps: [],
    bundle_bytes_len: bytes,
    visibility,
  };
}

function parsePublishResponse(value: unknown): PublishBundleResponse | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.org_slug !== "string" ||
    typeof value.repo_slug !== "string" ||
    typeof value.version !== "string" ||
    typeof value.visibility !== "string" ||
    typeof value.arc_merkle_root !== "string" ||
    typeof value.sanitized_readme !== "string" ||
    typeof value.publishes_this_hour !== "number" ||
    !Number.isFinite(value.publishes_this_hour) ||
    typeof value.verify_url !== "string" ||
    typeof value.verification_tier !== "string" ||
    typeof value.source_format !== "string" ||
    typeof value.license !== "string"
  ) {
    return null;
  }
  if (
    value.visibility !== "public" &&
    value.visibility !== "unlisted" &&
    value.visibility !== "private"
  ) {
    return null;
  }
  return {
    org_slug: value.org_slug,
    repo_slug: value.repo_slug,
    version: value.version,
    visibility: value.visibility,
    arc_merkle_root: value.arc_merkle_root,
    sanitized_readme: value.sanitized_readme,
    publishes_this_hour: value.publishes_this_hour,
    verify_url: value.verify_url,
    unlisted_token: typeof value.unlisted_token === "string" ? value.unlisted_token : undefined,
    bundle_key: typeof value.bundle_key === "string" ? value.bundle_key : undefined,
    bundle_sha256: typeof value.bundle_sha256 === "string" ? value.bundle_sha256 : undefined,
    verification_tier: value.verification_tier,
    source_format: value.source_format,
    license: value.license,
  };
}

export async function publishBundle(options: PublishBundleOptions): Promise<PublishBundleResponse> {
  const fetcher = options.fetcher ?? fetch;
  const base = options.apiBase.trim().replace(/(?<!\/)\/+$/, "");
  if (!isAllowedApiBase(base)) {
    throw new GitHubSyncError(
      "invalid_input",
      "Archee Anything API base must use HTTPS (or localhost HTTP for development).",
    );
  }
  const authToken = normalizeToken(options.authToken);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  let resp: Response;
  try {
    resp = await fetcher(`${base}/v1/anything/publish`, {
      method: "POST",
      headers,
      credentials: "include",
      referrerPolicy: "no-referrer",
      body: JSON.stringify(options.request),
    });
  } catch (err) {
    const detail = err instanceof Error ? redactSecret(err.message, authToken) : "network error";
    throw new GitHubSyncError("network", `Could not reach Archee Anything: ${detail}`, null);
  }
  if (!resp.ok) {
    let serverMessage = "";
    let serverCode = "";
    let text = "";
    try {
      text = await resp.text();
    } catch {
      text = "";
    }
    try {
      const payload: unknown = JSON.parse(text);
      if (isRecord(payload)) {
        if (typeof payload.error === "string") serverMessage = payload.error;
        if (typeof payload.code === "string") serverCode = payload.code;
      }
    } catch {
      serverMessage = "";
    }
    if (resp.status === 401) {
      throw new GitHubSyncError(
        "publish_http",
        "Sign in to Archee Studio before syncing a repository.",
        401,
      );
    }
    if (resp.status === 429) {
      throw new GitHubSyncError(
        "publish_http",
        serverMessage || "Publish rate limit reached. Try again later.",
        429,
      );
    }
    const fallback =
      resp.status === 403
        ? "Your Archee account cannot publish this repository."
        : `Sync failed (${resp.status}).`;
    const message = serverMessage || (serverCode ? `${fallback} (${serverCode})` : fallback);
    throw new GitHubSyncError("publish_http", message, resp.status);
  }
  let payload: unknown;
  try {
    payload = await resp.json();
  } catch {
    throw new GitHubSyncError(
      "invalid_response",
      "Archee Anything returned an invalid publish response.",
      null,
    );
  }
  const parsed = parsePublishResponse(payload);
  if (!parsed) {
    throw new GitHubSyncError(
      "invalid_response",
      "Archee Anything returned an unexpected publish response.",
      null,
    );
  }
  return parsed;
}

export function buildConnection(
  preview: GitHubSyncPreview,
  response: PublishBundleResponse,
): GitHubConnection {
  return {
    fullName: preview.metadata.fullName,
    owner: preview.metadata.owner,
    repo: preview.metadata.repo,
    ref: preview.ref,
    pathPrefix: preview.pathPrefix,
    targetOwner: response.org_slug,
    targetSlug: response.repo_slug,
    visibility: response.visibility,
    lastCommitSha: preview.commitSha,
    lastVersion: response.version,
    lastSyncedAt: new Date().toISOString(),
  };
}

export async function syncGitHubRepo(options: SyncGitHubRepoOptions): Promise<GitHubSyncResult> {
  if (!options.apiBase.trim()) {
    throw new GitHubSyncError("invalid_input", "Archee Anything API base is not configured.");
  }
  const preview = await loadGitHubRepo(options);
  const request = buildPublishRequest(preview, {
    repoSlug: options.repoSlug,
    version: options.version,
    visibility: options.visibility,
  });
  const response = await publishBundle({
    apiBase: options.apiBase,
    request,
    fetcher: options.fetcher,
    authToken: options.authToken,
  });
  return { preview, request, response, connection: buildConnection(preview, response) };
}

function parseConnection(value: unknown): GitHubConnection | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.fullName !== "string" ||
    typeof value.owner !== "string" ||
    typeof value.repo !== "string" ||
    typeof value.ref !== "string" ||
    typeof value.pathPrefix !== "string" ||
    typeof value.targetOwner !== "string" ||
    typeof value.targetSlug !== "string" ||
    typeof value.visibility !== "string" ||
    typeof value.lastCommitSha !== "string" ||
    typeof value.lastVersion !== "string" ||
    typeof value.lastSyncedAt !== "string"
  ) {
    return null;
  }
  if (
    value.visibility !== "public" &&
    value.visibility !== "unlisted" &&
    value.visibility !== "private"
  ) {
    return null;
  }
  return {
    fullName: value.fullName,
    owner: value.owner,
    repo: value.repo,
    ref: value.ref,
    pathPrefix: value.pathPrefix,
    targetOwner: value.targetOwner,
    targetSlug: value.targetSlug,
    visibility: value.visibility,
    lastCommitSha: value.lastCommitSha,
    lastVersion: value.lastVersion,
    lastSyncedAt: value.lastSyncedAt,
  };
}

function defaultStorage(): KeyValueStorage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function loadConnections(
  storage: KeyValueStorage | null = defaultStorage(),
): GitHubConnection[] {
  if (!storage) return [];
  let raw: string | null = null;
  try {
    raw = storage.getItem(GITHUB_CONNECTIONS_STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const connections: GitHubConnection[] = [];
    for (const item of parsed) {
      const connection = parseConnection(item);
      if (connection) connections.push(connection);
    }
    return connections;
  } catch {
    return [];
  }
}

function writeConnections(
  connections: readonly GitHubConnection[],
  storage: KeyValueStorage | null,
): void {
  if (!storage) return;
  try {
    storage.setItem(GITHUB_CONNECTIONS_STORAGE_KEY, JSON.stringify(connections));
  } catch {
    return;
  }
}

export function upsertConnection(
  connection: GitHubConnection,
  storage: KeyValueStorage | null = defaultStorage(),
): GitHubConnection[] {
  const key = connection.fullName.toLowerCase();
  const existing = loadConnections(storage).filter((item) => item.fullName.toLowerCase() !== key);
  const next = [connection, ...existing];
  writeConnections(next, storage);
  return next;
}

export function removeConnection(
  fullName: string,
  storage: KeyValueStorage | null = defaultStorage(),
): GitHubConnection[] {
  const key = fullName.toLowerCase();
  const next = loadConnections(storage).filter((item) => item.fullName.toLowerCase() !== key);
  writeConnections(next, storage);
  return next;
}
