// "Open a pull request" with a remote that is a folder and a service that is made up: what leaves this
// computer, what does not, and what the person is told when it cannot be done.
// oxlint-disable effecttsgo/node-builtin-import -- the tests write hooks themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { git, makeProject, makeRun, read, readFiles, readRemote, write } from "./folderTestkit.ts";
import {
  begin,
  body,
  changeRequest,
  type FakeService,
  inRemote,
  lookAt,
  press,
  title,
  withService,
} from "./pullRequestTestkit.ts";

const slow = { timeout: 60_000 };
it.live(
  "sends one branch and just the words that it was given, and leaves nothing behind",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { folder: home, remote } = begun;
        const [before, files] = [yield* readRemote(remote), readFiles(home)];
        expect(yield* lookAt(begun)).toMatchObject({
          repository: "github.com/a-person/shop",
          pushedTo: "a folder on this computer",
          into: "main",
          account: "a-person",
          commits: [],
          hooks: null,
          existing: null,
        });
        expect(yield* readRemote(remote)).toBe(before);
        expect(service.sent).toEqual([]);

        const { branch, opened } = yield* press(begun);
        const url = "https://github.com/a-person/shop/pull/7";
        expect(opened).toEqual({ pullRequest: { url, number: 7 }, isNew: true });
        expect(service.sent).toEqual([{ title, body, head: branch }]);
        const own = (yield* git(home, "rev-parse", branch)).trim();
        expect((yield* readRemote(remote)).trim().split("\n").toSorted()).toEqual(
          [...before.trim().split("\n"), `${own} commit\trefs/heads/${branch}`].toSorted(),
        );
        expect(readFiles(home)).toEqual(files);
        expect((yield* git(home, "worktree", "list")).trim().split("\n")).toHaveLength(1);
        expect((yield* git(home, "branch", "--show-current")).trim()).toBe("main");
        expect(read(home, "pwned")).toBeNull();

        // Once more: the one that is there is given, and nothing is sent a second time.
        expect((yield* lookAt(begun)).existing).toEqual({ url, number: 7 });
        expect((yield* press(begun)).opened).toMatchObject({ isNew: false });
        expect(service.sent).toHaveLength(1);
      }),
    ),
  slow,
);

it.live(
  "names the person's own commits that the remote does not have",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const project = yield* makeProject();
        for (const name of ["one", "two"]) {
          write(project.folder, `${name}.txt`, name);
          yield* git(project.folder, "add", "--all");
          yield* git(project.folder, "commit", "--quiet", "-m", `My ${name}\n\nNot in the list`);
        }
        const { folder } = yield* makeRun(project.folder);
        write(folder, "kept.txt", "by the agent\n");
        const begun = { ...project, which: { folder, projectFolder: project.folder } };
        const { commits, moreCommits } = yield* lookAt(begun);
        const by = "A Person";
        expect(commits).toEqual([
          { title: "My two", by },
          { title: "My one", by },
        ]);
        expect(moreCommits).toBe(0);

        // What git remembers of a branch that is gone there does not count.
        yield* git(project.folder, "push", "--quiet", "origin", "main:gone");
        expect((yield* lookAt(begun)).commits).toEqual([]);
        yield* inRemote(project.remote, "branch", "-D", "gone");
        expect((yield* lookAt(begun)).commits).toHaveLength(2);
      }),
    ),
  slow,
);

const refusals: readonly (readonly [string, Partial<FakeService>, string, string])[] = [
  ["the remote is a folder", { remoteUrl: null }, "not at a service such as GitHub", "Keep"],
  ["nobody knows the service", { isKnown: false }, "cannot open a pull request there", "Keep"],
  ["the program is missing", { signIn: "noProgram" }, "was not found", "Install the program gh."],
  ["nobody is signed in", { signIn: "no" }, "not signed in to GitHub", "gh auth login"],
  ["it would go elsewhere", { elsewhere: true }, "to another repository", "GH_REPO"],
];

it.live.each(refusals)(
  "says why and what to do when %s",
  ([, change, message, nextAction]) =>
    withService(
      Effect.fnUntraced(function* (service) {
        const refused = yield* Effect.flip(lookAt(yield* begin()));
        expect(refused.message).toContain(message);
        expect("nextAction" in refused ? refused.nextAction : "").toContain(nextAction);
        expect(JSON.stringify(refused)).not.toContain("the-password");
        expect(service.sent).toEqual([]);
      }),
      change,
    ),
  slow,
);

it.live(
  "says that there is no remote only when there is none",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const begun = yield* begin();
        yield* git(begun.folder, "remote", "remove", "origin");
        const refused = yield* Effect.flip(lookAt(begun));
        expect(refused.message).toContain("has no remote");
        expect("nextAction" in refused ? refused.nextAction : "").toContain("git remote add");
      }),
      { remoteUrl: null },
    ),
  slow,
);

it.live(
  "says that the branch was pushed when the service then refuses, and goes on later",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const refused = yield* Effect.flip(press(begun));
        expect(refused.message).toMatch(
          /^The branch .+ was pushed, but the pull request could not/,
        );
        service.refuses = false;
        expect((yield* press(begun)).opened.isNew).toBe(true);
      }),
      { refuses: true },
    ),
  slow,
);

it.live(
  "sends nothing when the name is there with something else, or the push is refused",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { folder: home, remote } = begun;
        const branch = "combraton/mend-it";
        // Made there and not pushed from here: newer versions of git would remember the name of a push.
        yield* inRemote(remote, "branch", branch, "main");
        const before = yield* readRemote(remote);
        expect((yield* Effect.flip(press(begun))).message).toContain("with something else in it");
        yield* inRemote(remote, "branch", "-D", branch);

        const hook = NodePath.join(remote, "hooks/pre-receive");
        NodeFS.mkdirSync(NodePath.dirname(hook), { recursive: true });
        NodeFS.writeFileSync(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
        expect((yield* Effect.flip(press(begun))).message).toContain("could not be pushed");
        expect(before).toContain(branch);
        expect(yield* readRemote(remote)).not.toContain(branch);
        expect(service.sent).toEqual([]);
        expect((yield* git(home, "worktree", "list")).trim().split("\n")).toHaveLength(1);
      }),
    ),
  slow,
);

it.live(
  "shows an open pull request of the same branch and base only",
  () =>
    withService(
      Effect.fnUntraced(function* (service) {
        const begun = yield* begin();
        const { branch } = yield* press(begun);
        service.open.splice(0);
        service.open.push(changeRequest(3, "Another base", branch, "release"));
        expect((yield* lookAt(begun)).existing).toBeNull();
        service.open.push(changeRequest(4, "The same", branch));
        expect((yield* lookAt(begun)).existing?.number).toBe(4);
      }),
    ),
  slow,
);
