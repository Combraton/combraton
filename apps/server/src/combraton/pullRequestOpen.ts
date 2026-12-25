// "Open a pull request": pushes one branch and opens it, after the person said yes to all of it.
import { ProjectId } from "@combraton-base/contracts";
import type { NewPullRequest } from "@combraton/server";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";
import * as GitManager from "../git/GitManager.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { notYet } from "./branchKeep.ts";
import { commitOf, failed, git, gitNames, type Place, placeOf } from "./folderGit.ts";

const isPushHooksUnapproved = Schema.is(GitVcsDriver.PushHooksUnapprovedError);

const cannotPrepare = (cause: unknown) =>
  Effect.fail(failed("The branch could not be prepared. Nothing was sent.", cause));

/** Where git has a branch checked out, or `null`. */
const checkoutOf = Effect.fnUntraced(function* ({ top }: Place, branch: string) {
  const args = ["worktree", "list", "--porcelain", "-z"];
  const lines = yield* gitNames({ cwd: top, args });
  const at = lines.indexOf(`branch refs/heads/${branch}`);
  const worktree = lines.slice(0, at + 1).findLast((line) => line.startsWith("worktree "));
  return at === -1 || worktree === undefined ? null : worktree.slice("worktree ".length);
});

const removeSender = Effect.fnUntraced(function* ({ top }: Place, sender: string, folder: string) {
  yield* git({ cwd: top, args: ["worktree", "remove", "--force", "--force", folder] });
  yield* git({ cwd: top, args: ["branch", "--quiet", "-D", "--", sender] });
});

/**
 * Upstream opens a pull request only for a branch that a folder has checked out. The person or an agent
 * can put a commit on the kept branch while it sends. So for that long there is a second branch, which
 * nobody else knows, on the commit that was seen. Only a hook looks at the files in its folder.
 */
const withSender = Effect.fnUntraced(
  function* (project: Place, sender: string, commit: string, hasHooks: boolean) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { worktreesDir } = yield* ServerConfig.ServerConfig;
    const home = path.join(worktreesDir, "combraton-pull-requests");
    // One of ours stayed when the app was ended in the middle.
    const old = yield* checkoutOf(project, sender);
    if (old !== null && !path.relative(home, old).startsWith("..")) {
      yield* removeSender(project, sender, old);
    }
    if ((yield* commitOf(project.top, `refs/heads/${sender}`)) !== null) {
      return yield* notYet(
        `Your project has a branch ${sender}, and its name is needed for a moment. Nothing was sent.`,
        "Give that branch another name, then try again.",
      );
    }
    yield* fs.makeDirectory(home, { recursive: true });
    const parent = yield* fs.makeTempDirectoryScoped({ directory: home, prefix: "branch-" });
    const folder = path.join(yield* fs.realPath(parent), "files");
    const kind = hasHooks ? [] : ["--no-checkout"];
    const args = ["worktree", "add", "--quiet", ...kind, "-b", sender, "--", folder, commit];
    yield* Effect.acquireRelease(git({ cwd: project.top, args }), () =>
      removeSender(project, sender, folder).pipe(Effect.ignore({ log: true })),
    );
    return folder;
  },
  Effect.catchTags({
    RunnerError: (cause) => cannotPrepare(cause),
    PlatformError: (cause) => cannotPrepare(cause),
  }),
);

/**
 * The settings of git while it sends, for these calls alone. The question names one branch, so nothing
 * goes along that a setting of the person would add: no tags, and no commits of a submodule. For
 * upstream, our second branch stands for the one that was pushed, and it has no place to push it to.
 */
const settingsFor = Effect.fnUntraced(function* (sender: string, branch: string, remote: string) {
  const [host, platform] = [yield* HostProcess.Environment, yield* HostProcess.Platform];
  const settings = [
    ["push.followTags", "false"],
    ["push.recurseSubmodules", "no"],
    // A project that was cloned with one branch only remembers no other.
    [`remote.${remote}.fetch`, `+refs/heads/${branch}*:refs/remotes/${remote}/${branch}*`],
    [`branch.${sender}.remote`, remote],
    [`branch.${sender}.merge`, `refs/heads/${branch}`],
    [`branch.${sender}.pushRemote`, "combraton-pushes-nothing-more"],
  ] as const;
  const env = { ...host };
  for (const [name, value] of settings) {
    Object.assign(env, VcsProcess.gitConfigEnv(env, name, value, platform));
  }
  return env;
});

/** What `git push -u` would write, so that git and the app know later where the branch is. */
const rememberPlace = Effect.fnUntraced(
  function* (cwd: string, branch: string, remote: string) {
    const vcs = yield* GitVcsDriver.GitVcsDriver;
    const write = (name: string, value: string) =>
      vcs.writeConfigValue({ cwd, key: `branch.${branch}.${name}`, value });
    yield* write("merge", `refs/heads/${branch}`);
    yield* write("remote", remote);
  },
  Effect.ignore({ log: true }),
);

const again = "Look at the service and at your sign-in there, then try again.";

/** Pushes the commit by its own name, so that nothing can go along that came after it. */
const sendCommit = Effect.fnUntraced(function* (
  cwd: string,
  { branch, commit, hooksDigest }: NewPullRequest,
  remote: string,
) {
  const vcs = yield* GitVcsDriver.GitVcsDriver;
  yield* vcs
    .execute({
      operation: "combraton.pullRequest.push",
      cwd,
      args: ["push", "--", remote, `${commit}:refs/heads/${branch}`],
      timeoutMs: null,
      pushes: true,
    })
    .pipe(
      Effect.provideService(
        GitVcsDriver.RepositoryHooks,
        hooksDigest === null ? { _tag: "none" } : { _tag: "approved-push", digest: hooksDigest },
      ),
      Effect.tapError((error) => Effect.logWarning("The branch was not pushed", { error })),
      Effect.mapError(({ cause }) =>
        isPushHooksUnapproved(cause)
          ? notYet(
              "The git hooks of this project changed in between, so nothing was sent.",
              "Open the question again and look at them.",
            )
          : notYet(
              `The branch ${branch} could not be pushed: the other side or a git hook refused it. No pull request was opened.`,
              `${again} The branch ${branch} is in your project.`,
            ),
      ),
    );
});

/** Pushes what the person saw and opens the pull request of it. */
const sendAndOpen = Effect.fnUntraced(function* (
  what: NewPullRequest,
  project: Place,
  sender: string,
  remote: string,
) {
  const { branch } = what;
  const folder = yield* withSender(project, sender, what.commit, what.hooksDigest !== null);
  yield* sendCommit(folder, what, remote);
  yield* rememberPlace(project.top, branch, remote);
  return yield* (yield* GitManager.GitManager)
    .createPullRequest({
      cwd: project.top,
      headBranch: sender,
      projectId: ProjectId.make(what.projectId),
      title: what.title,
      body: what.body,
      baseBranch: what.into,
      pushHooks: "off",
    })
    .pipe(
      Effect.tapError((error) => Effect.logWarning("No pull request was opened", { error })),
      Effect.mapError(() =>
        notYet(
          `The branch ${branch} was pushed, but the pull request could not be opened.`,
          `${again} It goes on with the branch that is there.`,
        ),
      ),
    );
});

/** Pushes the branch and opens its pull request. Git and the service get every word as data. */
export const openPullRequest = Effect.fn("combraton.pullRequest.open")(function* (
  what: NewPullRequest,
) {
  const { branch, commit } = what;
  const project = yield* placeOf(what.projectFolder);
  if ((yield* commitOf(project.top, `refs/heads/${branch}`)) !== commit) {
    return yield* notYet(
      `The branch ${branch} changed in between, so nothing was sent.`,
      "Open the question again and look at it.",
    );
  }
  const target = yield* (yield* GitVcsDriver.GitVcsDriver)
    .resolvePushTarget(project.top, { branch, hasUpstream: false })
    .pipe(Effect.orElseSucceed(() => null));
  if (target === null) return yield* cannotPrepare("The project has no remote any more.");
  const { remoteName } = target;
  const sender = `combraton-sends/${branch}`;
  const opened = yield* sendAndOpen(what, project, sender, remoteName).pipe(
    Effect.provideServiceEffect(HostProcess.Environment, settingsFor(sender, branch, remoteName)),
  );
  if (opened.url === undefined || opened.number === undefined) {
    return yield* notYet(
      "The pull request was opened, but the service does not show it yet.",
      "Look at it on the page of the service.",
    );
  }
  const pullRequest = { url: opened.url, number: opened.number };
  return { pullRequest, isNew: opened.status === "created" };
}, Effect.scoped);
