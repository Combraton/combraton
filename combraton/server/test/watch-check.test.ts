// What pages see of a command while it works, however many look and however much it prints.
import type { CheckNow } from "@combraton/drawing/views";
import { ChecksAtWork } from "@combraton/runner";
import { layerChecksAtWork } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { followCheck } from "../src/watch-check.ts";
import { test } from "./old-folders.ts";
import { startWork } from "./testkit.ts";

const tests = { runId: "run-1", stepId: "tests" };
const settled = Effect.yieldNow.pipe(Effect.repeat({ times: 50 }));

/** Time goes on, and every page has seen what is new after it. */
const later = (time: Parameters<typeof TestClock.adjust>[0]) =>
  Effect.andThen(TestClock.adjust(time), settled);

/** A page that looks at a check. It gives all that it was sent until now. */
const openPage = Effect.fnUntraced(function* (step = tests) {
  const { find } = yield* ChecksAtWork;
  const sent: CheckNow["atWork"][] = [];
  yield* followCheck(() => find(step)).pipe(
    Stream.runForEach(({ atWork }) => Effect.sync(() => sent.push(atWork))),
    Effect.forkScoped,
  );
  yield* settled;
  return sent;
});

/** A command that works until the test ends it. */
const beginCheck = Effect.fnUntraced(function* (step = tests, round = 1) {
  const checks = yield* ChecksAtWork;
  const over = yield* Deferred.make<void>();
  const printing = yield* Deferred.make<(piece: string) => Effect.Effect<void>>();
  yield* checks
    .during({ ...step, round }, (print) =>
      Effect.andThen(Deferred.succeed(printing, print), Deferred.await(over)),
    )
    .pipe(Effect.forkScoped);
  const print = yield* Deferred.await(printing);
  return { print, end: Effect.andThen(Deferred.succeed(over, undefined), settled) };
});

const timed = (
  name: string,
  test: () => Effect.Effect<void, never, ChecksAtWork | import("effect/Scope").Scope>,
) => it.effect(name, () => test().pipe(Effect.scoped, Effect.provide(layerChecksAtWork)));

describe("a page that looks at a check", () => {
  timed("gets at most one update a second, however much is printed", () =>
    Effect.gen(function* () {
      const { print } = yield* beginCheck();
      const sent = yield* openPage();
      for (let line = 1; line <= 100_000; line += 1) yield* print(`line ${line}\n`);
      yield* settled;
      expect(sent).toHaveLength(1);
      yield* later("1 second");
      expect(sent).toHaveLength(2);
      const lines = sent[1]?.text.trimEnd().split("\n");
      expect(lines).toHaveLength(200);
      expect(lines?.at(-1)).toBe("line 100000");
      expect(sent[1]?.isCut).toBe(true);
      for (let at = 0; at < 100; at += 1) {
        yield* print(`more ${at}\n`);
        yield* later("100 millis");
      }
      expect(sent.length).toBeLessThanOrEqual(12);
      expect(sent.at(-1)?.text).toContain("more 9");
    }),
  );

  timed("sees that nothing was printed for ten minutes, and is told so once", () =>
    Effect.gen(function* () {
      yield* beginCheck();
      const sent = yield* openPage();
      yield* later("10 minutes");
      const startedAt = "1970-01-01T00:00:00.000Z";
      const nothing = { round: 1, startedAt, printedAt: null, text: "", isCut: false };
      expect(sent).toEqual([nothing]);
    }),
  );

  timed("sees when something was printed last, also when it comes late", () =>
    Effect.gen(function* () {
      const { print } = yield* beginCheck();
      yield* later("3 seconds");
      yield* print("one\n");
      yield* later("1 minute");
      expect(yield* openPage()).toMatchObject([
        { text: "one\n", printedAt: "1970-01-01T00:00:03.000Z" },
      ]);
    }),
  );

  timed("does not see the first half of a key whose rest has not come yet", () =>
    Effect.gen(function* () {
      const { print } = yield* beginCheck();
      // Put together here, so that no file of ours holds anything that looks like a real key.
      yield* print(`Use ${["sk", "ant", "Zq7Vn2Kd"].join("-")}`);
      expect(yield* openPage()).toMatchObject([{ text: "Use …" }]);
    }),
  );

  timed("sees the same as another one, and both together cost one look a second", () =>
    Effect.gen(function* () {
      const { print } = yield* beginCheck();
      yield* print("one\n");
      const first = yield* openPage();
      yield* print("two\n");
      yield* later("400 millis");
      // Many pages that come within one second get what was made for the first one.
      const others = yield* Effect.forEach(Array.from({ length: 20 }), () => openPage());
      for (const other of others) expect(other[0]).toBe(first[0]);
      yield* later("2 seconds");
      const pages = [first, ...others];
      for (const page of pages) {
        expect(page.at(-1)?.text).toBe("one\ntwo\n");
        expect(page.at(-1)).toBe(first.at(-1));
      }
    }),
  );

  timed("sees the end of a command when it joins just then, and its next round", () =>
    Effect.gen(function* () {
      const { print, end } = yield* beginCheck();
      yield* print("one\n");
      const before = yield* openPage();
      yield* end;
      const after = yield* openPage();
      yield* later("5 seconds");
      expect(before.map((now) => now?.text ?? null)).toEqual(["one\n", null]);
      expect(after).toEqual([null]);
      const again = yield* beginCheck(tests, 2);
      yield* again.print("two\n");
      yield* later("1 second");
      expect(before.at(-1)).toMatchObject({ round: 2, text: "two\n" });
      expect(after.at(-1)).toMatchObject({ round: 2, text: "two\n" });
    }),
  );

  timed("sees only its own check when two work at the same time", () =>
    Effect.gen(function* () {
      const other = { runId: "run-2", stepId: "tests" };
      const one = yield* beginCheck();
      const two = yield* beginCheck(other);
      yield* one.print("one\n");
      yield* two.print("two\n");
      expect(yield* openPage()).toMatchObject([{ text: "one\n" }]);
      expect(yield* openPage(other)).toMatchObject([{ text: "two\n" }]);
    }),
  );
});

test(
  "the call shows the check of a run, and refuses a step that is not there",
  Effect.fnUntraced(function* (place, server) {
    const { runId } = yield* startWork(server);
    const firstOf = (stepId: string) =>
      server.watchCheck({ runId, stepId }).pipe(Stream.take(1), Stream.runCollect);
    expect(yield* firstOf("tests")).toEqual([{ atWork: null }]);
    yield* place.checks.during({ runId, stepId: "tests", round: 1 }, (print) =>
      Effect.gen(function* () {
        yield* print("\u001b[31m1 failed\u001b[0m\n");
        expect(yield* firstOf("tests")).toMatchObject([
          { atWork: { round: 1, text: "1 failed\n", isCut: false } },
        ]);
      }),
    );
    expect(yield* Effect.flip(firstOf("not there"))).toMatchObject({ reason: "notFound" });
    const lost = server.watchCheck({ runId: "not there", stepId: "tests" });
    expect(yield* Effect.flip(Stream.runCollect(lost))).toMatchObject({ reason: "notFound" });
  }),
);
