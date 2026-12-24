// Every example by the name the page and the picture script use.
import type { WorkRow, WorkView } from "@combraton/drawing/views";

import { oneStep, twelveSteps } from "./pickup.ts";
import {
  agentAsks,
  asksPermission,
  asksQuestion,
  couldNotPrepare,
  done,
  runAt,
  running,
  secondPath,
  secondRound,
  stopped,
  work,
} from "./runs.ts";

const { steps: _none, ...ranOnce } = runAt("Finished.", []);

const all: readonly WorkView[] = [
  work("draft"),
  work("drawing", {
    state: "drawing",
    workflow: null,
    canRun: false,
    title: "Retry failed pickup messages",
  }),
  work("could-not-draw", {
    state: "couldNotDraw",
    workflow: null,
    canRun: false,
    sentBack: 2,
    title: "Retry failed pickup messages",
    problems: [
      {
        rule: 0,
        level: "mustFix",
        stepId: null,
        text: "Claude Code did not write a drawing we can read, also not after two hints.",
      },
    ],
  }),
  work("running", { runs: [running] }),
  work("question", { runs: [asksQuestion] }),
  work("permission", { runs: [asksPermission] }),
  work("agent-question", { runs: [agentAsks] }),
  work("second-round", { runs: [secondRound] }),
  work("stopped", { runs: [stopped] }),
  work("prepare-failed", { runs: [couldNotPrepare] }),
  work("done", { runs: [done] }),
  work("two-paths", { runs: [done, secondPath] }),
  work("twelve-steps", { workflow: twelveSteps }),
  work("one-step", {
    workflow: oneStep,
    runs: [
      {
        ...ranOnce,
        workflow: oneStep,
        loops: [],
        state: "running",
        now: "Codex fixes the typo.",
        steps: [
          {
            stepId: "fix",
            state: "working",
            line: "Looking for the footer",
            round: 1,
            chatId: "chat-fix",
            startedAt: ranOnce.startedAt,
            endedAt: null,
            proved: false,
            warning: null,
            cost: null,
            reused: false,
          },
        ],
      },
    ],
  }),
];

/** The examples of a piece of work, by name. The name is also its `workId`. */
export const works: ReadonlyMap<string, WorkView> = new Map(all.map((one) => [one.workId, one]));

/** The same work as rows of the sidebar, as the server would send them. */
export const rows: readonly WorkRow[] = all.map((one) => {
  const run = one.runs.at(-1);
  const steps = one.workflow?.steps ?? [];
  return {
    workId: one.workId,
    projectId: one.projectId,
    title: one.title,
    state: one.state,
    stepsDone: run?.steps.filter((step) => step.state === "done").length ?? 0,
    steps: steps.length,
    requests: one.runs.reduce((count, { requests }) => count + requests.length, 0),
    now: run?.now ?? "",
    updatedAt: "2026-12-24T10:40:00.000Z",
    archived: false,
    chats: (run?.steps ?? []).flatMap(({ stepId, chatId }) =>
      chatId === null
        ? []
        : [
            {
              stepId,
              chatId,
              name: steps.find(({ id }) => id === stepId)?.name ?? stepId,
            },
          ],
    ),
  };
});
