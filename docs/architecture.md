# Architecture

Anything is a static-exported Next.js App Router + React 19 open mechanical registry powered by Bun and backed by `/v1/anything` with a deterministic local fallback when offline.

## Routes

- `/` and `/explore` (alias `/browse`): public design gallery filterable by machine type, part kind, verification tier, source format, and query.
- `/users` (alias `/creators`): creator directory with aggregate repository, star, install, and proof counts.
- `/@owner` and `/@owner/starred`: creator profiles and repositories (served via SPA fallback + `ClientAppRouter`).
- `/@owner/slug` (`/{2d,code,bom,revisions}`): repository detail view with section tabs (Overview, 2D, file-first Code `.arcl`, BOM & Deps, Revisions), owner avatar, GitHub sync link, inline issue reporting via `submitReport`, and private fork action (served via SPA fallback + `ClientAppRouter`).
- `/share` (alias `/new`): local `.arcl` draft editor with license and visibility selectors and CLI command builder.
- `/sync` (alias `/github`): GitHub repository preview and `.arcl` bundle sync. Access tokens stay strictly in memory, reject control characters or internal whitespace, use `referrerPolicy: "no-referrer"`, and are redacted from error messages.
- `/parts` and `/parts/[slug]`: parametric workbench for adapting catalog parts (`src/lib/geometry-seam.ts` + DXF, AP242 STEP, and BOM exports).
- `/s` and `/s/[sealId]`: Ed25519 Seal verification against `/.well-known/archee-seal-keys.json`.

## Static export & R2 manifest

`next.config.ts` sets `output: "export"`, `distDir: "dist"`, and `trailingSlash: true` for Cloudflare Workers Static Assets (`wrangler.jsonc`). After `next build`, `scripts/r2-manifest.mjs` writes `dist/manifest.r2.json` with content types, cache headers, and SHA-256 hashes.

## Rendering tradeoffs

The 3D preview uses a pure Canvas 2D software renderer instead of WebGL or WASM B-Rep so pages load immediately with zero runtime dependencies, including in headless environments without GPU context. Shading is simplified compared with a full B-Rep kernel.

## Honesty rule

Stored repository source files, previews, and exports are only shown when backed by stored repository content. Generated previews are never presented as stored files.
