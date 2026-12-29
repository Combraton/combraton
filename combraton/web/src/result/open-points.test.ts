import { keysHidden } from "@combraton/drawing";
import type { RunResult, ToldFileView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { runAt, step } from "../../examples/story.ts";
import { openPoints } from "./open-points.ts";
import { nothingToMerge, toldAbout } from "./result-words.ts";

const told = (change: Partial<ToldFileView> = {}): ToldFileView => ({
  path: "~/notes/cause.md",
  what: "",
  stepId: "build",
  name: "Build the retry queue",
  state: "there",
  opens: "/home/ana/notes/cause.md",
  kind: "file",
  size: 12,
  changedAt: null,
  changedSinceStart: null,
  ...change,
});
const result = (change: Partial<RunResult> = {}): RunResult => ({
  runId: "run-1",
  answer: null,
  files: [],
  open: [],
  ...change,
});
const noted = (...notChecked: string[]) =>
  runAt("Finished.", [step("review", "done", { notChecked })]);

describe("what is not checked", () => {
  it("is quoted when an agent wrote it, with the agent and the step", () => {
    const words = "I could not see the settings of the provider";
    const open = [`Not checked in “Review the change”: ${words}.`];
    expect(openPoints(noted(words), result({ open }))).toEqual([
      { words: `“${words}”`, source: "Claude Code wrote this in “Review the change”." },
    ]);
  });

  it("says of the app's own lines that the app saw it, in the order of the server", () => {
    const open = ["“Notification tests” did not pass.", "No command checked this work."];
    const source = "The app saw this in the run.";
    expect(openPoints(noted(), result({ open }))).toEqual(open.map((words) => ({ words, source })));
  });

  it("drops no line that it cannot place, and shows none twice", () => {
    // The step says it twice, and the server knows one more that this page has not heard of yet.
    const line = (words: string) => `Not checked in “Review the change”: ${words}.`;
    const open = [line("One"), line("One"), line("Two")];
    const points = openPoints(noted("One", "One"), result({ open }));
    expect(points.map(({ words }) => words)).toEqual(["“One”", "“One”", line("Two")]);
    // An agent wrote that one, so the app must not say that it saw it.
    expect(points.at(-1)?.source).toBe("An agent wrote this in the run.");
  });

  it("shows a line once when its step was renamed after the run began", () => {
    // The run keeps the name it was started with, and the page can know the step by a newer one.
    const open = ["Not checked in “Look at the change”: One."];
    expect(openPoints(noted("One"), result({ open }))).toEqual([
      { words: "“One”", source: "Claude Code wrote this in “Review the change”." },
    ]);
  });

  it("shows a line with a key once, whether the server hid it already or not", () => {
    const key = ["sk", "ant", "Zq7Vn2KdLw9XbTr4Yc8M"].join("-");
    const note = `I did not try ${key}`;
    const line = `Not checked in “Review the change”: ${note}.`;
    // A receipt that an older version saved has it as it was, and so has a run of then.
    for (const [own, open] of [
      [note, line],
      [keysHidden(note), line],
      [note, keysHidden(line)],
    ] as const) {
      const points = openPoints(noted(own), result({ open: [open] }));
      expect(points).toHaveLength(1);
      expect(points[0]?.words).toBe(`“${keysHidden(note)}”`);
    }
    expect(keysHidden(note)).not.toContain(key);
  });

  it("keeps the lines of two steps with one name apart, also when they say the same", () => {
    const run = runAt("Finished.", [
      step("review", "done", { notChecked: ["One", "Two"] }),
      step("build", "done", { notChecked: ["One"] }),
    ]);
    const twins = {
      ...run,
      workflow: {
        ...run.workflow,
        steps: run.workflow.steps.map((one) =>
          one.id === "build" || one.id === "review" ? { ...one, name: "Work" } : one,
        ),
      },
    };
    const line = (words: string) => `Not checked in “Work”: ${words}.`;
    const points = openPoints(twins, result({ open: [line("One"), line("One"), line("Two")] }));
    expect(points).toEqual([
      { words: "“One”", source: "Codex wrote this in “Work”." },
      { words: "“One”", source: "Claude Code wrote this in “Work”." },
      { words: "“Two”", source: "Claude Code wrote this in “Work”." },
    ]);
  });

  it("still quotes an agent when the server's list has not come with it", () => {
    expect(openPoints(noted("One"), result())).toHaveLength(1);
  });

  it("holds no key", () => {
    const key = "sk-live-abcdefghijklmnop1234";
    const open = [`“Notification tests” passed, but it changed files itself: ${key}.`];
    const points = openPoints(noted(`I used ${key}`), result({ open, files: [told()] }));
    expect(JSON.stringify(points)).not.toContain(key);
    expect(points).toHaveLength(3);
  });

  it("names the files outside, who told of them, and how far the app looked", () => {
    const last = (files: readonly ToldFileView[]) => openPoints(noted(), result({ files })).at(-1);
    expect(last([told()])).toEqual({
      words: "1 file outside the project.",
      source: "Codex told us about it. The app only looked whether it is there.",
    });
    expect(last([told({ stepId: "plan" }), told({ state: "gone", opens: null })])).toEqual({
      words: "2 files outside the project.",
      source:
        "Claude Code and Codex told us about them. The app only looked whether they are there.",
    });
    const unseen = told({ state: "notLooked", opens: null });
    expect(last([unseen])?.source).toBe("Codex told us about it. The app did not look at it.");
    expect(last([unseen, told()])?.source).toBe(
      "Codex told us about them. The app only looked whether some of them are there.",
    );
  });
});

describe("the words about one file outside", () => {
  it("say what the agent said it is, and only what the app saw", () => {
    const of = (change: Partial<ToldFileView>) => toldAbout(told(change));
    expect(of({ what: "the cause" })).toBe("the cause");
    expect(of({ state: "gone", what: "the cause" })).toBe("the cause. It is not there now.");
    expect(of({ state: "notLooked" })).toBe("The app did not look whether it is there.");
    expect(of({ changedSinceStart: false })).toBe("It is older than this run.");
    expect(of({ kind: "link" })).toBe("It is a link to another place.");
    expect(of({ changedSinceStart: true })).toBe("");
  });
});

describe("a run that changed no file", () => {
  it("says what it gave in place of files, and never more than there is", () => {
    const no = "No file was changed in this project's folder, so there is nothing to merge.";
    const answer = {
      stepId: "build",
      name: "Build",
      agent: "codex",
      line: "Done.",
      said: null,
      reused: false,
    } as const;
    const gave = (change: Partial<RunResult>) => nothingToMerge(result(change));
    expect(gave({ answer, files: [told(), told()] })).toBe(
      `${no} What this run gave you is the answer and the 2 files that it told of.`,
    );
    expect(gave({ answer })).toBe(`${no} What this run gave you is the answer.`);
    expect(gave({ files: [told()] })).toBe(
      `${no} What this run gave you is the file that it told of.`,
    );
    expect(gave({})).toBe(no);
  });
});
