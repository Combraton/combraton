// A whole server of ours on a real database file, with the runner and the folders made up.
import * as NodeSqliteClient from "@combraton-base/shared/nodeSqliteClient";
import type { WorkUpdate, WorkView } from "@combraton/drawing/views";
import { applyWorkUpdate } from "@combraton/drawing/views";
import { DrawingRuns, type RunEvent, RunFolders, RunnerError, StepRunner } from "@combraton/runner";
import {
  FakeDrawingRuns,
  layerFakeDrawingRuns,
  layerFakeRunFolders,
  layerFakeStepRunner,
} from "@combraton/runner/testing";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as SqlClient from "effect/sql/SqlClient";
import * as Migrator from "effect/sql/Migrator";
import * as Stream from "effect/Stream";

import type { Handlers } from "../src/index.ts";
import { type ChatNow, Chats, CombratonServer, layer, migrations, Projects } from "../src/index.ts";
import { workflow } from "./examples.ts";

/** The project of all tests. */
export const projectId = "project-1";

/** Opens the database file as the app does. */
const layerDatabase = (filename: string) =>
  Layer.effectDiscard(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`PRAGMA foreign_keys = ON`;
      yield* Migrator.make({})({
        loader: Migrator.fromRecord(migrations),
        table: "combraton_server_migrations",
      });
    }),
  ).pipe(Layer.provideMerge(NodeSqliteClient.layer({ filename, writerWorker: true })));

const layerProjects = (folder: string) =>
  Layer.succeed(Projects, {
    folderOf: (id) => Effect.succeed(id === projectId ? folder : null),
  });

const layerChats = (chats: ReadonlyMap<string, ChatNow>, asText: ReadonlySet<string>) =>
  Layer.succeed(Chats, {
    look: (chatId) => {
      const gone = new RunnerError({ why: "notFound", message: "This chat was deleted." });
      return Effect.suspend(() => {
        const chat = chats.get(chatId);
        return chat ? Effect.succeed(chat) : Effect.fail(gone);
      });
    },
    cameAsText: (chatId) => Effect.sync(() => asText.has(chatId)),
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

/** What a test works with. */
export interface TestPlace {
  readonly project: string;
  readonly runner: Context.Service.Shape<typeof FakeDrawingRuns>;
  /** What the server uses. A test may put another function in, to make one of them slow or fail. */
  readonly runs: Context.Service.Shape<typeof DrawingRuns>;
  readonly folders: Context.Service.Shape<typeof RunFolders>;
  readonly steps: Context.Service.Shape<typeof StepRunner>;
  /** The chats of the app. A test adds the ones it needs, and those that came only as a text. */
  readonly chats: Map<string, ChatNow>;
  readonly asText: Set<string>;
  /** Opens the server, does the work and closes it, as one start and stop of the app. */
  readonly whileOpen: <A, E, R>(
    work: (server: Handlers) => Effect.Effect<A, E, R>,
  ) => Effect.Effect<A, E, R>;
}

/**
 * Makes a place for a server. The runner stays when the server closes, as the events of the real
 * one do, and sends all of them again from the start.
 */
export const makeTestPlace = Effect.gen(function* () {
  const { project, database } = yield* makePlace;
  const chats = new Map<string, ChatNow>();
  const asText = new Set<string>();
  const outside = yield* Layer.build(
    Layer.mergeAll(
      layerFakeDrawingRuns,
      layerFakeRunFolders,
      layerProjects(project),
      layerChats(chats, asText),
      layerFakeStepRunner(() => Effect.succeed({ result: "Done" })),
    ),
  );
  const services = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const place: TestPlace = {
    project,
    runner: Context.get(outside, FakeDrawingRuns),
    runs: Context.get(outside, DrawingRuns),
    folders: Context.get(outside, RunFolders),
    steps: Context.get(outside, StepRunner),
    chats,
    asText,
    whileOpen: (work) =>
      Effect.scoped(
        Effect.gen(function* () {
          const server = yield* Layer.build(
            layer.pipe(
              Layer.provide(Layer.fresh(layerDatabase(database))),
              Layer.provide(Layer.succeedContext(outside)),
              Layer.provide(Layer.succeedContext(services)),
              Layer.orDie,
            ),
          );
          return yield* work(Context.get(server, CombratonServer));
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
  const { runId } = yield* server.startRun({ workId });
  yield* watchUntil(server, workId, nowHas("The next step starts"));
  return { workId, runId };
});

/** Lets the runner report these events, one after the other. */
export const pushAll = (place: TestPlace, runId: string, events: readonly RunEvent[]) =>
  Effect.forEach(events, (event) => place.runner.push(runId, event), { discard: true });
