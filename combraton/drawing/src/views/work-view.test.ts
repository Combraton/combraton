import { describe, expect, it } from "vite-plus/test";

import { example, step } from "../../test/examples.ts";
import { type WorkView, applyWorkListUpdate, applyWorkUpdate } from "./work-view.ts";

const { row, run, work } = example;
const other = { ...run, runId: "run-2" };
const before: WorkView = { ...work, runs: [run, other] };

describe("applyWorkUpdate", () => {
  it("takes the whole work, also when there was none", () => {
    expect(applyWorkUpdate(null, { type: "whole", work })).toBe(work);
  });

  it("changes nothing before the whole work came", () => {
    const update = { type: "step", runId: "run-1", step: step("fix") } as const;
    expect(applyWorkUpdate(null, update)).toBeNull();
  });

  it("changes one step of one run and keeps the other objects", () => {
    const done = step("fix", { state: "done", line: "Mended the date" });
    const after = applyWorkUpdate(before, { type: "step", runId: "run-1", step: done });
    expect(after?.runs[0]?.steps).toEqual([done, step("review")]);
    expect(after?.runs[0]?.steps[1]).toBe(run.steps[1]);
    expect(after?.runs[1]).toBe(other);
  });

  it("changes a run and keeps its drawing and steps", () => {
    const { workflow: _workflow, steps: _steps, ...rest } = run;
    const after = applyWorkUpdate(before, {
      type: "run",
      run: { ...rest, state: "done", now: "Everything is done." },
    });
    expect(after?.runs[0]).toEqual({ ...run, state: "done", now: "Everything is done." });
    expect(after?.runs[1]).toBe(other);
  });

  it("takes away what a run has no more", () => {
    const { workflow: _workflow, steps: _steps, ...rest } = run;
    const allowed = { requestId: "1", stepId: "fix", command: "npm test", folder: "/a" };
    const had: WorkView = { ...work, runs: [{ ...run, allowedForRun: [allowed] }] };
    expect(applyWorkUpdate(had, { type: "run", run: rest })?.runs[0]).toEqual(run);
  });

  it("changes the draft and keeps the runs", () => {
    const { runs: _runs, ...rest } = before;
    const after = applyWorkUpdate(before, { type: "draft", work: { ...rest, title: "New" } });
    expect(after).toEqual({ ...before, title: "New" });
    expect(after?.runs).toBe(before.runs);
  });

  it("changes nothing for a run or step it does not know", () => {
    const unknownRun = { type: "step", runId: "run-9", step: step("fix") } as const;
    const unknownStep = { type: "step", runId: "run-1", step: step("other") } as const;
    expect(applyWorkUpdate(before, unknownRun)).toEqual(before);
    expect(applyWorkUpdate(before, unknownStep)).toEqual(before);
  });
});

describe("applyWorkListUpdate", () => {
  const second = { ...row, workId: "work-2" };

  it("takes the whole list", () => {
    expect(applyWorkListUpdate([row], { type: "whole", rows: [second] })).toEqual([second]);
  });

  it("changes a row in its place", () => {
    const changed = { ...second, title: "New" };
    const after = applyWorkListUpdate([row, second], { type: "row", row: changed });
    expect(after).toEqual([row, changed]);
    expect(after[0]).toBe(row);
  });

  it("puts a new row first", () => {
    expect(applyWorkListUpdate([row], { type: "row", row: second })).toEqual([second, row]);
  });
});
