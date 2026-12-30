// The plays and the drawing that several journeys share.
import type { Move } from "./agents/play.ts";
import { PROOF, WITH_OWL } from "./project.ts";

/** Builds what was asked for, looks at it with the proof and hands in the end. */
export const buildOwl: readonly Move[] = [
  { do: "write", file: "birds.mjs", text: WITH_OWL },
  { do: "run", command: PROOF },
  { do: "say", text: "The owl is in the list now." },
  { do: "handIn", result: "Added the owl to the list" },
];

/** Builds the wrong bird, so that the proof fails. */
export const buildWrongBird: readonly Move[] = [
  { do: "write", file: "birds.mjs", text: `export const birds = ["robin", "wren", "crow"];\n` },
  { do: "handIn", result: "Added a bird to the list" },
];

/** Is at a command that never ends, until somebody stops it. */
export const neverEnds: readonly Move[] = [{ do: "stayAtWork", command: "sleep 1000" }];

/** Reads the change and lets it through. */
export const approve: readonly Move[] = [
  { do: "run", command: "git diff --stat" },
  { do: "handIn", result: "The owl is there", verdict: "approved" },
];

// One agent builds, and the proof can send its work back once.
const drawingWith = (builder: string) => ({
  format: "combraton.workflow/1",
  name: "Add the owl",
  summary: "Claude Code adds the owl to the list. The tests prove it.",
  useWhen: "You want one more bird in the list.",
  blanks: [],
  steps: [
    {
      id: "build",
      kind: "agent",
      name: "Add the bird",
      agent: builder,
      files: "changes",
      brief: "Add the owl to the list in birds.mjs.",
      gives: "the change",
      after: [],
    },
    {
      id: "tests",
      kind: "check",
      name: "Run the tests",
      command: PROOF,
      after: ["build"],
    },
  ],
  loops: [{ from: "tests", backTo: "build", max: 1 }],
});

/** Answers with this drawing. The app asks for a short result first, and then for the drawing in words. */
export const drawThis = (drawing: object): readonly Move[] => [
  { do: "handIn", result: "Add the owl" },
  { do: "say", text: JSON.stringify(drawing) },
];

/** Answers with a drawing in which `builder` does the work. */
export const draw = (builder: "claude" | "codex"): readonly Move[] =>
  drawThis(drawingWith(builder));
