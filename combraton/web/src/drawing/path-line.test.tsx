import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { works } from "../../examples/works.ts";
import { PathLine, type ShownPaths } from "./path-line.tsx";

const second = works.get("two-paths")?.runs[1];
if (!second) throw new Error('There is no example "two-paths".');

const line = (shown: ShownPaths, run = second) =>
  renderToStaticMarkup(<PathLine shown={shown} second={run} onShow={() => undefined} />);

describe("which path a drawing shows", () => {
  it("has the switch with three places, and says which one is on", () => {
    expect([...line("both").matchAll(/aria-pressed="(\w+)"/g)].map(([, on]) => on)).toEqual([
      "true",
      "false",
      "false",
    ]);
    for (const words of ["Both", "First path", "New path"]) {
      expect(line("both")).toContain(`>${words}<`);
    }
  });

  it("has the person's note wherever the new path is seen", () => {
    expect(line("both")).toContain("No new table. Keep it on the parcel.");
    expect(line("second")).toContain("No new table. Keep it on the parcel.");
    expect(line("first")).not.toContain("No new table.");
  });

  it("leaves it to the sentence about the folder to say that it was taken", () => {
    const taken = { ...second, mergedAt: "2026-03-02T10:00:00.000Z" };
    expect(line("second", taken)).not.toContain("You took this path.");
  });
});
