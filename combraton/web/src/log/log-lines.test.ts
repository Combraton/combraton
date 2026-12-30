import { withoutAWord } from "@combraton/drawing";
import type { OpenRequest, RunLog, RunLogEvent } from "@combraton/drawing/views";
import { describe, expect, it } from "vite-plus/test";

import { minute, runAt, step } from "../../examples/story.ts";
import { logLines } from "./log-lines.tsx";

const run = runAt("", []);
const question = run.workflow.steps.find(({ kind }) => kind === "question")!.id;
const linesOf = (...events: readonly RunLogEvent[]): RunLog["lines"] =>
  events.map((event, index) => ({ number: index + 1, at: minute(index), event }));
const wordsOf = (event: RunLogEvent) => logLines(run, linesOf(event))[0]?.words ?? "";
const check = {
  type: "check",
  stepId: "tests",
  round: 1,
  command: "npm test",
  milliseconds: 1,
  output: "the end",
  missing: 0,
  cutOff: false,
} as const;

describe("the lines of a run", () => {
  it("keep each question that was asked before the open one", () => {
    const asked = { type: "asked", stepId: question, text: "How long?" } as const;
    const back = { type: "answered", stepId: question, text: "Sent it back: no" } as const;
    const open: OpenRequest = {
      kind: "question",
      requestId: "r",
      stepId: question,
      title: "How long?",
      answers: [],
      canSendBack: true,
    };
    const all = linesOf(asked, back, asked);
    const noStep = { ...run, steps: [] };
    expect(logLines({ ...noStep, requests: [open] }, all).map(({ key }) => key)).toEqual(
      logLines(noStep, all)
        .slice(0, 2)
        .map(({ key }) => key),
    );
    expect(logLines(noStep, all)).toHaveLength(3);
  });

  it("can be found by every word that the page shows of them", () => {
    expect(wordsOf({ ...check, exitCode: 1 })).toMatch(/Ran npm test exit 1 Failed\nthe end/);
    expect(wordsOf({ ...check, exitCode: 0 })).toContain("Passed");
    expect(wordsOf({ ...check, exitCode: 1, line: "1 of 38 tests failed." })).toContain(
      "exit 1 1 of 38 tests failed\n",
    );
    expect(wordsOf({ type: "asked", stepId: question, text: "How?" })).toContain("Asked you: How?");
    expect(wordsOf({ type: "note", stepId: "build", text: "One key" })).toContain(
      "Saved a note: One key",
    );
    const paused = { type: "paused", stepId: "tests", text: "It failed.", byYou: false } as const;
    expect(wordsOf(paused)).toContain("Paused. It failed.");
    const goesOn = { type: "continued", stepId: "tests", redo: false, note: "" } as const;
    expect(wordsOf(goesOn)).toContain("You let the run go on.");
  });

  it("say who ended the run: you, or its schedule at the limit", () => {
    const byLimit = (atLimit: number) => wordsOf({ type: "ended", atLimit }).trim();
    expect(wordsOf({ type: "ended" }).trim()).toBe("You ended the run.");
    expect(byLimit(60)).toBe("After 60 minutes of work the schedule ended the run.");
    expect(byLimit(1)).toBe("After 1 minute of work the schedule ended the run.");
  });

  it("name a command that the app allowed by itself, and not as something that you said", () => {
    const yes = {
      type: "allowedByItself",
      stepId: "build",
      command: "npm i",
      folder: ".",
    } as const;
    const [line] = logLines(run, linesOf(yes));
    expect(line?.words).toContain(
      "Allowed by itself, because you allowed this command for this run: npm i in the folder of the run",
    );
    expect(line?.is).toBe("other");
    // Nothing in a command may hide from the person.
    expect(wordsOf({ ...yes, command: "npm\u200b i" })).toContain("npm<U+200B> i");
  });

  it("tell what each agent handed in, for a chat that shows nothing else", () => {
    const steps = [
      step("read", "done"),
      step("errors", "done", { line: withoutAWord }),
      step("plan", "done", { reused: true }),
      step("window", "done"),
      step("review", "done", { line: "Not approved: Use one key." }),
      step("build", "working"),
    ];
    const own = logLines({ ...run, steps }, []);
    expect(own.map(({ silentChat, at, is }) => [silentChat, at, is])).toEqual([
      ["chat-read", steps[0]?.endedAt, "said"],
      ["chat-errors", steps[1]?.endedAt, "said"],
      ["chat-review", steps[4]?.endedAt, "said"],
    ]);
    expect(own.map(({ words }) => words.split("\n")[1])).toEqual([
      "Handed in: Found three places that send messages. None of them tries again.",
      "Finished without a word about it",
      "Not approved: Use one key.",
    ]);
  });

  it("say when only the end of an output is in them", () => {
    const [cut, whole] = logLines(
      run,
      linesOf({ ...check, exitCode: 1, missing: 9 }, { ...check, exitCode: 0 }),
    );
    expect(cut?.isCut).toBe(true);
    expect(whole?.isCut).toBe(false);
  });
});
