// Joins the examples of all lanes. Add yours to the file of your lane, not here.
import type { WorkRow, WorkView } from "@combraton/drawing/views";

import { ask } from "./ask.ts";
import { changedFiles } from "./changed-files.ts";
import { checks } from "./checks.ts";
import { compare } from "./compare.ts";
import { copies } from "./copies.ts";
import { follow } from "./follow.ts";
import { fromStep } from "./from-step.ts";
import { given } from "./given.ts";
import type { Lane } from "./lane.ts";
import { large } from "./large.ts";
import { memory } from "./memory.ts";
import { olderRuns } from "./older-runs.ts";
import { projects } from "./projects.ts";
import { publish } from "./publish.ts";
import { results } from "./results.ts";
import { schedules } from "./schedules.ts";
import { sharedCheck } from "./shared-check.ts";
import { start } from "./start.ts";
import { twenty } from "./twenty.ts";
import { twoPaths } from "./two-paths.ts";

/** The files of examples, one for each part of the product. */
export const lanes: readonly Lane[] = [
  start,
  follow,
  compare,
  publish,
  memory,
  projects,
  twoPaths,
  given,
  sharedCheck,
  changedFiles,
  results,
  schedules,
  olderRuns,
  fromStep,
  copies,
  checks,
  ask,
  large,
  twenty,
];

const all = lanes.flatMap((lane) => lane.works);

/** The examples of a piece of work, by name. The name is also its `workId`. */
export const works: ReadonlyMap<string, WorkView> = new Map(all.map((one) => [one.workId, one]));

/** The examples that are a page of the project or the start, by name. */
export const pages: Lane["pages"] = Object.assign({}, ...lanes.map((lane) => lane.pages));

/** A piece of work as a row of the sidebar, as the server would send it. */
export const rowOf = (one: WorkView): WorkRow => {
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
    requestIds: one.runs.flatMap(({ requests }) => requests.map(({ requestId }) => requestId)),
    pausedRunIds: one.runs
      .filter(({ state, pause }) => state === "paused" && pause?.why !== "youStopped")
      .map(({ runId }) => runId),
    now: run?.now ?? "",
    updatedAt: "2026-12-24T10:40:00.000Z",
    archived: one.workId === "ask-archived",
    startedFromChat: one.startedFromChat?.chatId ?? null,
    chats: (run?.steps ?? []).flatMap(({ stepId, chatId, state, endedAt }) =>
      chatId === null
        ? []
        : [
            {
              stepId,
              chatId,
              state,
              endedAt,
              name: steps.find(({ id }) => id === stepId)?.name ?? stepId,
            },
          ],
    ),
    heldChatIds: (run?.steps ?? []).flatMap(({ chatId }) => (chatId === null ? [] : [chatId])),
    ...(one.schedule ? { schedule: one.schedule } : {}),
  };
};

/** The rows of all examples. */
export const rows: readonly WorkRow[] = all.map(rowOf);
