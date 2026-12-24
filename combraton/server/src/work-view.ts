import { checkWorkflow } from "@combraton/drawing";
import type { RunState, RunView, WorkRow, WorkState, WorkView } from "@combraton/drawing/views";

import { goalOf } from "./goal.ts";
import type { RunRecord, WorkRecord } from "./records.ts";
import { runView } from "./view.ts";

// What to say about two runs together: first what needs the person, then what goes on.
const mostUrgent: readonly RunState[] = ["needsYou", "paused", "running"];

const stateOf = (work: WorkRecord, runs: readonly RunView[]): WorkState => {
  const states = runs.map(({ state }) => state);
  return mostUrgent.find((state) => states.includes(state)) ?? states.at(-1) ?? work.drawingState;
};

/** The newest run of the path "first", and the "second" that came from it if there is one. */
const shownRuns = (runs: readonly RunRecord[]): readonly RunRecord[] => {
  const first = runs.findLast(({ path }) => path === "first");
  const second = runs.findLast(({ branchedFrom }) => branchedFrom?.runId === first?.runId);
  return [first, second].filter((run) => run !== undefined);
};

/** Everything the drawing screen shows of a piece of work. `runs` are all of its runs. */
export function workView(work: WorkRecord, runs: readonly RunRecord[]): WorkView {
  const { startedFromChat: chatId, startedFromStep: stepId, workflow } = work;
  // Checked each time, so that a better checker is also there for work that was saved before.
  const check = workflow === null ? null : checkWorkflow(workflow, "person");
  const views = shownRuns(runs).map((run) => run.view ?? runView(run, []));
  return {
    workId: work.workId,
    projectId: work.projectId,
    goal: goalOf(work),
    title: work.title,
    origin: work.origin,
    state: stateOf(work, views),
    startedFromChat: chatId === null ? null : { chatId, stepId },
    workflow,
    values: work.values,
    problems: check?.problems ?? [],
    canRun: check?.canRun ?? false,
    drawnBy: null,
    sentBack: work.sentBack,
    lastChange: work.lastChange,
    runs: views,
  };
}

const lastTouched = (work: WorkRecord, runs: readonly RunView[]) =>
  [
    work.updatedAt,
    ...runs.flatMap((run) => [
      run.startedAt,
      run.endedAt ?? "",
      ...run.steps.flatMap(({ startedAt, endedAt }) => [startedAt ?? "", endedAt ?? ""]),
    ]),
  ].reduce((latest, at) => (at > latest ? at : latest));

// The chats of the steps of all runs, and the chat the work began in, which no run may name.
function chatsOf(view: WorkView): WorkRow["chats"] {
  const from = view.startedFromChat;
  const ofRuns = view.runs.flatMap((one) =>
    one.steps.flatMap(({ stepId, chatId, reused, state, endedAt }) => {
      const name = one.workflow.steps.find(({ id }) => id === stepId)?.name;
      // A second path names the chats it took over once more, and one row for each is enough.
      const isRepeated = reused && one.path === "second";
      if (chatId === null || name === undefined || isRepeated) return [];
      const isAtWork = state === "working" || state === "needsYou";
      const beganHere = chatId === from?.chatId;
      return [{ stepId, name, chatId, beganHere, endedAt: isAtWork ? null : endedAt }];
    }),
  );
  const card = view.workflow?.steps.find(({ id }) => id === from?.stepId);
  if (!from || !card || ofRuns.some((one) => one.beganHere)) return ofRuns;
  const began = { stepId: card.id, name: card.name, chatId: from.chatId };
  return [{ ...began, beganHere: true, endedAt: null }, ...ofRuns];
}

/** The same piece of work as a row of the sidebar. */
export function workRow(work: WorkRecord, view: WorkView): WorkRow {
  const run = view.runs.at(-1);
  const steps = (run?.workflow ?? view.workflow)?.steps ?? [];
  const requests = view.runs.flatMap((one) => one.requests);
  return {
    workId: view.workId,
    projectId: view.projectId,
    title: view.title,
    state: view.state,
    stepsDone: run?.steps.filter(({ state }) => state === "done").length ?? 0,
    steps: steps.length,
    requests: requests.length,
    newestRequest: requests.at(-1)?.requestId ?? null,
    now: (view.runs.find(({ state }) => state === view.state) ?? run)?.now ?? "Not started yet.",
    updatedAt: lastTouched(work, view.runs),
    archived: work.archived,
    chats: chatsOf(view),
  };
}
