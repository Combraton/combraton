// The copy of the project that the agent in the chat about a workflow reads. Nobody can write there,
// so it can go at any time and be made anew at the same place.
import { CallError } from "@combraton/drawing/views";
import { type OneByOne, oneByOne, RunFolders } from "@combraton/runner";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Chats } from "./chats.ts";
import { folderToRunIn } from "./project-setup.ts";
import type { WorkRecord } from "./records.ts";
import { Store } from "./store.ts";

/** Makes and removes these copies, one thing after the other for each work. */
export class WorkflowCopies extends Context.Service<
  WorkflowCopies,
  {
    /** The row in which a copy also goes, so that none goes while somebody asks. */
    readonly oneByOne: OneByOne;
    /** Removes the copy of a work in the archive. Nobody waits for it. */
    readonly remove: (workId: string) => Effect.Effect<void>;
  }
>()("@combraton/server/workflow-copies/WorkflowCopies") {}

/**
 * Makes the copy of a work with the project's files as they are now, and gives it with that moment.
 * One that is there stays, with its own.
 */
export const copyFor = Effect.fn("copyFor")(function* (work: WorkRecord) {
  const { workId, projectId, workflowChat } = work;
  const projectFolder = yield* folderToRunIn(projectId, "ask again");
  // Before the copy is made: of a merge in between, nobody says that it is in there.
  const copiedAt = workflowChat?.copiedAt ?? DateTime.formatIso(yield* DateTime.now);
  const from = { projectFolder, copyFiles: [], prepareCommand: null, from: null };
  const { folder } = yield* (yield* RunFolders).create({ runId: workId, ...from }).pipe(
    Effect.tapError((error) => Effect.logWarning("A copy to read could not be made", error)),
    Effect.mapError(
      ({ message }) =>
        new CallError({
          reason: "failed",
          message,
          nextAction: "If that is something in the project, change it there. Then ask again.",
        }),
    ),
  );
  return { folder, copiedAt };
});

const removeOld = Effect.fn("WorkflowCopies.remove")(
  function* (workId: string) {
    const store = yield* Store;
    const { archived, workflowChat } = yield* store.work(workId);
    if (!archived || workflowChat === null) return;
    const { chatId, folder } = workflowChat;
    // Its agent still reads there. The copy goes when the work is archived the next time.
    if (yield* (yield* Chats).isAtWork(chatId)) return;
    yield* (yield* RunFolders).remove(folder);
    const withoutCopy = { chatId, folder };
    yield* store.changeWork(workId, (now) => Effect.succeed({ ...now, workflowChat: withoutCopy }));
  },
  (work, workId) =>
    Effect.catch(work, (error) =>
      Effect.logWarning("A copy to read could not be removed", { workId, error }),
    ),
);

/** The one row for each work. */
export const layerWorkflowCopies = Layer.effect(
  WorkflowCopies,
  Effect.gen(function* () {
    const here = Effect.provideContext(yield* Effect.context<Chats | RunFolders | Store>());
    const inTurn = oneByOne();
    return WorkflowCopies.of({
      oneByOne: inTurn,
      remove: Effect.fn("WorkflowCopies.removeSoon")((workId: string) =>
        removeOld(workId).pipe(
          here,
          inTurn(workId),
          Effect.forkDetach({ startImmediately: true }),
          Effect.asVoid,
        ),
      ),
    });
  }),
);
