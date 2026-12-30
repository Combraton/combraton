import { describe, expect, it } from "vite-plus/test";

import { example } from "../test/examples.ts";
import { changeStep } from "../test/fixtures.ts";
import { describeChange, describeChanges } from "./change.ts";
import { builtInTemplates } from "./templates.ts";
import type { Step, Workflow } from "./workflow.ts";

// Claude builds, Codex reviews, the tests run, the person decides.
const [template] = builtInTemplates;
const good: Workflow = changeStep(template?.workflow ?? example.workflow, "proof", {
  name: "Run the tests",
});
const unnamed = (stepId: string) => changeStep(good, stepId, { name: " " });
const changed = (before: Workflow, stepId: string, change: Partial<Step>) =>
  describeChange(before, changeStep(before, stepId, change));

describe("a change where something is empty", () => {
  it("says of a step without a name that it has none, and shows no empty quotes", () => {
    const build = unnamed("build");
    expect(changed(build, "build", { gives: "One picture" })).toBe(
      "A step without a name now hands on “One picture”.",
    );
    expect(changed(build, "build", { brief: "Another one" })).toBe(
      "Claude Code now gets a different task in a step without a name.",
    );
    const proof = unnamed("proof");
    expect(changed(proof, "proof", { command: "make" })).toBe(
      "A step without a name now uses the command “make”.",
    );
    const answers = [
      { say: "Keep it", then: "continue" as const },
      { say: "Drop it", then: "end" as const },
    ];
    const decide = unnamed("decide");
    const said = describeChanges(decide, changeStep(decide, "decide", { answers }));
    expect(said.length).toBeGreaterThan(0);
    for (const one of said) expect(one).toMatch(/^At a step without a name/);
  });

  it("says it of a loop too", () => {
    const loop = { from: "proof", backTo: "build", max: 2 };
    const before = changeStep(unnamed("proof"), "build", { name: "" });
    expect(describeChanges(before, { ...before, loops: [...before.loops, loop] })).toContain(
      "A step without a name can now send the work back, at most 2 times.",
    );
  });

  it("says that nothing is written there, where a field was emptied", () => {
    expect(changed(good, "build", { gives: "" })).toBe(
      "“Build it” no longer says what it hands on.",
    );
    expect(changed(good, "proof", { command: " " })).toBe("The tests now have no command.");
    expect(changed(good, "decide", { question: "" })).toBe(
      "“Decide what happens” now has no question.",
    );
  });
});
