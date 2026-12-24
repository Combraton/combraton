import { checkWorkflow } from "@combraton/drawing";
import { WorkRow, WorkView } from "@combraton/drawing/views";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "@effect/vitest";

import { agentDrawings, templates } from "./answers.ts";
import { pickupWorkflow, twelveSteps } from "./pickup.ts";
import { rows, works } from "./works.ts";

const isWork = Schema.is(WorkView);
const isRow = Schema.is(WorkRow);

describe("the examples", () => {
  it("are what the server would send", () => {
    expect([...works.values()].filter((work) => !isWork(work))).toEqual([]);
    expect(rows.filter((row) => !isRow(row))).toEqual([]);
  });

  it("have drawings that can run", () => {
    const drawings = [pickupWorkflow, twelveSteps, ...Object.values(agentDrawings)];
    expect(drawings.flatMap((drawing) => checkWorkflow(drawing, "person").problems)).toEqual([]);
    expect(templates).toHaveLength(6);
  });

  it("have every state a person can meet", () => {
    expect([...works.keys()]).toEqual([
      "draft",
      "drawing",
      "could-not-draw",
      "running",
      "question",
      "permission",
      "agent-question",
      "second-round",
      "stopped",
      "prepare-failed",
      "done",
      "two-paths",
      "twelve-steps",
      "one-step",
    ]);
  });
});
