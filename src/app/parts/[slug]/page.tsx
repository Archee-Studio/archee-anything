import type { Metadata } from "next";

import { CatalogWorkbenchView } from "@/components/CatalogWorkbenchView";
import { CATALOG_PARTS, findPartBySlug } from "@/lib/catalog";
import { buildPartJsonLd, escapeJsonLd } from "@/lib/jsonld";

export function generateStaticParams(): Array<{ slug: string }> {
  return CATALOG_PARTS.map((part) => ({ slug: part.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const part = findPartBySlug(CATALOG_PARTS, slug);
  if (!part) {
    return { title: slug };
  }
  return {
    title: part.title,
    description: `${part.standard} ${part.material} — ${part.summary}`,
    alternates: {
      canonical: `https://anything.archee.studio/parts/${encodeURIComponent(part.slug)}`,
    },
  };
}

export default async function PartDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const part = findPartBySlug(CATALOG_PARTS, slug);

  return (
    <>
      {part ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: escapeJsonLd(buildPartJsonLd(part)) }}
        />
      ) : null}
      <CatalogWorkbenchView initialSlug={slug} />
    </>
  );
}
