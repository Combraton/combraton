import { builtInTemplates, checkWorkflow, type Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";

import {
  addBlank,
  describeBlank,
  isUsed,
  removeBlank,
  renameBlank,
  whyNotKey,
} from "./blank-edits.ts";

const [builtIn] = builtInTemplates;
if (!builtIn) throw new Error("There is no built-in template.");
const { workflow } = builtIn;
const [blank] = workflow.blanks;
if (!blank) throw new Error("The built-in template asks for nothing.");

const broken = (one: Workflow) =>
  checkWorkflow(one, "person").problems.filter(({ level }) => level === "mustFix");
const textOf = ({ blanks: _, ...rest }: Workflow) => JSON.stringify(rest);

describe("the blanks of a template", () => {
  it("get a key that is free", () => {
    const one = addBlank(workflow);
    const two = addBlank(one.workflow);
    expect([one.key, two.key]).toEqual(["blank", "blank_2"]);
    expect(two.workflow.blanks).toHaveLength(workflow.blanks.length + 2);
    expect(isUsed(two.workflow, two.key)).toBe(false);
  });

  it("take another question and example, and nothing else changes", () => {
    const next = describeBlank(workflow, blank.id, { ask: "What now?" });
    expect(next.blanks[0]).toEqual({ ...blank, ask: "What now?" });
    expect(textOf(next)).toBe(textOf(workflow));
  });

  it("are renamed in every text that names them", () => {
    expect(isUsed(workflow, blank.id)).toBe(true);
    const next = renameBlank(workflow, blank.id, "the_thing");
    expect(isUsed(next, blank.id)).toBe(false);
    expect(isUsed(next, "the_thing")).toBe(true);
    expect(broken(next)).toEqual([]);
    expect(renameBlank(next, "the_thing", blank.id)).toEqual(workflow);
  });

  it("leave their example behind, so that the texts still read and the drawing stays whole", () => {
    const next = removeBlank(workflow, blank.id);
    expect(next.blanks.some(({ id }) => id === blank.id)).toBe(false);
    expect(textOf(next)).toContain(blank.example);
    expect(textOf(next)).not.toContain(`{{${blank.id}}}`);
    expect(broken(next)).toEqual([]);
  });

  it("cannot have a key that is taken or cannot stand in a text", () => {
    const two = addBlank(workflow).workflow;
    expect(whyNotKey(two, blank.id, blank.id)).toBeNull();
    expect(whyNotKey(two, blank.id, "blank")).toBe("Another blank has this key already.");
    for (const wrong of ["", "two words", "a{{b}}"]) {
      expect(whyNotKey(two, blank.id, wrong)).toContain("Use letters");
      expect(renameBlank(two, blank.id, wrong)).toEqual(two);
    }
  });
});
