// A run that a schedule started comes to its limit, with the real runner and real commands. Whatever is
// at work at that moment, the run ends and nothing of it goes on.
import type { Step, Workflow } from "@combraton/drawing";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import {
  isOver,
  makePlace,
  onThisComputer,
  type OpenApp,
  startWork,
} from "./drawingPathsTestkit.ts";
import { readProject } from "./folderTestkit.ts";

const slow = 60_000;
const times = { kind: "days", at: "09:00", weekdays: [0, 1, 2, 3, 4, 5, 6] } as const;

const command = (id: string, text: string, after: readonly string[]): Step => ({
  kind: "check",
  id,
  name: `The ${id}`,
  command: text,
  after,
});
/** Works far longer than the test. */
const longOne = `"${process.execPath}" -e "setTimeout(() => {}, 600000)"`;

const printsFirst = `"${process.execPath}" -e "console.log('Waits for the port'); setTimeout(() => {}, 600000)"`;

type Place = Effect.Success<ReturnType<typeof makePlace>>;

const turnTo = ({ clock }: Place, time: string) =>
  Effect.suspend(() => {
    clock.now = DateTime.toUtc(DateTime.makeUnsafe(`2026-12-28T${time}Z`));
    return clock.look;
  });

/** A work whose first run is over, with a schedule of one minute that has just started the next one. */
const begin = Effect.fnUntraced(function* (
  place: Place,
  { server }: OpenApp,
  steps: Workflow["steps"],
) {
  const workflow: Workflow = {
    format: "combraton.workflow/1",
    name: "Try it",
    summary: "Commands run.",
    useWhen: "Always.",
    blanks: [],
    steps,
    loops: [],
  };
  const projectId = "project-1";
  yield* server.saveProjectSetup({ projectId, setup: { prepareCommand: null, copyFiles: [] } });
  const from = { kind: "workflow", workflow } as const;
  const { workId } = yield* server.createWork({ projectId, goal: "Go", from, chatId: null });
  const { agree } = yield* server.toSchedule({ workId, times });
  yield* server.saveSchedule({ workId, times, minutes: 1, agree });
  yield* turnTo(place, "09:00:00");
  return workId;
});

describe("a scheduled run at its limit", () => {
  it.live(
    "ends while a command is at work, and the step after it never begins",
    () =>
      Effect.gen(function* () {
        const place = yield* makePlace({});
        const mine = yield* readProject(place.project.folder);
        yield* place.open((app) =>
          Effect.gen(function* () {
            const steps = [command("wait", printsFirst, []), command("next", "exit 0", ["wait"])];
            const workId = yield* begin(place, app, steps);
            const { runId: now } = yield* app.until(
              workId,
              "first",
              (run) => run.steps[0]?.state === "working",
            );
            yield* app.server.watchCheck({ runId: now, stepId: "wait" }).pipe(
              Stream.takeUntil(({ atWork }) => atWork?.text.includes("port") === true),
              Stream.runDrain,
            );
            yield* turnTo(place, "09:01:00");
            const run = yield* app.until(workId, "first", isOver);
            expect(run).toMatchObject({
              state: "ended",
              now: "After 1 minute of work the schedule ended this run.",
            });
            expect(run.steps.map(({ state }) => state)).toEqual(["stopped", "waiting"]);
            expect(run.mergedAt).toBeNull();
            const { runId } = run;
            const step = yield* app.server.stepDetails({ runId, stepId: "wait", round: null });
            expect(step.command?.output).toBe(
              "Waits for the port\nThis command was stopped, because the run was ended.",
            );
            // Nobody pressed anything, so nothing that the person can read may say that they did.
            const all = [run, step, yield* app.server.runLog({ runId })];
            expect(JSON.stringify([all, yield* app.eventsOf(runId)])).not.toContain("You ");
          }),
        );
        expect(yield* readProject(place.project.folder)).toEqual(mine);
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "ends at whatever moment it comes, also when a step is just about to start",
    () =>
      Effect.gen(function* () {
        const place = yield* makePlace({});
        yield* place.open((app) =>
          Effect.gen(function* () {
            // Many short steps, so that the end comes between two of them or at the start of one.
            const steps = Array.from({ length: 11 }, (_, index) =>
              command(`s${index}`, "exit 0", index === 0 ? [] : [`s${index - 1}`]),
            );
            const last = command("wait", longOne, ["s10"]);
            const ended = new Map<string, readonly unknown[]>();
            for (const reached of [0, 3, 7]) {
              place.clock.now = DateTime.toUtc(DateTime.makeUnsafe("2026-12-28T08:00:00Z"));
              const workId = yield* begin(place, app, [...steps, last]);
              yield* app.until(
                workId,
                "first",
                (run) => run.steps.filter(({ state }) => state === "done").length >= reached,
              );
              yield* turnTo(place, "09:01:00");
              const run = yield* app.until(workId, "first", isOver);
              expect(run.state).toBe("ended");
              const events = yield* app.eventsOf(run.runId);
              // Before its folder is ready the runner has not heard of a run, so it has no log.
              if (reached > 0) expect(events.at(-1)).toMatchObject({ event: { type: "ended" } });
              ended.set(run.runId, events);
            }
            // The later runs took their time, and in it nothing of the earlier ones went on.
            for (const [runId, events] of ended) {
              expect(yield* app.eventsOf(runId)).toEqual(events);
            }
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );

  it.live(
    "has nothing to do with a run that the person started",
    () =>
      Effect.gen(function* () {
        const place = yield* makePlace({});
        yield* place.open((app) =>
          Effect.gen(function* () {
            const { workId, runId } = yield* startWork(app, [command("wait", longOne, [])]);
            const { agree } = yield* app.server.toSchedule({ workId, times });
            yield* app.server.saveSchedule({ workId, times, minutes: 1, agree });
            yield* app.until(workId, "first", (run) => run.steps[0]?.state === "working");
            yield* turnTo(place, "09:00:00");
            yield* turnTo(place, "09:01:00");
            yield* turnTo(place, "09:02:00");
            const { runs } = yield* app.server.listRuns({ workId });
            expect(runs).toHaveLength(1);
            expect(runs[0]?.paths[0]?.state).toBe("running");
            expect((yield* app.eventsOf(runId)).at(-1)).toMatchObject({
              event: { type: "stepStarted" },
            });
            yield* app.server.endRun({ runId });
            yield* app.until(workId, "first", isOver);
          }),
        );
      }).pipe(onThisComputer),
    slow,
  );
});
