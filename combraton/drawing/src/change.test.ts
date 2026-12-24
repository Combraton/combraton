import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import {
  addSteps,
  changeStep,
  command,
  fixture,
  fixtures,
  question,
  reader,
  writer,
} from "../test/fixtures.ts";
import { describeChange } from "./change.ts";
import { builtInTemplates } from "./templates.ts";
import type { Workflow } from "./workflow.ts";

const { workflow } = example;
// Claude builds, Codex reviews, the tests run, the person decides.
const [template] = builtInTemplates;
const good: Workflow = changeStep(template?.workflow ?? workflow, "proof", {
  name: "Run the tests",
});

const order = (...ids: readonly string[]): Workflow => ({
  ...good,
  steps: ids.flatMap((id, index) => {
    const step = good.steps.find((other) => other.id === id);
    return step ? [{ ...step, after: ids.slice(Math.max(0, index - 1), index) }] : [];
  }),
});
const isBetween = { after: ["ask"] };

describe("describeChange", () => {
  it.each<{ says: string; after: Workflow; before?: Workflow }>([
    {
      says: "Codex now checks before Claude builds.",
      after: order("review", "build", "proof", "decide"),
    },
    {
      says: "The review now goes back at most 2 times.",
      after: { ...good, loops: [{ from: "review", backTo: "build", max: 2 }] },
    },
    {
      says: "The review now goes back at most once.",
      after: { ...good, loops: [{ from: "review", backTo: "build", max: 1 }] },
    },
    {
      says: "The tests no longer run at the end, so nothing proves the result.",
      after: order("build", "review", "decide"),
    },
    {
      says: "Claude now builds after the tests run, so nothing proves the result.",
      after: order("review", "proof", "build", "decide"),
    },
    { says: "The review no longer sends the work back.", after: { ...good, loops: [] } },
    {
      says: "The review can now send the work back, at most 3 times.",
      before: { ...good, loops: [] },
      after: good,
    },
    {
      says: '"Run the tests" can now send the work back, at most 2 times.',
      after: { ...good, loops: [...good.loops, { from: "proof", backTo: "build", max: 2 }] },
    },
    { says: "You are no longer asked at the end.", after: order("build", "review", "proof") },
    {
      says: 'You are now asked before "Build it" starts.',
      after: addSteps(changeStep(good, "build", isBetween), question("ask", [])),
    },
    {
      says: "Codex no longer checks the work.",
      after: { ...order("build", "proof", "decide"), loops: [] },
    },
    {
      says: "Codex now checks the work.",
      before: { ...order("build", "proof", "decide"), loops: [] },
      after: { ...good, loops: [] },
    },
    {
      says: "The tests now run at the end.",
      before: order("build", "review", "decide"),
      after: good,
    },
    { says: 'Codex now also does "Read the plan".', after: addSteps(good, reader("plan")) },
    {
      says: 'Codex no longer does "Read the plan".',
      before: addSteps(good, reader("plan")),
      after: good,
    },
    {
      says: "Codex now builds instead of Claude.",
      after: changeStep(good, "build", { agent: "codex" }),
    },
    {
      says: "Gemini now checks instead of Codex.",
      after: changeStep(good, "review", { agent: "gemini" }),
    },
    {
      says: 'Claude now uses the model opus for "Build it".',
      after: changeStep(good, "build", { model: "opus" }),
    },
    {
      says: 'Claude now gets a different task in "Build it".',
      after: changeStep(good, "build", { brief: "Something else." }),
    },
    {
      says: 'The tests now use the command "npm run all".',
      after: changeStep(good, "proof", { command: "npm run all" }),
    },
    {
      says: 'You are now asked "Ship it?".',
      after: changeStep(good, "decide", { question: "Ship it?" }),
    },
    {
      says: 'At "Decide what happens" you can now choose "Yes" or "No".',
      after: changeStep(good, "decide", {
        answers: [
          { say: "Yes", then: "continue" },
          { say: "No", then: "end" },
        ],
      }),
    },
    {
      says: '"Read the plan" now may change files.',
      before: addSteps(good, reader("plan")),
      after: addSteps(good, { ...reader("plan"), files: "changes" }),
    },
  ])("says: $says", ({ before = good, after, says }) => {
    expect(describeChange(before, after)).toBe(says);
  });

  it("tells the most important change first and counts the others", () => {
    const { steps } = order("build", "review", "proof");
    const both = changeStep({ ...good, steps, loops: [] }, "build", { brief: "Something else." });
    expect(describeChange(good, both)).toBe(
      "You are no longer asked at the end, and 2 more changes.",
    );
  });

  it("names the step when the same words fit two steps", () => {
    const two = [reader("plan"), reader("code", ["plan"])];
    const before = { ...good, loops: [], steps: [...two, writer("site", { after: ["code"] })] };
    const swapped = [reader("code"), reader("plan", ["code"])];
    const after = { ...before, steps: [...swapped, writer("site", { after: ["plan"] })] };
    expect(describeChange(before, after)).toBe(
      '"Read the plan" now starts after "Read the code" starts.',
    );
  });

  it("says when two steps now run at the same time", () => {
    const after = changeStep(changeStep(good, "proof", { after: ["build"] }), "decide", {
      after: ["proof", "review"],
    });
    expect(describeChange(good, after)).toBe("Codex now checks while the tests run.");
  });

  it("has nothing to say when the same will happen", () => {
    const words = { ...good, name: "Other", summary: "Other", useWhen: "Other" };
    const renamed = changeStep(words, "build", { name: "Make it", gives: "the work" });
    const turned = { ...renamed, steps: renamed.steps.toReversed() };
    const longWay = changeStep(turned, "decide", { after: ["proof", "build"] });
    expect(describeChange(good, good)).toBeNull();
    expect(describeChange(good, longWay)).toBeNull();
  });

  it("knows the steps again when an agent gave them new ids", () => {
    const text = JSON.stringify(good).replaceAll('"build"', '"b"').replaceAll('"review"]', '"r"]');
    const after = JSON.parse(
      text.replace('"id":"review"', '"id":"r"').replace('"from":"review"', '"from":"r"'),
    ) as Workflow;
    expect(describeChange(good, after)).toBeNull();
  });

  it("has a sentence for any two drawings", () => {
    const broken = addSteps(good, command("loop", "x", ["loop"]), writer("build"));
    const all = [...fixtures.map(([name]) => fixture(name)), broken, { ...good, steps: [] }];
    for (const before of all) {
      for (const after of all) {
        const sentence = describeChange(before, after);
        if (before === after) expect(sentence).toBeNull();
        else expect(sentence).toMatch(/^["A-Z].*[^.]\.$/);
      }
    }
  });
});
