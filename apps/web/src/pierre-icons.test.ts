import { assert, describe, it } from "vite-plus/test";

import { COMBRATON_PIERRE_ICONS } from "./pierre-icons";

describe("Pierre file icons", () => {
  it("ships every custom icon referenced by the extended resolver", () => {
    const customIconNames = new Set(
      [
        ...Object.values(COMBRATON_PIERRE_ICONS.byFileName),
        ...Object.values(COMBRATON_PIERRE_ICONS.byFileExtension),
      ].filter((name) => name.startsWith("combraton-")),
    );
    for (const iconName of customIconNames) {
      assert.include(COMBRATON_PIERRE_ICONS.spriteSheet, `id="${iconName}"`);
    }
  });
});
