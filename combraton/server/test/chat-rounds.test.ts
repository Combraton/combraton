// Which message of a chat begins a later round. Only the events of the runs say so, never the chat.
import type { RunEvent } from "@combraton/runner";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { roundsIn } from "../src/chat-rounds.ts";
import {
  checked,
  ended,
  failedOnce,
  numbered,
  reviewed,
  runRecord,
  sentBack,
  started,
  workflow,
} from "./examples.ts";
import { makeTestPlace, pushAll, startWork, watchUntil } from "./testkit.ts";

const rounds = (...events: readonly RunEvent[]) =>
  roundsIn(runRecord(), numbered(events), new Set(["build"]));
const by = (note: string): RunEvent => ({ ...sentBack("review", 2), note }) as RunEvent;

const reason = (by: "review", why: string) => ({ by, name: "Review the change", why });

describe("the rounds of a step", () => {
  it("begin with the review that sent the work back, and with its words", () => {
    expect(
      rounds(...reviewed, by("\nThe owl is a crow.\nLook again."), started("build", 2)),
    ).toEqual([
      { key: "run-1/build/2", round: 2, reasons: [reason("review", "The owl is a crow.")] },
    ]);
  });

  it("name both reviews when two of them sent the same work back", () => {
    const steps = [...workflow.steps];
    const first = steps[1];
    if (first) steps.push({ ...first, id: "words", name: "Read the words" });
    const run = runRecord();
    const events = [...reviewed, by("Add the owl."), sentBack("words", 2), started("build", 2)];
    const plan = { ...run.plan, workflow: { ...workflow, steps } };
    expect(roundsIn({ ...run, plan }, numbered(events), new Set(["build"]))).toMatchObject([
      {
        reasons: [
          reason("review", "Add the owl."),
          { by: "review", name: "Read the words", why: "Look again" },
        ],
      },
    ]);
  });

  it("begin with the command that failed", () => {
    const round = {
      key: "run-1/build/2",
      round: 2,
      reasons: [{ by: "check", name: "Login tests", why: "npm test" }],
    };
    expect(rounds(...failedOnce, sentBack("tests", 2), started("build", 2))).toEqual([round]);
  });

  it("begin with the person, whose words stand in the message itself", () => {
    const round = {
      key: "run-1/build/2",
      round: 2,
      reasons: [{ by: "you", name: "Your decision", why: "" }],
    };
    const back = sentBack("decide", 2, "Not yet");
    expect(rounds(...reviewed, back, started("build", 2))).toEqual([round]);
    expect(rounds(...reviewed, sentBack("decide", 2), started("build", 2))).toEqual([round]);
  });

  it("have the number that the run knows, also when a chat begins in the second one", () => {
    const again: RunEvent = {
      type: "agentRestarted",
      stepId: "build",
      round: 2,
      chatId: "a new chat",
    };
    const third = [ended("build", {}, 2), sentBack("review", 3), started("build", 3)];
    expect(
      rounds(...reviewed, sentBack("review", 2), started("build", 2), again, ...third).map(
        ({ key, round }) => [key, round],
      ),
    ).toEqual([
      ["run-1/build/2", 2],
      ["run-1/build/2/again", 2],
      ["run-1/build/3", 3],
    ]);
  });

  it("are not sent back when the step is done again for another reason", () => {
    const redo: RunEvent = { type: "continued", stepId: "build", redo: true, note: "" };
    expect(rounds(started("build"), ended("build"), redo, started("build", 2))).toEqual([]);
    expect(rounds(...failedOnce, sentBack("tests", 2), redo, started("build", 2))).toEqual([]);
    expect(rounds(...reviewed, sentBack("review", 2), started("review", 2), checked(0))).toEqual(
      [],
    );
  });
});

it.live("the page is told the message with which each round of a chat begins", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { runId, workId } = yield* startWork(server);
        yield* pushAll(place, runId, [...reviewed, sentBack("review", 2), started("build", 2)]);
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[0]?.round === 2);
        const messageId = `message of ${runId}/build/2`;
        expect(yield* server.chatRounds({ chatId: "chat-build" })).toEqual({
          rounds: [{ messageId, round: 2, reasons: [reason("review", "Look again")] }],
        });
        expect(yield* server.chatRounds({ chatId: "chat-review" })).toEqual({ rounds: [] });
        expect(yield* server.chatRounds({ chatId: "a normal chat" })).toEqual({ rounds: [] });
      }),
    );
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
