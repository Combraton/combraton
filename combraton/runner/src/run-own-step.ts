// The steps that need no agent: a command that runs in the folder, and a question to the person.
import { type CheckStep, type QuestionStep, riskyCommand } from "@combraton/drawing";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";

import { keyOf } from "./at-work.ts";
import { ChecksAtWork } from "./checks-at-work.ts";
import { type CommandEnd, CommandEnvironment, runCommand } from "./run-check.ts";
import type { RunEvent } from "./run-events.ts";
import { checkFolder, filesBefore, filesOfCommand } from "./run-files.ts";
import type { RunInput } from "./runs.ts";
import { type Found, save, saveDecided } from "./save-move.ts";

const byPerson: CommandEnd = { exitCode: null, output: "You stopped this command." };
const byTheApp: CommandEnd = {
  exitCode: null,
  output: "The app was stopped while this command ran. It may have done its work.",
};

const pausedAfter = (end: CommandEnd, { id: stepId, name }: CheckStep): readonly RunEvent[] => {
  const text = `You stopped “${name}”.`;
  if (end === byPerson) return [{ type: "paused", stepId, why: "youStopped", text }];
  return end === byTheApp ? [{ type: "paused", stepId, why: "restarted", text: end.output }] : [];
};

/** Whether a second start may do harm. Who asks right before a command does not want it twice. */
const mayDoHarm = ({ workflow: { steps } }: RunInput, { command, after }: CheckStep) =>
  riskyCommand(command) || steps.some(({ id, kind }) => kind === "question" && after.includes(id));

/** Runs the command of a check to its end, or until the person stops it. */
export const doCheck = Effect.fn("RunWork.check")(function* (
  found: Found,
  step: CheckStep,
  stopped: Deferred.Deferred<void>,
) {
  const { input, history } = found;
  const { runId, folder } = input;
  const { command } = step;
  yield* checkFolder(folder);
  const known = history.steps.get(step.id);
  const began = known?.working != null;
  const round = (known?.rounds ?? 0) + (began ? 0 : 1);
  const about = { stepId: step.id, round };
  const before = yield* filesBefore(input, history, step);
  // Nobody knows how far it came. Only the person can say whether it may be done twice.
  const isCutOff = began && mayDoHarm(input, step);
  if (!isCutOff) {
    // Saved also for the second start of the same round, so that the card can tell of it.
    const started = { type: "stepStarted", ...about, chatId: null, brief: null } as const;
    // The run may have ended or changed just now, and then the command does not start.
    if (!(yield* saveDecided(found, { ...started, filesBefore: before }))) return;
  }
  const environment = yield* (yield* CommandEnvironment).current;
  const saveEnd = Effect.fnUntraced(function* (end: CommandEnd) {
    // Before the next step can start, because it may change the files.
    const files = yield* filesOfCommand(folder, before);
    const ended = { type: "checkEnded", ...about, command, ...end, ...files } as const;
    yield* save(runId, ended, ...pausedAfter(end, step));
  });
  if (isCutOff) return yield* saveEnd(byTheApp);
  // What it printed is shown until its end is saved, or there would be a moment with neither.
  yield* (yield* ChecksAtWork).during({ runId, ...about }, (print) =>
    runCommand(command, folder, environment, print).pipe(
      Effect.raceFirst(Effect.as(Deferred.await(stopped), byPerson)),
      Effect.andThen(saveEnd),
    ),
  );
});

/** Asks the person. The run waits for the answer. */
export const doAsk = Effect.fn("RunWork.ask")(function* (found: Found, step: QuestionStep) {
  const { input, history } = found;
  const round = (history.steps.get(step.id)?.rounds ?? 0) + 1;
  const requestId = keyOf(input.runId, step.id, round, false);
  yield* saveDecided(
    found,
    {
      type: "stepStarted",
      stepId: step.id,
      round,
      chatId: null,
      brief: null,
      filesBefore: null,
    },
    { type: "asked", requestId, stepId: step.id },
  );
});
