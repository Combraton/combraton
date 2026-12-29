// What a run from a step says about the steps that it took over, and which notes its agents are given.
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { takenEvents } from "../src/from-first-path.ts";
import { receiptOf } from "../src/receipt.ts";
import { runView } from "../src/view.ts";
import { checked, numbered, reviewed, runRecord, started } from "./examples.ts";
import { givenUp, onServer, pushWithFiles, untilRunIs } from "./more-runs.ts";
import { finished, makeGiven, wrote } from "./path-notes.ts";
import { lastStart } from "./second-path.ts";
import { makeTestPlace, startWork } from "./testkit.ts";

describe("a command that an older run ran", () => {
  it.each([
    [
      0,
      "Passed in an older run, not run here.",
      "“Login tests” ran only in an older run, not here.",
    ],
    [
      1,
      "Did not pass in an older run, not run here.",
      "“Login tests” did not pass in an older run, and it did not run here.",
    ],
  ])("with exit code %i proves nothing here, and is said to be from there", (code, line, open) => {
    const events = numbered([...reviewed, started("tests"), checked(code)]);
    const kept = ["build", "review", "tests"];
    const run = runRecord();
    const plan = {
      ...run.plan,
      begunFrom: { runId: "older", number: 1, stepId: "decide" },
      reused: kept.map((stepId) => ({ stepId, result: "", said: "", chatId: null })),
      taken: { files: { folder: "/runs/1", ref: "a" }, events: takenEvents(events, [], kept) },
    };
    expect(runView({ ...run, plan }, []).steps[2]).toMatchObject({ reused: true, line });
    expect(receiptOf({ ...run, plan }, [], []).notProved).toContain(open);
  });
});

it.live("its agents get the notes of the steps before, and none of what was left behind", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    const given = makeGiven(place);
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        const first = [...wrote("build", "Built so"), ...wrote("review", "Seen so"), finished];
        yield* pushWithFiles(place, runId, first);
        yield* untilRunIs(server, workId, runId, "done");
        const two = yield* server.startFromStep({ runId, stepId: "review", seen: 1, number: 2 });
        yield* lastStart(place, two.runId);
        const early = yield* given(two.runId, "review");
        expect(early.others).toContain('"Built so"');
        expect(early.others).not.toContain('"Seen so"');

        const events = [...wrote("review", "Seen anew"), started("tests"), checked(1), givenUp];
        yield* pushWithFiles(place, two.runId, events);
        yield* untilRunIs(server, workId, two.runId, "ended");
        const three = yield* server.startFromStep({ ...two, stepId: "tests", seen: 1, number: 3 });
        yield* lastStart(place, three.runId);
        const later = yield* given(three.runId, "tests");
        expect(later.others).toContain('"Built so"');
        expect(later.others).toContain('"Seen anew"');
        expect(later.others).not.toContain('"Seen so"');
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

onServer(
  "a file outside that an older run made is not called older than the run",
  Effect.fnUntraced(function* (place, server) {
    const fs = yield* FileSystem.FileSystem;
    const outside = `${place.database}.report.html`;
    const { runId, workId } = yield* startWork(server);
    yield* fs.writeFileString(outside, "<p>Hello</p>");
    const [begins, builds, ...rest] = reviewed;
    if (begins === undefined || builds?.type !== "stepEnded") throw new Error("No first step.");
    const made = [{ path: outside, what: "The report" }];
    const events = [begins, { ...builds, end: { ...builds.end, made } }, ...rest];
    yield* pushWithFiles(place, runId, [...events, started("tests"), checked(1), givenUp]);
    yield* untilRunIs(server, workId, runId, "ended");
    const two = yield* server.startFromStep({ runId, stepId: "review", seen: 1, number: 2 });
    yield* pushWithFiles(place, two.runId, [givenUp]);
    yield* untilRunIs(server, workId, two.runId, "ended");
    const three = yield* server.startFromStep({ runId, stepId: "tests", seen: 1, number: 3 });
    const { files: own } = yield* server.runResult({ runId });
    const { files: taken } = yield* server.runResult(three);
    expect(own).toHaveLength(1);
    expect(taken).toEqual(own);
  }),
);
