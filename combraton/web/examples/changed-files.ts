// Runs with many kinds of changed files: written now, new, moved, gone, far too large, no text.
import type { RunFile, RunFileLines, RunFiles, RunPlace } from "@combraton/drawing/views";

import { boat } from "./boat.ts";
import { type Answers, fails, type Lane, slowly } from "./lane.ts";
import { minute, runAt, step, work } from "./story.ts";

const copy: RunPlace = { kind: "copy", folder: "/runs/fernpost" };

/** One changed file, as the server lists it. */
export const changedFile = (path: string, change: Partial<RunFile> = {}): RunFile => ({
  path,
  how: "changed",
  added: 1,
  removed: 1,
  steps: ["build"],
  isBeingWritten: false,
  changedAt: minute(20),
  ...change,
});

const sumOf = (files: readonly RunFile[], side: "added" | "removed") =>
  files.reduce((sum, file) => sum + (file[side] ?? 0), 0);

/** The list of these files, with the sums that the server would send. */
export const filesOf = (
  runId: string,
  files: readonly RunFile[],
  change: Partial<RunFiles> = {},
): RunFiles => ({
  runId,
  place: copy,
  files,
  count: files.length,
  added: sumOf(files, "added"),
  removed: sumOf(files, "removed"),
  ...change,
});

/** The lines of one of them, for the whole run. */
export const linesOf = (
  runId: string,
  { path, how, added, removed, movedFrom }: RunFile,
  change: Partial<RunFileLines> = {},
): RunFileLines => ({
  runId,
  place: copy,
  stepId: null,
  round: null,
  rounds: [],
  path,
  how,
  added,
  removed,
  ...(movedFrom === undefined ? {} : { movedFrom }),
  patch: null,
  noLines: null,
  isCut: false,
  firstLine: null,
  bytesBefore: 480,
  bytesNow: 493,
  ...change,
});

/** Three places in one file, the first of them at line 17. */
export const queuePatch = `--- a/src/notify/queue.ts
+++ b/src/notify/queue.ts
@@ -16,5 +16,7 @@
 export async function handleFailed(message) {
-  const parcel = await findParcel(message.id)
-  await send(parcel)
-  return ok()
+  const first = await rememberMessage(message.id)
+  if (!first) return ok()
+  const parcel = await findParcel(message.id)
+  await queueRetry(parcel)
+  return ok()
 }
@@ -40,2 +42,2 @@
-const tries = 1
+const tries = 5
 const wait = 30
@@ -61 +63 @@
-export const queue = null
+export const queue = makeQueue()
`;

const written = [
  changedFile("src/notify/queue.ts", { added: 24, removed: 9, isBeingWritten: true }),
  changedFile("src/notify/send.ts", { added: 11, removed: 4 }),
  changedFile("tests/notify/sent-twice.test.ts", { how: "added", added: 38, removed: 0 }),
  changedFile("scripts/retry-now.ts", { how: "added", added: 52, removed: 0 }),
  changedFile("notes/retry-rules.md", { how: "added", added: 31, removed: 0 }),
];

const deep =
  "src/notify/providers/northern-harbour-bank/incoming-notes/version-two/repeated-messages";
const hard = [
  changedFile("tests/data/old-parcels.csv", { how: "added", added: 48210, removed: 0 }),
  changedFile("emails/pictures/parcel.png", { added: null, removed: null }),
  changedFile(`${deep}/handle-failed-message-with-no-reply.test.ts`, { added: 38, removed: 0 }),
  changedFile("src/notify/retry.ts", {
    how: "renamed",
    movedFrom: "src/notify/again.ts",
    added: 0,
    removed: 0,
  }),
  changedFile("src/notify/unknown.ts", { steps: [] }),
  changedFile("data/parcels.db", { added: null, removed: null }),
  changedFile("src/notify/old-send.ts", {
    how: "removed",
    added: 0,
    removed: 2,
    changedAt: null,
  }),
];

const first = "@@ -0,0 +1,3 @@\n+id,sent,failed\n+1,yes,no\n+2,no,yes\n";
const gone = "@@ -1,2 +0,0 @@\n-export const send = () => undefined\n-export const again = send\n";

/** What the lines of a file with trouble say. Every other one shows three places. */
const special: Readonly<Record<string, Partial<RunFileLines>>> = {
  "tests/data/old-parcels.csv": { patch: first, isCut: true, firstLine: 1, bytesBefore: null },
  "emails/pictures/parcel.png": { noLines: "notText", bytesBefore: 41_984, bytesNow: 38_912 },
  "data/parcels.db": { noLines: "tooLarge", bytesBefore: 73_400_320, bytesNow: 104_857_600 },
  "src/notify/retry.ts": { noLines: "sameText" },
  "src/notify/unknown.ts": { noLines: "notKnown", how: null, added: null, removed: null },
  "src/notify/old-send.ts": { patch: gone, bytesNow: null },
};

/** Answers for a run with these files. Each picture among them is that of a boat. */
export const answersFor = (
  files: readonly RunFile[],
  change: Partial<RunFiles> = {},
): Pick<Required<Answers>, "runFiles" | "runFileLines" | "runFilePicture"> => ({
  runFilePicture: ({ side }) => Promise.resolve(boat[side]),
  runFiles: ({ runId }) => Promise.resolve(filesOf(runId, files, change)),
  runFileLines: ({ runId, path }) =>
    Promise.resolve(
      linesOf(
        runId,
        files.find((file) => file.path === path) ?? changedFile(path),
        special[path] ?? { patch: queuePatch, firstLine: 17 },
      ),
    ),
});

const builds = runAt("Codex builds the retry queue.", [
  step("build", "working", { line: "Working", doing: "Writing queue.ts" }),
]);
const finished = runAt("Finished.", []);

const nobodyLeft = fails("Nobody could look at the files.", "Look whether the disk is there.");

/** The examples of changed files. */
export const changedFiles: Lane = {
  works: [
    work("files", { runs: [builds] }),
    work("files-none", { runs: [builds] }),
    work("files-hard", { runs: [builds] }),
    work("files-slow", { runs: [builds] }),
    work("files-failed", { runs: [builds] }),
    work("files-many", { runs: [builds] }),
    work("files-merged", { runs: [{ ...finished, state: "done", mergedAt: minute(40) }] }),
    work("files-removed", { runs: [{ ...finished, state: "done", folderRemoved: true }] }),
  ],
  pages: {},
  answers: {
    files: answersFor(written),
    "files-none": answersFor([]),
    "files-hard": answersFor(hard),
    "files-slow": { runFiles: slowly(filesOf("files-slow-run", written), 60_000) },
    "files-failed": { runFiles: nobodyLeft },
    "files-many": answersFor(
      Array.from({ length: 2000 }, (_, index) => changedFile(`src/page-${index}.ts`)),
      { count: 2431 },
    ),
    "files-merged": answersFor(written.slice(1), {
      place: { kind: "project", folder: "/code/fernpost" },
    }),
    "files-removed": answersFor(written.slice(1), { place: { kind: "removed", folder: null } }),
  },
};
