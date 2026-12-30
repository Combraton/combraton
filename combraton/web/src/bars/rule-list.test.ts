import { emptyBlanks, type Problem, rules } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { everyProblem } from "../edit/checks.ts";
import { checkedSentence, resultsOf, sortProblems } from "./rule-list.ts";

const found = (name: string) => {
  const work = works.get(name);
  if (!work?.workflow) throw new Error(`There is no example "${name}".`);
  const { workflow, values } = work;
  return { work, workflow, values, problems: everyProblem(work, { workflow, values }) };
};
const problem = (rule: Problem["rule"], level: Problem["level"], text = "Wrong."): Problem => ({
  rule,
  level,
  stepId: null,
  text,
});

describe("the list of rules", () => {
  it("has one sentence of its own for every rule the checker runs", () => {
    const { must, look } = resultsOf([]);
    const all = [...must, ...look];
    expect(all.map(({ number }) => number).toSorted((a, b) => a - b)).toEqual(
      rules.map(({ number }) => number).toSorted((a, b) => a - b),
    );
    expect(new Set(all.map(({ sentence }) => sentence)).size).toBe(rules.length);
    expect(all.every(({ sentence }) => /^[A-Z].*\.$/.test(sentence))).toBe(true);
    // Made for a person: nothing of the written format is in it.
    expect(all.filter(({ sentence }) => /"|\bid\b|\{\{/.test(sentence))).toEqual([]);
    expect(look.map(({ number }) => number)).toEqual([14, 15, 16, 17]);
  });

  it("promises no more than a rule looks at", () => {
    const { must, look } = resultsOf([]);
    const said = (rule: number) =>
      [...must, ...look].find(({ number }) => number === rule)?.sentence ?? "";
    // The checker knows words and commands, and a step can publish or delete in other words.
    expect(said(13)).toMatch(/^Where the checker sees that .* It can miss one\.$/);
    expect(said(10)).toMatch(/unless it is the last step/);
    expect(said(12)).toBe("There are at most 20 steps, without your chat.");
    expect(said(14)).toBe("There is a summary, with at most 40 words.");
    expect(said(18)).toMatch(/no signs that could hide something/);
  });

  it("puts what was found at its rule", () => {
    const { must } = resultsOf(found("edit-broken").problems);
    expect(must.flatMap(({ number, problems }) => (problems.length > 0 ? [number] : []))).toEqual([
      1, 2, 9,
    ]);
  });

  it("adds the rule about models, which only the server checks, when it is not met", () => {
    const { look } = resultsOf(found("edit-model").problems);
    expect(look.at(-1)?.sentence).toBe("The model of a step belongs to its agent.");
    expect(look.at(-1)?.problems).toHaveLength(1);
  });
});

describe("the rule about efforts, which only the server checks", () => {
  it("is there when it is not met, and only to look at", () => {
    const { must, look } = resultsOf([problem(20, "look")]);
    expect(must.map(({ number }) => number)).not.toContain(20);
    expect(look.at(-1)?.sentence).toBe("The effort of a step is one that its agent gets.");
  });
});

describe("what the strip says of the rules", () => {
  it("counts the rules that are there, and never a fixed number", () => {
    expect(checkedSentence([])).toBe(`${rules.length} rules checked, all passed.`);
  });

  it("counts rules that are broken, not the places", () => {
    expect(checkedSentence([problem(9, "mustFix", "A."), problem(9, "mustFix", "B.")])).toBe(
      "1 rule is broken.",
    );
    expect(checkedSentence([problem(9, "mustFix"), problem(2, "mustFix")])).toBe(
      "2 rules are broken.",
    );
  });

  it("does not call a hint broken, and does not say that all passed", () => {
    expect(checkedSentence([problem(14, "look")])).toBe(
      `${rules.length} rules checked, nothing is broken.`,
    );
  });

  it("takes an answer that is missing for no broken rule", () => {
    const { workflow, values, problems } = found("edit-blanks");
    const missing = emptyBlanks(workflow, values);
    expect(missing.length).toBeGreaterThan(0);
    const sorted = sortProblems(problems, { workflow, values });
    expect(sorted.missing).toEqual(missing);
    expect(sorted.broken).toEqual([]);
  });

  it("keeps hints apart from what is broken", () => {
    const { workflow, values, problems } = found("edit-model");
    const sorted = sortProblems(problems, { workflow, values });
    expect(sorted.broken).toEqual([]);
    expect(sorted.looks.map(({ rule }) => rule)).toEqual([19]);
  });
});
