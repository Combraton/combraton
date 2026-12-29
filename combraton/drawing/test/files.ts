// The calls about the files of a run, as they go over the wire.
import type { CallAnswer, CallInput } from "../src/views/index.ts";

type Name = "runFiles" | "runFileLines" | "runFilePicture" | "openInProgram";
type Examples = {
  readonly [One in Name]: { readonly input: CallInput<One>; readonly answer: CallAnswer<One> };
};

const run = { runId: "run-1" };

/** One example of each call about files. */
export const aboutFiles: Examples = {
  runFiles: {
    input: run,
    answer: {
      ...run,
      place: { kind: "copy", folder: "/runs/run-1/files" },
      files: [
        {
          path: "new name ü.ts",
          movedFrom: "old name.ts",
          how: "renamed",
          added: 2,
          removed: null,
          steps: ["fix"],
          isBeingWritten: true,
          changedAt: "2026-12-24T10:08:00.000Z",
        },
      ],
      count: 1,
      added: 2,
      removed: 0,
    },
  },
  runFileLines: {
    input: { ...run, path: "a.ts", stepId: "fix", round: null },
    answer: {
      ...run,
      stepId: "fix",
      place: { kind: "removed", folder: null },
      round: 1,
      rounds: [1],
      path: "a.ts",
      how: "changed",
      added: 1,
      removed: 1,
      patch: null,
      noLines: "notKnown",
      isCut: false,
      firstLine: null,
      bytesBefore: null,
      bytesNow: null,
    },
  },
  runFilePicture: {
    input: { ...run, path: "boat ü.png", stepId: null, round: null, side: "before" },
    answer: { type: "image/png", width: 640, height: 380, bytes: 3, data: "AAEC" },
  },
  openInProgram: {
    input: { where: { kind: "run", ...run }, path: "a.ts", editor: "vscode", line: 4 },
    answer: {},
  },
};
