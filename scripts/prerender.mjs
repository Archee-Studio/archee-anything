import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { extname, join, relative } from "node:path";

import { buildPartJsonLd, buildSealJsonLd, escapeJsonLd } from "../src/lib/jsonld";

const DIST_DIR = join(process.cwd(), "dist");
const CATALOG_PATH = join(process.cwd(), "src/data/catalog.json");
const SEALS_PATH = join(process.cwd(), "src/data/seals.json");

function escapeHtmlAttr(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function injectHeadMetadata(template, title, description, canonicalUrl, jsonLd) {
  const safeTitle = escapeHtmlAttr(title);
  const safeDesc = escapeHtmlAttr(description);
  const safeCanon = escapeHtmlAttr(canonicalUrl);
  const ldScript = `<script type="application/ld+json">${escapeJsonLd(jsonLd)}</script>`;

  return template
    .replace(/<title>[^<]*<\/title>/, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
      `<meta name="description" content="${safeDesc}" />`,
    )
    .replace(/<link\s+rel="canonical"[^>]*>/, `<link rel="canonical" href="${safeCanon}" />`)
    .replace("</head>", `    ${ldScript}\n  </head>`);
}

function contentTypeFor(filePath) {
  const ext = extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js" || ext === ".mjs") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".woff2") return "font/woff2";
  if (ext === ".wasm") return "application/wasm";
  return "application/octet-stream";
}

function cacheControlFor(relPath) {
  if (relPath.startsWith("assets/")) {
    return "public, max-age=31536000, immutable";
  }
  return "public, max-age=300";
}

async function walkFiles(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walkFiles(full)));
    } else {
      out.push(full);
    }
  }
  return out.sort((a, b) => a.localeCompare(b));
}

async function main() {
  const template = await readFile(join(DIST_DIR, "index.html"), "utf8");
  const catalog = JSON.parse(await readFile(CATALOG_PATH, "utf8"));
  const seals = JSON.parse(await readFile(SEALS_PATH, "utf8"));

  const rootJsonLd = {
    "@context": "https://schema.org",
    "@type": "DataCatalog",
    name: "Archee Anything Mechanical Part Registry",
    url: "https://anything.archee.studio/",
    dataset: catalog.map((part) => ({
      "@type": "Dataset",
      name: part.title,
      identifier: part.slug,
      url: `https://anything.archee.studio/parts/${part.slug}`,
    })),
  };

  const rootHtml = injectHeadMetadata(
    template,
    "Archee Anything · Open Mechanical Registry",
    "Browse verified .arcl mechanical designs, interactive 3D previews, 2D engineering drawings, BOMs, and Ed25519 seals.",
    "https://anything.archee.studio/",
    rootJsonLd,
  );
  await writeFile(join(DIST_DIR, "index.html"), rootHtml, "utf8");

  const portalRoutes = [
    {
      path: "explore",
      title: "Explore Mechanical Designs · Archee Anything",
      description: "Explore open .arcl parts, assemblies, 3D previews, 2D drawings, and BOMs.",
    },
    {
      path: "users",
      title: "Engineers & Contributors · Archee Anything",
      description: "Browse creators publishing verified .arcl mechanical repositories.",
    },
    {
      path: "share",
      title: "Share a Mechanical Design · Archee Anything",
      description: "Draft and preview .arcl source code and build CLI publish commands.",
    },
    {
      path: "sync",
      title: "Sync GitHub Repositories · Archee Anything",
      description:
        "Connect a GitHub repository and sync its .arcl design sources into Archee Anything.",
    },
    {
      path: "parts",
      title: "Parametric Workbench · Archee Anything",
      description: "Port-typed ISO/DIN mechanical components with live browser parametric remix.",
    },
  ];

  for (const route of portalRoutes) {
    const routeDir = join(DIST_DIR, ...route.path.split("/"));
    await mkdir(routeDir, { recursive: true });
    const html = injectHeadMetadata(
      template,
      route.title,
      route.description,
      `https://anything.archee.studio/${route.path}`,
      rootJsonLd,
    );
    await writeFile(join(routeDir, "index.html"), html, "utf8");
  }

  for (const part of catalog) {
    const partDir = join(DIST_DIR, "parts", part.slug);
    await mkdir(partDir, { recursive: true });
    const html = injectHeadMetadata(
      template,
      `${part.title} · Anything by Archee`,
      `${part.standard} ${part.material} — ${part.summary}`,
      `https://anything.archee.studio/parts/${part.slug}`,
      buildPartJsonLd(part),
    );
    await writeFile(join(partDir, "index.html"), html, "utf8");
  }

  for (const seal of seals) {
    const sealDir = join(DIST_DIR, "s", seal.sealId);
    await mkdir(sealDir, { recursive: true });
    const html = injectHeadMetadata(
      template,
      `Seal ${seal.sealId} · ${seal.partTitle} · Anything`,
      `Ed25519 Merkle verification certificate for ${seal.partTitle} rev ${seal.revision}.`,
      `https://anything.archee.studio/s/${seal.sealId}`,
      buildSealJsonLd(seal),
    );
    await writeFile(join(sealDir, "index.html"), html, "utf8");
  }

  const allFiles = await walkFiles(DIST_DIR);
  const objects = [];
  for (const fullPath of allFiles) {
    if (fullPath.endsWith(".map")) {
      await unlink(fullPath);
      continue;
    }
    const relPath = relative(DIST_DIR, fullPath).replaceAll("\\", "/");
    if (relPath === "manifest.r2.json") continue;
    const raw = await readFile(fullPath);
    const sha256 = createHash("sha256").update(raw).digest("hex");
    objects.push({
      key: relPath,
      contentType: contentTypeFor(relPath),
      cacheControl: cacheControlFor(relPath),
      sizeBytes: raw.byteLength,
      sha256,
    });
  }

  const manifest = {
    bucket: "archee-anything",
    generatedAt: new Date().toISOString(),
    routesPrerendered: 1 + portalRoutes.length + catalog.length + seals.length,
    objectCount: objects.length,
    objects,
  };

  await writeFile(
    join(DIST_DIR, "manifest.r2.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
  console.log(
    `prerender: emitted ${manifest.routesPrerendered} HTML routes and ${manifest.objectCount} R2 manifest entries`,
  );
}

await main();
