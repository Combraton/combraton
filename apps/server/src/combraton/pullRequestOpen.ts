// "Open a pull request": pushes one branch and opens it, after the person said yes to all of it.
import { type GitCommandError, ProjectId } from "@combraton-base/contracts";
import type { NewPullRequest } from "@combraton/server";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as GitManager from "../git/GitManager.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { notYet } from "./branchKeep.ts";
import { commitOf, failed, type Place, placeOf } from "./folderGit.ts";
import { folderWith, removeOldFolders } from "./pullRequestFolder.ts";
import { pushAddresses } from "./pushAddresses.ts";

const isPushHooksUnapproved = Schema.is(GitVcsDriver.PushHooksUnapprovedError);

/**
 * The settings of git while it sends, for these calls alone. The question names one branch, so nothing
 * goes along that a setting of the person would add: no tags, and no commits of a submodule.
 */
const settingsFor = Effect.fnUntraced(function* (branch: string, remote: string) {
  const [host, platform] = [yield* HostProcess.Environment, yield* HostProcess.Platform];
  const settings = [
    ["push.followTags", "false"],
    ["push.recurseSubmodules", "no"],
    // A project that was cloned with one branch only remembers no other.
    [`remote.${remote}.fetch`, `+refs/heads/${branch}*:refs/remotes/${remote}/${branch}*`],
  ] as const;
  const env = { ...host };
  for (const [name, value] of settings) {
    Object.assign(env, VcsProcess.gitConfigEnv(env, name, value, platform));
  }
  return env;
});

/** Git may reach no other place. Upstream would push the branch again if it has a new commit by then. */
const withoutSending = Effect.map(HostProcess.Environment, (env) => ({
  ...env,
  GIT_ALLOW_PROTOCOL: "",
}));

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

/** Why nothing was pushed, or not to every place. */
const refusedBy = Effect.fnUntraced(function* (
  { cause }: GitCommandError,
  cwd: string,
  branch: string,
  remote: string,
) {
  if (isPushHooksUnapproved(cause)) {
    return yield* notYet(
      "The git hooks of this project changed in between, so nothing was sent.",
      "Open the question again and look at them.",
    );
  }
  const isOne = (yield* pushAddresses(cwd, remote)).length < 2;
  return yield* notYet(
    isOne
      ? `The branch ${branch} could not be pushed: the other side or a git hook refused it. No pull request was opened.`
      : `The branch ${branch} could not be pushed to every place: one of them or a git hook refused it. It may have arrived at another one. No pull request was opened.`,
    `${again} The branch ${branch} is in your project.`,
  );
});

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
      Effect.catch((error) => refusedBy(error, cwd, branch, remote)),
    );
});

const isStill = ({ top }: Place, { branch, commit }: NewPullRequest) =>
  Effect.map(commitOf(top, `refs/heads/${branch}`), (now) => now === commit);

const refuseChanged = Effect.fnUntraced(function* (project: Place, what: NewPullRequest) {
  if (yield* isStill(project, what)) return;
  return yield* notYet(
    `The branch ${what.branch} was sent as you saw it. It has changed in your project since, and that was not sent. No pull request was opened.`,
    "Open the pull request on the page of the service, or open the question again.",
  );
});

/** Pushes what the person saw and opens the pull request of it. */
const sendAndOpen = Effect.fnUntraced(function* (
  what: NewPullRequest,
  project: Place,
  remote: string,
) {
  const { branch } = what;
  const folder = yield* folderWith(project, branch, what.hooksDigest !== null);
  yield* sendCommit(folder, what, remote);
  yield* rememberPlace(project.top, branch, remote);
  yield* refuseChanged(project, what);
  return yield* (yield* GitManager.GitManager)
    .createPullRequest({
      cwd: folder,
      projectId: ProjectId.make(what.projectId),
      title: what.title,
      body: what.body,
      baseBranch: what.into,
      pushHooks: "off",
    })
    .pipe(
      Effect.provideServiceEffect(HostProcess.Environment, withoutSending),
      Effect.tapError((error) => Effect.logWarning("No pull request was opened", { error })),
      Effect.catch(() =>
        Effect.andThen(
          refuseChanged(project, what),
          notYet(
            `The branch ${branch} was pushed, but the pull request could not be opened.`,
            `${again} It goes on with the branch that is there.`,
          ),
        ),
      ),
    );
});

/** Pushes the branch and opens its pull request. Git and the service get every word as data. */
export const openPullRequest = Effect.fn("combraton.pullRequest.open")(function* (
  what: NewPullRequest,
) {
  const { branch } = what;
  yield* removeOldFolders(what.projectFolder);
  const project = yield* placeOf(what.projectFolder);
  if (!(yield* isStill(project, what))) {
    return yield* notYet(
      `The branch ${branch} changed in between, so nothing was sent.`,
      "Open the question again and look at it.",
    );
  }
  const target = yield* (yield* GitVcsDriver.GitVcsDriver)
    .resolvePushTarget(project.top, { branch, hasUpstream: false })
    .pipe(Effect.orElseSucceed(() => null));
  if (target === null) {
    return yield* failed("The project has no remote any more. Nothing was sent.");
  }
  const { remoteName } = target;
  const opened = yield* sendAndOpen(what, project, remoteName).pipe(
    Effect.provideServiceEffect(HostProcess.Environment, settingsFor(branch, remoteName)),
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
