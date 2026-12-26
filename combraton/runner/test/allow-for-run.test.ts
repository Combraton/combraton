// A command that is allowed for the run. The app may never say yes to anything else.
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import {
  allowedForRun,
  DrawingRuns,
  isSameCommand,
  type RunEvent,
  type WholeCommand,
} from "../src/index.ts";
import type { FakeAgent, FakeRequest } from "../src/testing/index.ts";
import { agent, numbered } from "./drawings.ts";
import { live, makeRun, provided } from "./run-kit.ts";

const migrate: WholeCommand = {
  command: "npm run db:migrate",
  folder: "/runs/run-1",
  hasReason: false,
};

const wants = (wholeCommand: WholeCommand | null): FakeRequest => ({
  kind: "permission",
  title: "May I run this command?",
  detail: wholeCommand === null ? "npm run db:mig" : wholeCommand.command,
  ...(wholeCommand === null ? {} : { wholeCommand }),
});

/** An agent that asks for these commands one after the other, and does each when it may. */
const asks =
  (...commands: readonly (WholeCommand | null)[]): FakeAgent =>
  (_, chat) =>
    Effect.forEach(commands, (command) =>
      Effect.flatMap(chat.ask(wants(command)), chat.allowed),
    ).pipe(Effect.map((may) => ({ result: `May: ${may.join(" ")}` })));

const idOf = (event: RunEvent) => ("requestId" in event ? event.requestId : "");
type Run = Effect.Success<ReturnType<typeof makeRun>>;

/** Waits until the person is asked the so many-th time, and answers. */
const answerNext = Effect.fnUntraced(function* (
  run: Run,
  count: number,
  kind: "allow" | "allowForRun" | "refuse",
) {
  const requestId = idOf(yield* run.until("permissionAsked", count));
  yield* (yield* DrawingRuns).answer({ runId: "run-1", requestId, answer: { kind } });
  return requestId;
});

const resultsOf = (run: Run) =>
  run.events().flatMap((event) => (event.type === "stepEnded" ? [event.end.result] : []));
const countOf = (run: Run, type: RunEvent["type"]) =>
  run.events().filter((event) => event.type === type).length;

/** Every way to look like the command that was allowed without being it. */
const others: readonly (readonly [string, WholeCommand])[] = [
  ["a longer one", { ...migrate, command: `${migrate.command} --force` }],
  ["a second command behind it", { ...migrate, command: `${migrate.command}; rm -rf .` }],
  ["a second line", { ...migrate, command: `${migrate.command}\nrm -rf .` }],
  ["a line break at the end", { ...migrate, command: `${migrate.command}\n` }],
  ["a space at the end", { ...migrate, command: `${migrate.command} ` }],
  ["a space before it", { ...migrate, command: ` ${migrate.command}` }],
  ["two spaces", { ...migrate, command: "npm run  db:migrate" }],
  ["a tab", { ...migrate, command: "npm run\tdb:migrate" }],
  ["a space that cannot break", { ...migrate, command: "npm run\u00a0db:migrate" }],
  ["a sign that nobody sees", { ...migrate, command: "npm run db:\u200bmigrate" }],
  ["capitals", { ...migrate, command: "npm run DB:migrate" }],
  ["a letter that looks the same", { ...migrate, command: "npm run db:migr\u0430te" }],
  ["only its beginning", { ...migrate, command: "npm run db" }],
  ["nothing", { ...migrate, command: "" }],
  ["another folder", { ...migrate, folder: "/runs/run-2" }],
  ["a folder below", { ...migrate, folder: "/runs/run-1/a" }],
  ["the same folder in other signs", { ...migrate, folder: "/runs/run-1/" }],
  [
    "the parts put together at another place",
    { command: "npm run", folder: "db:migrate/runs/run-1", hasReason: false },
  ],
  ["the same with a reason", { ...migrate, hasReason: true }],
];

describe("the same command", () => {
  it("is the same sign by sign, in the same folder", () => {
    expect(isSameCommand(migrate, { ...migrate })).toBe(true);
    // One letter in two ways to write it.
    expect(
      isSameCommand({ ...migrate, command: "cat \u00e9" }, { ...migrate, command: "cat e\u0301" }),
    ).toBe(false);
  });
  it.each(others)("is not %s", (_, other) => {
    expect(isSameCommand(migrate, other)).toBe(false);
    expect(isSameCommand(other, migrate)).toBe(false);
  });
});

describe("a command that is allowed for the run", () => {
  live("is not asked again in any step, and each yes is saved", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a"), agent("b", ["a"])], {
          a: asks(migrate, { ...migrate }),
          b: asks({ ...migrate }),
        });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          const because = yield* answerNext(run, 1, "allowForRun");
          yield* run.until("finished");
          expect(resultsOf(run)).toEqual(["May: true true", "May: true"]);
          expect(countOf(run, "permissionAsked")).toBe(1);
          const yes = { type: "allowedByItself", wholeCommand: migrate, because };
          expect(run.events().filter(({ type }) => type === "allowedByItself")).toMatchObject([
            { ...yes, stepId: "a" },
            { ...yes, stepId: "b" },
          ]);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("allows nothing else, however much it looks like it", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a")], {
          a: asks(migrate, ...others.map(([, other]) => other), null, migrate),
        });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* answerNext(run, 1, "allowForRun");
          for (let count = 2; count <= others.length + 2; count += 1) {
            yield* answerNext(run, count, "refuse");
          }
          yield* run.until("finished");
          const no = [...others, null].map(() => "false");
          expect(resultsOf(run)).toEqual([`May: true ${no.join(" ")} true`]);
          expect(countOf(run, "allowedByItself")).toBe(1);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("cannot be one that is not known as a whole", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a")], { a: asks(null, null) });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          expect(yield* Effect.flip(answerNext(run, 1, "allowForRun"))).toMatchObject({
            why: "notFound",
          });
          // Nothing was answered by that, so the other answers still count.
          yield* answerNext(run, 1, "allow");
          yield* answerNext(run, 2, "refuse");
          yield* run.until("finished");
          expect(resultsOf(run)).toEqual(["May: true false"]);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("is not one that was allowed once", () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun([agent("a")], { a: asks(migrate, migrate) });
        yield* Effect.gen(function* () {
          yield* (yield* DrawingRuns).start(run.input);
          yield* answerNext(run, 1, "allow");
          yield* answerNext(run, 2, "refuse");
          yield* run.until("finished");
          expect(resultsOf(run)).toEqual(["May: true false"]);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );

  live("is asked again after the person took it back", () =>
    provided(
      Effect.gen(function* () {
        const goOn = Deferred.makeUnsafe<void>();
        const run = yield* makeRun([agent("a")], {
          a: Effect.fnUntraced(function* (step, chat) {
            yield* asks(migrate)(step, chat);
            yield* Deferred.await(goOn);
            return yield* asks(migrate)(step, chat);
          }),
        });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          const requestId = yield* answerNext(run, 1, "allowForRun");
          const back = { runId: "run-1", requestId };
          const none = runs.takeBackPermission({ ...back, requestId: "another" });
          expect(yield* Effect.flip(none)).toMatchObject({ why: "notNow" });
          yield* runs.takeBackPermission(back);
          expect(yield* Effect.flip(runs.takeBackPermission(back))).toMatchObject({
            why: "notNow",
          });
          yield* Deferred.succeed(goOn, undefined);
          yield* answerNext(run, 2, "refuse");
          yield* run.until("finished");
          expect(resultsOf(run)).toEqual(["May: false"]);
          expect(countOf(run, "allowedByItself")).toBe(0);
        }).pipe(Effect.provide(run.layer));
      }),
    ),
  );
});

describe("what the events of a run allow", () => {
  const ask = (requestId: string, wholeCommand = migrate): RunEvent => ({
    type: "permissionAsked",
    requestId,
    stepId: "a",
    chatId: "chat-1",
    title: "May I?",
    detail: "ls",
    wholeCommand,
  });
  const yes = (requestId: string): RunEvent => ({
    type: "permissionAnswered",
    requestId,
    allowed: true,
    forRun: true,
  });
  const allowed = (...events: readonly RunEvent[]) =>
    allowedForRun(numbered(events)).map(({ requestId }) => requestId);

  it("names a command once, so that taking it back takes all of it back", () => {
    const twice = [ask("1"), ask("2"), yes("1"), yes("2")];
    expect(allowed(...twice)).toEqual(["1"]);
    expect(allowed(...twice, { type: "permissionTakenBack", requestId: "1" })).toEqual([]);
  });

  it("names one with a reason beside the same without, and taking back one takes back both", () => {
    const both = [ask("1"), ask("2", { ...migrate, hasReason: true }), yes("1"), yes("2")];
    expect(allowed(...both)).toEqual(["1", "2"]);
    for (const requestId of ["1", "2"]) {
      expect(allowed(...both, { type: "permissionTakenBack", requestId })).toEqual([]);
    }
    const other = ask("3", { ...migrate, folder: "/runs/run-1/a" });
    const back: RunEvent = { type: "permissionTakenBack", requestId: "1" };
    expect(allowed(...both, other, yes("3"), back)).toEqual(["3"]);
  });

  it("is nothing after the end of the run, and nothing in a run without that answer", () => {
    expect(allowed(ask("1"), yes("1"), { type: "finished" })).toEqual([]);
    expect(allowed(ask("1"), yes("1"), { type: "ended" })).toEqual([]);
    expect(allowed(ask("1"))).toEqual([]);
    expect(allowed(yes("1"))).toEqual([]);
    const no: RunEvent = { type: "permissionAnswered", requestId: "1", allowed: null };
    expect(allowed(ask("1"), { ...no, forRun: true })).toEqual([]);
  });
});
