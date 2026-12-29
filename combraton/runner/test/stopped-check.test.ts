// A command that the person stops: what it had printed until then is saved, and handed on.
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ChecksAtWork, DrawingRuns, MOST_OUTPUT } from "../src/index.ts";
import { handOffs } from "../src/hand-offs.ts";
import { readHistory } from "../src/history.ts";
import { agent, check, runOf } from "./drawings.ts";
import { live, makeRun, provided } from "./run-kit.ts";

const sentence = "You stopped this command.";

/** A command that does this and then never ends by itself. */
const hangsAfter = (first: string) =>
  `"${process.execPath}" -e "${first}; setInterval(() => {}, 1000);"`;

/** A run whose check is stopped as soon as it has printed so many letters. */
const stopAfter = Effect.fnUntraced(function* (first: string, letters: number) {
  const steps = [agent("build"), check("tests", ["build"], hangsAfter(first))];
  const run = yield* makeRun(steps);
  const stop = Effect.gen(function* () {
    const runs = yield* DrawingRuns;
    const { find } = yield* ChecksAtWork;
    const step = { runId: "run-1", stepId: "tests" };
    yield* runs.start(run.input);
    yield* Effect.yieldNow.pipe(
      Effect.map(() => find(step)),
      Effect.repeat({
        until: (now) => now !== null && (now.printed?.text.length ?? 0) >= letters,
      }),
    );
    yield* runs.stopStep(step);
    expect(yield* run.until("paused")).toMatchObject({
      why: "youStopped",
      text: "You stopped “tests”.",
    });
    const ended = yield* run.until("checkEnded");
    return ended.type === "checkEnded" ? ended : null;
  });
  return { run, stop };
});

const cases = [
  ["with a line that is over", "console.log('one')", "one\n"],
  ["in the middle of a line", "process.stdout.write('one two')", "one two\n"],
  ["before it printed anything", "0", ""],
] as const;
for (const [name, first, printed] of cases) {
  live(`keeps what a stopped command has printed: ${name}`, () =>
    provided(
      Effect.gen(function* () {
        const { run, stop } = yield* stopAfter(first, printed.trimEnd().length);
        const ended = yield* stop.pipe(Effect.provide(run.layer));
        expect(ended).toMatchObject({ exitCode: null, output: `${printed}${sentence}` });
      }),
    ),
  );
}

live("keeps only the end of a long output, with the sentence", () =>
  provided(
    Effect.gen(function* () {
      const { run, stop } = yield* stopAfter("console.log('word '.repeat(10000))", 50_000);
      const ended = yield* stop.pipe(Effect.provide(run.layer));
      expect(ended?.output).toHaveLength(MOST_OUTPUT);
      expect(ended?.output.endsWith(`word \n${sentence}`)).toBe(true);
    }),
  ),
);

live("tells the agent that has to do its step again where the command was stopped", () =>
  provided(
    Effect.gen(function* () {
      const { run, stop } = yield* stopAfter("console.log('Waits for the port')", 18);
      yield* Effect.gen(function* () {
        yield* stop;
        const runs = yield* DrawingRuns;
        yield* runs.continueRun({ runId: "run-1", redo: true, note: "It hangs" });
        // The agent, the command, the agent again, and the command again.
        yield* run.until("stepStarted", 4);
        yield* runs.endRun("run-1");
      }).pipe(Effect.provide(run.layer));
      expect(run.told[1]?.brief).toContain("It hangs");
      expect(run.told[1]?.brief).toContain(`Waits for the port\n${sentence}`);
    }),
  ),
);

for (const [name, steps, end] of [
  [
    "a command",
    [check("work", [], hangsAfter("0"))],
    { type: "checkEnded", output: "This command was stopped, because the run was ended." },
  ],
  [
    "an agent",
    [agent("work")],
    {
      type: "stepEnded",
      end: expect.objectContaining({
        outcome: "stopped",
        why: "runEnded",
        reason: "This step was stopped, because the run was ended.",
      }),
    },
  ],
] as const) {
  // A schedule can end a run too, and then no person stopped anything.
  live(`does not say that the person stopped ${name} when the run was ended`, () =>
    provided(
      Effect.gen(function* () {
        const run = yield* makeRun(steps, { work: () => Effect.never });
        yield* Effect.gen(function* () {
          const runs = yield* DrawingRuns;
          yield* runs.start(run.input);
          yield* run.until("stepStarted");
          yield* runs.endRun("run-1");
        }).pipe(Effect.provide(run.layer));
        expect(run.events()).toContainEqual(expect.objectContaining({ ...end, stepId: "work" }));
        expect(run.events().at(-1)).toMatchObject({ type: "ended" });
        expect(JSON.stringify(run.events())).not.toMatch(/You stopped|youStopped/);
      }),
    ),
  );
}

it("hands the end of a long output on to a second path, as to the steps of the first one", () => {
  const steps = [check("tests", [], "npm test"), agent("after", ["tests"])];
  const said = `${"word ".repeat(3000)}\n${sentence}`;
  const result = 'The command "npm test" did not pass.';
  const input = runOf(steps, [], {
    reused: [{ stepId: "tests", result, said, chatId: null }],
  });
  const [handed] = handOffs(input, agent("after", ["tests"]), readHistory(input, []));
  expect(handed?.theirs.startsWith(`${result}\n[cut here]\n`)).toBe(true);
  expect(handed?.theirs.endsWith(sentence)).toBe(true);
});
