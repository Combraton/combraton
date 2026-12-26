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
import { commitOf, git, type Place } from "./folderGit.ts";
import { branchesAt, commitsMissing, nameOf, pushAddresses, pushedPlace } from "./pushAddresses.ts";

const nowhere = () =>
  notYet(
    "This project has no remote, so there is no place where a pull request could be opened.",
    "Make a repository, for example on GitHub, add it with git remote add origin and its address, and push your branch once. Or keep the changes as a branch.",
  );

const noService = () =>
  notYet(
    "The remote of this project is not at a service such as GitHub, so no pull request can be opened there.",
    "Keep the changes as a branch, and push it yourself.",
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
  if (context === null) {
    // Upstream finds no service for a remote that is a folder either.
    const remotes = yield* git({ cwd, args: ["remote"] });
    return yield* remotes.trim() === "" ? nowhere() : noService();
  }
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
    // Git writes a path of Windows with `/`, and the hooks come with the other one.
    const isIn = (folder: string) => {
      const below = path.relative(folder, file);
      return !below.startsWith("..") && !path.isAbsolute(below);
    };
    return isIn(top) && !isIn(gitDir);
  });
  const files = found.files.map((file) => path.basename(file));
  return {
    hooks: { run: !isInside, files, commands: found.commands },
    hooksDigest: isInside ? null : found.digest,
  };
});

/** Every address that the branch would be pushed to, with the branches that are there now. */
const findTargets = Effect.fnUntraced(function* (cwd: string, branch: string) {
  const vcs = yield* GitVcsDriver.GitVcsDriver;
  const target = yield* vcs
    .resolvePushTarget(cwd, { branch, hasUpstream: false })
    .pipe(Effect.orElseSucceed(() => null));
  const addresses = target === null ? [] : yield* pushAddresses(cwd, target.remoteName);
  if (target === null || addresses.length === 0) return yield* nowhere();
  const places = yield* Effect.forEach(addresses, (address) => {
    const place = pushedPlace(address.url);
    return branchesAt(cwd, address).pipe(
      Effect.catch(cannotReach(place)),
      Effect.map((there) => ({ address, place, there })),
    );
  });
  return { remote: target.remoteName, places };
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
  const { remote, places } = yield* findTargets(cwd, branch);
  const own = isKept ? yield* commitOf(cwd, `refs/heads/${branch}`) : null;
  const pushed = places.filter(({ there }) => there.has(branch));
  const other = pushed.find(({ there }) => there.get(branch) !== own);
  if (other !== undefined) return yield* refuseOther(other.place, branch);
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
    pushed.length === 0
      ? []
      : yield* provider
          .listChangeRequests({ cwd, headSelector: branch, state: "open" })
          .pipe(Effect.catch(cannotReach(repository)));
  const found = open.find((one) => one.headRefName === branch && one.baseRefName === into);
  const names = [...new Set(places.map(({ place }) => place))];
  const isElsewhere = names.some((name) => name !== repository);
  const look: RemoteLook = {
    repository,
    pushedTo: isElsewhere ? names.join(", ") : null,
    into,
    account,
    ...(yield* commitsMissing(project, parent, places)),
    ...(yield* hooksOf(project)),
    folders: [...new Set([cwd, which.projectFolder, which.folder, baseDir, NodeOS.homedir()])],
    existing: found === undefined ? null : { url: found.url, number: found.number },
  };
  return look;
});
