// The example of two paths for the browser tests, with a server that the test speaks for.
import { CallError, type MergeResult, type ToMerge } from "@combraton/drawing/views";
import type { Calls } from "@combraton/web";

import { liveExample } from "./liveExample";

/** A difference of a file, as the server sends it. */
export const patch = "--- a\n+++ b\n@@ -1 +1 @@\n-old line\n+new line\n";

/** What the server says a merge would do now. */
export const now: ToMerge = {
  state: "seen-now",
  files: [
    { path: "src/old.ts", how: "removed", patch },
    { path: "a\u202Eb.ts", how: "added", patch: null },
  ],
  notProved: ["“Lint” did not run."],
};

/** A merge that happened. */
export const merged: MergeResult = { result: "merged", files: ["src/old.ts"], kept: null };

/** The example with what was sent kept in `sends`, and each look at the merge in `looks`. */
export function watched(
  name: string,
  answers: Partial<Calls> = {},
  from: (base: Calls) => Partial<Calls> = () => ({}),
) {
  const sends: unknown[] = [];
  const looks: unknown[] = [];
  const live = liveExample(name, (base) => ({
    toMerge: async (input) => {
      looks.push(input);
      return now;
    },
    ...answers,
    ...from(base),
    merge: async (input) => {
      sends.push(input);
      return answers.merge ? answers.merge(input) : merged;
    },
    decideMemory: async (input) => {
      sends.push(input);
      return answers.decideMemory ? answers.decideMemory(input) : {};
    },
  }));
  return { ...live, sends, looks };
}

type Live = ReturnType<typeof liveExample>;
/** Says of the new path that it works, or that it is done. */
export const second = (live: Live, state: "running" | "done") =>
  live.change((run) => (run.path === "second" ? { ...run, state } : run));

/** A call that the server turns down. */
export const refusal = new CallError({
  reason: "cannotRun",
  message: "There is a repository of its own in vendor.",
  nextAction: "Remove it and try again.",
});

/** The comparison as the example has it, until the test makes a new reading fail or wait. */
export function comparing() {
  const way = { isLost: false, held: null as Promise<void> | null };
  const calls = (base: Calls): Partial<Calls> => ({
    compare: async (input) => {
      await way.held;
      if (way.isLost) throw new CallError(refusal);
      return base.compare(input);
    },
  });
  return { way, calls };
}

/** A promise that the test ends when it wants to. */
export function held<Value>(value: Value) {
  let end = () => undefined as void;
  const answer = new Promise<Value>((resolve) => {
    end = () => resolve(value);
  });
  return { answer: () => answer, end: () => end() };
}

type Screen = Awaited<ReturnType<ReturnType<typeof liveExample>["show"]>>;

/** Opens the question of the new path. */
export async function takeSecond(screen: Screen) {
  await screen.getByRole("button", { name: "Take the new path" }).click();
  return screen.getByRole("dialog");
}

/** The merge button of the example: one check did not run, and there are files outside the project. */
export const theMerge = /^Merge with 2 things not proved$/;
/** What the page says once the new path is merged. */
export const mergedWords = "The new path was merged into your folder.";
