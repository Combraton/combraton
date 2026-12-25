// What the page and the receipt say of a command that is allowed for the run.
import type { RunEvent } from "@combraton/runner";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { shortFolder } from "../src/permissions-view.ts";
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
  folder: ".",
};
const [asked, yes] = [asksForCommand("request-1"), allowsForRun("request-1")];
const whole = { command: "npm install", folder: "/runs/run-1", hasReason: false };
const inWeb = {
  ...allowedAgain("request-9"),
  wholeCommand: { ...whole, folder: "/runs/run-1/web" },
};

describe("the page", () => {
  it("offers it only for a command that is known as a whole", () => {
    expect(viewOf(asked).requests).toMatchObject([
      { detail: "npm install", folder: ".", canAllowForRun: true },
    ]);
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
        folder: ".",
        at: ["2026-12-24T10:04:00.000Z", "2026-12-24T10:05:00.000Z"],
      },
    ]);
    expect(view.steps[0]).toMatchObject({ state: "working" });
  });

  it("has a line for each folder that the same command was allowed in", () => {
    const view = viewOf(asked, yes, allowedAgain("request-2"), inWeb);
    expect(view.allowedByItself).toMatchObject([{ folder: "." }, { folder: "web" }]);
  });

  it("has one line for a command that was allowed with a reason and without one", () => {
    const again = { ...asksForCommand("request-2"), wholeCommand: { ...whole, hasReason: true } };
    const view = viewOf(asked, yes, again, allowsForRun("request-2"));
    expect(view.allowedForRun).toEqual([allowed]);
  });

  it("hands on what a request wants beyond its command", () => {
    const mayAlso = ["use the network"];
    expect(viewOf({ ...permission, mayAlso }).requests).toMatchObject([{ mayAlso }]);
  });

  it.each([
    ["/runs/run-1", "."],
    ["/runs/run-1/apps/web", "apps/web"],
    ["/runs/run-10", "/runs/run-10"],
    ["/runs/run-1/", "/runs/run-1/"],
    ["/runs", "/runs"],
  ])("names the folder %s as %s", (folder, short) => {
    expect(shortFolder("/runs/run-1", folder)).toBe(short);
    expect(shortFolder(null, folder)).toBe(folder);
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

  it("asks nobody and does not count it when the person had answered in the full chat", () => {
    const late = { type: "permissionAnswered", requestId: "request-2", allowed: null } as const;
    const view = viewOf(asked, yes, allowedAgain("request-2"), late);
    expect(view).toMatchObject({ state: "running", requests: [] });
    expect(view).not.toHaveProperty("allowedByItself");
  });
});

describe("the receipt", () => {
  it("names each command that the app allowed by itself, and how often", () => {
    const events = [started("build"), asked, yes, allowedAgain("request-2"), inWeb];
    const yesIn = (folder: string) => ({
      stepId: "build",
      name: "Mend the login",
      command: "npm install",
      folder,
    });
    const review = [started("review"), allowedAgain("request-3", "review")];
    const receipt = (...all: readonly RunEvent[]) => receiptOf(runRecord(), numbered(all), []);
    expect(receipt(...events, allowedAgain("request-4"), ...review).allowedByItself).toEqual([
      { ...yesIn("."), times: 2 },
      { ...yesIn("web"), times: 1 },
      { ...yesIn("."), stepId: "review", name: "Review the change", times: 1 },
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
