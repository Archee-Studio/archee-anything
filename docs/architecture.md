# Architecture

Anything is a plain-DOM open mechanical registry backed by `/v1/anything` with a deterministic local fallback when offline.

## Routes

- `/` and `/explore` (alias `/browse`): public design gallery filterable by machine type, part kind, verification tier, source format, and query.
- `/users`: creator directory with aggregate repository, star, install, and proof counts.
- `/@owner` and `/@owner/starred`: creator profiles and repositories.
- `/@owner/slug`: interactive Canvas 2D extruded 3D preview (`src/lib/preview3d.ts`) with live parameter sliders.
- `/@owner/slug/2d`: 2D engineering drawing viewport (`src/lib/geometry-seam.ts`) with DXF, AP242 STEP, and BOM exports.
- `/@owner/slug/code`: syntax-highlighted `.arcl` source viewer (`src/lib/arcl.ts`) with copy and download.
- `/@owner/slug/bom`: BOM table, mating ports, verification checks, `Arc.toml` dependency snippet, and issue reporting.
- `/@owner/slug/revisions`: revision history, Ed25519 Seal link, and clone snippet.
- `/share` (alias `/new`): local `.arcl` draft editor with license and visibility selectors and CLI command builder.
- `/sync` (alias `/github`): GitHub repository preview and `.arcl` bundle sync.
- `/parts`: parametric workbench for adapting catalog parts.
- `/s/*`: Ed25519 Seal verification against `/.well-known/archee-seal-keys.json`.

## Build-flow preview cards

`src/lib/buildflow.ts` renders a preview card on each repository page:

- Registered flows (`built`, `arc`, `source_format = "arc"`, or non-empty `verify_summary`) display status, generated artifact chips, and links to 2D and `.arcl` views.
- Unconfigured repositories show a dashed setup card with a copyable `.archee/workflows/build.md` snippet.

## Rendering tradeoffs

The 3D preview uses a pure Canvas 2D software renderer instead of WebGL or WASM B-Rep so pages load immediately with zero runtime dependencies, including in headless environments without GPU context. Shading is simplified compared with a full B-Rep kernel.

## Honesty rule

Stored repository source files, previews, and exports are only shown when backed by stored repository content. Generated previews are never presented as stored files.
