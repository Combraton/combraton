// What a check has printed while its command still works.
import { expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { type CheckAtWork, ChecksAtWork, DrawingRuns } from "../src/index.ts";
import { layerChecksAtWork } from "../src/checks-at-work.ts";
import { check } from "./drawings.ts";
import { live, makeRun, provided, put } from "./run-kit.ts";

/** A command that does this, and then waits for the file "go" before it does the other thing. */
const inTwoParts = (first: string, second: string) =>
  `"${process.execPath}" -e "const go = () => require('fs').existsSync('go'); ${first}; const wait = setInterval(() => { if (go()) { clearInterval(wait); ${second}; } }, 20);"`;

const step = { runId: "run-1", stepId: "tests" };

/** What is known of the check, as soon as it is as the test waits for it. */
const found = Effect.fnUntraced(function* (isIt: (now: CheckAtWork | null) => boolean) {
  const { find } = yield* ChecksAtWork;
  return yield* Effect.yieldNow.pipe(
    Effect.map(() => find(step)),
    Effect.repeat({ until: isIt }),
  );
});

const hasPrinted = (now: CheckAtWork | null) => now?.printed != null;

live("shows what a command has printed so far, and nothing any more once it has ended", () =>
  provided(
    Effect.gen(function* () {
      const command = inTwoParts("console.log('one')", "console.log('two')");
      const run = yield* makeRun([check("tests", [], command)]);
      yield* Effect.gen(function* () {
        yield* (yield* DrawingRuns).start(run.input);
        const now = yield* found(hasPrinted);
        expect(now).toMatchObject({ round: 1, printed: { text: "one\n", isCut: false } });
        expect(Date.parse(now?.printed?.at ?? "")).toBeGreaterThanOrEqual(
          Date.parse(now?.startedAt ?? ""),
        );
        yield* put(run.folder, "go", "");
        expect(yield* run.until("checkEnded")).toMatchObject({ output: "one\ntwo\n" });
        yield* run.until("finished");
        expect((yield* ChecksAtWork).find(step)).toBeNull();
      }).pipe(Effect.provide(run.layer));
    }),
  ),
);

live("does not break a letter that comes in two pieces", () =>
  provided(
    Effect.gen(function* () {
      const half = (byte: number) => `process.stdout.write(Buffer.from([${byte}]))`;
      const command = inTwoParts(`console.log('one'); ${half(0xc3)}`, half(0xa9));
      const run = yield* makeRun([check("tests", [], command)]);
      yield* Effect.gen(function* () {
        yield* (yield* DrawingRuns).start(run.input);
        expect((yield* found(hasPrinted))?.printed?.text).toBe("one\n");
        yield* put(run.folder, "go", "");
        expect(yield* run.until("checkEnded")).toMatchObject({ output: "one\né" });
      }).pipe(Effect.provide(run.layer));
    }),
  ),
);

live("says that a command works which has printed nothing, until the person stops it", () =>
  provided(
    Effect.gen(function* () {
      const run = yield* makeRun([check("tests", [], inTwoParts("", ""))]);
      yield* Effect.gen(function* () {
        const runs = yield* DrawingRuns;
        yield* runs.start(run.input);
        expect(yield* found((now) => now !== null)).toMatchObject({ round: 1, printed: null });
        yield* runs.stopStep(step);
        yield* run.until("checkEnded");
        yield* found((now) => now === null);
      }).pipe(Effect.provide(run.layer));
    }),
  ),
);

live("is still there while the end of its command is saved, or a page would see neither", () =>
  provided(
    Effect.gen(function* () {
      const seen: boolean[] = [];
      let find: (one: typeof step) => CheckAtWork | null = () => null;
      const keep = <A>(value: A) => value;
      const run = yield* makeRun(
        [check("tests", [], "echo one")],
        {},
        [],
        keep,
        keep,
        (log): typeof log => ({
          ...log,
          append: (runId, events) => {
            if (events.some(({ type }) => type === "checkEnded")) seen.push(find(step) !== null);
            return log.append(runId, events);
          },
        }),
      );
      yield* Effect.gen(function* () {
        find = (yield* ChecksAtWork).find;
        yield* (yield* DrawingRuns).start(run.input);
        yield* run.until("finished");
      }).pipe(Effect.provide(run.layer));
      expect(seen).toEqual([true]);
      expect(find(step)).toBeNull();
    }),
  ),
);

live("begins with nothing after a restart of the app, when the command runs again", () =>
  provided(
    Effect.gen(function* () {
      const command = inTwoParts(
        "console.log(require('fs').readFileSync('birds.txt', 'utf8'))",
        "",
      );
      const run = yield* makeRun([check("tests", [], command)]);
      const start = Effect.flatMap(DrawingRuns, (runs) => runs.start(run.input));
      yield* Effect.andThen(start, found(hasPrinted)).pipe(Effect.provide(run.layer));
      yield* put(run.folder, "birds.txt", "owl\n");
      yield* Effect.gen(function* () {
        expect((yield* ChecksAtWork).find(step)).toBeNull();
        yield* start;
        const now = yield* found(hasPrinted);
        expect(now?.printed?.text).toContain("owl");
        expect(now?.printed?.text).not.toContain("robin");
        yield* put(run.folder, "go", "");
        yield* run.until("finished");
      }).pipe(Effect.provide(run.layer));
    }),
  ),
);

const makeChecks = Effect.map(Layer.build(layerChecksAtWork), (context) =>
  Context.get(context, ChecksAtWork),
);

it.effect("keeps two checks at the same time apart", () =>
  Effect.gen(function* () {
    const checks = yield* makeChecks;
    const other = { runId: "run-2", stepId: "tests" };
    yield* checks.during({ ...step, round: 1 }, (print) =>
      Effect.gen(function* () {
        yield* print("first");
        yield* checks.during({ ...other, round: 3 }, (printOther) =>
          Effect.gen(function* () {
            yield* printOther("second");
            yield* print(", more");
            expect(checks.find(step)).toMatchObject({ round: 1, printed: { text: "first, more" } });
            expect(checks.find(other)).toMatchObject({ round: 3, printed: { text: "second" } });
          }),
        );
        expect(checks.find(other)).toBeNull();
        expect(checks.find(step)).not.toBeNull();
      }),
    );
  }).pipe(Effect.scoped),
);

it.effect("forgets a check whose work breaks off", () =>
  Effect.gen(function* () {
    const checks = yield* makeChecks;
    yield* Effect.exit(checks.during({ ...step, round: 1 }, () => Effect.die("broken")));
    expect(checks.find(step)).toBeNull();
  }).pipe(Effect.scoped),
);

it.effect("keeps only the end of 100,000 lines", () =>
  Effect.gen(function* () {
    const checks = yield* makeChecks;
    yield* checks.during({ ...step, round: 1 }, (print) =>
      Effect.gen(function* () {
        for (let line = 1; line <= 100_000; line += 1) yield* print(`line ${line}\n`);
        const printed = checks.find(step)?.printed;
        expect(printed?.isCut).toBe(true);
        expect(printed?.text.endsWith("line 99999\nline 100000\n")).toBe(true);
        expect(printed?.text.length).toBeGreaterThan(100_000);
        expect(printed?.text.length).toBeLessThan(300_000);
      }),
    );
  }).pipe(Effect.scoped),
);
