import type { Metadata } from "next";

import { CatalogWorkbenchView } from "@/components/CatalogWorkbenchView";

export const metadata: Metadata = {
  title: "Parametric Workbench",
  description: "Port-typed ISO/DIN mechanical components with live browser parametric remix.",
  alternates: {
    canonical: "https://anything.archee.studio/parts",
  },
};

export default function PartsPage() {
  return <CatalogWorkbenchView />;
}
