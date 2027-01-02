// An example of each call about what the agent in the chat about a workflow proposed.
import type { Proposal, ProposalInList } from "../src/views/index.ts";
import { example } from "./examples.ts";

const { workflow, problem } = example;
const at = "2026-12-29T10:00:00.000Z";

const inList: ProposalInList = {
  proposalId: "proposal-1",
  runId: "run-1",
  agent: "claude",
  madeAt: at,
  changes: ["A new command “Check the style” runs after “Tests”."],
  commands: 1,
  state: "open",
  decidedAt: null,
  asked: "Check the style too.",
  why: "Nothing looks at the style now.",
};

const proposal: Proposal = {
  ...inList,
  before: workflow,
  after: workflow,
  hasMoved: true,
  can: {
    before: workflow,
    after: workflow,
    on: "run",
    changes: inList.changes,
    commands: [{ stepId: "style", name: "Check the style", command: "npm run lint", before: null }],
    instructions: [
      {
        stepId: "fix",
        name: "Mend it",
        what: "brief",
        text: "Mend it, and its style.",
        before: "Mend it.",
      },
    ],
    notice: [{ stepId: "fix", about: "effort", text: "“Mend it” gets the effort “High”." }],
    toRun: ["style"],
    canRepeat: [],
    mends: [],
    stillWrong: [problem],
    left: [
      { stepId: "fix", name: "Mend it", what: "changed", why: "“Mend it” has begun already." },
    ],
    seen: "a name",
  },
  cannot: { message: "“Mend it” has begun already.", nextAction: "This part can still be done." },
};

const press = { proposalId: "proposal-1", seen: "a name" };

/** What the page sends, and what it gets. */
export const proposals = {
  listProposals: { input: { workId: "work-1" }, answer: { proposals: [inList] } },
  showProposal: { input: { proposalId: "proposal-1" }, answer: proposal },
  applyProposal: { input: press, answer: {} },
  takeBackProposal: { input: press, answer: {} },
  dismissProposal: { input: { proposalId: "proposal-1" }, answer: {} },
};
