"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { useRegistry } from "@/components/RegistryProvider";
import { PART_CATEGORIES, categoryCounts, filterCatalog, findPartBySlug } from "@/lib/catalog";
import { applyConfiguratorQuery, encodeConfiguratorUrl } from "@/lib/configurator-link";
import {
  buildStudioDeepLink,
  generateBomCsv,
  generateDxf,
  generateStep,
  triggerFileDownload,
} from "@/lib/exporters";
import { createGeometryViewport, type GeometryViewport } from "@/lib/geometry-seam";
import { PARAM_LIMITS, computeParametricMetrics, normalizeParams } from "@/lib/parametric";
import {
  CAD_COYOTE_SNAP_MS,
  CAD_ROLLBACK_MS,
  CAD_SEAL_IMPACT_FRAME_MS,
  cadParamTweakReducer,
  initialCadParamTweakState,
  type CadParamTweakState,
} from "@/lib/tweak-physics";
import type { CatalogCategoryFilter, CatalogPart, ParametricParams } from "@/types";

export const CANVAS_WIDTH = 560;
export const CANVAS_HEIGHT = 400;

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

function tweakStatusText(state: CadParamTweakState): string {
  if (state.phase === "previewing") return "Previewing dimension…";
  if (state.phase === "committing") return "Verifying geometry…";
  if (state.phase === "seal_impact") return "Geometry checked";
  if (state.phase === "rolling_back") return state.reason;
  return "Instant browser drafting";
}

export function CatalogWorkbenchView({
  initialSlug = null,
  initialQuery = "",
}: {
  initialSlug?: string | null;
  initialQuery?: string;
}) {
  const { parts, sourceLabel } = useRegistry();
  const [selectedSlug, setSelectedSlug] = useState<string>(
    () => (findPartBySlug(parts, initialSlug) ?? parts[0] ?? FALLBACK_PART).slug,
  );
  const initialPart = findPartBySlug(parts, selectedSlug) ?? parts[0] ?? FALLBACK_PART;
  const [params, setParams] = useState<ParametricParams>(() =>
    initialQuery
      ? applyConfiguratorQuery(initialPart.defaults, initialQuery)
      : { ...initialPart.defaults },
  );
  const [tweakState, setTweakState] = useState<CadParamTweakState>(() =>
    initialCadParamTweakState("module", params.module),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [category, setCategory] = useState<CatalogCategoryFilter>("all");
  const [engineMode, setEngineMode] = useState("2D CAD canvas");
  const [copiedLink, setCopiedLink] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRef = useRef<GeometryViewport | null>(null);
  const committedParamsRef = useRef<ParametricParams>(params);
  const tweakStateRef = useRef<CadParamTweakState>(tweakState);
  const tweakSeqRef = useRef(0);
  const coyoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedPart = useMemo(
    () => findPartBySlug(parts, selectedSlug) ?? parts[0] ?? FALLBACK_PART,
    [parts, selectedSlug],
  );
  const counts = useMemo(() => categoryCounts(parts), [parts]);
  const filtered = useMemo(
    () => filterCatalog(parts, searchQuery, category),
    [parts, searchQuery, category],
  );
  const metrics = useMemo(() => computeParametricMetrics(params), [params]);

  const clearTimers = (): void => {
    if (coyoteTimerRef.current !== null) {
      clearTimeout(coyoteTimerRef.current);
      coyoteTimerRef.current = null;
    }
    if (phaseTimerRef.current !== null) {
      clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!initialQuery && typeof window !== "undefined" && window.location.search) {
      const next = applyConfiguratorQuery(initialPart.defaults, window.location.search);
      committedParamsRef.current = next;
      setParams(next);
    }
  }, [initialQuery, initialPart.defaults]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const viewport = createGeometryViewport(canvas, CANVAS_WIDTH, CANVAS_HEIGHT);
    viewportRef.current = viewport;
    setEngineMode(
      viewport.mode === "offscreen-worker"
        ? "Hardware worker 2D canvas"
        : "Local 2D canvas fallback",
    );
    return () => {
      clearTimers();
      viewport.dispose();
      viewportRef.current = null;
    };
  }, []);

  useEffect(() => {
    viewportRef.current?.render(params, true);
  }, [params, selectedPart.slug]);

  useEffect(() => {
    tweakStateRef.current = tweakState;
  }, [tweakState]);

  const syncUrl = (slug: string, nextParams: ParametricParams): void => {
    if (typeof window !== "undefined" && typeof window.history?.replaceState === "function") {
      window.history.replaceState(null, "", encodeConfiguratorUrl(slug, nextParams));
    }
  };

  const handleSelectPart = (part: CatalogPart): void => {
    clearTimers();
    setSelectedSlug(part.slug);
    const nextParams = { ...part.defaults };
    committedParamsRef.current = nextParams;
    setParams(nextParams);
    const nextTweak = initialCadParamTweakState("module", nextParams.module);
    tweakStateRef.current = nextTweak;
    setTweakState(nextTweak);
    setCopiedLink(false);
    setCopyStatus("");
    syncUrl(part.slug, nextParams);
  };

  const handleParamChange = (key: keyof ParametricParams, rawValue: number): void => {
    if (!Number.isFinite(rawValue)) return;
    const prevCommitted = committedParamsRef.current[key];
    let currentTweak = tweakStateRef.current;
    if (currentTweak.paramKey !== key) {
      currentTweak = initialCadParamTweakState(key, prevCommitted, currentTweak.lastSeal);
    }

    const nextParams = normalizeParams({ ...params, [key]: rawValue });
    setParams(nextParams);
    syncUrl(selectedPart.slug, nextParams);

    const activeTweakId = (tweakSeqRef.current += 1);
    const nowMs = Date.now();
    currentTweak = cadParamTweakReducer(currentTweak, {
      type: "preview_param",
      tweakId: activeTweakId,
      value: rawValue,
      nowMs,
    });
    tweakStateRef.current = currentTweak;
    setTweakState(currentTweak);

    clearTimers();
    coyoteTimerRef.current = setTimeout(() => {
      coyoteTimerRef.current = null;
      const snapNow = Date.now();
      let snapped = cadParamTweakReducer(tweakStateRef.current, { type: "tick", nowMs: snapNow });
      tweakStateRef.current = snapped;
      setTweakState(snapped);

      const checked = computeParametricMetrics(nextParams);
      if (checked.valid) {
        committedParamsRef.current = nextParams;
        snapped = cadParamTweakReducer(snapped, {
          type: "seal_verified",
          tweakId: activeTweakId,
          seal: {
            sealId: `${selectedPart.slug}-${activeTweakId}`,
            signatureHex: `${nextParams.module.toFixed(2)}-${nextParams.teeth}-${nextParams.boreMm.toFixed(1)}`,
            verifiedAtMs: snapNow,
          },
          nowMs: snapNow,
        });
        tweakStateRef.current = snapped;
        setTweakState(snapped);
        phaseTimerRef.current = setTimeout(() => {
          phaseTimerRef.current = null;
          const settled = cadParamTweakReducer(tweakStateRef.current, {
            type: "tick",
            nowMs: Date.now(),
          });
          tweakStateRef.current = settled;
          setTweakState(settled);
        }, CAD_SEAL_IMPACT_FRAME_MS);
      } else {
        const firstErr =
          checked.checks.find((c) => c.severity === "error")?.message ??
          "Geometry violates design limits";
        snapped = cadParamTweakReducer(snapped, {
          type: "commit_failed",
          tweakId: activeTweakId,
          reason: firstErr,
          nowMs: snapNow,
        });
        tweakStateRef.current = snapped;
        setTweakState(snapped);

        const rolledBack = { ...committedParamsRef.current };
        setParams(rolledBack);
        syncUrl(selectedPart.slug, rolledBack);

        phaseTimerRef.current = setTimeout(() => {
          phaseTimerRef.current = null;
          const settled = cadParamTweakReducer(tweakStateRef.current, {
            type: "tick",
            nowMs: Date.now(),
          });
          tweakStateRef.current = settled;
          setTweakState(settled);
        }, CAD_ROLLBACK_MS);
      }
    }, CAD_COYOTE_SNAP_MS);
  };

  const handleExport = (kind: "dxf" | "step" | "bom" | "pack"): void => {
    const baseName = `${selectedPart.slug}-m${params.module}-z${params.teeth}-b${params.boreMm}`;
    if (kind === "dxf" || kind === "pack") {
      triggerFileDownload(
        `${baseName}.dxf`,
        generateDxf(selectedPart, params, metrics),
        "application/dxf",
      );
    }
    if (kind === "step" || kind === "pack") {
      triggerFileDownload(
        `${baseName}.step`,
        generateStep(selectedPart, params, metrics),
        "application/step",
      );
    }
    if (kind === "bom" || kind === "pack") {
      triggerFileDownload(
        `${baseName}-bom.csv`,
        generateBomCsv(selectedPart, params, metrics),
        "text/csv",
      );
    }
  };

  const handleCopyShareLink = (): void => {
    const origin = typeof window !== "undefined" ? window.location.origin : undefined;
    const url = encodeConfiguratorUrl(selectedPart.slug, params, origin);
    syncUrl(selectedPart.slug, params);
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      void navigator.clipboard.writeText(url).then(
        () => {
          setCopiedLink(true);
          setCopyStatus(`Copied: ${url}`);
        },
        () => {
          setCopyStatus(`Share URL: ${url}`);
        },
      );
    } else {
      setCopyStatus(`Share URL: ${url}`);
    }
  };

  const sourceBadge = sourceLabel === "live" ? "Live Commons API" : "Instant browser drafting";

  return (
    <>
      <section className="hero-strip">
        <div>
          <h1>ISO/DIN Mechanical Part Registry</h1>
          <p>
            Port-typed ISO/DIN components with instant local parametric remix and Ed25519 drawing
            seals.
          </p>
        </div>
        <div className="action-row">
          <Link className="btn" href="/">
            ← Explore
          </Link>
          <span className="meta-pill">
            {filtered.length} / {parts.length} parts · {sourceBadge}
          </span>
        </div>
      </section>

      <div className="filter-bar">
        <input
          type="search"
          className="search-input"
          placeholder="Search slug, ISO/DIN standard, material, or port signature…"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          aria-label="Search mechanical parts"
        />
        <div className="chip-row">
          {PART_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip${category === cat ? " on" : ""}`}
              onClick={() => setCategory(cat)}
            >
              {cat} ({counts[cat]})
            </button>
          ))}
        </div>
      </div>

      <div className="split-grid">
        <div className="catalog-list">
          {filtered.length === 0 ? (
            <p className="meta-pill">
              No parts match &quot;{searchQuery}&quot; in {category}.
            </p>
          ) : (
            filtered.map((part) => (
              <article
                key={part.slug}
                className={`part-card${part.slug === selectedPart.slug ? " selected" : ""}`}
                onClick={() => handleSelectPart(part)}
              >
                <div className="part-head">
                  <h2 className="part-title">{part.title}</h2>
                </div>
                <div className="part-std">
                  {part.standard} · {part.material} · rev {part.revision}
                </div>
                <p className="part-summary">{part.summary}</p>
                <div className="badge-row">
                  {part.ports.map((port) => (
                    <span key={port} className="port-badge">
                      {port}
                    </span>
                  ))}
                  {part.sealId ? (
                    <Link
                      className="seal-link"
                      href={`/s/${encodeURIComponent(part.sealId)}`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      Seal ✓
                    </Link>
                  ) : null}
                </div>
              </article>
            ))
          )}
        </div>

        <aside className="workbench" aria-label="Live Parametric Remix Workbench">
          <div className="wb-header">
            <div>
              <h2 className="wb-title">{selectedPart.title}</h2>
              <div className="wb-sub">
                {selectedPart.standard} · {selectedPart.material}
              </div>
            </div>
            <span className="meta-pill">{tweakStatusText(tweakState)}</span>
          </div>

          <div className="canvas-frame" data-tweak-phase={tweakState.phase}>
            <canvas
              ref={canvasRef}
              className="remix-canvas"
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              aria-label="Parametric 2D drafting preview"
            />
          </div>

          <div className="slider-grid">
            <label className="slider-field">
              <span className="slider-label">
                <span>Module</span>
                <strong>{params.module.toFixed(2)} mm</strong>
              </span>
              <input
                type="range"
                min={PARAM_LIMITS.module.min}
                max={PARAM_LIMITS.module.max}
                step={PARAM_LIMITS.module.step}
                value={params.module}
                onChange={(event) => handleParamChange("module", Number(event.target.value))}
              />
            </label>
            <label className="slider-field">
              <span className="slider-label">
                <span>Teeth</span>
                <strong>{params.teeth}</strong>
              </span>
              <input
                type="range"
                min={PARAM_LIMITS.teeth.min}
                max={PARAM_LIMITS.teeth.max}
                step={PARAM_LIMITS.teeth.step}
                value={params.teeth}
                onChange={(event) => handleParamChange("teeth", Number(event.target.value))}
              />
            </label>
            <label className="slider-field">
              <span className="slider-label">
                <span>Bore diameter</span>
                <strong>{params.boreMm.toFixed(1)} mm</strong>
              </span>
              <input
                type="range"
                min={PARAM_LIMITS.boreMm.min}
                max={PARAM_LIMITS.boreMm.max}
                step={PARAM_LIMITS.boreMm.step}
                value={params.boreMm}
                onChange={(event) => handleParamChange("boreMm", Number(event.target.value))}
              />
            </label>
            <label className="slider-field">
              <span className="slider-label">
                <span>Face width</span>
                <strong>{params.thicknessMm.toFixed(1)} mm</strong>
              </span>
              <input
                type="range"
                min={PARAM_LIMITS.thicknessMm.min}
                max={PARAM_LIMITS.thicknessMm.max}
                step={PARAM_LIMITS.thicknessMm.step}
                value={params.thicknessMm}
                onChange={(event) => handleParamChange("thicknessMm", Number(event.target.value))}
              />
            </label>
          </div>

          <div className="metrics-grid">
            <div className="metric-box">
              <div className="metric-k">PCD</div>
              <div className="metric-v">{metrics.pitchDiameterMm.toFixed(1)} mm</div>
            </div>
            <div className="metric-box">
              <div className="metric-k">OD</div>
              <div className="metric-v">{metrics.outerDiameterMm.toFixed(1)} mm</div>
            </div>
            <div className="metric-box">
              <div className="metric-k">Wall</div>
              <div className="metric-v">{metrics.wallThicknessMm.toFixed(2)} mm</div>
            </div>
            <div className="metric-box">
              <div className="metric-k">Mass</div>
              <div className="metric-v">{metrics.massGrams.toFixed(1)} g</div>
            </div>
          </div>

          <ul className="checks-list">
            {metrics.checks.map((check) => (
              <li key={check.code} className={`check-item check-${check.severity}`}>
                {check.code} · {check.message}
              </li>
            ))}
          </ul>

          <details className="tech-details">
            <summary>Technical details</summary>
            <div className="wb-sub">
              Slug: {selectedPart.slug} · Renderer: {engineMode}
            </div>
          </details>

          <div className="action-row">
            <button type="button" className="btn" onClick={() => handleExport("dxf")}>
              DXF
            </button>
            <button type="button" className="btn" onClick={() => handleExport("step")}>
              STEP
            </button>
            <button type="button" className="btn" onClick={() => handleExport("bom")}>
              BOM CSV
            </button>
            <button type="button" className="btn" onClick={() => handleExport("pack")}>
              Download Pack
            </button>
            <button type="button" className="btn" onClick={handleCopyShareLink}>
              {copiedLink ? "Copied Link ✓" : "Copy Shareable Link"}
            </button>
            <a
              className="btn btn-primary"
              href={buildStudioDeepLink(selectedPart, params)}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open in Archee Studio
            </a>
          </div>
          {copyStatus ? (
            <div className="wb-sub" style={{ marginTop: 8 }}>
              {copyStatus}
            </div>
          ) : null}
        </aside>
      </div>
    </>
  );
}
