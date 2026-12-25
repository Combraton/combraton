// "Open a pull request": pushes one branch and opens it, after the person said yes to all of it.
import { ProjectId } from "@combraton-base/contracts";
import type { NewPullRequest } from "@combraton/server";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as GitManager from "../git/GitManager.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { notYet } from "./branchKeep.ts";
import { failed, git, gitNames, type Place, placeOf } from "./folderGit.ts";

/** Where git has a branch checked out, or `null`. */
const checkoutOf = Effect.fnUntraced(function* ({ top }: Place, branch: string) {
  const args = ["worktree", "list", "--porcelain", "-z"];
  const lines = yield* gitNames({ cwd: top, args });
  const at = lines.indexOf(`branch refs/heads/${branch}`);
  const worktree = lines.slice(0, at + 1).findLast((line) => line.startsWith("worktree "));
  return at === -1 || worktree === undefined ? null : worktree.slice("worktree ".length);
});

/**
 * Upstream pushes a branch only from a folder that has it checked out, so there is one for that long.
 * Only a hook looks at the files in it.
 */
const withCheckout = Effect.fnUntraced(
  function* (project: Place, branch: string, hasHooks: boolean) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { worktreesDir } = yield* ServerConfig.ServerConfig;
    const home = path.join(worktreesDir, "combraton-pull-requests");
    const found = yield* checkoutOf(project, branch);
    if (found !== null) {
      // One of ours stayed when the app was ended in the middle. Any other one is the person's.
      const isOurs = !path.relative(home, found).startsWith("..");
      if (!isOurs) return;
      yield* git({ cwd: project.top, args: ["worktree", "remove", "--force", "--force", found] });
    }
    yield* fs.makeDirectory(home, { recursive: true });
    const parent = yield* fs.makeTempDirectoryScoped({ directory: home, prefix: "branch-" });
    const folder = path.join(yield* fs.realPath(parent), "files");
    const kind = hasHooks ? [] : ["--no-checkout"];
    const args = ["worktree", "add", "--quiet", ...kind, "--", folder, branch];
    yield* Effect.acquireRelease(git({ cwd: project.top, args }), () =>
      git({ cwd: project.top, args: ["worktree", "remove", "--force", "--force", folder] }).pipe(
        Effect.ignore({ log: true }),
      ),
    );
  },
  Effect.mapError((cause) => failed("The branch could not be prepared. Nothing was sent.", cause)),
);

/**
 * The settings of git for this one push. The question names one branch, so nothing goes along that a
 * setting of the person would add: no tags, and no commits of a submodule.
 */
const onlyTheBranch = Effect.gen(function* () {
  const [host, platform] = [yield* HostProcess.Environment, yield* HostProcess.Platform];
  const withoutTags = {
    ...host,
    ...VcsProcess.gitConfigEnv(host, "push.followTags", "false", platform),
  };
  const more = VcsProcess.gitConfigEnv(withoutTags, "push.recurseSubmodules", "no", platform);
  return { ...withoutTags, ...more };
});

type Refusal = Effect.Error<ReturnType<GitManager.GitManager["Service"]["createPullRequest"]>>;

const again = "Look at the service and at your sign-in there, then try again.";

/** What went wrong, and above all whether something has left the computer. */
const sentenceOf = (error: Refusal, branch: string) => {
  if (error._tag === "GitPushHooksUnapprovedError") {
    return notYet(
      "The git hooks of this project changed in between, so nothing was sent.",
      "Open the question again and look at them.",
    );
  }
  if (error._tag === "GitPullRequestNotOpenedError") {
    return notYet(
      `The branch ${branch} was pushed, but the pull request could not be opened.`,
      `${again} It goes on with the branch that is there.`,
    );
  }
  const isPush = error._tag === "GitManagerError" && error.reason === "push-failed";
  return notYet(
    isPush
      ? `The branch ${branch} could not be pushed: the other side or a git hook refused it. No pull request was opened.`
      : "No pull request was opened.",
    `${again} The branch ${branch} is in your project.`,
  );
};

/** Pushes the branch and opens its pull request. Git and the service get every word as data. */
export const openPullRequest = Effect.fn("combraton.pullRequest.open")(function* (
  what: NewPullRequest,
) {
  const { branch, into, title, body, hooksDigest, seen } = what;
  const project = yield* placeOf(what.projectFolder);
  // Between the look and now somebody could have moved the branch.
  const format = [
    "log",
    "-1",
    "--no-show-signature",
    "--format=%T %P",
    `refs/heads/${branch}`,
    "--",
  ];
  if ((yield* git({ cwd: project.top, args: format })).trim() !== seen) {
    return yield* notYet(
      `The branch ${branch} changed in between, so nothing was sent.`,
      "Open the question again and look at it.",
    );
  }
  yield* withCheckout(project, branch, hooksDigest !== null);
  const manager = yield* GitManager.GitManager;
  const opened = yield* manager
    .createPullRequest({
      cwd: project.top,
      headBranch: branch,
      projectId: ProjectId.make(what.projectId),
      title,
      body,
      baseBranch: into,
      pushHooks: hooksDigest === null ? "off" : { approvedDigest: hooksDigest },
    })
    .pipe(
      Effect.provideServiceEffect(HostProcess.Environment, onlyTheBranch),
      Effect.tapError((error) => Effect.logWarning("No pull request was opened", { error })),
      Effect.mapError((error) => sentenceOf(error, branch)),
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
