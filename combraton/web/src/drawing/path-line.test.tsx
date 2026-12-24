import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { works } from "../../examples/works.ts";
import { PathLine } from "./path-line.tsx";

const work = works.get("two-paths");
const [first, second] = work?.runs ?? [];
if (!work || !first || !second) throw new Error('There is no example "two-paths".');

const line = (run = second) =>
  renderToStaticMarkup(<PathLine work={work} run={run} onPlace={() => undefined} />);

describe("which path a drawing shows", () => {
  it("has the switch, and on the second path the person's note", () => {
    expect(line()).toContain("First path");
    expect(line()).toContain("Second path");
    expect(line()).toContain("No new table. Keep it on the parcel.");
    expect(line(first)).not.toContain("No new table.");
  });

  it("says which path was taken, only on that one", () => {
    const taken = { ...second, mergedAt: "2026-03-02T10:00:00.000Z" };
    expect(line(taken)).toContain("You took this path.");
    expect(line()).not.toContain("You took this path.");
  });
});
