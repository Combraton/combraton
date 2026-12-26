import { builtInTemplates } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";

import { whatIsInIt, whenToUse } from "./template-words.ts";

describe("the words on the card of a template", () => {
  it("say once when to use it", () => {
    expect(whenToUse({ useWhen: "You want one more bird." })).toBe(
      "Use it when: You want one more bird.",
    );
    expect(whenToUse({ useWhen: "Pick this when you want one more bird." })).toBe(
      "Use it when: you want one more bird.",
    );
  });

  it("count its agents, checks and blanks, and say whose it is", () => {
    const [template] = builtInTemplates;
    if (!template) throw new Error("There is no built in template.");
    expect(whatIsInIt(template)).toBe("2 agents, 1 check, 2 blanks · built in");
    const steps = template.workflow.steps.filter(({ kind }) => kind === "agent");
    const workflow = { ...template.workflow, steps, blanks: [] };
    expect(whatIsInIt({ ...template, workflow, from: "project" })).toBe(
      "1 agent, no check · shared with this project",
    );
  });
});
