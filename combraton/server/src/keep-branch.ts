// "Keep as a branch": what one path changed, as a branch of the person. Only a click asks for it.
import type { BranchResult, ToBranch } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { Chats } from "./chats.ts";
import { fromRunner, notNow, runItAgain, wrongInput } from "./errors.ts";
import { Following } from "./following.ts";
import { cardOfChat, titleOf } from "./goal.ts";
import { untilRead } from "./going-on.ts";
import { refuseOpen } from "./merge.ts";
import { inSubmodules } from "./merge-risks.ts";
import { projectFolderOf } from "./project-setup.ts";
import { lookAndKeep, namesIn, olderIn, receiptOf } from "./receipt.ts";
import type { RunRecord, WorkRecord } from "./records.ts";
import { RunBranches } from "./run-branches.ts";
import { chatsIn } from "./run-past.ts";
import { refuseAtWork } from "./still-at-work.ts";
import { Store } from "./store.ts";
import { readEnd } from "./unread-end.ts";

const MOST_LETTERS = 60_000;

const withoutFolder =
  "You removed the folder of this path, so nothing can be made of its changes any more.";

/** The folder of a path in which nobody works now. It does not matter whether it was merged. */
const restingFolder = Effect.fnUntraced(function* (run: RunRecord) {
  if (run.endedAt === null) yield* refuseOpen(run);
  if (run.folderRemoved !== null) return yield* notNow(withoutFolder, runItAgain);
  if (run.folder === null) {
    return yield* notNow("This path never got a folder, so it changed nothing.", runItAgain);
  }
  yield* refuseAtWork(run);
  return run.folder;
});

/** What others must not read of the chats of a run, and of the one that its work began in. */
const ofChats = Effect.fnUntraced(function* (
  { plan }: RunRecord,
  work: WorkRecord,
  chatIds: readonly string[],
) {
  const { startedFromChat, origin } = work;
  const { workflow, reused } = plan;
  const chats = yield* Chats;
  const namesOf = (ids: readonly string[]) =>
    Effect.forEach(new Set(ids), chats.nameOf).pipe(Effect.catch(fromRunner));
  // A drawing of a chat and its first card were called like it, and the chat can have another name now.
  const card = cardOfChat(work, workflow);
  const likeIt =
    origin.kind === "chat"
      ? [titleOf(work), workflow.name, workflow.steps.find(({ id }) => id === card)?.name ?? null]
      : [];
  const own = yield* namesOf(startedFromChat === null ? [] : [startedFromChat]);
  // Some chats are called like their step, and the name of a step is no secret of a chat.
  const steps = new Set<string | null>(workflow.steps.map(({ name }) => name));
  const others = (yield* namesOf(chatIds)).filter((name) => !steps.has(name));
  const names = [...likeIt, ...own, ...others].filter((name) => name !== null);
  return {
    // The longest first, because one can hold another.
    chats: [...new Set(names.filter((name) => name.trim() !== ""))].toSorted(
      (one, other) => other.length - one.length,
    ),
    chatSteps: reused
      .filter(({ chatId }) => chatId !== null && chatId === startedFromChat)
      .map(({ stepId }) => stepId),
  };
});

/** One name for all that a question shows. When any of it is different, it is another one. */
export const nameOfAll = (parts: readonly unknown[]): string => JSON.stringify(parts);

/** Everything about the branch of a path as it is now. */
export const lookAtBranch = Effect.fn("lookAtBranch")(function* (saved: RunRecord) {
  const run = yield* readEnd(saved);
  const folder = yield* restingFolder(run);
  const projectFolder = yield* projectFolderOf(run.plan.projectId);
  const look = yield* lookAndKeep(run, folder);
  const { changes, events } = look;
  const work = yield* (yield* Store).work(run.workId);
  const { chats, chatSteps } = yield* ofChats(run, work, chatsIn(events));
  // Everybody who gets the branch reads its name.
  // The goal of a work that grew from a chat holds what was said there.
  const goal = work.startedFromChat === null ? run.plan.goal : titleOf(work);
  const words = chats.reduce((text, name) => text.replaceAll(name, " "), goal);
  const branches = yield* RunBranches;
  const found = yield* branches
    .look({ folder, projectFolder, words })
    .pipe(Effect.catchTags({ RunnerError: fromRunner }));
  if (found.files.length === 0) {
    return yield* notNow(
      "This path changed no file, so there is nothing to put into a branch.",
      work.startedFromChat === null
        ? "Look at its receipt."
        : "What the chat changed before is in your project already. Commit it there, or look at the receipt of this run.",
    );
  }
  const endedAt = run.endedAt ?? events.at(-1)?.at ?? run.startedAt;
  const { notProved } = receiptOf({ ...look.run, endedAt }, events, namesIn(look), olderIn(look));
  const { leftOut, uncommitted } = found;
  const all = [
    ...notProved,
    ...inSubmodules(changes.submodulesChanged ?? [], "That is not in the branch."),
    ...(leftOut || uncommitted.length > 0
      ? [
          "The run began with changes that were not committed. No command ran on the files as they are in the branch.",
        ]
      : []),
  ];
  const { state, commit, ...rest } = found;
  const { branch, by, message, unsigned } = found;
  const view: ToBranch = {
    ...rest,
    state: nameOfAll([state, commit, branch, by, message, unsigned, all]),
    notProved: all,
    hide: { folders: [...new Set([folder, projectFolder])], chats, chatSteps },
  };
  return { folder, projectFolder, view, seen: state, commit };
});

/** What "Keep as a branch" would make now. */
export const toBranch = Effect.fn("toBranch")(function* ({ runId }: { readonly runId: string }) {
  const store = yield* Store;
  yield* untilRead((yield* store.run(runId)).workId, runId);
  return (yield* lookAtBranch(yield* store.run(runId))).view;
});

/** Refuses words that are missing, or more than git and a service take. */
export const refuseText = Effect.fnUntraced(function* (what: string, text: string) {
  if (text.trim() !== "" && text.length <= MOST_LETTERS && !text.includes("\0")) return;
  return yield* wrongInput(
    text.trim() === "" ? `There is no ${what} yet.` : `This ${what} is too long.`,
    `Write a ${what} of at most ${MOST_LETTERS} letters.`,
  );
});

/** Makes the branch when it would still hold what the person saw. */
export const keepBranch = Effect.fn("keepBranch")(function* (input: {
  readonly runId: string;
  readonly seen: string;
  readonly branch: string;
  readonly message: string;
}) {
  const store = yield* Store;
  const { workId } = yield* store.run(input.runId);
  yield* refuseText("message", input.message);
  const one = Effect.gen(function* () {
    const found = yield* lookAtBranch(yield* store.run(input.runId));
    const { folder, projectFolder, seen, view } = found;
    // A second click finds the branch of the first one.
    if (view.isKept && view.branch === input.branch) {
      return { result: "kept", branch: view.branch } as const;
    }
    if (view.state !== input.seen) return { result: "notSeen" } as const;
    const { branch, message } = input;
    const kept = yield* (yield* RunBranches)
      .keep({ folder, projectFolder, seen, branch, message })
      .pipe(Effect.catchTags({ RunnerError: fromRunner }));
    return kept.result === "kept" ? ({ result: "kept", branch } as const) : kept;
  });
  const result: BranchResult = yield* (yield* Following).oneByOne(workId, input.runId)(one);
  return result;
});
