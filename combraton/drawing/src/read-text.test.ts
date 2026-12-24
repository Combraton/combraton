import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { fixtures } from "../test/fixtures.ts";
import { readWorkflowText } from "./read-text.ts";

const { workflow } = example;
const json = JSON.stringify(workflow, null, 2);

describe("readWorkflowText", () => {
  it.each([
    { what: "alone", text: json },
    { what: "in a code block", text: `\`\`\`json\n${json}\n\`\`\`` },
    { what: "with words around it", text: `Here is {your} drawing:\n\n${json}\n\nIs {it} good?` },
    { what: "after another object", text: `{"thinking": "hm"} ${json}` },
    { what: "after a sign that never closes", text: `Use { for it. ${json}` },
    { what: "after a quote that never closes", text: `It is 5" wide {x. ${json}` },
  ])("finds a drawing $what", ({ text }) => {
    expect(readWorkflowText(text)).toEqual({ found: true, input: workflow });
  });

  it("is not confused by signs inside of a text", () => {
    const odd = { ...workflow, summary: 'A "quote", a } and a { and a \\' };
    expect(readWorkflowText(`So: ${JSON.stringify(odd)}.`)).toEqual({ found: true, input: odd });
  });

  it("reads all the real answers", () => {
    for (const [, input] of fixtures) {
      expect(readWorkflowText(`Done.\n${JSON.stringify(input)}`)).toEqual({ found: true, input });
    }
  });

  it("gives any other JSON on, so that the checker can say what is wrong", () => {
    expect(readWorkflowText("[1]")).toEqual({ found: true, input: [1] });
  });

  it.each(["", "I could not draw it.", "Use {this} and {that}.", '{"a": 1} and more'])(
    "says that there is no drawing in %j",
    (text) => {
      expect(readWorkflowText(text)).toMatchObject({
        found: false,
        problem: { rule: 0, level: "mustFix", text: "There is no drawing in this text." },
      });
    },
  );

  it.each([json.slice(0, -20), json.replace('"steps"', ',"steps"')])(
    "says that a drawing is broken",
    (text) => {
      expect(readWorkflowText(text)).toMatchObject({
        found: false,
        problem: { text: "The drawing in this text is cut off or not written as correct JSON." },
      });
    },
  );

  // A slow way to look for the drawing would run into the time limit of the test.
  it("answers for a very long text", () => {
    for (const part of ["{", '{"steps":', '"{', "}{"]) {
      expect(readWorkflowText(part.repeat(100_000)).found).toBe(false);
    }
  });
});
