import type { Metadata } from "next";

import { ExploreView } from "@/components/ExploreView";

export const metadata: Metadata = {
  title: "Explore Mechanical Designs",
  description: "Explore open .arcl parts, assemblies, 3D previews, 2D drawings, and BOMs.",
  alternates: {
    canonical: "https://anything.archee.studio/explore",
  },
};

export default function ExplorePage() {
  return <ExploreView />;
}
