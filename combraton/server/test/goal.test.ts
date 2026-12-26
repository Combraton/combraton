import { builtInTemplates, type Workflow } from "@combraton/drawing";
import type { Origin } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { goalOf, titleOf } from "../src/goal.ts";

const workflow = builtInTemplates[0]?.workflow as Workflow;
const origin: Origin = { kind: "template", templateId: "build-then-review", name: workflow.name };
const values = { what_to_build: " Add a bird\nand a test for it ", proof_command: "npm test" };
const work = { goal: "", origin, workflow, values };

describe("the goal of a piece of work", () => {
  it("is what the person typed", () => {
    expect(goalOf({ ...work, goal: "Mend the login" })).toBe("Mend the login");
  });

  it("is the answer to the first question of a template when nothing was typed", () => {
    expect(goalOf(work)).toBe("Add a bird\nand a test for it");
  });

  it("is the name of the drawing when there is nothing else", () => {
    expect(goalOf({ ...work, values: {} })).toBe("Build, then review");
    expect(goalOf({ ...work, workflow: null })).toBe("");
  });
});

describe("the name of a piece of work", () => {
  it("is its goal when a template drew it, so that two of them can be told apart", () => {
    expect(titleOf(work)).toBe("Add a bird");
    expect(titleOf({ ...work, goal: "Mend the login" })).toBe("Mend the login");
  });

  it("is short, and says that something was cut", () => {
    const title = titleOf({ ...work, goal: "word ".repeat(40) });
    expect(title.length).toBeLessThanOrEqual(80);
    expect(title).toMatch(/word…$/);
  });

  it("is the name of the drawing when a person or an agent drew it", () => {
    const byPerson = { ...work, goal: "Add a bird", origin: { kind: "person" } as const };
    expect(titleOf(byPerson)).toBe("Build, then review");
  });
});
