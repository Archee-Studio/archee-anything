import { createHash } from "node:crypto";
import { readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { extname, join, relative } from "node:path";

const DIST_DIR = join(process.cwd(), "dist");

function contentTypeFor(filePath) {
  const ext = extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js" || ext === ".mjs") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".woff2") return "font/woff2";
  if (ext === ".wasm") return "application/wasm";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "application/octet-stream";
}

function cacheControlFor(relPath) {
  if (relPath.startsWith("_next/static/")) {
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
  const allFiles = await walkFiles(DIST_DIR);
  const objects = [];
  let htmlRoutes = 0;
  for (const fullPath of allFiles) {
    if (fullPath.endsWith(".map")) {
      await unlink(fullPath);
      continue;
    }
    const relPath = relative(DIST_DIR, fullPath).replaceAll("\\", "/");
    if (relPath === "manifest.r2.json") continue;
    if (relPath.endsWith(".html")) htmlRoutes += 1;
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
    routesPrerendered: htmlRoutes,
    objectCount: objects.length,
    objects,
  };

  await writeFile(
    join(DIST_DIR, "manifest.r2.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
  console.log(
    `r2-manifest: indexed ${manifest.routesPrerendered} HTML routes and ${manifest.objectCount} entries`,
  );
}

await main();
