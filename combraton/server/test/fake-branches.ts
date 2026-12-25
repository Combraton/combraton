// The branches and pull requests of a person, as a test says that they are. Nothing real is touched.
import { RunFolders } from "@combraton/runner";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import {
  type BranchLook,
  type NewPullRequest,
  type RemoteLook,
  RunBranches,
} from "../src/index.ts";

/** What a test decides, and what was made and sent. */
export interface FakeBranches {
  branch: Partial<BranchLook>;
  remote: Partial<RemoteLook>;
  /** The words that a new branch was to be named after. */
  words: string;
  readonly kept: { readonly branch: string; readonly message: string; readonly seen: string }[];
  readonly opened: NewPullRequest[];
}

/** A project with one place for a pull request, and no branch of ours. */
export const makeBranches = (): FakeBranches => ({
  branch: {},
  remote: {},
  words: "",
  kept: [],
  opened: [],
});

const nothingElse: RemoteLook = {
  repository: "github.com/a-person/shop",
  pushedTo: null,
  into: "main",
  account: "a-person",
  commits: [],
  moreCommits: 0,
  unsure: [],
  moreUnsure: 0,
  hooks: null,
  hooksDigest: null,
  existing: null,
  folders: ["/Users/a-person"],
};

/** Finds the files of a branch in the made up folder of the run. */
export const layerFakeBranches = (fake: FakeBranches) =>
  Layer.effect(
    RunBranches,
    Effect.map(RunFolders, (folders) =>
      RunBranches.of({
        look: Effect.fnUntraced(function* ({ folder, words }) {
          fake.words = words;
          const { files, state } = yield* folders.changes(folder);
          const isKept = fake.kept.some((one) => one.seen === state);
          const branch = fake.kept.at(-1)?.branch ?? "combraton/mend-it";
          const commit = isKept ? "commit-1" : null;
          const message = fake.kept.find((one) => one.seen === state)?.message ?? null;
          const by = "A <a@b.example>";
          const plain = {
            uncommitted: [],
            leftOut: false,
            after: "First",
            by,
            message,
            commit,
            unsigned: false,
          };
          return { state, files, branch, isKept, ...plain, ...fake.branch };
        }),
        keep: ({ branch, message, seen }) =>
          Effect.sync(() => {
            if (branch === "taken") return { result: "taken" } as const;
            fake.kept.push({ branch, message, seen });
            return { result: "kept", branch, commit: "commit-1" } as const;
          }),
        lookAtRemote: () => Effect.sync(() => ({ ...nothingElse, ...fake.remote })),
        open: (what) =>
          Effect.sync(() => {
            fake.opened.push(what);
            const url = "https://github.com/a-person/shop/pull/7";
            return { pullRequest: { url, number: 7 }, isNew: true };
          }),
      }),
    ),
  );
