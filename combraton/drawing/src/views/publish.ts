// What leaves the folder of a run other than by a merge: a branch, and a pull request made of it.
import * as Schema from "effect/Schema";

import { FileChange } from "./step-details.ts";

const text = Schema.String;
const texts = Schema.Array(Schema.String);

/** What a branch with the changes of one path holds, and what nobody can prove about it. */
const InBranch = {
  /** The name of exactly this. When anything here is different, it is another one. */
  state: text,
  branch: text,
  /** Whether the branch is in the person's repository already, with just these files. */
  isKept: Schema.Boolean,
  files: Schema.Array(FileChange),
  notProved: texts,
  /** Files in which lines go along that the person had not committed: the two cannot be told apart. */
  uncommitted: texts,
  /** Whether the person had other changes that are not in it. */
  leftOut: Schema.Boolean,
  /** The first line of the commit that it stands on. */
  after: text,
  /** Who its commit is by, as git knows the person. */
  by: text,
  /** Whether the person's settings ask for a signature that its commit does not have. */
  unsigned: Schema.Boolean,
  /** What its commit says, when it is there already. */
  message: Schema.NullOr(text),
  /** What no word that others read may hold: folders of this computer, and names of chats. */
  hide: Schema.Struct({
    folders: texts,
    chats: texts,
    /** The steps that are the person's own chat: the line of one tells what was said there. */
    chatSteps: texts,
  }),
};

/** What "Keep as a branch" would make now. The person sees this before they say yes. */
export const ToBranch = Schema.Struct(InBranch);
export type ToBranch = typeof ToBranch.Type;

/** "taken": another branch has this name. "notSeen": it would hold something else by now. */
export const BranchResult = Schema.Union([
  Schema.Struct({ result: Schema.Literal("kept"), branch: text }),
  Schema.Struct({ result: Schema.Literals(["taken", "notSeen"]) }),
]);
export type BranchResult = typeof BranchResult.Type;

/** A pull request that is there. */
export const PullRequest = Schema.Struct({ url: text, number: Schema.Int });
export type PullRequest = typeof PullRequest.Type;

/** What git runs on this computer when it pushes. */
export const PushHooks = Schema.Struct({
  /** `false` when they are left out, because the copy that the branch is pushed from has none. */
  run: Schema.Boolean,
  files: texts,
  commands: Schema.Array(Schema.Struct({ name: text, command: text })),
});
export type PushHooks = typeof PushHooks.Type;

const Commits = Schema.Array(Schema.Struct({ title: text, by: text }));

/** What "Open a pull request" would send, and where to. The person sees this before they say yes. */
export const ToPullRequest = Schema.Struct({
  ...InBranch,
  /** Where the pull request will be, such as "github.com/owner/name". */
  repository: text,
  /** Where the branch goes, when that is another repository. */
  pushedTo: Schema.NullOr(text),
  /** The branch that it asks to change. */
  into: text,
  /** `null` when nobody can tell under which account. */
  account: Schema.NullOr(text),
  /** The person's own commits that go along, because they are not there yet. The newest first. */
  commits: Commits,
  /** So many more go along than `commits` names. */
  moreCommits: Schema.Int,
  /** Commits that may go along too: the remote changed, and nobody could look whether it has them. */
  unsure: Commits,
  moreUnsure: Schema.Int,
  hooks: Schema.NullOr(PushHooks),
  existing: Schema.NullOr(PullRequest),
});
export type ToPullRequest = typeof ToPullRequest.Type;

/** "opened": `isNew` is `false` when it was there already. "taken" and "notSeen" are as for a branch. */
export const PullRequestResult = Schema.Union([
  Schema.Struct({
    result: Schema.Literal("opened"),
    pullRequest: PullRequest,
    isNew: Schema.Boolean,
  }),
  Schema.Struct({ result: Schema.Literals(["taken", "notSeen"]) }),
]);
export type PullRequestResult = typeof PullRequestResult.Type;
