import type { AgentId, Workflow } from "@combraton/drawing";
import type { RunState, RunView, StepState, StepView, WorkView } from "@combraton/drawing/views";

/** The step of a chat in its own drawing, also in the one that it grows into. */
export const chatStepId = "chat";

/** What the app knows about a normal chat, one that no drawing started. */
export interface PlainChat {
  readonly chatId: string;
  readonly projectId: string;
  readonly title: string;
  /** "unknown" for an agent that no drawing can use. */
  readonly agent: AgentId | "unknown";
  readonly state: StepState;
  readonly startedAt: string;
  /** Whether its last turn ended with an answer. Steps that come after the chat go on from it. */
  readonly answered: boolean;
  /** Whether it belongs to a project. A quick chat has none, and no work can be made for it. */
  readonly inProject: boolean;
  /** Whether it works in a folder of its own, where other agents do not see its files. */
  readonly ownFolder: boolean;
  /** The drawing that was made from this chat and has not run yet. */
  readonly draftWorkId: string | null;
}

const line: Readonly<Record<StepState, string>> = {
  waiting: "Nothing was asked yet.",
  working: "The agent is working.",
  needsYou: "The agent waits for you.",
  done: "The agent has finished.",
  failed: "The agent could not finish.",
  stopped: "The agent was stopped.",
};

// A chat that failed or was stopped waits for the person, who can write in it again.
const runState: Readonly<Record<StepState, RunState>> = {
  waiting: "paused",
  working: "running",
  needsYou: "needsYou",
  done: "done",
  failed: "paused",
  stopped: "paused",
};

const oneStep = ({ title, agent }: PlainChat): Workflow => ({
  format: "combraton.workflow/1",
  name: title,
  summary: "One agent works in one chat.",
  useWhen: "",
  blanks: [],
  steps: [
    {
      kind: "agent",
      id: chatStepId,
      name: title,
      after: [],
      // A drawing must name an agent it knows. The card shows the one of the `PlainChat`.
      agent: agent === "unknown" ? "claude" : agent,
      brief: "",
      gives: "",
      files: "changes",
    },
  ],
  loops: [],
});

function oneRun(chat: PlainChat, workflow: Workflow): RunView {
  const { chatId, state, startedAt } = chat;
  const step: StepView = {
    stepId: chatStepId,
    state,
    line: line[state],
    round: 1,
    chatId,
    startedAt,
    endedAt: null,
    proved: false,
    warning: null,
    cost: null,
    reused: false,
  };
  return {
    runId: chatId,
    workId: chatId,
    path: "first",
    branchedFrom: null,
    workflow,
    state: runState[state],
    now: line[state],
    steps: [step],
    loops: [],
    requests: [],
    pause: null,
    startedAt,
    endedAt: null,
    mergedAt: null,
  };
}

/** A normal chat as a drawing with one card, so that Chat and Drawing work everywhere. */
export function plainChatWork(chat: PlainChat): WorkView {
  const { chatId, projectId, title } = chat;
  const workflow = oneStep(chat);
  const run = oneRun(chat, workflow);
  return {
    workId: chatId,
    projectId,
    goal: title,
    title,
    origin: { kind: "chat", chatId },
    state: run.state,
    startedFromChat: { chatId, stepId: chatStepId },
    workflow,
    values: {},
    version: 1,
    problems: [],
    canRun: false,
    drawnBy: null,
    sentBack: 0,
    lastChange: null,
    runs: [run],
  };
}
