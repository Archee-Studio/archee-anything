import type { Metadata } from "next";

import { UsersView } from "@/components/UsersView";

export const metadata: Metadata = {
  title: "Engineers & Contributors",
  description: "Browse creators publishing verified .arcl mechanical repositories.",
  alternates: {
    canonical: "https://anything.archee.studio/users",
  },
};

export default function CreatorsPage() {
  return <UsersView />;
}
