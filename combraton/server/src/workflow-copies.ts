// The copy of the project that the agent in the chat about a workflow reads. Nobody can write there,
// so it can go at any time and be made anew at the same place.
import { CallError } from "@combraton/drawing/views";
import { type OneByOne, oneByOne, RunFolders } from "@combraton/runner";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Chats } from "./chats.ts";
import { Following } from "./following.ts";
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

const now = Effect.map(DateTime.now, DateTime.formatIso);

/**
 * Makes the copy of a work with the project's files as they are now, and gives it with that time. One
 * that is there stays, with its own time. When nobody knows that, the copy is made anew.
 */
export const copyFor = Effect.fn("copyFor")(function* (work: WorkRecord) {
  const { workId, projectId, workflowChat } = work;
  const { create, remove } = yield* RunFolders;
  const projectFolder = yield* folderToRunIn(projectId, "ask again");
  const known = workflowChat?.copied;
  const from = known?.from ?? (yield* now);
  const how = { runId: workId, projectFolder, copyFiles: [], prepareCommand: null, from: null };
  const old = workflowChat !== null && known === undefined ? workflowChat.folder : null;
  const { folder } = yield* (old === null ? Effect.void : remove(old)).pipe(
    Effect.andThen(create(how)),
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
  // A merge writes down its time after its files went over. In its row, that has happened.
  const until = known?.until ?? (yield* (yield* Following).evenUnread(workId)(now));
  return { folder, copied: { from, until } };
});

const removeOld = Effect.fn("WorkflowCopies.remove")(
  function* (workId: string) {
    const store = yield* Store;
    const { archived, workflowChat } = yield* store.work(workId);
    if (!archived || workflowChat === null) return;
    // Its time goes first. If the app stops in between, no later copy gets the time of this one.
    const { copied: _time, ...withoutTime } = workflowChat;
    const { chatId, folder } = withoutTime;
    // Its agent still reads there. The copy goes when the work is archived the next time.
    if (yield* (yield* Chats).isAtWork(chatId)) return;
    yield* store.changeWork(workId, (saved) =>
      Effect.succeed({ ...saved, workflowChat: withoutTime }),
    );
    yield* (yield* RunFolders).remove(folder);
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
