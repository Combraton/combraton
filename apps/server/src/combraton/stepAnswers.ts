// The way of an answer from the drawing to the agent, while the chat can answer the same request.
import { RunnerError } from "@combraton/runner";
import {
  CommandId,
  type OrchestrationV2Command,
  type RuntimeRequestId,
  type ThreadId,
} from "@combraton-base/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";

import * as ThreadManagement from "../orchestration-v2/ThreadManagementService.ts";
import { cannot } from "./stepChats.ts";

type Respond = Extract<OrchestrationV2Command, { readonly type: "runtime-request.respond" }>;

/** The requests that the drawing answers, each with whether its answer was the one that counted. */
export type Answers = Map<string, Deferred.Deferred<boolean>>;

/** Whether the answer of the drawing counted. It waits for one that is on its way. */
export const isOurs = (answers: Answers, requestId: string): Effect.Effect<boolean> => {
  const counted = answers.get(requestId);
  return counted === undefined ? Effect.succeed(false) : Deferred.await(counted);
};

/** Somebody else was faster. */
export const tooLate = new RunnerError({ why: "notNow", message: "This was answered already." });

const didNotArrive = cannot("The answer did not reach the agent.");

/** Gives an answer to the agent. When the chat was faster, it says so. */
export const giveAnswer = Effect.fn("stepRunner.giveAnswer")(function* (
  answers: Answers,
  to: { readonly threadId: ThreadId; readonly requestId: RuntimeRequestId },
  answer: Omit<Respond, "type" | "commandId" | "threadId" | "requestId">,
) {
  const threads = yield* ThreadManagement.ThreadManagementService;
  const { threadId, requestId } = to;
  const counted = Deferred.makeUnsafe<boolean>();
  answers.set(requestId, counted);
  const isOpen = threads.getThreadRecords(threadId, ["runtimeRequests"]).pipe(
    Effect.map(({ runtimeRequests }) =>
      runtimeRequests.some(({ id, status }) => id === requestId && status === "pending"),
    ),
    // Nobody knows, so the person hears why the answer failed.
    Effect.orElseSucceed(() => true),
  );
  yield* threads
    .dispatch({
      type: "runtime-request.respond",
      commandId: CommandId.make(`drawing-answer:${requestId}`),
      threadId,
      requestId,
      ...answer,
    })
    .pipe(
      // Also when it takes so long that nobody waits for it any more.
      Effect.onExit((exit) => {
        if (Exit.isFailure(exit)) answers.delete(requestId);
        return Deferred.succeed(counted, Exit.isSuccess(exit));
      }),
      Effect.catch((error) =>
        Effect.flatMap(isOpen, (open) => Effect.fail(open ? didNotArrive(error) : tooLate)),
      ),
    );
});
