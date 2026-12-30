// The one place where keys are taken out of the drawing and the goal of a work that has run, and out of
// what an agent proposed for it. The server leaves them whole, because its agents work from them.
import { keyShapesHidden, keysHidden, type Step, type Workflow } from "@combraton/drawing";
import type {
  BranchedFrom,
  PressOfProposal,
  Proposal,
  ProposalInList,
  RunView,
  WorkView,
} from "@combraton/drawing/views";
import { createContext, use } from "react";

// The command of a check stays whole, because the person has to see what runs.
function stepWithoutKeys(step: Step): Step {
  const name = keysHidden(step.name);
  if (step.kind === "check") return { ...step, name };
  if (step.kind === "question") {
    const answers = step.answers.map((one) => ({ ...one, say: keyShapesHidden(one.say) }));
    return { ...step, name, question: keyShapesHidden(step.question), answers };
  }
  return { ...step, name, brief: keysHidden(step.brief), gives: keysHidden(step.gives) };
}

/** A drawing as a page shows it. The command of a check stays whole. */
export const drawingWithoutKeys = (workflow: Workflow): Workflow => ({
  ...workflow,
  name: keysHidden(workflow.name),
  summary: keysHidden(workflow.summary),
  useWhen: keysHidden(workflow.useWhen),
  steps: workflow.steps.map(stepWithoutKeys),
});

const branchedWithoutKeys = (from: BranchedFrom): BranchedFrom => ({
  ...from,
  note: keysHidden(from.note),
  ...(from.changes && {
    changes: from.changes.map((change) =>
      change.text === null ? change : { ...change, text: keysHidden(change.text) },
    ),
  }),
});

const runWithoutKeys = (run: RunView): RunView => ({
  ...run,
  workflow: drawingWithoutKeys(run.workflow),
  branchedFrom: run.branchedFrom && branchedWithoutKeys(run.branchedFrom),
  ...(run.goal !== undefined && { goal: keysHidden(run.goal) }),
});

const allWithoutKeys = (texts: readonly string[]) => texts.map(keysHidden);

const inText = <One extends { readonly text: string }>(one: One): One => ({
  ...one,
  text: keysHidden(one.text),
});

const pressWithoutKeys = (can: PressOfProposal): PressOfProposal => ({
  ...can,
  changes: allWithoutKeys(can.changes),
  commands: can.commands.map((one) => ({ ...one, name: keysHidden(one.name) })),
  instructions: can.instructions.map((one) => ({
    ...inText(one),
    name: keysHidden(one.name),
    before: one.before && keysHidden(one.before),
  })),
  notice: can.notice.map(inText),
  mends: can.mends.map(inText),
  stillWrong: can.stillWrong.map(inText),
  left: can.left.map((one) => ({ ...one, name: keysHidden(one.name), why: keysHidden(one.why) })),
});

/**
 * A proposal as its box shows it. A command stays whole, because the person has to see what would run,
 * and so do the two drawings, which the box compares.
 */
export const proposalWithoutKeys = (proposal: Proposal): Proposal => ({
  ...proposal,
  why: keysHidden(proposal.why),
  asked: proposal.asked && keysHidden(proposal.asked),
  can: proposal.can && pressWithoutKeys(proposal.can),
  cannot: proposal.cannot && {
    message: keysHidden(proposal.cannot.message),
    nextAction: keysHidden(proposal.cannot.nextAction),
  },
});

const named = <One extends { readonly name: string }>(one: One): One => ({
  ...one,
  name: keysHidden(one.name),
});

/** A line about a proposal, as the chat, the Plan and the drawing show it. */
export const listedWithoutKeys = <One extends ProposalInList>(one: One): One => ({
  ...one,
  changes: allWithoutKeys(one.changes),
  why: keysHidden(one.why),
  asked: one.asked && keysHidden(one.asked),
  ...(one.steps && { steps: one.steps.map(named) }),
  ...(one.takenBack && {
    takenBack: {
      ...one.takenBack,
      changes: allWithoutKeys(one.takenBack.changes),
      steps: one.takenBack.steps.map(named),
      left: one.takenBack.left.map((left) => ({ ...named(left), why: keysHidden(left.why) })),
    },
  }),
});

/** The work as the server sent it, over the page that shows it without keys. */
export const SavedWorkContext = createContext<WorkView | null>(null);

/** The same work with every word that is saved. For what is sent back to the server, never to show. */
export function useSavedWork(work: WorkView): WorkView {
  const saved = use(SavedWorkContext);
  return saved?.workId === work.workId ? saved : work;
}

/** The work as its page shows it. A draft stays as it is, because the person edits it there. */
export const workWithoutKeys = (work: WorkView): WorkView =>
  work.runs.length === 0
    ? work
    : {
        ...work,
        goal: keysHidden(work.goal),
        workflow: work.workflow && drawingWithoutKeys(work.workflow),
        runs: work.runs.map(runWithoutKeys),
      };
