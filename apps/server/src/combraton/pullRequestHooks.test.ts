// The git hooks of a project run at a push only as the person saw them in the question before.
// oxlint-disable effecttsgo/node-builtin-import -- the tests write hooks themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunBranches } from "@combraton/server";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { git, read, readRemote } from "./folderTestkit.ts";
import { begin, body, lookAt, press, title, withService } from "./pullRequestTestkit.ts";

const slow = { timeout: 60_000 };

const writeHook = (file: string, text: string) => {
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  NodeFS.writeFileSync(file, `#!/bin/sh\n${text}\n`, { mode: 0o755 });
};

it.live(
  "names a hook, and runs it beside the files of the branch",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const begun = yield* begin();
        const { folder: home, parent } = begun;
        const hook = NodePath.join(home, ".git/hooks/pre-push");
        writeHook(hook, `cat kept.txt changed.txt > '${parent}/seen.txt'`);
        const { hooks, hooksDigest } = yield* lookAt(begun);
        expect(hooks).toEqual({ run: true, files: ["pre-push"], commands: [] });
        expect(hooksDigest).not.toBeNull();
        expect(read(parent, "seen.txt")).toBeNull();
        yield* press(begun);
        // Of the person's uncommitted line it sees nothing.
        expect(read(parent, "seen.txt")).toBe("by the agent\nchanged\nsecond line\n");
      }),
    ),
  slow,
);

it.live(
  "sends nothing when a hook changed after the question",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { folder: home, parent, remote, which } = begun;
        const hook = NodePath.join(home, ".git/hooks/pre-push");
        writeHook(hook, "exit 0");
        const { into, hooksDigest } = yield* lookAt(begun);
        const before = yield* readRemote(remote);
        const branches = yield* RunBranches;
        const { state: seen, branch } = yield* branches.look({ ...which, words: "Mend it" });
        yield* branches.keep({ ...which, seen, branch, message: title });
        const commit = (yield* git(home, "rev-parse", branch)).trim();
        writeHook(hook, `touch '${parent}/ran.txt'`);
        const what = { ...which, projectId: "project-1", branch, commit, into, title, body };
        const refused = yield* Effect.flip(branches.open({ ...what, hooksDigest }));
        expect(refused.message).toContain("hooks of this project changed in between");
        expect(read(parent, "ran.txt")).toBeNull();
        expect(yield* readRemote(remote)).toBe(before);
        expect(service.sent).toEqual([]);
      }),
    ),
  slow,
);

it.live(
  "runs no hook that lies among the files, because an agent could have changed it",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { folder: home, parent, which } = begun;
        for (const place of [home, which.folder]) {
          writeHook(NodePath.join(place, ".husky/pre-push"), `touch '${parent}/ran.txt'`);
        }
        yield* git(home, "config", "core.hooksPath", ".husky");
        const { hooks, hooksDigest } = yield* lookAt(begun);
        expect(hooks).toEqual({ run: false, files: ["pre-push"], commands: [] });
        expect(hooksDigest).toBeNull();
        yield* press(begun);
        expect(read(parent, "ran.txt")).toBeNull();
        expect(service.sent).toHaveLength(1);
      }),
    ),
  slow,
);
