// "Keep as a branch" with real repositories: what goes in, what stays out, and that nothing else changes.
// oxlint-disable effecttsgo/node-builtin-import -- the tests write and remove files themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import type * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";

import { keepBranch, lookAtBranch } from "./branchKeep.ts";
import {
  git,
  layerFolders,
  makeEdits,
  makeProject,
  makeRun,
  read,
  readProject,
  readRemote,
  tryGit,
  write,
} from "./folderTestkit.ts";

const slow = { timeout: 60_000 };
const words = "Mend the login on Sundays";
const message = "Mend the login\n\nIt failed on Sundays.";

const inTest = <A, E>(
  test: Effect.Effect<A, E, Scope.Scope | Layer.Success<typeof layerFolders>>,
) => test.pipe(Effect.scoped, Effect.provide(layerFolders));

/** A project with changes of the person that they did not commit, and the folder of a run. */
const begin = Effect.fn("begin")(function* (edit: typeof makeEdits = makeEdits) {
  const { folder: projectFolder, remote } = yield* makeProject();
  yield* edit(projectFolder);
  const { folder } = yield* makeRun(projectFolder);
  return { projectFolder, folder, remote };
});

/** Looks and presses the button. */
const keepSeen = Effect.fn("keepSeen")(function* (which: {
  readonly folder: string;
  readonly projectFolder: string;
}) {
  const look = yield* lookAtBranch({ ...which, words });
  const { state: seen, branch } = look;
  return { look, kept: yield* keepBranch({ ...which, seen, branch, message }) };
});
const none = () => Effect.void;
it.live(
  "puts only what the run did into a new branch, and changes nothing else of the person",
  () =>
    inTest(
      Effect.gen(function* () {
        const { projectFolder, folder, remote } = yield* begin();
        const [before, away] = [yield* readProject(projectFolder), yield* readRemote(remote)];
        write(folder, "kept.txt", "kept\nchanged by the agent\n");
        write(folder, "new/one é.txt", "made by the agent\n");
        NodeFS.rmSync(NodePath.join(folder, "src/deep ü/inner.txt"));

        const { look, kept } = yield* keepSeen({ folder, projectFolder });
        const branch = "combraton/mend-the-login-on-sundays";
        expect(kept).toMatchObject({ result: "kept", branch });
        expect(look.files.map(({ path, how }) => `${how} ${path}`)).toEqual([
          "changed kept.txt",
          "added new/one é.txt",
          "removed src/deep ü/inner.txt",
        ]);
        expect(look.files[0]?.patch).toContain("+changed by the agent");
        expect(look).toMatchObject({
          uncommitted: [],
          leftOut: true,
          isKept: false,
          after: "First",
        });
        expect(look.by).toBe("A Person <person@example.com>");

        const { branches: _before, ...same } = before;
        const { branches: _after, ...now } = yield* readProject(projectFolder);
        expect(now).toEqual(same);
        expect(yield* readRemote(remote)).toBe(away);
        const names = yield* git(
          projectFolder,
          "diff",
          "--name-status",
          "--no-renames",
          `main..${branch}`,
        );
        expect(names.trim().split("\n")).toHaveLength(3);
        expect(yield* git(projectFolder, "show", `${branch}:changed.txt`)).toBe(
          "changed\nsecond line\n",
        );
        const log = ["log", "-1", "--format=%an <%ae> %cn <%ce>%n%B", branch];
        const who = "A Person <person@example.com>";
        expect((yield* git(projectFolder, ...log)).trim()).toBe(`${who} ${who}\n${message}`);
        yield* git(projectFolder, "fsck", "--connectivity-only", "--no-dangling");

        // The branch is whole without the folder of the run.
        NodeFS.rmSync(folder, { recursive: true });
        expect(yield* git(projectFolder, "show", `${branch}:new/one é.txt`)).toBe(
          "made by the agent\n",
        );
      }),
    ),
  slow,
);

it.live(
  "takes the lines of the person and of the run apart where git can",
  () =>
    inTest(
      Effect.gen(function* () {
        const text = (first: string, last: string) =>
          `${first}\n${"a line between\n".repeat(9)}${last}\n`;
        const { projectFolder, folder } = yield* begin(
          Effect.fnUntraced(function* (home: string) {
            write(home, "long.txt", text("first", "last"));
            yield* git(home, "add", "long.txt");
            yield* git(home, "commit", "--quiet", "-m", "Second");
            write(home, "long.txt", text("first by the person", "last"));
          }),
        );
        write(folder, "long.txt", text("first by the person", "last by the agent"));
        const { look } = yield* keepSeen({ folder, projectFolder });
        expect(look).toMatchObject({ uncommitted: [], leftOut: true, after: "Second" });
        expect(yield* git(projectFolder, "show", `${look.branch}:long.txt`)).toBe(
          text("first", "last by the agent"),
        );
      }),
    ),
  slow,
);

it.live(
  "names every file in which uncommitted lines of the person go along",
  () =>
    inTest(
      Effect.gen(function* () {
        const { projectFolder, folder } = yield* begin();
        // The same line, a file that git never had, and a copy of one under another name.
        write(folder, "changed.txt", "changed by the person and the agent\n");
        write(folder, "untracked é.txt", "never committed\nand one line more\n");
        write(folder, "copied.txt", "staged by the person\n");
        write(folder, "kept.txt", "kept\nsecond line\nonly of the agent\n");
        const { look } = yield* keepSeen({ folder, projectFolder });
        expect(look.uncommitted).toEqual(["changed.txt", "copied.txt", "untracked é.txt"]);
        const inBranch = (name: string) => git(projectFolder, "show", `${look.branch}:${name}`);
        expect(yield* inBranch("changed.txt")).toBe("changed by the person and the agent\n");
        expect(yield* inBranch("untracked é.txt")).toBe("never committed\nand one line more\n");
        // What the run did not touch stays out.
        expect(yield* inBranch("staged.txt")).toBe("staged\nsecond line\n");
      }),
    ),
  slow,
);

it.live(
  "makes nothing when a file and a folder have the same name",
  () =>
    inTest(
      Effect.gen(function* () {
        const { projectFolder, folder } = yield* begin(
          Effect.fnUntraced(function* (home: string) {
            yield* git(home, "rm", "--quiet", "--cached", "kept.txt");
            NodeFS.rmSync(NodePath.join(home, "kept.txt"));
            write(home, "kept.txt/inner.txt", "in a folder now\n");
          }),
        );
        write(folder, "kept.txt/by-agent.txt", "made by the agent\n");
        const refused = yield* Effect.flip(lookAtBranch({ folder, projectFolder, words }));
        expect(refused.message).toContain("do not fit onto your last commit");
        expect(refused.message).toContain("kept.txt");
        expect(refused.message).toContain("Nothing was made.");
      }),
    ),
  slow,
);

it.live(
  "never writes over a branch, and proposes a free name",
  () =>
    inTest(
      Effect.gen(function* () {
        const { projectFolder, folder } = yield* begin(none);
        const branch = "combraton/mend-the-login-on-sundays";
        yield* git(projectFolder, "branch", branch);
        yield* git(projectFolder, "update-ref", `refs/remotes/origin/${branch}-2`, "HEAD");
        write(folder, "kept.txt", "by the agent\n");
        const which = { folder, projectFolder };
        const { state: seen, ...look } = yield* lookAtBranch({ ...which, words });
        expect(look.branch).toBe(`${branch}-3`);
        const before = yield* readProject(projectFolder);
        const keep = (name: string) => keepBranch({ ...which, seen, branch: name, message });
        for (const name of [branch, "main", "combraton", `${branch}/below`]) {
          expect(yield* keep(name)).toEqual({ result: "taken" });
        }
        expect(yield* readProject(projectFolder)).toEqual(before);

        // A second click gives the branch of the first one, and a look finds it again.
        const kept = yield* keep("my-own");
        expect(kept).toMatchObject({ result: "kept", branch: "my-own" });
        const after = yield* readProject(projectFolder);
        expect(yield* keep("my-own")).toEqual(kept);
        expect(yield* readProject(projectFolder)).toEqual(after);
        expect(yield* lookAtBranch({ ...which, words })).toMatchObject({ isKept: true, message });

        write(folder, "kept.txt", "by the agent, later\n");
        expect(yield* keep("too-late")).toEqual({ result: "notSeen" });
        expect(yield* lookAtBranch({ ...which, words })).toMatchObject({ isKept: false });
      }),
    ),
  slow,
);

it.live(
  "takes only what git takes as a name, and gives no word to a shell or to git itself",
  () =>
    inTest(
      Effect.gen(function* () {
        const { projectFolder, folder } = yield* begin(none);
        write(folder, "kept.txt", "by the agent\n");
        const which = { folder, projectFolder };
        const evil = "$(touch pwned) `touch pwned`; touch pwned\n--help";
        const { state: seen, branch } = yield* lookAtBranch({
          ...which,
          words: `${evil} /Users/somebody/secret me@example.com`,
        });
        expect(branch).toBe("combraton/touch-pwned-touch-pwned-touch-pwned-help");
        const names = [
          "-d",
          "--delete",
          "HEAD",
          "a b",
          "a..b",
          "a~1",
          "a.lock",
          "x\ny",
          "a@{1}",
          "",
          "/a",
        ];
        for (const name of names) {
          const refused = yield* Effect.flip(keepBranch({ ...which, seen, branch: name, message }));
          expect(refused.message, name).toBe("Git does not take this as the name of a branch.");
        }
        const odd = "a;touch${IFS}pwned";
        yield* keepBranch({ ...which, seen, branch: odd, message: evil });
        const said = yield* git(projectFolder, "log", "-1", "--format=%B", `refs/heads/${odd}`);
        expect(said.trim()).toBe(evil);
        for (const place of [projectFolder, folder]) expect(read(place, "pwned")).toBeNull();
      }),
    ),
  slow,
);

it.live(
  "needs a name and an address for the commit, and never makes one up",
  () =>
    inTest(
      Effect.gen(function* () {
        const { projectFolder, folder } = yield* begin(none);
        write(folder, "kept.txt", "by the agent\n");
        yield* git(projectFolder, "config", "user.email", "");
        const refused = yield* Effect.flip(lookAtBranch({ folder, projectFolder, words }));
        expect(refused.message).toContain("Git does not know your name and mail address");
      }),
    ),
  slow,
);

it.live(
  "refuses the run of another project, and starts no hook of this one",
  () =>
    inTest(
      Effect.gen(function* () {
        const { projectFolder, folder } = yield* begin(none);
        write(folder, "kept.txt", "by the agent\n");
        const other = (yield* makeProject()).folder;
        const refused = yield* Effect.flip(lookAtBranch({ folder, projectFolder: other, words }));
        expect(refused.message).toContain("belongs to another project");

        for (const name of ["reference-transaction", "post-index-change", "pre-commit"]) {
          const hook = NodePath.join(projectFolder, ".git/hooks", name);
          NodeFS.mkdirSync(NodePath.dirname(hook), { recursive: true });
          NodeFS.writeFileSync(hook, `#!/bin/sh\ntouch '${projectFolder}/hook-ran'\n`, {
            mode: 0o755,
          });
        }
        expect((yield* keepSeen({ folder, projectFolder })).kept.result).toBe("kept");
        expect(read(projectFolder, "hook-ran")).toBeNull();
        const { exitCode } = yield* tryGit(projectFolder, "diff", "--quiet");
        expect(exitCode).toBe(0);
      }),
    ),
  slow,
);
