import { checkWorkflow } from "@combraton/drawing";
import { WorkRow, WorkState, WorkView } from "@combraton/drawing/views";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "@effect/vitest";

import { callsOf } from "./fake-server.ts";
import { pickupWorkflow, twelveSteps, twoChecks } from "./pickup.ts";
import { agentDrawings, templates } from "./start.ts";
import { lanes, rows, works } from "./works.ts";

const isWork = Schema.is(WorkView);
const isRow = Schema.is(WorkRow);

describe("the examples", () => {
  it("are what the server would send", () => {
    expect([...works.values()].filter((work) => !isWork(work))).toEqual([]);
    expect(rows.filter((row) => !isRow(row))).toEqual([]);
  });

  it("have drawings that can run", () => {
    const drawings = [
      pickupWorkflow,
      twelveSteps,
      twoChecks,
      ...["large-run", "large-twenty", "twenty-steps"].map((name) => works.get(name)?.workflow),
      ...Object.values(agentDrawings),
      ...templates.map(({ workflow }) => workflow),
    ];
    expect(drawings.filter((drawing) => !checkWorkflow(drawing, "person").canRun)).toEqual([]);
    expect(templates).toHaveLength(7);
  });

  it("have the largest drawing, one that keeps every rule for an agent that draws", () => {
    const largest = works.get("twenty-steps")?.workflow;
    expect(largest?.steps).toHaveLength(20);
    expect(checkWorkflow(largest, "agent").problems).toEqual([]);
  });

  it("have names of their own, in all lanes together", () => {
    const names = lanes.flatMap((lane) => [
      ...lane.works.map(({ workId }) => workId),
      ...Object.keys(lane.pages),
    ]);
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
    const answered = lanes.flatMap((lane) => Object.keys(lane.answers));
    expect(answered.filter((name) => !names.includes(name))).toEqual([]);
  });

  it("have every state a person can meet", () => {
    const states = new Set([...works.values()].map(({ state }) => state));
    expect(WorkState.literals.filter((state) => state !== "ended" && !states.has(state))).toEqual(
      [],
    );
    const requests = [...works.values()].flatMap(({ runs }) => runs.flatMap((run) => run.requests));
    expect(new Set(requests.map(({ kind }) => kind))).toEqual(
      new Set(["question", "permission", "agentQuestion"]),
    );
  });

  it("can answer in their own way, also with an error", async () => {
    const goal = { projectId: "fernpost", goal: "", chatId: null } as const;
    const from = { kind: "agent", agent: "claude", model: null } as const;
    await expect(callsOf("start").createWork({ ...goal, from })).resolves.toEqual({
      workId: "drawing",
    });
    await expect(callsOf("start-error").createWork({ ...goal, from })).rejects.toMatchObject({
      reason: "noCommit",
    });
    expect(callsOf("start-error")).toBe(callsOf("start-error"));
  });
});
