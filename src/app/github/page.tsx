import type { Metadata } from "next";

import { SyncView } from "@/components/SyncView";

export const metadata: Metadata = {
  title: "Sync GitHub Repositories",
  description:
    "Connect a GitHub repository and sync its .arcl design sources into Archee Anything.",
  alternates: {
    canonical: "https://anything.archee.studio/sync",
  },
};

export default function GitHubPage() {
  return <SyncView />;
}
