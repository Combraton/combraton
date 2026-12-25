// The folder that a pull request is sent from has the person's own branch checked out for some seconds.
// Nothing of theirs changes by it, and it is gone afterwards, however it ends.
// oxlint-disable effecttsgo/node-builtin-import -- the tests look at files and links themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { RunBranches } from "@combraton/server";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as ServerConfig from "../config.ts";
import { git, readFiles, tryGit, write } from "./folderTestkit.ts";
import {
  begin,
  type Begun,
  type FakeService,
  inRemote,
  press,
  title,
  withService,
  writeHook,
} from "./pullRequestTestkit.ts";

const slow = { timeout: 60_000 };
const branch = "combraton/mend-it";

const ourFolders = Effect.map(ServerConfig.ServerConfig, ({ worktreesDir }) =>
  NodePath.join(worktreesDir, "combraton-pull-requests"),
);

const lookAgain = Effect.fnUntraced(function* ({ which }: Begun) {
  return yield* (yield* RunBranches).look({ ...which, words: "Mend it" });
});

const keep = Effect.fnUntraced(function* (begun: Begun) {
  const { state: seen } = yield* lookAgain(begun);
  yield* (yield* RunBranches).keep({ ...begun.which, seen, branch, message: title });
});

/** Our folder as it stays when the app is ended in the middle of a send. */
const leaveFolder = Effect.fnUntraced(function* ({ folder: home }: Begun) {
  const old = NodePath.join(yield* ourFolders, "branch-old", "files");
  yield* git(home, "worktree", "add", "--quiet", "--force", "--no-checkout", old, branch);
  return old;
});

/** Git lets the person go to their branch, and no folder of ours is in the way. */
const expectFree = Effect.fnUntraced(function* ({ folder: home }: Begun) {
  expect((yield* git(home, "worktree", "list")).trim().split("\n")).toHaveLength(1);
  expect(yield* tryGit(home, "switch", branch)).toMatchObject({ exitCode: 0 });
});

const ended = [
  ["before the push", "kept"],
  ["between the push and the pull request", "pushed"],
  ["after the pull request was opened", "opened"],
] as const;

it.live.each(ended)(
  "goes on with the same branch when the app was ended %s",
  ([, stage]) =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        if (stage === "opened") yield* press(begun);
        else yield* keep(begun);
        if (stage === "pushed") yield* git(begun.folder, "push", "--quiet", "origin", branch);
        const old = yield* leaveFolder(begun);
        expect(yield* lookAgain(begun)).toMatchObject({ branch, isKept: true });
        expect(NodeFS.existsSync(old)).toBe(false);
        yield* leaveFolder(begun);
        expect((yield* press(begun)).branch).toBe(branch);
        expect(service.sent).toHaveLength(1);
        const there = yield* inRemote(begun.remote, "for-each-ref", "--format=%(refname:short)");
        expect(there).toBe(`${branch}\nmain\n`);
        yield* expectFree(begun);
      }),
    ),
  slow,
);

it.live(
  "removes an old folder of ours that somebody deleted, and no other one",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const begun = yield* begin();
        yield* keep(begun);
        const old = yield* leaveFolder(begun);
        NodeFS.rmSync(NodePath.dirname(old), { recursive: true });
        const own = NodePath.join(begun.parent, "own");
        yield* git(begun.folder, "worktree", "add", "--quiet", "-b", "theirs", own);
        yield* lookAgain(begun);
        const list = yield* git(begun.folder, "worktree", "list");
        expect(list.trim().split("\n")).toHaveLength(2);
        expect(list).toContain("[theirs]");
      }),
    ),
  slow,
);

it.live(
  "leaves the files, the index and the branch of a person who is on it",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const begun = yield* begin();
        const { folder: home } = begun;
        yield* keep(begun);
        yield* git(home, "switch", "--quiet", branch);
        write(home, "kept.txt", "not committed\n");
        const state = Effect.fnUntraced(function* () {
          const index = NodeFS.readFileSync(NodePath.join(home, ".git/index"), "base64");
          const head = NodeFS.readFileSync(NodePath.join(home, ".git/HEAD"), "utf8");
          return { files: readFiles(home), index, head, at: yield* git(home, "rev-parse", "HEAD") };
        });
        const before = yield* state();
        writeHook(home, ["exit 0"]);
        expect((yield* press(begun)).opened.isNew).toBe(true);
        expect(yield* state()).toEqual(before);
        yield* expectFree(begun);
      }),
    ),
  slow,
);

const endings: readonly (readonly [
  string,
  string | null,
  (begun: Begun, service: FakeService) => void,
])[] = [
  ["it went well", null, () => {}],
  [
    "the service refused",
    "was pushed, but the pull request could not be opened",
    (_begun, service) => {
      service.refuses = true;
    },
  ],
  ["a hook refused", "could not be pushed", ({ folder }) => writeHook(folder, ["exit 1"])],
  [
    "the files could not be written",
    "could not be prepared. Nothing was sent.",
    ({ folder }) => {
      writeHook(folder, ["exit 0"]);
      write(folder, ".git/info/attributes", "*.txt filter=broken\n");
      const filter = '[filter "broken"]\n\tsmudge = false\n\tclean = cat\n\trequired = true\n';
      NodeFS.appendFileSync(NodePath.join(folder, ".git/config"), filter);
    },
  ],
  [
    "its folder could not be removed",
    null,
    ({ folder }) =>
      writeHook(folder, ["mkdir -p lock/in", "touch lock/in/file", "chmod 555 lock/in"]),
  ],
];

it.live.each(endings)(
  "lets the person go to their branch after %s",
  ([, message, change]) =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        yield* keep(begun);
        change(begun, service);
        const home = yield* ourFolders;
        yield* Effect.addFinalizer(() => Effect.sync(() => makeRemovable(home)));
        const said = yield* press(begun).pipe(
          Effect.as(null),
          Effect.catch((error) => Effect.succeed(error.message)),
        );
        if (message === null) expect(said).toBeNull();
        else expect(said).toContain(message);
        NodeFS.rmSync(NodePath.join(begun.folder, ".git/info/attributes"), { force: true });
        yield* expectFree(begun);
      }),
    ),
  slow,
);

const makeRemovable = (home: string) => {
  if (!NodeFS.existsSync(home)) return;
  for (const name of NodeFS.readdirSync(home, { recursive: true, encoding: "utf8" })) {
    NodeFS.chmodSync(NodePath.join(home, name), 0o755);
  }
};

it.live(
  "finds its old folder too when the folder of the app is a link",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const begun = yield* begin();
        const { worktreesDir } = yield* ServerConfig.ServerConfig;
        const real = NodePath.join(begun.parent, "real");
        NodeFS.renameSync(worktreesDir, real);
        NodeFS.symlinkSync(real, worktreesDir, "junction");
        yield* keep(begun);
        const old = yield* leaveFolder(begun);
        expect((yield* press(begun)).opened.isNew).toBe(true);
        expect(NodeFS.existsSync(old)).toBe(false);
        yield* expectFree(begun);
      }),
    ),
  slow,
);
