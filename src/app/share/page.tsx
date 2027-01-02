import type { Metadata } from "next";

import { ShareView } from "@/components/ShareView";

export const metadata: Metadata = {
  title: "Share a Mechanical Design",
  description: "Draft and preview .arcl source code and build CLI publish commands.",
  alternates: {
    canonical: "https://anything.archee.studio/share",
  },
};

export default function SharePage() {
  return <ShareView />;
}
