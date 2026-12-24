// Drawings that are broken or made to hurt. Each has about 1 MB. One should take less than a second,
// because the page checks after every edit: alone, the slowest takes 0.4 seconds. Here the time limit of
// all tests is the check, because a pattern that is too slow takes minutes.
import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { changeStep, fixture, reader, writer } from "../test/fixtures.ts";
import { checkWorkflow, problemsWithValues } from "./check.ts";
import { describeChange } from "./change.ts";
import { fixProblem } from "./fix.ts";
import { readWorkflowText } from "./read-text.ts";
import type { Workflow } from "./workflow.ts";

const { workflow } = example;
const SIZE = 1_000_000;

const fill = (part: string, start = "", end = "") =>
  start + part.repeat(Math.floor(SIZE / part.length)) + end;
const many = <Entry>(count: number, make: (index: number) => Entry): readonly Entry[] =>
  Array.from({ length: count }, (_, index) => make(index));

const texts: Readonly<Record<string, string>> = {
  spaces: fill(" ", "delete", "x"),
  "lines and spaces": fill("\n ", "delete", "x"),
  "empty lines": fill("\n", "delete", "x"),
  "an open blank with spaces": fill(" ", "{{"),
  "open blanks": fill("{{"),
  "open blanks with a name": fill("{{a "),
  blanks: fill("{{test_command}}"),
  "full stops": fill(".", "a", "x"),
  "open quotes": fill("“"),
  quotes: fill('"a'),
  "code spans": fill("`git push --dry-run` "),
  "the word outside": fill("outside ", "delete "),
  "lead ins": fill("you "),
  conditions: fill("when it "),
  "uses to": fill("use to "),
  "many orders": fill("delete the outside, "),
  "short sentences": fill("Run it. "),
  "a list of ors": fill(" or"),
  stars: fill("* "),
  "one word": fill("a"),
  commas: fill(","),
  "nested objects": fill('{"a":'),
  "commands in quotes": fill("run `x y`, "),
  "marks that nobody sees": fill("\u200b"),
  "words with a mark in each": fill("a\u200b"),
  joiners: fill("\u200c", "ک", "ک"),
  "joined pictures": fill("🎉\u200d"),
  "flags that never end": fill("🏴\u{e0067}\u{e0062}"),
};
const lists: Readonly<Record<string, unknown>> = {
  blanks: {
    ...workflow,
    blanks: many(20_000, (index) => ({ id: `b${index}`, ask: "", example: "" })),
  },
  loops: { ...workflow, loops: many(20_000, () => ({ from: "review", backTo: "fix", max: 2 })) },
  arrows: {
    ...workflow,
    steps: many(12, (step) =>
      reader(
        `r${step}`,
        many(8_000, (index) => `x${index}`),
      ),
    ),
  },
  answers: changeStep(workflow, "decide", {
    answers: many(20_000, () => ({ say: "a", then: "end" as const })),
  }),
  steps: { ...workflow, steps: many(10_000, (index) => reader(`r${index}`)) },
  "unknown fields": {
    ...workflow,
    ...Object.fromEntries(many(60_000, (index) => [`x${index}`, 1])),
  },
  "unknown fields in a step": {
    ...workflow,
    steps: [
      { ...workflow.steps[0], ...Object.fromEntries(many(60_000, (index) => [`x${index}`, 1])) },
    ],
  },
  "long names": {
    ...workflow,
    steps: many(100, (index) => ({ ...reader(`r${index}`), name: "N".repeat(9_000) })),
  },
  "an example that is used very often": {
    ...changeStep(workflow, "tests", { command: "{{test_command}}".repeat(600) }),
    blanks: [{ id: "test_command", ask: "", example: "a".repeat(SIZE) }],
  },
};

describe("a drawing of 1 MB", () => {
  const fields: ReadonlyArray<readonly [string, (text: string) => Workflow]> = [
    ["brief", (brief) => changeStep(workflow, "fix", { brief })],
    ["name", (name) => changeStep(workflow, "fix", { name })],
    ["command", (command) => changeStep(workflow, "tests", { command })],
    ["summary", (summary) => ({ ...workflow, summary })],
  ];
  const cases = fields.flatMap(([field, put]) =>
    Object.entries(texts).map(([what, text]) => ({ field, what, input: put(text) })),
  );

  it.each(cases)("is checked in time with $what in a $field", ({ input }) => {
    expect(checkWorkflow(input, "agent").workflow).not.toBeNull();
  });

  it.each(Object.entries(lists))("is checked in time with many: %s", (_, input) => {
    const { canRun, problems } = checkWorkflow(input, "agent");
    expect(canRun).toBe(false);
    expect(problems.length).toBeLessThan(1_000);
  });

  it.each(Object.entries(texts))("is found in time in a text of %s", (_, text) => {
    expect(readWorkflowText(text).found).toBe(false);
    expect(readWorkflowText(`{"steps": "${text}`).found).toBe(false);
  });

  it("is not filled when the answers make it endless", () => {
    const often = changeStep(workflow, "fix", { brief: "{{test_command}}".repeat(30_000) });
    const problems = problemsWithValues(often, { test_command: "a".repeat(SIZE / 2) });
    expect(problems).toMatchObject([{ rule: 11, level: "mustFix", stepId: null }]);
  });

  it("is mended and compared in time", () => {
    const steps = (after: (index: number) => readonly string[]) => ({
      ...workflow,
      loops: [],
      steps: many(100, (index) => writer(`${index}`, { after: after(index) })),
    });
    const chain = steps((index) => (index === 0 ? [] : [`${index - 1}`]));
    const back = steps((index) => (index === 99 ? [] : [`${index + 1}`]));
    const beside = steps(() => []);
    expect(describeChange(chain, back)).toContain("more changes.");
    expect(describeChange(chain, beside)).toContain("more changes.");
    const problem = checkWorkflow(beside, "agent").problems.find(({ rule }) => rule === 8);
    expect(problem && fixProblem(beside, problem)).not.toBeUndefined();
  });

  it("names the list that is too long", () => {
    const said = (name: string) =>
      checkWorkflow(lists[name], "agent").problems.map(({ text }) => text);
    expect(said("blanks")).toEqual(["The drawing has 20000 blanks. At most 100 can be read."]);
    expect(said("loops")).toEqual(["The drawing has 20000 loops. At most 100 can be read."]);
    expect(said("arrows")[0]).toBe('"Read the r0" has 8000 arrows. At most 100 can be read.');
    expect(said("answers")).toEqual([
      '"Your decision" has 20000 answers. At most 100 can be read.',
    ]);
    expect(checkWorkflow(fixture("haiku-bug"), "agent").canRun).toBe(true);
  });
});
