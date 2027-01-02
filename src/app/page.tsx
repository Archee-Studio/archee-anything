import type { Metadata } from "next";

import { ClientAppRouter } from "@/components/ClientAppRouter";
import { CATALOG_PARTS } from "@/lib/catalog";
import { escapeJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
  title: { absolute: "Archee Anything · Open Mechanical Registry" },
  description:
    "Browse verified .arcl mechanical designs, interactive 3D previews, 2D engineering drawings, BOMs, and Ed25519 seals.",
  alternates: {
    canonical: "https://anything.archee.studio/",
  },
};

export default function HomePage() {
  const rootJsonLd = {
    "@context": "https://schema.org",
    "@type": "DataCatalog",
    name: "Archee Anything Mechanical Part Registry",
    url: "https://anything.archee.studio/",
    dataset: CATALOG_PARTS.map((part) => ({
      "@type": "Dataset",
      name: part.title,
      identifier: part.slug,
      url: `https://anything.archee.studio/parts/${part.slug}`,
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: escapeJsonLd(rootJsonLd) }}
      />
      <ClientAppRouter />
    </>
  );
}
