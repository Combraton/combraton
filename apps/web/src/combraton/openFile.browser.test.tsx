// The one file of a comparison that is open by itself.
import type { Comparison } from "@combraton/drawing/views";
import { patchOf } from "@combraton/web/examples/compare-data.ts";
import { expect, it } from "vite-plus/test";

import { second, watched } from "./twoPathsExample";

const differs = (path: string, first = "one", other = "two"): Comparison["files"][number] => ({
  path,
  first: { how: "changed", patch: patchOf(path, "was", first) },
  second: { how: "changed", patch: patchOf(path, "was", other) },
});

/** The comparison of the example, with files that the test can change between two readings. */
function comparisonOf(first: Comparison["files"]) {
  const now = { files: first };
  const live = watched("two-paths", {}, (base) => ({
    compare: async (input) => ({ ...(await base.compare(input)), files: now.files }),
  }));
  return { live, now };
}

type Screen = Awaited<ReturnType<ReturnType<typeof watched>["show"]>>;
const openOnes = (screen: Screen) =>
  [...screen.container.querySelectorAll('li > [aria-expanded="true"]')].map(
    (row) => row.textContent,
  );

it("is the first one that is short: a long one would push all else far down", async () => {
  // Each side alone is under the limit, and a file can be long in one line too.
  const half = "new line\n+".repeat(120);
  const { live } = comparisonOf([
    differs("a.lock", half, half.replaceAll("new", "other")),
    differs("b.min.js", "x".repeat(200_000)),
    differs("c.ts"),
    differs("d.ts"),
  ]);
  await using screen = await live.show({ page: "compare" });
  await expect.element(screen.getByRole("button", { name: "Changed d.ts" })).toBeVisible();
  expect(openOnes(screen)).toEqual(["Changed c.ts"]);
});

it("is none when every one is long", async () => {
  const { live } = comparisonOf([differs("a.lock", "new line\n+".repeat(5_000))]);
  await using screen = await live.show({ page: "compare" });
  await expect.element(screen.getByRole("button", { name: "Changed a.lock" })).toBeVisible();
  expect(openOnes(screen)).toEqual([]);
});

it("stays the only one while a path goes on and more files differ", async () => {
  const { live, now } = comparisonOf([differs("c.ts")]);
  second(live, "running");
  await using screen = await live.show({ page: "compare" });
  await expect.element(screen.getByRole("button", { name: "Changed c.ts" })).toBeVisible();
  now.files = [differs("b.ts"), differs("c.ts")];
  second(live, "done");
  await expect.element(screen.getByRole("button", { name: "Changed b.ts" })).toBeVisible();
  now.files = [differs("a.ts"), differs("b.ts"), differs("c.ts")];
  second(live, "running");
  await expect.element(screen.getByRole("button", { name: "Changed a.ts" })).toBeVisible();
  expect(openOnes(screen)).toEqual(["Changed c.ts"]);
});
