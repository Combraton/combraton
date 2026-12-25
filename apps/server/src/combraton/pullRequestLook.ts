// Where a pull request would go and what goes along, all of it read and nothing changed or sent.
import * as NodeOS from "node:os";

import type { SourceControlProviderDiscoveryItem } from "@combraton-base/contracts";
import {
  repositoryPathFromRemoteUrl,
  type SourceControlProviderContext,
} from "@combraton-base/source-control-core/server/SourceControlProvider";
import type { RemoteLook } from "@combraton/server";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as SourceControlProviderRegistry from "../sourceControl/SourceControlProviderRegistry.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import { findBoth } from "./branchFiles.ts";
import { notYet } from "./branchKeep.ts";
import { askGit, commitOf, git, type Place } from "./folderGit.ts";

const nowhere = () =>
  notYet(
    "This project has no remote, so there is no place where a pull request could be opened.",
    "Make a repository, for example on GitHub, add it with git remote add origin and its address, and push your branch once. Or keep the changes as a branch.",
  );

const cannotReach = (repository: string) => (cause: { readonly message: string }) =>
  Effect.logWarning("The place of a pull request did not answer", { error: cause }).pipe(
    Effect.andThen(
      notYet(
        `${repository} did not answer, or it does not let you in. Nothing was sent.`,
        "Look at your connection and at your sign-in, then try again.",
      ),
    ),
  );

const hostOf = ({ provider }: SourceControlProviderContext) =>
  URL.canParse(provider.baseUrl) ? new URL(provider.baseUrl).host : provider.name;

/** The name of a repository. Its address can hold a password, so nobody ever sees that. */
const nameOf = (host: string, url: string) => {
  const path = repositoryPathFromRemoteUrl(url);
  return path === null ? host : `${host}/${path}`;
};

/** The same for the address of a push, which can be another one. */
const pushedPlace = (url: string) => {
  const host = /^(?:[a-z+]+:\/\/)?(?:[^@/]*@)?([^:/]+)[:/]/i.exec(url)?.[1];
  return host === undefined ? "a folder on this computer" : nameOf(host, url);
};

const refuseWithoutAccount = (
  label: string,
  item: SourceControlProviderDiscoveryItem | undefined,
) => {
  if (item === undefined) return Effect.void;
  if (item.status === "missing") {
    return notYet(
      `The program that opens pull requests on ${label} was not found.`,
      item.installHint,
    );
  }
  if (item.auth.status !== "unauthenticated") return Effect.void;
  return notYet(
    `You are not signed in to ${label} on this computer.`,
    item.kind === "github"
      ? "Run gh auth login in a terminal, then try again."
      : `Sign in to ${label} under Settings, Source control, then try again.`,
  );
};

/** The service that has the project, with the account that the person uses there. */
const findService = Effect.fnUntraced(function* (cwd: string) {
  const registry = yield* SourceControlProviderRegistry.SourceControlProviderRegistry;
  const { provider, context } = yield* registry
    .resolveHandle({ cwd })
    .pipe(Effect.catch(cannotReach("The service of this project")));
  if (context === null) return yield* nowhere();
  const host = hostOf(context);
  if (provider.kind === "unknown") {
    return yield* notYet(
      `The remote of this project is at ${host}, and Combraton cannot open a pull request there.`,
      "Keep the changes as a branch, push it yourself and open the pull request on the page of that service.",
    );
  }
  const item = (yield* registry.discover).find(({ kind }) => kind === provider.kind);
  yield* refuseWithoutAccount(item?.label ?? context.provider.name, item);
  const isHere = Option.getOrElse(item?.auth.host ?? Option.none(), () => host) === host;
  const account = isHere ? Option.getOrNull(item?.auth.account ?? Option.none()) : null;
  const path = repositoryPathFromRemoteUrl(context.remoteUrl);
  const asked = { cwd, context, repository: path };
  const goesThere =
    (yield* provider.createsChangeRequestsIn?.(asked) ?? Effect.succeed(true)) === true;
  if (!goesThere) {
    return yield* notYet(
      `Your settings send pull requests to another repository than ${nameOf(host, context.remoteUrl)}, where this project comes from.`,
      "Take back GH_REPO or gh repo set-default, then try again.",
    );
  }
  return { provider, account, repository: nameOf(host, context.remoteUrl) };
});

/** The branches of a remote as they are there now, with their commits. */
const branchesAt = Effect.fnUntraced(function* (cwd: string, remote: string, repository: string) {
  const vcs = yield* GitVcsDriver.GitVcsDriver;
  const args = ["ls-remote", "--heads", "--", remote];
  const { stdout } = yield* vcs
    .execute({ operation: "combraton.pullRequest.branches", cwd, args, timeoutMs: 60_000 })
    .pipe(Effect.catch(cannotReach(repository)));
  return new Map(
    stdout.split("\n").flatMap((line) => {
      const [commit = "", ref = ""] = line.split("\trefs/heads/");
      return ref === "" ? [] : [[ref, commit] as const];
    }),
  );
});

const MOST_COMMITS = 200;

/** The person's own commits below the branch that the remote does not have, the newest first. */
const commitsMissing = Effect.fnUntraced(function* (
  { top }: Place,
  parent: string,
  remote: string,
  there: ReadonlyMap<string, string>,
) {
  // A branch that moved on there is known here only as it was. What git remembers of it counts, but
  // nothing that git remembers of a branch that is gone.
  const known = yield* Effect.forEach(there, ([name, commit]) =>
    commitOf(top, commit).pipe(
      Effect.filterOrElse(
        (found) => found !== null,
        () => commitOf(top, `refs/remotes/${remote}/${name}`),
      ),
    ),
  );
  const without = known.flatMap((commit) => (commit === null ? [] : [`^${commit}`]));
  const stdin = `${[parent, ...without].join("\n")}\n`;
  const count = yield* git({ cwd: top, args: ["rev-list", "--count", "--stdin"], stdin });
  const format = ["--no-show-signature", "--no-color", "-z", "--format=%s%n%an"];
  const args = ["log", `--max-count=${MOST_COMMITS}`, ...format, "--stdin"];
  const commits = (yield* git({ cwd: top, args, stdin }))
    .split("\0")
    .filter((part) => part !== "")
    .map((part) => {
      const [title = "", by = ""] = part.split("\n");
      return { title, by };
    });
  return { commits, moreCommits: Number(count) - commits.length };
});

/**
 * What a push would run. Hooks at a place inside the checkout are left out: the copy that we push from
 * may lack them, or have them as the agent changed them.
 */
const hooksOf = Effect.fnUntraced(function* ({ top, gitDir }: Place) {
  const vcs = yield* GitVcsDriver.GitVcsDriver;
  const path = yield* Path.Path;
  const found = yield* vcs
    .pushHooks(top)
    .pipe(
      Effect.mapError(() =>
        notYet(
          "The push hooks of this project cannot be read.",
          "Look at its git hooks, then try again.",
        ),
      ),
    );
  if (found === null) return { hooks: null, hooksDigest: null };
  const isInside = found.files.some((file) => {
    const below = path.relative(top, file);
    const isInTop = !below.startsWith("..") && !path.isAbsolute(below);
    return isInTop && !file.startsWith(`${gitDir}${path.sep}`);
  });
  const files = found.files.map((file) => path.basename(file));
  return {
    hooks: { run: !isInside, files, commands: found.commands },
    hooksDigest: isInside ? null : found.digest,
  };
});

/** Where a branch is pushed to: the name of the remote, and the repositories at its addresses. */
const findTarget = Effect.fnUntraced(function* (cwd: string, branch: string) {
  const vcs = yield* GitVcsDriver.GitVcsDriver;
  const target = yield* vcs
    .resolvePushTarget(cwd, { branch, hasUpstream: false })
    .pipe(Effect.orElseSucceed(() => null));
  if (target === null) return yield* nowhere();
  const args = ["remote", "get-url", "--push", "--all", "--", target.remoteName];
  const urls = (yield* askGit({ cwd, args })).stdout.split("\n").filter((url) => url !== "");
  return { remote: target.remoteName, places: [...new Set(urls.map(pushedPlace))] };
});

const refuseOther = (repository: string, branch: string) =>
  notYet(
    `${repository} has a branch ${branch} already, with something else in it.`,
    "Keep the changes as a branch with another name first, then open the pull request.",
  );

/** Reads everything that the question before a pull request says. */
export const lookAtRemote = Effect.fn("combraton.pullRequest.look")(function* (which: {
  readonly folder: string;
  readonly projectFolder: string;
  readonly branch: string;
  readonly isKept: boolean;
}) {
  const { branch, isKept } = which;
  const { project, parent } = yield* findBoth(which.folder, which.projectFolder);
  const cwd = project.top;
  const { baseDir } = yield* ServerConfig.ServerConfig;
  const vcs = yield* GitVcsDriver.GitVcsDriver;
  const { provider, account, repository } = yield* findService(cwd);
  const { remote, places } = yield* findTarget(cwd, branch);
  const there = yield* branchesAt(cwd, remote, places[0] ?? repository);
  const own = isKept ? yield* commitOf(cwd, `refs/heads/${branch}`) : null;
  const pushed = there.get(branch);
  if (pushed !== undefined && pushed !== own) return yield* refuseOther(repository, branch);
  const into =
    (yield* provider.getDefaultBranch({ cwd }).pipe(Effect.catch(cannotReach(repository)))) ??
    (yield* vcs.resolveDefaultBranchName(cwd, remote).pipe(Effect.orElseSucceed(() => null)));
  if (into === null) {
    return yield* notYet(
      `${repository} has no main branch yet, so there is nothing to compare with.`,
      "Push your branch there once, then try again.",
    );
  }
  const open =
    pushed === undefined
      ? []
      : yield* provider
          .listChangeRequests({ cwd, headSelector: branch, state: "open" })
          .pipe(Effect.catch(cannotReach(repository)));
  const found = open.find((one) => one.headRefName === branch && one.baseRefName === into);
  const isElsewhere = places.some((place) => place !== repository);
  const look: RemoteLook = {
    repository,
    pushedTo: isElsewhere ? places.join(", ") : null,
    into,
    account,
    ...(yield* commitsMissing(project, parent, remote, there)),
    ...(yield* hooksOf(project)),
    folders: [...new Set([cwd, which.projectFolder, which.folder, baseDir, NodeOS.homedir()])],
    existing: found === undefined ? null : { url: found.url, number: found.number },
  };
  return look;
});
