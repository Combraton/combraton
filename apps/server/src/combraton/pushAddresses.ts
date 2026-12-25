// The addresses that a branch is pushed to, and which commits of the person are not there yet. Only
// each address itself can say that: what git remembers of a remote can be old, or of another place.
import { repositoryPathFromRemoteUrl } from "@combraton-base/source-control-core/server/SourceControlProvider";
import type { RemoteLook } from "@combraton/server";
import * as HostProcess from "@combraton-base/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { askGit, failed, git, type Place, objectsIn } from "./folderGit.ts";

/** One address of a push. */
export interface PushAddress {
  /** What git calls the remote with this address, for a call with `env`. */
  readonly remote: string;
  readonly env: NodeJS.ProcessEnv;
  /** The remote whose branches git remembers here. */
  readonly rememberedAs: string;
  readonly url: string;
}

/** The name of a repository. Its address can hold a password, so nobody ever sees that. */
export const nameOf = (host: string, url: string) => {
  const path = repositoryPathFromRemoteUrl(url);
  return path === null ? host : `${host}/${path}`;
};

/** The same for the address of a push, which can also be a folder. */
export const pushedPlace = (url: string) => {
  const host = "(\\[[^\\]]+\\]|[^:/\\\\]+)";
  const [, scheme, named] =
    new RegExp(`^([a-z][a-z0-9+.-]*)://(?:[^@/]*@)?${host}`, "i").exec(url) ?? [];
  if (named !== undefined && scheme?.toLowerCase() !== "file") return nameOf(named, url);
  // The short form of git, `person@host:path`. A drive of Windows looks almost like it.
  const isFolder = url.includes("://") || /^[a-z]:[/\\]/i.test(url);
  const short = isFolder ? null : new RegExp(`^(?:[^@/\\\\:]*@)?${host}:`).exec(url);
  return short?.[1] === undefined ? "a folder on this computer" : nameOf(short[1], url);
};

const ASKED = "combraton-asked-address";

const urlsOf = (cwd: string, remote: string, ...kind: readonly string[]) =>
  Effect.map(askGit({ cwd, args: ["remote", "get-url", ...kind, "--", remote] }), ({ stdout }) => [
    ...new Set(stdout.split("\n").filter((url) => url !== "")),
  ]);

/** Every address that a push to this remote goes to. Often that is the one it is fetched from. */
export const pushAddresses = Effect.fn("combraton.pushAddresses.find")(function* (
  cwd: string,
  remote: string,
) {
  const [fetched] = yield* urlsOf(cwd, remote);
  const pushed = yield* urlsOf(cwd, remote, "--push", "--all");
  const [host, platform] = [yield* HostProcess.Environment, yield* HostProcess.Platform];
  return pushed.map((url): PushAddress => {
    if (url === fetched) return { remote, env: {}, rememberedAs: remote, url };
    // An address can hold a password, so it goes neither into a command nor into a log.
    const env = VcsProcess.gitConfigEnv(host, `remote.${ASKED}.url`, url, platform);
    return { remote: ASKED, env, rememberedAs: remote, url };
  });
});

/** The branches at an address as they are there now, with their commits. */
export const branchesAt = Effect.fn("combraton.pushAddresses.branches")(function* (
  cwd: string,
  { remote, env }: PushAddress,
) {
  const vcs = yield* GitVcsDriver.GitVcsDriver;
  const args = ["ls-remote", "--heads", "--", remote];
  const operation = "combraton.pullRequest.branches";
  const { stdout } = yield* vcs.execute({ operation, cwd, args, env, timeoutMs: 60_000 });
  return new Map(
    stdout.split("\n").flatMap((line) => {
      const [commit = "", ref = ""] = line.split("\trefs/heads/");
      return ref === "" ? [] : [[ref, commit] as const];
    }),
  );
});

/** Which of these commits are on this computer, or in the objects that `env` adds. */
const knownOf = Effect.fnUntraced(function* (
  cwd: string,
  commits: readonly string[],
  env: NodeJS.ProcessEnv,
) {
  const stdin = commits.map((commit) => `${commit}^{commit}\n`).join("");
  const args = ["cat-file", "--batch-check=%(objectname)"];
  const lines = (yield* git({ cwd, args, env, stdin })).split("\n");
  return commits.filter((commit) => lines.includes(commit));
});

/**
 * Brings what is new in these branches into a folder of its own, so that nothing here changes: no
 * object, no name and no setting. When it cannot, the branches stay unknown.
 */
const bringNews = Effect.fnUntraced(function* (
  cwd: string,
  { remote, env }: PushAddress,
  objects: NodeJS.ProcessEnv,
  names: readonly string[],
) {
  const vcs = yield* GitVcsDriver.GitVcsDriver;
  const nothingElse = ["--no-tags", "--no-prune", "--no-recurse-submodules", "--no-auto-gc"];
  const plain = ["-c", "fetch.writeCommitGraph=false", "-c", "fetch.unpackLimit=1"];
  const how = ["--quiet", "--no-write-fetch-head", "--refmap=", ...nothingElse];
  const refs = names.map((name) => `refs/heads/${name}`);
  const args = [...plain, "fetch", ...how, "--", remote, ...refs];
  yield* vcs
    .execute({
      operation: "combraton.pullRequest.news",
      cwd,
      args,
      env: { ...env, ...objects },
      timeoutMs: 120_000,
    })
    .pipe(Effect.ignore({ log: true }));
});

const listOf = Effect.fnUntraced(function* (
  cwd: string,
  env: NodeJS.ProcessEnv,
  from: string,
  without: readonly string[],
) {
  const stdin = [from, ...without.map((commit) => `^${commit}`), ""].join("\n");
  const text = yield* git({ cwd, env, args: ["rev-list", "--stdin"], stdin });
  return text.split("\n").filter((commit) => commit !== "");
});

/** The commits below `parent` that are not at one address, and those of which nobody can tell. */
const missingAt = Effect.fnUntraced(function* (
  { top, objects }: Place,
  parent: string,
  address: PushAddress,
  there: ReadonlyMap<string, string>,
) {
  const tips = [...new Set(there.values())];
  const here = yield* knownOf(top, tips, {});
  const remembered = `refs/remotes/${address.rememberedAs}/`;
  const list = ["for-each-ref", "--format=%(refname)", remembered];
  const names = new Set((yield* git({ cwd: top, args: list })).split("\n"));
  // A branch that git remembers here has moved on there. What it was may be in it, or not any more.
  const moved = [...there].filter(
    ([name, commit]) => !here.includes(commit) && names.has(`${remembered}${name}`),
  );
  if (moved.length === 0) return { missing: yield* listOf(top, {}, parent, here), unsure: [] };
  const fs = yield* FileSystem.FileSystem;
  const folder = yield* fs
    .makeTempDirectoryScoped({ prefix: "combraton-news-" })
    .pipe(Effect.mapError((cause) => failed("There is no room for temporary files.", cause)));
  const env = yield* objectsIn(folder, [objects]);
  yield* bringNews(
    top,
    address,
    env,
    moved.map(([name]) => name),
  );
  const known = yield* knownOf(top, tips, env);
  const all = yield* listOf(top, env, parent, known);
  const old = moved.flatMap(([name, commit]) =>
    known.includes(commit) ? [] : [`${remembered}${name}`],
  );
  if (old.length === 0) return { missing: all, unsure: [] };
  const missing = yield* listOf(top, env, parent, [...known, ...old]);
  return { missing, unsure: all.filter((commit) => !missing.includes(commit)) };
}, Effect.scoped);

const MOST_COMMITS = 200;

const namesOf = Effect.fnUntraced(function* (cwd: string, commits: readonly string[]) {
  if (commits.length === 0) return [];
  const format = ["--no-show-signature", "--no-color", "-z", "--format=%s%n%an"];
  const args = ["log", "--no-walk=unsorted", ...format, "--stdin"];
  const stdin = `${commits.slice(0, MOST_COMMITS).join("\n")}\n`;
  return (yield* git({ cwd, args, stdin })).split("\0").flatMap((part) => {
    if (part === "") return [];
    const [title = "", by = ""] = part.split("\n");
    return [{ title, by }];
  });
});

/** The person's own commits that go along to one of these addresses or may do so, the newest first. */
export const commitsMissing = Effect.fn("combraton.pushAddresses.missing")(function* (
  project: Place,
  parent: string,
  places: readonly {
    readonly address: PushAddress;
    readonly there: ReadonlyMap<string, string>;
  }[],
) {
  const found = yield* Effect.forEach(places, ({ address, there }) =>
    missingAt(project, parent, address, there),
  );
  const missing = new Set(found.flatMap((one) => one.missing));
  const unsure = new Set(found.flatMap((one) => one.unsure).filter((one) => !missing.has(one)));
  // Each address gave its own part. Git puts them all into one order.
  const inOrder =
    found.length < 2 ? [...missing, ...unsure] : yield* listOf(project.top, {}, parent, []);
  const commits = yield* namesOf(
    project.top,
    inOrder.filter((one) => missing.has(one)),
  );
  const mayGo = yield* namesOf(
    project.top,
    inOrder.filter((one) => unsure.has(one)),
  );
  return {
    commits,
    moreCommits: missing.size - commits.length,
    unsure: mayGo,
    moreUnsure: unsure.size - mayGo.length,
  } satisfies Partial<RemoteLook>;
});
