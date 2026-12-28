// A step fails at the very moment that the person changes the drawing. The run must stand still there.
import { describe, expect } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { layerRunWork, type RunEvent, RunLog, RunnerError, RunWork } from "../src/index.ts";
import { agent, check, did, question, reader } from "./drawings.ts";
import { changed } from "./plan-kit.ts";
import { live, makeMoves, provided, type Runner, types } from "./run-kit.ts";

type Moves = Effect.Success<ReturnType<typeof makeMoves>>;
const no = (why: "signedOut" | "failed") => new RunnerError({ why, message: "It did not work." });

/** Three moves, and which kinds of events they saved. */
const threeMoves = (moves: Moves) =>
  Effect.gen(function* () {
    const { move } = yield* RunWork;
    for (let count = 0; count < 3; count += 1) yield* move(moves.input);
    return types(moves.events());
  });

describe("a step that fails while the drawing changes", () => {
  const steps = [agent("a"), agent("b", ["a"])];
  const next = [agent("a"), agent("c", ["a"])];

  /** An agent whose call fails in this way, once, right after the drawing has changed. */
  const failing = Effect.fnUntraced(function* (
    call: "startStep" | "waitForStep",
    why: Parameters<typeof no>[0],
  ) {
    let starts = 0;
    let isFirst = true;
    const change = (runner: Runner): Runner => {
      const failOnce = <A>(works: Effect.Effect<A, RunnerError>) =>
        Effect.suspend(() => {
          if (!isFirst) return works;
          isFirst = false;
          moves.save(changed("planChanged", moves.input, next));
          return Effect.fail(no(why));
        });
      const startStep: Runner["startStep"] = (step) => {
        starts += 1;
        const works = runner.startStep(step);
        return call === "startStep" ? failOnce(works) : works;
      };
      const waitForStep: Runner["waitForStep"] = (handle) => failOnce(runner.waitForStep(handle));
      return { ...runner, startStep, ...(call === "waitForStep" && { waitForStep }) };
    };
    const moves: Moves = yield* makeMoves(steps, {}, change);
    return { moves, starts: () => starts };
  });

  for (const [call, name, before] of [
    ["startStep", "cannot start", ["planChanged"]],
    ["waitForStep", "is lost at work", ["stepStarted a", "planChanged", "stepEnded a"]],
  ] as const) {
    live(`pauses at an agent that ${name}, and does not try again by itself`, () =>
      provided(
        Effect.gen(function* () {
          const { moves, starts } = yield* failing(call, "signedOut");
          const saved = yield* threeMoves(moves).pipe(Effect.provide(moves.layer));
          expect(saved).toEqual([...before, "paused a"]);
          expect(moves.events().at(-1)).toMatchObject({ why: "signedOut" });
          expect(starts()).toBe(1);
          // The person lets it go on: then the same step works, and after it the new one.
          moves.save({ type: "continued", stepId: "a", redo: false, note: "" });
          const later = yield* threeMoves(moves).pipe(Effect.provide(moves.layer));
          expect(later).toEqual(expect.arrayContaining(["stepEnded a", "stepEnded c"]));
        }),
      ),
    );
  }

  /** A command that ran, and whose end could not be saved right after the drawing has changed. */
  const lostEnd = Effect.fnUntraced(function* (asksFirst: boolean) {
    const command = check("t", ["q"], "echo ran >> count.txt");
    const first = asksFirst ? question("q") : agent("q");
    const moves = yield* makeMoves([first, command]);
    const yes = { kind: "choose", index: 0 } as const;
    const answered: readonly RunEvent[] = [
      { type: "asked", requestId: "1", stepId: "q" },
      { type: "answered", requestId: "1", stepId: "q", answer: yes },
    ];
    moves.save(...(asksFirst ? answered : did("q")));
    const more = [first, command, reader("after", ["t"])];
    const lose = Effect.gen(function* () {
      const log = yield* RunLog;
      let isFirst = true;
      return RunLog.of({
        ...log,
        append: (runId, events) =>
          Effect.suspend(() => {
            if (!isFirst || events[0]?.type !== "checkEnded") return log.append(runId, events);
            isFirst = false;
            moves.save(changed("planChanged", moves.input, more));
            return Effect.fail(no("failed"));
          }),
      });
    });
    const work = layerRunWork.pipe(Layer.provide(Layer.effect(RunLog, lose)), Layer.fresh);
    return { moves, layer: work.pipe(Layer.provideMerge(moves.layer)) };
  });

  for (const [name, asksFirst] of [
    ["any command", false],
    ["one that the person was asked about", true],
  ] as const) {
    live(`never runs a command twice by itself: ${name}`, () =>
      provided(
        Effect.gen(function* () {
          const { moves, layer } = yield* lostEnd(asksFirst);
          const saved = yield* threeMoves(moves).pipe(Effect.provide(layer));
          expect(saved.slice(-3)).toEqual(["stepStarted t", "planChanged", "paused t"]);
          // One line for each time that it ran. A shell of Windows ends its lines in another way.
          const lines = (yield* moves.files).get("count.txt")?.trim().split(/\s+/);
          expect(lines).toEqual(["ran"]);
        }),
      ),
    );
  }

  live("decides anew at a step that had not begun, because it may be gone", () =>
    provided(
      Effect.gen(function* () {
        let isFirst = true;
        const moves: Moves = yield* makeMoves(steps, {}, undefined, (folders, save) => ({
          ...folders,
          save: (folder) =>
            Effect.suspend(() => {
              if (!isFirst) return folders.save(folder);
              isFirst = false;
              save(changed("planChanged", moves.input, next));
              return Effect.fail(no("failed"));
            }),
        }));
        moves.save(...did("a"));
        const saved = yield* threeMoves(moves).pipe(Effect.provide(moves.layer));
        expect(saved.slice(-4)).toEqual([
          "planChanged",
          "stepStarted c",
          "stepEnded c",
          "finished",
        ]);
      }),
    ),
  );
});
