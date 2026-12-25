import { describe, expect, it } from "vite-plus/test";

import { readTemplateSearch, templateOf, templateSearchOf } from "./templateAddress";

describe("the address of a template", () => {
  it("is that of the list without one", () => {
    expect(templateSearchOf(null)).toEqual({});
    expect(templateOf({})).toBeNull();
    expect(templateOf({ step: "build" })).toBeNull();
  });

  it("holds the template and its open step, so that a reload leads back to them", () => {
    for (const place of [
      { id: ".combraton/workflows/release.json", stepId: "build" },
      { id: "new-m5x1", stepId: null },
    ]) {
      expect(templateOf({ ...templateSearchOf(place) })).toEqual(place);
    }
  });

  it("leaves out what it does not know", () => {
    expect(readTemplateSearch({ template: 4, step: "", page: "x" })).toEqual({});
  });
});
