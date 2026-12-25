// The question before a pull request never says less than what leaves this computer: each commit that a
// remote does not have is in it, for every address that is pushed to, and nothing goes that is not.
// oxlint-disable effecttsgo/node-builtin-import -- a test breaks a remote by hand
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  git,
  makeProject,
  makeRun,
  namesChanged,
  readRemote,
  sumsOf,
  write,
} from "./folderTestkit.ts";
import { lookAt, press, withService } from "./pullRequestTestkit.ts";

type Project = Effect.Success<ReturnType<typeof makeProject>>;

const slow = { timeout: 60_000 };

const commit = Effect.fnUntraced(function* (folder: string, title: string) {
  write(folder, `${title}.txt`, title);
  yield* git(folder, "add", "--all");
  yield* git(folder, "commit", "--quiet", "-m", title);
});

/** Somebody else's copy of the project, with its history put back to its first commit. */
const makeOther = Effect.fnUntraced(function* ({ parent, remote }: Project, first: string) {
  const other = NodePath.join(parent, "other");
  yield* git(parent, "clone", "--quiet", remote, other);
  yield* git(other, "config", "user.name", "Somebody Else");
  yield* git(other, "config", "user.email", "else@example.com");
  yield* git(other, "reset", "--quiet", "--hard", first);
  return other;
});

/** A run that changed one file of this project. */
const runIn = Effect.fnUntraced(function* (project: Project) {
  const { folder } = yield* makeRun(project.folder);
  write(folder, "kept.txt", "by the agent\n");
  return { ...project, which: { folder, projectFolder: project.folder } };
});

/** The project whose remote no longer has a commit that the person still has. */
const withRewritten = Effect.fnUntraced(function* () {
  const project = yield* makeProject();
  const first = (yield* git(project.folder, "rev-parse", "HEAD")).trim();
  yield* commit(project.folder, "The password");
  yield* git(project.folder, "push", "--quiet", "origin", "main");
  const other = yield* makeOther(project, first);
  yield* commit(other, "Clean history");
  yield* git(other, "push", "--quiet", "--force", "origin", "main");
  return { ...project, other };
});

const titles = (commits: readonly { readonly title: string }[]) =>
  commits.map(({ title }) => title);

it.live(
  "names a commit that was taken out of the remote since, and writes nothing here to find out",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const begun = yield* runIn(yield* withRewritten());
        const before = sumsOf(begun.folder);
        const { commits, unsure } = yield* lookAt(begun);
        expect(titles(commits)).toEqual(["The password"]);
        expect(unsure).toEqual([]);
        expect(namesChanged(before, sumsOf(begun.folder))).toEqual([]);
      }),
    ),
  slow,
);

it.live(
  "says of a commit that only an old memory vouches for that it may go along",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const { other, ...project } = yield* withRewritten();
        const begun = yield* runIn(project);
        // The remote says where its branch is, but it cannot send what is in it.
        const file = (yield* git(other, "rev-parse", "HEAD:Clean history.txt")).trim();
        const objects = NodePath.join(project.remote, "objects");
        NodeFS.rmSync(NodePath.join(objects, file.slice(0, 2), file.slice(2)));
        yield* commit(project.folder, "Made after the run began");
        const { commits, moreUnsure, unsure } = yield* lookAt(begun);
        expect(titles(commits)).toEqual([]);
        // Its first commit too: nothing but the old memory says that the remote still has it.
        expect(titles(unsure)).toEqual(["The password", "First"]);
        expect(moreUnsure).toBe(0);
      }),
    ),
  slow,
);

it.live(
  "names no commit of others that the remote has and this computer does not",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const project = yield* makeProject();
        const other = yield* makeOther(project, "HEAD");
        yield* commit(other, "By somebody else");
        yield* git(other, "push", "--quiet", "origin", "main");
        yield* commit(project.folder, "My own");
        const { commits, unsure } = yield* lookAt(yield* runIn(project));
        expect(titles(commits)).toEqual(["My own"]);
        expect(unsure).toEqual([]);
      }),
    ),
  slow,
);

it.live(
  "asks every address that is pushed to, and not the one that is fetched from",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const project = yield* makeProject();
        const places = ["one.git", "two.git"].map((name) => NodePath.join(project.parent, name));
        for (const place of places) {
          yield* git(project.parent, "init", "--quiet", "--bare", "-b", "main", place);
          yield* git(project.folder, "push", "--quiet", place, "main");
        }
        yield* commit(project.folder, "Private one");
        yield* git(project.folder, "push", "--quiet", places[0] ?? "", "main");
        yield* commit(project.folder, "Private two");
        yield* git(project.folder, "push", "--quiet", "origin", "main");
        for (const place of places) {
          yield* git(project.folder, "config", "--add", "remote.origin.pushurl", place);
        }
        const begun = yield* runIn(project);
        const { commits } = yield* lookAt(begun);
        expect(titles(commits)).toEqual(["Private two", "Private one"]);

        // A branch of this name with something else in it is never written over, wherever it is.
        yield* git(project.folder, "push", "--quiet", places[1] ?? "", "main:combraton/mend-it");
        const refused = yield* Effect.flip(lookAt(begun));
        expect(refused.message).toContain("with something else in it");
      }),
    ),
  slow,
);

it.live(
  "sends no tag, whatever the settings of the person say",
  () =>
    withService(
      Effect.fnUntraced(function* () {
        const project = yield* makeProject();
        yield* git(project.folder, "config", "push.followTags", "true");
        yield* git(project.folder, "tag", "-a", "private-tag", "-m", "secret words in a tag");
        const before = (yield* readRemote(project.remote)).trim().split("\n");
        const { branch } = yield* press(yield* runIn(project));
        const after = (yield* readRemote(project.remote)).trim().split("\n");
        expect(after.filter((line) => !before.includes(line))).toEqual([
          expect.stringContaining(`\trefs/heads/${branch}`),
        ]);
        expect((yield* git(project.folder, "config", "push.followTags")).trim()).toBe("true");
      }),
    ),
  slow,
);
