import { CATALOG_PARTS, findPartBySlug } from "./lib/catalog";
import {
  getCommonsRepo,
  listAllCommonsRepos,
  mapRepositoryCardToCatalogPart,
  type AnythingRepositoryCard,
  type AnythingRepositoryView,
} from "./lib/commons-api";
import { applyConfiguratorQuery, encodeConfiguratorUrl } from "./lib/configurator-link";
import { generateBomCsv, generateDxf, generateStep, triggerFileDownload } from "./lib/exporters";
import { escapeHtml } from "./lib/html";
import { computeParametricMetrics } from "./lib/parametric";
import { parseRoute, repoTabPath } from "./lib/routes";
import { SEAL_RECORDS } from "./lib/seal";
import { initialCadParamTweakState } from "./lib/tweak-physics";
import { buildCreatorDirectory, findCreatorByHandle } from "./lib/users";
import type { AppRoute, CatalogPart, ParametricParams, ProfileTab, RepoTab } from "./types";
import {
  buildLiveExploreEntries,
  initialExploreState,
  renderExploreView,
  type ExploreState,
} from "./views/explore";
import { renderCatalogView, type CatalogWorkbenchContext } from "./views/catalog";
import { renderProfileView } from "./views/profile";
import { disposeRepoView, renderRepoView, type RepoViewContext } from "./views/repo";
import { renderSealVerificationHtml, renderSealView } from "./views/seal";
import { renderShareView } from "./views/share";
import { renderSyncView } from "./views/sync";
import { renderUsersView } from "./views/users";

export { parseRoute, renderSealVerificationHtml };

const FALLBACK_PART: CatalogPart = {
  slug: "iso-spur-gear-m2-z24",
  title: "ISO 53 Involute Spur Gear",
  category: "gears",
  standard: "ISO 53 / DIN 867",
  material: "42CrMo4 Steel",
  summary: "20 deg pressure-angle involute spur gear.",
  ports: ["shaft:12H7/k6"],
  revision: 1,
  defaults: { module: 2.0, teeth: 24, boreMm: 12.0, thicknessMm: 14.0 },
};

export function mountAnythingApp(root: HTMLElement): () => void {
  let activeParts: readonly CatalogPart[] = CATALOG_PARTS;
  let activeCards: AnythingRepositoryCard[] = [];
  let route: AppRoute = parseRoute(window.location.pathname, window.location.search);
  const firstPart = activeParts[0] ?? FALLBACK_PART;
  const initialPart =
    (route.kind === "catalog" ? findPartBySlug(activeParts, route.partSlug) : undefined) ??
    firstPart;
  const initialParams =
    route.kind === "catalog" && route.query
      ? applyConfiguratorQuery(initialPart.defaults, route.query)
      : { ...initialPart.defaults };

  let disposed = false;
  let coyoteTimer: ReturnType<typeof setTimeout> | null = null;
  let phaseTimer: ReturnType<typeof setTimeout> | null = null;
  const verifyTokenRef = { value: 0 };
  let exploreState: ExploreState = initialExploreState(
    route.kind === "explore" ? (route.query ?? "") : "",
  );
  let usersQuery = route.kind === "users" ? (route.query ?? "") : "";
  let profileTab: ProfileTab = route.kind === "profile" ? route.tab : "repos";
  let repoDetail: AnythingRepositoryView | null = null;
  let repoDetailKey = "";
  let repoError: string | null = null;
  let repoTab: RepoTab = route.kind === "repo" ? route.tab : "3d";
  let repoParams: ParametricParams = { ...firstPart.defaults };
  const repoHandles: Pick<RepoViewContext, "preview3d" | "viewport2d"> = {
    preview3d: null,
    viewport2d: null,
  };
  let repoFetchSeq = 0;
  let registryStatus: "loading" | "ready" | "error" = "loading";
  let registryError = "";

  const clearTweakTimers = (): void => {
    if (coyoteTimer !== null) {
      clearTimeout(coyoteTimer);
      coyoteTimer = null;
    }
    if (phaseTimer !== null) {
      clearTimeout(phaseTimer);
      phaseTimer = null;
    }
  };

  const catalogCtx: CatalogWorkbenchContext = {
    searchQuery: "",
    category: "all",
    selectedPart: initialPart,
    params: { ...initialParams },
    committedParams: { ...initialParams },
    tweakState: initialCadParamTweakState("module", initialParams.module),
    tweakSeq: 0,
    viewport: null,
    parts: activeParts,
    sourceLabel: "fallback",
    clearTweakTimers,
    setCoyoteTimer: (t) => {
      coyoteTimer = t;
    },
    setPhaseTimer: (t) => {
      phaseTimer = t;
    },
  };

  const apiBase =
    (typeof import.meta.env?.VITE_API_BASE === "string" && import.meta.env.VITE_API_BASE) ||
    "https://api.archee.studio";

  const syncRouteState = (nextRoute: AppRoute): void => {
    route = nextRoute;
    if (route.kind === "explore" && route.query !== undefined) {
      exploreState = { ...exploreState, query: route.query };
    }
    if (route.kind === "users" && route.query !== undefined) {
      usersQuery = route.query;
    }
    if (route.kind === "profile") {
      profileTab = route.tab;
    }
    if (route.kind === "repo") {
      repoTab = route.tab;
      const key = `${route.owner}/${route.slug}`;
      if (key !== repoDetailKey) {
        repoDetailKey = key;
        repoDetail = null;
        repoError = null;
        const found = findPartBySlug(activeParts, route.slug) ?? firstPart;
        repoParams = { ...found.defaults };
        const seq = (repoFetchSeq += 1);
        void getCommonsRepo({
          apiBase,
          owner: route.owner,
          slug: route.slug,
          fallbackParts: activeParts,
        }).then((res) => {
          if (
            disposed ||
            seq !== repoFetchSeq ||
            route.kind !== "repo" ||
            `${route.owner}/${route.slug}` !== key
          )
            return;
          if (res.source === "live" && res.repo && `${res.repo.owner}/${res.repo.slug}` === key) {
            repoDetail = res.repo;
          } else {
            repoError = res.error?.message ?? "The registry returned an unexpected repository.";
          }
          render();
        });
      }
    }
    if (route.kind !== "repo") {
      repoDetailKey = "";
      repoFetchSeq += 1;
    }
    if (route.kind === "catalog") {
      const found = findPartBySlug(activeParts, route.partSlug);
      if (found) {
        clearTweakTimers();
        const nextParams = route.query
          ? applyConfiguratorQuery(found.defaults, route.query)
          : { ...found.defaults };
        catalogCtx.selectedPart = found;
        catalogCtx.params = { ...nextParams };
        catalogCtx.committedParams = { ...nextParams };
        catalogCtx.tweakState = initialCadParamTweakState("module", nextParams.module);
      } else if (route.query) {
        const nextParams = applyConfiguratorQuery(catalogCtx.selectedPart.defaults, route.query);
        catalogCtx.params = { ...nextParams };
        catalogCtx.committedParams = { ...nextParams };
        catalogCtx.tweakState = initialCadParamTweakState("module", nextParams.module);
      }
    }
  };

  const navigate = (path: string): void => {
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== path) {
      window.history.pushState(null, "", path);
    }
    syncRouteState(parseRoute(path));
    render();
  };

  const render = (): void => {
    const isExplore = route.kind === "explore" || route.kind === "repo";
    const isUsers = route.kind === "users" || route.kind === "profile";
    const isShare = route.kind === "share";
    const isSync = route.kind === "sync";
    const isCatalog = route.kind === "catalog";
    const isSeal = route.kind === "seal";
    const defaultSealId = SEAL_RECORDS[0]?.sealId ?? "seal-gear-m2z24-01";

    root.innerHTML = `
      <header class="topbar">
        <a class="brand" href="/" data-nav="explore">
          <span class="brand-mark">Archee Anything</span>
          <span class="brand-sub">open mechanical registry</span>
        </a>
        <nav class="nav-links" aria-label="Primary">
          <a class="nav-link${isExplore ? " active" : ""}" href="/explore" data-nav="explore">Explore</a>
          <a class="nav-link${isUsers ? " active" : ""}" href="/users" data-nav="users">Users</a>
          <a class="nav-link${isShare ? " active" : ""}" href="/share" data-nav="share">Share</a>
          <a class="nav-link${isSync ? " active" : ""}" href="/sync" data-nav="sync">Sync</a>
          <a class="nav-link${isCatalog ? " active" : ""}" href="/parts" data-nav="parts">Workbench</a>
          <a class="nav-link${isSeal ? " active" : ""}" href="/s/${escapeHtml(defaultSealId)}" data-nav="seal" data-seal="${escapeHtml(defaultSealId)}">Seal</a>
          <a class="nav-link" href="https://studio.archee.studio" target="_blank" rel="noopener noreferrer">Studio ↗</a>
          <a class="nav-link" href="https://studio.archee.studio/login" target="_blank" rel="noopener noreferrer">Sign in / Sign up ↗</a>
        </nav>
      </header>
      <main class="page-wrap" data-role="main"></main>
    `;

    const main = root.querySelector<HTMLElement>('[data-role="main"]');
    if (!main) return;
    if (route.kind !== "catalog") {
      clearTweakTimers();
      catalogCtx.viewport?.dispose();
      catalogCtx.viewport = null;
    }
    if (route.kind !== "repo") {
      disposeRepoView(repoHandles);
    }
    if (route.kind !== "seal") {
      verifyTokenRef.value += 1;
    }
    const entries = buildLiveExploreEntries(activeCards);
    if (route.kind === "explore") {
      if (registryStatus === "loading") {
        main.innerHTML = '<div class="empty-state" role="status">Loading repositories…</div>';
      } else if (registryStatus === "error") {
        main.innerHTML = `<div class="empty-state" role="alert"><h2>Repositories unavailable</h2><p>${escapeHtml(registryError)}</p><button type="button" class="btn" data-action="retry-registry">Try again</button></div>`;
      } else {
        renderExploreView(main, entries, exploreState, (next) => {
          exploreState = next;
        });
      }
    } else if (route.kind === "users") {
      const profiles = buildCreatorDirectory(entries);
      renderUsersView(main, profiles, usersQuery, (next) => {
        usersQuery = next;
      });
    } else if (route.kind === "profile") {
      const profileRoute = route;
      const profiles = buildCreatorDirectory(entries);
      const profile = findCreatorByHandle(profiles, profileRoute.owner);
      renderProfileView(main, profileRoute.owner, profile, entries, profileTab, (nextTab) => {
        profileTab = nextTab;
        const nextPath =
          nextTab === "starred"
            ? `/@${encodeURIComponent(profileRoute.owner)}/starred`
            : `/@${encodeURIComponent(profileRoute.owner)}`;
        window.history.replaceState(null, "", nextPath);
        render();
      });
    } else if (route.kind === "share") {
      renderShareView(main);
    } else if (route.kind === "sync") {
      renderSyncView(main, { apiBase });
    } else if (route.kind === "repo") {
      const repoRoute = route;
      if (!repoDetail) {
        main.innerHTML = repoError
          ? `<div class="empty-state" role="alert"><h2>Repository unavailable</h2><p>${escapeHtml(repoError)}</p><button type="button" class="btn" data-action="retry-repo">Try again</button></div>`
          : '<div class="empty-state" role="status">Loading repository…</div>';
        return;
      }
      const card =
        activeCards.find((c) => c.owner === repoRoute.owner && c.slug === repoRoute.slug) ?? null;
      const part = mapRepositoryCardToCatalogPart(repoDetail);
      const repoCtx: RepoViewContext = {
        owner: repoRoute.owner,
        slug: repoRoute.slug,
        part,
        card,
        detail: repoDetail,
        tab: repoTab,
        params: repoParams,
        apiBase,
        preview3d: repoHandles.preview3d,
        viewport2d: repoHandles.viewport2d,
        onTabChange: (nextTab) => {
          repoTab = nextTab;
          window.history.replaceState(
            null,
            "",
            repoTabPath(repoRoute.owner, repoRoute.slug, nextTab),
          );
          render();
        },
        onParamsChange: (nextParams) => {
          repoParams = nextParams;
        },
      };
      renderRepoView(main, repoCtx);
      repoHandles.preview3d = repoCtx.preview3d;
      repoHandles.viewport2d = repoCtx.viewport2d;
    } else if (route.kind === "seal") {
      renderSealView(main, route.sealId, verifyTokenRef);
    } else {
      renderCatalogView(main, catalogCtx);
    }
  };

  const onClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    if (target.closest('[data-action="retry-repo"]')) {
      repoDetailKey = "";
      syncRouteState(route);
      render();
      return;
    }

    if (target.closest('[data-action="retry-registry"]')) {
      loadRegistry();
      return;
    }

    const exploreLink = target.closest<HTMLAnchorElement>('a[data-nav="explore"]');
    if (exploreLink) {
      event.preventDefault();
      navigate("/explore");
      return;
    }

    const usersLink = target.closest<HTMLAnchorElement>('a[data-nav="users"]');
    if (usersLink) {
      event.preventDefault();
      navigate("/users");
      return;
    }

    const shareLink = target.closest<HTMLAnchorElement>('a[data-nav="share"]');
    if (shareLink) {
      event.preventDefault();
      navigate("/share");
      return;
    }

    const syncLink = target.closest<HTMLAnchorElement>('a[data-nav="sync"]');
    if (syncLink) {
      event.preventDefault();
      navigate("/sync");
      return;
    }

    const profileLink = target.closest<HTMLAnchorElement>('a[data-nav="profile"]');
    if (profileLink) {
      event.preventDefault();
      const owner = profileLink.dataset.owner;
      if (owner) navigate(`/@${encodeURIComponent(owner)}`);
      return;
    }

    const repoLink = target.closest<HTMLAnchorElement>('a[data-nav="repo"]');
    if (repoLink) {
      event.preventDefault();
      const owner = repoLink.dataset.owner;
      const slug = repoLink.dataset.slug;
      if (owner && slug) {
        navigate(`/@${encodeURIComponent(owner)}/${encodeURIComponent(slug)}`);
      }
      return;
    }

    const partsLink = target.closest<HTMLAnchorElement>(
      'a[data-nav="parts"], a[data-nav="catalog"]',
    );
    if (partsLink) {
      event.preventDefault();
      navigate("/parts");
      return;
    }

    const sealLink = target.closest<HTMLAnchorElement>('a[data-nav="seal"]');
    if (sealLink) {
      event.preventDefault();
      const sealId = sealLink.dataset.seal ?? SEAL_RECORDS[0]?.sealId ?? "seal-gear-m2z24-01";
      navigate(`/s/${encodeURIComponent(sealId)}`);
      return;
    }

    const partLink = target.closest<HTMLAnchorElement>('a[data-nav="part"]');
    if (partLink) {
      event.preventDefault();
      const slug = partLink.dataset.slug;
      if (slug) navigate(`/parts/${encodeURIComponent(slug)}`);
      return;
    }

    const catBtn = target.closest<HTMLButtonElement>("button[data-cat]");
    if (catBtn) {
      const next = catBtn.dataset.cat;
      if (
        next === "all" ||
        next === "gears" ||
        next === "bearings" ||
        next === "brackets" ||
        next === "fasteners" ||
        next === "assemblies"
      ) {
        catalogCtx.category = next;
        render();
      }
      return;
    }

    const card = target.closest<HTMLElement>("[data-select-part]");
    if (card) {
      const slug = card.dataset.selectPart ?? null;
      const found = findPartBySlug(activeParts, slug);
      if (found) {
        clearTweakTimers();
        catalogCtx.selectedPart = found;
        catalogCtx.params = { ...found.defaults };
        catalogCtx.committedParams = { ...found.defaults };
        catalogCtx.tweakState = initialCadParamTweakState("module", found.defaults.module);
        window.history.replaceState(null, "", encodeConfiguratorUrl(found.slug, found.defaults));
        render();
      }
      return;
    }

    const exportBtn = target.closest<HTMLButtonElement>("button[data-export]");
    if (exportBtn) {
      const kind = exportBtn.dataset.export;
      const metrics = computeParametricMetrics(catalogCtx.params);
      const baseName = `${catalogCtx.selectedPart.slug}-m${catalogCtx.params.module}-z${catalogCtx.params.teeth}-b${catalogCtx.params.boreMm}`;
      if (kind === "dxf" || kind === "pack") {
        triggerFileDownload(
          `${baseName}.dxf`,
          generateDxf(catalogCtx.selectedPart, catalogCtx.params, metrics),
          "application/dxf",
        );
      }
      if (kind === "step" || kind === "pack") {
        triggerFileDownload(
          `${baseName}.step`,
          generateStep(catalogCtx.selectedPart, catalogCtx.params, metrics),
          "application/step",
        );
      }
      if (kind === "bom" || kind === "pack") {
        triggerFileDownload(
          `${baseName}-bom.csv`,
          generateBomCsv(catalogCtx.selectedPart, catalogCtx.params, metrics),
          "text/csv",
        );
      }
      return;
    }

    const printBtn = target.closest<HTMLButtonElement>('button[data-action="print-seal"]');
    if (printBtn) {
      window.print();
    }
  };

  const onPopState = (): void => {
    syncRouteState(parseRoute(window.location.pathname, window.location.search));
    render();
  };

  root.addEventListener("click", onClick);
  window.addEventListener("popstate", onPopState);
  const loadRegistry = (): void => {
    registryStatus = "loading";
    render();
    void listAllCommonsRepos({ apiBase, fallbackParts: [] }).then((result) => {
      if (disposed) return;
      if (result.source !== "live") {
        registryStatus = "error";
        registryError = result.error?.message ?? "Could not load repositories.";
        render();
        return;
      }
      registryStatus = "ready";
      activeParts = result.parts;
      activeCards = result.cards;
      catalogCtx.parts = result.parts;
      catalogCtx.sourceLabel = "live";
      if (route.kind === "catalog") {
        const updated = findPartBySlug(activeParts, catalogCtx.selectedPart.slug) ?? activeParts[0];
        if (updated) catalogCtx.selectedPart = updated;
      }
      if (route.kind === "sync") return;
      render();
    });
  };
  syncRouteState(route);
  loadRegistry();

  return () => {
    disposed = true;
    verifyTokenRef.value += 1;
    clearTweakTimers();
    disposeRepoView(repoHandles);
    catalogCtx.viewport?.dispose();
    root.removeEventListener("click", onClick);
    window.removeEventListener("popstate", onPopState);
  };
}
