// A step that would be told more than the app can send, with the real runner and through the calls that the
// page makes: each way out that the person reads is taken here, and the run comes to its end.
import { type Step, tooLongLine } from "@combraton/drawing";
import type { RunView } from "@combraton/drawing/views";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  agentStep,
  checkStep,
  isOver,
  isPaused,
  makePlace,
  onThisComputer,
  type OpenApp,
  questionStep,
  sayYes,
  startWork,
  writes,
} from "./drawingPathsTestkit.ts";
import { layerSomebodyAsks } from "./noAgentsTestkit.ts";

const slow = 60_000;
const agents = { "The build": writes("built.txt", () => "all") };
const drawn = (brief: string): readonly Step[] => [
  agentStep("build", { brief }),
  checkStep("check", "built.txt", ["build"]),
  questionStep("question", ["check"]),
];
const isBuildToo = ({ workflow }: RunView, brief: string) =>
  workflow.steps.some((step) => step.kind === "agent" && step.brief === brief);

/** Continue, as the button of the page. */
const goOn = ({ server }: OpenApp, runId: string) =>
  server.continueRun({ runId, redo: false, note: "" });

/** The agent in the chat about the workflow proposes another text for the first step. */
const proposesText = Effect.fnUntraced(function* (
  { server, reading, proposing }: OpenApp,
  workId: string,
  brief: string,
) {
  const { chatId } = yield* server.askWorkflow({ workId, words: "Make it shorter", by: null });
  const first = yield* reading.drawing(chatId, { path: "first" });
  // So long a text comes in many parts, and nobody may propose anything before they read them all.
  const count = Number(/part 1 of (\d+)/.exec(first)?.[1]);
  expect(count).toBeGreaterThan(10);
  for (let part = 2; part <= count; part += 1) {
    yield* reading.drawing(chatId, { path: "first", part });
  }
  const workflow = { steps: [{ id: "build", brief }, { id: "check" }, { id: "question" }] };
  yield* proposing.propose(chatId, { agent: "claude", workflow, why: "You asked for it." });
  const [{ proposalId } = { proposalId: "" }] = (yield* server.listProposals({ workId })).proposals;
  const proposal = yield* server.showProposal({ proposalId });
  return { proposalId, seen: proposal.can?.seen ?? "" };
});

/** The run waits before the agent started, and the page offers only what helps. */
const waits = Effect.fnUntraced(function* (app: OpenApp, workId: string, says: string) {
  const run = yield* app.until(workId, "first", isPaused);
  expect(run.pause).toMatchObject({ isTooLong: true, actions: ["continue", "end"] });
  expect(run.pause?.text).toContain(says);
  expect(run.steps[0]).toMatchObject({ state: "failed", line: tooLongLine, chatId: null });
});

it.live(
  "goes on to its end after a shorter text of the step from the chat, Apply and Continue",
  () =>
    Effect.gen(function* () {
      const { told, open } = yield* makePlace(agents, layerSomebodyAsks("Make it shorter"));
      yield* open((app) =>
        Effect.gen(function* () {
          const { server, until } = app;
          const { workId, runId } = yield* startWork(app, drawn("w".repeat(130_000)));
          yield* waits(
            app,
            workId,
            "Ask for a shorter one in the chat of this workflow, press Apply, and then Continue.",
          );
          const shorter = "Build it with one window.";
          yield* server.applyProposal(yield* proposesText(app, workId, shorter));
          // Apply alone starts nothing: the run waits for the person.
          const changed = yield* until(workId, "first", (run) => isBuildToo(run, shorter));
          expect(changed.state).toBe("paused");
          expect(changed.pause?.text).toMatch(
            / was too long\. The workflow was changed since then\.$/,
          );
          expect(told).toEqual([]);
          yield* goOn(app, runId);
          yield* sayYes(app, workId, "first");
          const { state, steps } = yield* until(workId, "first", isOver);
          expect(state).toBe("done");
          expect(steps.map((step) => step.state)).toEqual(["done", "done", "done"]);
          expect(told.map(({ brief }) => brief.includes(shorter))).toEqual([true]);
        }),
      );
    }).pipe(onThisComputer),
  slow,
);

it.live(
  "begins in a copy with a shorter goal, after the end of the run",
  () =>
    Effect.gen(function* () {
      const { told, open } = yield* makePlace(agents);
      yield* open((app) =>
        Effect.gen(function* () {
          const { server, until } = app;
          const goal = "g".repeat(130_000);
          const { workId, runId } = yield* startWork(
            app,
            drawn("Build it."),
            [],
            null,
            undefined,
            goal,
          );
          yield* waits(
            app,
            workId,
            "The longest part that you can shorten is the goal, with 130,000 letters. It stays as it is in this run. End the run, choose “Copy with a new goal”, and shorten it there.",
          );
          yield* server.endRun({ runId });
          yield* until(workId, "first", isOver);
          const shorter = "A window that opens";
          const copy = yield* server.copyWork({ workId, seen: 1, goal: shorter });
          yield* server.startRun({ workId: copy.workId, seen: 1 });
          yield* sayYes(app, copy.workId, "first");
          expect((yield* until(copy.workId, "first", isOver)).state).toBe("done");
          expect(told.map(({ brief }) => brief.includes(shorter))).toEqual([true]);
        }),
      );
    }).pipe(onThisComputer),
  slow,
);
