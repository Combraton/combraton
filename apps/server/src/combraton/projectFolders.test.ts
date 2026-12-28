// What the app says when no run can work in the folder of a project, on real folders.
// oxlint-disable effecttsgo/node-builtin-import -- the tests make folders and links themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { git, write } from "./folderTestkit.ts";
import { layerGit, makeHome, short } from "./projectFoldersTestkit.ts";

const slow = { timeout: 60_000 };

describe("the folder of a project in which no run can work", () => {
  it.live(
    "is named, with what helps in just this one",
    () =>
      Effect.gen(function* () {
        const { shop, refused, folder } = yield* makeHome;
        expect(yield* refused(folder("code/plain"))).toEqual({
          reason: "notGit",
          says: `${short("code/plain")} is not a git repository, so a run cannot get a folder of its own. Run “git init” in it and commit your files, then press Run.`,
          offer: undefined,
        });
        const empty = folder("code/empty");
        yield* git(empty, "init", "--quiet");
        expect(yield* refused(empty)).toEqual({
          reason: "noCommit",
          says: `${short("code/empty")} has no commit yet, so a run has nothing to start from. Commit your files once, then press Run.`,
          offer: undefined,
        });
        write(shop, "node_modules/tool/run.js", "");
        expect(yield* refused(NodePath.join(shop, "node_modules/tool"))).toEqual({
          reason: "notGit",
          says: `${short("home/node_modules/tool")} lies in a git repository that ignores it, so a run would find no files. Open the folder of that repository instead.`,
          offer: "openFolder",
        });
        // A folder inside a repository that git does not ignore is fine: the run only asks for the setup.
        expect((yield* refused(NodePath.join(shop, "src"))).reason).toBe("setupNeeded");
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );

  it.live(
    "is never to become a repository when it is the home folder or one like it",
    () =>
      Effect.gen(function* () {
        const { home, refused, folder } = yield* makeHome;
        const isHome = {
          reason: "notGit",
          says: "~ is your home folder and not one project, so a run cannot work in it. Open the folder of your project instead.",
          offer: "openFolder",
        };
        expect(yield* refused(home)).toEqual(isHome);
        const link = NodePath.join(folder("links"), "me");
        NodeFS.symlinkSync(home, link);
        expect(yield* refused(link)).toEqual(isHome);
        for (const name of ["Desktop", "Documents", "Downloads"]) {
          expect(yield* refused(folder(name))).toEqual({
            reason: "notGit",
            says: `${short(name)} is a place for many things and not one project, so a run cannot work in it. Open the folder of your project instead.`,
            offer: "openFolder",
          });
        }
        expect((yield* refused(NodePath.dirname(home))).offer).toBe("openFolder");
        // A repository there is taken, because the person made it one and it has a commit.
        const documents = folder("Documents");
        yield* git(documents, "init", "--quiet");
        write(documents, "a.txt", "a");
        yield* git(documents, "add", "a.txt");
        const person = ["-c", "user.name=A", "-c", "user.email=a@example.com"];
        yield* git(documents, ...person, "commit", "--quiet", "-m", "First");
        expect((yield* refused(documents)).reason).toBe("setupNeeded");
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );

  it.live(
    "is also the home folder that is a repository, because a run would copy all of it",
    () =>
      Effect.gen(function* () {
        const { home, refused, server } = yield* makeHome;
        yield* git(home, "init", "--quiet");
        write(home, ".profile", "a");
        yield* git(home, "add", ".profile");
        const person = ["-c", "user.name=A", "-c", "user.email=a@example.com"];
        yield* git(home, ...person, "commit", "--quiet", "-m", "First");
        const says = {
          reason: "cannotRun",
          says: "~ is your home folder and not one project, so a run cannot work in it. Open the folder of your project instead.",
          offer: "openFolder",
        };
        expect(yield* refused(home)).toEqual(says);
        // The page hears the same before anything is made.
        const { problem, refusal } = yield* server.getProject({ projectId: home });
        expect(problem).toBe(null);
        expect(`${refusal?.message} ${refusal?.nextAction}`).toBe(says.says);
        expect(refusal?.offer).toBe("openFolder");
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );

  it.live(
    "is also one without its own git in a home folder that is a repository",
    () =>
      Effect.gen(function* () {
        const { home, shop, refused, server, folder } = yield* makeHome;
        const notes = folder("code/notes");
        const says = `${short("code/notes")} has no git of its own, so a run would copy all of your home folder, which is a git repository. Run “git init” in ${short("code/notes")} and commit your files there, then press Run.`;
        yield* git(home, "init", "--quiet");
        expect((yield* refused(notes)).says).toBe(says);
        write(home, ".profile", "a");
        yield* git(home, "add", ".profile");
        const person = ["-c", "user.name=A", "-c", "user.email=a@example.com"];
        yield* git(home, ...person, "commit", "--quiet", "-m", "First");
        write(notes, "a.txt", "a");
        expect(yield* refused(notes)).toEqual({ reason: "cannotRun", says, offer: undefined });
        // The page hears it before anything is made.
        const { refusal } = yield* server.getProject({ projectId: notes });
        expect(refusal?.message).toContain("a run would copy all of your home folder");
        // Also when the home folder ignores it, and Desktop is still never to become a repository.
        write(home, ".gitignore", "code/\n");
        expect((yield* refused(notes)).says).toBe(says);
        expect((yield* refused(folder("Desktop"))).offer).toBe("openFolder");
        // One with its own git is not held back.
        expect((yield* refused(shop)).reason).toBe("setupNeeded");
        yield* git(notes, "init", "--quiet");
        yield* git(notes, "add", "a.txt");
        yield* git(notes, ...person, "commit", "--quiet", "-m", "First");
        expect((yield* refused(notes)).reason).toBe("setupNeeded");
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );

  it.live(
    "holds no work at all when it is the one of the chats without a project",
    () =>
      Effect.gen(function* () {
        const { data, make } = yield* makeHome;
        const scratch = NodePath.join(data, "scratch");
        NodeFS.mkdirSync(scratch, { recursive: true });
        expect(yield* Effect.flip(make(scratch))).toMatchObject({
          reason: "cannotRun",
          message: "This chat has no project, and a workflow needs the folder of one.",
          nextAction: "Open the folder of your project instead.",
          offer: "openFolder",
        });
      }).pipe(Effect.scoped, Effect.provide(layerGit)),
    slow,
  );
});
