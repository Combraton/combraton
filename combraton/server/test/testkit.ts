// A whole server of ours on a real database file, with the runner and the folders made up.
import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import type { AgentId } from "@combraton/drawing";
import type { WorkRow, WorkUpdate, WorkView } from "@combraton/drawing/views";
import { applyWorkListUpdate, applyWorkUpdate } from "@combraton/drawing/views";
import {
  layer as layerMemory,
  migrations as memoryMigrations,
  ProjectMemory,
} from "@combraton/memory";
import {
  DrawingRuns,
  type RunEvent,
  RunFolders,
  StepMemory,
  type StartStep,
  StepRunner,
} from "@combraton/runner";
import {
  type FakeAgent,
  FakeDrawingRuns,
  layerFakeDrawingRuns,
  layerFakeRunFolders,
  layerFakeStepRunner,
} from "@combraton/runner/testing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";
import * as SqlClient from "effect/sql/SqlClient";
import * as Migrator from "effect/sql/Migrator";
import * as Stream from "effect/Stream";

import type { Handlers } from "../src/index.ts";
import {
  Chats,
  CombratonServer,
  layer,
  layerStepMemory,
  migrations,
  Projects,
  ReadyAgents,
} from "../src/index.ts";
import { workflow } from "./examples.ts";

/** The project of all tests. */
export const projectId = "project-1";

/** Opens the database file as the app does, or as an older one did that knew fewer migrations. */
export const layerDatabase = (filename: string, known: Partial<typeof migrations> = migrations) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`PRAGMA foreign_keys = ON`;
      yield* Migrator.make({})({
        loader: Migrator.fromRecord(known),
        table: "combraton_server_migrations",
      });
      yield* Migrator.make({})({
        loader: Migrator.fromRecord(memoryMigrations),
        table: "combraton_memory_migrations",
      });
    }),
  ).pipe(Layer.provideMerge(NodeSqliteClient.layer({ filename, writerWorker: true })));

const layerWithMemory = layer.pipe(
  Layer.provideMerge(layerStepMemory),
  Layer.provideMerge(layerMemory),
);

const layerProjects = (folder: string) =>
  Layer.succeed(Projects, {
    folderOf: (id) => Effect.succeed(id === projectId ? folder : null),
  });

/** A project folder with a lock file and a secret, and a database file beside it. */
const makePlace = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const place = yield* fs.makeTempDirectoryScoped({ prefix: "a server é " });
  const project = path.join(place, "my project");
  yield* fs.makeDirectory(path.join(project, ".git"), { recursive: true });
  const files = { "package-lock.json": "{}", "login.ts": "old", ".gitignore": ".env", ".env": "x" };
  for (const [name, text] of Object.entries(files)) {
    yield* fs.writeFileString(path.join(project, name), text);
  }
  return { project, database: path.join(place, "combraton.sqlite") };
});

/** The agents of a test. It can change them at any time. */
export interface TestAgents {
  /** What an agent does that is asked for a drawing. */
  answer: FakeAgent;
  ready: readonly AgentId[];
  /** Everything that agents were asked, the first one first. */
  readonly asked: StartStep[];
  /** The chats in which an agent works on something else than the drawing. */
  readonly chatsAtWork: Set<string>;
  /** The chats in which a person wrote. */
  readonly chatsWithPerson: Set<string>;
}

/** What a test works with. */
export interface TestPlace {
  readonly project: string;
  /** The file that the server keeps everything in. */
  readonly database: string;
  readonly runner: Context.Service.Shape<typeof FakeDrawingRuns>;
  /** What the server uses. A test may put another function in, to make one of them slow or fail. */
  readonly runs: Context.Service.Shape<typeof DrawingRuns>;
  readonly folders: Context.Service.Shape<typeof RunFolders>;
  readonly agents: TestAgents;
  readonly steps: Context.Service.Shape<typeof StepRunner>;
  /** Opens the server, does the work and closes it, as one start and stop of the app. */
  readonly whileOpen: <A, E, R>(
    work: (server: Handlers) => Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, Exclude<R, ProjectMemory | StepMemory>>;
}

/** Notes each step at its start, before the chat is known. The agent itself begins a moment later. */
const noteAsked = (steps: TestPlace["steps"], { asked }: TestAgents) => {
  const { startStep } = steps;
  Object.assign(steps, {
    startStep: (step: StartStep) => {
      asked.push(step);
      return startStep(step);
    },
  });
};

const layerChats = ({ chatsAtWork, chatsWithPerson }: TestAgents) =>
  Layer.succeed(Chats, {
    isAtWork: (chatId) => Effect.sync(() => chatsAtWork.has(chatId)),
    personWrote: (chatId) => Effect.sync(() => chatsWithPerson.has(chatId)),
  });

const MOST_AT_ONCE = 1000;

/**
 * Waits at the end of a test for the calls that still write, and lets no other begin. The server
 * cleans up when nobody waits for it, and the folders of the test are removed then.
 */
const endWithTest = Effect.fnUntraced(function* (folders: TestPlace["folders"]) {
  const { create, save, restore, changes, remove } = folders;
  const open = yield* Semaphore.make(MOST_AT_ONCE);
  Object.assign(folders, {
    create: flow(create, open.withPermit),
    save: flow(save, open.withPermit),
    restore: flow(restore, open.withPermit),
    changes: flow(changes, open.withPermit),
    remove: flow(remove, open.withPermit),
  });
  yield* Effect.addFinalizer(() => open.take(MOST_AT_ONCE));
});

/**
 * Makes a place for a server. The runner stays when the server closes, as the events of the real
 * one do, and sends all of them again from the start.
 */
export const makeTestPlace = Effect.gen(function* () {
  const { project, database } = yield* makePlace;
  const agents: TestAgents = {
    answer: () => Effect.succeed({}),
    ready: ["claude", "codex"],
    asked: [],
    chatsAtWork: new Set(),
    chatsWithPerson: new Set(),
  };
  const outside = yield* Layer.build(
    Layer.mergeAll(
      layerFakeDrawingRuns,
      layerFakeRunFolders,
      layerProjects(project),
      Layer.succeed(ReadyAgents, { list: Effect.sync(() => agents.ready) }),
      layerChats(agents),
      layerFakeStepRunner((step, chat) => agents.answer(step, chat)),
    ),
  );
  const steps = Context.get(outside, StepRunner);
  noteAsked(steps, agents);
  yield* endWithTest(Context.get(outside, RunFolders));
  const services = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const place: TestPlace = {
    project,
    database,
    runner: Context.get(outside, FakeDrawingRuns),
    runs: Context.get(outside, DrawingRuns),
    folders: Context.get(outside, RunFolders),
    agents,
    steps,
    whileOpen: (work) =>
      Effect.scoped(
        Effect.gen(function* () {
          const server = yield* Layer.build(
            layerWithMemory.pipe(
              Layer.provide(Layer.fresh(layerDatabase(database))),
              Layer.provide(Layer.succeedContext(outside)),
              Layer.provide(Layer.succeedContext(services)),
              Layer.orDie,
            ),
          );
          return yield* work(Context.get(server, CombratonServer)).pipe(
            Effect.provideContext(Context.pick(ProjectMemory, StepMemory)(server)),
          );
        }),
      ),
  };
  return place;
}).pipe(Effect.provide(NodeServices.layer));

/** What a page shows after each update, until it shows what the test waits for. */
export const watchUntil = (
  server: Handlers,
  workId: string,
  isThere: (work: WorkView) => boolean,
) =>
  server.watchWork({ workId }).pipe(
    Stream.mapAccum(
      (): WorkView | null => null,
      (shown, update: WorkUpdate) => {
        const next = applyWorkUpdate(shown, update);
        return [next, next === null ? [] : [next]] as const;
      },
    ),
    Stream.filter(isThere),
    Stream.runHead,
    Effect.map((found) => {
      if (found._tag === "None") throw new Error("The page was never shown this.");
      return found.value;
    }),
  );

/** The first row of the sidebar, as soon as an agent that draws is at work and has its chat. */
export const untilAtWork = (server: Handlers) =>
  server.watchAllWork({}).pipe(
    Stream.mapAccum(
      (): readonly WorkRow[] => [],
      (shown, update) => {
        const rows = applyWorkListUpdate(shown, update);
        return [rows, rows.slice(0, 1)] as const;
      },
    ),
    Stream.filter(({ chats }) => chats.length > 0),
    Stream.runHead,
  );

/** What the person asks for in these tests. */
export const goal = "The login fails on Sundays.";
/** A yes to the command and to one ignored file. */
export const setup = { prepareCommand: "npm ci", copyFiles: [".env"] };

/** Makes a work from the small drawing. */
export const createWork = (server: Handlers) =>
  server.createWork({ projectId, goal, from: { kind: "workflow", workflow }, chatId: null });

/** Says whether the work and its run are shown in this state. */
export const runStateIs = (state: string) => (work: WorkView) =>
  work.state === state && work.runs[0]?.state === state;
/** Says whether the sentence of the run has these words. */
export const nowHas = (text: string) => (work: WorkView) =>
  work.runs[0]?.now.includes(text) ?? false;

/** A work whose run has begun: its folder is ready, and the runner has its order. */
export const startWork = Effect.fnUntraced(function* (server: Handlers) {
  yield* server.saveProjectSetup({ projectId, setup });
  const { workId } = yield* createWork(server);
  const { runId } = yield* server.startRun({ workId, seen: 1 });
  yield* watchUntil(server, workId, nowHas("The next step starts"));
  return { workId, runId };
});

/** Lets the runner report these events, one after the other. */
export const pushAll = (place: TestPlace, runId: string, events: readonly RunEvent[]) =>
  Effect.forEach(events, (event) => place.runner.push(runId, event), { discard: true });
