import { describe, expect, test } from "bun:test";

import {
  applyConfiguratorQuery,
  decodeConfiguratorQuery,
  encodeConfiguratorUrl,
  hasConfiguratorQuery,
} from "./configurator-link";
import { parseRoute } from "./routes";

describe("configurator shareable URLs", () => {
  test("round-trips exact parametric values with and without origin", () => {
    const params = { module: 2.5, teeth: 28, boreMm: 15, thicknessMm: 18 };
    const relative = encodeConfiguratorUrl("iso-spur-gear-m2-z24", params);
    expect(relative).toBe("/parts/iso-spur-gear-m2-z24?m=2.5&z=28&bore=15&t=18");

    const full = encodeConfiguratorUrl(
      "iso-spur-gear-m2-z24",
      params,
      "https://anything.archee.studio/",
    );
    expect(full).toBe(
      "https://anything.archee.studio/parts/iso-spur-gear-m2-z24?m=2.5&z=28&bore=15&t=18",
    );

    const decoded = decodeConfiguratorQuery("?m=2.5&z=28&bore=15&t=18");
    expect(decoded).toEqual(params);
    expect(hasConfiguratorQuery("?m=2.5")).toBe(true);
    expect(hasConfiguratorQuery("?foo=bar")).toBe(false);
  });

  test("supports long parameter aliases, clamps limits, and ignores invalid values", () => {
    const decoded = decodeConfiguratorQuery("module=99&teeth=12.6&bore_mm=1&thickness_mm=NaN&x=1");
    expect(decoded).toEqual({
      module: 6,
      teeth: 13,
      boreMm: 4,
    });

    const defaults = { module: 2, teeth: 24, boreMm: 12, thicknessMm: 14 };
    const applied = applyConfiguratorQuery(defaults, "?m=-3&z=0&bore=20&t=oops");
    expect(applied).toEqual({
      module: 2,
      teeth: 24,
      boreMm: 20,
      thicknessMm: 14,
    });
  });

  test("parseRoute preserves configurator query on /parts routes", () => {
    expect(parseRoute("/parts/iso-spur-gear-m2-z24?m=2.5&z=28&bore=15&t=18")).toEqual({
      kind: "catalog",
      partSlug: "iso-spur-gear-m2-z24",
      query: "?m=2.5&z=28&bore=15&t=18",
    });
    expect(parseRoute("/parts/iso-spur-gear-m2-z24", "?m=2.5&z=28&bore=15&t=18")).toEqual({
      kind: "catalog",
      partSlug: "iso-spur-gear-m2-z24",
      query: "?m=2.5&z=28&bore=15&t=18",
    });
    expect(parseRoute("/parts/iso-spur-gear-m2-z24", "?unrelated=1")).toEqual({
      kind: "catalog",
      partSlug: "iso-spur-gear-m2-z24",
    });
    expect(parseRoute("/parts", "?m=3&z=20")).toEqual({
      kind: "catalog",
      partSlug: null,
      query: "?m=3&z=20",
    });
  });
});
