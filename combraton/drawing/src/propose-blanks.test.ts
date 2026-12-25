import { describe, expect, it } from "vite-plus/test";

import { command, fixture, fixtures, writer } from "../test/fixtures.ts";
import { fillBlanks } from "./blanks.ts";
import { checkWorkflow } from "./check.ts";
import { proposeBlanks, withBlanks } from "./propose-blanks.ts";
import type { Workflow } from "./workflow.ts";

const workflow: Workflow = {
  format: "combraton.workflow/1",
  name: "Add a bird",
  summary: "Claude Code adds a bird, and the tests prove it.",
  useWhen: "You want one more bird.",
  blanks: [],
  steps: [
    writer("list", {
      brief:
        'Add "kingfisher" to src/birds.mjs, as in version 1.4.0. Say kingfisher, not kingfishers.',
    }),
    command("tests", "npm test", ["list"]),
  ],
  loops: [],
};

describe("proposing blanks", () => {
  it("finds the command, the version, the file and what stands in quotes", () => {
    expect(proposeBlanks(workflow)).toEqual([
      {
        text: "npm test",
        blank: {
          id: "run_the_tests_command",
          ask: "Which command is right for “Run the tests”?",
          example: "npm test",
        },
      },
      { text: "1.4.0", blank: { id: "version", ask: "Which version?", example: "1.4.0" } },
      {
        text: "src/birds.mjs",
        blank: {
          id: "file",
          ask: "Which file, instead of src/birds.mjs?",
          example: "src/birds.mjs",
        },
      },
      {
        text: "kingfisher",
        blank: {
          id: "kingfisher",
          ask: "What stands here instead of “kingfisher”?",
          example: "kingfisher",
        },
      },
    ]);
  });

  it("changes nothing by itself, and puts in only what the person picked", () => {
    const [test, , , bird] = proposeBlanks(workflow);
    const template = withBlanks(workflow, [test!, bird!]);
    expect(template.steps).toMatchObject([
      {
        brief:
          'Add "{{kingfisher}}" to src/birds.mjs, as in version 1.4.0. Say {{kingfisher}}, not kingfishers.',
      },
      { command: "{{run_the_tests_command}}" },
    ]);
    expect(template.blanks.map(({ id }) => id)).toEqual(["run_the_tests_command", "kingfisher"]);
    expect(withBlanks(workflow, [])).toBe(workflow);
  });

  it("changes a command only when all of it was picked", () => {
    const before: Workflow = {
      ...workflow,
      steps: [
        writer("list", { brief: 'Mend the script "build" in version 1.4.' }),
        command("all", "npm run build", ["list"]),
        command("small", "npm run build:prod", ["list"]),
        command("note", "echo build 1.4", ["list"]),
      ],
    };
    const template = withBlanks(before, proposeBlanks(before));
    expect(template.steps).toMatchObject([
      { brief: 'Mend the script "{{build}}" in version {{version}}.' },
      { command: expect.stringMatching(/^\{\{\w+\}\}$/) },
      { command: expect.stringMatching(/^\{\{\w+\}\}$/) },
      { command: expect.stringMatching(/^\{\{\w+\}\}$/) },
    ]);
    const words = proposeBlanks(before).filter(({ text }) => !text.includes(" "));
    expect(words.map(({ text }) => text)).toEqual(["1.4", "build"]);
    expect(withBlanks(before, words).steps.slice(1)).toEqual(before.steps.slice(1));
    const one = proposeBlanks(before).filter(({ text }) => text === "npm run build");
    expect(withBlanks(before, one).steps.slice(2)).toEqual(before.steps.slice(2));
  });

  it("adds no blank for a file that stands only inside a quoted text that was picked too", () => {
    const quoted = 'Write "see src/birds.mjs for more" into the guide.';
    const before = { ...workflow, steps: [writer("list", { brief: quoted })] };
    const [file, words] = proposeBlanks(before);
    expect([file?.text, words?.text]).toEqual(["src/birds.mjs", "see src/birds.mjs for more"]);
    const both = withBlanks(before, [file!, words!]);
    expect(both.steps[0]).toMatchObject({
      brief: `Write "{{${words!.blank.id}}}" into the guide.`,
    });
    expect(both.blanks).toEqual([words!.blank]);
    expect(withBlanks(before, [file!]).blanks).toEqual([file!.blank]);
    // Where the file stands alone too, both are needed.
    const alone = {
      ...workflow,
      steps: [writer("list", { brief: `${quoted} Read src/birds.mjs.` })],
    };
    expect(withBlanks(alone, proposeBlanks(alone)).blanks).toHaveLength(2);
  });

  it("leaves the blanks that are there alone, and gives new ones other ids", () => {
    const before: Workflow = {
      ...workflow,
      blanks: [{ id: "version", ask: "Which version?", example: "2.0" }],
      steps: [writer("list", { brief: "Go from {{version}} to 3.1. Write version 3.1 down." })],
    };
    const proposed = proposeBlanks(before);
    expect(proposed.map(({ blank }) => blank.id)).toEqual(["version_2"]);
    expect(withBlanks(before, proposed).steps[0]).toMatchObject({
      brief: "Go from {{version}} to {{version_2}}. Write version {{version_2}} down.",
    });
  });

  it.each(fixtures.map(([name]) => name))("gives the same work back when filled: %s", (name) => {
    const ran = fixture(name);
    const template = withBlanks(ran, proposeBlanks(ran));
    const examples = Object.fromEntries(template.blanks.map(({ id, example }) => [id, example]));
    expect(fillBlanks(template, examples).steps).toEqual(fillBlanks(ran, examples).steps);
    expect(checkWorkflow(template, "person").canRun).toBe(true);
  });

  it("reads a very long text in a moment", () => {
    const brief = `${"a/".repeat(200_000)}"${"x".repeat(200_000)}`;
    const long = { ...workflow, steps: [writer("list", { brief })] };
    expect(withBlanks(long, proposeBlanks(long)).steps).toHaveLength(1);
  });
});
