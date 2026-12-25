// What the page and the receipt say of a command that is allowed for the run.
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { receiptOf } from "../src/receipt.ts";
import { runView } from "../src/view.ts";
import {
  allowedAgain,
  allowsForRun,
  asksForCommand,
  numbered,
  permission,
  runRecord,
  started,
} from "./examples.ts";
import { makeTestPlace, runStateIs, startWork, watchUntil } from "./testkit.ts";

const viewOf = (...events: readonly RunEvent[]) =>
  runView(runRecord(), numbered([started("build"), ...events]));
const allowed = {
  requestId: "request-1",
  stepId: "build",
  command: "npm install",
  folder: "/runs/run-1",
};
const [asked, yes] = [asksForCommand("request-1"), allowsForRun("request-1")];

describe("the page", () => {
  it("offers it only for a command that is known as a whole", () => {
    expect(viewOf(asked).requests).toMatchObject([{ canAllowForRun: true }]);
    expect(viewOf(asked).requests[0]).not.toHaveProperty("wholeCommand");
    expect(viewOf(permission).requests[0]).not.toHaveProperty("canAllowForRun");
  });

  it("shows what is allowed until it is taken back or the run is over", () => {
    expect(viewOf(asked)).not.toHaveProperty("allowedForRun");
    expect(viewOf(asked, yes).allowedForRun).toEqual([allowed]);
    const back: RunEvent = { type: "permissionTakenBack", requestId: "request-1" };
    expect(viewOf(asked, yes, back)).not.toHaveProperty("allowedForRun");
    expect(viewOf(asked, yes, { type: "ended" })).not.toHaveProperty("allowedForRun");
    const ended = runRecord({ endedAt: "2026-12-24T11:00:00.000Z" });
    const events = numbered([started("build"), asked, yes]);
    expect(runView(ended, events)).not.toHaveProperty("allowedForRun");
  });

  it("tells each yes of the app with its time, and never asks for it", () => {
    const view = viewOf(asked, yes, allowedAgain("request-2"), allowedAgain("request-3"));
    expect(view).toMatchObject({ state: "running", requests: [] });
    expect(view.allowedByItself).toEqual([
      {
        stepId: "build",
        command: "npm install",
        at: ["2026-12-24T10:04:00.000Z", "2026-12-24T10:05:00.000Z"],
      },
    ]);
    expect(view.steps[0]).toMatchObject({ state: "working" });
  });

  it("closes a request that waited beside it", () => {
    const view = viewOf(asked, asksForCommand("request-2"), yes, allowedAgain("request-2"));
    expect(view).toMatchObject({ state: "running", requests: [] });
  });

  it("asks when a yes of the app did not reach the agent, and does not count it", () => {
    const view = viewOf(asked, yes, allowedAgain("request-2"), asksForCommand("request-2"));
    expect(view).toMatchObject({ state: "needsYou", requests: [{ requestId: "request-2" }] });
    expect(view).not.toHaveProperty("allowedByItself");
  });
});

describe("the receipt", () => {
  it("names each command that the app allowed by itself, and how often", () => {
    const events = [started("build"), asked, yes, allowedAgain("request-2")];
    const review = [started("review"), allowedAgain("request-3", "review")];
    const receipt = (...all: readonly RunEvent[]) => receiptOf(runRecord(), numbered(all), []);
    expect(receipt(...events, allowedAgain("request-4"), ...review).allowedByItself).toEqual([
      { name: "Mend the login", command: "npm install", times: 2 },
      { name: "Review the change", command: "npm install", times: 1 },
    ]);
    expect(receipt(started("build"), asked, yes)).not.toHaveProperty("allowedByItself");
  });
});

describe("the calls", () => {
  it.live("take the answer only where it is offered, and hand on what is taken back", () =>
    Effect.gen(function* () {
      const place = yield* makeTestPlace;
      yield* place.whileOpen(
        Effect.fnUntraced(function* (server) {
          const { workId, runId } = yield* startWork(server);
          const { push } = place.runner;
          const answer = { kind: "allowForRun" } as const;
          const about = { runId, requestId: "request-1" };
          yield* push(runId, started("build"));
          yield* push(runId, permission);
          yield* watchUntil(server, workId, runStateIs("needsYou"));
          expect(yield* Effect.flip(server.answer({ ...about, answer }))).toMatchObject({
            reason: "wrongInput",
          });
          yield* push(runId, asksForCommand("request-2"));
          yield* watchUntil(server, workId, ({ runs }) => runs[0]?.requests.length === 2);
          yield* server.answer({ runId, requestId: "request-2", answer });
          yield* server.takeBackPermission({ runId, requestId: "request-2" });
          expect((yield* place.runner.orders).slice(1)).toEqual([
            { order: "answer", input: { runId, requestId: "request-2", answer } },
            { order: "takeBackPermission", input: { runId, requestId: "request-2" } },
          ]);
        }),
      );
    }).pipe(Effect.scoped),
  );
});
