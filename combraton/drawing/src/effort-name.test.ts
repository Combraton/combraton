import { expect, it } from "vite-plus/test";

import { effortName } from "./effort-name.ts";

it("names each level as the lists of the app do, and leaves one that it does not know", () => {
  const all = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra", "deepest"];
  expect(all.map(effortName).join(", ")).toBe(
    "None, Minimal, Low, Medium, High, Extra High, Max, Ultra, deepest",
  );
});
