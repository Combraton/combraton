import { agentNames, checkWorkflow, keysHidden, type Problem, thePath } from "@combraton/drawing";
import type {
  Pause,
  RunState,
  RunView,
  WorkRow,
  WorkState,
  WorkView,
} from "@combraton/drawing/views";

import { isOwnStop } from "./ask-to-draw.ts";
import { mayBeMerged } from "./errors.ts";
import { goalOf } from "./goal.ts";
import { viewWithoutKeys } from "./keys-in-view.ts";
import type { ByAgent, RunRecord, WorkRecord } from "./records.ts";
import { runView } from "./view.ts";
import { isWritingStep, stepWords } from "./written-step.ts";

// What to say about two runs together: first what needs the person, then what goes on.
const mostUrgent: readonly RunState[] = ["needsYou", "paused", "running"];

const stateOf = (work: WorkRecord, runs: readonly RunView[]): WorkState => {
  const states = runs.map(({ state }) => state);
  const urgent = mostUrgent.find((state) => states.includes(state));
  // While an agent writes one step, the person can go on with the draft.
  const drawing = isWritingStep(work) ? "draft" : work.drawingState;
  if (urgent !== undefined || drawing === "drawing") return urgent ?? "drawing";
  return states.at(-1) ?? drawing;
};

/** What is wrong with the drawing, or why there is none. */
const problemsOf = ({ workflow, drawingState, byAgent }: WorkRecord): readonly Problem[] => {
  if (workflow !== null) return checkWorkflow(workflow, "person").problems;
  if (drawingState !== "couldNotDraw" || !byAgent?.trouble) return [];
  const { message, nextAction } = byAgent.trouble;
  const text = keysHidden(`${message} ${nextAction}`);
  return [{ rule: 0, level: "mustFix", stepId: null, text }];
};

/** What is said of a drawing that has not run: who draws it, or why nobody could. */
export const drawingWords = ({ drawingState, byAgent, sentBack }: WorkRecord): string => {
  if (drawingState === "draft" || byAgent === null) return "Not started yet.";
  const name = agentNames[byAgent.agent];
  if (drawingState === "drawing") {
    if (byAgent.mends) return `${name} is writing ${stepWords(byAgent.mends.before)}.`;
    return sentBack === 0 ? `${name} is drawing.` : `${name} corrects its drawing.`;
  }
  return keysHidden(byAgent.trouble?.message ?? `${name} could not draw this.`);
};

/** The newest run of the path "first", and the "second" that came from it if there is one. */
export const shownRuns = (runs: readonly RunRecord[]): readonly RunRecord[] => {
  const first = runs.findLast(({ path }) => path === "first");
  const second = runs.findLast(({ branchedFrom }) => branchedFrom?.runId === first?.runId);
  return [first, second].filter((run) => run !== undefined);
};

const drawnBy = ({ byAgent, drawingState }: WorkRecord): WorkView["drawnBy"] => {
  if (byAgent === null) return null;
  const { agent, model, chatId, startedAt, checker, mends } = byAgent;
  const isDrawing = drawingState === "drawing";
  const told = isDrawing && checker !== undefined ? { checker } : {};
  return { agent, model, isDrawing, chatId, startedAt, ...told, ...(mends && { mends }) };
};

/**
 * After a crash in the middle of a merge, the card says so in place of its own sentence. A paused run
 * can then only be ended here, because going on is refused.
 */
const withCutOffMerge = (view: RunView, { seen, path }: RunRecord): RunView => {
  if (!seen.merging) return view;
  const { message, nextAction } = mayBeMerged(thePath[path]);
  const now = `${message} ${nextAction}`;
  return { ...view, now, pause: view.pause && { ...view.pause, text: now, actions: ["end"] } };
};

const withoutFolder = (view: RunView, { folderRemoved }: RunRecord): RunView =>
  folderRemoved === null ? view : { ...view, folderRemoved: true };

const withGoal = (view: RunView, { plan }: RunRecord, shown: string): RunView =>
  plan.goal === shown ? view : { ...view, goal: plan.goal };

/** A run as the page of its work shows it, beside the goal that this work has now. */
export function shownRun(run: RunRecord, goal: string): RunView {
  // An older version saved it with the keys that were in it.
  const view = run.view ? viewWithoutKeys(run.view) : runView(run, []);
  return withGoal(withoutFolder(withCutOffMerge(view, run), run), run, goal);
}

/**
 * Everything the drawing screen shows of a piece of work. `runs` are all of its runs, and `hints` is
 * what the checker cannot know about its drawing.
 */
export function workView(
  work: WorkRecord,
  runs: readonly RunRecord[],
  hints: readonly Problem[] = [],
): WorkView {
  const { startedFromChat: chatId, startedFromStep: stepId, workflow } = work;
  // Checked each time, so that a better checker is also there for work that was saved before.
  const problems = [...problemsOf(work), ...hints];
  const goal = goalOf(work);
  const views = shownRuns(runs).map((run) => shownRun(run, goal));
  return {
    workId: work.workId,
    projectId: work.projectId,
    goal,
    title: keysHidden(work.title),
    origin: work.origin,
    state: stateOf(work, views),
    startedFromChat: chatId === null ? null : { chatId, stepId },
    workflow,
    values: work.values,
    version: work.version,
    problems,
    canRun: work.drawingState === "draft" && problems.every(({ level }) => level === "look"),
    drawnBy: drawnBy(work),
    changedByHand: work.changedByHand,
    oldDraftStays: work.replaces?.stays ?? null,
    sentBack: work.sentBack,
    lastChange: work.lastChange,
    ...(work.lastChanged && { lastChanged: work.lastChanged }),
    ...(work.changedByHandAt !== null && { changedByHandAt: work.changedByHandAt }),
    ...(work.workflowChat && { workflowChatId: work.workflowChat.chatId }),
    runs: views,
  };
}

const lastTouched = (work: WorkRecord, runs: readonly RunView[]) =>
  [
    work.updatedAt,
    ...runs.flatMap((run) => [
      run.startedAt,
      run.endedAt ?? "",
      run.mergedAt ?? "",
      ...run.steps.flatMap(({ startedAt, endedAt }) => [startedAt ?? "", endedAt ?? ""]),
    ]),
  ].reduce((latest, at) => (at > latest ? at : latest));

/** The path that work speaks of when both are over: the one in the person's folder, else the newest. */
export const pathThatCounts = (runs: readonly RunView[]): RunView | undefined =>
  runs.find(({ mergedAt }) => mergedAt !== null) ?? runs.at(-1);

const nowOf = (work: WorkRecord, { state, runs }: WorkView): string => {
  const drawing = drawingWords(work);
  if (state === "drawing" || runs.length === 0) return drawing;
  const counts = state === "done" ? pathThatCounts(runs) : undefined;
  const now = (counts ?? runs.find((run) => run.state === state) ?? runs.at(-1))?.now ?? drawing;
  // An agent can change the drawing while a run goes on with the old one.
  return work.drawingState === "drawing" ? `${now} ${drawing}` : now;
};

const stateOfDrawing = ({ agent, trouble }: ByAgent) => {
  if (trouble === null) return "done";
  return isOwnStop(agent, trouble) ? "stopped" : "failed";
};

/** The chat of the agent that drew. It belongs to no step. */
const chatOfDrawing = ({ byAgent, drawingState }: WorkRecord): WorkRow["chats"] =>
  byAgent === null || byAgent.chatId === null
    ? []
    : [
        {
          stepId: null,
          name: "The drawing",
          chatId: byAgent.chatId,
          state: drawingState === "drawing" ? "working" : stateOfDrawing(byAgent),
          endedAt: byAgent.endedAt ?? null,
        },
      ];

// The chats of the steps of all runs, and the chat the work began in, which no run may name.
function chatsOf(view: WorkView): WorkRow["chats"] {
  const from = view.startedFromChat;
  const ofRuns = view.runs.flatMap((one) =>
    one.steps.flatMap(({ stepId, chatId, reused, state, endedAt }) => {
      const name = one.workflow.steps.find(({ id }) => id === stepId)?.name;
      // A second path names the chats it took over once more, and one row for each is enough.
      const isRepeated = reused && one.path === "second";
      if (chatId === null || name === undefined || isRepeated) return [];
      return [{ stepId, name: keysHidden(name), chatId, state, endedAt }];
    }),
  );
  const card = view.workflow?.steps.find(({ id }) => id === from?.stepId);
  if (!from || !card || ofRuns.some((one) => one.chatId === from.chatId)) return ofRuns;
  const began = { stepId: card.id, name: keysHidden(card.name), chatId: from.chatId };
  return [{ ...began, state: "waiting", endedAt: null }, ...ofRuns];
}

// A person's own stop is no news to them, and the end of a run is told as its end.
const quiet = new Set<Pause["why"] | undefined>(["youStopped", "runEnded"]);
const pausedRunIds = ({ runs }: WorkView) =>
  runs
    .filter(({ state, pause }) => state === "paused" && !quiet.has(pause?.why))
    .map(({ runId }) => runId);

/** Every chat that was ever started for a work, and those of runs whose folder is removed. */
export interface ChatsOfWork {
  readonly kept: readonly string[];
  readonly closed: readonly string[];
}

/** The same piece of work as a row of the sidebar. */
export function workRow(
  work: WorkRecord,
  view: WorkView,
  { kept, closed }: ChatsOfWork = { kept: [], closed: [] },
): WorkRow {
  const run = view.runs.at(-1);
  const steps = (run?.workflow ?? view.workflow)?.steps ?? [];
  const requests = view.runs.flatMap((one) => one.requests);
  const chats = [...chatOfDrawing(work), ...chatsOf(view)];
  const held = new Set([...kept, ...chats.map(({ chatId }) => chatId)]);
  // It has its place at the drawing, so no list shows it.
  if (view.workflowChatId !== undefined) held.add(view.workflowChatId);
  // The chat in which the work began is the person's own.
  if (work.startedFromChat !== null) held.delete(work.startedFromChat);
  return {
    workId: view.workId,
    projectId: view.projectId,
    title: view.title,
    state: view.state,
    stepsDone: run?.steps.filter(({ state }) => state === "done").length ?? 0,
    steps: steps.length,
    requests: requests.length,
    requestIds: requests.map((one) => one.requestId),
    pausedRunIds: pausedRunIds(view),
    now: nowOf(work, view),
    updatedAt: lastTouched(work, view.runs),
    archived: work.archived,
    startedFromChat: work.startedFromChat,
    chats,
    heldChatIds: [...held],
    closedChatIds: closed.filter((chatId) => chatId !== work.startedFromChat),
    ...(view.schedule && { schedule: view.schedule }),
  };
}
