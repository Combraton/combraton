// What leaves the folder of a run: a branch, a pull request, and a new path from a step. Nothing here
// reaches git or a service.
import { stepsAfter } from "@combraton/drawing";
import type { FileChange, ToBranch, ToPullRequest } from "@combraton/drawing/views";

import { outcomeUnknown } from "../src/problems.ts";
import { firstReceipt, firstRun, storyFiles } from "./compare-data.ts";
import { type Answers, fails, type Lane, slowly } from "./lane.ts";
import { pickupWorkflow } from "./pickup.ts";
import { minute, work } from "./story.ts";

const files: readonly FileChange[] = storyFiles.flatMap(({ path, first }) =>
  first === null ? [] : [{ path, ...first }],
);

const inBranch: ToBranch = {
  state: "seen",
  branch: "combraton/retry-failed-pickup-messages",
  isKept: false,
  files,
  notProved: [
    "Nobody ran two workers at once.",
    "An agent approved what “Build the retry queue” changed, but no command checked the admin page.",
  ],
  uncommitted: [],
  leftOut: false,
  after: "Show the parcel number in the list",
  by: "Mira Sommer <mira@fernpost.example>",
  unsigned: false,
  message: null,
  hide: { folders: ["/Users/mira/fernpost"], chats: ["Pickup trouble"], chatSteps: [] },
};

const request: ToPullRequest = {
  ...inBranch,
  repository: "github.com/fernpost/shop",
  pushedTo: null,
  into: "main",
  account: "mira",
  commits: [],
  moreCommits: 0,
  unsure: [],
  moreUnsure: 0,
  hooks: null,
  existing: null,
};

const pullRequest = { url: "https://github.com/fernpost/shop/pull/42", number: 42 };

// Every step that something comes after, and what stands when the later ones run again.
const places = pickupWorkflow.steps.flatMap(({ id }) => {
  const after = stepsAfter(pickupWorkflow, id);
  const kept = pickupWorkflow.steps.map((step) => step.id).filter((one) => !after.has(one));
  return after.size === 0 ? [] : [{ stepId: id, kept }];
});

/** How the server answers, for every example that says nothing of its own. */
export const publishAnswers = {
  // Done again, a step is not kept itself. That holds for a step with nothing after it too.
  branchPlaces: ({ redo }) => {
    if (redo === undefined) return Promise.resolve({ places });
    const again = stepsAfter(pickupWorkflow, redo);
    const others = pickupWorkflow.steps.filter(({ id }) => id !== redo && !again.has(id));
    return Promise.resolve({ places: [{ stepId: redo, kept: others.map(({ id }) => id) }] });
  },
  toBranch: () => Promise.resolve(inBranch),
  keepBranch: ({ branch }) => Promise.resolve({ result: "kept", branch }),
  toPullRequest: () => Promise.resolve(request),
  openPullRequest: () => Promise.resolve({ result: "opened", pullRequest, isNew: true }),
} satisfies Answers;

const own = { uncommitted: ["src/notify/send.ts"], leftOut: true } as const;

const kept = { isKept: true, message: "Retry failed pickup messages" } as const;

const answers: Readonly<Record<string, Answers>> = {
  "branch-refused": {
    branchPlaces: fails(
      "The folder of this run is gone, so nothing can start from it.",
      "Press “Run it again”: that run starts from your files as they are then.",
      "notNow",
    ),
  },
  "keep-taken": { keepBranch: () => Promise.resolve({ result: "taken" }) },
  "keep-kept": { toBranch: () => Promise.resolve({ ...inBranch, ...kept }) },
  "keep-own-lines": { toBranch: () => Promise.resolve({ ...inBranch, ...own }) },
  "keep-changed-since": { keepBranch: () => Promise.resolve({ result: "notSeen" }) },
  "keep-no-name": {
    toBranch: fails(
      "Git does not know your name and mail address yet, and a commit needs both.",
      'Run git config --global user.name "Your Name" and git config --global user.email you@example.com, then try again.',
      "notNow",
    ),
  },
  // Everything that can go along at once.
  "request-much": {
    toPullRequest: () =>
      Promise.resolve({
        ...request,
        ...own,
        pushedTo: "github.com/mira/shop",
        account: null,
        commits: [
          { title: "Show the parcel number in the list", by: "Mira Sommer" },
          { title: "Try another colour for the header", by: "Mira Sommer" },
        ],
        moreCommits: 3,
        unsure: [{ title: "Take the test keys out", by: "Mira Sommer" }],
        unsigned: true,
        hooks: {
          run: true,
          files: ["pre-push"],
          commands: [{ name: "style", command: "npm run lint" }],
        },
      }),
  },
  "request-hooks-off": {
    toPullRequest: () =>
      Promise.resolve({ ...request, hooks: { run: false, files: ["pre-push"], commands: [] } }),
  },
  "request-nowhere": {
    toPullRequest: fails(
      "This project has no remote, so there is no place where a pull request could be opened.",
      "Make a repository, for example on GitHub, add it with git remote add origin and its address, and push your branch once. Or keep the changes as a branch.",
      "notNow",
    ),
  },
  "request-signed-out": {
    toPullRequest: fails(
      "You are not signed in to GitHub on this computer.",
      "Run gh auth login in a terminal, then try again.",
      "notNow",
    ),
  },
  "request-there": {
    toPullRequest: () => Promise.resolve({ ...request, ...kept, existing: pullRequest }),
  },
  "request-changed-since": { openPullRequest: () => Promise.resolve({ result: "notSeen" }) },
  "request-no-answer": { openPullRequest: () => Promise.reject(outcomeUnknown()) },
  "request-refused": {
    openPullRequest: fails(
      "A push hook of this project turned the push down, so no pull request was opened.",
      "Look at what the hook says, then try again.",
    ),
  },
  "request-slow": {
    openPullRequest: slowly({ result: "opened", pullRequest, isNew: true } as const, 60_000),
  },
  // Words that tell of this computer, of a chat and of the memory, and that a service would read.
  "request-private": {
    receipt: ({ runId }) =>
      Promise.resolve({
        ...firstReceipt,
        runId,
        asked:
          "Fix #12 for @mira as we said in Pickup trouble.\nThe log is in /Users/mira/fernpost/logs/send log.txt",
        proved: [
          {
            name: "Notification tests",
            command: "cd /Users/mira/fernpost && npm test -- notify",
            line: "38 tests passed.",
          },
        ],
      }),
  },
};

/** The examples of what leaves a run. */
export const publish: Lane = {
  works: Object.keys(answers).map((name) =>
    work(name, { runs: [{ ...firstRun, endedAt: minute(31) }] }),
  ),
  pages: {},
  answers,
};
