// What the person does with a run that goes on: answers, stops a step, lets it go on, or ends it.
import { thePath } from "@combraton/drawing";
import type { RequestAnswer, RunView } from "@combraton/drawing/views";
import { DrawingRuns } from "@combraton/runner";
import * as Effect from "effect/Effect";

import { fromRunner, mayBeMerged, notFound, notNow, runItAgain, wrongInput } from "./errors.ts";
import { fits, readyOne } from "./given-answer.ts";
import { Following } from "./following.ts";
import { untilRead } from "./going-on.ts";
import { savedSetup } from "./project-setup.ts";
import { Projects } from "./projects.ts";
import type { RunRecord } from "./records.ts";
import { askToEnd } from "./unread-end.ts";
import { Store } from "./store.ts";
import { runView } from "./view.ts";

/** A run that has not ended, with what the page shows of it. */
const openRun = Effect.fnUntraced(function* (runId: string) {
  const run = yield* (yield* Store).run(runId);
  if (run.endedAt !== null) return yield* notNow("This run has ended.", runItAgain);
  const view: RunView = run.view ?? runView(run, []);
  return { run, view };
});

/** Hands the person's answer to the step that waits for it. */
export const answer = Effect.fn("answer")(function* (input: {
  readonly runId: string;
  readonly requestId: string;
  readonly answer: RequestAnswer;
}) {
  const { view } = yield* openRun(input.runId);
  const request = view.requests.find(({ requestId }) => requestId === input.requestId);
  if (!request) {
    return yield* notNow(
      "This was answered already, or nobody asks it any more.",
      "Look at the drawing again.",
    );
  }
  if (request.kind === "agentQuestion" && request.answers === undefined) {
    return yield* wrongInput("The agent asks this in its chat.", "Open the chat and answer there.");
  }
  const given = readyOne(request, input.answer);
  if (!fits(request, given)) {
    return yield* wrongInput("This answer does not fit the question.", "Pick one of the answers.");
  }
  yield* (yield* DrawingRuns).answer({ ...input, answer: given }).pipe(Effect.catch(fromRunner));
  return {};
});

/** From now on the person is asked again for a command that they had allowed for the run. */
export const takeBackPermission = Effect.fn("takeBackPermission")(function* (input: {
  readonly runId: string;
  readonly requestId: string;
}) {
  yield* openRun(input.runId);
  yield* (yield* DrawingRuns).takeBackPermission(input).pipe(Effect.catch(fromRunner));
  return {};
});

/** Stops one step. The run pauses there, and the person decides how it goes on. */
export const stopStep = Effect.fn("stopStep")(function* (input: {
  readonly runId: string;
  readonly stepId: string;
}) {
  const { view } = yield* openRun(input.runId);
  const step = view.steps.find(({ stepId }) => stepId === input.stepId);
  if (!step) return yield* notFound("step");
  if (step.state !== "working" && step.state !== "needsYou") {
    return yield* notNow("This step is not at work, so there is nothing to stop.");
  }
  yield* (yield* DrawingRuns).stopStep(input).pipe(Effect.catch(fromRunner));
  return {};
});

/**
 * The folder of a run could not be made, and the person says "Try again". They may have mended the
 * command or the folder of the project, so it takes both as they are now. Only a person comes here.
 */
const takeSetupOfNow = Effect.fnUntraced(function* ({ runId, plan: { projectId } }: RunRecord) {
  const setup = yield* savedSetup(projectId);
  const projectFolder = yield* (yield* Projects).folderOf(projectId);
  yield* (yield* Store).changeRun(runId, ({ plan, ...run }) => ({
    ...run,
    plan: { ...plan, ...(setup && { setup }), ...(projectFolder !== null && { projectFolder }) },
  }));
});

/** Goes on after a pause, also after one that the server itself had to make. */
export const continueRun = Effect.fn("continueRun")(function* (input: {
  readonly runId: string;
  readonly redo: boolean;
  readonly note: string;
}) {
  const following = yield* Following;
  const goOn = Effect.gen(function* () {
    const { run, view } = yield* openRun(input.runId);
    if (run.mergedAt !== null) {
      return yield* notNow(
        "This path is in your folder already, so it does not go on.",
        runItAgain,
      );
    }
    if (run.seen.merging) return yield* mayBeMerged(thePath[run.path]);
    if (!view.pause) return yield* notNow("This run is not paused.");
    if (!view.pause.actions.includes(input.redo ? "redo" : "continue")) {
      return yield* notNow("The run cannot go on like this.", "Pick one of the buttons there.");
    }
    if (run.trouble !== null) {
      if (run.folder === null) yield* takeSetupOfNow(run);
      return yield* following.launch(input.runId);
    }
    yield* (yield* DrawingRuns).continueRun(input).pipe(Effect.catch(fromRunner));
  });
  const { workId } = yield* (yield* Store).run(input.runId);
  yield* following.evenUnread(workId)(goOn);
  return {};
});

/** Ends a run that stands in trouble because its log could not be read. */
const endUnread = Effect.fnUntraced(function* (runId: string) {
  const following = yield* Following;
  const how = yield* askToEnd(runId);
  // The log is there again, and has the end too.
  if (how === "over") return yield* following.launch(runId);
  yield* following.end(runId, how === "unread");
});

/** Gives a run up. Its receipt stays, and its folder until the person removes it. Ending it twice is fine. */
export const endRun = Effect.fn("endRun")(function* ({ runId }: { readonly runId: string }) {
  const store = yield* Store;
  const following = yield* Following;
  const { workId } = yield* store.run(runId);
  const end = Effect.gen(function* () {
    const { seen, trouble } = yield* store.run(runId);
    if (seen.goingOn && trouble !== null) return yield* endUnread(runId);
    yield* untilRead(workId, runId);
    const run = yield* store.run(runId);
    if (run.endedAt !== null) return;
    // Before its folder is ready, the runner has never heard of a run.
    if (run.folder === null) return yield* following.end(runId);
    const runs = yield* DrawingRuns;
    if (run.trouble === null) {
      // "notNow" means that it has just come to its end by itself.
      return yield* runs
        .endRun(runId)
        .pipe(Effect.catch((error) => (error.why === "notNow" ? Effect.void : fromRunner(error))));
    }
    // Only when the runner does not have it any more may the server say that it has ended.
    yield* runs
      .endRun(runId)
      .pipe(
        Effect.catch((error) =>
          error.why === "notFound" || error.why === "notNow" ? Effect.void : fromRunner(error),
        ),
      );
    yield* following.end(runId);
  });
  yield* following.evenUnread(workId)(end);
  return {};
});
