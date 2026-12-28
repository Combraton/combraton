// Which step changed files between which two moments, read from what is saved of a run.
import type { FilePoint, RunEvent } from "@combraton/runner";
import { describe, expect, it } from "vite-plus/test";

import { fileWorks } from "../src/file-works.ts";
import { checked, ended, numbered, paused, runRecord, sentBack, started } from "./examples.ts";

const point = (ref: string): FilePoint => ({ folder: "/runs/run-1", ref });
const begins = (stepId: string, ref: string, round = 1): RunEvent =>
  ({ ...started(stepId, round), filesBefore: point(ref) }) as RunEvent;
const prepares = (stepId: string, ref: string, round = 1): RunEvent => ({
  type: "stepStarting",
  stepId,
  round,
  again: false,
  filesBefore: point(ref),
  chatId: null,
});
const worksIn = (events: readonly RunEvent[]) => fileWorks(runRecord(), numbered(events));
/** What a test compares: the step with its round, both moments, and what is known of the names. */
const inShort = (events: readonly RunEvent[]) =>
  worksIn(events).works.map(({ stepId, round, from, to, names, isOpen, isUndone }) =>
    [
      `${stepId} ${round}: ${from?.ref ?? "?"} to ${typeof to === "string" ? to : to.ref}`,
      names === null ? "unknown names" : names.join(" "),
      ...(isOpen ? ["open"] : []),
      ...(isUndone ? ["undone"] : []),
    ].join(", "),
  );

const wrote = (...changedFiles: readonly string[]) => ended("build", { changedFiles });

describe("the works that may have changed files", () => {
  it("go from the files before a step to those before the next one", () => {
    const events = [prepares("build", "a"), begins("build", "a"), wrote("x.ts", "y.ts")];
    expect(inShort(events.slice(0, 1))).toEqual(["build 1: a to now, unknown names, open"]);
    expect(inShort(events.slice(0, 2))).toEqual(["build 1: a to now, unknown names, open"]);
    expect(inShort(events)).toEqual(["build 1: a to now, x.ts y.ts"]);
    const reviewed = [...events, begins("review", "b"), ended("review", { verdict: "approved" })];
    expect(inShort(reviewed)).toEqual(["build 1: a to b, x.ts y.ts"]);
    expect(inShort([...reviewed, begins("tests", "c")])).toEqual([
      "build 1: a to b, x.ts y.ts",
      "tests 1: c to now, unknown names, open",
    ]);
  });

  it("say that a step reads now, and from which files on", () => {
    const events = [begins("build", "a"), wrote("x.ts"), begins("review", "b")];
    expect(worksIn(events).readsFrom).toEqual(point("b"));
    expect(worksIn(events.slice(0, 2)).readsFrom).toBeNull();
    const over = [...events, ended("review", { verdict: "approved", changedFiles: ["note.md"] })];
    expect(worksIn(over).readsFrom).toBeNull();
    // What a review wrote was put back, so it never changed a file.
    expect(inShort(over)).toEqual(["build 1: a to b, x.ts"]);
  });

  it("have the names of a command only when all of them are saved", () => {
    const files = (count: number, added: readonly string[]) => ({
      before: "s1",
      after: "s2",
      changed: { paths: ["old.snap"], count },
      added: { paths: added, count: added.length },
    });
    const check = (saved: object) => ({ ...checked(0), ...saved }) as RunEvent;
    const { files: _files, ...unseen } = checked(0) as Extract<RunEvent, { type: "checkEnded" }>;
    const after = (end: RunEvent) => inShort([begins("tests", "a"), end]);
    expect(after(check({ files: files(1, ["new.log"]) }))).toEqual([
      "tests 1: a to now, old.snap new.log",
    ]);
    expect(after(check({ files: files(21, []) }))).toEqual(["tests 1: a to now, unknown names"]);
    expect(after(unseen)).toEqual(["tests 1: a to now, unknown names"]);
  });

  it("count each round, and forget those that a redo took back", () => {
    const loop = [begins("build", "a"), wrote("x.ts"), sentBack("review", 2)];
    const again = [...loop, begins("build", "b", 2), ended("build", { changedFiles: ["y.ts"] }, 2)];
    expect(inShort(again)).toEqual(["build 1: a to b, x.ts", "build 2: b to now, y.ts"]);
    // The person's "Redo" puts the files back to those before the second round.
    expect(inShort([...again, begins("tests", "c"), begins("build", "b", 3)])).toEqual([
      "build 1: a to b, x.ts",
      "build 2: b to c, y.ts, undone",
      "tests 1: c to b, unknown names, undone",
      "build 3: b to now, unknown names, open",
    ]);
  });

  it("are the same work when the app was started again in the middle", () => {
    const events = [prepares("build", "a"), begins("build", "a"), prepares("build", "a")];
    expect(inShort(events)).toEqual(["build 1: a to now, unknown names, open"]);
  });

  it("are not open any more once the run stands still or is over", () => {
    const stopped = [begins("build", "a"), paused("crashed", "build")];
    expect(inShort(stopped)).toEqual(["build 1: a to now, unknown names"]);
    expect(inShort([begins("build", "a"), { type: "ended" }])).toEqual([
      "build 1: a to now, unknown names",
    ]);
  });

  it("of an old run or of the first path have names and no moments", () => {
    expect(inShort([started("build"), wrote("x.ts")])).toEqual(["build 1: ? to now, x.ts"]);
    const taken = { files: point("a"), events: [{ ...numbered([wrote("x.ts")])[0]!, number: 0 }] };
    const run = runRecord({ plan: { ...runRecord().plan, taken } });
    const { works } = fileWorks(run, numbered([begins("tests", "b")]));
    expect(works.map(({ stepId, from, isTaken }) => [stepId, from, isTaken])).toEqual([
      ["build", null, true],
      ["tests", point("b"), false],
    ]);
  });
});
