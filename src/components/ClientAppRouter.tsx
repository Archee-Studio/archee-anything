"use client";

import { useEffect, useState } from "react";

import { CatalogWorkbenchView } from "@/components/CatalogWorkbenchView";
import { ExploreView } from "@/components/ExploreView";
import { ProfileView } from "@/components/ProfileView";
import { RepoView } from "@/components/RepoView";
import { SealView } from "@/components/SealView";
import { ShareView } from "@/components/ShareView";
import { SyncView } from "@/components/SyncView";
import { UsersView } from "@/components/UsersView";
import { parseRoute } from "@/lib/routes";
import type { AppRoute } from "@/types";

export function ClientAppRouter() {
  const [route, setRoute] = useState<AppRoute>({ kind: "explore" });

  useEffect(() => {
    const sync = (): void => {
      setRoute(parseRoute(window.location.pathname, window.location.search));
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("popstate", sync);
    };
  }, []);

  switch (route.kind) {
    case "explore":
      return <ExploreView initialQuery={route.query ?? ""} />;
    case "users":
      return <UsersView initialQuery={route.query ?? ""} />;
    case "profile":
      return <ProfileView handle={route.owner} tab={route.tab} />;
    case "share":
      return <ShareView />;
    case "sync":
      return <SyncView />;
    case "repo":
      return <RepoView owner={route.owner} slug={route.slug} initialTab={route.tab} />;
    case "seal":
      return <SealView sealId={route.sealId} />;
    case "catalog":
      return <CatalogWorkbenchView initialSlug={route.partSlug} initialQuery={route.query ?? ""} />;
  }
}
