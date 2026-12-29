// A whole server of ours on a real database file, with the runner and the folders made up.
import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import type { WorkRow, WorkUpdate, WorkView } from "@combraton/drawing/views";
import { applyWorkListUpdate, applyWorkUpdate } from "@combraton/drawing/views";
import { layer as layerMemory, migrations as memoryMigrations } from "@combraton/memory";
import {
  DrawingRuns,
  type RunEvent,
  RunFolders,
  RunLog,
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
  type ChatNow,
  CombratonServer,
  layerChatSteps,
  layerStepMemory,
  layerWorkflowReading,
  migrations,
  Projects,
  type SaidInChat,
  type ToShow,
} from "../src/index.ts";
import { sameFiles, workflow } from "./examples.ts";
import { type FakeBranches, layerFakeBranches, makeBranches } from "./fake-branches.ts";
import { type FakeTalk, layerChats, makeTalk } from "./fake-chats.ts";
import { type FakeClock, layerClockOf, makeClock } from "./fake-clock.ts";
import { layerFakePrograms } from "./fake-programs.ts";
import { layerFakeProjects } from "./fake-projects.ts";
import { type FakeReady, layerReadyOf } from "./fake-ready.ts";
import { makeAsked } from "./note-asked.ts";
import { type InServer, inServer, layerWithPlans } from "./plans.ts";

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

const layerWithMemory = layerWithPlans.pipe(
  Layer.provideMerge(layerStepMemory),
  Layer.provideMerge(Layer.merge(layerChatSteps, layerWorkflowReading)),
  Layer.provideMerge(layerMemory),
);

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
export interface TestAgents extends FakeReady {
  answer: FakeAgent; // What an agent does that is asked for a drawing.
  doing: (chatId: string) => Stream.Stream<string | null>; // What it does now in its chat.
  readonly asked: StartStep[]; // The first one first.
  /** The chats in which an agent works on something else, and those in which a person wrote. */
  readonly chatsAtWork: Set<string>;
  readonly chatsWithPerson: Set<string>;
  readonly chatNames: Map<string, string>;
  readonly personSaid: Map<string, readonly SaidInChat[] | null>; // `null`: it cannot be read.
  readonly talk: FakeTalk;
}

/** What a test works with. */
export interface TestPlace {
  readonly project: string;
  readonly database: string;
  readonly runner: Context.Service.Shape<typeof FakeDrawingRuns>;
  /** What the server uses. A test may put another function in, to make one of them slow or fail. */
  readonly runs: Context.Service.Shape<typeof DrawingRuns>;
  readonly folders: Context.Service.Shape<typeof RunFolders>;
  readonly log: Context.Service.Shape<typeof RunLog>;
  readonly projects: Context.Service.Shape<typeof Projects>;
  readonly agents: TestAgents;
  readonly steps: Context.Service.Shape<typeof StepRunner>;
  /** The chats of the app, and those that came only as a text. */
  readonly chats: Map<string, ChatNow>;
  readonly asText: Set<string>;
  readonly branches: FakeBranches;
  readonly clock: FakeClock;
  readonly shown: ToShow[]; // What a program was told to show, the first one first.
  /** Opens the server, does the work and closes it, as one start and stop of the app. */
  readonly whileOpen: <A, E, R>(
    work: (server: Handlers) => Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, Exclude<R, InServer>>;
}

const makeAgents = (): TestAgents => ({
  answer: () => Effect.succeed({}),
  doing: () => Stream.never,
  ready: ["claude", "codex"],
  asked: [],
  chatsAtWork: new Set(),
  chatsWithPerson: new Set(),
  chatNames: new Map(),
  personSaid: new Map(),
  talk: makeTalk(),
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

type MadeUp = Pick<TestPlace, "agents" | "chats" | "asText" | "branches" | "clock">;
/** All that the server needs from the app, made up. */
const layerOutside = (
  project: string,
  { agents, chats, asText, branches, clock }: MadeUp,
  agent: FakeAgent,
) =>
  Layer.mergeAll(
    layerFakeDrawingRuns,
    layerFakeBranches(branches).pipe(Layer.provideMerge(layerFakeRunFolders)),
    layerFakeProjects(projectId, project),
    layerClockOf(clock),
    layerReadyOf(agents),
    layerChats(agents, chats, asText),
    layerFakeStepRunner(agent),
  );

/** A place for a server. Its runner stays when the server closes, and sends all events again. */
export const makeTestPlace = Effect.gen(function* () {
  const { project, database } = yield* makePlace;
  const chats = new Map<string, ChatNow>();
  const asText = new Set<string>();
  const agents = makeAgents();
  const branches = makeBranches();
  const asked = makeAsked(agents);
  const madeUp = { agents, chats, asText, branches, clock: makeClock(), shown: [] };
  const outside = yield* Layer.build(
    Layer.merge(layerOutside(project, madeUp, asked.agent), layerFakePrograms(madeUp.shown)),
  );
  const steps = Context.get(outside, StepRunner);
  asked.noteIn(steps);
  yield* endWithTest(Context.get(outside, RunFolders));
  const services = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const place: TestPlace = {
    project,
    database,
    runner: Context.get(outside, FakeDrawingRuns),
    runs: Context.get(outside, DrawingRuns),
    folders: Context.get(outside, RunFolders),
    log: Context.get(outside, RunLog),
    projects: Context.get(outside, Projects),
    ...madeUp,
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
            Effect.provideContext(inServer(server)),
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
/** For `watchUntil`: the work and its first run are in one state. */
export const runStateIs = (state: string) => (work: WorkView) =>
  work.state === state && work.runs[0]?.state === state;
/** The same for the sentence at the top of the screen. */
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

/** The end of a command with the name of the files that are in the folder of its run. */
const withFiles = Effect.fnUntraced(function* (place: TestPlace, runId: string, event: RunEvent) {
  if (event.type !== "checkEnded") return event;
  const starts = (yield* place.runner.orders).filter((one) => one.order === "start");
  const { state } = yield* place.folders.changes(starts.at(-1)?.input.folder ?? "");
  return { ...event, files: sameFiles(state) };
});

/** Lets the runner report these events, one after the other. */
export const pushAll = Effect.fnUntraced(function* (
  place: TestPlace,
  runId: string,
  events: readonly RunEvent[],
) {
  for (const event of events)
    yield* place.runner.push(runId, yield* withFiles(place, runId, event));
});
