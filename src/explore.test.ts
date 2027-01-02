import { describe, expect, test } from "bun:test";

import { buildArclInputFromPart, generateArclSource, renderArclCodeHtml } from "./lib/arcl";
import { resolveBuildFlow } from "./lib/buildflow";
import { CATALOG_PARTS } from "./lib/catalog";
import { computeParametricMetrics } from "./lib/parametric";
import { machineTypeOf } from "./lib/taxonomy";
import { renderPartThumbSvg } from "./lib/preview3d";
import { parseRoute, repoTabPath } from "./lib/routes";
import { listAllCommonsRepos } from "./lib/commons-api";
import { buildCreatorDirectory, findCreatorByHandle } from "./lib/users";
import {
  buildExploreEntries,
  buildLiveExploreEntries,
  filterExploreEntries,
  initialExploreState,
} from "./views/explore";
import { filterCreators } from "./views/users";

describe("Explore hub, multi-user profiles, and .arcl preview", () => {
  test("parses multi-user and repo sub-routes cleanly", () => {
    expect(parseRoute("/users")).toEqual({ kind: "users" });
    expect(parseRoute("/share")).toEqual({ kind: "share" });
    expect(parseRoute("/@nhankun")).toEqual({ kind: "profile", owner: "nhankun", tab: "repos" });
    expect(parseRoute("/@nhankun/starred")).toEqual({
      kind: "profile",
      owner: "nhankun",
      tab: "starred",
    });
    expect(parseRoute("/@archee/iso-spur-gear-m2-z24/2d")).toEqual({
      kind: "repo",
      owner: "archee",
      slug: "iso-spur-gear-m2-z24",
      tab: "2d",
    });
    expect(parseRoute("/@archee/iso-spur-gear-m2-z24/bom")).toEqual({
      kind: "repo",
      owner: "archee",
      slug: "iso-spur-gear-m2-z24",
      tab: "specs",
    });
    expect(parseRoute("/@archee/iso-spur-gear-m2-z24/revisions")).toEqual({
      kind: "repo",
      owner: "archee",
      slug: "iso-spur-gear-m2-z24",
      tab: "revisions",
    });
    expect(repoTabPath("archee", "iso-spur-gear-m2-z24", "specs")).toBe(
      "/@archee/iso-spur-gear-m2-z24/bom",
    );
  });

  test("groups repositories into multi-user profiles with aggregate stats", () => {
    const entries = buildExploreEntries(CATALOG_PARTS, []);
    const directory = buildCreatorDirectory(entries);
    expect(directory.length).toBeGreaterThanOrEqual(2);
    const totalRepos = directory.reduce((sum, p) => sum + p.repos.length, 0);
    expect(totalRepos).toBe(entries.length);

    const matched = filterCreators(directory, directory[0]?.handle ?? "");
    expect(matched.length).toBeGreaterThanOrEqual(1);
    expect(findCreatorByHandle(directory, directory[0]?.handle ?? "")?.handle).toBe(
      directory[0]?.handle,
    );
  });

  test("builds and filters explore entries by tier, format, parts, and query", () => {
    const entries = buildExploreEntries(CATALOG_PARTS, [
      {
        owner: "nhankun",
        slug: "iso-spur-gear-m2-z24",
        title: "ISO 53 Involute Spur Gear",
        summary: "Test gear from registry",
        tags: ["gears", "ISO"],
        installs: 42,
        updated_at: "2026-12-27T00:00:00Z",
        license: "MIT",
        visibility: "public",
        verification_tier: "built",
        source_format: "arc",
        stars: 9,
        ports: ["shaft:12H7/k6"],
        envelope_mm: null,
      },
    ]);

    const liveGear = entries.find((e) => e.slug === "iso-spur-gear-m2-z24");
    expect(liveGear?.owner).toBe("nhankun");
    expect(liveGear?.verificationTier).toBe("built");
    expect(liveGear?.stars).toBe(9);

    const builtOnly = filterExploreEntries(entries, {
      ...initialExploreState("spur"),
      partKind: "gears",
      tier: "built",
      format: "arc",
    });
    expect(builtOnly.length).toBeGreaterThanOrEqual(1);
    expect(builtOnly.every((e) => e.verificationTier === "built")).toBe(true);

    const dwgOnly = filterExploreEntries(entries, {
      ...initialExploreState(),
      format: "dwg",
    });
    expect(dwgOnly).toEqual([]);
  });

  test("keeps repositories with the same slug under their own owners", () => {
    const card = {
      owner: "alice",
      slug: "design",
      title: "Turbine",
      summary: "Design",
      tags: ["engine"],
      installs: 0,
      updated_at: "2026-01-01",
      license: "MIT",
      visibility: "public",
      verification_tier: "arc",
      source_format: "arc",
      stars: 0,
      ports: [],
      envelope_mm: null,
    };
    const entries = buildLiveExploreEntries([card, { ...card, owner: "bob" }]);
    expect(entries.map((entry) => entry.owner)).toEqual(["alice", "bob"]);
    expect(
      filterExploreEntries(entries, initialExploreState("bob design")).map((entry) => entry.owner),
    ).toEqual(["bob"]);
  });

  test("sorts by machine type, keeps the old address and loads every page", async () => {
    expect(parseRoute("/explore?q=pump")).toEqual({ kind: "explore", query: "pump" });
    expect(parseRoute("/browse")).toEqual({ kind: "explore" });

    const card = (index: number) => ({
      owner: "alice",
      slug: `turbopump-${index}`,
      title: "Turbopump impeller",
      summary: "Liquid oxygen stage",
      tags: [],
      installs: 0,
      updated_at: `2026-01-01T00:00:0${index % 10}Z`,
      license: "MIT",
      visibility: "public",
      verification_tier: "arc",
      source_format: "arc",
      stars: 0,
      ports: [],
      envelope_mm: null,
    });
    const offsets: string[] = [];
    const result = await listAllCommonsRepos({
      apiBase: "https://api.example.test",
      fetcher: async (input) => {
        const offset =
          new URL(input instanceof Request ? input.url : input).searchParams.get("offset") ?? "";
        offsets.push(offset);
        const size = offset === "0" ? 100 : 1;
        return Response.json(Array.from({ length: size }, (_, i) => card(Number(offset) + i)));
      },
    });
    expect(offsets).toEqual(["0", "100"]);
    expect(result.cards).toHaveLength(101);

    const [entry] = buildLiveExploreEntries(result.cards);
    expect(entry?.machineType).toBe("turbomachinery");
    expect(entry?.partKinds).toContain("blades");
  });

  test("names the machine from the title before the tags", () => {
    expect(machineTypeOf("Six-axis welding robot", "reducer joints")).toBe("robotics");
    expect(machineTypeOf("Liquid oxygen turbopump", "rocket engine")).toBe("turbomachinery");
    expect(machineTypeOf("Main drive", "tunnel gearbox")).toBe("drives");
    expect(machineTypeOf("Engineering notes", "")).toBe("other");
  });

  test("generates and syntax-highlights .arcl source and renders escaped SVG thumbnails", () => {
    const part = CATALOG_PARTS[0];
    expect(part).toBeDefined();
    if (!part) return;

    const metrics = computeParametricMetrics(part.defaults);
    const source = generateArclSource(buildArclInputFromPart(part, part.defaults, metrics));
    expect(source).toContain('record "archee/');
    expect(source).toContain("param module_mm");
    expect(source).toContain("export dxf, step, bom");

    const highlighted = renderArclCodeHtml(source);
    expect(highlighted).toContain('class="tok-kw"');
    expect(highlighted).toContain('class="tok-str"');
    expect(highlighted).toContain('class="tok-num"');

    const svg = renderPartThumbSvg(part);
    expect(svg).toContain("<svg");
    expect(svg).toContain("<path");
    expect(svg).toContain("</svg>");
  });

  test("resolves passing vs not_configured build flow preview cards", () => {
    const part = CATALOG_PARTS[0];
    expect(part).toBeDefined();
    if (!part) return;

    const passing = resolveBuildFlow("archee", part.slug, part, null, null);
    expect(passing.status).toBe("passing");
    expect(passing.artifacts.every((a) => a.available)).toBe(true);

    const rawOnly = resolveBuildFlow(
      "guest",
      "raw-dxf-upload",
      { ...part, sealId: undefined },
      {
        owner: "guest",
        slug: "raw-dxf-upload",
        title: "Raw DXF Upload",
        summary: "No build flow yet",
        tags: [],
        installs: 0,
        updated_at: "2026-12-27T00:00:00Z",
        license: "MIT",
        visibility: "public",
        verification_tier: "drawing",
        source_format: "dxf",
        stars: 0,
        ports: [],
        envelope_mm: null,
      },
      null,
    );
    expect(rawOnly.status).toBe("not_configured");
    expect(rawOnly.snippet).toContain(".archee/workflows/build.md");
    expect(rawOnly.artifacts.every((a) => !a.available)).toBe(true);
  });
});
