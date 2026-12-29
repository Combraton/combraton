// "Open a pull request": the only place where something of a run leaves this computer. Only a click
// asks for it, after a question that shows all of it.
import type { PullRequestResult, ToPullRequest } from "@combraton/drawing/views";
import * as Effect from "effect/Effect";

import { fromRunner, notNow, wrongInput } from "./errors.ts";
import { Following } from "./following.ts";
import { untilRead } from "./going-on.ts";
import { lookAtBranch, nameOfAll, refuseText } from "./keep-branch.ts";
import type { RunRecord } from "./records.ts";
import { RunBranches } from "./run-branches.ts";
import { Store } from "./store.ts";

const LONGEST_TITLE = 256;

const lookAtAll = Effect.fnUntraced(function* (run: RunRecord) {
  const found = yield* lookAtBranch(run);
  const { folder, projectFolder, view } = found;
  const { branch, isKept } = view;
  const { hooksDigest, folders, ...there } = yield* (yield* RunBranches)
    .lookAtRemote({ folder, projectFolder, branch, isKept })
    .pipe(Effect.catchTags({ RunnerError: fromRunner }));
  // Who reads the question must see again whatever is different, also a hook.
  const { state, isKept: _isKept, ...shown } = view;
  const request: ToPullRequest = {
    ...view,
    ...there,
    state: nameOfAll([state, shown.by, there, hooksDigest]),
    hide: { ...view.hide, folders },
  };
  return { ...found, request, hooksDigest };
});

/** What a pull request of a path would send now, and where to. It sends nothing. */
export const toPullRequest = Effect.fn("toPullRequest")(function* ({
  runId,
}: {
  readonly runId: string;
}) {
  const store = yield* Store;
  yield* untilRead((yield* store.run(runId)).workId, runId);
  return (yield* lookAtAll(yield* store.run(runId))).request;
});

interface Input {
  readonly runId: string;
  readonly seen: string;
  readonly title: string;
  readonly body: string;
  readonly uncommittedToo: boolean;
}

/** Makes the branch if there is none, pushes it and opens its pull request. */
const openNow = Effect.fnUntraced(function* (run: RunRecord, input: Input) {
  const { title, body } = input;
  const { request, hooksDigest, ...found } = yield* lookAtAll(run);
  if (request.state !== input.seen) return { result: "notSeen" } as const;
  if (request.uncommitted.length > 0 && !input.uncommittedToo) {
    return yield* notNow(
      "Lines of yours that you had not committed would leave this computer.",
      "Read which files they are in, and say that you did.",
    );
  }
  const { folder, projectFolder, seen } = found;
  const { branch, into } = request;
  const branches = yield* RunBranches;
  let { commit } = found;
  if (commit === null) {
    const kept = yield* branches
      .keep({ folder, projectFolder, seen, branch, message: title })
      .pipe(Effect.catchTags({ RunnerError: fromRunner }));
    if (kept.result !== "kept") return { result: kept.result } as const;
    commit = kept.commit;
  }
  const { projectId } = run.plan;
  const what = { folder, projectFolder, projectId, branch, commit, into, title, body, hooksDigest };
  const opened = yield* branches.open(what).pipe(Effect.catchTags({ RunnerError: fromRunner }));
  return { result: "opened", ...opened } as const;
});

/** Opens a pull request when everything is still as the person saw it. */
export const openPullRequest = Effect.fn("openPullRequest")(function* (input: Input) {
  const store = yield* Store;
  const { workId } = yield* store.run(input.runId);
  const title = input.title.trim();
  if (title === "" || title.length > LONGEST_TITLE || /[\0\r\n]/.test(title)) {
    return yield* wrongInput(
      "This title does not fit.",
      `Write a title of one line, with at most ${LONGEST_TITLE} letters.`,
    );
  }
  yield* refuseText("description", input.body);
  const result: PullRequestResult = yield* (yield* Following).oneByOne(
    workId,
    input.runId,
  )(Effect.flatMap(store.run(input.runId), (run) => openNow(run, { ...input, title })));
  return result;
});
