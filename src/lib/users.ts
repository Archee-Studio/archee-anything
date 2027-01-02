import type { ExploreEntry } from "./explore";

export interface CreatorProfile {
  handle: string;
  displayName: string;
  bio: string;
  location: string;
  role: string;
  repos: ExploreEntry[];
  totalStars: number;
  totalInstalls: number;
  builtCount: number;
  arcCount: number;
}

const KNOWN_CREATORS: Readonly<
  Record<string, { displayName: string; bio: string; location: string; role: string }>
> = {
  archee: {
    displayName: "Archee Canon",
    bio: "Verified ISO/DIN/TCVN mechanical components and reference assemblies maintained by Archee Studio.",
    location: "Ho Chi Minh City",
    role: "Official Registry",
  },
  nhankun: {
    displayName: "Nhan Luong",
    bio: "Open-source CAD tooling, parametric gears, and browser-first mechanical inspection workflows.",
    location: "Ho Chi Minh City",
    role: "Maintainer",
  },
  biennguy: {
    displayName: "Bien Nguyen",
    bio: "Standard fastener, bearing, and shaft-hub catalogs modeled strictly to ISO & TCVN.",
    location: "Vietnam",
    role: "Standards Contributor",
  },
  anhtri24: {
    displayName: "Tri Nguyen",
    bio: "2D engineering drawing sheets, GD&T annotations, and interactive CAD rendering pipelines.",
    location: "Vietnam",
    role: "Drafting Contributor",
  },
};

export function assignFallbackOwner(slug: string, index: number): string {
  const lower = slug.toLowerCase();
  if (lower.includes("bearing") || lower.includes("fastener") || lower.includes("bolt")) {
    return "biennguy";
  }
  if (lower.includes("bracket") || lower.includes("mount")) {
    return "nhankun";
  }
  if (lower.includes("planetary") || lower.includes("stage")) {
    return "anhtri24";
  }
  return index % 4 === 1 ? "nhankun" : "archee";
}

export function buildCreatorDirectory(entries: readonly ExploreEntry[]): CreatorProfile[] {
  const grouped = new Map<string, ExploreEntry[]>();
  for (const entry of entries) {
    const existing = grouped.get(entry.owner);
    if (existing) {
      existing.push(entry);
    } else {
      grouped.set(entry.owner, [entry]);
    }
  }

  const profiles: CreatorProfile[] = [];
  for (const [handle, repos] of grouped) {
    const meta = KNOWN_CREATORS[handle.toLowerCase()];
    let totalStars = 0;
    let totalInstalls = 0;
    let builtCount = 0;
    let arcCount = 0;
    for (const repo of repos) {
      totalStars += repo.stars;
      totalInstalls += repo.installs;
      if (repo.verificationTier === "built") builtCount += 1;
      if (repo.verificationTier === "arc") arcCount += 1;
    }
    profiles.push({
      handle,
      displayName: meta?.displayName ?? `@${handle}`,
      bio: meta?.bio ?? "Mechanical engineer publishing open .arcl designs on Archee Anything.",
      location: meta?.location ?? "Global",
      role: meta?.role ?? "Community Engineer",
      repos,
      totalStars,
      totalInstalls,
      builtCount,
      arcCount,
    });
  }

  profiles.sort((a, b) => b.repos.length - a.repos.length || b.totalStars - a.totalStars);
  return profiles;
}

export function findCreatorByHandle(
  profiles: readonly CreatorProfile[],
  handle: string,
): CreatorProfile | null {
  const target = handle.trim().toLowerCase();
  return profiles.find((p) => p.handle.toLowerCase() === target) ?? null;
}

export function filterCreators(
  profiles: readonly CreatorProfile[],
  query: string,
): CreatorProfile[] {
  const token = query.trim().toLowerCase();
  if (!token) return [...profiles];
  return profiles.filter((p) =>
    [p.handle, p.displayName, p.bio, p.role, p.location].join(" ").toLowerCase().includes(token),
  );
}

export function initialsForHandle(handle: string): string {
  const clean = handle.replaceAll(/[^a-zA-Z0-9]/g, "");
  return (clean.slice(0, 2) || "AR").toUpperCase();
}
