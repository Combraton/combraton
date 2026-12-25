// How the new path began, in the words of the receipt, the comparison and the drawing.
import type { Workflow } from "@combraton/drawing";
import type { GivenChange } from "@combraton/drawing/views";
import { expect, it } from "vite-plus/test";

import { branchWords } from "./words.ts";

const step = (id: string, name: string) =>
  ({
    kind: "agent",
    id,
    name,
    agent: "codex",
    files: "changes",
    brief: "",
    gives: "",
    after: [],
  }) as const;
const workflow: Workflow = {
  format: "combraton.workflow/1",
  name: "",
  summary: "",
  useWhen: "",
  blanks: [],
  steps: [step("plan", "Plan it"), step("build", "Build it")],
  loops: [],
};
const words = (changes: readonly GivenChange[], note = "") =>
  branchWords({ runId: "run-1", stepId: "build", kind: "redo", note, changes }, workflow);

it("names what the person changed and left out, beside the note", () => {
  expect(words([])).toBe('You did "Build it" again.');
  expect(words([{ part: "brief", text: "Fast." }], "Be quick.")).toBe(
    'You did "Build it" again. Only for this step, you changed its text. Your note: "Be quick."',
  );
  const memory = { part: "memory", memoryId: "1", text: "Use UTC" } as const;
  expect(
    words([
      { part: "brief", text: "Fast." },
      { part: "handOff", stepId: "plan", text: "Two keys." },
      { part: "goal", text: null },
      memory,
      { ...memory, memoryId: "2" },
    ]),
  ).toBe(
    'You did "Build it" again. Only for this step, you changed its text and what "Plan it" handed on, and left out the goal and 2 notes from memory.',
  );
});
