// What the changes of a path are as a branch, and as a pull request. The app's server provides it.
import type {
  BranchResult,
  CallError,
  FileChange,
  PullRequest,
  PushHooks,
} from "@combraton/drawing/views";
import type { RunnerError } from "@combraton/runner";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

/** The folder of a run, and the project that it is of. */
interface OfRun {
  readonly folder: string;
  readonly projectFolder: string;
}

/** The branch that would be made now, or that is there. */
export interface BranchLook {
  /** Names its files and the commit that it stands on. */
  readonly state: string;
  readonly files: readonly FileChange[];
  readonly uncommitted: readonly string[];
  readonly leftOut: boolean;
  readonly after: string;
  readonly by: string;
  /** The branch of the person that holds just this, or a free name made of the words. */
  readonly branch: string;
  readonly isKept: boolean;
  /** The commit of a kept branch. */
  readonly commit: string | null;
  /** Whether the person's settings ask for a signature that its commit does not have. */
  readonly unsigned: boolean;
  /** What the commit of a kept branch says. */
  readonly message: string | null;
}

/** Where a pull request of a branch would go, and what goes along. */
export interface RemoteLook {
  readonly repository: string;
  readonly pushedTo: string | null;
  readonly into: string;
  readonly account: string | null;
  readonly commits: readonly { readonly title: string; readonly by: string }[];
  readonly moreCommits: number;
  /** Commits that may go along too: the remote changed, and nobody could look whether it has them. */
  readonly unsure: RemoteLook["commits"];
  readonly moreUnsure: number;
  readonly hooks: PushHooks | null;
  /** Changes when a hook has another content or another place. */
  readonly hooksDigest: string | null;
  readonly existing: PullRequest | null;
  /** The folders of this computer that no word of a pull request may name. */
  readonly folders: readonly string[];
}

/** What opening a pull request needs. All of it was shown to the person before. */
export interface NewPullRequest extends OfRun {
  readonly projectId: string;
  readonly branch: string;
  /** The commit that the person saw. This one is sent, whatever the branch is on by then. */
  readonly commit: string;
  readonly into: string;
  readonly title: string;
  readonly body: string;
  readonly hooksDigest: string | null;
}

/** What came of keeping a branch, with its commit. The other results are those of the page. */
export type KeptBranch =
  | { readonly result: "kept"; readonly branch: string; readonly commit: string }
  | Exclude<BranchResult, { readonly result: "kept" }>;

type Fails = CallError | RunnerError;

/**
 * Writes into the person's repository and sends it away. Only two calls of the page use it, and each
 * after a question that the person said yes to. Nothing here may be offered to an agent.
 */
export class RunBranches extends Context.Service<
  RunBranches,
  {
    /** Changes nothing in the person's repository. `words` is what a new branch is named after. */
    readonly look: (which: OfRun & { readonly words: string }) => Effect.Effect<BranchLook, Fails>;
    readonly keep: (
      what: OfRun & { readonly seen: string; readonly branch: string; readonly message: string },
    ) => Effect.Effect<KeptBranch, Fails>;
    /** Asks the service where the project lies. It fails with what to do when there is none. */
    readonly lookAtRemote: (
      which: OfRun & { readonly branch: string; readonly isKept: boolean },
    ) => Effect.Effect<RemoteLook, Fails>;
    /** Pushes a branch that is kept, and opens its pull request. One that is there is given. */
    readonly open: (
      what: NewPullRequest,
    ) => Effect.Effect<{ readonly pullRequest: PullRequest; readonly isNew: boolean }, Fails>;
  }
>()("@combraton/server/run-branches/RunBranches") {}
