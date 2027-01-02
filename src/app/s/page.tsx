import type { Metadata } from "next";

import { SealView } from "@/components/SealView";
import { SEAL_RECORDS } from "@/lib/seal";

const DEFAULT_SEAL_ID = SEAL_RECORDS[0]?.sealId ?? "seal-gear-m2z24-01";

export const metadata: Metadata = {
  title: `Seal ${DEFAULT_SEAL_ID}`,
  description: "Ed25519 Merkle verification certificate.",
};

export default function DefaultSealPage() {
  return <SealView sealId={DEFAULT_SEAL_ID} />;
}
