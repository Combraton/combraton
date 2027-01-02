import { describe, expect, it } from "@effect/vitest";

import { works } from "../../examples/works.ts";
import { endWords, folderSentence, proofWords } from "./run-end-words.ts";

const work = works.get("done");
const run = work?.runs.at(-1);
if (!work || !run) throw new Error('There is no example "done".');
const files = ["src/notify.ts"];

describe("what a finished drawing says about the person's folder", () => {
  it("says that the changes are not there yet, until they are merged", () => {
    expect(folderSentence(work.runs, run, files)).toBe("Finished. Not in your folder yet.");
    const merged = { ...run, mergedAt: "2026-03-02T10:00:00.000Z" };
    expect(folderSentence([merged], merged, files)).toBe("Merged into your folder.");
  });

  it("says that a path that was ended early and merged is in the folder", () => {
    const merged = { ...run, state: "ended" as const, mergedAt: "2026-03-02T10:00:00.000Z" };
    expect(folderSentence([merged], merged, files)).toBe("Merged into your folder.");
  });

  it("says when no file was changed, and nothing while that is not known yet", () => {
    expect(folderSentence(work.runs, run, [])).toBe(
      "Finished. No file was changed in this project's folder.",
    );
    expect(folderSentence(work.runs, run, undefined)).toBeNull();
  });

  it("says on the other path that it can no longer be merged", () => {
    const other = {
      ...run,
      runId: "run-9",
      path: "second" as const,
      mergedAt: "2026-03-02T10:00:00.000Z",
    };
    expect(folderSentence([run, other], run, files)).toBe(
      "You took the new path, so this one can no longer be merged.",
    );
  });

  it("says nothing of the folder before the end, or of a run that was given up", () => {
    for (const state of ["running", "needsYou", "paused", "ended"] as const) {
      expect(folderSentence(work.runs, { ...run, state }, files)).toBeNull();
    }
  });

  it("says that there is an answer when no file was changed, and keeps what nobody checked", () => {
    const none = folderSentence(work.runs, run, []);
    const now = "Finished. Not everything was checked. No command proved it.";
    const proof = "Not everything was checked. No command proved it.";
    expect(endWords(none, now, true)).toEqual({
      title: "Finished. You have an answer.",
      line: `Nothing to merge. ${proof}`,
    });
    expect(endWords(none, now, false)).toEqual({ title: none, line: proof });
    // The result is still being read, so the run's own sentence stands there.
    expect(endWords(none, now, null)).toEqual({ title: null, line: "" });
    // Where files wait for a merge, that is said, with or without an answer.
    const waits = folderSentence(work.runs, run, files);
    expect(endWords(waits, now, true)).toEqual({ title: waits, line: proof });
  });

  it("keeps what the run said about its proof, without a second Finished", () => {
    expect(proofWords('Finished. "All tests" passed.')).toBe('"All tests" passed.');
    expect(proofWords("Finished. No command proved it.")).toBe("No command proved it.");
  });
});
