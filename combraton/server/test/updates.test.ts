import {
  applyWorkListUpdate,
  applyWorkUpdate,
  type WorkUpdate,
  type WorkView,
} from "@combraton/drawing/views";
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";

import type { WorkRecord } from "../src/records.ts";
import { rowUpdates, workUpdates } from "../src/updates.ts";
import { runView } from "../src/view.ts";
import { workRow, workView } from "../src/work-view.ts";
import { checked, numbered, reviewed, runRecord, started, workflow } from "./examples.ts";
import { makeTestPlace, projectId, watchUntil } from "./testkit.ts";

const work: WorkRecord = {
  workId: "work-1",
  projectId,
  goal: "",
  title: "Mend the login",
  origin: { kind: "person" },
  drawingState: "draft",
  byAgent: null,
  startedFromChat: null,
  startedFromStep: null,
  workflow,
  values: {},
  version: 1,
  sentBack: 0,
  lastChange: null,
  archived: false,
  createdAt: "2026-12-24T09:00:00.000Z",
  updatedAt: "2026-12-24T09:00:00.000Z",
};
const after = (events: readonly RunEvent[], change: Partial<WorkRecord> = {}): WorkView => {
  const run = runRecord();
  return workView({ ...work, ...change }, [{ ...run, view: runView(run, numbered(events)) }]);
};
const kinds = (updates: readonly WorkUpdate[]) =>
  updates.map((update) => (update.type === "step" ? update.step.stepId : update.type));

describe("what goes over the socket", () => {
  it("is only what changed, and brings the page to the same view", () => {
    const moments = [
      ...[[], reviewed.slice(0, 1), reviewed, [...reviewed, started("tests"), checked(1)]].map(
        (events) => after(events),
      ),
      after(reviewed, { title: "Another title" }),
    ];
    let page: WorkView | null = null;
    const sent = moments.map((moment) => {
      const updates = workUpdates(page, moment);
      page = updates.reduce(applyWorkUpdate, page);
      expect(page).toEqual(moment);
      return kinds(updates);
    });
    expect(sent).toEqual([
      ["whole"],
      ["build", "run"],
      ["build", "review", "tests", "run"],
      ["tests"],
      ["tests", "draft"],
    ]);
    expect(workUpdates(after(reviewed), after(reviewed))).toEqual([]);
  });

  it("is a new whole when there is a new run", () => {
    const run = runRecord({ runId: "run-2" });
    const next = workView(work, [runRecord(), run]);
    expect(kinds(workUpdates(after([]), next))).toEqual(["whole"]);
  });

  it("lists the chat that the work began in under the work, once", () => {
    const rowFrom = (chatId: string, view: (change: Partial<WorkRecord>) => WorkView) => {
      const from = { startedFromChat: chatId, startedFromStep: "build" };
      return workRow({ ...work, ...from }, view(from)).chats.filter((one) => one.chatId === chatId);
    };
    const name = workflow.steps.find(({ id }) => id === "build")?.name;
    const listed = { stepId: "build", name, chatId: "chat-1", state: "waiting", endedAt: null };
    expect(rowFrom("chat-1", (from) => workView({ ...work, ...from }, []))).toEqual([listed]);
    // A run that names the same chat lists it itself.
    const ran = after(reviewed).runs[0]?.steps.find(({ chatId }) => chatId !== null);
    expect(rowFrom(ran?.chatId ?? "", (from) => after(reviewed, from))).toHaveLength(1);
  });

  it("says of each chat of a step whether it works, and since when it does no more", () => {
    const endOf = (events: readonly RunEvent[], stepId: string) =>
      workRow(work, after(events)).chats.find((one) => one.stepId === stepId)?.endedAt;
    const build = after(reviewed).runs[0]?.steps.find((step) => step.stepId === "build");
    expect(build?.endedAt).not.toBeNull();
    expect(endOf(reviewed, "build")).toBe(build?.endedAt);
    expect(endOf(reviewed.slice(0, 1), "build")).toBeNull();
    const stateIn = (events: readonly RunEvent[]) =>
      workRow(work, after(events)).chats.find((one) => one.stepId === "build")?.state;
    expect(stateIn(reviewed.slice(0, 1))).toBe("working");
    const back = { type: "sentBack", from: "review", to: "build", round: 1, note: "" } as const;
    expect([stateIn(reviewed), stateIn([...reviewed, back])]).toEqual(["done", "waiting"]);
  });

  it("names the runs that paused on their own, not those that the person stopped", () => {
    const paused = (why: "youStopped" | "agentFailed") => {
      const pause = { type: "paused", stepId: "build", why, text: "Paused." } as const;
      return workRow(work, after([started("build"), pause])).pausedRunIds;
    };
    expect([paused("agentFailed"), paused("youStopped")]).toEqual([["run-1"], []]);
  });

  it("names the chats that worked in a folder that the person removed, never the person's own", () => {
    const { runs, ...view } = after(reviewed);
    const [run] = runs;
    if (!run) throw new Error("No run");
    const chatId = run.steps.find(({ stepId }) => stepId === "build")?.chatId ?? "";
    const without = { ...view, runs: [{ ...run, folderRemoved: true }] };
    expect(workRow(work, after(reviewed)).closedChatIds).toEqual([]);
    expect(workRow(work, without).closedChatIds).toContain(chatId);
    const begunThere = { ...without, startedFromChat: { chatId, stepId: "build" } };
    expect(workRow(work, begunThere).closedChatIds).not.toContain(chatId);
    const tookOver = run.steps.map((step) => ({ ...step, reused: true }));
    const second = { ...view, runs: [{ ...run, steps: tookOver, folderRemoved: true }] };
    expect(workRow(work, second).closedChatIds).toEqual([]);
  });

  it("is one row for the sidebar, with the number of open requests", () => {
    const rowOf = (view: WorkView) => new Map([[view.workId, workRow(work, view)]]);
    const asks: RunEvent = { type: "asked", requestId: "request-1", stepId: "decide" };
    const [before, now] = [rowOf(after(reviewed)), rowOf(after([...reviewed, asks]))];
    const updates = rowUpdates(before, now);
    expect(updates).toMatchObject([
      {
        type: "row",
        row: { requests: 1, requestIds: ["request-1"], state: "needsYou", stepsDone: 2, steps: 4 },
      },
    ]);
    expect(updates.reduce(applyWorkListUpdate, [...before.values()])).toEqual([...now.values()]);
    expect(rowUpdates(now, now)).toEqual([]);
  });
});

it.live("a slow page holds nobody back, and gets what it missed in one go", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveProjectSetup({
          projectId,
          setup: { prepareCommand: null, copyFiles: [] },
        });
        const from = { kind: "workflow", workflow } as const;
        const { workId } = yield* server.createWork({ projectId, goal: "", from, chatId: null });
        const hasFirst = yield* Deferred.make<void>();
        const readsOn = yield* Deferred.make<void>();
        const slow = yield* server.watchWork({ workId }).pipe(
          Stream.tap(() =>
            Deferred.succeed(hasFirst, undefined).pipe(Effect.andThen(Deferred.await(readsOn))),
          ),
          Stream.mapAccum(
            (): WorkView | null => null,
            (shown, update) => {
              const next = applyWorkUpdate(shown, update);
              return [next, [{ update, next }]] as const;
            },
          ),
          Stream.takeUntil(({ next }) => next?.state === "done"),
          Stream.runCollect,
          Effect.forkChild,
        );
        yield* Deferred.await(hasFirst);

        const { runId } = yield* server.startRun({ workId, seen: 1 });
        const events = [...reviewed, started("tests"), checked(0), { type: "finished" } as const];
        for (const event of events) yield* place.runner.push(runId, event);
        const quick = yield* watchUntil(server, workId, ({ state }) => state === "done");
        yield* Deferred.succeed(readsOn, undefined);
        const seen = yield* Fiber.join(slow);
        expect(seen.at(-1)?.next).toEqual(quick);
        // Everything between was left out: the empty work, and then the finished one.
        expect(seen.map(({ update }) => update.type)).toEqual(["whole", "whole"]);
      }),
    );
  }).pipe(Effect.scoped),
);
