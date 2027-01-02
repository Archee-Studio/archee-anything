import type { CatalogPart, SealRecord } from "../types";

export function escapeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

export function buildPartJsonLd(part: CatalogPart): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    name: part.title,
    identifier: part.slug,
    description: part.summary,
    url: `https://anything.archee.studio/parts/${part.slug}`,
    about: part.standard,
    material: part.material,
    keywords: [part.category, part.standard, ...part.ports].join(", "),
  };
}

export function buildSealJsonLd(seal: SealRecord): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "DigitalDocument",
    name: `Archee Seal ${seal.sealId}`,
    identifier: seal.sealId,
    url: `https://anything.archee.studio/s/${seal.sealId}`,
    datePublished: seal.issuedAt,
    version: `rev-${seal.revision}`,
    sha256: seal.merkleRoot,
    about: seal.partTitle,
  };
}
