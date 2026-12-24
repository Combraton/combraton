import type { RunView, WorkView } from "@combraton/drawing/views";
import { describe, expect, it } from "@effect/vitest";

import { minute } from "../../examples/story.ts";
import { works } from "../../examples/works.ts";
import { timelineOf } from "./timeline.ts";

const of = (name: string): { readonly work: WorkView; readonly run: RunView } => {
  const work = works.get(name);
  const run = work?.runs[0];
  if (!work || !run) throw new Error(`There is no example "${name}" with a run.`);
  return { work, run };
};

const at = (count: number) => Date.parse(minute(count));
const minutes = (milliseconds: number) => milliseconds / 60_000;

const timeline = (name: string, now = at(40)) => {
  const { work, run } = of(name);
  return timelineOf(work, run, now);
};

describe("the line of time of a run", () => {
  it("has every step in the order it started, the ones not started last", () => {
    const { rows } = timeline("question");
    expect(rows.map((row) => [row.name, row.span === null])).toEqual([
      ["Read how sending works", false],
      ["Look at sending errors", false],
      ["Plan the retry rules", false],
      ["How long to try", false],
      ["Build the retry queue", true],
      ["Review the change", true],
      ["Notification tests", true],
    ]);
  });

  it("lets a step that still works reach to now", () => {
    const { rows, whole } = timeline("running");
    const read = rows.find((row) => row.stepId === "read");
    expect(read?.span).toEqual({ from: at(0), to: at(40) });
    expect(whole).toEqual({ from: at(0), to: at(40) });
  });

  it("ends a finished run at its end, whatever the time is now", () => {
    expect(timeline("done", at(59)).whole).toEqual({ from: at(0), to: at(31) });
  });

  it("shows where the run waited for the person: a question of the drawing", () => {
    const { rows, waited } = timeline("done");
    const question = rows.find((row) => row.stepId === "window");
    expect(question?.waits).toBe(true);
    expect(minutes(waited)).toBe(3);
  });

  it("does not count an agent's working time as waiting, and says what it asks for", () => {
    for (const [example, asks] of [
      ["permission", "Permission"],
      ["agent-question", "Question"],
    ] as const) {
      const { rows, waited } = timeline(example);
      const asking = rows.find((row) => row.asks !== null);
      expect(asking).toMatchObject({ asks, waits: false });
      const questions = rows.filter((row) => row.waits && row.span);
      const theirs = questions.reduce((sum, row) => sum + row.span!.to - row.span!.from, 0);
      expect(waited).toBe(theirs);
    }
  });

  it("shows a pause as its own line, from when the step ended until now", () => {
    const { rows, waited } = timeline("failed", at(50));
    const pause = rows.find((row) => row.name === "Paused");
    expect(pause).toMatchObject({ stepId: "tests", waits: true });
    expect(pause?.span).toEqual({ from: at(27), to: at(50) });
    // The question before it and the pause after it, counted once each.
    expect(minutes(waited)).toBe(3 + 23);
  });
});
