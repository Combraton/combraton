// What a green check means, with real commands that change files: it passed on what is there now.
import type { Step } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import type { FakeAgent } from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import {
  agentStep,
  foldersOf,
  isOver,
  isPaused,
  makePlace,
  onThisComputer,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";
import { write } from "./folderTestkit.ts";

const slow = 60_000;
const good = "grep -q good a.txt";
const agents = { "The build": writes("a.txt", () => "good\n") };

const command = (id: string, text: string, after: string): Step => ({
  kind: "check",
  id,
  name: `The ${id}`,
  command: text,
  after: [after],
});

/** Runs these commands one after the other, and gives what the person is told then. */
const runAll = Effect.fnUntraced(function* (
  commands: Readonly<Record<string, string>>,
  isThere: (run: RunView) => boolean = isOver,
  made: Readonly<Record<string, FakeAgent>> = agents,
) {
  const { open } = yield* makePlace(made);
  let last = "build";
  const steps = Object.entries(commands).map(([id, text]) => {
    const step = command(id, text, last);
    last = id;
    return step;
  });
  return yield* open((app) =>
    Effect.gen(function* () {
      const { workId, runId } = yield* startWork(app, [agentStep("build"), ...steps]);
      const run = yield* app.until(workId, "first", isThere);
      const { notProved } = yield* app.server.toMerge({ runId });
      const receipt = yield* app.server.receipt({ runId });
      expect(receipt.notProved).toEqual(notProved);
      const card = yield* app.until(workId, "first", isThere);
      return { run, card, notProved, proved: receipt.proved.map(({ name }) => name) };
    }),
  );
});

describe("a green check", () => {
  it.live(
    "is none when a later command changed a file, however quick they all are",
    () =>
      Effect.gen(function* () {
        const many: FakeAgent = ({ folder }) =>
          Effect.sync(() => {
            for (let at = 0; at < 300; at += 1)
              write(folder, `src/${at}.txt`, "line\n".repeat(200));
            write(folder, "a.txt", "good\n");
            return { result: "Built" };
          });
        const five = { one: good, two: good, three: good, four: good, five: good };
        const { notProved, proved } = yield* runAll(
          { ...five, format: "echo bad > a.txt" },
          isOver,
          { "The build": many },
        );
        expect(proved).toEqual([]);
        expect(notProved).toEqual([
          ...Object.keys(five).map((id) => `"The ${id}" passed before the last change.`),
          '"The format" passed, but it changed files itself: a.txt.',
        ]);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "is none when the command itself changed a file that was there",
    () =>
      Effect.gen(function* () {
        const { run, notProved } = yield* runAll({ tests: `${good} && echo bad > a.txt` });
        expect(run.now).toBe("Finished. No command checked the last change.");
        expect(run.steps[1]).toMatchObject({
          proved: false,
          line: "Passed, but it changed files itself.",
        });
        expect(notProved).toEqual(['"The tests" passed, but it changed files itself: a.txt.']);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "stays when commands only add files, and the list names the last ones",
    () =>
      Effect.gen(function* () {
        const { run, notProved, proved } = yield* runAll({
          tests: `${good} && mkdir cache && echo 1 > "cache/é 1" && echo 2 > cache/2`,
          report: `${good} && echo fine > "the report.txt"`,
        });
        expect(proved).toEqual(["The tests", "The report"]);
        expect(run.now).toBe('Finished. "The tests" and "The report" passed.');
        expect(notProved).toEqual([
          '"The report" made 1 new file, and "The tests" ran before that: the report.txt.',
        ]);
      }).pipe(onThisComputer),
    slow,
  );

  // With `sh`, because the shell of Windows has neither `!` nor `;`.
  const noBad = `${good} && sh -c "! test -f bad.txt"`;
  const sawNot = '"The report" made 1 new file, and "The tests" ran before that: bad.txt.';

  it.live(
    "stays, and the list says which command never saw a new file, also when a later one did",
    () =>
      Effect.gen(function* () {
        const commands = { tests: noBad, report: "echo x > bad.txt", last: "true" };
        const { notProved, proved } = yield* runAll(commands);
        expect(proved).toEqual(["The tests", "The report", "The last"]);
        expect(notProved).toEqual([sawNot]);
        const alone = yield* runAll({ report: `${good} && echo x > bad.txt` });
        expect(alone.notProved).toEqual([
          '"The report" made 1 new file itself, and no command ran on it: bad.txt.',
        ]);
        const seen = yield* runAll({ report: "echo x > bad.txt", tests: good });
        expect(seen.notProved).toEqual([]);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "stays, and the list names the new file of a command that failed, also after its next try",
    () =>
      Effect.gen(function* () {
        const { open } = yield* makePlace(agents);
        const report = 'sh -c "test -f bad.txt && exit 0; echo x > bad.txt; exit 1"';
        const steps = [
          agentStep("build"),
          command("tests", noBad, "build"),
          command("report", report, "tests"),
        ];
        yield* open((app) =>
          Effect.gen(function* () {
            const { workId, runId } = yield* startWork(app, steps);
            yield* app.until(workId, "first", isPaused);
            const { notProved } = yield* app.server.toMerge({ runId });
            expect(notProved).toEqual(['"The report" did not pass.', sawNot]);
            yield* app.server.continueRun({ runId, redo: true, note: "" });
            yield* app.until(workId, "first", isOver);
            expect((yield* app.server.toMerge({ runId })).notProved).toEqual([sawNot]);
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "is none when nobody could look at the files after the command",
    () =>
      Effect.gen(function* () {
        const { open, told } = yield* makePlace(agents);
        yield* open((app) =>
          Effect.gen(function* () {
            const steps = [
              agentStep("build"),
              command("tests", `${good} && git init -q in`, "build"),
            ];
            const { workId, runId } = yield* startWork(app, steps);
            yield* app.until(workId, "first", isOver);
            const [folder = ""] = foldersOf(told);
            yield* (yield* FileSystem.FileSystem).remove(`${folder}/in`, { recursive: true });
            write(folder, "a.txt", "bad\n");
            const { notProved } = yield* app.server.toMerge({ runId });
            expect(notProved).toEqual([
              '"The tests" passed, but nobody knows whether the files changed since.',
            ]);
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "is none on the card of a paused run either, once somebody looked",
    () =>
      Effect.gen(function* () {
        const { card, notProved } = yield* runAll(
          { tests: good, format: "echo bad > a.txt && exit 1" },
          isPaused,
        );
        expect(notProved).toEqual([
          '"The tests" passed before the last change.',
          '"The format" did not pass.',
        ]);
        expect(card.steps[1]).toMatchObject({
          proved: false,
          line: "Passed before the last change.",
        });
      }).pipe(onThisComputer),
    slow,
  );
});
