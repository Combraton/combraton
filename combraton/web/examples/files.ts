// The files that every run of the examples changed: one, with its lines.
import type { Calls } from "../src/index.ts";
import { nothing } from "./lane.ts";

const place = { kind: "copy", folder: "/runs/fernpost" } as const;
const file = { path: "src/notify/send.ts", how: "changed", added: 1, removed: 1 } as const;
const patch = `--- a/src/notify/send.ts
+++ b/src/notify/send.ts
@@ -12 +12 @@
-  await send(parcel);
+  await retry(() => send(parcel));
`;

/** The same answer for every run, so that each example can show its files. */
export const filesAnswers = {
  runFiles: ({ runId }) =>
    Promise.resolve({
      runId,
      place,
      files: [{ ...file, steps: ["build"], isBeingWritten: false, changedAt: null }],
      count: 1,
      added: 1,
      removed: 1,
    }),
  runFileLines: ({ runId, stepId, round }) =>
    Promise.resolve({
      runId,
      place,
      stepId,
      round,
      rounds: [1],
      ...file,
      patch,
      noLines: null,
      isCut: false,
      firstLine: 12,
      bytesBefore: 480,
      bytesNow: 493,
    }),
  // The one changed file is no picture.
  runFilePicture: () =>
    Promise.resolve({ noPicture: "notPicture", width: null, height: null, bytes: 480 }),
  openInProgram: nothing,
} satisfies Partial<Calls>;
