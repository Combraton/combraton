// An example that a person can press has to be true of this drawing and of where it is now.
import { describe, expect, it } from "vite-plus/test";

import { works } from "../../examples/works.ts";
import { askAbout, questionsFor } from "./questions.ts";

const shown = (name: string) => {
  const work = works.get(name);
  if (!work) throw new Error(`There is no example "${name}".`);
  return { work, run: work.runs.at(-1) ?? null };
};
const texts = (name: string) => {
  const { work, run } = shown(name);
  return questionsFor(work, run).map(({ text }) => text);
};

describe("the examples in the chat of a workflow", () => {
  it("speak of Run before a run, and name a step that writes", () => {
    expect(texts("draft")).toEqual([
      "What will happen when I press Run?",
      "Which command runs on my computer, and what does it do?",
      "What could this workflow miss?",
      "Let a test be written before “Build the retry queue”",
    ]);
  });

  it("name a step that works while the run goes on", () => {
    expect(texts("running")).toContain("What did “Read how sending works” find so far?");
    expect(texts("running").join(" ")).not.toContain("press Run");
  });

  it("speak of what came out only after the end", () => {
    expect(texts("done")).toEqual([
      "What came out of this run?",
      "What did nobody check?",
      "What should the next run do in another way?",
    ]);
  });

  it("are none while there is no drawing, and the heading counts nothing then", () => {
    const { work, run } = shown("drawing");
    expect(questionsFor(work, run)).toEqual([]);
    expect(askAbout(work, run)).toBe("Ask about this workflow");
  });

  it("have a heading that writes the largest number of steps as a word too", () => {
    const { work, run } = shown("large-twenty");
    expect(askAbout(work, run)).toBe("Ask about all twenty steps at once");
  });
});
