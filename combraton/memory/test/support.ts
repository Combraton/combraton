// oxlint-disable effecttsgo/node-builtin-import -- this package has no Node services of Effect, so the tests make the few they need
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeSqlite from "node:sqlite";
import * as NodeURL from "node:url";

import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";
import * as Reactivity from "effect/reactivity/Reactivity";
import * as Semaphore from "effect/Semaphore";
import * as Migrator from "effect/sql/Migrator";
import * as SqlClient from "effect/sql/SqlClient";
import type { Connection } from "effect/sql/SqlConnection";
import { classifySqliteError, SqlError } from "effect/sql/SqlError";
import * as Statement from "effect/sql/Statement";
import * as Stream from "effect/Stream";

import { layer, migrations, type NewMemory, type Project, ProjectMemory } from "../src/index.ts";

const attempt = <A>(method: string, read: () => A) =>
  Effect.try({
    try: read,
    catch: (cause) =>
      PlatformError.systemError({ _tag: "NotFound", module: "FileSystem", method, cause }),
  });

/** How a process ends that kills itself hard. Windows knows no signals, only a number. */
export const killed = NodePath.sep === "\\" ? 1 : "SIGKILL";

// Effect's own rules for paths are always those of Mac and Linux. The app has those of Node.
const layerPath = Layer.effect(
  Path.Path,
  Effect.map(Path.Path, (posix) => Path.make({ ...posix, ...NodePath })),
).pipe(Layer.provide(Path.layer));

/** Every file that was read, so that a test can see when a file is read again. */
export const filesRead: string[] = [];

const layerFiles = FileSystem.layerNoop({
  realPath: (path) => attempt("realPath", () => NodeFS.realpathSync.native(path)),
  stat: (path) =>
    attempt("stat", () => NodeFS.statSync(path)).pipe(
      Effect.map((info) => ({
        type: info.isFile() ? ("File" as const) : ("Directory" as const),
        mtime: Option.some(info.mtime),
        atime: Option.none(),
        birthtime: Option.none(),
        dev: 0n,
        ino: Option.some(BigInt(info.ino)),
        mode: info.mode,
        nlink: Option.none(),
        uid: Option.none(),
        gid: Option.none(),
        rdev: Option.none(),
        size: ByteSize.bytes(info.size),
        blksize: Option.none(),
        blocks: Option.none(),
      })),
    ),
  stream: (path) => {
    filesRead.push(path);
    return Stream.fromEffect(attempt("stream", () => new Uint8Array(NodeFS.readFileSync(path))));
  },
});

type Value = null | number | bigint | string | Uint8Array;

const connect = (database: NodeSqlite.DatabaseSync): Connection => {
  const run = (sql: string, values: readonly unknown[]) =>
    Effect.try({
      try: () => database.prepare(sql).all(...(values as Value[])),
      catch: (cause) =>
        new SqlError({ reason: classifySqliteError(cause, { message: sql, operation: "run" }) }),
    });
  return {
    execute: run,
    executeUnprepared: run,
    executeRaw: run,
    executeValues: () => Effect.die("not used by memory"),
    executeValuesUnprepared: () => Effect.die("not used by memory"),
    executeStream: () => Stream.die("not used by memory"),
  };
};

const layerDatabase = (filename: string) =>
  Layer.effect(
    SqlClient.SqlClient,
    Effect.gen(function* () {
      const database = yield* Effect.acquireRelease(
        Effect.sync(() => new NodeSqlite.DatabaseSync(filename)),
        (open) => Effect.sync(() => open.close()),
      );
      // For the test of a crash. A trigger calls it between two writes.
      database.function("end_this_process", () => {
        process.kill(process.pid, "SIGKILL");
        return null;
      });
      database.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;");
      const semaphore = yield* Semaphore.make(1);
      return yield* SqlClient.make({
        ...SqlClient.makeSqliteAcquirers({
          connection: Effect.succeed(connect(database)),
          semaphore,
        }),
        compiler: Statement.makeCompilerSqlite(),
        driver: "node:sqlite",
        spanAttributes: [],
        beginTransaction: "BEGIN IMMEDIATE",
      });
    }),
  ).pipe(Layer.provide(Reactivity.layer));

const layerTables = Layer.effectDiscard(
  Effect.suspend(() => Migrator.make({})({ loader: Migrator.fromRecord(migrations) })),
);

/** Memory on a real database file and the real disk. */
export const layerMemory = (filename: string) =>
  layer.pipe(
    Layer.provideMerge(layerTables),
    Layer.provideMerge(layerDatabase(filename)),
    Layer.provideMerge(Layer.merge(layerFiles, layerPath)),
  );

/** Runs `writer.ts` as a process of its own and gives how it ended. */
export const runWriter = (database: string, folder: string, name: string, id = "") =>
  Effect.promise<number | string | null>(
    () =>
      new Promise((resolve, reject) => {
        const script = NodeURL.fileURLToPath(new URL("./writer.ts", import.meta.url));
        NodeChildProcess.spawn(process.execPath, [script, database, folder, name, id], {
          stdio: ["ignore", "inherit", "inherit"],
        })
          .on("error", reject)
          .on("close", (code, signal) => resolve(signal ?? code));
      }),
  );

/** An empty folder that is removed after the test. */
export const makeFolder = Effect.acquireRelease(
  Effect.sync(() =>
    NodeFS.realpathSync(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "memory é "))),
  ),
  (folder) => Effect.sync(() => NodeFS.rmSync(folder, { recursive: true })),
);

/** Writes a file of a project. Its time lies in the past, as with a file that nobody edits now. */
export const put = (project: Project, name: string, text: string, secondsAgo = 60) => {
  const path = NodePath.join(project.folder, name);
  NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
  NodeFS.writeFileSync(path, text);
  const time = NodeFS.statSync(path).mtimeMs / 1000 - secondsAgo;
  NodeFS.utimesSync(path, time, time);
};

/** Writes other content into a file so that its time stays the same, as two quick changes can do. */
export const putAtTheSameTime = (project: Project, name: string, text: string) => {
  const path = NodePath.join(project.folder, name);
  const { mtime } = NodeFS.statSync(path);
  NodeFS.writeFileSync(path, text);
  NodeFS.utimesSync(path, mtime, mtime);
};

/** Deletes a file of a project. */
export const remove = (project: Project, name: string) =>
  NodeFS.rmSync(NodePath.join(project.folder, name));

/** Makes a link inside a project that leads to `target`. */
export const link = (project: Project, name: string, target: string) =>
  NodeFS.symlinkSync(target, NodePath.join(project.folder, name));

const unknownSource = { workId: null, runId: null, stepId: null, chatId: null };

/** A note with only what a test cares about. */
export const note = (
  text: string,
  { kind = "decision", by = "person", files = [], source = {}, ...rest }: NotePart = {},
): NewMemory => ({ kind, text, by, files, source: { ...unknownSource, ...source }, ...rest });

interface NotePart extends Partial<Omit<NewMemory, "text" | "source">> {
  readonly source?: Partial<NewMemory["source"]>;
}

/** The app's part of a question: the words of each run are those that its notes were saved with. */
export const wordsAsSaved = Effect.fnUntraced(function* (project: Project) {
  const all = yield* (yield* ProjectMemory).list({ project });
  const words = new Map(
    all.flatMap(({ memory: { quote, source, savedAt } }) =>
      quote && source.runId ? [[source.runId, { text: quote, at: savedAt }] as const] : [],
    ),
  );
  return { settledRuns: [...words.keys()], wordsNow: () => Effect.succeed(words) };
});

/** Memory with these notes in it, and a short way to ask it. */
export const remember = Effect.fnUntraced(function* (...notes: readonly NewMemory[]) {
  const project = { id: "project-1", folder: yield* makeFolder };
  const memory = yield* ProjectMemory;
  yield* memory.save({ project, notes });
  const ask = Effect.fnUntraced(function* (goal: string, files: readonly string[] = []) {
    const words = yield* wordsAsSaved(project).pipe(Effect.provideService(ProjectMemory, memory));
    return yield* memory.ask({ project, goal, files, givenTo: null, ...words });
  });
  return { project, memory, ask };
});
