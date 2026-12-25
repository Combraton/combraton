// A pull request sends the one commit that the person saw, whatever happens to the branch in the seconds
// after they said yes.
// oxlint-disable-next-line effecttsgo/node-builtin-import -- a plain function puts a path together
import * as NodePath from "node:path";

import { RunBranches } from "@combraton/server";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as ServerConfig from "../config.ts";
import { git, readRemote } from "./folderTestkit.ts";
import { begin, inRemote, press, title, withService } from "./pullRequestTestkit.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";

const slow = { timeout: 60_000 };
const branch = "combraton/mend-it";
const ref = `refs/heads/${branch}`;

/** Puts another commit on the kept branch, as somebody in another window would do it. */
const moveBranch = Effect.fnUntraced(function* (home: string, below: string, words: string) {
  const made = yield* git(home, "commit-tree", `${ref}^{tree}`, "-p", below, "-m", words);
  yield* git(home, "update-ref", ref, made.trim());
});

const later: readonly (readonly [string, string])[] = [
  ["a commit after it", ref],
  ["the same files with other words", `${ref}^`],
];

it.live.each(later)(
  "sends only what the person saw when the branch gets %s while it sends",
  ([, below]) =>
    withService(
      Effect.fnUntraced(function* (service) {
        const { folder: home, remote, ...begun } = yield* begin();
        const processes = yield* VcsProcess.VcsProcess;
        let moved = 0;
        service.meanwhile = Effect.gen(function* () {
          const there = yield* git(home, "for-each-ref", ref);
          if (there === "" || moved > 0) return;
          moved += 1;
          yield* moveBranch(home, below, "Secret words");
        }).pipe(Effect.provideService(VcsProcess.VcsProcess, processes), Effect.orDie);
        const { opened } = yield* press({ ...begun, folder: home, remote });
        expect(opened.isNew).toBe(true);
        expect(moved).toBe(1);
        expect((yield* git(home, "log", "-1", "--format=%s", ref)).trim()).toBe("Secret words");
        const sent = yield* inRemote(remote, "log", "--format=%s", ref);
        expect(sent.trim().split("\n")).toEqual([title, "First"]);
        expect(yield* inRemote(remote, "for-each-ref", "--format=%(refname)")).toBe(
          `${ref}\nrefs/heads/main\n`,
        );
        expect((yield* git(home, "for-each-ref", "--format=%(refname)", "refs/heads")).trim()).toBe(
          `${ref}\nrefs/heads/main`,
        );
        expect(service.sent).toMatchObject([{ head: branch }]);
      }),
    ),
  slow,
);

it.live(
  "sends nothing when the branch was amended before the yes, also with the same files",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const { folder: home, remote, which } = yield* begin();
        const before = yield* readRemote(remote);
        const branches = yield* RunBranches;
        const look = branches.look({ ...which, words: "Mend it" });
        const { state: seen } = yield* look;
        yield* branches.keep({ ...which, seen, branch, message: title });
        const { commit, isKept } = yield* look;
        yield* moveBranch(home, `${ref}^`, "Secret words");
        const now = yield* look;
        expect([isKept, now.isKept, now.commit === commit]).toEqual([true, true, false]);
        const what = { ...which, projectId: "project-1", branch, commit: commit ?? "" };
        const refused = yield* Effect.flip(
          branches.open({ ...what, into: "main", title, body: "", hooksDigest: null }),
        );
        expect(refused.message).toContain("changed in between, so nothing was sent");
        expect(yield* readRemote(remote)).toBe(before);
        expect(service.sent).toEqual([]);
      }),
    ),
  slow,
);

it.live(
  "opens it too in a project that was cloned with one branch only",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { folder: home, remote } = begun;
        const only = "+refs/heads/main:refs/remotes/origin/main";
        yield* git(home, "config", "remote.origin.fetch", only);
        expect((yield* press(begun)).opened.isNew).toBe(true);
        expect(service.sent).toMatchObject([{ head: branch }]);
        expect((yield* git(home, "config", "--get-all", "remote.origin.fetch")).trim()).toBe(only);
        const own = (yield* git(home, "rev-parse", ref)).trim();
        expect((yield* inRemote(remote, "rev-parse", ref)).trim()).toBe(own);
      }),
    ),
  slow,
);

it.live(
  "needs a name for a moment, and takes it from nobody but itself",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { folder: home } = begun;
        const sender = "combraton-sends/combraton/mend-it";
        yield* git(home, "branch", sender, "main");
        const refused = yield* Effect.flip(press(begun));
        expect(refused.message).toContain(`Your project has a branch ${sender}`);
        expect(service.sent).toEqual([]);

        // The same branch in our own folder stayed when the app was ended in the middle.
        const { worktreesDir } = yield* ServerConfig.ServerConfig;
        const old = NodePath.join(worktreesDir, "combraton-pull-requests", "branch-old", "files");
        yield* git(home, "worktree", "add", "--quiet", old, sender);
        expect((yield* press(begun)).opened.isNew).toBe(true);
        expect((yield* git(home, "worktree", "list")).trim().split("\n")).toHaveLength(1);
        expect(yield* git(home, "branch", "--list", sender)).toBe("");
      }),
    ),
  slow,
);
