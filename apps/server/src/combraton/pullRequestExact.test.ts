// A pull request sends the one commit that the person saw, whatever happens to the branch in the seconds
// after they said yes.
// oxlint-disable effecttsgo/node-builtin-import -- a test waits for what a hook writes
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunBranches } from "@combraton/server";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { git, read, readRemote } from "./folderTestkit.ts";
import { begin, inRemote, press, title, withService, writeHook } from "./pullRequestTestkit.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";

const slow = { timeout: 60_000 };
const branch = "combraton/mend-it";
const ref = `refs/heads/${branch}`;

/** Puts another commit on the kept branch, as somebody in another window would do it. */
const moveBranch = Effect.fnUntraced(function* (home: string, below: string, words: string) {
  const made = yield* git(home, "commit-tree", `${ref}^{tree}`, "-p", below, "-m", words);
  yield* git(home, "update-ref", ref, made.trim());
});

const changed = `The branch ${branch} was sent as you saw it. It has changed in your project since, and that was not sent. No pull request was opened.`;

/** The names of all branches, here and at the remote. */
const expectBranches = Effect.fnUntraced(function* (home: string, remote: string) {
  const all = ["for-each-ref", "--format=%(refname)", "refs/heads"];
  expect((yield* git(home, ...all)).trim().split("\n")).toEqual([ref, "refs/heads/main"]);
  expect((yield* inRemote(remote, ...all)).trim().split("\n")).toEqual([ref, "refs/heads/main"]);
});

/** Another commit is on the branch here, and the remote has the one that the person saw. */
const expectOnlySeen = Effect.fnUntraced(function* (home: string, remote: string) {
  expect((yield* git(home, "log", "-1", "--format=%s", ref)).trim()).toBe("Secret words");
  const sent = yield* inRemote(remote, "log", "--format=%s", ref);
  expect(sent.trim().split("\n")).toEqual([title, "First"]);
  yield* expectBranches(home, remote);
});

/** Waits until there is a file with this name in a folder. */
const waitFor = (folder: string, name: string) =>
  Effect.promise(async () => {
    NodeFS.mkdirSync(folder, { recursive: true });
    for await (const { filename } of NodeFS.promises.watch(folder)) {
      if (filename === name) return;
    }
  });

const later: readonly (readonly [string, string])[] = [
  ["a commit after it", ref],
  ["the same files with other words", `${ref}^`],
];

it.live.each(later)(
  "sends only what the person saw when the branch gets %s after the push, and says it",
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
        const refused = yield* Effect.flip(press({ ...begun, folder: home, remote }));
        expect(refused.message).toBe(changed);
        expect(moved).toBe(1);
        yield* expectOnlySeen(home, remote);
        expect(service.sent).toEqual([]);
      }),
    ),
  slow,
);

it.live(
  "lets upstream push nothing when the branch gets a commit after our last look at it",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { folder: home, remote } = begun;
        const processes = yield* VcsProcess.VcsProcess;
        service.beforeUpstream = moveBranch(home, ref, "Secret words").pipe(
          Effect.provideService(VcsProcess.VcsProcess, processes),
          Effect.orDie,
        );
        const refused = yield* Effect.flip(press(begun));
        expect(refused.message).toBe(changed);
        yield* expectOnlySeen(home, remote);
        expect(service.sent).toEqual([]);
      }),
    ),
  slow,
);

it.live.each(later)(
  "does the same when it gets %s in the middle of the push, where a hook sees its true name",
  ([, below]) =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { folder: home, parent, remote } = begun;
        writeHook(home, [
          `git symbolic-ref HEAD > '${parent}/seen.txt'`,
          `made=$(git commit-tree '${ref}^{tree}' -p '${below}' -m 'Secret words')`,
          `git update-ref '${ref}' "$made"`,
        ]);
        const refused = yield* Effect.flip(press(begun));
        expect(refused.message).toBe(changed);
        expect(read(parent, "seen.txt")).toBe(`${ref}\n`);
        yield* expectOnlySeen(home, remote);
        expect(service.sent).toEqual([]);
      }),
    ),
  slow,
);

it.live(
  "ends with one branch and one pull request when the same result is sent twice, the second while the first one sends",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        // The first one is in its push when the second looks, and stays there for some seconds.
        const place = NodePath.join(begun.parent, "started");
        writeHook(begun.folder, [`mkdir -p '${place}'`, `touch '${place}/now'`, "sleep 3"]);
        const second = Effect.andThen(waitFor(place, "now"), press(begun));
        const both = yield* Effect.all([press(begun), second], { concurrency: 2 });
        expect(both.map(({ opened }) => opened.isNew).toSorted()).toEqual([false, true]);
        expect(both.map((one) => one.branch)).toEqual([branch, branch]);
        expect(service.sent).toHaveLength(1);
        yield* expectBranches(begun.folder, begun.remote);
      }),
    ),
  slow,
);

it.live(
  "opens it too when it is pushed to another address, and git forgets what the first one lacks",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { folder: home, parent } = begun;
        const other = NodePath.join(parent, "other.git");
        yield* git(parent, "init", "--quiet", "--bare", "-b", "main", other);
        yield* git(home, "config", "remote.origin.pushurl", other);
        yield* git(home, "config", "fetch.prune", "true");
        expect((yield* press(begun)).opened.isNew).toBe(true);
        expect(service.sent).toMatchObject([{ head: branch }]);
      }),
    ),
  slow,
);

it.live(
  "says that the branch may have arrived when one of two places refuses it",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { folder: home, parent, remote } = begun;
        const other = NodePath.join(parent, "other.git");
        yield* git(parent, "init", "--quiet", "--bare", "-b", "main", other);
        writeHook(other, ["exit 1"], "hooks/pre-receive");
        for (const place of [remote, other]) {
          yield* git(home, "config", "--add", "remote.origin.pushurl", place);
        }
        const refused = yield* Effect.flip(press(begun));
        expect(refused.message).toContain("It may have arrived at another one.");
        expect(service.sent).toEqual([]);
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
