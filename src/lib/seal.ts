import rawKeys from "../../public/.well-known/archee-seal-keys.json";
import rawSeals from "../data/seals.json";
import type {
  RevisionFreshness,
  SealKeyRegistry,
  SealPublicKeyEntry,
  SealRecord,
  SealVerificationState,
  SealWitness,
} from "../types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseWitness(value: unknown): SealWitness | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.code !== "string" ||
    typeof value.label !== "string" ||
    (value.status !== "pass" && value.status !== "warn" && value.status !== "fail")
  ) {
    return null;
  }
  return { code: value.code, label: value.label, status: value.status };
}

function parseSealRecord(value: unknown): SealRecord | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.sealId !== "string" ||
    typeof value.partSlug !== "string" ||
    typeof value.partTitle !== "string" ||
    typeof value.revision !== "number" ||
    typeof value.latestRevision !== "number" ||
    typeof value.merkleRoot !== "string" ||
    typeof value.issuedAt !== "string" ||
    typeof value.kid !== "string" ||
    typeof value.signature !== "string" ||
    !Array.isArray(value.witnesses)
  ) {
    return null;
  }
  const witnesses: SealWitness[] = [];
  for (const item of value.witnesses) {
    const parsed = parseWitness(item);
    if (parsed) witnesses.push(parsed);
  }
  return {
    sealId: value.sealId,
    partSlug: value.partSlug,
    partTitle: value.partTitle,
    revision: value.revision,
    latestRevision: value.latestRevision,
    merkleRoot: value.merkleRoot,
    issuedAt: value.issuedAt,
    kid: value.kid,
    witnesses,
    signature: value.signature,
  };
}

export function parseKeyRegistry(value: unknown): SealKeyRegistry | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.issuer !== "string" ||
    typeof value.updatedAt !== "string" ||
    !Array.isArray(value.keys)
  ) {
    return null;
  }
  const keys: SealPublicKeyEntry[] = [];
  for (const item of value.keys) {
    if (!isRecord(item)) continue;
    if (
      typeof item.kid === "string" &&
      item.kty === "OKP" &&
      item.crv === "Ed25519" &&
      typeof item.x === "string" &&
      (item.status === "active" || item.status === "revoked") &&
      typeof item.createdAt === "string"
    ) {
      keys.push({
        kid: item.kid,
        kty: "OKP",
        crv: "Ed25519",
        x: item.x,
        status: item.status,
        createdAt: item.createdAt,
        revokedAt: typeof item.revokedAt === "string" ? item.revokedAt : undefined,
      });
    }
  }
  return { issuer: value.issuer, updatedAt: value.updatedAt, keys };
}

export const SEAL_RECORDS: readonly SealRecord[] = rawSeals
  .map((entry) => parseSealRecord(entry))
  .filter((entry): entry is SealRecord => entry !== null);

export const BUNDLED_KEY_REGISTRY: SealKeyRegistry = parseKeyRegistry(rawKeys) ?? {
  issuer: "https://anything.archee.studio",
  updatedAt: "2026-12-14T00:00:00Z",
  keys: [],
};

export function findSealById(sealId: string): SealRecord | undefined {
  return SEAL_RECORDS.find((entry) => entry.sealId === sealId);
}

export function canonicalSealMessage(
  seal: Pick<SealRecord, "sealId" | "partSlug" | "revision" | "merkleRoot" | "issuedAt" | "kid">,
): string {
  return [
    "archee-seal-v1",
    seal.sealId,
    seal.partSlug,
    String(seal.revision),
    seal.merkleRoot,
    seal.issuedAt,
    seal.kid,
  ].join("\n");
}

function decodeBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replaceAll("-", "+").replaceAll("_", "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  const normalized = padded + "=".repeat(padLen);
  const binary = atob(normalized);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function computeFreshness(seal: SealRecord): RevisionFreshness {
  if (seal.revision >= seal.latestRevision) {
    return { kind: "current", revision: seal.revision };
  }
  return {
    kind: "superseded",
    revision: seal.revision,
    latestRevision: seal.latestRevision,
  };
}

export async function loadSealKeyRegistry(fetcher: typeof fetch = fetch): Promise<SealKeyRegistry> {
  try {
    const response = await fetcher("/.well-known/archee-seal-keys.json", {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return BUNDLED_KEY_REGISTRY;
    const json: unknown = await response.json();
    return parseKeyRegistry(json) ?? BUNDLED_KEY_REGISTRY;
  } catch {
    return BUNDLED_KEY_REGISTRY;
  }
}

export async function verifySealRecord(
  seal: SealRecord,
  registry: SealKeyRegistry,
): Promise<SealVerificationState> {
  const canonicalUrl = `https://anything.archee.studio/s/${encodeURIComponent(seal.sealId)}`;
  const key = registry.keys.find((entry) => entry.kid === seal.kid);
  if (!key) {
    return { status: "unknown_key", seal, canonicalUrl };
  }

  let cryptoKey: CryptoKey;
  let sigBytes: Uint8Array<ArrayBuffer>;
  try {
    cryptoKey = await crypto.subtle.importKey(
      "jwk",
      { kty: key.kty, crv: key.crv, x: key.x, ext: true },
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    sigBytes = decodeBase64Url(seal.signature);
  } catch {
    return { status: "invalid_signature", seal, key, canonicalUrl };
  }

  const encoded = new TextEncoder().encode(canonicalSealMessage(seal));
  const payloadBuf = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(payloadBuf).set(encoded);

  let valid = false;
  try {
    valid = await crypto.subtle.verify("Ed25519", cryptoKey, sigBytes, payloadBuf);
  } catch {
    valid = false;
  }

  if (!valid) {
    return { status: "invalid_signature", seal, key, canonicalUrl };
  }

  const freshness = computeFreshness(seal);
  if (key.status === "revoked") {
    return { status: "revoked", seal, key, freshness, canonicalUrl };
  }

  return { status: "verified", seal, key, freshness, canonicalUrl };
}

export async function verifySealById(
  sealId: string,
  registry: SealKeyRegistry,
): Promise<SealVerificationState> {
  const seal = findSealById(sealId);
  if (!seal) {
    return { status: "not_found", sealId };
  }
  return verifySealRecord(seal, registry);
}
