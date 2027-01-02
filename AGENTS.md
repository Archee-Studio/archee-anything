# Anything

Open mechanical registry built with Next.js App Router (static export to `./dist`), React 19, TypeScript, and Bun. `src/app/*` prerenders static routes (`/`, `/explore`, `/browse`, `/users`, `/creators`, `/share`, `/new`, `/sync`, `/github`, `/parts`, `/parts/[slug]`, `/s`, `/s/[sealId]`) and `ClientAppRouter` handles client-side SPA fallback routes (`/@owner`, `/@owner/starred`, `/@owner/slug/{2d,code,bom,revisions}`).

## Work

- Local check: `just check` (or `bun run lint && bun run typecheck && bun test && bun run build`).
- Formatting check: `bun run format:check`.
- GitHub runs CI after merge on `main`, and on pull requests only for external forks or when labeled `run-ci`.

## House Rules

- No comments in code.
- Versions have three numbers. `VERSION` and `package.json` must match.
- Real industrial hardware only in docs, tests and examples: gears, flanges, housings, compressors. No toys.
- Before adding a module or helper, prove an existing one cannot hold it.
- Unrun checks report `not run`, never `pass`.
- Keep internal names, local paths, and credentials out of this repository.

## Map of `src`

| Module       | Job                                                            |
| ------------ | -------------------------------------------------------------- |
| `app`        | Next.js App Router layout, global styles, metadata, and routes |
| `components` | React client components, registry context provider, view tests |
| `lib`        | part maths, 3D/2D previews, `.arcl`, GitHub sync, env, exports |
| `data`       | fallback catalog and seal records                              |
| `types`      | catalog part and parameter shapes                              |

## Map of `src/lib`

| Module              | Job                                                  |
| ------------------- | ---------------------------------------------------- |
| `env`               | validated `NEXT_PUBLIC_*` / `VITE_*` config & tokens |
| `routes`            | address and query string parser + URL builders       |
| `explore`           | explore entry mapping, facet counts, and filtering   |
| `catalog`           | filters and finds parts                              |
| `taxonomy`          | machine types and part kinds read from a design      |
| `commons-api`       | live `/v1/anything` client with offline fallback     |
| `github-sync`       | GitHub `.arcl` source fetch, publish and connections |
| `users`             | multi-user profile directory, search, and stats      |
| `arcl`              | `.arcl` source generator, tokenizer, highlighter     |
| `buildflow`         | detects registered `.arcl` build flow preview        |
| `preview3d`         | interactive 3D Canvas viewer and card SVG thumbs     |
| `configurator-link` | encode and decode shareable part parameter URLs      |
| `parametric`        | parameter limits, gear outline and metrics           |
| `geometry.worker`   | builds part geometry off the page thread             |
| `geometry-seam`     | the part preview viewport                            |
| `exporters`         | DXF, AP242 B-Rep STEP, BOM download and Studio       |
| `upload-client`     | presigned upload of a drawing                        |
| `seal`              | verifies a signed seal record                        |
| `qr`                | QR code matrix encoder and SVG drawing               |
| `tweak-physics`     | snap and rollback while dragging a parameter         |
| `jsonld`, `html`    | escaped structured data and markup                   |
| `analytics`         | visit counting beacon                                |

## Map of `src/components`

| Component              | Job                                                 |
| ---------------------- | --------------------------------------------------- |
| `RegistryProvider`     | shared live registry fetch state across routes      |
| `SiteHeader`           | top navigation bar with active-route & theme toggle |
| `ThemeToggle`          | persisted light/dark theme switcher                 |
| `OwnerAvatar`          | deterministic initials avatar for creator handles   |
| `Icons`                | shared inline SVG icons (repo, code, issue, PR)     |
| `AnalyticsBeacon`      | mounts Cloudflare beacon after hydration            |
| `ClientAppRouter`      | SPA fallback router for `/@owner` and aliases       |
| `ExploreView`          | public design gallery with facets and search        |
| `UsersView`            | creator directory (`/users`)                        |
| `ProfileView`          | creator profile and repo grid (`/@owner`)           |
| `ShareView`            | `.arcl` draft editor and CLI command builder        |
| `SyncView`             | GitHub repository preview, sync and connections     |
| `RepoView`             | repo tabs, file-first `.arcl`, fork, issue report   |
| `CatalogWorkbenchView` | part cards and live parametric canvas workbench     |
| `SealView`             | Ed25519 QR seal verification result                 |
| `ArclCodeBlock`        | React JSX syntax-highlighted `.arcl` viewer         |
| `PartThumbSvg`         | React SVG part thumbnail                            |
| `QrCodeSvg`            | React SVG QR code renderer                          |

## Docs

- [Architecture](docs/architecture.md)
- A page says only what the code does.
