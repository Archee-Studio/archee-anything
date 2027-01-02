<img alt="GitHub for mechanical engineers. The 1949 NACA Ames supersonic wind tunnel axial compressor dissolving from white wireframe into solid emerald steel." src=".github/assets/banner.png">

## Why does every shop redesign the same flange?

```sh
bun install && bun run dev
```

Set `NEXT_PUBLIC_API_BASE` (or `VITE_API_BASE`) to point at your own API; by default both dev and production talk to `https://api.archee.studio` and fall back locally when offline. Built with Next.js App Router (static export to `./dist`), React 19, TypeScript, and Bun.

Open `/parts`, pick the ISO 53 spur gear, change the bore to match your shaft, and export STEP or DXF. Open `/sync` to pull `.arcl` files from a GitHub repository.

Repository source files, previews, and exports are not shown until backed by stored repository content. The 3D preview uses a lightweight Canvas 2D software renderer rather than a full B-Rep kernel.

## Good hardware gets rebuilt from scratch every Tuesday.

Software engineers stopped rewriting HTTP parsers decades ago. They put working code on a shelf with a version number, a license, and the checks that prove it works. The next person pulls it down, changes one line, and ships the thing they actually wanted to build.

Mechanical work never got that shelf. A tested gearbox lives in a locked vendor file on someone's laptop. When the engineer leaves or the shop changes shafts, the next team starts over from a blank screen and makes the same mistakes twice.

Anything is our shelf for real machines. Browse public designs by machine type and part kind, inspect `.arcl` source next to 2D drawings, 3D previews, BOMs, and mating ports, verify signed Seals, or sync your own repository straight from GitHub.

When a pump works in one town, the next town should be able to clone it, change the bore, and build it.

<sub>Photo: [NASA / NACA Ames Research Center (ARC-1949-A-14376)](https://images.nasa.gov/details/ARC-1949-A-14376)</sub>
