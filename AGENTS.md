# Anything

Open mechanical registry built with plain DOM and TypeScript. `main` mounts `app`, which routes `/` and `/explore` (alias `/browse`) to the design gallery, `/users` to the creator directory, `/@owner` to profiles, `/@owner/slug` (`/{2d,code,bom,revisions}`) to repository detail views, `/share` to the `.arcl` draft previewer, `/sync` to GitHub `.arcl` sync, `/parts` to the parametric workbench, and `/s/*` to Seal verification.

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

| Module  | Job                                           |
| ------- | --------------------------------------------- |
| `main`  | mounts the app and starts visit counting      |
| `app`   | mounts the site and switches views by address |
| `lib`   | part maths, 3D/2D previews, `.arcl`, exports  |
| `views` | one screen per address                        |
| `data`  | fallback catalog and seal records             |
| `types` | catalog part and parameter shapes             |

## Map of `src/lib`

| Module              | Job                                                  |
| ------------------- | ---------------------------------------------------- |
| `routes`            | address and query string to view                     |
| `catalog`           | filters and finds parts                              |
| `taxonomy`          | machine types and part kinds read from a design      |
| `commons-api`       | live `/v1/anything` client with offline fallback     |
| `github-sync`       | GitHub `.arcl` source fetch, publish and connections |
| `users`             | multi-user profile directory and stats grouping      |
| `arcl`              | `.arcl` source generator and syntax highlighter      |
| `buildflow`         | detects registered `.arcl` build flow preview        |
| `preview3d`         | interactive 3D Canvas viewer and card SVG thumbs     |
| `configurator-link` | encode and decode shareable part parameter URLs      |
| `parametric`        | parameter limits, gear outline and metrics           |
| `geometry.worker`   | builds part geometry off the page thread             |
| `geometry-seam`     | the part preview viewport                            |
| `exporters`         | DXF, AP242 B-Rep STEP, BOM download and Studio       |
| `upload-client`     | presigned upload of a drawing                        |
| `seal`              | verifies a signed seal record                        |
| `qr`                | QR code drawing                                      |
| `tweak-physics`     | snap and rollback while dragging a parameter         |
| `jsonld`, `html`    | escaped structured data and markup                   |
| `analytics`         | visit counting beacon                                |

## Map of `src/views`

| Module    | Job                                             |
| --------- | ----------------------------------------------- |
| `explore` | every public design, by machine type and part   |
| `users`   | creator directory (`/users`)                    |
| `profile` | user profile and repo grid (`/@owner`)          |
| `share`   | `.arcl` draft editor and CLI command builder    |
| `sync`    | GitHub repository preview, sync and connections |
| `repo`    | `/@owner/slug/{,2d,code,bom,revisions}` views   |
| `catalog` | part cards and parameter workbench              |
| `seal`    | seal check result                               |

## Docs

- [Architecture](docs/architecture.md)
- A page says only what the code does.
