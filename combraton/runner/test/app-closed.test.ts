// What the events say of the time in which the app was closed while an agent was at work.
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { appClosedSaid } from "../src/app-closed.ts";
import {
  emptyEnd,
  NumberedRunEvent,
  type RunEvent,
  RunFolders,
  RunLog,
  RunWork,
  StepRunner,
} from "../src/index.ts";
import type { FakeAgent } from "../src/testing/index.ts";
import { agent, reader } from "./drawings.ts";
import { live, makeMoves, provided } from "./run-kit.ts";

const readSaved = Schema.decodeUnknownSync(NumberedRunEvent);
const evening = "2025-12-23T18:00:00.000Z";
const later = "2025-12-23T18:10:00.000Z";
const about = { stepId: "a", round: 1 };
const crash: FakeAgent = () => Effect.die("crash");

/** Lets a run go on whose agent began in the evening, before this start of the app. */
const goesOnInTheMorning = (
  agents: Record<string, FakeAgent>,
  test: (events: readonly RunEvent[]) => void,
  /** Done when a permission of the agent is saved. */
  isAsked = Deferred.makeUnsafe<void>(),
  steps = [agent("a")],
) =>
  provided(
    Effect.gen(function* () {
      const moves = yield* makeMoves(steps, agents);
      yield* Effect.gen(function* () {
        yield* (yield* RunLog).follow("run-1").pipe(
          Stream.takeUntil(({ event }) => event.type === "permissionAsked"),
          Stream.runDrain,
          Effect.andThen(Deferred.succeed(isAsked, undefined)),
          Effect.forkScoped,
        );
        const filesBefore = yield* (yield* RunFolders).save(moves.folder);
        const { chatId } = yield* (yield* StepRunner).startStep({
          kind: "agent",
          title: "a",
          agent: "claude",
          brief: "b",
          projectId: "p",
          files: "changes",
          folder: moves.folder,
          key: "run-1/a/1",
        });
        moves.saveAt(evening, { type: "stepStarted", ...about, chatId, brief: "b", filesBefore });
        moves.saveAt(later, { type: "permissionTakenBack", requestId: "request-0" });
        yield* (yield* RunWork).move(moves.input);
        test(moves.events().slice(2));
      }).pipe(Effect.provide(moves.layer));
    }),
  );

const closedIn = (events: readonly RunEvent[]) =>
  events.map((event) => [event.type, "appClosed" in event ? event.appClosed : "not said"]);

describe("an agent that was at work when the app was closed", () => {
  live(
    "is gone: the first event that says so tells from when until when the app was closed",
    () => {
      let starts = 0;
      const crashesOnce: FakeAgent = (...how) =>
        ++starts === 1 ? crash(...how) : Effect.succeed({ result: "Did it" });
      return goesOnInTheMorning({ a: crashesOnce }, (events) => {
        const closed = { from: later, until: expect.any(String) };
        expect(closedIn(events)).toEqual([
          ["stepStarting", closed],
          // The second agent was announced a moment before, by the same app.
          ["agentRestarted", null],
          ["stepEnded", "not said"],
        ]);
        const [first] = events;
        const until = first?.type === "stepStarting" ? first.appClosed?.until : undefined;
        expect(Date.parse(until ?? "")).toBeGreaterThan(Date.parse(later));
      });
    },
  );

  live("goes on: its end tells it", () =>
    goesOnInTheMorning({}, (events) => {
      expect(closedIn(events)).toEqual([["stepEnded", { from: later, until: expect.any(String) }]]);
    }),
  );

  live("goes on and asks something: the question tells it already", () => {
    const isAsked = Deferred.makeUnsafe<void>();
    const asks: FakeAgent = (_step, chat) =>
      chat
        .ask({ kind: "permission", title: "Run a command", detail: "ls" })
        .pipe(Effect.andThen(Deferred.await(isAsked)), Effect.as({ result: "Did it" }));
    const closed = { from: later, until: expect.any(String) };
    return goesOnInTheMorning(
      { a: asks },
      (events) => expect(closedIn(events)[0]).toEqual(["permissionAsked", closed]),
      isAsked,
    );
  });
});

const filesBefore = { folder: "f", ref: "r" };
/** Events of a run in which "a" and "b" work side by side, and "c" comes after "b". */
const startedAt = (at: string, stepId: string) => ({
  at,
  event: { type: "stepStarted", stepId, round: 1, chatId: stepId, brief: "", filesBefore },
});
const endedAt = (at: string, stepId: string) => ({
  at,
  event: { type: "stepEnded", stepId, round: 1, end: emptyEnd, savePoint: null },
});
const inOrder = (events: readonly { readonly at: string; readonly event: object }[]) =>
  events.map((one, index) => readSaved({ number: index + 1, ...one }));

describe("an agent that says nothing while the app is closed and opened", () => {
  const evenings = inOrder([startedAt(evening, "a"), startedAt(evening, "b"), endedAt(later, "b")]);
  const openedAt = DateTime.makeUnsafe("2025-12-24T09:00:00.000Z");
  const closed = { from: later, until: "2025-12-24T09:00:00.000Z" };

  it("is spoken for by the event of another step, also of one that begins only then", () => {
    expect(appClosedSaid(evenings, "c", { openedAt })).toEqual({ appClosed: closed });
  });

  it("changes nothing of what is said of an agent that is gone: the app saw that one", () => {
    const begun = inOrder([...evenings, startedAt("2025-12-24T09:10:00.000Z", "c")]);
    expect(appClosedSaid(begun, "c", { openedAt, isGone: true })).toEqual({ appClosed: null });
  });

  it("is not spoken for when it had ended before", () => {
    const allOver = inOrder([...evenings, endedAt(later, "a")]);
    expect(appClosedSaid(allOver, "c", { openedAt })).toEqual({});
  });

  live("is spoken for by the start of the next step in a real move", () =>
    goesOnInTheMorning(
      {},
      (events) =>
        expect(closedIn(events)).toContainEqual([
          "stepStarting",
          { from: later, until: expect.any(String) },
        ]),
      undefined,
      // Only steps that read work side by side, so only they can begin beside one that goes on.
      [reader("a"), reader("b")],
    ),
  );
});

describe("an agent that began and crashed while the app was open", () => {
  live("says that the app was open all the time", () =>
    provided(
      Effect.gen(function* () {
        const moves = yield* makeMoves([agent("a")], { a: crash });
        yield* Effect.flatMap(RunWork, ({ move }) => move(moves.input)).pipe(
          Effect.provide(moves.layer),
        );
        expect(closedIn(moves.events())).toEqual([
          ["stepStarting", "not said"],
          ["stepStarted", "not said"],
          ["stepStarting", null],
          ["agentRestarted", null],
          ["stepEnded", "not said"],
        ]);
      }),
    ),
  );
});

it("a saved event with a field that this app does not know is read without it", () => {
  const event = { type: "agentRestarted", ...about, chatId: "chat-2" };
  const saved = { number: 1, at: later, event: { ...event, ofANewerApp: { from: later } } };
  expect(readSaved(saved)).toEqual({ ...saved, event });
});
