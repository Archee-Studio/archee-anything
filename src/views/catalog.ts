import { CATALOG_PARTS, PART_CATEGORIES, categoryCounts, filterCatalog } from "../lib/catalog";
import { encodeConfiguratorUrl } from "../lib/configurator-link";
import { buildStudioDeepLink } from "../lib/exporters";
import { createGeometryViewport, type GeometryViewport } from "../lib/geometry-seam";
import { escapeHtml } from "../lib/html";
import { PARAM_LIMITS, computeParametricMetrics, normalizeParams } from "../lib/parametric";
import {
  CAD_COYOTE_SNAP_MS,
  CAD_ROLLBACK_MS,
  CAD_SEAL_IMPACT_FRAME_MS,
  cadParamTweakReducer,
  initialCadParamTweakState,
  type CadParamTweakState,
} from "../lib/tweak-physics";
import type { CatalogCategoryFilter, CatalogPart, ParametricParams } from "../types";

export const CANVAS_WIDTH = 560;
export const CANVAS_HEIGHT = 400;

export interface CatalogWorkbenchContext {
  searchQuery: string;
  category: CatalogCategoryFilter;
  selectedPart: CatalogPart;
  params: ParametricParams;
  committedParams: ParametricParams;
  tweakState: CadParamTweakState;
  tweakSeq: number;
  viewport: GeometryViewport | null;
  parts?: readonly CatalogPart[];
  sourceLabel?: "live" | "fallback";
  clearTweakTimers: () => void;
  setCoyoteTimer: (t: ReturnType<typeof setTimeout> | null) => void;
  setPhaseTimer: (t: ReturnType<typeof setTimeout> | null) => void;
}

export function renderCatalogCardsHtml(
  parts: readonly CatalogPart[],
  selectedSlug: string,
  searchQuery: string,
  category: CatalogCategoryFilter,
): string {
  if (parts.length === 0) {
    return `<p class="meta-pill">No parts match "${escapeHtml(searchQuery)}" in ${category}.</p>`;
  }
  return parts
    .map((part) => {
      const portsHtml = part.ports
        .map((port) => `<span class="port-badge">${escapeHtml(port)}</span>`)
        .join("");
      const sealBadge = part.sealId
        ? `<a class="seal-link" href="/s/${escapeHtml(part.sealId)}" data-nav="seal" data-seal="${escapeHtml(part.sealId)}">Seal ✓</a>`
        : "";
      return `
        <article class="part-card${part.slug === selectedSlug ? " selected" : ""}" data-select-part="${escapeHtml(part.slug)}">
          <div class="part-head">
            <h2 class="part-title">${escapeHtml(part.title)}</h2>
          </div>
          <div class="part-std">${escapeHtml(part.standard)} · ${escapeHtml(part.material)} · rev ${part.revision}</div>
          <p class="part-summary">${escapeHtml(part.summary)}</p>
          <div class="badge-row">${portsHtml}${sealBadge}</div>
        </article>
      `;
    })
    .join("");
}

export function renderCatalogView(main: HTMLElement, ctx: CatalogWorkbenchContext): void {
  const catalogParts = ctx.parts ?? CATALOG_PARTS;
  const counts = categoryCounts(catalogParts);
  const filtered = filterCatalog(catalogParts, ctx.searchQuery, ctx.category);
  const sourceBadge = ctx.sourceLabel === "live" ? "Live Commons API" : "Instant browser drafting";
  const chipsHtml = PART_CATEGORIES.map(
    (cat) =>
      `<button type="button" class="chip${ctx.category === cat ? " on" : ""}" data-cat="${cat}">${cat} (${counts[cat]})</button>`,
  ).join("");

  const cardsHtml = renderCatalogCardsHtml(
    filtered,
    ctx.selectedPart.slug,
    ctx.searchQuery,
    ctx.category,
  );

  main.innerHTML = `
    <section class="hero-strip">
      <div>
        <h1>ISO/DIN Mechanical Part Registry</h1>
        <p>Port-typed ISO/DIN components with instant local parametric remix and Ed25519 drawing seals.</p>
      </div>
      <div class="action-row">
        <a class="btn" href="/" data-nav="home">← Cổng Sinh Viên</a>
        <span class="meta-pill">${filtered.length} / ${catalogParts.length} parts · ${sourceBadge}</span>
      </div>
    </section>

    <div class="filter-bar">
      <input
        type="search"
        class="search-input"
        data-role="search"
        placeholder="Search slug, ISO/DIN standard, material, or port signature…"
        value="${escapeHtml(ctx.searchQuery)}"
        aria-label="Search mechanical parts"
      />
      <div class="chip-row">${chipsHtml}</div>
    </div>

    <div class="split-grid">
      <div class="catalog-list" data-role="catalog-list">${cardsHtml}</div>
      <aside class="workbench" aria-label="Live Parametric Remix Workbench">
        <div class="wb-header">
          <div>
            <h2 class="wb-title">${escapeHtml(ctx.selectedPart.title)}</h2>
            <div class="wb-sub">${escapeHtml(ctx.selectedPart.standard)} · ${escapeHtml(ctx.selectedPart.material)}</div>
          </div>
          <span class="meta-pill" data-role="tweak-status">Instant browser drafting</span>
        </div>

        <div class="canvas-frame" data-role="canvas-frame" data-tweak-phase="${ctx.tweakState.phase}">
          <canvas
            class="remix-canvas"
            data-role="remix-canvas"
            width="${CANVAS_WIDTH}"
            height="${CANVAS_HEIGHT}"
            aria-label="Parametric 2D drafting preview"
          ></canvas>
        </div>

        <div class="slider-grid">
          <label class="slider-field">
            <span class="slider-label"><span>Module</span><strong data-val="module">${ctx.params.module.toFixed(2)} mm</strong></span>
            <input type="range" data-param="module" min="${PARAM_LIMITS.module.min}" max="${PARAM_LIMITS.module.max}" step="${PARAM_LIMITS.module.step}" value="${ctx.params.module}" />
          </label>
          <label class="slider-field">
            <span class="slider-label"><span>Teeth</span><strong data-val="teeth">${ctx.params.teeth}</strong></span>
            <input type="range" data-param="teeth" min="${PARAM_LIMITS.teeth.min}" max="${PARAM_LIMITS.teeth.max}" step="${PARAM_LIMITS.teeth.step}" value="${ctx.params.teeth}" />
          </label>
          <label class="slider-field">
            <span class="slider-label"><span>Bore diameter</span><strong data-val="boreMm">${ctx.params.boreMm.toFixed(1)} mm</strong></span>
            <input type="range" data-param="boreMm" min="${PARAM_LIMITS.boreMm.min}" max="${PARAM_LIMITS.boreMm.max}" step="${PARAM_LIMITS.boreMm.step}" value="${ctx.params.boreMm}" />
          </label>
          <label class="slider-field">
            <span class="slider-label"><span>Face width</span><strong data-val="thicknessMm">${ctx.params.thicknessMm.toFixed(1)} mm</strong></span>
            <input type="range" data-param="thicknessMm" min="${PARAM_LIMITS.thicknessMm.min}" max="${PARAM_LIMITS.thicknessMm.max}" step="${PARAM_LIMITS.thicknessMm.step}" value="${ctx.params.thicknessMm}" />
          </label>
        </div>

        <div class="metrics-grid">
          <div class="metric-box"><div class="metric-k">PCD</div><div class="metric-v" data-metric="pcd">--</div></div>
          <div class="metric-box"><div class="metric-k">OD</div><div class="metric-v" data-metric="od">--</div></div>
          <div class="metric-box"><div class="metric-k">Wall</div><div class="metric-v" data-metric="wall">--</div></div>
          <div class="metric-box"><div class="metric-k">Mass</div><div class="metric-v" data-metric="mass">--</div></div>
        </div>

        <ul class="checks-list" data-role="checks"></ul>

        <details class="tech-details">
          <summary>Technical details</summary>
          <div class="wb-sub">Slug: ${escapeHtml(ctx.selectedPart.slug)} · Renderer: <span data-role="engine-mode">2D CAD canvas</span></div>
        </details>

        <div class="action-row">
          <button type="button" class="btn" data-export="dxf">DXF</button>
          <button type="button" class="btn" data-export="step">STEP</button>
          <button type="button" class="btn" data-export="bom">BOM CSV</button>
          <button type="button" class="btn" data-export="pack">Download Pack</button>
          <button type="button" class="btn" data-action="copy-config-link">Copy Shareable Link</button>
          <a class="btn btn-primary" data-role="studio-link" href="${escapeHtml(buildStudioDeepLink(ctx.selectedPart, ctx.params))}" target="_blank" rel="noopener noreferrer">Open in Archee Studio</a>
        </div>
        <div class="wb-sub" data-role="copy-link-status" style="margin-top:8px"></div>
      </aside>
    </div>
  `;

  const syncTweakIndicator = (): void => {
    const frame = main.querySelector<HTMLElement>('[data-role="canvas-frame"]');
    if (frame) frame.dataset.tweakPhase = ctx.tweakState.phase;
    const statusEl = main.querySelector('[data-role="tweak-status"]');
    if (!statusEl) return;
    if (ctx.tweakState.phase === "previewing") {
      statusEl.textContent = "Previewing dimension…";
    } else if (ctx.tweakState.phase === "committing") {
      statusEl.textContent = "Verifying geometry…";
    } else if (ctx.tweakState.phase === "seal_impact") {
      statusEl.textContent = "Geometry checked";
    } else if (ctx.tweakState.phase === "rolling_back") {
      statusEl.textContent = ctx.tweakState.reason;
    } else {
      statusEl.textContent = "Instant browser drafting";
    }
  };

  const renderWorkbenchDetails = (): void => {
    const metrics = ctx.viewport
      ? ctx.viewport.render(ctx.params, true)
      : computeParametricMetrics(ctx.params);

    const setText = (selector: string, text: string): void => {
      const el = main.querySelector(selector);
      if (el) el.textContent = text;
    };

    setText('[data-val="module"]', `${ctx.params.module.toFixed(2)} mm`);
    setText('[data-val="teeth"]', String(ctx.params.teeth));
    setText('[data-val="boreMm"]', `${ctx.params.boreMm.toFixed(1)} mm`);
    setText('[data-val="thicknessMm"]', `${ctx.params.thicknessMm.toFixed(1)} mm`);
    setText('[data-metric="pcd"]', `${metrics.pitchDiameterMm.toFixed(1)} mm`);
    setText('[data-metric="od"]', `${metrics.outerDiameterMm.toFixed(1)} mm`);
    setText('[data-metric="wall"]', `${metrics.wallThicknessMm.toFixed(2)} mm`);
    setText('[data-metric="mass"]', `${metrics.massGrams.toFixed(1)} g`);

    const checksList = main.querySelector('[data-role="checks"]');
    if (checksList) {
      checksList.innerHTML = metrics.checks
        .map(
          (check) =>
            `<li class="check-item check-${check.severity}">${escapeHtml(check.code)} · ${escapeHtml(check.message)}</li>`,
        )
        .join("");
    }

    const studioAnchor = main.querySelector<HTMLAnchorElement>('[data-role="studio-link"]');
    if (studioAnchor) {
      studioAnchor.href = buildStudioDeepLink(ctx.selectedPart, ctx.params);
    }
  };

  const syncConfiguratorHistory = (): void => {
    if (typeof window !== "undefined" && typeof window.history?.replaceState === "function") {
      window.history.replaceState(
        null,
        "",
        encodeConfiguratorUrl(ctx.selectedPart.slug, ctx.params),
      );
    }
  };

  const canvas = main.querySelector<HTMLCanvasElement>('[data-role="remix-canvas"]');
  if (canvas) {
    ctx.viewport?.dispose();
    ctx.viewport = createGeometryViewport(canvas, CANVAS_WIDTH, CANVAS_HEIGHT);
    const modeEl = main.querySelector('[data-role="engine-mode"]');
    if (modeEl) {
      modeEl.textContent =
        ctx.viewport.mode === "offscreen-worker"
          ? "Hardware worker 2D canvas"
          : "Local 2D canvas fallback";
    }
  }

  renderWorkbenchDetails();

  const searchInput = main.querySelector<HTMLInputElement>('[data-role="search"]');
  searchInput?.addEventListener("input", () => {
    ctx.searchQuery = searchInput.value;
    const list = main.querySelector('[data-role="catalog-list"]');
    if (!list) return;
    const nextFiltered = filterCatalog(catalogParts, ctx.searchQuery, ctx.category);
    list.innerHTML = renderCatalogCardsHtml(
      nextFiltered,
      ctx.selectedPart.slug,
      ctx.searchQuery,
      ctx.category,
    );
  });

  const copyLinkBtn = main.querySelector<HTMLButtonElement>('[data-action="copy-config-link"]');
  copyLinkBtn?.addEventListener("click", () => {
    const origin = typeof window !== "undefined" ? window.location?.origin : undefined;
    const url = encodeConfiguratorUrl(ctx.selectedPart.slug, ctx.params, origin);
    syncConfiguratorHistory();
    const statusEl = main.querySelector('[data-role="copy-link-status"]');
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      void navigator.clipboard.writeText(url).then(
        () => {
          copyLinkBtn.textContent = "Copied Link ✓";
          if (statusEl) statusEl.textContent = `Copied: ${url}`;
        },
        () => {
          if (statusEl) statusEl.textContent = `Share URL: ${url}`;
        },
      );
    } else if (statusEl) {
      statusEl.textContent = `Share URL: ${url}`;
    }
  });

  main.querySelectorAll<HTMLInputElement>("input[data-param]").forEach((slider) => {
    slider.addEventListener("input", () => {
      const key = slider.dataset.param;
      const num = Number(slider.value);
      if (!Number.isFinite(num) || !key) return;
      const previousVal =
        key === "module"
          ? ctx.committedParams.module
          : key === "teeth"
            ? ctx.committedParams.teeth
            : key === "boreMm"
              ? ctx.committedParams.boreMm
              : ctx.committedParams.thicknessMm;
      if (ctx.tweakState.paramKey !== key) {
        ctx.tweakState = initialCadParamTweakState(key, previousVal, ctx.tweakState.lastSeal);
      }
      if (key === "module") ctx.params = normalizeParams({ ...ctx.params, module: num });
      if (key === "teeth") ctx.params = normalizeParams({ ...ctx.params, teeth: num });
      if (key === "boreMm") ctx.params = normalizeParams({ ...ctx.params, boreMm: num });
      if (key === "thicknessMm") ctx.params = normalizeParams({ ...ctx.params, thicknessMm: num });
      ctx.tweakSeq += 1;
      const activeTweakId = ctx.tweakSeq;
      const nowMs = Date.now();
      ctx.tweakState = cadParamTweakReducer(ctx.tweakState, {
        type: "preview_param",
        tweakId: activeTweakId,
        value: num,
        nowMs,
      });
      syncTweakIndicator();
      renderWorkbenchDetails();
      syncConfiguratorHistory();

      ctx.clearTweakTimers();
      ctx.setCoyoteTimer(
        setTimeout(() => {
          ctx.setCoyoteTimer(null);
          const snapNow = Date.now();
          ctx.tweakState = cadParamTweakReducer(ctx.tweakState, { type: "tick", nowMs: snapNow });
          syncTweakIndicator();
          const metrics = computeParametricMetrics(ctx.params);
          if (metrics.valid) {
            ctx.committedParams = { ...ctx.params };
            ctx.tweakState = cadParamTweakReducer(ctx.tweakState, {
              type: "seal_verified",
              tweakId: activeTweakId,
              seal: {
                sealId: `${ctx.selectedPart.slug}-${activeTweakId}`,
                signatureHex: `${ctx.params.module.toFixed(2)}-${ctx.params.teeth}-${ctx.params.boreMm.toFixed(1)}`,
                verifiedAtMs: snapNow,
              },
              nowMs: snapNow,
            });
            syncTweakIndicator();
            ctx.setPhaseTimer(
              setTimeout(() => {
                ctx.setPhaseTimer(null);
                ctx.tweakState = cadParamTweakReducer(ctx.tweakState, {
                  type: "tick",
                  nowMs: Date.now(),
                });
                syncTweakIndicator();
              }, CAD_SEAL_IMPACT_FRAME_MS),
            );
          } else {
            const firstErr =
              metrics.checks.find((c) => c.severity === "error")?.message ??
              "Geometry violates design limits";
            ctx.tweakState = cadParamTweakReducer(ctx.tweakState, {
              type: "commit_failed",
              tweakId: activeTweakId,
              reason: firstErr,
              nowMs: snapNow,
            });
            ctx.params = { ...ctx.committedParams };
            main.querySelectorAll<HTMLInputElement>("input[data-param]").forEach((input) => {
              const p = input.dataset.param;
              if (p === "module") input.value = String(ctx.committedParams.module);
              else if (p === "teeth") input.value = String(ctx.committedParams.teeth);
              else if (p === "boreMm") input.value = String(ctx.committedParams.boreMm);
              else if (p === "thicknessMm") input.value = String(ctx.committedParams.thicknessMm);
            });
            syncTweakIndicator();
            renderWorkbenchDetails();
            syncConfiguratorHistory();
            ctx.setPhaseTimer(
              setTimeout(() => {
                ctx.setPhaseTimer(null);
                ctx.tweakState = cadParamTweakReducer(ctx.tweakState, {
                  type: "tick",
                  nowMs: Date.now(),
                });
                syncTweakIndicator();
              }, CAD_ROLLBACK_MS),
            );
          }
        }, CAD_COYOTE_SNAP_MS),
      );
    });
  });
}
