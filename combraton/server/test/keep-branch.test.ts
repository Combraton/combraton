// "Keep as a branch" and "Open a pull request", with the git of the person made up.
import type { FileChange } from "@combraton/drawing/views";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Handlers } from "../src/index.ts";
import { ended, started } from "./examples.ts";
import {
  createWork,
  goal,
  makeTestPlace,
  nowHas,
  projectId,
  pushAll,
  runStateIs,
  startWork,
  type TestPlace,
  watchUntil,
} from "./testkit.ts";

const finished = { type: "finished" } as const;
const change: FileChange = { path: "login.ts", how: "changed", patch: "@@ -1 +1 @@\n-old\n+new\n" };

/** A run that is over and has changed one file. */
const endedWork = Effect.fnUntraced(function* (place: TestPlace, server: Handlers) {
  const { workId, runId } = yield* startWork(server);
  yield* pushAll(place, runId, [started("build"), ended("build"), finished]);
  yield* watchUntil(server, workId, runStateIs("done"));
  place.branches.branch = { files: [change] };
  return { workId, runId };
});

const inTest = <A, E, R>(
  work: (
    server: Handlers,
    place: TestPlace,
    ids: { readonly workId: string; readonly runId: string },
  ) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen((server) =>
      Effect.flatMap(endedWork(place, server), (ids) => work(server, place, ids)),
    );
  });

const words = { branch: "combraton/mend-it", message: "Mend it" };

it.live("a branch is made once, and only of what the person saw", () =>
  inTest(
    Effect.fnUntraced(function* (server, place, { runId }) {
      const { state: seen, ...look } = yield* server.toBranch({ runId });
      expect(look).toMatchObject({ files: [change], isKept: false, branch: words.branch });
      expect(look.notProved.join()).toContain("Review");
      expect(place.branches.words).toBe(goal);

      expect(yield* server.keepBranch({ runId, seen: "older", ...words })).toEqual({
        result: "notSeen",
      });
      const taken = yield* server.keepBranch({ runId, seen, ...words, branch: "taken" });
      expect(taken).toEqual({ result: "taken" });
      expect(place.branches.kept).toEqual([]);
      const kept = { result: "kept", branch: words.branch };
      expect(yield* server.keepBranch({ runId, seen, ...words })).toEqual(kept);
      expect(yield* server.keepBranch({ runId, seen, ...words })).toEqual(kept);
      expect(place.branches.kept).toHaveLength(1);
    }),
  ),
);

it.live("says that no command ran on the files of a branch without the person's own changes", () =>
  inTest(
    Effect.fnUntraced(function* (server, place, { runId }) {
      const before = yield* server.toBranch({ runId });
      place.branches.branch = { files: [change], leftOut: true };
      const { notProved, state } = yield* server.toBranch({ runId });
      expect(notProved.at(-1)).toContain("No command ran on the files as they are in the branch.");
      expect(state).not.toBe(before.state);
    }),
  ),
);

it.live("a branch needs a path that rests, has a folder and changed something", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        const { workId, runId } = yield* startWork(server);
        yield* pushAll(place, runId, [started("build")]);
        yield* watchUntil(server, workId, ({ runs }) => runs[0]?.steps[0]?.state === "working");
        const atWork = yield* Effect.flip(server.toBranch({ runId }));
        expect(atWork.message).toBe("This path is still at work.");
        expect((yield* Effect.flip(server.toPullRequest({ runId }))).message).toBe(atWork.message);

        yield* pushAll(place, runId, [ended("build"), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        place.branches.branch = { files: [] };
        const nothing = yield* Effect.flip(server.toBranch({ runId }));
        expect(nothing.message).toContain("changed no file");
      }),
    );
  }),
);

it.live("a pull request sends just the words that the person saw", () =>
  inTest(
    Effect.fnUntraced(function* (server, place, { runId }) {
      const { state: seen, ...look } = yield* server.toPullRequest({ runId });
      expect(look).toMatchObject({ repository: "github.com/a-person/shop", into: "main" });
      const send = { runId, seen, title: " Mend it ", body: "What it does", uncommittedToo: false };
      for (const title of ["", "two\nlines", "x".repeat(257)]) {
        const refused = yield* Effect.flip(server.openPullRequest({ ...send, title }));
        expect(refused.message).toBe("This title does not fit.");
      }
      yield* Effect.flip(server.openPullRequest({ ...send, body: " " }));

      // Another commit of theirs would go along, which was not in the question.
      place.branches.remote = { commits: [{ title: "My own", by: "A" }] };
      expect(yield* server.openPullRequest(send)).toEqual({ result: "notSeen" });
      // Nor was a hook with another content.
      place.branches.remote = { hooksDigest: "another" };
      expect(yield* server.openPullRequest(send)).toEqual({ result: "notSeen" });
      expect(place.branches.kept).toEqual([]);
      expect(place.branches.opened).toEqual([]);

      place.branches.remote = {};
      const url = "https://github.com/a-person/shop/pull/7";
      const opened = { result: "opened", pullRequest: { url, number: 7 }, isNew: true };
      expect(yield* server.openPullRequest(send)).toEqual(opened);
      expect(place.branches.kept).toMatchObject([words]);
      const sent = { title: "Mend it", body: "What it does", branch: words.branch, projectId };
      expect(place.branches.opened).toMatchObject([sent]);

      // The same files in another commit, which can have other words, are not what they saw either.
      const again = yield* server.toPullRequest({ runId });
      place.branches.branch = { ...place.branches.branch, commit: "commit-2" };
      const later = yield* server.openPullRequest({ ...send, seen: again.state });
      expect(later).toEqual({ result: "notSeen" });
      expect(place.branches.opened).toHaveLength(1);
    }),
  ),
);

it.live("uncommitted lines of the person leave only when they said that they read of them", () =>
  inTest(
    Effect.fnUntraced(function* (server, place, { runId }) {
      place.branches.branch = { files: [change], uncommitted: ["login.ts"] };
      const { state: seen, uncommitted } = yield* server.toPullRequest({ runId });
      expect(uncommitted).toEqual(["login.ts"]);
      const send = { runId, seen, title: "Mend it", body: "It does" };
      const refused = yield* Effect.flip(
        server.openPullRequest({ ...send, uncommittedToo: false }),
      );
      expect(refused.message).toContain("had not committed would leave this computer");
      expect([place.branches.kept, place.branches.opened]).toEqual([[], []]);
      yield* server.openPullRequest({ ...send, uncommittedToo: true });
      expect(place.branches.opened).toHaveLength(1);
    }),
  ),
);

it.live("neither the name of a branch nor a description may hold the name of a chat", () =>
  Effect.gen(function* () {
    const place = yield* makeTestPlace;
    place.agents.chatNames.set("chat-1", "login fails");
    place.chats.set("chat-1", {
      agent: "claude",
      said: "",
      isInProject: true,
      point: { chatId: "chat-1" },
    });
    yield* place.whileOpen(
      Effect.fnUntraced(function* (server) {
        yield* server.saveProjectSetup({
          projectId,
          setup: { prepareCommand: null, copyFiles: [] },
        });
        const { workId: plain } = yield* createWork(server);
        const drawing = yield* watchUntil(server, plain, () => true);
        const from = { kind: "workflow", workflow: drawing.workflow! } as const;
        const { workId } = yield* server.createWork({ projectId, goal, from, chatId: "chat-1" });
        const now = yield* watchUntil(server, workId, () => true);
        const { runId } = yield* server.startRun({ workId, seen: now.version });
        yield* watchUntil(server, workId, nowHas("The next step starts"));
        yield* pushAll(place, runId, [started("build"), ended("build"), finished]);
        yield* watchUntil(server, workId, runStateIs("done"));
        place.branches.branch = { files: [change] };
        const { hide } = yield* server.toPullRequest({ runId });
        expect(hide).toEqual({ folders: ["/Users/a-person"], chats: ["login fails"] });
        // Nor what was said there, which is the goal of such a work.
        expect(goal).toContain("Sundays");
        expect(place.branches.words).not.toContain("Sundays");
        expect(place.branches.words).not.toBe("");
      }),
    );
  }),
);
