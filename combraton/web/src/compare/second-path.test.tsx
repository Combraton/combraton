import type { WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { works } from "../../examples/works.ts";
import { redoWords, SecondPath } from "./second-path.tsx";

const panel = (name: string, stepId: string) => {
  const work: WorkView | undefined = works.get(name);
  const run = work?.runs[0];
  if (!work || !run) throw new Error(`There is no example "${name}".`);
  return renderToStaticMarkup(
    <SecondPath work={work} run={run} stepId={stepId} onPlace={() => undefined} />,
  );
};

describe("starting a second path", () => {
  it("offers both ways on a finished step, and only redo on the last one", () => {
    expect(panel("done", "plan")).toContain("Branch from here");
    expect(panel("done", "plan")).toContain("Redo this step");
    expect(panel("done", "tests")).not.toContain("Branch from here");
    expect(panel("done", "tests")).toContain("Redo this step");
  });

  it("offers nothing for a step that has not ended", () => {
    expect(panel("running", "read")).toBe("");
    expect(panel("running", "build")).toBe("");
  });

  it("leads to the comparison when there is a second path already", () => {
    const html = panel("two-paths", "build");
    expect(html).toContain("This work has its second path already.");
    expect(html).not.toContain("Redo this step");
  });

  it("says truthfully what redo does to the files", () => {
    const steps = works.get("done")?.workflow?.steps ?? [];
    const said = (id: string) => {
      const step = steps.find((one) => one.id === id);
      if (!step) throw new Error(id);
      return redoWords(step);
    };
    expect(said("build")).toContain("as they were before this step");
    expect(said("build")).toContain("also by you");
    expect(said("read")).toContain("only reads");
    expect(said("tests")).toContain("on the files as they are,");
    expect(said("review")).toContain("This review changes no file.");
    expect(said("tests")).toContain("This check changes no file.");
    expect(said("window")).toContain("You are asked again");
  });
});
