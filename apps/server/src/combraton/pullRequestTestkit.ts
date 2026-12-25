// Upstream's own way to a pull request with the real git, a remote that is a folder beside the project,
// and a service that is made up. No test can reach the network or the person's accounts with it.
// oxlint-disable effecttsgo/node-builtin-import -- the tests write hooks themselves
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { ChangeRequest, SourceControlProviderDiscoveryItem } from "@combraton-base/contracts";
import { SourceControlProviderError, SourceControlProviderKind } from "@combraton-base/contracts";
import { SourceControlProvider } from "@combraton-base/source-control-core/server/SourceControlProvider";
import { RunBranches } from "@combraton/server";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";

import { pullRequestServiceTestLayer } from "../../testkit/PullRequestFixtures.ts";
import * as GitManager from "../git/GitManager.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ProjectStore from "../orchestration-v2/ProjectStore.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProjectSetupScriptRunner from "../project/ProjectSetupScriptRunner.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as SourceControlProviderRegistry from "../sourceControl/SourceControlProviderRegistry.ts";
import * as TextGeneration from "../textGeneration/TextGeneration.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import { git, layerFolders, makeEdits, makeProject, makeRun, write } from "./folderTestkit.ts";
import { layerRunBranches } from "./runBranches.ts";

const github = SourceControlProviderKind.make("github");

/** A service such as GitHub, as a test says that it is, with all that it was sent. */
export interface FakeService {
  isKnown: boolean;
  /** The address of the remote as the service sees it. `null` is a project without one. */
  remoteUrl: string | null;
  signIn: "yes" | "no" | "noProgram";
  defaultBranch: string | null;
  /** Whether it refuses to open a pull request. */
  refuses: boolean;
  /** Whether the person's settings send pull requests to another repository. */
  elsewhere: boolean;
  /** Happens each time that upstream asks for the service, which it also does just before it pushes. */
  meanwhile: Effect.Effect<void>;
  /** Happens after our last look at the branch, right before upstream begins. */
  beforeUpstream: Effect.Effect<void>;
  readonly open: ChangeRequest[];
  readonly sent: { readonly title: string; readonly body: string; readonly head: string }[];
}

/** One that the person is signed in to, with nothing open. */
const makeService = (): FakeService => ({
  isKnown: true,
  remoteUrl: "https://a-person:the-password@github.com/a-person/shop.git",
  signIn: "yes",
  defaultBranch: "main",
  refuses: false,
  elsewhere: false,
  meanwhile: Effect.void,
  beforeUpstream: Effect.void,
  open: [],
  sent: [],
});

const itemOf = ({ signIn }: FakeService): SourceControlProviderDiscoveryItem => ({
  kind: github,
  label: "GitHub",
  status: signIn === "noProgram" ? "missing" : "available",
  version: Option.none(),
  installHint: "Install the program gh.",
  detail: Option.none(),
  auth: {
    status: signIn === "yes" ? "authenticated" : "unauthenticated",
    account: signIn === "yes" ? Option.some("a-person") : Option.none(),
    host: Option.some("github.com"),
    detail: Option.none(),
  },
});

const providerOf = Effect.fnUntraced(function* (service: FakeService) {
  const fs = yield* FileSystem.FileSystem;
  const no = (operation: string) => (input: { readonly cwd: string }) =>
    new SourceControlProviderError({
      provider: github,
      operation,
      cwd: input.cwd,
      detail: "It says no.",
    });
  return SourceControlProvider.of({
    kind: github,
    createsChangeRequestsIn: Effect.fn("createsChangeRequestsIn")(() =>
      Effect.sync(() => !service.elsewhere),
    ),
    listChangeRequests: Effect.fn("listChangeRequests")(({ headSelector }) =>
      Effect.sync(() => service.open.filter(({ headRefName }) => headRefName === headSelector)),
    ),
    getDefaultBranch: Effect.fn("getDefaultBranch")(() => Effect.sync(() => service.defaultBranch)),
    createChangeRequest: Effect.fnUntraced(function* (input) {
      if (service.refuses) return yield* no("createChangeRequest")(input);
      const body = yield* fs.readFileString(input.bodyFile).pipe(Effect.orDie);
      const { title, headSelector: head, baseRefName } = input;
      service.sent.push({ title, body, head });
      service.open.push(changeRequest(7, title, head, baseRefName));
    }),
    getChangeRequest: no("getChangeRequest"),
    getRepositoryCloneUrls: no("getRepositoryCloneUrls"),
    createRepository: no("createRepository"),
    checkoutChangeRequest: no("checkoutChangeRequest"),
  });
});

/** An open pull request as the service lists it. */
export const changeRequest = (
  number: number,
  title: string,
  headRefName: string,
  baseRefName = "main",
): ChangeRequest => ({
  provider: github,
  number,
  title,
  url: `https://github.com/a-person/shop/pull/${number}`,
  baseRefName,
  headRefName,
  state: "open",
  updatedAt: Option.none(),
});

const layerRegistry = (service: FakeService) =>
  Layer.effect(
    SourceControlProviderRegistry.SourceControlProviderRegistry,
    Effect.map(providerOf(service), (provider) => {
      const kindNow = () => (service.isKnown ? github : SourceControlProviderKind.make("unknown"));
      const context = () =>
        service.remoteUrl === null
          ? null
          : {
              provider: { kind: kindNow(), name: "GitHub", baseUrl: "https://github.com" },
              remoteName: "origin",
              remoteUrl: service.remoteUrl,
            };
      const now = Effect.sync(() => ({ ...provider, kind: kindNow() }));
      return SourceControlProviderRegistry.SourceControlProviderRegistry.of({
        resolveLink: Effect.fn("resolveLink")(() => Effect.undefined),
        get: Effect.fn("get")(() => now),
        resolve: Effect.fn("resolve")(() => Effect.andThen(service.meanwhile, now)),
        resolveHandle: Effect.fn("resolveHandle")(() =>
          Effect.map(Effect.andThen(service.meanwhile, now), (one) => ({
            provider: one,
            context: context(),
          })),
        ),
        discover: Effect.sync(() => [itemOf(service)]),
      });
    }),
  );

const layerUpstream = (service: FakeService) =>
  Layer.effect(
    GitManager.GitManager,
    Effect.map(GitManager.GitManager, (real) => ({
      ...real,
      createPullRequest: (input) =>
        Effect.andThen(service.beforeUpstream, real.createPullRequest(input)),
    })),
  ).pipe(Layer.provide(GitManager.layer));

/** Everything that makes branches and pull requests, with this service and an empty database. */
const layerWithService = (service: FakeService) =>
  layerRunBranches.pipe(
    Layer.provideMerge(layerUpstream(service)),
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(TextGeneration.TextGeneration, {}),
        pullRequestServiceTestLayer(),
        ProviderRegistry.layerEmpty,
        Layer.mock(ProjectSetupScriptRunner.ProjectSetupScriptRunner, {}),
        ServerSettings.ServerSettingsService.layerTest(),
        Layer.merge(ProjectionStore.layer, ProjectStore.layer).pipe(
          Layer.provide(SqlitePersistence.layerMemory),
        ),
      ),
    ),
    Layer.provideMerge(layerRegistry(service)),
    Layer.provideMerge(GitVcsDriver.layer),
    Layer.provideMerge(NodeCrypto.layer),
    Layer.provideMerge(layerFolders),
  );

/** Words that would do something in a shell. */
export const title = 'Mend "it"; $(touch pwned) `touch pwned`';
/** The same for a description. */
export const body = "## What it does\n\n$(touch pwned)\n";
const words = "Mend it";

/** A project with uncommitted changes, and a run that changed one file. */
export const begin = Effect.fn("begin")(function* () {
  const project = yield* makeProject();
  yield* makeEdits(project.folder);
  const { folder } = yield* makeRun(project.folder);
  write(folder, "kept.txt", "by the agent\n");
  return { ...project, which: { folder, projectFolder: project.folder } };
});

/** Writes a hook of git with these lines of a shell. */
export const writeHook = (
  folder: string,
  lines: readonly string[],
  place = ".git/hooks/pre-push",
) => {
  const file = NodePath.join(folder, place);
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  NodeFS.writeFileSync(file, ["#!/bin/sh", ...lines, ""].join("\n"), { mode: 0o755 });
};

/** Runs git in the remote, which has no files. */
export const inRemote = (remote: string, ...args: readonly string[]) =>
  git(NodePath.dirname(remote), `--git-dir=${remote}`, ...args);

/** A project with a remote and a run that is over, as `begin` makes them. */
export type Begun = Effect.Success<ReturnType<typeof begin>>;

/** What the server does after a click: it looks at everything, keeps the branch and opens it. */
export const press = Effect.fn("press")(function* ({ which }: Begun) {
  const branches = yield* RunBranches;
  const { state: seen, branch, isKept } = yield* branches.look({ ...which, words });
  const { into, hooksDigest } = yield* branches.lookAtRemote({ ...which, branch, isKept });
  const kept = yield* branches.keep({ ...which, seen, branch, message: title });
  const commit = kept.result === "kept" ? kept.commit : "";
  const what = { ...which, projectId: "project-1", branch, commit, into, title, body, hooksDigest };
  return { branch, opened: yield* branches.open(what) };
});

/** What the question before says. */
export const lookAt = Effect.fn("lookAt")(function* ({ which }: Begun) {
  const branches = yield* RunBranches;
  const { branch, isKept } = yield* branches.look({ ...which, words });
  return yield* branches.lookAtRemote({ ...which, branch, isKept });
});

type Needs = Scope.Scope | Layer.Success<ReturnType<typeof layerWithService>>;

/** Runs a test with a service of its own. */
export const withService = <A, E>(
  test: (service: FakeService) => Effect.Effect<A, E, Needs>,
  change: Partial<FakeService> = {},
) => {
  const service = { ...makeService(), ...change };
  return test(service).pipe(Effect.scoped, Effect.provide(layerWithService(service)));
};
