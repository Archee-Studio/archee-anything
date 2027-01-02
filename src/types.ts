export type PartCategory = "gears" | "bearings" | "brackets" | "fasteners" | "assemblies";

export type CatalogCategoryFilter = "all" | PartCategory;

export interface ParametricParams {
  module: number;
  teeth: number;
  boreMm: number;
  thicknessMm: number;
}

export interface CatalogPart {
  slug: string;
  title: string;
  category: PartCategory;
  standard: string;
  material: string;
  summary: string;
  ports: string[];
  revision: number;
  sealId?: string;
  defaults: ParametricParams;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface RefinementCheck {
  code: string;
  severity: "pass" | "warn" | "error";
  message: string;
}

export interface ParametricMetrics {
  pitchDiameterMm: number;
  outerDiameterMm: number;
  rootDiameterMm: number;
  baseDiameterMm: number;
  wallThicknessMm: number;
  keywayWidthMm: number;
  keywayDepthMm: number;
  volumeMm3: number;
  massGrams: number;
  contactRatio: number;
  contour: Point2D[];
  checks: RefinementCheck[];
  valid: boolean;
}

export interface SealWitness {
  code: string;
  label: string;
  status: "pass" | "warn" | "fail";
}

export interface SealRecord {
  sealId: string;
  partSlug: string;
  partTitle: string;
  revision: number;
  latestRevision: number;
  merkleRoot: string;
  issuedAt: string;
  kid: string;
  witnesses: SealWitness[];
  signature: string;
}

export interface SealPublicKeyEntry {
  kid: string;
  kty: "OKP";
  crv: "Ed25519";
  x: string;
  status: "active" | "revoked";
  createdAt: string;
  revokedAt?: string;
}

export interface SealKeyRegistry {
  issuer: string;
  updatedAt: string;
  keys: SealPublicKeyEntry[];
}

export type RevisionFreshness =
  | { kind: "current"; revision: number }
  | { kind: "superseded"; revision: number; latestRevision: number };

export type SealVerificationState =
  | {
      status: "verified";
      seal: SealRecord;
      key: SealPublicKeyEntry;
      freshness: RevisionFreshness;
      canonicalUrl: string;
    }
  | {
      status: "revoked";
      seal: SealRecord;
      key: SealPublicKeyEntry;
      freshness: RevisionFreshness;
      canonicalUrl: string;
    }
  | {
      status: "invalid_signature";
      seal: SealRecord;
      key: SealPublicKeyEntry;
      canonicalUrl: string;
    }
  | {
      status: "unknown_key";
      seal: SealRecord;
      canonicalUrl: string;
    }
  | {
      status: "not_found";
      sealId: string;
    };

export type CourseVisibility = "public" | "lms_only" | "private";

export interface CopyrightPolicy {
  ownerLabel: string;
  sourceOrigin: string;
  redistributable: boolean;
  takedownRequested: boolean;
  takedownReason?: string;
  takedownContact?: string;
}

export type RepoTab = "3d" | "2d" | "code" | "specs" | "revisions";

export type ProfileTab = "repos" | "starred";

export type AppRoute =
  | { kind: "explore"; query?: string }
  | { kind: "users"; query?: string }
  | { kind: "profile"; owner: string; tab: ProfileTab }
  | { kind: "share" }
  | { kind: "sync" }
  | { kind: "repo"; owner: string; slug: string; tab: RepoTab }
  | { kind: "catalog"; partSlug: string | null; query?: string }
  | { kind: "seal"; sealId: string };
