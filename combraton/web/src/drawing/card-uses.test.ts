import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { cardsOf, spokenLabel } from "./cards.ts";

const usedOn = (name: string) => {
  const { workflow, values, problems, runs, startedFromChat } = works.get(name)!;
  const run = runs.at(-1) ?? null;
  const about = { workflow: workflow!, run, values, problems, plainChat: null, startedFromChat };
  return cardsOf({
    ...about,
    usedBy: (step) => ("agent" in step ? `the one of ${step.id}` : null),
  }).filter(({ uses }) => uses !== null);
};

describe("the model and the effort on a card", () => {
  it("stand on the steps of agents in a draft, and are read out", () => {
    expect(usedOn("edit-commands")).toEqual([]);
    const build = usedOn("edit").find(({ step }) => step.id === "build")!;
    expect(build.uses).toBe("the one of build");
    expect(spokenLabel(build, [])).toContain("the one of build");
  });

  it("give way to what is wrong with the step, and to a run", () => {
    expect(usedOn("cannot-run").map(({ step }) => step.id)).not.toContain("build");
    expect(usedOn("running")).toEqual([]);
  });
});
