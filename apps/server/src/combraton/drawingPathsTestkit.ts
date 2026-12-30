// Whole pieces of work as a page sees them, with real repositories, real commands and a real database
// file. Only the agents are made up.
import type { Step, Workflow } from "@combraton/drawing";
import type { ProjectSetup, RunView } from "@combraton/drawing/views";
import { CommandEnvironment, layerNoMemory, type StartStep } from "@combraton/runner";
import { commandEnvironment, type FakeAgent, layerFakeStepRunner } from "@combraton/runner/testing";
import { type ChatNow, Projects } from "@combraton/server";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";

import * as VcsProcess from "../vcs/VcsProcess.ts";
import { layerOnlyLooks } from "./branchLookTestkit.ts";
import { layerTurnedClock, makeTurnedClock } from "./clockTestkit.ts";
import { layerAppOn, type OpenApp, openerOf } from "./drawingPathsAppTestkit.ts";
import { makeProject, removeAtEnd, write } from "./folderTestkit.ts";
import { layerChatsOf, layerNobodyAsks, layerNoneReady } from "./noAgentsTestkit.ts";

export type { OpenApp };
const projectId = "project-1";

/** A normal chat in which an agent worked in the project's own folder. */
export const theChat = "a normal chat";

/** The steps of the tests: an agent that may change files, unless the test says something else. */
export const agentStep = (
  id: string,
  change: Partial<Extract<Step, { kind: "agent" }>> = {},
): Step => ({
  kind: "agent",
  id,
  name: `The ${id}`,
  agent: "claude",
  files: "changes",
  brief: `Do the ${id}.`,
  gives: "the change",
  after: [],
  ...change,
});

/** A command that passes when this file is there. */
export const checkStep = (id: string, file: string, after: readonly string[]): Step => ({
  kind: "check",
  id,
  name: `The ${id}`,
  command: `test -f "${file}"`,
  after,
});

/** An agent that judges and changes nothing. */
export const reviewStep = (id: string, after: readonly string[]): Step => ({
  kind: "review",
  id,
  name: `The ${id}`,
  agent: "codex",
  files: "reads",
  brief: `Judge it: ${id}.`,
  gives: "a verdict",
  after,
});

/** A question with a yes and a no. */
export const questionStep = (id: string, after: readonly string[]): Step => ({
  kind: "question",
  id,
  name: `The ${id}`,
  question: "Go on?",
  answers: [
    { say: "Yes", then: "continue" },
    { say: "No", then: "end" },
  ],
  after,
});

const placeOf = () => Effect.succeed({ name: "~/code/birds", kind: "own" } as const);

/**
 * A project, and an app that can be opened again and again on the same data. What a test makes up itself
 * takes the place of what is made up here.
 */
export const makePlace = Effect.fn("makePlace")(function* (
  agents: Readonly<Record<string, FakeAgent>>,
  madeUp: Layer.Layer<never> = Layer.empty,
) {
  const fs = yield* FileSystem.FileSystem;
  const project = yield* makeProject();
  const data = yield* fs.realPath(yield* fs.makeTempDirectoryScoped({ prefix: "the app é " }));
  yield* removeAtEnd(data);
  const told: StartStep[] = [];
  const chats = new Map<string, ChatNow>();
  const chatsAtWork = new Set<string>();
  const clock = makeTurnedClock();
  const obey: FakeAgent = (step, chat) => {
    told.push(step);
    const agent = agents[step.title] ?? (() => Effect.succeed({ result: `Did ${step.title}` }));
    return agent(step, chat);
  };
  // The agents and their chats outlive the server of the app here.
  const steps = yield* Layer.build(
    layerFakeStepRunner(obey, { [theChat]: project.folder }).pipe(
      Layer.provide(NodeServices.layer),
    ),
  );
  const folderOf = () => Effect.succeed(project.folder);
  const outside = Layer.mergeAll(
    Layer.succeedContext(steps),
    Layer.succeed(Projects, { folderOf, placeOf, topOf: folderOf }),
    layerNoneReady,
    layerChatsOf(chats, chatsAtWork),
    layerNobodyAsks,
    layerNoMemory,
    layerTurnedClock(clock),
    layerOnlyLooks,
    Layer.succeed(CommandEnvironment, { current: Effect.succeed(commandEnvironment) }),
    madeUp,
  );
  const open = openerOf(layerAppOn(data, outside));
  return { project, data, told, chats, chatsAtWork, clock, open };
});

/** Runs a test with the programs of this computer, and removes its folders after it. */
export const onThisComputer = <A, E>(
  test: Effect.Effect<A, E, Scope.Scope | VcsProcess.VcsProcess | NodeServices.NodeServices>,
) => test.pipe(Effect.scoped, Effect.provide(layerComputer));

const layerComputer = VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer));

/** A piece of work with these steps, started. */
export const startWork = Effect.fn("startWork")(function* (
  { server }: OpenApp,
  steps: readonly Step[],
  loops: Workflow["loops"] = [],
  chatId: string | null = null,
  setup: ProjectSetup = { prepareCommand: null, copyFiles: [] },
  goal = "Make it good",
) {
  const workflow: Workflow = {
    format: "combraton.workflow/1",
    name: "Try it",
    summary: "Agents work.",
    useWhen: "Always.",
    blanks: [],
    steps,
    loops,
  };
  yield* server.saveProjectSetup({ projectId, setup });
  const from = { kind: "workflow", workflow } as const;
  const { workId } = yield* server.createWork({ projectId, goal, from, chatId });
  const { runId } = yield* server.startRun({ workId, seen: 1 });
  return { workId, runId };
});

/** An agent that writes one file. Its words come from what it was told. */
export const writes =
  (name: string, words: (brief: string) => string): FakeAgent =>
  ({ folder, brief }) =>
    Effect.sync(() => {
      const text = words(brief);
      write(folder, name, text);
      return { result: `Wrote ${text}`, said: `I wrote "${text}" into ${name}.` };
    });

/** The folders that agents were told to work in, the one of the first path first. */
export const foldersOf = (told: readonly StartStep[]) => [
  ...new Set(told.map(({ folder }) => folder)),
];

/** Whether a run came to its end. */
export const isOver = ({ state }: RunView) => state === "done" || state === "ended";
/** Whether a run waits for the person to decide. */
export const isPaused = ({ state }: RunView) => state === "paused";
/** What the cards say: state and line of each step. */
export const cards = ({ steps }: RunView) =>
  steps.map(
    ({ stepId, state, line, reused }) => `${stepId} ${reused ? "taken " : ""}${state}: ${line}`,
  );

/** Answers the question of a run with its first answer. */
export const sayYes = Effect.fnUntraced(function* (
  { server, until }: OpenApp,
  workId: string,
  path: "first" | "second",
) {
  const run = yield* until(workId, path, ({ requests }) => requests.length > 0);
  const [{ requestId } = { requestId: "" }] = run.requests;
  yield* server.answer({ runId: run.runId, requestId, answer: { kind: "choose", index: 0 } });
});
