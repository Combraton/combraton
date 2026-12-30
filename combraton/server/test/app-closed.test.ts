// How long agents worked when the app was closed meanwhile. A night is no work.
import * as NodeServices from "@effect/platform-node/NodeServices";
import type { RunView } from "@combraton/drawing/views";
import {
  type AppClosed,
  CommandEnvironment,
  layerNoMemory,
  layerRunWork,
  type NumberedRunEvent,
  type RunEvent,
  RunFolders,
  RunWork,
  StepRunner,
} from "@combraton/runner";
import {
  commandEnvironment,
  type FakeAgent,
  layerFakeRunFolders,
  layerFakeStepRunner,
  layerRunLogInMemory,
} from "@combraton/runner/testing";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import { inputOf } from "../src/records.ts";
import { runView } from "../src/view.ts";
import { allowsForRun, ended, permission, runRecord, started, workflow } from "./examples.ts";

const minute = 60_000;
type Timed = readonly [at: string, event: RunEvent];

const clock = (day: 23 | 24, time: string) => `2026-12-${day}T${time}:00.000Z`;
const [build, ...others] = workflow.steps;
/** The small drawing with a second agent beside the first one. */
const both = { ...workflow, steps: [build!, { ...build!, id: "beside" }, ...others] };
const viewAt = (events: readonly Timed[]) =>
  runView(
    runRecord({ plan: { ...runRecord().plan, workflow: both } }),
    events.map(([at, event], index) => ({ number: index + 1, at, event })),
  );
const workedOf = ({ steps }: RunView, stepId: string) =>
  steps.find((step) => step.stepId === stepId)?.worked;

const about = (stepId: string) => ({ stepId, round: 1 });
type Closed = { readonly appClosed?: AppClosed | null };
/** What the runner saves, one right after the other, when an agent is gone. */
const again = (stepId: string, at: string, closed: Closed, then: Closed = closed): Timed[] => {
  const filesBefore = { folder: "/runs/run-1", ref: "point-1" };
  const starting = { again: true, filesBefore, chatId: null, ...closed };
  return [
    [at, { type: "stepStarting", ...about(stepId), ...starting }],
    [at, { type: "agentRestarted", ...about(stepId), chatId: `new-${stepId}`, ...then }],
  ];
};
/** Something that happens in the run and changes nothing of the time. */
const nothing: RunEvent = { type: "permissionTakenBack", requestId: "request-0" };

const evening: readonly Timed[] = [
  [clock(23, "18:00"), started("build")],
  [clock(23, "18:10"), nothing],
];
const night = { appClosed: { from: clock(23, "18:10"), until: clock(24, "09:00") } };
const openAllTheTime = { appClosed: null };

describe("the time of an agent over a night in which the app was closed", () => {
  it.each([
    ["as the runner says it", night, openAllTheTime],
    ["in a run from before it said so", {}, {}],
  ])("is no work, %s", (_how, closed, then) => {
    const goesOn = [...evening, ...again("build", clock(24, "09:00"), closed, then)];
    expect(workedOf(viewAt(goesOn), "build")).toEqual({
      milliseconds: 10 * minute,
      since: clock(24, "09:00"),
      atLeast: true,
    });
    expect(workedOf(viewAt([...goesOn, [clock(24, "09:05"), ended("build")]]), "build")).toEqual({
      milliseconds: 15 * minute,
      since: null,
      atLeast: true,
    });
  });

  it.each([
    ["as the runner says it", night, openAllTheTime],
    ["in a run from before it said so", {}, {}],
  ])("is no work for any of two that were lost together, %s", (_how, closed, then) => {
    const view = viewAt([
      [clock(23, "18:00"), started("build")],
      [clock(23, "18:01"), started("beside")],
      [clock(23, "18:10"), nothing],
      ...again("build", clock(24, "09:00"), closed, then),
      ...again("beside", clock(24, "09:00"), closed, then),
      [clock(24, "09:05"), ended("build")],
      [clock(24, "09:05"), ended("beside")],
    ]);
    const known = { since: null, atLeast: true };
    expect(workedOf(view, "build")).toEqual({ milliseconds: 15 * minute, ...known });
    expect(workedOf(view, "beside")).toEqual({ milliseconds: 14 * minute, ...known });
  });

  it("is no work when an answer of the person is the first event in the morning", () => {
    const answered: readonly Timed[] = [
      [clock(23, "18:00"), started("build")],
      [clock(23, "18:01"), started("beside")],
      [clock(23, "18:05"), permission],
      [clock(23, "18:10"), nothing],
      [clock(24, "09:01"), allowsForRun("request-1")],
      ...again("build", clock(24, "09:02"), night, openAllTheTime),
      ...again("beside", clock(24, "09:02"), night, openAllTheTime),
    ];
    const known = { since: clock(24, "09:02"), atLeast: true };
    // It waited for that answer since 18:05, and was gone when it came.
    expect(workedOf(viewAt(answered), "build")).toEqual({ milliseconds: 5 * minute, ...known });
    expect(workedOf(viewAt(answered), "beside")).toEqual({ milliseconds: 9 * minute, ...known });
  });

  it("is no work of an agent that the app goes on with, and its work after that counts", () => {
    const beside: Timed = [clock(23, "18:01"), started("beside")];
    const end = { ...ended("build"), ...night } as RunEvent;
    const view = viewAt([evening[0]!, beside, evening[1]!, [clock(24, "11:00"), end]]);
    expect(workedOf(view, "build")).toEqual({
      milliseconds: 130 * minute,
      since: null,
      atLeast: true,
    });
    // What one agent tells of the app holds for each that was at work then.
    expect(workedOf(view, "beside")).toEqual({
      milliseconds: 9 * minute,
      since: clock(24, "09:00"),
      atLeast: true,
    });
  });

  it("does not take from an agent that asked in the morning what it did after the answer", () => {
    const asks = { ...permission, ...night } as RunEvent;
    const view = viewAt([
      ...evening,
      [clock(24, "09:10"), asks],
      [clock(24, "10:00"), allowsForRun("request-1")],
      [clock(24, "10:30"), { ...ended("build"), ...night } as RunEvent],
    ]);
    expect(workedOf(view, "build")).toEqual({
      milliseconds: 50 * minute,
      since: null,
      atLeast: true,
    });
    const [request] = viewAt([...evening, [clock(24, "09:10"), asks]]).requests;
    expect(request).not.toHaveProperty("appClosed");
  });
});

it("an agent that crashed while the app was open takes nothing from the one beside it", () => {
  const lost = { ...ended("beside", { outcome: "failed", why: "restarted" }) };
  const view = viewAt([
    [clock(23, "15:00"), started("build")],
    [clock(23, "15:00"), started("beside")],
    ...again("build", clock(23, "15:30"), openAllTheTime),
    [clock(23, "15:40"), ended("build")],
    [clock(23, "18:00"), nothing],
    [
      clock(24, "09:00"),
      { ...lost, appClosed: { from: clock(23, "18:00"), until: clock(24, "09:00") } } as RunEvent,
    ],
  ]);
  // The app saw all of the first one, and knows it.
  expect(workedOf(view, "build")).toEqual({ milliseconds: 40 * minute, since: null });
  expect(workedOf(view, "beside")).toEqual({
    milliseconds: 180 * minute,
    since: null,
    atLeast: true,
  });
});

describe("a run that the real runner goes on with a day later", () => {
  const crashesOnce = (): FakeAgent => {
    let starts = 0;
    return () => (++starts === 1 ? Effect.die("crash") : Effect.succeed({ result: "Mended it" }));
  };
  it.live.each([
    ["whose agent is gone", crashesOnce(), "done", true],
    ["whose agent goes on", () => Effect.succeed({ result: "Mended it" }), "done", true],
    ["whose agent is gone with its files", crashesOnce(), "failed", false],
  ] as const satisfies readonly (readonly [string, FakeAgent, string, boolean])[])(
    "counts ten minutes and what comes now, %s",
    ([, obey, state, hasFiles]) =>
      Effect.gen(function* () {
        const folder = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
        const saved = new Map<string, readonly NumberedRunEvent[]>();
        const layer = layerRunWork.pipe(
          Layer.provideMerge(
            Layer.mergeAll(
              layerFakeStepRunner(obey),
              layerFakeRunFolders,
              layerRunLogInMemory(saved),
              layerNoMemory,
              Layer.succeed(CommandEnvironment, { current: Effect.succeed(commandEnvironment) }),
            ),
          ),
        );
        const run = runRecord();
        yield* Effect.gen(function* () {
          const { chatId } = yield* (yield* StepRunner).startStep({
            kind: "agent",
            title: build!.name,
            agent: "codex",
            files: "changes",
            brief: "b",
            projectId: "project-1",
            folder,
            key: "run-1/build/1",
          });
          const known = yield* (yield* RunFolders).save(folder);
          const filesBefore = hasFiles ? known : { folder, ref: "none" };
          const start = { ...started("build"), chatId, filesBefore } as RunEvent;
          const now = yield* DateTime.now;
          const ago = (minutes: number) => DateTime.formatIso(DateTime.subtract(now, { minutes }));
          saved.set("run-1", [
            { number: 1, at: ago(1440), event: start },
            { number: 2, at: ago(1430), event: nothing },
          ]);
          yield* (yield* RunWork).move(inputOf(run, folder));
        }).pipe(Effect.provide(layer));
        const view = runView(run, saved.get("run-1")!);
        expect(view.steps[0]).toMatchObject({ state });
        const worked = workedOf(view, "build");
        expect(worked).toMatchObject({ since: null, atLeast: true });
        expect(worked?.milliseconds).toBeGreaterThanOrEqual(10 * minute);
        expect(worked?.milliseconds).toBeLessThan(11 * minute);
      }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});
