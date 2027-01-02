import type { Metadata } from "next";

import { SealView } from "@/components/SealView";
import { buildSealJsonLd, escapeJsonLd } from "@/lib/jsonld";
import { SEAL_RECORDS, findSealById } from "@/lib/seal";

export function generateStaticParams(): Array<{ sealId: string }> {
  return SEAL_RECORDS.map((seal) => ({ sealId: seal.sealId }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ sealId: string }>;
}): Promise<Metadata> {
  const { sealId } = await params;
  const seal = findSealById(sealId);
  if (!seal) {
    return { title: `Seal ${sealId}` };
  }
  return {
    title: `Seal ${seal.sealId} · ${seal.partTitle}`,
    description: `Ed25519 Merkle verification certificate for ${seal.partTitle} rev ${seal.revision}.`,
    alternates: {
      canonical: `https://anything.archee.studio/s/${encodeURIComponent(seal.sealId)}`,
    },
  };
}

export default async function SealDetailPage({ params }: { params: Promise<{ sealId: string }> }) {
  const { sealId } = await params;
  const seal = findSealById(sealId);

  return (
    <>
      {seal ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: escapeJsonLd(buildSealJsonLd(seal)) }}
        />
      ) : null}
      <SealView sealId={sealId} />
    </>
  );
}
