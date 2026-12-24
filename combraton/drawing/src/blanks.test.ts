import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { changeStep } from "../test/fixtures.ts";
import { fillBlanks } from "./blanks.ts";

const { workflow } = example;
const filled = (text: string, values: Readonly<Record<string, string>>) =>
  fillBlanks(changeStep(workflow, "fix", { brief: text }), values).steps[0];

describe("fillBlanks", () => {
  it("fills every text and leaves no blank in the list", () => {
    const text = "{{ test_command }}";
    const all = {
      ...workflow,
      name: text,
      summary: text,
      useWhen: text,
      steps: [
        ...changeStep(workflow, "fix", { name: text, brief: text, gives: text }).steps.slice(0, 3),
        {
          ...workflow.steps[3],
          kind: "question" as const,
          id: "decide",
          name: text,
          question: text,
          answers: [{ say: text, then: "end" as const }],
          after: [],
        },
      ],
    };
    const result = fillBlanks(all, { test_command: "npm test" });
    expect(JSON.stringify(result)).not.toContain("{{");
    expect(result).toMatchObject({ name: "npm test", summary: "npm test", blanks: [] });
    expect(result.steps[2]).toMatchObject({ command: "npm test" });
  });

  it("changes only texts, never what a step is", () => {
    const odd = {
      ...changeStep(workflow, "fix", { id: "{{test_command}}", after: ["{{test_command}}"] }),
      loops: [{ from: "{{test_command}}", backTo: "{{test_command}}", max: 1 }],
    };
    const result = fillBlanks(odd, { test_command: "x" });
    expect(result.steps[0]).toMatchObject({ id: "{{test_command}}", after: ["{{test_command}}"] });
    expect(result.loops).toEqual(odd.loops);
  });

  it("does not fill a value again", () => {
    expect(filled("{{test_command}}", { test_command: "{{test_command}} $& $1" })).toMatchObject({
      brief: "{{test_command}} $& $1",
    });
  });

  it("leaves a blank in its text when it has no value or is not listed", () => {
    expect(filled("{{test_command}}", { test_command: " " })).toMatchObject({
      brief: "{{test_command}}",
    });
    expect(filled("{{other}} {{constructor}}", { other: "x" })).toMatchObject({
      brief: "{{other}} {{constructor}}",
    });
  });
});
