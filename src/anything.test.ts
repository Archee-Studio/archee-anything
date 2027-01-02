import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { SealVerificationSheet } from "./components/SealView";
import { CATALOG_PARTS, categoryCounts, filterCatalog, findPartBySlug } from "./lib/catalog";
import { buildStudioDeepLink, generateBomCsv, generateDxf, generateStep } from "./lib/exporters";
import { buildPartJsonLd, buildSealJsonLd, escapeJsonLd } from "./lib/jsonld";
import { computeParametricMetrics, normalizeParams } from "./lib/parametric";
import { encodeQrMatrix, renderQrSvg } from "./lib/qr";
import { parseRoute } from "./lib/routes";
import { BUNDLED_KEY_REGISTRY, SEAL_RECORDS, verifySealById, verifySealRecord } from "./lib/seal";
import { uploadAnythingFile, validateClientUploadFile } from "./lib/upload-client";

describe("catalog search and category filter", () => {
  test("covers all five mechanical categories", () => {
    const counts = categoryCounts(CATALOG_PARTS);
    expect(counts.gears).toBeGreaterThan(0);
    expect(counts.bearings).toBeGreaterThan(0);
    expect(counts.brackets).toBeGreaterThan(0);
    expect(counts.fasteners).toBeGreaterThan(0);
    expect(counts.assemblies).toBeGreaterThan(0);

    const all = filterCatalog(CATALOG_PARTS, "", "all");
    expect(all.length).toBe(CATALOG_PARTS.length);
  });

  test("matches port signatures, standards, and category filters", () => {
    const byPort = filterCatalog(CATALOG_PARTS, "ISO9409-50", "all");
    expect(byPort.map((p) => p.slug)).toEqual(["planetary-stage-4to1"]);

    const gearsOnly = filterCatalog(CATALOG_PARTS, "ISO", "gears");
    expect(gearsOnly.every((p) => p.category === "gears")).toBe(true);
    expect(gearsOnly.length).toBeGreaterThan(0);

    const noMatch = filterCatalog(CATALOG_PARTS, "nonexistent-port-999", "all");
    expect(noMatch).toEqual([]);
  });
});

describe("live parametric remix math and exporters", () => {
  test("computes exact ISO spur gear dimensions, contour, and DFM pass state", () => {
    const params = normalizeParams({
      module: 2.0,
      teeth: 24,
      boreMm: 12.0,
      thicknessMm: 14.0,
    });
    const metrics = computeParametricMetrics(params);

    expect(metrics.pitchDiameterMm).toBe(48);
    expect(metrics.outerDiameterMm).toBe(52);
    expect(metrics.rootDiameterMm).toBe(43);
    expect(metrics.wallThicknessMm).toBe(15.5);
    expect(metrics.contour.length).toBe(24 * 6);
    expect(metrics.massGrams).toBeGreaterThan(100);
    expect(metrics.contactRatio).toBeGreaterThan(1.5);
    expect(metrics.valid).toBe(true);
    expect(metrics.checks.every((c) => c.severity === "pass")).toBe(true);
  });

  test("flags ARC_FIT_004, ARC_DFM_001, and ARC_DIM_011 refinement violations", () => {
    const invalid = computeParametricMetrics({
      module: 1.0,
      teeth: 14,
      boreMm: 12.0,
      thicknessMm: 10.0,
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.checks.some((c) => c.code === "ARC_FIT_004" && c.severity === "error")).toBe(
      true,
    );
    expect(invalid.checks.some((c) => c.code === "ARC_DFM_001" && c.severity === "error")).toBe(
      true,
    );
    expect(invalid.checks.some((c) => c.code === "ARC_DIM_011" && c.severity === "warn")).toBe(
      true,
    );
  });

  test("emits valid DXF, STEP, BOM CSV, and Archee Studio deep-link", () => {
    const part = findPartBySlug(CATALOG_PARTS, "iso-spur-gear-m2-z24");
    expect(part).toBeDefined();
    if (!part) return;

    const params = { module: 2.5, teeth: 20, boreMm: 14.0, thicknessMm: 16.0 };
    const metrics = computeParametricMetrics(params);

    const dxf = generateDxf(part, params, metrics);
    expect(dxf).toContain("SECTION");
    expect(dxf).toContain("LWPOLYLINE");
    expect(dxf).toContain("EOF");

    const step = generateStep(part, params, metrics);
    expect(step).toContain("'archee-anything'");
    expect(step).toContain("ISO-10303-21;");
    expect(step).toContain("END-ISO-10303-21;");
    expect(step).toContain("iso-spur-gear-m2-z24");
    expect(step).toContain("AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF");
    expect(step).toContain("MANIFOLD_SOLID_BREP");
    expect(step).toContain("CLOSED_SHELL");
    expect(step).toContain("CYLINDRICAL_SURFACE");
    expect(step).toContain("PLANE(");
    expect(step).toContain("DIMENSIONAL_SIZE");
    expect(step).toContain(`LENGTH_MEASURE(${metrics.outerDiameterMm.toFixed(4)})`);
    expect(step).toContain(`LENGTH_MEASURE(${params.boreMm.toFixed(4)})`);
    expect(step).toContain(`LENGTH_MEASURE(${params.thicknessMm.toFixed(4)})`);

    const dataStart = step.indexOf("DATA;");
    const dataEnd = step.indexOf("ENDSEC;", dataStart);
    const dataSection = step.slice(dataStart, dataEnd);
    const entityLines = dataSection.split("\n").filter((l) => l.startsWith("#"));
    const definedIds = new Set(entityLines.map((l) => l.split("=")[0]));
    for (const line of entityLines) {
      const rhs = line.slice(line.indexOf("=") + 1);
      for (const match of rhs.matchAll(/#\d+/g)) {
        expect(definedIds.has(match[0])).toBe(true);
      }
    }
    expect(entityLines.filter((l) => l.includes("=ADVANCED_FACE(")).length).toBe(6);
    expect(entityLines.filter((l) => l.includes("=EDGE_LOOP(")).length).toBe(8);
    expect(entityLines.filter((l) => l.includes("=VERTEX_POINT(")).length).toBe(8);
    const edgeUse = new Map<string, { t: number; f: number }>();
    for (const line of entityLines) {
      const oe = line.match(/=ORIENTED_EDGE\('',\*,\*,(#\d+),\.([TF])\.\)/);
      if (oe && oe[1] && oe[2]) {
        const cur = edgeUse.get(oe[1]) ?? { t: 0, f: 0 };
        if (oe[2] === "T") cur.t += 1;
        else cur.f += 1;
        edgeUse.set(oe[1], cur);
      }
    }
    expect(edgeUse.size).toBe(12);
    for (const counts of edgeUse.values()) {
      expect(counts).toEqual({ t: 1, f: 1 });
    }

    const bom = generateBomCsv(part, params, metrics);
    expect(bom).toContain("part_slug,title,standard,material");
    expect(bom).toContain("iso-spur-gear-m2-z24");
    expect(bom).toContain("seal-gear-m2z24-01");

    const studioUrl = buildStudioDeepLink(part, params);
    expect(studioUrl).toBe(
      "https://studio.archee.studio/new?part=iso-spur-gear-m2-z24&module=2.50&teeth=20&bore_mm=14.0&thickness_mm=16.0",
    );
  });
});

describe("JSON-LD escaping", () => {
  test("escapes script-closing tags and HTML metacharacters while staying valid JSON", () => {
    const payload = {
      name: "Bracket </script><script>alert(1)</script> & <!-- comment -->",
      note: "line\u2028sep\u2029end",
    };
    const escaped = escapeJsonLd(payload);
    expect(escaped).not.toContain("<");
    expect(escaped).not.toContain(">");
    expect(escaped).not.toContain("&");
    expect(escaped).not.toContain("\u2028");
    expect(escaped).not.toContain("\u2029");
    expect(escaped).toContain("\\u003c/script\\u003e");
    expect(JSON.parse(escaped)).toEqual(payload);

    const part = CATALOG_PARTS[0];
    const seal = SEAL_RECORDS[0];
    if (part) expect(buildPartJsonLd(part)["@type"]).toBe("TechArticle");
    if (seal) expect(buildSealJsonLd(seal)["@type"]).toBe("DigitalDocument");
  });
});

describe("Ed25519 QR Seal verification and view", () => {
  test("cryptographically verifies active current and superseded seals", async () => {
    const current = await verifySealById("seal-gear-m2z24-01", BUNDLED_KEY_REGISTRY);
    expect(current.status).toBe("verified");
    if (current.status === "verified") {
      expect(current.freshness).toEqual({ kind: "current", revision: 3 });
      expect(current.key.kid).toBe("archee-seal-2026-q4");
    }

    const superseded = await verifySealById("seal-gear-m2z24-00", BUNDLED_KEY_REGISTRY);
    expect(superseded.status).toBe("verified");
    if (superseded.status === "verified") {
      expect(superseded.freshness).toEqual({ kind: "superseded", revision: 1, latestRevision: 3 });
    }
  });

  test("rejects tampered Merkle roots, revoked keys, unknown keys, and missing seals", async () => {
    const validSeal = SEAL_RECORDS[0];
    expect(validSeal).toBeDefined();
    if (!validSeal) return;

    const tampered = await verifySealRecord(
      { ...validSeal, merkleRoot: "sha256:00000000000000000000000000000000" },
      BUNDLED_KEY_REGISTRY,
    );
    expect(tampered.status).toBe("invalid_signature");

    const revoked = await verifySealById("seal-bracket-legacy", BUNDLED_KEY_REGISTRY);
    expect(revoked.status).toBe("revoked");

    const unknownKey = await verifySealRecord(
      { ...validSeal, kid: "archee-seal-unknown" },
      BUNDLED_KEY_REGISTRY,
    );
    expect(unknownKey.status).toBe("unknown_key");

    const missing = await verifySealById("seal-does-not-exist", BUNDLED_KEY_REGISTRY);
    expect(missing.status).toBe("not_found");
  });

  test("renders print-ready QR SVG and Seal verification view HTML", async () => {
    const state = await verifySealById("seal-planet-4to1-01", BUNDLED_KEY_REGISTRY);
    expect(state.status).toBe("verified");

    const html = renderToStaticMarkup(createElement(SealVerificationSheet, { state }));
    expect(html).toContain('data-seal-status="verified"');
    expect(html).toContain("VERIFIED · Ed25519");
    expect(html).toContain("CURRENT · rev 2");
    expect(html).toContain("sha256:3c7d9e1a");
    expect(html).toContain('width="160" height="160"');
    expect(html).toContain("Print Title-Block QR");

    const qrMatrix = encodeQrMatrix("https://anything.archee.studio/s/seal-planet-4to1-01");
    expect(qrMatrix.size).toBe(29);
    const svg = renderQrSvg("https://anything.archee.studio/s/seal-planet-4to1-01", 160);
    expect(svg).toContain("<svg ");
    expect(svg).toContain('viewBox="0 0 33 33"');

    expect(parseRoute("/s/seal-planet-4to1-01")).toEqual({
      kind: "seal",
      sealId: "seal-planet-4to1-01",
    });
    expect(parseRoute("/parts/iso-spur-gear-m2-z24")).toEqual({
      kind: "catalog",
      partSlug: "iso-spur-gear-m2-z24",
    });
  });

  test("parseRoute handles malformed percent-encoding without throwing", () => {
    expect(parseRoute("/parts/100%")).toEqual({ kind: "catalog", partSlug: "100%" });
    expect(parseRoute("/s/%E0%A4%A")).toEqual({ kind: "seal", sealId: "%E0%A4%A" });
    expect(parseRoute("/@%ZZ")).toEqual({ kind: "profile", owner: "%ZZ", tab: "repos" });
    expect(parseRoute("/unknown/%ZZ")).toEqual({ kind: "explore" });
  });

  test("renderQrSvg escapes XML characters and encodeQrMatrix rejects oversized payloads", () => {
    const svg = renderQrSvg("https://anything.archee.studio/s/a?x=1&y=<2>");
    expect(svg).toContain(
      'aria-label="QR code for https://anything.archee.studio/s/a?x=1&amp;y=&lt;2&gt;"',
    );
    expect(() => encodeQrMatrix("x".repeat(107))).toThrow("exceeds 106 UTF-8 bytes");
  });

  test("upload validation rejects extensionless names, NaN size, unsafe upload URLs, and oversized presign", async () => {
    expect(validateClientUploadFile("pdf", 1024)).not.toBeNull();
    expect(validateClientUploadFile(".pdf", 1024)).not.toBeNull();
    expect(validateClientUploadFile("doc.pdf", Number.NaN)).not.toBeNull();
    expect(validateClientUploadFile("doc.pdf", Number.POSITIVE_INFINITY)).not.toBeNull();
    expect(validateClientUploadFile("doc.pdf", 1024)).toBeNull();

    const file = Object.assign(new Blob(["abc"], { type: "application/pdf" }), {
      name: "doc.pdf",
    });
    const policy = {
      ownerLabel: "LMS",
      sourceOrigin: "lms_courseware" as const,
      redistributable: false,
      takedownRequested: false,
    };
    const badUrlFetcher = async () =>
      new Response(
        JSON.stringify({
          upload_id: "u1",
          object_key: "k1",
          bucket: "b1",
          upload_url: "http://evil.example/upload",
          kind: "pdf",
          max_bytes: 100,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    await expect(
      uploadAnythingFile({
        apiBase: "https://api.archee.studio",
        file,
        visibility: "private",
        copyrightPolicy: policy,
        fetcher: badUrlFetcher,
      }),
    ).rejects.toThrow("Phản hồi presign không hợp lệ");

    const smallMaxFetcher = async () =>
      new Response(
        JSON.stringify({
          upload_id: "u1",
          object_key: "k1",
          bucket: "b1",
          upload_url: "https://s3.example.test/upload",
          kind: "pdf",
          max_bytes: 1,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    await expect(
      uploadAnythingFile({
        apiBase: "https://api.archee.studio",
        file,
        visibility: "private",
        copyrightPolicy: policy,
        fetcher: smallMaxFetcher,
      }),
    ).rejects.toThrow("Vượt giới hạn 1 byte");
  });
});
